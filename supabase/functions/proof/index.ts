// Proof's server side: invites, one-time sign-in links and public phone previews.
// Runs on Supabase with its own service access; no keys live in the website.
//
//   invite  {email, brandId, role}  admin of that brand (or owner) -> adds the
//                                   person (role admin | member | client),
//                                   emails them (Supabase Auth email) and
//                                   returns a 7-day backup link token
//   link    {userId?, kind}         a sign-in token for yourself ('signin' for
//                                   another device, 'phone' for 15 minutes), or
//                                   for a teammate if you admin one of their teams
//   redeem  {token}                 anyone holding a valid token -> a one-time
//                                   hash the browser trades for a session
//   share   {campaignId, reset?}    anyone on the campaign's team -> the campaign's
//                                   public phone-preview token (reset makes a new one)
//   view    {token, since?}         anyone, no sign-in -> what the phone preview
//                                   needs: the email's copy, brand and design files
//   signin  {email}                 anyone -> emails a sign-in link, but only if that
//                                   email is on at least one brand's team (or owns the
//                                   workspace). Same answer either way, so it can't be
//                                   used to find out who is on a team.
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// Public client, only to ask Supabase Auth to email an existing person a sign-in link.
const PUBLISHABLE = 'sb_publishable_aOp3mM3xws5l5kHkIKF16g_VrcImcCw';
const pub = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY') || PUBLISHABLE, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const SITE = 'https://email-design-system-app.vercel.app';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400) => reply({ error }, status);

const LIFE = { invite: 7 * 86400, signin: 7 * 86400, phone: 15 * 60 } as const;
type Kind = keyof typeof LIFE;

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
// Letters and digits only: no "-" or "_" for text viewers, chat apps or link detectors to cut off.
function randomToken() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function ticket(userId: string, kind: Kind, createdBy: string) {
  const token = randomToken();
  const { error } = await admin.from('tickets').insert({
    token_hash: await sha256(token), user_id: userId, kind, created_by: createdBy,
    expires_at: new Date(Date.now() + LIFE[kind] * 1000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return token;
}

async function caller(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt || jwt.startsWith('sb_')) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return null;
  const [{ data: w }, { data: o }] = await Promise.all([
    admin.from('workspace_people').select('user_id').eq('user_id', data.user.id).maybeSingle(),
    admin.from('workspace_owners').select('user_id').eq('user_id', data.user.id).maybeSingle(),
  ]);
  if (!w) return null;
  return { id: data.user.id, owner: !!o };
}
async function adminOf(userId: string, brandId: string) {
  const { data } = await admin.from('brand_members').select('role').eq('brand_id', brandId).eq('user_id', userId).maybeSingle();
  return data?.role === 'admin';
}

/** Plain words for why Supabase couldn't send an email. */
function mailProblem(msg: string) {
  console.error('email not sent:', msg);
  if (/after \d+ seconds?/i.test(msg)) return 'They were emailed less than a minute ago. Wait a minute, then resend.';
  if (/rate limit|too many|security purposes/i.test(msg)) return 'Too many emails were sent in the last hour. Send them the link below instead, or try again later.';
  if (/smtp|sending|send .*email|mail/i.test(msg)) return 'Gmail didn’t accept the email, so it wasn’t sent. Send them the link below instead.';
  return msg;
}

async function invite(me: { id: string; owner: boolean }, body: any) {
  const t0 = Date.now();
  const email = String(body.email || '').trim().toLowerCase();
  const brandId = String(body.brandId || '');
  const role = body.role === 'admin' ? 'admin' : body.role === 'client' ? 'client' : 'member';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.');
  // Everything we need to know, fetched at the same time.
  const [{ data: brand }, isAdmin, { data: mine }, { data: found }] = await Promise.all([
    admin.from('brands').select('id, data').eq('id', brandId).maybeSingle(),
    me.owner ? Promise.resolve(true) : adminOf(me.id, brandId),
    admin.from('profiles').select('name, email').eq('id', me.id).maybeSingle(),
    admin.from('profiles').select('id').eq('email', email).maybeSingle(),
  ]);
  if (!brand) return fail('That brand no longer exists.', 404);
  if (!isAdmin) return fail('Only this brand’s admins can invite people.', 403);
  const brandName = String(brand.data?.name || 'a brand');
  const inviter = String(mine?.name || mine?.email || 'A teammate');
  const meta = { brand: brandName, brand_id: brandId, invited_by: inviter };

  let created = false, emailed = false, emailError = '';
  let p = found;
  if (!p) {
    // New to Proof: Supabase creates the account and sends the "Invite user" email.
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: meta, redirectTo: SITE });
    if (!error && data.user) { p = { id: data.user.id }; created = true; emailed = true; }
    else {
      emailError = mailProblem(error?.message || 'Couldn’t send the invite email.');
      const r = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta });
      if (r.data.user) { p = { id: r.data.user.id }; created = true; }
      else {
        const again = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
        if (!again.data) return fail(r.error?.message || 'Couldn’t create the account.', 500);
        p = again.data;
      }
    }
  }
  const uid = p.id;
  const [, { error: mErr }, { data: u }] = await Promise.all([
    admin.from('workspace_people').upsert({ user_id: uid, added_by: me.id }, { onConflict: 'user_id', ignoreDuplicates: true }),
    admin.from('brand_members').upsert({ brand_id: brandId, user_id: uid, role }, { onConflict: 'brand_id,user_id' }),
    created ? Promise.resolve({ data: null }) : admin.auth.admin.getUserById(uid),
  ]);
  if (mErr) return fail(mErr.message, 500);

  if (!created) {
    // Already has an account: re-send the invitation if they never accepted, otherwise a sign-in email.
    // The email names the brand they were just added to (it reads these from their account details).
    await admin.auth.admin.updateUserById(uid, { user_metadata: { ...(u?.user?.user_metadata || {}), ...meta } });
    const accepted = !!(u?.user?.email_confirmed_at && u?.user?.last_sign_in_at);
    if (!accepted) {
      const { error } = await admin.auth.admin.inviteUserByEmail(email, { data: meta, redirectTo: SITE });
      if (!error) emailed = true; else emailError = mailProblem(error.message);
    }
    if (!emailed) {
      const { error } = await pub.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: SITE } });
      if (!error) { emailed = true; emailError = ''; } else emailError = mailProblem(error.message);
    }
  }
  const token = await ticket(uid, 'invite', me.id);
  console.log(`invite ${emailed ? 'emailed' : 'not emailed'} in ${Date.now() - t0} ms`);
  return reply({ userId: uid, created, token, emailed, emailError });
}

async function link(me: { id: string; owner: boolean }, body: any) {
  const kind: Kind = body.kind === 'phone' ? 'phone' : 'signin';
  const target = String(body.userId || me.id);
  if (target !== me.id && !me.owner) {
    const { data: theirs } = await admin.from('brand_members').select('brand_id').eq('user_id', target);
    const checks = await Promise.all((theirs || []).map((r) => adminOf(me.id, r.brand_id)));
    if (!checks.some(Boolean)) return fail('You can only make sign-in links for people on teams you admin.', 403);
  }
  const { data: w } = await admin.from('workspace_people').select('user_id').eq('user_id', target).maybeSingle();
  if (!w) return fail('That person isn’t in this workspace.', 404);
  return reply({ token: await ticket(target, kind, me.id), expiresIn: LIFE[kind] });
}

async function redeem(body: any) {
  const token = String(body.token || '');
  if (token.length < 20) return fail('This link isn’t complete. Copy the whole link and try again.');
  const hash = await sha256(token);
  const { data: t } = await admin.from('tickets').select('*').eq('token_hash', hash).maybeSingle();
  if (!t) return fail('This link isn’t valid. Ask a teammate for a new one.', 404);
  if (t.used_at) return fail('This link was already used. Ask a teammate for a new one.', 410);
  if (Date.parse(t.expires_at) < Date.now()) return fail('This link has expired. Ask a teammate for a new one.', 410);
  const { data: used } = await admin.from('tickets').update({ used_at: new Date().toISOString() }).eq('token_hash', hash).is('used_at', null).select('token_hash');
  if (!used || !used.length) return fail('This link was already used. Ask a teammate for a new one.', 410);
  const { data: u, error } = await admin.auth.admin.getUserById(t.user_id);
  if (error || !u.user?.email) return fail('That account no longer exists.', 404);
  const { data: l, error: lErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email: u.user.email });
  if (lErr || !l.properties?.hashed_token) return fail(lErr?.message || 'Couldn’t sign you in.', 500);
  return reply({ tokenHash: l.properties.hashed_token, kind: t.kind });
}

/* ---------- Sign back in: people still on a team email themselves a link ---------- */
async function signin(body: any) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.');
  const { data: p } = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
  if (!p) return reply({ ok: true });
  const [{ count }, { data: o }, { data: u }] = await Promise.all([
    admin.from('brand_members').select('brand_id', { count: 'exact', head: true }).eq('user_id', p.id),
    admin.from('workspace_owners').select('user_id').eq('user_id', p.id).maybeSingle(),
    admin.auth.admin.getUserById(p.id),
  ]);
  if (!count && !o) { console.log('signin: no team, not emailed'); return reply({ ok: true }); }
  // A plain "Open Proof" email: drop the invite details the Magic link template would otherwise show.
  const meta = { ...(u?.user?.user_metadata || {}) };
  if (meta.brand || meta.brand_id || meta.invited_by) {
    delete meta.brand; delete meta.brand_id; delete meta.invited_by;
    await admin.auth.admin.updateUserById(p.id, { user_metadata: meta });
  }
  const { error } = await pub.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: SITE } });
  // Always the same answer, so nobody can use this to learn who is on a team.
  if (error) console.error('signin email not sent:', error.message);
  return reply({ ok: true });
}

/* ---------- Public phone previews: view only, no sign-in ---------- */
const CAMPAIGN_FIELDS = ['title', 'subject', 'preheader', 'headline', 'subheadline', 'body', 'bodyHtml', 'cta', 'banner', 'sendDate', 'sendTime', 'status', 'ab', 'subjectB', 'preheaderB'];
const BRAND_FIELDS = ['name', 'email', 'color', 'avatar', 'website', 'senderName', 'replyTo', 'address', 'timezone'];
const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));

async function share(me: { id: string; owner: boolean }, body: any) {
  const campaignId = String(body.campaignId || '');
  const { data: c } = await admin.from('campaigns').select('id, brand_id').eq('id', campaignId).maybeSingle();
  if (!c) return fail('This campaign isn’t saved yet. Wait a moment and try again.', 404);
  if (!me.owner) {
    const { data: m } = await admin.from('brand_members').select('role').eq('brand_id', c.brand_id).eq('user_id', me.id).maybeSingle();
    if (!m) return fail('Only this brand’s team can share its previews.', 403);
  }
  if (body.reset) await admin.from('shares').delete().eq('campaign_id', campaignId);
  else {
    const { data: s } = await admin.from('shares').select('token').eq('campaign_id', campaignId).maybeSingle();
    if (s) return reply({ token: s.token });
  }
  const token = randomToken();
  const { error } = await admin.from('shares').insert({ token, campaign_id: campaignId, brand_id: c.brand_id, created_by: me.id });
  if (error) {
    // Someone on the team made one at the same moment: use theirs.
    const { data: s } = await admin.from('shares').select('token').eq('campaign_id', campaignId).maybeSingle();
    if (s) return reply({ token: s.token });
    throw new Error(error.message);
  }
  return reply({ token });
}

async function view(body: any) {
  const token = String(body.token || '');
  if (!/^[0-9a-f]{48}$/.test(token)) return fail('This preview link isn’t complete. Scan the code again.');
  const { data: s } = await admin.from('shares').select('campaign_id, brand_id').eq('token', token).maybeSingle();
  if (!s) return fail('This preview link was turned off. Ask for a new code.', 404);
  const [{ data: c }, { data: b }, { data: files }] = await Promise.all([
    admin.from('campaigns').select('id, data, updated_at').eq('id', s.campaign_id).maybeSingle(),
    admin.from('brands').select('id, data, updated_at').eq('id', s.brand_id).maybeSingle(),
    admin.from('assets').select('id, data, updated_at').eq('brand_id', s.brand_id).eq('data->>campaignId', s.campaign_id),
  ]);
  if (!c || !b) return fail('This email was deleted.', 404);
  // Images in the Body text (inline) may belong to the campaign this one was copied from.
  const inBody = Array.from(String((c.data && c.data.bodyHtml) || '').matchAll(/data-aid="(a_[a-z0-9]+)"/gi), (m) => m[1]);
  const have = new Set((files || []).map((f) => f.id));
  const missing = inBody.filter((id) => !have.has(id)).slice(0, 100);
  const extra = missing.length ? (await admin.from('assets').select('id, data, updated_at').eq('brand_id', s.brand_id).in('id', missing)).data || [] : [];
  // Visual-direction attachments (ref) are notes for the designer, not part of the email.
  const list = [...(files || []), ...extra].filter((f) => f.data && !f.data.ref && (f.data.path || f.data.seed));
  const version = await sha256([c.updated_at, b.updated_at, ...list.map((f) => `${f.id}:${f.updated_at}`).sort()].join('|'));
  if (body.since && body.since === version) return reply({ version, same: true });
  const paths = list.map((f) => f.data.path).filter(Boolean);
  const signed = paths.length ? (await admin.storage.from('designs').createSignedUrls(paths, 6 * 3600)).data || [] : [];
  const urlOf = new Map(signed.map((x: any) => [x.path, x.signedUrl]));
  return reply({
    version,
    campaign: { id: c.id, brandId: s.brand_id, ...pick(c.data, CAMPAIGN_FIELDS) },
    brand: { id: b.id, ...pick(b.data, BRAND_FIELDS) },
    assets: list.map((f) => ({
      id: f.id, name: String(f.data.name || ''), type: String(f.data.type || ''), order: f.data.order ?? 0,
      uploadedAt: String(f.data.uploadedAt || ''), seed: f.data.seed || null, variant: f.data.variant === 'B' ? 'B' : 'A', inline: !!f.data.inline,
      url: f.data.path ? urlOf.get(f.data.path) || '' : '',
    })),
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('Not found', 404);
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === 'redeem') return await redeem(body);
    if (body.action === 'view') return await view(body);
    if (body.action === 'signin') return await signin(body);
    const me = await caller(req);
    if (!me) return fail('Sign in to Proof first.', 401);
    if (body.action === 'invite') return await invite(me, body);
    if (body.action === 'link') return await link(me, body);
    if (body.action === 'share') return await share(me, body);
    return fail('Unknown action.');
  } catch (e) {
    console.error('proof failed:', e);
    return fail(e instanceof Error ? e.message : 'Something went wrong.', 500);
  }
});

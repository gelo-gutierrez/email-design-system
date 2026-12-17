'use strict';
/* ==========================================================================
   Cloud: Proof on its own website (Vercel) with Supabase behind it.
   Sign-in, shared data with live updates, brand teams, who's online and
   file storage. When the site has no Supabase settings (opened from a local
   dev server), Cloud stays off and Proof keeps data in this browser.
   ========================================================================== */

const Cloud = (() => {
  const COLS = ['brands', 'campaigns', 'assets', 'comments', 'activity'];
  const BUCKET = 'designs';
  const SIGN_FOR = 6 * 3600;
  const st = {
    on: false, sb: null, auth: null, meId: null, email: '', isOwner: false, peers: [], prefs: {},
    channel: null, presence: null, connectedAt: 0, trackedAt: Date.now(),
  };
  const last = Object.fromEntries([...COLS, 'people'].map((c) => [c, new Map()]));
  const signed = new Map();   // storage path -> { url, exp }
  const texts = new Map();    // asset id -> html text
  const seedUrls = new Map(); // asset id -> blob url of generated sample artwork

  /* ---------- JSON that ignores key order ---------- */
  function stable(v) {
    if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
    return JSON.stringify(v === undefined ? null : v);
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- Item <-> row ---------- */
  function brandOf(col, item) {
    if (col === 'comments') { const c = Store.campaign(item.campaignId); return item.brandId || (c && c.brandId); }
    return item.brandId;
  }
  function toRow(col, item) {
    if (col === 'people') return { name: item.name || '', role: item.role || '', color: item.color || '#0071e3', avatar: item.avatar || null };
    const data = Object.assign({}, item);
    delete data.id;
    if (col === 'brands') { delete data.members; delete data.open; return { id: item.id, data, open: false }; } // teams are invite only
    const row = { id: item.id, brand_id: brandOf(col, item), data };
    if (col === 'activity') row.at = item.at;
    return row;
  }
  function fromRow(col, r) {
    if (col === 'people') return { id: r.id, name: r.name || '', role: r.role || '', color: r.color || '#0071e3', avatar: r.avatar || null, email: r.email || '' };
    const item = Object.assign({ id: r.id }, clone(r.data || {}));
    if (col === 'brands') { item.open = r.open !== false; item.members = membersOf(r.id); }
    else if (!item.brandId && r.brand_id) item.brandId = r.brand_id;
    return item;
  }

  /* ---------- Boot ---------- */
  // The project's address and publishable key. Both are public by design:
  // what each person can see is enforced by the database's access rules.
  const CONFIG = {
    url: 'https://lmdwslhjpxvhdccfzvcx.supabase.co',
    key: 'sb_publishable_aOp3mM3xws5l5kHkIKF16g_VrcImcCw',
  };
  const FN = `${CONFIG.url}/functions/v1/proof`;
  // People still on a brand's team can email themselves a sign-in link (the server checks).
  const EMAIL_SIGN_IN = true;
  /* ---------- Network: never wait forever ---------- */
  // Every request gives up after a while (uploads get longer), so a bad connection shows an error
  // instead of a button that stays greyed out.
  function timedFetch(input, init = {}) {
    if (init.signal) return fetch(input, init);
    const url = String(input && input.url ? input.url : input);
    const upload = /\/storage\/v1\/object\//.test(url) && !/^(GET|HEAD)$/i.test(init.method || 'GET');
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), upload ? 300000 : 25000);
    return fetch(input, Object.assign({}, init, { signal: ctl.signal })).finally(() => clearTimeout(t));
  }
  /** Resolve within ms, or fail: nothing in Proof may wait forever. */
  function within(p, ms) {
    let t;
    return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error('timeout'), { name: 'AbortError' })), ms); })]).finally(() => clearTimeout(t));
  }

  /* ---------- Your sign-in token ----------
     Supabase's sign-in library can lock up while it renews the token (pages left open for an hour or
     more, or several Proof tabs). So it only signs people in; data, files and live updates read the
     token straight from storage, and Proof renews it itself, with a time limit. */
  const noLock = async (_name, _wait, fn) => fn();
  function stored() {
    try {
      const raw = localStorage.getItem(st.auth.storageKey || `sb-${new URL(CONFIG.url).hostname.split('.')[0]}-auth-token`);
      const s = raw && JSON.parse(raw);
      return s && s.access_token ? s : null;
    } catch (e) { return null; }
  }
  let renewing = null;
  /** A valid access token: renewed when it has less than `margin` seconds left. */
  async function token(margin = 90) {
    const s = stored();
    if (!s) return null;
    if ((s.expires_at || 0) * 1000 - Date.now() > margin * 1000) return s.access_token;
    if (!renewing) {
      renewing = within(st.auth.refreshSession({ refresh_token: s.refresh_token }), 10000)
        .then((r) => {
          const t = r && r.data && r.data.session && r.data.session.access_token;
          if (t && st.sb) st.sb.realtime.setAuth(t);
          return t || null;
        })
        .catch(() => null)
        .finally(() => { renewing = null; });
    }
    return (await renewing) || s.access_token;
  }

  function config() {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
    return local && !/[?&]cloud\b/.test(location.search) ? null : CONFIG;
  }

  /** Call Proof's server function, signed in as you when you are. */
  async function call(body) {
    let auth = CONFIG.key;
    if (st.auth) auth = (await token()) || CONFIG.key;
    try {
      const r = await timedFetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.key, Authorization: `Bearer ${auth}` }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      return r.ok ? j : { error: j.error || 'Proof’s server didn’t answer. Try again.' };
    } catch (e) { return { error: e && e.name === 'AbortError' ? 'Proof’s server took too long to answer. Try again.' : 'Couldn’t reach Proof’s server. Check your connection.' }; }
  }

  /** Wake Proof's server before it's needed (it sleeps when idle and takes a few seconds to start). */
  let warmedAt = 0;
  function warm() {
    if (!st.on || Date.now() - warmedAt < 60000) return;
    warmedAt = Date.now();
    timedFetch(FN, { method: 'OPTIONS' }).catch(() => {});
  }

  /** A one-time link (#/join?t=…): trade it for a session. */
  async function redeem() {
    const m = location.hash.match(/^#\/join\?(.*)$/);
    if (!m) return null;
    const q = new URLSearchParams(m[1]);
    const token = q.get('t') || '';
    const th = q.get('th') || '';
    history.replaceState(null, '', `${location.pathname}${location.search}#/calendar`);
    if (th) {
      // From a Supabase email (invite or sign-in): the link carries the one-time hash itself.
      const type = ['invite', 'magiclink', 'signup', 'email'].includes(q.get('type')) ? q.get('type') : 'email';
      let res = await within(st.auth.verifyOtp({ token_hash: th, type }), 15000).catch((e) => ({ error: e }));
      if (res.error && type !== 'email') res = await within(st.auth.verifyOtp({ token_hash: th, type: 'email' }), 15000).catch((e) => ({ error: e }));
      if (res.error) return { linkError: /expired|invalid/i.test(res.error.message) ? 'This email link has expired or was already used. Ask a brand admin to invite you again.' : res.error.message };
      invitedTo(res.data.user);
      return null;
    }
    const r = await call({ action: 'redeem', token });
    if (r.error) return { linkError: r.error };
    let res = await within(st.auth.verifyOtp({ token_hash: r.tokenHash, type: 'magiclink' }), 15000).catch((e) => ({ error: e }));
    if (res.error) res = await within(st.auth.verifyOtp({ token_hash: r.tokenHash, type: 'email' }), 15000).catch((e) => ({ error: e }));
    if (res.error) return { linkError: 'That link couldn’t sign you in. Ask for a new one.' };
    if (r.kind === 'invite') invitedTo(res.data.user);
    history.replaceState(null, '', `${location.pathname}${location.search}${r.kind === 'phone' ? '#/phone' : '#/calendar'}`);
    return null;
  }
  /** Invites record the brand on the person's account; arriving from one opens that brand's welcome. */
  function invitedTo(user) {
    const m = (user && user.user_metadata) || {};
    if (m.brand_id) st.invite = { brandId: m.brand_id, brand: m.brand || '', by: m.invited_by || '' };
  }
  // A link pasted into a tab where Proof is already open only changes the hash.
  window.addEventListener('hashchange', () => { if (/^#\/join\?/.test(location.hash)) location.reload(); });
  const linkFor = (token) => `${location.origin}/#/join?t=${encodeURIComponent(token)}`;

  /** 'local' | 'signed-out' | 'not-invited' | 'ok' | { error } | { linkError } */
  async function boot() {
    const cfg = config();
    if (!cfg) return 'local';
    if (!window.supabase || !window.supabase.createClient) return { error: 'Proof couldn’t load its sign-in library. Check your connection and reload.' };
    // Two clients: one only for signing in, one for data, files and live updates.
    st.auth = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: true, lock: noLock },
      global: { fetch: timedFetch },
    }).auth;
    st.sb = window.supabase.createClient(cfg.url, cfg.key, {
      accessToken: async () => (await token()) || cfg.key,
      global: { fetch: timedFetch },
    });
    const used = await redeem();
    if (used) return used;
    const { data, error } = await within(st.auth.getSession(), 15000).catch((e) => ({ data: {}, error: { message: 'Proof couldn’t check your sign-in. Reload the page.' } }));
    if (/access_token|error_description/.test(location.hash)) history.replaceState(null, '', `${location.pathname}#/calendar`);
    if (error) return { error: error.message };
    if (!data.session) return 'signed-out';
    const w = await st.sb.from('workspace_people').select('user_id').eq('user_id', data.session.user.id).maybeSingle();
    if (w.error) return { error: w.error.message };
    if (!w.data) { st.email = data.session.user.email || ''; return 'not-invited'; }
    st.meId = data.session.user.id;
    st.email = data.session.user.email || '';
    st.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
    // Keep the token fresh in the background (renew with 10 minutes to go), and right away when the tab wakes up.
    setInterval(() => token(600), 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) token(600); });
    await loadAll();
    st.on = true;
    st.connectedAt = Date.now();
    listen();
    startPresence();
    prune();
    setInterval(resign, (SIGN_FOR - 1800) * 1000);
    return 'ok';
  }

  /** Asks the server to email a sign-in link. It only sends one if the email is on a team. */
  async function sendLink(email) {
    const r = await call({ action: 'signin', email });
    return r.error || null;
  }
  async function signOut() { if (st.auth) await within(st.auth.signOut(), 8000).catch(() => {}); try { localStorage.removeItem(st.auth.storageKey); } catch (e) { /* gone already */ } location.reload(); }

  /* ---------- Load ---------- */
  let memberRows = [];
  const wsIds = new Set(); // people added to this workspace
  const waiting = new Map(); // accounts that exist but aren't on any team (e.g. invited from the Supabase dashboard)
  function membersOf(brandId) {
    const m = {};
    memberRows.forEach((r) => { if (r.brand_id === brandId) m[r.user_id] = r.role; });
    return m;
  }
  const must = (res) => { if (res.error) throw new Error(res.error.message); return res.data || []; };

  async function loadAll() {
    const sb = st.sb;
    const [ws, people, owners, brands, members, prefs, campaigns, assets, comments, activity] = await Promise.all([
      sb.from('workspace_people').select('user_id'),
      sb.from('profiles').select('*'),
      sb.from('workspace_owners').select('user_id'),
      sb.from('brands').select('id,data,open'),
      sb.from('brand_members').select('*'),
      sb.from('prefs').select('data').eq('user_id', st.meId).maybeSingle(),
      sb.from('campaigns').select('id,brand_id,data'),
      sb.from('assets').select('id,brand_id,data'),
      sb.from('comments').select('id,brand_id,data'),
      sb.from('activity').select('id,brand_id,data,at').order('at', { ascending: false }).limit(200),
    ]);
    st.isOwner = must(owners).some((o) => o.user_id === st.meId);
    must(ws).forEach((w) => wsIds.add(w.user_id));
    waiting.clear();
    must(people).forEach((p) => { if (!wsIds.has(p.id) && p.email) waiting.set(p.id, { id: p.id, email: p.email }); });
    memberRows = must(members);
    st.prefs = (prefs.data && prefs.data.data) || {};
    const put = (col, rows) => {
      Store.s[col] = rows.map((r) => fromRow(col, r));
      last[col].clear();
      Store.s[col].forEach((it) => last[col].set(it.id, stable(toRow(col, it))));
    };
    put('people', must(people).filter((p) => wsIds.has(p.id)));
    put('brands', must(brands));
    put('campaigns', must(campaigns));
    put('assets', must(assets));
    put('comments', must(comments));
    put('activity', must(activity));
    await signAll();
    Store.s.assets.forEach(loadText);
  }

  /** After joining a team: pull that brand's work (it was hidden before). */
  async function loadBrand(brandId) {
    const sb = st.sb;
    const [campaigns, assets, comments, activity] = await Promise.all(['campaigns', 'assets', 'comments', 'activity'].map((t) => sb.from(t).select(t === 'activity' ? 'id,brand_id,data,at' : 'id,brand_id,data').eq('brand_id', brandId)));
    [['campaigns', campaigns], ['assets', assets], ['comments', comments], ['activity', activity]].forEach(([col, res]) => (res.data || []).forEach((r) => applyRow(col, r, true)));
    await signAll();
    Store.s.assets.forEach(loadText);
    sortActivity();
    Store.emit('brands');
  }
  function dropBrand(brandId, keepBrand) {
    ['campaigns', 'assets', 'comments', 'activity'].forEach((col) => {
      Store.s[col] = Store.s[col].filter((x) => {
        if (brandOf(col, x) !== brandId) return true;
        last[col].delete(x.id);
        return false;
      });
    });
    if (!keepBrand) { Store.s.brands = Store.s.brands.filter((b) => b.id !== brandId); last.brands.delete(brandId); }
  }

  /* ---------- Live updates ---------- */
  function listen() {
    const ch = st.sb.channel('proof-db');
    ['brands', 'brand_members', 'campaigns', 'assets', 'comments', 'activity', 'profiles', 'prefs', 'workspace_people'].forEach((table) => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, (p) => onChange(table, p));
    });
    ch.subscribe();
  }
  async function onChange(table, p) {
    const gone = p.eventType === 'DELETE';
    const row = gone ? p.old : p.new;
    if (!row) return;
    if (table === 'brand_members') {
      memberRows = memberRows.filter((r) => !(r.brand_id === row.brand_id && r.user_id === row.user_id));
      if (!gone) memberRows.push(row);
      const b = Store.brand(row.brand_id);
      if (b) b.members = membersOf(row.brand_id);
      if (row.user_id === st.meId) {
        if (gone) { dropBrand(row.brand_id, b && b.open); toast(`You’re no longer on ${b ? b.name : 'a brand'}’s team`); }
        else if (p.eventType === 'INSERT') {
          if (!b) { const r = await st.sb.from('brands').select('id,data,open').eq('id', row.brand_id).maybeSingle(); if (r.data) applyRow('brands', r.data, true); }
          await loadBrand(row.brand_id);
        }
      }
      Store.emit('brands');
      return;
    }
    if (table === 'profiles') {
      if (gone) { if (waiting.delete(row.id)) Store.emit('brands'); return; }
      if (!wsIds.has(row.id)) { if (row.email && !waiting.has(row.id)) { waiting.set(row.id, { id: row.id, email: row.email }); Store.emit('brands'); } return; }
      applyRow('people', row); return;
    }
    if (table === 'workspace_people') {
      if (!gone) { wsIds.add(row.user_id); if (waiting.delete(row.user_id)) Store.emit('brands'); }
      if (!gone && !Store.s.people.some((x) => x.id === row.user_id)) {
        const r = await st.sb.from('profiles').select('*').eq('id', row.user_id).maybeSingle();
        if (r.data) applyRow('people', r.data);
      }
      return;
    }
    if (table === 'prefs') { if (!gone && row.user_id === st.meId && stable(row.data || {}) !== stable(st.prefs)) { st.prefs = row.data || {}; Store.emit('prefs'); } return; }
    if (gone) { removeRow(table, row.id); return; }
    if (table === 'assets' && row.data && row.data.path) await signPaths([row.data.path]);
    applyRow(table, row);
  }

  function applyRow(col, r, quiet) {
    const arr = Store.s[col];
    const L = last[col];
    const incoming = fromRow(col, r);
    const json = stable(toRow(col, incoming));
    const local = arr.find((x) => x.id === r.id);
    if (!local && L.has(r.id) && !quiet) return; // deleted here; the delete is on its way
    if (local) {
      const lj = stable(toRow(col, local));
      const dirty = L.has(r.id) && lj !== L.get(r.id);
      L.set(r.id, json);
      if (lj === json) return;
      if (dirty) return; // our unsent edit wins on the next save
      Object.keys(local).forEach((k) => { if (k !== 'id') delete local[k]; });
      Object.assign(local, incoming);
    } else {
      L.set(r.id, json);
      arr.push(incoming);
      if (col === 'activity' && !quiet) announce(incoming);
    }
    if (col === 'assets') loadText(incoming);
    if (col === 'activity') sortActivity();
    if (!quiet) Store.emit(col === 'people' ? 'users' : col);
  }
  function removeRow(col, id) {
    const arr = Store.s[col];
    const i = arr.findIndex((x) => x.id === id);
    last[col].delete(id);
    if (i < 0) return;
    arr.splice(i, 1);
    if (col === 'brands') dropBrand(id);
    Store.emit(col);
  }
  const sortActivity = () => Store.s.activity.sort((a, b) => String(b.at).localeCompare(String(a.at)));

  /* ---------- Saving: write what changed, in order, one pass at a time ---------- */
  let flushing = null, again = false;
  function flush() {
    if (!st.on) return;
    if (flushing) { again = true; return; }
    flushing = run().finally(() => { flushing = null; if (again) { again = false; flush(); } });
  }
  async function run() {
    const sb = st.sb;
    const upserts = (col) => {
      const out = [];
      Store.s[col].forEach((item) => {
        const row = toRow(col, item);
        const j = stable(row);
        if (last[col].get(item.id) !== j) out.push({ item, row, j });
      });
      return out;
    };
    const save = async (col, list) => Promise.all(list.map(async ({ item, row, j }) => {
      const { error } = await sb.from(col).upsert(row, { onConflict: 'id' });
      if (error) fail(error, col); else last[col].set(item.id, j);
    }));
    // Your own profile
    const me = Store.s.people.find((p) => p.id === st.meId);
    if (me) {
      const row = toRow('people', me), j = stable(row);
      if (last.people.get(me.id) !== j) {
        const { error } = await sb.from('profiles').update(Object.assign({}, row, { updated_at: new Date().toISOString() })).eq('id', st.meId);
        if (error) fail(error, 'people'); else last.people.set(me.id, j);
      }
    }
    // Parents before children, so every row's brand exists
    await save('brands', upserts('brands'));
    await save('campaigns', upserts('campaigns'));
    await Promise.all(['assets', 'comments', 'activity'].map((c) => save(c, upserts(c))));
    // Deletions: children first
    for (const col of ['activity', 'comments', 'assets', 'campaigns', 'brands']) {
      const ids = new Set(Store.s[col].map((x) => x.id));
      const gone = [...last[col].keys()].filter((id) => !ids.has(id));
      if (!gone.length) continue;
      const { error } = await sb.from(col).delete().in('id', gone);
      if (error) fail(error, col); else gone.forEach((id) => last[col].delete(id));
    }
  }
  let warned = 0;
  function fail(error, col) {
    console.warn(`Proof: couldn’t save ${col}`, error);
    if (Date.now() - warned < 8000) return;
    warned = Date.now();
    if (/row-level security|permission/i.test(error.message)) toast('That change wasn’t saved: you’re not on this brand’s team.');
    else toast('Some changes didn’t save. Check your connection; Proof will retry.');
  }

  /* ---------- Private prefs ---------- */
  let prefsQ = Promise.resolve();
  function setPrefs(patch) {
    st.prefs = Object.assign({}, st.prefs, patch);
    if (!st.on) return;
    const data = clone(st.prefs);
    prefsQ = prefsQ.then(() => st.sb.from('prefs').upsert({ user_id: st.meId, data }, { onConflict: 'user_id' })).catch(() => {});
  }

  /* ---------- Teams ---------- */
  async function memberCall(q, okMsg) {
    const { error } = await q;
    if (error) { toast(/row-level security/i.test(error.message) ? 'You don’t have permission to do that.' : error.message); return false; }
    if (okMsg) toast(okMsg, { icon: 'check' });
    return true;
  }
  async function join(brandId, role = 'member') {
    const ok = await memberCall(st.sb.from('brand_members').insert({ brand_id: brandId, user_id: st.meId, role }));
    if (ok) {
      memberRows.push({ brand_id: brandId, user_id: st.meId, role });
      const b = Store.brand(brandId); if (b) b.members = membersOf(brandId);
      await loadBrand(brandId);
    }
    return ok;
  }
  async function leave(brandId) {
    const b = Store.brand(brandId);
    const ok = await memberCall(st.sb.from('brand_members').delete().eq('brand_id', brandId).eq('user_id', st.meId));
    if (ok) {
      memberRows = memberRows.filter((r) => !(r.brand_id === brandId && r.user_id === st.meId));
      dropBrand(brandId, b && b.open);
      const kept = Store.brand(brandId); if (kept) kept.members = membersOf(brandId);
      Store.emit('brands');
    }
    return ok;
  }
  async function setRole(brandId, userId, role) {
    const ok = await memberCall(st.sb.from('brand_members').update({ role }).eq('brand_id', brandId).eq('user_id', userId));
    if (ok) { memberRows.forEach((r) => { if (r.brand_id === brandId && r.user_id === userId) r.role = role; }); const b = Store.brand(brandId); if (b) b.members = membersOf(brandId); Store.emit('brands'); }
    return ok;
  }
  async function addMember(brandId, userId, role = 'member') {
    const ok = await memberCall(st.sb.from('brand_members').upsert({ brand_id: brandId, user_id: userId, role }, { onConflict: 'brand_id,user_id' }));
    if (ok) { memberRows = memberRows.filter((r) => !(r.brand_id === brandId && r.user_id === userId)); memberRows.push({ brand_id: brandId, user_id: userId, role }); const b = Store.brand(brandId); if (b) b.members = membersOf(brandId); Store.emit('brands'); }
    return ok;
  }
  async function removeMember(brandId, userId) {
    if (userId === st.meId) return leave(brandId);
    const ok = await memberCall(st.sb.from('brand_members').delete().eq('brand_id', brandId).eq('user_id', userId));
    if (ok) { memberRows = memberRows.filter((r) => !(r.brand_id === brandId && r.user_id === userId)); const b = Store.brand(brandId); if (b) b.members = membersOf(brandId); Store.emit('brands'); }
    return ok;
  }
  /** Add someone by email; returns a one-time invite link to send them. */
  async function invite(email, brandId, role) {
    let j;
    try { j = await within(call({ action: 'invite', email, brandId, role }), 20000); }
    catch (e) { return { error: 'Proof’s server took too long to answer. Try again.' }; }
    if (!j || j.error) return j || { error: 'Proof’s server didn’t answer. Try again.' };
    j.link = linkFor(j.token);
    try {
      if (!memberRows.some((m) => m.brand_id === brandId && m.user_id === j.userId)) memberRows.push({ brand_id: brandId, user_id: j.userId, role });
      const b = Store.brand(brandId); if (b) b.members = membersOf(brandId);
      wsIds.add(j.userId);
      waiting.delete(j.userId);
      if (!Store.s.people.some((p) => p.id === j.userId)) {
        const r2 = await st.sb.from('profiles').select('*').eq('id', j.userId).maybeSingle();
        if (r2.data) applyRow('people', r2.data, true);
      }
      Store.emit('brands');
    } catch (e) { /* the live update will bring them in */ }
    return j;
  }
  /** A one-time sign-in link: for yourself on another device or your phone, or for a teammate. */
  async function signinLink(userId, kind = 'signin') {
    const j = await call({ action: 'link', userId, kind });
    if (j.error) return j;
    return { link: linkFor(j.token), expiresIn: j.expiresIn };
  }

  /* ---------- Public phone previews ---------- */
  /** The campaign's view-only phone link: anyone with it can look, no sign-in. reset makes a new one (the old stops working). */
  async function shareLink(campaignId, reset) {
    flush();
    let j = await call({ action: 'share', campaignId, reset: !!reset });
    if (j.error && /isn’t saved yet/.test(j.error)) { await new Promise((r) => setTimeout(r, 1500)); j = await call({ action: 'share', campaignId, reset: !!reset }); }
    if (j.error) return j;
    return { token: j.token, link: `${location.origin}/#/v/${j.token}` };
  }
  /** What a public phone link shows (no sign-in). since: skip the payload when nothing changed. */
  const viewShared = (token, since) => call({ action: 'view', token, since: since || undefined });

  /* ---------- Who's online ---------- */
  function startPresence() {
    const ch = st.sb.channel('proof-presence', { config: { presence: { key: st.meId } } });
    st.presence = ch;
    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState();
      st.peers = Object.entries(state).map(([id, metas]) => {
        const m = metas[metas.length - 1] || {};
        return { id, isMe: id === st.meId, at: m.at || {}, t: m.t || 0 };
      });
      Store.emit('presence');
    });
    ch.subscribe((status) => { if (status === 'SUBSCRIBED') here(); });
  }
  const here = debounce(() => {
    if (!st.presence) return;
    const route = (typeof App !== 'undefined' && App.route) || '';
    const cid = route === 'preview' ? Store.s.ui.previewCampaignId : null;
    st.presence.track({ at: { route, brandId: Store.s.activeBrandId || null, campaignId: cid || null }, t: st.trackedAt }).catch(() => {});
  }, 250);
  /** Everyone online, you first. */
  function online() {
    return st.peers.map((p) => ({ id: p.id, isMe: p.isMe, at: p.at, user: Store.user(p.id) }))
      .sort((a, b) => (b.isMe - a.isMe) || a.user.name.localeCompare(b.user.name));
  }

  /* ---------- Toast new activity from teammates ---------- */
  function announce(a) {
    if (!a || a.actor === st.meId || !Store.isMember(a.brandId)) return;
    if (Date.parse(a.at) < st.connectedAt - 5000) return;
    const n = Notify.describe(a);
    if (n) toast(`${n.who} ${n.what}`, { action: { label: 'View', fn: () => Notify.go(a) } });
  }

  /* ---------- Files ---------- */
  async function signPaths(paths) {
    const need = paths.filter((p) => p && (!signed.has(p) || signed.get(p).exp < Date.now() + 600000));
    if (!need.length) return;
    const { data } = await st.sb.storage.from(BUCKET).createSignedUrls(need, SIGN_FOR);
    (data || []).forEach((d) => { if (d.signedUrl) signed.set(d.path, { url: d.signedUrl, exp: Date.now() + SIGN_FOR * 1000 }); });
  }
  const signAll = () => signPaths(Store.s.assets.map((a) => a.path).filter(Boolean));
  async function resign() { signed.clear(); await signAll(); Store.emit('assets'); }
  function loadText(a) {
    if (!a.path || !/html/.test(a.type) || texts.has(a.id)) return;
    const u = signed.get(a.path);
    if (!u) return;
    texts.set(a.id, '');
    fetch(u.url).then((r) => (r.ok ? r.text() : '')).then((t) => { texts.set(a.id, t); if (t && Store.ready) Store.emit('assets'); }).catch(() => texts.delete(a.id));
  }
  function url(a) {
    if (!a) return '';
    if (a.path) { const s = signed.get(a.path); return s ? s.url : ''; }
    if (a.seed) {
      if (!seedUrls.has(a.id)) {
        const c = Store.campaign(a.campaignId);
        const b = c && Store.brand(c.brandId);
        if (!c || !b) return '';
        seedUrls.set(a.id, URL.createObjectURL(new Blob([designSVG(c, b, a.seed).svg], { type: 'image/svg+xml' })));
      }
      return seedUrls.get(a.id);
    }
    return '';
  }
  async function upload(file, brandId, assetId) {
    const safe = String(file.name || 'file').replace(/[^\w.-]+/g, '-').slice(-80);
    const path = `${brandId}/${assetId}/${safe}`;
    const { error } = await st.sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (error) throw new Error(/row-level security/i.test(error.message) ? 'Only this brand’s team can upload here.' : error.message);
    await signPaths([path]);
    if (/html/.test(file.type)) texts.set(assetId, await file.text());
    return path;
  }
  function forget(a) { if (a && a.path) st.sb.storage.from(BUCKET).remove([a.path]).catch(() => {}); }
  /** The original file from storage, as uploaded (the browser saves it, it doesn't open it). */
  /** Saves the exact bytes that were uploaded, under exactly the name they were uploaded with.
      The file is fetched first and saved from this page, because a link to storage lets the
      storage server name it (it can rewrite characters such as "–" or "é"). */
  async function download(a) {
    const name = fileName(a);
    const save = (href, n) => { const l = document.createElement('a'); l.href = href; if (n) l.download = n; document.body.append(l); l.click(); l.remove(); };
    const busy = (a.size || 0) > 4 * 1024 * 1024 ? toast(`Downloading ${name}…`, { duration: 120000 }) : null;
    try {
      let blob;
      if (a.path) {
        const { data, error } = await st.sb.storage.from(BUCKET).download(a.path);
        if (error || !data) throw error || new Error('no file');
        blob = data;
      } else {
        const u = url(a);
        const r = u && await fetch(u);
        if (!r || !r.ok) throw new Error('no file');
        blob = await r.blob();
      }
      const href = URL.createObjectURL(blob);
      save(href, name);
      setTimeout(() => URL.revokeObjectURL(href), 60000);
    } catch (e) {
      // Fallback: let storage serve it as a download with the same name.
      const { data } = a.path ? await st.sb.storage.from(BUCKET).createSignedUrl(a.path, 300, { download: name }) : { data: null };
      if (data) save(data.signedUrl); else toast('The download didn’t start. Try again.');
    } finally {
      if (busy) busy();
    }
  }

  /** File storage used by the whole workspace (every brand): { bytes, files }, or null. */
  async function usage() {
    try { const { data, error } = await st.sb.rpc('storage_usage'); return error || !data ? null : data; } catch (e) { return null; }
  }

  /* ---------- Housekeeping: activity older than 60 days ---------- */
  async function prune() {
    const cutoff = new Date(Date.now() - 60 * 86400000).toISOString();
    try { await st.sb.from('activity').delete().lt('at', cutoff); } catch (e) { /* not important */ }
  }

  return {
    boot, sendLink, signOut, flush, setPrefs, here, online, url, upload, forget, download, usage,
    join, leave, setRole, addMember, removeMember, invite, signinLink, shareLink, viewShared,
    text: (id) => texts.get(id) || '',
    get emailSignIn() { return EMAIL_SIGN_IN; },
    get on() { return st.on; },
    get meId() { return st.meId; },
    get email() { return st.email; },
    get isOwner() { return st.isOwner; },
    /** The brand invite you signed in from (not the send-invite function above). */
    get pendingInvite() { return st.invite || null; },
    /** Owner only: accounts with no team yet, so they can be added in one click. */
    get waiting() { return st.isOwner ? [...waiting.values()].filter((w) => w.id !== st.meId) : []; },
    warm,
    get prefs() { return st.prefs; },
  };
})();

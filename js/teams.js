'use strict';
/* ==========================================================================
   People: sign-in, welcome + team picker, joining teams, notifications,
   who's online, and the phone view.
   ========================================================================== */

/* ---------- Photo shell shared by every screen before the app opens ---------- */
const Gate = {
  logo: '<img class="si-logo" src="img/signin/proof-logo.svg" width="64" height="64" alt="Proof">',
  open() {
    const app = $('#app');
    app.className = 'app app-gate app-si';
    app.removeAttribute('aria-busy');
    return app;
  },
  page(body) {
    return `<main class="si">
      <img class="si-bg" src="img/signin/meadow-1440.jpg" srcset="img/signin/meadow-900.jpg 900w, img/signin/meadow-1440.jpg 1440w, img/signin/meadow-2560.jpg 2560w" sizes="max(100vw, 145vh)" alt="" fetchpriority="high" decoding="async">
      <div class="si-col">${body}</div>
      <p class="si-foot">Proof · Email Marketing System</p>
    </main>`;
  },
  head(mark, title, sub) {
    return `<div class="si-head">${mark}<div class="si-titles"><h1>${title}</h1>${sub ? `<p class="si-sub">${sub}</p>` : ''}</div></div>`;
  },
};

/* ---------- Sign in (email link, no password) ---------- */
const SignIn = {
  show(o = {}) {
    const app = Gate.open();
    const draw = (sentTo) => {
      const tip = (img, b, t) => `<li><img class="si-ic" src="img/signin/${img}.svg" width="29" height="29" alt=""><p><b>${b}</b> ${t}</p></li>`;
      app.innerHTML = Gate.page(`
          <div class="si-head">
            ${Gate.logo}
            ${sentTo ? `
            <div class="si-titles">
              <h1>Check your email</h1>
              <p class="si-sub">If <b>${esc(sentTo)}</b> is on a Proof team, a sign-in link is on its way. Open it on this device.</p>
            </div>
          </div>
          <ul class="si-tips">
            ${tip('envelope', 'Nothing yet?', 'It can take a minute. Check your spam folder too.')}
            ${tip('users', 'Not on a team any more?', 'Proof only signs in people on a brand’s team. Ask a brand admin to invite you again.')}
          </ul>
          <button type="button" class="si-btn ghost" data-again>Use a different email</button>` : Cloud.emailSignIn ? `
            <div class="si-titles">
              <h1>Sign in to Proof</h1>
              <p class="si-sub">Enter your email and we’ll send you a sign-in link. No password needed.</p>
            </div>
          </div>
          <form class="si-form" novalidate>
            <label class="sr-only" for="gate-email">Email</label>
            <input class="si-input" id="gate-email" type="email" autocomplete="email" inputmode="email" placeholder="you@company.com" required>
            <p class="si-err" role="alert" ${o.error ? '' : 'hidden'}>${esc(o.error || '')}</p>
            <button type="submit" class="si-btn">Email me a sign-in link</button>
          </form>
          <ul class="si-tips">
            ${tip('envelope', 'New to the team?', 'Open the invite link a brand admin sent you.')}
            ${tip('users', 'Not on a team any more?', 'A brand admin needs to invite you again.')}
          </ul>` : `
            <div class="si-titles">
              <h1>Sign in to Proof</h1>
              <p class="si-sub">Proof signs you in with a private link, no password.</p>
            </div>
          </div>
          ${o.error ? `<p class="si-err" role="alert">${esc(o.error)}</p>` : ''}
          <ul class="si-tips">
            ${tip('envelope', 'New to the team?', 'Open the invite link a brand admin sent you.')}
            ${tip('device', 'Already in on another device?', 'There, go to Account Settings › Sign in on another device and scan the code.')}
            ${tip('users', 'Lost your link?', 'Ask a brand admin. They can make you a new one from Account Settings › Team.')}
          </ul>`}`);
      const again = app.querySelector('[data-again]');
      if (again) again.onclick = () => draw();
      const form = app.querySelector('form');
      if (!form) return;
      const input = form.querySelector('input');
      const err = form.querySelector('.si-err');
      if (!o.error) requestAnimationFrame(() => input.focus());
      o = {};
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = input.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Enter a valid email address.'; err.hidden = false; input.focus(); return; }
        const btn = form.querySelector('button');
        btn.disabled = true; btn.textContent = 'Sending…';
        const problem = await Cloud.sendLink(email);
        if (problem) { err.textContent = problem; err.hidden = false; btn.disabled = false; btn.textContent = 'Email me a sign-in link'; return; }
        draw(email);
      });
    };
    draw();
  },
  notInvited() {
    const app = Gate.open();
    app.innerHTML = Gate.page(`${Gate.head(Gate.logo, 'You’re not on a team yet', `You’re signed in as <b>${esc(Cloud.email)}</b>, but you’re not on a brand’s team yet.`)}
      <ul class="si-tips">
        <li><img class="si-ic" src="img/signin/users.svg" width="29" height="29" alt=""><p><b>Ask to be added.</b> The person who invited you can add you in Proof, under Account Settings › Team. Then reload this page.</p></li>
      </ul>
      <div class="si-actions"><button type="button" class="si-btn" data-reload>Reload</button><button type="button" class="si-btn ghost" data-out>Sign out</button></div>`);
    app.querySelector('[data-out]').onclick = () => Cloud.signOut();
    app.querySelector('[data-reload]').onclick = () => location.reload();
  },
  fatal(message) {
    const app = Gate.open();
    app.innerHTML = Gate.page(`${Gate.head(Gate.logo, 'Proof can’t start', esc(message))}
      <div class="si-actions"><button type="button" class="si-btn" data-retry>Try again</button></div>`);
    app.querySelector('[data-retry]').onclick = () => location.reload();
  },
};

/* ---------- Welcome: your details, then the teams you're on ---------- */
const Onboard = {
  needed() { return Cloud.on && (!Store.myBrands().length || !(Store.meRaw() || {}).name); },
  show(done) {
    if (!Store.isOwner()) { this.invited(done); return; }
    const app = Gate.open();
    const me = Store.meRaw() || {};
    const picked = new Set(Store.myBrands().map((b) => b.id));
    const draw = () => {
      const brands = Store.s.brands.slice().sort((a, b) => a.name.localeCompare(b.name));
      app.innerHTML = Gate.page(`${Gate.head(Gate.logo, 'Welcome to Proof', 'Tell your team who you are, then pick the brands you work on.')}
        <form class="si-form" novalidate>
          <div class="si-panel">
          <div class="ob-fields">
            <label class="fld"><span class="fld-top"><span class="fld-label">Your name</span></span><input class="input" name="name" value="${esc(me.name || '')}" placeholder="Alex Morgan" autocomplete="name" required></label>
            <label class="fld"><span class="fld-top"><span class="fld-label">Role</span></span><input class="input" name="role" value="${esc(me.role || '')}" placeholder="Email Designer"></label>
          </div>
          <div class="ob-h"><h2>Your teams</h2><span>${brands.length ? 'Choose all that apply' : ''}</span></div>
          ${brands.length ? `<div class="ob-teams">${brands.map((b) => {
            const mine = Store.isMember(b.id);
            const locked = !mine && !b.open && !Store.isOwner();
            const team = Store.members(b.id);
            return `<label class="ob-team${locked ? ' locked' : ''}">
              <input type="checkbox" value="${esc(b.id)}" ${picked.has(b.id) ? 'checked' : ''} ${locked || mine ? 'disabled' : ''}>
              ${avatar(b, 36, { square: true, max: 1 })}
              <span class="ob-team-t"><b>${esc(b.name)}</b><span>${mine ? 'You’re on this team' : locked ? 'Invite only · ask an admin' : `${plural(team.length, 'person', 'people')}`}</span></span>
              <span class="ob-team-av">${team.slice(0, 3).map((u) => avatar(u, 22)).join('')}</span>
              <span class="ob-check" aria-hidden="true">${icon('check', 14)}</span>
            </label>`;
          }).join('')}</div>` : `<div class="ob-empty">No brands yet. Create the first one, or start with a sample brand to look around.</div>`}
          <div class="ob-alt">
            <button type="button" class="btn btn-secondary sm" data-new>${icon('plus', 14)}Create a brand</button>
            ${!brands.length ? `<button type="button" class="btn btn-ghost sm" data-sample>Start with a sample brand</button>` : ''}
          </div>
          </div>
          <p class="si-err" role="alert" hidden></p>
          <button type="submit" class="si-btn">Continue</button>
        </form>`);
      const form = app.querySelector('form');
      const err = form.querySelector('.si-err');
      const say = (t) => { err.textContent = t; err.hidden = !t; };
      form.addEventListener('change', (e) => { if (e.target.type === 'checkbox') { if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); } });
      form.querySelector('[data-new]').onclick = () => { keep(); BrandDialog.open({ onDone: (b) => { picked.add(b.id); draw(); } }); };
      const sample = form.querySelector('[data-sample]');
      if (sample) sample.onclick = () => { keep(); addSample(); picked.add(Store.s.activeBrandId); draw(); };
      const keep = () => { me.name = form.name.value.trim(); me.role = form.role.value.trim(); };
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        keep();
        if (!me.name) { say('Add your name so your team knows who’s commenting.'); form.name.focus(); return; }
        if (!picked.size) { say('Pick at least one team, or create a brand.'); return; }
        const btn = form.querySelector('[type="submit"]');
        btn.disabled = true; btn.textContent = 'Joining…';
        Store.updateMe({ name: me.name, role: me.role });
        for (const id of picked) if (!Store.isMember(id)) await Store.joinBrand(id);
        if (!Store.myBrands().length) { btn.disabled = false; btn.textContent = 'Continue'; say('Couldn’t join those teams. Try again.'); return; }
        if (!Store.isMember(Store.s.activeBrandId)) Store.s.activeBrandId = Store.myBrands()[0].id;
        Store.setPrefs({ readAt: new Date().toISOString() });
        done();
      });
    };
    draw();
  },
};

/* ---------- Teammates: accept the invite (and sign up the first time) ----------
   Brands belong to the workspace owner. Teammates only join the teams they're invited to. */
Onboard.invited = function (done) {
  const app = Gate.open();
  const me = Store.meRaw() || {};
  const inv = Cloud.pendingInvite;
  const teams = Store.myBrands();
  const b = (inv && Store.brand(inv.brandId)) || Store.brand() || teams[0];
  if (!b) {
    app.innerHTML = Gate.page(`${Gate.head(Gate.logo, 'You’re not on a team yet', `You’re signed in as <b>${esc(Cloud.email)}</b>.`)}
      <ul class="si-tips">
        <li><img class="si-ic" src="img/signin/envelope.svg" width="29" height="29" alt=""><p><b>Ask to be added.</b> The person who invited you can add you to a brand. Then open the email they send.</p></li>
      </ul>
      <div class="si-actions"><button type="button" class="si-btn ghost" data-out>Sign out</button></div>`);
    app.querySelector('[data-out]').onclick = () => Cloud.signOut();
    return;
  }
  const isNew = !me.name;
  const by = inv && inv.brandId === b.id && inv.by ? `<b>${esc(inv.by)}</b> invited you to the <b>${esc(b.name)}</b> team on Proof.` : `You’re on the <b>${esc(b.name)}</b> team on Proof.`;
  const others = teams.filter((t) => t.id !== b.id);
  app.innerHTML = Gate.page(`${Gate.head(`<div class="si-brand" aria-hidden="true">${avatar(b, 64, { square: true, max: 1 })}</div>`, isNew ? `Join ${esc(b.name)}` : `You’re invited to ${esc(b.name)}`, `${by} ${isNew ? 'Add your name so the team knows who’s commenting.' : 'Accept to open its calendar, previews and tasks.'}`)}
    <form class="si-form" novalidate>
      ${isNew ? `<div class="si-panel"><div class="ob-fields">
        <label class="fld"><span class="fld-top"><span class="fld-label">Your name</span></span><input class="input" name="name" placeholder="Alex Morgan" autocomplete="name" required></label>
        <label class="fld"><span class="fld-top"><span class="fld-label">Role</span></span><input class="input" name="role" placeholder="Email Designer"></label>
      </div>
      <div class="si-acct"><img src="img/signin/envelope.svg" width="20" height="20" alt=""><span>Your account: <b>${esc(Cloud.email)}</b></span></div></div>` : ''}
      ${others.length ? `<p class="si-also">You’re also on ${others.map((t) => esc(t.name)).join(', ')}.</p>` : ''}
      <p class="si-err" role="alert" hidden></p>
      <button type="submit" class="si-btn">${isNew ? `Join ${esc(b.name)}` : 'Accept invite'}</button>
    </form>`);
  const form = app.querySelector('form');
  const err = form.querySelector('.si-err');
  if (isNew) requestAnimationFrame(() => form.name.focus());
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isNew) {
      const name = form.name.value.trim();
      if (!name) { err.textContent = 'Add your name so your team knows who’s commenting.'; err.hidden = false; form.name.focus(); return; }
      Store.updateMe({ name, role: form.role.value.trim() });
      Store.setPrefs({ readAt: new Date().toISOString() });
    }
    Store.s.activeBrandId = b.id;
    done();
    toast(`Welcome to ${b.name}`);
  });
};

function addSample() {
  const { brand, campaigns, assets } = Seed.sample();
  const b = Store.addBrand(brand);
  campaigns.forEach((c) => Store.s.campaigns.push(Object.assign(c, { brandId: b.id })));
  assets.forEach((a) => Store.s.assets.push(Object.assign(a, { brandId: b.id })));
  Store.commit('campaigns');
  return b;
}

/* ---------- Join another team ---------- */
const JoinDialog = {
  open() {
    const content = h('<div class="bd"></div>');
    const m = Modal.open({ content, className: 'upload', label: 'Join a team' });
    const draw = () => {
      const others = Store.s.brands.filter((b) => !Store.isMember(b.id)).sort((a, b) => a.name.localeCompare(b.name));
      content.innerHTML = `
        <header class="upd-head"><h2>Join a team</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></header>
        ${others.length ? `<div class="jd-list">${others.map((b) => {
          const can = b.open || Store.isOwner();
          return `<div class="jd-row">${avatar(b, 34, { square: true, max: 1 })}<span class="ob-team-t"><b>${esc(b.name)}</b><span>${can ? plural(Store.members(b.id).length, 'person', 'people') : 'Invite only · ask an admin'}</span></span>${can ? `<button type="button" class="btn btn-secondary sm" data-join="${esc(b.id)}">Join</button>` : `<span class="jd-lock">${icon('lock', 14)}</span>`}</div>`;
        }).join('')}</div>` : '<p class="muted">You’re on every team in this workspace.</p>'}`;
    };
    draw();
    content.addEventListener('click', async (e) => {
      if (e.target.closest('[data-close]')) { m.close(); return; }
      const j = e.target.closest('[data-join]');
      if (j) {
        j.disabled = true; j.textContent = 'Joining…';
        if (await Store.joinBrand(j.dataset.join)) { m.close(); App.switchBrand(j.dataset.join); }
        else draw();
      }
    });
  },
};

/* ---------- Notifications ---------- */
const Notify = {
  describe(a) {
    const who = Store.user(a.actor).name;
    const c = a.campaignId && Store.campaign(a.campaignId);
    const title = c ? (c.title || 'Untitled') : 'a deleted campaign';
    const b = Store.brand(a.brandId);
    const brand = b ? b.name : 'a brand';
    const what = {
      comment: `commented on ${title}`,
      reply: `replied on ${title}`,
      task: `added ${c ? title : 'a task'}`,
      status: `moved ${title} to ${statusLabel(a.status)}`,
      upload: `uploaded ${plural(a.count || 1, 'file')} to ${title}`,
      library: `added ${plural(a.count || 1, 'file')} to the ${brand} Brand Library`,
      join: `joined the ${brand} team`,
      added: `added ${Store.user(a.ref).name} to ${brand}`,
      assign: a.ref === a.actor ? `is designing ${title}` : `made ${Store.user(a.ref).name} the designer of ${title}`,
    }[a.type];
    if (a.type === 'assign' && a.ref === Store.meId && a.actor !== Store.meId) return { who, what: `assigned you to design ${title}`, title, brand, mention: true };
    const mentioned = (a.type === 'comment' || a.type === 'reply') && Array.isArray(a.mentions) && a.mentions.includes(Store.meId);
    if (mentioned) return { who, what: `mentioned you on ${title}`, title, brand, mention: true };
    return what ? { who, what, title, brand } : null;
  },
  list() { return Store.s.activity.filter((a) => a.actor !== Store.meId && Store.isMember(a.brandId) && this.describe(a)); },
  readAt() { return Store.prefs().readAt || ''; },
  unread() { const r = this.readAt(); return this.list().filter((a) => a.at > r).length; },
  go(a) {
    if (a.brandId !== Store.s.activeBrandId && Store.isMember(a.brandId)) App.switchBrand(a.brandId, { quiet: true });
    const c = a.campaignId && Store.campaign(a.campaignId);
    if (!c) { if (a.type === 'join' || a.type === 'added') location.hash = '#/settings'; if (a.type === 'library') location.hash = '#/assets'; return; }
    if (a.type === 'task' || a.type === 'status') { CampaignModal.open(c.sendDate, c.id); return; }
    App.openPreview(c.id);
    if ((a.type === 'comment' || a.type === 'reply') && a.ref) setTimeout(() => PreviewView.focus(a.ref), 380);
  },
  open(anchor) {
    const since = this.readAt();
    const el = h('<div class="nt" role="dialog" aria-label="Notifications"></div>');
    const draw = () => {
      const items = this.list().slice(0, 60);
      el.innerHTML = `
        <header class="nt-h"><h2>Notifications</h2>${items.length ? '<button type="button" class="link-btn" data-readall>Mark all as read</button>' : ''}</header>
        <div class="nt-list">${items.length ? items.map((a) => {
          const n = this.describe(a);
          const u = Store.user(a.actor);
          const unread = a.at > since;
          return `<button type="button" class="nt-i${unread ? ' unread' : ''}" data-n="${esc(a.id)}">
            ${avatar(u, 32)}
            <span class="nt-t"><span class="nt-l"><b>${esc(n.who)}</b> ${esc(n.what)}</span>${a.text ? `<span class="nt-q">${Mention.render(a.text, a.brandId)}</span>` : ''}<span class="nt-m">${esc(n.brand)} · ${esc(Dates.relative(a.at))}</span></span>
            ${unread ? '<i class="nt-dot" aria-label="Unread"></i>' : ''}
          </button>`;
        }).join('') : `<div class="nt-empty">${icon('bell', 26)}<b>You’re all caught up</b><span>Comments, new tasks and uploads from your teams show up here.</span></div>`}</div>`;
    };
    draw();
    const p = Pop.toggle(anchor, el, { placement: 'bottom-end', className: 'pop-nt', offset: 8 });
    if (!p) return;
    Store.setPrefs({ readAt: new Date().toISOString() });
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-readall]')) { el.querySelectorAll('.nt-i.unread').forEach((x) => { x.classList.remove('unread'); const d = x.querySelector('.nt-dot'); if (d) d.remove(); }); return; }
      const i = e.target.closest('[data-n]');
      if (!i) return;
      const a = Store.s.activity.find((x) => x.id === i.dataset.n);
      p.close('select');
      $('#app').classList.remove('nav-open');
      if (a) this.go(a);
    });
  },
};

/* ---------- Who's online ---------- */
const Here = {
  where(p) {
    const at = p.at || {};
    if (at.brandId && !Store.isMember(at.brandId)) return 'On another brand';
    const names = { calendar: 'Calendar', preview: 'Preview', todo: 'To-Do', assets: 'Assets', settings: 'Settings', phone: 'Phone preview' };
    const c = at.campaignId && Store.campaign(at.campaignId);
    const b = at.brandId && Store.brand(at.brandId);
    const place = [names[at.route] || 'Proof', c ? c.title || 'Untitled' : ''].filter(Boolean).join(' · ');
    return b && b.id !== Store.s.activeBrandId ? `${b.name} · ${place}` : place;
  },
  stack() {
    if (!Cloud.on) return '';
    const list = Cloud.online();
    if (!list.length) return '';
    const shown = list.slice(0, 5);
    return `<button type="button" class="sb-here" data-here aria-haspopup="dialog" aria-label="${plural(list.length, 'person', 'people')} online">
      <span class="sb-here-av">${shown.map((p) => `<span class="here-av">${avatar(p.user, 24)}</span>`).join('')}${list.length > 5 ? `<span class="here-more">+${list.length - 5}</span>` : ''}</span>
      <span class="sb-here-t">${list.length === 1 ? 'Only you' : `${list.length} online`}</span>
    </button>`;
  },
  open(anchor) {
    const el = h('<div class="hr" role="dialog" aria-label="Online now"></div>');
    const draw = () => {
      el.innerHTML = `<div class="hr-h">Online now</div>${Cloud.online().map((p) => `
        <button type="button" class="hr-i" data-follow="${esc(p.id)}" ${p.isMe ? 'disabled' : ''}>
          <span class="here-av">${avatar(p.user, 30)}</span>
          <span class="hr-t"><b>${esc(p.user.name)}${p.isMe ? ' <span class="muted">(you)</span>' : ''}</b><span>${esc(this.where(p))}</span></span>
          ${p.isMe ? '' : `<span class="hr-go">${icon('chevronRight', 14)}</span>`}
        </button>`).join('')}`;
    };
    draw();
    const p = Pop.toggle(anchor, el, { placement: window.innerWidth < 900 ? 'top-start' : 'right-end', className: 'pop-hr', offset: 8 });
    if (!p) return;
    this.redraw = draw;
    el.addEventListener('click', (e) => {
      const f = e.target.closest('[data-follow]');
      if (!f) return;
      const peer = Cloud.online().find((x) => x.id === f.dataset.follow);
      p.close('select');
      $('#app').classList.remove('nav-open');
      if (peer) this.follow(peer);
    });
  },
  follow(peer) {
    const at = peer.at || {};
    if (at.brandId && !Store.isMember(at.brandId)) { toast(`${peer.user.name} is on a brand you’re not part of.`); return; }
    if (at.brandId && at.brandId !== Store.s.activeBrandId) App.switchBrand(at.brandId, { quiet: true });
    if (at.route === 'preview' && at.campaignId && Store.campaign(at.campaignId)) { App.openPreview(at.campaignId); return; }
    if (at.route && at.route !== 'phone' && App.views[at.route]) location.hash = `#/${at.route}`;
  },
};

/* ---------- Phone: the campaign you're sharing, full-screen Gmail ---------- */
const PhoneView = (() => {
  let main = null, gm = null, cid = null, surface = null;
  const pick = () => (window.innerWidth < 700 ? 'phone' : window.innerWidth < 1100 ? 'tablet' : 'desktop');
  const share = () => Store.prefs().phone || {};
  const dark = () => { const t = share().theme || 'auto'; return t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); };
  const target = () => Store.campaign(share().campaignId) || Store.campaign(Store.s.ui.previewCampaignId) || Store.defaultCampaign();
  function ctx(c) { return { surface, dark: dark(), bare: true, campaign: Store.shown(c), brand: Store.brand(c.brandId), source: Store.designSource(c), account: Store.me() }; }
  function render(m) {
    main = m;
    const c = target();
    document.body.classList.toggle('phone-dark', dark());
    if (!c) { main.innerHTML = `<div class="phone-wait">${icon('phone', 26)}<h1>Nothing to show yet</h1><p>Open a campaign in Proof’s Preview on your computer, then choose On phone.</p></div>`; gm = null; return; }
    surface = pick();
    cid = c.id;
    main.innerHTML = '<div class="phone-host"></div>';
    gm = Gmail.mount(main.firstElementChild, ctx(c), { view: share().view === 'inbox' ? 'inbox' : 'message', openId: 'campaign' });
    abSwitch(c);
  }
  function update() {
    const c = target();
    if (!c || !gm || c.id !== cid || pick() !== surface) { render(main); return; }
    document.body.classList.toggle('phone-dark', dark());
    gm.update(ctx(c));
    abSwitch(c);
  }
  // A/B test: a floating A | B switch over the email.
  function abSwitch(c) {
    let el = main.querySelector('.ab-float');
    if (!c.ab) { if (el) el.remove(); return; }
    if (!el) {
      el = h('<div class="ab-float" role="radiogroup" aria-label="A/B version"><button type="button" role="radio" data-v="A">A</button><button type="button" role="radio" data-v="B">B</button></div>');
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); const cc = target(); if (b && cc && b.dataset.v !== Store.variant(cc)) { Store.setVariant(cc.id, b.dataset.v); gm.update(ctx(cc)); abSwitch(cc); } });
      main.append(el);
    }
    el.querySelectorAll('[data-v]').forEach((b) => { const on = b.dataset.v === Store.variant(c); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  }
  window.addEventListener('resize', debounce(() => { if (App.route === 'phone' && pick() !== surface) render(main); }, 200));
  return { render, update, destroy() { document.body.classList.remove('phone-dark'); gm = null; } };
})();

/* ---------- One-time links: invites, other devices ---------- */
const LinkDialog = {
  /** o: { title, lead, link, note, qr } */
  open(o) {
    const content = h('<div class="bd ld"></div>');
    const m = Modal.open({ content, className: 'upload ld-modal', label: o.title });
    content.innerHTML = `
      <header class="upd-head"><h2>${esc(o.title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></header>
      ${o.lead ? `<p class="ld-lead">${o.lead}</p>` : ''}
      ${o.qr ? `<div class="ld-qr">${QR.svg(o.link, { size: 180, margin: 3 })}</div>` : ''}
      <div class="psh-link"><input type="text" readonly value="${esc(o.link)}" aria-label="Link"><button type="button" class="btn btn-primary sm" data-copy>Copy link</button></div>
      ${o.note ? `<p class="ld-note">${icon('lock', 13)}<span>${esc(o.note)}</span></p>` : ''}`;
    content.addEventListener('click', async (e) => {
      if (e.target.closest('[data-close]')) { m.close(); return; }
      const c = e.target.closest('[data-copy]');
      if (!c) return;
      const input = content.querySelector('input');
      try { await navigator.clipboard.writeText(input.value); } catch (err) { input.select(); document.execCommand('copy'); }
      c.textContent = 'Copied';
      setTimeout(() => { c.textContent = 'Copy link'; }, 1600);
    });
    requestAnimationFrame(() => { const i = content.querySelector('input'); i.focus(); i.select(); });
  },
  async forUser(userId) {
    const me = userId === Store.meId;
    const u = Store.user(userId);
    const r = await Cloud.signinLink(me ? null : userId, 'signin');
    if (r.error) { toast(r.error); return; }
    this.open(me
      ? { title: 'Sign in on another device', lead: 'Open this link, or scan the code, on the computer or phone you want to use.', link: r.link, qr: true, note: 'Works once, for 7 days. It signs in as you, so don’t share it.' }
      : { title: `Sign-in link for ${u.name}`, lead: `Send this to ${esc(u.name)} however you like: Slack, email, text.`, link: r.link, note: 'Works once, for 7 days. It signs in as them, so only send it to them.' });
  },
};

'use strict';
/* ==========================================================================
   Open on phone: a QR code anyone can scan. It opens a view-only, full-screen
   Gmail preview of this campaign (#/v/<token>). No Proof account needed.
   The link stays the same for the campaign and shows its latest copy and
   design; "New link" turns the old one off.
   ========================================================================== */

const PhoneShare = (() => {
  const share = () => Store.prefs().phone || {};
  const links = new Map(); // campaignId → link, for this visit

  function campaign() { return Store.campaign(Store.s.ui.previewCampaignId) || Store.defaultCampaign(); }
  const withTheme = (link, theme) => (theme && theme !== 'auto' ? `${link}?theme=${theme}` : link);

  function open() {
    const content = h('<div class="psh"></div>');
    const m = Modal.open({ content, className: 'psh-modal', label: 'Open on a phone' });
    const c = campaign();
    let link = c ? links.get(c.id) || '' : '';
    let failed = '', busy = false;
    const head = `<header class="psh-head"><h2>Open on a phone</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></header>`;
    const draw = () => {
      if (!Cloud.on) {
        content.innerHTML = `${head}
          <div class="psh-off">
            <span class="psh-off-ic">${icon('phone', 24)}</span>
            <h3>Available on Proof’s website</h3>
            <p>This copy of Proof is running only on this computer, so phones can’t reach it. On Proof’s website, anyone can scan the code here to see this email on their phone.</p>
          </div>`;
        return;
      }
      const theme = share().theme || 'auto';
      const full = link ? withTheme(link, theme) : '';
      content.innerHTML = `${head}
        <div class="psh-body">
          ${full ? `<div class="psh-qr">${QR.svg(full, { size: 196, margin: 3 })}</div>` : `<div class="psh-qr wait">${failed ? esc(failed) : 'Making the code…'}</div>`}
          <div class="psh-side">
            <ol class="psh-steps">
              <li>Anyone can point their phone’s Camera at the code.</li>
              <li>The email opens full screen, as it looks in Gmail. No Proof account or sign-in.</li>
              <li>It always shows the latest copy and design.</li>
            </ol>
            <div class="psh-field">
              <span class="psh-label">Appearance on phone</span>
              <div class="seg sm" data-seg="theme" role="radiogroup" aria-label="Appearance on phone">
                ${[['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button type="button" class="seg-item${theme === v ? ' on' : ''}" data-v="${v}" role="radio" aria-checked="${theme === v}">${l}</button>`).join('')}
              </div>
            </div>
          </div>
        </div>
        ${full ? `<div class="psh-link"><input type="text" readonly value="${esc(full)}" aria-label="Preview link"><button type="button" class="btn btn-primary sm" data-copy>Copy link</button></div>` : ''}
        <p class="ld-note psh-note">${icon('eye', 13)}<span>Anyone with this code or link can view this email, but can’t edit or comment. ${link ? '<button type="button" class="link-btn" data-reset>Turn off and make a new link</button>' : ''}</span></p>
        <footer class="psh-foot">
          <span class="psh-status live"><i></i>Live · updates as you edit</span>
          <span class="psh-what">Showing <b>${esc(c ? c.title || 'Untitled' : '')}</b></span>
        </footer>`;
    };
    const make = async (reset) => {
      if (!c || busy) return;
      busy = true; failed = '';
      if (reset) { link = ''; draw(); }
      const r = await Cloud.shareLink(c.id, reset);
      busy = false;
      if (r.error) failed = r.error; else { link = r.link; links.set(c.id, link); }
      if (!m.closed) draw();
      if (reset && !r.error) toast('New link ready. The old code no longer works.', { icon: 'check' });
    };
    draw();
    if (Cloud.on && !link) make(false);
    content.addEventListener('click', async (e) => {
      const t = e.target;
      if (t.closest('[data-close]')) { m.close(); return; }
      const th = t.closest('[data-seg="theme"] .seg-item');
      if (th) { Store.setPrefs({ phone: Object.assign({}, share(), { theme: th.dataset.v }) }); draw(); return; }
      const cp = t.closest('[data-copy]');
      if (cp) {
        const input = content.querySelector('.psh-link input');
        try { await navigator.clipboard.writeText(input.value); } catch (err) { input.select(); document.execCommand('copy'); }
        cp.textContent = 'Copied';
        setTimeout(() => { if (cp.isConnected) cp.textContent = 'Copy link'; }, 1600);
        return;
      }
      if (t.closest('[data-reset]')) {
        const ok = await confirmDialog({ title: 'Make a new link?', message: 'The current code and link stop working right away. Anyone who has it will need the new one.', confirmLabel: 'Make new link', danger: false });
        if (ok) make(true);
      }
    });
  }

  /** Kept for phones signed in to #/phone: they follow the campaign open in Preview. */
  const touch = debounce(() => {
    if (!Cloud.on || !share().on) return;
    const c = campaign();
    if (c && share().campaignId !== c.id) Store.setPrefs({ phone: Object.assign({}, share(), { campaignId: c.id, view: Store.s.ui.gview || 'message' }) });
  }, 400);

  return { open, touch };
})();

/* ---------- The public phone page (#/v/<token>): view only, no sign-in ---------- */
const PublicPhone = (() => {
  let token = '', version = '', data = null, gm = null, surface = null, timer = 0, lastFull = 0, gone = false;
  const texts = new Map();
  const seeds = new Map();
  const POLL = 6000, FULL = 2 * 3600 * 1000; // re-sign file links well before they expire (6 h)
  const pick = () => (window.innerWidth < 700 ? 'phone' : window.innerWidth < 1100 ? 'tablet' : 'desktop');
  const params = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const dark = () => { const t = params().get('theme') || 'auto'; return t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); };
  const viewer = { id: 'viewer', name: 'You', color: '#5f6368' };
  let variant = '';
  const ab = () => !!(data && data.campaign.ab);
  const ver = () => (ab() ? (variant || (params().get('version') === 'B' ? 'B' : 'A')) : 'A');

  function shell() {
    const app = $('#app');
    app.className = 'app app-phone app-public';
    app.innerHTML = '<div class="main-col"><main class="main" id="main" data-view="phone"></main></div>';
    app.removeAttribute('aria-busy');
    return $('#main');
  }
  function wait(title, text) {
    gm = null;
    document.body.classList.remove('phone-dark');
    shell().innerHTML = `<div class="phone-wait">${proofMark(44)}<h1>${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}</div>`;
  }

  function fileUrl(a) {
    if (a.url) return a.url;
    if (!a.seed) return '';
    if (!seeds.has(a.id)) seeds.set(a.id, URL.createObjectURL(new Blob([designSVG(data.campaign, data.brand, a.seed).svg], { type: 'image/svg+xml' })));
    return seeds.get(a.id);
  }
  function source() {
    const mine = (v) => data.assets.filter((a) => !a.inline && (a.variant === 'B' ? 'B' : 'A') === v);
    const files = (ver() === 'B' && mine('B').length ? mine('B') : mine('A')).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.uploadedAt).localeCompare(String(b.uploadedAt)));
    const html = files.filter((a) => /html/.test(a.type) && texts.get(a.id)).pop();
    if (html) return { kind: 'html', html: cleanHTML(texts.get(html.id)), name: html.name, count: 1 };
    const imgs = files.filter((a) => /^(image|video)\//.test(a.type) && fileUrl(a));
    if (imgs.length) return { kind: 'images', urls: imgs.map(fileUrl), items: imgs.map((a) => ({ url: fileUrl(a), type: a.type })), count: imgs.length };
    return { kind: 'copy', count: 0 };
  }
  const shown = () => { const c = data.campaign; return ver() === 'B' ? Object.assign({}, c, { subject: c.subjectB || c.subject, preheader: c.preheaderB || c.preheader }) : c; };
  const ctx = () => ({ surface, dark: dark(), bare: true, campaign: shown(), brand: data.brand, source: source(), account: viewer, assetUrl: (id) => { const a = data.assets.find((x) => x.id === id); return a ? a.url : ''; } });

  async function loadTexts() {
    texts.clear();
    await Promise.all(data.assets.filter((a) => /html/.test(a.type) && a.url).map((a) => fetch(a.url).then((r) => (r.ok ? r.text() : '')).then((t) => { if (t) texts.set(a.id, t); }).catch(() => {})));
  }

  function draw() {
    if (!data) return;
    document.title = `${data.campaign.title || 'Email preview'} · Proof`;
    document.body.classList.toggle('phone-dark', dark());
    if (gm && pick() === surface && $('.phone-host')) { gm.update(ctx()); abSwitch(); return; }
    surface = pick();
    const main = shell();
    main.innerHTML = '<div class="phone-host"></div>';
    gm = Gmail.mount(main.firstElementChild, ctx(), { view: params().get('view') === 'inbox' ? 'inbox' : 'message', openId: 'campaign' });
    abSwitch();
  }
  // A/B test: a floating A | B switch over the email.
  function abSwitch() {
    let el = $('.ab-float');
    if (!ab()) { if (el) el.remove(); return; }
    if (!el) {
      el = h('<div class="ab-float" role="radiogroup" aria-label="A/B version"><button type="button" role="radio" data-v="A">A</button><button type="button" role="radio" data-v="B">B</button></div>');
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b && b.dataset.v !== ver()) { variant = b.dataset.v; gm.update(ctx()); abSwitch(); } });
      $('#app').append(el);
    }
    el.querySelectorAll('[data-v]').forEach((b) => { const on = b.dataset.v === ver(); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  }

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    const full = !data || Date.now() - lastFull > FULL;
    const j = await Cloud.viewShared(token, full ? '' : version);
    if (j.error) {
      if (/turned off|deleted|isn’t complete/.test(j.error)) { gone = true; data = null; wait('This preview isn’t available', j.error); return; }
      if (!data) wait('Couldn’t load this preview', `${j.error} It will try again in a few seconds.`);
    } else if (!j.same) {
      seeds.forEach((u) => URL.revokeObjectURL(u));
      seeds.clear();
      data = j;
      version = j.version;
      lastFull = Date.now();
      await loadTexts();
      draw();
    }
    if (!document.hidden) timer = setTimeout(refresh, POLL);
  }

  function start(t) {
    token = t;
    document.title = 'Email preview · Proof';
    wait('Loading preview…', '');
    refresh();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !gone) refresh(); });
    window.addEventListener('resize', debounce(() => { if (data && pick() !== surface) draw(); }, 200));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (data) draw(); });
    // A different link pasted into this tab: start over.
    window.addEventListener('hashchange', () => location.reload());
  }

  return { start };
})();

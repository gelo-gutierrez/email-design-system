'use strict';
/* ==========================================================================
   App shell: sidebar, brand switcher, routing
   ========================================================================== */

const App = {
  views: {
    calendar: () => CalendarView,
    preview: () => PreviewView,
    todo: () => TodoView,
    assets: () => AssetsView,
    settings: () => SettingsView,
    phone: () => PhoneView,
  },
  route: null,
  current: null,
  started: false,

  async init() {
    // A public phone preview (#/v/…): no sign-in, nothing else of Proof's.
    const pub = location.hash.match(/^#\/v\/([0-9a-f]{48})\b/);
    if (pub) { PublicPhone.start(pub[1]); return; }
    const r = await Store.init();
    if (r === 'signed-out') { SignIn.show(); return; }
    if (r === 'not-invited') { SignIn.notInvited(); return; }
    if (r && r.linkError) { SignIn.show({ error: r.linkError }); return; }
    if (r && r.error) { SignIn.fatal(r.error); return; }
    const inv = Cloud.pendingInvite;
    if (inv && Store.isMember(inv.brandId)) Store.s.activeBrandId = inv.brandId;
    if ((Onboard.needed() || (inv && !Store.isOwner())) && !/phone/.test(location.hash)) { Onboard.show(() => this.start()); return; }
    this.start();
  },

  start() {
    $('#app').className = 'app';
    this.renderShell();
    if (!this.started) {
      this.started = true;
      window.addEventListener('hashchange', () => this.go());
      Store.sub((topic) => this.onChange(topic));
      Keys.add((e) => this.keys(e));
    }
    this.go();
    $('#app').removeAttribute('aria-busy');
  },

  renderShell() {
    $('#app').innerHTML = `
      <aside class="sb" id="sb" aria-label="Main navigation"></aside>
      <div class="sb-resize" role="separator" aria-orientation="vertical" aria-label="Resize sidebar" tabindex="0" title="Drag to resize · Double-click to collapse"></div>
      <div class="sb-scrim" data-close-nav></div>
      <div class="main-col">
        <header class="topbar">
          <button type="button" class="icon-btn tb-menu" data-open-nav aria-label="Open navigation">${icon('menu', 20)}</button>
          <button type="button" class="icon-btn tb-side" data-sb-toggle aria-keyshortcuts="Meta+Backslash">${icon('sidebar', 19)}</button>
          <div class="tb-crumb"><span class="tb-brand"></span><span class="tb-sep" aria-hidden="true">/</span><span class="topbar-t"></span></div>
          <div class="tb-r">
            <button type="button" class="tb-search" data-search-open aria-label="Search" aria-keyshortcuts="/" title="Search (/)">${icon('search', 15)}<span class="tb-search-t">Search</span><span class="kbd">/</span></button>
            <button type="button" class="icon-btn topbar-bell" data-notif aria-label="Notifications" aria-haspopup="dialog" title="Notifications">${icon('bell', 19)}<span class="sb-badge" data-badge hidden></span></button>
          </div>
        </header>
        <main class="main" id="main" tabindex="-1"></main>
      </div>`;
    const app = $('#app');
    app.addEventListener('click', (e) => {
      if (e.target.closest('[data-open-nav]')) app.classList.add('nav-open');
      if (e.target.closest('[data-close-nav]')) app.classList.remove('nav-open');
      const n = e.target.closest('[data-notif]');
      if (n) Notify.open(n);
      if (e.target.closest('[data-search-open]')) Search.open();
      if (e.target.closest('[data-sb-toggle]')) this.setMini(!Store.s.ui.sbMini);
      const fab = e.target.closest('[data-fab]');
      if (fab) this.quickAdd();
    });
    this.sizeSidebar();
    this.bindResize();
    on($('#sb'), 'click', '[data-brand-menu]', (e, b) => this.brandMenu(b));
    on($('#sb'), 'click', '[data-next]', (e, b) => this.openPreview(b.dataset.next));
    on($('#sb'), 'click', '[data-here]', (e, b) => Here.open(b));
    on($('#sb'), 'click', 'a', () => app.classList.remove('nav-open'));
  },

  go() {
    const raw = location.hash.replace(/^#\/?/, '').split(/[/?&=]/)[0];
    const route = this.views[raw] ? raw : 'calendar';
    if (this.current && this.current.destroy) this.current.destroy();
    Pop.closeAll();
    const app = $('#app');
    app.classList.remove('nav-open');
    app.classList.toggle('app-phone', route === 'phone');
    this.route = route;
    this.current = this.views[route]();
    if (route !== 'phone') this.renderSidebar();
    this.renderView();
    this.fab();
    $('#main').scrollTop = 0;
    if (Cloud.on) Cloud.here();
  },

  renderView() {
    const main = $('#main');
    main.dataset.view = this.route;
    this.current.render(main);
    const titles = { calendar: 'Calendar', preview: 'Preview', todo: 'To-Do', assets: 'Brand Library', settings: 'Account Settings', phone: 'Gmail preview' };
    $('.topbar-t').textContent = titles[this.route];
    const b = Store.brand();
    $('.tb-brand').textContent = b ? b.name : '';
    document.title = `${titles[this.route]}${b ? ` · ${b.name}` : ''} · Proof`;
  },

  onChange(topic) {
    if (!this.started || !$('#sb')) return;
    if (Cloud.on && !Store.myBrands().length && this.route !== 'phone') { Onboard.show(() => this.start()); return; }
    if (!Store.brand()) { Store.s.activeBrandId = (Store.myBrands()[0] || {}).id || null; this.renderSidebar(); this.renderView(); return; }
    if (this.route === 'phone') { this.current.update(topic); return; }
    if (topic === 'presence' || topic === 'activity' || topic === 'prefs') {
      this.liveBits();
      if (topic === 'presence') {
        if (Here.redraw && document.querySelector('.pop-hr')) Here.redraw();
        if (this.current === PreviewView) PreviewView.update('presence');
      }
      return;
    }
    this.renderSidebar();
    if (this.current && this.current.update) this.current.update(topic);
    else this.renderView();
  },

  live: debounce(function live() { if (App.current && App.current.update) App.current.update('live'); }, 140),

  /** The parts of the sidebar that change on their own: online people, unread count. */
  liveBits() {
    const here = $('#sb [data-sb-here]');
    if (here) here.innerHTML = Here.stack();
    const n = Notify.unread();
    $$('[data-badge]').forEach((el) => { el.textContent = n > 9 ? '9+' : n; el.hidden = !n; });
  },

  renderSidebar() {
    const b = Store.brand();
    if (!b) return;
    document.body.classList.toggle('is-client', Store.isClient(b.id));
    const me = Store.me();
    // Only work still to do: approved and sent campaigns don't count.
    const open = Store.campaigns().filter((c) => c.status !== 'sent' && c.status !== 'approved').length;
    const next = Store.nextUp().slice(0, 3);
    const item = (id, label, ic, count) => `<a class="sb-item${this.route === id ? ' on' : ''}" href="#/${id}" title="${label}${count ? ` · ${count} to do` : ''}" ${this.route === id ? 'aria-current="page"' : ''}>${icon(ic, 18)}<span class="sb-item-t">${label}</span>${count ? `<span class="sb-count">${count}</span>` : ''}</a>`;
    $('#sb').innerHTML = `
      <button type="button" class="sb-brand" data-brand-menu aria-haspopup="menu" aria-label="Switch brand" title="${esc(b.name)}">
        ${avatar(b, 32, { square: true, max: 1 })}
        <span class="sb-brand-t"><span class="sb-brand-n">${esc(b.name)}</span><span class="sb-brand-s">${esc(b.email || b.website || 'Brand')}</span></span>
        ${icon('chevronUpDown', 15, 'sb-brand-ch')}
      </button>
      <nav class="sb-nav">
        ${item('calendar', 'Calendar', 'calendar')}
        ${item('preview', 'Preview', 'display')}
        ${item('todo', 'To-Do', 'checklist', open)}
        ${item('assets', 'Brand Library', 'layers')}
      </nav>
      ${next.length ? `<div class="sb-sec"><div class="sb-sec-h">Up next</div>${next.map((c) => {
        const d = Dates.parse(c.sendDate);
        const diff = Dates.diff(c.sendDate, Dates.today());
        return `<button type="button" class="sb-next" data-next="${c.id}" title="${esc(c.title || 'Untitled')} · ${esc(statusLabel(c.status))}">
          <span class="sb-next-d"><span>${d.toLocaleDateString('en-US', { month: 'short' })}</span><b>${d.getDate()}</b></span>
          <span class="sb-next-t"><span class="sb-next-n">${esc(c.title || 'Untitled')}</span><span class="sb-next-s">${diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `In ${diff} days`} · ${stText(c.status)}</span></span>
        </button>`;
      }).join('')}</div>` : ''}
      <div class="sb-foot">
        <div data-sb-here></div>
        ${item('settings', 'Account Settings', 'gear')}
        <a class="sb-user" href="#/settings?profile" title="${esc(me.name)}">${avatar(me, 30)}<span class="sb-user-t"><b>${esc(me.name)}</b><span>${esc(me.role || '')}</span></span></a>
      </div>`;
    this.liveBits();
  },

  /* ---- Sidebar width: drag the edge to resize, or collapse to icons ---- */
  SB_MIN: 200, SB_MAX: 380, SB_DEF: 252,
  sizeSidebar() {
    const ui = Store.s.ui;
    const app = $('#app');
    const w = Math.min(this.SB_MAX, Math.max(this.SB_MIN, +ui.sbW || this.SB_DEF));
    app.style.setProperty('--sb-full', `${w}px`);
    app.classList.toggle('sb-mini', !!ui.sbMini);
    const t = $('[data-sb-toggle]');
    if (t) {
      const label = ui.sbMini ? 'Expand sidebar' : 'Collapse sidebar';
      t.setAttribute('aria-label', label);
      t.setAttribute('aria-pressed', String(!!ui.sbMini));
      t.title = `${label} (${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'}\\)`;
    }
    const r = $('.sb-resize');
    if (r) { r.setAttribute('aria-valuenow', ui.sbMini ? 68 : w); r.setAttribute('aria-valuemin', 68); r.setAttribute('aria-valuemax', this.SB_MAX); }
  },
  setMini(on) {
    Store.ui({ sbMini: !!on }, { silent: true });
    this.sizeSidebar();
  },
  bindResize() {
    const handle = $('.sb-resize');
    const app = $('#app');
    if (!handle) return;
    let drag = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      drag = { mini: !!Store.s.ui.sbMini, w: +Store.s.ui.sbW || this.SB_DEF };
      app.classList.add('sb-dragging');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const x = e.clientX;
      // Pull past the narrow edge and it snaps to icons; pull back out and it opens again.
      drag.mini = x < this.SB_MIN - 60;
      if (!drag.mini) drag.w = Math.round(Math.min(this.SB_MAX, Math.max(this.SB_MIN, x)));
      app.style.setProperty('--sb-full', `${drag.w}px`);
      app.classList.toggle('sb-mini', drag.mini);
    });
    const end = () => {
      if (!drag) return;
      app.classList.remove('sb-dragging');
      Store.ui({ sbW: drag.w, sbMini: drag.mini }, { silent: true });
      drag = null;
      this.sizeSidebar();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('dblclick', () => this.setMini(!Store.s.ui.sbMini));
    handle.addEventListener('keydown', (e) => {
      const ui = Store.s.ui;
      const step = e.shiftKey ? 48 : 16;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.setMini(!ui.sbMini); return; }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const w = +ui.sbW || this.SB_DEF;
      if (e.key === 'ArrowLeft') {
        if (ui.sbMini) return;
        if (w <= this.SB_MIN) { this.setMini(true); return; }
        Store.ui({ sbW: Math.max(this.SB_MIN, w - step) }, { silent: true });
      } else if (ui.sbMini) {
        Store.ui({ sbMini: false }, { silent: true });
      } else {
        Store.ui({ sbW: Math.min(this.SB_MAX, w + step) }, { silent: true });
      }
      this.sizeSidebar();
    });
  },

  /* ---- Floating + : add a campaign from anywhere but Account Settings ---- */
  fab() {
    let b = $('.fab');
    const show = this.route !== 'settings' && this.route !== 'phone';
    if (!show) { if (b) b.remove(); return; }
    if (!b) {
      b = h(`<button type="button" class="fab" data-fab aria-label="New campaign" title="New campaign (N)">${icon('plus', 22)}</button>`);
      $('.main-col').append(b);
    }
    b.dataset.on = this.route;
  },
  quickAdd() {
    Pop.closeAll();
    // On the calendar, a new campaign lands on the month you're looking at.
    let date = Dates.today();
    if (this.route === 'calendar') {
      const m = Store.s.ui.calMonth;
      if (m && m !== date.slice(0, 7)) date = `${m}-01`;
    }
    CampaignModal.open(date, null, { isNew: true });
  },

  brandMenu(anchor) {
    const brands = Store.myBrands();
    const others = Store.s.brands.length - brands.length;
    const el = h(`<div class="menu brand-menu" role="menu">
      <div class="menu-h">Your brands</div>
      ${brands.map((b) => `<button type="button" class="menu-item brand-item${b.id === Store.s.activeBrandId ? ' checked' : ''}" data-b="${esc(b.id)}" role="menuitemradio" aria-checked="${b.id === Store.s.activeBrandId}">${avatar(b, 26, { square: true, max: 1 })}<span class="brand-item-t"><span>${esc(b.name)}</span><span>${esc(plural(Object.keys(b.members || {}).length, 'person', 'people'))} · ${Store.teamRole(b.id) === 'admin' ? 'Admin' : 'Member'}</span></span>${b.id === Store.s.activeBrandId ? `<span class="menu-check">${icon('check', 15)}</span>` : ''}</button>`).join('')}
      <div class="menu-sep"></div>
      ${others && Store.isOwner() ? `<button type="button" class="menu-item" data-join>${icon('users', 16)}<span class="menu-label">Join another team…</span></button>` : ''}
      ${Store.isOwner() ? `<button type="button" class="menu-item" data-add>${icon('plus', 16)}<span class="menu-label">Add brand…</span></button>` : ''}
      <button type="button" class="menu-item" data-settings>${icon('gear', 16)}<span class="menu-label">Brand settings</span></button>
    </div>`);
    const p = Pop.toggle(anchor, el, { placement: 'bottom-start', className: 'pop-menu pop-brand', offset: 6 });
    if (!p) return;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-b]');
      if (b) { p.close('select'); this.switchBrand(b.dataset.b); return; }
      if (e.target.closest('[data-join]')) { p.close('select'); JoinDialog.open(); return; }
      if (e.target.closest('[data-add]')) { p.close('select'); BrandDialog.open(); return; }
      if (e.target.closest('[data-settings]')) { p.close('select'); location.hash = '#/settings'; }
    });
  },

  switchBrand(id, o = {}) {
    if (id === Store.s.activeBrandId || !Store.isMember(id)) return;
    Comments.detach();
    Store.setBrand(id);
    this.renderSidebar();
    this.renderView();
    if (Cloud.on) Cloud.here();
    if (!o.quiet) toast(`Switched to ${Store.brand().name}`);
  },

  openPreview(id) {
    Store.ui({ previewCampaignId: id, previewSource: 'design' }, { silent: true });
    if (this.route === 'preview') { this.renderView(); if (Cloud.on) Cloud.here(); }
    else location.hash = '#/preview';
  },

  keys(e) {
    if (this.route === 'phone') return false;
    // ⌘K / Ctrl+K works even while typing; "/" only when you're not in a text field.
    const cmdK = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K');
    const slash = e.key === '/' && !isTyping(e) && !e.metaKey && !e.ctrlKey && !e.altKey;
    if (cmdK || slash) { e.preventDefault(); Pop.closeAll(); Search.open(); return true; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === '\\') { e.preventDefault(); this.setMini(!Store.s.ui.sbMini); return true; }
    const plain = !isTyping(e) && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
    if (plain && (e.key === 'n' || e.key === 'N') && this.route !== 'settings' && !document.querySelector('.modal-wrap, .modal')) { e.preventDefault(); this.quickAdd(); return true; }
    return false;
  },
};

/* ---------- Add brand dialog ---------- */
const BrandDialog = {
  COLORS: ['#1d1d1f', '#0071e3', '#2f5d50', '#7a4a2b', '#b0625a', '#8e44ad', '#c0392b', '#d68910'],
  open(o = {}) {
    let color = this.COLORS[1];
    const content = h(`<form class="bd" autocomplete="off">
      <header class="upd-head"><h2>Add brand</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></header>
      <label class="fld"><span class="fld-top"><span class="fld-label">Brand name</span></span><input class="input" name="name" required placeholder="e.g. Harbor Tea Co." autofocus></label>
      <label class="fld"><span class="fld-top"><span class="fld-label">Sender email</span></span><input class="input" name="email" type="email" placeholder="hello@brand.com"></label>
      <div class="fld"><span class="fld-top"><span class="fld-label">Brand color</span></span><div class="swatches">${this.COLORS.map((c) => `<button type="button" class="swatch${c === color ? ' on' : ''}" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div></div>
      <div class="bd-actions"><button type="button" class="btn btn-secondary" data-close>Cancel</button><button type="submit" class="btn btn-primary">Add brand</button></div>
    </form>`);
    const m = Modal.open({ content, className: 'upload', label: 'Add brand' });
    content.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) m.close();
      const s = e.target.closest('[data-c]');
      if (s) { color = s.dataset.c; $$('.swatch', content).forEach((x) => x.classList.toggle('on', x === s)); }
    });
    content.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = content.querySelector('[name="name"]').value.trim();
      if (!name) return;
      const email = content.querySelector('[name="email"]').value.trim();
      Comments.detach();
      const b = Store.addBrand({ name, email, color, website: email.includes('@') ? email.split('@')[1] : '' });
      m.close();
      toast(`${b.name} added. You’re its admin.`, { icon: 'check' });
      if (o.onDone) o.onDone(b);
    });
    requestAnimationFrame(() => content.querySelector('[name="name"]').focus());
  },
};

document.addEventListener('DOMContentLoaded', () => App.init().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = `<div class="fatal"><h1>Something went wrong</h1><p>${esc(err.message)}</p></div>`;
}));

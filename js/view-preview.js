'use strict';
/* ==========================================================================
   Preview: Gmail in macOS / iPad / iPhone frames, with comments
   ========================================================================== */

const PreviewView = (() => {
  let main = null, root = null, dev = null, gm = null;
  let commentMode = false;
  let filter = 'open';
  let panelOpen = null;
  let unkey = null;
  let searchPop = null;
  let dragDepth = 0;
  let shown = 'A'; // A/B version the device is showing
  const ui = () => Store.s.ui;

  function campaign() {
    let c = Store.campaign(ui().previewCampaignId);
    if (!c || c.brandId !== Store.s.activeBrandId) {
      c = Store.defaultCampaign();
      ui().previewCampaignId = c ? c.id : null;
    }
    return c;
  }
  function source(c) {
    const s = Store.designSource(c);
    if (ui().previewSource === 'copy' || s.kind === 'copy') return { kind: 'copy', available: s.kind !== 'copy' ? s : null };
    return s;
  }
  function ctx() {
    const c = campaign();
    return {
      surface: ui().device, dark: ui().dark, campaign: Store.shown(c), brand: Store.brand(), source: source(c), account: Store.me(),
      onRender: (api) => attachComments(api),
      onView: (v) => { ui().gview = v; Store.save(); syncSegs(); updateHint(); },
    };
  }

  function cleanup() {
    Comments.detach();
    if (searchPop) { searchPop.close('cleanup'); searchPop = null; }
    if (dev) { dev.destroy(); dev = null; }
    if (gm) { gm = null; }
    if (unkey) { unkey(); unkey = null; }
  }

  function render(m) {
    main = m;
    cleanup();
    if (panelOpen === null) panelOpen = window.innerWidth >= 1280;
    const c = campaign();
    if (!c) {
      main.innerHTML = `<div class="empty-page">${icon('display', 36)}<h2>Nothing to preview yet</h2><p>Create a campaign in the Calendar or To-Do list, then upload its design to see it in Gmail.</p><button type="button" class="btn btn-primary" data-create>${icon('plus', 15)}New campaign</button></div>`;
      main.querySelector('[data-create]').onclick = () => CampaignModal.open(Dates.today(), null, { isNew: true });
      return;
    }
    main.innerHTML = `
      <div class="pv${commentMode ? ' commenting' : ''}${panelOpen ? '' : ' no-panel'}">
        <header class="pv-head">
          <div class="pv-head-l"></div>
          <div class="pv-head-r">
            <span class="here-stack" data-pvhere aria-live="polite"></span>
            <button type="button" class="btn btn-secondary" data-phone title="Open this preview on your phone">${icon('qr', 15)}On phone</button>
            <button type="button" class="btn btn-secondary" data-edit>${icon('pencil', 15)}Edit copy</button>
            <button type="button" class="btn btn-primary" data-upload>${icon('upload', 15)}Upload design</button>
          </div>
        </header>
        <div class="pv-bar">
          <div class="pv-find">
            <label class="search" data-search-wrap>${icon('search', 15)}<input type="search" data-search placeholder="Search campaigns" aria-label="Search campaigns" autocomplete="off"></label>
            <button type="button" class="btn btn-secondary pv-date" data-date aria-label="Pick a send date">${icon('calendar', 15)}<span data-date-l></span>${icon('chevronDown', 13)}</button>
          </div>
          <div class="seg seg-device" data-seg="device" role="radiogroup" aria-label="Device">
            <button type="button" class="seg-item" data-v="desktop" role="radio">${icon('display', 16)}<span>Desktop</span></button>
            <button type="button" class="seg-item" data-v="tablet" role="radio">${icon('tablet', 16)}<span>Tablet</span></button>
            <button type="button" class="seg-item" data-v="phone" role="radio">${icon('phone', 16)}<span>Phone</span></button>
          </div>
          <div class="pv-tools">
            <div class="seg seg-ab" data-seg="ab" role="radiogroup" aria-label="A/B version" title="A/B test: switch versions" hidden><button type="button" class="seg-item" data-v="A" role="radio">A</button><button type="button" class="seg-item" data-v="B" role="radio">B</button></div>
            <div class="seg" data-seg="gview" role="radiogroup" aria-label="Gmail view"><button type="button" class="seg-item" data-v="inbox" role="radio">Inbox</button><button type="button" class="seg-item" data-v="message" role="radio">Email</button></div>
            <div class="seg" data-seg="theme" role="radiogroup" aria-label="Appearance"><button type="button" class="seg-item" data-v="light" role="radio" aria-label="Light mode" title="Light mode">${icon('sun', 16)}</button><button type="button" class="seg-item" data-v="dark" role="radio" aria-label="Dark mode" title="Dark mode">${icon('moon', 16)}</button></div>
            <button type="button" class="tool-btn${commentMode ? ' on' : ''}" data-comment aria-pressed="${commentMode}" title="Comment (C)">${icon('bubblePlus', 17)}<span>Comment</span><kbd class="tool-kbd" aria-hidden="true">C</kbd></button>
            <button type="button" class="tool-btn icon-only${panelOpen ? ' on' : ''}" data-panel aria-pressed="${panelOpen}" aria-label="Comments panel" title="Comments panel">${icon('sidebar', 17)}<b class="tool-count" data-count></b></button>
          </div>
        </div>
        <div class="pv-body">
          <div class="pv-stage" data-stage>
            <div class="pv-hint" aria-live="polite"></div>
            <button type="button" class="pv-expand" data-expand aria-label="Full screen preview" title="Full screen (F)">${icon('expand', 16)}</button>
            <div class="pv-drop">${icon('upload', 22)}<span>Drop to upload to <b></b></span></div>
            <div class="pv-meta"></div>
          </div>
          <aside class="pv-panel" aria-label="Comments"></aside>
        </div>
      </div>`;
    root = main.firstElementChild;
    drawHead();
    bind();
    syncSegs();
    mountDevice();
    renderPanel();
    updateHint();
    unkey = Keys.add(onKey);
    PhoneShare.touch(); // the phone follows the campaign open here
    if (Cloud.on) Cloud.here();
    drawHere();
  }

  function drawHead() {
    const c = campaign();
    root.querySelector('.pv-head-l').innerHTML = `
      <div class="pv-eyebrow">${esc(Dates.long(c.sendDate))} · ${esc(Dates.time12(c.sendTime))}</div>
      <div class="pv-title-row"><h1 class="pv-title">${esc(c.title || 'Untitled campaign')}</h1>${pill(c.status)}</div>`;
    root.querySelector('[data-date-l]').textContent = Dates.short(c.sendDate);
    root.querySelector('.pv-drop b').textContent = c.title || 'this campaign';
    drawMeta();
  }
  function drawMeta() {
    const c = campaign();
    const s = Store.designSource(c);
    const showingCopy = ui().previewSource === 'copy' || s.kind === 'copy';
    const what = (c.ab ? `Version ${Store.variant(c)} · ` : '') + (s.kind === 'html' ? `HTML · ${esc(s.name)}` : s.kind === 'images' ? `Uploaded design · ${plural(s.count, 'image')}` : '');
    const d = ui().device, dark = ui().dark;
    const note = dark ? (d === 'desktop' ? 'Gmail on the web keeps the email’s own colors in dark theme.' : 'Gmail for iOS inverts email colors in dark mode. Images stay as designed.') : '';
    root.querySelector('.pv-meta').innerHTML = `
      <span class="pv-meta-i">${icon('layers', 14)}${showingCopy ? (s.kind === 'copy' ? 'Copy draft · no design uploaded yet' : 'Copy draft') : what}</span>
      ${s.kind !== 'copy' ? `<button type="button" class="link-btn" data-source>${showingCopy ? 'Show uploaded design' : 'Show copy draft'}</button>` : '<button type="button" class="link-btn" data-upload>Upload design</button>'}
      ${note ? `<span class="pv-meta-sep"></span><span class="pv-meta-i">${icon('moon', 13)}${note}</span>` : ''}`;
  }

  // No design yet (and not asked to show the copy draft): show an upload zone instead of Gmail.
  function isEmpty(c) { return Store.designSource(c).kind === 'copy' && ui().previewSource !== 'copy'; }

  function mountDevice(stIn) {
    const stage = root.querySelector('[data-stage]');
    if (dev) { dev.destroy(); dev = null; }
    gm = null;
    Comments.detach();
    const old = stage.querySelector('.pv-empty-wrap');
    if (old) old.remove();
    const empty = isEmpty(campaign());
    shown = Store.variant(campaign());
    root.classList.toggle('pv-is-empty', empty);
    if (empty) {
      stage.insertAdjacentHTML('beforeend', `<div class="pv-empty-wrap">
        <button type="button" class="pv-empty" data-upload>
          <span class="pv-empty-ic">${icon('upload', 24)}</span>
          <span class="pv-empty-t">${campaign().ab ? `Upload version ${shown}` : 'Upload design'}</span>
          <span class="pv-empty-s">Click to add a file, or drag it here</span>
          <span class="pv-empty-f">PNG, JPG, GIF, WebP, SVG, MP4 or HTML</span>
        </button>
        <button type="button" class="link-btn pv-empty-alt" data-source>Preview the copy draft instead</button>
      </div>`);
      updateHint(null);
      return;
    }
    dev = Devices.mount(stage, ui().device, { dark: ui().dark, pad: 28, reserveBottom: 30 });
    gm = Gmail.mount(dev.screen, ctx(), Object.assign({ view: ui().gview || 'message' }, stIn));
  }

  function openFull() {
    if (!gm || !dev) return;
    if (commentMode) setCommentMode(false);
    const c = campaign();
    Fullview.open({
      ctx: { campaign: Store.shown(c), brand: Store.brand(), source: source(c), account: Store.me() },
      surface: ui().device,
      dark: ui().dark,
      st: { view: gm.st.view, openId: gm.st.openId },
      from: () => (dev ? dev.screen.getBoundingClientRect() : null),
      onClose: (s) => {
        // Come back to whatever was last shown full screen.
        Object.assign(ui(), { device: s.surface, dark: s.dark, gview: s.view });
        Store.save();
        syncSegs();
        drawMeta();
        if (root && root.isConnected) mountDevice({ view: s.view, openId: s.openId });
      },
    });
  }

  function attachComments(api) {
    const c = campaign();
    if (!c || !api) return;
    const target = api.target();
    Comments.attach(target, { campaignId: c.id, surface: ui().device, view: api.st.view, variant: Store.variant(c), source: api.ctx.source, mode: commentMode, onChange: renderPanel });
    updateHint(target);
  }

  function updateHint(target) {
    if (!root) return;
    const hint = root.querySelector('.pv-hint');
    const t = target !== undefined ? target : (gm && gm.target());
    hint.innerHTML = t
      ? `<span>Click to pin a comment</span><span class="dot">·</span><span>Drag to mark an area</span><span class="kbd">Esc</span>`
      : `<span>Open the campaign email to comment</span>`;
  }

  function renderPanel() {
    if (!root) return;
    const c = campaign();
    const v = Store.viewer();
    const openCount = Store.comments(c.id).filter((m) => !m.resolved).length;
    const cnt = root.querySelector('[data-count]');
    cnt.textContent = openCount || '';
    cnt.hidden = !openCount;
    root.querySelector('.pv-panel').innerHTML = `
      <div class="pvc-head">
        <h2>Comments</h2>
        <button type="button" class="icon-btn sm pvc-close" data-panel aria-label="Close comments">${icon('x', 15)}</button>
      </div>
      <div class="pvc-filters">
        <div class="seg sm seg-fill" data-seg="filter"><button type="button" class="seg-item${filter === 'open' ? ' on' : ''}" data-v="open">Open</button><button type="button" class="seg-item${filter === 'resolved' ? ' on' : ''}" data-v="resolved">Resolved</button><button type="button" class="seg-item${filter === 'all' ? ' on' : ''}" data-v="all">All</button></div>
      </div>
      <div class="pvc-as">
        <span class="pvc-as-l">Commenting as</span>
        <span class="pvc-as-btn is-static">${avatar(v, 20)}<span>${esc(v.name)}</span></span>
      </div>
      <label class="switch-row"><span>Show resolved pins</span><input type="checkbox" class="switch" data-showres ${ui().showResolved ? 'checked' : ''}></label>
      <div class="pvc-list">${Comments.panelItems(c.id, filter)}</div>
      <div class="pvc-foot"><span class="kbd">C</span> Comment mode</div>`;
  }

  function syncSegs() {
    if (!root) return;
    const set = (seg, val) => root.querySelectorAll(`[data-seg="${seg}"] .seg-item`).forEach((b) => { const on = b.dataset.v === val; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    set('device', ui().device);
    set('gview', gm ? gm.st.view : ui().gview);
    set('theme', ui().dark ? 'dark' : 'light');
    const c = campaign();
    const ab = root.querySelector('[data-seg="ab"]');
    ab.hidden = !(c && c.ab);
    set('ab', Store.variant(c));
  }

  function setCommentMode(onn) {
    commentMode = onn;
    root.classList.toggle('commenting', onn);
    const b = root.querySelector('[data-comment]');
    b.classList.toggle('on', onn);
    b.setAttribute('aria-pressed', onn);
    Comments.setMode(onn);
    if (onn && !gm) toast('Upload a design first, then leave comments on it.');
    else if (onn && !gm.target()) toast('Open the campaign email to leave comments.');
  }
  function setPanel(onn) {
    panelOpen = onn;
    root.classList.toggle('no-panel', !onn);
    const b = root.querySelector('.pv-tools [data-panel]');
    b.classList.toggle('on', onn);
    b.setAttribute('aria-pressed', onn);
    requestAnimationFrame(() => dev && dev.fit());
  }

  function select(id) {
    if (!id || id === ui().previewCampaignId) return;
    Store.ui({ previewCampaignId: id, previewSource: 'design' }, { silent: true });
    render(main);
  }

  function focusComment(id) {
    const m = Store.comment(id);
    if (!m) return;
    if (m.resolved && !ui().showResolved) { ui().showResolved = true; Store.save(); }
    const c = campaign();
    if (c && c.ab && (m.variant === 'B' ? 'B' : 'A') !== Store.variant(c)) Store.setVariant(c.id, m.variant === 'B' ? 'B' : 'A');
    if (ui().device !== m.surface || Store.variant(c) !== shown) {
      ui().device = m.surface;
      ui().gview = m.view;
      Store.save();
      syncSegs();
      drawMeta();
      mountDevice();
    } else if (gm && (gm.st.view !== m.view || (m.view === 'message' && gm.st.openId !== 'campaign'))) {
      gm.setView(m.view, 'campaign');
    }
    if (window.innerWidth < 1280) setPanel(false);
    requestAnimationFrame(() => requestAnimationFrame(() => Comments.reveal(id)));
  }

  function openSearch(input) {
    const q = input.value;
    const list = Search.filterCampaigns(Store.campaigns(), q);
    const cur = ui().previewCampaignId;
    const html = `<div class="sres" role="listbox">${list.length ? list.map((c, i) => `<button type="button" class="sres-item${i === 0 ? ' active' : ''}${c.id === cur ? ' current' : ''}" data-pick="${c.id}" role="option"><span class="sres-d"><span>${esc(Dates.parse(c.sendDate).toLocaleDateString('en-US', { month: 'short' }))}</span><b>${Dates.parse(c.sendDate).getDate()}</b></span><span class="sres-t"><span class="sres-n">${Search.mark(c.title || 'Untitled', Search.tokens(q))}</span><span class="sres-s">${esc(c.subject || 'No subject line yet')}</span></span>${pill(c.status)}</button>`).join('') : '<div class="sres-empty">No campaigns match.</div>'}</div>`;
    const wrap = root.querySelector('[data-search-wrap]');
    if (searchPop && searchPop.el.isConnected) { searchPop.el.innerHTML = html; searchPop.reposition(); return; }
    searchPop = Pop.open(wrap, html, { placement: 'bottom-start', className: 'pop-search', onClose: () => { searchPop = null; } });
    searchPop.el.addEventListener('pointerdown', (e) => e.preventDefault());
    searchPop.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) { input.value = ''; input.blur(); if (searchPop) searchPop.close('select'); select(b.dataset.pick); }
    });
  }

  function bind() {
    root.addEventListener('click', (e) => {
      const t = e.target;
      const seg = t.closest('[data-seg] .seg-item');
      if (seg) {
        const kind = seg.parentElement.dataset.seg, v = seg.dataset.v;
        if (kind === 'device' && v !== ui().device) { ui().device = v; Store.save(); syncSegs(); drawMeta(); mountDevice(); }
        if (kind === 'gview' && gm) { gm.setView(v, 'campaign'); ui().gview = v; Store.save(); syncSegs(); }
        if (kind === 'theme') { const d = v === 'dark'; if (d !== ui().dark) { ui().dark = d; Store.save(); syncSegs(); drawMeta(); if (dev) dev.setDark(d); if (gm) gm.update({ dark: d }); } }
        if (kind === 'filter') { filter = v; renderPanel(); }
        if (kind === 'ab' && v !== Store.variant(campaign())) { Store.setVariant(campaign().id, v); syncSegs(); drawMeta(); mountDevice(gm ? { view: gm.st.view, openId: gm.st.openId } : undefined); }
        return;
      }
      if (t.closest('[data-comment]')) { setCommentMode(!commentMode); return; }
      if (t.closest('[data-panel]')) { setPanel(!panelOpen); return; }
      if (t.closest('[data-edit]')) { Peek.open(campaign().id); return; }
      if (t.closest('[data-phone]')) { PhoneShare.open(); return; }
      if (t.closest('[data-upload]')) { Uploads.pick(campaign().id, null, { variant: Store.variant(campaign()) }); return; }
      if (t.closest('[data-source]')) { ui().previewSource = ui().previewSource === 'copy' ? 'design' : 'copy'; Store.save(); drawMeta(); mountDevice(gm ? { view: gm.st.view, openId: gm.st.openId } : undefined); return; }
      if (t.closest('[data-expand]')) { openFull(); return; }
      const item = t.closest('[data-cid]');
      if (item) { focusComment(item.dataset.cid); return; }
      const dateBtn = t.closest('[data-date]');
      if (dateBtn) {
        DatePop.open(dateBtn, campaign().sendDate, (d) => {
          const list = Store.byDate(d);
          if (list.length === 1) select(list[0].id);
          else if (list.length > 1) Menu.open(dateBtn, list.map((c) => ({ html: `<span class="menu-label">${esc(c.title || 'Untitled')}</span>${pill(c.status)}`, onSelect: () => select(c.id) })), { toggle: false });
          else toast(`Nothing scheduled on ${Dates.short(d)}`, { action: { label: 'Create', fn: () => CampaignModal.open(d, null, { isNew: true }) } });
        }, { marked: markedDates(), placement: 'bottom-start' });
      }
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-showres]')) { Store.ui({ showResolved: e.target.checked }, { silent: true }); Comments.refresh(); }
    });
    const input = root.querySelector('[data-search]');
    input.addEventListener('focus', () => openSearch(input));
    input.addEventListener('input', () => openSearch(input));
    input.addEventListener('keydown', (e) => {
      if (!searchPop) return;
      const items = $$('.sres-item', searchPop.el);
      let i = items.findIndex((x) => x.classList.contains('active'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        if (i >= 0) items[i].classList.remove('active');
        i = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
        items[i].classList.add('active');
        items[i].scrollIntoView({ block: 'nearest' });
      }
      if (e.key === 'Enter' && i >= 0) { e.preventDefault(); const id = items[i].dataset.pick; input.value = ''; input.blur(); searchPop.close('select'); select(id); }
    });
    input.addEventListener('blur', () => setTimeout(() => { if (searchPop && document.activeElement !== input) searchPop.close('blur'); }, 120));

    const stage = root.querySelector('[data-stage]');
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    stage.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; stage.classList.add('dropping'); });
    stage.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    stage.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) stage.classList.remove('dropping'); });
    stage.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      stage.classList.remove('dropping');
      Uploads.add(Array.from(e.dataTransfer.files), campaign().id, { variant: Store.variant(campaign()) });
    });
  }

  function onKey(e) {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === 'c' || e.key === 'C') { e.preventDefault(); setCommentMode(!commentMode); return true; }
    if ((e.key === 'f' || e.key === 'F') && gm) { e.preventDefault(); openFull(); return true; }
    if (e.key === 'Escape' && commentMode) { setCommentMode(false); return true; }
    return false;
  }

  function drawHere() {
    const el = root && root.querySelector('[data-pvhere]');
    if (!el) return;
    const c = campaign();
    const others = Cloud.on && c ? Cloud.online().filter((p) => !p.isMe && p.at.route === 'preview' && p.at.campaignId === c.id) : [];
    el.innerHTML = others.length ? `${others.slice(0, 4).map((p) => `<span class="here-av" title="${esc(p.user.name)} is viewing this email">${avatar(p.user, 28)}</span>`).join('')}${others.length > 4 ? `<span class="here-more">+${others.length - 4}</span>` : ''}` : '';
    el.setAttribute('aria-label', others.length ? `${others.map((p) => p.user.name).join(', ')} also viewing` : '');
  }

  function update(topic) {
    if (topic === 'presence') { drawHere(); return; }
    if (topic === 'activity' || topic === 'prefs') return;
    if (!root || !root.isConnected) { render(main); return; }
    if (topic === 'comments' || topic === 'users') { Comments.refresh(); renderPanel(); return; }
    if (topic === 'ui') return;
    if (topic === 'campaigns' || topic === 'assets' || topic === 'live') {
      const c = Store.campaign(ui().previewCampaignId);
      if (!c) { render(main); return; }
      drawHead();
      if (isEmpty(c) === !!gm) mountDevice(gm ? { view: gm.st.view, openId: gm.st.openId } : undefined);
      else if (gm) gm.update({ campaign: Store.shown(c), source: source(c), brand: Store.brand() });
      return;
    }
    render(main);
  }

  function destroy() { cleanup(); setTimeout(() => { if (!root || !root.isConnected) root = null; }); commentMode = false; }

  return { render, update, destroy, focus: (id) => focusComment(id) };
})();

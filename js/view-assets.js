'use strict';
/* ==========================================================================
   Assets: uploaded designs grouped by send date
   ========================================================================== */

const AssetsView = (() => {
  let main = null, root = null, q = '', fc = 'all';

  function filtered() {
    let l = Store.brandAssets().filter((a) => Store.campaign(a.campaignId));
    if (fc !== 'all') l = l.filter((a) => a.campaignId === fc);
    if (q.trim()) { const hit = new Set(Search.filter(l, q, Search.assetFields)); l = l.filter((a) => hit.has(a)); }
    return l;
  }
  function groups(l) {
    const map = new Map();
    l.forEach((a) => { const c = Store.campaign(a.campaignId); if (!map.has(c.id)) map.set(c.id, { c, items: [] }); map.get(c.id).items.push(a); });
    return Array.from(map.values()).sort((x, y) => y.c.sendDate.localeCompare(x.c.sendDate));
  }
  function thumb(a, cls = '') {
    const u = Files.url(a.id);
    if (/^image\//.test(a.type) && u) return `<img class="${cls}" src="${u}" alt="${esc(a.name)}" loading="lazy" draggable="false">`;
    if (Media.isVideo(a.type) && u) return Media.tag(u, a.type, cls, a.name);
    return `<span class="as-doc">${icon(/html/.test(a.type) ? 'code' : 'file', 28)}<span>${esc(fileKind(a))}</span></span>`;
  }

  function render(m) {
    main = m;
    if (fc !== 'all' && !Store.campaign(fc)) fc = 'all';
    const all = Store.brandAssets().filter((a) => Store.campaign(a.campaignId));
    const total = all.reduce((s, a) => s + (a.size || 0), 0);
    const l = filtered();
    const camps = Store.campaigns();
    main.innerHTML = `<div class="assets">
      <header class="page-head">
        <div><h1 class="page-title">Assets</h1><p class="page-sub">${plural(all.length, 'file')} · ${fmtBytes(total)}</p></div>
        <div class="page-head-r"><button type="button" class="btn btn-primary" data-upload>${icon('upload', 15)}Upload design</button></div>
      </header>
      <div class="as-bar">
        <label class="search sm">${icon('search', 14)}<input type="search" data-q placeholder="Search files" value="${esc(q)}" aria-label="Search files" autocomplete="off"></label>
        <span class="select-wrap sm"><select class="select sm" data-fc aria-label="Filter by campaign"><option value="all">All campaigns</option>${camps.map((c) => `<option value="${c.id}"${fc === c.id ? ' selected' : ''}>${esc(Dates.short(c.sendDate))} · ${esc(c.title || 'Untitled')}</option>`).join('')}</select>${icon('chevronUpDown', 13)}</span>
      </div>
      <div class="as-body">
        ${l.length ? groups(l).map(({ c, items }) => `
          <section class="as-group">
            <header class="as-gh">
              <div class="as-gh-date"><span>${esc(Dates.parse(c.sendDate).toLocaleDateString('en-US', { month: 'short' }))}</span><b>${Dates.parse(c.sendDate).getDate()}</b></div>
              <div class="as-gh-t"><h2>${esc(c.title || 'Untitled')}</h2><p>${esc(Dates.long(c.sendDate))} · ${plural(items.length, 'file')}</p></div>
              ${pill(c.status)}
              <span class="sp"></span>
              <button type="button" class="btn btn-ghost sm" data-preview="${c.id}">${icon('display', 15)}Preview</button>
              <button type="button" class="btn btn-ghost sm" data-up="${c.id}">${icon('upload', 15)}Add</button>
            </header>
            <div class="as-grid">${items.map((a) => `
              <div class="as-item">
                <button type="button" class="as-card" data-aid="${a.id}" aria-label="Preview ${esc(a.name)}">
                  <span class="as-thumb">${thumb(a)}</span>
                  <span class="as-meta"><span class="as-name">${esc(a.name)}</span><span class="as-sub">${esc(fileKind(a))} · ${fmtBytes(a.size)} · ${esc(new Date(a.uploadedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</span></span>
                </button>
                <button type="button" class="as-dl" data-dl-asset="${a.id}" aria-label="Download ${esc(a.name)}" title="Download original">${icon('download', 16)}</button>
              </div>`).join('')}
            </div>
          </section>`).join('') : `<div class="empty-page small">${icon('photos', 34)}<h2>${q || fc !== 'all' ? 'No matching files' : 'No assets yet'}</h2><p>${q || fc !== 'all' ? 'Try a different search or campaign.' : 'Upload a design from a campaign in the Calendar, or upload one here. Files are grouped by send date.'}</p>${q || fc !== 'all' ? '' : `<button type="button" class="btn btn-primary" data-upload>${icon('upload', 15)}Upload design</button>`}</div>`}
      </div>
    </div>`;
    root = main.firstElementChild;
    bind();
  }

  function lightbox(id) {
    const list = groups(filtered()).flatMap((g) => g.items); // same order as the grid
    let i = list.findIndex((a) => a.id === id);
    if (i < 0) return;
    const content = h('<div class="lb"></div>');
    const m = Modal.open({ content, className: 'lightbox', label: 'Asset preview' });
    const draw = () => {
      const a = list[i];
      const c = Store.campaign(a.campaignId);
      const u = Files.url(a.id);
      content.innerHTML = `
        <div class="lb-view">
          <div class="lb-scroll">${/^(image|video)\//.test(a.type) && u ? Media.tag(u, a.type, '', a.name) : /html/.test(a.type) ? '<iframe class="lb-frame" sandbox="allow-same-origin" title="HTML preview"></iframe>' : thumb(a)}</div>
          ${list.length > 1 ? `<button type="button" class="lb-nav prev" data-step="-1" aria-label="Previous file">${icon('chevronLeft', 20)}</button><button type="button" class="lb-nav next" data-step="1" aria-label="Next file">${icon('chevronRight', 20)}</button>` : ''}
        </div>
        <aside class="lb-side">
          <div class="lb-side-h"><span class="muted">${i + 1} of ${list.length}</span><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></div>
          <h2 class="lb-name">${esc(a.name)}</h2>
          <dl class="lb-dl">
            <div><dt>Campaign</dt><dd>${esc(c.title || 'Untitled')}</dd></div>
            <div><dt>Send date</dt><dd>${esc(Dates.long(c.sendDate))}</dd></div>
            <div><dt>Status</dt><dd>${pill(c.status)}</dd></div>
            <div><dt>Uploaded</dt><dd>${esc(new Date(a.uploadedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</dd></div>
            <div><dt>Type</dt><dd>${esc(fileKind(a))}</dd></div>
            ${a.width ? `<div><dt>Dimensions</dt><dd>${a.width} × ${a.height}</dd></div>` : ''}
            <div><dt>Size</dt><dd>${fmtBytes(a.size)}</dd></div>
          </dl>
          <div class="lb-acts">
            <button type="button" class="btn btn-primary" data-preview="${c.id}">${icon('display', 15)}Preview in Gmail</button>
            <button type="button" class="btn btn-secondary" data-dl>${icon('download', 15)}Download original</button>
            <button type="button" class="btn btn-ghost danger" data-del>${icon('trash', 15)}Delete</button>
          </div>
        </aside>`;
      const fr = content.querySelector('.lb-frame');
      if (fr) { fr.srcdoc = Files.text(a.id); fr.onload = () => { try { fr.style.height = `${fr.contentDocument.documentElement.scrollHeight}px`; } catch (e) { /* ignore */ } }; }
    };
    draw();
    content.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { m.close(); return; }
      const s = e.target.closest('[data-step]');
      if (s) { i = (i + +s.dataset.step + list.length) % list.length; draw(); return; }
      const p = e.target.closest('[data-preview]');
      if (p) { m.close(); App.openPreview(p.dataset.preview); return; }
      if (e.target.closest('[data-dl]')) { downloadAsset(list[i]); return; }
      if (e.target.closest('[data-del]')) {
        const a = list[i];
        m.close();
        const undo = Store.deleteAsset(a.id);
        toast(`Deleted ${a.name}`, { action: { label: 'Undo', fn: undo } });
      }
    });
    m.el.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (e.key === 'ArrowRight' && list.length > 1) { i = (i + 1) % list.length; draw(); }
      if (e.key === 'ArrowLeft' && list.length > 1) { i = (i - 1 + list.length) % list.length; draw(); }
    });
  }

  function bind() {
    root.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-upload]')) { UploadDialog.open(fc !== 'all' ? fc : null); return; }
      const up = t.closest('[data-up]');
      if (up) { Uploads.pick(up.dataset.up); return; }
      const p = t.closest('[data-preview]');
      if (p) { App.openPreview(p.dataset.preview); return; }
      const dl = t.closest('[data-dl-asset]');
      if (dl) { downloadAsset(Store.s.assets.find((a) => a.id === dl.dataset.dlAsset)); return; }
      const card = t.closest('[data-aid]');
      if (card) lightbox(card.dataset.aid);
    });
    const qi = root.querySelector('[data-q]');
    qi.addEventListener('input', debounce(() => { q = qi.value; render(main); const n = root.querySelector('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 140));
    root.querySelector('[data-fc]').addEventListener('change', (e) => { fc = e.target.value; render(main); });
  }

  function update(topic) { if (topic === 'ui' || topic === 'live' || topic === 'comments') return; render(main); }
  /** Open one file's viewer (from Search): clears filters so it's in the list. */
  function show(id, tries = 0) {
    if (App.route !== 'assets') { if (!tries) location.hash = '#/assets'; if (tries < 20) setTimeout(() => show(id, tries + 1), 50); return; }
    q = ''; fc = 'all';
    render(main);
    lightbox(id);
  }
  return { render, update, show };
})();

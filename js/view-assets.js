'use strict';
/* ==========================================================================
   Brand Library: guidelines, logos, fonts, photos, GIFs and videos the team
   designs emails with. Files here belong to the brand, not to a campaign.
   ========================================================================== */

const Library = {
  KINDS: [
    { id: 'all', label: 'All' },
    { id: 'image', label: 'Images' },
    { id: 'gif', label: 'GIFs' },
    { id: 'video', label: 'Videos' },
    { id: 'logo', label: 'Logos' },
    { id: 'font', label: 'Fonts' },
    { id: 'guide', label: 'Guidelines' },
    { id: 'other', label: 'Other' },
  ],
  /* Supabase free plan: 1 GB of files in all, 50 MB each. Change these after upgrading the plan. */
  PLAN: { storage: 1073741824, file: 50 * 1048576 },
  ONE: { image: 'Image', gif: 'GIF', video: 'Video', logo: 'Logo', font: 'Font', guide: 'Guideline', other: 'Other' },
  MIME: { pdf: 'application/pdf', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', zip: 'application/zip' },
  ext(name) { return ((/\.([a-z0-9]{1,6})$/i.exec(name || '') || [])[1] || '').toLowerCase(); },
  mime(name) { return this.MIME[this.ext(name)] || 'application/octet-stream'; },
  isFont(a) { return /^font\//.test(a.type) || /^(ttf|otf|woff2?|eot)$/.test(this.ext(a.name)); },
  /** A sensible shelf for a new file, from its type and name. */
  guess(name, type) {
    const e = this.ext(name);
    if (/gif$/.test(type) || e === 'gif') return 'gif';
    if (/^video\//.test(type) || /^(mp4|mov|webm)$/.test(e)) return 'video';
    if (/^font\//.test(type) || /^(ttf|otf|woff2?|eot)$/.test(e)) return 'font';
    if (/logo|wordmark|lockup|monogram|favicon/i.test(name) || /svg/.test(type)) return 'logo';
    if (/pdf$/.test(type) || /guide|brand ?book|style ?guide|playbook|tone of voice/i.test(name)) return 'guide';
    if (/^image\//.test(type)) return 'image';
    return 'other';
  },
  kind(a) { return a.kind || this.guess(a.name, a.type); },
  /** Fonts preview in their own typeface. Loaded once per file. */
  fonts: new Map(),
  family(a) { return `lib_${a.id}`; },
  loadFont(a) {
    if (this.fonts.has(a.id)) return this.fonts.get(a.id);
    const u = Files.url(a.id);
    if (!u || !window.FontFace) return Promise.resolve(false);
    const p = new FontFace(this.family(a), `url(${JSON.stringify(u)})`).load()
      .then((f) => { document.fonts.add(f); return true; })
      .catch(() => { this.fonts.delete(a.id); return false; });
    this.fonts.set(a.id, p);
    return p;
  },
};

const AssetsView = (() => {
  let main = null, root = null, q = '', kind = 'all', sort = 'new', dragDepth = 0;
  let used = null; // { bytes, files } for the whole workspace

  /* ---------- Storage meter ---------- */
  function meterHTML() {
    const cap = Library.PLAN.storage;
    const u = used || { bytes: 0, files: 0 };
    const pct = Math.min(100, (u.bytes / cap) * 100);
    const lvl = pct >= 95 ? 'full' : pct >= 80 ? 'high' : '';
    const note = lvl === 'full' ? 'Almost out of space. Delete files you don’t need, or upgrade the Supabase plan.'
      : lvl === 'high' ? 'Getting full. Large videos use space fastest.'
      : `Up to ${fmtBytes(Library.PLAN.file)} per file · all brands share this space`;
    return `<div class="lib-meter${lvl ? ` ${lvl}` : ''}${used ? '' : ' loading'}" role="meter" aria-label="File storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}">
      <div class="lib-meter-top"><span class="lib-meter-k">${icon('layers', 14)}Storage</span><span class="lib-meter-v"><b>${used ? fmtBytes(u.bytes) : '—'}</b> of ${fmtBytes(cap)}</span></div>
      <div class="lib-meter-bar"><span style="width:${used ? Math.max(pct, u.bytes ? 1.2 : 0) : 0}%"></span></div>
      <div class="lib-meter-note">${esc(note)}</div>
    </div>`;
  }
  function drawMeter() { const m = root && root.querySelector('.lib-meter'); if (m) m.outerHTML = meterHTML(); }
  const loadUsage = debounce(async () => {
    if (Cloud.on) { const r = await Cloud.usage(); if (r) used = { bytes: +r.bytes || 0, files: +r.files || 0 }; }
    else { const l = Store.s.assets.filter((a) => a.size); used = { bytes: l.reduce((s, a) => s + a.size, 0), files: l.length }; }
    drawMeter();
  }, 400);

  const canEdit = () => Store.canEdit();
  const isAdmin = () => Store.canManage(Store.s.activeBrandId); // the storage meter is for admins
  const all = () => Store.library();
  const fields = (a) => [{ text: a.name, w: 10, primary: true }, { text: Library.ONE[Library.kind(a)], w: 4 }, { text: fileKind(a), w: 3 }];
  function filtered() {
    let l = all();
    if (kind !== 'all') l = l.filter((a) => Library.kind(a) === kind);
    if (q.trim()) { const hit = new Set(Search.filter(l, q, fields)); l = l.filter((a) => hit.has(a)); }
    const by = {
      new: (a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)),
      name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
      size: (a, b) => (b.size || 0) - (a.size || 0),
    }[sort];
    return l.slice().sort(by);
  }

  function thumb(a, big) {
    const u = Files.url(a.id);
    const k = Library.kind(a);
    if (k === 'font') { Library.loadFont(a); return `<span class="lib-font" style="font-family:'${Library.family(a)}', var(--font-ui, Inter), sans-serif">${big ? 'Aa Bb Cc<br>0123456789' : 'Aa'}</span>`; }
    if (/^image\//.test(a.type) && u) return `<img src="${u}" alt="${esc(a.name)}" loading="lazy" decoding="async" draggable="false" data-src="${u}">`;
    if (Media.isVideo(a.type) && u) return Media.tag(u, a.type, '', a.name);
    return `<span class="lib-doc">${icon('file', big ? 40 : 30)}<b>${esc(fileKind(a))}</b></span>`;
  }

  function chips() {
    const l = all();
    const n = (id) => (id === 'all' ? l.length : l.filter((a) => Library.kind(a) === id).length);
    return Library.KINDS.map((k) => `<button type="button" class="lib-chip${kind === k.id ? ' on' : ''}" data-kind="${k.id}" aria-pressed="${kind === k.id}">${k.label}<span>${n(k.id)}</span></button>`).join('');
  }

  function gridHTML() {
    const l = filtered();
    if (!l.length) {
      const any = all().length;
      const name = (Library.KINDS.find((k) => k.id === kind) || {}).label || '';
      const label = kind === 'gif' ? 'GIFs' : name.toLowerCase();
      return `<div class="empty-page small lib-empty">${icon('layers', 34)}
        <h2>${any ? (q ? 'No matching files' : `No ${label} yet`) : 'Your brand’s toolkit'}</h2>
        <p>${any ? (q ? 'Try a different search or filter.' : canEdit() ? `Upload ${label} and they’ll show up here.` : 'Nothing here yet.') : canEdit() ? 'Upload brand guidelines, logos, fonts, photos, GIFs and videos your team uses to design emails. Drop files anywhere on this page.' : 'Your team hasn’t added brand files yet.'}</p>
        ${canEdit() && !q ? `<button type="button" class="btn btn-primary" data-lib-upload>${icon('upload', 15)}Upload files</button>` : ''}</div>`;
    }
    return `<div class="lib-grid">${l.map((a) => {
      const k = Library.kind(a);
      return `<div class="lib-item" data-k="${k}">
        <button type="button" class="lib-card" data-aid="${a.id}" aria-label="Open ${esc(a.name)}">
          <span class="lib-thumb k-${k}">${thumb(a)}</span>
          <span class="lib-meta"><span class="lib-name" title="${esc(a.name)}">${esc(a.name)}</span><span class="lib-sub">${esc(fileKind(a))} · ${fmtBytes(a.size)}</span></span>
        </button>
        <button type="button" class="lib-dl" data-dl-asset="${a.id}" aria-label="Download ${esc(a.name)}" title="Download">${icon('download', 16)}</button>
      </div>`;
    }).join('')}</div>`;
  }

  function render(m) {
    main = m;
    const l = all();
    const total = l.reduce((s, a) => s + (a.size || 0), 0);
    main.innerHTML = `<div class="lib">
      <header class="page-head">
        <div><h1 class="page-title">Brand Library</h1><p class="page-sub">${esc(Store.brand().name)} · ${plural(l.length, 'file')} · ${fmtBytes(total)}</p></div>
        ${canEdit() ? `<div class="page-head-r"><button type="button" class="btn btn-primary" data-lib-upload>${icon('upload', 15)}Upload</button></div>` : ''}
      </header>
      ${isAdmin() ? `<div class="lib-meter-wrap">${meterHTML()}</div>` : ''}
      <div class="lib-bar">
        <label class="search">${icon('search', 15)}<input type="search" data-q placeholder="Search the library" value="${esc(q)}" aria-label="Search the library" autocomplete="off"></label>
        <span class="select-wrap sm"><select class="select sm" data-sort aria-label="Sort files"><option value="new"${sort === 'new' ? ' selected' : ''}>Newest first</option><option value="name"${sort === 'name' ? ' selected' : ''}>Name A–Z</option><option value="size"${sort === 'size' ? ' selected' : ''}>Largest first</option></select>${icon('chevronUpDown', 13)}</span>
      </div>
      <div class="lib-chips" role="toolbar" aria-label="Filter by type">${chips()}</div>
      <div class="lib-body">${gridHTML()}</div>
      <div class="lib-dropzone" aria-hidden="true"><div>${icon('upload', 26)}<b>Drop to add to the Brand Library</b><span>Any file: guidelines, logos, fonts, images, GIFs, videos</span></div></div>
    </div>`;
    root = main.firstElementChild;
    bind();
    if (isAdmin()) loadUsage();
  }
  /** Redraw only what a filter changes, keeping playing GIFs and videos as they are. */
  function refresh() {
    if (!root) return;
    root.querySelector('.lib-chips').innerHTML = chips();
    const body = root.querySelector('.lib-body');
    Media.keep(body, () => { body.innerHTML = gridHTML(); });
  }

  function upload(files) {
    if (!files || !files.length) return;
    Uploads.addLib(Array.from(files), { kind });
  }
  function pick() {
    const input = document.getElementById('file-input');
    input.accept = '';
    input.multiple = true;
    input.value = '';
    input.onchange = () => upload(input.files);
    input.click();
  }

  function viewer(id) {
    const list = filtered();
    let i = list.findIndex((a) => a.id === id);
    if (i < 0) { const a = all().find((x) => x.id === id); if (!a) return; list.unshift(a); i = 0; }
    const content = h('<div class="lb"></div>');
    const m = Modal.open({ content, className: 'lightbox lib-viewer', label: 'Brand file' });
    const draw = () => {
      const a = list[i];
      const k = Library.kind(a);
      const u = Files.url(a.id);
      const who = a.uploadedBy ? Store.user(a.uploadedBy).name : '';
      const pdf = /pdf/.test(a.type) && u;
      content.innerHTML = `
        <div class="lb-view">
          <div class="lb-scroll lib-stage k-${k}">${pdf ? `<iframe class="lib-pdf" src="${esc(u)}" title="${esc(a.name)}"></iframe>` : /^(image|video)\//.test(a.type) && u ? Media.tag(u, a.type, '', a.name) : thumb(a, true)}</div>
          ${list.length > 1 ? `<button type="button" class="lb-nav prev" data-step="-1" aria-label="Previous file">${icon('chevronLeft', 20)}</button><button type="button" class="lb-nav next" data-step="1" aria-label="Next file">${icon('chevronRight', 20)}</button>` : ''}
        </div>
        <aside class="lb-side">
          <div class="lb-side-h"><span class="muted">${i + 1} of ${list.length}</span><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></div>
          <h2 class="lb-name">${esc(a.name)}</h2>
          <dl class="lb-dl">
            <div><dt>Category</dt><dd>${canEdit() ? `<span class="select-wrap bare sm"><select class="row-sel" data-kind-of="${a.id}" aria-label="Category">${Library.KINDS.slice(1).map((x) => `<option value="${x.id}"${x.id === k ? ' selected' : ''}>${Library.ONE[x.id]}</option>`).join('')}</select>${icon('chevronUpDown', 12)}</span>` : esc(Library.ONE[k])}</dd></div>
            <div><dt>Type</dt><dd>${esc(fileKind(a))}</dd></div>
            ${a.width ? `<div><dt>Dimensions</dt><dd>${a.width} × ${a.height}</dd></div>` : ''}
            <div><dt>Size</dt><dd>${fmtBytes(a.size)}</dd></div>
            <div><dt>Added</dt><dd>${esc(new Date(a.uploadedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}${who ? ` · ${esc(who)}` : ''}</dd></div>
          </dl>
          <div class="lb-acts">
            <button type="button" class="btn btn-primary" data-dl>${icon('download', 15)}Download</button>
            ${canEdit() ? `<button type="button" class="btn btn-ghost danger" data-del>${icon('trash', 15)}Delete</button>` : ''}
          </div>
        </aside>`;
    };
    draw();
    const step = (d) => { i = (i + d + list.length) % list.length; draw(); };
    content.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { m.close(); return; }
      const s = e.target.closest('[data-step]');
      if (s) { step(+s.dataset.step); return; }
      if (e.target.closest('[data-dl]')) { downloadAsset(list[i]); return; }
      if (e.target.closest('[data-del]')) {
        const a = list[i];
        m.close();
        const undo = Store.deleteAsset(a.id);
        toast(`Deleted ${a.name}`, { action: { label: 'Undo', fn: undo } });
      }
    });
    content.addEventListener('change', (e) => {
      const s = e.target.closest('[data-kind-of]');
      if (!s) return;
      Store.updateAsset(s.dataset.kindOf, { kind: s.value });
      toast(`Moved to ${Library.KINDS.find((x) => x.id === s.value).label}`, { icon: 'check' });
    });
    m.el.addEventListener('keydown', (e) => {
      if (isTyping(e) || list.length < 2) return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    });
  }

  function bind() {
    root.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-lib-upload]')) { pick(); return; }
      const ch = t.closest('[data-kind]');
      if (ch) { kind = ch.dataset.kind; refresh(); return; }
      const dl = t.closest('[data-dl-asset]');
      if (dl) { downloadAsset(Store.s.assets.find((a) => a.id === dl.dataset.dlAsset)); return; }
      const card = t.closest('[data-aid]');
      if (card) viewer(card.dataset.aid);
    });
    const qi = root.querySelector('[data-q]');
    qi.addEventListener('input', debounce(() => { q = qi.value; refresh(); }, 120));
    root.querySelector('[data-sort]').addEventListener('change', (e) => { sort = e.target.value; refresh(); });
    // Drop files anywhere on the page.
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    root.addEventListener('dragenter', (e) => { if (!hasFiles(e) || !canEdit()) return; e.preventDefault(); dragDepth++; root.classList.add('dropping'); });
    root.addEventListener('dragover', (e) => { if (hasFiles(e) && canEdit()) e.preventDefault(); });
    root.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; root.classList.remove('dropping'); } });
    root.addEventListener('drop', (e) => {
      if (!hasFiles(e) || !canEdit()) return;
      e.preventDefault();
      dragDepth = 0;
      root.classList.remove('dropping');
      upload(e.dataTransfer.files);
    });
  }

  function update(topic) {
    if (topic === 'ui' || topic === 'live' || topic === 'comments') return;
    if (topic === 'assets' && root && root.isConnected) {
      const l = all();
      root.querySelector('.page-sub').textContent = `${Store.brand().name} · ${plural(l.length, 'file')} · ${fmtBytes(l.reduce((s, a) => s + (a.size || 0), 0))}`;
      refresh();
      if (isAdmin()) loadUsage(); // uploads and deletes change it (storage catches up a moment later)
      return;
    }
    render(main);
  }
  /** Open one file (from Search): clears filters so it's in the list. */
  function show(id, tries = 0) {
    if (App.route !== 'assets') { if (!tries) location.hash = '#/assets'; if (tries < 20) setTimeout(() => show(id, tries + 1), 50); return; }
    q = ''; kind = 'all';
    render(main);
    viewer(id);
  }
  return { render, update, show };
})();

'use strict';
/* ==========================================================================
   Campaign editor (shared by Calendar pop-up, To-Do side peek, Preview)
   + Side peek, Calendar campaign pop-up, Upload dialog
   ========================================================================== */

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/* ---------- Designer: the teammate who designs this email ---------- */
const Designer = {
  user(c) { return c && c.designer && Store.s.people.some((p) => p.id === c.designer) ? Store.user(c.designer) : null; },
  label(c, size = 20) {
    const u = this.user(c);
    if (!u) return Store.canEdit(c && c.brandId) ? `<span class="ds-ph">${icon('plus', 13)}Assign designer</span>` : '<span class="ds-ph">None</span>';
    return `${avatar(u, size)}<span class="ds-name">${esc(u.name)}${u.id === Store.meId ? ' <span class="muted">(you)</span>' : ''}</span>`;
  },
  /** Opens the teammate list; onPick(userId or '') after a choice. */
  menu(anchor, c, onPick) {
    const people = Store.members(c.brandId || Store.s.activeBrandId);
    const items = people.map((u) => ({ html: `${avatar(u, 22)}<span class="menu-label">${esc(u.name)}${u.id === Store.meId ? ' <span class="muted">(you)</span>' : ''}</span>`, checked: u.id === c.designer, onSelect: () => onPick(u.id) }));
    if (c.designer) items.push({ sep: true }, { label: 'Remove designer', icon: 'x', onSelect: () => onPick('') });
    Menu.open(anchor, items, { placement: 'bottom-start' });
  },
  /** Saved: tell the new designer (they get a notification). */
  logged(c, id) { if (id && c && c.id) Store.log('assign', { brandId: c.brandId, campaignId: c.id, ref: id }); },
};

const Editor = {
  /**
   * mount(container, campaign | draft, { ensure, onChange, focusTitle })
   * ensure() must return a saved campaign (creating it from the draft if needed).
   */
  mount(container, c0, o = {}) {
    let c = c0;
    const ensure = () => { if (o.ensure) c = o.ensure(); return c; };
    const field = (f, label, opt = {}) => {
      const v = c[f] || '';
      const tag = opt.multiline
        ? `<textarea class="input fld-in" data-f="${f}" rows="${opt.rows || 3}" placeholder="${esc(opt.placeholder || '')}">${esc(v)}</textarea>`
        : `<input class="input fld-in" data-f="${f}" type="text" value="${esc(v)}" placeholder="${esc(opt.placeholder || '')}" autocomplete="off">`;
      return `<label class="fld">
        <span class="fld-top"><span class="fld-label">${label}${opt.sub ? `<span class="fld-sub">${opt.sub}</span>` : ''}</span>${opt.max ? `<span class="fld-count${v.length > opt.max ? ' over' : ''}" data-count="${f}" data-max="${opt.max}">${v.length}/${opt.max}</span>` : ''}</span>
        ${tag}
        ${opt.tip ? `<span class="fld-tip">${opt.tip}</span>` : ''}
      </label>`;
    };
    const saved = () => c.id && Store.campaign(c.id);
    const filesHTML = (v) => {
      if (!saved()) return '';
      const list = Store.versionAssets(Store.campaign(c.id), v || 'A');
      if (!list.length) return '';
      return list.map((a) => `<div class="ed-file" data-aid="${a.id}">
        <button type="button" class="ed-grip" data-grip aria-label="Move ${esc(fileName(a))}. Drag, or use the arrow keys." title="Drag to reorder">${icon('grip', 16)}</button>
        <span class="ed-thumb">${/^(image|video)\//.test(a.type) && Files.url(a.id) ? Media.tag(Files.url(a.id), a.type) : icon(/html/.test(a.type) ? 'code' : 'file', 18)}</span>
        <span class="ed-file-meta"><span class="ed-file-name" title="${esc(fileName(a))}">${esc(fileName(a))}</span><span class="ed-file-sub">${esc(fileKind(a))} · ${fmtBytes(a.size)}${a.width ? ` · ${a.width}×${a.height}` : ''}</span></span>
        <button type="button" class="icon-btn sm" data-dl="${a.id}" aria-label="Download ${esc(a.name)}" title="Download original">${icon('download', 15)}</button>
        <button type="button" class="icon-btn sm" data-rm="${a.id}" aria-label="Remove ${esc(a.name)}" title="Remove">${icon('x', 15)}</button>
      </div>`).join('');
    };
    // Visual direction: reference files of any type. Images open in a viewer you can swipe through.
    const refsHTML = () => {
      if (!saved()) return '';
      return Store.refs(c.id).map((a) => {
        const img = /^image\//.test(a.type) && Files.url(a.id);
        const ext = (/\.([a-z0-9]{1,5})$/i.exec(a.name) || [])[1];
        return `<div class="ed-ref${img ? ' img' : ''}" data-rid="${a.id}">
          <button type="button" class="ed-ref-open" data-ref-open="${a.id}" aria-label="${img ? 'View' : 'Download'} ${esc(a.name)}" title="${esc(a.name)}">
            ${img ? `<img src="${Files.url(a.id)}" alt="" loading="lazy">` : `<span class="ed-ref-doc">${icon('file', 22)}<b>${esc((ext || 'File').toUpperCase())}</b></span>`}
            <span class="ed-ref-name">${esc(a.name)}</span>
          </button>
          <button type="button" class="ed-ref-x" data-rm="${a.id}" aria-label="Remove ${esc(a.name)}" title="Remove">${icon('x', 12)}</button>
        </div>`;
      }).join('');
    };
    const dropHTML = (v) => `<button type="button" class="ed-drop" data-drop${v ? ` data-variant="${v}"` : ''}>${icon('upload', 20)}<span><b>${v ? `Upload version ${v}` : 'Upload design'}</b><span>Drop files here or click to browse. PNG, JPG, GIF, SVG, MP4 or HTML.</span></span></button>`;
    const verHead = (v, hint) => `<div class="ed-ver-h"><span class="ab-chip">${v}</span>Version ${v}${hint ? `<span class="fld-sub">${hint}</span>` : ''}</div>`;
    const designHTML = () => (c.ab ? ['A', 'B'].map((v) => `
        <div class="ed-ver">
          ${verHead(v, v === 'B' ? 'Optional · uses A’s design if empty' : '')}
          ${dropHTML(v)}
          <div class="ed-files" data-files="${v}">${filesHTML(v)}</div>
        </div>`).join('') : `${dropHTML('')}<div class="ed-files" data-files="A">${filesHTML('A')}</div>`);
    const subjectF = (f, label) => field(f, label, { sub: 'Subject line', max: 60, placeholder: f === 'subjectB' ? (c.subject ? `Same as A: ${c.subject}` : 'Same as version A') : 'What the subscriber sees first', tip: f === 'subjectB' ? '' : 'Gmail on iPhone shows about 35–40 characters.' });
    const preF = (f, label) => field(f, label, { sub: 'Preheader text', max: 100, placeholder: f === 'preheaderB' ? (c.preheader ? `Same as A: ${c.preheader}` : 'Same as version A') : 'Supports the headline in the inbox', tip: f === 'preheaderB' ? '' : 'Shown after the subject line. 40–90 characters works well.' });
    const inboxHTML = () => (c.ab ? `
        <div class="ed-ver">${verHead('A')}${subjectF('subject', 'Headline')}${preF('preheader', 'Preview')}</div>
        <div class="ed-ver">${verHead('B', 'Leave blank to use A’s')}${subjectF('subjectB', 'Headline')}${preF('preheaderB', 'Preview')}</div>`
      : `${subjectF('subject', 'Headline')}${preF('preheader', 'Preview')}`);
    const linkId = uid('dl');
    const el = h(`<div class="ed">
      <textarea class="ed-title" data-f="title" rows="1" placeholder="Untitled campaign" aria-label="Campaign name">${esc(c.title || '')}</textarea>
      <div class="ed-props">
        <div class="ed-prop"><span class="ed-prop-k">${icon('circle', 15)}Status</span><button type="button" class="ed-prop-v" data-p="status">${pill(c.status || 'todo')}</button></div>
        <div class="ed-prop"><span class="ed-prop-k">${icon('calendar', 15)}Send</span><span class="ed-prop-row"><button type="button" class="ed-prop-v ed-prop-date" data-p="date"><span>${esc(Dates.fmt(c.sendDate, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</span></button><span class="select-wrap sm"><select class="select sm" data-f="sendTime" aria-label="Send time">${TIMES.map((t) => `<option value="${t}"${t === (c.sendTime || '09:00') ? ' selected' : ''}>${Dates.time12(t)}</option>`).join('')}</select>${icon('chevronUpDown', 13)}</span></span></div>
        <div class="ed-prop"><span class="ed-prop-k">${icon('flag', 15)}Priority</span><button type="button" class="ed-prop-v" data-p="priority">${prio(c.priority || 'medium')}</button></div>
        <div class="ed-prop"><span class="ed-prop-k">${icon('user', 15)}Designer</span><button type="button" class="ed-prop-v ed-person" data-p="designer">${Designer.label(c)}</button></div>
        <label class="ed-prop ed-prop-ab"><span class="ed-prop-k">${icon('split', 15)}A/B test</span><span class="ed-prop-row"><input type="checkbox" class="switch" data-ab role="switch" ${c.ab ? 'checked' : ''} aria-label="A/B test"><span class="ed-prop-hint">${c.ab ? 'Test the headline, preview or design' : 'Optional'}</span></span></label>
      </div>
      <section class="ed-sec">
        <h3 class="ed-h">Inbox</h3>
        <div class="ed-inbox">${inboxHTML()}</div>
      </section>
      <section class="ed-sec">
        <h3 class="ed-h">Graphics copy</h3>
        ${field('banner', 'Top strip banner', { sub: 'Optional', placeholder: 'Free shipping on orders $35+' })}
        ${field('headline', 'Headline', { placeholder: 'Main line on the design' })}
        ${field('subheadline', 'Subheadline', { sub: 'Optional', placeholder: 'Supporting line, if needed' })}
        <div class="fld">
          <span class="fld-top"><span class="fld-label">Body</span></span>
          <div class="ed-rt" data-rt></div>
          <span class="fld-tip ed-rt-tip">Tip: type <kbd>/</kbd> in the box for the same blocks. Paste or drop images straight in.</span>
        </div>
        ${field('cta', 'Button', { sub: 'Call to action', placeholder: 'Shop now' })}
      </section>
      <section class="ed-sec">
        <h3 class="ed-h">Visual direction<span class="fld-sub">Optional</span></h3>
        <label class="fld">
          <span class="sr-only">Visual direction notes</span>
          <textarea class="input fld-in" data-f="direction" rows="3" placeholder="Describe the look you want: mood, colors, layout, photos, brands you like… Paste images here to attach them.">${esc(c.direction || '')}</textarea>
        </label>
        <div class="ed-refs${saved() && Store.refs(c.id).length ? ' has' : ''}">
          ${refsHTML()}
          <button type="button" class="ed-ref-add" data-ref-add aria-label="Attach reference files">${icon('paperclip', 16)}<span>Attach files</span></button>
        </div>
        <p class="fld-tip ed-ref-tip">Paste images into the notes box, drop files here, or attach them. Any file type. Click an image to view it full size.</p>
      </section>
      <section class="ed-sec">
        <h3 class="ed-h">Design</h3>
        <div class="ed-design">${designHTML()}</div>
        <div class="fld ed-link">
          <label class="fld-label" for="${linkId}">Design Link</label>
          <span class="ed-link-box"><input class="input fld-in" id="${linkId}" data-link type="text" inputmode="url" autocapitalize="off" spellcheck="false" autocomplete="off" value="${esc(c.designLink || '')}" aria-describedby="${linkId}e"><a class="icon-btn sm ed-link-go" target="_blank" rel="noopener noreferrer" aria-label="Open design link" title="Open link" hidden>${icon('openExternal', 16)}</a></span>
          <span class="fld-err" id="${linkId}e" role="alert" hidden></span>
        </div>
      </section>
    </div>`);
    container.append(el);
    // Clients read the brief, they don't edit it: text stays selectable to copy.
    if (!Store.canEdit(c.brandId || Store.s.activeBrandId)) {
      el.classList.add('ro');
      $$('textarea, input:not([type=checkbox])', el).forEach((n) => { n.readOnly = true; n.placeholder = ''; });
      $$('select, input[type=checkbox], [data-p]', el).forEach((n) => { n.disabled = true; });
    }
    $$('textarea', el).forEach((t) => requestAnimationFrame(() => autosize(t)));
    // Body: rich text (headings, lists, tables, dividers, images).
    const canEditBody = Store.canEdit(c.brandId || Store.s.activeBrandId);
    RichText.mount(el.querySelector('[data-rt]'), {
      html: c.bodyHtml || RichText.fromText(c.body),
      editable: canEditBody,
      placeholder: canEditBody ? 'Write the body copy, or type / for blocks' : '',
      onChange: (html, text) => save({ bodyHtml: html, body: text }, 'body'),
      upload: (files) => Uploads.add(files, ensure().id, { inline: true }),
    });
    // Images taken out of a body stay stored for a while (undo); clear ones no campaign uses any more.
    if (saved() && canEditBody) {
      const used = new Set(Store.s.campaigns.flatMap((x) => RichText.ids(x.bodyHtml)));
      const old = Date.now() - 15 * 60000;
      Store.s.assets.filter((a) => a.inline && a.campaignId === c.id && !used.has(a.id) && Date.parse(a.uploadedAt) < old).forEach((a) => Store.deleteAsset(a.id));
    }
    if (o.focusTitle) requestAnimationFrame(() => { const t = el.querySelector('.ed-title'); t.focus(); });

    const save = (patch, f) => {
      const cc = ensure();
      Store.updateCampaign(cc.id, patch, { silent: true });
      if (o.onChange) o.onChange(f, cc);
      return cc;
    };
    el.addEventListener('input', (e) => {
      const f = e.target.dataset.f;
      if (!f) return;
      if (e.target.tagName === 'TEXTAREA') autosize(e.target);
      const cnt = el.querySelector(`[data-count="${f}"]`);
      if (cnt) { const n = e.target.value.length; cnt.textContent = `${n}/${cnt.dataset.max}`; cnt.classList.toggle('over', n > +cnt.dataset.max); }
      save({ [f]: e.target.value }, f);
    });
    // Design Link: saved only when it is a real web address; anything else shows an error.
    const linkIn = el.querySelector('[data-link]'), linkGo = el.querySelector('.ed-link-go'), linkErr = el.querySelector('.fld-err');
    const linkState = (bad) => {
      linkErr.hidden = !bad;
      linkErr.textContent = bad ? LINK_ERROR : '';
      linkIn.classList.toggle('bad', bad);
      linkIn.setAttribute('aria-invalid', String(bad));
      const url = parseLink(linkIn.value);
      linkGo.hidden = !url;
      if (url) linkGo.href = url; else linkGo.removeAttribute('href');
    };
    const commitLink = () => {
      if (linkIn.readOnly) return;
      const v = linkIn.value.trim(), url = parseLink(v);
      if (v && !url) { linkState(true); return; }
      linkIn.value = url;
      linkState(false);
      if (url !== (c.designLink || '')) save({ designLink: url }, 'designLink');
    };
    linkState(false);
    linkIn.addEventListener('input', (e) => {
      if (e.inputType === 'insertFromPaste') commitLink(); // a pasted link saves, or errors, right away
      else linkState(linkIn.classList.contains('bad') && !!linkIn.value.trim() && !parseLink(linkIn.value));
    });
    linkIn.addEventListener('blur', commitLink);
    linkIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') commitLink(); });
    el.addEventListener('keydown', (e) => { if (e.target.classList.contains('ed-title') && e.key === 'Enter') { e.preventDefault(); const n = el.querySelector('[data-f="subject"]'); if (n) n.focus(); } });
    el.addEventListener('click', (e) => {
      const p = e.target.closest('[data-p]');
      if (p) {
        const k = p.dataset.p;
        if (k === 'status') Menu.open(p, STATUSES.map((s) => ({ html: pill(s.id), checked: s.id === c.status, onSelect: () => { save({ status: s.id }, 'status'); p.innerHTML = pill(s.id); } })));
        if (k === 'priority') Menu.open(p, PRIORITIES.map((s) => ({ html: prio(s.id), checked: s.id === c.priority, onSelect: () => { save({ priority: s.id }, 'priority'); p.innerHTML = prio(s.id); } })));
        if (k === 'designer') Designer.menu(p, c, (id) => { const cc = save({ designer: id }, 'designer'); Designer.logged(cc, id); p.innerHTML = Designer.label(cc); });
        if (k === 'date') DatePop.open(p, c.sendDate, (d) => { save({ sendDate: d }, 'sendDate'); p.firstElementChild.textContent = Dates.fmt(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }, { marked: markedDates() });
        return;
      }
      const dz = e.target.closest('[data-drop]');
      if (dz) { const cc = ensure(); Uploads.pick(cc.id, () => refreshFiles(), { variant: dz.dataset.variant || undefined }); return; }
      if (e.target.closest('[data-ref-add]')) { const cc = ensure(); Uploads.pick(cc.id, () => refreshFiles(), { ref: true }); return; }
      const ro = e.target.closest('[data-ref-open]');
      if (ro) {
        const a = Store.s.assets.find((x) => x.id === ro.dataset.refOpen);
        if (a && /^image\//.test(a.type)) RefViewer.open(c.id, a.id); else downloadAsset(a);
        return;
      }
      const dl = e.target.closest('[data-dl]');
      if (dl) { downloadAsset(Store.s.assets.find((x) => x.id === dl.dataset.dl)); return; }
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        const a = Store.s.assets.find((x) => x.id === rm.dataset.rm);
        const undo = Store.deleteAsset(rm.dataset.rm);
        refreshFiles();
        if (o.onChange) o.onChange('assets', c);
        toast(`Removed ${a ? a.name : 'file'}`, { action: { label: 'Undo', fn: () => { undo(); refreshFiles(); if (o.onChange) o.onChange('assets', c); } } });
      }
    });
    el.addEventListener('change', (e) => {
      if (!e.target.matches('[data-ab]')) return;
      save({ ab: e.target.checked }, 'ab');
      el.querySelector('.ed-prop-hint').textContent = c.ab ? 'Test the headline, preview or design' : 'Optional';
      el.querySelector('.ed-inbox').innerHTML = inboxHTML();
      el.querySelector('.ed-design').innerHTML = designHTML();
    });
    // Drag files onto an upload zone (design) or the attachments (visual direction).
    const zone = (t) => t.closest && t.closest('[data-drop], .ed-refs');
    el.addEventListener('dragover', (e) => { const z = zone(e.target); if (!z) return; e.preventDefault(); el.querySelectorAll('.over').forEach((x) => x !== z && x.classList.remove('over')); z.classList.add('over'); });
    el.addEventListener('dragleave', (e) => { const z = zone(e.target); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
    el.addEventListener('drop', async (e) => {
      const z = zone(e.target);
      if (!z) return;
      e.preventDefault();
      z.classList.remove('over');
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      const cc = ensure();
      await Uploads.add(files, cc.id, z.matches('.ed-refs') ? { ref: true } : { variant: z.dataset.variant || undefined });
      refreshFiles();
      if (o.onChange) o.onChange('assets', cc);
    });
    // Paste files (screenshots, copied images, files copied in Finder) into Visual direction: they attach.
    el.addEventListener('paste', async (e) => {
      if (e.defaultPrevented || !e.target.closest || !e.target.closest('[data-f="direction"], .ed-refs')) return;
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (!files.length) return; // plain text pastes as usual
      e.preventDefault();
      const cc = ensure();
      const added = await Uploads.add(files, cc.id, { ref: true });
      refreshFiles();
      if (added.length && o.onChange) o.onChange('assets', cc);
    });
    const refreshFiles = () => {
      el.querySelectorAll('[data-files]').forEach((box) => { Media.keep(box, () => { box.innerHTML = filesHTML(box.dataset.files); }); });
      const refs = el.querySelector('.ed-refs');
      if (refs) { const add = refs.querySelector('[data-ref-add]'); refs.innerHTML = refsHTML(); refs.append(add); refs.classList.toggle('has', !!(saved() && Store.refs(c.id).length)); }
    };
    // Reorder design files: drag the grip, or focus it and press the arrow keys.
    let quiet = false;
    const saveOrder = (ids) => { quiet = true; Store.reorderAssets(ids); quiet = false; }; // the store update refreshes the preview
    el.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('[data-grip]');
      if (!g || e.button !== 0) return;
      Sortable.start(e, g.closest('.ed-file'), saveOrder);
    });
    el.addEventListener('keydown', (e) => {
      const g = e.target.closest('[data-grip]');
      if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const row = g.closest('.ed-file'), box = row.parentElement;
      const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      if (!sib) return;
      box.insertBefore(row, e.key === 'ArrowUp' ? sib : sib.nextSibling);
      g.focus();
      saveOrder(Array.from(box.children).map((r) => r.dataset.aid));
    });
    const unsub = Store.sub((topic) => { if (topic === 'assets') { if (!quiet) refreshFiles(); if (o.onChange) o.onChange('assets', c); } });
    return { el, refreshFiles, get campaign() { return c; }, destroy() { unsub(); el.remove(); } };
  },
};

/* ---------- Visual direction viewer: reference images full size, swipe or arrow through them ---------- */
const RefViewer = {
  open(campaignId, startId) {
    const list = Store.refs(campaignId).filter((a) => /^image\//.test(a.type) && Files.url(a.id));
    let i = Math.max(0, list.findIndex((a) => a.id === startId));
    if (!list.length) return;
    const many = list.length > 1;
    const content = h(`<div class="rv">
      <header class="rv-head">
        <span class="rv-count" aria-live="polite"></span>
        <span class="rv-name"></span>
        <span class="rv-acts">
          <button type="button" class="rv-btn" data-dl aria-label="Download original" title="Download original">${icon('download', 18)}</button>
          <button type="button" class="rv-btn" data-close aria-label="Close" title="Close (Esc)">${icon('x', 18)}</button>
        </span>
      </header>
      <div class="rv-track" tabindex="-1">${list.map((a) => `<figure class="rv-slide"><img src="${Files.url(a.id)}" alt="${esc(a.name)}" draggable="false"></figure>`).join('')}</div>
      ${many ? `<button type="button" class="rv-nav prev" data-step="-1" aria-label="Previous image">${icon('chevronLeft', 22)}</button><button type="button" class="rv-nav next" data-step="1" aria-label="Next image">${icon('chevronRight', 22)}</button>
      <div class="rv-dots" aria-hidden="true">${list.map(() => '<i></i>').join('')}</div>` : ''}
    </div>`);
    const m = Modal.open({ content, className: 'refview', label: 'Visual direction images' });
    const track = content.querySelector('.rv-track');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sync = () => {
      const a = list[i];
      content.querySelector('.rv-count').textContent = many ? `${i + 1} of ${list.length}` : '';
      content.querySelector('.rv-name').textContent = a.name;
      content.querySelectorAll('.rv-dots i').forEach((d, k) => d.classList.toggle('on', k === i));
      const p = content.querySelector('.prev'), n = content.querySelector('.next');
      if (p) p.disabled = i === 0;
      if (n) n.disabled = i === list.length - 1;
    };
    const go = (k, smooth = true) => {
      i = Math.min(list.length - 1, Math.max(0, k));
      track.scrollTo({ left: i * track.clientWidth, behavior: smooth && !calm ? 'smooth' : 'auto' });
      sync();
    };
    // Swiping (or a trackpad) moves the track; the nearest image becomes the current one.
    track.addEventListener('scroll', debounce(() => { const k = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (k !== i) { i = k; sync(); } }, 60));
    // Mouse: drag to swipe, like a finger. The image follows the pointer; on release a quick flick
    // or a drag past a fifth of the width moves to the next image.
    let drag = null, quietUntil = 0;
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !many) return;
      drag = { x: e.clientX, left: track.scrollLeft, t: e.timeStamp, moved: false };
      track.setPointerCapture(e.pointerId);
    });
    track.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      if (!drag.moved) { drag.moved = true; track.classList.add('dragging'); }
      track.scrollLeft = drag.left - dx;
    });
    const endDrag = (e) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      track.classList.remove('dragging');
      if (!d.moved) return;
      const dx = e.clientX - d.x, v = dx / Math.max(1, e.timeStamp - d.t);
      const w = track.clientWidth;
      const step = Math.abs(v) > 0.4 || Math.abs(dx) > w / 5 ? (dx < 0 ? 1 : -1) : 0;
      go(Math.round(d.left / w) + step);
      quietUntil = Date.now() + 80; // the click that ends a drag doesn't close the viewer
    };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    content.addEventListener('click', (e) => {
      if (Date.now() < quietUntil) return;
      if (e.target.closest('[data-close]') || e.target.classList.contains('rv-slide')) { m.close(); return; }
      if (e.target.closest('[data-dl]')) { downloadAsset(list[i]); return; }
      const st = e.target.closest('[data-step]');
      if (st) go(i + Number(st.dataset.step));
    });
    const onKey = (e) => {
      if (Modal.top() !== m) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
    };
    document.addEventListener('keydown', onKey);
    const onResize = () => go(i, false);
    window.addEventListener('resize', onResize);
    const close0 = m.close;
    m.close = (r) => { document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); close0(r); };
    requestAnimationFrame(() => go(i, false));
  },
};

/** A file's name as people wrote it (some arrive URL-encoded, like "%E2%80%99"). */
function fileName(a) {
  const n = String((a && a.name) || 'File');
  try { return /%[0-9a-f]{2}/i.test(n) ? decodeURIComponent(n) : n; } catch (e) { return n; }
}

/* ---------- Drag to reorder: the row follows the pointer 1:1, the others slide out of its way ---------- */
const Sortable = {
  scroller(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return null;
  },
  /** Starts a drag from a grip's pointerdown. onDrop(ids in the new order) runs once the row has settled. */
  start(e, row, onDrop) {
    const box = row.parentElement;
    const rows = Array.from(box.children);
    if (rows.length < 2) return;
    e.preventDefault();
    const from = rows.indexOf(row);
    const rects = rows.map((r) => r.getBoundingClientRect());
    const gap = rects[1].top - rects[0].bottom;
    const step = rects[from].height + gap;
    const sc = this.scroller(box);
    const s0 = sc ? sc.scrollTop : 0;
    const y0 = e.clientY;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let y = y0, to = from, raf = 0;
    const grip = e.target.closest('[data-grip]') || row;
    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    box.classList.add('sorting');
    row.classList.add('lifted');
    document.body.classList.add('is-sorting');
    const rubber = (x, lim) => (x * lim * 0.55) / (lim + 0.55 * Math.abs(x)); // soft edge past the first/last slot
    const layout = () => {
      const dy = y - y0 + (sc ? sc.scrollTop - s0 : 0);
      const lo = rects[0].top - rects[from].top, hi = rects[rows.length - 1].bottom - rects[from].bottom;
      const d = dy < lo ? lo + rubber(dy - lo, 120) : dy > hi ? hi + rubber(dy - hi, 120) : dy;
      row.style.transform = `translateY(${d}px)`;
      const mid = rects[from].top + rects[from].height / 2 + d;
      to = from;
      rows.forEach((r, i) => {
        const m = rects[i].top + rects[i].height / 2;
        if (i < from && mid < m) to = Math.min(to, i);
        if (i > from && mid > m) to = Math.max(to, i);
      });
      rows.forEach((r, i) => {
        if (i === from) return;
        const shift = from < to && i > from && i <= to ? -step : from > to && i < from && i >= to ? step : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    // Near the top or bottom of the scrolling panel, keep scrolling so any slot is reachable.
    const tick = () => {
      if (sc) {
        const r = sc.getBoundingClientRect(), edge = 64;
        const v = y < r.top + edge ? -Math.min(18, (r.top + edge - y) / 3) : y > r.bottom - edge ? Math.min(18, (y - (r.bottom - edge)) / 3) : 0;
        if (v) { sc.scrollTop += v; layout(); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = (ev) => { y = ev.clientY; layout(); };
    const up = () => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      document.body.classList.remove('is-sorting');
      const off = to > from ? rects[to].bottom - rects[from].bottom : to < from ? rects[to].top - rects[from].top : 0;
      row.classList.add('settling');
      row.style.transform = `translateY(${off}px)`;
      const finish = () => {
        box.classList.add('no-anim');
        rows.forEach((r) => { r.style.transform = ''; });
        row.classList.remove('lifted', 'settling');
        if (to !== from) box.insertBefore(row, to > from ? rows[to].nextSibling : rows[to]);
        void box.offsetHeight;
        box.classList.remove('sorting', 'no-anim');
        if (to !== from) onDrop(Array.from(box.children).map((r) => r.dataset.aid));
      };
      if (calm) finish(); else setTimeout(finish, 320);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    layout();
  },
};

function fileKind(a) {
  if (/svg/.test(a.type)) return 'SVG';
  if (/html/.test(a.type)) return 'HTML';
  if (/quicktime/.test(a.type)) return 'MOV';
  if (/^video\//.test(a.type)) return (/video\/(\w+)/.exec(a.type)[1] || 'Video').toUpperCase();
  const m = /image\/(\w+)/.exec(a.type);
  if (m) return m[1].toUpperCase().replace('JPEG', 'JPG');
  const e = /\.([a-z0-9]{1,6})$/i.exec(a.name || '');
  return e ? e[1].toUpperCase() : 'File';
}
function markedDates() {
  const m = new Map();
  Store.campaigns().forEach((c) => m.set(c.sendDate, m.has(c.sendDate) ? `${m.get(c.sendDate)}, ${c.title}` : c.title || 'Untitled'));
  return m;
}

/* ---------- To-Do side peek ---------- */
const Peek = {
  open(id) {
    const c = Store.campaign(id);
    if (!c) return;
    const content = h(`<div class="peek-in">
      <header class="peek-head">
        <div class="peek-crumb"><span>To-Do</span>${icon('chevronRight', 14)}<span class="peek-crumb-t">${esc(c.title || 'Untitled')}</span></div>
        <div class="peek-acts">
          <button type="button" class="btn btn-secondary sm" data-preview>${icon('display', 15)}Preview</button>
          <button type="button" class="icon-btn" data-more aria-label="More">${icon('more', 18)}</button>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button>
        </div>
      </header>
      <div class="peek-body"></div>
    </div>`);
    const m = Modal.open({ content, className: 'peek', label: 'Campaign', onClose: () => { ed.destroy(); App.renderView(); } });
    const ed = Editor.mount(content.querySelector('.peek-body'), c, {
      onChange: (f) => { if (f === 'title') content.querySelector('.peek-crumb-t').textContent = c.title || 'Untitled'; App.live(); },
    });
    content.querySelector('[data-close]').onclick = () => m.close();
    content.querySelector('[data-preview]').onclick = () => { m.close(); App.openPreview(c.id); };
    content.querySelector('[data-more]').onclick = (e) => Menu.open(e.currentTarget, [
      { label: 'Duplicate', icon: 'duplicate', onSelect: () => { const d = Store.duplicateCampaign(c.id); m.close(); toast('Campaign duplicated'); Peek.open(d.id); } },
      { sep: true },
      { label: 'Delete campaign', icon: 'trash', danger: true, onSelect: () => { m.close(); const undo = Store.deleteCampaign(c.id); toast(`Deleted ${c.title || 'campaign'}`, { action: { label: 'Undo', fn: undo } }); } },
    ], { placement: 'bottom-end' });
  },
};

/* ---------- Calendar pop-up: copy on the left, live iPhone Gmail on the right ---------- */
const CampaignModal = {
  open(date, campaignId, o = {}) {
    let curId = o.isNew ? null : (campaignId || (Store.byDate(date)[0] || {}).id || null);
    let ed = null, dev = null, gm = null;
    let dark = false, gview = 'message', commentMode = false;
    const draftFor = (d) => ({ id: null, brandId: Store.s.activeBrandId, title: '', status: 'todo', priority: 'medium', sendDate: d, sendTime: Store.brand().sendTime || '09:00', subject: '', preheader: '', banner: '', headline: '', subheadline: '', body: '', cta: '', direction: '', ab: false, designer: '' });
    let draft = curId ? null : draftFor(date);
    const current = () => (curId ? Store.campaign(curId) : draft);

    const content = h(`<div class="cmd">
      <header class="cmd-head">
        <div class="cmd-head-l"><div class="cmd-date"></div><div class="cmd-tabs" role="tablist"></div></div>
        <div class="cmd-head-r">
          <span class="cmd-saved" aria-live="polite"></span>
          <button type="button" class="btn btn-secondary sm" data-open-preview aria-label="Open in Preview" title="Open in Preview">${icon('display', 15)}<span>Open in Preview</span></button>
          <button type="button" class="icon-btn" data-more aria-label="More">${icon('more', 18)}</button>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button>
        </div>
      </header>
      <div class="cmd-body">
        <div class="cmd-left"></div>
        <div class="cmd-right">
          <div class="cmd-stage"><button type="button" class="cmd-expand" data-expand aria-label="Full screen preview" title="Full screen">${icon('expand', 16)}</button><div class="pv-hint" aria-live="polite"><span>Click to comment, or drag to mark an area</span></div></div>
          <div class="cmd-controls">
            <div class="seg sm seg-ab" data-seg="ab" role="radiogroup" aria-label="A/B version" hidden><button type="button" class="seg-item" data-v="A" role="radio">A</button><button type="button" class="seg-item" data-v="B" role="radio">B</button></div>
            <div class="seg sm" data-seg="gview"><button type="button" class="seg-item" data-v="inbox">Inbox</button><button type="button" class="seg-item" data-v="message">Email</button></div>
            <div class="seg sm" data-seg="theme"><button type="button" class="seg-item" data-v="light" aria-label="Light mode">${icon('sun', 15)}</button><button type="button" class="seg-item" data-v="dark" aria-label="Dark mode">${icon('moon', 15)}</button></div>
            <button type="button" class="tool-btn" data-comment aria-pressed="false" aria-label="Comment" title="Comment (C)">${icon('bubblePlus', 17)}<span>Comment</span><kbd class="tool-kbd" aria-hidden="true">C</kbd></button>
          </div>
        </div>
      </div>
    </div>`);
    Comments.own('modal'); // the comments move to this phone until the pop-up closes
    const unsub = Store.sub((topic) => { if (topic === 'comments' || topic === 'users') Comments.refresh(); });
    const modal = Modal.open({ content, className: 'cmodal', label: 'Campaign', onClose: () => { unsub(); document.removeEventListener('keydown', onKey, true); Comments.own(''); if (ed) ed.destroy(); if (dev) dev.destroy(); clearTimeout(savedT); App.renderView(); } });

    let savedT = 0;
    const flashSaved = () => {
      const s = content.querySelector('.cmd-saved');
      s.innerHTML = `${icon('check', 13)}Saved`;
      s.classList.add('on');
      clearTimeout(savedT);
      savedT = setTimeout(() => s.classList.remove('on'), 1600);
    };
    const drawHead = () => {
      const c = current();
      content.querySelector('.cmd-date').textContent = Dates.fmt(c.sendDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      const list = Store.byDate(c.sendDate);
      const tabs = content.querySelector('.cmd-tabs');
      tabs.innerHTML = `${list.map((x) => `<button type="button" class="cmd-tab${x.id === curId ? ' on' : ''}" data-tab="${x.id}" role="tab" title="${esc(statusLabel(x.status))}">${esc(x.title || 'Untitled')}</button>`).join('')}
        ${!curId ? '<span class="cmd-tab on draft">New campaign</span>' : ''}
        <button type="button" class="cmd-tab add" data-new aria-label="New campaign on this date">${icon('plus', 14)}${list.length || !curId ? '' : 'New'}</button>`;
      content.querySelector('[data-open-preview]').disabled = !curId;
      content.querySelector('[data-more]').disabled = !curId;
    };
    const ctxFor = () => ({ surface: 'phone', dark, campaign: Store.shown(current()), brand: Store.brand(current().brandId), source: Store.designSource(curId ? current() : null), account: Store.me() });
    let showCopy = false;
    const isEmpty = () => !showCopy && Store.designSource(curId ? current() : null).kind === 'copy';
    const ensureCampaign = () => {
      if (!curId) {
        const { id: _omit, ...fields } = draft;
        const c = Store.addCampaign(fields);
        curId = c.id;
        draft = null;
        drawHead();
        return c;
      }
      return Store.campaign(curId);
    };
    // Comments: the same threads as the Preview page, pinned on this phone.
    const attachComments = (api) => Comments.attach(curId ? api.target() : null, {
      owner: 'modal', campaignId: curId, surface: 'phone', view: api.st.view, variant: curId ? Store.variant(current()) : 'A', source: api.ctx.source, mode: commentMode,
    });
    const setCommentMode = (onn) => {
      if (onn && !gm) { toast('Upload a design first, then leave comments on it.'); return; }
      if (onn && !curId) { ensureCampaign(); attachComments(gm); } // a comment needs a saved campaign
      if (onn && !gm.target()) { toast('Open the campaign email to leave comments.'); return; }
      commentMode = onn;
      content.querySelector('.cmd-right').classList.toggle('commenting', onn);
      const b = content.querySelector('[data-comment]');
      b.classList.toggle('on', onn);
      b.setAttribute('aria-pressed', onn);
      Comments.setMode(onn);
    };
    // C turns commenting on and off, unless you're typing. Esc leaves it before it closes the pop-up.
    const onKey = (e) => {
      if (Modal.top() !== modal || isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === 'c' || e.key === 'C') && !e.repeat) { e.preventDefault(); setCommentMode(!commentMode); }
      if (e.key === 'Escape' && commentMode && !Pop.stack.length) { e.preventDefault(); e.stopImmediatePropagation(); setCommentMode(false); }
    };
    document.addEventListener('keydown', onKey, true);
    // No design yet: an upload zone takes the phone's place, like in Preview.
    const mountPhone = (stIn) => {
      const stage = content.querySelector('.cmd-stage');
      const empty = isEmpty();
      content.querySelector('.cmd-right').classList.toggle('is-empty', empty);
      if (gm) { gm.destroy(); gm = null; }
      if (empty) {
        Comments.detach('modal');
        if (commentMode) setCommentMode(false);
        if (dev) { dev.destroy(); dev = null; }
        const ab = curId && current().ab ? Store.variant(current()) : '';
        const old = stage.querySelector('.cmd-empty');
        if (!old || old.dataset.ab !== ab) {
          if (old) old.remove();
          stage.insertAdjacentHTML('beforeend', `<div class="cmd-empty" data-ab="${ab}">
            <button type="button" class="pv-empty" data-up>
              <span class="pv-empty-ic">${icon('upload', 24)}</span>
              <span class="pv-empty-t">${ab ? `Upload version ${ab}` : 'Upload design'}</span>
              <span class="pv-empty-s">Click to add a file, or drag it here</span>
              <span class="pv-empty-f">PNG, JPG, GIF, WebP, SVG, MP4 or HTML</span>
            </button>
            <button type="button" class="link-btn pv-empty-alt" data-copydraft>Preview the copy draft instead</button>
          </div>`);
        }
        return;
      }
      const e0 = stage.querySelector('.cmd-empty');
      if (e0) e0.remove();
      if (!dev) dev = Devices.mount(stage, 'phone', { pad: 20, dark });
      gm = Gmail.mount(dev.screen, Object.assign(ctxFor(), { onRender: attachComments, onView: (v) => { gview = v; syncSeg(); } }), Object.assign({ view: gview }, stIn));
    };
    const refresh = () => { if (isEmpty() === !!gm) mountPhone(); else if (gm) gm.update(ctxFor()); };
    const refreshPhone = debounce(refresh, 140);
    const syncSeg = () => {
      content.querySelectorAll('[data-seg="gview"] .seg-item').forEach((b) => b.classList.toggle('on', b.dataset.v === gview));
      content.querySelectorAll('[data-seg="theme"] .seg-item').forEach((b) => b.classList.toggle('on', b.dataset.v === (dark ? 'dark' : 'light')));
      const c = curId && current();
      const abSeg = content.querySelector('[data-seg="ab"]');
      abSeg.hidden = !(c && c.ab);
      abSeg.querySelectorAll('.seg-item').forEach((b) => { const on = !!c && b.dataset.v === Store.variant(c); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    };
    const mountEditor = (focusTitle) => {
      if (ed) ed.destroy();
      const left = content.querySelector('.cmd-left');
      left.scrollTop = 0;
      ed = Editor.mount(left, current(), {
        focusTitle,
        ensure: ensureCampaign,
        onChange: (f) => {
          flashSaved();
          if (f === 'title' || f === 'status' || f === 'sendDate') drawHead();
          if (f === 'ab') { syncSeg(); mountPhone(); return; }
          if ((f === 'subjectB' || f === 'preheaderB') && Store.variant(current()) !== 'B') { Store.setVariant(curId, 'B'); syncSeg(); }
          refreshPhone();
        },
      });
    };
    drawHead();
    mountEditor(!curId);
    syncSeg();
    requestAnimationFrame(() => mountPhone());

    content.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-close]')) { modal.close(); return; }
      const tab = t.closest('[data-tab]');
      if (tab && tab.dataset.tab !== curId) { curId = tab.dataset.tab; draft = null; drawHead(); mountEditor(false); showCopy = false; syncSeg(); refresh(); return; }
      if (t.closest('[data-new]')) { curId = null; draft = draftFor(current() ? current().sendDate : date); drawHead(); mountEditor(true); showCopy = false; syncSeg(); refresh(); return; }
      if (t.closest('[data-up]')) { const cc = ensureCampaign(); Uploads.pick(cc.id, null, { variant: Store.variant(cc) }); return; }
      const abv = t.closest('[data-seg="ab"] .seg-item');
      if (abv && curId) { Store.setVariant(curId, abv.dataset.v); syncSeg(); mountPhone(gm ? { view: gm.st.view, openId: gm.st.openId } : undefined); return; }
      if (t.closest('[data-copydraft]')) { showCopy = true; mountPhone(); return; }
      if (t.closest('[data-comment]')) { setCommentMode(!commentMode); return; }
      if (t.closest('[data-expand]') && gm && dev) {
        if (commentMode) setCommentMode(false);
        Fullview.open({
          ctx: ctxFor(), surface: 'phone', dark, st: { view: gm.st.view, openId: gm.st.openId },
          from: () => (dev ? dev.screen.getBoundingClientRect() : null),
          onClose: (st) => {
            dark = st.dark;
            if (st.surface === 'phone') gview = st.view;
            syncSeg();
            mountPhone(st.surface === 'phone' ? { view: st.view, openId: st.openId } : undefined);
          },
        });
        return;
      }
      if (t.closest('[data-open-preview]') && curId) { const id = curId; modal.close(); App.openPreview(id); return; }
      const more = t.closest('[data-more]');
      if (more && curId) {
        const c = current();
        Menu.open(more, [
          { label: 'Duplicate', icon: 'duplicate', onSelect: () => { const d = Store.duplicateCampaign(c.id); curId = d.id; drawHead(); mountEditor(false); refresh(); toast('Campaign duplicated'); } },
          { sep: true },
          { label: 'Delete campaign', icon: 'trash', danger: true, onSelect: () => { modal.close(); const undo = Store.deleteCampaign(c.id); toast(`Deleted ${c.title || 'campaign'}`, { action: { label: 'Undo', fn: undo } }); } },
        ], { placement: 'bottom-end' });
        return;
      }
      const sv = t.closest('[data-seg="gview"] .seg-item');
      if (sv) { if (gm) gm.setView(sv.dataset.v); gview = sv.dataset.v; syncSeg(); return; }
      const th = t.closest('[data-seg="theme"] .seg-item');
      if (th) { dark = th.dataset.v === 'dark'; syncSeg(); if (gm) gm.update(ctxFor()); }
    });
    // Drop files on the upload zone
    const stageEl = content.querySelector('.cmd-stage');
    const zone = () => stageEl.querySelector('.pv-empty');
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    stageEl.addEventListener('dragover', (e) => { if (!hasFiles(e) || !zone()) return; e.preventDefault(); zone().classList.add('over'); });
    stageEl.addEventListener('dragleave', (e) => { if (zone() && !stageEl.contains(e.relatedTarget)) zone().classList.remove('over'); });
    stageEl.addEventListener('drop', (e) => {
      if (!hasFiles(e) || !zone()) return;
      e.preventDefault();
      zone().classList.remove('over');
      const cc = ensureCampaign();
      Uploads.add(Array.from(e.dataTransfer.files), cc.id, { variant: Store.variant(cc) });
    });
  },
};

/* ---------- Upload dialog (pick campaign + drop zone) ---------- */
const UploadDialog = {
  open(campaignId) {
    const list = Store.campaigns();
    if (!list.length) { toast('Create a campaign first, then upload its design.'); return; }
    let sel = campaignId && Store.campaign(campaignId) ? campaignId : (Store.defaultCampaign() || list[0]).id;
    const content = h(`<div class="upd">
      <header class="upd-head"><h2>Upload design</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button></header>
      <label class="fld"><span class="fld-top"><span class="fld-label">Campaign</span></span>
        <span class="select-wrap"><select class="select" data-c>${list.map((c) => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(Dates.short(c.sendDate))} · ${esc(c.title || 'Untitled')}</option>`).join('')}</select>${icon('chevronUpDown', 14)}</span>
      </label>
      <button type="button" class="upd-drop" data-drop>${icon('upload', 26)}<b>Drop files to upload</b><span>or click to browse · PNG, JPG, GIF, SVG, MP4, HTML</span></button>
      <p class="upd-note">Files are saved to Assets under the campaign’s send date, and appear in Preview right away.</p>
    </div>`);
    const m = Modal.open({ content, className: 'upload', label: 'Upload design' });
    content.querySelector('[data-c]').onchange = (e) => { sel = e.target.value; };
    content.querySelector('[data-close]').onclick = () => m.close();
    const drop = content.querySelector('[data-drop]');
    drop.onclick = () => Uploads.pick(sel, (added) => { if (added.length) m.close(); });
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
    drop.addEventListener('drop', async (e) => { e.preventDefault(); const added = await Uploads.add(Array.from(e.dataTransfer.files || []), sel); if (added.length) m.close(); });
  },
};

'use strict';
/* ==========================================================================
   Campaign editor (shared by Calendar pop-up, To-Do side peek, Preview)
   + Side peek, Calendar campaign pop-up, Upload dialog
   ========================================================================== */

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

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
    const filesHTML = () => {
      if (!c.id || !Store.campaign(c.id)) return '';
      const list = Store.assets(c.id);
      if (!list.length) return '';
      return list.map((a) => `<div class="ed-file" data-aid="${a.id}">
        <span class="ed-thumb">${/^image\//.test(a.type) && Files.url(a.id) ? `<img src="${Files.url(a.id)}" alt="">` : icon(/html/.test(a.type) ? 'code' : 'file', 18)}</span>
        <span class="ed-file-meta"><span class="ed-file-name">${esc(a.name)}</span><span class="ed-file-sub">${esc(fileKind(a))} · ${fmtBytes(a.size)}${a.width ? ` · ${a.width}×${a.height}` : ''}</span></span>
        <button type="button" class="icon-btn sm" data-dl="${a.id}" aria-label="Download ${esc(a.name)}" title="Download original">${icon('download', 15)}</button>
        <button type="button" class="icon-btn sm" data-rm="${a.id}" aria-label="Remove ${esc(a.name)}" title="Remove">${icon('x', 15)}</button>
      </div>`).join('');
    };
    const el = h(`<div class="ed">
      <textarea class="ed-title" data-f="title" rows="1" placeholder="Untitled campaign" aria-label="Campaign name">${esc(c.title || '')}</textarea>
      <div class="ed-props">
        <div class="ed-prop"><span class="ed-prop-k">${icon('circle', 15)}Status</span><button type="button" class="ed-prop-v" data-p="status">${pill(c.status || 'todo')}</button></div>
        <div class="ed-prop"><span class="ed-prop-k">${icon('calendar', 15)}Send</span><span class="ed-prop-row"><button type="button" class="ed-prop-v" data-p="date">${esc(Dates.fmt(c.sendDate, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</button><span class="select-wrap sm"><select class="select sm" data-f="sendTime" aria-label="Send time">${TIMES.map((t) => `<option value="${t}"${t === (c.sendTime || '09:00') ? ' selected' : ''}>${Dates.time12(t)}</option>`).join('')}</select>${icon('chevronUpDown', 13)}</span></span></div>
        <div class="ed-prop"><span class="ed-prop-k">${icon('flag', 15)}Priority</span><button type="button" class="ed-prop-v" data-p="priority">${prio(c.priority || 'medium')}</button></div>
      </div>
      <section class="ed-sec">
        <h3 class="ed-h">Inbox</h3>
        ${field('subject', 'Headline', { sub: 'Subject line', max: 60, placeholder: 'What the subscriber sees first', tip: 'Gmail on iPhone shows about 35–40 characters.' })}
        ${field('preheader', 'Preview', { sub: 'Preheader text', max: 100, placeholder: 'Supports the headline in the inbox', tip: 'Shown after the subject line. 40–90 characters works well.' })}
      </section>
      <section class="ed-sec">
        <h3 class="ed-h">Graphics copy</h3>
        ${field('banner', 'Top strip banner', { placeholder: 'Free shipping on orders $35+' })}
        ${field('headline', 'Headline', { placeholder: 'Main line on the design' })}
        ${field('subheadline', 'Subheadline', { sub: 'Optional', placeholder: 'Supporting line, if needed' })}
        ${field('body', 'Body', { multiline: true, rows: 4, placeholder: 'Body copy. Leave a blank line between paragraphs.' })}
        ${field('cta', 'Button', { sub: 'Call to action', placeholder: 'Shop now' })}
      </section>
      <section class="ed-sec">
        <h3 class="ed-h">Design</h3>
        <button type="button" class="ed-drop" data-drop>${icon('upload', 20)}<span><b>Upload design</b><span>Drop files here or click to browse. PNG, JPG, GIF, SVG or HTML.</span></span></button>
        <div class="ed-files">${filesHTML()}</div>
      </section>
    </div>`);
    container.append(el);
    $$('textarea', el).forEach((t) => requestAnimationFrame(() => autosize(t)));
    if (o.focusTitle) requestAnimationFrame(() => { const t = el.querySelector('.ed-title'); t.focus(); });

    const save = (patch, f) => {
      const cc = ensure();
      Store.updateCampaign(cc.id, patch, { silent: true });
      if (o.onChange) o.onChange(f, cc);
    };
    el.addEventListener('input', (e) => {
      const f = e.target.dataset.f;
      if (!f) return;
      if (e.target.tagName === 'TEXTAREA') autosize(e.target);
      const cnt = el.querySelector(`[data-count="${f}"]`);
      if (cnt) { const n = e.target.value.length; cnt.textContent = `${n}/${cnt.dataset.max}`; cnt.classList.toggle('over', n > +cnt.dataset.max); }
      save({ [f]: e.target.value }, f);
    });
    el.addEventListener('keydown', (e) => { if (e.target.classList.contains('ed-title') && e.key === 'Enter') { e.preventDefault(); const n = el.querySelector('[data-f="subject"]'); if (n) n.focus(); } });
    el.addEventListener('click', (e) => {
      const p = e.target.closest('[data-p]');
      if (p) {
        const k = p.dataset.p;
        if (k === 'status') Menu.open(p, STATUSES.map((s) => ({ html: pill(s.id), checked: s.id === c.status, onSelect: () => { save({ status: s.id }, 'status'); p.innerHTML = pill(s.id); } })));
        if (k === 'priority') Menu.open(p, PRIORITIES.map((s) => ({ html: prio(s.id), checked: s.id === c.priority, onSelect: () => { save({ priority: s.id }, 'priority'); p.innerHTML = prio(s.id); } })));
        if (k === 'date') DatePop.open(p, c.sendDate, (d) => { save({ sendDate: d }, 'sendDate'); p.textContent = Dates.fmt(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }, { marked: markedDates() });
        return;
      }
      if (e.target.closest('[data-drop]')) { const cc = ensure(); Uploads.pick(cc.id, () => refreshFiles()); return; }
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
    const drop = el.querySelector('[data-drop]');
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
    drop.addEventListener('drop', async (e) => {
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      const cc = ensure();
      await Uploads.add(files, cc.id);
      refreshFiles();
      if (o.onChange) o.onChange('assets', cc);
    });
    const refreshFiles = () => { const box = el.querySelector('.ed-files'); if (box) box.innerHTML = filesHTML(); };
    const unsub = Store.sub((topic) => { if (topic === 'assets') { refreshFiles(); if (o.onChange) o.onChange('assets', c); } });
    return { el, refreshFiles, get campaign() { return c; }, destroy() { unsub(); el.remove(); } };
  },
};

function fileKind(a) {
  if (/svg/.test(a.type)) return 'SVG';
  if (/html/.test(a.type)) return 'HTML';
  const m = /image\/(\w+)/.exec(a.type);
  return m ? m[1].toUpperCase().replace('JPEG', 'JPG') : 'File';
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
    let dark = false, gview = 'message';
    const draftFor = (d) => ({ id: null, brandId: Store.s.activeBrandId, title: '', status: 'todo', priority: 'medium', sendDate: d, sendTime: Store.brand().sendTime || '09:00', subject: '', preheader: '', banner: '', headline: '', subheadline: '', body: '', cta: '' });
    let draft = curId ? null : draftFor(date);
    const current = () => (curId ? Store.campaign(curId) : draft);

    const content = h(`<div class="cmd">
      <header class="cmd-head">
        <div class="cmd-head-l"><div class="cmd-date"></div><div class="cmd-tabs" role="tablist"></div></div>
        <div class="cmd-head-r">
          <span class="cmd-saved" aria-live="polite"></span>
          <button type="button" class="btn btn-secondary sm" data-open-preview>${icon('display', 15)}Open in Preview</button>
          <button type="button" class="icon-btn" data-more aria-label="More">${icon('more', 18)}</button>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 17)}</button>
        </div>
      </header>
      <div class="cmd-body">
        <div class="cmd-left"></div>
        <div class="cmd-right">
          <div class="cmd-stage"><button type="button" class="cmd-expand" data-expand aria-label="Full screen preview" title="Full screen">${icon('expand', 16)}</button></div>
          <div class="cmd-controls">
            <div class="seg sm" data-seg="gview"><button type="button" class="seg-item" data-v="inbox">Inbox</button><button type="button" class="seg-item" data-v="message">Email</button></div>
            <div class="seg sm" data-seg="theme"><button type="button" class="seg-item" data-v="light" aria-label="Light mode">${icon('sun', 15)}</button><button type="button" class="seg-item" data-v="dark" aria-label="Dark mode">${icon('moon', 15)}</button></div>
          </div>
        </div>
      </div>
    </div>`);
    const modal = Modal.open({ content, className: 'cmodal', label: 'Campaign', onClose: () => { if (ed) ed.destroy(); if (dev) dev.destroy(); clearTimeout(savedT); App.renderView(); } });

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
    const ctxFor = () => ({ surface: 'phone', dark, campaign: current(), brand: Store.brand(current().brandId), source: Store.designSource(curId ? current() : null), account: Store.me() });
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
    // No design yet: an upload zone takes the phone's place, like in Preview.
    const mountPhone = (stIn) => {
      const stage = content.querySelector('.cmd-stage');
      const empty = isEmpty();
      content.querySelector('.cmd-right').classList.toggle('is-empty', empty);
      if (gm) { gm.destroy(); gm = null; }
      if (empty) {
        if (dev) { dev.destroy(); dev = null; }
        if (!stage.querySelector('.cmd-empty')) {
          stage.insertAdjacentHTML('beforeend', `<div class="cmd-empty">
            <button type="button" class="pv-empty" data-up>
              <span class="pv-empty-ic">${icon('upload', 24)}</span>
              <span class="pv-empty-t">Upload design</span>
              <span class="pv-empty-s">Click to add a file, or drag it here</span>
              <span class="pv-empty-f">PNG, JPG, GIF, WebP, SVG or HTML</span>
            </button>
            <button type="button" class="link-btn pv-empty-alt" data-copydraft>Preview the copy draft instead</button>
          </div>`);
        }
        return;
      }
      const e0 = stage.querySelector('.cmd-empty');
      if (e0) e0.remove();
      if (!dev) dev = Devices.mount(stage, 'phone', { pad: 20, dark });
      gm = Gmail.mount(dev.screen, Object.assign(ctxFor(), { onView: (v) => { gview = v; syncSeg(); } }), Object.assign({ view: gview }, stIn));
    };
    const refresh = () => { if (isEmpty() === !!gm) mountPhone(); else if (gm) gm.update(ctxFor()); };
    const refreshPhone = debounce(refresh, 140);
    const syncSeg = () => {
      content.querySelectorAll('[data-seg="gview"] .seg-item').forEach((b) => b.classList.toggle('on', b.dataset.v === gview));
      content.querySelectorAll('[data-seg="theme"] .seg-item').forEach((b) => b.classList.toggle('on', b.dataset.v === (dark ? 'dark' : 'light')));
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
      if (tab && tab.dataset.tab !== curId) { curId = tab.dataset.tab; draft = null; drawHead(); mountEditor(false); showCopy = false; refresh(); return; }
      if (t.closest('[data-new]')) { curId = null; draft = draftFor(current() ? current().sendDate : date); drawHead(); mountEditor(true); showCopy = false; refresh(); return; }
      if (t.closest('[data-up]')) { const cc = ensureCampaign(); Uploads.pick(cc.id); return; }
      if (t.closest('[data-copydraft]')) { showCopy = true; mountPhone(); return; }
      if (t.closest('[data-expand]') && gm && dev) {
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
      Uploads.add(Array.from(e.dataTransfer.files), ensureCampaign().id);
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
      <button type="button" class="upd-drop" data-drop>${icon('upload', 26)}<b>Drop files to upload</b><span>or click to browse · PNG, JPG, GIF, SVG, HTML</span></button>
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

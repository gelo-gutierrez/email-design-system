'use strict';
/* ==========================================================================
   To-Do: Notion-style database with Table and Board views
   ========================================================================== */

const TodoView = (() => {
  let main = null, root = null, q = '';
  const ui = () => Store.s.ui;
  const SORTS = { date: 'Send date', status: 'Status', priority: 'Priority' };

  function list() {
    const sIdx = (id) => STATUSES.findIndex((s) => s.id === id);
    const pIdx = (id) => PRIORITIES.findIndex((s) => s.id === id);
    let l = Store.campaigns();
    if (q.trim()) { const hit = new Set(Search.filterCampaigns(l, q)); l = l.filter((c) => hit.has(c)); }
    const s = ui().todoSort || 'date';
    if (s === 'status') l = l.slice().sort((a, b) => sIdx(a.status) - sIdx(b.status) || a.sendDate.localeCompare(b.sendDate));
    if (s === 'priority') l = l.slice().sort((a, b) => pIdx(a.priority) - pIdx(b.priority) || a.sendDate.localeCompare(b.sendDate));
    return l;
  }

  function render(m) {
    main = m;
    const view = ui().todoView || 'table';
    const all = Store.campaigns();
    const open = all.filter((c) => c.status !== 'sent' && c.status !== 'approved').length;
    main.innerHTML = `<div class="todo${view === 'table' ? ' todo-table' : ''}">
      <header class="page-head">
        <div><h1 class="page-title">To-Do</h1><p class="page-sub">${esc(Store.brand().name)} · ${plural(all.length, 'campaign')} · ${open} open</p></div>
      </header>
      <div class="todo-bar">
        <div class="tabs" role="tablist">
          <button type="button" class="tab${view === 'table' ? ' on' : ''}" data-tv="table" role="tab" aria-selected="${view === 'table'}">${icon('table', 15)}Table</button>
          <button type="button" class="tab${view === 'board' ? ' on' : ''}" data-tv="board" role="tab" aria-selected="${view === 'board'}">${icon('board', 15)}Board</button>
        </div>
        <div class="todo-bar-r">
          <label class="search sm">${icon('search', 14)}<input type="search" data-q placeholder="Search" value="${esc(q)}" aria-label="Search campaigns" autocomplete="off"></label>
          ${view === 'table' ? `<button type="button" class="btn btn-ghost sm" data-sort>${icon('sort', 14)}${SORTS[ui().todoSort || 'date']}</button>` : ''}
          <button type="button" class="btn btn-primary sm" data-new>${icon('plus', 14)}New</button>
        </div>
      </div>
      <div class="todo-content">${view === 'table' ? table() : board()}</div>
    </div>`;
    root = main.firstElementChild;
    bind();
  }

  function table() {
    const l = list();
    const today = Dates.today();
    return `<div class="tbl-wrap" data-tbl-wrap><div class="tbl" role="table" aria-label="Campaigns">
      <div class="tbl-row tbl-head" role="row">
        <div role="columnheader">${icon('text', 14)}Name</div>
        <div role="columnheader">${icon('circle', 14)}Status</div>
        <div role="columnheader">${icon('calendar', 14)}Send date</div>
        <div role="columnheader">${icon('flag', 14)}Priority</div>
        <div role="columnheader">${icon('user', 14)}Designer</div>
        <div role="columnheader">${icon('envelope', 14)}Headline</div>
        <div role="columnheader">${icon('paperclip', 14)}Files</div>
        <div role="columnheader">${icon('link', 14)}Design Link</div>
        <div role="columnheader" aria-label="Actions"></div>
      </div>
      ${l.map((c) => {
        const files = Store.assets(c.id).length;
        const late = c.status !== 'sent' && c.sendDate < today;
        return `<div class="tbl-row" data-id="${c.id}" role="row">
          <div class="td td-name" role="cell"><span class="td-edit td-title${c.title ? '' : ' ph'}" data-edit="title" tabindex="0">${esc(c.title || 'Untitled')}</span><button type="button" class="td-open" data-open aria-label="Open ${esc(c.title || 'campaign')}">${icon('expand', 13)}Open</button></div>
          <div class="td" role="cell"><button type="button" class="td-btn" data-p="status">${pill(c.status)}</button></div>
          <div class="td" role="cell"><button type="button" class="td-btn${late ? ' late' : ''}" data-p="date">${esc(Dates.fmt(c.sendDate, { month: 'short', day: 'numeric', year: 'numeric' }))}</button></div>
          <div class="td" role="cell"><button type="button" class="td-btn" data-p="priority">${prio(c.priority)}</button></div>
          <div class="td" role="cell"><button type="button" class="td-btn td-person" data-p="designer">${Designer.label(c, 20)}</button></div>
          <div class="td td-text" role="cell"><span class="td-edit${c.subject ? '' : ' ph'}" data-edit="subject" tabindex="0">${esc(c.subject || 'Empty')}</span></div>
          <div class="td td-files" role="cell">${files ? `${icon('paperclip', 14)}${files}` : '<span class="ph">—</span>'}</div>
          <div class="td td-link" role="cell">${linkCell(c)}</div>
          <div class="td td-more" role="cell"><button type="button" class="icon-btn sm" data-more aria-label="More actions">${icon('more', 16)}</button></div>
        </div>`;
      }).join('')}
      ${!l.length && q ? `<div class="tbl-empty">No campaigns match “${esc(q)}”.</div>` : ''}
      <button type="button" class="tbl-new" data-new>${icon('plus', 15)}New campaign</button>
    </div></div>`;
  }

  function board() {
    const l = list();
    const today = Dates.today();
    return `<div class="board">${STATUSES.map((s) => {
      const cards = l.filter((c) => c.status === s.id);
      return `<section class="col" data-status="${s.id}" aria-label="${s.label}">
        <header class="col-h">${pill(s.id)}<span class="col-n">${cards.length}</span><span class="sp"></span><button type="button" class="icon-btn sm" data-new-in="${s.id}" aria-label="New in ${s.label}">${icon('plus', 15)}</button></header>
        <div class="col-cards">
          ${cards.map((c) => {
            const files = Store.assets(c.id).length;
            const cm = Store.comments(c.id).filter((x) => !x.resolved).length;
            const late = c.status !== 'sent' && c.sendDate < today;
            return `<article class="card" draggable="true" data-id="${c.id}" tabindex="0" aria-label="${esc(c.title || 'Untitled')}">
              <div class="card-b">
                <h3 class="card-t">${esc(c.title || 'Untitled')}</h3>
                ${c.subject ? `<p class="card-sub">${esc(c.subject)}</p>` : ''}
                <div class="card-meta"><span class="card-date${late ? ' late' : ''}">${icon('calendar', 13)}${esc(Dates.short(c.sendDate))}</span>${prio(c.priority)}<span class="sp"></span>${Designer.user(c) ? `<span class="card-ds" title="Designer: ${esc(Designer.user(c).name)}">${avatar(Designer.user(c), 20)}</span>` : ''}${files ? `<span class="card-ic">${icon('paperclip', 13)}${files}</span>` : ''}${cm ? `<span class="card-ic">${icon('bubble', 13)}${cm}</span>` : ''}</div>
              </div>
            </article>`;
          }).join('')}
        </div>
        <button type="button" class="col-add" data-new-in="${s.id}">${icon('plus', 14)}New</button>
      </section>`;
    }).join('')}</div>`;
  }

  // Design Link: opens in a new tab; the pencil (or the dash, when empty) edits it in place.
  function linkCell(c) {
    const url = parseLink(c.designLink);
    if (!url) return Store.canEdit(c.brandId) ? '<span class="td-edit ph" data-link-edit tabindex="0" role="button" aria-label="Add design link">—</span>' : '<span class="ph">—</span>';
    return `<a class="td-link-a" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(url)}">${esc(linkHost(url))}</a><button type="button" class="icon-btn sm td-link-e" data-link-edit aria-label="Edit design link" title="Edit link">${icon('pencil', 14)}</button>`;
  }

  function editLink(cell) {
    const c = Store.campaign(cell.closest('[data-id]').dataset.id);
    const input = h(`<input class="td-input" type="text" inputmode="url" autocapitalize="off" spellcheck="false" autocomplete="off" value="${esc(c.designLink || '')}" aria-label="Design Link">`);
    cell.replaceChildren(input);
    input.focus();
    input.select();
    let done = false, closeErr = null;
    const finish = (commit, leaving) => {
      if (done) return;
      const v = input.value.trim(), url = parseLink(v);
      if (commit && v && !url) {
        if (!input.classList.contains('bad')) closeErr = toast(LINK_ERROR);
        input.classList.add('bad');
        input.setAttribute('aria-invalid', 'true');
        if (!leaving) return; // Enter: stay here to fix it
        commit = false;       // clicked away: keep the last good link
      }
      done = true;
      if (closeErr && !leaving) closeErr();
      if (commit && url !== (c.designLink || '')) Store.updateCampaign(c.id, { designLink: url }, { silent: true });
      cell.innerHTML = linkCell(c);
    };
    input.addEventListener('input', () => { input.classList.remove('bad'); input.removeAttribute('aria-invalid'); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true, true));
  }

  function startEdit(span) {
    const row = span.closest('[data-id]');
    const c = Store.campaign(row.dataset.id);
    const f = span.dataset.edit;
    const input = h(`<input class="td-input" type="text" value="${esc(c[f] || '')}" placeholder="${f === 'title' ? 'Untitled' : 'Headline'}">`);
    span.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (commit && v !== (c[f] || '')) Store.updateCampaign(c.id, { [f]: v }, { silent: true });
      const val = c[f] || '';
      const n = h(`<span class="td-edit${f === 'title' ? ' td-title' : ''}${val ? '' : ' ph'}" data-edit="${f}" tabindex="0">${esc(val || (f === 'title' ? 'Untitled' : 'Empty'))}</span>`);
      input.replaceWith(n);
      if (commit && f === 'title') App.renderSidebar();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  function newCampaign(status) {
    const c = Store.addCampaign({ status: status || 'todo', sendDate: Dates.today() });
    if ((ui().todoView || 'table') === 'table') {
      requestAnimationFrame(() => { const s = root && root.querySelector(`[data-id="${c.id}"] [data-edit="title"]`); if (s) { s.scrollIntoView({ block: 'nearest' }); startEdit(s); } });
    } else {
      Peek.open(c.id);
    }
  }

  function bind() {
    root.addEventListener('click', (e) => {
      const t = e.target;
      const v = t.closest("[data-tv]");
      if (v) { Store.ui({ todoView: v.dataset.tv }, { silent: true }); render(main); return; }
      if (t.closest('[data-new]')) { newCampaign(); return; }
      const ni = t.closest('[data-new-in]');
      if (ni) { newCampaign(ni.dataset.newIn); return; }
      const sort = t.closest('[data-sort]');
      if (sort) { Menu.open(sort, Object.entries(SORTS).map(([k, label]) => ({ label, checked: (ui().todoSort || 'date') === k, onSelect: () => { Store.ui({ todoSort: k }, { silent: true }); render(main); } })), { placement: 'bottom-end' }); return; }
      const row = t.closest('[data-id]');
      if (!row) return;
      const c = Store.campaign(row.dataset.id);
      if (t.closest('[data-open]')) { Peek.open(c.id); return; }
      const le = t.closest('[data-link-edit]');
      if (le) { editLink(le.closest('.td-link')); return; }
      const ed = t.closest('[data-edit]');
      if (ed) { startEdit(ed); return; }
      const p = t.closest('[data-p]');
      if (p) {
        const k = p.dataset.p;
        if (k === 'status') Menu.open(p, STATUSES.map((s) => ({ html: pill(s.id), checked: s.id === c.status, onSelect: () => Store.updateCampaign(c.id, { status: s.id }) })));
        if (k === 'priority') Menu.open(p, PRIORITIES.map((s) => ({ html: prio(s.id), checked: s.id === c.priority, onSelect: () => Store.updateCampaign(c.id, { priority: s.id }) })));
        if (k === 'designer') Designer.menu(p, c, (id) => { Store.updateCampaign(c.id, { designer: id }); Designer.logged(c, id); });
        if (k === 'date') DatePop.open(p, c.sendDate, (d) => Store.updateCampaign(c.id, { sendDate: d }), { marked: markedDates() });
        return;
      }
      const more = t.closest('[data-more]');
      if (more) {
        Menu.open(more, [
          { label: 'Open', icon: 'expand', onSelect: () => Peek.open(c.id) },
          { label: 'Preview in Gmail', icon: 'display', onSelect: () => App.openPreview(c.id) },
          { label: 'Upload design', icon: 'upload', onSelect: () => Uploads.pick(c.id) },
          { label: 'Duplicate', icon: 'duplicate', onSelect: () => { Store.duplicateCampaign(c.id); toast('Campaign duplicated'); } },
          { sep: true },
          { label: 'Delete', icon: 'trash', danger: true, onSelect: () => { const undo = Store.deleteCampaign(c.id); toast(`Deleted ${c.title || 'campaign'}`, { action: { label: 'Undo', fn: undo } }); } },
        ], { placement: 'bottom-end' });
        return;
      }
      if (row.classList.contains('card')) Peek.open(c.id);
    });
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.target.matches('span[data-link-edit]')) { e.preventDefault(); editLink(e.target.closest('.td-link')); return; }
      const ed = e.target.closest('[data-edit]');
      if (ed && e.target === ed) { e.preventDefault(); startEdit(ed); return; }
      const card = e.target.closest('.card');
      if (card && e.target === card) Peek.open(card.dataset.id);
    });
    // The Name column stays put while the table scrolls sideways; show an edge once it does.
    root.addEventListener('scroll', (e) => {
      const w = e.target;
      if (w.matches && w.matches('[data-tbl-wrap]')) w.classList.toggle('scrolled-x', w.scrollLeft > 2);
    }, true);
    const qi = root.querySelector('[data-q]');
    qi.addEventListener('input', debounce(() => {
      q = qi.value;
      root.querySelector('.todo-content').innerHTML = (ui().todoView || 'table') === 'table' ? table() : board();
    }, 120));

    // Board drag and drop between status columns
    let dragId = null;
    root.addEventListener('dragstart', (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      dragId = card.dataset.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
      requestAnimationFrame(() => card.classList.add('dragging'));
    });
    root.addEventListener('dragend', () => { dragId = null; $$('.dragging, .drop-on', root).forEach((n) => n.classList.remove('dragging', 'drop-on')); });
    root.addEventListener('dragover', (e) => {
      if (!dragId) return;
      const col = e.target.closest('.col');
      if (!col) return;
      e.preventDefault();
      $$('.col.drop-on', root).forEach((n) => n !== col && n.classList.remove('drop-on'));
      col.classList.add('drop-on');
    });
    root.addEventListener('drop', (e) => {
      const col = e.target.closest('.col');
      if (!dragId || !col) return;
      e.preventDefault();
      const c = Store.campaign(dragId);
      dragId = null;
      const prev = c.status;
      if (prev === col.dataset.status) { render(main); return; }
      Store.updateCampaign(c.id, { status: col.dataset.status });
      toast(`Moved to ${statusLabel(col.dataset.status)}`, { action: { label: 'Undo', fn: () => Store.updateCampaign(c.id, { status: prev }) } });
    });
  }

  function update(topic) {
    if (topic === 'ui' || topic === 'live' || topic === 'comments') return;
    const qi = root && root.querySelector('[data-q]');
    const hadFocus = qi && document.activeElement === qi;
    render(main);
    if (hadFocus) { const n = root.querySelector('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  }
  return { render, update };
})();

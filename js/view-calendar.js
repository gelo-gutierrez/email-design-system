'use strict';
/* ==========================================================================
   Calendar: month grid of send dates + to-do panel
   ========================================================================== */

const CalendarView = (() => {
  let main = null, root = null, unkey = null;
  const ui = () => Store.s.ui;

  function render(m) {
    main = m;
    if (unkey) unkey();
    const month = ui().calMonth || Dates.today().slice(0, 7);
    const t = Dates.monthTitle(month);
    const days = Dates.monthGrid(month);
    const rows = days.slice(35).every((d) => !d.inMonth) ? 5 : 6;
    const today = Dates.today();
    const by = new Map();
    Store.campaigns().forEach((c) => { if (!by.has(c.sendDate)) by.set(c.sendDate, []); by.get(c.sendDate).push(c); });
    const isThisMonth = month === today.slice(0, 7);

    main.innerHTML = `<div class="cal">
      <header class="cal-head">
        <h1 class="cal-title"><b>${t.month}</b> ${t.year}</h1>
        <div class="cal-nav">
          <button type="button" class="icon-btn" data-nav="-1" aria-label="Previous month" title="Previous month">${icon('chevronLeft', 18)}</button>
          <button type="button" class="btn btn-secondary sm" data-today ${isThisMonth ? 'disabled' : ''}>Today</button>
          <button type="button" class="icon-btn" data-nav="1" aria-label="Next month" title="Next month">${icon('chevronRight', 18)}</button>
        </div>
        <span class="sp"></span>
        <div class="cal-legend" aria-hidden="true">${STATUSES.map((s) => pill(s.id)).join('')}</div>
        <button type="button" class="btn btn-primary" data-new>${icon('plus', 15)}New campaign</button>
      </header>
      <div class="cal-layout">
        <section class="cal-main" aria-label="${t.month} ${t.year}">
          <div class="cal-dow">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<span>${d}</span>`).join('')}</div>
          <div class="cal-grid" style="--rows:${rows}">
            ${days.slice(0, rows * 7).map((d) => {
              const evs = by.get(d.key) || [];
              const label = d.day === 1 ? `<span class="cal-mo">${Dates.parse(d.key).toLocaleDateString('en-US', { month: 'short' })}&nbsp;</span>1` : d.day;
              return `<div class="cal-cell${d.inMonth ? '' : ' out'}${d.key === today ? ' today' : ''}${d.dow === 0 || d.dow === 6 ? ' wknd' : ''}${d.key < today ? ' past' : ''}" data-date="${d.key}" tabindex="0" role="button" aria-label="${esc(Dates.long(d.key))}${evs.length ? `, ${plural(evs.length, 'campaign')}` : ''}">
                <div class="cal-cell-h"><button type="button" class="cal-add" data-add="${d.key}" aria-label="New campaign on ${esc(Dates.medium(d.key))}" tabindex="-1">${icon('plus', 13)}</button><span class="cal-num">${label}</span></div>
                <div class="cal-evs">
                  ${evs.slice(0, 3).map((c) => `<button type="button" class="cal-ev st-${c.status}" data-ev="${c.id}" draggable="true" title="${esc(c.title || 'Untitled')} · ${esc(statusLabel(c.status))}"><span>${esc(c.title || 'Untitled')}</span></button>`).join('')}
                  ${evs.length > 3 ? `<button type="button" class="cal-more" data-more="${d.key}">${evs.length - 3} more</button>` : ''}
                </div>
                ${evs.length ? `<span class="cal-minis" aria-hidden="true">${evs.slice(0, evs.length > 3 ? 2 : 3).map((c) => `<span class="cal-mini st-${c.status}">${esc(c.title || 'Untitled')}</span>`).join('')}${evs.length > 3 ? `<span class="cal-mini-more">+${evs.length - 2}</span>` : ''}</span>` : ''}
              </div>`;
            }).join('')}
          </div>
        </section>
        <aside class="cal-side" aria-label="To-Do">${sidePanel()}</aside>
      </div>
    </div>`;
    root = main.firstElementChild;
    bind();
    unkey = Keys.add(onKey);
  }

  function sidePanel() {
    const today = Dates.today();
    const all = Store.campaigns();
    const open = all.filter((c) => c.status !== 'sent');
    const groups = [
      ['Overdue', open.filter((c) => c.sendDate < today)],
      ['Next 7 days', open.filter((c) => c.sendDate >= today && Dates.diff(c.sendDate, today) <= 6)],
      ['Later', open.filter((c) => Dates.diff(c.sendDate, today) > 6)],
    ];
    const sent = all.filter((c) => c.status === 'sent').slice(-3).reverse();
    const review = open.filter((c) => c.status === 'review').length;
    const task = (c) => {
      const done = c.status === 'sent';
      const diff = Dates.diff(c.sendDate, today);
      const when = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : Dates.medium(c.sendDate);
      const thumb = Store.assets(c.id).find((a) => /^image\//.test(a.type) && Files.url(a.id));
      return `<div class="task${done ? ' done' : ''}${!done && c.sendDate < today ? ' late' : ''}">
        <button type="button" class="chk${done ? ' on' : ''}" data-done="${c.id}" aria-label="${done ? 'Mark as not sent' : 'Mark as sent'}" title="${done ? 'Mark as not sent' : 'Mark as sent'}">${icon('check', 12)}</button>
        <button type="button" class="task-b" data-ev="${c.id}">
          <span class="task-n">${esc(c.title || 'Untitled')}</span>
          <span class="task-s"><span class="task-when">${esc(when)}</span><span class="dot-sep">·</span>${stText(c.status)}</span>
        </button>
        ${thumb ? `<span class="task-thumb"><img src="${Files.url(thumb.id)}" alt=""></span>` : ''}
      </div>`;
    };
    return `<div class="cal-side-h"><h2>To-Do</h2><a class="link" href="#/todo">View all</a></div>
      <div class="cal-stats"><div><b>${open.filter((c) => c.status !== 'approved').length}</b><span>To do</span></div><div><b>${review}</b><span>In review</span></div><div><b>${all.filter((c) => c.status === 'sent').length}</b><span>Sent</span></div></div>
      ${groups.filter(([, l]) => l.length).map(([name, l]) => `<div class="task-group"><div class="task-gh">${name}<span>${l.length}</span></div>${l.map(task).join('')}</div>`).join('') || '<p class="muted pad">Nothing open. Enjoy the quiet.</p>'}
      ${sent.length ? `<div class="task-group"><div class="task-gh">Recently sent</div>${sent.map(task).join('')}</div>` : ''}`;
  }

  function setMonth(ym) { Store.ui({ calMonth: ym }, { silent: true }); render(main); }

  function bind() {
    root.addEventListener('click', (e) => {
      const t = e.target;
      const nav = t.closest('[data-nav]');
      if (nav) { setMonth(Dates.addMonths(ui().calMonth, +nav.dataset.nav)); return; }
      if (t.closest('[data-today]')) { setMonth(Dates.today().slice(0, 7)); return; }
      if (t.closest('[data-new]')) { CampaignModal.open(Dates.today(), null, { isNew: true }); return; }
      const done = t.closest('[data-done]');
      if (done) {
        const c = Store.campaign(done.dataset.done);
        const prev = c.status;
        const next = prev === 'sent' ? 'approved' : 'sent';
        Store.updateCampaign(c.id, { status: next });
        toast(next === 'sent' ? `${c.title || 'Campaign'} marked as sent` : `${c.title || 'Campaign'} reopened`, { action: { label: 'Undo', fn: () => Store.updateCampaign(c.id, { status: prev }) } });
        return;
      }
      const add = t.closest('[data-add]');
      if (add) { CampaignModal.open(add.dataset.add, null, { isNew: true }); return; }
      const ev = t.closest('[data-ev]');
      if (ev) { const c = Store.campaign(ev.dataset.ev); if (c) CampaignModal.open(c.sendDate, c.id); return; }
      const more = t.closest('[data-more]');
      if (more) { CampaignModal.open(more.dataset.more); return; }
      const cell = t.closest('[data-date]');
      if (cell) CampaignModal.open(cell.dataset.date);
    });
    root.addEventListener('keydown', (e) => {
      const cell = e.target.closest('.cal-cell');
      if (cell && e.target === cell && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); CampaignModal.open(cell.dataset.date); }
    });
    // Drag a campaign to another day to reschedule
    let dragId = null;
    root.addEventListener('dragstart', (e) => {
      const ev = e.target.closest('[data-ev].cal-ev');
      if (!ev) return;
      dragId = ev.dataset.ev;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
      requestAnimationFrame(() => ev.classList.add('dragging'));
    });
    root.addEventListener('dragend', () => { dragId = null; $$('.dragging, .drop-on', root).forEach((n) => n.classList.remove('dragging', 'drop-on')); });
    root.addEventListener('dragover', (e) => {
      if (!dragId) return;
      const cell = e.target.closest('.cal-cell');
      if (!cell) return;
      e.preventDefault();
      $$('.drop-on', root).forEach((n) => n !== cell && n.classList.remove('drop-on'));
      cell.classList.add('drop-on');
    });
    root.addEventListener('drop', (e) => {
      const cell = e.target.closest('.cal-cell');
      if (!dragId || !cell) return;
      e.preventDefault();
      const c = Store.campaign(dragId);
      const from = c.sendDate, to = cell.dataset.date;
      dragId = null;
      if (from === to) { render(main); return; }
      Store.updateCampaign(c.id, { sendDate: to });
      toast(`Moved to ${Dates.medium(to)}`, { action: { label: 'Undo', fn: () => Store.updateCampaign(c.id, { sendDate: from }) } });
    });
  }

  function onKey(e) {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return false;
    const a = document.activeElement;
    const free = !a || a === document.body || a.id === 'main';
    if (!free && e.key.startsWith('Arrow')) return false;
    if (e.key === 'ArrowLeft') { setMonth(Dates.addMonths(ui().calMonth, -1)); return true; }
    if (e.key === 'ArrowRight') { setMonth(Dates.addMonths(ui().calMonth, 1)); return true; }
    if (e.key === 't' || e.key === 'T') { setMonth(Dates.today().slice(0, 7)); return true; }
    return false;
  }

  function update(topic) { if (topic === 'ui' || topic === 'live' || topic === 'comments') return; render(main); }
  function destroy() { if (unkey) unkey(); unkey = null; }
  return { render, update, destroy };
})();

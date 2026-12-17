'use strict';
/* ==========================================================================
   Figma-style comments on the Gmail preview
   x is stored as a fraction of the target width, y as logical px.
   Device widths are fixed, so a pin always lands on the same element.
   ========================================================================== */

const Comments = (() => {
  const EMOJI = ['👍', '❤️', '😂', '🎉', '👀', '✅'];
  const SURFACE = { desktop: 'Desktop', tablet: 'iPad', phone: 'iPhone' };
  const VIEW = { message: 'Email', inbox: 'Inbox' };
  let ctx = null;
  let layer = null;
  let draft = null;
  let threadPop = null;
  let openId = null;

  const ver = (m) => (m.variant === 'B' ? 'B' : 'A');
  const abOf = (m) => { const c = Store.campaign(m.campaignId); return c && c.ab ? ` · Version ${ver(m)}` : ''; };
  const visible = () => {
    if (!ctx) return [];
    const showResolved = Store.s.ui.showResolved;
    return Store.comments(ctx.campaignId)
      .filter((m) => m.surface === ctx.surface && m.view === ctx.view && ver(m) === (ctx.variant || 'A') && (showResolved || !m.resolved))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  function attach(target, c) {
    if (layer) { layer.remove(); layer = null; }
    if (draft) cancelDraft();
    ctx = Object.assign({}, c, { target });
    if (openId) {
      const m = Store.comment(openId);
      if (!m || !target || m.surface !== ctx.surface || m.view !== ctx.view || ver(m) !== (ctx.variant || 'A') || m.campaignId !== ctx.campaignId) { if (threadPop) threadPop.close('context'); }
    }
    if (!target) return;
    layer = document.createElement('div');
    layer.className = 'cm-layer';
    target.append(layer);
    layer.addEventListener('pointerdown', onDown);
    layer.addEventListener('click', (e) => {
      const p = e.target.closest('.cm-pin[data-id]');
      if (p) { e.stopPropagation(); if (openId === p.dataset.id && threadPop) threadPop.close('toggle'); else openThread(p.dataset.id); }
    });
    layer.addEventListener('pointerover', (e) => {
      const p = e.target.closest('.cm-pin[data-id]');
      layer.querySelectorAll('.cm-region.hover').forEach((r) => r.classList.remove('hover'));
      if (p) { const r = layer.querySelector(`.cm-region[data-rid="${p.dataset.id}"]`); if (r) r.classList.add('hover'); }
    });
    renderPins();
    setMode(!!ctx.mode);
    if (threadPop) requestAnimationFrame(() => threadPop && threadPop.reposition());
  }

  function renderPins() {
    if (!layer) return;
    layer.querySelectorAll('.cm-pin:not(.draft), .cm-region:not(.draft)').forEach((n) => n.remove());
    const frag = document.createDocumentFragment();
    visible().forEach((m) => {
      const u = Store.user(m.authorId);
      if (m.w > 0 && m.h > 0) {
        const r = document.createElement('div');
        r.className = `cm-region${m.id === openId ? ' show' : ''}${m.resolved ? ' resolved' : ''}`;
        r.dataset.rid = m.id;
        r.style.cssText = `left:${m.x * 100}%;top:${m.y}px;width:${m.w * 100}%;height:${m.h}px`;
        frag.append(r);
      }
      const count = m.replies.length ? `<span class="cm-pin-n">${m.replies.length + 1}</span>` : '';
      frag.append(h(`<button type="button" class="cm-pin${m.resolved ? ' resolved' : ''}${m.id === openId ? ' open' : ''}" data-id="${m.id}" style="left:${m.x * 100}%;top:${m.y}px" aria-label="Comment by ${esc(u.name)}"><span class="cm-pin-b">${avatar(u, 22, { max: 1 })}</span>${count}</button>`));
    });
    layer.append(frag);
  }

  function setMode(onn) {
    if (!ctx) return;
    ctx.mode = onn;
    if (layer) layer.classList.toggle('on', !!onn);
    if (!onn && draft) cancelDraft();
  }

  function local(e) {
    const r = layer.getBoundingClientRect();
    const s = r.width / (layer.offsetWidth || 1) || 1;
    return { px: clamp((e.clientX - r.left) / s, 0, layer.offsetWidth), py: clamp((e.clientY - r.top) / s, 0, layer.offsetHeight), s };
  }

  /* The drag's start point and end point, as little squares (Figma-style). fx/fy: dragged left/up. */
  const ENDS = '<span class="cm-end" data-end="a"></span><span class="cm-end" data-end="b"></span>';
  function placeEnds(r, fx, fy) {
    const a = r.querySelector('[data-end="a"]'), b = r.querySelector('[data-end="b"]');
    a.style.left = fx ? '100%' : '0%'; a.style.top = fy ? '100%' : '0%';
    b.style.left = fx ? '0%' : '100%'; b.style.top = fy ? '0%' : '100%';
  }

  function onDown(e) {
    if (!ctx || !ctx.mode || e.button !== 0) return;
    if (e.target.closest('.cm-pin')) return;
    if (performance.now() - Pop.lastOutsideClose < 60 && !draft) return; // the click only dismissed a thread
    e.preventDefault();
    if (draft) cancelDraft();
    layer.setPointerCapture(e.pointerId);
    const p0 = local(e);
    let rect = null;
    let moved = false;
    const move = (ev) => {
      const p = local(ev);
      if (!moved && Math.hypot(p.px - p0.px, p.py - p0.py) > 6) {
        moved = true;
        rect = document.createElement('div');
        rect.className = 'cm-region drawing show';
        rect.innerHTML = ENDS;
        layer.append(rect);
      }
      if (moved) {
        rect.style.left = `${Math.min(p0.px, p.px)}px`;
        rect.style.top = `${Math.min(p0.py, p.py)}px`;
        rect.style.width = `${Math.abs(p.px - p0.px)}px`;
        rect.style.height = `${Math.abs(p.py - p0.py)}px`;
        placeEnds(rect, p.px < p0.px, p.py < p0.py);
      }
    };
    const up = (ev) => {
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', up);
      layer.removeEventListener('pointercancel', up);
      const W = layer.offsetWidth || 1;
      if (rect) rect.remove();
      if (ev.type === 'pointercancel') return;
      const p = local(ev);
      if (moved) {
        const x = Math.min(p0.px, p.px), y = Math.min(p0.py, p.py);
        openComposer({ x: x / W, y: Math.round(y), w: Math.abs(p.px - p0.px) / W, h: Math.round(Math.abs(p.py - p0.py)), fx: p.px < p0.px, fy: p.py < p0.py });
      } else {
        openComposer({ x: p0.px / W, y: Math.round(p0.py), w: 0, h: 0 });
      }
    };
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
  }

  function openComposer(pos) {
    if (threadPop) threadPop.close('compose');
    const u = Store.viewer();
    const pin = h(`<div class="cm-pin draft" style="left:${pos.x * 100}%;top:${pos.y}px"><span class="cm-pin-b">${avatar(u, 22, { max: 1 })}</span></div>`);
    let region = null;
    if (pos.w > 0 && pos.h > 0) {
      region = document.createElement('div');
      region.className = 'cm-region draft show';
      region.style.cssText = `left:${pos.x * 100}%;top:${pos.y}px;width:${pos.w * 100}%;height:${pos.h}px`;
      region.innerHTML = ENDS;
      placeEnds(region, pos.fx, pos.fy);
      layer.append(region);
    }
    layer.append(pin);
    const box = h(`<form class="cm-compose" autocomplete="off">
      <div class="cm-compose-row"><textarea rows="1" placeholder="Add a comment · @ to mention" aria-label="Comment"></textarea><button type="submit" class="cm-send" disabled aria-label="Post comment">${icon('arrowUp', 16)}</button></div>
    </form>`);
    const ta = box.querySelector('textarea');
    const brandOf = () => { const c = ctx && Store.campaign(ctx.campaignId); return c && c.brandId; };
    Mention.attach(ta, brandOf);
    const send = box.querySelector('.cm-send');
    ta.addEventListener('input', () => { autosize(ta); send.disabled = !ta.value.trim(); draft && draft.pop.reposition(); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); box.requestSubmit(); } });
    const anchorPin = pin.querySelector(".cm-pin-b");
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text || !ctx) return;
      const d = draft;
      draft = null;
      if (d) { d.pin.remove(); if (d.region) d.region.remove(); d.pop.close('submit'); }
      const m = Store.addComment({ campaignId: ctx.campaignId, surface: ctx.surface, view: ctx.view, ...(ctx.variant === 'B' ? { variant: 'B' } : {}), x: pos.x, y: pos.y, w: pos.w, h: pos.h, text, mentions: Mention.ids(text, brandOf()) });
      requestAnimationFrame(() => { const p = layer && layer.querySelector(`.cm-pin[data-id="${m.id}"]`); if (p) p.classList.add('just'); });
    });
    const pop = Pop.open(anchorPin, box, { placement: 'right-start', offset: 12, className: 'pop-cm', onClose: () => cancelDraft(true) });
    draft = { pin, region, pop };
    requestAnimationFrame(() => ta.focus({ preventScroll: true }));
  }

  function cancelDraft(fromPop) {
    if (!draft) return;
    const d = draft;
    draft = null;
    d.pin.remove();
    if (d.region) d.region.remove();
    if (!fromPop) d.pop.close('cancel');
  }

  /* ---------- Threads ---------- */
  function findItem(m, mid) { return mid === m.id ? m : m.replies.find((r) => r.id === mid); }
  function msgHTML(m, item) {
    const u = Store.user(item.authorId);
    const viewer = Store.viewer();
    const reacts = Object.entries(item.reactions || {}).filter(([, a]) => a.length);
    return `<div class="cm-msg" data-mid="${item.id}">
      <div class="cm-msg-h">${avatar(u, 24)}<span class="cm-name">${esc(u.name)}</span><span class="cm-time">${esc(Dates.relative(item.createdAt))}${item.edited ? ' · Edited' : ''}</span>
        ${item.authorId === viewer.id ? `<button type="button" class="icon-btn xs cm-msg-more" data-a="msgmore" data-mid="${item.id}" aria-label="Message options">${icon('more', 16)}</button>` : ''}</div>
      <div class="cm-text">${Mention.render(item.text, m.brandId).replace(/\n/g, '<br>')}</div>
      <div class="cm-reacts${reacts.length ? ' has' : ''}">${reacts.map(([e, a]) => `<button type="button" class="cm-react${a.includes(viewer.id) ? ' mine' : ''}" data-a="react" data-e="${e}" data-mid="${item.id}" title="${esc(a.map((id) => Store.user(id).name).join(', '))}">${e}<span>${a.length}</span></button>`).join('')}<button type="button" class="cm-react add" data-a="addreact" data-mid="${item.id}" aria-label="Add reaction">${icon('smile', 15)}</button></div>
    </div>`;
  }
  function drawThread() {
    if (!threadPop || !openId) return;
    const m = Store.comment(openId);
    if (!m) { threadPop.close('gone'); return; }
    const box = threadPop.el.querySelector('.cm-thread');
    const prev = box.querySelector('.cm-th-reply textarea');
    const prevText = prev ? prev.value : '';
    const hadFocus = prev && document.activeElement === prev;
    const viewer = Store.viewer();
    box.innerHTML = `
      <div class="cm-th-head">
        <span class="cm-th-title">${SURFACE[m.surface]} · ${VIEW[m.view]}${abOf(m)}${m.w > 0 ? ' · Area' : ''}</span>
        <div class="cm-th-acts">
          <button type="button" class="icon-btn sm cm-resolve${m.resolved ? ' on' : ''}" data-a="resolve" aria-label="${m.resolved ? 'Reopen' : 'Resolve'}" title="${m.resolved ? 'Reopen' : 'Resolve'}">${icon(m.resolved ? 'checkCircle' : 'check', 17)}</button>
          <button type="button" class="icon-btn sm" data-a="more" aria-label="Thread options">${icon('more', 17)}</button>
          <button type="button" class="icon-btn sm" data-a="close" aria-label="Close">${icon('x', 16)}</button>
        </div>
      </div>
      ${m.resolved ? `<div class="cm-resolved-note">${icon('checkCircle', 14)} Resolved</div>` : ''}
      <div class="cm-th-body">${msgHTML(m, m)}${m.replies.map((r) => msgHTML(m, r)).join('')}</div>
      <form class="cm-th-reply" autocomplete="off">${avatar(viewer, 24)}<textarea rows="1" placeholder="Reply · @ to mention" aria-label="Reply"></textarea><button type="submit" class="cm-send" ${prevText.trim() ? '' : 'disabled'} aria-label="Send reply">${icon('arrowUp', 16)}</button></form>`;
    const ta = box.querySelector('.cm-th-reply textarea');
    ta.value = prevText;
    Mention.attach(ta, () => m.brandId);
    autosize(ta);
    if (hadFocus) ta.focus({ preventScroll: true });
    const body = box.querySelector('.cm-th-body');
    body.scrollTop = body.scrollHeight;
    threadPop.reposition();
  }
  function markOpen() {
    if (!layer) return;
    layer.querySelectorAll('.cm-pin[data-id]').forEach((p) => p.classList.toggle('open', p.dataset.id === openId));
    layer.querySelectorAll('.cm-region[data-rid]').forEach((r) => r.classList.toggle('show', r.dataset.rid === openId));
  }
  function openThread(id) {
    if (draft) cancelDraft();
    if (threadPop) threadPop.close('switch');
    const m = Store.comment(id);
    if (!m) return;
    openId = id;
    const wrap = h('<div class="cm-thread-wrap"><div class="cm-thread"></div></div>');
    const anchor = () => layer && layer.querySelector(`.cm-pin[data-id="${id}"] .cm-pin-b`);
    const pop = Pop.open(anchor, wrap, {
      placement: 'right-start', offset: 12, className: 'pop-cm',
      onClose: () => { if (threadPop === pop) { openId = null; threadPop = null; markOpen(); if (ctx && ctx.onChange) ctx.onChange(); } },
    });
    threadPop = pop;
    bindThread(wrap, id);
    drawThread();
    markOpen();
    if (ctx && ctx.onChange) ctx.onChange();
  }
  function bindThread(wrap, id) {
    wrap.addEventListener('input', (e) => {
      if (e.target.matches('.cm-th-reply textarea')) {
        autosize(e.target);
        wrap.querySelector('.cm-th-reply .cm-send').disabled = !e.target.value.trim();
        if (threadPop) threadPop.reposition();
      }
    });
    wrap.addEventListener('keydown', (e) => {
      if (e.target.matches('.cm-th-reply textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
      if (e.target.matches('.cm-edit textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
    });
    wrap.addEventListener('submit', (e) => {
      e.preventDefault();
      const m = Store.comment(id);
      if (!m) return;
      const f = e.target;
      if (f.classList.contains('cm-th-reply')) {
        const ta = f.querySelector('textarea');
        const text = ta.value.trim();
        if (!text) return;
        ta.value = '';
        const mentions = Mention.ids(text, m.brandId);
        m.replies.push({ id: uid('r'), authorId: Store.viewer().id, text, mentions, createdAt: new Date().toISOString(), reactions: {} });
        Store.log('reply', { brandId: m.brandId, campaignId: m.campaignId, ref: m.id, text: text.slice(0, 140), mentions });
        Store.commit('comments');
        requestAnimationFrame(() => { const t = wrap.querySelector('.cm-th-reply textarea'); if (t) t.focus({ preventScroll: true }); });
      }
      if (f.classList.contains('cm-edit')) {
        const text = f.querySelector('textarea').value.trim();
        const item = findItem(m, f.dataset.mid);
        if (item && text) { item.text = text; item.mentions = Mention.ids(text, m.brandId); item.edited = true; Store.commit('comments'); } else drawThread();
      }
    });
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const m = Store.comment(id);
      if (!m) return;
      const a = b.dataset.a;
      if (a === 'close') threadPop && threadPop.close('close');
      if (a === 'resolve') {
        const was = m.resolved;
        m.resolved = !was;
        Store.commit('comments');
        if (!was) {
          if (threadPop) threadPop.close('resolve');
          toast('Comment resolved', { icon: 'checkCircle', action: { label: 'Undo', fn: () => { m.resolved = false; Store.commit('comments'); } } });
        }
      }
      if (a === 'more') {
        Menu.open(b, [
          { label: m.resolved ? 'Reopen thread' : 'Mark as resolved', icon: 'checkCircle', onSelect: () => { m.resolved = !m.resolved; Store.commit('comments'); if (m.resolved && threadPop) threadPop.close('resolve'); } },
          { label: 'Copy text', icon: 'duplicate', onSelect: () => { navigator.clipboard && navigator.clipboard.writeText(m.text).then(() => toast('Copied')); } },
          { sep: true },
          { label: 'Delete thread', icon: 'trash', danger: true, onSelect: () => { if (threadPop) threadPop.close('delete'); const undo = Store.deleteComment(m.id); toast('Thread deleted', { action: { label: 'Undo', fn: undo } }); } },
        ], { placement: 'bottom-end' });
      }
      if (a === 'msgmore') {
        const mid = b.dataset.mid;
        const isRoot = mid === m.id;
        Menu.open(b, [
          { label: 'Edit', icon: 'pencil', onSelect: () => startEdit(wrap, m, mid) },
          { label: isRoot ? 'Delete thread' : 'Delete reply', icon: 'trash', danger: true, onSelect: () => {
            if (isRoot) { if (threadPop) threadPop.close('delete'); const undo = Store.deleteComment(m.id); toast('Thread deleted', { action: { label: 'Undo', fn: undo } }); }
            else { const i = m.replies.findIndex((r) => r.id === mid); const [r] = m.replies.splice(i, 1); Store.commit('comments'); toast('Reply deleted', { action: { label: 'Undo', fn: () => { m.replies.splice(i, 0, r); Store.commit('comments'); } } }); }
          } },
        ], { placement: 'bottom-end' });
      }
      if (a === 'react') toggleReaction(m, b.dataset.mid, b.dataset.e);
      if (a === 'addreact') {
        const mid = b.dataset.mid;
        const pal = h(`<div class="cm-emoji" role="menu">${EMOJI.map((em) => `<button type="button" data-em="${em}" aria-label="React ${em}">${em}</button>`).join('')}</div>`);
        const p = Pop.toggle(b, pal, { placement: 'top-start', className: 'pop-emoji' });
        if (p) pal.addEventListener('click', (ev) => { const eb = ev.target.closest('[data-em]'); if (eb) { p.close('select'); toggleReaction(m, mid, eb.dataset.em); } });
      }
    });
  }
  function startEdit(wrap, m, mid) {
    const item = findItem(m, mid);
    const node = wrap.querySelector(`.cm-msg[data-mid="${mid}"] .cm-text`);
    if (!item || !node) return;
    const f = h(`<form class="cm-edit" data-mid="${mid}"><textarea rows="1">${esc(item.text)}</textarea><div class="cm-edit-acts"><button type="button" class="btn btn-ghost sm" data-cancel>Cancel</button><button type="submit" class="btn btn-primary sm">Save</button></div></form>`);
    node.replaceWith(f);
    const ta = f.querySelector('textarea');
    Mention.attach(ta, () => m.brandId);
    autosize(ta);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    f.querySelector('[data-cancel]').onclick = () => drawThread();
    if (threadPop) threadPop.reposition();
  }
  function toggleReaction(m, mid, em) {
    const item = findItem(m, mid);
    if (!item) return;
    const v = Store.viewer().id;
    item.reactions = item.reactions || {};
    const arr = item.reactions[em] || (item.reactions[em] = []);
    const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1); else arr.push(v);
    if (!arr.length) delete item.reactions[em];
    Store.commit('comments');
  }

  /* ---------- Public ---------- */
  function refresh() {
    renderPins();
    if (threadPop) drawThread();
  }
  function reveal(id) {
    if (!layer) return;
    const pin = layer.querySelector(`.cm-pin[data-id="${id}"]`);
    if (!pin) return;
    const sc = pin.closest('[data-scroll]');
    if (sc) {
      const s = (sc.getBoundingClientRect().width / (sc.offsetWidth || 1)) || 1;
      const delta = (pin.getBoundingClientRect().top - sc.getBoundingClientRect().top) / s;
      sc.scrollTo({ top: Math.max(0, sc.scrollTop + delta - sc.clientHeight * 0.35), behavior: 'smooth' });
    }
    openThread(id);
  }
  function close() { if (threadPop) threadPop.close('external'); if (draft) cancelDraft(); }
  function detach() { close(); if (layer) layer.remove(); layer = null; ctx = null; }

  function panelItems(campaignId, filter) {
    const list = Store.comments(campaignId)
      .filter((m) => (filter === 'resolved' ? m.resolved : filter === 'all' ? true : !m.resolved))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!list.length) {
      return `<div class="pvc-empty">${icon('bubble', 28)}<p class="pvc-empty-t">${filter === 'resolved' ? 'No resolved comments' : 'No comments yet'}</p><p class="pvc-empty-s">${filter === 'resolved' ? 'Resolved threads show up here.' : 'Turn on commenting, then click the email to pin a note or drag to mark an area.'}</p></div>`;
    }
    return list.map((m) => {
      const u = Store.user(m.authorId);
      const reacts = Object.entries(m.reactions || {}).filter(([, a]) => a.length);
      return `<button type="button" class="pvc-item${m.id === openId ? ' on' : ''}${m.resolved ? ' resolved' : ''}" data-cid="${m.id}">
        <div class="pvc-item-h">${avatar(u, 22)}<span class="pvc-name">${esc(u.name)}</span><span class="pvc-time">${esc(Dates.relative(m.createdAt))}</span>${m.resolved ? `<span class="pvc-res">${icon('checkCircle', 15)}</span>` : ''}</div>
        <p class="pvc-text">${Mention.render(m.text, m.brandId)}</p>
        <div class="pvc-item-f"><span class="pvc-where">${icon(m.surface === 'desktop' ? 'display' : m.surface === 'tablet' ? 'tablet' : 'phone', 13)}${SURFACE[m.surface]} · ${VIEW[m.view]}${abOf(m)}</span>${m.replies.length ? `<span>${plural(m.replies.length, 'reply', 'replies')}</span>` : ''}${reacts.map(([e, a]) => `<span class="pvc-re">${e} ${a.length}</span>`).join('')}</div>
      </button>`;
    }).join('');
  }

  return { attach, refresh, setMode, reveal, close, detach, openThread, panelItems, get openId() { return openId; }, SURFACE, VIEW };
})();

/* ==========================================================================
   @mentions: type @ in any comment box to pick a teammate.
   Stored as plain "@Full Name" text plus a mentions: [userId] list.
   ========================================================================== */
const Mention = {
  /** Teammates on the brand, you last. */
  people(brandId) {
    if (!brandId) return [];
    return Store.members(brandId).sort((a, z) => (a.id === Store.meId) - (z.id === Store.meId));
  },
  /** Longest names first, so "@Maya Chen" wins over "@Maya". */
  named(brandId) { return this.people(brandId).filter((u) => u.name && u.name !== 'Former member').sort((a, z) => z.name.length - a.name.length); },
  /** Ids of the people a text mentions. */
  ids(text, brandId) {
    const t = String(text || '');
    const out = [];
    let rest = t;
    this.named(brandId).forEach((u) => {
      const re = new RegExp(`(^|[^\\w@])@${u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'i');
      if (re.test(rest)) { out.push(u.id); rest = rest.replace(re, '$1'); }
    });
    return out;
  },
  /** Where the @mentions are in a text: [start, end] pairs. */
  ranges(text, brandId) {
    const t = String(text || '');
    const out = [];
    if (t.indexOf('@') < 0) return out;
    this.named(brandId).forEach((u) => {
      const re = new RegExp(`(^|[^\\w@])@${u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'gi');
      let m;
      while ((m = re.exec(t))) {
        const a = m.index + m[1].length, b = a + 1 + u.name.length;
        if (!out.some(([x, y]) => a < y && b > x)) out.push([a, b]);
      }
    });
    return out.sort((x, y) => x[0] - y[0]);
  },
  /** Escaped text with each @mention highlighted. */
  render(text, brandId) {
    let html = esc(text || '');
    const people = this.named(brandId);
    if (!people.length || html.indexOf('@') < 0) return html;
    const marks = [];
    people.forEach((u) => {
      const name = esc(u.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(new RegExp(`(^|[^\\w@])@(${name})(?![\\w])`, 'gi'), (all, pre, nm) => {
        marks.push(`<span class="mention${u.id === Store.meId ? ' me' : ''}" title="${esc(u.email || u.name)}">@${nm}</span>`);
        return `${pre}\u0000${marks.length - 1}\u0000`;
      });
    });
    return html.replace(/\u0000(\d+)\u0000/g, (_, i) => marks[+i]);
  },

  attach(ta, brandOf) {
    if (!ta || ta._mention) return;
    ta._mention = true;
    ta.setAttribute('aria-autocomplete', 'list');
    let box = null, list = [], active = 0, at = -1, raf = 0;
    // Mentions show bold and blue as you type: a copy of the text, with the mentions colored, sits
    // exactly over the text box (whose own text is see-through, so the caret and selection still work).
    const field = h('<span class="mn-field"></span>');
    const mirror = h('<span class="mn-mirror" aria-hidden="true"></span>');
    ta.replaceWith(field);
    field.append(ta, mirror);
    ta.classList.add('mn-on');
    const paint = () => {
      const cs = getComputedStyle(ta);
      ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'fontSize', 'fontFamily', 'fontWeight', 'lineHeight', 'letterSpacing'].forEach((k) => { mirror.style[k] = cs[k]; });
      const t = ta.value;
      const marks = this.ranges(t, brandOf());
      const f = document.activeElement === ta ? find() : null;
      if (f && !marks.some(([x, y]) => f.at < y && ta.selectionStart > x)) marks.push([f.at, ta.selectionStart]);
      marks.sort((x, y) => x[0] - y[0]);
      let html = '', i = 0;
      marks.forEach(([a, b]) => { if (a < i) return; html += esc(t.slice(i, a)) + `<b class="mn-hl">${esc(t.slice(a, b))}</b>`; i = b; });
      mirror.innerHTML = `${html}${esc(t.slice(i))}\u200b`;
      mirror.scrollTop = ta.scrollTop;
    };
    ta.addEventListener('scroll', () => { mirror.scrollTop = ta.scrollTop; });
    ['input', 'focus', 'blur', 'click'].forEach((ev) => ta.addEventListener(ev, () => requestAnimationFrame(paint)));
    ta.addEventListener('keyup', () => paint());
    requestAnimationFrame(paint);
    const listId = uid('mn');
    const find = () => {
      if (ta.selectionStart !== ta.selectionEnd) return null;
      const before = ta.value.slice(0, ta.selectionStart);
      const m = before.match(/(^|[\s([{"'])@([^\s@]{0,24}(?: [^\s@]{0,24})?)$/);
      return m ? { at: before.length - m[2].length - 1, q: m[2] } : null;
    };
    const match = (q) => {
      const people = this.people(brandOf());
      const n = Search.norm(q).trim();
      if (!n) return people.slice(0, 8);
      const words = n.split(/\s+/);
      return people.map((u) => {
        const name = Search.norm(u.name);
        const parts = name.split(/\s+/);
        const email = Search.norm(u.email || '');
        let s = 0;
        if (name.startsWith(n)) s = 3;
        else if (words.every((w) => parts.some((p) => p.startsWith(w)))) s = 2;
        else if (email.startsWith(n.replace(/\s+/g, ''))) s = 1;
        return { u, s };
      }).filter((x) => x.s).sort((a, z) => z.s - a.s).map((x) => x.u).slice(0, 8);
    };
    const place = () => {
      if (!box) return;
      if (!ta.isConnected) { close(); return; }
      const r = ta.getBoundingClientRect();
      const bh = box.offsetHeight;
      const below = r.bottom + 6 + bh < window.innerHeight - 8;
      box.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - box.offsetWidth - 8))}px`;
      box.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - bh)}px`;
      raf = requestAnimationFrame(place);
    };
    const draw = () => {
      box.innerHTML = list.map((u, i) => `<div class="mn-i${i === active ? ' on' : ''}" role="option" id="${listId}-${i}" aria-selected="${i === active}" data-i="${i}">${avatar(u, 24)}<span class="mn-t"><b>${esc(u.name)}${u.id === Store.meId ? ' <span>(you)</span>' : ''}</b><span>${esc(u.email || u.role || '')}</span></span></div>`).join('');
      ta.setAttribute('aria-activedescendant', `${listId}-${active}`);
      const on = box.querySelector('.mn-i.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
    };
    const open = () => {
      if (box) return;
      box = h(`<div class="mn" role="listbox" id="${listId}" aria-label="Mention a teammate"></div>`);
      document.body.append(box);
      box.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // keep the caret in the text box
        const it = e.target.closest('[data-i]');
        if (it) pick(list[+it.dataset.i]);
      });
      box.addEventListener('pointermove', (e) => {
        const it = e.target.closest('[data-i]');
        if (it && +it.dataset.i !== active) { active = +it.dataset.i; draw(); }
      });
      ta.setAttribute('aria-expanded', 'true');
      ta.setAttribute('aria-controls', listId);
    };
    const close = () => {
      cancelAnimationFrame(raf);
      if (box) { box.remove(); box = null; }
      at = -1;
      ta.setAttribute('aria-expanded', 'false');
      ta.removeAttribute('aria-activedescendant');
    };
    const update = () => {
      const f = find();
      if (!f) { close(); return; }
      const l = match(f.q);
      if (!l.length) { close(); return; }
      const same = box && at === f.at && l.length === list.length && l.every((u, i) => list[i] === u || list[i].id === u.id);
      at = f.at;
      if (!same) active = 0;
      list = l;
      open();
      draw();
      cancelAnimationFrame(raf);
      place();
    };
    const pick = (u) => {
      if (!u || at < 0) return;
      const v = ta.value;
      const end = ta.selectionStart;
      const ins = `@${u.name} `;
      ta.value = v.slice(0, at) + ins + v.slice(end);
      const caret = at + ins.length;
      ta.setSelectionRange(caret, caret);
      close();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.focus({ preventScroll: true });
    };
    // Capture phase, so Enter picks a person instead of posting the comment.
    ta.addEventListener('keydown', (e) => {
      if (!box || e.isComposing) return;
      const k = e.key;
      if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); active = (active + (k === 'ArrowDown' ? 1 : -1) + list.length) % list.length; draw(); return; }
      if ((k === 'Enter' && !e.shiftKey) || k === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pick(list[active]); return; }
      if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    }, true);
    ta.addEventListener('input', update);
    ta.addEventListener('click', update);
    ta.addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') update(); });
    ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) close(); }, 120));
  },
};

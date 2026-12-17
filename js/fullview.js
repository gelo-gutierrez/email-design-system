'use strict';
/* ==========================================================================
   Full-screen preview: Gmail with no device frame, status bar or browser bar.
   Pops open from the device on the page and returns to it on close.
   ========================================================================== */

const Fullview = (() => {
  const WIDTH = { desktop: Infinity, tablet: 1180, phone: 430 };
  const RADIUS = { desktop: 10, tablet: 22, phone: 46 };
  const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
  let cur = null;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rectFor(surface) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(vw, WIDTH[surface]);
    return { left: Math.round((vw - w) / 2), top: 0, width: w, height: vh };
  }
  function place(host, surface) {
    const r = rectFor(surface);
    Object.assign(host.style, { left: `${r.left}px`, top: '0px', width: `${r.width}px`, height: `${r.height}px` });
    return r;
  }
  // Transform that makes a box at `to` cover the box at `from` (transform-origin 0 0).
  function flip(from, to) {
    return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
  }

  /**
   * open({ ctx, surface, dark, st: {view, openId}, from: () => DOMRect, onClose(state) })
   * ctx carries campaign, brand, source and account for Gmail.
   * onClose runs before the closing animation, so the caller can sync its own
   * device first and the overlay lands on it.
   */
  function open(o) {
    if (cur) cur.close(true);
    let surface = o.surface || 'desktop';
    let dark = !!o.dark;
    const prevFocus = document.activeElement;
    const el = h(`<div class="fv" role="dialog" aria-modal="true" aria-label="Full screen preview" tabindex="-1">
      <div class="fv-scrim"></div>
      <div class="fv-host"></div>
      <div class="fv-bar" role="toolbar" aria-label="Preview controls">
        <div class="fv-seg" role="radiogroup" aria-label="Device">
          <button type="button" data-dev="desktop" role="radio" aria-label="Desktop" title="Desktop">${icon('display', 17)}</button>
          <button type="button" data-dev="tablet" role="radio" aria-label="Tablet" title="Tablet">${icon('tablet', 17)}</button>
          <button type="button" data-dev="phone" role="radio" aria-label="Phone" title="Phone">${icon('phone', 17)}</button>
        </div>
        <span class="fv-sep"></span>
        <button type="button" class="fv-btn" data-theme></button>
        <span class="fv-sep"></span>
        <button type="button" class="fv-btn fv-close" data-close>${icon('x', 15)}<span>Close</span><span class="fv-kbd">esc</span></button>
      </div>
    </div>`);
    document.body.append(el);
    const host = el.querySelector('.fv-host');
    const bar = el.querySelector('.fv-bar');
    let gm = null;

    const state = () => ({ surface, dark, view: gm ? gm.st.view : 'message', openId: gm ? gm.st.openId : 'campaign' });
    const mountGm = (stIn) => {
      if (gm) gm.destroy();
      host.className = `fv-host s-${surface}${dark ? ' dark' : ''}`;
      gm = Gmail.mount(host, Object.assign({}, o.ctx, { surface, dark, bare: true, onRender: null, onView: null }), stIn);
    };
    const syncBar = () => {
      el.querySelectorAll('[data-dev]').forEach((b) => { const on = b.dataset.dev === surface; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      const t = el.querySelector('[data-theme]');
      t.innerHTML = icon(dark ? 'sun' : 'moon', 17);
      t.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      t.title = dark ? 'Light mode' : 'Dark mode';
    };

    const to = place(host, surface);
    mountGm({ view: (o.st && o.st.view) || 'message', openId: (o.st && o.st.openId) || 'campaign' });
    syncBar();
    el.focus({ preventScroll: true });

    // Pop open from the device on the page
    const from = o.from && o.from();
    requestAnimationFrame(() => el.classList.add('in'));
    if (!reduced() && from && from.width) {
      host.animate([
        { transform: flip(from, to), borderRadius: `${RADIUS[surface]}px` },
        { transform: 'none', borderRadius: '0px' },
      ], { duration: 560, easing: EASE });
    } else {
      host.animate([{ opacity: 0, transform: reduced() ? 'none' : 'scale(0.96)', transformOrigin: 'center' }, { opacity: 1, transform: 'none', transformOrigin: 'center' }], { duration: 280, easing: 'ease-out' });
    }

    // Controls step out of the way while you browse; any movement brings them back.
    let idleT = 0;
    const wake = () => {
      bar.classList.remove('idle');
      clearTimeout(idleT);
      idleT = setTimeout(() => { if (!bar.matches(':hover') && !bar.contains(document.activeElement)) bar.classList.add('idle'); }, 2600);
    };
    el.addEventListener('pointermove', wake);
    el.addEventListener('pointerdown', wake);
    wake();

    const switchTo = (s) => {
      if (s === surface) return;
      const prev = state();
      surface = s;
      place(host, surface);
      mountGm({ view: prev.view, openId: prev.openId });
      syncBar();
      if (!reduced()) host.animate([{ opacity: 0, transform: 'scale(0.985)', transformOrigin: 'center' }, { opacity: 1, transform: 'none', transformOrigin: 'center' }], { duration: 340, easing: EASE });
    };
    el.addEventListener('click', (e) => {
      const d = e.target.closest('[data-dev]');
      if (d) { switchTo(d.dataset.dev); return; }
      if (e.target.closest('[data-theme]')) { dark = !dark; host.classList.toggle('dark', dark); gm.update({ dark }); syncBar(); return; }
      if (e.target.closest('[data-close]')) close();
    });

    const onKey = (e) => {
      const typing = isTyping(e);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (typing) { document.activeElement.blur(); return; }
        close();
        return;
      }
      wake();
      // Keep app shortcuts (C for comments, arrows in Calendar) from acting behind the overlay.
      if (!typing) e.stopImmediatePropagation();
    };
    const onResize = () => place(host, surface);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);

    let closing = false;
    function close(instant) {
      if (closing) return;
      closing = true;
      clearTimeout(idleT);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      if (o.onClose) o.onClose(state());
      const done = () => {
        if (gm) gm.destroy();
        el.remove();
        if (cur === api) cur = null;
        if (prevFocus && prevFocus.isConnected && prevFocus.focus) prevFocus.focus({ preventScroll: true });
      };
      if (instant) { done(); return; }
      el.classList.remove('in');
      el.classList.add('out');
      const target = o.from && o.from();
      const now = host.getBoundingClientRect();
      let a;
      if (!reduced() && target && target.width) {
        a = host.animate([
          { transform: 'none', borderRadius: '0px' },
          { transform: flip(target, now), borderRadius: `${RADIUS[surface]}px` },
        ], { duration: 460, easing: EASE, fill: 'forwards' });
      } else {
        a = host.animate([{ opacity: 1 }, { opacity: 0, transform: reduced() ? 'none' : 'scale(0.97)', transformOrigin: 'center' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
      }
      a.onfinish = done;
    }

    const api = { el, close };
    cur = api;
    return api;
  }

  return { open, isOpen: () => !!cur };
})();

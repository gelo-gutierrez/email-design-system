'use strict';
/* ==========================================================================
   Device frames: macOS Safari window, iPad (landscape), iPhone
   Content renders at true logical size, then scales to fit the stage.
   ========================================================================== */

const Devices = (() => {
  const SPEC = {
    desktop: { w: 1280, chrome: 52 },
    tablet: { w: 1180, h: 820, bezel: 18 },
    phone: { w: 393, h: 852, bezel: 12 },
  };

  function frame(type, dark) {
    if (type === 'desktop') {
      return `<div class="dev dev-mac${dark ? ' dark' : ''}">
        <div class="mac-bar">
          <div class="mac-lights"><i></i><i></i><i></i></div>
          <span class="mac-ic">${icon('sidebar', 17)}</span>
          <span class="mac-ic">${icon('chevronLeft', 17)}</span><span class="mac-ic dim">${icon('chevronRight', 17)}</span>
          <div class="mac-url">${icon('lock', 11)}<span>mail.google.com</span></div>
          <span class="mac-ic">${icon('share', 16)}</span><span class="mac-ic">${icon('plus', 17)}</span><span class="mac-ic">${icon('tabs', 16)}</span>
        </div>
        <div class="dev-screen"></div>
      </div>`;
    }
    if (type === 'tablet') {
      return `<div class="dev dev-ipad"><span class="ipad-cam"></span><div class="dev-screen"></div></div>`;
    }
    return `<div class="dev dev-iphone"><span class="ip-btn ip-action"></span><span class="ip-btn ip-volu"></span><span class="ip-btn ip-vold"></span><span class="ip-btn ip-power"></span><div class="dev-screen"></div><span class="ip-island"></span></div>`;
  }

  /**
   * mount(stage, type, {dark, pad, maxScale}) -> { screen, fit(), destroy() }
   */
  function mount(stage, type, o = {}) {
    const fitBox = document.createElement('div');
    fitBox.className = `dev-fit dev-fit-${type}`;
    fitBox.innerHTML = frame(type, o.dark);
    stage.append(fitBox);
    const dev = fitBox.firstElementChild;
    const screen = dev.querySelector('.dev-screen');
    const sp = SPEC[type];
    const pad = o.pad ?? 28;
    const fit = () => {
      const r = stage.getBoundingClientRect();
      const availW = Math.max(200, r.width - pad * 2);
      const availH = Math.max(200, r.height - pad * 2 - (o.reserveBottom || 0));
      let W, H, s;
      if (type === 'desktop') {
        W = sp.w;
        s = Math.min(o.maxScale || 1, availW / W);
        H = Math.max(620, Math.round(availH / s));
      } else {
        const b = sp.bezel;
        W = sp.w + b * 2; H = sp.h + b * 2;
        s = Math.min(o.maxScale || 1, availW / W, availH / H);
      }
      dev.style.width = `${W}px`;
      dev.style.height = `${H}px`;
      dev.style.transform = `scale(${s})`;
      // Pins keep a steady on-screen size, but never grow more than 1.6x over a heavily shrunk device.
      dev.style.setProperty('--pin-k', Math.min(1 / s, 1.6).toFixed(4));
      fitBox.style.width = `${Math.round(W * s)}px`;
      fitBox.style.height = `${Math.round(H * s)}px`;
      fitBox.dataset.scale = s.toFixed(3);
    };
    fit();
    const ro = new ResizeObserver(() => fit());
    ro.observe(stage);
    return {
      el: fitBox,
      dev,
      screen,
      fit,
      setDark(d) { dev.classList.toggle('dark', !!d); },
      destroy() { ro.disconnect(); fitBox.remove(); },
    };
  }

  return { mount, SPEC };
})();

'use strict';
/* ==========================================================================
   Core utilities, icons, popovers, menus, modals, toasts
   ========================================================================== */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
/* ---------- Moving media (GIF, MP4): draw it, and keep it playing through redraws ---------- */
const Media = {
  isVideo: (type) => /^video\//.test(type || ''),
  /** An <img> or a silent looping <video>. data-src lets keep() find it again after a redraw. */
  tag(url, type, cls = '', alt = '') {
    const c = cls ? ` class="${cls}"` : '';
    return this.isVideo(type)
      ? `<video${c} src="${url}" data-src="${url}" muted autoplay loop playsinline preload="auto" disablepictureinpicture disableremoteplayback aria-label="${esc(alt)}"></video>`
      : `<img${c} src="${url}" data-src="${url}" alt="${esc(alt)}" decoding="async" draggable="false">`;
  },
  /** Runs render(), then puts back the same playing elements, so a GIF or video never restarts or flashes. */
  keep(root, render) {
    const old = new Map();
    root.querySelectorAll('img[data-src], video[data-src]').forEach((el) => {
      const k = el.tagName + el.dataset.src;
      if (!old.has(k)) old.set(k, []);
      old.get(k).push(el);
    });
    render();
    root.querySelectorAll('img[data-src], video[data-src]').forEach((el) => {
      const list = old.get(el.tagName + el.dataset.src);
      const prev = list && list.shift();
      if (prev) { prev.className = el.className; el.replaceWith(prev); }
    });
    root.querySelectorAll('video[data-src]').forEach((v) => { v.muted = true; if (v.paused) v.play().catch(() => {}); });
  },
};
/* A single web address, or '' when the text isn't one. "frame.io/x" becomes "https://frame.io/x". */
const parseLink = (raw) => {
  let v = String(raw || '').trim();
  if (!v || /\s/.test(v)) return '';
  if (!/^https?:\/\//i.test(v)) {
    if (!/^[a-z0-9]/i.test(v) || /^[a-z][a-z\d+-]*:/i.test(v)) return ''; // javascript:, mailto:, file: …
    if (/^[^/?#]+\.(png|jpe?g|gif|svg|webp|mp4|mov|html?|pdf|psd|ai|fig|zip)$/i.test(v)) return ''; // a file name
    v = `https://${v}`;
  }
  try {
    const u = new URL(v);
    if (u.username || u.password) return ''; // also catches email addresses
    return /^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname) ? v : '';
  } catch { return ''; }
};
const linkHost = (v) => { try { return new URL(v).hostname.replace(/^www\./, ''); } catch { return ''; } };
const LINK_ERROR = 'Enter a valid link, like https://…';
const debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.cancel = () => clearTimeout(t); return d; };
const isTyping = (e) => { const t = e.target; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1).replace(/\.0$/, '')} MB` : `${(n / 1073741824).toFixed(2).replace(/\.?0+$/, '')} GB`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;

function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
function on(root, type, sel, fn, opts) {
  root.addEventListener(type, (e) => {
    const t = e.target && e.target.closest ? e.target.closest(sel) : null;
    if (t && root.contains(t)) fn(e, t);
  }, opts);
}
function autosize(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight + 2}px`;
}
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p, s) => (p >> s) & 255;
  const m = (s) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t);
  return `#${((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1)}`;
}
function isHex(v) { return /^#[0-9a-f]{6}$/i.test(v); }

/* ---------- Dates (local, YYYY-MM-DD keys) ---------- */
const Dates = {
  key(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
  parse(s) { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); },
  today() { return Dates.key(new Date()); },
  add(s, n) { const d = Dates.parse(s); d.setDate(d.getDate() + n); return Dates.key(d); },
  diff(a, b) { return Math.round((Dates.parse(a) - Dates.parse(b)) / 86400000); },
  fmt(s, o) { return Dates.parse(s).toLocaleDateString('en-US', o); },
  short(s) {
    const d = Dates.parse(s);
    const o = d.getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' };
    return d.toLocaleDateString('en-US', o);
  },
  medium(s) { return Dates.fmt(s, { weekday: 'short', month: 'short', day: 'numeric' }); },
  long(s) { return Dates.fmt(s, { weekday: 'long', month: 'long', day: 'numeric' }); },
  monthTitle(ym) { const [y, m] = ym.split('-').map(Number); return { month: new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long' }), year: y }; },
  addMonths(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; },
  monthGrid(ym) {
    const [y, m] = ym.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const start = new Date(y, m - 1, 1 - first.getDay());
    const days = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push({ key: Dates.key(d), day: d.getDate(), inMonth: d.getMonth() === m - 1, dow: d.getDay() }); }
    return days;
  },
  time12(t = '09:00') { const [H, M] = t.split(':').map(Number); return `${(H % 12) || 12}:${String(M).padStart(2, '0')} ${H >= 12 ? 'PM' : 'AM'}`; },
  relative(iso) {
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 45) return 'Just now';
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    if (s < 86400 * 6) return `${Math.round(s / 86400)}d ago`;
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  },
};

/* ---------- Icons (24px grid, 1.6 stroke, SF-style) ---------- */
const ICONS = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.8h17M8 3v3.6M16 3v3.6"/>',
  display: '<rect x="2.5" y="3.5" width="19" height="13" rx="2.2"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  tablet: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.6"/><path d="M5.6 12h.01"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.8"/><path d="M10.5 5.3h3"/>',
  checklist: '<path d="M11 6.5h9M11 12h9M11 17.5h9"/><path d="M3.8 6.6l1.5 1.5 2.7-2.9M3.8 12.1l1.5 1.5 2.7-2.9M3.8 17.6l1.5 1.5 2.7-2.9"/>',
  photos: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><circle cx="8.6" cy="9.6" r="1.6"/><path d="M21 15.6l-4.8-4.8-8.9 8.7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  chevronDown: '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
  chevronUpDown: '<path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4"/>',
  chevronLeft: '<path d="M14.5 6l-6 6 6 6"/>',
  chevronRight: '<path d="M9.5 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
  upload: '<path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9"/><path d="M4.5 14.5v3A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-3"/>',
  download: '<path d="M12 4.5v11M7.5 11L12 15.5 16.5 11"/><path d="M4.5 14.5v3A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-3"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v1.8M12 19.4v1.8M5.5 5.5l1.3 1.3M17.2 17.2l1.3 1.3M2.8 12h1.8M19.4 12h1.8M5.5 18.5l1.3-1.3M17.2 6.8l1.3-1.3"/>',
  moon: '<path d="M19.8 14.6A8 8 0 0 1 9.4 4.2a8 8 0 1 0 10.4 10.4z"/>',
  bubble: '<path d="M12 4.5c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-1 0-2-.2-2.9-.5L4.5 20l1.3-3.6C4.4 15.1 3.5 13.5 3.5 11.7c0-4 3.8-7.2 8.5-7.2z"/>',
  bubblePlus: '<path d="M12 4.5c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-1 0-2-.2-2.9-.5L4.5 20l1.3-3.6C4.4 15.1 3.5 13.5 3.5 11.7c0-4 3.8-7.2 8.5-7.2z"/><path d="M12 8.8v5.8M9.1 11.7h5.8"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.8"/><path d="M8.2 12.3l2.6 2.6 5-5.2"/>',
  circle: '<circle cx="12" cy="12" r="8.8"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  more: '<circle cx="5.5" cy="12" r="1.25" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.25" fill="currentColor" stroke="none"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.8 12a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.8-12M10 11v6M14 11v6"/>',
  pencil: '<path d="M14.5 5.5l4 4M4.5 19.5l1-4.4L15.6 5a1.5 1.5 0 0 1 2.1 0l1.3 1.3a1.5 1.5 0 0 1 0 2.1L8.9 18.5l-4.4 1z"/>',
  paperclip: '<path d="M19.5 11.6l-7.3 7.3a4.8 4.8 0 0 1-6.8-6.8l7.8-7.8a3.2 3.2 0 0 1 4.5 4.5l-7.8 7.8a1.6 1.6 0 0 1-2.3-2.3l7.1-7.1"/>',
  table: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><path d="M3 9.6h18M3 14.6h18M9.4 9.6v9.9"/>',
  board: '<rect x="3" y="4" width="5" height="16" rx="1.6"/><rect x="9.5" y="4" width="5" height="10.5" rx="1.6"/><rect x="16" y="4" width="5" height="13" rx="1.6"/>',
  expand: '<path d="M13.5 4.5h6v6M19.5 4.5l-7 7M10.5 19.5h-6v-6M4.5 19.5l7-7"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  openExternal: '<path d="M14 4.5h5.5V10M19.5 4.5L12 12M10 5.5H7a2.5 2.5 0 0 0-2.5 2.5v9A2.5 2.5 0 0 0 7 19.5h9a2.5 2.5 0 0 0 2.5-2.5v-3"/>',
  duplicate: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2"/><path d="M15.5 8.5V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>',
  info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.3M12 7.9v.1"/>',
  sidebar: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><path d="M9 4.5v15"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  smile: '<circle cx="12" cy="12" r="8.8"/><path d="M8.5 14.3c.9 1.3 2.1 1.9 3.5 1.9s2.6-.6 3.5-1.9M9.2 9.6v.6M14.8 9.6v.6"/>',
  arrowUp: '<path d="M12 18.5v-13M6.5 11L12 5.5 17.5 11"/>',
  arrowRight: '<path d="M5.5 12h13M13 6.5l5.5 5.5-5.5 5.5"/>',
  clock: '<circle cx="12" cy="12" r="8.8"/><path d="M12 7.5V12l3 2"/>',
  flag: '<path d="M5.5 20.5V4.5M5.5 4.8h11.2l-2.3 4 2.3 4H5.5"/>',
  text: '<path d="M5 7V5h14v2M12 5v14M9.5 19h5"/>',
  envelope: '<rect x="3" y="5.5" width="18" height="13" rx="2.6"/><path d="M3.8 7l8.2 6 8.2-6"/>',
  user: '<circle cx="12" cy="8.6" r="3.8"/><path d="M4.8 20c1.1-3.6 3.8-5.4 7.2-5.4s6.1 1.8 7.2 5.4"/>',
  users: '<circle cx="9" cy="9" r="3.3"/><path d="M3.3 19.5c.9-3.2 3-4.8 5.7-4.8s4.8 1.6 5.7 4.8"/><path d="M15.5 5.9a3.2 3.2 0 0 1 0 6.2M17.3 14.9c1.7.5 2.9 2 3.4 4.6"/>',
  eye: '<path d="M2.8 12S6.3 5.8 12 5.8 21.2 12 21.2 12 17.7 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeOff: '<path d="M4 4l16 16M9.9 6.1A9 9 0 0 1 12 5.8c5.7 0 9.2 6.2 9.2 6.2a16 16 0 0 1-2.9 3.6M14.1 17.9a9 9 0 0 1-2.1.3C6.3 18.2 2.8 12 2.8 12a16 16 0 0 1 3-3.7M10 10a2.8 2.8 0 0 0 4 4"/>',
  reply: '<path d="M9.5 7.5L4.5 12l5 4.5"/><path d="M5 12h9.5a5 5 0 0 1 5 5v1"/>',
  filter: '<path d="M4 6.5h16M7 12h10M10 17.5h4"/>',
  sort: '<path d="M7 4.5v15M3.5 8L7 4.5 10.5 8M17 19.5v-15M13.5 16l3.5 3.5 3.5-3.5"/>',
  grip: '<circle cx="9" cy="6.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="6.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="17.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="17.5" r="1.1" fill="currentColor" stroke="none"/>',
  file: '<path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z"/><path d="M14 3.5V8h4.5"/>',
  code: '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.8H5z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  signOut: '<path d="M14 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h7"/><path d="M15.5 8l4 4-4 4M19.5 12H10"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  share: '<path d="M12 14.5V3.5M8 7.5l4-4 4 4"/><path d="M8.5 10.5H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1.5"/>',
  tabs: '<rect x="7" y="7" width="13" height="13" rx="2.4"/><path d="M17 7V6.4A2.4 2.4 0 0 0 14.6 4H6.4A2.4 2.4 0 0 0 4 6.4v8.2A2.4 2.4 0 0 0 6.4 17H7"/>',
  swatch: '<circle cx="12" cy="12" r="8.8"/><path d="M12 3.2v17.6" />',
  rotate: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>',
  layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5"/>',
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.4"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.4"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.4"/><path d="M14 14h2.6v2.6H14zM17.9 17.9h2.6v2.6h-2.6zM14 20.5h1.2M20.5 14v1.4"/>',
  split: '<rect x="3.5" y="5" width="7.5" height="14" rx="2"/><rect x="13" y="5" width="7.5" height="14" rx="2"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9"/><path d="M19.5 4.5V9H15"/>',
};
/** Proof's logo: the folded page, as a dark tile. */
function proofMark(size = 32, cls = '') {
  return `<svg class="proof-mark ${cls}" width="${size}" height="${size}" viewBox="0 0 1080 1080" aria-hidden="true"><rect width="1080" height="1080" rx="240" fill="#161616"/><path fill="#f2f2f2" fill-rule="evenodd" d="M368 152H710A140 140 0 0 1 850 292V628Q850 650 834 666L590 910Q574 927 550 927H368A140 140 0 0 1 228 787V292A140 140 0 0 1 368 152ZM368 241A52 52 0 0 0 316 293V786A52 52 0 0 0 368 838H487A53 53 0 0 0 540 785V708A140 140 0 0 1 680 568H709A53 53 0 0 0 762 515V293A52 52 0 0 0 710 241Z"/></svg>`;
}

function icon(name, size = 18, cls = '') {
  return `<svg class="i ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* ---------- Avatars & pills ---------- */
function initials(name, max = 2) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, max).map((w) => w[0]).join('').toUpperCase() || '?';
}
function avatar(ent, size = 28, o = {}) {
  const shape = o.square ? ' av-sq' : '';
  const style = `width:${size}px;height:${size}px;`;
  if (ent && ent.avatar) return `<span class="av${shape} ${o.cls || ''}" style="${style}"><img src="${esc(ent.avatar)}" alt=""></span>`;
  const bg = (ent && /^#[0-9a-f]{3,8}$/i.test(ent.color || '') && ent.color) || '#8e8e93';
  return `<span class="av${shape} ${o.cls || ''}" style="${style}background:${bg};font-size:${Math.round(size * (o.max === 1 ? 0.46 : 0.38))}px">${esc(initials(ent && ent.name, o.max || 2))}</span>`;
}
const STATUSES = [
  { id: 'todo', label: 'Not started' },
  { id: 'progress', label: 'In progress' },
  { id: 'review', label: 'In review' },
  { id: 'approved', label: 'Approved' },
  { id: 'sent', label: 'Sent' },
];
const PRIORITIES = [
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];
const statusLabel = (id) => (STATUSES.find((s) => s.id === id) || STATUSES[0]).label;
const priorityLabel = (id) => (PRIORITIES.find((s) => s.id === id) || PRIORITIES[1]).label;
const pill = (id) => `<span class="pill st-${esc(id)}">${esc(statusLabel(id))}</span>`;
/** Status as plain coloured text (no dot), for small meta lines. */
const stText = (id) => `<span class="st-t st-${esc(id)}">${esc(statusLabel(id))}</span>`;
const prio = (id) => `<span class="prio pr-${esc(id)}"><i></i>${esc(priorityLabel(id))}</span>`;

/* ---------- Popovers ---------- */
const Pop = {
  stack: [],
  lastOutsideClose: 0,
  layer() { return document.getElementById('layer-popover'); },
  rectOf(a) {
    if (typeof a === 'function') a = a();
    if (!a) return null;
    if (a.getBoundingClientRect) return a.isConnected ? a.getBoundingClientRect() : null;
    return a;
  },
  anchorEl(p) { const a = typeof p.anchor === 'function' ? p.anchor() : p.anchor; return a && a.nodeType ? a : null; },
  find(anchor) { return this.stack.find((p) => p.anchor === anchor); },
  toggle(anchor, content, o) {
    const ex = this.find(anchor);
    if (ex) { ex.close('toggle'); return null; }
    return this.open(anchor, typeof content === 'function' ? content() : content, o);
  },
  open(anchor, content, o = {}) {
    const p = { anchor, o, el: document.createElement('div') };
    p.el.className = `pop ${o.className || ''}`;
    if (typeof content === 'string') p.el.innerHTML = content; else p.el.append(content);
    this.layer().append(p.el);
    p.close = (reason) => this.close(p, reason);
    p.reposition = () => this.position(p);
    this.stack.push(p);
    this.position(p);
    const a = this.anchorEl(p);
    if (a && a.setAttribute) a.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => p.el.classList.add('in'));
    return p;
  },
  position(p) {
    const r = this.rectOf(p.anchor);
    if (!r) { p.el.style.visibility = 'hidden'; return; }
    p.el.style.visibility = '';
    const W = window.innerWidth, H = window.innerHeight, m = 8, g = p.o.offset ?? 6;
    const pw = p.el.offsetWidth, ph = p.el.offsetHeight;
    const [side0, align = 'start'] = (p.o.placement || 'bottom-start').split('-');
    const calc = (side) => {
      let x, y;
      if (side === 'bottom' || side === 'top') {
        y = side === 'bottom' ? r.bottom + g : r.top - g - ph;
        x = align === 'end' ? r.right - pw : align === 'center' ? r.left + r.width / 2 - pw / 2 : r.left;
      } else {
        x = side === 'right' ? r.right + g : r.left - g - pw;
        y = align === 'end' ? r.bottom - ph : align === 'center' ? r.top + r.height / 2 - ph / 2 : r.top;
      }
      return { x, y };
    };
    const over = (side, { x, y }) => (side === 'bottom' && y + ph > H - m) || (side === 'top' && y < m) || (side === 'right' && x + pw > W - m) || (side === 'left' && x < m);
    const flip = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' };
    let side = side0;
    let pos = calc(side);
    if (over(side, pos)) { const alt = calc(flip[side]); if (!over(flip[side], alt)) { side = flip[side]; pos = alt; } }
    const x = clamp(pos.x, m, Math.max(m, W - pw - m));
    const y = clamp(pos.y, m, Math.max(m, H - ph - m));
    p.el.style.left = `${Math.round(x)}px`;
    p.el.style.top = `${Math.round(y)}px`;
    const ox = clamp(r.left + r.width / 2 - x, 0, pw), oy = clamp(r.top + r.height / 2 - y, 0, ph);
    p.el.style.transformOrigin = `${Math.round(ox)}px ${Math.round(oy)}px`;
  },
  close(p, reason) {
    const i = this.stack.indexOf(p);
    if (i < 0) return;
    this.stack.splice(i).reverse().forEach((q) => {
      q.el.classList.remove('in');
      q.el.classList.add('out');
      const a = this.anchorEl(q);
      if (a && a.setAttribute) a.setAttribute('aria-expanded', 'false');
      setTimeout(() => q.el.remove(), 180);
      if (q.o.onClose) q.o.onClose(reason);
    });
  },
  closeAll() { if (this.stack.length) this.close(this.stack[0], 'all'); },
  repositionAll() { this.stack.forEach((p) => this.position(p)); },
};
document.addEventListener('pointerdown', (e) => {
  // The @mention list floats outside its popover; picking a name there isn't an outside click.
  if (e.target.closest && e.target.closest('.mn')) return;
  for (let i = Pop.stack.length - 1; i >= 0; i--) {
    const p = Pop.stack[i];
    const a = Pop.anchorEl(p);
    if (p.el.contains(e.target) || (a && a.contains(e.target))) break;
    if (p.o.keepOnOutside && p.o.keepOnOutside(e)) break;
    Pop.lastOutsideClose = performance.now();
    Pop.close(p, 'outside');
  }
}, true);
let _popRaf = 0;
const _schedulePopReposition = () => { if (_popRaf) return; _popRaf = requestAnimationFrame(() => { _popRaf = 0; Pop.repositionAll(); }); };
window.addEventListener('scroll', _schedulePopReposition, true);
window.addEventListener('resize', _schedulePopReposition);

/* ---------- Menus ---------- */
const Menu = {
  open(anchor, items, o = {}) {
    const el = h(`<div class="menu" role="menu">${items.map((it, i) => {
      if (it.sep) return '<div class="menu-sep" role="separator"></div>';
      if (it.header) return `<div class="menu-h">${esc(it.header)}</div>`;
      const inner = it.html || `${it.icon ? icon(it.icon, 16) : ''}<span class="menu-label">${esc(it.label)}</span>`;
      return `<button type="button" class="menu-item${it.danger ? ' danger' : ''}${it.checked ? ' checked' : ''}" data-i="${i}" role="menuitem">${inner}${it.hint ? `<span class="menu-hint">${esc(it.hint)}</span>` : ''}${it.checked ? `<span class="menu-check">${icon('check', 15)}</span>` : ''}</button>`;
    }).join('')}</div>`);
    const p = (o.toggle === false ? Pop.open : Pop.toggle).call(Pop, anchor, el, { placement: o.placement || 'bottom-start', className: `pop-menu ${o.className || ''}`, onClose: o.onClose });
    if (!p) return null;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.menu-item');
      if (!b) return;
      const it = items[+b.dataset.i];
      p.close('select');
      if (it.onSelect) it.onSelect();
    });
    el.addEventListener('keydown', (e) => {
      const btns = $$('.menu-item', el);
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
    });
    if (o.focus !== false && document.activeElement && document.activeElement.matches && document.activeElement.matches(':focus-visible')) {
      requestAnimationFrame(() => { const f = el.querySelector('.menu-item'); if (f) f.focus(); });
    }
    return p;
  },
};

/* ---------- Date picker popover ---------- */
const DatePop = {
  open(anchor, value, onSelect, o = {}) {
    if (Pop.find(anchor)) { Pop.find(anchor).close('toggle'); return null; }
    let view = (value || Dates.today()).slice(0, 7);
    const el = h('<div class="dp" role="dialog" aria-label="Choose date"></div>');
    const marked = o.marked || new Map();
    const draw = () => {
      const t = Dates.monthTitle(view), today = Dates.today();
      el.innerHTML = `
        <div class="dp-head"><span class="dp-title">${t.month} <span>${t.year}</span></span>
          <div class="dp-nav"><button type="button" class="icon-btn sm" data-nav="-1" aria-label="Previous month">${icon('chevronLeft', 16)}</button><button type="button" class="icon-btn sm" data-nav="1" aria-label="Next month">${icon('chevronRight', 16)}</button></div></div>
        <div class="dp-dow">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
        <div class="dp-grid">${Dates.monthGrid(view).map((d) => `<button type="button" class="dp-day${d.inMonth ? '' : ' out'}${d.key === today ? ' today' : ''}${d.key === value ? ' sel' : ''}" data-d="${d.key}" ${marked.has(d.key) ? `title="${esc(marked.get(d.key))}"` : ''}>${d.day}${marked.has(d.key) ? '<i></i>' : ''}</button>`).join('')}</div>
        <div class="dp-foot"><button type="button" class="btn btn-ghost sm" data-today>Today</button>${o.footer || ''}</div>`;
    };
    draw();
    const p = Pop.open(anchor, el, { placement: o.placement || 'bottom-start', className: 'pop-dp' });
    el.addEventListener('click', (e) => {
      const n = e.target.closest('[data-nav]');
      if (n) { view = Dates.addMonths(view, +n.dataset.nav); draw(); p.reposition(); return; }
      if (e.target.closest('[data-today]')) { p.close('select'); onSelect(Dates.today()); return; }
      const d = e.target.closest('[data-d]');
      if (d) { p.close('select'); onSelect(d.dataset.d); }
    });
    return p;
  },
};

/* ---------- Modals ---------- */
const Modal = {
  stack: [],
  open({ content, className = '', onClose, label = 'Dialog', scrim = true }) {
    const wrap = h(`<div class="modal-wrap ${className}-wrap"><div class="modal-scrim${scrim ? '' : ' clear'}"></div><div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1"></div></div>`);
    const box = wrap.querySelector('.modal');
    if (typeof content === 'string') box.innerHTML = content; else box.append(content);
    document.getElementById('layer-modal').append(wrap);
    const prevFocus = document.activeElement;
    const m = { wrap, el: box, closed: false };
    m.close = (reason) => {
      if (m.closed) return;
      m.closed = true;
      Pop.closeAll();
      wrap.classList.remove('in');
      wrap.classList.add('out');
      this.stack.splice(this.stack.indexOf(m), 1);
      setTimeout(() => wrap.remove(), 260);
      if (onClose) onClose(reason);
      if (prevFocus && prevFocus.focus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
    };
    wrap.querySelector('.modal-scrim').addEventListener('click', () => m.close('scrim'));
    this.stack.push(m);
    requestAnimationFrame(() => { wrap.classList.add('in'); if (!box.contains(document.activeElement)) box.focus({ preventScroll: true }); });
    return m;
  },
  top() { return this.stack[this.stack.length - 1]; },
};

function confirmDialog({ title, message, confirmLabel = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    let done = false;
    const content = h(`<div class="alert-body">
      <h2 class="alert-title">${esc(title)}</h2>
      ${message ? `<p class="alert-msg">${esc(message)}</p>` : ''}
      <div class="alert-actions"><button type="button" class="btn btn-secondary" data-no>Cancel</button><button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirmLabel)}</button></div>
    </div>`);
    const m = Modal.open({ content, className: 'alert', label: title, onClose: () => { if (!done) resolve(false); } });
    content.querySelector('[data-no]').onclick = () => m.close();
    content.querySelector('[data-yes]').onclick = () => { done = true; resolve(true); m.close(); };
    requestAnimationFrame(() => content.querySelector('[data-yes]').focus());
  });
}

/* ---------- Toasts ---------- */
/** Team roles in words. Clients view, comment and download only. */
function roleLabel(r) { return r === 'admin' ? 'Admin' : r === 'client' ? 'Client' : 'Member'; }

function toast(msg, o = {}) {
  const layer = document.getElementById('layer-toast');
  const t = h(`<div class="toast" role="status">${o.icon ? icon(o.icon, 16) : ''}<span>${esc(msg)}</span>${o.action ? `<button type="button">${esc(o.action.label)}</button>` : ''}</div>`);
  layer.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  let timer;
  const close = () => { clearTimeout(timer); t.classList.remove('in'); t.classList.add('out'); setTimeout(() => t.remove(), 260); };
  if (o.action) t.querySelector('button').onclick = () => { o.action.fn(); close(); };
  timer = setTimeout(close, o.duration || (o.action ? 5200 : 2800));
  while (layer.children.length > 3) layer.firstElementChild.remove();
  return close;
}

/* ---------- Global key routing ---------- */
const Keys = {
  handlers: new Set(),
  add(fn) { this.handlers.add(fn); return () => this.handlers.delete(fn); },
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (Pop.stack.length) { e.preventDefault(); Pop.close(Pop.stack[Pop.stack.length - 1], 'escape'); return; }
    if (Modal.stack.length) { e.preventDefault(); Modal.top().close('escape'); return; }
  }
  if (Modal.stack.length && e.key !== 'Escape') return;
  for (const fn of Keys.handlers) { if (fn(e) === true) break; }
});

/* ---------- Pointer-down press feedback ---------- */
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.btn, .icon-btn, .seg-item');
  if (b) b.classList.add('pressed');
}, true);
['pointerup', 'pointercancel', 'dragstart'].forEach((t) => document.addEventListener(t, () => $$('.pressed').forEach((n) => n.classList.remove('pressed')), true));

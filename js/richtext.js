'use strict';
/* ==========================================================================
   Rich text for the email Body, Notion style:
   select text for the formatting bar, type / for blocks, Markdown shortcuts
   (# ## ### - 1. > ---), tables, dividers, and pasted or dropped images.
   Saved as cleaned HTML (campaign.bodyHtml) plus plain text (campaign.body).
   Images are stored as files and referenced by id: <img data-aid="a_…">.
   ========================================================================== */

const RichText = (() => {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'HEAD', 'TITLE', 'META', 'LINK', 'NOSCRIPT', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'FORM', 'VIDEO', 'AUDIO', 'CANVAS']);
  const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'UL', 'OL', 'BLOCKQUOTE', 'HR', 'TABLE', 'FIGURE']);
  const HOLDS_BLOCKS = new Set(['', 'LI', 'TD', 'TH', 'BLOCKQUOTE']); // '' = the top level
  const NO_TEXT = new Set(['UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'TR']);
  const AID = /^a_[a-z0-9]+$/i;

  /* ---------- Cleaning: only the tags and attributes the editor makes ---------- */
  function clean(html) {
    if (!html) return '';
    const src = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
    const out = document.createElement('div');
    walk(src, out);
    // Drop empty paragraphs at the end.
    while (out.lastElementChild && out.lastElementChild.tagName === 'P' && !out.lastElementChild.textContent.trim() && !out.lastElementChild.querySelector('img')) out.lastElementChild.remove();
    return isBlank(out) ? '' : out.innerHTML;
  }
  const isBlank = (el) => !el.textContent.trim() && !el.querySelector('img, hr, table');

  /** The safe copy of one element: an element, undefined to unwrap it, or null to drop it. */
  function make(n, to) {
    const t = n.tagName;
    const st = n.getAttribute('style') || '';
    const canBlock = HOLDS_BLOCKS.has(to.parentNode ? to.tagName : ''); // the output root has no parent
    const block = (tag) => (canBlock ? document.createElement(tag) : undefined);
    switch (t) {
      case 'P': case 'DIV': case 'SECTION': case 'ARTICLE': case 'HEADER': case 'FOOTER': case 'MAIN': {
        const p = block('p');
        if (p && t === 'P' && n.classList.contains('sm')) p.className = 'sm';
        if (p && t === 'DIV' && n.querySelector('p, div, h1, h2, h3, h4, ul, ol, table, blockquote, figure, hr')) return undefined; // a wrapper
        return p;
      }
      case 'H1': case 'H2': case 'H3': return block(t.toLowerCase());
      case 'H4': case 'H5': case 'H6': return block('h3');
      case 'UL': case 'OL': case 'BLOCKQUOTE': case 'TABLE': return block(t.toLowerCase());
      case 'HR': return canBlock ? document.createElement('hr') : null;
      case 'LI': return /^(UL|OL)$/.test(to.tagName) ? document.createElement('li') : undefined;
      case 'THEAD': case 'TBODY': return to.tagName === 'TABLE' ? document.createElement(t.toLowerCase()) : undefined;
      case 'TFOOT': return to.tagName === 'TABLE' ? document.createElement('tbody') : undefined;
      case 'TR': return /^(TABLE|THEAD|TBODY)$/.test(to.tagName) ? document.createElement('tr') : undefined;
      case 'TD': case 'TH': return to.tagName === 'TR' ? document.createElement(t.toLowerCase()) : undefined;
      case 'FIGURE': {
        const img = n.querySelector('img[data-aid]');
        if (!img || !AID.test(img.getAttribute('data-aid'))) return null;
        const f = block('figure');
        if (!f) return null;
        const i = document.createElement('img');
        i.setAttribute('data-aid', img.getAttribute('data-aid'));
        f.append(i);
        return Object.assign(f, { _done: true });
      }
      case 'IMG': {
        const id = n.getAttribute('data-aid');
        if (!id || !AID.test(id)) return null;
        const i = document.createElement('img');
        i.setAttribute('data-aid', id);
        return i;
      }
      case 'BR': return document.createElement('br');
      case 'A': {
        const href = (n.getAttribute('href') || '').trim();
        if (!/^(https?:|mailto:)/i.test(href)) return undefined;
        const a = document.createElement('a');
        a.setAttribute('href', href);
        return a;
      }
      case 'B': case 'STRONG': return /font-weight:\s*(normal|[1-4]00)/i.test(st) ? undefined : document.createElement('strong');
      case 'I': case 'EM': return document.createElement('em');
      case 'U': return document.createElement('u');
      case 'S': case 'STRIKE': case 'DEL': return document.createElement('s');
      case 'SPAN': {
        // Formatting pasted from Google Docs or Word arrives as styled spans.
        if (/font-weight:\s*(bold|[6-9]00)/i.test(st)) return document.createElement('strong');
        if (/font-style:\s*italic/i.test(st)) return document.createElement('em');
        if (/text-decoration[^;]*underline/i.test(st)) return document.createElement('u');
        if (/text-decoration[^;]*line-through/i.test(st)) return document.createElement('s');
        return undefined;
      }
      default: return undefined;
    }
  }
  /** Copies safe nodes from one tree to another. Figures hold exactly the image made for them. */
  function walk(from, to) {
    for (const n of Array.from(from.childNodes)) {
      if (n.nodeType === 3) { if (NO_TEXT.has(to.tagName) && !n.nodeValue.trim()) continue; to.append(n.nodeValue); continue; }
      if (n.nodeType !== 1 || SKIP.has(n.tagName) || n.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue; // SVG and MathML go whole
      const el = make(n, to);
      if (el === null) continue; // dropped with its contents
      if (el === undefined) { walk(n, to); continue; } // unwrapped: keep the contents
      to.append(el);
      if (el._done || el.tagName === 'IMG' || el.tagName === 'HR' || el.tagName === 'BR') continue;
      walk(n, el);
    }
  }

  /** Plain text of rich HTML, for search and older views. */
  function toText(html) {
    if (!html) return '';
    const d = new DOMParser().parseFromString(`<body>${clean(html)}</body>`, 'text/html').body;
    const parts = [];
    const visit = (el) => {
      for (const n of el.childNodes) {
        if (n.nodeType === 3) { parts.push(n.nodeValue); continue; }
        if (n.nodeType !== 1) continue;
        const t = n.tagName;
        if (t === 'BR') { parts.push('\n'); continue; }
        if (t === 'HR') { parts.push('\n\n'); continue; }
        if (t === 'LI') parts.push(n.parentNode.tagName === 'OL' ? `${Array.from(n.parentNode.children).indexOf(n) + 1}. ` : '• ');
        visit(n);
        if (t === 'TD' || t === 'TH') parts.push(n.nextElementSibling ? ' · ' : '');
        if (/^(P|H1|H2|H3|BLOCKQUOTE|TR|FIGURE)$/.test(t)) parts.push('\n\n');
        if (t === 'LI') parts.push('\n');
        if (/^(UL|OL|TABLE)$/.test(t)) parts.push('\n');
      }
    };
    visit(d);
    return parts.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  /** Old plain-text body as paragraphs. */
  function fromText(t) {
    return String(t || '').split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  }
  const ids = (html) => Array.from(String(html || '').matchAll(/data-aid="(a_[a-z0-9]+)"/gi), (m) => m[1]);

  /** HTML for showing: cleaned, images pointed at their files. */
  function render(html, urlOf, o = {}) {
    const t = document.createElement('template');
    t.innerHTML = clean(html);
    t.content.querySelectorAll('img[data-aid]').forEach((img) => {
      const u = urlOf ? urlOf(img.getAttribute('data-aid')) : '';
      if (!u) { (img.closest('figure') || img).remove(); return; }
      img.setAttribute('src', u);
      img.setAttribute('alt', '');
      img.setAttribute('loading', 'lazy');
    });
    t.content.querySelectorAll('a').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
    if (o.email) {
      // Blank lines and empty table rows are left over from editing; the email doesn't need them.
      t.content.querySelectorAll('tr').forEach((tr) => { if (!tr.textContent.trim() && !tr.querySelector('img')) tr.remove(); });
      t.content.querySelectorAll('table').forEach((tb) => { if (!tb.rows.length) tb.remove(); });
      t.content.querySelectorAll('p, h1, h2, h3, li, blockquote').forEach((n) => { if (!n.textContent.trim() && !n.querySelector('img')) n.remove(); });
      t.content.querySelectorAll('ul, ol').forEach((n) => { if (!n.children.length) n.remove(); });
    }
    const d = document.createElement('div');
    d.append(t.content);
    return d.innerHTML;
  }

  /* ---------- Editor ---------- */
  const SVG = (d, s = 16) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const LINK = SVG('<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>', 15);
  const KINDS = [
    { id: 'p', label: 'Text', sub: 'Plain paragraph', glyph: 'T' },
    { id: 'h1', label: 'Heading 1', sub: 'Big section heading', glyph: 'H1' },
    { id: 'h2', label: 'Heading 2', sub: 'Medium heading', glyph: 'H2' },
    { id: 'h3', label: 'Heading 3', sub: 'Small heading', glyph: 'H3' },
    { id: 'sm', label: 'Small text', sub: 'Fine print, notes', glyph: 'Aa', small: true },
    { id: 'ul', label: 'Bulleted list', sub: 'A simple list', glyph: '•', big: true },
    { id: 'ol', label: 'Numbered list', sub: 'A list with numbers', glyph: '1.' },
    { id: 'blockquote', label: 'Quote', sub: 'Pull out a line', glyph: '“' },
  ];
  const INSERTS = [
    { id: 'hr', label: 'Divider', sub: 'A line between sections', glyph: '—' },
    { id: 'table', label: 'Table', sub: '3 × 3, add rows as you go', icon: 'table' },
    { id: 'image', label: 'Image', sub: 'Upload, or paste one in', icon: 'photos' },
  ];
  const glyph = (k) => (k.icon ? icon(k.icon, 16) : `<span class="${k.small ? 'sm' : k.big ? 'big' : ''}">${esc(k.glyph)}</span>`);

  function mount(host, o = {}) {
    const urlOf = o.urlOf || ((id) => Files.url(id));
    const ed = document.createElement('div');
    ed.className = 'rt';
    ed.setAttribute('role', 'textbox');
    ed.setAttribute('aria-multiline', 'true');
    ed.setAttribute('aria-label', o.label || 'Body');
    ed.dataset.placeholder = o.placeholder || '';
    ed.contentEditable = o.editable ? 'true' : 'false';
    const frame = document.createElement('div');
    frame.className = 'rt-frame';
    frame.append(ed);
    host.append(frame);

    const decorate = (fig) => {
      fig.contentEditable = 'false';
      if (o.editable && !fig.querySelector('.rt-img-x')) fig.append(h(`<button type="button" class="rt-img-x" aria-label="Remove image" title="Remove image">${icon('x', 14)}</button>`));
    };
    const load = (html) => {
      ed.innerHTML = render(html, urlOf);
      ed.querySelectorAll('img').forEach((img) => { if (!img.closest('figure')) { const f = document.createElement('figure'); img.replaceWith(f); f.append(img); } });
      // render() sets src; keep the id for saving.
      ed.querySelectorAll('figure').forEach(decorate);
      empty();
    };
    const empty = () => ed.classList.toggle('empty', isBlank(ed));
    const value = () => clean(ed.innerHTML);
    let last = null;
    const emit = () => { empty(); const v = value(); if (v === last) return; last = v; if (o.onChange) o.onChange(v, toText(v)); };
    const save = debounce(emit, 250);
    load(o.html || '');
    last = value();
    if (!o.editable) return { el: ed, set: load };

    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }

    /* ----- Selection helpers ----- */
    const sel = () => window.getSelection();
    const inside = (n) => !!n && (n === ed || ed.contains(n));
    const range = () => { const s = sel(); return s.rangeCount && inside(s.anchorNode) ? s.getRangeAt(0) : null; };
    let kept = null;
    const keep = () => { const r = range(); if (r) kept = r.cloneRange(); };
    const restore = () => { if (!kept) return; ed.focus({ preventScroll: true }); const s = sel(); s.removeAllRanges(); s.addRange(kept); };
    const caretTo = (node, end) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      r.collapse(!end);
      const s = sel(); s.removeAllRanges(); s.addRange(r);
    };
    const topBlock = (n) => { while (n && n.parentNode !== ed) n = n.parentNode; return n && n !== ed ? n : null; };
    const blockOf = (n) => {
      while (n && n !== ed) { if (n.nodeType === 1 && /^(P|H1|H2|H3|LI|BLOCKQUOTE|TD|TH|DIV)$/.test(n.tagName)) return n; n = n.parentNode; }
      return null;
    };
    const ensureStart = () => { if (!ed.firstChild || isBlank(ed) && !ed.querySelector('p, h1, h2, h3, li, blockquote')) { ed.innerHTML = '<p><br></p>'; caretTo(ed.firstChild); } };
    const newP = () => { const p = document.createElement('p'); p.append(document.createElement('br')); return p; };

    /* ----- Commands ----- */
    const exec = (cmd, val) => document.execCommand(cmd, false, val);
    /** Caret position as a count of characters into el, and back. */
    const offsetIn = (el, r) => { const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); return pre.toString().length; };
    function caretAt(el, n) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let t;
      while ((t = w.nextNode())) {
        if (n <= t.nodeValue.length) { const r = document.createRange(); r.setStart(t, n); r.collapse(true); const s = sel(); s.removeAllRanges(); s.addRange(r); return; }
        n -= t.nodeValue.length;
      }
      caretTo(el, true);
    }
    const moveKids = (from, to) => {
      // A list item holding one paragraph: take the paragraph's contents.
      const only = from.children.length === 1 && from.childNodes.length === 1 && /^(P|DIV)$/.test(from.firstElementChild.tagName) ? from.firstElementChild : from;
      while (only.firstChild) to.append(only.firstChild);
      if (!to.textContent && !to.querySelector('br, img')) to.append(document.createElement('br'));
    };
    /** Turn the caret's block into another kind: p, sm, h1–h3, blockquote, ul, ol. */
    function setKind(id) {
      const r = range();
      if (!r) return;
      const b = blockOf(r.startContainer);
      if (!b || /^(TD|TH)$/.test(b.tagName)) return;
      const at = offsetIn(b, r);
      const li = b.tagName === 'LI' ? b : null;
      let el;
      if (id === 'ul' || id === 'ol') {
        const tag = id.toUpperCase();
        if (li) {
          const list = li.parentNode;
          if (list.tagName === tag) return;
          const n = document.createElement(id);
          while (list.firstChild) n.append(list.firstChild);
          list.replaceWith(n);
          el = li;
        } else {
          el = document.createElement('li');
          moveKids(b, el);
          const n = document.createElement(id);
          n.append(el);
          b.replaceWith(n);
          // Join a list right before or after, as Notion does.
          const prev = n.previousElementSibling, next = n.nextElementSibling;
          if (prev && prev.tagName === tag) { prev.append(el); n.remove(); }
          const host = el.parentNode;
          if (next && next.tagName === tag) { while (next.firstChild) host.append(next.firstChild); next.remove(); }
        }
      } else {
        el = document.createElement(id === 'sm' ? 'p' : id);
        if (id === 'sm') el.className = 'sm';
        moveKids(li || b, el);
        if (li) {
          const list = li.parentNode;
          const tail = document.createElement(list.tagName.toLowerCase());
          while (li.nextSibling) tail.append(li.nextSibling);
          li.remove();
          list.after(el);
          if (tail.firstChild) el.after(tail);
          if (!list.children.length) list.remove();
        } else {
          b.replaceWith(el);
        }
      }
      caretAt(el, at);
      save();
    }
    /** Put block nodes after the caret's block (or in place of it, when it's empty). */
    function insertBlocks(nodes) {
      ensureStart();
      const r = range();
      let at = r ? topBlock(r.startContainer) : ed.lastChild;
      if (!at) at = ed.lastChild;
      const blank = at && at.tagName === 'P' && !at.textContent.trim() && !at.querySelector('img');
      let after = at;
      nodes.forEach((n) => { if (after) after.after(n); else ed.append(n); after = n; });
      if (blank) at.remove();
      let next = after.nextElementSibling;
      if (!next || next.tagName !== 'P') { next = newP(); after.after(next); }
      return next;
    }
    function divider() { const p = insertBlocks([document.createElement('hr')]); caretTo(p); save(); }
    function table() {
      const t = h(`<table><thead><tr>${'<th><br></th>'.repeat(3)}</tr></thead><tbody>${`<tr>${'<td><br></td>'.repeat(3)}</tr>`.repeat(2)}</tbody></table>`);
      insertBlocks([t]);
      caretTo(t.querySelector('th'));
      save();
      tableBar();
    }
    async function images(files) {
      const list = Array.from(files || []).filter((f) => /^image\//.test(f.type));
      if (!list.length || !o.upload) return;
      keep();
      const added = await o.upload(list);
      if (!added || !added.length) return;
      restore();
      const figs = added.map((a) => { const f = document.createElement('figure'); const i = document.createElement('img'); i.setAttribute('data-aid', a.id); i.src = urlOf(a.id); i.alt = ''; f.append(i); decorate(f); return f; });
      caretTo(insertBlocks(figs));
      save();
    }
    function pickImages() {
      keep();
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = true;
      input.onchange = () => images(input.files);
      input.click();
    }
    function link() {
      keep();
      const r = range();
      const a = r && r.startContainer.parentElement && r.startContainer.parentElement.closest('a');
      const cur = a ? a.getAttribute('href') : '';
      const v = window.prompt('Link address', cur || 'https://');
      restore();
      if (v === null) return;
      const url = v.trim();
      if (!url || url === 'https://') { exec('unlink'); save(); return; }
      exec('createLink', /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`);
      save();
    }
    const run = (id) => {
      if (id === 'hr') divider();
      else if (id === 'table') table();
      else if (id === 'image') pickImages();
      else setKind(id);
    };

    /* ----- Formatting bar (shows when text is selected) ----- */
    const bar = h(`<div class="rt-bar" role="toolbar" aria-label="Text formatting" hidden>
      <button type="button" class="rt-btn rt-kind" data-b="kind" aria-haspopup="menu" title="Turn into"><span>Text</span>${icon('chevronDown', 12)}</button>
      <span class="rt-sep"></span>
      <button type="button" class="rt-btn" data-b="bold" aria-label="Bold" title="Bold  ⌘B"><b>B</b></button>
      <button type="button" class="rt-btn" data-b="italic" aria-label="Italic" title="Italic  ⌘I"><i>i</i></button>
      <button type="button" class="rt-btn" data-b="underline" aria-label="Underline" title="Underline  ⌘U"><u>U</u></button>
      <button type="button" class="rt-btn" data-b="strikeThrough" aria-label="Strikethrough" title="Strikethrough"><s>S</s></button>
      <span class="rt-sep"></span>
      <button type="button" class="rt-btn" data-b="link" aria-label="Link" title="Link">${LINK}</button>
      <div class="rt-kinds" role="menu" hidden>${KINDS.map((k) => `<button type="button" role="menuitem" class="rt-mi" data-kind="${k.id}"><span class="rt-g">${glyph(k)}</span><span class="rt-mi-l">${esc(k.label)}</span>${icon('check', 14)}</button>`).join('')}</div>
    </div>`);
    document.body.append(bar);
    const kindNow = () => {
      const r = range();
      const b = r && blockOf(r.startContainer);
      if (!b) return 'p';
      const list = b.closest('ul, ol');
      if (list && inside(list)) return list.tagName.toLowerCase();
      if (b.tagName === 'P' && b.classList.contains('sm')) return 'sm';
      return /^(H1|H2|H3|BLOCKQUOTE)$/.test(b.tagName) ? b.tagName.toLowerCase() : 'p';
    };
    const place = (pop, rect, gap = 8) => {
      pop.hidden = false;
      const w = pop.offsetWidth, ht = pop.offsetHeight;
      let top = rect.top - ht - gap;
      if (top < 8) top = rect.bottom + gap;
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left + rect.width / 2 - w / 2));
      pop.style.top = `${Math.round(top)}px`;
      pop.style.left = `${Math.round(left)}px`;
    };
    function showBar() {
      const r = range();
      if (!r || r.collapsed || !r.toString().trim() || slashOpen()) { bar.hidden = true; bar.querySelector('.rt-kinds').hidden = true; return; }
      const k = KINDS.find((x) => x.id === kindNow()) || KINDS[0];
      bar.querySelector('.rt-kind span').textContent = k.label;
      ['bold', 'italic', 'underline', 'strikeThrough'].forEach((c) => { let on = false; try { on = document.queryCommandState(c); } catch (e) { /* ignore */ } bar.querySelector(`[data-b="${c}"]`).classList.toggle('on', on); });
      const box = r.getBoundingClientRect();
      if (!box.width && !box.height) { bar.hidden = true; return; }
      if (bar.hidden) bar.querySelector('.rt-kinds').hidden = true;
      place(bar, box);
    }
    bar.addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selected
    bar.addEventListener('click', (e) => {
      const kd = e.target.closest('[data-kind]');
      if (kd) { setKind(kd.dataset.kind); bar.querySelector('.rt-kinds').hidden = true; showBar(); return; }
      const b = e.target.closest('[data-b]');
      if (!b) return;
      const c = b.dataset.b;
      if (c === 'kind') {
        const m = bar.querySelector('.rt-kinds');
        m.hidden = !m.hidden;
        m.classList.remove('up');
        if (!m.hidden && m.getBoundingClientRect().bottom > window.innerHeight - 8) m.classList.add('up');
        const now = kindNow();
        m.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('on', x.dataset.kind === now));
        return;
      }
      if (c === 'link') { link(); return; }
      exec(c);
      save();
      showBar();
    });

    /* ----- Slash menu ----- */
    const ALL = [...KINDS, ...INSERTS];
    const menu = h(`<div class="rt-slash" role="listbox" aria-label="Blocks" hidden></div>`);
    document.body.append(menu);
    let slash = null; // { node, offset, q, i }
    const slashOpen = () => !!slash;
    const matches = () => {
      const q = slash.q.toLowerCase();
      return ALL.filter((k) => !q || k.label.toLowerCase().includes(q) || k.id.startsWith(q) || (k.id === 'hr' && 'line separator break'.includes(q)) || (k.id === 'image' && 'photo picture gif'.includes(q)));
    };
    function drawSlash() {
      const list = matches();
      if (!list.length) { closeSlash(); return; }
      slash.i = Math.min(slash.i, list.length - 1);
      menu.innerHTML = `<div class="rt-slash-h">${slash.q ? 'Results' : 'Basic blocks'}</div>${list.map((k, i) => `<button type="button" role="option" class="rt-opt${i === slash.i ? ' on' : ''}" data-opt="${k.id}" aria-selected="${i === slash.i}"><span class="rt-g">${glyph(k)}</span><span class="rt-opt-t"><span class="rt-opt-l">${esc(k.label)}</span><span class="rt-opt-s">${esc(k.sub)}</span></span></button>`).join('')}`;
      const r = range();
      const box = r ? caretRect(r) : ed.getBoundingClientRect();
      menu.hidden = false;
      const ht = menu.offsetHeight;
      let top = box.bottom + 6;
      if (top + ht > window.innerHeight - 8) top = Math.max(8, box.top - ht - 6);
      menu.style.top = `${Math.round(top)}px`;
      menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, box.left)))}px`;
      const on = menu.querySelector('.rt-opt.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
    }
    const caretRect = (r) => {
      const c = r.cloneRange();
      c.collapse(true);
      const rects = c.getClientRects();
      if (rects.length) return rects[0];
      const b = blockOf(r.startContainer);
      return (b || ed).getBoundingClientRect();
    };
    function closeSlash() { slash = null; menu.hidden = true; }
    function pickSlash(id) {
      // Remove the "/query" typed so far, then run the block.
      const r = range();
      if (slash && r && slash.node.isConnected) {
        const del = document.createRange();
        del.setStart(slash.node, slash.offset);
        del.setEnd(r.startContainer, r.startOffset);
        del.deleteContents();
        const b = blockOf(r.startContainer);
        if (b && !b.textContent && !b.querySelector('br')) b.append(document.createElement('br'));
      }
      closeSlash();
      run(id);
    }
    menu.addEventListener('mousedown', (e) => e.preventDefault());
    menu.addEventListener('click', (e) => { const b = e.target.closest('[data-opt]'); if (b) pickSlash(b.dataset.opt); });
    menu.addEventListener('mousemove', (e) => { const b = e.target.closest('[data-opt]'); if (!b || !slash) return; const i = Array.from(menu.querySelectorAll('[data-opt]')).indexOf(b); if (i !== slash.i) { slash.i = i; menu.querySelectorAll('.rt-opt').forEach((x, j) => x.classList.toggle('on', j === i)); } });

    /* ----- Table bar (shows while the caret is in a table) ----- */
    const tbar = h(`<div class="rt-tbar" role="toolbar" aria-label="Table" hidden>
      <button type="button" class="rt-btn" data-t="row">${icon('plus', 13)}Row</button>
      <button type="button" class="rt-btn" data-t="col">${icon('plus', 13)}Column</button>
      <span class="rt-sep"></span>
      <button type="button" class="rt-btn" data-t="delrow" title="Delete row">${icon('x', 12)}Row</button>
      <button type="button" class="rt-btn" data-t="delcol" title="Delete column">${icon('x', 12)}Column</button>
      <span class="rt-sep"></span>
      <button type="button" class="rt-btn" data-t="deltable" aria-label="Delete table" title="Delete table">${icon('trash', 14)}</button>
    </div>`);
    document.body.append(tbar);
    const cellNow = () => { const r = range(); const n = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement); const c = n && n.closest('td, th'); return c && inside(c) ? c : null; };
    function tableBar() {
      const c = cellNow();
      if (!c) { tbar.hidden = true; return; }
      const t = c.closest('table').getBoundingClientRect();
      tbar.hidden = false;
      let top = t.top - tbar.offsetHeight - 6;
      if (top < 8) top = t.bottom + 6;
      tbar.style.top = `${Math.round(top)}px`;
      tbar.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - tbar.offsetWidth - 8, t.left)))}px`;
    }
    const cellLike = (c, tag) => { const n = document.createElement(tag || c.tagName.toLowerCase()); n.append(document.createElement('br')); return n; };
    function tableOp(op) {
      const c = cellNow();
      if (!c) return;
      const tr = c.parentNode, t = c.closest('table'), idx = c.cellIndex;
      const rows = Array.from(t.rows);
      if (op === 'row') {
        const n = document.createElement('tr');
        Array.from(tr.cells).forEach(() => n.append(cellLike(c, 'td')));
        if (tr.parentNode.tagName === 'THEAD') { let body = t.tBodies[0]; if (!body) { body = document.createElement('tbody'); t.append(body); } body.prepend(n); } else tr.after(n);
        caretTo(n.cells[Math.min(idx, n.cells.length - 1)]);
      } else if (op === 'col') {
        rows.forEach((row) => { const ref = row.cells[idx]; const n = cellLike(ref || c, row.parentNode.tagName === 'THEAD' ? 'th' : 'td'); if (ref) ref.after(n); else row.append(n); });
        caretTo(tr.cells[idx + 1]);
      } else if (op === 'delrow') {
        if (rows.length <= 1) { tableOp('deltable'); return; }
        const next = rows[rows.indexOf(tr) + 1] || rows[rows.indexOf(tr) - 1];
        const sec = tr.parentNode;
        tr.remove();
        if (!sec.rows.length) sec.remove();
        caretTo(next.cells[Math.min(idx, next.cells.length - 1)]);
      } else if (op === 'delcol') {
        if (tr.cells.length <= 1) { tableOp('deltable'); return; }
        rows.forEach((row) => { if (row.cells[idx]) row.cells[idx].remove(); });
        caretTo(tr.cells[Math.max(0, idx - 1)], true);
      } else if (op === 'deltable') {
        const p = newP();
        t.replaceWith(p);
        caretTo(p);
        tbar.hidden = true;
      }
      save();
      requestAnimationFrame(tableBar);
    }
    tbar.addEventListener('mousedown', (e) => e.preventDefault());
    tbar.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) tableOp(b.dataset.t); });

    /* ----- Typing ----- */
    const textBefore = (r) => {
      const b = blockOf(r.startContainer);
      if (!b) return '';
      const pre = document.createRange();
      pre.selectNodeContents(b);
      pre.setEnd(r.startContainer, r.startOffset);
      return pre.toString();
    };
    const MD = { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'ul', '*': 'ul', '•': 'ul', '1.': 'ol', '>': 'blockquote' };
    ed.addEventListener('keydown', (e) => {
      if (slash) {
        const list = matches();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); slash.i = (slash.i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; drawSlash(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (list[slash.i]) pickSlash(list[slash.i].id); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSlash(); return; }
      }
      const r = range();
      if (!r) return;
      // Tab moves between table cells; Tab in the last cell adds a row.
      if (e.key === 'Tab') {
        const c = cellNow();
        if (!c) return;
        e.preventDefault();
        const cells = Array.from(c.closest('table').querySelectorAll('th, td'));
        const i = cells.indexOf(c) + (e.shiftKey ? -1 : 1);
        if (i >= cells.length) { tableOp('row'); const row = c.closest('table').rows; caretTo(row[row.length - 1].cells[0]); return; }
        if (i >= 0) caretTo(cells[i], true);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && r.collapsed) {
        const b = blockOf(r.startContainer);
        const special = b && (/^(H1|H2|H3|BLOCKQUOTE)$/.test(b.tagName) || (b.tagName === 'P' && b.classList.contains('sm')));
        if (special) {
          const after = document.createRange();
          after.selectNodeContents(b);
          after.setStart(r.startContainer, r.startOffset);
          if (!after.toString()) { e.preventDefault(); const p = newP(); b.after(p); caretTo(p); save(); return; }
        }
      }
      // Backspace at the start of a heading, quote or small text turns it back into text.
      if (e.key === 'Backspace' && r.collapsed && !textBefore(r)) {
        const b = blockOf(r.startContainer);
        if (b && (/^(H1|H2|H3|BLOCKQUOTE)$/.test(b.tagName) || (b.tagName === 'P' && b.classList.contains('sm')))) { e.preventDefault(); setKind('p'); return; }
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); link(); }
    });
    ed.addEventListener('input', (e) => {
      const r = range();
      // Markdown shortcuts at the start of a line: "# " heading, "- " list, "> " quote…
      if (r && r.collapsed && e.inputType === 'insertText' && /^[ \u00a0]$/.test(e.data || '')) {
        const b = blockOf(r.startContainer);
        const m = /^(#{1,3}|[-*•]|1\.|>)[ \u00a0]$/.exec(textBefore(r));
        const k = m && MD[m[1]];
        if (k && b && !b.closest('td, th') && !(k !== 'ul' && k !== 'ol' && b.closest('li'))) {
          const del = document.createRange();
          del.selectNodeContents(b);
          del.setEnd(r.startContainer, r.startOffset);
          del.deleteContents();
          if (!b.textContent) b.append(document.createElement('br'));
          caretTo(b);
          setKind(k);
          return;
        }
      }
      if (r && r.collapsed) {
        const pre = textBefore(r);
        if (slash) {
          const at = slash.node.isConnected && r.startContainer === slash.node ? slash.node.nodeValue.slice(slash.offset, r.startOffset) : null;
          if (at === null || !at.startsWith('/') || /\s{2}|^\/\s/.test(at) || at.length > 24) closeSlash();
          else { slash.q = at.slice(1); slash.i = 0; drawSlash(); }
        } else if (/\/$/.test(e.data || '') && /\/$/.test(pre) && r.startContainer.nodeType === 3) {
          slash = { node: r.startContainer, offset: r.startOffset - 1, q: '', i: 0 };
          drawSlash();
        }
        // "---" on its own line becomes a divider.
        const b = blockOf(r.startContainer);
        if (b && b.tagName === 'P' && b.textContent === '---' && pre === '---') { b.textContent = ''; b.append(document.createElement('br')); caretTo(b); divider(); return; }
      }
      if (!ed.firstChild) ensureStart();
      save();
      showBar();
      tableBar();
    });
    ed.addEventListener('focus', () => { if (isBlank(ed) && !ed.querySelector('p, h1, h2, h3, li, blockquote')) ensureStart(); });
    ed.addEventListener('blur', () => { emit(); setTimeout(() => { if (document.activeElement !== ed) { bar.hidden = true; tbar.hidden = true; closeSlash(); } }, 120); });
    ed.addEventListener('click', (e) => {
      const x = e.target.closest('.rt-img-x');
      if (x) { e.preventDefault(); const f = x.closest('figure'); const n = f.nextElementSibling; f.remove(); if (!ed.firstChild) ensureStart(); else if (n) caretTo(n); save(); emit(); }
    });
    const onSel = () => { if (!ed.isConnected) { off(); return; } if (document.activeElement === ed) { showBar(); tableBar(); if (slash && !range()) closeSlash(); } };
    const onScroll = () => { if (!bar.hidden) showBar(); if (!tbar.hidden) tableBar(); if (slash) closeSlash(); };
    document.addEventListener('selectionchange', onSel);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    function off() {
      document.removeEventListener('selectionchange', onSel);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      bar.remove(); menu.remove(); tbar.remove();
    }
    // Clean up the floating bars once the editor leaves the page.
    const watch = new MutationObserver(() => { if (!ed.isConnected) { off(); watch.disconnect(); } });
    watch.observe(document.body, { childList: true, subtree: true });

    /* ----- Paste and drop: images become image blocks, formatting is kept but cleaned ----- */
    ed.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const files = Array.from(cd.files || []).filter((f) => /^image\//.test(f.type));
      if (files.length) { e.preventDefault(); images(files); return; }
      const html = cd.getData('text/html');
      const text = cd.getData('text/plain');
      e.preventDefault();
      if (html) {
        const c = clean(html);
        if (c) { exec('insertHTML', c); save(); return; }
      }
      if (text) exec('insertHTML', fromText(text).replace(/^<p>|<\/p>$/g, '') || esc(text));
      save();
    });
    ed.addEventListener('dragover', (e) => {
      if (!Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      ed.classList.add('drop');
    });
    ed.addEventListener('dragleave', (e) => { if (!ed.contains(e.relatedTarget)) ed.classList.remove('drop'); });
    ed.addEventListener('drop', (e) => {
      const files = Array.from(e.dataTransfer.files || []);
      ed.classList.remove('drop');
      if (!files.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      if (at && inside(at.startContainer)) { const s = sel(); s.removeAllRanges(); s.addRange(at); }
      images(files);
    });

    /* ----- Button bar along the bottom of the box ----- */
    const TOOL = (b, label, inner) => `<button type="button" class="rt-tool" data-tool="${b}" aria-label="${label}" title="${label}">${inner}</button>`;
    const LIST_UL = SVG('<circle cx="5" cy="7" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17" r="1" fill="currentColor"/><path d="M9.5 7H20M9.5 12H20M9.5 17H20"/>', 17);
    const LIST_OL = SVG('<path d="M10 7h10M10 12h10M10 17h10"/><path d="M4 5.5l1.2-.7V9M3.8 14.2c.3-.5 1.9-.8 1.9.4 0 .9-1.9 1.6-1.9 2.4h2.1" stroke-width="1.4"/>', 17);
    const QUOTE = SVG('<path d="M5 6v12"/><path d="M10 8h9M10 12h9M10 16h6"/>', 17);
    const HR = SVG('<path d="M3 12h18"/><path d="M8 6.5h8M8 17.5h8" opacity=".45"/>', 17);
    const tools = h(`<div class="rt-tools" role="toolbar" aria-label="Body formatting">
      <div class="rt-tools-row">
        <button type="button" class="rt-tool rt-tool-kind" data-tool="kind" aria-haspopup="menu" aria-label="Text style" title="Text style"><span>Text</span>${icon('chevronDown', 12)}</button>
        <span class="rt-sep"></span>
        ${TOOL('bold', 'Bold  ⌘B', '<b>B</b>')}${TOOL('italic', 'Italic  ⌘I', '<i>i</i>')}${TOOL('underline', 'Underline  ⌘U', '<u>U</u>')}${TOOL('strikeThrough', 'Strikethrough', '<s>S</s>')}${TOOL('link', 'Link  ⌘K', LINK)}
        <span class="rt-sep"></span>
        ${TOOL('ul', 'Bulleted list', LIST_UL)}${TOOL('ol', 'Numbered list', LIST_OL)}${TOOL('blockquote', 'Quote', QUOTE)}
        <span class="rt-sep"></span>
        ${TOOL('hr', 'Divider', HR)}${TOOL('table', 'Table', icon('table', 17))}${TOOL('image', 'Image', icon('photos', 17))}
      </div>
      <div class="rt-kinds rt-tools-kinds" role="menu" hidden>${KINDS.slice(0, 5).map((k) => `<button type="button" role="menuitem" class="rt-mi" data-kind="${k.id}"><span class="rt-g">${glyph(k)}</span><span class="rt-mi-l">${esc(k.label)}</span>${icon('check', 14)}</button>`).join('')}</div>
    </div>`);
    frame.append(tools);
    const tkinds = tools.querySelector('.rt-tools-kinds');
    /** Make sure there is a caret in the box (at the end) before a button acts. */
    const ready = () => {
      if (range()) return;
      ed.focus({ preventScroll: true });
      ensureStart();
      if (!range()) caretTo(ed.lastElementChild || ed, true);
    };
    const syncTools = () => {
      const k = KINDS.find((x) => x.id === kindNow()) || KINDS[0];
      tools.querySelector('.rt-tool-kind span').textContent = /^(ul|ol|blockquote)$/.test(k.id) ? 'Text' : k.label;
      const here = document.activeElement === ed && !!range();
      ['bold', 'italic', 'underline', 'strikeThrough'].forEach((c) => { let on = false; if (here) { try { on = document.queryCommandState(c); } catch (e) { /* ignore */ } } tools.querySelector(`[data-tool="${c}"]`).classList.toggle('on', on); });
      ['ul', 'ol', 'blockquote'].forEach((c) => tools.querySelector(`[data-tool="${c}"]`).classList.toggle('on', here && kindNow() === c));
    };
    tools.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // keep the caret where it is
    tools.addEventListener('click', (e) => {
      const kd = e.target.closest('[data-kind]');
      if (kd) { ready(); setKind(kd.dataset.kind); tkinds.hidden = true; syncTools(); return; }
      const b = e.target.closest('[data-tool]');
      if (!b) return;
      const t = b.dataset.tool;
      if (t === 'kind') {
        tkinds.hidden = !tkinds.hidden;
        tkinds.classList.remove('up');
        if (!tkinds.hidden && tkinds.getBoundingClientRect().bottom > window.innerHeight - 8) tkinds.classList.add('up');
        const now = kindNow();
        tkinds.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('on', x.dataset.kind === now));
        return;
      }
      tkinds.hidden = true;
      ready();
      if (t === 'link') { link(); return; }
      if (/^(bold|italic|underline|strikeThrough)$/.test(t)) { exec(t); save(); syncTools(); return; }
      if (t === 'ul' || t === 'ol' || t === 'blockquote') { setKind(kindNow() === t ? 'p' : t); syncTools(); return; }
      run(t);
    });
    document.addEventListener('selectionchange', () => { if (ed.isConnected && document.activeElement === ed) syncTools(); });
    ed.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ed) { tkinds.hidden = true; syncTools(); } }, 150));

    return { el: ed, set: load, value, focus: () => ed.focus() };
  }

  return { clean, render, toText, fromText, ids, mount };
})();

'use strict';
/* ==========================================================================
   Search: one matcher for every search box in Proof, and the Search window
   (top bar, or press "/" anywhere).

   How a match works, so results are predictable:
   - Case, accents and punctuation don't matter ("brew-guide_12" = "brew guide 12",
     "year's" = "years").
   - Every word you type must match something on the item (AND, never OR).
   - A word matches the start of a word ("gui" finds "guide"); words of 3+
     letters also match inside a word. Exact words rank above starts, starts
     above insides, and titles and file names above body copy.
   - Typos are forgiven only when nothing matches exactly.
   - Dates work: "dec 19", "december 19", "12/19", "2026-12-19", "saturday".
   ========================================================================== */

const Search = (() => {
  /* ---------- Matching ---------- */
  function norm(s) {
    return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/['’‘`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  const split = (n) => (n ? n.split(' ') : []);
  const tokens = (q) => [...new Set(split(norm(q)))];

  /** Levenshtein distance is at most max (stops early). */
  function near(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < low) low = cur[j];
      }
      if (low > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }

  /** fields: [{ text, w, primary? }] → prepared once per item. Neighbouring words also count joined ("pour over" = "pourover"). */
  function prep(fields) {
    return fields.filter((f) => f && f.text).map((f) => {
      const n = norm(f.text);
      const ws = split(n);
      const joined = [];
      for (let i = 0; i < ws.length - 1 && i < 60; i++) joined.push(ws[i] + ws[i + 1]);
      return { n, ws: ws.concat(joined), w: f.w || 1, primary: !!f.primary };
    });
  }
  /** "guides" also looks for "guide", "boxes" for "box". */
  const stems = (t) => (t.length > 3 && t.endsWith('s') ? [t.slice(0, -1), ...(t.endsWith('es') && t.length > 4 ? [t.slice(0, -2)] : [])] : []);

  /** 0 when any typed word is missing; higher is a better match. */
  function score(pf, toks, fuzzy) {
    let total = 0;
    for (const t of toks) {
      const max = t.length >= 8 ? 2 : 1;
      let best = 0;
      for (const f of pf) {
        for (const w of f.ws) {
          let m = 0;
          if (w === t) m = 3;
          else if (w.startsWith(t)) m = 2;
          else if (stems(t).some((x) => w === x || w.startsWith(x))) m = 1.8;
          else if (t.length >= 3 && w.includes(t)) m = 1;
          else if (fuzzy && t.length >= 4 && w.length >= 3 && (near(t, w, max) || (w.length > t.length && near(t, w.slice(0, t.length), max)))) m = 0.6;
          if (m * f.w > best) best = m * f.w;
        }
      }
      if (!best) return 0;
      total += best;
    }
    const q = toks.join(' ');
    for (const f of pf) {
      if (!f.primary) continue;
      if (f.n === q) total += 40;
      else if (f.n.startsWith(q)) total += 25;
      else if (` ${f.n} `.includes(` ${q}`)) total += 15;
    }
    return total;
  }

  /**
   * Rank a list by a query. fields(item) → [{ text, w, primary }].
   * Returns { list: [{ item, score }], fuzzy } best first; an empty query keeps the order.
   */
  function rank(items, q, fields) {
    const toks = tokens(q);
    if (!toks.length) return { list: items.map((item) => ({ item, score: 0 })), fuzzy: false };
    const pre = items.map((item) => ({ item, pf: prep(fields(item)) }));
    const pass = (fuzzy) => pre.map(({ item, pf }) => ({ item, score: score(pf, toks, fuzzy) })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
    const strict = pass(false);
    if (strict.length) return { list: strict, fuzzy: false };
    return { list: pass(true), fuzzy: true };
  }
  /** Just the matching items, best first. */
  const filter = (items, q, fields) => rank(items, q, fields).list.map((r) => r.item);

  /* ---------- Dates typed as dates: "dec 19", "december 19", "19 dec", "12/19", "2026-12-19" ---------- */
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function dateIn(q) {
    const s = String(q || '').trim().toLowerCase();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return { y: +m[1], m: +m[2], d: +m[3] };
    if ((m = s.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/))) return { m: +m[1], d: +m[2], y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null };
    const mon = (w) => { const i = MONTHS.indexOf(w.slice(0, 3)); return i >= 0 && (w.length === 3 || 'january february march april may june july august september october november december'.split(' ')[i].startsWith(w.replace(/\.$/, ''))) ? i + 1 : 0; };
    if ((m = s.match(/^([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/)) && mon(m[1])) return { m: mon(m[1]), d: +m[2], y: m[3] ? +m[3] : null };
    if ((m = s.match(/^(\d{1,2})\s+([a-z]+)\.?(?:\s+(\d{4}))?$/)) && mon(m[2])) return { m: mon(m[2]), d: +m[1], y: m[3] ? +m[3] : null };
    return null;
  }
  const onDate = (c, dt) => { if (!dt || !c.sendDate) return false; const [y, mo, d] = c.sendDate.split('-').map(Number); return mo === dt.m && d === dt.d && (!dt.y || dt.y === y); };
  /** Campaigns, ranked; a typed date puts the campaigns sent that day first. */
  function rankCampaigns(list, q) {
    const r = rank(list, q, campaignFields);
    const dt = dateIn(q);
    if (dt) {
      const hit = list.filter((c) => onDate(c, dt));
      const seen = new Set(r.list.map((x) => x.item));
      hit.forEach((c) => { if (!seen.has(c)) r.list.push({ item: c, score: 0 }); });
      r.list.forEach((x) => { if (onDate(x.item, dt)) x.score += 100; });
      r.list.sort((a, b) => b.score - a.score);
      if (hit.length) r.fuzzy = false;
    }
    return r;
  }
  const filterCampaigns = (list, q) => rankCampaigns(list, q).list.map((r) => r.item);

  /* ---------- What each kind of thing is searched by ---------- */
  function dateText(d) {
    if (!d) return '';
    const x = Dates.parse(d);
    const f = (o) => x.toLocaleDateString('en-US', o);
    return `${f({ month: 'long' })} ${f({ month: 'short' })} ${x.getDate()} ${f({ weekday: 'long' })} ${f({ weekday: 'short' })} ${x.getMonth() + 1} ${x.getFullYear()} ${d}`;
  }
  const campaignFields = (c) => [
    { text: c.title, w: 10, primary: true },
    { text: c.subject, w: 6 },
    { text: c.preheader, w: 4 }, { text: c.headline, w: 4 }, { text: c.subheadline, w: 3 },
    { text: c.cta, w: 3 }, { text: c.banner, w: 3 }, { text: c.body, w: 2 },
    { text: statusLabel(c.status), w: 3 },
    { text: dateText(c.sendDate), w: 4 },
  ];
  const assetFields = (a) => {
    const c = Store.campaign(a.campaignId);
    return [{ text: a.name, w: 10, primary: true }, { text: fileKind(a), w: 3 }, { text: c && c.title, w: 4 }, { text: c && dateText(c.sendDate), w: 2 }];
  };
  const commentFields = (m) => {
    const c = Store.campaign(m.campaignId);
    return [{ text: m.text, w: 6, primary: true }, ...(m.replies || []).map((r) => ({ text: r.text, w: 5 })), { text: Store.user(m.authorId).name, w: 3 }, { text: c && c.title, w: 2 }];
  };
  const personFields = (u) => [{ text: u.name, w: 10, primary: true }, { text: u.email, w: 6 }, { text: u.role, w: 3 }];

  /* ---------- Highlighting ---------- */
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function mark(text, toks) {
    const s = String(text || '');
    if (!toks.length) return esc(s);
    const re = new RegExp(`(${toks.map(reEsc).sort((a, b) => b.length - a.length).join('|')})`, 'gi');
    let out = '', last = 0, m;
    while ((m = re.exec(s))) {
      if (!m[0]) { re.lastIndex++; continue; }
      out += esc(s.slice(last, m.index)) + `<mark>${esc(m[0])}</mark>`;
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }
  /** A short piece of the first text that mentions a typed word, with the words marked. */
  function snippet(texts, toks, len = 90) {
    for (const t of texts) {
      if (!t) continue;
      const flat = String(t).replace(/\s+/g, ' ').trim();
      const low = flat.toLowerCase();
      const hits = toks.map((k) => low.indexOf(k)).filter((i) => i >= 0);
      if (!hits.length) continue;
      let from = Math.max(0, Math.min(...hits) - 28);
      if (from > 0) { const sp = flat.indexOf(' ', from); if (sp > 0 && sp < Math.min(...hits)) from = sp + 1; } // start on a whole word
      const piece = flat.slice(from, from + len);
      return `${from > 0 ? '…' : ''}${mark(piece, toks)}${from + len < flat.length ? '…' : ''}`;
    }
    return '';
  }

  /* ---------- The Search window ---------- */
  const PAGES = [
    { id: 'calendar', label: 'Calendar', icon: 'calendar', words: 'schedule month plan dates' },
    { id: 'preview', label: 'Preview', icon: 'display', words: 'gmail inbox email phone desktop tablet dark mode' },
    { id: 'todo', label: 'To-Do', icon: 'checklist', words: 'todo tasks kanban board table list status' },
    { id: 'assets', label: 'Brand Library', icon: 'layers', words: 'assets files uploads logos fonts guidelines images gifs videos download brand library' },
    { id: 'settings', label: 'Account Settings', icon: 'gear', words: 'settings profile account team brand members invite' },
  ];
  const ACTIONS = [
    { id: 'new', label: 'New campaign', icon: 'plus', words: 'create add campaign email task' },
    { id: 'upload', label: 'Upload design', icon: 'upload', words: 'upload add file design image html' },
    { id: 'notif', label: 'Notifications', icon: 'bell', words: 'notifications activity alerts inbox updates' },
  ];

  function collect(q) {
    const toks = tokens(q);
    const brands = Store.myBrands();
    const active = Store.s.activeBrandId;
    const mine = new Set(brands.map((b) => b.id));
    const otherBrand = (id) => (id !== active ? 1 : 0);
    const today = Dates.today();
    const soon = (c) => { const d = Dates.diff(c.sendDate, today); return d >= 0 ? d : 400 - d; }; // upcoming first, then most recent

    const camps = Store.s.campaigns.filter((c) => mine.has(c.brandId));
    const groups = [];
    const add = (key, label, ranked, limit, toItem) => {
      if (!ranked.list.length) return;
      groups.push({ key, label, fuzzy: ranked.fuzzy, top: ranked.list[0].score, items: ranked.list.slice(0, limit).map((r) => toItem(r.item)) });
    };

    if (!toks.length) {
      const next = Store.nextUp().slice(0, 5);
      if (next.length) groups.push({ key: 'c', label: 'Up next', items: next.map((c) => campaignItem(c, [])) });
      groups.push({ key: 'p', label: 'Go to', items: PAGES.map((p) => pageItem(p)) });
      groups.push({ key: 'a', label: 'Actions', items: ACTIONS.map((a) => actionItem(a)) });
      return { groups, toks };
    }

    // Campaigns: the brand you're in ranks just above others; ties go to the nearest send date.
    const rc = rankCampaigns(camps, q);
    rc.list.forEach((r) => { r.score -= otherBrand(r.item.brandId) * 0.5; });
    rc.list.sort((a, b) => b.score - a.score || soon(a.item) - soon(b.item));
    add('c', 'Campaigns', rc, 8, (c) => campaignItem(c, toks));

    const files = Store.s.assets.filter((a) => !a.ref && !a.inline && mine.has(a.brandId) && (a.lib || Store.campaign(a.campaignId)));
    add('f', 'Files', rank(files, q, assetFields), 6, (a) => assetItem(a, toks));

    const notes = Store.s.comments.filter((m) => mine.has(m.brandId) && Store.campaign(m.campaignId));
    add('m', 'Comments', rank(notes, q, commentFields), 5, (m) => commentItem(m, toks));

    const peopleIds = new Set();
    brands.forEach((b) => Object.keys(b.members || {}).forEach((id) => peopleIds.add(id)));
    const people = [...peopleIds].map((id) => Store.user(id)).filter((u) => u.name !== 'Former member');
    add('u', 'People', rank(people, q, personFields), 5, (u) => personItem(u, toks));

    add('b', 'Brands', rank(brands, q, (b) => [{ text: b.name, w: 10, primary: true }, { text: b.website, w: 4 }, { text: b.email, w: 4 }]), 4, (b) => brandItem(b, toks));
    add('p', 'Go to', rank(PAGES, q, (p) => [{ text: p.label, w: 10, primary: true }, { text: p.words, w: 4 }]), 5, (p) => pageItem(p, toks));
    add('a', 'Actions', rank(ACTIONS, q, (a) => [{ text: a.label, w: 10, primary: true }, { text: a.words, w: 4 }]), 3, (a) => actionItem(a, toks));

    // Strong matches first; anything found only by forgiving a typo goes last.
    groups.sort((a, b) => (a.fuzzy - b.fuzzy) || (b.top - a.top));
    return { groups, toks };
  }

  const dateChip = (d) => { const x = Dates.parse(d); return `<span class="spot-date"><span>${esc(x.toLocaleDateString('en-US', { month: 'short' }))}</span><b>${x.getDate()}</b></span>`; };
  const brandNote = (id) => (id !== Store.s.activeBrandId && Store.brand(id) ? ` · ${esc(Store.brand(id).name)}` : '');
  function campaignItem(c, toks) {
    const sub = toks.length ? snippet([c.subject, c.preheader, c.headline, c.body, c.cta], toks) : '';
    return {
      html: `${dateChip(c.sendDate)}<span class="spot-t"><span class="spot-n">${mark(c.title || 'Untitled', toks)}</span><span class="spot-s">${sub || `${esc(Dates.short(c.sendDate))} · ${esc(c.subject || 'No subject line yet')}`}${brandNote(c.brandId)}</span></span>${pill(c.status)}`,
      go: () => { inBrand(c.brandId); App.openPreview(c.id); },
    };
  }
  function assetItem(a, toks) {
    const c = Store.campaign(a.campaignId);
    const u = Files.url(a.id);
    const th = /^image\//.test(a.type) && u ? `<img src="${esc(u)}" alt="">` : Media.isVideo(a.type) && u ? Media.tag(esc(u), a.type) : icon(/html/.test(a.type) ? 'code' : 'file', 16);
    return {
      html: `<span class="spot-ic thumb">${th}</span><span class="spot-t"><span class="spot-n">${mark(a.name, toks)}</span><span class="spot-s">${esc(fileKind(a))} · ${c ? `${esc(c.title || 'Untitled')} · ${esc(Dates.short(c.sendDate))}` : 'Brand Library'}${brandNote(a.brandId)}</span></span>`,
      go: () => { inBrand(a.brandId); if (c) App.openPreview(c.id); else AssetsView.show(a.id); },
    };
  }
  function commentItem(m, toks) {
    const c = Store.campaign(m.campaignId);
    const u = Store.user(m.authorId);
    const text = snippet([m.text, ...(m.replies || []).map((r) => r.text)], toks) || esc(m.text);
    return {
      html: `<span class="spot-ic av-ic">${avatar(u, 24)}</span><span class="spot-t"><span class="spot-n">${text}</span><span class="spot-s">${esc(u.name)} on ${esc(c.title || 'Untitled')}${m.resolved ? ' · Resolved' : ''}${brandNote(m.brandId)}</span></span>`,
      go: () => { inBrand(m.brandId); App.openPreview(c.id); setTimeout(() => PreviewView.focus(m.id), 380); },
    };
  }
  function personItem(u, toks) {
    return {
      html: `<span class="spot-ic av-ic">${avatar(u, 24)}</span><span class="spot-t"><span class="spot-n">${mark(u.name, toks)}</span><span class="spot-s">${mark([u.role, u.email].filter(Boolean).join(' · '), toks)}</span></span>`,
      go: () => { location.hash = '#/settings'; },
    };
  }
  function brandItem(b, toks) {
    return {
      html: `<span class="spot-ic av-ic">${avatar(b, 24, { square: true, max: 1 })}</span><span class="spot-t"><span class="spot-n">${mark(b.name, toks)}</span><span class="spot-s">${b.id === Store.s.activeBrandId ? 'Current brand' : 'Switch to this brand'}</span></span>`,
      go: () => App.switchBrand(b.id),
    };
  }
  function pageItem(p, toks = []) {
    return { html: `<span class="spot-ic">${icon(p.icon, 16)}</span><span class="spot-t"><span class="spot-n">${mark(p.label, toks)}</span></span>`, go: () => { location.hash = `#/${p.id}`; } };
  }
  function actionItem(a, toks = []) {
    return {
      html: `<span class="spot-ic">${icon(a.icon, 16)}</span><span class="spot-t"><span class="spot-n">${mark(a.label, toks)}</span></span>`,
      go: () => {
        if (a.id === 'new') CampaignModal.open(Dates.today(), null, { isNew: true });
        if (a.id === 'upload') UploadDialog.open(null);
        if (a.id === 'notif') { const b = $$('[data-notif]').find((x) => x.offsetParent); if (b) Notify.open(b); }
      },
    };
  }
  function inBrand(id) { if (id && id !== Store.s.activeBrandId && Store.isMember(id)) App.switchBrand(id, { quiet: true }); }

  let open = null;
  function show(initial = '') {
    if (open) { open.input.focus(); open.input.select(); return; }
    const content = h(`<div class="spot">
      <label class="spot-field">${icon('search', 18)}<input type="text" placeholder="Search campaigns, files, comments, people" aria-label="Search Proof" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="spot-list" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"><button type="button" class="spot-esc" data-close aria-label="Close search">esc</button></label>
      <div class="spot-list" id="spot-list" role="listbox" aria-label="Results"></div>
      <footer class="spot-foot"><span><span class="kbd">↑</span><span class="kbd">↓</span> to move</span><span><span class="kbd">↵</span> to open</span><span><span class="kbd">/</span> to search from anywhere</span></footer>
    </div>`);
    const m = Modal.open({ content, className: 'spot-modal', label: 'Search', onClose: () => { open = null; } });
    const input = content.querySelector('input');
    const listEl = content.querySelector('.spot-list');
    let items = [], active = 0;
    const setActive = (i, scroll) => {
      const els = $$('.spot-i', listEl);
      if (!els.length) { input.removeAttribute('aria-activedescendant'); return; }
      active = (i + els.length) % els.length;
      els.forEach((el, k) => { el.classList.toggle('active', k === active); el.setAttribute('aria-selected', k === active ? 'true' : 'false'); });
      input.setAttribute('aria-activedescendant', els[active].id);
      if (scroll) els[active].scrollIntoView({ block: 'nearest' });
    };
    const draw = () => {
      const q = input.value;
      const { groups } = collect(q);
      items = [];
      if (!groups.length) {
        listEl.innerHTML = `<div class="spot-empty">${icon('search', 26)}<b>No results for “${esc(q.trim())}”</b><span>Try fewer words, a file name, or a date like “dec 19”.</span></div>`;
        setActive(0);
        return;
      }
      listEl.innerHTML = groups.map((g) => `<div class="spot-g" role="group" aria-label="${esc(g.label)}"><div class="spot-h">${esc(g.label)}${g.fuzzy ? '<span> · closest matches</span>' : ''}</div>${g.items.map((it) => { const i = items.push(it) - 1; return `<button type="button" class="spot-i" id="spot-${i}" data-i="${i}" role="option" tabindex="-1">${it.html}</button>`; }).join('')}</div>`).join('');
      setActive(0, true);
    };
    const choose = (i) => { const it = items[i]; if (!it) return; m.close('select'); setTimeout(() => it.go(), 0); };
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) { e.preventDefault(); setActive(active + 1, true); }
      else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) { e.preventDefault(); setActive(active - 1, true); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); choose(active); }
    });
    listEl.addEventListener('pointermove', (e) => { const b = e.target.closest('.spot-i'); if (b && +b.dataset.i !== active) setActive(+b.dataset.i); });
    listEl.addEventListener('pointerdown', (e) => { if (e.target.closest('.spot-i')) e.preventDefault(); }); // keep the keyboard in the field
    listEl.addEventListener('click', (e) => { const b = e.target.closest('.spot-i'); if (b) choose(+b.dataset.i); });
    content.querySelector('[data-close]').addEventListener('click', () => m.close('button'));
    input.value = initial;
    draw();
    open = { m, input };
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(input.value.length, input.value.length); });
  }

  return { norm, tokens, rank, filter, filterCampaigns, mark, campaignFields, assetFields, open: show, close: () => open && open.m.close('api'), get isOpen() { return !!open; } };
})();

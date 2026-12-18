'use strict';
/* ==========================================================================
   Files + Store (shared through Cloud, or kept in this browser) + seed data
   ========================================================================== */

const Files = {
  db: null,
  urls: new Map(),
  texts: new Map(),
  mem: new Map(),
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('proof-files', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    } catch (e) {
      console.warn('IndexedDB unavailable, uploads will last for this visit only.', e);
      this.db = null;
    }
  },
  store(mode) { return this.db.transaction('files', mode).objectStore('files'); },
  async cache(id, blob) {
    if (!blob) return;
    if (this.urls.has(id)) URL.revokeObjectURL(this.urls.get(id));
    this.urls.set(id, URL.createObjectURL(blob));
    if (/html/.test(blob.type)) this.texts.set(id, await blob.text());
  },
  async put(id, blob) {
    this.mem.set(id, blob);
    await this.cache(id, blob);
    if (!this.db) return;
    await new Promise((res, rej) => { const r = this.store('readwrite').put(blob, id); r.onsuccess = () => res(); r.onerror = () => rej(r.error); });
  },
  async get(id) {
    if (this.mem.has(id)) return this.mem.get(id);
    if (!this.db) return null;
    return new Promise((res) => { const r = this.store('readonly').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
  },
  async del(id, a) {
    if (Cloud.on) { Cloud.forget(a); return; }
    this.mem.delete(id);
    if (this.urls.has(id)) { URL.revokeObjectURL(this.urls.get(id)); this.urls.delete(id); }
    this.texts.delete(id);
    if (!this.db) return;
    await new Promise((res) => { const r = this.store('readwrite').delete(id); r.onsuccess = () => res(); r.onerror = () => res(); });
  },
  async loadAll(ids) {
    await Promise.all(ids.map(async (id) => { const b = await this.get(id); if (b) { this.mem.set(id, b); await this.cache(id, b); } }));
  },
  url(id) {
    if (Cloud.on) return Cloud.url(Store.s.assets.find((a) => a.id === id));
    return this.urls.get(id) || '';
  },
  /** HTML of an uploaded email, cleaned: no scripts, forms or event handlers. */
  text(id) { return cleanHTML(Cloud.on ? Cloud.text(id) : (this.texts.get(id) || '')); },
};

/** Save a file exactly as it was uploaded: the original bytes, never resized or re-encoded. */
async function downloadAsset(a) {
  if (!a) return;
  if (Cloud.on) { await Cloud.download(a); return; }
  const blob = await Files.get(a.id);
  const u = blob ? URL.createObjectURL(blob) : Files.url(a.id);
  if (!u) { toast('This file isn’t on this device.'); return; }
  const l = document.createElement('a');
  l.href = u;
  l.download = fileName(a);
  document.body.append(l);
  l.click();
  l.remove();
  if (blob) setTimeout(() => URL.revokeObjectURL(u), 10000);
}

function cleanHTML(html) {
  if (!html) return '';
  if (window.DOMPurify && DOMPurify.sanitize) {
    return DOMPurify.sanitize(html, { WHOLE_DOCUMENT: true, ADD_TAGS: ['style'], FORBID_TAGS: ['script', 'form', 'input', 'button', 'select', 'textarea', 'iframe', 'object', 'embed'] });
  }
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
  return `<pre style="white-space:pre-wrap;font:14px/1.5 sans-serif;padding:16px">${esc(text)}</pre>`;
}

const Store = {
  KEY: 'proof.state.v1',
  UIKEY: 'proof.ui.v1',
  s: null,
  ready: false,
  subs: new Set(),

  /** 'ok' | 'signed-out' | { error } */
  async init() {
    this.s = { brands: [], campaigns: [], assets: [], comments: [], people: [], activity: [], ui: Seed.ui(), activeBrandId: null };
    const r = await Cloud.boot();
    if (r === 'local') return this.initLocal();
    if (r !== 'ok') return r;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(`${this.UIKEY}.${Cloud.meId}`) || '{}'); } catch (e) { saved = {}; }
    this.s.ui = Object.assign(Seed.ui(), saved.ui || {});
    this.s.activeBrandId = saved.activeBrandId;
    if (!this.isMember(this.s.activeBrandId)) this.s.activeBrandId = (this.myBrands()[0] || {}).id || null;
    window.addEventListener('beforeunload', () => this.persist());
    this.ready = true;
    return 'ok';
  },
  async initLocal() {
    await Files.open();
    try { const raw = localStorage.getItem(this.KEY); if (raw) this.s = JSON.parse(raw); } catch (e) { this.s = null; }
    if (!this.s || !Array.isArray(this.s.brands) || !this.s.brands.length) {
      this.s = Seed.state();
      await Seed.files(this.s);
      this.persist();
    }
    Seed.migrate(this.s);
    this.s.ui = Object.assign(Seed.ui(), this.s.ui || {});
    if (!this.brand()) this.s.activeBrandId = this.s.brands[0].id;
    await Files.loadAll(this.s.assets.map((a) => a.id));
    window.addEventListener('beforeunload', () => this.persist());
    this.ready = true;
    return 'ok';
  },
  persist() {
    if (Cloud.on) {
      try { localStorage.setItem(`${this.UIKEY}.${Cloud.meId}`, JSON.stringify({ ui: this.s.ui, activeBrandId: this.s.activeBrandId })); } catch (e) { /* private mode */ }
      Cloud.flush();
      return;
    }
    try { localStorage.setItem(this.KEY, JSON.stringify(this.s)); }
    catch (e) { toast('Browser storage is full. Remove a few brand photos or files.'); }
  },
  _t: 0,
  save() { clearTimeout(this._t); this._t = setTimeout(() => this.persist(), 160); },
  sub(fn) { this.subs.add(fn); return () => this.subs.delete(fn); },
  emit(topic) { this.subs.forEach((fn) => fn(topic)); },
  commit(topic, o = {}) { this.save(); if (!o.silent) this.emit(topic); },

  /* ---- people ---- */
  get meId() { return Cloud.on ? Cloud.meId : 'me'; },
  user(id) {
    const p = this.s.people.find((u) => u.id === id);
    if (p) return Object.assign({}, p, { name: p.name || (p.email ? p.email.split('@')[0] : 'New member') });
    return { id, name: 'Former member', color: '#8e8e93', role: '' };
  },
  me() { return this.user(this.meId); },
  meRaw() { return this.s.people.find((u) => u.id === this.meId); },
  viewer() { return this.me(); },
  people() { return this.s.people.map((p) => this.user(p.id)).sort((a, b) => a.name.localeCompare(b.name)); },
  updateMe(patch) { const m = this.meRaw(); if (m) { Object.assign(m, patch); this.commit('users'); } },

  /* ---- brands & teams ---- */
  brand(id) { return this.s.brands.find((b) => b.id === (id || this.s.activeBrandId)); },
  isMember(brandId) { const b = this.s.brands.find((x) => x.id === brandId); return !!(b && b.members && b.members[this.meId]); },
  myBrands() { return this.s.brands.filter((b) => b.members && b.members[this.meId]).sort((a, b) => a.name.localeCompare(b.name)); },
  teamRole(brandId, userId = this.meId) { const b = this.brand(brandId); return (b && b.members && b.members[userId]) || null; },
  isOwner() { return Cloud.on ? Cloud.isOwner : true; },
  canManage(brandId) { return this.isOwner() || this.teamRole(brandId) === 'admin'; },
  /** Clients view, comment and download; everyone else on the team can edit. */
  isClient(brandId) { return !(Cloud.on && Cloud.isOwner) && this.teamRole(brandId || this.s.activeBrandId) === 'client'; },
  canEdit(brandId) { return !this.isClient(brandId); },
  guard(brandId) {
    if (this.canEdit(brandId)) return true;
    toast('You have client access: you can view, comment and download.');
    return false;
  },
  members(brandId) {
    const b = this.brand(brandId);
    return Object.entries((b && b.members) || {}).map(([id, role]) => Object.assign(this.user(id), { teamRole: role }))
      .sort((a, z) => (z.teamRole === 'admin') - (a.teamRole === 'admin') || a.name.localeCompare(z.name));
  },
  async joinBrand(id) {
    const b = this.brand(id);
    if (!b) return false;
    const role = Object.keys(b.members || {}).length ? 'member' : 'admin';
    if (Cloud.on) { if (!(await Cloud.join(id, role))) return false; }
    else { b.members = Object.assign({}, b.members, { [this.meId]: role }); }
    this.log('join', { brandId: id });
    this.commit('brands');
    return true;
  },
  async leaveBrand(id) {
    if (Cloud.on) { if (!(await Cloud.leave(id))) return false; }
    else { const b = this.brand(id); if (b) { b.members = Object.assign({}, b.members); delete b.members[this.meId]; } }
    if (this.s.activeBrandId === id) this.s.activeBrandId = (this.myBrands()[0] || {}).id || null;
    this.commit('brands');
    return true;
  },
  async setMemberRole(brandId, userId, role) {
    if (Cloud.on) return Cloud.setRole(brandId, userId, role);
    const b = this.brand(brandId); b.members = Object.assign({}, b.members, { [userId]: role }); this.commit('brands'); return true;
  },
  async addMember(brandId, userId, role = 'member') {
    if (Cloud.on) { if (!(await Cloud.addMember(brandId, userId, role))) return false; }
    else { const b = this.brand(brandId); b.members = Object.assign({}, b.members, { [userId]: role }); this.commit('brands'); }
    this.log('added', { brandId, ref: userId });
    return true;
  },
  async removeMember(brandId, userId) {
    if (userId === this.meId) return this.leaveBrand(brandId);
    if (Cloud.on) return Cloud.removeMember(brandId, userId);
    const b = this.brand(brandId); b.members = Object.assign({}, b.members); delete b.members[userId]; this.commit('brands'); return true;
  },

  /* ---- campaigns, files, comments ---- */
  campaign(id) { return this.s.campaigns.find((c) => c.id === id); },
  campaigns(brandId) {
    const bid = brandId || this.s.activeBrandId;
    return this.s.campaigns.filter((c) => c.brandId === bid).sort((a, b) => (a.sendDate + (a.sendTime || '')).localeCompare(b.sendDate + (b.sendTime || '')) || a.title.localeCompare(b.title));
  },
  byDate(date, brandId) { return this.campaigns(brandId).filter((c) => c.sendDate === date); },
  // Design files only. Visual-direction attachments (ref) are notes for the designer: see refs().
  assets(campaignId) { return this.s.assets.filter((a) => a.campaignId === campaignId && !a.ref && !a.inline).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.uploadedAt.localeCompare(b.uploadedAt)); },
  refs(campaignId) { return this.s.assets.filter((a) => a.campaignId === campaignId && a.ref).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.uploadedAt.localeCompare(b.uploadedAt)); },
  /** The brand's own files (Brand Library), not tied to a campaign. */
  library(brandId) { const bid = brandId || this.s.activeBrandId; return this.s.assets.filter((a) => a.brandId === bid && a.lib); },
  updateAsset(id, patch) { const a = this.s.assets.find((x) => x.id === id); if (!a || !this.guard(a.brandId)) return; Object.assign(a, patch); this.commit('assets'); },
  brandAssets(brandId) { const bid = brandId || this.s.activeBrandId; return this.s.assets.filter((a) => a.brandId === bid && !a.ref && !a.inline); },
  /** A/B test: which version this browser is showing for a campaign ('A' when there's no test). */
  variant(c) { return c && c.ab && ((this.s.ui.variants || {})[c.id] === 'B') ? 'B' : 'A'; },
  setVariant(campaignId, v) { this.s.ui.variants = Object.assign({}, this.s.ui.variants, { [campaignId]: v === 'B' ? 'B' : 'A' }); this.save(); }, // each view redraws itself
  /** The design files of one version. Without an A/B test only version A's files count. */
  versionAssets(c, v) { const want = v || this.variant(c); return this.assets(c.id).filter((a) => (a.variant === 'B' ? 'B' : 'A') === want); },
  /** New order for design files, after dragging one. ids: the files in their new order. */
  reorderAssets(ids) {
    if (!this.guard()) return;
    ids.forEach((id, i) => { const a = this.s.assets.find((x) => x.id === id); if (a) a.order = i; });
    this.commit('assets');
  },
  /** The campaign as the chosen version shows it: version B's inbox headline and preview, where filled in. */
  shown(c) {
    if (!c || this.variant(c) !== 'B') return c;
    return Object.assign({}, c, { subject: c.subjectB || c.subject, preheader: c.preheaderB || c.preheader });
  },
  designSource(c) {
    if (!c) return { kind: 'copy', count: 0 };
    // Version B without its own design uses version A's (the test may be on the inbox text only).
    let files = this.versionAssets(c).filter((a) => Files.url(a.id));
    if (!files.length && this.variant(c) === 'B') files = this.versionAssets(c, 'A').filter((a) => Files.url(a.id));
    const html = files.filter((a) => /html/.test(a.type)).pop();
    const imgs = files.filter((a) => /^(image|video)\//.test(a.type));
    if (html) return { kind: 'html', html: Files.text(html.id), name: html.name, count: 1 };
    if (imgs.length) return { kind: 'images', urls: imgs.map((a) => Files.url(a.id)), items: imgs.map((a) => ({ id: a.id, url: Files.url(a.id), type: a.type })), count: imgs.length };
    return { kind: 'copy', count: 0 };
  },
  comments(campaignId) { return this.s.comments.filter((m) => m.campaignId === campaignId); },
  nextUp(brandId) {
    const t = Dates.today();
    return this.campaigns(brandId).filter((c) => c.sendDate >= t && c.status !== 'sent');
  },
  defaultCampaign() {
    const list = this.campaigns();
    if (!list.length) return null;
    const t = Dates.today();
    return list.find((c) => c.sendDate >= t && c.status !== 'sent') || list.find((c) => c.sendDate >= t) || list[list.length - 1];
  },

  /* ---- activity (feeds notifications) ---- */
  log(type, o = {}) {
    const a = Object.assign({ id: uid('n'), type, actor: this.meId, brandId: o.brandId || this.s.activeBrandId, at: new Date().toISOString() }, o);
    if (!a.brandId) return;
    this.s.activity.unshift(a);
    if (!Cloud.on && this.s.activity.length > 200) this.s.activity.length = 200;
    this.save();
  },
  prefs() { return Cloud.on ? Cloud.prefs : (this.s.ui.prefs || {}); },
  setPrefs(patch) {
    if (Cloud.on) Cloud.setPrefs(patch);
    else { this.s.ui.prefs = Object.assign({}, this.s.ui.prefs, patch); this.save(); }
    this.emit('prefs');
  },

  /* ---- mutations ---- */
  addCampaign(data = {}) {
    const b = this.brand();
    if (!this.guard(data.brandId || b.id)) return null;
    const c = Object.assign({
      id: uid('c'), brandId: b.id, title: '', status: 'todo', priority: 'medium',
      sendDate: Dates.today(), sendTime: b.sendTime || '09:00',
      subject: '', preheader: '', banner: '', headline: '', subheadline: '', body: '', cta: '',
      createdAt: new Date().toISOString(), createdBy: this.meId,
    }, data);
    this.s.campaigns.push(c);
    this.log('task', { brandId: c.brandId, campaignId: c.id });
    this.commit('campaigns');
    return c;
  },
  updateCampaign(id, patch, o) {
    const c = this.campaign(id);
    if (!c || !this.guard(c.brandId)) return;
    if (patch.status && patch.status !== c.status) this.log('status', { brandId: c.brandId, campaignId: id, status: patch.status });
    Object.assign(c, patch, { updatedAt: new Date().toISOString() });
    this.commit('campaigns', o);
  },
  deleteCampaign(id) {
    if (!this.guard((this.campaign(id) || {}).brandId)) return () => {};
    const snap = {
      c: this.campaign(id),
      assets: this.s.assets.filter((a) => a.campaignId === id),
      comments: this.s.comments.filter((m) => m.campaignId === id),
    };
    this.s.campaigns = this.s.campaigns.filter((c) => c.id !== id);
    this.s.assets = this.s.assets.filter((a) => a.campaignId !== id);
    this.s.comments = this.s.comments.filter((m) => m.campaignId !== id);
    this.commit('campaigns');
    const timer = setTimeout(() => snap.assets.forEach((a) => Files.del(a.id, a)), 6000);
    return () => {
      clearTimeout(timer);
      this.s.campaigns.push(snap.c);
      this.s.assets.push(...snap.assets);
      this.s.comments.push(...snap.comments);
      this.commit('campaigns');
    };
  },
  duplicateCampaign(id) {
    const c = this.campaign(id);
    if (!c || !this.guard(c.brandId)) return null;
    const copy = Object.assign({}, c, { id: uid('c'), title: `${c.title || 'Untitled'} copy`, status: 'todo', designLink: '', createdAt: new Date().toISOString(), createdBy: this.meId });
    this.s.campaigns.push(copy);
    this.log('task', { brandId: copy.brandId, campaignId: copy.id });
    this.commit('campaigns');
    return copy;
  },
  deleteAsset(id) {
    const a = this.s.assets.find((x) => x.id === id);
    if (!a || !this.guard(a.brandId)) return () => {};
    this.s.assets = this.s.assets.filter((x) => x.id !== id);
    this.commit('assets');
    const timer = setTimeout(() => Files.del(id, a), 6000);
    return () => { clearTimeout(timer); this.s.assets.push(a); this.commit('assets'); };
  },
  addComment(data) {
    const c = this.campaign(data.campaignId);
    const m = Object.assign({ id: uid('m'), brandId: c && c.brandId, authorId: this.meId, createdAt: new Date().toISOString(), resolved: false, replies: [], reactions: {} }, data);
    this.s.comments.push(m);
    this.log('comment', { brandId: m.brandId, campaignId: m.campaignId, ref: m.id, text: String(m.text || '').slice(0, 140), mentions: m.mentions || [] });
    this.commit('comments');
    return m;
  },
  comment(id) { return this.s.comments.find((m) => m.id === id); },
  updateComment(id, patch) { const m = this.comment(id); if (m) { Object.assign(m, patch); this.commit('comments'); } },
  deleteComment(id) {
    const i = this.s.comments.findIndex((m) => m.id === id);
    if (i < 0) return () => {};
    const [m] = this.s.comments.splice(i, 1);
    this.commit('comments');
    return () => { this.s.comments.push(m); this.commit('comments'); };
  },
  addBrand(data) {
    const b = Object.assign({ id: uid('b'), name: 'New brand', senderName: '', email: '', replyTo: '', website: '', industry: '', color: '#1d1d1f', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', sendTime: '09:00', address: '', description: '', avatar: null, open: true }, data);
    if (!b.senderName) b.senderName = b.name;
    b.members = { [this.meId]: 'admin' };
    this.s.brands.push(b);
    this.s.activeBrandId = b.id;
    this.commit('brands');
    return b;
  },
  updateBrand(id, patch, o) { const b = this.brand(id); if (b && this.guard(b.id)) { Object.assign(b, patch); this.commit('brands', o); } },
  deleteBrand(id) {
    const ids = this.s.campaigns.filter((c) => c.brandId === id).map((c) => c.id);
    this.s.brands = this.s.brands.filter((b) => b.id !== id);
    this.s.campaigns = this.s.campaigns.filter((c) => c.brandId !== id);
    this.s.comments = this.s.comments.filter((m) => !ids.includes(m.campaignId));
    this.s.activity = this.s.activity.filter((a) => a.brandId !== id);
    this.s.assets.filter((a) => a.brandId === id).forEach((a) => Files.del(a.id, a));
    this.s.assets = this.s.assets.filter((a) => a.brandId !== id);
    if (this.s.activeBrandId === id) this.s.activeBrandId = (this.myBrands()[0] || {}).id || null;
    this.commit('brands');
  },
  setBrand(id) {
    if (id === this.s.activeBrandId) return;
    this.s.activeBrandId = id;
    this.s.ui.previewCampaignId = null;
    this.commit('brand');
  },
  ui(patch, o) { Object.assign(this.s.ui, patch); this.commit('ui', o); },
};

/* ---------- Upload pipeline ---------- */
const Uploads = {
  ACCEPT: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm,.html,.htm',
  /** o: { ref } any file type, kept as a visual-direction attachment; { variant: 'A'|'B' } A/B version */
  pick(campaignId, cb, o = {}) {
    if (!Store.guard()) return;
    const input = document.getElementById('file-input');
    input.accept = o.ref ? '' : this.ACCEPT;
    input.value = '';
    input.onchange = async () => { const files = Array.from(input.files || []); if (files.length) { const added = await this.add(files, campaignId, o); if (cb) cb(added); } };
    input.click();
  },
  isAccepted(f) { return /^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(f.type) || /^video\/(mp4|webm|quicktime)$/.test(f.type) || /\.(html?|mp4|mov|webm)$/i.test(f.name); },
  dims(blob) {
    return new Promise((res) => {
      if (/^video\//.test(blob.type)) {
        const v = document.createElement('video');
        const u = URL.createObjectURL(blob);
        const done = (d) => { res(d); URL.revokeObjectURL(u); };
        v.preload = 'metadata';
        v.onloadedmetadata = () => done({ width: v.videoWidth, height: v.videoHeight });
        v.onerror = () => done({});
        v.src = u;
        return;
      }
      if (!/^image\//.test(blob.type)) return res({});
      const img = new Image();
      const u = URL.createObjectURL(blob);
      img.onload = () => { res({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(u); };
      img.onerror = () => { res({}); URL.revokeObjectURL(u); };
      img.src = u;
    });
  },
  async add(fileList, campaignId, o = {}) {
    const c = Store.campaign(campaignId);
    if (!c) { toast('Choose a campaign first.'); return []; }
    if (!Store.guard(c.brandId)) return [];
    // o.inline: images placed in the Body text, not design files.
    const files = o.ref ? fileList : o.inline ? fileList.filter((f) => /^image\//.test(f.type)) : fileList.filter((f) => this.isAccepted(f));
    const busy = o.inline && Cloud.on && files.length ? toast(`Adding ${files.length > 1 ? `${files.length} images` : 'image'}…`, { duration: 60000 }) : null;
    const skipped = fileList.length - files.length;
    const added = [];
    let order = (o.ref ? Store.refs(campaignId) : Store.assets(campaignId)).length;
    for (const f of files) {
      const type = f.type || (/\.html?$/i.test(f.name) ? 'text/html' : /\.mp4$/i.test(f.name) ? 'video/mp4' : /\.mov$/i.test(f.name) ? 'video/quicktime' : /\.webm$/i.test(f.name) ? 'video/webm' : 'application/octet-stream');
      const blob = f.type ? f : new Blob([await f.arrayBuffer()], { type });
      const id = uid('a');
      let path = null;
      if (Cloud.on) {
        try { path = await Cloud.upload(blob, c.brandId, id); } catch (e) { toast(e.message || `Couldn't upload ${f.name}.`); break; }
      } else {
        try { await Files.put(id, blob); } catch (e) { toast(`Couldn't save ${f.name}.`); continue; }
      }
      const d = await this.dims(blob);
      const a = { id, brandId: c.brandId, campaignId, name: f.name, type, size: f.size, width: d.width || null, height: d.height || null, uploadedAt: new Date().toISOString(), uploadedBy: Store.meId, order: order++ };
      if (path) a.path = path;
      if (o.ref) a.ref = true;
      if (o.inline) a.inline = true;
      if (o.variant === 'B') a.variant = 'B';
      Store.s.assets.push(a);
      added.push(a);
    }
    if (busy) busy();
    if (added.length && o.inline) Store.commit('assets');
    else if (added.length) {
      Store.log('upload', { brandId: c.brandId, campaignId, count: added.length });
      Store.commit('assets');
      toast(o.ref ? `Added ${plural(added.length, 'file')} to the visual direction` : `Uploaded ${plural(added.length, 'file')} to ${c.title || 'Untitled'}${o.variant ? ` · Version ${o.variant}` : ''}`, { icon: 'check' });
    }
    if (skipped) toast(o.inline ? 'Only images can go in the body text.' : `${plural(skipped, 'file')} skipped. Use PNG, JPG, GIF, WebP, SVG, MP4 or HTML.`);
    return added;
  },
  /** Brand Library: any file type, kept on the brand rather than a campaign. o.kind: the shelf being viewed. */
  async addLib(fileList, o = {}) {
    const b = Store.brand();
    if (!b || !Store.guard(b.id)) return [];
    const MAX = 50 * 1024 * 1024;
    const added = [];
    let big = 0;
    const done = Cloud.on ? toast(`Uploading ${plural(fileList.length, 'file')}…`, { duration: 120000 }) : null;
    for (const f of fileList) {
      if (Cloud.on && f.size > MAX) { big++; continue; }
      const type = f.type || Library.mime(f.name);
      const blob = f.type ? f : new Blob([await f.arrayBuffer()], { type });
      const id = uid('a');
      let path = null;
      if (Cloud.on) {
        try { path = await Cloud.upload(blob, b.id, id); } catch (e) { toast(e.message || `Couldn't upload ${f.name}.`); break; }
      } else {
        try { await Files.put(id, blob); } catch (e) { toast(`Couldn't save ${f.name}.`); continue; }
      }
      const d = await this.dims(blob);
      const guess = Library.guess(f.name, type);
      // Uploading while viewing a shelf files it there, if the file fits that shelf.
      const fits = { image: /^image\//.test(type) && guess !== 'gif', logo: /^image\//.test(type), guide: true, other: true }[o.kind];
      const a = { id, brandId: b.id, campaignId: null, lib: true, kind: fits ? o.kind : guess, name: f.name, type, size: f.size, width: d.width || null, height: d.height || null, uploadedAt: new Date().toISOString(), uploadedBy: Store.meId, order: 0 };
      if (path) a.path = path;
      Store.s.assets.push(a);
      added.push(a);
    }
    if (done) done();
    if (added.length) {
      Store.log('library', { brandId: b.id, count: added.length });
      Store.commit('assets');
      toast(`Added ${plural(added.length, 'file')} to the Brand Library`, { icon: 'check' });
    }
    if (big) toast(`${plural(big, 'file')} skipped: each file can be up to 50 MB.`);
    return added;
  },
  readImageDataURL(file, max = 256) {
    return new Promise((res, rej) => {
      const img = new Image();
      const u = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * s)), hh = Math.max(1, Math.round(img.naturalHeight * s));
        const cv = document.createElement('canvas');
        const side = Math.min(w, hh);
        cv.width = side; cv.height = side;
        cv.getContext('2d').drawImage(img, (w - side) / -2, (hh - side) / -2, w, hh);
        URL.revokeObjectURL(u);
        res(cv.toDataURL('image/png'));
      };
      img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Unreadable image')); };
      img.src = u;
    });
  },
  pickImage(cb) {
    const input = document.getElementById('file-input');
    input.accept = 'image/*';
    input.value = '';
    input.onchange = async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      try { cb(await this.readImageDataURL(f)); } catch (e) { toast('That image could not be read.'); }
    };
    input.click();
  },
};

/* ---------- Seed content ---------- */
const Seed = {
  ui() {
    return { device: 'desktop', dark: false, gview: 'message', todoView: 'table', calMonth: Dates.today().slice(0, 7), showResolved: false, previewCampaignId: null, previewSource: 'design', todoSort: 'date' };
  },
  state() {
    const T = Dates.today();
    const d = (n) => Dates.add(T, n);
    const people = [
      { id: 'me', name: 'Alex Morgan', role: 'Email Designer', email: 'alex@proofstudio.co', color: '#0071e3', avatar: null },
      { id: 'u_maya', name: 'Maya Chen', role: 'Email Marketing Lead', email: 'maya@proofstudio.co', color: '#bf5af2', avatar: null },
      { id: 'u_jordan', name: 'Jordan Lee', role: 'Brand Director', email: 'jordan@proofstudio.co', color: '#ff9f0a', avatar: null },
    ];
    const brands = [
      { id: 'b_north', name: 'Northwind Coffee', senderName: 'Northwind Coffee', email: 'hello@northwindcoffee.co', replyTo: 'care@northwindcoffee.co', website: 'northwindcoffee.co', industry: 'Food & beverage', color: '#7a4a2b', timezone: 'America/Los_Angeles', sendTime: '09:00', address: '1180 Alder Street, Portland, OR 97205', description: 'Small-batch roaster working directly with farms in Colombia, Ethiopia and Guatemala.', avatar: null },
      { id: 'b_lumen', name: 'Lumen Skin', senderName: 'Lumen', email: 'hi@lumenskin.com', replyTo: 'help@lumenskin.com', website: 'lumenskin.com', industry: 'Beauty & skincare', color: '#b0625a', timezone: 'America/New_York', sendTime: '10:00', address: '22 Mercer Street, New York, NY 10013', description: 'Barrier-first skincare with short ingredient lists.', avatar: null },
      { id: 'b_atlas', name: 'Atlas Outdoor', senderName: 'Atlas Outdoor', email: 'team@atlasoutdoor.com', replyTo: 'support@atlasoutdoor.com', website: 'atlasoutdoor.com', industry: 'Outdoor & apparel', color: '#2f5d50', timezone: 'America/Denver', sendTime: '08:00', address: '410 Pearl Street, Boulder, CO 80302', description: 'Technical layers and packs built to be repaired, not replaced.', avatar: null },
    ];
    const C = (o) => Object.assign({ id: uid('c'), status: 'todo', priority: 'medium', sendTime: '09:00', subheadline: '', createdAt: new Date().toISOString() }, o);
    const campaigns = [
      C({ id: 'c_cyber', brandId: 'b_north', title: 'Cyber Week Extended', status: 'sent', priority: 'high', sendDate: d(-14), subject: 'Cyber Week, extended through Sunday', preheader: '25% off every bag and brewer. No code needed.', banner: '25% off sitewide · Ends Sunday', headline: 'One more weekend.', subheadline: 'We extended Cyber Week so you could stock up properly.', body: 'Every bag, every brewer and every gift set is 25% off through Sunday at midnight.\n\nPrices are already marked down, so there is nothing to enter at checkout.', cta: 'Shop the sale' }),
      C({ id: 'c_winter', brandId: 'b_north', title: 'Winter Blend Launch', status: 'sent', priority: 'medium', sendDate: d(-7), subject: 'Meet Winter Blend: dark chocolate and cedar', preheader: 'Our coldest-month roast is back for a limited run.', banner: 'New · Limited seasonal roast', headline: 'Winter Blend is back.', subheadline: 'Dark chocolate, cedar and a long, warm finish.', body: 'We roast it once a year, the week the first frost reaches our partner farms in Huila. It sells out every season, so we kept a little more back this time.\n\nNot much more.', cta: 'Get Winter Blend' }),
      C({ id: 'c_gift', brandId: 'b_north', title: 'Holiday Gift Guide', status: 'review', priority: 'high', sendDate: d(2), subject: 'Gifts for every coffee lover on your list', preheader: 'Curated sets from $24. Free shipping through Dec 20.', banner: 'Free shipping on orders $35+ · Through Dec 20', headline: 'The Gift Guide', subheadline: 'Twelve picks for the people who take their coffee seriously.', body: 'From a starter pour-over kit to a year of single-origin deliveries, every gift in this year\'s guide was chosen by our roasting team.\n\nEach one ships in a recyclable box with a handwritten note card.', cta: 'Shop the guide' }),
      C({ id: 'c_ship', brandId: 'b_north', title: 'Last Shipping Day', status: 'progress', priority: 'high', sendDate: d(4), subject: 'Last call: order by Sunday for delivery by the 24th', preheader: 'Standard shipping cutoff is Dec 20 at 11:59 PM.', banner: 'Order by Dec 20 for Christmas delivery', headline: 'Still time. Just.', subheadline: 'Order by Sunday night and it arrives before the 24th.', body: 'Our final standard shipping cutoff is Sunday, December 20 at 11:59 PM.\n\nAfter that, digital gift cards are delivered instantly, any time.', cta: 'Order now' }),
      C({ id: 'c_brew', brandId: 'b_north', title: 'Pour-over Brew Guide', status: 'approved', priority: 'medium', sendDate: d(7), subject: 'The four-minute pour-over, step by step', preheader: 'Better coffee at home with one simple ratio.', banner: 'Brew guide · No. 12', headline: 'The four-minute pour-over.', subheadline: 'One ratio, one kettle and about four minutes.', body: 'Start with 22 grams of coffee, ground like coarse sand, and 350 grams of water just off the boil.\n\nBloom for 45 seconds, then pour in slow circles until you reach your total. That is it.', cta: 'Read the full guide' }),
      C({ id: 'c_year', brandId: 'b_north', title: 'Year in Coffee', status: 'todo', priority: 'medium', sendDate: d(13), subject: 'Your 2026, in cups', preheader: 'The roasts you loved most, and a thank-you from us.', banner: 'Your year in coffee', headline: '2026, in cups.', subheadline: '', body: 'You tried new origins, came back to old favourites and brewed more than ever.\n\nHere is the year, by the numbers.', cta: 'See your recap' }),
      C({ id: 'c_sub', brandId: 'b_north', title: 'New Year Subscription', status: 'todo', priority: 'low', sendDate: d(17), subject: 'Fresh coffee every two weeks, starting now', preheader: '20% off your first three subscription deliveries.', banner: 'New year offer · 20% off', headline: 'Start the year well stocked.', subheadline: 'Roasted to order, delivered every two weeks.', body: 'Pick a roast or let us choose. Skip, swap or pause whenever you like.', cta: 'Start a subscription' }),
      C({ id: 'c_barrier', brandId: 'b_lumen', title: 'Winter Barrier Kit', status: 'review', priority: 'high', sendTime: '10:00', sendDate: d(1), subject: 'Dry, tight skin? This is the kit.', preheader: 'Three steps to calm winter skin, now in one set.', banner: 'New kit · Free travel sizes over $60', headline: 'Built for the cold.', subheadline: 'Cleanser, serum and balm that work together.', body: 'Cold air and indoor heat pull moisture from skin faster than any other season.\n\nThe Barrier Kit replaces it, in three steps and about ninety seconds.', cta: 'Shop the kit' }),
      C({ id: 'c_restock', brandId: 'b_lumen', title: 'Holiday Sets Restock', status: 'progress', priority: 'medium', sendTime: '10:00', sendDate: d(5), subject: 'They are back (for now)', preheader: 'The Glow Set and Calm Set are restocked.', banner: 'Restocked · Limited quantities', headline: 'Back in stock.', subheadline: 'Two of our most-gifted sets, restocked once.', body: 'We found a few more boxes. When these are gone, they are gone until next year.', cta: 'Shop sets' }),
      C({ id: 'c_ritual', brandId: 'b_lumen', title: 'New Year Ritual', status: 'todo', priority: 'low', sendTime: '10:00', sendDate: d(15), subject: 'A simpler routine for the new year', preheader: 'Fewer steps, better skin. Here is how.', banner: 'The three-step routine', headline: 'Do less, better.', subheadline: '', body: 'Most routines have too many steps. Ours has three.', cta: 'Build your routine' }),
      C({ id: 'c_snow', brandId: 'b_atlas', title: 'Gear Up for Snow', status: 'progress', priority: 'high', sendTime: '08:00', sendDate: d(3), subject: 'Fresh snow this weekend. Are you ready?', preheader: 'Insulated layers, shells and packs for the first big storm.', banner: 'Free repairs for life on every jacket', headline: 'First tracks start here.', subheadline: 'Layers tested at 11,000 feet.', body: 'A storm is rolling into the Rockies this weekend. Here is what our team is packing.', cta: 'Shop winter layers' }),
      C({ id: 'c_clear', brandId: 'b_atlas', title: 'Year-End Clearance', status: 'todo', priority: 'medium', sendTime: '08:00', sendDate: d(9), subject: 'Up to 40% off last season\'s colors', preheader: 'Same gear, older colorways. While sizes last.', banner: 'Up to 40% off · Final sale', headline: 'Same gear. Better price.', subheadline: '', body: 'Every piece in clearance is current construction in last season\'s colors.', cta: 'Shop clearance' }),
    ];
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const comments = [
      { id: 'm_1', campaignId: 'c_gift', surface: 'desktop', view: 'message', x: 0.5, y: 582, w: 0, h: 0, authorId: 'u_maya', createdAt: ago(20), resolved: false,
        text: 'Headline feels tight against the hero. Can we add about 16px above it?',
        reactions: { '👍': ['u_jordan'] },
        replies: [{ id: 'r_1', authorId: 'me', text: 'Good call. Updating in v3 this afternoon.', createdAt: ago(18), reactions: {} }] },
      { id: 'm_2', campaignId: 'c_gift', surface: 'desktop', view: 'message', x: 0.188, y: 876, w: 0.305, h: 300, authorId: 'u_jordan', createdAt: ago(6), resolved: false,
        text: 'Swap the Starter Kit for the Gift Card in this slot. Gift cards convert better in the last week.',
        reactions: {}, replies: [] },
      { id: 'm_3', campaignId: 'c_gift', surface: 'phone', view: 'message', x: 0.6, y: 528, w: 0, h: 0, authorId: 'u_maya', createdAt: ago(3), resolved: false,
        text: 'The CTA is about 30px tall on iPhone. Can it be a bit bigger for thumbs?',
        reactions: { '👀': ['me'] }, replies: [] },
      { id: 'm_4', campaignId: 'c_gift', surface: 'desktop', view: 'inbox', x: 0.42, y: 20, w: 0, h: 0, authorId: 'u_maya', createdAt: ago(30), resolved: true,
        text: 'Preview text was cut off. Shortened to fit, looks good now.',
        reactions: { '✅': ['me'] }, replies: [] },
    ];
    brands[0].members = { me: 'admin', u_maya: 'member', u_jordan: 'admin' };
    brands[1].members = { me: 'admin', u_maya: 'admin' };
    brands[2].members = { me: 'member', u_jordan: 'admin' };
    brands.forEach((b) => { b.open = true; });
    const activity = [
      { id: 'n_1', type: 'comment', actor: 'u_maya', brandId: 'b_north', campaignId: 'c_gift', ref: 'm_3', text: comments[2].text, at: ago(3) },
      { id: 'n_2', type: 'comment', actor: 'u_jordan', brandId: 'b_north', campaignId: 'c_gift', ref: 'm_2', text: comments[1].text, at: ago(6) },
      { id: 'n_3', type: 'status', actor: 'u_maya', brandId: 'b_north', campaignId: 'c_gift', status: 'review', at: ago(8) },
      { id: 'n_4', type: 'task', actor: 'u_jordan', brandId: 'b_north', campaignId: 'c_sub', at: ago(26) },
    ];
    comments.forEach((m) => { m.brandId = 'b_north'; });
    return { version: 2, activeBrandId: 'b_north', people, brands, campaigns, assets: [], comments, activity, ui: this.ui() };
  },
  /** Bring a state saved by an older version of Proof up to date. */
  migrate(s) {
    if (!s.people) { s.people = s.users || []; delete s.users; }
    if (!s.activity) s.activity = [];
    s.brands.forEach((b) => {
      if (!b.members) b.members = Object.fromEntries(s.people.map((u) => [u.id, u.id === 'me' ? 'admin' : 'member']));
      if (b.open === undefined) b.open = true;
    });
    s.comments.forEach((m) => { if (!m.brandId) { const c = s.campaigns.find((x) => x.id === m.campaignId); if (c) m.brandId = c.brandId; } });
  },
  /** One sample brand with campaigns and designs, for a new workspace. */
  sample() {
    const all = this.state();
    const map = {};
    const nid = (old, p) => (map[old] = map[old] || uid(p));
    const brand = Object.assign({}, all.brands[0], { id: nid('b_north', 'b'), members: undefined, open: true });
    delete brand.members;
    const campaigns = all.campaigns.filter((c) => c.brandId === 'b_north').map((c) => Object.assign({}, c, { id: nid(c.id, 'c'), brandId: brand.id }));
    const designs = [['c_gift', 'gift-guide_email_v2.svg', 'gifts'], ['c_brew', 'brew-guide-12_email.svg', 'guide'], ['c_winter', 'winter-blend_launch_final.svg', 'launch']];
    const assets = designs.map(([cid, name, seed], i) => {
      const c = campaigns.find((x) => x.id === map[cid]);
      return { id: uid('a'), brandId: brand.id, campaignId: c.id, name, type: 'image/svg+xml', size: 0, width: 600, height: designSVG(c, brand, seed).height, uploadedAt: new Date(Date.now() - 86400000 * (i + 1)).toISOString(), order: 0, seed };
    });
    return { brand, campaigns, assets };
  },
  async files(s) {
    const make = async (cid, name, variant) => {
      const c = s.campaigns.find((x) => x.id === cid);
      const b = s.brands.find((x) => x.id === c.brandId);
      const { svg, height } = designSVG(c, b, variant);
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const id = uid('a');
      try { await Files.put(id, blob); } catch (e) { return; }
      s.assets.push({ id, brandId: b.id, campaignId: cid, name, type: 'image/svg+xml', size: blob.size, width: 600, height, uploadedAt: new Date(Date.now() - 86400000 * (variant === 'guide' ? 1 : 2)).toISOString(), order: 0 });
    };
    await make('c_gift', 'gift-guide_email_v2.svg', 'gifts');
    await make('c_brew', 'brew-guide-12_email.svg', 'guide');
    await make('c_winter', 'winter-blend_launch_final.svg', 'launch');
  },
};

/* ---------- Seed design artwork (stands in for an exported email design) ---------- */
function designSVG(c, b, variant) {
  const F = "'Helvetica Neue', Helvetica, Arial, sans-serif";
  const brand = b.color;
  const tint = mixHex(brand, '#ffffff', 0.88);
  const tint2 = mixHex(brand, '#ffffff', 0.72);
  const deep = mixHex(brand, '#000000', 0.35);
  const x = (s) => esc(s);
  const wrap = (text, max) => {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = []; let cur = '';
    for (const w of words) { const n = cur ? `${cur} ${w}` : w; if (n.length > max && cur) { lines.push(cur); cur = w; } else cur = n; }
    if (cur) lines.push(cur);
    return lines;
  };
  const out = [];
  let y = 0;
  // Top strip
  out.push(`<rect width="600" height="40" fill="${brand}"/><text x="300" y="25" text-anchor="middle" font-family="${F}" font-size="11" font-weight="700" letter-spacing="1.6" fill="#ffffff">${x((c.banner || '').toUpperCase())}</text>`);
  y = 40;
  // Logo + nav
  out.push(`<text x="300" y="${y + 52}" text-anchor="middle" font-family="${F}" font-size="22" font-weight="700" letter-spacing="6" fill="#1d1d1f">${x(b.name.split(' ')[0].toUpperCase())}</text>`);
  out.push(`<text x="300" y="${y + 84}" text-anchor="middle" font-family="${F}" font-size="12" letter-spacing=".4" fill="#6e6e73">Coffee      Equipment      Gifts      Subscriptions</text>`);
  out.push(`<rect x="40" y="${y + 104}" width="520" height="1" fill="#e5e5ea"/>`);
  y += 125;
  // Hero still life
  const hy = y, hh = 400;
  out.push(`<rect x="0" y="${hy}" width="600" height="${hh}" fill="${tint}"/>`);
  out.push(`<circle cx="430" cy="${hy + 150}" r="104" fill="${tint2}"/>`);
  out.push(`<rect x="60" y="${hy + 342}" width="480" height="8" rx="4" fill="${brand}" opacity=".18"/>`);
  if (variant === 'guide') {
    out.push(`<path d="M190 ${hy + 120} h140 l-38 120 h-64 z" fill="#ffffff" stroke="${deep}" stroke-width="3"/>`);
    out.push(`<rect x="200" y="${hy + 240}" width="120" height="100" rx="10" fill="${brand}"/>`);
    out.push(`<path d="M360 ${hy + 210} q40 -60 80 0 v130 h-80 z" fill="${deep}"/><rect x="430" y="${hy + 236}" width="40" height="8" rx="4" fill="${deep}"/>`);
  } else {
    out.push(`<rect x="150" y="${hy + 130}" width="130" height="212" rx="14" fill="${brand}"/><rect x="172" y="${hy + 196}" width="86" height="74" rx="6" fill="#ffffff" opacity=".92"/><text x="215" y="${hy + 240}" text-anchor="middle" font-family="${F}" font-size="22" font-weight="700" fill="${brand}">${x(b.name[0])}</text>`);
    out.push(`<rect x="294" y="${hy + 176}" width="104" height="166" rx="12" fill="${deep}"/><rect x="312" y="${hy + 224}" width="68" height="54" rx="5" fill="#ffffff" opacity=".9"/>`);
    out.push(`<rect x="414" y="${hy + 262}" width="86" height="80" rx="12" fill="#ffffff"/><path d="M500 ${hy + 280} a20 20 0 0 1 0 40" fill="none" stroke="#ffffff" stroke-width="9"/>`);
    if (variant === 'gifts') out.push(`<rect x="150" y="${hy + 230}" width="130" height="14" fill="#ffffff" opacity=".55"/><rect x="208" y="${hy + 130}" width="14" height="212" fill="#ffffff" opacity=".55"/>`);
  }
  y = hy + hh + 64;
  // Headline + sub + CTA
  wrap(c.headline, 22).forEach((ln, i) => out.push(`<text x="300" y="${y + i * 50}" text-anchor="middle" font-family="${F}" font-size="44" font-weight="700" letter-spacing="-1.2" fill="#1d1d1f">${x(ln)}</text>`));
  y += wrap(c.headline, 22).length * 50 + 6;
  const sub = wrap(c.subheadline, 46);
  sub.forEach((ln, i) => out.push(`<text x="300" y="${y + i * 27}" text-anchor="middle" font-family="${F}" font-size="18" fill="#6e6e73">${x(ln)}</text>`));
  y += sub.length * 27 + 28;
  out.push(`<rect x="190" y="${y}" width="220" height="52" rx="26" fill="${brand}"/><text x="300" y="${y + 32}" text-anchor="middle" font-family="${F}" font-size="15" font-weight="700" fill="#ffffff">${x(c.cta)}</text>`);
  y += 52 + 64;
  if (variant === 'guide') {
    const steps = [['22 g coffee', 'Ground like coarse sand.'], ['350 g water', 'Just off the boil, about 94°C.'], ['Bloom 45 seconds', 'Wet all the grounds, then wait.'], ['Pour in circles', 'Slow and steady to your total.']];
    steps.forEach((s, i) => {
      const sy = y + i * 96;
      out.push(`<rect x="40" y="${sy}" width="520" height="80" rx="14" fill="${tint}"/><circle cx="84" cy="${sy + 40}" r="20" fill="${brand}"/><text x="84" y="${sy + 46}" text-anchor="middle" font-family="${F}" font-size="16" font-weight="700" fill="#ffffff">${i + 1}</text><text x="124" y="${sy + 36}" font-family="${F}" font-size="17" font-weight="700" fill="#1d1d1f">${x(s[0])}</text><text x="124" y="${sy + 58}" font-family="${F}" font-size="14" fill="#6e6e73">${x(s[1])}</text>`);
    });
    y += steps.length * 96 + 40;
  } else {
    const items = variant === 'launch'
      ? [['Winter Blend, 12 oz', '$19'], ['Winter Blend, 2 lb', '$42'], ['Winter Mug', '$28'], ['Brewing Set', '$64']]
      : [['Starter Kit', '$24'], ['Single-Origin Trio', '$48'], ['Ceramic Dripper Set', '$56'], ['Year of Coffee', '$240']];
    items.forEach((it, i) => {
      const cx = i % 2 === 0 ? 40 : 310, cy = y + Math.floor(i / 2) * 330;
      out.push(`<rect x="${cx}" y="${cy}" width="250" height="250" rx="16" fill="${tint}"/>`);
      if (i === 0) out.push(`<rect x="${cx + 80}" y="${cy + 60}" width="90" height="140" rx="10" fill="${brand}"/>`);
      if (i === 1) out.push(`<rect x="${cx + 48}" y="${cy + 90}" width="46" height="110" rx="8" fill="${brand}"/><rect x="${cx + 102}" y="${cy + 70}" width="46" height="130" rx="8" fill="${deep}"/><rect x="${cx + 156}" y="${cy + 90}" width="46" height="110" rx="8" fill="${tint2}"/>`);
      if (i === 2) out.push(`<path d="M${cx + 70} ${cy + 80} h110 l-30 90 h-50 z" fill="#ffffff" stroke="${deep}" stroke-width="3"/><rect x="${cx + 80}" y="${cy + 178}" width="90" height="26" rx="6" fill="${brand}"/>`);
      if (i === 3) out.push(`<rect x="${cx + 55}" y="${cy + 70}" width="140" height="110" rx="12" fill="#ffffff"/><rect x="${cx + 55}" y="${cy + 70}" width="140" height="30" rx="12" fill="${brand}"/><text x="${cx + 125}" y="${cy + 152}" text-anchor="middle" font-family="${F}" font-size="34" font-weight="700" fill="${brand}">12</text>`);
      out.push(`<text x="${cx}" y="${cy + 280}" font-family="${F}" font-size="16" font-weight="700" fill="#1d1d1f">${x(it[0])}</text><text x="${cx}" y="${cy + 302}" font-family="${F}" font-size="14" fill="#6e6e73">${x(it[1])}</text>`);
    });
    y += 2 * 330 + 30;
  }
  // Footer
  out.push(`<rect x="0" y="${y}" width="600" height="190" fill="#f5f5f7"/>`);
  out.push(`<text x="300" y="${y + 52}" text-anchor="middle" font-family="${F}" font-size="15" font-weight="700" letter-spacing="4" fill="#1d1d1f">${x(b.name.split(' ')[0].toUpperCase())}</text>`);
  out.push(`<text x="300" y="${y + 84}" text-anchor="middle" font-family="${F}" font-size="12" fill="#86868b">${x(b.address)}</text>`);
  out.push(`<text x="300" y="${y + 108}" text-anchor="middle" font-family="${F}" font-size="12" fill="#86868b">You're receiving this because you signed up at ${x(b.website)}.</text>`);
  out.push(`<text x="300" y="${y + 136}" text-anchor="middle" font-family="${F}" font-size="12" fill="#6e6e73" text-decoration="underline">Unsubscribe   ·   Preferences   ·   View in browser</text>`);
  y += 190;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${y}" viewBox="0 0 600 ${y}"><rect width="600" height="${y}" fill="#ffffff"/>${out.join('')}</svg>`;
  return { svg, height: y };
}

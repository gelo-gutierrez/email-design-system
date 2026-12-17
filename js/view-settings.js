'use strict';
/* ==========================================================================
   Account Settings: brands (switch, edit, add, delete), profile, team
   ========================================================================== */

const SettingsView = (() => {
  let main = null, root = null, sel = null;
  const TZ = (() => {
    try { return Intl.supportedValuesOf('timeZone'); } catch (e) { return ['America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'Europe/London', 'Europe/Paris', 'Asia/Manila', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'UTC']; }
  })();
  const syncSidebar = debounce(() => App.renderSidebar(), 120);

  function render(m) {
    main = m;
    if (/profile/.test(location.hash)) { sel = 'profile'; history.replaceState(null, '', '#/settings'); }
    if (!sel || (sel !== 'profile' && !Store.brand(sel))) sel = Store.s.activeBrandId;
    const me = Store.me();
    const brands = Store.myBrands();
    const others = Store.s.brands.filter((b) => !Store.isMember(b.id)).sort((a, b) => a.name.localeCompare(b.name));
    main.innerHTML = `<div class="settings">
      <header class="page-head"><div><h1 class="page-title">Account Settings</h1><p class="page-sub">Your profile, brands and the people on each team</p></div></header>
      <div class="set-layout">
        <nav class="set-nav" aria-label="Settings sections">
          <div class="set-nav-h">You</div>
          <button type="button" class="set-nav-i${sel === 'profile' ? ' on' : ''}" data-sel="profile">${avatar(me, 32)}<span class="set-nav-t"><b>${esc(me.name)}</b><span>${esc(me.role || 'Profile')}</span></span></button>
          <div class="set-nav-h">Your brands<span>${brands.length}</span></div>
          ${brands.map((b) => `<button type="button" class="set-nav-i${sel === b.id ? ' on' : ''}" data-sel="${esc(b.id)}" title="Switch to ${esc(b.name)}">${avatar(b, 32, { square: true, max: 1 })}<span class="set-nav-t"><b>${esc(b.name)}</b><span>${esc(plural(Object.keys(b.members || {}).length, 'person', 'people'))} · ${roleLabel(Store.teamRole(b.id))}</span></span>${b.id === Store.s.activeBrandId ? '<span class="badge">Active</span>' : ''}</button>`).join('')}
          ${Store.isOwner() ? `<button type="button" class="set-nav-add" data-add-brand>${icon('plus', 15)}Add brand</button>` : ''}
          ${others.length ? `<div class="set-nav-h">Other brands<span>${others.length}</span></div>
          ${others.map((b) => `<button type="button" class="set-nav-i dim${sel === b.id ? ' on' : ''}" data-sel="${esc(b.id)}">${avatar(b, 32, { square: true, max: 1 })}<span class="set-nav-t"><b>${esc(b.name)}</b><span>${b.open || Store.isOwner() ? 'Open to join' : 'Invite only'}</span></span></button>`).join('')}` : ''}
        </nav>
        <section class="set-detail">${sel === 'profile' ? profile() : brandDetail(Store.brand(sel))}</section>
      </div>
    </div>`;
    root = main.firstElementChild;
    // Clients see the brand's details but can't change them.
    if (sel !== 'profile' && Store.isClient(sel)) $$('[data-bf], [data-color], [data-hex]', root).forEach((n) => { n.disabled = true; });
    bind();
  }

  const row = (label, inner, o = {}) => `<label class="row${o.stack ? ' stack' : ''}"><span class="row-k">${label}</span><span class="row-v">${inner}</span></label>`;
  const inp = (attr, f, v, o = {}) => `<input class="row-in" ${attr}="${f}" type="${o.type || 'text'}" value="${esc(v || '')}" placeholder="${esc(o.ph || '')}" autocomplete="off" spellcheck="false">`;

  function teamSection(b) {
    const manage = Store.canManage(b.id);
    const mine = Store.isMember(b.id);
    const team = Store.members(b.id);
    const admins = team.filter((u) => u.teamRole === 'admin').length;
    return `
      <h3 class="group-title" id="team">Team<span class="group-count">${plural(team.length, 'person', 'people')}</span></h3>
      <div class="group">
        ${team.map((u) => {
          const isMe = u.id === Store.meId;
          const lastAdmin = u.teamRole === 'admin' && admins < 2;
          const raw = Store.s.people.find((p) => p.id === u.id);
          const pending = Cloud.on && !isMe && !(raw && raw.name);
          return `<div class="row member${pending ? ' pending' : ''}">${avatar(u, 30)}<span class="member-t"><b>${esc(pending && u.email ? u.email : u.name)}${isMe ? ' <span class="muted">(you)</span>' : ''}</b><span>${pending ? `<span class="member-invited">${icon('envelope', 12)}Invite sent</span> · hasn’t joined yet` : esc(u.role || u.email || '')}</span></span>
            ${pending && manage && u.email ? `<button type="button" class="btn btn-ghost sm" data-resend="${esc(u.email)}" data-resend-role="${esc(u.teamRole)}">Resend</button>` : ''}
            ${manage && !lastAdmin ? `<span class="select-wrap bare sm"><select class="row-sel" data-team-role="${esc(u.id)}" aria-label="Team role for ${esc(u.name)}"><option value="admin"${u.teamRole === 'admin' ? ' selected' : ''}>Admin</option><option value="member"${u.teamRole === 'member' ? ' selected' : ''}>Member</option><option value="client"${u.teamRole === 'client' ? ' selected' : ''}>Client</option></select>${icon('chevronUpDown', 12)}</span>` : `<span class="member-role">${roleLabel(u.teamRole)}</span>`}
            ${Cloud.on && manage && !isMe ? `<button type="button" class="icon-btn sm" data-signin-link="${esc(u.id)}" aria-label="Sign-in link for ${esc(u.name)}" title="Make a sign-in link">${icon('share', 15)}</button>` : ''}
            ${(manage || isMe) && !lastAdmin ? `<button type="button" class="icon-btn sm" data-rm-member="${esc(u.id)}" aria-label="${isMe ? 'Leave this team' : `Remove ${esc(u.name)}`}" title="${isMe ? 'Leave team' : 'Remove from team'}">${icon(isMe ? 'signOut' : 'x', 15)}</button>` : '<span class="member-sp"></span>'}
          </div>`;
        }).join('')}
        ${manage ? `<form class="row member-add" data-invite autocomplete="off">
          <span class="member-add-in"><input class="row-in" name="who" placeholder="Add by name or email" aria-label="Add a person by name or email" autocomplete="off"></span>
          <span class="select-wrap bare sm"><select class="row-sel" name="role" aria-label="Team role" title="Client: can view, comment and download, but not edit"><option value="member">Member</option><option value="admin">Admin</option><option value="client">Client</option></select>${icon('chevronUpDown', 12)}</span>
          <button type="submit" class="btn btn-secondary sm">${icon('plus', 14)}${Cloud.on ? 'Invite' : 'Add'}</button>
        </form>` : ''}
        ${manage && Cloud.on ? Cloud.waiting.map((w) => `<div class="row member pending">${avatar({ name: w.email }, 30)}<span class="member-t"><b>${esc(w.email)}</b><span>Signed up, not on a team yet</span></span><button type="button" class="btn btn-secondary sm" data-adopt="${esc(w.email)}" aria-label="Add ${esc(w.email)} to ${esc(b.name)}">${icon('plus', 14)}Add</button></div>`).join('') : ''}
      </div>
      <p class="group-note">${manage
        ? (Cloud.on ? 'Inviting emails them a link to join this brand; it creates their account if they don’t have one. Only this team can see the brand’s campaigns, files and comments. Admins manage the team, members do the work, and clients can view, comment and download.' : 'Admins manage the team, members do the work, and clients can view, comment and download. Only this team sees the brand’s campaigns, files and comments.')
        : mine ? 'Only admins can change who’s on this team.' : ''}</p>`;
  }

  function joinBanner(b) {
    const can = b.open || Store.isOwner();
    return `<div class="join-banner">${icon(can ? 'users' : 'lock', 18)}<span><b>You’re not on this team.</b> ${can ? 'Join to see its campaigns, files and comments.' : 'It’s invite only. Ask one of its admins to add you.'}</span>${can ? `<button type="button" class="btn btn-primary sm" data-join="${esc(b.id)}">Join team</button>` : ''}</div>`;
  }

  function brandDetail(b) {
    if (!Store.isMember(b.id)) {
      return `<div class="set-hero"><div class="set-photo">${avatar(b, 76, { square: true, max: 1 })}</div><div class="set-hero-t"><h2>${esc(b.name)}</h2><p>${esc(b.industry || 'Brand')}${b.website ? ` · ${esc(b.website)}` : ''}</p></div></div>
        ${joinBanner(b)}
        <h3 class="group-title">Team<span class="group-count">${plural(Store.members(b.id).length, 'person', 'people')}</span></h3>
        <div class="group">${Store.members(b.id).map((u) => `<div class="row member">${avatar(u, 30)}<span class="member-t"><b>${esc(u.name)}</b><span>${esc(u.role || '')}</span></span><span class="member-role">${roleLabel(u.teamRole)}</span></div>`).join('') || '<div class="row muted">Nobody yet</div>'}</div>`;
    }
    const manage = Store.canManage(b.id);
    return `
      <div class="set-hero">
        <div class="set-photo">${avatar(b, 76, { square: true, max: 1 })}<button type="button" class="set-photo-btn" data-photo aria-label="Change brand photo">${icon('pencil', 14)}</button></div>
        <div class="set-hero-t">
          <h2 data-live="name">${esc(b.name)}</h2>
          <p>${esc(b.industry || 'Brand')}${b.website ? ` · ${esc(b.website)}` : ''}</p>
          <div class="set-hero-acts"><button type="button" class="btn btn-secondary sm" data-photo>${icon('upload', 14)}${b.avatar ? 'Change photo' : 'Upload photo'}</button>${b.avatar ? '<button type="button" class="btn btn-ghost sm" data-photo-rm>Remove</button>' : ''}</div>
        </div>
      </div>
      <h3 class="group-title">Brand</h3>
      <div class="group">
        ${row('Brand name', inp('data-bf', 'name', b.name, { ph: 'Brand name' }))}
        ${row('Industry', inp('data-bf', 'industry', b.industry, { ph: 'e.g. Food & beverage' }))}
        ${row('Website', inp('data-bf', 'website', b.website, { ph: 'brand.com' }))}
        ${row('Brand color', `<span class="color-in"><input type="color" data-color value="${esc(isHex(b.color) ? b.color : '#1d1d1f')}" aria-label="Pick brand color"><input class="row-in mono" data-hex value="${esc(b.color)}" maxlength="7" aria-label="Brand color hex"></span>`)}
      </div>
      <h3 class="group-title">Sender</h3>
      <div class="group">
        ${row('Sender name', inp('data-bf', 'senderName', b.senderName, { ph: b.name }))}
        ${row('Sender email', inp('data-bf', 'email', b.email, { type: 'email', ph: 'hello@brand.com' }))}
        ${row('Reply-to', inp('data-bf', 'replyTo', b.replyTo, { type: 'email', ph: 'support@brand.com' }))}
      </div>
      <p class="group-note">The sender name, email and photo are what subscribers see in the Gmail preview.</p>
      <h3 class="group-title">Sending</h3>
      <div class="group">
        ${row('Time zone', `<span class="select-wrap bare"><select class="row-sel" data-bf="timezone">${TZ.map((z) => `<option${z === b.timezone ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select>${icon('chevronUpDown', 13)}</span>`)}
        ${row('Default send time', `<span class="select-wrap bare"><select class="row-sel" data-bf="sendTime">${TIMES.map((t) => `<option value="${t}"${t === b.sendTime ? ' selected' : ''}>${Dates.time12(t)}</option>`).join('')}</select>${icon('chevronUpDown', 13)}</span>`)}
        ${row('Mailing address', inp('data-bf', 'address', b.address, { ph: 'Shown in the email footer' }))}
      </div>
      <h3 class="group-title">About</h3>
      <div class="group"><textarea class="row-ta" data-bf="description" rows="3" placeholder="Voice, audience, anything the team should know.">${esc(b.description || '')}</textarea></div>
      ${teamSection(b)}
      ${Store.isOwner() ? `<div class="group group-danger">
        <button type="button" class="row-btn danger" data-del-brand>${icon('trash', 16)}Delete brand</button>
      </div>
      <p class="group-note">Deleting removes this brand’s campaigns, comments and uploaded files for everyone on the team.</p>` : ''}`;
  }

  function profile() {
    const me = Store.me();
    const teams = Store.myBrands();
    return `
      <div class="set-hero">
        <div class="set-photo round">${avatar(me, 76)}<button type="button" class="set-photo-btn" data-mephoto aria-label="Change your photo">${icon('pencil', 14)}</button></div>
        <div class="set-hero-t">
          <h2 data-live="me">${esc(me.name)}</h2>
          <p>${esc(me.role || '')}</p>
          <div class="set-hero-acts"><button type="button" class="btn btn-secondary sm" data-mephoto>${icon('upload', 14)}${me.avatar ? 'Change photo' : 'Upload photo'}</button>${me.avatar ? '<button type="button" class="btn btn-ghost sm" data-mephoto-rm>Remove</button>' : ''}</div>
        </div>
      </div>
      <h3 class="group-title">Profile</h3>
      <div class="group">
        ${row('Name', inp('data-uf', 'name', me.name, { ph: 'Your name' }))}
        ${row('Role', inp('data-uf', 'role', me.role, { ph: 'e.g. Email Designer' }))}
        ${Cloud.on ? row('Email', `<span class="row-static">${esc(Cloud.email)}</span>`) : row('Email', inp('data-uf', 'email', me.email, { type: 'email', ph: 'you@studio.com' }))}
      </div>
      <p class="group-note">Your name, role and photo are what teammates see on comments, tasks and the online list.</p>
      <h3 class="group-title">Your teams<span class="group-count">${teams.length}</span></h3>
      <div class="group">
        ${teams.map((b) => `<div class="row member">${avatar(b, 30, { square: true, max: 1 })}<span class="member-t"><b>${esc(b.name)}</b><span>${esc(plural(Object.keys(b.members || {}).length, 'person', 'people'))}</span></span><span class="member-role">${roleLabel(Store.teamRole(b.id))}</span><button type="button" class="btn btn-ghost sm" data-open-brand="${esc(b.id)}">Open</button></div>`).join('')}
        ${Store.isOwner() && Store.s.brands.length > teams.length ? `<button type="button" class="row-btn" data-joindlg>${icon('users', 16)}Join another team</button>` : ''}
      </div>
      ${Cloud.on ? `<div class="group"><button type="button" class="row-btn" data-mylink>${icon('qr', 16)}Sign in on another device</button></div>
      <div class="group" style="margin-top:12px"><button type="button" class="row-btn" data-signout>${icon('signOut', 16)}Sign out</button></div>` : ''}`;
  }

  function bind() {
    root.addEventListener('click', async (e) => {
      const t = e.target;
      const s = t.closest('[data-sel]');
      if (s) {
        sel = s.dataset.sel;
        if (sel !== 'profile' && sel !== Store.s.activeBrandId && Store.isMember(sel)) { App.switchBrand(sel); return; }
        render(main);
        return;
      }
      if (t.closest('[data-signout]')) { Cloud.signOut(); return; }
      if (t.closest('[data-mylink]')) { LinkDialog.forUser(Store.meId); return; }
      const ad = t.closest('[data-adopt]');
      if (ad) {
        ad.disabled = true; ad.textContent = 'Adding…';
        const r = await Cloud.invite(ad.dataset.adopt, sel, 'member');
        if (r.error) { ad.disabled = false; ad.innerHTML = `${icon('plus', 14)}Add`; toast(r.error); return; }
        toast(r.emailed ? `${ad.dataset.adopt} is on the team. We emailed them a link to join.` : `${ad.dataset.adopt} is on the team.`, { icon: 'check' });
        render(main);
        return;
      }
      const rs = t.closest('[data-resend]');
      if (rs) {
        rs.disabled = true; rs.textContent = 'Sending…';
        const r = await Cloud.invite(rs.dataset.resend, sel, rs.dataset.resendRole || 'member');
        if (r.error || !r.emailed) {
          rs.disabled = false; rs.textContent = 'Resend';
          if (r.error) toast(r.error);
          else LinkDialog.open({ title: `Invite ${rs.dataset.resend}`, lead: `${esc(r.emailError || 'The email couldn’t be sent.')} Send this link to <b>${esc(rs.dataset.resend)}</b> instead.`, link: r.link, note: 'Works once, for 7 days. Anyone with it can sign in as them, so only send it to them.' });
          return;
        }
        rs.textContent = 'Sent';
        toast(`Invite sent again to ${rs.dataset.resend}`, { icon: 'check' });
        return;
      }
      const sl = t.closest('[data-signin-link]');
      if (sl) { sl.disabled = true; await LinkDialog.forUser(sl.dataset.signinLink); sl.disabled = false; return; }
      if (t.closest('[data-joindlg]')) { JoinDialog.open(); return; }
      const ob = t.closest('[data-open-brand]');
      if (ob) { sel = ob.dataset.openBrand; if (sel !== Store.s.activeBrandId) App.switchBrand(sel); else render(main); return; }
      const jn = t.closest('[data-join]');
      if (jn) { jn.disabled = true; jn.textContent = 'Joining…'; if (await Store.joinBrand(jn.dataset.join)) { sel = jn.dataset.join; App.switchBrand(sel); toast('You joined the team', { icon: 'check' }); } else render(main); return; }
      const rmm = t.closest('[data-rm-member]');
      if (rmm) {
        const uidv = rmm.dataset.rmMember;
        const leaving = uidv === Store.meId;
        const u = Store.user(uidv);
        const ok = await confirmDialog(leaving
          ? { title: `Leave ${Store.brand(sel).name}?`, message: 'You’ll stop seeing this brand’s campaigns, files and comments until someone adds you back.', confirmLabel: 'Leave team' }
          : { title: `Remove ${u.name}?`, message: `${u.name} will stop seeing this brand’s campaigns, files and comments.`, confirmLabel: 'Remove' });
        if (ok && await Store.removeMember(sel, uidv)) toast(leaving ? 'You left the team' : `${u.name} removed`);
        return;
      }
      if (t.closest('[data-add-brand]')) { BrandDialog.open(); return; }
      const b = sel !== 'profile' ? Store.brand(sel) : null;
      if (t.closest('[data-photo]') && b) { Uploads.pickImage((url) => { Store.updateBrand(b.id, { avatar: url }); toast('Brand photo updated', { icon: 'check' }); }); return; }
      if (t.closest('[data-photo-rm]') && b) { Store.updateBrand(b.id, { avatar: null }); return; }
      if (t.closest('[data-mephoto]')) { Uploads.pickImage((url) => { Store.updateMe({ avatar: url }); toast('Photo updated', { icon: 'check' }); }); return; }
      if (t.closest('[data-mephoto-rm]')) { Store.updateMe({ avatar: null }); return; }
      if (t.closest('[data-del-brand]') && b) {
        const ok = await confirmDialog({ title: `Delete ${b.name}?`, message: 'This removes the brand with all of its campaigns, comments and uploaded files. This can’t be undone.', confirmLabel: 'Delete brand' });
        if (ok) { const name = b.name; Comments.detach(); Store.deleteBrand(b.id); sel = Store.s.activeBrandId; toast(`${name} deleted`); }
      }
    });
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.bf) {
        Store.updateBrand(sel, { [t.dataset.bf]: t.value }, { silent: true });
        if (t.dataset.bf === 'name') { const n = root.querySelector('[data-live="name"]'); if (n) n.textContent = t.value; const nav = root.querySelector(`[data-sel="${sel}"] b`); if (nav) nav.textContent = t.value; }
        syncSidebar();
      }
      if (t.dataset.uf) {
        Object.assign(Store.meRaw(), { [t.dataset.uf]: t.value });
        Store.commit('users', { silent: true });
        if (t.dataset.uf === 'name') { const n = root.querySelector('[data-live="me"]'); if (n) n.textContent = t.value; }
        syncSidebar();
      }
      if (t.matches('[data-color]')) { root.querySelector('[data-hex]').value = t.value; Store.updateBrand(sel, { color: t.value }, { silent: true }); syncSidebar(); }
      if (t.matches('[data-hex]')) {
        let v = t.value.trim();
        if (v && v[0] !== '#') v = `#${v}`;
        if (isHex(v)) { root.querySelector('[data-color]').value = v; Store.updateBrand(sel, { color: v }, { silent: true }); syncSidebar(); }
      }
    });
    root.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.matches('[data-color], [data-hex]') || t.dataset.bf === 'name') render(main);
      if (t.matches('[data-open]')) { Store.updateBrand(sel, { open: t.checked }); toast(t.checked ? 'Anyone in Proof can now join this team' : 'This team is now invite only'); }
      if (t.dataset.teamRole) { if (!(await Store.setMemberRole(sel, t.dataset.teamRole, t.value))) render(main); }
    });
    const who = root.querySelector('[data-invite] [name="who"]');
    if (who) { who.addEventListener('input', () => suggest(who)); who.addEventListener('focus', () => Cloud.warm()); }
    root.addEventListener('submit', async (e) => {
      if (!e.target.matches('[data-invite]')) return;
      e.preventDefault();
      const f = e.target;
      const q = f.who.value.trim();
      const role = f.role.value;
      if (!q) { f.who.focus(); return; }
      const hit = outside(q).find((u) => u.name.toLowerCase() === q.toLowerCase() || (u.email || '').toLowerCase() === q.toLowerCase());
      const btn = f.querySelector('[type="submit"]');
      if (hit) { if (await Store.addMember(sel, hit.id, role)) added(`${hit.name} added to the team`); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q)) {
        if (Cloud.on) { toast('Type their email address to invite someone new.'); return; }
        const palette = ['#34c759', '#ff375f', '#5e5ce6', '#64d2ff', '#ff9f0a', '#bf5af2', '#30b0c7'];
        const p = { id: uid('u'), name: q, role: '', email: '', color: palette[Store.s.people.length % palette.length], avatar: null };
        Store.s.people.push(p);
        await Store.addMember(sel, p.id, role);
        added(`${q} added to the team`);
        return;
      }
      if (!Cloud.on) {
        const p = { id: uid('u'), name: q.split('@')[0], role: '', email: q, color: '#5e5ce6', avatar: null };
        Store.s.people.push(p);
        await Store.addMember(sel, p.id, role);
        added(`${p.name} added to the team`);
        return;
      }
      btn.disabled = true;
      btn.innerHTML = 'Sending…';
      const r = await Cloud.invite(q, sel, role);
      if (r.error) { btn.disabled = false; btn.innerHTML = `${icon('plus', 14)}Invite`; toast(r.error); return; }
      Store.log('added', { brandId: sel, ref: r.userId });
      f.who.value = '';
      if (r.emailed) { added(`Invite sent to ${q}`); sentMark(); return; }
      render(main);
      LinkDialog.open({
        title: r.created ? `Invite ${q}` : `${Store.user(r.userId).name} is on the team`,
        lead: `${r.emailError ? `${esc(r.emailError)} ` : ''}Send this link to <b>${esc(q)}</b> (Slack, email, text). Opening it signs them in to Proof and puts them on ${esc(Store.brand(sel).name)}.`,
        link: r.link,
        note: 'Works once, for 7 days. Anyone with it can sign in as them, so only send it to them.',
      });
    });
  }

  /** After a redraw, the Invite button reads "Invite sent" for a moment. */
  function sentMark() {
    const b = root.querySelector('[data-invite] [type="submit"]');
    if (!b) return;
    b.classList.add('sent');
    b.innerHTML = `${icon('check', 14)}Invite sent`;
    const back = () => { if (!b.isConnected) return; b.classList.remove('sent'); b.innerHTML = `${icon('plus', 14)}Invite`; };
    setTimeout(back, 3000);
    const w = root.querySelector('[data-invite] [name="who"]');
    if (w) w.addEventListener('input', back, { once: true });
  }

  /** Redraw at once (the field still has focus), and keep the cursor there for the next person. */
  function added(msg) {
    toast(msg, { icon: 'check' });
    render(main);
    const w = root.querySelector('[data-invite] [name="who"]');
    if (w) w.focus();
  }

  /** Workspace people who aren't on the selected team yet. */
  function outside(q) {
    const b = Store.brand(sel);
    const term = String(q || '').toLowerCase();
    return Store.people().filter((u) => !(b.members || {})[u.id])
      .filter((u) => !term || u.name.toLowerCase().includes(term) || (u.email || '').toLowerCase().includes(term));
  }
  let sugPop = null;
  function suggest(input) {
    const list = outside(input.value).slice(0, 6);
    if (sugPop) { sugPop.close('refresh'); sugPop = null; }
    if (!input.value.trim() || !list.length) return;
    const el = h(`<div class="menu" role="listbox">${list.map((u) => `<button type="button" class="menu-item" data-pick="${esc(u.id)}" role="option">${avatar(u, 22)}<span class="menu-label">${esc(u.name)}<span class="menu-sub">${esc(u.email || u.role || '')}</span></span></button>`).join('')}</div>`);
    sugPop = Pop.open(input, el, { placement: 'bottom-start', className: 'pop-menu', offset: 6 });
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', async (e) => {
      const pk = e.target.closest('[data-pick]');
      if (!pk) return;
      const role = input.form.role.value;
      sugPop.close('select'); sugPop = null;
      const u = Store.user(pk.dataset.pick);
      if (await Store.addMember(sel, u.id, role)) added(`${u.name} added to the team`);
    });
  }

  let pending = false;
  function update(topic) {
    if (topic === 'ui' || topic === 'live' || topic === 'comments' || topic === 'campaigns' || topic === 'assets') return;
    // Don't rebuild under someone's cursor; catch up when they leave the field.
    const f = document.activeElement;
    if (root && f && root.contains(f) && /INPUT|TEXTAREA|SELECT/.test(f.tagName)) {
      if (!pending) { pending = true; root.addEventListener('focusout', () => { pending = false; setTimeout(() => { if (root && root.isConnected && !root.contains(document.activeElement)) render(main); }, 0); }, { once: true }); }
      return;
    }
    if (topic === 'brand') sel = sel === 'profile' ? sel : Store.s.activeBrandId;
    if (sel !== 'profile' && !Store.brand(sel)) sel = Store.s.activeBrandId;
    render(main);
  }
  return { render, update };
})();

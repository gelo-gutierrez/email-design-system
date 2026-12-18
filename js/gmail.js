'use strict';
/* ==========================================================================
   Gmail simulation: web (desktop), iPad app (tablet), iPhone app (phone)
   ========================================================================== */

const Gmail = (() => {
  const ms = (n, cls = '') => `<span class="msi ${cls}" aria-hidden="true">${n}</span>`;
  const LOGO = `<svg class="gm-logo-m" viewBox="52 42 88 66" aria-hidden="true"><path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6"/><path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15"/><path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2"/><path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92"/><path fill="#c5221f" d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2"/></svg>`;
  const IOS_SIGNAL = '<svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="7.5" width="3.2" height="4.5" rx="1"/><rect x="4.9" y="5.2" width="3.2" height="6.8" rx="1"/><rect x="9.8" y="2.7" width="3.2" height="9.3" rx="1"/><rect x="14.7" y="0" width="3.2" height="12" rx="1"/></svg>';
  const IOS_WIFI = '<svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 2.4c2.3 0 4.4.9 6 2.4l1.3-1.3A10.1 10.1 0 0 0 8 .6 10.1 10.1 0 0 0 .7 3.5L2 4.8a8.5 8.5 0 0 1 6-2.4zm0 3.5c1.4 0 2.6.5 3.6 1.4l1.3-1.3A7 7 0 0 0 8 4.1a7 7 0 0 0-4.9 1.9l1.3 1.3c1-.9 2.2-1.4 3.6-1.4zm0 3.4c-.6 0-1.1.2-1.5.6L8 11.4l1.5-1.5c-.4-.4-.9-.6-1.5-.6z"/></svg>';
  const IOS_BATT = '<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".38"/><rect x="2" y="2" width="20" height="9" rx="2.4" fill="currentColor"/><path d="M25 4.6v3.8c.8-.3 1.4-1.1 1.4-1.9S25.8 4.9 25 4.6z" fill="currentColor" opacity=".42"/></svg>';

  const FILLERS = [
    { id: 'f1', tab: 'primary', from: 'Riley Brooks', subject: 'Re: January shoot schedule', snippet: 'Works for me. I can take the Tuesday slot if we move the flat lays to the afternoon.', ago: 38, unread: true, color: '#e8710a' },
    { id: 'f2', tab: 'primary', from: 'Sam Patel', subject: 'Final assets for the landing page', snippet: 'Attached are the exported hero images in 1x and 2x. Let me know if you need WebP as well.', ago: 95, unread: true, color: '#188038', attach: 'hero-2x.png' },
    { id: 'f3', tab: 'primary', from: 'Morgan Ellis', subject: 'Copy edits on the welcome series', snippet: 'Left a few notes in the doc, mostly tightening email two. Looks great overall.', ago: 160, unread: false, color: '#9334e6' },
    { id: 'f4', tab: 'primary', from: 'Team Calendar', subject: 'Invitation: Campaign sync, Thursday 10 AM', snippet: 'You have been invited to the following event. Join with the link in the description.', ago: 310, unread: false, color: '#1a73e8' },
    { id: 'f5', tab: 'primary', from: 'Priya Nair', subject: 'Lunch next week?', snippet: 'It has been too long! Are you free Wednesday or Thursday around noon?', ago: 1200, unread: false, color: '#d93025' },
    { id: 'f6', tab: 'primary', from: 'Jamie Ortiz', subject: 'Photos from the offsite', snippet: 'Uploaded everything to the shared album. Some great candids in there.', ago: 1620, unread: false, color: '#12b5cb' },
    { id: 'f7', tab: 'primary', from: 'Studio Ops', subject: 'Invoice #1042 paid', snippet: 'Thanks! Payment of $2,400.00 was received. A receipt is attached for your records.', ago: 2940, unread: false, color: '#b06000', attach: 'receipt-1042.pdf' },
    { id: 'f8', tab: 'primary', from: 'Design Weekly', subject: 'Issue 214: Type that holds up at small sizes', snippet: 'This week: optical sizing, variable fonts in email and three newsletters doing it right.', ago: 4200, unread: false, color: '#c5221f' },
    { id: 'f9', tab: 'primary', from: 'Parcel Tracking', subject: 'Your package was delivered', snippet: 'Your order was left at the front door. Rate your delivery experience.', ago: 5760, unread: false, color: '#188038' },
    { id: 'f10', tab: 'primary', from: 'Casey Wu', subject: 'Re: Brand refresh feedback', snippet: 'Agree on the palette. The secondary green might sit too close to our success state.', ago: 7200, unread: false, color: '#9334e6' },
    { id: 'f11', tab: 'primary', from: 'Noah Kim', subject: 'Holiday schedule', snippet: 'Quick reminder that the studio closes from the 24th through the 1st.', ago: 8900, unread: false, color: '#1a73e8' },
    { id: 'p1', tab: 'promotions', from: 'Type Foundry Co.', subject: '20% off retail font licenses', snippet: 'Our winter sale runs through the end of the month.', ago: 50, unread: true, color: '#1a73e8' },
    { id: 'p2', tab: 'promotions', from: 'Paper & Ink', subject: 'New planners for 2027 are here', snippet: 'Dot grid, ruled and blank, in six colors.', ago: 200, unread: false, color: '#e8710a' },
    { id: 'p3', tab: 'promotions', from: 'Fieldhouse Goods', subject: 'Members get early access', snippet: 'Shop the winter collection a day before everyone else.', ago: 1560, unread: false, color: '#188038' },
    { id: 's1', tab: 'social', from: 'Portfolio Network', subject: 'You have 3 new followers', snippet: 'See who started following your work this week.', ago: 120, unread: true, color: '#d93025' },
    { id: 's2', tab: 'social', from: 'Community Forum', subject: 'New reply in “Dark mode email tips”', snippet: 'Great thread. One thing to add about transparent PNG logos on dark backgrounds.', ago: 1800, unread: false, color: '#12b5cb' },
    { id: 'u1', tab: 'updates', from: 'Cloud Storage', subject: 'You’re using 85% of your storage', snippet: 'Free up space or upgrade your plan to keep syncing files.', ago: 80, unread: true, color: '#1a73e8' },
    { id: 'u2', tab: 'updates', from: 'Account Security', subject: 'New sign-in on Mac', snippet: 'We noticed a new sign-in to your account. If this was you, no action is needed.', ago: 1320, unread: false, color: '#188038' },
  ];
  const TABS = [['primary', 'Primary', 'inbox'], ['promotions', 'Promotions', 'sell'], ['social', 'Social', 'group'], ['updates', 'Updates', 'info']];
  const NAV = [['inbox', 'Inbox', 'inbox'], ['starred', 'Starred', 'star'], ['snoozed', 'Snoozed', 'schedule'], ['sent', 'Sent', 'send'], ['drafts', 'Drafts', 'draft'], ['more', 'More', 'expand_more']];

  /* ---------- helpers ---------- */
  function baseDate(c) {
    const d = Dates.parse(c.sendDate);
    const [H, M] = (c.sendTime || '09:00').split(':').map(Number);
    d.setHours(H || 0, M || 0, 0, 0);
    return d;
  }
  function listTime(d, base) {
    if (d.toDateString() === base.toDateString()) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (d.getFullYear() === base.getFullYear()) return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' });
  }
  function msgTime(d) { return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function campRow(ctx) {
    const c = ctx.campaign, b = ctx.brand;
    return { id: 'campaign', from: b.senderName || b.name, email: b.email, subject: c.subject || '(no subject)', snippet: c.preheader || '', unread: true, color: b.color, avatar: b.avatar, date: baseDate(c) };
  }
  function rows(ctx, st, which) {
    const base = baseDate(ctx.campaign);
    const fill = FILLERS.map((f) => Object.assign({}, f, { date: new Date(base.getTime() - f.ago * 60000), email: `${f.from.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@mail.example` }));
    let list;
    if (which === 'starred') list = [campRow(ctx), ...fill].filter((r) => st.starred.has(r.id));
    else if (['primary', 'promotions', 'social', 'updates'].includes(which)) {
      list = fill.filter((f) => f.tab === which);
      if (which === 'primary' || which === 'promotions') list.unshift(campRow(ctx));
    } else list = [];
    if (st.q) { const q = st.q.toLowerCase(); list = list.filter((r) => `${r.from} ${r.subject} ${r.snippet}`.toLowerCase().includes(q)); }
    return list;
  }
  function findRow(ctx, id) {
    if (id === 'campaign') return campRow(ctx);
    const base = baseDate(ctx.campaign);
    const f = FILLERS.find((x) => x.id === id);
    return f ? Object.assign({}, f, { date: new Date(base.getTime() - f.ago * 60000), email: `${f.from.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@mail.example` }) : campRow(ctx);
  }
  function letterAv(r, size) {
    if (r.avatar) return `<span class="gm-av" style="width:${size}px;height:${size}px"><img src="${r.avatar}" alt=""></span>`;
    return `<span class="gm-av" style="width:${size}px;height:${size}px;background:${r.color};font-size:${Math.round(size * 0.45)}px">${esc((r.from || '?').trim()[0].toUpperCase())}</span>`;
  }
  function acct(ctx, size) {
    const u = ctx.account || { name: 'Me', color: '#5f6368' };
    if (u.avatar) return `<span class="gm-acct" style="width:${size}px;height:${size}px"><img src="${u.avatar}" alt=""></span>`;
    return `<span class="gm-acct" style="width:${size}px;height:${size}px;background:${u.color};font-size:${Math.round(size * 0.44)}px">${esc(initials(u.name, 1))}</span>`;
  }
  const star = (st, id, cls = '') => `<button class="gm-ib gm-star ${cls}${st.starred.has(id) ? ' on' : ''}" data-star="${id}" aria-label="${st.starred.has(id) ? 'Starred' : 'Not starred'}">${ms('star', st.starred.has(id) ? 'fill' : '')}</button>`;

  /* ---------- Email body ---------- */
  function paragraphs(t) { return String(t || '').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join(''); }
  /** urlOf(assetId): where an image in the Body lives (the app's files, or a shared preview's). */
  function copyTemplate(c, b, urlOf) {
    const body = c.bodyHtml ? RichText.render(c.bodyHtml, urlOf || ((id) => Files.url(id)), { email: true }) : c.body ? paragraphs(c.body) : '';
    const domain = b.website || 'example.com';
    return `<div class="em" style="--em-brand:${esc(b.color || '#1d1d1f')}">
      ${c.banner ? `<div class="em-strip">${esc(c.banner)}</div>` : ''}
      <div class="em-in">
        <div class="em-logo">${b.avatar ? `<img src="${b.avatar}" alt="">` : ''}<span>${esc(b.name)}</span></div>
        <div class="em-hero">
          <h1>${c.headline ? esc(c.headline) : '<span class="em-ph">Headline</span>'}</h1>
          ${c.subheadline ? `<p class="em-sub">${esc(c.subheadline)}</p>` : ''}
          ${c.cta ? `<a class="em-btn" href="#" onclick="return false">${esc(c.cta)}</a>` : ''}
        </div>
        ${body ? `<div class="em-body">${body}</div>` : ''}
        <div class="em-foot">
          <p class="em-foot-name">${esc(b.name)}</p>
          ${b.address ? `<p>${esc(b.address)}</p>` : ''}
          <p>You’re receiving this because you signed up at ${esc(domain)}.</p>
          <p><a href="#" onclick="return false">Unsubscribe</a> · <a href="#" onclick="return false">Preferences</a> · <a href="#" onclick="return false">View in browser</a></p>
        </div>
      </div>
    </div>`;
  }
  function emailBody(ctx) {
    const src = ctx.source || { kind: 'copy' };
    const inv = ctx.dark && ctx.surface !== 'desktop';
    if (src.kind === 'html') return `<div class="gm-email"><iframe class="gm-frame" title="Email content" sandbox="allow-same-origin" scrolling="no" data-inv="${inv ? 1 : 0}"></iframe></div>`;
    if (src.kind === 'images') return `<div class="gm-email${inv ? ' inv' : ''}"><div class="em-imgs">${(src.items || src.urls.map((url) => ({ url }))).map((m) => Media.tag(m.url, m.type).replace(/^<(img|video)/, (t) => (m.id ? `${t} data-a="${esc(m.id)}"` : t))).join('')}</div></div>`;
    return `<div class="gm-email${inv ? ' inv' : ''}">${copyTemplate(ctx.campaign, ctx.brand, ctx.assetUrl)}</div>`;
  }
  function fillerBody(r) {
    return `<div class="gm-plain">${paragraphs(`Hi,\n\n${r.snippet}\n\nThanks,\n${r.from.split(' ')[0]}`)}${r.attach ? `<div class="gm-attach">${ms('image')}<span>${esc(r.attach)}</span></div>` : ''}</div>`;
  }
  function msgContent(ctx, r) {
    if (r.id === 'campaign') return `<div class="gm-msg-content" data-ct="message">${emailBody(ctx)}</div>`;
    return `<div class="gm-msg-content gm-msg-plain">${fillerBody(r)}</div>`;
  }
  function wireFrames(host, ctx) {
    host.querySelectorAll('iframe.gm-frame').forEach((fr) => {
      if (fr.dataset.wired) return;
      fr.dataset.wired = '1';
      const inv = fr.dataset.inv === '1';
      const css = `<style>html,body{margin:0}${inv ? 'html{filter:invert(1) hue-rotate(180deg);background:#fff}img,video,picture,svg{filter:invert(1) hue-rotate(180deg)}' : ''}</style>`;
      let html = (ctx.source && ctx.source.html) || '';
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + css) : css + html;
      const size = () => {
        try {
          const d = fr.contentDocument;
          if (!d || !d.documentElement) return;
          fr.style.height = '0px';
          fr.style.height = `${Math.max(d.documentElement.scrollHeight, d.body ? d.body.scrollHeight : 0)}px`;
        } catch (e) { fr.style.height = '1200px'; }
      };
      fr.addEventListener('load', () => {
        size();
        setTimeout(size, 300);
        setTimeout(size, 1200);
        try {
          const d = fr.contentDocument;
          d.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a')) e.preventDefault(); });
          d.querySelectorAll('img').forEach((i) => i.addEventListener('load', size));
        } catch (e) { /* cross-origin fallback */ }
      });
      fr.srcdoc = html;
    });
  }

  /* ---------- Desktop (Gmail on the web) ---------- */
  function dRow(st, r, base) {
    return `<div class="gm-row${r.unread ? ' unread' : ''}" data-open="${r.id}" role="row" tabindex="-1">
      <span class="gm-row-drag"></span>
      <button class="gm-ib gm-cb" aria-label="Select">${ms('check_box_outline_blank')}</button>
      ${star(st, r.id)}
      <div class="gm-row-from">${esc(r.from)}</div>
      <div class="gm-row-text"><span class="gm-row-subj">${esc(r.subject)}</span>${r.snippet ? `<span class="gm-row-snip"> - ${esc(r.snippet)}</span>` : ''}${r.attach ? `<div class="gm-row-att"><span class="gm-attchip">${ms('image')}${esc(r.attach)}</span></div>` : ''}</div>
      <div class="gm-row-date">${esc(listTime(r.date, base))}</div>
      <div class="gm-row-acts"><button class="gm-ib" aria-label="Archive">${ms('archive')}</button><button class="gm-ib" aria-label="Delete">${ms('delete')}</button><button class="gm-ib" aria-label="Mark as read">${ms('drafts')}</button><button class="gm-ib" aria-label="Snooze">${ms('schedule')}</button></div>
    </div>`;
  }
  function dInbox(ctx, st) {
    const base = baseDate(ctx.campaign);
    const which = st.nav === 'inbox' ? st.tab : st.nav;
    const list = rows(ctx, st, which);
    const empty = { starred: 'No starred messages. Stars let you give messages a special status to make them easier to find.', snoozed: 'Nothing snoozed', sent: 'No sent messages! Send one now!', drafts: 'You don’t have any saved drafts.', more: 'No conversations' };
    const newCount = (t) => rows(ctx, { starred: st.starred, q: '' }, t).filter((r) => r.unread).length;
    return `
      <div class="gm-tb">
        <div class="gm-tb-l"><div class="gm-selall"><button class="gm-ib gm-cb" aria-label="Select">${ms('check_box_outline_blank')}</button><button class="gm-ib gm-caret" aria-label="Select options">${ms('arrow_drop_down')}</button></div><button class="gm-ib" aria-label="Refresh">${ms('refresh')}</button><button class="gm-ib" aria-label="More">${ms('more_vert')}</button></div>
        <div class="gm-tb-r"><span class="gm-range">${list.length ? `1–${list.length + 47} of 2,318` : ''}</span><button class="gm-ib" aria-label="Newer" disabled>${ms('chevron_left')}</button><button class="gm-ib" aria-label="Older">${ms('chevron_right')}</button></div>
      </div>
      ${st.nav === 'inbox' && !st.q ? `<div class="gm-tabs" role="tablist">${TABS.map(([id, label, ic]) => {
        const n = id === 'primary' ? 0 : newCount(id);
        return `<button class="gm-tab${st.tab === id ? ' on' : ''}" data-tab="${id}" role="tab">${ms(ic)}<span class="gm-tab-l">${label}</span>${n ? `<span class="gm-newchip t-${id}">${n} new</span>` : ''}</button>`;
      }).join('')}</div>` : ''}
      <div class="gm-list" data-scroll="list"><div class="gm-list-in" data-ct="inbox">
        ${list.length ? list.map((r) => dRow(st, r, base)).join('') : `<div class="gm-empty">${esc(st.q ? 'No messages matched your search.' : empty[which] || 'No conversations')}</div>`}
        ${list.length ? `<div class="gm-list-foot"><span>0.12 GB of 15 GB used</span><span>Terms · Privacy · Program Policies</span><span>Last account activity: 2 minutes ago</span></div>` : ''}
      </div></div>`;
  }
  function dMessage(ctx, st) {
    const r = findRow(ctx, st.openId);
    return `
      <div class="gm-tb">
        <div class="gm-tb-l"><button class="gm-ib" data-act="back" aria-label="Back to Inbox">${ms('arrow_back')}</button><span class="gm-tb-gap"></span><button class="gm-ib" aria-label="Archive">${ms('archive')}</button><button class="gm-ib" aria-label="Report spam">${ms('report')}</button><button class="gm-ib" aria-label="Delete">${ms('delete')}</button><span class="gm-tb-sep"></span><button class="gm-ib" aria-label="Mark as unread">${ms('mark_email_unread')}</button><button class="gm-ib" aria-label="Snooze">${ms('schedule')}</button><button class="gm-ib" aria-label="Add to Tasks">${ms('add_task')}</button><span class="gm-tb-sep"></span><button class="gm-ib" aria-label="Move to">${ms('drive_file_move')}</button><button class="gm-ib" aria-label="Labels">${ms('label')}</button><button class="gm-ib" aria-label="More">${ms('more_vert')}</button></div>
        <div class="gm-tb-r"><span class="gm-range">1 of 2,318</span><button class="gm-ib" disabled aria-label="Newer">${ms('chevron_left')}</button><button class="gm-ib" aria-label="Older">${ms('chevron_right')}</button></div>
      </div>
      <div class="gm-msg-scroll" data-scroll="msg">
        <div class="gm-msg-head"><h2 class="gm-subj">${esc(r.subject)}<span class="gm-label">Inbox<button class="gm-label-x" aria-label="Remove label">${ms('close')}</button></span></h2><div class="gm-msg-head-r"><button class="gm-ib" aria-label="Print all">${ms('print')}</button><button class="gm-ib" aria-label="In new window">${ms('open_in_new')}</button></div></div>
        <div class="gm-msg">
          <div class="gm-msg-av">${letterAv(r, 40)}</div>
          <div class="gm-msg-main">
            <div class="gm-msg-meta">
              <div class="gm-msg-who"><span class="gm-from-name">${esc(r.from)}</span><span class="gm-from-mail">&lt;${esc(r.email || '')}&gt;</span>${r.id === 'campaign' ? '<button class="gm-unsub">Unsubscribe</button>' : ''}</div>
              <div class="gm-msg-meta-r"><span class="gm-msg-date">${esc(msgTime(r.date))}</span>${star(st, r.id)}<button class="gm-ib" aria-label="React">${ms('add_reaction')}</button><button class="gm-ib" aria-label="Reply">${ms('reply')}</button><button class="gm-ib" aria-label="More">${ms('more_vert')}</button></div>
            </div>
            <div class="gm-to">to me<button class="gm-ib gm-ib-xs" aria-label="Show details">${ms('arrow_drop_down')}</button></div>
            ${msgContent(ctx, r)}
            <div class="gm-actions"><button class="gm-pill">${ms('reply')}Reply</button><button class="gm-pill">${ms('forward')}Forward</button><button class="gm-pill gm-pill-ic" aria-label="Add reaction">${ms('add_reaction')}</button></div>
          </div>
        </div>
      </div>`;
  }
  function desktop(ctx, st) {
    const unread = rows(ctx, { starred: st.starred, q: '' }, 'primary').filter((r) => r.unread).length;
    return `<div class="gm gm-d${ctx.dark ? ' gm-dark' : ''}${ctx.bare ? ' gm-bare' : ''}">
      <header class="gm-top">
        <div class="gm-top-l"><button class="gm-ib gm-ib-lg" aria-label="Main menu">${ms('menu')}</button><a class="gm-logo" aria-label="Gmail">${LOGO}<span>Gmail</span></a></div>
        <div class="gm-search"><button class="gm-ib" aria-label="Search">${ms('search')}</button><input data-q type="text" placeholder="Search mail" value="${esc(st.q)}" aria-label="Search mail" autocomplete="off"><button class="gm-ib" aria-label="Show search options">${ms('tune')}</button></div>
        <div class="gm-top-r"><button class="gm-ib" aria-label="Support">${ms('help')}</button><button class="gm-ib" aria-label="Settings">${ms('settings')}</button><button class="gm-ib gm-gemini" aria-label="Ask Gemini">${ms('auto_awesome')}</button><button class="gm-ib" aria-label="Google apps">${ms('apps')}</button><button class="gm-acct-btn" aria-label="Google Account">${acct(ctx, 32)}</button></div>
      </header>
      <div class="gm-body">
        <nav class="gm-nav">
          <button class="gm-compose">${ms('edit')}<span>Compose</span></button>
          ${NAV.map(([id, label, ic]) => `<button class="gm-navi${st.nav === id ? ' on' : ''}" data-nav="${id}">${ms(ic, st.nav === id && id === 'inbox' ? 'fill' : '')}<span class="gm-navi-l">${label}</span>${id === 'inbox' && unread ? `<span class="gm-navi-n">${unread}</span>` : id === 'drafts' ? '<span class="gm-navi-n">2</span>' : ''}</button>`).join('')}
          <div class="gm-labels-h"><span>Labels</span><button class="gm-ib" aria-label="Create new label">${ms('add')}</button></div>
          <button class="gm-navi">${ms('label')}<span class="gm-navi-l">Clients</span></button>
          <button class="gm-navi">${ms('label')}<span class="gm-navi-l">Receipts</span></button>
        </nav>
        <main class="gm-main">${st.view === 'message' ? dMessage(ctx, st) : dInbox(ctx, st)}</main>
        <aside class="gm-rail">
          <button class="gm-ib" aria-label="Calendar"><span class="gm-railic" style="--c:#1a73e8">${ms('calendar_today', 'fill')}</span></button>
          <button class="gm-ib" aria-label="Keep"><span class="gm-railic" style="--c:#fbbc04">${ms('lightbulb', 'fill')}</span></button>
          <button class="gm-ib" aria-label="Tasks"><span class="gm-railic" style="--c:#1a73e8">${ms('task_alt')}</span></button>
          <button class="gm-ib" aria-label="Contacts"><span class="gm-railic" style="--c:#1a73e8">${ms('person', 'fill')}</span></button>
          <span class="gm-rail-sep"></span>
          <button class="gm-ib" aria-label="Get add-ons">${ms('add')}</button>
        </aside>
      </div>
    </div>`;
  }

  /* ---------- iOS shared parts ---------- */
  function statusBar(ctx, kind) {
    const base = baseDate(ctx.campaign);
    if (kind === 'tablet') {
      const date = base.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
      return `<div class="ios-sb ios-sb-t"><span>9:41 AM&nbsp;&nbsp;${esc(date)}</span><span class="ios-sb-r">${IOS_WIFI}<span class="ios-pct">100%</span>${IOS_BATT}</span></div>`;
    }
    return `<div class="ios-sb"><span class="ios-time">9:41</span><span></span><span class="ios-sb-r">${IOS_SIGNAL}${IOS_WIFI}${IOS_BATT}</span></div>`;
  }
  function mRow(ctx, st, r, base, selected) {
    return `<div class="gm-m-row${r.unread ? ' unread' : ''}${selected ? ' sel' : ''}" data-open="${r.id}">
      ${letterAv(r, 40)}
      <div class="gm-m-rowc">
        <div class="gm-m-l1"><span class="gm-m-from">${esc(r.from)}</span><span class="gm-m-time">${esc(listTime(r.date, base))}</span></div>
        <div class="gm-m-l2">${esc(r.subject)}</div>
        <div class="gm-m-l3"><span class="gm-m-snip">${esc(r.snippet)}</span>${star(st, r.id, 'gm-m-star')}</div>
        ${r.attach ? `<div class="gm-m-att"><span class="gm-attchip">${ms('image')}${esc(r.attach)}</span></div>` : ''}
      </div>
    </div>`;
  }
  function mList(ctx, st, selectedId) {
    const base = baseDate(ctx.campaign);
    const list = rows(ctx, st, 'primary');
    const promo = rows(ctx, { starred: st.starred, q: '' }, 'promotions').filter((r) => r.unread).length;
    const social = rows(ctx, { starred: st.starred, q: '' }, 'social').filter((r) => r.unread).length;
    return `
      <div class="gm-m-search"><button class="gm-ib" aria-label="Open navigation drawer">${ms('menu')}</button><input data-q type="text" placeholder="Search in mail" value="${esc(st.q)}" aria-label="Search in mail" autocomplete="off">${acct(ctx, 32)}</div>
      <div class="gm-m-label">Primary</div>
      <div class="gm-m-list" data-ct="inbox">
        ${st.q ? '' : `<div class="gm-m-cat"><span class="gm-m-catic" style="--c:#188038">${ms('sell')}</span><div class="gm-m-catc"><div class="gm-m-l1"><span class="gm-m-from">Promotions</span><span class="gm-m-chip c-green">${promo} new</span></div><div class="gm-m-l3"><span class="gm-m-snip">Type Foundry Co., Paper &amp; Ink, Fieldhouse Goods</span></div></div></div>
        <div class="gm-m-cat"><span class="gm-m-catic" style="--c:#1a73e8">${ms('group')}</span><div class="gm-m-catc"><div class="gm-m-l1"><span class="gm-m-from">Social</span><span class="gm-m-chip c-blue">${social} new</span></div><div class="gm-m-l3"><span class="gm-m-snip">Portfolio Network, Community Forum</span></div></div></div>`}
        ${list.length ? list.map((r) => mRow(ctx, st, r, base, selectedId === r.id)).join('') : '<div class="gm-empty">No results</div>'}
      </div>`;
  }
  function mMessageInner(ctx, st, kind) {
    const r = findRow(ctx, st.openId);
    const time = listTime(r.date, baseDate(ctx.campaign));
    return `
      <div class="gm-m-subj"><h1>${esc(r.subject)} <span class="gm-label">Inbox</span></h1>${star(st, r.id)}</div>
      <div class="gm-m-sender">${letterAv(r, 40)}
        <div class="gm-m-senderc"><div class="gm-m-l1"><span class="gm-m-from">${esc(r.from)}</span><span class="gm-m-time">${esc(time)}</span></div><div class="gm-m-to">to me ${ms('expand_more')}</div></div>
        <button class="gm-ib" aria-label="Reply">${ms('reply')}</button><button class="gm-ib" aria-label="More">${ms(kind === 'tablet' ? 'more_vert' : 'more_horiz')}</button>
      </div>
      ${msgContent(ctx, r)}
      <div class="gm-m-actions"><button class="gm-pill">${ms('reply')}Reply</button><button class="gm-pill">${ms('reply_all')}Reply all</button><button class="gm-pill">${ms('forward')}Forward</button><button class="gm-pill gm-pill-ic" aria-label="Add reaction">${ms('add_reaction')}</button></div>`;
  }

  /* ---------- Phone (Gmail for iPhone) ---------- */
  function phoneMsgPage(ctx, st) {
    return `<header class="gm-m-bar"><button class="gm-ib" data-act="back" aria-label="Back">${ms('arrow_back')}</button><span class="gm-sp"></span><button class="gm-ib" aria-label="Archive">${ms('archive')}</button><button class="gm-ib" aria-label="Delete">${ms('delete')}</button><button class="gm-ib" aria-label="Mark unread">${ms('mail')}</button><button class="gm-ib" aria-label="More">${ms('more_horiz')}</button></header>
      <div class="gm-m-scroll" data-scroll="msg">${mMessageInner(ctx, st, 'phone')}<div class="gm-m-endpad"></div></div>`;
  }
  function phone(ctx, st) {
    return `<div class="gm gm-m gm-ios${ctx.dark ? ' gm-dark' : ''}${ctx.bare ? ' gm-bare' : ''}${st.view === 'message' ? ' show-msg' : ''}">
      ${ctx.bare ? '' : statusBar(ctx, 'phone')}
      <div class="gm-m-stack">
        <section class="gm-m-page gm-m-inbox">
          <div class="gm-m-scroll" data-scroll="list">${mList(ctx, st)}<div class="gm-m-endpad"></div></div>
          <button class="gm-m-compose">${ms('edit')}<span>Compose</span></button>
          <nav class="gm-m-bnav"><button class="on" aria-label="Mail"><span class="gm-m-ind">${ms('mail', 'fill')}<b class="gm-badge">99+</b></span></button><button aria-label="Meet"><span class="gm-m-ind">${ms('videocam')}</span></button></nav>
        </section>
        <section class="gm-m-page gm-m-msg">${phoneMsgPage(ctx, st)}</section>
      </div>
      ${ctx.bare ? '' : '<div class="ios-home"></div>'}
    </div>`;
  }

  /* ---------- Tablet (Gmail for iPad, landscape split view) ---------- */
  function tablet(ctx, st) {
    const isMsg = st.view === 'message';
    return `<div class="gm gm-t gm-ios${ctx.dark ? ' gm-dark' : ''}${ctx.bare ? ' gm-bare' : ''}">
      ${ctx.bare ? '' : statusBar(ctx, 'tablet')}
      <div class="gm-t-body">
        <section class="gm-t-list">
          <div class="gm-m-scroll" data-scroll="list">${mList(ctx, st, isMsg ? st.openId : null)}<div class="gm-m-endpad"></div></div>
          <button class="gm-m-compose">${ms('edit')}<span>Compose</span></button>
        </section>
        <section class="gm-t-read">
          ${isMsg ? `<header class="gm-m-bar gm-t-bar"><span class="gm-sp"></span><button class="gm-ib" data-act="back" aria-label="Close">${ms('close')}</button><button class="gm-ib" aria-label="Archive">${ms('archive')}</button><button class="gm-ib" aria-label="Delete">${ms('delete')}</button><button class="gm-ib" aria-label="Mark unread">${ms('mail')}</button><button class="gm-ib" aria-label="More">${ms('more_vert')}</button></header>
          <div class="gm-m-scroll" data-scroll="msg">${mMessageInner(ctx, st, 'tablet')}<div class="gm-m-endpad"></div></div>`
            : `<div class="gm-t-empty">${ms('mail')}<p>No conversation selected</p></div>`}
        </section>
      </div>
      ${ctx.bare ? '' : '<div class="ios-home"></div>'}
    </div>`;
  }

  /* ---------- Ripple (Material press feedback) ---------- */
  function ripple(e) {
    if (e.button !== 0) return;
    const host = e.target.closest('.gm-ib, .gm-row, .gm-pill, .gm-compose, .gm-tab, .gm-navi, .gm-m-row, .gm-m-compose, .gm-m-cat, .gm-m-bnav button, .gm-unsub');
    if (!host || host.disabled) return;
    const r = host.getBoundingClientRect();
    const s = r.width / (host.offsetWidth || 1) || 1;
    const w = host.offsetWidth, hgt = host.offsetHeight;
    const round = host.classList.contains('gm-ib');
    const size = round ? Math.max(w, hgt) : Math.hypot(w, hgt) * 2;
    const x = round ? (w - size) / 2 : (e.clientX - r.left) / s - size / 2;
    const y = round ? (hgt - size) / 2 : (e.clientY - r.top) / s - size / 2;
    const sp = document.createElement('span');
    sp.className = 'gm-rip';
    sp.style.cssText = `width:${size}px;height:${size}px;left:${x}px;top:${y}px`;
    host.append(sp);
    const end = () => {
      sp.classList.add('out');
      setTimeout(() => sp.remove(), 450);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
    };
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  }

  /* ---------- Controller ---------- */
  function mount(host, ctxIn, stIn = {}) {
    let ctx = ctxIn;
    const st = Object.assign({ view: 'message', openId: 'campaign', tab: 'primary', nav: 'inbox', q: '', starred: new Set(), scroll: {} }, stIn);
    const tpl = () => (ctx.surface === 'phone' ? phone(ctx, st) : ctx.surface === 'tablet' ? tablet(ctx, st) : desktop(ctx, st));
    const saveScroll = () => host.querySelectorAll('[data-scroll]').forEach((el) => { st.scroll[el.dataset.scroll] = el.scrollTop; });
    const restoreScroll = () => host.querySelectorAll('[data-scroll]').forEach((el) => { const v = st.scroll[el.dataset.scroll]; if (v) el.scrollTop = v; });
    const api = {
      st,
      host,
      get ctx() { return ctx; },
      render(keepScroll = true) {
        if (keepScroll) saveScroll();
        const focused = document.activeElement && host.contains(document.activeElement) && document.activeElement.matches('[data-q]');
        Media.keep(host, () => { host.innerHTML = tpl(); });
        wireFrames(host, ctx);
        restoreScroll();
        if (focused) { const q = host.querySelector('[data-q]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
        if (ctx.onRender) ctx.onRender(api);
      },
      update(patch) { ctx = Object.assign({}, ctx, patch); api.render(); },
      setView(view, id = 'campaign') {
        if (view === st.view && (view === 'inbox' || id === st.openId)) return;
        saveScroll();
        st.view = view;
        if (view === 'message') { st.openId = id; st.scroll.msg = 0; }
        if (ctx.surface === 'phone') {
          const root = host.firstElementChild;
          if (view === 'message') {
            const page = root.querySelector('.gm-m-msg');
            Media.keep(page, () => { page.innerHTML = phoneMsgPage(ctx, st); });
            wireFrames(host, ctx);
          }
          root.classList.toggle('show-msg', view === 'message');
          if (ctx.onRender) ctx.onRender(api);
        } else {
          api.render(true);
        }
        if (ctx.onView) ctx.onView(view);
      },
      target() {
        if (st.view === 'message' && st.openId !== 'campaign') return null;
        return host.querySelector(`[data-ct="${st.view}"]`);
      },
      destroy() { host.innerHTML = ''; host.removeEventListener('click', onClick); host.removeEventListener('input', onInput); host.removeEventListener('pointerdown', ripple); },
    };
    const refreshList = () => {
      saveScroll();
      if (ctx.surface === 'desktop') {
        const main = host.querySelector('.gm-main');
        if (st.view !== 'inbox') { st.view = 'inbox'; }
        main.innerHTML = dInbox(ctx, st);
      } else {
        const list = host.querySelector('.gm-t-list .gm-m-scroll, .gm-m-inbox .gm-m-scroll');
        if (list) {
          const keep = list.querySelector('[data-q]');
          const tmp = document.createElement('div');
          tmp.innerHTML = mList(ctx, st, st.view === 'message' ? st.openId : null);
          list.querySelector('.gm-m-list').replaceWith(tmp.querySelector('.gm-m-list'));
          if (keep) keep.focus();
        }
      }
      if (ctx.onRender) ctx.onRender(api);
    };
    function onClick(e) {
      const t = e.target;
      const s = t.closest('[data-star]');
      if (s) {
        e.stopPropagation();
        const id = s.dataset.star;
        if (st.starred.has(id)) st.starred.delete(id); else st.starred.add(id);
        host.querySelectorAll(`[data-star="${id}"]`).forEach((b) => {
          const onNow = st.starred.has(id);
          b.classList.toggle('on', onNow);
          b.setAttribute('aria-label', onNow ? 'Starred' : 'Not starred');
          const ic = b.querySelector('.msi');
          ic.classList.toggle('fill', onNow);
          b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
        });
        return;
      }
      if (t.closest('.gm-cb, .gm-row-acts, .gm-caret')) { e.stopPropagation(); return; }
      if (t.closest('[data-act="back"]')) { api.setView('inbox'); return; }
      const o = t.closest('[data-open]');
      if (o) { api.setView('message', o.dataset.open); return; }
      const tab = t.closest('[data-tab]');
      if (tab) { st.tab = tab.dataset.tab; st.scroll.list = 0; api.render(false); return; }
      const nav = t.closest('[data-nav]');
      if (nav) {
        if (nav.dataset.nav === 'more') return;
        st.nav = nav.dataset.nav; st.view = 'inbox'; st.scroll.list = 0;
        api.render(false);
        if (ctx.onView) ctx.onView('inbox');
      }
    }
    function onInput(e) {
      if (!e.target.matches('[data-q]')) return;
      st.q = e.target.value;
      const wasMsg = st.view === 'message' && ctx.surface === 'desktop';
      refreshList();
      if (wasMsg) { const q = host.querySelector('[data-q]'); if (q) q.focus(); if (ctx.onView) ctx.onView('inbox'); }
    }
    host.addEventListener('click', onClick);
    host.addEventListener('input', onInput);
    host.addEventListener('pointerdown', ripple);
    api.render(false);
    return api;
  }

  return { mount, copyTemplate, baseDate };
})();

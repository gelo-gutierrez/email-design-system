# Proof: how it's set up

**Live at:** https://email-design-system-app.vercel.app
(The old address, proof-email-review.vercel.app, forwards here, so earlier links still work.)

## What runs where
- **Vercel** (project `test-design`) serves every file straight from the GitHub repo
  `gelo-gutierrez/email-design-system`. Each push to `main` goes live by itself in about
  a minute; a push to any other branch gets its own preview link instead.
- **Supabase** (project "Email Marketing System") holds the data, sign-in, uploaded designs
  (private `designs` folder), live updates, and the `proof` function that makes invite and
  sign-in links. Database rules: `supabase/schema.sql`. Function code: `supabase/functions/proof`.
- The website contains only Supabase's *publishable* key, which is public by design. What each
  person sees is enforced by the database rules: only people added through Proof get in, and a
  brand's campaigns, files and comments are visible only to that brand's team.

## Getting people in
- **Invite:** Account Settings → pick a brand → **Team** → type their email → **Invite**. Proof creates their
  account, puts them on that brand's team and emails them ("[you] invited you to [brand] on Proof").
  **Accept invite** in the email opens a "Join [brand]" page where they add their name and role, then lands
  them in that brand. It works once, for 24 hours. People who already have an account get "[you] added you to
  [brand] on Proof" and accept with one click.
- **Brands are the owner's.** Only the owner can add or delete brands.
  Teammates see only the brands they're invited to and can't join others on their own. Brand admins can invite
  people to their brand.
- **On the Team list**, people who haven't accepted yet show their email and "Invite sent · hasn't joined yet",
  with a **Resend** button.
- **If an email can't be sent** (Gmail limit, password changed), Proof says so and shows a copy-and-send link
  that works for 7 days.
- **Emails are sent** through the owner's Gmail account (sender name "Proof") using a Google app
  password: Supabase → Authentication → Emails → SMTP Settings. Gmail allows about 500 a day; Supabase is set
  to 30 an hour. If you change your Google password or delete the app password, make a new app password and
  paste it there. Email wording: Authentication → Emails → Templates ("Invite user", "Magic link or OTP").
- **New device or phone:** Account Settings → Profile → **Sign in on another device** (QR + link).
- **Teammate locked out:** a brand admin can make them a fresh sign-in link from the Team list, or invite them again.
- Manage people from Proof, not Supabase → Authentication → Users: deleting someone there cancels their links
  and removes them from their teams.

## Optional
- **Supabase ↔ Vercel:** Supabase Authentication → URL Configuration has Site URL
  `https://email-design-system-app.vercel.app` and the same address under Redirect URLs (set Dec 16).
  Keep these in step with the site address. Don't delete people under Authentication → Users:
  it cancels their links and removes them from their teams.
- **Your own domain:** buy or connect one in Vercel → test-design → Settings → Domains.

## Invite emails and speed (v21)

- **Emails** (Supabase › Authentication › Emails), kept deliberately short:
  - *Invite user* (people new to Proof): subject "Join {brand} on Proof", heading "Join {brand}",
    one line "{inviter} invited you to the {brand} team on Proof.", an **Accept invite** button and
    "This link works once, for 24 hours."
  - *Magic link* (people who already have an account): the same email when they were invited to a
    brand; a plain "Open Proof" sign-in email otherwise.
- **Why "Sending…" could hang before:** Supabase's sign-in library can lock up while it renews the
  sign-in token in a tab left open for a long time, and every request waited on it. Since v21 that
  library only signs people in. Proof reads the token from the browser itself, renews it in the
  background (with a 10-second limit), and every invite gives up after 20 seconds with a clear
  message instead of spinning.
- **Speed:** the server looks everything up at once. It answers in about 0.2 s when warm and wakes up
  as soon as you click into the invite field, so most of the wait is Gmail delivering the email,
  usually a few seconds.

## Always invite from Proof, not from Supabase (v22)

Supabase's own **Authentication › Users › Invite user** button only creates a login. It doesn't
know about brands, so the person accepts and lands on "You're not on a team yet". Invite from
**Proof › Account Settings › Team** instead: that adds them to the brand and emails the brand's link.

Safety net: anyone who has an account but no team shows up for the owner at the bottom of each
brand's Team list ("Signed up, not on a team yet") with an **Add** button. One click puts them on
that brand and emails them a link to join.

## Invite button fix (v24)

From v20 to v22 the Invite, Add and Resend buttons sent nothing: a newer `Cloud.invite` value (the
invite a teammate signed in from) had the same name as the send-invite function and replaced it.
That value is now `Cloud.pendingInvite`, and `Cloud.invite` always returns an answer or an error
instead of failing silently.

## v24: logo, downloads, top bar search, public phone previews
- **Logo**: `icons/` holds the Proof mark (`proof-1080.png`, `proof.svg`, favicons, `apple-touch-icon.png`, 192/512 app icons) and `manifest.webmanifest` lets phones add Proof to the Home Screen.  The manifest opens Proof in the browser, so sign-in keeps working from the Home Screen.
- **Download original**: the download button on each file (campaign editor, Assets grid, file viewer) saves the uploaded file byte for byte, with no resizing or re-encoding.
- **Top bar**: Search and Notifications live in the top bar. Press `/` (or ⌘K / Ctrl+K) anywhere to search campaigns (title, subject, copy, status, send date), files, comments, people, brands and pages. Every typed word must match. Dates such as "dec 19" or "12/19" put that day's campaigns first, and typos are forgiven only when nothing matches exactly. The Preview, To-Do and Assets search boxes use the same engine (`js/search.js`).
- **Phone QR is public**: the QR code under Preview › On phone opens `#/v/<token>`, a view-only Gmail preview that anyone can open without a Proof account. There is one link per campaign, stored in `public.shares`, which only the server function can read. It always shows the latest copy and design and checks for changes every 6 seconds. "Turn off and make a new link" stops the old code immediately. Server actions: `share` (team members only) and `view` (public; returns only the email's copy, brand details and signed file links).

## v25: sidebar, mentions, status pills, calendar
- **Sidebar**: drag its right edge to resize (200 to 380 px), or pull it past the edge to collapse it to icons. The button at the top left of the top bar, or ⌘\ / Ctrl+\, also collapses and expands it. Each person's width is remembered on their device. The To-Do count leaves out Approved and Sent.
- **Add from anywhere**: the floating + (or the N key) opens a new campaign on every page except Account Settings.
- **@mentions**: type @ in any comment, reply or edit box to pick a teammate on that brand. Mentioned people get a "mentioned you" notification, and the name is highlighted in the thread.
- **Status pills** are plain text on a tint with no dot, at a 6:1 contrast or better.
- **To-Do table**: the header row and the Name column stay in place while the table scrolls. **Board** cards no longer show image previews.
- **Calendar on phones** shows small coloured campaign titles, like the iOS Calendar, instead of dots.

## Auto deploys (Dec 17)
- The Vercel project is linked to the GitHub repo. To release, commit and `git push`: Vercel deploys `main` to the live address.
- Bump `?v=NN` in `index.html` with each release so phones and browsers pick up the new files at once.
- `.vercelignore` keeps `supabase/` and these notes off the website. Database and function changes still go to Supabase separately.
- The old `site` folder in Supabase Storage was deleted on Dec 17, and the `site-upload` function now just answers "Not found". Uploaded designs live in the separate private `designs` folder.

## v26: new sign-in screen
- Full-bleed meadow photo from the Figma file (Proof - Email Marketing System, frame "Desktop - 3"), white type, translucent help cards.
- Files are in `img/signin/`: the original 4095 px `meadow.png` stays in the repo but isn't deployed; the site uses compressed copies at 900, 1440 and 2560 px wide (70 to 440 KB), picked by screen size.
- Short laptop screens get slightly tighter spacing so nothing scrolls; phones get smaller type. The help cards are frosted (blurred) so their text stays readable when a small phone scrolls them over the flowers.

## v27: every pre-app screen on the photo
- "You're not on a team yet", "Proof can't start", "Join / You're invited to <brand>" and the owner's "Welcome to Proof" now share the sign-in screen's photo, type and frosted panels (`Gate` in `js/teams.js`, `.si-*` styles at the end of `css/app.css`).
- Phones (720 px wide or less) get smaller type: 28 px title, 15 px subtitle, 14.5 px cards, 12.5 px footer. Inputs stay at 16 px so iPhones don't zoom in when you tap them.

## v29: sign back in, Visual direction, A/B test (Dec 17)

- **Sign back in by email.** The sign-in page has an email box again. The `proof` function's
  public `signin` action (v8) emails a sign-in link only if that email is on at least one
  brand's team (or owns the workspace). It answers the same either way, so nobody can use it to
  find out who is on a team. People with no brand left need an admin's invite again.
- **Visual direction** (optional) in every campaign: notes plus attachments of any file type.
  Attachments are assets with `ref: true`: kept out of Assets, search, the design preview and
  the public phone page. Images open in a full-screen viewer (swipe, drag, arrow keys, Esc).
- **A/B test** (v30: an optional switch under Priority): test the inbox headline and preview
  (`subjectB`, `preheaderB`; blank means "same as A"), the design, or both. Version B files
  are assets with `variant: 'B'`; B without its own design uses A's.
  An A | B switch appears in the campaign panel, Preview, and both phone views. Comments
  remember the version they were pinned on.
- Top strip banner is marked Optional. Campaign panel header fixed on phones; the sign-in
  link dialog no longer overflows.

## v31: reorder design files, moving GIFs and videos (Dec 17)

- Design files have a grip: drag to reorder (or focus the grip and press ↑/↓). The order is
  each asset's `order` and is what every preview shows, top to bottom.
- MP4, MOV and WebM designs upload like images (50 MB per file, the `designs` bucket limit) and
  play muted, looping, inline in every preview. `Media.keep()` (core.js) keeps the same playing
  <img>/<video> elements through redraws, so typing or switching never restarts a GIF or video.

## v32: comment box polish, Designer assignee (Dec 17)

- Picking a name from the @mention list no longer closes the comment (core.js outside-click skips `.mn`).
- @mentions show bold blue while typing (a mirror layer under a see-through textarea, `Mention.attach`)
  and in posted comments. The "Area comment · Return to post" line is gone; focus is a blue stroke only.
- The Comment button shows its C shortcut (desktop only).
- Campaigns have `designer` (a teammate id): set it in the campaign panel or the To-Do Designer column;
  the board card shows their avatar. Assigning logs an `assign` activity, which notifies that person.

## v36: Brand Library, Client role, comment area polish, exact download names (Dec 17)

- Assets is now the **Brand Library** (`#/assets`): brand files not tied to a campaign (`asset.lib = true`,
  `campaignId: null`, `kind`: image | gif | video | logo | font | guide | other, guessed on upload and
  changeable in the viewer). Filters, search, sort, drop-anywhere upload, font previews, PDF viewer.
- **Client** team role: view, comment and download. Enforced in the database (migration
  `client_role_view_comment_download`, `is_editor()`), in the `proof` function (invite accepts `client`, v10)
  and in the app (`Store.guard`, `body.is-client`, read-only campaign panel).
- Comment areas: dashed stroke, square start/end points, 2% fill. Send button centered. Search bars: one stroke.
- Downloads fetch the original bytes and save them under the exact uploaded name (Cloud.download).

## v38: storage meter (Dec 17)

- The Brand Library shows file storage used by the whole workspace against the Supabase free plan
  (1 GB in all, 50 MB per file): blue, orange from 80%, red from 95%. Only admins (and the owner) see it (v39).
- The number comes from `public.storage_usage()` (migrations `storage_usage_meter`, `storage_usage_admins_only`):
  the owner and brand admins only, sizes and a count, no file names. After upgrading the plan, change `Library.PLAN` in
  js/view-assets.js (and the `designs` bucket's file size limit).

## v41: rich Body text (Dec 17)

- The campaign Body is a Notion-style editor (js/richtext.js): select text for Bold / Italic / Underline /
  Strikethrough / Link and "Turn into" (Text, Heading 1–3, Small text, lists, Quote); type `/` for blocks
  (also Divider, Table, Image); Markdown shortcuts (`#`, `##`, `###`, `-`, `1.`, `>`, `---`); Tab moves
  through table cells. Paste or drop images in.
- Saved as `campaign.bodyHtml` (cleaned to a fixed set of tags, on save and again on display) plus plain
  `campaign.body` for search. Older plain bodies open as paragraphs.
- Body images are assets with `inline: true` (kept out of design files), referenced as `<img data-aid>`.
  Unused ones older than 15 minutes are removed when the campaign is opened by an editor.
- `proof` function v11: the public phone preview gets `bodyHtml` and the body images.
- v44: a button bar along the bottom of the Body box (text style, bold, italic, underline, strikethrough,
  link, bullets, numbers, quote, divider, table, image). The `/` menu now opens after any typed slash.
- v45: pasting files (screenshots, copied images, files copied in Finder) into the Visual direction notes attaches them.
- v46: Design Link. A link field under Design (campaign.designLink) and a column after Files in the To-Do table. Only http(s) web addresses are saved; anything else shows an error. Duplicated campaigns start without it.
- v47: comments on the campaign pop-up's phone, the same threads as Preview (button or C). Each comment stores an
  anchor (`a`, plus `a2` for areas): the part of the email and the position inside it. Pins stay on that part when copy
  changes and show on every device. Older comments have no anchor; their device is laid out off screen to find the part.

# Directus prototype: queued changes

Jason said go on 2026-11-28 for items 1–12 and again for 13–20; everything below is done. New ideas go here until the next "go".

## 1. Owners add and remove artists

- [x] Owners can create logins, locked to the Artist role (validation rule), with only name, email, password and status editable.
- [x] Owners can edit and suspend Artist logins only. They can't touch Owner or Administrator logins, or change anyone's role.
- [x] Owners can pick the new login in an artist profile's owner field.
- [x] Removing an artist means suspending the login, not deleting it. It can be turned back on later.
- [x] Deleting a profile leaves its photos in the file library; note that for admin cleanup.

## 2. "Get sign-in link" for texting

Artists don't use email, so owners need a link they can text.

- [x] Endpoint extension: builds a Directus set-password link the same way Directus does for its emails, signed with the server's secret.
  - The requester must be an Owner; the target must be an Artist login.
  - The link expires after 24 hours and stops working once used, because it's tied to the current password.
- [x] Interface extension: a "Get sign-in link" button on a login in the User Directory, showing the link with a copy button.
- [x] Works for new artists (first password) and forgotten passwords.
- [x] Load both from `directus/extensions` in Docker Compose.
- [x] Retest after any Directus upgrade, since it depends on how Directus builds its reset links internally.

## 3. Close the gallery gap

- [x] An artist can currently add an existing photo to someone else's gallery through the API (they can't remove anything). Add a validation rule so artists can only add photos to their own gallery.

## 4. Checks in verify.mjs

- [x] Sam can create an Artist login but not an Owner login.
- [x] Sam can't suspend or edit Ellie's login or the admin's.
- [x] Sam can make a sign-in link for Kyleigh but not for Ellie; Kyleigh can't make one at all.
- [x] A used sign-in link stops working.
- [x] Kyleigh can't add a photo to Sam's gallery.

## 5. Turn off the AI Assistant

- [x] `AI_ENABLED=false` in docker-compose.yml. (Already applied early by mistake in commit 1d889d8; keep it or revert it, Jason's call.)

## 6. Comments for owners and admin only

- [x] Turn off comments for artists. Owners and admin keep them.

## 7. Plain-language help text on every field

- [x] Write a description for every input in every collection (artists, events, shop info, pages), written for non-technical people: what it is, where it shows on the site, and what a good value looks like.

## 8. Fix the file library for owners

- [x] Logged in as Sam, the Files icon gives "You don't have permission to access collection directus_folders". Owners already have file access, but not folder access. Give owners read access to folders (and create/edit, so they can organize). Check the same screen as an artist, and either fix it for them too or hide it.

## 9. Add the site's pages

- [x] The prototype has no pages collection yet, for anyone, admin included. Add one matching the site's pages (home, shop, aftercare, events, book) and their fields from content.config.ts (title, description, heading, intro, award, image, gallery, aftercare tabs), import the current content, and give owners edit access. Artists get read only.

## 10. Draft / Published status

- [x] Add a status field (Draft / Published) to artists, events and pages, so an unannounced event or a new artist who isn't ready can be saved without showing on the site. Default new items to Draft. When the site reads from Directus, it shows only Published items. Artists can publish their own profile changes (no owner approval needed for new photos and edits); revisit if the owners want approval later.

## 11. Shares for owners

- [x] Let owners create share links (view-only links for people without a login), for example so a guest artist can check a draft event before it's published. Artists still can't create them.

## 12. Wire the local site to Directus (do last)

Goal: save in Directus, see it on http://localhost:4321 in a second or two. Local only; deploy and GitHub setup can wait.

- [x] Finish the content: the pages collection (item 9), plus the shop info fields the site uses that Directus lacks (description, logo, map location, TikTok, footer credit, accounts note).
- [x] Add a read-only "Website" role with a static key; keep the key in the site's gitignored `.env`.
- [x] Write a Directus loader for Astro's content collections and use it in `content.config.ts`, keeping the existing schemas so pages barely change. A `.env` setting switches between Directus and the Markdown files.
- [x] Render Markdown fields (bios, event bodies) through Astro as now.
- [x] Images: switch `Img.astro`, the gallery, lightbox and event share image to Directus image URLs, using Directus resizing for srcset and Directus's stored image sizes.
- [x] Live refresh: the Astro dev server checks Directus's activity log every two seconds and reloads content after a change. (Changed from a Directus flow pinging the site: that would have meant opening the dev server to the local network.)
- [x] Show only Published items (item 10).
- [x] Check every page against the current site.

## 13. Trim the login page for owners

- [x] Owners see Directus's full user form on a login (theme, language, location, title and so on), most of which they can't change. Hide everything except what matters for managing an artist: name, email, password, status, role (read only) and the sign-in link button.
  - Done in the sign-in link button extension, since Directus won't let you hide its built-in login fields. On someone else's login, owners see name, email, password, status, role and the button; admins also keep the admin settings. Your own login shows everything as usual.

## 14. Catch bad values when saving

- [x] Add Directus validation matching the site's schema, with plain error messages on the field: booking link and social links must be full links starting with https://, event button link too; page addresses (slugs) lowercase letters, numbers and dashes only; map location as "latitude, longitude". A bad value should be stopped at save, not break the site build.

## 15. Preview pane while editing

- [x] Set Directus's preview URL for artists, events and pages to the matching page on the local site, so the real page shows beside the form.
- [x] Let the dev server show drafts in preview (for example a preview query parameter), since the site normally hides drafts.
  - The local site shows drafts at their own address with a red Draft banner; they stay out of lists and menus, and a real build leaves them out. Directus needed its security policy loosened to frame http://localhost:4321.

## 16. Artists land on their own profile

- [x] Default view for the Artist role: the artists list shows only their own entry (or opens straight to it), instead of every artist.
  - Artists open on their own profile the first time they sign in, and their artist list only shows their own entry.

## 17. Shrink huge photos on upload

- [x] Upload hook that caps original images at about 2,400px on the long side (keeping quality high), to save VPS space and speed up builds.
  - New luckyyou-shrink-photos extension. It also drops the photo's hidden details (EXIF), which can include where it was taken. Photos already in the library weren't changed.

## 18. Better list views

- [x] Role defaults: artists as cards with photos; events sorted by date with Draft/Published labels; pages in site order.
  - Events became cards too (flyer, status, date): a table ran off a phone screen.

## 19. Lucky You branding in the admin

- [x] Project name, logo, colors and a sign-in page photo in Directus settings, so it reads as Lucky You rather than Directus. (Photo from the shop's own images.)
  - The accent is a darker antique gold (#8c6d2c), since the sign's gold is too light for white text. Lettering over the sign photo clashed, so the sign-in page is just the photo.

## 20. Phone pass

- [x] Go through the main tasks at phone size (artist edits bio, uploads and reorders gallery photos, publishes; owner creates an event, makes a sign-in link) and fix what's awkward: an add-to-home-screen icon, hiding fields artists never use, anything else that turns up.
  - Fixed: both side menus covered the form on a phone's first visit; event table cut off; page address and login fields cluttered an artist's own profile; no home screen icon.

## 21. Brighter primary buttons

- [x] Primary buttons (Save, "Add days" and the like) in the antique gold read as disabled at a glance. Make just the primary buttons brighter, likely the sign's gold (#c9a44c) with dark text, through Directus's custom CSS setting in admin-settings.mjs. Keep the accent everywhere else (sidebar, chips, highlights) as it is, and keep disabled buttons visibly dimmer.
  - Done as planned: #c9a44c with Directus's dark button text (8:1), a lighter gold on hover. Secondary, danger and disabled buttons keep their own colors, and the sign-in button changed too.

## 22. Update the deploy plan for a Cloudflare Tunnel

- [x] Rewrite directus/DEPLOY-PLAN.md around a Cloudflare Tunnel in place of Caddy: Directus and a `cloudflared` container in their own compose project in /opt/directus-luckyyou on the Ping Stack Social box, no published ports, and no changes to Ping Stack Social (its Caddy, compose file, repo or deploys). Keep the memory cap, log rotation and nightly SQLite backup. Note the site on Cloudflare (Workers static assets, Web Analytics) and that the Cloudflare bill stays at $0 unless R2 or a domain transfer is added.
  - Done, and built: Directus and the tunnel run on the server, loaded with the live content. DEPLOY-PLAN.md now records the setup and what's left before cutover.

## 23. Download images at build time

- [x] A real build saves every Directus image it uses into the site, so Cloudflare serves the photos and the site keeps them when the server is down.
  - Saved to public/images/cms/<file id>/ and made into the usual smaller WebP copies. A build from the local Directus fetched 272 photos (59 MB), and a second build reused them. The dev server still links straight to Directus.

## 24. Rebuild the site on save

- [x] A Directus hook starts a Cloudflare build two minutes after the last change, so five quick edits start one build.
  - New luckyyou-rebuild extension. Edits to draft artists and events don't start a build; publishing, unpublishing and deleting do. Tested locally case by case, and on the server: a page save started a Cloudflare build two minutes later.

## 25. Shop page: Inside the shop and Shop life

- [x] Split the shop page's photos into two sections, with the 13 photos the first scrape missed from the old site's shop page (they only load as you scroll).
  - New "Shop life photos" field on the shop page (add-shop-life.mjs; setup.mjs runs it too). Inside the shop: the shop front, an artist at her station and the night sign. Shop life: the 13 old-site photos (conventions, guest spots, the crew), then the event posters, career fair, flash sheet and tattoo close-ups. Applied to the local and server Directus; the server's database was backed up first.
  - Only about 3 photos show the shop itself. The owners could add photos of the front room, stations, flash wall and lobby. The tattoo close-ups may fit better on the artists' pages.

## 26. Find out who did the tattoo close-ups in Shop life

- [ ] Ask the owners whose work the six close-ups are: shop-02 (flash sheet), shop-05 (panther on a knee), shop-08 (bugs and flowers on a leg), shop-09 (back piece), shop-10 (arm being tattooed) and shop-11 (portrait on a wrist). Move each to that artist's gallery in Directus.
  - The file names come from the old site's random Wix IDs, and none of the six is in an artist's gallery on the site.

## Not on the list, fixed along the way

- Pages no longer have a Draft/Published status. A draft page would have broken the site, since the menu and links always point to it. Page edits go live when saved; drafts are for artists and events.

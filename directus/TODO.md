# Directus prototype: queued changes

Waiting for Jason's "go". Add to this list as ideas come up; do them together.

## 1. Owners add and remove artists

- [ ] Owners can create logins, locked to the Artist role (validation rule), with only name, email, password and status editable.
- [ ] Owners can edit and suspend Artist logins only. They can't touch Owner or Administrator logins, or change anyone's role.
- [ ] Owners can pick the new login in an artist profile's owner field.
- [ ] Removing an artist means suspending the login, not deleting it. It can be turned back on later.
- [ ] Deleting a profile leaves its photos in the file library; note that for admin cleanup.

## 2. "Get sign-in link" for texting

Artists don't use email, so owners need a link they can text.

- [ ] Endpoint extension: builds a Directus set-password link the same way Directus does for its emails, signed with the server's secret.
  - The requester must be an Owner; the target must be an Artist login.
  - The link expires after 24 hours and stops working once used, because it's tied to the current password.
- [ ] Interface extension: a "Get sign-in link" button on a login in the User Directory, showing the link with a copy button.
- [ ] Works for new artists (first password) and forgotten passwords.
- [ ] Load both from `directus/extensions` in Docker Compose.
- [ ] Retest after any Directus upgrade, since it depends on how Directus builds its reset links internally.

## 3. Close the gallery gap

- [ ] An artist can currently add an existing photo to someone else's gallery through the API (they can't remove anything). Add a validation rule so artists can only add photos to their own gallery.

## 4. Checks in verify.mjs

- [ ] Sam can create an Artist login but not an Owner login.
- [ ] Sam can't suspend or edit Ellie's login or the admin's.
- [ ] Sam can make a sign-in link for Kyleigh but not for Ellie; Kyleigh can't make one at all.
- [ ] A used sign-in link stops working.
- [ ] Kyleigh can't add a photo to Sam's gallery.

## 5. Turn off the AI Assistant

- [ ] `AI_ENABLED=false` in docker-compose.yml. (Already applied early by mistake in commit 1d889d8; keep it or revert it, Jason's call.)

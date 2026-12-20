/** Leave out drafts. Drafts only reach the site in the local Directus preview (see
 *  src/lib/directus.ts), where they open at their own address with a Draft banner but stay
 *  out of lists and menus. */
export const listed = <T extends { data: { draft?: boolean } }>(entries: T[]) => entries.filter((e) => !e.data.draft);

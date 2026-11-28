import {
  siBluesky,
  siFacebook,
  siInstagram,
  siLinktree,
  siMastodon,
  siPinterest,
  siSnapchat,
  siThreads,
  siTiktok,
  siTumblr,
  siTwitch,
  siX,
  siYoutube,
} from 'simple-icons';

// Artists paste profile links in Pages CMS; the platform, icon, and handle come from the link.
// Brand icons are from Simple Icons (https://simpleicons.org, CC0).

export interface SocialLink {
  url: string;
  platform: string;
  /** What to show, e.g. "@2.can.sam" or "facebook.com/luckyyou" */
  handle: string;
  /** 24×24 SVG path */
  icon: string;
}

/** A plain globe for personal sites and anything we don't recognize. */
const GLOBE =
  'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-2.95a15.7 15.7 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.9 8ZM12 4.04A13.9 13.9 0 0 1 13.91 8h-3.82A13.9 13.9 0 0 1 12 4.04ZM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26Zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56A8 8 0 0 1 5.08 16Zm2.95-8H5.08a8 8 0 0 1 4.33-3.56A15.7 15.7 0 0 0 8.03 8ZM12 19.96A13.9 13.9 0 0 1 10.09 16h3.82A13.9 13.9 0 0 1 12 19.96ZM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4Zm.25 5.56c.6-1.11 1.06-2.3 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56ZM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38Z';

/** First path segment, without a leading @. */
const firstSegment = (u: URL) => decodeURIComponent(u.pathname.split('/').filter(Boolean)[0] ?? '').replace(/^@/, '');

const at = (name: string) => (name ? `@${name}` : '');

interface Platform {
  name: string;
  icon: string;
  hosts: string[];
  handle: (u: URL) => string;
}

const PLATFORMS: Platform[] = [
  { name: 'Instagram', icon: siInstagram.path, hosts: ['instagram.com'], handle: (u) => at(firstSegment(u)) },
  { name: 'TikTok', icon: siTiktok.path, hosts: ['tiktok.com'], handle: (u) => at(firstSegment(u)) },
  {
    name: 'Facebook',
    icon: siFacebook.path,
    hosts: ['facebook.com', 'fb.com'],
    // profile.php?id=… pages have no readable name
    handle: (u) => (u.pathname.startsWith('/profile.php') ? 'Facebook page' : firstSegment(u)),
  },
  { name: 'Threads', icon: siThreads.path, hosts: ['threads.net', 'threads.com'], handle: (u) => at(firstSegment(u)) },
  { name: 'X', icon: siX.path, hosts: ['x.com', 'twitter.com'], handle: (u) => at(firstSegment(u)) },
  {
    name: 'Bluesky',
    icon: siBluesky.path,
    hosts: ['bsky.app'],
    handle: (u) => at(decodeURIComponent(u.pathname.split('/').filter(Boolean)[1] ?? '')),
  },
  { name: 'YouTube', icon: siYoutube.path, hosts: ['youtube.com'], handle: (u) => at(firstSegment(u)) },
  { name: 'Pinterest', icon: siPinterest.path, hosts: ['pinterest.com'], handle: (u) => firstSegment(u) },
  {
    name: 'Snapchat',
    icon: siSnapchat.path,
    hosts: ['snapchat.com'],
    handle: (u) => decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? ''),
  },
  { name: 'Twitch', icon: siTwitch.path, hosts: ['twitch.tv'], handle: (u) => firstSegment(u) },
  {
    name: 'Tumblr',
    icon: siTumblr.path,
    hosts: ['tumblr.com'],
    handle: (u) => (u.hostname.split('.').length > 2 ? u.hostname.split('.')[0] : firstSegment(u)),
  },
  { name: 'Linktree', icon: siLinktree.path, hosts: ['linktr.ee'], handle: (u) => at(firstSegment(u)) },
];

/** Work out the platform, icon, and handle for a profile link. */
export function socialLink(url: string): SocialLink {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { url, platform: 'Website', handle: url, icon: GLOBE };
  }
  const host = u.hostname.replace(/^(www|m|mobile)\./, '').toLowerCase();
  const platform = PLATFORMS.find((p) => p.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
  if (platform) {
    return { url, platform: platform.name, handle: platform.handle(u) || platform.name, icon: platform.icon };
  }
  // Mastodon runs on many servers; its profile links look like https://server/@name
  const mastodon = u.pathname.match(/^\/@([^/]+)\/?$/);
  if (mastodon) {
    return { url, platform: 'Mastodon', handle: `@${mastodon[1]}@${host}`, icon: siMastodon.path };
  }
  return { url, platform: 'Website', handle: (host + u.pathname).replace(/\/$/, ''), icon: GLOBE };
}

/** The artist's venue.ink flash page, from their venue.ink booking link. */
export function venueFlashUrl(bookingUrl: string | undefined): string | undefined {
  if (!isVenue(bookingUrl)) return undefined;
  const u = new URL(bookingUrl!);
  const handle = u.pathname.split('/').filter(Boolean)[0];
  return handle ? `${u.origin}/${handle}/flash` : undefined;
}

/** Whether a booking link goes to venue.ink, so the Book button can show its droplet. */
export function isVenue(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return /(^|\.)venue\.ink$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

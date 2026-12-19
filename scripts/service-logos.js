// Only reviewed, unmodified files from media/services/ belong here.
// The build ships a logo, its attribution and its license together.
const cc = { label: 'CC BY-SA 4.0', href: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const mpl = { label: 'MPL 2.0', file: 'MPL-2.0.txt' };
export const logos = {
  firefox: {
    name: 'Firefox Browser',
    author: 'Mozilla',
    source: 'https://github.com/mozilla/protocol-assets/blob/main/logos/firefox/browser/logo.svg',
    license: mpl,
    notice: 'Firefox and the Firefox logo are trademarks of Mozilla.org in the U.S. and other countries.',
  },
  jellyfin: {
    name: 'Jellyfin',
    author: 'The Jellyfin Project',
    source: 'https://github.com/jellyfin/jellyfin-ux/blob/master/logos/SVG/jellyfin-icon--color-on-dark.svg',
    license: cc,
  },
  kimai: {
    name: 'Kimai',
    author: 'Kevin Papst and the Kimai project',
    source: 'https://github.com/kimai/images/blob/main/kimai_logo_transparent.svg',
    license: cc,
    notice: 'Kimai is a registered EU trademark of Kevin Papst.',
  },
  stonkarr: {
    name: 'Stonkarr',
    author: 'Stonkarr Contributors',
    source: 'https://github.com/imoDDomi/Stonkarr/blob/main/app/static/icon.svg',
    license: { label: 'MIT', file: 'stonkarr-MIT.txt' },
  },
  syncthing: {
    name: 'Syncthing',
    author: 'The Syncthing Authors',
    source: 'https://github.com/syncthing/syncthing/blob/main/assets/logo-only.svg',
    license: mpl,
  },
  tailscale: {
    name: 'Tailscale',
    author: 'Tailscale Inc. and contributors',
    source: 'https://github.com/tailscale/tailscale/blob/6f3a7a0da92249fbf42880a18bb4649567fda9cb/client/systray/tailscale.svg',
    license: { label: 'Client license (BSD 3-Clause)', file: 'tailscale-BSD-3-Clause.txt' },
    notice: 'Tailscale is a registered trademark of Tailscale Inc.',
  },
  'uptime-kuma': {
    name: 'Uptime Kuma',
    author: 'Louis Lam and contributors',
    source: 'https://github.com/louislam/uptime-kuma/blob/40e3957cdcfda5ae4e32750d8f723bfa664123d3/public/icon.svg',
    license: { label: 'App license (MIT)', file: 'uptime-kuma-MIT.txt' },
  },
  wireguard: {
    name: 'WireGuard',
    author: 'WireGuard LLC',
    source: 'https://github.com/WireGuard/wireguard-windows/blob/6ece77bc487c8aa697e3c092197621c4f3e5ccb8/ui/icon/wireguard.svg',
    license: { label: 'Client license (MIT)', file: 'wireguard-MIT.txt' },
    notice: 'WireGuard is a registered trademark of Jason A. Donenfeld.',
  },
};

export function usedLogos(items) {
  return Object.keys(logos).filter((id) => items.some((item) => item.logo === id));
}

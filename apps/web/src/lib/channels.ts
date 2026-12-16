/**
 * Where each published build is. None of these addresses holds a version, so a release cannot make
 * them stale. README.md and docs/user/install.mdx list the same places.
 */
export const CHANNELS = {
  chrome: "https://chromewebstore.google.com/detail/zimanyar/ohhlcklpkmmiedpjolbbloeanclpdoco",
  firefox: "https://addons.mozilla.org/firefox/addon/zimanyar/",
  release: "https://github.com/kanilabs/Zimanyar/releases/latest",
  ppa: "https://launchpad.net/~0xdolan/+archive/ubuntu/zimanyar",
  source: "https://github.com/kanilabs/Zimanyar",
} as const;

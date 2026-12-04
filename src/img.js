/* Smaller Wikimedia photos for phones.
   Star photos come from Wikimedia, often as the full original file (up to ~2 MB each) even where the app
   shows a 56px circle. Wikimedia serves resized copies of the same file at standard widths; sized() asks
   for the smallest standard width that still looks sharp at the displayed size (2× for retina screens).
   Non-Wikimedia URLs (news photos, uploads) pass through unchanged. */
const STEPS = [60, 120, 250, 330, 500, 960, 1280];
const WIKI = /^https?:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/([a-z-]+)\/(?:thumb\/)?([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)(?:\/\d+px-[^/?#]+)?(?:[?#].*)?$/i;

export function sized(url, cssPx) {
  if (!url || typeof url !== 'string') return url;
  const m = url.match(WIKI);
  if (!m) return url;
  const [, project, a, ab, file] = m;
  const want = Math.round(cssPx * 2);
  const w = STEPS.find((s) => s >= want) || STEPS[STEPS.length - 1];
  const ext = /\.(svg|tiff?)$/i.test(file) ? '.png' : /\.webp$/i.test(file) ? '' : '';
  return `https://upload.wikimedia.org/wikipedia/${project}/thumb/${a}/${ab}/${file}/${w}px-${file}${ext}`;
}

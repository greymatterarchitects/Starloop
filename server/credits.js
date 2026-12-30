// Photographer and licence of the star photos (Wikimedia). Creative Commons licences require showing both.
// The list is made by scripts/build-photo-credits.mjs.
import fs from 'node:fs';

const read = (f) => { try { return JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')); } catch { return {}; } };
const LIST = read('./photo-credits.json');
const FILE = /wikipedia\/([a-z-]+)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/;

/** { by, license, page } for a Wikimedia photo, or null for other pictures. */
export function photoCredit(url) {
  const m = String(url || '').match(FILE);
  if (!m) return null;
  let file; try { file = decodeURIComponent(m[2]); } catch { file = m[2]; }
  const c = LIST[`${m[1]}/${file}`];
  const page = `https://${m[1] === 'commons' ? 'commons.wikimedia.org' : `${m[1]}.wikipedia.org`}/wiki/File:${encodeURIComponent(file)}`;
  return { by: c?.[0] || 'Wikimedia Commons', license: c?.[1] || '', page };
}
/** True when Wikipedia only shows the photo under "fair use", so we may not use it. */
export function notFree(url) {
  const m = String(url || '').match(FILE);
  if (!m) return false;
  try { return LIST[`${m[1]}/${decodeURIComponent(m[2])}`] === false; } catch { return false; }
}

let all = null;
/** Every star photo with its credit, for the credits page. */
export function allCredits() {
  if (all) return all;
  const rows = new Map();
  for (const p of Object.values(read('./profiles.json'))) if (p?.image && !notFree(p.image)) rows.set(p.title, { name: p.title, ...photoCredit(p.image) });
  return (all = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name)));
}

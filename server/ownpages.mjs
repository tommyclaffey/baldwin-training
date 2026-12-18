// A store's own pages, written by its managers (Dec 17; Figma 09 · Idea Board → 57, 1208:6676, approved by Tommy).
//
// A restaurant that signs itself up used to get an empty "goes here" page for Our Story and the Floor Plan, with no way to
// fill it, while every job's path starts by reading them. Now a manager writes them where they live:
//
//   Our Story (A1 1208:6681 empty, A2 1208:7024 / A3 1208:7367 Edit Mode)
//     headline, the story (paragraphs), up to 3 photos, the people (name + role), the website.
//
// One row per store and page in own_pages (a JSON document). It has company_id and store_id, so the company's data export
// and deletion (server/companydata.mjs) pick it up without a change there. Saving an empty story removes the row, so the
// page goes back to its empty state and the path step hides again (content.mjs hiddenSlugs).
// Photos must be the company's own uploads (/media/<file>, a media row with this company_id), so a story can never show a
// file another company uploaded (the Nov 19 rule, server/files.mjs mediaVisible).
import { now } from './db.mjs';

export const STORY_LIMITS = { headline: 120, body: 6000, paragraphs: 20, photos: 3, people: 12, name: 60, role: 60, website: 200 };

export function migrateOwnPages(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS own_pages(store_id INTEGER NOT NULL, company_id INTEGER NOT NULL, slug TEXT NOT NULL,
    data TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by INTEGER, PRIMARY KEY(store_id, slug))`);
}

/** The store's own version of a page, or null. */
export function ownPage(db, storeId, slug) {
  const r = db.prepare('SELECT data, updated_at, updated_by FROM own_pages WHERE store_id = ? AND slug = ?').get(storeId, slug);
  if (!r) return null;
  try { return { ...JSON.parse(r.data), updatedAt: r.updated_at }; } catch { return null; }
}

/** Does this story have anything in it a person could read? */
export const hasStory = (s) => !!s && !!(s.headline || (s.paragraphs || []).length || (s.photos || []).length || (s.people || []).length);

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** A website the way people type it ("ironbarkkitchen.com") → https://… ; anything that isn't a web address → error. */
export function cleanWebsite(v) {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  if (raw.length > STORY_LIMITS.website) throw new Error('That web address is too long.');
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw); } catch { throw new Error('That doesn’t look like a web address. Try something like yourrestaurant.com.'); }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) throw new Error('That doesn’t look like a web address. Try something like yourrestaurant.com.');
  return url.href;
}

/** What a manager sent, checked and tidied. Throws Error(message) for anything we'd refuse. */
export function cleanStory(db, companyId, b) {
  const L = STORY_LIMITS;
  const headline = clip(b?.headline, L.headline);
  const bodyText = String(b?.body ?? '').replace(/\r\n?/g, '\n');
  if (bodyText.length > L.body) throw new Error(`The story is too long. Keep it under ${L.body.toLocaleString('en-US')} characters.`);
  const paragraphs = bodyText.split(/\n\s*\n/).map((p) => p.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim()).filter(Boolean);
  if (paragraphs.length > L.paragraphs) throw new Error(`That’s a lot of paragraphs. Keep it to ${L.paragraphs}.`);
  const photos = [];
  for (const p of (Array.isArray(b?.photos) ? b.photos : []).slice(0, L.photos + 1)) {
    const m = /^\/media\/([A-Za-z0-9][A-Za-z0-9._-]{0,200})$/.exec(String(p ?? ''));
    if (!m) throw new Error('One of the photos couldn’t be found. Add it again.');
    const own = db.prepare("SELECT 1 FROM media WHERE file = ? AND company_id = ? AND kind = 'file' AND archived_at IS NULL").get(m[1], companyId);
    if (!own) throw new Error('One of the photos couldn’t be found. Add it again.');
    if (!photos.includes(p)) photos.push(p);
  }
  if (photos.length > L.photos) throw new Error(`Up to ${L.photos} photos.`);
  const people = [];
  for (const x of Array.isArray(b?.people) ? b.people : []) {
    const name = clip(x?.name, L.name), role = clip(x?.role, L.role);
    if (!name && !role) continue;
    if (!name) throw new Error('Each person needs a name.');
    people.push({ name, role });
  }
  if (people.length > L.people) throw new Error(`Up to ${L.people} people.`);
  const website = cleanWebsite(b?.website);
  return { headline, paragraphs, photos, people, website };
}

/** Save (or, when nothing's left in it, remove) the store's story. Returns what's stored, or null. */
export function saveStory(db, { companyId, storeId, userId }, story) {
  if (!hasStory(story) && !story.website) {
    db.prepare("DELETE FROM own_pages WHERE store_id = ? AND slug = 'our-story'").run(storeId);
    return null;
  }
  db.prepare(`INSERT INTO own_pages(store_id, company_id, slug, data, updated_at, updated_by) VALUES (?,?,?,?,?,?)
    ON CONFLICT(store_id, slug) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
    .run(storeId, companyId, 'our-story', JSON.stringify(story), now(), userId);
  return ownPage(db, storeId, 'our-story');
}

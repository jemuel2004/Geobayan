/**
 * Real photos of facilities from open sources: OpenStreetMap links many schools, hospitals and town halls to a
 * Wikimedia Commons photo, either directly (`wikimedia_commons` or `image` tag) or through their Wikidata item
 * (its main image, property P18). The browser looks the photo up with Wikimedia's public APIs (no key needed)
 * and shows it with its author and license, as the license requires.
 */

export interface CommonsPhoto {
  /** Thumbnail, about 800 px wide. */
  url: string;
  /** The file's page on Commons (full size, author, license). */
  pageUrl: string;
  author: string | null;
  license: string | null;
}

export type PhotoRef = { file: string } | { wikidata: string };

const text = (attributes: Record<string, unknown> | null | undefined, key: string) => {
  const v = attributes?.[key];
  return typeof v === 'string' ? v.trim() : '';
};

/** "File:Name.jpg" from a Commons page or upload URL; null for any other address. */
export function commonsFileFromUrl(url: string): string | null {
  const page = url.match(/^https?:\/\/commons\.(?:m\.)?wikimedia\.org\/wiki\/(File:[^?#]+)/i);
  if (page) return safeDecode(page[1]!).replace(/_/g, ' ');
  const upload = url.match(/^https?:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i);
  if (upload) return `File:${safeDecode(upload[1]!).replace(/_/g, ' ')}`;
  return null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Where a facility's open photo can be found, from its imported OpenStreetMap tags; null when it has none. */
export function photoRef(attributes: Record<string, unknown> | null | undefined): PhotoRef | null {
  const commons = text(attributes, 'wikimedia_commons');
  if (/^file:/i.test(commons)) return { file: `File:${commons.slice(5).trim()}` };
  const fromImage = commonsFileFromUrl(text(attributes, 'image'));
  if (fromImage) return { file: fromImage };
  const wikidata = text(attributes, 'wikidata').toUpperCase();
  if (/^Q\d+$/.test(wikidata)) return { wikidata };
  return null;
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Wikimedia answered HTTP ${r.status}`);
  return r.json();
}

/** Plain text of a Commons metadata value (they are HTML snippets with links). */
function plain(html: unknown): string | null {
  if (typeof html !== 'string' || !html.trim()) return null;
  const textContent = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  const t = textContent.replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, 120) : null;
}

type ImageInfo = { thumburl?: string; url?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value?: unknown }> };

/** The photo with its credit, or null when the tags lead to no usable image. */
export async function fetchCommonsPhoto(ref: PhotoRef, width = 800): Promise<CommonsPhoto | null> {
  let file = 'file' in ref ? ref.file : null;
  if (!file && 'wikidata' in ref) {
    const d = (await getJson(
      `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${encodeURIComponent(ref.wikidata)}&property=P18&format=json&origin=*`,
    )) as { claims?: { P18?: { mainsnak?: { datavalue?: { value?: unknown } } }[] } };
    const name = d.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (typeof name !== 'string' || !name) return null;
    file = `File:${name}`;
  }
  if (!file) return null;
  const q = (await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=${width}` +
      `&titles=${encodeURIComponent(file)}&format=json&origin=*`,
  )) as { query?: { pages?: Record<string, { imageinfo?: ImageInfo[] }> } };
  const info = Object.values(q.query?.pages ?? {})[0]?.imageinfo?.[0];
  // Photos and drawings only (no PDFs, sounds or videos).
  if (!info?.descriptionurl || !/^image\//.test(info.mime ?? '')) return null;
  const url = info.thumburl ?? info.url;
  if (!url) return null;
  const meta = info.extmetadata ?? {};
  const author = plain(meta.Artist?.value);
  return {
    url,
    pageUrl: info.descriptionurl,
    // Placeholders such as "See below" or "Unknown author" are not a name; the Commons page has the details.
    author: author && !/^(see below|unknown|unknown author|author unknown|anonymous|not provided)\.?$/i.test(author) ? author : null,
    license: plain(meta.LicenseShortName?.value),
  };
}

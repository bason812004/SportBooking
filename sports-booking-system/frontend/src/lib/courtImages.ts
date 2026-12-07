/**
 * Verified, sport-specific court image pools and resolver.
 * - Preserves real partner-uploaded images (Cloudinary, Supabase, local uploads, custom URLs).
 * - Replaces broken 404 or mismatched legacy stock Unsplash URLs with verified photos matching the court's sport.
 */

export type SportImageKey =
  | "pickleball"
  | "badminton"
  | "football"
  | "tennis"
  | "basketball"
  | "volleyball"
  | "default";

export const SPORT_IMAGE_POOLS: Record<SportImageKey, readonly string[]> = {
  pickleball: [
    "https://images.unsplash.com/photo-1791856526498-6bfabcc0dd8c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1737476996922-828e3975f631?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1791856397884-3956ec76fdee?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1747027694256-575ee28c793e?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1769911112109-8ce1e4f75e19?auto=format&fit=crop&w=1200&q=80"
  ],
  badminton: [
    "https://images.unsplash.com/photo-1775993167393-f2add1f8eec2?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1780233689610-40fe317495c8?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1776999035766-9c2b5cddf613?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1613918108466-292b78a8ef95?auto=format&fit=crop&w=1200&q=80"
  ],
  football: [
    "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1570498839593-e565b39455fc?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1706675780107-7c43cc487928?auto=format&fit=crop&w=1200&q=80"
  ],
  tennis: [
    "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1560012057-4372e14c5085?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1530915365347-e35b749a0381?auto=format&fit=crop&w=1200&q=80"
  ],
  basketball: [
    "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1574623452334-1e0ac2b3ccb4?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1519861531473-9200262188bf?auto=format&fit=crop&w=1200&q=80"
  ],
  volleyball: [
    "https://images.unsplash.com/photo-1786025105884-ba823a321522?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1592656094267-764a45160876?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1547347298-4074fc3086f0?auto=format&fit=crop&w=1200&q=80"
  ],
  default: [
    "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1775993167393-f2add1f8eec2?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1791856526498-6bfabcc0dd8c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1200&q=80"
  ]
};

/** Legacy seeded Unsplash photo IDs that are 404 broken or unrelated (e.g. gym dumbbells). */
const BROKEN_OR_INVALID_UNSPLASH_IDS = [
  "photo-1534438327276-14e5300c3a48", // gym dumbbell rack
  "photo-1511067007772-9da29974ce45", // 404
  "photo-1529900240041-52c10c42ff8c", // 404
  "photo-1508098682722-e99c43a406b2", // 404
  "photo-1521537634581-0dced2fedc92", // 404
  "photo-1519766304817-4f37bda74a29" // 404
];

const UNSPLASH_ID_SPORT_OWNER: Record<string, SportImageKey> = {
  "photo-1526232761682-d26e03ac148e": "football",
  "photo-1579952363873-27f3bade9f55": "football",
  "photo-1574629810360-7efbbe195018": "football",
  "photo-1431324155629-1a6deb1dec8d": "football",
  "photo-1551958219-acbc608c6377": "football",
  "photo-1570498839593-e565b39455fc": "football",
  "photo-1706675780107-7c43cc487928": "football",
  "photo-1626224583764-f87db24ac4ea": "badminton",
  "photo-1613918108466-292b78a8ef95": "badminton",
  "photo-1775993167393-f2add1f8eec2": "badminton",
  "photo-1780233689610-40fe317495c8": "badminton",
  "photo-1776999035766-9c2b5cddf613": "badminton",
  "photo-1595435934249-5df7ed86e1c0": "tennis",
  "photo-1554068865-24cecd4e34b8": "tennis",
  "photo-1560012057-4372e14c5085": "tennis",
  "photo-1530915365347-e35b749a0381": "tennis",
  "photo-1622279457486-62dcc4a431d6": "tennis",
  "photo-1587280501635-68a0e82cd5ff": "tennis",
  "photo-1546519638-68e109498ffc": "basketball",
  "photo-1574623452334-1e0ac2b3ccb4": "basketball",
  "photo-1505666287802-931dc83948e9": "basketball",
  "photo-1519861531473-9200262188bf": "basketball",
  "photo-1612872087720-bb876e2e67d1": "volleyball",
  "photo-1592656094267-764a45160876": "volleyball",
  "photo-1547347298-4074fc3086f0": "volleyball",
  "photo-1786025105884-ba823a321522": "volleyball",
  "photo-1791856526498-6bfabcc0dd8c": "pickleball",
  "photo-1737476996922-828e3975f631": "pickleball",
  "photo-1791856397884-3956ec76fdee": "pickleball",
  "photo-1747027694256-575ee28c793e": "pickleball",
  "photo-1769911112109-8ce1e4f75e19": "pickleball"
};

function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export function detectSportImageKey(hint?: string | null): SportImageKey {
  if (!hint) return "default";
  const normalized = stripDiacritics(hint);
  if (normalized.includes("pickleball") || normalized.includes("pickle")) return "pickleball";
  if (normalized.includes("cau long") || normalized.includes("badminton")) return "badminton";
  if (
    normalized.includes("bong da") ||
    normalized.includes("san bong") ||
    normalized.includes("football") ||
    normalized.includes("futsal") ||
    normalized.includes("soccer")
  ) {
    return "football";
  }
  if (normalized.includes("tennis") || normalized.includes("quan vot")) return "tennis";
  if (normalized.includes("bong ro") || normalized.includes("basketball")) return "basketball";
  if (normalized.includes("bong chuyen") || normalized.includes("volleyball")) return "volleyball";
  return "default";
}

function hashOffset(seed?: string): number {
  if (!seed) return 0;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getSportFallbackImages(sportHint?: string | null, courtId?: string): string[] {
  const key = detectSportImageKey(sportHint);
  const pool = [...SPORT_IMAGE_POOLS[key]];
  if (!courtId || pool.length <= 1) return pool;
  const shift = hashOffset(courtId) % pool.length;
  return [...pool.slice(shift), ...pool.slice(0, shift)];
}

function isUsableUrlForSport(url: string, sportKey: SportImageKey): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (BROKEN_OR_INVALID_UNSPLASH_IDS.some((bad) => trimmed.includes(bad))) {
    return false;
  }
  // Keep every real uploaded photo (Cloudinary, Supabase, relative /uploads, custom CDN) untouched.
  if (!trimmed.includes("images.unsplash.com/")) return true;
  if (sportKey === "default") return true;

  const match = trimmed.match(/photo-[a-zA-Z0-9-]+/);
  if (!match) return true;
  const owner = UNSPLASH_ID_SPORT_OWNER[match[0]];
  // If this is a known legacy Unsplash photo belonging to a DIFFERENT sport, swap it out.
  if (owner && owner !== sportKey) return false;
  return true;
}

type CourtImageSource = {
  id?: string;
  name?: string;
  category?: { name?: string; slug?: string } | null;
  images?: Array<{ imageUrl: string }> | null;
};

function sportHintOf(court?: CourtImageSource | null): string {
  if (!court) return "";
  return [court.category?.slug, court.category?.name, court.name].filter(Boolean).join(" ");
}

/** Returns a deduplicated list of verified, sport-appropriate gallery URLs for a court. */
export function resolveCourtGalleryImages(court?: CourtImageSource | null): string[] {
  const hint = sportHintOf(court);
  const sportKey = detectSportImageKey(hint);
  const fallbacks = getSportFallbackImages(hint, court?.id);
  const rawUrls = (court?.images ?? []).map((item) => item.imageUrl).filter(Boolean);

  if (!rawUrls.length) return fallbacks;

  const usable = Array.from(new Set(rawUrls.filter((url) => isUsableUrlForSport(url, sportKey))));
  const hasRealPartnerUploads = rawUrls.some((url) => !url.includes("images.unsplash.com/"));

  // If the partner uploaded their own photos, show their actual usable photos (don't pad with stock photos).
  if (hasRealPartnerUploads && usable.length > 0) {
    return usable;
  }

  // For seeded Unsplash courts, fill any replaced broken/wrong stock slots with verified sport photos.
  if (usable.length === 0) return fallbacks;
  if (usable.length < fallbacks.length && rawUrls.length >= fallbacks.length) {
    const merged = [...usable];
    for (const candidate of fallbacks) {
      if (!merged.includes(candidate)) merged.push(candidate);
      if (merged.length >= fallbacks.length) break;
    }
    return merged;
  }
  return usable;
}

/** Downsizes Unsplash/Cloudinary URLs for card thumbnails to speed up page loads. */
export function optimizeCardImageUrl(url: string, width = 640): string {
  if (!url) return url;
  if (url.includes("images.unsplash.com/")) {
    if (/[?&]w=\d+/.test(url)) {
      return url.replace(/([?&])w=\d+/, `$1w=${width}`).replace(/([?&])q=\d+/, "$1q=75");
    }
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}auto=format&fit=crop&w=${width}&q=75`;
  }
  if (url.includes("res.cloudinary.com/") && url.includes("/upload/") && !url.includes("/upload/f_")) {
    return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width},c_limit/`);
  }
  return url;
}

/** Returns the best cover image for a court card. */
export function resolveCourtCoverImage(court?: CourtImageSource | null): string {
  const gallery = resolveCourtGalleryImages(court);
  return optimizeCardImageUrl(gallery[0] ?? SPORT_IMAGE_POOLS.default[0], 640);
}

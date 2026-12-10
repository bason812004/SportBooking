import { env } from "../../config/env.js";
import { logger } from "../utils/logger.js";
import { MemoryTtlCache } from "../utils/memoryCache.js";

/**
 * Coordinates for a court's address, looked up when a court is saved, so it shows in "near me" searches and distances.
 * OpenStreetMap Nominatim: no key, at most one request a second (its usage policy).
 *
 * The first result of a plain search is often wrong in Vietnam ("12 Trần Hưng Đạo, Đà Nẵng" lands in Hội An,
 * "16 Duy Tân" on Tống Duy Tân), and a map shows a stored point instead of the address, so a point is kept only when
 * it can be vouched for:
 *   1. the ward is one administrative boundary of that name in that province (old ward names often are not found);
 *   2. inside the ward, the same house number on the same street (HOUSE), or else the street itself, when every piece
 *      of it found in the ward lies within STREET_SPREAD_KM of the point (STREET).
 * Otherwise there is no point: the court stays out of distance searches and maps fall back to its address text.
 * Never throws: a slow or failed lookup gives up after GEOCODING_TIMEOUT_MS and the court is saved without one.
 */

/** Street + ward + province, as addresses are written since the 2025 reform; an old district would only mislead the search. */
export type CourtAddress = { address: string; ward?: string | null; city: string };
export type CourtLocation = { latitude: number; longitude: number; precision: "HOUSE" | "STREET" };

/** A Nominatim search result (format=jsonv2, addressdetails=1): only the fields read here. */
export type Place = {
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  category?: string;
  type?: string;
  /** south, north, west, east */
  boundingbox: [string, string, string, string];
  address?: Record<string, string | undefined>;
};

type Box = { south: number; north: number; west: number; east: number };
type Search = (params: Record<string, string>, signal: AbortSignal) => Promise<Place[]>;

/** Results asked for when finding a ward. */
const WARD_LIMIT = 10;
/** Results asked for per street search (Nominatim's maximum). A full page may hide more pieces of the street. */
const SEARCH_LIMIT = 40;
/** How far a court placed on its street (STREET) can be from the stored point, at most. */
export const STREET_SPREAD_KM = 1;
/** Nominatim's usage policy: no more than one request a second. */
const MIN_INTERVAL_MS = 1100;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Lower case, no diacritics, đ as d, other punctuation as single spaces: "Phường Thông Tây Hội" -> "phuong thong tay hoi". */
export function plainText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, " ")
    .trim();
}

const wardKey = (value: string | null | undefined) => plainText(value).replace(/^(phuong|xa|thi tran|dac khu|ward|p) /, "");
const streetKey = (value: string | null | undefined) => plainText(value).replace(/^(duong|pho|dai lo) /, "");
const provinceKey = (value: string) => plainText(value).replace(/^(thanh pho|tinh|tp) /, "");

/** The province as OpenStreetMap names it. Courts store Ho Chi Minh City as "TP.HCM" (frontend VIETNAM_PROVINCES). */
export function provinceName(city: string) {
  const compact = plainText(city).replace(/ /g, "");
  return ["tphcm", "hcm", "tphochiminh", "hochiminh", "thanhphohochiminh"].includes(compact) ? "Thành phố Hồ Chí Minh" : city.trim();
}

/**
 * The house number and the street of the first part of an address: "252/20/33 Phạm Văn Chiêu" gives "252/20/33" and
 * "Phạm Văn Chiêu"; "Số 12A Lê Lợi, KDC X" gives "12A" and "Lê Lợi"; "Đường số 7" has no house number.
 */
export function splitStreet(address: string) {
  const first = address.split(",")[0].trim().replace(/^(số|so)\s+(?=\S*\d)/i, "");
  const match = first.match(/^(\S*\d\S*)\s+(.+)$/);
  return match ? { houseNumber: match[1], street: match[2].trim() } : { houseNumber: null, street: first };
}

/** A plain house number ("397", "12A") can be matched to a house; an alley number ("252/20/33") cannot. */
const plainHouseNumber = (value: string | null) => (value && /^\d+[a-z]?$/i.test(value) ? value : null);

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function boxOf(place: Place): Box {
  const [south, north, west, east] = place.boundingbox.map(Number);
  return { south, north, west, east };
}
const inside = (box: Box, lat: number, lon: number) => lat >= box.south && lat <= box.north && lon >= box.west && lon <= box.east;

/**
 * The ward's box from a ward search, or null: only an administrative boundary of the same name in the same province
 * counts, and two of them (an old "Phường 3" exists in several districts) is no answer. A former ward's boundary is
 * used only when no current one matches.
 */
export function pickWard(places: Place[], input: Pick<CourtAddress, "ward" | "city">): Box | null {
  const ward = wardKey(input.ward);
  const province = provinceKey(provinceName(input.city));
  if (!ward || !province) return null;
  const same = places.filter(
    (place) =>
      place.category === "boundary" &&
      wardKey(place.name) === ward &&
      ` ${plainText(place.display_name)} `.includes(` ${province} `)
  );
  const current = same.filter((place) => place.type === "administrative");
  const candidates = current.length ? current : same.filter((place) => place.type === "historic");
  return candidates.length === 1 ? boxOf(candidates[0]) : null;
}

/**
 * The point to keep from a street search inside a ward, or null. HOUSE: the same house number on the same street.
 * STREET: a piece of the street, when the whole street inside the ward lies within STREET_SPREAD_KM of it. A full page
 * of results (alleys named after the street fill it quickly) may hide pieces anywhere in the ward, so the ward's whole
 * box is measured then instead of the pieces found.
 */
export function pickLocation(places: Place[], wanted: { houseNumber: string | null; street: string }, ward: Box): CourtLocation | null {
  const street = streetKey(wanted.street);
  if (!street) return null;
  const onStreet = places.filter((place) => streetKey(place.address?.road) === street && inside(ward, Number(place.lat), Number(place.lon)));
  const houseNumber = plainHouseNumber(wanted.houseNumber);
  const house = houseNumber ? onStreet.find((place) => plainText(place.address?.house_number) === plainText(houseNumber)) : undefined;
  if (house) return { latitude: Number(house.lat), longitude: Number(house.lon), precision: "HOUSE" };
  if (!onStreet.length) return null;

  // Each piece only counts as far as it lies inside the ward's box.
  const pieces = onStreet.map((place) => {
    const box = boxOf(place);
    return {
      south: Math.max(box.south, ward.south),
      north: Math.min(box.north, ward.north),
      west: Math.max(box.west, ward.west),
      east: Math.min(box.east, ward.east)
    };
  });
  const extent = places.length >= SEARCH_LIMIT ? ward : {
    south: Math.min(...pieces.map((box) => box.south)),
    north: Math.max(...pieces.map((box) => box.north)),
    west: Math.min(...pieces.map((box) => box.west)),
    east: Math.max(...pieces.map((box) => box.east))
  };
  const middle = { lat: (extent.south + extent.north) / 2, lon: (extent.west + extent.east) / 2 };
  const nearest = onStreet
    .map((place) => ({ lat: Number(place.lat), lon: Number(place.lon) }))
    .reduce((best, point) => (distanceKm(point, middle) < distanceKm(best, middle) ? point : best));
  const corners = [
    { lat: extent.south, lon: extent.west },
    { lat: extent.south, lon: extent.east },
    { lat: extent.north, lon: extent.west },
    { lat: extent.north, lon: extent.east }
  ];
  const spread = Math.max(...corners.map((corner) => distanceKm(nearest, corner)));
  return spread <= STREET_SPREAD_KM ? { latitude: nearest.lat, longitude: nearest.lon, precision: "STREET" } : null;
}

function nominatimSearch(baseUrl: string, userAgent: string): Search {
  return async (params, signal) => {
    const url = new URL("/search", baseUrl);
    const query = { format: "jsonv2", countrycodes: "vn", "accept-language": "vi", addressdetails: "1", dedupe: "0", ...params };
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const response = await fetch(url, { headers: { "User-Agent": userAgent }, signal });
    if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
    const body = (await response.json()) as unknown;
    return Array.isArray(body) ? (body as Place[]) : [];
  };
}

export function createGeocodingService(options: {
  enabled?: boolean;
  search?: Search;
  timeoutMs?: number;
  minIntervalMs?: number;
} = {}) {
  const enabled = options.enabled ?? env.GEOCODING_PROVIDER === "nominatim";
  const search = options.search ?? nominatimSearch(env.GEOCODING_BASE_URL, env.GEOCODING_USER_AGENT);
  const timeoutMs = options.timeoutMs ?? env.GEOCODING_TIMEOUT_MS;
  const minIntervalMs = options.minIntervalMs ?? MIN_INTERVAL_MS;
  // Found and not-found answers are kept; a failed request is not, so the next save asks again.
  const wards = new MemoryTtlCache<Box | null>(500);
  const locations = new MemoryTtlCache<CourtLocation | null>(500);
  let nextSlot = 0;

  /** One request, after waiting its turn. Throws when the deadline comes first, so no answer is cached. */
  async function request(params: Record<string, string>, deadline: number) {
    const now = Date.now();
    const start = Math.max(now, nextSlot);
    if (start >= deadline) throw new Error("Geocoding took too long");
    nextSlot = start + minIntervalMs;
    if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now));
    return search(params, AbortSignal.timeout(Math.max(1, deadline - Date.now())));
  }

  async function lookup(input: CourtAddress, deadline: number): Promise<CourtLocation | null> {
    const province = provinceName(input.city);
    const typed = input.ward!.trim();
    const ward = await wards.getOrSet(plainText(`${typed}, ${province}`), 7 * DAY_MS, async () => {
      // A ward typed without "Phường" can find only a place of that name (a former ward's square, a neighbourhood).
      const names = wardKey(typed) === plainText(typed) ? [typed, `Phường ${typed}`] : [typed];
      for (const name of names) {
        const box = pickWard(await request({ q: `${name}, ${province}`, limit: String(WARD_LIMIT) }, deadline), input);
        if (box) return box;
      }
      return null;
    });
    if (!ward) return null;

    const { houseNumber, street } = splitStreet(input.address);
    if (!streetKey(street)) return null;
    const viewbox = `${ward.west},${ward.north},${ward.east},${ward.south}`;
    // A plain house number is tried first; an alley address is placed by its street.
    const queries = plainHouseNumber(houseNumber) ? [`${houseNumber} ${street}`, street] : [street];
    for (const query of queries) {
      const places = await request({ street: query, viewbox, bounded: "1", limit: String(SEARCH_LIMIT) }, deadline);
      const found = pickLocation(places, { houseNumber, street }, ward);
      if (found) return found;
      // The street was found but cannot be placed closely enough: asking by its name alone will not help.
      if (places.some((place) => streetKey(place.address?.road) === streetKey(street))) return null;
    }
    return null;
  }

  return {
    async locate(input: CourtAddress): Promise<CourtLocation | null> {
      if (!enabled || !input.address?.trim() || !input.ward?.trim() || !input.city?.trim()) return null;
      const key = plainText([input.address, input.ward, input.city].join("|"));
      try {
        return await locations.getOrSet(key, DAY_MS, () => lookup(input, Date.now() + timeoutMs));
      } catch (error) {
        logger.warn("Court geocoding failed", { error: error instanceof Error ? error.message : String(error) });
        return null;
      }
    }
  };
}

export const geocodingService = createGeocodingService();

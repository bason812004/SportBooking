import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

mock.module("../../config/env.js", { namedExports: { env: {} } });
const { createGeocodingService, pickLocation, pickWard, plainText, provinceName, splitStreet } = await import("./geocoding.service.js");
type Place = import("./geocoding.service.js").Place;

/** A Nominatim result; the box defaults to the point itself. */
const place = (lat: number, lon: number, fields: Partial<Omit<Place, "lat" | "lon" | "boundingbox">> & { box?: [number, number, number, number] } = {}): Place => {
  const { box, ...rest } = fields;
  return { lat: String(lat), lon: String(lon), boundingbox: (box ?? [lat, lat, lon, lon]).map(String) as Place["boundingbox"], ...rest };
};
const wardBoundary = (name: string, province: string, type = "administrative") =>
  place(10.84, 106.65, { name, display_name: `${name}, ${province}, Việt Nam`, category: "boundary", type, box: [10.8306773, 10.8514332, 106.6401167, 106.6653255] });
// Phường Thông Tây Hội, as OpenStreetMap has it.
const ward = { south: 10.8306773, north: 10.8514332, west: 106.6401167, east: 106.6653255 };
const road = (name: string, lat: number, lon: number, box?: [number, number, number, number]) => place(lat, lon, { address: { road: name }, box });

describe("address parts", () => {
  it("compares names without diacritics, case or punctuation", () => {
    assert.equal(plainText("Phường Thông Tây Hội"), "phuong thong tay hoi");
    assert.equal(plainText("  Đường  Phạm Văn Đồng."), "duong pham van dong");
  });

  it("names Ho Chi Minh City as OpenStreetMap does", () => {
    for (const city of ["TP.HCM", "TP. Hồ Chí Minh", "Hồ Chí Minh", "tp hcm"]) assert.equal(provinceName(city), "Thành phố Hồ Chí Minh");
    assert.equal(provinceName(" Đà Nẵng "), "Đà Nẵng");
  });

  it("splits the house number from the street, before any comma", () => {
    assert.deepEqual(splitStreet("397 Phan Huy Ích"), { houseNumber: "397", street: "Phan Huy Ích" });
    assert.deepEqual(splitStreet("252/20/33 Phạm Văn Chiêu"), { houseNumber: "252/20/33", street: "Phạm Văn Chiêu" });
    assert.deepEqual(splitStreet("Số 12A Lê Lợi, KDC Him Lam"), { houseNumber: "12A", street: "Lê Lợi" });
    assert.deepEqual(splitStreet("Đường số 7"), { houseNumber: null, street: "Đường số 7" });
  });
});

describe("pickWard", () => {
  const input = { ward: "Thông Tây Hội", city: "TP.HCM" };

  it("takes the one boundary of that name in that province", () => {
    const box = pickWard([place(10.9, 106.7, { category: "highway", type: "motorway", name: "Thông Tây Hội" }), wardBoundary("Phường Thông Tây Hội", "Thành phố Hồ Chí Minh")], input);
    assert.deepEqual(box, ward);
  });

  it("refuses another province, another name, or two candidates", () => {
    assert.equal(pickWard([wardBoundary("Phường Thông Tây Hội", "Hà Nội")], input), null);
    assert.equal(pickWard([wardBoundary("Phường An Hội Tây", "Thành phố Hồ Chí Minh")], input), null);
    const old = { ward: "Phường 3", city: "TP.HCM" };
    assert.equal(pickWard([wardBoundary("Phường 3", "Thành phố Hồ Chí Minh", "historic"), wardBoundary("Phường 3", "Thành phố Hồ Chí Minh", "historic")], old), null);
  });

  it("uses a former ward only when no current one matches", () => {
    const current = wardBoundary("Phường Thông Tây Hội", "Thành phố Hồ Chí Minh");
    const former = { ...wardBoundary("Phường Thông Tây Hội", "Thành phố Hồ Chí Minh", "historic"), boundingbox: ["1", "2", "3", "4"] as Place["boundingbox"] };
    assert.deepEqual(pickWard([former, current], input), ward);
    assert.deepEqual(pickWard([former], input), { south: 1, north: 2, west: 3, east: 4 });
  });
});

describe("pickLocation", () => {
  it("keeps the house when the number and the street match", () => {
    const found = pickLocation(
      [road("Phan Huy Ích", 10.835, 106.645), place(10.84218, 106.63814, { address: { road: "Phan Huy Ích", house_number: "397" } })],
      { houseNumber: "397", street: "Phan Huy Ích" },
      { ...ward, west: 106.63 }
    );
    assert.deepEqual(found, { latitude: 10.84218, longitude: 106.63814, precision: "HOUSE" });
  });

  it("keeps a short street, a piece of it", () => {
    const found = pickLocation([road("Phạm Văn Chiêu", 10.84816, 106.64803, [10.8443, 10.8514, 106.6402, 106.6561])], { houseNumber: "252/20/33", street: "Phạm Văn Chiêu" }, ward);
    assert.deepEqual(found, { latitude: 10.84816, longitude: 106.64803, precision: "STREET" });
  });

  it("refuses a street spread over more than a kilometre of the ward", () => {
    const pieces = [road("Phạm Văn Chiêu", 10.835, 106.645), road("Phạm Văn Chiêu", 10.85, 106.66)];
    assert.equal(pickLocation(pieces, { houseNumber: null, street: "Phạm Văn Chiêu" }, ward), null);
  });

  it("measures the whole ward when a full page may hide more of the street", () => {
    // One piece of the street and 39 alleys named after it: the rest of the street could be anywhere in the ward.
    const page = [road("Phố Duy Tân", 10.84, 106.65), ...Array.from({ length: 39 }, (_, n) => road(`Ngõ ${n + 1} Phố Duy Tân`, 10.84, 106.65))];
    assert.equal(pickLocation(page, { houseNumber: "16", street: "Duy Tân" }, ward), null, "Thông Tây Hội is about 3 km across");
    const smallWard = { south: 10.836, north: 10.844, west: 106.646, east: 106.654 };
    assert.equal(pickLocation(page, { houseNumber: "16", street: "Duy Tân" }, smallWard)?.precision, "STREET");
    assert.equal(pickLocation(page.slice(0, 39), { houseNumber: "16", street: "Duy Tân" }, ward)?.precision, "STREET", "not full: the pieces found are the street");
  });

  it("ignores other streets, alleys and anything outside the ward", () => {
    const others = [road("Tống Duy Tân", 10.84, 106.65), road("Ngõ 11 Duy Tân", 10.84, 106.65), road("Phố Duy Tân", 21.03, 105.78)];
    assert.equal(pickLocation(others, { houseNumber: "16", street: "Duy Tân" }, ward), null);
    assert.equal(pickLocation([road("Phố Duy Tân", 10.84, 106.65)], { houseNumber: "16", street: "Duy Tân" }, ward)?.precision, "STREET");
  });

  it("never takes an alley address for a house on the main street", () => {
    const house = place(10.848, 106.648, { address: { road: "Phạm Văn Chiêu", house_number: "252" } });
    assert.equal(pickLocation([house], { houseNumber: "252/20/33", street: "Phạm Văn Chiêu" }, ward)?.precision, "STREET");
  });
});

describe("createGeocodingService", () => {
  const address = { address: "397 Phan Huy Ích", ward: "An Hội Tây", city: "TP.HCM" };
  const answers = (calls: Array<Record<string, string>>) => async (params: Record<string, string>) => {
    calls.push(params);
    if (params.q) return [{ ...wardBoundary("Phường An Hội Tây", "Thành phố Hồ Chí Minh"), boundingbox: ["10.8281991", "10.8607922", "106.6319429", "106.657177"] as Place["boundingbox"] }];
    return [place(10.84218, 106.63814, { address: { road: "Phan Huy Ích", house_number: "397" } })];
  };

  it("finds the ward, then the house inside it", async () => {
    const calls: Array<Record<string, string>> = [];
    const service = createGeocodingService({ enabled: true, search: answers(calls), timeoutMs: 1000, minIntervalMs: 0 });
    assert.deepEqual(await service.locate(address), { latitude: 10.84218, longitude: 106.63814, precision: "HOUSE" });
    assert.equal(calls[0].q, "An Hội Tây, Thành phố Hồ Chí Minh");
    assert.deepEqual({ street: calls[1].street, bounded: calls[1].bounded, viewbox: calls[1].viewbox }, {
      street: "397 Phan Huy Ích", bounded: "1", viewbox: "106.6319429,10.8607922,106.657177,10.8281991"
    });
    // Asked again: answered from memory.
    await service.locate(address);
    assert.equal(calls.length, 2);
  });

  it("does not search when turned off or without a ward", async () => {
    const calls: Array<Record<string, string>> = [];
    assert.equal(await createGeocodingService({ enabled: false, search: answers(calls), minIntervalMs: 0 }).locate(address), null);
    assert.equal(await createGeocodingService({ enabled: true, search: answers(calls), minIntervalMs: 0 }).locate({ ...address, ward: " " }), null);
    assert.equal(calls.length, 0);
  });

  it("gives null on a failure and asks again next time", async () => {
    let fail = true;
    const calls: Array<Record<string, string>> = [];
    const ok = answers(calls);
    const service = createGeocodingService({
      enabled: true,
      minIntervalMs: 0,
      timeoutMs: 1000,
      search: async (params) => {
        if (fail) throw new Error("HTTP 503");
        return ok(params);
      }
    });
    assert.equal(await service.locate(address), null);
    fail = false;
    assert.equal((await service.locate(address))?.precision, "HOUSE");
  });

  it("gives up when its turn would come after the deadline", async () => {
    const calls: Array<Record<string, string>> = [];
    const service = createGeocodingService({ enabled: true, search: answers(calls), timeoutMs: 50, minIntervalMs: 60_000 });
    assert.equal(await service.locate(address), null);
    assert.equal(calls.length, 1, "the ward search ran, the street search would have waited a minute");
  });
});

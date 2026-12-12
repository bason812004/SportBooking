import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateBookingCode, generatePaymentOrderCode } from "./bookingCodes.js";

describe("generateBookingCode", () => {
  it("keeps 19 characters: prefix, UTC yyMMddHHmmss, 5 unambiguous random characters", () => {
    const code = generateBookingCode("BK", new Date("2026-12-11T08:05:09.123Z"));
    assert.equal(code.length, 19);
    assert.match(code, /^BK261211080509[0-9A-HJKMNP-TV-Z]{5}$/);
    assert.match(generateBookingCode("WI"), /^WI\d{12}[0-9A-HJKMNP-TV-Z]{5}$/);
  });

  it("keeps the counter's transfer content (SPPAY + code) at 24 characters, as before", () => {
    assert.equal(`SPPAY${generateBookingCode("BK")}`.length, 24);
  });

  it("gives practically distinct codes to many bookings made in the same second", () => {
    // 33.5 million codes per second: a clash among 200 is ~0.06% likely, two clashes never; the old 900 clashed ~100%.
    const now = new Date("2026-12-11T08:05:09Z");
    const codes = new Set(Array.from({ length: 200 }, () => generateBookingCode("BK", now)));
    assert.ok(codes.size >= 199, `only ${codes.size} distinct codes of 200`);
  });
});

describe("generatePaymentOrderCode", () => {
  it("is the time in milliseconds, a positive safe integer payOS takes as orderCode", () => {
    const code = generatePaymentOrderCode(Date.now() + 60_000);
    assert.match(code, /^\d{13}$/);
    assert.ok(Number.isSafeInteger(Number(code)) && Number(code) > 0);
  });

  it("never repeats, even for payments made in the same millisecond", () => {
    const sameMillisecond = Date.now() + 120_000;
    const codes = Array.from({ length: 50 }, () => Number(generatePaymentOrderCode(sameMillisecond)));
    assert.equal(new Set(codes).size, 50);
    codes.slice(1).forEach((code, index) => assert.ok(code > codes[index]));
  });
});

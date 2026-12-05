import test from "node:test";
import assert from "node:assert/strict";
import { MemoryTtlCache } from "./memoryCache.js";

test("MemoryTtlCache caches values within TTL and expires them afterwards", async () => {
  const cache = new MemoryTtlCache<number>(10);
  let loads = 0;

  const first = await cache.getOrSet("k1", 40, async () => ++loads);
  const second = await cache.getOrSet("k1", 40, async () => ++loads);
  assert.equal(first, 1);
  assert.equal(second, 1);
  assert.equal(loads, 1);

  await new Promise((r) => setTimeout(r, 60));
  const third = await cache.getOrSet("k1", 40, async () => ++loads);
  assert.equal(third, 2);
  assert.equal(loads, 2);
});

test("MemoryTtlCache coalesces concurrent in-flight loads for the same key", async () => {
  const cache = new MemoryTtlCache<string>(10);
  let loads = 0;

  const loader = async () => {
    loads += 1;
    await new Promise((r) => setTimeout(r, 25));
    return "shared";
  };

  const results = await Promise.all([
    cache.getOrSet("same", 1000, loader),
    cache.getOrSet("same", 1000, loader),
    cache.getOrSet("same", 1000, loader)
  ]);

  assert.deepEqual(results, ["shared", "shared", "shared"]);
  assert.equal(loads, 1);
});

test("MemoryTtlCache invalidates by prefix and enforces maxEntries", () => {
  const cache = new MemoryTtlCache<number>(2);
  cache.set("court:1:w1", 1, 5000);
  cache.set("court:1:w2", 2, 5000);
  cache.set("court:2:w1", 3, 5000);

  assert.equal(cache.size, 2);
  assert.equal(cache.get("court:1:w1"), undefined);
  assert.equal(cache.get("court:1:w2"), 2);

  cache.invalidatePrefix("court:1:");
  assert.equal(cache.get("court:1:w2"), undefined);
  assert.equal(cache.get("court:2:w1"), 3);
});

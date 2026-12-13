import assert from "node:assert/strict";
import { mock, test } from "node:test";

const executed: string[] = [];
const transactions: string[][] = [];
mock.module("../../config/db.js", {
  namedExports: {
    prisma: {
      // The batch items are the SQL strings themselves here, so the test sees what one transaction runs, in order.
      $executeRawUnsafe: (sql: string) => {
        executed.push(sql);
        return sql;
      },
      $transaction: async (items: string[]) => {
        transactions.push(items);
        return items.map(() => 0);
      }
    }
  }
});

const { STARTUP_DDL_LOCK_TIMEOUT, addColumnIfMissingSql, dropConstraintIfPresentSql, runStartupDdl } = await import("./startupDdl.js");

test("a startup statement runs in its own transaction, after a lock_timeout, so it cannot queue behind a lock forever", async () => {
  await runStartupDdl("CREATE TABLE IF NOT EXISTS x (id int)");

  assert.equal(transactions.length, 1);
  assert.deepEqual(transactions[0], [`SET LOCAL lock_timeout = '${STARTUP_DDL_LOCK_TIMEOUT}'`, "CREATE TABLE IF NOT EXISTS x (id int)"]);
});

test("a column is added only when information_schema says it is missing, so an up-to-date table is never locked", () => {
  const sql = addColumnIfMissingSql("reviews", "is_edited", "boolean not null default false");

  assert.match(sql, /IF NOT EXISTS \(\s*SELECT 1 FROM information_schema\.columns/);
  assert.match(sql, /table_name = 'reviews' AND column_name = 'is_edited'/);
  assert.match(sql, /ALTER TABLE reviews ADD COLUMN is_edited boolean not null default false;/);
});

test("a constraint is dropped only while it is still there", () => {
  const sql = dropConstraintIfPresentSql("booking_services", "booking_services_service_id_fkey");

  assert.match(sql, /IF EXISTS \(\s*SELECT 1 FROM pg_constraint/);
  assert.match(sql, /t\.relname = 'booking_services'.*c\.conname = 'booking_services_service_id_fkey'/);
  assert.match(sql, /ALTER TABLE booking_services DROP CONSTRAINT booking_services_service_id_fkey;/);
});

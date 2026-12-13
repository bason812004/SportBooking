import { prisma } from "../../config/db.js";

/** How long a startup schema statement waits for a table lock before it gives up (Postgres lock_timeout). */
export const STARTUP_DDL_LOCK_TIMEOUT = "5s";

/**
 * Runs one idempotent schema statement of a module's startup check (ensure...Tables) so that it gives up after
 * STARTUP_DDL_LOCK_TIMEOUT instead of queueing behind a lock. An ALTER TABLE waiting for its exclusive lock also blocks
 * every later query on that table, so one stuck session (on 12/12 a Vercel instance frozen in the middle of
 * `alter table reviews`) made every request of every new instance hang until Vercel cut it at 30s. SET LOCAL lasts
 * only for this transaction, so it holds behind the Supavisor pooler too.
 */
export async function runStartupDdl(statement: string) {
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`SET LOCAL lock_timeout = '${STARTUP_DDL_LOCK_TIMEOUT}'`),
    prisma.$executeRawUnsafe(statement)
  ]);
}

/**
 * `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` takes the table's exclusive lock even when the column is already there,
 * on every cold start. This adds the column only when information_schema says it is missing, so a database that is
 * up to date is never locked. Table, column and definition are fixed strings from code, never request input.
 */
export function addColumnIfMissingSql(table: string, column: string, definition: string) {
  return `DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = '${table}' AND column_name = '${column}'
      ) THEN
        ALTER TABLE ${table} ADD COLUMN ${column} ${definition};
      END IF;
    END $$;`;
}

/** Same idea for `ALTER TABLE ... DROP CONSTRAINT IF EXISTS`: lock the table only when the constraint is still there. */
export function dropConstraintIfPresentSql(table: string, constraint: string) {
  return `DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = '${table}' AND t.relnamespace = current_schema()::regnamespace AND c.conname = '${constraint}'
      ) THEN
        ALTER TABLE ${table} DROP CONSTRAINT ${constraint};
      END IF;
    END $$;`;
}

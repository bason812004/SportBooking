import { PrismaClient } from "@prisma/client";

const isServerless = Boolean(process.env.VERCEL);

function getDatabaseUrl() {
  let url = process.env.DATABASE_URL || process.env.DIRECT_URL || "";
  if (!url) return url;

  const targetLimit = isServerless ? "10" : "30";
  if (url.includes("connection_limit=")) {
    url = url.replace(/connection_limit=\d+/, `connection_limit=${targetLimit}`);
  } else {
    const separator = url.includes("?") ? "&" : "?";
    url = `${url}${separator}connection_limit=${targetLimit}`;
  }

  if (url.includes("pool_timeout=")) {
    url = url.replace(/pool_timeout=\d+/, "pool_timeout=30");
  } else {
    const separator = url.includes("?") ? "&" : "?";
    url = `${url}${separator}pool_timeout=30`;
  }

  if (!url.includes("sslmode=")) {
    const separator = url.includes("?") ? "&" : "?";
    url = `${url}${separator}sslmode=require`;
  }

  if (!url.includes("connect_timeout=")) {
    const separator = url.includes("?") ? "&" : "?";
    url = `${url}${separator}connect_timeout=30`;
  }

  return url;
}

const debugSql = process.env.DEBUG_SQL === "1";

const globalForPrisma = globalThis as unknown as { __sportsBookingPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.__sportsBookingPrisma ??
  new PrismaClient({
    log: debugSql
      ? [{ emit: "event", level: "query" }, { emit: "stdout", level: "warn" }, { emit: "stdout", level: "error" }]
      : ["error"],
    datasources: {
      db: {
        url: getDatabaseUrl()
      }
    },
    // Supabase là DB từ xa: mỗi round-trip tốn hàng trăm ms, nên mặc định 5000ms của Prisma
    // khiến các interactive transaction nhiều bước bị đóng giữa chừng (P2028).
    transactionOptions: {
      maxWait: 10_000,
      timeout: 20_000
    }
  });

if (isServerless || process.env.NODE_ENV !== "production") {
  globalForPrisma.__sportsBookingPrisma = prisma;
}

if (debugSql) {
  (prisma as any).$on("query", (e: { query: string; params: string; duration: number }) => {
    console.log(`[QUERY] ${e.duration}ms ${e.query} -- params=${e.params}`);
  });
}

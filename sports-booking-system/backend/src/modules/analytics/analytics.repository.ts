import { Prisma } from "@prisma/client";
import { prisma } from "../../config/db.js";

function shortAnalyticsId() {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36).slice(-8);
  return `ae${randomPart}${timePart}`.slice(0, 20);
}

export const analyticsRepository = {
  async trackEvent(data: {
    userId?: string | null;
    partnerId?: string | null;
    eventType:
      | "COURT_VIEWED"
      | "COURT_SEARCHED"
      | "BOOKING_CREATED"
      | "BOOKING_CANCELLED"
      | "VOUCHER_CLAIMED"
      | "VOUCHER_APPLIED"
      | "TOURNAMENT_VIEWED"
      | "TOURNAMENT_REGISTERED"
      | "DYNAMIC_PRICE_VIEWED"
      | "DYNAMIC_PRICE_CALCULATED"
      | "PREDICTION_VIEWED"
      | "DEMAND_PREDICTION_GENERATED"
      | "TOURNAMENT_CREATED";
    entityType: string;
    entityId?: string | null;
    metadataJson?: Prisma.InputJsonValue;
  }) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      select 'ae' || lpad(nextval('seq_analytics_events')::text, 4, '0') as id
    `;
    return prisma.analyticsEvent.create({ data: { id: rows[0].id, ...data } });
  }
};

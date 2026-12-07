import { prisma } from "../../config/db.js";
function shortAnalyticsId() {
    const randomPart = Math.random().toString(36).slice(2, 10);
    const timePart = Date.now().toString(36).slice(-8);
    return `ae${randomPart}${timePart}`.slice(0, 20);
}
export const analyticsRepository = {
    async trackEvent(data) {
        const rows = await prisma.$queryRaw `
      select 'ae' || lpad(nextval('seq_analytics_events')::text, 4, '0') as id
    `;
        return prisma.analyticsEvent.create({ data: { id: rows[0].id, ...data } });
    }
};

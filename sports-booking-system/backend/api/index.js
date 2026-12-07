import { app } from "../dist/app.js";
import { ensureTeamChatTables } from "../dist/modules/team-posts/teamPost.repository.js";
import { ensureReviewTables } from "../dist/modules/reviews/review.repository.js";
import { ensureBookingTables } from "../dist/modules/bookings/booking.repository.js";
import { ensureServiceTables } from "../dist/modules/services/service.repository.js";

let initPromise = null;

function ensureInitialized() {
  if (!initPromise) {
    initPromise = Promise.all([
      ensureTeamChatTables().catch(() => {}),
      ensureReviewTables().catch(() => {}),
      ensureBookingTables().catch(() => {}),
      ensureServiceTables().catch(() => {})
    ]);
  }
  return initPromise;
}

export default async function handler(req, res) {
  await ensureInitialized();
  return app(req, res);
}

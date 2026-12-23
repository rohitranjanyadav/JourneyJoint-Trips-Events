// routes/itinerary.routes.ts

import { itineraryRoutes } from "../contract/itinerary.ts";
import {
  addActivity,
  addActivityComment,
  deleteActivity,
  getTripItinerary,
  toggleActivityStatus,
  updateActivity,
} from "../controllers/Itinerary.controller.ts";
import { contractRouter, register } from "../lib/http.ts";
import { protect } from "../middleware/auth.ts";
import { requireTripMember } from "../middleware/membership.ts";

const router = contractRouter("/itinerary"); // mounted at /api/itinerary in index.ts

// Every route checks trip membership (ai-plan §5.1). Routes that name an itinerary day resolve the
// trip from that day, so a client-supplied tripId can't point at a different trip.
register(router, itineraryRoutes.addActivity, protect, requireTripMember(["owner", "editor"]), addActivity);
register(router, itineraryRoutes.tripItinerary, protect, requireTripMember(), getTripItinerary);
register(router, itineraryRoutes.updateActivity, protect, requireTripMember(["owner", "editor"]), updateActivity);
register(router, itineraryRoutes.setActivityStatus, protect, requireTripMember(["owner", "editor"]), toggleActivityStatus);
register(router, itineraryRoutes.addComment, protect, requireTripMember(), addActivityComment);
register(router, itineraryRoutes.deleteActivity, protect, requireTripMember(["owner", "editor"]), deleteActivity);

export default router.router;

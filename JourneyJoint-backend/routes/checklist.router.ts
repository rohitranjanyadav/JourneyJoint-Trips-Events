// routes/checklist.router.ts

import { checklistRoutes } from "../contract/checklist.ts";
import { bulkAddChecklistItems, deleteChecklistItem, getTripChecklist, toggleItem, updateChecklistItem } from "../controllers/checklist.controller.ts";
import { contractRouter, register } from "../lib/http.ts";
import { protect } from "../middleware/auth.ts";
import { requireTripMember } from "../middleware/membership.ts";
import { EDIT_ROLES } from "../lib/tripPermissions.ts";

const router = contractRouter("/checklist"); // mounted at /api/checklist in index.ts

// Every route is membership-gated (design.md D-012).
register(router, checklistRoutes.addItems, protect, requireTripMember(EDIT_ROLES), bulkAddChecklistItems);
register(router, checklistRoutes.forTrip, protect, requireTripMember(), getTripChecklist);
register(router, checklistRoutes.toggleItem, protect, requireTripMember(EDIT_ROLES), toggleItem);
register(router, checklistRoutes.updateItem, protect, requireTripMember(EDIT_ROLES), updateChecklistItem);
register(router, checklistRoutes.deleteItem, protect, requireTripMember(EDIT_ROLES), deleteChecklistItem);

export default router.router;

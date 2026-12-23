import { memoryRoutes } from "../contract/memories.ts";
import { addAlbumLink, listTripMemories, uploadHighlightPhoto } from "../controllers/memories.controller.ts";
import { contractRouter, register } from "../lib/http.ts";
import { protect } from "../middleware/auth.ts";
import { requireTripMember } from "../middleware/membership.ts";
import { uploadSingleHighlightPhoto } from "../middleware/uploadMiddleware.ts";

const router = contractRouter("/memories");

register(router, memoryRoutes.list, protect, requireTripMember(), listTripMemories);
register(router, memoryRoutes.uploadPhoto, protect, requireTripMember(), uploadSingleHighlightPhoto, uploadHighlightPhoto);
register(router, memoryRoutes.addAlbumLink, protect, requireTripMember(), addAlbumLink);

export default router.router;

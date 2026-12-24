// GENERATED — copied from JourneyJoint-backend/contract by `npm run contract:sync`. Edit it there.

// contract/memories.ts — trip highlight photos and external album links.

import { z } from "zod";

import { Id, IsoDateTime, ok, route } from "./http.ts";
import { UserSummary } from "./users.ts";

export const MAX_HIGHLIGHT_PHOTOS = 20;
export const MAX_HIGHLIGHT_PHOTO_BYTES = 10 * 1024 * 1024;
export const ALBUM_LINK_HOSTS = ["drive.google.com", "photos.google.com", "photos.app.goo.gl"] as const;

export function isAllowedAlbumUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && ALBUM_LINK_HOSTS.includes(url.hostname as (typeof ALBUM_LINK_HOSTS)[number])
      && !url.port
      && !url.username
      && !url.password;
  } catch {
    return false;
  }
}

export const AlbumLinkBody = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(100, "Title must be 100 characters or fewer."),
  url: z.string().url("Enter a valid album URL.").max(2048).refine(isAllowedAlbumUrl, {
    message: "Use an HTTPS Google Drive or Google Photos link.",
  }),
});
export type AlbumLinkBody = z.input<typeof AlbumLinkBody>;

export const HighlightPhoto = z.object({
  _id: Id,
  tripId: Id,
  kind: z.literal("photo"),
  uploadedBy: z.union([Id, UserSummary]),
  originalName: z.string(),
  public_id: z.string(),
  originalUrl: z.string().url(),
  thumbnailUrl: z.string().url(),
  format: z.string(),
  size: z.number().int().nonnegative(),
  createdAt: IsoDateTime,
});
export type HighlightPhoto = z.infer<typeof HighlightPhoto>;

export const AlbumLink = z.object({
  _id: Id,
  tripId: Id,
  kind: z.literal("albumLink"),
  createdBy: z.union([Id, UserSummary]),
  title: z.string(),
  url: z.string().url().refine(isAllowedAlbumUrl),
  createdAt: IsoDateTime,
});
export type AlbumLink = z.infer<typeof AlbumLink>;

export const TripMemory = z.discriminatedUnion("kind", [HighlightPhoto, AlbumLink]);
export type TripMemory = z.infer<typeof TripMemory>;

const memoryListResponse = z.object({
  success: z.literal(true),
  data: z.object({
    photos: z.array(HighlightPhoto),
    albumLinks: z.array(AlbumLink),
    photoCount: z.number().int().nonnegative(),
  }),
});

export const memoryRoutes = {
  list: route({
    method: "GET",
    path: "/memories/:tripId",
    response: memoryListResponse,
  }),
  uploadPhoto: route({
    method: "POST",
    path: "/memories/:tripId/photos",
    multipart: { file: "file" },
    response: ok(HighlightPhoto),
  }),
  addAlbumLink: route({
    method: "POST",
    path: "/memories/:tripId/album-links",
    body: AlbumLinkBody,
    response: ok(AlbumLink),
  }),
};

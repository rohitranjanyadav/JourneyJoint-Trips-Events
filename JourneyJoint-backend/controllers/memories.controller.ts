import cloudinary from "../config/cloudinary.ts";
import { MAX_HIGHLIGHT_PHOTOS, memoryRoutes } from "../contract/memories.ts";
import { HttpError, handle, success } from "../lib/http.ts";
import { bumpRevisionFor } from "../lib/revisions.ts";
import { currentUser } from "../middleware/auth.ts";
import { currentTrip } from "../middleware/membership.ts";
import Memory from "../models/memory.model.ts";
import Trip from "../models/trip.model.ts";

function photoResponse(memory: {
  _id: unknown;
  tripId: unknown;
  createdBy: unknown;
  originalName: string;
  public_id: string;
  originalUrl: string;
  thumbnailUrl: string;
  format: string;
  size: number;
  createdAt: Date;
}) {
  return {
    _id: String(memory._id),
    tripId: String(memory.tripId),
    kind: "photo" as const,
    uploadedBy: String(memory.createdBy),
    originalName: memory.originalName,
    public_id: memory.public_id,
    originalUrl: memory.originalUrl,
    thumbnailUrl: memory.thumbnailUrl,
    format: memory.format,
    size: memory.size,
    createdAt: memory.createdAt.toISOString(),
  };
}

function albumLinkResponse(memory: {
  _id: unknown;
  tripId: unknown;
  createdBy: unknown;
  title: string;
  url: string;
  createdAt: Date;
}) {
  return {
    _id: String(memory._id),
    tripId: String(memory.tripId),
    kind: "albumLink" as const,
    createdBy: String(memory.createdBy),
    title: memory.title,
    url: memory.url,
    createdAt: memory.createdAt.toISOString(),
  };
}

async function removeUnrecordedPhoto(publicId: string): Promise<void> {
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
      type: "upload",
      invalidate: true,
    });
    if (result.result !== "ok" && result.result !== "not found") {
      throw new Error(`Cloudinary returned ${result.result} while removing an unrecorded photo.`);
    }
  } catch (error) {
    console.error("Could not remove an unrecorded highlight photo:", error);
    throw new HttpError(502, "Photo upload could not be completed or cleaned up. Contact support if it remains visible.");
  }
}

export const listTripMemories = handle(memoryRoutes.list, async (_input, req) => {
  const tripId = currentTrip(req).trip._id;
  const [photos, albumLinks] = await Promise.all([
    Memory.find({ tripId, kind: "photo" }).sort({ createdAt: -1 }).lean(),
    Memory.find({ tripId, kind: "albumLink" }).sort({ createdAt: -1 }).lean(),
  ]);
  return success({
    photos: photos.map((photo) => photoResponse({
      _id: photo._id,
      tripId: photo.tripId,
      createdBy: photo.createdBy,
      originalName: photo.originalName ?? "",
      public_id: photo.public_id ?? "",
      originalUrl: photo.originalUrl ?? "",
      thumbnailUrl: photo.thumbnailUrl ?? "",
      format: photo.format ?? "",
      size: photo.size ?? 0,
      createdAt: photo.createdAt,
    })),
    albumLinks: albumLinks.map((link) => albumLinkResponse({
      _id: link._id,
      tripId: link.tripId,
      createdBy: link.createdBy,
      title: link.title ?? "",
      url: link.url ?? "",
      createdAt: link.createdAt,
    })),
    photoCount: photos.length,
  });
});

export const uploadHighlightPhoto = handle(memoryRoutes.uploadPhoto, async (_input, req, res) => {
  const { trip } = currentTrip(req);
  const file = req.file;
  if (!file) throw new HttpError(400, "Choose a photo to upload.");
  if (file.size > 10 * 1024 * 1024) throw new HttpError(413, "Each highlight photo must be 10 MB or smaller.");

  const reserve = await Trip.updateOne(
    {
      _id: trip._id,
      $or: [
        { memoryPhotoCount: { $lt: MAX_HIGHLIGHT_PHOTOS } },
        { memoryPhotoCount: { $exists: false } },
      ],
    },
    { $inc: { memoryPhotoCount: 1 } },
  );
  if (reserve.modifiedCount !== 1) {
    await removeUnrecordedPhoto(file.filename);
    throw new HttpError(409, `A trip can have at most ${MAX_HIGHLIGHT_PHOTOS} highlight photos.`);
  }

  const thumbnailUrl = cloudinary.url(file.filename, {
    secure: true,
    resource_type: "image",
    type: "upload",
    transformation: [{ width: 480, height: 320, crop: "fill", quality: "auto", fetch_format: "auto" }],
  });
  const format = file.mimetype.slice(file.mimetype.indexOf("/") + 1);

  let memory;
  try {
    memory = await Memory.create({
      tripId: trip._id,
      kind: "photo",
      createdBy: currentUser(req)._id,
      originalName: file.originalname,
      public_id: file.filename,
      originalUrl: file.path,
      thumbnailUrl,
      format,
      size: file.size,
    });
  } catch (error) {
    const release = await Trip.updateOne({ _id: trip._id }, { $inc: { memoryPhotoCount: -1 } });
    if (release.modifiedCount !== 1) {
      console.error("Could not release a reserved highlight-photo slot after a failed save.", { tripId: trip._id, error });
    }
    await removeUnrecordedPhoto(file.filename);
    throw error;
  }

  await bumpRevisionFor(req, trip._id, "files");
  res.status(201);
  return success(photoResponse({
    _id: memory._id,
    tripId: memory.tripId,
    createdBy: memory.createdBy,
    originalName: memory.originalName ?? file.originalname,
    public_id: memory.public_id ?? file.filename,
    originalUrl: memory.originalUrl ?? file.path,
    thumbnailUrl: memory.thumbnailUrl ?? thumbnailUrl,
    format: memory.format ?? format,
    size: memory.size ?? file.size,
    createdAt: memory.createdAt,
  }));
});

export const addAlbumLink = handle(memoryRoutes.addAlbumLink, async ({ body }, req, res) => {
  const tripId = currentTrip(req).trip._id;
  const memory = await Memory.create({
    tripId,
    kind: "albumLink",
    createdBy: currentUser(req)._id,
    title: body.title,
    url: body.url,
  });
  await bumpRevisionFor(req, tripId, "files");
  res.status(201);
  return success(albumLinkResponse({
    _id: memory._id,
    tripId: memory.tripId,
    createdBy: memory.createdBy,
    title: memory.title ?? body.title,
    url: memory.url ?? body.url,
    createdAt: memory.createdAt,
  }));
});

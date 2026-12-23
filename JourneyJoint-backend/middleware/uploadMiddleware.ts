// middleware/uploadMiddleware.ts

import type { Request, RequestHandler } from "express";
import type { UploadApiOptions, UploadApiResponse } from "cloudinary";
import multer from "multer";
import type { StorageEngine } from "multer";

import cloudinary from "../config/cloudinary.ts";
import { fileRoutes } from "../contract/files.ts";
import { isPublicScope } from "../lib/files.ts";
import { HttpError } from "../lib/http.ts";
import { MAX_HIGHLIGHT_PHOTO_BYTES } from "../contract/memories.ts";

/** A field from a parsed query string or multipart body, or undefined. */
function readField(source: unknown, key: string): unknown {
  return typeof source === "object" && source !== null && key in source
    ? (source as Record<string, unknown>)[key] // `key in source` was just checked
    : undefined;
}

async function uploadParams(req: Request, file: Express.Multer.File): Promise<UploadApiOptions> {
  // Trip documents are uploaded as `authenticated`, so they are never served from a permanent
  // public URL (design.md D-012). Images rendered straight from a URL stay public — see
  // lib/files.ts for why — and say so with `?scope=public`.
  //
  // The scope is read from the query string, not the body: with multipart, a body field is only
  // parsed if it appears before the file part, and clients can't be relied on to order it.
  const memoryPhoto = req.method === "POST" && /\/photos\/?$/.test(req.path);
  const cover = memoryPhoto || isPublicScope(readField(req.query, "scope") ?? readField(req.body, "scope"));

  return {
    folder: memoryPhoto ? "TripTribe/Highlights" : "TripTribe",
    resource_type: memoryPhoto ? "image" : "auto",
    type: cover ? "upload" : "authenticated",
    public_id: Date.now() + "-" + file.originalname,
  };
}

const storage: StorageEngine = {
  _handleFile(req, file, callback) {
    void (async () => {
      const options = await uploadParams(req, file);
      const response = await new Promise<UploadApiResponse>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
          if (error) reject(new Error(error.message));
          else if (!result) reject(new Error("Cloudinary returned no upload result"));
          else resolve(result);
        });
        file.stream.pipe(stream);
      });

      callback(undefined, {
        path: response.secure_url,
        size: response.bytes,
        filename: response.public_id,
      });
    })().catch((error: unknown) => {
      callback(error instanceof Error ? error : new Error(String(error)));
    });
  },

  _removeFile(_req, file, callback) {
    if (!file.filename) {
      callback(new Error("Cloudinary file identifier is missing"));
      return;
    }

    cloudinary.uploader.destroy(file.filename, { invalidate: true }, (error) => {
      callback(error ? new Error(String(error.message ?? error)) : null);
    });
  },
};

/**
 * Cloudinary's own ceiling is the real limit here — 10MB for images and raw files on the free
 * plan, more for video — and it is enforced remotely, after the whole body has been streamed
 * up. Declaring a limit locally lets an oversized file be rejected before that round trip,
 * with an error the client can actually act on.
 *
 * multer's default is Infinity, so before this there was no local limit at all; a too-large
 * file failed inside Cloudinary and surfaced as an opaque 500.
 */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const upload = multer({ storage, limits: { fileSize: MAX_UPLOAD_BYTES } });

/**
 * Turns upload failures into statuses a client can branch on: 413 for a file over the limit
 * (ours or Cloudinary's), 400 for a malformed multipart request, 502 for anything Cloudinary threw
 * while the file streamed. Without this every one of these became a generic 500.
 */
function uploadError(err: unknown, maxBytes: number): HttpError {
  if (err instanceof HttpError) return err;
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return new HttpError(413, `File is too large. The limit is ${Math.round(maxBytes / 1024 / 1024)}MB.`);
    }
    return new HttpError(400, err.message);
  }

  // Cloudinary reports its own cap as an http_code 400 with this message shape.
  const raw = readField(err, "message");
  const message = typeof raw === "string" && raw ? raw : "Upload failed";
  if (/file size too large|maximum is/i.test(message)) return new HttpError(413, message);

  return new HttpError(502, `Upload failed: ${message}`);
}

/**
 * Streams the request's single `file` part to Cloudinary and sets `req.file`. Only upload
 * failures are translated; it runs after `protect`, whose errors pass through untouched.
 */
function runUpload(middleware: RequestHandler, maxBytes: number): RequestHandler {
  return (req, res, next) => {
    middleware(req, res, (err?: unknown) => {
    if (err) next(uploadError(err, maxBytes));
    else next();
    });
  };
}

export const uploadSingleFile: RequestHandler = runUpload(
  upload.single(fileRoutes.uploadRaw.multipart.file),
  MAX_UPLOAD_BYTES,
);

const allowedTripFileTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const tripFileUpload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(_req, file, callback) {
    if (!allowedTripFileTypes.has(file.mimetype.toLowerCase())) {
      callback(new HttpError(400, "Upload a PDF, JPG or PNG file."));
      return;
    }
    callback(null, true);
  },
});

export const uploadSingleTripFile: RequestHandler = (req, res, next) => {
  const isPublicCover = isPublicScope(readField(req.query, "scope"));
  const middleware = isPublicCover
    ? upload.single(fileRoutes.uploadRaw.multipart.file)
    : tripFileUpload.single(fileRoutes.uploadRaw.multipart.file);
  const maxBytes = isPublicCover ? MAX_UPLOAD_BYTES : 10 * 1024 * 1024;
  runUpload(middleware, maxBytes)(req, res, next);
};

const allowedPhotoMimeTypes = new Set([
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const photoUpload = multer({
  storage,
  limits: { fileSize: MAX_HIGHLIGHT_PHOTO_BYTES },
  fileFilter(_req, file, callback) {
    if (!allowedPhotoMimeTypes.has(file.mimetype.toLowerCase())) {
      callback(new HttpError(400, "Only photo image files are allowed; videos and documents aren't accepted."));
      return;
    }
    callback(null, true);
  },
});

export const uploadSingleHighlightPhoto: RequestHandler = runUpload(
  photoUpload.single(fileRoutes.uploadRaw.multipart.file),
  MAX_HIGHLIGHT_PHOTO_BYTES,
);

export default upload;

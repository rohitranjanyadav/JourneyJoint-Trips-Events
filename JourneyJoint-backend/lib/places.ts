// Geoapify adapter for place search, details, routing and static maps.
// Public place IDs are prefixed so legacy Google IDs can never be sent upstream.

import type { AnyBulkWriteOperation } from "mongoose";
import { z } from "zod";

import { PHOTO_REF_PATTERN, PLACE_ID_PATTERN, PlacePhoto } from "../contract/places.ts";
import PlaceCache, { type PlaceCacheFields } from "../models/placeCache.model.ts";

export { PHOTO_REF_PATTERN, PLACE_ID_PATTERN };
export type { PlacePhoto };

export const CACHE_DAYS = 30;
const GEOAPIFY_ID_PREFIX = "geoapify:";
const GEOCODE_URL = "https://api.geoapify.com/v1/geocode";
const DETAILS_URL = "https://api.geoapify.com/v2/place-details";
const ROUTING_URL = "https://api.geoapify.com/v1/routing";
const STATIC_MAP_URL = "https://maps.geoapify.com/v1/staticmap";

export class PlacesError extends Error {
  readonly statusCode: number;
  readonly code: "PLACES_NOT_CONFIGURED" | "QUOTA_EXCEEDED" | undefined;
  readonly retryable: boolean;
  readonly status: number | undefined;

  constructor(message: string, { statusCode, code, retryable = false, status }: { statusCode: number; code?: "PLACES_NOT_CONFIGURED" | "QUOTA_EXCEEDED"; retryable?: boolean; status?: number }) {
    super(message);
    this.name = "PlacesError";
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

function geoapifyKey(): string {
  const key = process.env.GEOAPIFY_SERVER_KEY;
  if (!key) throw new PlacesError("Geoapify is not configured", { statusCode: 503, code: "PLACES_NOT_CONFIGURED" });
  return key;
}

export const mapsConfigured = (): boolean => Boolean(process.env.GEOAPIFY_SERVER_KEY);

const GeoError = z.object({ message: z.string().optional() });
const GeoResult = z.object({ place_id: z.string().optional(), formatted: z.string().optional(), name: z.string().optional(), lat: z.number().optional(), lon: z.number().optional(), country: z.string().optional(), state: z.string().optional(), categories: z.array(z.string()).optional(), result_type: z.string().optional() });
const GeoSearchResponse = z.object({ results: z.array(z.unknown()).optional() });
const GeoDetailsResponse = z.object({ features: z.array(z.unknown()).optional() });
const GeoDetailFeature = z.object({ properties: GeoResult.optional(), geometry: z.object({ coordinates: z.array(z.number()).min(2).optional() }).optional() });
const GeoRouteResponse = z.object({ features: z.array(z.object({ properties: z.object({ legs: z.array(z.object({ time: z.number().optional() })).optional() }).optional() })).optional() });

function parse<S extends z.ZodType>(schema: S, value: unknown, label: string): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new PlacesError(`Geoapify sent an unexpected ${label}: ${result.error.issues[0]?.message}`, { statusCode: 502 });
}

async function callGeoapify(url: URL): Promise<unknown> {
  url.searchParams.set("apiKey", geoapifyKey());
  let response: Response;
  try { response = await fetch(url, { signal: AbortSignal.timeout(15_000) }); }
  catch (error) { throw new PlacesError(`Geoapify could not be reached: ${error instanceof Error ? error.message : "request failed"}`, { statusCode: 502, retryable: true }); }
  const text = await response.text();
  let data: unknown = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* empty */ }
  if (!response.ok) {
    const detail = GeoError.safeParse(data);
    const message = `Geoapify ${response.status}: ${detail.success ? detail.data.message ?? "request failed" : "request failed"}`;
    if (response.status === 401 || response.status === 403) {
      console.error(`[places] ${message}`);
      throw new PlacesError(message, { statusCode: 503, code: "PLACES_NOT_CONFIGURED", status: response.status });
    }
    if (response.status === 429) throw new PlacesError(message, { statusCode: 429, code: "QUOTA_EXCEEDED", retryable: true, status: 429 });
    throw new PlacesError(message, { statusCode: response.status === 400 || response.status === 404 ? 404 : 502, retryable: response.status >= 500, status: response.status });
  }
  return data;
}

export const OpeningHours = z.object({ periods: z.array(z.looseObject({})), weekdayDescriptions: z.array(z.string()) });
export type OpeningHours = z.infer<typeof OpeningHours>;
export interface Place { placeId: string; name: string; address: string; lat?: number; lng?: number; types: string[]; country?: string; admin1?: string; priceLevel?: number | null; rating?: number; openingHours?: OpeningHours; photos?: PlacePhoto[]; }
export interface StoredPlace { placeId: string; name?: string | null; address?: string | null; lat?: number | null; lng?: number | null; types?: string[] | null; country?: string | null; admin1?: string | null; priceLevel?: number | null; rating?: number | null; openingHours?: OpeningHours | null; photos?: PlacePhoto[]; fetchedAt?: Date | null; }

const CachedPhotos = z.array(PlacePhoto);
export function cachedPhotos(value: unknown): PlacePhoto[] | undefined { if (value === undefined || value === null) return undefined; const parsed = CachedPhotos.safeParse(value); return parsed.success ? parsed.data : undefined; }
function cachedOpeningHours(value: unknown): OpeningHours | null { const parsed = OpeningHours.safeParse(value); return parsed.success ? parsed.data : null; }
export function fromCacheRow(row: PlaceCacheFields): StoredPlace {
  return { placeId: row.placeId, name: row.name, address: row.address, lat: row.lat, lng: row.lng, types: row.types, country: row.country, admin1: row.admin1, priceLevel: row.priceLevel, rating: row.rating, openingHours: cachedOpeningHours(row.openingHours), photos: cachedPhotos(row.photos), fetchedAt: row.fetchedAt };
}

const publicId = (id: string): string => `${GEOAPIFY_ID_PREFIX}${id}`;
const rawId = (id: string): string | null => id.startsWith(GEOAPIFY_ID_PREFIX) ? id.slice(GEOAPIFY_ID_PREFIX.length) : null;
function toPlace(raw: z.infer<typeof GeoResult>, fallbackId = "", coordinates?: readonly number[]): Place {
  const id = raw.place_id ?? fallbackId;
  return { placeId: id ? publicId(id) : "", name: raw.name ?? raw.formatted ?? "", address: raw.formatted ?? "", lat: raw.lat ?? coordinates?.[1], lng: raw.lon ?? coordinates?.[0], types: raw.categories ?? (raw.result_type ? [raw.result_type] : []), country: raw.country, admin1: raw.state };
}
function placesFrom(data: unknown): Place[] {
  return (parse(GeoSearchResponse, data, "geocoding response").results ?? []).flatMap((item) => { const result = GeoResult.safeParse(item); if (!result.success) return []; const place = toPlace(result.data); return place.placeId && Number.isFinite(place.lat) && Number.isFinite(place.lng) ? [place] : []; });
}
function definedOnly<T extends object>(object: T): Partial<T> { return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as Partial<T>; }
async function cachePlaces(places: readonly Place[]): Promise<void> {
  if (!places.length) return;
  const expiresAt = new Date(Date.now() + CACHE_DAYS * 24 * 60 * 60 * 1000);
  const ops: AnyBulkWriteOperation<PlaceCacheFields>[] = places.map((place) => ({ updateOne: { filter: { placeId: place.placeId }, update: { $set: { ...definedOnly(place), fetchedAt: new Date(), expiresAt } }, upsert: true } }));
  try { await PlaceCache.bulkWrite(ops, { ordered: false }); } catch (error) { console.warn("[places] cache write failed:", error); }
}

export interface NearPoint { lat?: number | null; lng?: number | null; }
function addBias(url: URL, near: NearPoint | null | undefined, radiusMeters: number): void {
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lng)) { url.searchParams.set("bias", `proximity:${near.lng},${near.lat}`); url.searchParams.set("filter", `circle:${near.lng},${near.lat},${Math.min(radiusMeters, 50_000)}`); }
}
async function geocode(query: string, near: NearPoint | null | undefined, pageSize: number, autocomplete: boolean): Promise<Place[]> {
  const url = new URL(`${GEOCODE_URL}/${autocomplete ? "autocomplete" : "search"}`);
  url.searchParams.set("text", query); url.searchParams.set("limit", String(Math.min(pageSize, 20))); url.searchParams.set("format", "json"); addBias(url, near, 40_000);
  const places = placesFrom(await callGeoapify(url)); await cachePlaces(places); return places;
}
export async function searchPlaces({ query, near, pageSize = 20 }: { query: string; near?: NearPoint | null; radiusMeters?: number; pageSize?: number }): Promise<Place[]> { return geocode(query, near, pageSize, false); }
export async function searchPlacesForPicker({ query, near, pageSize = 8 }: { query: string; near?: NearPoint | null; pageSize?: number }): Promise<Place[]> { return geocode(query, near, pageSize, true); }

export async function getPlace(placeId: string, { spend }: { spend?: () => Promise<unknown> } = {}): Promise<{ place: StoredPlace; cached: boolean }> {
  const cachedRow = await PlaceCache.findOne({ placeId, expiresAt: { $gt: new Date() } }).lean();
  if (cachedRow) return { place: fromCacheRow(cachedRow), cached: true };
  const id = rawId(placeId);
  // Non-prefixed IDs are historic Google data. Never send them to Geoapify.
  if (!id) throw new PlacesError("Place not found", { statusCode: 404 });
  await spend?.();
  const url = new URL(DETAILS_URL); url.searchParams.set("id", id);
  const details = parse(GeoDetailsResponse, await callGeoapify(url), "place details response");
  const feature = GeoDetailFeature.safeParse(details.features?.[0]);
  if (!feature.success || !feature.data.properties) throw new PlacesError("Place not found", { statusCode: 404 });
  const place = toPlace(feature.data.properties, id, feature.data.geometry?.coordinates);
  if (!place.placeId) throw new PlacesError("Place not found", { statusCode: 404 });
  await cachePlaces([place]);
  return { place: { ...place, fetchedAt: new Date() }, cached: false };
}

export interface DestinationSnapshot { placeId?: string; name?: string; address?: string; lat?: number; lng?: number; country?: string; admin1?: string; types: string[]; fetchedAt: Date; }
export function destinationSnapshot(place: StoredPlace): DestinationSnapshot {
  const snapshot: DestinationSnapshot = { types: place.types ?? [], fetchedAt: place.fetchedAt ?? new Date() };
  if (place.placeId) snapshot.placeId = place.placeId; if (place.name != null) snapshot.name = place.name; if (place.address != null) snapshot.address = place.address; if (place.lat != null) snapshot.lat = place.lat; if (place.lng != null) snapshot.lng = place.lng; if (place.country != null) snapshot.country = place.country; if (place.admin1 != null) snapshot.admin1 = place.admin1; return snapshot;
}
export async function resolveDestination(query: string): Promise<DestinationSnapshot | null> { const [place] = await geocode(query, null, 1, false); return place ? destinationSnapshot(place) : null; }
export async function computeLegMinutes(stops: readonly { lat: number; lng: number }[]): Promise<number[]> {
  if (stops.length < 2) return [];
  const url = new URL(ROUTING_URL); url.searchParams.set("waypoints", stops.map((stop) => `${stop.lat},${stop.lng}`).join("|")); url.searchParams.set("mode", "drive");
  const route = parse(GeoRouteResponse, await callGeoapify(url), "route response"); return (route.features?.[0]?.properties?.legs ?? []).map((leg) => Math.round((leg.time ?? 0) / 60));
}

/** Geoapify has no equivalent to the old Google Places photo proxy. Keep the route but never fetch legacy photos. */
export async function getPhotoUri(_photoRef?: string, _options?: { maxWidthPx?: number }): Promise<string> { throw new PlacesError("Photo not available", { statusCode: 404 }); }

export interface StaticMapOptions { stops: readonly { lat: number; lng: number }[]; width: number; height: number; scale: number; theme: "light" | "dark"; color?: string; }
export interface StaticMapImage { body: Buffer; contentType: string; }
export function staticMapUrl({ stops, width, height, theme }: StaticMapOptions): string {
  const url = new URL(STATIC_MAP_URL); url.searchParams.set("style", theme === "dark" ? "osm-dark" : "osm-bright"); url.searchParams.set("width", String(width)); url.searchParams.set("height", String(height)); url.searchParams.set("marker", stops.map((stop, index) => `lonlat:${stop.lng},${stop.lat};type:material;color:%233451C7;size:medium;label:${index + 1}`).join("|")); url.searchParams.set("apiKey", geoapifyKey()); return url.toString();
}
export async function fetchStaticMap(options: StaticMapOptions): Promise<StaticMapImage> {
  const response = await fetch(staticMapUrl(options), { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new PlacesError(`Geoapify ${response.status}: static map request failed`, { statusCode: response.status === 429 ? 429 : 502, code: response.status === 429 ? "QUOTA_EXCEEDED" : undefined, retryable: response.status >= 429, status: response.status });
  return { body: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "image/png" };
}

import mongoose from "mongoose";
import Trip from "../models/trip.model.ts";
import User from "../models/user.model.ts";
import { userIdFromToken } from "./authTokens.ts";

type ActiveSocketUser = { _id: { toString(): string }; name?: string | null; isActive: boolean };
type UserLoader = (userId: string) => Promise<ActiveSocketUser | null>;

async function loadActiveUser(userId: string): Promise<ActiveSocketUser | null> {
  return User.findOne({ _id: userId, isActive: true }).select("_id name isActive").lean();
}

export async function authenticateSocketUser(
  token: unknown,
  loadUser: UserLoader = loadActiveUser,
): Promise<{ userId: string; userName: string | null } | null> {
  const userId = userIdFromToken(token);
  if (!userId) return null;

  const user = await loadUser(userId);
  if (!user?.isActive) return null;

  return { userId: user._id.toString(), userName: user.name ?? null };
}

export function isSocketTripMember(
  members: readonly { user: string | { toString(): string } }[] | null | undefined,
  userId: string,
): boolean {
  return Boolean(members?.some((member) => member.user.toString() === userId));
}

export async function socketUserMayAccessTrip(tripId: string, userId: string): Promise<boolean> {
  if (!mongoose.isValidObjectId(tripId)) return false;
  const trip = await Trip.findById(tripId).select("members").lean();
  return isSocketTripMember(trip?.members, userId);
}

export function socketTokenFromHandshake(handshake: {
  auth?: Record<string, unknown>;
  headers: Record<string, string | string[] | undefined>;
}): unknown {
  const authToken = handshake.auth?.token;
  if (typeof authToken === "string" && authToken) return authToken;

  const authorization = handshake.headers.authorization;
  if (typeof authorization !== "string") return undefined;
  const [scheme, token] = authorization.split(" ");
  return scheme?.toLowerCase() === "bearer" ? token : undefined;
}

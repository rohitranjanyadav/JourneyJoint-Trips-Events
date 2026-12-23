import type { TripRole } from "../models/trip.model.ts";

export const EDIT_ROLES = ["owner", "editor"] as const satisfies readonly TripRole[];
export const OWNER_ROLES = ["owner"] as const satisfies readonly TripRole[];

export function isTripMemberAllowed(
  role: TripRole | undefined,
  allowedRoles?: readonly TripRole[],
): boolean {
  return role !== undefined && (!allowedRoles || allowedRoles.includes(role));
}

export function canLeaveTrip(role: TripRole): boolean {
  return role !== "owner";
}

export function canDeleteTripFile(role: TripRole, callerId: string, uploaderId: string): boolean {
  return role === "owner" || callerId === uploaderId;
}

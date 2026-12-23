// controllers/trip.controller.ts — trips and membership (routes/trip.routes.ts).

import { tripRoutes } from "../contract/trips.ts";
import { HttpError, handle, success, wire } from "../lib/http.ts";
import { bumpRevisionFor, socketServer } from "../lib/revisions.ts";
import { ensureTripPlace } from "../lib/tripPlace.ts";
import { calendarDayId, dayId } from "../lib/itinerary.ts";
import cloudinary from "../config/cloudinary.ts";
import Expense from "../models/expense.model.ts";
import RecordedPayment from "../models/recordedPayment.model.ts";
import FundContribution from "../models/fundContribution.model.ts";
import PlanItem from "../models/planItem.model.ts";
import Checklist from "../models/checklist.model.ts";
import File from "../models/file.model.ts";
import Itinerary from "../models/Itinerary.model.ts";
import Message from "../models/message.model.ts";
import Memory from "../models/memory.model.ts";
import TripRevision from "../models/tripRevision.model.ts";
import { canLeaveTrip } from "../lib/tripPermissions.ts";
import { splitMinorUnits } from "../lib/money.ts";
import { removeTripRoomSockets, removeUserFromTripRoom } from "../lib/socketRooms.ts";
import { currentUser } from "../middleware/auth.ts";
import { currentTrip, findMember } from "../middleware/membership.ts";
import Trip, { type TripDocument, type TripFields, type TripRole } from "../models/trip.model.ts";

/** Who a member is, wherever a trip's people are populated. */
const PERSON_FIELDS = "name email imageUrl";
const POPULATE_PEOPLE = [
  { path: "createdBy", select: PERSON_FIELDS },
  { path: "members.user", select: PERSON_FIELDS },
];

// POST /api/trips/create
export const createTrip = handle(tripRoutes.create, async ({ body }, req, res) => {
  const user = currentUser(req);
  const { name, location, description, image, startDate, endDate, currency } = body;

  const trip = await Trip.create({
    name,
    location,
    description,
    image,
    startDate,
    endDate,
    budget: { currency: currency ?? "NPR" },
    createdBy: user._id,
    members: [{ user: user._id, role: "owner" }],
  });
  await trip.populate(POPULATE_PEOPLE);

  // Resolve the destination in the background; clients pick it up from the trip revision bump.
  void ensureTripPlace(trip, { io: socketServer(req) });

  res.status(201);
  return success(wire({ ...trip.toObject(), hasExpenses: false }));
});

// POST /api/trips/join
export const joinTrip = handle(tripRoutes.join, async ({ body }, req) => {
  const user = currentUser(req);

  const trip = await Trip.findOne({ inviteCode: body.inviteCode });
  if (!trip) throw new HttpError(404, "Invalid invite code");

  // Prevent duplicate join
  if (findMember(trip, user._id)) throw new HttpError(400, "Already joined this trip");

  trip.members.push({ user: user._id, role: "viewer" });
  await trip.save();
  const populatedTrip = await trip.populate(POPULATE_PEOPLE);

  socketServer(req)?.to(trip._id.toString()).emit("member_joined", { populatedTrip, name: user.name });
  await bumpRevisionFor(req, trip._id, "members");

  const hasExpenses = Boolean(await Expense.exists({ trip: trip._id }));
  return success(wire({ ...populatedTrip.toObject(), hasExpenses }));
});

/**
 * A partial update: only the fields actually present in the body are written (ai-plan §5.4).
 *
 * It used to be a full replace, which had two failure modes. `coverImage.url` threw whenever the
 * body omitted the image, so a rename request 500'd. And the AI flow writes `place` and `theme`
 * without re-sending the members array — under a full replace, a background job racing someone's
 * role change silently reverted it.
 */
// PUT /api/trips/:tripId
export const updateTrip = handle(tripRoutes.update, async ({ body }, req) => {
  // requireTripMember has already loaded and authorised the trip.
  const { trip } = currentTrip(req);
  const { tripName, name, location, startDate, endDate, members, coverImage, description, place, theme, currency } = body;
  if (members?.length) {
    const currentMembers = trip.members.map((member) => `${member.user}:${member.role}`).sort();
    const requestedMembers = members.map((member) => `${member.user}:${member.role}`).sort();
    if (currentMembers.join("|") !== requestedMembers.join("|")) {
      throw new HttpError(400, "Manage trip members with the member settings actions.");
    }
  }

  const update: Partial<Pick<TripFields, "name" | "location" | "description" | "startDate" | "endDate" | "place" | "theme">> & {
    members?: { user: string; role: TripRole }[];
    "image.url"?: string | null;
    "image.public_id"?: string | null;
    "budget.currency"?: typeof currency;
  } = {};

  const nextName = tripName ?? name;
  if (nextName !== undefined) update.name = nextName;
  if (location !== undefined) update.location = location;
  if (description !== undefined) update.description = description;
  // The web sends `null` for a date it hasn't loaded; that used to store 1 Jan 1970.
  if (startDate) update.startDate = startDate;
  if (endDate) update.endDate = endDate;
  if (place !== undefined) update.place = place && { ...place, types: place.types ?? [] };
  if (theme !== undefined) update.theme = theme;
  if (currency !== undefined && currency !== trip.budget.currency) {
    const member = findMember(trip, currentUser(req)._id);
    if (member?.role !== "owner") throw new HttpError(403, "Only the trip owner can change its currency.");
    if (await Expense.exists({ trip: trip._id })) {
      throw new HttpError(409, "Trip currency can't be changed after expenses have been recorded.");
    }
    update["budget.currency"] = currency;
  }

  if (coverImage?.url !== undefined) update["image.url"] = coverImage.url;
  if (coverImage?.public_id !== undefined) update["image.public_id"] = coverImage.public_id;

  const start = update.startDate ?? trip.startDate;
  const end = update.endDate ?? trip.endDate;
  if (end < start) throw new HttpError(400, "End date cannot be before start date");

  if (Object.keys(update).length === 0) throw new HttpError(400, "Nothing to update");

  const updatedTrip = await Trip.findByIdAndUpdate(
    trip._id,
    { $set: update },
    { new: true, runValidators: true }
  ).populate("members.user", PERSON_FIELDS);
  if (!updatedTrip) throw new HttpError(404, "Trip not found");

  await bumpRevisionFor(req, trip._id, "trip");
  if (update.members) await bumpRevisionFor(req, trip._id, "members");

  return {
    ...success(wire({ ...updatedTrip.toObject(), hasExpenses: Boolean(await Expense.exists({ trip: trip._id })) })),
    message: "Trip updated successfully",
  };
});

export const outsideActivities = handle(tripRoutes.outsideActivities, async ({ query }, req) => {
  const { trip } = currentTrip(req);
  if (query.endDate < query.startDate) throw new HttpError(400, "End date cannot be before start date.");
  const start = calendarDayId(query.startDate);
  const end = calendarDayId(query.endDate);
  const days = await Itinerary.find({ trip: trip._id }).select("date sections.activities").lean();
  const count = days
    .filter((day) => dayId(day.date) < start || dayId(day.date) > end)
    .reduce((total, day) => total + day.sections.reduce((sum, section) => sum + section.activities.length, 0), 0);
  return success({ count });
});

export const removeTripMember = handle(tripRoutes.removeMember, async ({ params, body }, req) => {
  const { trip } = currentTrip(req);
  const member = findMember(trip, params.userId);
  if (!member) throw new HttpError(404, "Member not found");
  if (member.role === "owner") throw new HttpError(400, "The trip owner can't be removed.");

  const expenses = await Expense.find({ trip: trip._id }).select("paidBy splitDetails").lean();
  let outstandingOwed = 0;
  let outstandingOwes = 0;
  for (const expense of expenses) {
    for (const split of expense.splitDetails ?? []) {
      if (split.isSettled) continue;
      if (String(expense.paidBy) === params.userId && String(split.user) !== params.userId) outstandingOwed += split.share;
      if (String(split.user) === params.userId) outstandingOwes += split.share;
    }
  }
  if ((outstandingOwed || outstandingOwes) && !body.acknowledgeOutstandingBalance) {
    const net = outstandingOwed - outstandingOwes;
    const direction = net > 0 ? `is owed ${net} minor units` : net < 0 ? `owes ${Math.abs(net)} minor units` : "has outstanding balances";
    throw new HttpError(409, `This member ${direction}. Past expenses and balances will remain. Confirm removal to continue.`);
  }

  trip.members.pull({ user: params.userId });
  refreshUnrecordedFundRequests(trip);
  await trip.save();
  await removeUserFromTripRoom(socketServer(req), trip._id.toString(), params.userId);
  await bumpRevisionFor(req, trip._id, "members");
  return success({ removed: true as const });
});

export const leaveTrip = handle(tripRoutes.leave, async (_input, req) => {
  const { trip, role } = currentTrip(req);
  if (!canLeaveTrip(role)) throw new HttpError(400, "The owner can't leave the trip. Delete it instead.");
  trip.members.pull({ user: currentUser(req)._id });
  refreshUnrecordedFundRequests(trip);
  await trip.save();
  await removeUserFromTripRoom(socketServer(req), trip._id.toString(), currentUser(req)._id.toString());
  await bumpRevisionFor(req, trip._id, "members");
  return success({ left: true as const });
});

function refreshUnrecordedFundRequests(trip: TripDocument) {
  if (trip.money.method !== "group_fund" || trip.money.lockedAt) return;
  const memberIds = trip.members.map((member) => member.user.toString());
  const requests = splitMinorUnits(trip.money.target, memberIds);
  const requestedContributions = [...requests].map(([userId, amount]) => {
    const member = trip.members.find((entry) => entry.user.toString() === userId);
    if (!member) throw new Error("Trip member disappeared while refreshing fund contribution requests.");
    return { user: member.user, amount, contributed: 0 };
  });
  trip.set("money.requestedContributions", requestedContributions);
}

export const deleteTrip = handle(tripRoutes.delete, async ({ body }, req) => {
  const { trip } = currentTrip(req);
  if (body.name !== trip.name) throw new HttpError(400, "The trip name doesn't match.");

  const [files, memories] = await Promise.all([
    File.find({ tripId: trip._id }).select("public_id resourceType deliveryType").lean(),
    Memory.find({ tripId: trip._id, kind: "photo" }).select("public_id").lean(),
  ]);
  const assets: { publicId: string; resourceType: string; type: string }[] = [
    ...files.filter((file) => file.public_id).map((file) => ({
      publicId: file.public_id,
      resourceType: file.resourceType ?? "image",
      type: file.deliveryType ?? "upload",
    })),
    ...memories.flatMap((memory) => memory.public_id ? [{
      publicId: memory.public_id,
      resourceType: "image",
      type: "upload",
    }] : []),
  ];
  if (trip.image?.public_id) assets.push({ publicId: trip.image.public_id, resourceType: "image", type: "upload" });
  const removalResults = await Promise.all(assets.map((asset) =>
    cloudinary.uploader.destroy(asset.publicId, {
      resource_type: asset.resourceType,
      type: asset.type,
      invalidate: true,
    }),
  ));
  if (removalResults.some((result) => result.result !== "ok" && result.result !== "not found")) {
    throw new HttpError(502, "Cloudinary couldn't remove every trip file. The trip was not deleted; try again.");
  }

  await Promise.all([
    Itinerary.deleteMany({ trip: trip._id }),
    Checklist.deleteMany({ tripId: String(trip._id) }),
    Expense.deleteMany({ trip: trip._id }),
    RecordedPayment.deleteMany({ trip: trip._id }),
    FundContribution.deleteMany({ trip: trip._id }),
    PlanItem.deleteMany({ trip: trip._id }),
    Message.deleteMany({ trip: trip._id }),
    File.deleteMany({ tripId: trip._id }),
    Memory.deleteMany({ tripId: trip._id }),
    TripRevision.deleteMany({ trip: trip._id }),
  ]);
  await trip.deleteOne();
  await removeTripRoomSockets(socketServer(req), trip._id.toString());
  return success({ deleted: true as const });
});

// PATCH /api/trips/:tripId/role
export const updateMemberRole = handle(tripRoutes.setRole, async ({ body }, req) => {
  const { trip } = currentTrip(req);
  const { userId, role } = body;

  const member = findMember(trip, userId);
  if (!member) throw new HttpError(404, "Member not found");

  member.role = role;
  await trip.save();
  await bumpRevisionFor(req, trip._id, "members");

  return success(wire(trip));
});

// GET /api/trips/my-trips
export const getMyTrips = handle(tripRoutes.myTrips, async (input, req) => {
  const trips = await Trip.find({ "members.user": currentUser(req)._id })
    .populate(POPULATE_PEOPLE)
    .sort({ createdAt: -1 });
  const tripIds = trips.map((trip) => trip._id);
  const tripsWithExpenses = new Set((await Expense.distinct("trip", { trip: { $in: tripIds } })).map(String));
  const data = trips.map((trip) => ({
    ...trip.toObject(),
    hasExpenses: tripsWithExpenses.has(String(trip._id)),
  }));

  return { ...success(wire(data)), count: trips.length };
});

// GET /api/trips/:tripId
export const getSingleTrip = handle(tripRoutes.get, async (input, req) => {
  // requireTripMember has loaded the trip and checked membership.
  const { trip } = currentTrip(req);
  await trip.populate(POPULATE_PEOPLE);

  // Trips from before places existed get one lazily (ai-plan §3.1). Not awaited: the trip opens
  // now, and the "trip" revision bump tells clients to refetch once the place and theme land.
  void ensureTripPlace(trip, { io: socketServer(req) });

  return success(wire({ ...trip.toObject(), hasExpenses: Boolean(await Expense.exists({ trip: trip._id })) }));
});

// PATCH /api/trips/:tripId/budget
export const updateTripBudget = handle(tripRoutes.setBudget, async ({ body }, req) => {
  const { trip } = currentTrip(req);
  const { total, categories } = body;

  // Only what was sent is written: `categories` replaces the whole map, `total` just the total.
  const update: { "budget.total"?: number; "budget.categories"?: typeof categories } = {};
  if (total !== undefined) update["budget.total"] = total;
  if (categories !== undefined) update["budget.categories"] = categories;

  const updatedTrip = await Trip.findByIdAndUpdate(trip._id, { $set: update }, { new: true, runValidators: true });
  if (!updatedTrip) throw new HttpError(404, "Trip not found");

  await bumpRevisionFor(req, updatedTrip._id, "budget");

  return { ...success(wire(updatedTrip.budget)), message: "Budget updated successfully" };
});

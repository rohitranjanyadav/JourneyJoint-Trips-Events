// controllers/Itinerary.controller.ts
//
// Every route runs behind requireTripMember, which resolves the trip from the itinerary day when the
// request names one, so `currentTrip(req)` is the verified trip.


import { itineraryRoutes } from "../contract/itinerary.ts";
import { HttpError, handle, success, wire } from "../lib/http.ts";
import {
  assertActivityDateWithinTrip,
  type ActivityInput,
  addActivityToDay,
  findDay,
  groundActivityPlace,
  normalizeDayKey,
} from "../lib/itinerary.ts";
import { refreshItineraryPlaces } from "../lib/placeFreshness.ts";
import { bumpRevisionFor, socketServer } from "../lib/revisions.ts";
import { currentUser } from "../middleware/auth.ts";
import { currentTrip } from "../middleware/membership.ts";
import Itinerary from "../models/Itinerary.model.ts";

const COMMENT_USER_FIELDS = "name imageUrl";

/** An empty string from a form counts as not sent. */
const given = <T>(value: T | "" | null | undefined): T | undefined =>
  value === "" || value === null || value === undefined ? undefined : value;

// POST /api/itinerary/addActivity
export const addActivity = handle(itineraryRoutes.addActivity, async ({ body }, req, res) => {
  const { trip } = currentTrip(req);
  const tripId = trip._id;
  assertActivityDateWithinTrip(body.date, trip.startDate, trip.endDate);

  // Clients may only create manual activities; "ai" and "template" are set by the server.
  const activity: ActivityInput = {
    title: body.title,
    time: given(body.time),
    location: given(body.location),
    type: given(body.type),
    notes: given(body.notes),
    attachment: given(body.attachment),
    estCost: body.estCost,
    durationMin: body.durationMin,
    clientRef: given(body.clientRef),
  };
  const place = await groundActivityPlace(body.place);
  if (place) activity.place = place;

  const { dayPlan, created } = await addActivityToDay({ tripId, date: body.date, section: body.section, activity });

  // A repeat of an already-created activity (same clientRef) changes nothing, so nothing is emitted.
  if (created) {
    socketServer(req)?.to(tripId.toString()).emit("activity_added", dayPlan);
    await bumpRevisionFor(req, tripId, "itinerary");
  }

  res.status(created ? 201 : 200);
  return {
    success: true as const,
    message: created ? "Activity added successfully" : "Activity was already added",
    data: wire(dayPlan),
  };
});

// PUT /api/itinerary/activity/:itineraryId/:activityId
export const updateActivity = handle(itineraryRoutes.updateActivity, async ({ params, body }, req) => {
  const { trip } = currentTrip(req);
  const tripId = trip._id;
  const dateId = assertActivityDateWithinTrip(body.date, trip.startDate, trip.endDate);
  const place = body.place ? await groundActivityPlace(body.place) : undefined;
  const updates = {
    title: body.title,
    time: given(body.time),
    location: given(body.place?.name),
    notes: given(body.notes),
    isDone: body.isDone,
    place,
  };

  const sourceDay = await Itinerary.findOne({
    _id: params.itineraryId,
    trip: tripId,
    "sections.activities._id": params.activityId,
  });
  if (!sourceDay) throw new HttpError(404, "Activity not found in this trip");

  const sourceSection = sourceDay.sections.find((section) =>
    section.activities.some((activity) => activity._id.toString() === params.activityId),
  );
  const sourceActivity = sourceSection?.activities.id(params.activityId);
  if (!sourceSection || !sourceActivity) throw new HttpError(404, "Activity not found in this trip");

  const currentDateId = dateIdForStoredDay(sourceDay.date);
  if (dateId === currentDateId) {
    sourceActivity.set(updates);
    await sourceDay.save();
    await bumpRevisionFor(req, tripId, "itinerary");
    socketServer(req)?.to(tripId.toString()).emit("activity_updated", sourceDay);
    return success(wire(sourceDay));
  }

  const movedActivity = { ...sourceActivity.toObject(), ...updates };
  let destinationDay = await findDay(tripId, dateId);
  const isNewDestinationDay = !destinationDay;
  if (!destinationDay) {
    destinationDay = new Itinerary({
      trip: tripId,
      date: normalizeDayKey(dateId),
      sections: [],
    });
  }
  let destinationSection = destinationDay.sections.find((section) => section.section === sourceSection.section);
  let destinationSaved = false;

  try {
    if (destinationSection) destinationSection.activities.push(movedActivity);
    else {
      destinationDay.sections.push({ section: sourceSection.section, activities: [movedActivity] });
      destinationSection = destinationDay.sections[destinationDay.sections.length - 1];
    }
    await destinationDay.save();
    destinationSaved = true;

    sourceSection.activities.pull(params.activityId);
    if (sourceSection.activities.length === 0) sourceDay.sections.pull(sourceSection._id);
    if (sourceDay.sections.every((section) => section.activities.length === 0)) {
      await sourceDay.deleteOne();
    } else {
      await sourceDay.save();
    }
  } catch (error) {
    if (destinationSaved && destinationDay) {
      if (isNewDestinationDay) {
        await destinationDay.deleteOne();
      } else {
        await Itinerary.updateOne(
          { _id: destinationDay._id, trip: tripId },
          { $pull: { "sections.$[].activities": { _id: params.activityId } } },
        );
      }
    }
    throw error;
  }

  await destinationDay.populate("sections.activities.comments.user", COMMENT_USER_FIELDS);
  socketServer(req)?.to(tripId.toString()).emit("activity_deleted", {
    itineraryId: sourceDay._id.toString(),
    activityId: params.activityId,
  });
  socketServer(req)?.to(tripId.toString()).emit("activity_updated", destinationDay);
  await bumpRevisionFor(req, tripId, "itinerary");
  return success(wire(destinationDay));
});

// POST /api/itinerary/activity/status
export const toggleActivityStatus = handle(itineraryRoutes.setActivityStatus, async ({ body }, req) => {
  const { itineraryId, activityId, isDone } = body;
  const tripId = currentTrip(req).trip._id.toString();

  // "Make it so", never "flip it" (design.md D-022). A flip replayed twice from an offline queue
  // undoes itself; an explicit value replayed any number of times lands on the same state.
  const updated = await Itinerary.findOneAndUpdate(
    { _id: itineraryId, trip: tripId, "sections.activities._id": activityId },
    { $set: { "sections.$[].activities.$[act].isDone": isDone } },
    { arrayFilters: [{ "act._id": activityId }], returnDocument: "after" },
  ).populate("sections.activities.comments.user", COMMENT_USER_FIELDS);

  if (!updated) throw new HttpError(404, "Activity not found in this trip");

  socketServer(req)?.to(tripId).emit("activity_updated", updated);
  await bumpRevisionFor(req, tripId, "itinerary");
  return success(updated ? wire(updated) : null);
});

// POST /api/itinerary/activity/comment
export const addActivityComment = handle(itineraryRoutes.addComment, async ({ body }, req) => {
  const { itineraryId, activityId, text } = body;

  const newComment = { user: currentUser(req)._id, text, createdAt: new Date() };

  const updated = await Itinerary.findOneAndUpdate(
    { _id: itineraryId, "sections.activities._id": activityId },
    { $push: { "sections.$[].activities.$[act].comments": newComment } },
    { arrayFilters: [{ "act._id": activityId }], new: true },
  ).populate("sections.activities.comments.user", COMMENT_USER_FIELDS);

  // A comment emits no socket event of its own, so the revision bump is the only thing that tells
  // a reconnecting client the itinerary moved (design.md D-010).
  if (updated) await bumpRevisionFor(req, currentTrip(req).trip._id, "itinerary");

  return success(updated ? wire(updated) : null);
});

// DELETE /api/itinerary/activity/:itineraryId/:activityId/:tripId
export const deleteActivity = handle(itineraryRoutes.deleteActivity, async ({ params }, req) => {
  const { itineraryId, activityId } = params;
  const { trip } = currentTrip(req);

  const result = await Itinerary.findOneAndUpdate(
    { _id: itineraryId, trip: trip._id, "sections.activities._id": activityId },
    { $pull: { "sections.$[].activities": { _id: activityId } } },
    { returnDocument: "after" },
  ).populate("sections.activities.comments.user", COMMENT_USER_FIELDS);

  if (!result) throw new HttpError(404, "Activity not found in this trip");

  socketServer(req)?.to(trip._id.toString()).emit("activity_deleted", { itineraryId, activityId });
  await bumpRevisionFor(req, trip._id, "itinerary");

  return success(wire(result));
});

function dateIdForStoredDay(date: Date): string {
  return normalizeDayKey(date).toISOString().slice(0, 10);
}

// GET /api/itinerary/getTripItinerary/:tripId
export const getTripItinerary = handle(itineraryRoutes.tripItinerary, async (input, req) => {
  const { trip } = currentTrip(req);

  const itinerary = await Itinerary.find({ trip: trip._id })
    .sort({ date: 1 })
    .populate({ path: "sections.activities.comments.user", select: COMMENT_USER_FIELDS });

  const sectionTitles = new Set<string>();
  for (const day of itinerary) {
    for (const section of day.sections) {
      if (section.section) sectionTitles.add(section.section);
    }
  }

  // Places the 30-day sweep cut back to their ID are looked up again in the background; clients
  // refetch on the revision bump. It never throws and doesn't block this response.
  refreshItineraryPlaces({
    tripId: trip._id.toString(),
    days: itinerary,
    userId: currentUser(req)._id,
    io: socketServer(req),
  });

  return {
    success: true as const,
    count: itinerary.length,
    data: { itinerary: wire(itinerary), existingSections: [...sectionTitles] },
  };
});

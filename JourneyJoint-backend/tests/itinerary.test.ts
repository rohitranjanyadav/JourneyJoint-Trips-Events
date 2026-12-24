import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, it } from "node:test";
import express, { type RequestHandler } from "express";
import mongoose from "mongoose";
import "./testDatabase.ts";

import { itineraryRoutes } from "../contract/itinerary.ts";
import { addActivity, deleteActivity, getTripItinerary, toggleActivityStatus, updateActivity } from "../controllers/Itinerary.controller.ts";
import { contractRouter, HttpError, register } from "../lib/http.ts";
import { assertActivityDateWithinTrip, calendarDayId } from "../lib/itinerary.ts";
import { requireTripMember } from "../middleware/membership.ts";
import Itinerary from "../models/Itinerary.model.ts";
import Trip from "../models/trip.model.ts";
import User, { type UserDocument } from "../models/user.model.ts";

const mongoUri = process.env.TEST_MONGODB_URI;
if (!mongoUri) throw new Error("TEST_MONGODB_URI is required.");
const databaseName = `trip_activity_${process.pid}_${crypto.randomUUID().replaceAll("-", "")}_test`;
const users = new Map<string, UserDocument>();

const app = express();
let server: ReturnType<typeof app.listen>;
let baseUrl: string;
app.use(express.json());
const itineraryRouter = contractRouter("/itinerary");
const fakeAuth: RequestHandler = async (req, _res, next) => {
  const userId = req.header("x-test-user");
  if (!userId) return next(new HttpError(401, "Unauthorized"));
  const user = users.get(userId);
  if (!user) return next(new HttpError(401, "Unauthorized"));
  req.user = user;
  next();
};

register(itineraryRouter, itineraryRoutes.addActivity, fakeAuth, requireTripMember(["owner", "editor"]), addActivity);
register(itineraryRouter, itineraryRoutes.tripItinerary, fakeAuth, requireTripMember(), getTripItinerary);
register(itineraryRouter, itineraryRoutes.updateActivity, fakeAuth, requireTripMember(["owner", "editor"]), updateActivity);
register(itineraryRouter, itineraryRoutes.setActivityStatus, fakeAuth, requireTripMember(["owner", "editor"]), toggleActivityStatus);
register(itineraryRouter, itineraryRoutes.deleteActivity, fakeAuth, requireTripMember(["owner", "editor"]), deleteActivity);
app.use("/api/itinerary", itineraryRouter.router);
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = error instanceof HttpError ? error.status : 500;
  res.status(status).json({ success: false, message: error instanceof Error ? error.message : "Unknown error" });
});

async function call(method: string, path: string, user?: UserDocument, body?: unknown) {
  const headers: Record<string, string> = {};
  if (user) headers["x-test-user"] = user._id.toString();
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

async function createUser(name: string) {
  return User.create({ email: `${name}-${crypto.randomUUID()}@example.test`, name });
}

async function createTrip(owner: UserDocument, members: { user: UserDocument; role: "owner" | "editor" | "viewer" }[] = []) {
  return Trip.create({
    name: "Test trip",
    location: "Pokhara",
    startDate: new Date("2026-12-24T00:00:00.000Z"),
    endDate: new Date("2026-12-26T00:00:00.000Z"),
    createdBy: owner._id,
    members: [{ user: owner._id, role: "owner" }, ...members.map(({ user, role }) => ({ user: user._id, role }))],
  });
}

async function createDay(tripId: mongoose.Types.ObjectId, date: string, title = "Bus to Pokhara") {
  const day = await Itinerary.create({
    trip: tripId,
    date: new Date(`${date}T00:00:00.000Z`),
    sections: [{ section: "Plan", activities: [{ title, time: "09:00", type: "Transport" }] }],
  });
  const activity = day.sections[0]?.activities[0];
  assert.ok(activity);
  return { day, activity };
}

const updateBody = (date: string, patch: Record<string, unknown> = {}) => ({
  title: "Meet at the trailhead",
  date,
  time: "07:30",
  place: { name: "World Peace Pagoda" },
  notes: "Bring water",
  isDone: false,
  ...patch,
});

describe("trip itinerary activity permissions and dates", () => {
  let owner: UserDocument;
  let viewer: UserDocument;
  let outsider: UserDocument;

  before(async () => {
    await mongoose.connect(mongoUri, { dbName: databaseName });
    await new Promise<void>((resolve, reject) => {
      server = app.listen(0, "127.0.0.1", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Could not start itinerary test server");
    baseUrl = `http://127.0.0.1:${address.port}`;
    owner = await createUser("owner");
    viewer = await createUser("viewer");
    outsider = await createUser("outsider");
    users.set(owner._id.toString(), owner);
    users.set(viewer._id.toString(), viewer);
    users.set(outsider._id.toString(), outsider);
  });

  after(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("updates activity fields and rejects fields that could change ownership", async () => {
    const trip = await createTrip(owner);
    const { day, activity } = await createDay(trip._id, "2026-12-24");

    const response = await call(
      "PUT",
      `/api/itinerary/activity/${day._id}/${activity._id}`,
      owner,
      updateBody("2026-12-24", { isDone: true }),
    );

    assert.equal(response.status, 200);
    const updated = await Itinerary.findById(day._id);
    const saved = updated?.sections[0]?.activities.id(activity._id);
    assert.equal(saved?.title, "Meet at the trailhead");
    assert.equal(saved?.time, "07:30");
    assert.equal(saved?.location, "World Peace Pagoda");
    assert.equal(saved?.notes, "Bring water");
    assert.equal(saved?.isDone, true);

    const invalid = await call("PUT", `/api/itinerary/activity/${day._id}/${activity._id}`, owner, {
      ...updateBody("2026-12-24"),
      tripId: trip._id.toString(),
      createdBy: outsider._id.toString(),
    });
    assert.equal(invalid.status, 400);
  });

  it("compares date-only values as calendar keys without timezone conversion", () => {
    assert.equal(calendarDayId("2026-12-24"), "2026-12-24");
    assert.equal(
      assertActivityDateWithinTrip(
        "2026-12-24",
        new Date("2026-12-24T00:00:00.000Z"),
        new Date("2026-12-26T00:00:00.000Z"),
      ),
      "2026-12-24",
    );
  });

  it("accepts activity creates and updates on the trip's first and last calendar days", async () => {
    const trip = await createTrip(owner);
    const first = await createDay(trip._id, "2026-12-24");

    const createFirst = await call("POST", "/api/itinerary/addActivity", owner, {
      tripId: trip._id,
      section: "Plan",
      date: "2026-12-24",
      title: "First day",
    });
    assert.equal(createFirst.status, 201);

    const updateFirst = await call(
      "PUT",
      `/api/itinerary/activity/${first.day._id}/${first.activity._id}`,
      owner,
      updateBody("2026-12-24"),
    );
    assert.equal(updateFirst.status, 200);

    const updateLast = await call(
      "PUT",
      `/api/itinerary/activity/${first.day._id}/${first.activity._id}`,
      owner,
      updateBody("2026-12-26"),
    );
    assert.equal(updateLast.status, 200);
    const updatedData = updateLast.body.data as { _id: string };
    const movedDay = await Itinerary.findById(updatedData._id);
    assert.equal(movedDay?.date.toISOString().slice(0, 10), "2026-12-26");

    const createLast = await call("POST", "/api/itinerary/addActivity", owner, {
      tripId: trip._id,
      section: "Plan",
      date: "2026-12-26",
      title: "Last day",
    });
    assert.equal(createLast.status, 201);
  });

  it("rejects create and update dates on the day before or after the trip", async () => {
    const trip = await createTrip(owner);
    const { day, activity } = await createDay(trip._id, "2026-12-24");

    for (const date of ["2026-12-23", "2026-12-27"]) {
      const create = await call("POST", "/api/itinerary/addActivity", owner, {
        tripId: trip._id,
        section: "Plan",
        date,
        title: "Outside",
      });
      assert.equal(create.status, 400, `create should reject ${date}`);

      const update = await call("PUT", `/api/itinerary/activity/${day._id}/${activity._id}`, owner, updateBody(date));
      assert.equal(update.status, 400, `update should reject ${date}`);
    }
  });

  it("denies non-members and view-only members on activity writes", async () => {
    const editor = await createUser("editor");
    users.set(editor._id.toString(), editor);
    const trip = await createTrip(owner, [
      { user: viewer, role: "viewer" },
      { user: editor, role: "editor" },
    ]);
    const { day, activity } = await createDay(trip._id, "2026-12-24");

    const nonMember = await call("POST", "/api/itinerary/addActivity", outsider, {
      tripId: trip._id,
      section: "Plan",
      date: "2026-12-24",
      title: "No access",
    });
    assert.equal(nonMember.status, 403);

    const viewerUpdate = await call(
      "PUT",
      `/api/itinerary/activity/${day._id}/${activity._id}`,
      viewer,
      updateBody("2026-12-24"),
    );
    assert.equal(viewerUpdate.status, 403);

    const editorUpdate = await call(
      "PUT",
      `/api/itinerary/activity/${day._id}/${activity._id}`,
      editor,
      updateBody("2026-12-24"),
    );
    assert.equal(editorUpdate.status, 200);

    const viewerToggle = await call("POST", "/api/itinerary/activity/status", viewer, {
      itineraryId: day._id,
      activityId: activity._id,
      isDone: true,
    });
    assert.equal(viewerToggle.status, 403);

    const viewerDelete = await call("DELETE", `/api/itinerary/activity/${day._id}/${activity._id}/${trip._id}`, viewer);
    assert.equal(viewerDelete.status, 403);
  });

  it("allows saved out-of-range activities to load, be marked done, and moved in range", async () => {
    const trip = await createTrip(owner);
    const { day, activity } = await createDay(trip._id, "2026-12-23", "Legacy outside activity");

    const list = await call("GET", `/api/itinerary/getTripItinerary/${trip._id}`, owner);
    assert.equal(list.status, 200);
    const listData = list.body.data as { itinerary: unknown[] };
    assert.equal(listData.itinerary.length, 1);

    const toggle = await call("POST", "/api/itinerary/activity/status", owner, {
      itineraryId: day._id,
      activityId: activity._id,
      isDone: true,
    });
    assert.equal(toggle.status, 200);

    const move = await call(
      "PUT",
      `/api/itinerary/activity/${day._id}/${activity._id}`,
      owner,
      updateBody("2026-12-24", { isDone: true }),
    );
    assert.equal(move.status, 200);
    const movedData = move.body.data as { date: string };
    assert.equal(movedData.date.slice(0, 10), "2026-12-24");
  });

  it("rejects activity IDs from another trip for update, done toggle, and delete", async () => {
    const tripA = await createTrip(owner);
    const otherOwner = await createUser("other-owner");
    const tripB = await createTrip(otherOwner);
    const dayA = await createDay(tripA._id, "2026-12-24");
    const dayB = await createDay(tripB._id, "2026-12-24", "Private activity");

    const update = await call(
      "PUT",
      `/api/itinerary/activity/${dayA.day._id}/${dayB.activity._id}`,
      owner,
      updateBody("2026-12-24"),
    );
    assert.equal(update.status, 404);

    const toggle = await call("POST", "/api/itinerary/activity/status", owner, {
      itineraryId: dayA.day._id,
      activityId: dayB.activity._id,
      isDone: true,
    });
    assert.equal(toggle.status, 404);

    const remove = await call(
      "DELETE",
      `/api/itinerary/activity/${dayA.day._id}/${dayB.activity._id}/${tripA._id}`,
      owner,
    );
    assert.equal(remove.status, 404);

    const unchanged = await Itinerary.findById(dayB.day._id);
    assert.ok(unchanged?.sections[0]?.activities.id(dayB.activity._id));
  });

  it("allows an owner to delete an activity from their trip", async () => {
    const trip = await createTrip(owner);
    const { day, activity } = await createDay(trip._id, "2026-12-24");

    const response = await call(
      "DELETE",
      `/api/itinerary/activity/${day._id}/${activity._id}/${trip._id}`,
      owner,
    );

    assert.equal(response.status, 200);
    const remaining = await Itinerary.findById(day._id);
    assert.equal(remaining?.sections.some((section) => section.activities.id(activity._id)), false);
  });
});

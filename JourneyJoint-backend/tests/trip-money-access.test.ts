import assert from "node:assert/strict";
import mongoose from "mongoose";
import type { Request, Response } from "express";
import test from "node:test";

import { HttpError } from "../lib/http.ts";
import { requireTripMember } from "../middleware/membership.ts";
import Trip from "../models/trip.model.ts";

test("the trip request guard rejects a non-member before the money handler", async () => {
  const original = Object.getOwnPropertyDescriptor(Trip, "findById");
  Object.defineProperty(Trip, "findById", {
    configurable: true,
    value: async () => ({ members: [] }),
  });
  try {
    const request = {
      params: { tripId: "64b64c7f0f1e2d3c4b5a6978" },
      body: {},
      query: {},
      method: "GET",
      path: "/expenses/test",
      user: { _id: new mongoose.Types.ObjectId() },
    } as unknown as Request;
    let responseError: unknown;
    await requireTripMember()(request, {} as Response, (error?: unknown) => { responseError = error; });
    assert.ok(responseError instanceof HttpError);
    assert.equal(responseError.status, 403);
  } finally {
    if (original) Object.defineProperty(Trip, "findById", original);
    else Reflect.deleteProperty(Trip, "findById");
  }
});

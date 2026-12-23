import assert from "node:assert/strict";
import test from "node:test";

import { canDeleteTripFile, canLeaveTrip, EDIT_ROLES, isTripMemberAllowed, OWNER_ROLES } from "../lib/tripPermissions.ts";
import { isTripFileMember } from "../controllers/upload.controller.ts";

test("checklist edits require owner or editor permissions", () => {
  assert.deepEqual(EDIT_ROLES, ["owner", "editor"]);
  assert.equal(([...EDIT_ROLES] as string[]).includes("viewer"), false);
});

test("non-members cannot access trip routes and viewers cannot make money changes", () => {
  assert.equal(isTripMemberAllowed(undefined), false);
  assert.equal(isTripMemberAllowed("viewer", EDIT_ROLES), false);
  assert.equal(isTripMemberAllowed("editor", EDIT_ROLES), true);
});

test("only owners can remove members or delete trips", () => {
  assert.deepEqual(OWNER_ROLES, ["owner"]);
  assert.equal(([...OWNER_ROLES] as string[]).includes("editor"), false);
  assert.equal(([...OWNER_ROLES] as string[]).includes("viewer"), false);
});

test("only non-owners may leave a trip", () => {
  assert.equal(canLeaveTrip("owner"), false);
  assert.equal(canLeaveTrip("editor"), true);
  assert.equal(canLeaveTrip("viewer"), true);
});

test("a trip file URL is denied to a non-member", () => {
  const members = [{ user: "aaaaaaaaaaaaaaaaaaaaaaaa" }];
  assert.equal(isTripFileMember(members, "bbbbbbbbbbbbbbbbbbbbbbbb"), false);
  assert.equal(isTripFileMember(members, "aaaaaaaaaaaaaaaaaaaaaaaa"), true);
});

test("file deletion is limited to the uploader and trip owner", () => {
  assert.equal(canDeleteTripFile("viewer", "uploader", "uploader"), true);
  assert.equal(canDeleteTripFile("editor", "other-member", "uploader"), false);
  assert.equal(canDeleteTripFile("owner", "owner", "uploader"), true);
});

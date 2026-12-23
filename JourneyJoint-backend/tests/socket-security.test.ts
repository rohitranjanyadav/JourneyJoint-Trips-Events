import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "socket-security-test-secret";

const { authenticateSocketUser, isSocketTripMember } = await import("../lib/socketAccess.ts");
const { assertClientOriginsConfigured, createCorsOrigin, parseClientOrigins } = await import("../lib/cors.ts");

const memberId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const otherId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const testSecret = "socket-security-test-secret";
const tokenFor = (userId: string) => jwt.sign({ sub: userId }, testSecret);
const activeUser = (userId: string) => ({
  _id: { toString: () => userId },
  isActive: true,
  name: "Trip member",
});

test("authenticated trip member is allowed into the room", async () => {
  const user = await authenticateSocketUser(tokenFor(memberId), async (userId) => activeUser(userId));
  assert.deepEqual(user, { userId: memberId, userName: "Trip member" });
  assert.ok(user);
  assert.equal(isSocketTripMember([{ user: memberId }], user.userId), true);
});

test("a non-member cannot join a trip room", () => {
  assert.equal(isSocketTripMember([{ user: memberId }], otherId), false);
});

test("a removed member cannot join a trip room", () => {
  assert.equal(isSocketTripMember([], memberId), false);
});

test("a connection without a token is rejected without looking up a user", async () => {
  let lookupCalled = false;
  const user = await authenticateSocketUser(undefined, async () => {
    lookupCalled = true;
    return activeUser(memberId);
  });
  assert.equal(user, null);
  assert.equal(lookupCalled, false);
});

test("inactive accounts and invalid tokens are rejected", async () => {
  assert.equal(await authenticateSocketUser("not-a-token", async () => activeUser(memberId)), null);
  assert.equal(await authenticateSocketUser(tokenFor(memberId), async () => null), null);
});

test("production requires at least one configured client origin", () => {
  const origins = parseClientOrigins(" https://app.example , ,https://preview.example ");
  assert.deepEqual(origins, ["https://app.example", "https://preview.example"]);
  assert.doesNotThrow(() => assertClientOriginsConfigured("development", []));
  assert.throws(() => assertClientOriginsConfigured("production", []), /CLIENT_URL/);
  assert.doesNotThrow(() => assertClientOriginsConfigured("production", origins));
});

test("configured origins are enforced while originless local clients remain allowed", async () => {
  const corsOrigin = createCorsOrigin(["https://app.example"]);
  const check = (origin: string | undefined) => new Promise<boolean>((resolve, reject) => {
    corsOrigin(origin, (error, allowed) => error ? reject(error) : resolve(Boolean(allowed)));
  });
  assert.equal(await check("https://app.example"), true);
  assert.equal(await check("https://attacker.example"), false);
  assert.equal(await check(undefined), true);
});

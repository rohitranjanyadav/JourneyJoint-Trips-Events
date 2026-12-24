import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import { createServer as createTcpServer } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import "./testDatabase.ts";
import { createUniqueTestMongoUri } from "./testDatabase.ts";

const backendDirectory = process.cwd();
const jwtSecret = "phase1-integration-test-secret";
const mongoUri = createUniqueTestMongoUri();
const websocketClients: TestSocket[] = [];

let serverProcess: ChildProcess | undefined;
let serverOutput = "";
let port = 0;
let baseUrl = "";

interface ApiData {
  token?: string;
  user?: { _id?: string };
  _id?: string;
  inviteCode?: string;
  name?: string;
  sections?: { activities: { _id: string }[] }[];
  date?: string;
  payerShare?: number;
  splitDetails?: { share: number }[];
  totalDebt?: number;
  travelerBalances?: { user: { _id: string }; balance: number }[];
}

interface ApiResponse {
  success?: boolean;
  message?: string;
  data?: ApiData;
}

interface TestSession {
  token: string;
  user: { _id: string; name: string };
}

function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createTcpServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not reserve a local test port."));
        return;
      }
      const reserved = address.port;
      server.close((error) => error ? reject(error) : resolve(reserved));
    });
  });
}

async function waitForServer(): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (serverProcess?.exitCode !== null && serverProcess?.exitCode !== undefined) {
      throw new Error(`Test API exited before MongoDB connected (exit ${serverProcess.exitCode}).`);
    }
    if (serverOutput.includes("MongoDB Connected:")) {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for the test API and MongoDB connection.");
}

async function api(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; body: ApiResponse }> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, body: await response.json() as ApiResponse };
}

async function signUp(name: string): Promise<TestSession> {
  const id = crypto.randomUUID();
  const response = await api("/api/auth/register", {
    method: "POST",
    body: { name, email: `${name}.${id}@example.test`, password: "safe-test-password-2026" },
  });
  assert.equal(response.status, 201, response.body.message);
  assert.ok(response.body.data?.token);
  return response.body.data as TestSession;
}

async function createTrip(owner: TestSession, name: string) {
  const response = await api("/api/trips/create", {
    method: "POST",
    token: owner.token,
    body: {
      name,
      location: "Pokhara",
      image: {},
      startDate: "2027-01-01",
      endDate: "2027-01-03",
    },
  });
  assert.equal(response.status, 201, response.body.message);
  assert.ok(response.body.data?._id);
  return response.body.data as { _id: string; inviteCode: string; name: string };
}

async function joinTrip(member: TestSession, inviteCode: string): Promise<void> {
  const response = await api("/api/trips/join", {
    method: "POST",
    token: member.token,
    body: { inviteCode },
  });
  assert.equal(response.status, 200, response.body.message);
}

class TestSocket {
  private readonly socket: WebSocket;
  private packets: string[] = [];
  private events: { name: string; payload: unknown }[] = [];
  private listeners: ((packet: string) => void)[] = [];

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      const packet = String(event.data);
      this.packets.push(packet);
      if (packet === "2") this.socket.send("3");
      if (packet.startsWith("42")) {
        const [name, payload] = JSON.parse(packet.slice(2)) as [string, unknown];
        this.events.push({ name, payload });
      }
      for (const listener of this.listeners) listener(packet);
    });
  }

  static async connect(url: string, token: string): Promise<TestSocket> {
    const socket = new WebSocket(`${url}/socket.io/?EIO=4&transport=websocket`);
    const client = new TestSocket(socket);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("Could not open test WebSocket.")), { once: true });
    });
    await client.waitForPacket((packet) => packet.startsWith("0"));
    socket.send(`40${JSON.stringify({ token })}`);
    await client.waitForPacket((packet) => packet.startsWith("40{"));
    return client;
  }

  emit(name: string, payload: unknown): void {
    this.socket.send(`42${JSON.stringify([name, payload])}`);
  }

  async waitForEvent(name: string, timeoutMs = 2_000): Promise<unknown> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const index = this.events.findIndex((event) => event.name === name);
      if (index >= 0) return this.events.splice(index, 1)[0]?.payload;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    throw new Error(`Timed out waiting for socket event "${name}".`);
  }

  hasEvent(name: string): boolean {
    return this.events.some((event) => event.name === name);
  }

  close(): Promise<void> {
    if (this.socket.readyState === WebSocket.CLOSED) return Promise.resolve();
    return new Promise((resolve) => {
      this.socket.addEventListener("close", () => resolve(), { once: true });
      this.socket.close();
      setTimeout(resolve, 250);
    });
  }

  private async waitForPacket(predicate: (packet: string) => boolean, timeoutMs = 5_000): Promise<string> {
    const existingIndex = this.packets.findIndex(predicate);
    if (existingIndex >= 0) {
      const packet = this.packets.splice(existingIndex, 1)[0];
      if (packet !== undefined) return packet;
    }
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.listeners = this.listeners.filter((listener) => listener !== onPacket);
        reject(new Error("Timed out waiting for the Socket.IO handshake."));
      }, timeoutMs);
      const onPacket = (packet: string) => {
        if (!predicate(packet)) return;
        clearTimeout(timeout);
        this.listeners = this.listeners.filter((listener) => listener !== onPacket);
        resolve(packet);
      };
      this.listeners.push(onPacket);
    });
  }
}

describe("Phase 1 API and live socket regression tests", () => {
  before(async () => {
    port = await reservePort();
    baseUrl = `http://127.0.0.1:${port}`;
    const socketOrigin = `http://127.0.0.1:${port}`;
    serverProcess = spawn(process.execPath, ["--experimental-strip-types", "index.ts"], {
      cwd: backendDirectory,
      env: {
        ...process.env,
        NODE_ENV: "test",
        JWT_SECRET: jwtSecret,
        MONGODB_URI: mongoUri,
        CLIENT_URL: socketOrigin,
        PORT: String(port),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProcess.stdout?.on("data", (chunk: Buffer) => {
      serverOutput += chunk.toString();
    });
    serverProcess.stderr?.on("data", () => {
      // Intentionally don't retain or echo server output, which can include environment details.
    });

    await mongoose.connect(mongoUri);
    await waitForServer();
  });

  after(async () => {
    await Promise.all(websocketClients.map((client) => client.close()));
    if (serverProcess && serverProcess.exitCode === null) {
      const exited = new Promise<void>((resolve) => serverProcess?.once("exit", () => resolve()));
      serverProcess.kill();
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))]);
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  it("covers signup, duplicate signup, successful login, and wrong-password login", async () => {
    const email = `auth.${crypto.randomUUID()}@example.test`;
    const signup = await api("/api/auth/register", {
      method: "POST",
      body: { name: "Auth Test", email, password: "safe-test-password-2026" },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.body.data?.token);

    const duplicate = await api("/api/auth/register", {
      method: "POST",
      body: { name: "Auth Test", email, password: "safe-test-password-2026" },
    });
    assert.equal(duplicate.status, 409);

    const login = await api("/api/auth/login", {
      method: "POST",
      body: { email: email.toUpperCase(), password: "safe-test-password-2026" },
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.data?.user?._id, signup.body.data?.user?._id);

    const wrongPassword = await api("/api/auth/login", {
      method: "POST",
      body: { email, password: "wrong-password" },
    });
    assert.equal(wrongPassword.status, 401);
  });

  it("enforces trip read, edit, and owner-only permissions by role", async () => {
    const owner = await signUp("trip-owner");
    const editor = await signUp("trip-editor");
    const viewer = await signUp("trip-viewer");
    const outsider = await signUp("trip-outsider");
    const trip = await createTrip(owner, "Trip permissions");

    for (const [member, role] of [[editor, "editor"], [viewer, "viewer"]] as const) {
      await joinTrip(member, trip.inviteCode);
      const assigned = await api(`/api/trips/${trip._id}/role`, {
        method: "PATCH",
        token: owner.token,
        body: { userId: member.user._id, role },
      });
      assert.equal(assigned.status, 200, assigned.body.message);
    }

    assert.equal((await api(`/api/trips/${trip._id}`, { token: owner.token })).status, 200);
    assert.equal((await api(`/api/trips/${trip._id}`, { token: editor.token })).status, 200);
    assert.equal((await api(`/api/trips/${trip._id}`, { token: viewer.token })).status, 200);
    assert.equal((await api(`/api/trips/${trip._id}`, { token: outsider.token })).status, 403);

    assert.equal((await api(`/api/trips/${trip._id}/budget`, {
      method: "PATCH",
      token: editor.token,
      body: { total: 100_000 },
    })).status, 200);
    assert.equal((await api(`/api/trips/${trip._id}/budget`, {
      method: "PATCH",
      token: viewer.token,
      body: { total: 200_000 },
    })).status, 403);
    assert.equal((await api(`/api/trips/${trip._id}/role`, {
      method: "PATCH",
      token: editor.token,
      body: { userId: viewer.user._id, role: "editor" },
    })).status, 403);
    assert.equal((await api(`/api/trips/${trip._id}/role`, {
      method: "PATCH",
      token: owner.token,
      body: { userId: viewer.user._id, role: "editor" },
    })).status, 200);
  });

  it("creates, updates, deletes activities, and enforces inclusive trip calendar dates", async () => {
    const owner = await signUp("activity-owner");
    const editor = await signUp("activity-editor");
    const viewer = await signUp("activity-viewer");
    const trip = await createTrip(owner, "Activity dates");

    for (const [member, role] of [[editor, "editor"], [viewer, "viewer"]] as const) {
      await joinTrip(member, trip.inviteCode);
      const assigned = await api(`/api/trips/${trip._id}/role`, {
        method: "PATCH",
        token: owner.token,
        body: { userId: member.user._id, role },
      });
      assert.equal(assigned.status, 200);
    }

    const createActivity = async (token: string, date: string) => api("/api/itinerary/addActivity", {
      method: "POST",
      token,
      body: { tripId: trip._id, section: "Plan", date, title: `Activity ${date}` },
    });
    const first = await createActivity(owner.token, "2027-01-01");
    assert.equal(first.status, 201, first.body.message);
    const firstDay = first.body.data as { _id: string; sections: { activities: { _id: string }[] }[] };
    const activityId = firstDay.sections[0]?.activities[0]?._id;
    assert.ok(activityId);

    assert.equal((await createActivity(editor.token, "2027-01-03")).status, 201);
    assert.equal((await createActivity(viewer.token, "2027-01-02")).status, 403);

    for (const date of ["2026-12-31", "2027-01-04"]) {
      assert.equal((await createActivity(owner.token, date)).status, 400, `create should reject ${date}`);
    }

    const updatePath = `/api/itinerary/activity/${firstDay._id}/${activityId}`;
    const updateBody = (date: string) => ({
      title: "Updated activity",
      date,
      time: "09:30",
      place: { name: "World Peace Pagoda" },
      notes: "Bring water",
      isDone: true,
    });
    assert.equal((await api(updatePath, { method: "PUT", token: owner.token, body: updateBody("2027-01-01") })).status, 200);
    const lastDayUpdate = await api(updatePath, {
      method: "PUT",
      token: editor.token,
      body: updateBody("2027-01-03"),
    });
    assert.equal(lastDayUpdate.status, 200, lastDayUpdate.body.message);
    const movedDay = lastDayUpdate.body.data as { _id: string; date: string };
    assert.equal(movedDay.date.slice(0, 10), "2027-01-03");

    for (const date of ["2026-12-31", "2027-01-04"]) {
      assert.equal((await api(`/api/itinerary/activity/${movedDay._id}/${activityId}`, {
        method: "PUT",
        token: owner.token,
        body: updateBody(date),
      })).status, 400, `update should reject ${date}`);
    }

    assert.equal((await api(`/api/itinerary/activity/${movedDay._id}/${activityId}`, {
      method: "PUT",
      token: viewer.token,
      body: updateBody("2027-01-03"),
    })).status, 403);
    const deleted = await api(`/api/itinerary/activity/${movedDay._id}/${activityId}/${trip._id}`, {
      method: "DELETE",
      token: owner.token,
    });
    assert.equal(deleted.status, 200, deleted.body.message);
  });

  it("preserves exact expense shares and recalculates net balances after a partial payment", async () => {
    const owner = await signUp("expense-owner");
    const editor = await signUp("expense-editor");
    const viewer = await signUp("expense-viewer");
    const trip = await createTrip(owner, "Expense balances");

    for (const [member, role] of [[editor, "editor"], [viewer, "viewer"]] as const) {
      await joinTrip(member, trip.inviteCode);
      const assigned = await api(`/api/trips/${trip._id}/role`, {
        method: "PATCH",
        token: owner.token,
        body: { userId: member.user._id, role },
      });
      assert.equal(assigned.status, 200);
    }

    const expense = await api(`/api/expenses/add/${trip._id}`, {
      method: "POST",
      token: editor.token,
      body: {
        title: "Shared dinner",
        amount: 100,
        category: "Food",
        splitType: "exact",
        participants: [editor.user._id, viewer.user._id],
        shares: [
          { userId: editor.user._id, amount: 40 },
          { userId: viewer.user._id, amount: 60 },
        ],
        paidBy: owner.user._id,
        expenseDate: "2027-01-02",
      },
    });
    assert.equal(expense.status, 201, expense.body.message);
    assert.equal(expense.body.data?.payerShare, 0);
    assert.deepEqual(
      expense.body.data?.splitDetails?.map((split: { share: number }) => split.share).sort((a: number, b: number) => a - b),
      [40, 60],
    );
    assert.equal((await api(`/api/expenses/add/${trip._id}`, {
      method: "POST",
      token: viewer.token,
      body: { title: "Denied", amount: 10 },
    })).status, 403);

    const debts = await api(`/api/expenses/debts/${trip._id}`, { token: owner.token });
    assert.equal(debts.status, 200);
    assert.equal(debts.body.data?.totalDebt, 100);
    assert.ok(debts.body.data?.travelerBalances);
    const before = new Map<string, number>(
      debts.body.data.travelerBalances.map((entry) => [entry.user._id, entry.balance]),
    );
    assert.equal(before.get(owner.user._id), 100);
    assert.equal(before.get(editor.user._id), -40);
    assert.equal(before.get(viewer.user._id), -60);

    const payment = await api(`/api/expenses/${trip._id}/payments`, {
      method: "POST",
      token: editor.token,
      body: { from: editor.user._id, to: owner.user._id, amount: 15, date: "2027-01-03" },
    });
    assert.equal(payment.status, 201, payment.body.message);
    const afterPayment = await api(`/api/expenses/debts/${trip._id}`, { token: viewer.token });
    assert.equal(afterPayment.status, 200);
    assert.equal(afterPayment.body.data?.totalDebt, 85);
    assert.ok(afterPayment.body.data?.travelerBalances);
    const after = new Map<string, number>(
      afterPayment.body.data.travelerBalances.map((entry) => [entry.user._id, entry.balance]),
    );
    assert.equal(after.get(owner.user._id), 85);
    assert.equal(after.get(editor.user._id), -25);
    assert.equal(after.get(viewer.user._id), -60);
    assert.equal([...after.values()].reduce((sum, balance) => sum + balance, 0), 0);
  });

  it("delivers live trip events to members and stops delivery after member removal", async () => {
    const owner = await signUp("socket-owner");
    const member = await signUp("socket-member");
    const trip = await createTrip(owner, "Live socket membership");
    await joinTrip(member, trip.inviteCode);
    const assigned = await api(`/api/trips/${trip._id}/role`, {
      method: "PATCH",
      token: owner.token,
      body: { userId: member.user._id, role: "viewer" },
    });
    assert.equal(assigned.status, 200);

    const ownerSocket = await TestSocket.connect(baseUrl.replace(/^http/, "ws"), owner.token);
    const memberSocket = await TestSocket.connect(baseUrl.replace(/^http/, "ws"), member.token);
    websocketClients.push(ownerSocket, memberSocket);
    ownerSocket.emit("join_trip", trip._id);
    memberSocket.emit("join_trip", trip._id);
    await new Promise((resolve) => setTimeout(resolve, 300));

    const delivery = memberSocket.waitForEvent("user_typing");
    ownerSocket.emit("typing_start", { tripId: trip._id, userName: "spoofed name" });
    const delivered = await delivery;
    assert.deepEqual(delivered, { userName: owner.user.name, isTyping: true });

    const removed = await api(`/api/trips/${trip._id}/members/${member.user._id}`, {
      method: "DELETE",
      token: owner.token,
      body: { acknowledgeOutstandingBalance: true },
    });
    assert.equal(removed.status, 200, removed.body.message);

    ownerSocket.emit("typing_start", { tripId: trip._id });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(memberSocket.hasEvent("user_typing"), false);

    memberSocket.emit("join_trip", trip._id);
    memberSocket.emit("typing_start", { tripId: trip._id });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(ownerSocket.hasEvent("user_typing"), false);
  });
});

// controllers/expense.controller.ts
//
// Membership and role are checked by requireTripMember before the trip routes run, so
// `currentTrip(req)` is the verified trip. The body's own trip id (`selectedTripId`) is ignored:
// pairing someone else's trip id with a trip you belong to must not write across the boundary.

import mongoose, { type Types } from "mongoose";
import type { Server } from "socket.io";

import { type ExpenseCategory } from "../contract/expenses.ts";
import { BUDGET_CATEGORIES } from "../contract/trips.ts";
import { expenseRoutes } from "../contract/expenses.ts";
import { HttpError, handle, success, wire } from "../lib/http.ts";
import { createIdempotent, readClientRef } from "../lib/idempotency.ts";
import {
  allocateExpense,
  allocateFundExpense,
  balancesAfterPayments,
  estimatePlanItem,
  groupFundRemaining,
  simplifyBalances,
  splitMinorUnits,
} from "../lib/money.ts";
import { bumpRevisionFor } from "../lib/revisions.ts";
import { currentUser } from "../middleware/auth.ts";
import { currentTrip, findMember } from "../middleware/membership.ts";
import Expense from "../models/expense.model.ts";
import type { ExpenseDocument } from "../models/expense.model.ts";
import PlanItem from "../models/planItem.model.ts";
import type { PlanItemDocument } from "../models/planItem.model.ts";
import FundContribution from "../models/fundContribution.model.ts";
import type { FundContributionDocument } from "../models/fundContribution.model.ts";
import RecordedPayment from "../models/recordedPayment.model.ts";
import Trip from "../models/trip.model.ts";
import type { TripDocument } from "../models/trip.model.ts";
import User from "../models/user.model.ts";

/** A person as the expense routes populate them. */
interface Person {
  _id: Types.ObjectId;
  name?: string | null;
  email?: string | null;
  imageUrl?: string | null;
}

// POST /api/expenses/add/:tripId — owner or editor.
export const addExpense = handle(expenseRoutes.add, async ({ body }, req, res) => {
  const { title, description, amount, category, splitType, participants = [], shares } = body;

  const recorder = currentUser(req)._id;
  const tripId = currentTrip(req).trip._id;
  let trip = await Trip.findById(tripId);
  if (!trip) throw new HttpError(404, "Trip not found.");

  // An empty or missing `paidBy` means the person recording it paid.
  const payer = body.paidBy || recorder.toString();

  const selected = shares
    ? [...new Set(participants)]
    : [...new Set([...participants, ...(splitType === "none" ? [] : [payer])])];
  const memberIds = [...new Set([...selected, payer])];
  if (memberIds.some((id) => !findMember(trip, id))) {
    throw new HttpError(400, "Everyone on an expense must be a member of this trip.");
  }
  const payerId = new mongoose.Types.ObjectId(payer);
  const clientRef = readClientRef(body);
  if (clientRef) {
    const previous = await Expense.findOne({ trip: tripId, clientRef });
    if (previous) {
      if ((previous.planItemId?.toString() ?? "") !== (body.planItemId ?? "")) {
        throw new HttpError(409, "This expense request key was already used for a different expense.");
      }
      res.status(200);
      return success(wire(await previous.populate([
        { path: "paidBy", select: "name imageUrl" },
        { path: "participants", select: "name imageUrl" },
        { path: "extraPayer", select: "name imageUrl" },
      ])));
    }
  }

  let planItemId: mongoose.Types.ObjectId | undefined;
  if (body.planItemId) {
    if (!mongoose.isValidObjectId(body.planItemId)) throw new HttpError(400, "Invalid plan item.");
    const planItem = await PlanItem.findOne({ _id: body.planItemId, trip: tripId });
    if (!planItem) throw new HttpError(404, "Plan item not found.");
    const linkedExpense = await Expense.findOne({ trip: tripId, planItemId: planItem._id }).select("clientRef");
    const clientRef = readClientRef(body);
    if (linkedExpense && (!clientRef || linkedExpense.clientRef !== clientRef)) {
      throw new HttpError(409, "This plan item already has an expense.");
    }
    planItemId = planItem._id;
  }
  let allocation: ReturnType<typeof allocateExpense>;
  try {
    allocation = allocateExpense(amount, payer, selected, splitType ?? "none", shares);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Invalid split amounts.");
  }

  const fundAmount = body.fundAmount ?? 0;
  validateFundExpense({
    trip, amount, fundAmount, paidBy: payer, extraPayer: body.extraPayer ?? undefined, previousFundAmount: 0,
  });
  trip = await lockMoneySettings(tripId);
  const extraPayerId = validateFundExpense({
    trip, amount, fundAmount, paidBy: payer, extraPayer: body.extraPayer ?? undefined, previousFundAmount: 0,
  });
  if (fundAmount > 0) await adjustFundSpent(tripId, fundAmount);

  // A replayed offline write carrying the same clientRef returns the original (D-021).
  let expense: ExpenseDocument;
  let created: boolean;
  try {
    ({ document: expense, created } = await createIdempotent(Expense, {
      scope: { trip: tripId },
      clientRef: readClientRef(body),
      data: {
        trip: tripId,
        planItemId,
        fundAmount: body.fundAmount,
        extraPayer: extraPayerId,
        title,
        description,
        amount,
        currency: trip.budget?.currency ?? "NPR",
        category,
        paidBy: payerId,
        recordedBy: recorder,
        splitType,
        participants: allocation.participants,
        splitDetails: [...allocation.shares]
          .filter(([id]) => id !== payer)
          .map(([id, share]) => ({ user: new mongoose.Types.ObjectId(id), share, isSettled: false })),
        payerShare: allocation.payerShare,
        expenseDate: parseExpenseDate(body.expenseDate),
      },
    }));
  } catch (error) {
    if (fundAmount > 0) await adjustFundSpent(tripId, -fundAmount);
    if (planItemId && isDuplicateKeyError(error)) {
      throw new HttpError(409, "This plan item already has an expense.");
    }
    throw error;
  }

  const populated = await expense.populate<{ paidBy: Person; participants: Person[] }>([
    { path: "paidBy", select: "name imageUrl" },
    { path: "participants", select: "name imageUrl" },
  ]);
  if (!created) {
    if ((expense.planItemId?.toString() ?? "") !== (planItemId?.toString() ?? "")) {
      if (fundAmount > 0) await adjustFundSpent(tripId, -fundAmount);
      throw new HttpError(409, "This expense request key was already used for a different expense.");
    }
    if (fundAmount > 0) await adjustFundSpent(tripId, -fundAmount);
  }

  if (created) {
    // socket.io server, set on the app at startup (index.ts).
    const io: Server | undefined = req.app.get("socketio");
    io?.to(tripId.toString()).emit("expense_added", populated);
    // The budget dashboard reads the same expenses, so both sections moved.
    await bumpRevisionFor(req, tripId, "expenses");
    await bumpRevisionFor(req, tripId, "budget");
    if (planItemId) await bumpRevisionFor(req, tripId, "expenses");
  }

  res.status(created ? 201 : 200);
  return success(wire(populated));
});

function parseExpenseDate(value: string | undefined): Date {
  if (!value) return new Date();
  const isCalendarDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = isCalendarDate
    ? new Date(`${value}T00:00:00.000Z`)
    : new Date(value);
  if (Number.isNaN(date.getTime()) || (isCalendarDate && date.toISOString().slice(0, 10) !== value)) {
    throw new HttpError(400, "Enter a valid expense date.");
  }
  return date;
}

async function lockMoneySettings(
  tripId: Types.ObjectId,
  expectedMethod?: "pay_and_split" | "group_fund",
): Promise<TripDocument> {
  const filter = expectedMethod
    ? { _id: tripId, "money.method": expectedMethod, "money.lockedAt": { $exists: false } }
    : { _id: tripId, "money.lockedAt": { $exists: false } };
  const updated = await Trip.findOneAndUpdate(
    filter,
    { $set: { "money.lockedAt": new Date() } },
    { new: true, runValidators: true },
  );
  const trip = updated ?? await Trip.findById(tripId);
  if (!trip) throw new HttpError(404, "Trip not found.");
  if (expectedMethod && trip.money.method !== expectedMethod) {
    throw new HttpError(409, "Group-fund trips record contributions in the group-fund section.");
  }
  return trip;
}

async function hasMoneyRecords(tripId: Types.ObjectId): Promise<boolean> {
  const [expense, payment, contribution] = await Promise.all([
    Expense.exists({ trip: tripId }),
    RecordedPayment.exists({ trip: tripId }),
    FundContribution.exists({ trip: tripId }),
  ]);
  return Boolean(expense || payment || contribution);
}

async function adjustFundSpent(tripId: Types.ObjectId, amount: number): Promise<void> {
  if (amount === 0) return;
  const updated = amount > 0
    ? await Trip.findOneAndUpdate(
      {
      _id: tripId,
      "money.method": "group_fund",
      $expr: {
        $gte: [
          { $subtract: ["$money.totalContributed", "$money.fundSpent"] },
          amount,
        ],
      },
      },
      { $inc: { "money.fundSpent": amount } },
      { new: true },
    )
    : await Trip.findOneAndUpdate(
      { _id: tripId, "money.fundSpent": { $gte: -amount } },
      { $inc: { "money.fundSpent": amount } },
      { new: true },
    );
  if (!updated) {
    throw new HttpError(amount > 0 ? 409 : 500,
      amount > 0 ? "The group fund balance changed. Refresh and try again." : "Group fund totals are inconsistent.");
  }
}

function validateFundExpense(input: {
  trip: TripDocument;
  amount: number;
  fundAmount: number;
  paidBy: string;
  extraPayer?: string;
  previousFundAmount: number;
}): mongoose.Types.ObjectId | undefined {
  const { trip, amount, fundAmount, paidBy, extraPayer, previousFundAmount } = input;
  if (fundAmount === 0) {
    if (extraPayer) throw new HttpError(400, "An extra payer is only needed when the group fund contributes.");
    if (previousFundAmount > 0 && trip.money.method !== "group_fund") {
      throw new HttpError(409, "This expense's group-fund allocation can't be changed in pay-and-split mode.");
    }
    return undefined;
  }
  if (trip.money.method !== "group_fund" || !trip.money.treasurer) {
    throw new HttpError(409, "Set up a group fund and treasurer before using fund money.");
  }
  if (paidBy !== trip.money.treasurer.toString()) {
    throw new HttpError(400, "A group-fund expense must be paid by the treasurer.");
  }
  const available = groupFundRemaining(trip.money.totalContributed ?? 0, trip.money.fundSpent ?? 0)
    + previousFundAmount;
  let allocation: ReturnType<typeof allocateFundExpense>;
  try {
    allocation = allocateFundExpense(amount, available);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Invalid group-fund expense.");
  }
  if (allocation.fundAmount !== fundAmount) {
    throw new HttpError(409, "The group fund balance changed. Refresh and use the available fund amount.");
  }
  if (allocation.extraAmount > 0 && !extraPayer) {
    throw new HttpError(400, "Choose who paid the amount beyond the group fund.");
  }
  if (allocation.extraAmount === 0 && extraPayer) {
    throw new HttpError(400, "No extra payer is needed when the fund covers the full expense.");
  }
  if (extraPayer && !findMember(trip, extraPayer)) {
    throw new HttpError(400, "The extra payer must be a current trip member.");
  }
  return extraPayer ? new mongoose.Types.ObjectId(extraPayer) : undefined;
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function serializeFundContribution(contribution: FundContributionDocument) {
  const populated = await contribution.populate<{ member: Person; recordedBy: Person }>([
    { path: "member", select: "name imageUrl" },
    { path: "recordedBy", select: "name imageUrl" },
  ]);
  return wire(populated);
}

export const getGroupFundSummary = handle(expenseRoutes.groupFund, async (_input, req) =>
  success(await buildGroupFundSummary(currentTrip(req).trip._id)),
);

export const updateTripMoneySettings = handle(expenseRoutes.moneySettings, async ({ body }, req) => {
  const { trip, role } = currentTrip(req);
  if (role !== "owner") throw new HttpError(403, "Only the trip owner can choose the money method and treasurer.");
  if (await hasMoneyRecords(trip._id)) {
    await Trip.updateOne({ _id: trip._id, "money.lockedAt": { $exists: false } }, {
      $set: { "money.lockedAt": new Date() },
    });
    throw new HttpError(409, "The money method and treasurer are locked after money has been recorded.");
  }

  let treasurer: Types.ObjectId | undefined;
  let requestedContributions: { user: Types.ObjectId; amount: number; contributed: number }[] = [];
  if (body.method === "group_fund") {
    if (!body.treasurerId || !findMember(trip, body.treasurerId)) {
      throw new HttpError(400, "Choose a treasurer who is a member of this trip.");
    }
    if (body.target <= 0) throw new HttpError(400, "Enter a positive group-fund target.");
    treasurer = new mongoose.Types.ObjectId(body.treasurerId);
    const memberIds = trip.members.map((member) => member.user.toString());
    if (body.requestedContributions) {
      const requestIds = body.requestedContributions.map(({ userId }) => userId);
      if (new Set(requestIds).size !== memberIds.length
        || memberIds.some((id) => !requestIds.includes(id))
        || body.requestedContributions.reduce((sum, item) => sum + item.amount, 0) !== body.target) {
        throw new HttpError(400, "Requested member contributions must cover each trip member once and add up to the target.");
      }
      requestedContributions = body.requestedContributions.map(({ userId, amount }) => ({
        user: new mongoose.Types.ObjectId(userId),
        amount,
        contributed: 0,
      }));
    } else {
      const split = splitMinorUnits(body.target, memberIds);
      requestedContributions = [...split].map(([user, amount]) => ({
        user: new mongoose.Types.ObjectId(user),
        amount,
        contributed: 0,
      }));
    }
  } else if (body.treasurerId || body.target !== 0 || (body.requestedContributions?.length ?? 0) > 0) {
    throw new HttpError(400, "Pay and split mode does not use a treasurer or group-fund contributions.");
  }

  const updated = await Trip.findOneAndUpdate(
    { _id: trip._id, "money.lockedAt": { $exists: false } },
    {
      $set: {
        "money.method": body.method,
        "money.treasurer": treasurer,
        "money.target": body.method === "group_fund" ? body.target : 0,
        "money.requestedContributions": requestedContributions,
        "money.totalContributed": 0,
        "money.fundSpent": 0,
      },
    },
    { new: true, runValidators: true },
  );
  if (!updated) throw new HttpError(409, "A payment or expense was recorded while settings were being saved. Refresh and try again.");
  await bumpRevisionFor(req, trip._id, "trip");
  return success(await buildGroupFundSummary(trip._id));
});

async function buildGroupFundSummary(tripId: Types.ObjectId) {
  const trip = await Trip.findById(tripId);
  if (!trip) throw new HttpError(404, "Trip not found.");
  const requested = trip.money.requestedContributions ?? [];
  const contributions = await FundContribution.find({ trip: tripId }).sort({ createdAt: 1 }).lean();
  const userIds = [
    ...(trip.money.treasurer ? [trip.money.treasurer.toString()] : []),
    ...requested.map((entry) => entry.user.toString()),
    ...contributions.flatMap((entry) => [entry.member.toString(), entry.recordedBy.toString()]),
  ];
  const users = await User.find({ _id: { $in: [...new Set(userIds)] } }).select("name imageUrl").lean();
  const userMap = new Map(users.map((user) => [String(user._id), {
    _id: String(user._id),
    name: user.name,
    imageUrl: user.imageUrl,
  }]));
  const userRef = (id: Types.ObjectId | string) => userMap.get(id.toString()) ?? id.toString();
  return {
    method: trip.money.method,
    treasurer: trip.money.treasurer ? userRef(trip.money.treasurer) : null,
    target: trip.money.target ?? 0,
    requestedContributions: requested.map((request) => ({
      user: userRef(request.user),
      amount: request.amount,
      contributed: request.contributed ?? 0,
    })),
    totalContributed: trip.money.totalContributed ?? 0,
    fundSpent: trip.money.fundSpent ?? 0,
    fundLeft: groupFundRemaining(trip.money.totalContributed ?? 0, trip.money.fundSpent ?? 0),
    contributions: contributions.map((item) => ({
      _id: String(item._id),
      trip: String(item.trip),
      member: userRef(item.member),
      amount: item.amount,
      recordedBy: userRef(item.recordedBy),
      clientRef: item.clientRef ?? null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    })),
    locked: Boolean(trip.money.lockedAt) || await hasMoneyRecords(tripId),
  };
}

export const addFundContribution = handle(expenseRoutes.addFundContribution, async ({ body }, req, res) => {
  const tripId = currentTrip(req).trip._id;
  const recorder = currentUser(req)._id;
  const memberId = new mongoose.Types.ObjectId(body.memberId);
  const memberContext = currentTrip(req);
  const validateContribution = (candidate: TripDocument) => {
    if (candidate.money.method !== "group_fund" || !candidate.money.treasurer) {
      throw new HttpError(409, "This trip is not using a group fund.");
    }
    const request = candidate.money.requestedContributions.find((item) => item.user.toString() === body.memberId);
    if (!request) throw new HttpError(400, "This member has no requested contribution for the group fund.");
    const isTreasurer = candidate.money.treasurer.toString() === recorder.toString();
    const isOwnerOrEditor = memberContext.role === "owner" || memberContext.role === "editor";
    if (body.memberId !== recorder.toString() && !isTreasurer && !isOwnerOrEditor) {
      throw new HttpError(403, "Only the member, treasurer, or trip owner/editor can record this contribution.");
    }
    return request;
  };
  const initialTrip = await Trip.findById(tripId);
  if (!initialTrip) throw new HttpError(404, "Trip not found.");
  validateContribution(initialTrip);
  if (body.clientRef) {
    const prior = await FundContribution.findOne({ trip: tripId, clientRef: body.clientRef });
    if (prior) {
      if (prior.member.toString() !== body.memberId || prior.amount !== body.amount) {
        throw new HttpError(409, "This contribution request key was already used for a different payment.");
      }
      res.status(200);
      return success(await serializeFundContribution(prior));
    }
  }
  const initialRequest = validateContribution(initialTrip);
  if (body.amount > initialRequest.amount - (initialRequest.contributed ?? 0)) {
    throw new HttpError(400, "The contribution is greater than the amount this member was asked to pay.");
  }
  const trip = await lockMoneySettings(tripId, "group_fund");
  const currentRequest = validateContribution(trip);
  const contributedAmount = currentRequest.contributed ?? 0;
  if (body.amount > currentRequest.amount - contributedAmount) {
    throw new HttpError(400, "The contribution is greater than the amount this member was asked to pay.");
  }
  const updatedTrip = await Trip.findOneAndUpdate(
    {
      _id: tripId,
      "money.method": "group_fund",
      "money.requestedContributions": {
        $elemMatch: {
          user: memberId,
          amount: { $gte: contributedAmount + body.amount },
          contributed: contributedAmount,
        },
      },
    },
    {
      $inc: {
        "money.totalContributed": body.amount,
        "money.requestedContributions.$.contributed": body.amount,
      },
    },
    { new: true },
  );
  if (!updatedTrip) throw new HttpError(409, "This contribution amount changed. Refresh and try again.");

  try {
    const contribution = await FundContribution.create({
      trip: tripId,
      member: memberId,
      amount: body.amount,
      recordedBy: recorder,
      clientRef: body.clientRef,
    });
    await bumpRevisionFor(req, tripId, "expenses");
    res.status(201);
    return success(await serializeFundContribution(contribution));
  } catch (error) {
    await Trip.updateOne({
      _id: tripId,
      "money.requestedContributions": { $elemMatch: { user: memberId } },
    }, {
      $inc: {
        "money.totalContributed": -body.amount,
        "money.requestedContributions.$.contributed": -body.amount,
      },
    });
    if (isDuplicateKeyError(error) && body.clientRef) {
      const prior = await FundContribution.findOne({ trip: tripId, clientRef: body.clientRef });
      if (prior && prior.member.toString() === body.memberId && prior.amount === body.amount) {
        res.status(200);
        return success(await serializeFundContribution(prior));
      }
      throw new HttpError(409, "This contribution request key was already used for a different payment.");
    }
    throw error;
  }
});

export const listTripExpenses = handle(expenseRoutes.list, async (_input, req) => {
  const tripId = currentTrip(req).trip._id;
  const expenses = await Expense.find({ trip: tripId })
    .sort({ expenseDate: -1, createdAt: -1 })
    .populate<{ paidBy: Person }>("paidBy", "name imageUrl")
    .populate<{ participants: Person[] }>("participants", "name imageUrl")
    .populate<{ splitDetails: { user: Person; share: number; isSettled: boolean }[] }>(
      "splitDetails.user",
      "name imageUrl",
    );
  return { success: true as const, count: expenses.length, data: wire(expenses) };
});

export const updateExpense = handle(expenseRoutes.update, async ({ params, body }, req) => {
  const tripId = currentTrip(req).trip._id;
  const trip = await lockMoneySettings(tripId);
  const expense = await Expense.findOne({ _id: params.expenseId, trip: tripId });
  if (!expense) throw new HttpError(404, "Expense not found");
  const payer = body.paidBy || currentUser(req)._id.toString();
  const selected = body.participants ?? [];
  const memberIds = [...new Set([...selected, payer])];
  const existingExpenseMembers = new Set([
    expense.paidBy.toString(),
    ...expense.participants.map((id) => id.toString()),
    ...expense.splitDetails.map((split) => split.user.toString()),
  ]);
  if (memberIds.some((id) => !findMember(currentTrip(req).trip, id) && !existingExpenseMembers.has(id))) {
    throw new HttpError(400, "Everyone on an expense must be a trip member.");
  }
  let allocation: ReturnType<typeof allocateExpense>;
  try {
    allocation = allocateExpense(body.amount, payer, selected, body.splitType ?? "none", body.shares);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Invalid split amounts.");
  }
  const expenseDate = parseExpenseDate(body.expenseDate);
  const previousFundAmount = expense.fundAmount ?? 0;
  const fundAmount = body.fundAmount ?? previousFundAmount;
  const extraPayerId = validateFundExpense({
    trip,
    amount: body.amount,
    fundAmount,
    paidBy: payer,
    extraPayer: body.extraPayer === undefined ? expense.extraPayer?.toString() : body.extraPayer ?? undefined,
    previousFundAmount,
  });
  const fundDelta = fundAmount - previousFundAmount;
  if (fundDelta > 0) await adjustFundSpent(tripId, fundDelta);
  expense.title = body.title;
  expense.amount = body.amount;
  expense.category = body.category ?? "Other";
  expense.paidBy = new mongoose.Types.ObjectId(payer);
  expense.splitType = body.splitType ?? "none";
  expense.participants = allocation.participants.map((id) => new mongoose.Types.ObjectId(id));
  expense.payerShare = allocation.payerShare;
  expense.set("splitDetails", [...allocation.shares]
    .filter(([id]) => id !== payer)
    .map(([id, share]) => ({ user: new mongoose.Types.ObjectId(id), share, isSettled: false })));
  expense.expenseDate = expenseDate;
  expense.fundAmount = body.fundAmount === undefined && previousFundAmount === 0 ? undefined : fundAmount;
  expense.extraPayer = extraPayerId;
  try {
    await expense.save();
  } catch (error) {
    if (fundDelta > 0) await adjustFundSpent(tripId, -fundDelta);
    throw error;
  }
  if (fundDelta < 0) await adjustFundSpent(tripId, fundDelta);
  const populated = await expense.populate<{ paidBy: Person; participants: Person[] }>([
    { path: "paidBy", select: "name imageUrl" },
    { path: "participants", select: "name imageUrl" },
    { path: "splitDetails.user", select: "name imageUrl" },
  ]);
  await bumpRevisionFor(req, expense.trip, "expenses");
  await bumpRevisionFor(req, expense.trip, "budget");
  return success(wire(populated));
});

export const deleteExpense = handle(expenseRoutes.delete, async ({ params }, req) => {
  const removed = await Expense.findOneAndDelete({ _id: params.expenseId, trip: currentTrip(req).trip._id });
  if (!removed) throw new HttpError(404, "Expense not found");
  await bumpRevisionFor(req, removed.trip, "expenses");
  await bumpRevisionFor(req, removed.trip, "budget");
  if (removed.fundAmount) await adjustFundSpent(removed.trip, -removed.fundAmount);
  if (removed.planItemId) await bumpRevisionFor(req, removed.trip, "expenses");
  return { success: true as const, message: "Expense deleted." };
});

async function validatePlanMembers(trip: TripDocument, ids: string[]) {
  if (ids.some((id) => !findMember(trip, id))) {
    throw new HttpError(400, "Choose people who are members of this trip.");
  }
}

async function serializePlanItem(item: PlanItemDocument, linkedExpenseId: string | null) {
  const populatedItem = await item.populate<{ sharedBy: Person[]; createdBy: Person }>([
    { path: "sharedBy", select: "name imageUrl" },
    { path: "createdBy", select: "name imageUrl" },
  ]);
  const ids = populatedItem.sharedBy.map((user) => String(user._id));
  const estimate = estimatePlanItem(populatedItem.quantity, populatedItem.unitPrice, ids);
  const memberSummaries = populatedItem.sharedBy.map((user, index) => ({
    _id: ids[index] ?? String(item.sharedBy[index]),
    name: user?.name,
    imageUrl: user?.imageUrl,
  }));
  const creator = populatedItem.createdBy;
  return {
    _id: String(item._id),
    trip: String(item.trip),
    title: item.title,
    category: item.category,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    sharedBy: memberSummaries,
    createdBy: {
      _id: String(item.createdBy),
      name: creator?.name,
      imageUrl: creator?.imageUrl,
    },
    estimatedTotal: estimate.total,
    shares: memberSummaries.map((user, index) => ({
      user,
      amount: estimate.shares.get(ids[index] ?? "") ?? 0,
    })),
    linkedExpenseId,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export const getPlanSummary = handle(expenseRoutes.planSummary, async (_input, req) => {
  const tripId = currentTrip(req).trip._id;
  const [items, expenses] = await Promise.all([
    PlanItem.find({ trip: tripId }).sort({ createdAt: 1 }),
    Expense.find({ trip: tripId }).select("category amount planItemId").lean(),
  ]);
  const linkedExpenseIds = new Map(
    expenses.filter((expense) => expense.planItemId)
      .map((expense) => [String(expense.planItemId), String(expense._id)]),
  );
  const categoryTotals = new Map<ExpenseCategory, { estimated: number; actual: number }>(
    BUDGET_CATEGORIES.map((category) => [category, { estimated: 0, actual: 0 }]),
  );
  const personTotals = new Map<string, { user: string; amount: number }>();
  let estimatedTotal = 0;
  for (const item of items) {
    const people = item.sharedBy.map(String);
    let estimate: ReturnType<typeof estimatePlanItem>;
    try {
      estimate = estimatePlanItem(item.quantity, item.unitPrice, people);
    } catch (error) {
      throw new HttpError(500, error instanceof Error ? error.message : "Invalid expected expense.");
    }
    estimatedTotal += estimate.total;
    const category = categoryTotals.get(item.category);
    if (!category || !Number.isSafeInteger(estimatedTotal) || !Number.isSafeInteger(category.estimated + estimate.total)) {
      throw new HttpError(422, "Expected-expense totals exceed the safe amount range.");
    }
    category.estimated += estimate.total;
    for (const [user, amount] of estimate.shares) {
      const current = personTotals.get(user) ?? { user, amount: 0 };
      current.amount += amount;
      if (!Number.isSafeInteger(current.amount)) throw new HttpError(422, "Person estimate exceeds the safe amount range.");
      personTotals.set(user, current);
    }
  }
  for (const expense of expenses) {
    const category = categoryTotals.get(expense.category);
    if (!category || !Number.isSafeInteger(category.actual + expense.amount)) {
      throw new HttpError(422, "Actual expense totals exceed the safe amount range.");
    }
    category.actual += expense.amount;
  }
  const data = await Promise.all(items.map((item) =>
    serializePlanItem(item, linkedExpenseIds.get(String(item._id)) ?? null)));
  const personEstimates = await Promise.all([...personTotals.values()].map(async ({ user, amount }) => {
    const populated = await User.findById(user).select("name imageUrl").lean();
    return {
      user: populated
        ? { _id: String(populated._id), name: populated.name, imageUrl: populated.imageUrl }
        : user,
      amount,
    };
  }));
  return success({
    items: data,
    estimatedTotal,
    personEstimates,
    categories: [...categoryTotals].map(([category, totals]) => ({ category, ...totals })),
  });
});

export const createPlanItem = handle(expenseRoutes.createPlanItem, async ({ body }, req, res) => {
  const { trip } = currentTrip(req);
  await validatePlanMembers(trip, body.sharedBy);
  try {
    estimatePlanItem(body.quantity, body.unitPrice, body.sharedBy);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Invalid expected expense.");
  }
  const item = await PlanItem.create({ ...body, trip: trip._id, createdBy: currentUser(req)._id });
  await bumpRevisionFor(req, trip._id, "expenses");
  res.status(201);
  return success(await serializePlanItem(item, null));
});

export const updatePlanItem = handle(expenseRoutes.updatePlanItem, async ({ params, body }, req) => {
  const { trip } = currentTrip(req);
  const item = await PlanItem.findOne({ _id: params.itemId, trip: trip._id });
  if (!item) throw new HttpError(404, "Expected expense not found.");
  await validatePlanMembers(trip, body.sharedBy);
  try {
    estimatePlanItem(body.quantity, body.unitPrice, body.sharedBy);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Invalid expected expense.");
  }
  item.title = body.title;
  item.category = body.category;
  item.quantity = body.quantity;
  item.unitPrice = body.unitPrice;
  item.sharedBy = body.sharedBy.map((id) => new mongoose.Types.ObjectId(id));
  await item.save();
  await bumpRevisionFor(req, trip._id, "expenses");
  const linkedExpense = await Expense.findOne({ trip: trip._id, planItemId: item._id }).select("_id");
  return success(await serializePlanItem(item, linkedExpense ? String(linkedExpense._id) : null));
});

export const deletePlanItem = handle(expenseRoutes.deletePlanItem, async ({ params }, req) => {
  const tripId = currentTrip(req).trip._id;
  const item = await PlanItem.findOne({ _id: params.itemId, trip: tripId });
  if (!item) throw new HttpError(404, "Expected expense not found.");
  if (await Expense.exists({ trip: tripId, planItemId: item._id })) {
    throw new HttpError(409, "This expected expense has a linked actual expense and can't be deleted.");
  }
  await item.deleteOne();
  await bumpRevisionFor(req, tripId, "expenses");
  return { success: true as const, message: "Expected expense deleted." };
});

export const usePlanAsBudget = handle(expenseRoutes.usePlanAsBudget, async (_input, req) => {
  const { trip } = currentTrip(req);
  const items = await PlanItem.find({ trip: trip._id }).select("category quantity unitPrice").lean();
  const categories = Object.fromEntries(BUDGET_CATEGORIES.map((category) => [category, 0])) as Record<typeof BUDGET_CATEGORIES[number], number>;
  let total = 0;
  for (const item of items) {
    let estimated: number;
    try {
      estimated = estimatePlanItem(item.quantity, item.unitPrice, ["budget"]).total;
    } catch (error) {
      throw new HttpError(422, error instanceof Error ? error.message : "Invalid expected expense.");
    }
    total += estimated;
    categories[item.category] += estimated;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(categories[item.category])) {
      throw new HttpError(422, "Expected-expense budget exceeds the safe amount range.");
    }
  }
  trip.budget.total = total;
  trip.budget.categories = categories;
  await trip.save();
  await bumpRevisionFor(req, trip._id, "budget");
  return { ...success(wire(trip.budget)), message: "Budget updated from expected expenses." };
});

// GET /api/expenses/debts/:tripId and GET /api/expenses/trip/:tripId/debts — any member.
const tripDebts = async (tripId: Types.ObjectId, userId: Types.ObjectId) => {
  const expenses = await Expense.find({ trip: tripId })
    .populate<{ paidBy: Person | null }>("paidBy", "name email imageUrl")
    .populate<{ splitDetails: { user: Person | null; share: number; isSettled: boolean }[] }>(
      "splitDetails.user",
      "name email imageUrl",
    );
  const payments = await RecordedPayment.find({ trip: tripId })
    .populate<{ from: Person | null }>("from", "name email imageUrl")
    .populate<{ to: Person | null }>("to", "name email imageUrl");

  const obligations: { from: string; to: string; amount: number }[] = [];
  const paymentMovements: { from: string; to: string; amount: number }[] = [];
  const balances = new Map<string, number>();
  const users = new Map<string, Person>();
  const debts: { from: Person; to: Person; amount: number; title: string; recordedBy: Types.ObjectId; expenseId: Types.ObjectId }[] = [];

  for (const expense of expenses) {
    const payer = expense.paidBy;
    // A reference to a user document that no longer exists: nobody to owe.
    if (!payer) continue;
    const payerId = payer._id.toString();
    users.set(payerId, payer);

    for (const split of expense.splitDetails) {
      if (split.isSettled || !split.user) continue;

      const debtor = split.user;
      const debtorId = debtor._id.toString();
      users.set(debtorId, debtor);

      const amount = split.share;
      obligations.push({ from: debtorId, to: payerId, amount });

      debts.push({
        from: debtor,
        to: payer,
        amount,
        title: expense.title,
        recordedBy: expense.recordedBy,
        expenseId: expense._id,
      });
    }
  }

  for (const payment of payments) {
    if (!payment.from || !payment.to) continue;
    const fromId = payment.from._id.toString();
    const toId = payment.to._id.toString();
    users.set(fromId, payment.from);
    users.set(toId, payment.to);
    paymentMovements.push({ from: fromId, to: toId, amount: payment.amount });
  }

  for (const [id, balance] of balancesAfterPayments(obligations, paymentMovements)) balances.set(id, balance);
  const travelerBalances = [...balances].flatMap(([id, balance]) => {
    const user = users.get(id);
    return user ? [{ user, balance }] : [];
  });

  const totalDebt = travelerBalances.filter(({ balance }) => balance > 0)
    .reduce((acc, curr) => acc + curr.balance, 0);
  const simplified = simplifyBalances(balances);
  const transfers = simplified.flatMap((transfer) => {
    const from = users.get(transfer.from);
    const to = users.get(transfer.to);
    return from && to ? [{ from, to, amount: transfer.amount }] : [];
  });

  return {
    totalDebt,
    yourBalance: balances.get(userId.toString()) ?? 0,
    debts: debts.filter((d) => d.amount !== 0),
    travelerBalances,
    transfers,
  };
};

export const getTripDebts = handle(expenseRoutes.debts, async (input, req) =>
  success(wire(await tripDebts(currentTrip(req).trip._id, currentUser(req)._id))),
);

export const getTripDebtsByTrip = handle(expenseRoutes.tripDebts, async (input, req) =>
  success(wire(await tripDebts(currentTrip(req).trip._id, currentUser(req)._id))),
);

export const listRecordedPayments = handle(expenseRoutes.payments, async (_input, req) => {
  const payments = await RecordedPayment.find({ trip: currentTrip(req).trip._id })
    .sort({ date: -1, createdAt: -1 })
    .populate<{ from: Person }>("from", "name imageUrl")
    .populate<{ to: Person }>("to", "name imageUrl")
    .populate<{ recordedBy: Person }>("recordedBy", "name imageUrl");
  return { success: true as const, count: payments.length, data: wire(payments) };
});

export const recordPayment = handle(expenseRoutes.recordPayment, async ({ body }, req, res) => {
  if (body.from === body.to) throw new HttpError(400, "Choose two different members.");
  const paymentDate = parseExpenseDate(body.date);
  const tripId = currentTrip(req).trip._id;
  const initialTrip = await Trip.findById(tripId);
  if (!initialTrip) throw new HttpError(404, "Trip not found.");
  if (initialTrip.money.method === "group_fund") {
    throw new HttpError(409, "Record group-fund contributions in the group-fund section.");
  }
  await validateRecordedPayment(tripId, body.from, body.to, body.amount);
  const trip = await lockMoneySettings(tripId, "pay_and_split");
  await validateRecordedPayment(trip._id, body.from, body.to, body.amount);
  const payment = await RecordedPayment.create({
    trip: trip._id,
    from: new mongoose.Types.ObjectId(body.from),
    to: new mongoose.Types.ObjectId(body.to),
    amount: body.amount,
    date: paymentDate,
    recordedBy: currentUser(req)._id,
  });

  async function validateRecordedPayment(tripId: Types.ObjectId, fromId: string, toId: string, amount: number) {
    const summary = await tripDebts(tripId, new mongoose.Types.ObjectId(fromId));
    const knownUsers = new Set(summary.travelerBalances.map(({ user }) => String(user._id)));
    if (!knownUsers.has(fromId) || !knownUsers.has(toId)) {
      throw new HttpError(400, "Both people must have a balance in this trip.");
    }
    const fromBalance = summary.travelerBalances.find(({ user }) => String(user._id) === fromId)?.balance ?? 0;
    const toBalance = summary.travelerBalances.find(({ user }) => String(user._id) === toId)?.balance ?? 0;
    const outstanding = fromBalance < 0 && toBalance > 0 ? Math.min(-fromBalance, toBalance) : 0;
    if (amount > outstanding) throw new HttpError(400, "Payment can't be more than the amount this member owes.");
  }
  const populated = await payment.populate([
    { path: "from", select: "name imageUrl" },
    { path: "to", select: "name imageUrl" },
    { path: "recordedBy", select: "name imageUrl" },
  ]);
  await bumpRevisionFor(req, trip._id, "expenses");
  res.status(201);
  return success(wire(populated));
});

export const undoPayment = handle(expenseRoutes.undoPayment, async ({ params }, req) => {
  const removed = await RecordedPayment.findOneAndDelete({
    _id: params.paymentId,
    trip: currentTrip(req).trip._id,
  });
  if (!removed) throw new HttpError(404, "Payment record not found");
  await bumpRevisionFor(req, removed.trip, "expenses");
  return { success: true as const, message: "Payment record undone." };
});

/**
 * POST /api/expenses/settle — no trip in the body: the trip is the expense's.
 *
 * Marking a debt paid is the creditor's call: they are the one who knows the money arrived. Before
 * this check any signed-in user could clear anyone's debt on any trip (design.md D-012).
 */
export const settleDebt = handle(expenseRoutes.settle, async ({ body }, req) => {
  const { expenseId, userId } = body;

  const expense = await Expense.findById(expenseId);
  if (!expense) throw new HttpError(404, "Expense not found");
  const trip = await Trip.findById(expense.trip);
  if (trip?.money.method === "group_fund") {
    throw new HttpError(409, "Group-fund balances will be calculated in the final split.");
  }
  const member = findMember(trip, currentUser(req)._id);
  if (!member) throw new HttpError(403, "You are not part of this trip.");
  if (member.role !== "owner" && member.role !== "editor") {
    throw new HttpError(403, "You do not have permission to change trip balances.");
  }

  if (expense.paidBy.toString() !== currentUser(req)._id.toString()) {
    throw new HttpError(403, "Only the person who paid can mark this settled");
  }

  const split = expense.splitDetails.find((s) => s.user.toString() === userId);
  if (!split) throw new HttpError(404, "Split not found");

  split.isSettled = true;
  await expense.save();

  // Settling emits no socket event, so without this a member who was offline would keep showing
  // a debt that is already paid (design.md D-010).
  await bumpRevisionFor(req, expense.trip, "expenses");

  return { success: true as const, message: "Debt settled" };
});

// GET /api/expenses/budgetDashBoard/:tripId — any member.
export const getBudgetDashboard = handle(expenseRoutes.budgetDashboard, async (input, req) => {
  const { trip } = currentTrip(req);
  const tripId = trip._id;

  const stats = await Expense.aggregate<{ _id: string | null; spent: number }>([
    { $match: { trip: new mongoose.Types.ObjectId(tripId) } },
    { $group: { _id: "$category", spent: { $sum: "$amount" } } },
  ]);

  const limits = trip.budget?.categories;
  const categoryBreakdown = BUDGET_CATEGORIES.map((category) => {
    const spent = stats.find((s) => s._id === category)?.spent ?? 0;
    const limit = limits?.[category] || 0;
    return {
      category,
      spent,
      limit,
      percentage: limit > 0 ? Math.min(100, (spent / limit) * 100) : 0,
    };
  });

  const totalSpent = categoryBreakdown.reduce((acc, curr) => acc + curr.spent, 0);
  const totalBudget = trip.budget?.total ?? 0;

  const recentExpenses = await Expense.find({ trip: tripId })
    .sort({ expenseDate: -1 })
    .limit(5)
    .populate<{ paidBy: Person }>("paidBy", "name imageUrl")
    .populate<{ participants: Person[] }>("participants", "name imageUrl")
    .populate<{ splitDetails: { user: Person; share: number; isSettled: boolean }[] }>({
      path: "splitDetails.user",
      select: "name imageUrl",
    });

  return success({
    totalBudget,
    totalSpent,
    remaining: Math.max(0, totalBudget - totalSpent),
    utilization: totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0,
    categories: categoryBreakdown,
    recentExpenses: wire(recentExpenses),
  });
});

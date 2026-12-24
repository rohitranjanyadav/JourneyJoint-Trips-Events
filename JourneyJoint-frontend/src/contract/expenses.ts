// GENERATED — copied from JourneyJoint-backend/contract by `npm run contract:sync`. Edit it there.

// contract/expenses.ts — expenses, who owes whom in a trip, and the trip's budget dashboard.
//
// Every person field (`paidBy`, `participants[]`, `splitDetails[].user`, settle `userId`) is a
// Mongo user `_id`. Amounts are integer minor units in the trip's budget currency.

import { z } from "zod";

import { Acknowledged, Id, IsoDateTime, ok, ref, route } from "./http.ts";
import { BUDGET_CATEGORIES, Budget, TripCurrency } from "./trips.ts";
import { UserSummary } from "./users.ts";

/** The same six categories a trip budget has. */
export const EXPENSE_CATEGORIES = BUDGET_CATEGORIES;
export const ExpenseCategory = z.enum(EXPENSE_CATEGORIES);
export type ExpenseCategory = z.infer<typeof ExpenseCategory>;

/** `exact` stores caller-provided shares; `none` records no debts. */
export const SPLIT_TYPES = ["equally", "selected", "exact", "none"] as const;
export const SplitType = z.enum(SPLIT_TYPES);
export type SplitType = z.infer<typeof SplitType>;

export const SplitDetail = z.object({
  /** The debtor. */
  user: ref(UserSummary),
  /** What this debtor owes the payer. */
  share: z.number().int().safe().nonnegative(),
  isSettled: z.boolean(),
});
export type SplitDetail = z.infer<typeof SplitDetail>;

export const Expense = z.object({
  _id: Id,
  trip: Id,
  planItemId: Id.nullish(),
  fundAmount: z.number().int().safe().nonnegative().nullish(),
  extraPayer: ref(UserSummary).nullish(),
  title: z.string(),
  description: z.string().nullish(),
  amount: z.number().int().safe().positive(),
  /** The currency of the trip this expense belongs to. */
  currency: TripCurrency,
  category: ExpenseCategory,
  paidBy: ref(UserSummary),
  recordedBy: ref(UserSummary),
  splitType: SplitType,
  /** Includes the payer for legacy compatibility; a payer may have no share. */
  participants: z.array(ref(UserSummary)),
  /** Excludes the payer; empty when `splitType` is `none`. */
  splitDetails: z.array(SplitDetail),
  /** The payer's own share; together with splitDetails[].share it equals amount. */
  payerShare: z.number().int().safe().nonnegative(),
  expenseDate: IsoDateTime,
  /** The idempotency key it was created with, when the client sent one. */
  clientRef: z.string().nullish(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Expense = z.infer<typeof Expense>;

export const AddExpenseBody = z.object({
  /** Ignored: the path's trip id is authoritative. Kept so older clients don't break. */
  selectedTripId: z.string().nullish(),
  title: z
    .string({ error: "Give the expense a title." })
    .refine((value) => value.trim().length > 0, "Give the expense a title."),
  description: z.string().nullish(),
  amount: z
    .number({ error: (issue) => (issue.input === undefined ? "Amount is required." : "Amount must be a number.") })
    .int("Amount must be a whole number of minor units.")
    .safe("Amount must be a safe integer.")
    .positive("Amount must be more than zero."),
  /** Defaults to `Other`. */
  category: ExpenseCategory.optional(),
  /** Defaults to `none`. */
  splitType: SplitType.optional(),
  /** Trip member ids selected for the split. The payer may be outside this list. */
  participants: z
    .array(z.string().regex(/^[a-f\d]{24}$/i, "Each participant must be a trip member's id."), {
      error: "participants must be a list of member ids.",
    })
    .optional(),
  /** Exact minor-unit shares. Sum must equal amount; payer need not be a participant. */
  shares: z.array(z.object({
    userId: z.string().regex(/^[a-f\d]{24}$/i),
    amount: z.number().int().safe().nonnegative(),
  })).optional(),
  /** A calendar date (`YYYY-MM-DD`) or ISO timestamp. */
  expenseDate: z.string().min(1).optional(),
  /** A trip member's user id; defaults to the signed-in user (an empty string does too). */
  paidBy: z
    .string({ error: "paidBy must be a trip member's id." })
    .regex(/^([a-f\d]{24})?$/i, "paidBy must be a trip member's id.")
    .nullish(),
  /** Idempotency key; a replay returns the existing expense with 200 instead of 201. */
  clientRef: z.string().nullish(),
  /** Links this expense to one expected-expense plan item. */
  planItemId: z.string().regex(/^[a-f\d]{24}$/i).nullish(),
  /** Amount paid from the group fund; the remainder is paid from `extraPayer`'s pocket. */
  fundAmount: z.number().int().safe().nonnegative().optional(),
  extraPayer: z.string().regex(/^[a-f\d]{24}$/i).nullish(),
}).superRefine((body, ctx) => {
  if (body.splitType === "exact" && !body.shares) {
    ctx.addIssue({ code: "custom", path: ["shares"], message: "Exact split amounts are required." });
  }
  if (body.shares) {
    const ids = body.shares.map((share) => share.userId);
    if (new Set(ids).size !== ids.length
      || ids.length !== (body.participants ?? []).length
      || ids.some((id) => !(body.participants ?? []).includes(id))
      || body.shares.reduce((sum, share) => sum + share.amount, 0) !== body.amount) {
      ctx.addIssue({ code: "custom", path: ["shares"], message: "Split amounts must match the selected members and total exactly." });
    }
  }
});
export type AddExpenseBody = z.input<typeof AddExpenseBody>;

export const UpdateExpenseBody = z.object({
  title: z.string().trim().min(1, "Give the expense a title."),
  description: z.string().nullish(),
  amount: z.number().int().safe().positive(),
  category: ExpenseCategory.optional(),
  splitType: SplitType.optional(),
  participants: z.array(z.string().regex(/^[a-f\d]{24}$/i)).optional(),
  shares: z.array(z.object({
    userId: z.string().regex(/^[a-f\d]{24}$/i),
    amount: z.number().int().safe().nonnegative(),
  })).optional(),
  paidBy: z.string().regex(/^([a-f\d]{24})?$/i).nullish(),
  expenseDate: z.string().min(1).optional(),
  fundAmount: z.number().int().safe().nonnegative().optional(),
  extraPayer: z.string().regex(/^[a-f\d]{24}$/i).nullish(),
}).superRefine((body, ctx) => {
  if (body.splitType === "exact" && !body.shares) {
    ctx.addIssue({ code: "custom", path: ["shares"], message: "Exact split amounts are required." });
  }
  if (body.shares) {
    const ids = body.shares.map((share) => share.userId);
    if (new Set(ids).size !== ids.length
      || ids.length !== (body.participants ?? []).length
      || ids.some((id) => !(body.participants ?? []).includes(id))
      || body.shares.reduce((sum, share) => sum + share.amount, 0) !== body.amount) {
      ctx.addIssue({ code: "custom", path: ["shares"], message: "Split amounts must match the selected members and total exactly." });
    }
  }
});

export const RecordPaymentBody = z.object({
  from: z.string().regex(/^[a-f\d]{24}$/i),
  to: z.string().regex(/^[a-f\d]{24}$/i),
  amount: z.number().int().safe().positive(),
  date: z.string().min(1),
});

export const RecordedPayment = z.object({
  _id: Id,
  trip: Id,
  from: ref(UserSummary),
  to: ref(UserSummary),
  amount: z.number().int().safe().positive(),
  date: IsoDateTime,
  recordedBy: ref(UserSummary),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type RecordedPayment = z.infer<typeof RecordedPayment>;

export const TripMoneyMethod = z.enum(["pay_and_split", "group_fund"]);
export type TripMoneyMethod = z.infer<typeof TripMoneyMethod>;

export const RequestedContribution = z.object({
  user: ref(UserSummary),
  amount: z.number().int().safe().nonnegative(),
  contributed: z.number().int().safe().nonnegative(),
});

export const FundContribution = z.object({
  _id: Id,
  trip: Id,
  member: ref(UserSummary),
  amount: z.number().int().safe().positive(),
  recordedBy: ref(UserSummary),
  clientRef: z.string().nullish(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type FundContribution = z.infer<typeof FundContribution>;

export const TripMoneySummary = z.object({
  method: TripMoneyMethod,
  treasurer: ref(UserSummary).nullable(),
  target: z.number().int().safe().nonnegative(),
  requestedContributions: z.array(RequestedContribution),
  totalContributed: z.number().int().safe().nonnegative(),
  fundSpent: z.number().int().safe().nonnegative(),
  fundLeft: z.number().int().safe(),
  contributions: z.array(FundContribution),
  locked: z.boolean(),
});
export type TripMoneySummary = z.infer<typeof TripMoneySummary>;

export const UpdateTripMoneySettingsBody = z.object({
  method: TripMoneyMethod,
  treasurerId: z.string().regex(/^[a-f\d]{24}$/i).nullish(),
  target: z.number().int().safe().nonnegative(),
  requestedContributions: z.array(z.object({
    userId: z.string().regex(/^[a-f\d]{24}$/i),
    amount: z.number().int().safe().nonnegative(),
  })).optional(),
}).superRefine((body, ctx) => {
  if (body.method === "pay_and_split" && (body.treasurerId || body.target !== 0 || (body.requestedContributions?.length ?? 0) > 0)) {
    ctx.addIssue({ code: "custom", path: ["method"], message: "Pay and split does not use a treasurer or fund target." });
  }
  if (body.method === "group_fund" && body.target <= 0) {
    ctx.addIssue({ code: "custom", path: ["target"], message: "Enter a positive group-fund target." });
  }
  if (body.requestedContributions) {
    const ids = body.requestedContributions.map((entry) => entry.userId);
    if (new Set(ids).size !== ids.length
      || body.requestedContributions.reduce((sum, entry) => sum + entry.amount, 0) !== body.target) {
      ctx.addIssue({ code: "custom", path: ["requestedContributions"], message: "Requested contributions must be unique and add up to the fund target." });
    }
  }
});

export const AddFundContributionBody = z.object({
  memberId: z.string().regex(/^[a-f\d]{24}$/i),
  amount: z.number().int().safe().positive(),
  clientRef: z.string().trim().min(1).max(200).optional(),
});

export const Debt = z.object({
  from: UserSummary,
  to: UserSummary,
  amount: z.number().int().safe().nonnegative(),
  title: z.string(),
  recordedBy: Id,
  expenseId: Id,
});
export type Debt = z.infer<typeof Debt>;

export const TravelerBalance = z.object({
  user: UserSummary,
  /** Positive: owed money. Negative: owes money. */
  balance: z.number().int().safe(),
});
export type TravelerBalance = z.infer<typeof TravelerBalance>;

/** `GET /expenses/debts/:tripId`: every unsettled split in the trip. */
export const DebtSummary = z.object({
  totalDebt: z.number().int().safe().nonnegative(),
  /** The signed-in user's net balance (positive when owed). */
  yourBalance: z.number().int().safe(),
  debts: z.array(Debt),
  travelerBalances: z.array(TravelerBalance),
  transfers: z.array(z.object({
    from: ref(UserSummary),
    to: ref(UserSummary),
    amount: z.number().int().safe().positive(),
  })),
});
export type DebtSummary = z.infer<typeof DebtSummary>;

export const SettleDebtBody = z.object({
  expenseId: z.string({ error: "Invalid expense id" }).regex(/^[a-f\d]{24}$/i, "Invalid expense id"),
  /** The debtor whose split is settled. An unknown one is a 404. */
  userId: z.string().nullish(),
});
export type SettleDebtBody = z.input<typeof SettleDebtBody>;

export const BudgetCategoryStat = z.object({
  category: ExpenseCategory,
  spent: z.number().int().safe().nonnegative(),
  limit: z.number().int().safe().nonnegative(),
  /** Spent as a percentage of the limit, clamped to 0..100. */
  percentage: z.number(),
});
export type BudgetCategoryStat = z.infer<typeof BudgetCategoryStat>;

/** `GET /expenses/budgetDashBoard/:tripId`. */
export const BudgetDashboard = z.object({
  totalBudget: z.number().int().safe().nonnegative(),
  totalSpent: z.number().int().safe().nonnegative(),
  /** Never below zero, so it can't show an overspend. */
  remaining: z.number().int().safe().nonnegative(),
  /** Percentage of the total budget spent; can exceed 100. */
  utilization: z.number(),
  categories: z.array(BudgetCategoryStat),
  /** At most five, newest expense date first, with people populated. */
  recentExpenses: z.array(Expense),
});
export type BudgetDashboard = z.infer<typeof BudgetDashboard>;

export const CreatePlanItemBody = z.object({
  title: z.string().trim().min(1).max(120),
  category: ExpenseCategory,
  quantity: z.number().int().safe().positive(),
  unitPrice: z.number().int().safe().positive(),
  sharedBy: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1),
}).superRefine((item, ctx) => {
  if (new Set(item.sharedBy).size !== item.sharedBy.length) {
    ctx.addIssue({ code: "custom", path: ["sharedBy"], message: "Choose each member only once." });
  }
  if (!Number.isSafeInteger(item.quantity * item.unitPrice)) {
    ctx.addIssue({ code: "custom", path: ["unitPrice"], message: "Estimated total is too large." });
  }
});
export type CreatePlanItemBody = z.infer<typeof CreatePlanItemBody>;

export const PlanItem = z.object({
  _id: Id,
  trip: Id,
  title: z.string(),
  category: ExpenseCategory,
  quantity: z.number().int().safe().positive(),
  unitPrice: z.number().int().safe().positive(),
  sharedBy: z.array(ref(UserSummary)),
  createdBy: ref(UserSummary),
  estimatedTotal: z.number().int().safe().positive(),
  shares: z.array(z.object({ user: ref(UserSummary), amount: z.number().int().safe().nonnegative() })),
  linkedExpenseId: Id.nullable(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type PlanItem = z.infer<typeof PlanItem>;

export const PlanCategorySummary = z.object({
  category: ExpenseCategory,
  estimated: z.number().int().safe().nonnegative(),
  actual: z.number().int().safe().nonnegative(),
});

export const PlanSummary = z.object({
  items: z.array(PlanItem),
  estimatedTotal: z.number().int().safe().nonnegative(),
  personEstimates: z.array(z.object({ user: ref(UserSummary), amount: z.number().int().safe().nonnegative() })),
  categories: z.array(PlanCategorySummary),
});
export type PlanSummary = z.infer<typeof PlanSummary>;

export const UsePlanAsBudgetBody = z.object({ confirmed: z.literal(true) });

export const expenseRoutes = {
  /** Owner or editor. 201 when created; 200 with the existing expense when `clientRef` was seen before. */
  add: route({ method: "POST", path: "/expenses/add/:tripId", body: AddExpenseBody, response: ok(Expense) }),
  list: route({
    method: "GET",
    path: "/expenses/:tripId",
    response: z.object({ success: z.literal(true), count: z.number().int(), data: z.array(Expense) }),
  }),
  update: route({
    method: "PATCH",
    path: "/expenses/:tripId/:expenseId",
    body: UpdateExpenseBody,
    response: ok(Expense),
  }),
  delete: route({
    method: "DELETE",
    path: "/expenses/:tripId/:expenseId",
    response: Acknowledged,
  }),
  payments: route({
    method: "GET",
    path: "/expenses/:tripId/payments",
    response: z.object({ success: z.literal(true), count: z.number().int(), data: z.array(RecordedPayment) }),
  }),
  recordPayment: route({
    method: "POST",
    path: "/expenses/:tripId/payments",
    body: RecordPaymentBody,
    response: ok(RecordedPayment),
  }),
  undoPayment: route({
    method: "DELETE",
    path: "/expenses/:tripId/payments/:paymentId",
    response: Acknowledged,
  }),
  /** Any member. */
  debts: route({ method: "GET", path: "/expenses/debts/:tripId", response: ok(DebtSummary) }),
  /** Older spelling of `debts`, still used by clients. */
  tripDebts: route({ method: "GET", path: "/expenses/trip/:tripId/debts", response: ok(DebtSummary) }),
  /** Only the payer (the person owed) can mark a split settled: 403 otherwise. */
  settle: route({ method: "POST", path: "/expenses/settle", body: SettleDebtBody, response: Acknowledged }),
  /** Any member. The path really is spelled `budgetDashBoard`, and it is case-sensitive. */
  budgetDashboard: route({ method: "GET", path: "/expenses/budgetDashBoard/:tripId", response: ok(BudgetDashboard) }),
  planSummary: route({ method: "GET", path: "/expenses/:tripId/plan/summary", response: ok(PlanSummary) }),
  createPlanItem: route({ method: "POST", path: "/expenses/:tripId/plan", body: CreatePlanItemBody, response: ok(PlanItem) }),
  updatePlanItem: route({ method: "PATCH", path: "/expenses/:tripId/plan/:itemId", body: CreatePlanItemBody, response: ok(PlanItem) }),
  deletePlanItem: route({ method: "DELETE", path: "/expenses/:tripId/plan/:itemId", response: Acknowledged }),
  usePlanAsBudget: route({
    method: "POST",
    path: "/expenses/:tripId/plan/use-as-budget",
    body: UsePlanAsBudgetBody,
    response: z.object({ success: z.literal(true), message: z.string(), data: Budget }),
  }),
  moneySettings: route({
    method: "PATCH",
    path: "/expenses/:tripId/money-settings",
    body: UpdateTripMoneySettingsBody,
    response: ok(TripMoneySummary),
  }),
  groupFund: route({
    method: "GET",
    path: "/expenses/:tripId/group-fund",
    response: ok(TripMoneySummary),
  }),
  addFundContribution: route({
    method: "POST",
    path: "/expenses/:tripId/contributions",
    body: AddFundContributionBody,
    response: ok(FundContribution),
  }),
};

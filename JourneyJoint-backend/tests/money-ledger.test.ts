import assert from "node:assert/strict";
import test from "node:test";

import { AddExpenseBody, CreatePlanItemBody, UpdateTripMoneySettingsBody } from "../contract/expenses.ts";
import { allocateExpense, allocateFundExpense, balancesAfterPayments, estimatePlanItem, exactShares, groupFundRemaining, simplifyBalances } from "../lib/money.ts";
import Expense from "../models/expense.model.ts";

test("an expected expense can be linked to no more than one actual expense", () => {
  const [keys, options] = Expense.schema.indexes().find(([indexKeys]) => "planItemId" in indexKeys) ?? [];
  assert.deepEqual(keys, { trip: 1, planItemId: 1 });
  assert.equal(options?.unique, true);
  assert.deepEqual(options?.partialFilterExpression, { planItemId: { $type: "objectId" } });
});

test("expected expense estimates multiply minor units and split remainders exactly", () => {
  const estimate = estimatePlanItem(2, 150_000, ["asha", "bikash", "sam"]);
  assert.equal(estimate.total, 300_000);
  assert.deepEqual([...estimate.shares.values()], [100_000, 100_000, 100_000]);

  const uneven = estimatePlanItem(1, 100, ["asha", "bikash", "sam"]);
  assert.deepEqual([...uneven.shares.values()], [34, 33, 33]);
  assert.equal([...uneven.shares.values()].reduce((sum, amount) => sum + amount, 0), uneven.total);
  assert.throws(() => estimatePlanItem(Number.MAX_SAFE_INTEGER, 2, ["asha"]));
});

test("expected expense plan input requires unique member ids and integer minor units", () => {
  const valid = {
    title: "Room",
    category: "Hotel",
    quantity: 2,
    unitPrice: 150_000,
    sharedBy: ["aaaaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbb"],
  };
  assert.equal(CreatePlanItemBody.safeParse(valid).success, true);
  assert.equal(CreatePlanItemBody.safeParse({ ...valid, sharedBy: [valid.sharedBy[0], valid.sharedBy[0]] }).success, false);
  assert.equal(CreatePlanItemBody.safeParse({ ...valid, unitPrice: 1.5 }).success, false);
});

test("group fund tracks two equal Rs 5,000 contributions and Rs 8,000 spending exactly", () => {
  const totalContributed = 2 * 500_000;
  const fundSpent = 800_000;
  assert.equal(groupFundRemaining(totalContributed, fundSpent), 200_000);
  assert.equal(UpdateTripMoneySettingsBody.safeParse({
    method: "group_fund",
    treasurerId: "aaaaaaaaaaaaaaaaaaaaaaaa",
    target: totalContributed,
    requestedContributions: [
      { userId: "aaaaaaaaaaaaaaaaaaaaaaaa", amount: 500_000 },
      { userId: "bbbbbbbbbbbbbbbbbbbbbbbb", amount: 500_000 },
    ],
  }).success, true);
});

test("group-fund overflow records the remaining expense as extra pocket money", () => {
  const allocation = allocateFundExpense(1_200_000, 1_000_000);
  assert.deepEqual(allocation, { fundAmount: 1_000_000, extraAmount: 200_000 });
  assert.throws(() => groupFundRemaining(500_000, 800_000));
  assert.throws(() => allocateFundExpense(1, -1));
});

test("uneven equal split assigns remainder minor units one at a time", () => {
  const allocation = allocateExpense(100, "payer", ["a", "b", "c"], "equally", [
    { userId: "a", amount: 34 },
    { userId: "b", amount: 33 },
    { userId: "c", amount: 33 },
  ]);
  assert.deepEqual([...allocation.shares.values()], [34, 33, 33]);
  assert.equal(allocation.payerShare, 0);
  assert.equal([...allocation.shares.values()].reduce((sum, share) => sum + share, 0), 100);
});

test("payer may be outside the split participants", () => {
  const allocation = allocateExpense(101, "payer", ["sam", "nima", "asha"], "equally", [
    { userId: "sam", amount: 34 },
    { userId: "nima", amount: 34 },
    { userId: "asha", amount: 33 },
  ]);
  assert.equal(allocation.payerShare, 0);
  assert.deepEqual(allocation.participants, ["sam", "nima", "asha", "payer"]);
  assert.equal([...allocation.shares.values()].reduce((sum, share) => sum + share, 0), 101);
});

test("exact shares reject mismatched members and totals", () => {
  assert.throws(() => exactShares(100, ["a", "b"], [{ userId: "a", amount: 60 }, { userId: "b", amount: 39 }]));
  assert.equal(AddExpenseBody.safeParse({
    title: "Meal",
    amount: 100,
    category: "Food",
    splitType: "exact",
    participants: ["aaaaaaaaaaaaaaaaaaaaaaaa"],
    shares: [{ userId: "aaaaaaaaaaaaaaaaaaaaaaaa", amount: 100 }],
  }).success, true);
});

test("partial payments decrease balances without entering spending", () => {
  const balances = balancesAfterPayments(
    [{ from: "sam", to: "rohit", amount: 10000 }],
    [{ from: "sam", to: "rohit", amount: 2500 }],
  );
  assert.equal(balances.get("sam"), -7500);
  assert.equal(balances.get("rohit"), 7500);
});

test("payment records remain independent when an expense is edited or deleted", () => {
  const payment = { from: "former-member", to: "payer", amount: 4000 };
  const editedExpenseBalances = balancesAfterPayments(
    [{ from: "former-member", to: "payer", amount: 7000 }],
    [payment],
  );
  assert.equal(editedExpenseBalances.get("former-member"), -3000);
  const deletedExpenseBalances = balancesAfterPayments([], [payment]);
  assert.equal(deletedExpenseBalances.get("former-member"), 4000);
  assert.equal(deletedExpenseBalances.get("payer"), -4000);
});

test("simplified transfers conserve balances with few transfers", () => {
  const balances = new Map([["a", -70], ["b", -30], ["c", 40], ["d", 60]]);
  const transfers = simplifyBalances(balances);
  assert.equal(transfers.length, 3);
  assert.equal(transfers.reduce((sum, transfer) => sum + transfer.amount, 0), 100);
});

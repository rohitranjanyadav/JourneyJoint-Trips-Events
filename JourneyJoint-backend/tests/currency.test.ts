import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BudgetEstimate } from "../contract/ai.ts";
import { AddExpenseBody } from "../contract/expenses.ts";
import { CreateTripBody, UpdateBudgetBody, UpdateTripBody } from "../contract/trips.ts";
import { estimateBudget } from "../lib/ai/budget.ts";
import { splitMinorUnits } from "../lib/money.ts";
import Trip from "../models/trip.model.ts";
import {
  convertLegacyExpense,
  convertLegacyTrip,
  expenseMigrationTotals,
  tripMigrationTotals,
} from "../lib/nprMigration.ts";

describe("trip currency and minor-unit money", () => {
  it("defaults new trips to NPR and rejects unsupported currencies", () => {
    const base = {
      name: "Pokhara",
      location: "Nepal",
      image: {},
      startDate: "2027-01-01",
      endDate: "2027-01-02",
    };
    assert.equal(CreateTripBody.parse(base).currency, "NPR");
    assert.equal(CreateTripBody.safeParse({ ...base, currency: "EUR" }).success, false);
    assert.equal(UpdateTripBody.safeParse({ currency: "USD" }).success, true);
    assert.equal(UpdateTripBody.safeParse({ currency: "EUR" }).success, false);
  });

  it("accepts only safe integer minor units for expenses and budgets", () => {
    const expense = { title: "Lunch", amount: 12550 };
    assert.equal(AddExpenseBody.safeParse(expense).success, true);
    assert.equal(AddExpenseBody.safeParse({ ...expense, amount: 125.5 }).success, false);
    assert.equal(
      UpdateBudgetBody.safeParse({
        total: 250000,
        categories: { Food: 50000, Transport: 50000, Activities: 50000, Hotel: 50000, Shopping: 25000, Other: 25000 },
      }).success,
      true,
    );
    assert.equal(
      UpdateBudgetBody.safeParse({
        total: 250000.5,
        categories: { Food: 50000, Transport: 50000, Activities: 50000, Hotel: 50000, Shopping: 25000, Other: 25000 },
      }).success,
      false,
    );
  });

  it("leaves new trips without a budget until one is set", () => {
    const trip = new Trip({
      name: "Pokhara",
      location: "Nepal",
      startDate: new Date("2027-01-01T00:00:00Z"),
      endDate: new Date("2027-01-02T00:00:00Z"),
      createdBy: "64b64c7f0f1e2d3c4b5a6978",
    });
    assert.equal(trip.budget.total, 0);
    assert.deepEqual(
      [
        trip.budget.categories.Food,
        trip.budget.categories.Transport,
        trip.budget.categories.Activities,
        trip.budget.categories.Hotel,
        trip.budget.categories.Shopping,
        trip.budget.categories.Other,
      ],
      [0, 0, 0, 0, 0, 0],
    );
  });

  it("distributes remainder paisa one at a time and conserves the total", () => {
    const shares = splitMinorUnits(100, ["payer", "sam", "nima"]);
    assert.deepEqual([...shares.values()], [34, 33, 33]);
    assert.equal([...shares.values()].reduce((sum, value) => sum + value, 0), 100);
    assert.deepEqual([...splitMinorUnits(2, ["a", "b", "c"]).values()], [1, 1, 0]);
  });

  it("reports AI budget estimates in integer minor units", () => {
    const estimate = estimateBudget({
      days: [{ activities: [{ estCostPerPerson: 12.345, type: "Food" }] }],
      partySize: 2,
      currency: "NPR",
      tripBudget: { total: 250000 },
    });
    assert.equal(estimate.perPerson, 1235);
    assert.equal(estimate.total, 2470);
    assert.equal(estimate.byCategory.Food, 2470);
    assert.equal(estimate.overBudget, false);
    assert.equal(BudgetEstimate.safeParse(estimate).success, true);
  });

  it("migrates budgets, settled splits and expenses to NPR paisa exactly once", () => {
    const trip = {
      _id: "trip-1",
      budget: { total: 6000, currency: "INR", categories: { Food: 1000, Hotel: 500 } },
    };
    const expense = {
      _id: "expense-1",
      amount: 100,
      currency: "USD",
      paidBy: "payer",
      participants: ["payer", "sam", "nima"],
      splitDetails: [
        { user: "sam", share: 33.3333333333, isSettled: true },
        { user: "nima", share: 33.3333333333, isSettled: false },
      ],
    };
    const convertedTrip = convertLegacyTrip(trip);
    const convertedExpense = convertLegacyExpense(expense);
    assert.equal(convertedTrip?.["budget.total"], 600000);
    assert.equal(convertedTrip?.["budget.categories.Food"], 100000);
    assert.equal(convertedTrip?.["budget.currency"], "NPR");
    assert.equal(convertedExpense?.amount, 10000);
    assert.equal(convertedExpense?.currency, "NPR");
    const shares = convertedExpense?.splitDetails as { share: number; isSettled: boolean }[];
    assert.deepEqual(shares.map((split) => split.share), [3333, 3333]);
    assert.equal(convertedExpense?.payerShare, 3334);
    const allocated = (convertedExpense?.payerShare as number) + shares.reduce((sum, split) => sum + split.share, 0);
    assert.equal(allocated, convertedExpense?.amount);
    assert.equal(shares[0]?.isSettled, true);
    assert.equal(convertLegacyTrip({ ...trip, _moneyMinorUnitsVersion: 1 }), null);
    assert.equal(convertLegacyExpense({ ...expense, _moneyMinorUnitsVersion: 1 }), null);
    assert.equal(tripMigrationTotals([trip]).totalBudget, 600000);
    assert.equal(expenseMigrationTotals([expense]).expenseAmounts, 10000);
  });

  it("rejects fractional legacy whole-rupee totals instead of rounding silently", () => {
    assert.throws(() => convertLegacyTrip({ _id: "trip-2", budget: { total: 12.5 } }), /whole-rupee/);
    assert.throws(() => convertLegacyExpense({ _id: "expense-2", amount: 12.5 }), /whole-rupee/);
  });
});

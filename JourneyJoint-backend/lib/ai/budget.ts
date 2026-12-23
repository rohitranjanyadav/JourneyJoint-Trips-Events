// lib/ai/budget.ts
//
// Cost estimate for a proposal (ai-plan §7.2 step 7). Plain arithmetic in code — the model only
// supplies per-activity, per-person estimates (design.md D-039).

import type { BudgetEstimate } from "../../contract/ai.ts";
import type { ActivityType } from "../../contract/itinerary.ts";
import type { BudgetCategories, BudgetCategory, TripCurrency } from "../../contract/trips.ts";

const CATEGORY_BY_TYPE: Record<ActivityType, BudgetCategory> = {
  Flight: "Transport",
  Transport: "Transport",
  Hotel: "Hotel",
  Food: "Food",
  Shopping: "Shopping",
  Sightseeing: "Activities",
  Activity: "Activities",
  Other: "Other",
};

function toMinorUnits(major: number): number {
  const minor = Math.round((major + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new RangeError("Estimated costs must fit in non-negative safe minor units.");
  }
  return minor;
}

export function estimateBudget({
  days,
  partySize,
  currency,
  tripBudget,
}: {
  days: readonly { activities: readonly { estCostPerPerson: number; type: ActivityType }[] }[];
  partySize: number;
  currency: TripCurrency;
  tripBudget: { total?: number | null } | null | undefined;
}): BudgetEstimate {
  if (!Number.isSafeInteger(partySize) || partySize < 1) {
    throw new RangeError("Party size must be a positive safe integer.");
  }

  const byCategory: BudgetCategories = { Food: 0, Transport: 0, Activities: 0, Shopping: 0, Hotel: 0, Other: 0 };
  let perPerson = 0;

  for (const day of days) {
    for (const activity of day.activities) {
      const cost = toMinorUnits(Math.max(0, Number(activity.estCostPerPerson) || 0));
      perPerson += cost;
      byCategory[CATEGORY_BY_TYPE[activity.type] ?? "Other"] += cost * partySize;
    }
  }

  const total = perPerson * partySize;
  const budgetTotal = Number(tripBudget?.total) || 0;
  if (
    !Number.isSafeInteger(perPerson)
    || !Number.isSafeInteger(total)
    || !Number.isSafeInteger(budgetTotal)
    || budgetTotal < 0
    || !Object.values(byCategory).every(Number.isSafeInteger)
  ) {
    throw new RangeError("Estimated totals must fit in safe minor units.");
  }

  return {
    currency,
    partySize,
    perPerson,
    total,
    byCategory,
    tripBudgetTotal: budgetTotal,
    overBudget: budgetTotal > 0 && total > budgetTotal,
    note: "Estimated activity, food and local costs only. Stays and travel to the destination aren't included.",
  };
}

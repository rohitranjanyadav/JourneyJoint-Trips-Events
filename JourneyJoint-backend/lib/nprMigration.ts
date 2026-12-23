export const NPR_MINOR_UNIT_VERSION = 1;
const BUDGET_CATEGORIES = ["Food", "Transport", "Activities", "Hotel", "Shopping", "Other"] as const;
type BudgetTotalKey = "totalBudget" | (typeof BUDGET_CATEGORIES)[number];
type BudgetTotals = Record<BudgetTotalKey, number>;

type LegacyDocument = Record<string, unknown>;

function wholeRupeesToPaisa(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${path} must be a non-negative whole-rupee safe integer before migration.`);
  }
  const paisa = value * 100;
  if (!Number.isSafeInteger(paisa)) throw new Error(`${path} exceeds the safe paisa range.`);
  return paisa;
}

function legacyShareToPaisa(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be a non-negative rupee amount before migration.`);
  }
  const paisa = Math.round((value + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(paisa)) throw new Error(`${path} exceeds the safe paisa range.`);
  return paisa;
}

export function convertLegacyTrip(doc: LegacyDocument): Record<string, unknown> | null {
  if (doc._moneyMinorUnitsVersion === NPR_MINOR_UNIT_VERSION) return null;

  const budget = typeof doc.budget === "object" && doc.budget !== null
    ? doc.budget as LegacyDocument
    : {};
  const categories = typeof budget.categories === "object" && budget.categories !== null
    ? budget.categories as LegacyDocument
    : {};
  const set: Record<string, unknown> = {
    "_moneyMinorUnitsVersion": NPR_MINOR_UNIT_VERSION,
    "budget.currency": "NPR",
  };
  if (budget.total !== undefined) set["budget.total"] = wholeRupeesToPaisa(budget.total, `trip ${String(doc._id)} budget.total`);
  for (const category of ["Food", "Transport", "Activities", "Hotel", "Shopping", "Other"]) {
    const value = categories[category];
    if (value !== undefined) {
      set[`budget.categories.${category}`] = wholeRupeesToPaisa(value, `trip ${String(doc._id)} budget.categories.${category}`);
    }
  }
  return set;
}

function idString(value: unknown): string {
  if (typeof value === "object" && value !== null && "_id" in value) {
    return String((value as { _id: unknown })._id);
  }
  return String(value);
}

export function convertLegacyExpense(doc: LegacyDocument): Record<string, unknown> | null {
  if (doc._moneyMinorUnitsVersion === NPR_MINOR_UNIT_VERSION) return null;

  const amount = wholeRupeesToPaisa(doc.amount, `expense ${String(doc._id)} amount`);
  const oldSplits = Array.isArray(doc.splitDetails) ? doc.splitDetails as LegacyDocument[] : [];
  const payerId = idString(doc.paidBy);
  const hadSplits = oldSplits.length > 0;
  let payerShare = amount;
  let splitDetails: LegacyDocument[] = [];

  if (hadSplits) {
    const convertedSplits = oldSplits.map((split) => {
      const user = idString(split.user);
      if (user === payerId) throw new Error(`Expense ${String(doc._id)} stores the payer as a debtor.`);
      return {
        ...split,
        share: legacyShareToPaisa(split.share, `expense ${String(doc._id)} split share`),
      };
    });
    const participantTotal = convertedSplits.reduce((sum, split) => sum + Number(split.share), 0);
    if (!Number.isSafeInteger(participantTotal) || participantTotal > amount) {
      throw new Error(`Expense ${String(doc._id)} split shares exceed its total.`);
    }
    payerShare = amount - participantTotal;
    splitDetails = convertedSplits;
  }

  const allocatedTotal = payerShare + splitDetails.reduce((sum, split) => sum + Number(split.share), 0);
  if (allocatedTotal !== amount) {
    throw new Error(`Expense ${String(doc._id)} splits do not add up to the expense total.`);
  }

  return {
    amount,
    currency: "NPR",
    payerShare,
    splitDetails,
    _moneyMinorUnitsVersion: NPR_MINOR_UNIT_VERSION,
  };
}

export function tripMigrationTotals(docs: readonly LegacyDocument[]) {
  const totals: BudgetTotals = {
    totalBudget: 0,
    Food: 0,
    Transport: 0,
    Activities: 0,
    Hotel: 0,
    Shopping: 0,
    Other: 0,
  };
  for (const doc of docs) {
    if (doc._moneyMinorUnitsVersion === NPR_MINOR_UNIT_VERSION) continue;
    const budget = typeof doc.budget === "object" && doc.budget !== null ? doc.budget as LegacyDocument : {};
    const categories = typeof budget.categories === "object" && budget.categories !== null
      ? budget.categories as LegacyDocument
      : {};
    if (budget.total !== undefined) totals.totalBudget += wholeRupeesToPaisa(budget.total, `trip ${String(doc._id)} budget.total`);
    for (const category of BUDGET_CATEGORIES) {
      if (categories[category] !== undefined) {
        totals[category] += wholeRupeesToPaisa(categories[category], `trip ${String(doc._id)} budget.categories.${category}`);
      }
    }
  }
  return totals;
}

export function tripLegacyTotals(docs: readonly LegacyDocument[]) {
  const totals: BudgetTotals = {
    totalBudget: 0,
    Food: 0,
    Transport: 0,
    Activities: 0,
    Hotel: 0,
    Shopping: 0,
    Other: 0,
  };
  for (const doc of docs) {
    if (doc._moneyMinorUnitsVersion === NPR_MINOR_UNIT_VERSION) continue;
    const budget = typeof doc.budget === "object" && doc.budget !== null ? doc.budget as LegacyDocument : {};
    const categories = typeof budget.categories === "object" && budget.categories !== null
      ? budget.categories as LegacyDocument
      : {};
    if (budget.total !== undefined) {
      wholeRupeesToPaisa(budget.total, `trip ${String(doc._id)} budget.total`);
      totals.totalBudget += budget.total as number;
    }
    for (const category of BUDGET_CATEGORIES) {
      const value = categories[category];
      if (value !== undefined) {
        wholeRupeesToPaisa(value, `trip ${String(doc._id)} budget.categories.${category}`);
        totals[category] += value as number;
      }
    }
  }
  return totals;
}

export function expenseLegacyTotals(docs: readonly LegacyDocument[]) {
  const totals = { expenseAmounts: 0, participantShares: 0, payerShares: 0, settledSplits: 0 };
  for (const doc of docs) {
    if (doc._moneyMinorUnitsVersion === NPR_MINOR_UNIT_VERSION) continue;
    const amount = doc.amount;
    if (typeof amount !== "number") throw new Error(`Expense ${String(doc._id)} amount is missing.`);
    const splits = Array.isArray(doc.splitDetails) ? doc.splitDetails as LegacyDocument[] : [];
    const splitTotal = splits.reduce((sum, split) => sum + Number(split.share), 0);
    totals.expenseAmounts += amount;
    totals.participantShares += splitTotal;
    totals.payerShares += amount - splitTotal;
    totals.settledSplits += splits.filter((split) => split.isSettled === true).length;
  }
  return totals;
}

export function expenseMigrationTotals(docs: readonly LegacyDocument[]) {
  const totals = { expenseAmounts: 0, participantShares: 0, payerShares: 0, settledSplits: 0 };
  for (const doc of docs) {
    if (doc._moneyMinorUnitsVersion === NPR_MINOR_UNIT_VERSION) continue;
    const converted = convertLegacyExpense(doc);
    if (!converted) continue;
    totals.expenseAmounts += converted.amount as number;
    totals.payerShares += converted.payerShare as number;
    const splitDetails = converted.splitDetails as LegacyDocument[];
    totals.participantShares += splitDetails.reduce((sum, split) => sum + Number(split.share), 0);
    totals.settledSplits += splitDetails.filter((split) => split.isSettled === true).length;
  }
  return totals;
}

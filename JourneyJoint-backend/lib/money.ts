/**
 * Splits a minor-unit amount exactly, assigning any remainder units to the first participants.
 */
export function splitMinorUnits(amount: number, participantIds: readonly string[]): Map<string, number> {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("Amount must be a non-negative safe integer.");
  }
  if (participantIds.length === 0) {
    if (amount === 0) return new Map();
    throw new RangeError("At least one participant is required to split an amount.");
  }

  const uniqueIds = [...new Set(participantIds)];
  if (uniqueIds.length !== participantIds.length) {
    throw new RangeError("Participant IDs must be unique.");
  }

  const baseShare = Math.floor(amount / uniqueIds.length);
  const remainder = amount % uniqueIds.length;
  return new Map(uniqueIds.map((id, index) => [id, baseShare + Number(index < remainder)]));
}

export function estimatePlanItem(
  quantity: number,
  unitPrice: number,
  participantIds: readonly string[],
): { total: number; shares: Map<string, number> } {
  if (!Number.isSafeInteger(quantity) || quantity <= 0
    || !Number.isSafeInteger(unitPrice) || unitPrice <= 0) {
    throw new RangeError("Quantity and unit price must be positive safe integers.");
  }
  const total = quantity * unitPrice;
  if (!Number.isSafeInteger(total)) throw new RangeError("Estimated total is too large.");
  return { total, shares: splitMinorUnits(total, participantIds) };
}

export function groupFundRemaining(totalContributed: number, fundSpent: number): number {
  if (!Number.isSafeInteger(totalContributed) || totalContributed < 0
    || !Number.isSafeInteger(fundSpent) || fundSpent < 0 || fundSpent > totalContributed) {
    throw new RangeError("Fund totals must be non-negative safe integers and spending cannot exceed contributions.");
  }
  return totalContributed - fundSpent;
}

export function allocateFundExpense(amount: number, fundLeft: number): { fundAmount: number; extraAmount: number } {
  if (!Number.isSafeInteger(amount) || amount <= 0
    || !Number.isSafeInteger(fundLeft) || fundLeft < 0) {
    throw new RangeError("Expense and fund balance must be valid positive minor-unit amounts.");
  }
  const fundAmount = Math.min(amount, fundLeft);
  return { fundAmount, extraAmount: amount - fundAmount };
}

export function exactShares(
  amount: number,
  participantIds: readonly string[],
  shares?: readonly { userId: string; amount: number }[],
): Map<string, number> {
  if (!shares) return splitMinorUnits(amount, participantIds);
  const ids = shares.map((share) => share.userId);
  if (new Set(ids).size !== ids.length || ids.length !== participantIds.length
    || ids.some((id) => !participantIds.includes(id))
    || shares.some((share) => !Number.isSafeInteger(share.amount) || share.amount < 0)
    || shares.reduce((sum, share) => sum + share.amount, 0) !== amount) {
    throw new RangeError("Exact shares must include each participant once and add up to the total.");
  }
  return new Map(shares.map(({ userId, amount: share }) => [userId, share]));
}

export function allocateExpense(
  amount: number,
  payerId: string,
  participantIds: readonly string[],
  splitType: "equally" | "selected" | "exact" | "none",
  shares?: readonly { userId: string; amount: number }[],
): { participants: string[]; payerShare: number; shares: Map<string, number> } {
  const selected = [...new Set(participantIds)];
  if (selected.length !== participantIds.length) throw new RangeError("Participant IDs must be unique.");
  if (splitType === "none") return { participants: [payerId], payerShare: amount, shares: new Map() };
  const allocations = shares
    ? exactShares(amount, selected, shares)
    : splitMinorUnits(amount, [...new Set([...selected, payerId])]);
  return {
    participants: [...new Set([...selected, payerId])],
    payerShare: allocations.get(payerId) ?? 0,
    shares: allocations,
  };
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

export interface MoneyMovement {
  from: string;
  to: string;
  amount: number;
}

export function balancesAfterPayments(
  debts: readonly MoneyMovement[],
  payments: readonly MoneyMovement[],
): Map<string, number> {
  const balances = new Map<string, number>();
  const apply = (movement: MoneyMovement, isPayment: boolean) => {
    if (!Number.isSafeInteger(movement.amount) || movement.amount < 0 || movement.from === movement.to) {
      throw new RangeError("Money movements must have distinct members and non-negative integer amounts.");
    }
    const direction = isPayment ? 1 : -1;
    balances.set(movement.from, (balances.get(movement.from) ?? 0) + direction * movement.amount);
    balances.set(movement.to, (balances.get(movement.to) ?? 0) - direction * movement.amount);
  };
  debts.forEach((debt) => apply(debt, false));
  payments.forEach((payment) => apply(payment, true));
  return balances;
}

/** Greedily nets signed balances into a small set of exact transfers. */
export function simplifyBalances(balances: ReadonlyMap<string, number>): Transfer[] {
  const debtors = [...balances].filter(([, value]) => value < 0)
    .map(([id, value]) => ({ id, amount: -value })).sort((a, b) => b.amount - a.amount);
  const creditors = [...balances].filter(([, value]) => value > 0)
    .map(([id, value]) => ({ id, amount: value })).sort((a, b) => b.amount - a.amount);
  const transfers: Transfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    if (!debtor || !creditor) break;
    const amount = Math.min(debtor.amount, creditor.amount);
    if (amount > 0) transfers.push({ from: debtor.id, to: creditor.id, amount });
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount === 0) debtorIndex += 1;
    if (creditor.amount === 0) creditorIndex += 1;
  }
  return transfers;
}

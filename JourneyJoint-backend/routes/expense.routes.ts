// routes/expense.routes.ts

import { expenseRoutes } from "../contract/expenses.ts";
import {
  addExpense,
  addFundContribution,
  createPlanItem,
  deleteExpense,
  deletePlanItem,
  getBudgetDashboard,
  getGroupFundSummary,
  getPlanSummary,
  listRecordedPayments,
  listTripExpenses,
  recordPayment,
  getTripDebts,
  getTripDebtsByTrip,
  settleDebt,
  undoPayment,
  updateExpense,
  updatePlanItem,
  updateTripMoneySettings,
  usePlanAsBudget,
} from "../controllers/expense.controller.ts";
import { contractRouter, register } from "../lib/http.ts";
import { protect } from "../middleware/auth.ts";
import { requireTripMember } from "../middleware/membership.ts";

const router = contractRouter("/expenses");

register(router, expenseRoutes.add, protect, requireTripMember(["owner", "editor"]), addExpense);
register(router, expenseRoutes.update, protect, requireTripMember(["owner", "editor"]), updateExpense);
register(router, expenseRoutes.delete, protect, requireTripMember(["owner", "editor"]), deleteExpense);
register(router, expenseRoutes.recordPayment, protect, requireTripMember(["owner", "editor"]), recordPayment);
register(router, expenseRoutes.undoPayment, protect, requireTripMember(["owner", "editor"]), undoPayment);
register(router, expenseRoutes.payments, protect, requireTripMember(), listRecordedPayments);
register(router, expenseRoutes.list, protect, requireTripMember(), listTripExpenses);

// Both spellings are in use by the web and mobile clients.
register(router, expenseRoutes.debts, protect, requireTripMember(), getTripDebts);
register(router, expenseRoutes.tripDebts, protect, requireTripMember(), getTripDebtsByTrip);

// No tripId in the body — settle resolves the trip from the expense and checks that the caller is
// the person owed (design.md D-012).
register(router, expenseRoutes.settle, protect, settleDebt);

register(router, expenseRoutes.budgetDashboard, protect, requireTripMember(), getBudgetDashboard);
register(router, expenseRoutes.planSummary, protect, requireTripMember(), getPlanSummary);
register(router, expenseRoutes.createPlanItem, protect, requireTripMember(["owner", "editor"]), createPlanItem);
register(router, expenseRoutes.updatePlanItem, protect, requireTripMember(["owner", "editor"]), updatePlanItem);
register(router, expenseRoutes.deletePlanItem, protect, requireTripMember(["owner", "editor"]), deletePlanItem);
register(router, expenseRoutes.usePlanAsBudget, protect, requireTripMember(["owner", "editor"]), usePlanAsBudget);
register(router, expenseRoutes.groupFund, protect, requireTripMember(), getGroupFundSummary);
register(router, expenseRoutes.moneySettings, protect, requireTripMember(["owner"]), updateTripMoneySettings);
register(router, expenseRoutes.addFundContribution, protect, requireTripMember(), addFundContribution);

export default router.router;

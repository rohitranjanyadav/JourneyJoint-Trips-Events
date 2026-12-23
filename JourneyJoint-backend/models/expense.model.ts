// models/expense.model.ts

import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";

import { EXPENSE_CATEGORIES, SPLIT_TYPES } from "../contract/expenses.ts";

const splitMemberSchema = new mongoose.Schema(
  {
    // The debtor: owes `share` to the expense's payer.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    share: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    isSettled: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false },
);

const expenseSchema = new mongoose.Schema(
  {
    trip: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      required: true,
    },
    planItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PlanItem",
      default: undefined,
    },
    fundAmount: { type: Number, default: undefined, min: 0, validate: Number.isSafeInteger },
    extraPayer: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: undefined },
    title: {
      type: String,
      required: true,
    },
    description: String,
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    // Set by the server from the trip currency.
    currency: {
      type: String,
      enum: ["NPR", "INR", "USD"],
      default: "NPR",
    },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      default: "Other",
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    splitType: {
      type: String,
      enum: SPLIT_TYPES,
      default: "none",
    },
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    splitDetails: [splitMemberSchema],
    payerShare: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    expenseDate: {
      type: Date,
      default: Date.now,
    },
    // Idempotency key from the creating client (design.md D-021). A replayed offline write carrying
    // the same key returns the original expense instead of adding a second one.
    clientRef: {
      type: String,
      default: undefined,
    },
  },
  { timestamps: true },
);

expenseSchema.pre("validate", function () {
  const allocated = this.payerShare + this.splitDetails.reduce((total, split) => total + split.share, 0);
  if (!Number.isSafeInteger(allocated) || allocated !== this.amount) {
    this.invalidate("splitDetails", "Payer and participant shares must add up exactly to the expense amount.");
  }
});

expenseSchema.pre("validate", function () {
  if (this.fundAmount === undefined || this.fundAmount === null) return;
  if (this.fundAmount > this.amount) {
    this.invalidate("fundAmount", "The group-fund portion can't exceed the expense amount.");
  }
  if (this.fundAmount === 0 && this.extraPayer != null) {
    this.invalidate("extraPayer", "An extra payer is only needed when the group fund contributes.");
  }
  if (this.fundAmount > 0 && this.fundAmount < this.amount && !this.extraPayer) {
    this.invalidate("extraPayer", "Choose who paid the amount beyond the group fund.");
  }
  if (this.fundAmount === this.amount && this.extraPayer != null) {
    this.invalidate("extraPayer", "No extra payer is needed when the fund covers the full expense.");
  }
});

// Unique per trip, and only for documents that actually carry a key — a plain `sparse` compound
// index would still index every expense that has a `trip`, which is all of them.
expenseSchema.index(
  { trip: 1, clientRef: 1 },
  { unique: true, partialFilterExpression: { clientRef: { $type: "string" } } },
);
expenseSchema.index(
  { trip: 1, planItemId: 1 },
  { unique: true, partialFilterExpression: { planItemId: { $type: "objectId" } } },
);

export type ExpenseFields = InferSchemaType<typeof expenseSchema>;
export type ExpenseDocument = HydratedDocument<ExpenseFields>;

const Expense = mongoose.model("Expense", expenseSchema);
export default Expense;

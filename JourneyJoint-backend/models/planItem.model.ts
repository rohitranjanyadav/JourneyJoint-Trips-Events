import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";

import { EXPENSE_CATEGORIES } from "../contract/expenses.ts";

const planItemSchema = new mongoose.Schema(
  {
    trip: { type: mongoose.Schema.Types.ObjectId, ref: "Trip", required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    unitPrice: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    sharedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

planItemSchema.index({ trip: 1, createdAt: 1 });

export type PlanItemFields = InferSchemaType<typeof planItemSchema>;
export type PlanItemDocument = HydratedDocument<PlanItemFields>;

const PlanItem = mongoose.model("PlanItem", planItemSchema);
export default PlanItem;

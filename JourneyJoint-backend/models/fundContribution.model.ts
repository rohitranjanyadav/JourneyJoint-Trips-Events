import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";

const fundContributionSchema = new mongoose.Schema(
  {
    trip: { type: mongoose.Schema.Types.ObjectId, ref: "Trip", required: true, index: true },
    member: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    clientRef: { type: String, default: undefined },
  },
  { timestamps: true },
);

fundContributionSchema.index(
  { trip: 1, clientRef: 1 },
  { unique: true, partialFilterExpression: { clientRef: { $type: "string" } } },
);
fundContributionSchema.index({ trip: 1, member: 1, createdAt: -1 });

export type FundContributionFields = InferSchemaType<typeof fundContributionSchema>;
export type FundContributionDocument = HydratedDocument<FundContributionFields>;

const FundContribution = mongoose.model("FundContribution", fundContributionSchema);
export default FundContribution;

import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";

const recordedPaymentSchema = new mongoose.Schema(
  {
    trip: { type: mongoose.Schema.Types.ObjectId, ref: "Trip", required: true, index: true },
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    date: { type: Date, required: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export type RecordedPaymentFields = InferSchemaType<typeof recordedPaymentSchema>;
export type RecordedPaymentDocument = HydratedDocument<RecordedPaymentFields>;

const RecordedPayment = mongoose.model("RecordedPayment", recordedPaymentSchema);
export default RecordedPayment;

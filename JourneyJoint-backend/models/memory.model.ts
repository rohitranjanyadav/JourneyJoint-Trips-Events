import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";

const memorySchema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: "Trip", required: true, index: true },
    kind: { type: String, enum: ["photo", "albumLink"], required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, trim: true },
    url: { type: String },
    originalName: { type: String },
    public_id: { type: String },
    originalUrl: { type: String },
    thumbnailUrl: { type: String },
    format: { type: String },
    size: { type: Number, min: 0 },
  },
  { timestamps: true },
);

memorySchema.index({ tripId: 1, kind: 1, createdAt: -1 });

export type MemoryFields = InferSchemaType<typeof memorySchema>;
export type MemoryDocument = HydratedDocument<MemoryFields>;

const Memory = mongoose.model("Memory", memorySchema);
export default Memory;

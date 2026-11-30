const mongoose = require("mongoose");

const { Schema } = mongoose;

const ingredientSchema = new Schema({
  name: { type: String, required: true },
  recipe: { type: String, default: "" },
  target: { type: String, default: "" },
  actuals: { type: [String], default: [] },
  totalActual: { type: String, default: "" },
  totalTarget: { type: String, default: "" }
}, { _id: false, strict: "throw" });

const correctionSchema = new Schema({
  name: { type: String, required: true },
  readings: { type: [String], default: [] }
}, { _id: false, strict: "throw" });

const batchDataSchema = new Schema({
  header: {
    batchDate: { type: String, maxlength: 10, default: "" },
    batchStartTime: { type: String, maxlength: 8, default: "" },
    batchEndTime: { type: String, maxlength: 8, default: "" },
    plantSerialNo: { type: String, maxlength: 40, default: "" },
    batcherName: { type: String, maxlength: 100, default: "" },
    recipeCode: { type: String, maxlength: 80, default: "" },
    recipeName: { type: String, maxlength: 120, default: "" },
    returnedQty: { type: String, maxlength: 16, default: "" },
    batchSize: { type: String, maxlength: 16, default: "" }
  },
  ingredients: { type: [ingredientSchema], required: true },
  corrections: { type: [correctionSchema], required: true }
}, { _id: false, strict: "throw" });

const batchSchema = new Schema({
  challanId: { type: Schema.Types.ObjectId, ref: "Challan", required: true },
  data: { type: batchDataSchema, required: true }
}, { timestamps: true, optimisticConcurrency: true });

batchSchema.index({ challanId: 1 }, { unique: true });

module.exports = mongoose.model("Batch", batchSchema);

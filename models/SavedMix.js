"use strict";

const mongoose = require("mongoose");

const { Schema } = mongoose;

const savedMixMaterialSchema = new Schema({
  name: { type: String, required: true, maxlength: 20 },
  value: { type: String, default: "", maxlength: 16 }
}, { _id: false });

const savedMixSchema = new Schema({
  party: { type: String, required: true, trim: true, maxlength: 120 },
  address: { type: String, required: true, trim: true, maxlength: 200 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  time: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  mixName: { type: String, required: true, trim: true, maxlength: 120 },
  standardBatchSize: { type: String, required: true, default: "1.000", maxlength: 12 },
  normalizedName: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
  materials: { type: [savedMixMaterialSchema], required: true }
}, { timestamps: true });

savedMixSchema.index({ normalizedName: 1, date: -1 });

module.exports = mongoose.model("SavedMix", savedMixSchema);

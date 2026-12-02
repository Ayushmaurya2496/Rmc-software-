"use strict";

const mongoose = require("mongoose");

const { Schema } = mongoose;

const savedOptionSchema = new Schema({
  type: { type: String, enum: ["grade", "mix", "vehicle"], required: true },
  value: { type: String, required: true, maxlength: 120 },
  normalizedValue: { type: String, required: true, maxlength: 120 },
  pouringType: { type: String, default: "", maxlength: 80 },
  driver: { type: String, default: "", maxlength: 100 }
}, { timestamps: true });

savedOptionSchema.index({ type: 1, normalizedValue: 1 }, { unique: true });

module.exports = mongoose.model("SavedOption", savedOptionSchema);

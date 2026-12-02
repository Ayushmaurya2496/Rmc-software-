"use strict";

const mongoose = require("mongoose");

const { Schema } = mongoose;

const gradeSchema = new Schema({
  value: { type: String, required: true, trim: true, maxlength: 120 },
  normalizedValue: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
  pouringType: { type: String, default: "", trim: true, maxlength: 80 },
  normalizedPouringType: { type: String, default: "", trim: true, lowercase: true, maxlength: 80 }
}, { timestamps: true });

gradeSchema.index({ normalizedValue: 1, normalizedPouringType: 1 }, { unique: true });

module.exports = mongoose.model("Grade", gradeSchema);

"use strict";

const mongoose = require("mongoose");

const { Schema } = mongoose;

const vehicleDriverSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  normalizedName: { type: String, required: true, trim: true, lowercase: true, maxlength: 100 }
}, { _id: false });

const vehicleSchema = new Schema({
  value: { type: String, required: true, trim: true, maxlength: 40 },
  normalizedValue: { type: String, required: true, trim: true, lowercase: true, maxlength: 40 },
  defaultDriver: { type: String, default: "", trim: true, maxlength: 100 },
  drivers: { type: [vehicleDriverSchema], default: [] }
}, { timestamps: true });

vehicleSchema.index({ normalizedValue: 1 }, { unique: true });

module.exports = mongoose.model("Vehicle", vehicleSchema);

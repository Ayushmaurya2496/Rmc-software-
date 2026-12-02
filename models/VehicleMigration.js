"use strict";

const mongoose = require("mongoose");

const { Schema } = mongoose;

const vehicleMigrationSchema = new Schema({
  key: { type: String, required: true, unique: true },
  completedAt: { type: Date, required: true }
}, { versionKey: false });

module.exports = mongoose.model("VehicleMigration", vehicleMigrationSchema);

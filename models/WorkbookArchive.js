const mongoose = require("mongoose");

const workbookArchiveSchema = new mongoose.Schema({
  sheetKey: { type: String, required: true, unique: true },
  label: { type: String, required: true },
  columns: { type: [String], required: true },
  rows: { type: [mongoose.Schema.Types.Mixed], default: [] },
  cellColors: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  cellComments: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }
}, { timestamps: true });

module.exports = mongoose.model("WorkbookArchive", workbookArchiveSchema);

const mongoose = require("mongoose");

const { Schema } = mongoose;

const challanDataSchema = new Schema({
  customer: { type: String, required: true, maxlength: 120 },
  orderRef: { type: String, maxlength: 80, default: "" },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  site: { type: String, required: true, maxlength: 120 },
  challanNo: { type: String, required: true, maxlength: 40 },
  batchNo: { type: String, maxlength: 40, default: "" },
  work: { type: String, maxlength: 160, default: "" },
  methodOfPouring: { type: String, maxlength: 80, default: "" },
  bhai: { type: String, maxlength: 120, default: "" },
  actualGrade: { type: String, maxlength: 100, default: "" },
  grade: { type: String, required: true, maxlength: 100 },
  vehicle: { type: String, required: true, maxlength: 40 },
  slumpPlant: { type: String, maxlength: 40, default: "" },
  driver: { type: String, maxlength: 100, default: "" },
  slumpSite: { type: String, maxlength: 40, default: "" },
  loadingTime: { type: String, maxlength: 5, default: "" },
  cement: { type: String, maxlength: 100, default: "" },
  plantExit: { type: String, maxlength: 5, default: "" },
  minCement: { type: String, maxlength: 40, default: "" },
  siteArrival: { type: String, maxlength: 5, default: "" },
  maxAgg: { type: String, maxlength: 40, default: "" },
  siteExit: { type: String, maxlength: 5, default: "" },
  wcRatio: { type: String, maxlength: 40, default: "" },
  plantReturn: { type: String, maxlength: 5, default: "" },
  temperature: { type: String, maxlength: 40, default: "" },
  pourTime: { type: String, maxlength: 5, default: "" },
  settingTime: { type: String, maxlength: 80, default: "" },
  orderedQty: { type: Number, required: true, min: 0.01 },
  batchQty: { type: Number, required: true, min: 0.01 },
  actualQty: { type: Number, min: 0, default: null },
  cumulativeQty: { type: Number, required: true, min: 0, default: 0 },
  admixtureType: { type: String, maxlength: 80, default: "" },
  admixtureName: { type: String, maxlength: 100, default: "" },
  buyerAddition: { type: String, maxlength: 100, default: "" },
  supplierAddition: { type: String, maxlength: 100, default: "" },
  pourLocation: { type: String, maxlength: 120, default: "" },
  remarks: { type: String, maxlength: 1000, default: "" }
}, { _id: false, strict: "throw" });

const companySnapshotSchema = new Schema({
  name: { type: String, required: true },
  officeLine1: { type: String, required: true },
  officeLine2: { type: String, required: true },
  plantLine1: { type: String, required: true },
  plantLine2: { type: String, required: true },
  plantLine3: { type: String, required: true },
  logo: { type: String, required: true }
}, { _id: false });

const challanSchema = new Schema({
  data: { type: challanDataSchema, required: true },
  status: { type: String, enum: ["Draft", "Issued"], default: "Draft", required: true },
  issuedAt: { type: Date, default: null },
  issuedSnapshot: {
    data: { type: challanDataSchema },
    company: { type: companySnapshotSchema },
    issuedAt: { type: Date },
    override: {
      approvedBy: { type: String, maxlength: 120 },
      reason: { type: String, maxlength: 500 }
    }
  }
}, { timestamps: true, optimisticConcurrency: true });

challanSchema.index({ "data.challanNo": 1 }, { unique: true });
challanSchema.index({ "data.orderRef": 1, status: 1 });
challanSchema.index({ status: 1, "data.date": 1 });
challanSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Challan", challanSchema);

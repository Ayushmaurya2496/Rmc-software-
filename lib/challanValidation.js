const FIELD_LIMITS = Object.freeze({
  customer: 120,
  orderRef: 80,
  date: 10,
  site: 120,
  challanNo: 40,
  batchNo: 40,
  work: 160,
  methodOfPouring: 80,
  bhai: 120,
  actualGrade: 100,
  grade: 100,
  vehicle: 40,
  slumpPlant: 40,
  driver: 100,
  slumpSite: 40,
  loadingTime: 5,
  cement: 100,
  plantExit: 5,
  minCement: 40,
  siteArrival: 5,
  maxAgg: 40,
  siteExit: 5,
  wcRatio: 40,
  plantReturn: 5,
  temperature: 40,
  pourTime: 5,
  settingTime: 80,
  admixtureType: 80,
  admixtureName: 100,
  buyerAddition: 100,
  supplierAddition: 100,
  pourLocation: 120,
  remarks: 1000
});

const REQUIRED_FIELDS = [
  "customer",
  "date",
  "site",
  "challanNo",
  "grade",
  "vehicle",
  "driver",
  "plantExit"
];

const TIME_FIELDS = ["loadingTime", "plantExit", "siteArrival", "siteExit", "plantReturn", "pourTime"];

function validationError(message, fields) {
  const error = new Error(message);
  error.statusCode = 400;
  error.fields = fields;
  return error;
}

function parseQuantity(value, field, errors) {
  const input = typeof value === "number" ? String(value) : value;
  if (typeof input !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(input.trim())) {
    errors[field] = "Enter a non-negative quantity with up to 2 decimal places.";
    return null;
  }

  const quantity = Number(input);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    errors[field] = "Quantity must be greater than zero.";
    return null;
  }
  return Math.round(quantity * 100) / 100;
}

function parseOptionalQuantity(value, field, errors) {
  if (value === undefined || value === null || value === "") return null;
  const input = typeof value === "number" ? String(value) : value;
  if (typeof input !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(input.trim())) {
    errors[field] = "Enter a non-negative quantity with up to 2 decimal places.";
    return null;
  }

  const quantity = Number(input);
  if (!Number.isFinite(quantity)) {
    errors[field] = "Enter a valid quantity.";
    return null;
  }
  return Math.round(quantity * 100) / 100;
}

function parseChallanPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw validationError("A challan object is required.", {});
  }

  const data = {};
  const errors = {};

  Object.keys(FIELD_LIMITS).forEach((field) => {
    const rawValue = payload[field] === undefined || payload[field] === null ? "" : payload[field];
    if (typeof rawValue !== "string") {
      errors[field] = "Enter text for this field.";
      return;
    }

    const value = rawValue.trim();
    if (value.length > FIELD_LIMITS[field]) {
      errors[field] = `Must be ${FIELD_LIMITS[field]} characters or fewer.`;
      return;
    }
    data[field] = value;
  });

  REQUIRED_FIELDS.forEach((field) => {
    if (!data[field]) errors[field] = "This field is required.";
  });

  if (data.date) {
    const dateValue = new Date(`${data.date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
        Number.isNaN(dateValue.getTime()) ||
        dateValue.toISOString().slice(0, 10) !== data.date) {
      errors.date = "Enter a valid date.";
    }
  }

  TIME_FIELDS.forEach((field) => {
    if (data[field] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data[field])) {
      errors[field] = "Enter a valid time.";
    }
  });

  data.orderedQty = parseQuantity(payload.orderedQty, "orderedQty", errors);
  data.batchQty = parseQuantity(payload.batchQty, "batchQty", errors);
  data.actualQty = parseOptionalQuantity(payload.actualQty, "actualQty", errors);
  data.cumulativeQty = 0;

  if (Object.keys(errors).length) {
    throw validationError("Please correct the highlighted challan fields.", errors);
  }

  return data;
}

module.exports = { parseChallanPayload };

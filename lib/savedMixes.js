"use strict";

const { INGREDIENTS } = require("./batchValidation");

const MATERIAL_VALUE_PATTERN = /^\d{1,8}(?:\.\d{1,3})?$/;
const BATCH_SIZE_PATTERN = /^\d{1,8}(?:\.\d{1,3})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function isValidDate(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseSavedMix(payload) {
  const errors = {};
  const input = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  const party = typeof input.party === "string" ? input.party.trim() : "";
  const address = typeof input.address === "string" ? input.address.trim() : "";
  const date = typeof input.date === "string" ? input.date.trim() : "";
  const time = typeof input.time === "string" ? input.time.trim() : "";
  const mixName = typeof input.mixName === "string" ? input.mixName.trim() : "";
  const standardBatchSize = input.standardBatchSize === undefined
    ? "1.000"
    : String(input.standardBatchSize).trim();
  const sourceMaterials = input.materials && typeof input.materials === "object" && !Array.isArray(input.materials)
    ? input.materials
    : {};

  if (!party) errors.party = "Party is required.";
  else if (party.length > 120) errors.party = "Party must be 120 characters or fewer.";
  if (!address) errors.address = "Address is required.";
  else if (address.length > 200) errors.address = "Address must be 200 characters or fewer.";
  if (!isValidDate(date)) errors.date = "Enter a valid date.";
  if (!TIME_PATTERN.test(time)) errors.time = "Enter a valid time.";
  if (!mixName) errors.mixName = "Mix name is required.";
  else if (mixName.length > 120) errors.mixName = "Mix name must be 120 characters or fewer.";
  if (!BATCH_SIZE_PATTERN.test(standardBatchSize) || Number(standardBatchSize) <= 0) {
    errors.standardBatchSize = "Enter a positive batch size with up to 3 decimal places.";
  }

  const allowedMaterials = new Set(INGREDIENTS);
  Object.keys(sourceMaterials).forEach(function (name) {
    if (!allowedMaterials.has(name)) errors["materials." + name] = "Unknown material.";
  });

  const materials = INGREDIENTS.map(function (name) {
    const rawValue = sourceMaterials[name];
    const value = rawValue === undefined || rawValue === null ? "" : String(rawValue).trim();
    if (value && !MATERIAL_VALUE_PATTERN.test(value)) {
      errors["materials." + name] = "Enter a non-negative number with up to 3 decimal places.";
    }
    return { name: name, value: value };
  });

  if (!materials.some(function (material) { return material.value !== ""; })) {
    errors.materials = "Enter at least one material quantity.";
  }

  if (Object.keys(errors).length) return { ok: false, errors: errors };

  return {
    ok: true,
    data: {
      party: party,
      address: address,
      date: date,
      time: time,
      mixName: mixName,
      standardBatchSize: standardBatchSize,
      normalizedName: mixName.toLocaleLowerCase("en-US"),
      materials: materials
    }
  };
}

module.exports = {
  parseSavedMix
};

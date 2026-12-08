"use strict";

const INGREDIENTS = [
  "R/SAND", "C/SAND", "10MM", "20MM", "Agg5", "Agg6", "Cem1", "CGBS",
  "Cem3", "Cem4", "Flyash", "Water", "Ice", "Slurr", "Silica",
  "Admix1.1", "Admix1.2", "Admix2.1", "Admix2.2"
];

const CORRECTIONS = [
  "G1MoI", "G2MoI", "G3MoI", "G4MoI", "G5MoI", "G6MoI",
  "C1CoI", "C2CoI", "C3CoI", "C4CoI", "C5CoI", "W1.Co",
  "W2.Co", "Si.Co", "Adm11.Co", "Adm12.Co", "Adm21.Co", "Adm22.Co"
];

const ACTUAL_ROW_COUNT = 12;
const CORRECTION_ROW_COUNT = 4;

function readText(value, field, errors, maxLength) {
  if (value !== undefined && value !== null && typeof value !== "string") {
    errors[field] = "Enter text for this field.";
    return "";
  }
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > maxLength) errors[field] = `Must be ${maxLength} characters or fewer.`;
  return text;
}

function readReading(value, field, errors, allowNegative, decimalPlaces = 3) {
  if (value !== undefined && value !== null && typeof value !== "string" && typeof value !== "number") {
    errors[field] = "Enter a valid reading.";
    return "";
  }
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  const pattern = new RegExp(
    `^${allowNegative ? "-?" : ""}\\d{1,8}(?:\\.\\d{1,${decimalPlaces}})?$`
  );
  if (text && !pattern.test(text)) {
    errors[field] = `Enter a valid reading with up to ${decimalPlaces} decimal places.`;
  }
  return text;
}

function parseBatchPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const error = new Error("Batch data is required.");
    error.statusCode = 400;
    throw error;
  }

  const errors = {};
  const sourceHeader = payload.header && typeof payload.header === "object" && !Array.isArray(payload.header)
    ? payload.header
    : {};
  if (!payload.header || typeof payload.header !== "object" || Array.isArray(payload.header)) {
    errors.header = "Batch report details are required.";
  }
  const header = {
    batchDate: readText(sourceHeader.batchDate, "batchDate", errors, 10),
    batchStartTime: readText(sourceHeader.batchStartTime, "batchStartTime", errors, 8),
    batchEndTime: readText(sourceHeader.batchEndTime, "batchEndTime", errors, 8),
    plantSerialNo: readText(sourceHeader.plantSerialNo, "plantSerialNo", errors, 40),
    batcherName: readText(sourceHeader.batcherName, "batcherName", errors, 100),
    recipeCode: readText(sourceHeader.recipeCode, "recipeCode", errors, 80),
    recipeName: readText(sourceHeader.recipeName, "recipeName", errors, 120),
    returnedQty: readReading(sourceHeader.returnedQty, "returnedQty", errors, false),
    batchSize: readReading(sourceHeader.batchSize, "batchSize", errors, false, 4)
  };

  if (header.batchDate && !/^\d{4}-\d{2}-\d{2}$/.test(header.batchDate)) {
    errors.batchDate = "Enter a valid batch date.";
  } else if (header.batchDate) {
    const [year, month, day] = header.batchDate.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      errors.batchDate = "Enter a valid batch date.";
    }
  }
  if (!header.batchDate) errors.batchDate = "Batch date is required.";
  if (!header.recipeName) errors.recipeName = "Recipe name is required.";
  if (!header.batchSize) errors.batchSize = "Batch size is required.";
  else if (Number(header.batchSize) <= 0) errors.batchSize = "Batch size must be greater than zero.";
  ["batchStartTime", "batchEndTime"].forEach((field) => {
    if (header[field]) {
      const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(header[field]);
      if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3] || 0) > 59) {
        errors[field] = "Enter a valid time.";
      }
    }
  });

  const sourceIngredients = Array.isArray(payload.ingredients) ? payload.ingredients : [];
  if (sourceIngredients.length !== INGREDIENTS.length) {
    errors.ingredients = "The ingredient table is incomplete.";
  }
  const ingredients = INGREDIENTS.map((name, index) => {
    const source = sourceIngredients[index] && typeof sourceIngredients[index] === "object"
      ? sourceIngredients[index]
      : {};
    if (source.name !== undefined && source.name !== name) {
      errors[`ingredients.${index}.name`] = "Ingredient columns do not match the batch report.";
    }
    const actuals = Array.isArray(source.actuals) ? source.actuals : [];
    if (actuals.length !== ACTUAL_ROW_COUNT) {
      errors[`ingredients.${index}.actuals`] = "Enter all batch reading rows.";
    }
    const recipe = readReading(source.recipe, `ingredients.${index}.recipe`, errors, false);
    if (!recipe) errors[`ingredients.${index}.recipe`] = "Recipe per m³ is required; enter 0 for unused materials.";
    return {
      name,
      recipe,
      target: readReading(source.target, `ingredients.${index}.target`, errors, false),
      actuals: Array.from({ length: ACTUAL_ROW_COUNT }, (_, rowIndex) =>
        readReading(actuals[rowIndex], `ingredients.${index}.actuals.${rowIndex}`, errors, false)
      ),
      totalActual: readReading(source.totalActual, `ingredients.${index}.totalActual`, errors, false),
      totalTarget: readReading(source.totalTarget, `ingredients.${index}.totalTarget`, errors, false)
    };
  });

  const sourceCorrections = Array.isArray(payload.corrections) ? payload.corrections : [];
  if (sourceCorrections.length !== CORRECTIONS.length) {
    errors.corrections = "The correction table is incomplete.";
  }
  const corrections = CORRECTIONS.map((name, index) => {
    const source = sourceCorrections[index] && typeof sourceCorrections[index] === "object"
      ? sourceCorrections[index]
      : {};
    if (source.name !== undefined && source.name !== name) {
      errors[`corrections.${index}.name`] = "Correction columns do not match the batch report.";
    }
    const readings = Array.isArray(source.readings) ? source.readings : [];
    if (readings.length !== CORRECTION_ROW_COUNT) {
      errors[`corrections.${index}.readings`] = "Enter all correction reading rows.";
    }
    return {
      name,
      readings: Array.from({ length: CORRECTION_ROW_COUNT }, (_, rowIndex) => {
        const reading = readReading(
          readings[rowIndex],
          `corrections.${index}.readings.${rowIndex}`,
          errors,
          true
        );
        return reading || "0.0";
      })
    };
  });

  if (Object.keys(errors).length) {
    const error = new Error("The batch data is invalid.");
    error.statusCode = 400;
    error.fields = errors;
    throw error;
  }

  return { header, ingredients, corrections };
}

module.exports = {
  ACTUAL_ROW_COUNT,
  CORRECTIONS,
  CORRECTION_ROW_COUNT,
  INGREDIENTS,
  parseBatchPayload
};

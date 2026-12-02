"use strict";

const SAVED_OPTION_TYPES = Object.freeze(["grade", "mix", "vehicle"]);
const savedOptionTypeSet = new Set(SAVED_OPTION_TYPES);

function isSavedOptionType(value) {
  return typeof value === "string" && savedOptionTypeSet.has(value);
}

function parseSavedOptionPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const error = new Error("Saved option data is required.");
    error.statusCode = 400;
    throw error;
  }

  if (!isSavedOptionType(payload.type)) {
    const error = new Error("Choose Grade, Mix, or Vehicle.");
    error.statusCode = 400;
    throw error;
  }

  const maximumValueLength = payload.type === "vehicle" ? 40 : 120;
  if (typeof payload.value !== "string" || !payload.value.trim() ||
    payload.value.trim().length > maximumValueLength) {
    const error = new Error(payload.type === "vehicle"
      ? "Vehicle number must be 40 characters or fewer."
      : "Enter a value up to 120 characters.");
    error.statusCode = 400;
    throw error;
  }

  if (payload.type === "vehicle" && payload.driver !== undefined &&
    payload.driver !== null && typeof payload.driver !== "string") {
    const error = new Error("Enter a valid driver name.");
    error.statusCode = 400;
    throw error;
  }

  if (payload.pouringType !== undefined && payload.pouringType !== null &&
    typeof payload.pouringType !== "string") {
    const error = new Error("Enter a valid pouring type.");
    error.statusCode = 400;
    throw error;
  }

  const value = payload.value.trim();
  const driver = payload.type === "vehicle" && typeof payload.driver === "string"
    ? payload.driver.trim()
    : "";
  const enteredPouringType = typeof payload.pouringType === "string" ? payload.pouringType.trim() : "";
  const pouringType = payload.type === "grade" && enteredPouringType.toLowerCase() === "none"
    ? ""
    : enteredPouringType;
  if (driver.length > 100) {
    const error = new Error("Driver name must be 100 characters or fewer.");
    error.statusCode = 400;
    throw error;
  }
  if (pouringType.length > 80) {
    const error = new Error("Pouring type must be 80 characters or fewer.");
    error.statusCode = 400;
    throw error;
  }

  return {
    type: payload.type,
    value,
    normalizedValue: value.toLowerCase(),
    pouringType,
    driver
  };
}

function mergeSavedOptions(...groups) {
  const optionsByValue = new Map();
  groups.flat().forEach((option) => {
    const value = typeof option.value === "string" ? option.value.trim() : "";
    if (!value) return;
    const normalizedValue = value.toLowerCase();
    const pouringType = typeof option.pouringType === "string" ? option.pouringType.trim() : "";
    const driver = typeof option.driver === "string" ? option.driver.trim() : "";
    const key = `${normalizedValue}\u0000${pouringType.toLowerCase()}`;
    const existing = optionsByValue.get(key);
    if (!existing) {
      optionsByValue.set(key, { value, pouringType, driver });
    } else if (!existing.driver && driver) {
      existing.driver = driver;
    }
  });
  return Array.from(optionsByValue.values()).sort((left, right) =>
    left.value.localeCompare(right.value, undefined, { sensitivity: "base" }) ||
    left.pouringType.localeCompare(right.pouringType, undefined, { sensitivity: "base" })
  );
}

module.exports = {
  SAVED_OPTION_TYPES,
  isSavedOptionType,
  mergeSavedOptions,
  parseSavedOptionPayload
};

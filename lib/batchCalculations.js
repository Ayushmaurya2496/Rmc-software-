"use strict";

const { INGREDIENTS } = require("./batchValidation");

const MAX_RECIPE_VALUE = 99999999.999;

function readNonNegativeReading(value, field, errors, required, decimalPlaces = 3) {
  if (value === undefined || value === null) {
    if (required) errors[field] = "Enter a value.";
    return null;
  }
  if (typeof value !== "string" && typeof value !== "number") {
    errors[field] = "Enter a valid non-negative number.";
    return null;
  }

  const text = String(value).trim();
  if (!text) {
    if (required) errors[field] = "Enter a value.";
    return null;
  }
  const pattern = new RegExp(`^\\d{1,8}(?:\\.\\d{1,${decimalPlaces}})?$`);
  if (!pattern.test(text)) {
    errors[field] = `Enter a non-negative number with up to ${decimalPlaces} decimal places.`;
    return null;
  }

  const number = Number(text);
  if (!Number.isFinite(number)) {
    errors[field] = "Enter a valid non-negative number.";
    return null;
  }
  return number;
}

function formatRecipeValue(value) {
  const rounded = value.toFixed(3);
  return rounded.replace(/(?:\.0+|(\.\d+?)0+)$/, "$1");
}

function calculateRecipeFromTargets(payload) {
  const input = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  const errors = {};
  const batchSize = readNonNegativeReading(input.batchSize, "batchSize", errors, true, 4);
  if (batchSize !== null && batchSize <= 0) {
    errors.batchSize = "Batch size must be greater than zero.";
  }

  if (!Array.isArray(input.targets) || input.targets.length !== INGREDIENTS.length) {
    errors.targets = "The target table is incomplete.";
  }

  const targets = INGREDIENTS.map((name, index) => {
    const target = Array.isArray(input.targets) && input.targets[index] &&
      typeof input.targets[index] === "object" && !Array.isArray(input.targets[index])
      ? input.targets[index]
      : {};
    if (target.name !== name) errors[`targets.${index}.name`] = "Target columns do not match the batch report.";
    return {
      name,
      value: readNonNegativeReading(target.value, `targets.${index}.value`, errors, false)
    };
  });

  if (!targets.some((target) => target.value !== null)) {
    errors.targets = "Enter at least one target weight.";
  } else if (!targets.some((target) => target.value > 0)) {
    errors.targets = "Enter at least one positive target weight.";
  }

  if (batchSize !== null && batchSize > 0) {
    targets.forEach((target, index) => {
      if (target.value === null) return;
      const recipe = target.value / batchSize;
      if (!Number.isFinite(recipe) || recipe > MAX_RECIPE_VALUE) {
        errors[`targets.${index}.value`] = "The generated recipe value is too large.";
      } else if (recipe > 0 && Number(formatRecipeValue(recipe)) === 0) {
        errors[`targets.${index}.value`] = "The generated recipe is below the supported 0.001 precision.";
      }
    });
  }

  if (Object.keys(errors).length) {
    const error = new Error("Target-to-recipe calculation input is invalid.");
    error.statusCode = 400;
    error.fields = errors;
    throw error;
  }

  return {
    recipes: targets.map((target) => ({
      name: target.name,
      value: target.value === null ? "" : formatRecipeValue(target.value / batchSize)
    }))
  };
}

function calculateTargetsFromRecipes(payload) {
  const input = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  const errors = {};
  const batchSize = readNonNegativeReading(input.batchSize, "batchSize", errors, true, 4);
  if (batchSize !== null && batchSize <= 0) {
    errors.batchSize = "Batch size must be greater than zero.";
  }

  if (!Array.isArray(input.recipes) || input.recipes.length !== INGREDIENTS.length) {
    errors.recipes = "The recipe table is incomplete.";
  }

  const recipes = INGREDIENTS.map((name, index) => {
    const recipe = Array.isArray(input.recipes) && input.recipes[index] &&
      typeof input.recipes[index] === "object" && !Array.isArray(input.recipes[index])
      ? input.recipes[index]
      : {};
    if (recipe.name !== name) errors[`recipes.${index}.name`] = "Recipe columns do not match the batch report.";
    return {
      name,
      value: readNonNegativeReading(recipe.value, `recipes.${index}.value`, errors, true)
    };
  });

  if (!recipes.some((recipe) => recipe.value > 0)) {
    errors.recipes = "Enter at least one positive Recipe value.";
  }

  if (batchSize !== null && batchSize > 0) {
    recipes.forEach((recipe, index) => {
      if (recipe.value === null) return;
      const target = recipe.value * batchSize;
      if (!Number.isFinite(target) || target > MAX_RECIPE_VALUE) {
        errors[`recipes.${index}.value`] = "The generated target value is too large.";
      } else if (target > 0 && Number(formatRecipeValue(target)) === 0) {
        errors[`recipes.${index}.value`] = "The generated target is below the supported 0.001 precision.";
      }
    });
  }

  if (Object.keys(errors).length) {
    const error = new Error("Recipe-to-target calculation input is invalid.");
    error.statusCode = 400;
    error.fields = errors;
    throw error;
  }

  return {
    targets: recipes.map((recipe) => ({
      name: recipe.name,
      value: formatRecipeValue(recipe.value * batchSize)
    }))
  };
}

module.exports = { calculateRecipeFromTargets, calculateTargetsFromRecipes };

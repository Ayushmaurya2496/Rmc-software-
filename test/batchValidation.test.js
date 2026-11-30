const assert = require("node:assert/strict");
const test = require("node:test");

const {
  ACTUAL_ROW_COUNT,
  CORRECTIONS,
  CORRECTION_ROW_COUNT,
  INGREDIENTS,
  parseBatchPayload
} = require("../lib/batchValidation");

function validPayload(overrides) {
  return Object.assign({
    header: {
      batchDate: "2026-11-28",
      batchStartTime: "10:30:00",
      batchEndTime: "10:35:00",
      plantSerialNo: "M1.25",
      batcherName: "Operator",
      recipeCode: "RMC-M50",
      recipeName: "RMC M-50 (PUMP)",
      returnedQty: "0.00",
      batchSize: "1.25"
    },
    ingredients: INGREDIENTS.map((name) => ({
      name,
      recipe: "10.0",
      target: "10.5",
      actuals: Array(ACTUAL_ROW_COUNT).fill("10.2"),
      totalActual: "61.2",
      totalTarget: "63.0"
    })),
    corrections: CORRECTIONS.map((name) => ({
      name,
      readings: Array(CORRECTION_ROW_COUNT).fill("0.0")
    }))
  }, overrides || {});
}

test("parses fixed batch ingredients and correction readings", () => {
  const parsed = parseBatchPayload(validPayload());
  assert.equal(parsed.header.recipeName, "RMC M-50 (PUMP)");
  assert.equal(parsed.ingredients.length, 19);
  assert.equal(parsed.ingredients[0].actuals.length, ACTUAL_ROW_COUNT);
  assert.equal(parsed.corrections.length, 18);
  assert.equal(parsed.corrections[0].readings.length, CORRECTION_ROW_COUNT);
});

test("rejects malformed dates, readings, and overlong recipe fields", () => {
  const payload = validPayload();
  payload.header.batchDate = "2026-02-31";
  payload.header.recipeName = "R".repeat(121);
  payload.ingredients[0].actuals[0] = "-1.0";
  assert.throws(
    () => parseBatchPayload(payload),
    (error) => error.statusCode === 400 &&
      Boolean(error.fields.batchDate) &&
      Boolean(error.fields.recipeName) &&
      Boolean(error.fields["ingredients.0.actuals.0"])
  );
});

test("allows signed moisture correction readings without calculating totals", () => {
  const payload = validPayload();
  payload.corrections[0].readings[0] = "-0.25";
  assert.equal(parseBatchPayload(payload).corrections[0].readings[0], "-0.25");
});

test("requires complete fixed reading tables and a batch date", () => {
  const payload = validPayload();
  payload.header.batchDate = "";
  payload.ingredients.pop();
  assert.throws(
    () => parseBatchPayload(payload),
    (error) => Boolean(error.fields.batchDate) && Boolean(error.fields.ingredients)
  );
});

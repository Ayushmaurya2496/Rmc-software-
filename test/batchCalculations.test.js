const assert = require("node:assert/strict");
const test = require("node:test");

const { calculateRecipeFromTargets, calculateTargetsFromRecipes } = require("../lib/batchCalculations");
const { INGREDIENTS } = require("../lib/batchValidation");

function validPayload(overrides) {
  return Object.assign({
    batchSize: "2.5",
    targets: INGREDIENTS.map((name) => ({ name, value: "25" }))
  }, overrides || {});
}

test("generates per-cubic-metre recipe values from batch targets", () => {
  const payload = validPayload();
  payload.targets[0].value = "1250";
  payload.targets[15].value = "4.6";

  const result = calculateRecipeFromTargets(payload);

  assert.equal(result.recipes[0].value, "500");
  assert.equal(result.recipes[15].value, "1.84");
  assert.equal(result.recipes[1].value, "10");
});

test("generates batch targets from per-cubic-metre recipes and batch size", () => {
  const payload = validPayload({ batchSize: "2.5" });
  payload.targets = INGREDIENTS.map((name) => ({ name, value: "10.1" }));
  payload.targets[0].value = "500";
  payload.targets[15].value = "0.125";
  const recipes = payload.targets.map((target) => ({ name: target.name, value: target.value }));

  const result = calculateTargetsFromRecipes({ batchSize: payload.batchSize, recipes });

  assert.equal(result.targets[0].value, "1250");
  assert.equal(result.targets[15].value, "0.313");
});

test("retains small admixture quantities to the supported three-decimal precision", () => {
  const payload = validPayload({ batchSize: "2" });
  payload.targets[15].value = "0.25";

  assert.equal(calculateRecipeFromTargets(payload).recipes[15].value, "0.125");
});

test("uses a four-decimal batch size for target and recipe calculations", () => {
  const recipes = INGREDIENTS.map((name) => ({ name, value: "100" }));
  const targets = calculateTargetsFromRecipes({ batchSize: "1.1786", recipes });

  assert.equal(targets.targets[0].value, "117.86");
  assert.equal(
    calculateRecipeFromTargets({
      batchSize: "1.1786",
      targets: targets.targets
    }).recipes[0].value,
    "100"
  );
});

test("requires every recipe input before generating targets", () => {
  const recipes = INGREDIENTS.map((name) => ({ name, value: "10" }));
  recipes[3].value = "";

  assert.throws(
    () => calculateTargetsFromRecipes({ batchSize: "2", recipes }),
    (error) => error.statusCode === 400 && Boolean(error.fields["recipes.3.value"])
  );
});

test("rejects a positive recipe value that would round down to zero", () => {
  const payload = validPayload({ batchSize: "100" });
  payload.targets[15].value = "0.001";

  assert.throws(
    () => calculateRecipeFromTargets(payload),
    (error) => error.statusCode === 400 && Boolean(error.fields["targets.15.value"])
  );
});

test("rejects zero or negative batch size", () => {
  for (const batchSize of ["0", "-1"]) {
    assert.throws(
      () => calculateRecipeFromTargets(validPayload({ batchSize })),
      (error) => error.statusCode === 400 && Boolean(error.fields.batchSize)
    );
  }
});

test("rejects malformed target weights and an empty target table", () => {
  const malformed = validPayload();
  malformed.targets[0].value = "-1";
  assert.throws(
    () => calculateRecipeFromTargets(malformed),
    (error) => error.statusCode === 400 && Boolean(error.fields["targets.0.value"])
  );

  const empty = validPayload();
  empty.targets.forEach((target) => { target.value = ""; });
  assert.throws(
    () => calculateRecipeFromTargets(empty),
    (error) => error.statusCode === 400 && Boolean(error.fields.targets)
  );
});

test("leaves recipes blank where no target weight was supplied", () => {
  const payload = validPayload();
  payload.targets[0].value = "";

  assert.equal(calculateRecipeFromTargets(payload).recipes[0].value, "");
});

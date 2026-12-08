const assert = require("node:assert/strict");
const test = require("node:test");

const { getForProductionQty } = require("../public/batch-size-lookup");

test("maps production quantities to their configured batch sizes", () => {
  assert.equal(getForProductionQty("1.50"), "0.75");
  assert.equal(getForProductionQty("2.25"), "1.13");
  assert.equal(getForProductionQty("7.25"), "1.208");
  assert.equal(getForProductionQty("16.50"), "1.1786");
});

test("does not map unlisted, invalid, or non-positive quantities", () => {
  for (const quantity of ["2.26", "16.51", "", "invalid", "0"]) {
    assert.equal(getForProductionQty(quantity), "");
  }
});

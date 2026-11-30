const assert = require("node:assert/strict");
const test = require("node:test");

const { getCurrentPlantDate } = require("../lib/businessDate");

test("uses the plant's local calendar date across UTC midnight", () => {
  assert.equal(getCurrentPlantDate(new Date("2026-11-28T18:29:59.999Z")), "2026-11-28");
  assert.equal(getCurrentPlantDate(new Date("2026-11-28T18:30:00.000Z")), "2026-11-29");
});

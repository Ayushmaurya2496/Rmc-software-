"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { getDailyDispatchSummary } = require("../lib/dailyDispatch");

test("summarizes issued challan quantities for the requested date", async () => {
  let pipeline;
  const summary = await getDailyDispatchSummary({
    aggregate(value) {
      pipeline = value;
      return Promise.resolve([{ challanCount: 3, totalQuantity: 18.75 }]);
    }
  }, "2026-12-02");

  assert.deepEqual(pipeline[0], {
    $match: { status: "Issued", "data.date": "2026-12-02" }
  });
  assert.deepEqual(summary, { challanCount: 3, totalQuantity: 18.75 });
});

test("returns zero totals when no challans were issued today", async () => {
  const summary = await getDailyDispatchSummary({
    aggregate() {
      return Promise.resolve([]);
    }
  }, "2026-12-02");

  assert.deepEqual(summary, { challanCount: 0, totalQuantity: 0 });
});

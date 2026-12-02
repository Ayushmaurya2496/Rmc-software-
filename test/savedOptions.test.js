"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");

const Grade = require("../models/Grade");
const SavedOption = require("../models/SavedOption");
const { mergeSavedOptions, parseSavedOptionPayload } = require("../lib/savedOptions");

test("normalizes saved option values and optional driver names", () => {
  assert.deepEqual(parseSavedOptionPayload({
    type: "vehicle",
    value: "  MH48 CQ 1234 ",
    driver: "  Ravi "
  }), {
    type: "vehicle",
    value: "MH48 CQ 1234",
    normalizedValue: "mh48 cq 1234",
    pouringType: "",
    driver: "Ravi"
  });
});

test("rejects unknown categories and invalid values", () => {
  assert.throws(() => parseSavedOptionPayload({ type: "customer", value: "ABC" }), {
    statusCode: 400
  });
  assert.throws(() => parseSavedOptionPayload({
    type: "grade",
    value: " ".repeat(1)
  }), { statusCode: 400 });
  assert.throws(() => parseSavedOptionPayload({
    type: "vehicle",
    value: "V".repeat(41)
  }), { statusCode: 400 });
});

test("supports a pouring type or None when saving a grade", () => {
  assert.equal(parseSavedOptionPayload({
    type: "grade",
    value: "M40",
    pouringType: " PUMP ",
    driver: "Not used for grades"
  }).pouringType, "PUMP");
  assert.equal(parseSavedOptionPayload({
    type: "grade",
    value: "M40",
    pouringType: "PUMP",
    driver: "Not used for grades"
  }).driver, "");
  assert.equal(parseSavedOptionPayload({
    type: "grade",
    value: "M-10",
    pouringType: "NONE"
  }).pouringType, "");
  assert.equal(parseSavedOptionPayload({
    type: "grade",
    value: "M-10"
  }).pouringType, "");
});

test("saved Mix options do not retain drivers", () => {
  const option = parseSavedOptionPayload({
    type: "mix",
    value: "M30 Pump",
    driver: "A driver that must not be associated"
  });

  assert.equal(option.driver, "");
});

test("merges saved values case-insensitively and keeps their associated driver", () => {
  assert.deepEqual(mergeSavedOptions(
    [{ value: "Truck 1", pouringType: "", driver: "" }],
    [
      { value: "truck 1", pouringType: "", driver: "Ravi" },
      { value: "Truck 2", pouringType: "", driver: "" }
    ]
  ), [
    { value: "Truck 1", pouringType: "", driver: "Ravi" },
    { value: "Truck 2", pouringType: "", driver: "" }
  ]);
});

test("saved options pass the Mongo document schema without writing", () => {
  const option = new SavedOption({
    type: "vehicle",
    value: "MH48 CQ 1234",
    normalizedValue: "mh48 cq 1234",
    pouringType: "",
    driver: "Ravi"
  });
  assert.equal(option.validateSync(), undefined);
});

test("saved grades use a separate collection and have no driver field", () => {
  const grade = new Grade({
    value: "M50",
    normalizedValue: "m50",
    pouringType: "PUMP"
  });
  assert.equal(grade.validateSync(), undefined);
  assert.equal(Grade.collection.name, "grades");
  assert.equal(Grade.schema.path("driver"), undefined);
  assert.ok(Grade.schema.indexes().some(([keys, options]) =>
    options.unique &&
    keys.normalizedValue === 1 &&
    keys.normalizedPouringType === 1
  ));

  const plainGrade = new Grade({
    value: "M-10",
    normalizedValue: "m-10"
  });
  assert.equal(plainGrade.validateSync(), undefined);
  assert.equal(plainGrade.pouringType, "");
});

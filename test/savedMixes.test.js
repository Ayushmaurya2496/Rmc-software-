"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");

const SavedMix = require("../models/SavedMix");
const { INGREDIENTS } = require("../lib/batchValidation");
const { parseSavedMix } = require("../lib/savedMixes");

function validPayload() {
  const materials = Object.fromEntries(INGREDIENTS.map((name) => [name, ""]));
  materials["R/SAND"] = "125.5";
  return {
    party: "Party A",
    address: "Plant Road",
    date: "2026-04-04",
    time: "09:35",
    mixName: "M30 Pump",
    standardBatchSize: "1.000",
    materials
  };
}

test("parses a structured saved Mix with all supported materials", () => {
  const result = parseSavedMix(validPayload());

  assert.equal(result.ok, true);
  assert.equal(result.data.party, "Party A");
  assert.equal(result.data.normalizedName, "m30 pump");
  assert.equal(result.data.standardBatchSize, "1.000");
  assert.equal(result.data.materials.length, INGREDIENTS.length);
  assert.deepEqual(result.data.materials[0], { name: "R/SAND", value: "125.5" });
  assert.deepEqual(result.data.materials.slice(1).map((material) => material.name), INGREDIENTS.slice(1));
});

test("defaults the standard batch size and rejects non-positive values", () => {
  const payload = validPayload();
  delete payload.standardBatchSize;
  assert.equal(parseSavedMix(payload).data.standardBatchSize, "1.000");

  payload.standardBatchSize = "0";
  const result = parseSavedMix(payload);
  assert.equal(result.ok, false);
  assert.match(result.errors.standardBatchSize, /positive batch size/);
});

test("rejects incomplete Mix details and invalid material readings", () => {
  const payload = validPayload();
  payload.address = "";
  payload.date = "2026-02-30";
  payload.materials["R/SAND"] = "-1";

  const result = parseSavedMix(payload);

  assert.equal(result.ok, false);
  assert.equal(result.errors.address, "Address is required.");
  assert.equal(result.errors.date, "Enter a valid date.");
  assert.match(result.errors["materials.R/SAND"], /non-negative number/);
});

test("requires at least one material quantity and rejects unknown material keys", () => {
  const payload = validPayload();
  payload.materials["R/SAND"] = "";
  payload.materials["not-a-material"] = "10";

  const result = parseSavedMix(payload);

  assert.equal(result.ok, false);
  assert.equal(result.errors.materials, "Enter at least one material quantity.");
  assert.equal(result.errors["materials.not-a-material"], "Unknown material.");
});

test("saved Mixes use a separate collection and validate the structured schema", () => {
  const parsed = parseSavedMix(validPayload());
  const mix = new SavedMix(parsed.data);

  assert.equal(mix.validateSync(), undefined);
  assert.equal(SavedMix.collection.name, "savedmixes");
  assert.equal(SavedMix.schema.path("driver"), undefined);
  assert.ok(SavedMix.schema.path("standardBatchSize"));
  assert.ok(SavedMix.schema.path("materials"));
});

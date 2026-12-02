"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const Vehicle = require("../models/Vehicle");
const VehicleMigration = require("../models/VehicleMigration");
const {
  mergeVehicleDrivers,
  renameVehicleDriver,
  removeVehicleDriver
} = require("../lib/vehicleDrivers");

test("keeps vehicle drivers case-insensitively unique and makes the latest driver default", () => {
  const result = mergeVehicleDrivers([
    { name: "Ravi", normalizedName: "ravi" },
    { name: "Amit", normalizedName: "amit" }
  ], "  RAVI  ", "Amit");

  assert.deepEqual(result, {
    defaultDriver: "RAVI",
    drivers: [
      { name: "RAVI", normalizedName: "ravi" },
      { name: "Amit", normalizedName: "amit" }
    ]
  });
});

test("a missing driver does not clear a vehicle's existing default", () => {
  assert.deepEqual(mergeVehicleDrivers([
    { name: "Ravi", normalizedName: "ravi" }
  ], "", "Ravi"), {
    defaultDriver: "Ravi",
    drivers: [{ name: "Ravi", normalizedName: "ravi" }]
  });
});

test("renaming an associated driver updates its default when needed", () => {
  assert.deepEqual(renameVehicleDriver([
    { name: "Ravi", normalizedName: "ravi" },
    { name: "Amit", normalizedName: "amit" }
  ], "Ravi", "Rahul", "Ravi"), {
    defaultDriver: "Rahul",
    drivers: [
      { name: "Rahul", normalizedName: "rahul" },
      { name: "Amit", normalizedName: "amit" }
    ]
  });
});

test("renaming to a duplicate driver and renaming a missing driver are rejected", () => {
  const drivers = [
    { name: "Ravi", normalizedName: "ravi" },
    { name: "Amit", normalizedName: "amit" }
  ];
  assert.throws(() => renameVehicleDriver(drivers, "Ravi", "AMIT", "Ravi"), {
    statusCode: 409
  });
  assert.throws(() => renameVehicleDriver(drivers, "Missing", "Rahul", "Ravi"), {
    statusCode: 404
  });
});

test("removing the default driver selects the latest remaining association", () => {
  assert.deepEqual(removeVehicleDriver([
    { name: "Ravi", normalizedName: "ravi" },
    { name: "Amit", normalizedName: "amit" }
  ], "Amit", "Amit"), {
    defaultDriver: "Ravi",
    drivers: [{ name: "Ravi", normalizedName: "ravi" }]
  });
});

test("removing the last driver clears the vehicle default", () => {
  assert.deepEqual(removeVehicleDriver([
    { name: "Ravi", normalizedName: "ravi" }
  ], "Ravi", "Ravi"), {
    defaultDriver: "",
    drivers: []
  });
});

test("vehicle model stores a vehicle-specific driver collection", () => {
  const vehicle = new Vehicle({
    value: "MH48 CQ 1234",
    normalizedValue: "mh48 cq 1234",
    defaultDriver: "Ravi",
    drivers: [{ name: "Ravi", normalizedName: "ravi" }]
  });

  assert.equal(vehicle.validateSync(), undefined);
  assert.equal(Vehicle.collection.name, "vehicles");
  assert.ok(Vehicle.schema.indexes().some(([keys, options]) =>
    options.unique && keys.normalizedValue === 1
  ));
});

test("vehicle migration marker prevents deleted master data from being reseeded", () => {
  const migration = new VehicleMigration({
    key: "vehicle-master-v2",
    completedAt: new Date()
  });

  assert.equal(migration.validateSync(), undefined);
  assert.equal(VehicleMigration.collection.name, "vehiclemigrations");
  assert.ok(VehicleMigration.schema.path("key").options.unique);
});

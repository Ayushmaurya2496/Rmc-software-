"use strict";

function mergeVehicleDrivers(existingDrivers, driver, existingDefault = "") {
  const driversByName = new Map();
  (Array.isArray(existingDrivers) ? existingDrivers : []).forEach((item) => {
    if (!item || typeof item.name !== "string" || !item.name.trim()) return;
    const name = item.name.trim();
    const normalizedName = name.toLowerCase();
    driversByName.set(normalizedName, { name, normalizedName });
  });

  const cleanDriver = typeof driver === "string" ? driver.trim() : "";
  if (cleanDriver) {
    const normalizedName = cleanDriver.toLowerCase();
    driversByName.set(normalizedName, { name: cleanDriver, normalizedName });
  }

  return {
    defaultDriver: cleanDriver || (typeof existingDefault === "string" ? existingDefault.trim() : ""),
    drivers: Array.from(driversByName.values())
  };
}

function renameVehicleDriver(existingDrivers, currentDriver, nextDriver, existingDefault = "") {
  const cleanCurrent = typeof currentDriver === "string" ? currentDriver.trim() : "";
  const cleanNext = typeof nextDriver === "string" ? nextDriver.trim() : "";
  const drivers = mergeVehicleDrivers(existingDrivers, "", existingDefault).drivers;
  const currentIndex = drivers.findIndex((item) => item.normalizedName === cleanCurrent.toLowerCase());
  if (currentIndex < 0) {
    const error = new Error("The associated driver was not found.");
    error.statusCode = 404;
    throw error;
  }
  if (drivers.some((item, index) =>
    index !== currentIndex && item.normalizedName === cleanNext.toLowerCase()
  )) {
    const error = new Error("That driver is already associated with this vehicle.");
    error.statusCode = 409;
    throw error;
  }

  drivers[currentIndex] = { name: cleanNext, normalizedName: cleanNext.toLowerCase() };
  const cleanDefault = typeof existingDefault === "string" ? existingDefault.trim() : "";
  const defaultDriver = cleanDefault.toLowerCase() === cleanCurrent.toLowerCase()
    ? cleanNext
    : cleanDefault;
  return { drivers, defaultDriver };
}

function removeVehicleDriver(existingDrivers, driver, existingDefault = "") {
  const normalizedDriver = typeof driver === "string" ? driver.trim().toLowerCase() : "";
  const drivers = mergeVehicleDrivers(existingDrivers, "", existingDefault).drivers;
  const remainingDrivers = drivers.filter((item) => item.normalizedName !== normalizedDriver);
  if (remainingDrivers.length === drivers.length) {
    const error = new Error("The associated driver was not found.");
    error.statusCode = 404;
    throw error;
  }

  const cleanDefault = typeof existingDefault === "string" ? existingDefault.trim() : "";
  const removedDefault = cleanDefault.toLowerCase() === normalizedDriver;
  return {
    drivers: remainingDrivers,
    defaultDriver: removedDefault
      ? remainingDrivers.length ? remainingDrivers[remainingDrivers.length - 1].name : ""
      : cleanDefault
  };
}

module.exports = { mergeVehicleDrivers, renameVehicleDriver, removeVehicleDriver };

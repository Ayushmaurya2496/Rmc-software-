require("dotenv").config();

const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const path = require("path");

const Challan = require("./models/Challan");
const Batch = require("./models/Batch");
const Grade = require("./models/Grade");
const SavedOption = require("./models/SavedOption");
const SavedMix = require("./models/SavedMix");
const Vehicle = require("./models/Vehicle");
const VehicleMigration = require("./models/VehicleMigration");
const SalesMonth = require("./models/SalesMonth");
const WorkbookArchive = require("./models/WorkbookArchive");
const company = require("./config/company");
const { getNextChallanNumber } = require("./lib/challanNumber");
const { getCurrentPlantDate } = require("./lib/businessDate");
const { getDailyDispatchSummary } = require("./lib/dailyDispatch");
const { isSavedOptionType, mergeSavedOptions, parseSavedOptionPayload } = require("./lib/savedOptions");
const {
  mergeVehicleDrivers,
  renameVehicleDriver,
  removeVehicleDriver
} = require("./lib/vehicleDrivers");
const { parseChallanPayload } = require("./lib/challanValidation");
const { INGREDIENTS: BATCH_INGREDIENTS, parseBatchPayload } = require("./lib/batchValidation");
const {
  calculateRecipeFromTargets,
  calculateTargetsFromRecipes
} = require("./lib/batchCalculations");
const { parseSavedMix } = require("./lib/savedMixes");
const { getColumnValues, mapRowMetadata, queryRegister } = require("./lib/registerQuery");
mongoose.connect(process.env.MONGODB_URI)
    .then(() => {
        console.log("Atlas Database Connected Successfully");
    })
    .catch((error) => {
        console.error("Database Connection Failed:", error.message);
    });
const {
  CELL_FILL_COLORS,
  COLUMNS,
  addArchiveTotalQuantity,
  buildSalesRow,
  calculateCumulativeTotals,
  compareSalesMonths,
  createFullWorkbookBuffer,
  createSalesWorkbookBuffer,
  filterArchivedRowsByDateRangeWithIndexes,
  filterRowsByDateRangeWithIndexes,
  findSalesRowInsertIndex,
  getMonthInfo,
  getSalesSheetKey,
  isValidIsoDate,
  normalizeChallanNumber,
  parseWorkbookBuffer,
  readWorkbookData,
  validateSalesRow
} = require("./lib/excelData");

const app = express();
const port = process.env.PORT || 3000;
const orderIssuanceLocks = new Map();
let salesWorkbookImportPromise;
let savedGradeMigrationPromise;
let vehicleMasterMigrationPromise;
const salesWorkbookPath = path.join(__dirname, "SALES 2026-2027.xlsx");

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: false }));
app.use("/api/excel-data/query", express.json({ limit: "256kb" }));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "Database is not connected. Check MONGODB_URI and restart the app." });
  }
  return next();
}

function serializeGrade(grade) {
  return {
    id: String(grade._id),
    value: grade.value,
    pouringType: grade.pouringType
  };
}

async function ensureSavedGradesMigrated() {
  if (!savedGradeMigrationPromise) {
    savedGradeMigrationPromise = (async () => {
      await Grade.init();
      const oldNameIndex = (await Grade.collection.indexes()).find((index) =>
        index.unique &&
        Object.keys(index.key).length === 1 &&
        index.key.normalizedValue === 1
      );
      if (oldNameIndex) {
        await Grade.collection.dropIndex(oldNameIndex.name);
      }

      const gradesWithoutNormalizedPouringType = await Grade.find({
        normalizedPouringType: { $exists: false }
      }).select("_id pouringType").lean();
      if (gradesWithoutNormalizedPouringType.length) {
        await Grade.bulkWrite(gradesWithoutNormalizedPouringType.map((grade) => ({
          updateOne: {
            filter: { _id: grade._id },
            update: {
              $set: {
                normalizedPouringType: typeof grade.pouringType === "string"
                  ? grade.pouringType.trim().toLowerCase()
                  : ""
              }
            }
          }
        })));
      }

      const legacyGrades = await SavedOption.find({ type: "grade" })
        .select("_id value normalizedValue pouringType")
        .lean();
      if (!legacyGrades.length) return;

      const operations = legacyGrades.map((grade) => {
        const value = typeof grade.value === "string" ? grade.value.trim() : "";
        if (!value) throw new Error("Cannot migrate a saved Grade without a value.");
        const normalizedValue = typeof grade.normalizedValue === "string" && grade.normalizedValue.trim()
          ? grade.normalizedValue.trim().toLowerCase()
          : value.toLowerCase();
        const pouringType = typeof grade.pouringType === "string" ? grade.pouringType.trim() : "";
        const normalizedPouringType = pouringType.toLowerCase();
        return {
          updateOne: {
            filter: { normalizedValue, normalizedPouringType },
            update: {
              $setOnInsert: {
                value,
                normalizedValue,
                pouringType,
                normalizedPouringType
              }
            },
            upsert: true
          }
        };
      });

      await Grade.bulkWrite(operations);
      await SavedOption.deleteMany({
        type: "grade",
        _id: { $in: legacyGrades.map((grade) => grade._id) }
      });
    })().catch((error) => {
      savedGradeMigrationPromise = null;
      throw error;
    });
  }
  return savedGradeMigrationPromise;
}

function addVehicleToMigrationMap(vehicles, value, driver) {
  const cleanValue = typeof value === "string" ? value.trim() : "";
  if (!cleanValue) return;

  const normalizedValue = cleanValue.toLowerCase();
  let vehicle = vehicles.get(normalizedValue);
  if (!vehicle) {
    vehicle = {
      value: cleanValue,
      normalizedValue,
      defaultDriver: "",
      drivers: new Map()
    };
    vehicles.set(normalizedValue, vehicle);
  } else {
    vehicle.value = cleanValue;
  }

  const mergedDrivers = mergeVehicleDrivers(
    Array.from(vehicle.drivers.values()),
    driver,
    vehicle.defaultDriver
  );
  vehicle.drivers = new Map(mergedDrivers.drivers.map((item) => [item.normalizedName, item]));
  vehicle.defaultDriver = mergedDrivers.defaultDriver;
}

async function ensureVehicleMasterMigrated() {
  if (!vehicleMasterMigrationPromise) {
    vehicleMasterMigrationPromise = (async () => {
      await Vehicle.init();
      await VehicleMigration.init();
      const migrationKey = "vehicle-master-v2";
      const migrationComplete = await VehicleMigration.exists({ key: migrationKey });
      const legacyVehicles = await SavedOption.find({ type: "vehicle" })
        .select("_id value driver")
        .sort({ createdAt: 1 })
        .lean();
      if (migrationComplete && !legacyVehicles.length) return;
      const currentVehicles = await Vehicle.find()
        .select("value normalizedValue defaultDriver drivers")
        .lean();
      const currentVehicleKeys = new Set(currentVehicles.map((vehicle) =>
        vehicle.normalizedValue || vehicle.value.trim().toLowerCase()
      ));
      const vehicles = new Map();

      legacyVehicles.forEach((vehicle) => {
        addVehicleToMigrationMap(vehicles, vehicle.value, vehicle.driver);
      });

      if (!migrationComplete) await ensureSalesWorkbookImported();
      const [challanDrivers, monthlyVehicles, archiveSheets] = migrationComplete
        ? [[], [], []]
        : await Promise.all([
          Challan.aggregate([
            {
              $match: {
                "data.vehicle": { $type: "string", $ne: "" },
                "data.driver": { $type: "string", $ne: "" }
              }
            },
            {
              $project: {
                value: { $trim: { input: "$data.vehicle" } },
                driver: { $trim: { input: "$data.driver" } },
                normalizedValue: { $toLower: { $trim: { input: "$data.vehicle" } } },
                normalizedDriver: { $toLower: { $trim: { input: "$data.driver" } } },
                updatedAt: 1
              }
            },
            { $match: { value: { $ne: "" }, driver: { $ne: "" } } },
            { $sort: { updatedAt: 1 } },
            {
              $group: {
                _id: {
                  normalizedValue: "$normalizedValue",
                  normalizedDriver: "$normalizedDriver"
                },
                value: { $last: "$value" },
                driver: { $last: "$driver" },
                lastUsedAt: { $last: "$updatedAt" }
              }
            },
            { $sort: { lastUsedAt: 1 } }
          ]),
          SalesMonth.aggregate([
            { $unwind: "$rows" },
            {
              $project: {
                value: {
                  $convert: {
                    input: { $arrayElemAt: ["$rows", 5] },
                    to: "string",
                    onError: "",
                    onNull: ""
                  }
                }
              }
            },
            { $project: { value: { $trim: { input: "$value" } } } },
            { $match: { value: { $ne: "" } } },
            { $group: { _id: { $toLower: "$value" }, value: { $first: "$value" } } },
            { $sort: { value: 1 } }
          ]),
          WorkbookArchive.find().select("sheetKey columns").lean()
        ]);

      challanDrivers.forEach((record) => {
        if (!currentVehicleKeys.has(record._id.normalizedValue)) {
          addVehicleToMigrationMap(vehicles, record.value, record.driver);
        }
      });
      monthlyVehicles.forEach((record) => {
        if (!currentVehicleKeys.has(record._id)) {
          addVehicleToMigrationMap(vehicles, record.value, "");
        }
      });

      const vehicleHeaders = ["VEHICLE NO.", "VEHICLE NO", "VEHICLE NUMBER", "VEHICLE"];
      const archivedVehicles = await Promise.all(archiveSheets.map(async (sheet) => {
        const columnIndex = sheet.columns.findIndex((column) =>
          vehicleHeaders.includes(String(column).trim().toUpperCase())
        );
        if (columnIndex < 0) return [];
        const archiveCell = { $arrayElemAt: ["$rows.cells", columnIndex] };
        return WorkbookArchive.aggregate([
          { $match: { sheetKey: sheet.sheetKey } },
          { $unwind: "$rows" },
          {
            $project: {
              value: {
                $convert: {
                  input: archiveCell,
                  to: "string",
                  onError: "",
                  onNull: ""
                }
              }
            }
          },
          { $project: { value: { $trim: { input: "$value" } } } },
          { $match: { value: { $ne: "" } } },
          { $group: { _id: { $toLower: "$value" }, value: { $first: "$value" } } },
          { $sort: { value: 1 } }
        ]);
      }));
      archivedVehicles.flat().forEach((record) => {
        if (!currentVehicleKeys.has(record._id)) {
          addVehicleToMigrationMap(vehicles, record.value, "");
        }
      });

      currentVehicles.forEach((vehicle) => {
        addVehicleToMigrationMap(vehicles, vehicle.value, "");
        (vehicle.drivers || []).forEach((driver) => {
          addVehicleToMigrationMap(vehicles, vehicle.value, driver.name);
        });
        const existing = vehicles.get(vehicle.normalizedValue || vehicle.value.trim().toLowerCase());
        if (existing) existing.defaultDriver = vehicle.defaultDriver || "";
      });

      const records = Array.from(vehicles.values());
      if (records.length) {
        await Vehicle.bulkWrite(records.map((vehicle) => {
          const update = {
            $set: {
              value: vehicle.value,
              defaultDriver: vehicle.defaultDriver
            },
            $setOnInsert: {
              normalizedValue: vehicle.normalizedValue
            }
          };
          const drivers = Array.from(vehicle.drivers.values());
          if (drivers.length) {
            update.$addToSet = { drivers: { $each: drivers } };
          } else {
            update.$setOnInsert.drivers = [];
          }
          return {
            updateOne: {
              filter: { normalizedValue: vehicle.normalizedValue },
              update,
              upsert: true
            }
          };
        }), { ordered: false });
      }

      if (legacyVehicles.length) {
        await SavedOption.deleteMany({
          type: "vehicle",
          _id: { $in: legacyVehicles.map((vehicle) => vehicle._id) }
        });
      }
      await VehicleMigration.updateOne(
        { key: migrationKey },
        { $setOnInsert: { key: migrationKey, completedAt: new Date() } },
        { upsert: true }
      );
    })().catch((error) => {
      vehicleMasterMigrationPromise = null;
      throw error;
    });
  }
  return vehicleMasterMigrationPromise;
}

function serializeVehicle(vehicle) {
  const mergedDrivers = mergeVehicleDrivers(vehicle.drivers, "", vehicle.defaultDriver);
  return {
    id: String(vehicle._id),
    value: vehicle.value,
    defaultDriver: mergedDrivers.defaultDriver,
    drivers: mergedDrivers.drivers.map((driver) => driver.name)
  };
}

async function saveVehicleAssociation(value, driver) {
  const cleanValue = typeof value === "string" ? value.trim() : "";
  if (!cleanValue) {
    const error = new Error("Enter a vehicle number.");
    error.statusCode = 400;
    throw error;
  }
  const normalizedValue = cleanValue.toLowerCase();
  const cleanDriver = typeof driver === "string" ? driver.trim() : "";
  const normalizedDriver = cleanDriver.toLowerCase();

  await ensureVehicleMasterMigrated();
  const update = { $set: { value: cleanValue }, $setOnInsert: { normalizedValue } };
  if (cleanDriver) update.$set.defaultDriver = cleanDriver;

  let vehicle;
  try {
    vehicle = await Vehicle.findOneAndUpdate({ normalizedValue }, update, {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    vehicle = await Vehicle.findOneAndUpdate({ normalizedValue }, {
      $set: cleanDriver
        ? { value: cleanValue, defaultDriver: cleanDriver }
        : { value: cleanValue }
    }, { new: true, runValidators: true });
  }

  if (!vehicle) throw new Error("The vehicle could not be saved.");
  if (cleanDriver) {
    await Vehicle.updateOne(
      { _id: vehicle._id, "drivers.normalizedName": { $ne: normalizedDriver } },
      { $push: { drivers: { name: cleanDriver, normalizedName: normalizedDriver } } }
    );
    vehicle = await Vehicle.findById(vehicle._id);
  }
  return vehicle;
}

async function listSavedGrades() {
  await ensureSavedGradesMigrated();
  const grades = await Grade.find()
    .select("value pouringType")
    .sort({ value: 1, normalizedPouringType: 1 })
    .lean();
  return grades.map(serializeGrade);
}

async function createGradeRecord(req, res) {
  try {
    if (!req.body || req.body.type !== "grade") {
      return res.status(400).json({ error: "Grade data is required." });
    }
    const optionData = parseSavedOptionPayload(req.body);
    await ensureSavedGradesMigrated();
    const grade = await Grade.create({
      value: optionData.value,
      normalizedValue: optionData.normalizedValue,
      pouringType: optionData.pouringType,
      normalizedPouringType: optionData.pouringType.toLowerCase()
    });
    return res.status(201).json({ option: serializeGrade(grade) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "That Grade already exists." });
    }
    return sendApiError(res, error);
  }
}

async function updateGradeRecord(req, res) {
  try {
    if (!req.body || req.body.type !== "grade") {
      return res.status(400).json({ error: "Only Grade values can be edited here." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Grade." });
    }

    const optionData = parseSavedOptionPayload(req.body);
    await ensureSavedGradesMigrated();
    const grade = await Grade.findById(req.params.id);
    if (!grade) {
      return res.status(404).json({ error: "Saved Grade was not found." });
    }
    grade.value = optionData.value;
    grade.normalizedValue = optionData.normalizedValue;
    grade.pouringType = optionData.pouringType;
    grade.normalizedPouringType = optionData.pouringType.toLowerCase();
    await grade.save();
    return res.json({ option: serializeGrade(grade) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "That Grade already exists." });
    }
    return sendApiError(res, error);
  }
}

async function deleteGradeRecord(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Grade." });
    }
    await ensureSavedGradesMigrated();
    const grade = await Grade.findByIdAndDelete(req.params.id);
    if (!grade) {
      return res.status(404).json({ error: "Saved Grade was not found." });
    }
    return res.json({ deleted: true });
  } catch (error) {
    return sendApiError(res, error);
  }
}

function getSnapshot(record) {
  if (record.status === "Issued" && record.issuedSnapshot) {
    return {
      challan: record.issuedSnapshot.data,
      company: record.issuedSnapshot.company
    };
  }
  return { challan: record.data, company };
}

function escapedRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function getIssuedQuantity(orderRef) {
  if (!orderRef) return 0;
  const query = { "data.orderRef": orderRef, status: "Issued" };
  const records = await Challan.find(query).select("data.batchQty").lean();
  const totalCents = records.reduce((sum, record) => sum + Math.round(record.data.batchQty * 100), 0);
  return totalCents / 100;
}

async function withOrderIssuanceLock(orderRef, operation) {
  const previous = orderIssuanceLocks.get(orderRef) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  orderIssuanceLocks.set(orderRef, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (orderIssuanceLocks.get(orderRef) === current) orderIssuanceLocks.delete(orderRef);
  }
}

function validOverrideToken(providedToken) {
  const expectedToken = process.env.CHALLAN_OVERRIDE_TOKEN;
  if (!expectedToken || !providedToken) return false;
  const expected = Buffer.from(expectedToken);
  const provided = Buffer.from(providedToken);
  return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
}

function sendApiError(res, error) {
  if (error.code === 11000) {
    return res.status(409).json({ error: "That challan number is already in use.", code: "DUPLICATE_CHALLAN" });
  }
  if (error.name === "CastError") {
    return res.status(400).json({ error: "Invalid challan identifier." });
  }
  if (error.name === "ValidationError") {
    const fields = {};
    Object.keys(error.errors).forEach((field) => {
      fields[field] = error.errors[field].message;
    });
    return res.status(400).json({ error: "The challan data is invalid.", fields });
  }
  if (error.statusCode) {
    return res.status(error.statusCode).json({
      error: error.message,
      fields: error.fields,
      ...(error.code ? { code: error.code } : {})
    });
  }
  console.error("Challan request failed:", error);
  return res.status(500).json({ error: "Unable to complete the challan request. Please try again." });
}

app.get("/", async (req, res, next) => {
  const todayDate = getCurrentPlantDate();
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).render("home", { todayDate, todayDispatch: null });
  }
  try {
    const todayDispatch = await getDailyDispatchSummary(Challan, todayDate);
    return res.render("home", { todayDate, todayDispatch });
  } catch (error) {
    return next(error);
  }
});

app.get("/save", requireDatabase, (req, res) => {
  const type = typeof req.query.type === "string" ? req.query.type : "grade";
  if (!isSavedOptionType(type)) return res.status(400).send("Choose Grade, Mix, or Vehicle.");
  return res.render("save", { activeType: type, mixMaterials: BATCH_INGREDIENTS });
});

app.get("/issue-challan", requireDatabase, async (req, res, next) => {
  res.render("index", {
    company,
    challan: { challanNo: "", date: getCurrentPlantDate() },
    recordId: "",
    status: "Draft"
  });
});

app.get("/dummy-delivery", (req, res) => {
  const dummyType = req.query.type === "bmc" ? "bmc" : "commercial";
  res.render("dummy-delivery", {
    company,
    challan: { challanNo: "", date: getCurrentPlantDate() },
    recordId: "",
    status: "Draft",
    dummyType
  });
});

async function ensureSalesWorkbookImported() {
  if (!salesWorkbookImportPromise) {
    salesWorkbookImportPromise = (async () => {
      await SalesMonth.init();
      await WorkbookArchive.init();
      const workbookData = await readWorkbookData(salesWorkbookPath);
      const existing = await SalesMonth.find().select("sheetKey").lean();
      const existingKeys = new Set(existing.map((month) => month.sheetKey));
      const missingMonths = workbookData.months.filter((month) => !existingKeys.has(month.sheetKey));
      if (missingMonths.length) {
        await SalesMonth.insertMany(missingMonths);
      }
      const existingArchives = await WorkbookArchive.find().select("sheetKey columns rows").lean();
      const existingArchiveKeys = new Set(existingArchives.map((sheet) => sheet.sheetKey));
      const missingArchives = workbookData.archiveSheets.filter((sheet) => !existingArchiveKeys.has(sheet.sheetKey));
      if (missingArchives.length) {
        await WorkbookArchive.insertMany(missingArchives);
      }
      const archiveMigrations = existingArchives
        .map((sheet) => {
          const updated = addArchiveTotalQuantity(sheet);
          if (JSON.stringify(updated.columns) === JSON.stringify(sheet.columns) &&
            JSON.stringify(updated.rows) === JSON.stringify(sheet.rows)) return null;
          return {
            updateOne: {
              filter: { sheetKey: sheet.sheetKey },
              update: { $set: { columns: updated.columns, rows: updated.rows } }
            }
          };
        })
        .filter(Boolean);
      if (archiveMigrations.length) await WorkbookArchive.bulkWrite(archiveMigrations);
    })().catch((error) => {
      salesWorkbookImportPromise = null;
      throw error;
    });
  }
  return salesWorkbookImportPromise;
}

function parseDateRange(query) {
  const from = typeof query.from === "string" ? query.from : "";
  const to = typeof query.to === "string" ? query.to : "";
  if (!from && !to) return { from: "", to: "", active: false };
  if ((from && !isValidIsoDate(from)) || (to && !isValidIsoDate(to))) {
    return { error: "Enter valid dates for the date filter." };
  }
  if (from && to && from > to) {
    return { error: "The start date must be on or before the end date." };
  }
  return { from, to, active: true };
}

function getCellColorsForRow(cellColors, rowIndex) {
  const colors = {};
  Object.entries(cellColors || {}).forEach(([key, color]) => {
    const match = /^(\d+)_(\d+)$/.exec(key);
    if (match && Number(match[1]) === rowIndex && Object.prototype.hasOwnProperty.call(CELL_FILL_COLORS, color)) {
      colors[Number(match[2])] = color;
    }
  });
  return colors;
}

function getCellCommentsForRow(cellComments, rowIndex) {
  const comments = {};
  Object.entries(cellComments || {}).forEach(([key, comment]) => {
    const match = /^(\d+)_(\d+)$/.exec(key);
    if (match && Number(match[1]) === rowIndex && typeof comment === "string" && comment.trim()) {
      comments[Number(match[2])] = comment;
    }
  });
  return comments;
}

function reindexCellMetadata(cellMetadata, removedIndexes, insertIndex, replacementIndex) {
  const removed = new Set(removedIndexes || []);
  const reindexed = {};
  Object.entries(cellMetadata || {}).forEach(([key, value]) => {
    const match = /^(\d+)_(\d+)$/.exec(key);
    if (!match) return;
    const oldRowIndex = Number(match[1]);
    const columnIndex = Number(match[2]);
    let rowIndex;

    if (removed.has(oldRowIndex)) {
      if (oldRowIndex !== replacementIndex) return;
      rowIndex = insertIndex;
    } else {
      const removedBefore = Array.from(removed).filter((index) => index < oldRowIndex).length;
      rowIndex = oldRowIndex - removedBefore;
      if (Number.isInteger(insertIndex) && rowIndex >= insertIndex) rowIndex += 1;
    }
    reindexed[`${rowIndex}_${columnIndex}`] = value;
  });
  return reindexed;
}

async function getWorkbookRegister(sheetKey, dateRange) {
  if (sheetKey === "ALL-SALES") {
    const months = await SalesMonth.find().select("sheetKey rows cellColors cellComments").lean();
    months.sort((left, right) => compareSalesMonths(left.sheetKey, right.sheetKey));
    const entries = months.flatMap((month) => {
      const rowsWithIndexes = dateRange.active
        ? filterRowsByDateRangeWithIndexes(month.rows, 0, dateRange.from, dateRange.to)
        : month.rows.map((cells, index) => ({ cells, index }));
      const rowIndexes = rowsWithIndexes.map((entry) => entry.index);
      const cellColors = mapRowMetadata(
        month.cellColors,
        rowIndexes,
        (color) => Object.prototype.hasOwnProperty.call(CELL_FILL_COLORS, color)
      );
      const cellComments = mapRowMetadata(
        month.cellComments,
        rowIndexes,
        (comment) => typeof comment === "string" && comment.trim()
      );
      return rowsWithIndexes.map((entry, index) => ({
        ...entry,
        sheetKey: month.sheetKey,
        cellColors: cellColors[index],
        cellComments: cellComments[index]
      }));
    });
    return {
      sheet: { key: sheetKey, label: "All monthly sales" },
      columns: COLUMNS,
      rows: entries.map((entry) => entry.cells),
      rowRefs: entries.map((entry) => ({ sheetKey: entry.sheetKey, rowIndex: entry.index })),
      cellColors: entries.map((entry) => entry.cellColors),
      cellComments: entries.map((entry) => entry.cellComments),
      editable: false
    };
  }

  const monthInfo = getMonthInfo(sheetKey);
  if (monthInfo) {
    const month = await SalesMonth.findOne({ sheetKey }).lean();
    if (!month) return null;
    const entries = dateRange.active
      ? filterRowsByDateRangeWithIndexes(month.rows, 0, dateRange.from, dateRange.to)
      : month.rows.map((cells, index) => ({ cells, index }));
    const rowIndexes = entries.map((entry) => entry.index);
    return {
      sheet: { key: month.sheetKey, label: month.label },
      columns: COLUMNS,
      rows: entries.map((entry) => entry.cells),
      rowRefs: entries.map((entry) => ({ sheetKey: month.sheetKey, rowIndex: entry.index })),
      cellColors: mapRowMetadata(
        month.cellColors,
        rowIndexes,
        (color) => Object.prototype.hasOwnProperty.call(CELL_FILL_COLORS, color)
      ),
      cellComments: mapRowMetadata(
        month.cellComments,
        rowIndexes,
        (comment) => typeof comment === "string" && comment.trim()
      ),
      editable: !dateRange.active
    };
  }

  const archive = await WorkbookArchive.findOne({ sheetKey }).lean();
  if (!archive) return null;
  const entries = filterArchivedRowsByDateRangeWithIndexes(archive.rows, dateRange.from, dateRange.to);
  const rowIndexes = entries.map((entry) => entry.index);
  return {
    sheet: { key: archive.sheetKey, label: archive.label },
    columns: archive.columns,
    rows: entries.map((entry) => entry.cells),
    rowRefs: entries.map((entry) => ({ sheetKey: archive.sheetKey, rowIndex: entry.index })),
    cellColors: mapRowMetadata(
      archive.cellColors,
      rowIndexes,
      (color) => Object.prototype.hasOwnProperty.call(CELL_FILL_COLORS, color)
    ),
    cellComments: mapRowMetadata(
      archive.cellComments,
      rowIndexes,
      (comment) => typeof comment === "string" && comment.trim()
    ),
    editable: false
  };
}

async function syncSalesRegisterEntry(challanData) {
  await ensureSalesWorkbookImported();
  const months = await SalesMonth.find().select("sheetKey rows cellColors cellComments").lean();
  const sheetKey = getSalesSheetKey(challanData.date, months.map((month) => month.sheetKey));
  const monthInfo = getMonthInfo(sheetKey);
  const salesRow = buildSalesRow(challanData);
  const salesNumber = normalizeChallanNumber(salesRow[2]);
  const matchingRows = [];

  months.forEach((month) => {
    month.rows.forEach((row, rowIndex) => {
      if (normalizeChallanNumber(row[2]) === salesNumber) {
        matchingRows.push({ sheetKey: month.sheetKey, rowIndex });
      }
    });
  });

  await SalesMonth.updateOne(
    { sheetKey },
    { $setOnInsert: { sheetKey, label: monthInfo.label, rows: [] } },
    { upsert: true }
  );

  const targetMatches = matchingRows.filter((match) => match.sheetKey === sheetKey);
  const targetMonth = months.find((month) => month.sheetKey === sheetKey);
  const targetRows = (targetMonth ? targetMonth.rows : []).filter((row, index) =>
    !targetMatches.some((match) => match.rowIndex === index)
  );
  const rowIndex = findSalesRowInsertIndex(targetRows, salesRow);
  targetRows.splice(rowIndex, 0, salesRow);
  const targetCellColors = reindexCellMetadata(
    targetMonth && targetMonth.cellColors,
    targetMatches.map((match) => match.rowIndex),
    rowIndex,
    targetMatches.length ? targetMatches[0].rowIndex : null
  );
  const targetCellComments = reindexCellMetadata(
    targetMonth && targetMonth.cellComments,
    targetMatches.map((match) => match.rowIndex),
    rowIndex,
    targetMatches.length ? targetMatches[0].rowIndex : null
  );
  matchingRows.forEach((match) => {
    const sourceMonth = months.find((month) => month.sheetKey === match.sheetKey);
    Object.entries(getCellColorsForRow(sourceMonth && sourceMonth.cellColors, match.rowIndex)).forEach(([columnIndex, color]) => {
      targetCellColors[`${rowIndex}_${columnIndex}`] = color;
    });
    Object.entries(getCellCommentsForRow(sourceMonth && sourceMonth.cellComments, match.rowIndex)).forEach(([columnIndex, comment]) => {
      targetCellComments[`${rowIndex}_${columnIndex}`] = comment;
    });
  });
  const firstChangedTargetIndex = targetMatches.length
    ? Math.min(rowIndex, ...targetMatches.map((match) => match.rowIndex))
    : rowIndex;
  const targetTotals = calculateCumulativeTotals(targetRows, firstChangedTargetIndex);
  targetTotals.forEach((total) => {
    targetRows[total.rowIndex][8] = total.value;
  });
  await SalesMonth.updateOne(
    { sheetKey },
    { $set: { rows: targetRows, cellColors: targetCellColors, cellComments: targetCellComments } }
  );

  const rowsToRemove = new Map();
  matchingRows.forEach((match) => {
    if (match.sheetKey === sheetKey) return;
    if (!rowsToRemove.has(match.sheetKey)) rowsToRemove.set(match.sheetKey, new Set());
    rowsToRemove.get(match.sheetKey).add(match.rowIndex);
  });
  for (const [sourceKey, indexes] of rowsToRemove) {
    const sourceMonth = months.find((month) => month.sheetKey === sourceKey);
    const remainingRows = sourceMonth.rows.filter((_, index) => !indexes.has(index));
    const firstChangedIndex = Math.min.apply(null, Array.from(indexes));
    if (remainingRows.length > firstChangedIndex) {
      const sourceTotals = calculateCumulativeTotals(remainingRows, firstChangedIndex);
      sourceTotals.forEach((total) => {
        remainingRows[total.rowIndex][8] = total.value;
      });
    }
    const remainingCellColors = reindexCellMetadata(sourceMonth.cellColors, indexes);
    const remainingCellComments = reindexCellMetadata(sourceMonth.cellComments, indexes);
    await SalesMonth.updateOne(
      { sheetKey: sourceKey },
      { $set: { rows: remainingRows, cellColors: remainingCellColors, cellComments: remainingCellComments } }
    );
  }

  return { sheetKey, label: monthInfo.label, rowIndex, updated: matchingRows.length > 0 };
}

async function syncSalesRegisterForSave(req) {
  if (!req.body || req.body.syncSalesRegister !== true) return null;
  try {
    return await syncSalesRegisterEntry(req.body);
  } catch (error) {
    console.error("Challan was saved, but its Excel Data entry could not be updated:", error);
    const syncError = new Error("Challan was saved, but its Excel Data entry could not be updated. Click Save challan again to retry.");
    syncError.statusCode = 503;
    syncError.code = "SALES_SYNC_FAILED";
    throw syncError;
  }
}

app.get("/excel-data", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const storedMonths = await SalesMonth.find().select("sheetKey label").lean();
    const months = storedMonths
      .sort((left, right) => compareSalesMonths(left.sheetKey, right.sheetKey))
      .map((month) => ({ key: month.sheetKey, label: month.label }));
    const storedArchives = await WorkbookArchive.find().select("sheetKey label").lean();
    const sheets = [
      { key: "ALL-SALES", label: "All monthly sales" },
      ...months,
      ...storedArchives.map((sheet) => ({ key: sheet.sheetKey, label: sheet.label }))
    ];
    const requestedSheet = typeof req.query.sheet === "string"
      ? req.query.sheet
      : typeof req.query.month === "string" ? req.query.month : "";
    if (requestedSheet && !sheets.some((sheet) => sheet.key === requestedSheet)) {
      return res.status(404).send("That workbook register is not available.");
    }

    res.render("excel-data", {
      sheets,
      selectedSheet: requestedSheet || months[months.length - 1].key
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/excel-data", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const sheetKey = typeof req.query.sheet === "string"
      ? req.query.sheet
      : typeof req.query.month === "string" ? req.query.month : "";
    if (!sheetKey) return res.status(400).json({ error: "Select a workbook register." });
    const dateRange = parseDateRange(req.query);
    if (dateRange.error) return res.status(400).json({ error: dateRange.error });
    const register = await getWorkbookRegister(sheetKey, dateRange);
    if (!register) return res.status(404).json({ error: "That workbook register is not available." });
    return res.json({
      ...register,
      month: register.sheet,
      dateRange: { from: dateRange.from, to: dateRange.to }
    });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/excel-data/query", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const body = req.body || {};
    const sheetKey = typeof body.sheet === "string" ? body.sheet : "";
    if (!sheetKey) return res.status(400).json({ error: "Select a workbook register." });
    const page = Number(body.page);
    if (!Number.isSafeInteger(page) || page < 0) {
      return res.status(400).json({ error: "Enter a valid workbook page." });
    }
    if (typeof body.search !== "undefined" &&
      (typeof body.search !== "string" || body.search.length > 500)) {
      return res.status(400).json({ error: "Search text must be 500 characters or fewer." });
    }
    const dateRange = parseDateRange(body);
    if (dateRange.error) return res.status(400).json({ error: dateRange.error });

    const register = await getWorkbookRegister(sheetKey, dateRange);
    if (!register) return res.status(404).json({ error: "That workbook register is not available." });
    return res.json({
      ...queryRegister(register, {
        page,
        search: body.search || "",
        filters: body.filters || []
      }),
      month: register.sheet,
      dateRange: { from: dateRange.from, to: dateRange.to }
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/excel-data/column-values", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const sheetKey = typeof req.query.sheet === "string" ? req.query.sheet : "";
    if (!sheetKey) return res.status(400).json({ error: "Select a workbook register." });
    const dateRange = parseDateRange(req.query);
    if (dateRange.error) return res.status(400).json({ error: dateRange.error });
    const columnIndex = Number(req.query.columnIndex);
    const register = await getWorkbookRegister(sheetKey, dateRange);
    if (!register) return res.status(404).json({ error: "That workbook register is not available." });
    return res.json({
      values: getColumnValues(register, columnIndex),
      columnIndex
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/excel-data/download", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const sheetKey = typeof req.query.sheet === "string"
      ? req.query.sheet
      : typeof req.query.month === "string" ? req.query.month : "";
    if (!sheetKey) return res.status(400).send("Select a workbook register.");
    const dateRange = parseDateRange(req.query);
    if (dateRange.error) return res.status(400).send(dateRange.error);
    const register = await getWorkbookRegister(sheetKey, dateRange);
    if (!register) return res.status(404).send("That workbook register is not available.");
    const workbook = await createSalesWorkbookBuffer(
      sheetKey,
      register.rows,
      register.columns,
      register.cellColors,
      register.cellComments
    );
    const rangeName = dateRange.active ? `-${dateRange.from || "start"}-to-${dateRange.to || "end"}` : "";
    const filename = `${sheetKey}${rangeName}`.replace(/[^A-Z0-9_-]/gi, "-");
    res.set({
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="SALES-${filename}.xlsx"`
    });
    return res.send(workbook);
  } catch (error) {
    return next(error);
  }
});

app.get("/excel-data/export", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const months = await SalesMonth.find().select("sheetKey label rows cellColors cellComments").lean();
    months.sort((left, right) => compareSalesMonths(left.sheetKey, right.sheetKey));
    const archiveSheets = await WorkbookArchive.find().select("sheetKey label columns rows cellColors cellComments").lean();
    const workbook = await createFullWorkbookBuffer(months, archiveSheets);
    res.set({
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="SALES-all-registers.xlsx"'
    });
    return res.send(workbook);
  } catch (error) {
    return next(error);
  }
});

app.post(
  "/api/excel-data/import",
  requireDatabase,
  express.raw({
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    limit: "25mb"
  }),
  async (req, res, next) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({ error: "Select a non-empty .xlsx workbook to import." });
    }

    let workbookData;
    try {
      workbookData = await parseWorkbookBuffer(req.body);
    } catch (error) {
      return res.status(400).json({ error: `The workbook could not be imported: ${error.message}` });
    }

    try {
      await SalesMonth.init();
      await WorkbookArchive.init();
      const monthOperations = workbookData.months.map((month) => ({
        updateOne: {
          filter: { sheetKey: month.sheetKey },
          update: {
            $set: {
              sheetKey: month.sheetKey,
              label: month.label,
              rows: month.rows,
              cellColors: month.cellColors || {},
              cellComments: month.cellComments || {}
            }
          },
          upsert: true
        }
      }));
      const archiveOperations = workbookData.archiveSheets.map((sheet) => ({
        updateOne: {
          filter: { sheetKey: sheet.sheetKey },
          update: {
            $set: {
              sheetKey: sheet.sheetKey,
              label: sheet.label,
              columns: sheet.columns,
              rows: sheet.rows,
              cellColors: sheet.cellColors || {},
              cellComments: sheet.cellComments || {}
            }
          },
          upsert: true
        }
      }));
      await SalesMonth.bulkWrite(monthOperations);
      await WorkbookArchive.bulkWrite(archiveOperations);
      return res.json({
        imported: {
          monthlyRegisters: workbookData.months.length,
          monthlyRows: workbookData.months.reduce((sum, month) => sum + month.rows.length, 0),
          archivedRegisters: workbookData.archiveSheets.length,
          archivedRows: workbookData.archiveSheets.reduce((sum, sheet) => sum + sheet.rows.length, 0)
        }
      });
    } catch (error) {
      return next(error);
    }
  }
);

app.put("/api/excel-data/:month/:rowIndex", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const rowIndex = Number(req.params.rowIndex);
    if (!Number.isSafeInteger(rowIndex) || rowIndex < 0) {
      return res.status(400).json({ error: "Invalid sales row number." });
    }
    const validationError = validateSalesRow(req.body && req.body.cells);
    if (validationError) return res.status(400).json({ error: validationError });

    const month = await SalesMonth.findOne({ sheetKey: req.params.month }).select("rows").lean();
    if (!month) return res.status(404).json({ error: "That month is not available in the sales workbook." });
    if (rowIndex >= month.rows.length) return res.status(404).json({ error: "That sales row does not exist." });

    const updatedCells = req.body.cells.slice();
    const updateFields = { [`rows.${rowIndex}`]: updatedCells };
    if (updatedCells[7] !== month.rows[rowIndex][7]) {
      try {
        const rowsForTotals = month.rows.slice();
        rowsForTotals[rowIndex] = updatedCells;
        const totals = calculateCumulativeTotals(rowsForTotals, rowIndex);
        updatedCells[8] = totals[0].value;
        totals.slice(1).forEach((total) => {
          updateFields[`rows.${total.rowIndex}.8`] = total.value;
        });
      } catch (error) {
        return res.status(400).json({ error: error.message });
      }
    } else {
      updatedCells[8] = month.rows[rowIndex][8];
    }

    const result = await SalesMonth.updateOne(
      { sheetKey: req.params.month },
      { $set: updateFields }
    );
    if (!result.matchedCount) return res.status(404).json({ error: "That month is not available in the sales workbook." });
    return res.json({ saved: true, rowIndex });
  } catch (error) {
    return next(error);
  }
});

app.put("/api/excel-data/colors", requireDatabase, async (req, res, next) => {
  try {
    const color = req.body && req.body.color;
    const requestedCells = req.body && req.body.cells;
    if (!Object.prototype.hasOwnProperty.call(CELL_FILL_COLORS, color)) {
      return res.status(400).json({ error: "Choose green, red, yellow, or white." });
    }
    if (!Array.isArray(requestedCells) || requestedCells.length < 1 || requestedCells.length > 1000) {
      return res.status(400).json({ error: "Select between 1 and 1000 cells." });
    }

    const groupedCells = new Map();
    const uniqueCells = new Set();
    for (const cell of requestedCells) {
      if (!cell || typeof cell.sheetKey !== "string" || cell.sheetKey.length > 40 ||
        !Number.isSafeInteger(cell.rowIndex) || cell.rowIndex < 0 ||
        !Number.isSafeInteger(cell.columnIndex) || cell.columnIndex < 0) {
        return res.status(400).json({ error: "The selected cell reference is invalid." });
      }
      const uniqueKey = `${cell.sheetKey}:${cell.rowIndex}:${cell.columnIndex}`;
      if (uniqueCells.has(uniqueKey)) continue;
      uniqueCells.add(uniqueKey);
      if (!groupedCells.has(cell.sheetKey)) groupedCells.set(cell.sheetKey, []);
      groupedCells.get(cell.sheetKey).push(cell);
    }

    await ensureSalesWorkbookImported();
    const sheetKeys = Array.from(groupedCells.keys());
    const [months, archives] = await Promise.all([
      SalesMonth.find({ sheetKey: { $in: sheetKeys } }).select("sheetKey rows").lean(),
      WorkbookArchive.find({ sheetKey: { $in: sheetKeys } }).select("sheetKey columns rows").lean()
    ]);
    const monthByKey = new Map(months.map((month) => [month.sheetKey, month]));
    const archiveByKey = new Map(archives.map((archive) => [archive.sheetKey, archive]));

    for (const [sheetKey, cells] of groupedCells) {
      const month = monthByKey.get(sheetKey);
      const archive = archiveByKey.get(sheetKey);
      const record = month || archive;
      if (!record) return res.status(404).json({ error: "A selected workbook register no longer exists." });
      const columnCount = month ? COLUMNS.length : archive.columns.length;
      for (const cell of cells) {
        if (cell.rowIndex >= record.rows.length || cell.columnIndex >= columnCount) {
          return res.status(400).json({ error: "A selected cell is outside the workbook register." });
        }
      }
    }

    const operations = (groups) => Array.from(groups.entries()).map(([sheetKey, cells]) => {
      const updates = {};
      cells.forEach((cell) => {
        updates[`cellColors.${cell.rowIndex}_${cell.columnIndex}`] = color;
      });
      return { updateOne: { filter: { sheetKey }, update: { $set: updates } } };
    });
    const monthOperations = operations(new Map(Array.from(groupedCells).filter(([sheetKey]) => monthByKey.has(sheetKey))));
    const archiveOperations = operations(new Map(Array.from(groupedCells).filter(([sheetKey]) => archiveByKey.has(sheetKey))));
    await Promise.all([
      monthOperations.length ? SalesMonth.bulkWrite(monthOperations) : Promise.resolve(),
      archiveOperations.length ? WorkbookArchive.bulkWrite(archiveOperations) : Promise.resolve()
    ]);
    return res.json({ saved: true, color, cellCount: uniqueCells.size });
  } catch (error) {
    return next(error);
  }
});

app.put("/api/excel-data/comments", requireDatabase, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (typeof body.sheetKey !== "string" || body.sheetKey.length > 40 ||
      !Number.isSafeInteger(body.rowIndex) || body.rowIndex < 0 ||
      !Number.isSafeInteger(body.columnIndex) || body.columnIndex < 0 ||
      (typeof body.comment !== "string" && body.comment !== null)) {
      return res.status(400).json({ error: "The selected cell or comment is invalid." });
    }

    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    if (comment.length > 5000) {
      return res.status(400).json({ error: "Comments must be 5000 characters or fewer." });
    }

    await ensureSalesWorkbookImported();
    const [month, archive] = await Promise.all([
      SalesMonth.findOne({ sheetKey: body.sheetKey }).select("rows").lean(),
      WorkbookArchive.findOne({ sheetKey: body.sheetKey }).select("columns rows").lean()
    ]);
    const record = month || archive;
    if (!record) return res.status(404).json({ error: "That workbook register is not available." });
    const columnCount = month ? COLUMNS.length : archive.columns.length;
    if (body.rowIndex >= record.rows.length || body.columnIndex >= columnCount) {
      return res.status(400).json({ error: "The selected cell is outside the workbook register." });
    }

    const model = month ? SalesMonth : WorkbookArchive;
    const commentPath = `cellComments.${body.rowIndex}_${body.columnIndex}`;
    const update = comment
      ? { $set: { [commentPath]: comment } }
      : { $unset: { [commentPath]: "" } };
    const result = await model.updateOne({ sheetKey: body.sheetKey }, update);
    if (!result.matchedCount) return res.status(404).json({ error: "That workbook register is no longer available." });
    return res.json({ saved: true, deleted: !comment });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/excel-data/:month/rows", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const month = await SalesMonth.findOneAndUpdate(
      { sheetKey: req.params.month },
      { $push: { rows: new Array(COLUMNS.length).fill("") } },
      { new: true, projection: { rows: 1 } }
    );
    if (!month) return res.status(404).json({ error: "That month is not available in the sales workbook." });
    return res.status(201).json({ rowIndex: month.rows.length - 1 });
  } catch (error) {
    return next(error);
  }
});

app.get("/challans", requireDatabase, async (req, res, next) => {
  try {
    const filter = {};
    const filters = {
      challanNo: typeof req.query.challanNo === "string" ? req.query.challanNo.trim().slice(0, 40) : "",
      customer: typeof req.query.customer === "string" ? req.query.customer.trim().slice(0, 120) : "",
      site: typeof req.query.site === "string" ? req.query.site.trim().slice(0, 120) : "",
      from: typeof req.query.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : "",
      to: typeof req.query.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : ""
    };

    if (filters.from || filters.to) {
      filter["data.date"] = {};
      if (filters.from) filter["data.date"].$gte = filters.from;
      if (filters.to) filter["data.date"].$lte = filters.to;
    }

    if (filters.challanNo) filter["data.challanNo"] = new RegExp(escapedRegex(filters.challanNo), "i");
    if (filters.customer) filter["data.customer"] = new RegExp(escapedRegex(filters.customer), "i");
    if (filters.site) filter["data.site"] = new RegExp(escapedRegex(filters.site), "i");

    const challans = await Challan.find(filter).sort({ createdAt: -1 }).lean();
    const isExcelData = req.path === "/excel-data";
    res.render("history", {
      challans,
      filters,
      pageTitle: isExcelData ? "Excel Data" : "Preview challans",
      pageDescription: isExcelData
        ? "Browse saved challan records in a spreadsheet-style view."
        : "Browse all saved challans. Open any record to review or reprint it."
    });
  } catch (error) {
    next(error);
  }
});

app.get("/challans/:id", requireDatabase, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send("Challan not found.");
    const record = await Challan.findById(req.params.id).lean();
    if (!record) return res.status(404).send("Challan not found.");
    const snapshot = getSnapshot(record);
    return res.render("index", {
      company: snapshot.company,
      challan: snapshot.challan,
      recordId: String(record._id),
      status: record.status
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/batches/search", requireDatabase, async (req, res, next) => {
  try {
    const batchNo = typeof req.query.batchNo === "string" ? req.query.batchNo.trim() : "";
    if (!batchNo || batchNo.length > 40) {
      return res.status(400).json({ error: "Enter a batch number to search." });
    }

    const matchingChallans = await Challan.find({ "data.batchNo": batchNo }).select("_id").lean();
    if (!matchingChallans.length) {
      return res.status(404).json({ error: "No saved challan found with that batch number." });
    }

    const batch = await Batch.findOne({
      challanId: { $in: matchingChallans.map(function (challan) { return challan._id; }) }
    }).sort({ createdAt: -1, _id: -1 }).lean();
    if (!batch) {
      return res.status(404).json({ error: "No saved batch report found with that batch number." });
    }

    const challan = await Challan.findById(batch.challanId).select("data").lean();
    if (!challan) return res.status(404).json({ error: "The challan for this batch report no longer exists." });
    return res.json({ batch, challan: challan.data });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/batches/calculate-recipe", (req, res) => {
  try {
    return res.json(calculateRecipeFromTargets(req.body));
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, fields: error.fields });
    }
    return sendApiError(res, error);
  }
});

app.post("/api/batches/calculate-targets", (req, res) => {
  try {
    return res.json(calculateTargetsFromRecipes(req.body));
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, fields: error.fields });
    }
    return sendApiError(res, error);
  }
});

app.get("/api/batches/navigation", requireDatabase, async (req, res, next) => {
  try {
    const currentId = typeof req.query.currentId === "string" ? req.query.currentId.trim() : "";
    if (currentId && !mongoose.isValidObjectId(currentId)) {
      return res.status(400).json({ error: "Invalid challan identifier." });
    }

    const current = currentId
      ? await Batch.findOne({ challanId: currentId }).select("_id challanId createdAt").lean()
      : null;
    if (!current) {
      const previous = await Batch.findOne().sort({ createdAt: -1, _id: -1 }).select("challanId").lean();
      return res.json({ previousId: previous ? String(previous.challanId) : "", nextId: "" });
    }

    const [previous, nextBatch] = await Promise.all([
      Batch.findOne({
        $or: [
          { createdAt: { $lt: current.createdAt } },
          { createdAt: current.createdAt, _id: { $lt: current._id } }
        ]
      }).sort({ createdAt: -1, _id: -1 }).select("challanId").lean(),
      Batch.findOne({
        $or: [
          { createdAt: { $gt: current.createdAt } },
          { createdAt: current.createdAt, _id: { $gt: current._id } }
        ]
      }).sort({ createdAt: 1, _id: 1 }).select("challanId").lean()
    ]);

    return res.json({
      previousId: previous ? String(previous.challanId) : "",
      nextId: nextBatch ? String(nextBatch.challanId) : ""
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/batches/:challanId", requireDatabase, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.challanId)) {
      return res.status(400).json({ error: "Invalid challan identifier." });
    }
    const challan = await Challan.findById(req.params.challanId).select("_id data").lean();
    if (!challan) return res.status(404).json({ error: "Challan not found." });
    const batch = await Batch.findOne({ challanId: challan._id }).lean();
    return res.json({ batch, challan: challan.data });
  } catch (error) {
    return next(error);
  }
});

app.put("/api/batches/:challanId", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.challanId)) {
      return res.status(400).json({ error: "Invalid challan identifier." });
    }
    const challan = await Challan.findById(req.params.challanId).select("_id data").lean();
    if (!challan) return res.status(404).json({ error: "Challan not found." });
    if (!challan.data.batchNo) {
      return res.status(400).json({ error: "Save a Batch No. on the challan before saving its batch report." });
    }

    const batchPayload = req.body && req.body.data;
    const sourceIngredients = batchPayload && Array.isArray(batchPayload.ingredients)
      ? batchPayload.ingredients
      : [];
    const generatedTargets = calculateTargetsFromRecipes({
      batchSize: batchPayload && batchPayload.header && batchPayload.header.batchSize,
      recipes: sourceIngredients.map((ingredient) => ({
        name: ingredient && ingredient.name,
        value: ingredient && ingredient.recipe
      }))
    });
    const data = parseBatchPayload(Object.assign({}, batchPayload, {
      ingredients: sourceIngredients.map((ingredient, index) => Object.assign({}, ingredient, {
        target: generatedTargets.targets[index].value
      }))
    }));
    const batch = await Batch.findOneAndUpdate(
      { challanId: challan._id },
      { $set: { data } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.json({ batch });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "The batch report changed while saving. Reload and try again." });
    }
    return sendApiError(res, error);
  }
});

app.get("/api/challans/summary", requireDatabase, async (req, res, next) => {
  try {
    const orderRef = typeof req.query.orderRef === "string" ? req.query.orderRef.trim() : "";
    const batchQty = Number(req.query.batchQty);
    if (!orderRef || !Number.isFinite(batchQty) || batchQty <= 0 || !/^\d+(?:\.\d{1,2})?$/.test(String(req.query.batchQty))) {
      return res.status(400).json({ error: "Enter an order reference and a valid batch quantity." });
    }
    const priorQty = await getIssuedQuantity(orderRef);
    return res.json({
      cumulativeQty: (Math.round(priorQty * 100) + Math.round(batchQty * 100)) / 100,
      priorQty
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/challans/next-number", requireDatabase, async (req, res, next) => {
  try {
    await ensureSalesWorkbookImported();
    const monthlyRegisters = await SalesMonth.find().select("sheetKey rows").lean();
    monthlyRegisters.sort((left, right) => compareSalesMonths(left.sheetKey, right.sheetKey));
    let latestExcelChallanNo = "";
    for (let monthIndex = monthlyRegisters.length - 1; monthIndex >= 0 && !latestExcelChallanNo; monthIndex -= 1) {
      const rows = monthlyRegisters[monthIndex].rows || [];
      for (let rowIndex = rows.length - 1; rowIndex >= 0; rowIndex -= 1) {
        const row = rows[rowIndex];
        const challanNo = String(row[2] || "").trim();
        const partyName = String(row[3] || "").trim();
        if (partyName && /\d+$/.test(challanNo)) {
          latestExcelChallanNo = challanNo;
          break;
        }
      }
    }

    const challanNo = await getNextChallanNumber(Challan, latestExcelChallanNo);
    return res.json({ challanNo, date: getCurrentPlantDate() });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/challans/search", requireDatabase, async (req, res, next) => {
  try {
    const challanNo = typeof req.query.challanNo === "string" ? req.query.challanNo.trim() : "";
    if (!challanNo || challanNo.length > 40) {
      return res.status(400).json({ error: "Enter a challan number to search." });
    }

    const record = await Challan.findOne({ "data.challanNo": challanNo }).lean();
    if (!record) return res.status(404).json({ error: "No saved challan found with that number." });

    return res.json(getSnapshot(record));
  } catch (error) {
    return next(error);
  }
});

app.get("/api/challans/suggestions", requireDatabase, async (req, res, next) => {
  try {
    const fieldPaths = {
      customer: "data.customer",
      orderRef: "data.orderRef",
      batchNo: "data.batchNo",
      work: "data.work",
      site: "data.site",
      actualGrade: "data.actualGrade",
      grade: "data.grade",
      methodOfPouring: "data.methodOfPouring",
      vehicle: "data.vehicle",
      slumpPlant: "data.slumpPlant",
      driver: "data.driver",
      bhai: "data.bhai",
      slumpSite: "data.slumpSite",
      cement: "data.cement",
      minCement: "data.minCement",
      maxAgg: "data.maxAgg",
      wcRatio: "data.wcRatio",
      temperature: "data.temperature",
      settingTime: "data.settingTime",
      admixtureType: "data.admixtureType",
      admixtureName: "data.admixtureName",
      buyerAddition: "data.buyerAddition",
      supplierAddition: "data.supplierAddition",
      pourLocation: "data.pourLocation",
      remarks: "data.remarks"
    };
    const field = typeof req.query.field === "string" ? req.query.field : "";
    const fieldPath = Object.prototype.hasOwnProperty.call(fieldPaths, field) ? fieldPaths[field] : "";
    if (!fieldPath) return res.status(400).json({ error: "Choose a supported text field." });

    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
    if (query.length < 2) return res.json({ suggestions: [] });

    await ensureSalesWorkbookImported();
    const searchPattern = `${field === "grade" ? "" : "^"}${escapedRegex(query)}`;
    const prefix = new RegExp(searchPattern, "i");
    const vehicleValue = field === "driver" && typeof req.query.vehicle === "string"
      ? req.query.vehicle.trim().slice(0, 40)
      : "";
    const monthlyColumn = { customer: 3, site: 4, grade: 6, methodOfPouring: 11 }[field];
    const archiveHeaders = {
      customer: ["PARTY NAME", "CUSTOMER", "CUSTOMER NAME"],
      site: ["SITE LOCATION", "SITE"],
      grade: ["CHALLAN GRADE", "GRADE OF CONCRETE", "GRADE"],
      methodOfPouring: ["METHOD OF POURING"]
    }[field];
    const monthlyCell = Number.isInteger(monthlyColumn) ? { $arrayElemAt: ["$rows", monthlyColumn] } : null;
    const limitStages = field === "grade" ? [] : [{ $limit: 10 }];
    const savedOptionType = field === "grade" || field === "vehicle" ? field : "";
    const challanMatch = { [fieldPath]: prefix };
    if (vehicleValue) {
      challanMatch["data.vehicle"] = new RegExp(`^${escapedRegex(vehicleValue)}$`, "i");
    }

    const [challanMatches, monthlyMatches, archiveSheets, savedOptionMatches, associatedVehicle] = await Promise.all([
      field === "vehicle" || (field === "driver" && vehicleValue) ? [] : Challan.aggregate([
        { $match: challanMatch },
        { $group: { _id: "$" + fieldPath, lastUsed: { $max: "$updatedAt" } } },
        { $sort: { lastUsed: -1, _id: 1 } },
        ...limitStages
      ]),
      monthlyCell ? SalesMonth.aggregate([
          { $unwind: "$rows" },
          {
            $match: {
              $expr: {
                $regexMatch: {
                  input: { $ifNull: [monthlyCell, ""] },
                  regex: searchPattern,
                  options: "i"
                }
              }
            }
          },
          { $group: { _id: monthlyCell } },
          { $sort: { _id: 1 } },
          ...limitStages
        ]) : [],
        archiveHeaders ? WorkbookArchive.find().select("sheetKey columns").lean() : [],
        savedOptionType === "grade"
          ? ensureSavedGradesMigrated().then(() =>
            Grade.find({ value: prefix }).select("value").lean()
          )
          : savedOptionType === "vehicle"
            ? ensureVehicleMasterMigrated().then(() =>
              Vehicle.find({ value: prefix }).select("value").lean()
            )
          : savedOptionType
            ? SavedOption.find({ type: savedOptionType, value: prefix }).select("value").lean()
          : Promise.resolve([]),
        vehicleValue
          ? ensureVehicleMasterMigrated().then(() =>
            Vehicle.findOne({ normalizedValue: vehicleValue.toLowerCase() }).select("drivers").lean()
          )
          : Promise.resolve(null)
    ]);

    const archiveMatches = await Promise.all(archiveSheets.map(async (sheet) => {
      const columnIndex = sheet.columns.findIndex((column) =>
        archiveHeaders.includes(String(column).trim().toUpperCase())
      );
      if (columnIndex < 0) return [];
      const archiveCell = { $arrayElemAt: ["$rows.cells", columnIndex] };
      return WorkbookArchive.aggregate([
        { $match: { sheetKey: sheet.sheetKey } },
        { $unwind: "$rows" },
        {
          $match: {
            $expr: {
              $regexMatch: {
                input: { $ifNull: [archiveCell, ""] },
                regex: searchPattern,
                options: "i"
              }
            }
          }
        },
        { $group: { _id: archiveCell } },
        { $sort: { _id: 1 } },
        ...limitStages
      ]);
    }));

    const suggestions = new Set();
    [challanMatches, monthlyMatches, ...archiveMatches].flat().forEach((match) => {
      if (typeof match._id === "string") suggestions.add(match._id);
    });
    savedOptionMatches.forEach((option) => suggestions.add(option.value));
    if (associatedVehicle && Array.isArray(associatedVehicle.drivers)) {
      associatedVehicle.drivers.forEach((driver) => {
        if (typeof driver.name === "string" && prefix.test(driver.name)) {
          suggestions.add(driver.name);
        }
      });
    }

    const matchingSuggestions = Array.from(suggestions);
    if (field === "grade") {
      matchingSuggestions.sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
    }
    return res.json({ suggestions: matchingSuggestions });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/saved-options", requireDatabase, async (req, res, next) => {
  try {
    const type = typeof req.query.type === "string" ? req.query.type : "";
    if (!isSavedOptionType(type)) {
      return res.status(400).json({ error: "Choose Grade, Mix, or Vehicle." });
    }
    if (type === "grade") {
      return res.json({ options: await listSavedGrades() });
    }

    const savedOptions = await SavedOption.find({ type })
      .select(type === "mix" ? "value pouringType" : "value pouringType driver")
      .sort({ value: 1 })
      .lean();
    let historicalOptions;

    if (type === "vehicle") {
      await ensureSalesWorkbookImported();
      const field = `data.${type}`;
      const columnIndex = type === "grade" ? 6 : 5;
      const archiveHeaders = type === "grade"
        ? ["CHALLAN GRADE", "GRADE OF CONCRETE", "GRADE"]
        : ["VEHICLE NO.", "VEHICLE NO", "VEHICLE NUMBER", "VEHICLE"];
      const archivePouringHeaders = ["METHOD OF POURING", "POURING TYPE", "POURING METHOD"];
      const challanProjection = type === "grade"
        ? `${field} data.methodOfPouring`
        : `${field} data.driver`;
      const [records, monthlyMatches, archiveSheets] = await Promise.all([
        Challan.find({ [field]: { $type: "string", $ne: "" } })
          .select(challanProjection)
          .sort({ updatedAt: -1 })
          .lean(),
        SalesMonth.aggregate([
          { $unwind: "$rows" },
          {
            $project: {
              value: {
                $convert: {
                  input: { $arrayElemAt: ["$rows", columnIndex] },
                  to: "string",
                  onError: "",
                  onNull: ""
                }
              },
              pouringType: type === "grade" ? {
                $convert: {
                  input: { $arrayElemAt: ["$rows", 11] },
                  to: "string",
                  onError: "",
                  onNull: ""
                }
              } : ""
            }
          },
          {
            $project: {
              value: { $trim: { input: "$value" } },
              pouringType: { $trim: { input: "$pouringType" } }
            }
          },
          { $match: { value: { $ne: "" } } },
          { $group: { _id: { value: "$value", pouringType: "$pouringType" } } },
          { $sort: { "_id.value": 1, "_id.pouringType": 1 } }
        ]),
        WorkbookArchive.find().select("sheetKey columns").lean()
      ]);
      const archiveMatches = await Promise.all(archiveSheets.map(async (sheet) => {
        const archiveColumnIndex = sheet.columns.findIndex((column) =>
          archiveHeaders.includes(String(column).trim().toUpperCase())
        );
        if (archiveColumnIndex < 0) return [];
        const archivePouringIndex = type === "grade"
          ? sheet.columns.findIndex((column) =>
            archivePouringHeaders.includes(String(column).trim().toUpperCase())
          )
          : -1;
        const archiveCell = { $arrayElemAt: ["$rows.cells", archiveColumnIndex] };
        const archivePouringCell = archivePouringIndex >= 0
          ? { $arrayElemAt: ["$rows.cells", archivePouringIndex] }
          : "";
        return WorkbookArchive.aggregate([
          { $match: { sheetKey: sheet.sheetKey } },
          { $unwind: "$rows" },
          {
            $project: {
              value: {
                $convert: {
                  input: archiveCell,
                  to: "string",
                  onError: "",
                  onNull: ""
                }
              },
              pouringType: archivePouringIndex >= 0 ? {
                $convert: {
                  input: archivePouringCell,
                  to: "string",
                  onError: "",
                  onNull: ""
                }
              } : ""
            }
          },
          {
            $project: {
              value: { $trim: { input: "$value" } },
              pouringType: { $trim: { input: "$pouringType" } }
            }
          },
          { $match: { value: { $ne: "" } } },
          { $group: { _id: { value: "$value", pouringType: "$pouringType" } } },
          { $sort: { "_id.value": 1, "_id.pouringType": 1 } }
        ]);
      }));
      historicalOptions = records.map((record) => ({
        value: record.data[type],
        pouringType: type === "grade" ? record.data.methodOfPouring : "",
        driver: type === "grade" ? "" : record.data.driver
      })).concat(
        monthlyMatches.map((match) => ({
          value: match._id.value,
          pouringType: match._id.pouringType,
          driver: ""
        })),
        archiveMatches.flat().map((match) => ({
          value: match._id.value,
          pouringType: match._id.pouringType,
          driver: ""
        }))
      );
    } else {
      const [batches, savedMixes] = await Promise.all([
        Batch.find({ "data.header.recipeName": { $type: "string", $ne: "" } })
          .select("data.header.recipeName")
          .sort({ updatedAt: -1 })
          .lean(),
        SavedMix.find().select("mixName").sort({ mixName: 1 }).lean()
      ]);
      historicalOptions = batches.map((batch) => ({
        value: batch.data.header.recipeName,
        pouringType: "",
        driver: ""
      })).concat(savedMixes.map((mix) => ({
        value: mix.mixName,
        pouringType: "",
        driver: ""
      })));
    }

    const options = mergeSavedOptions(savedOptions, historicalOptions);
    if (type === "mix") options.forEach((option) => { option.driver = ""; });
    return res.json({
      options
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/saved-mixes", requireDatabase, async (req, res, next) => {
  try {
    const skip = req.query.skip === undefined ? 0 : Number(req.query.skip);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (!Number.isSafeInteger(skip) || skip < 0 || skip > 10000000) {
      return res.status(400).json({ error: "The saved Mix page offset is invalid." });
    }
    if (typeof req.query.search !== "undefined" &&
      (typeof req.query.search !== "string" || search.length > 120)) {
      return res.status(400).json({ error: "The saved Mix search must be 120 characters or fewer." });
    }

    const filter = {};
    if (search) {
      const expression = new RegExp(escapedRegex(search), "i");
      filter.$or = [
        { mixName: expression },
        { party: expression },
        { address: expression },
        { date: expression },
        { time: expression }
      ];
    }
    const pageSize = 30;
    const records = await SavedMix.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(pageSize + 1)
      .lean();
    const hasMore = records.length > pageSize;
    const mixes = records.slice(0, pageSize);
    return res.json({
      hasMore,
      nextSkip: skip + mixes.length,
      mixes: mixes.map((mix) => ({
        id: String(mix._id),
        party: mix.party,
        address: mix.address,
        date: mix.date,
        time: mix.time,
        mixName: mix.mixName,
        standardBatchSize: mix.standardBatchSize || "1.000",
        materials: mix.materials
      }))
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/saved-mixes/by-name", requireDatabase, async (req, res, next) => {
  try {
    const mixName = typeof req.query.mixName === "string" ? req.query.mixName.trim() : "";
    if (!mixName || mixName.length > 120) {
      return res.status(400).json({ error: "Enter a Mix name of 120 characters or fewer." });
    }
    const mix = await SavedMix.findOne({
      normalizedName: mixName.toLocaleLowerCase("en-US")
    }).sort({ date: -1, createdAt: -1 }).lean();
    if (!mix) return res.json({ mix: null });
    return res.json({
      mix: {
        id: String(mix._id),
        party: mix.party,
        address: mix.address,
        date: mix.date,
        time: mix.time,
        mixName: mix.mixName,
        standardBatchSize: mix.standardBatchSize || "1.000",
        materials: mix.materials
      }
    });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/saved-mixes", requireDatabase, async (req, res) => {
  try {
    const parsed = parseSavedMix(req.body);
    if (!parsed.ok) {
      return res.status(400).json({ error: "The saved Mix details are invalid.", fields: parsed.errors });
    }
    const mix = await SavedMix.create(parsed.data);
    return res.status(201).json({
      mix: {
        id: String(mix._id),
        party: mix.party,
        address: mix.address,
        date: mix.date,
        time: mix.time,
        mixName: mix.mixName,
        standardBatchSize: mix.standardBatchSize,
        materials: mix.materials
      }
    });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.put("/api/saved-mixes/:id", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Mix design." });
    }
    const parsed = parseSavedMix(req.body);
    if (!parsed.ok) {
      return res.status(400).json({ error: "The saved Mix details are invalid.", fields: parsed.errors });
    }
    const mix = await SavedMix.findByIdAndUpdate(req.params.id, parsed.data, {
      new: true,
      runValidators: true
    });
    if (!mix) return res.status(404).json({ error: "Saved Mix design not found." });
    return res.json({
      mix: {
        id: String(mix._id),
        party: mix.party,
        address: mix.address,
        date: mix.date,
        time: mix.time,
        mixName: mix.mixName,
        standardBatchSize: mix.standardBatchSize,
        materials: mix.materials
      }
    });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.delete("/api/saved-mixes/:id", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Mix design." });
    }
    const mix = await SavedMix.findByIdAndDelete(req.params.id);
    if (!mix) return res.status(404).json({ error: "Saved Mix design not found." });
    return res.json({ deleted: true });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.get("/api/grades", requireDatabase, async (req, res, next) => {
  try {
    return res.json({ options: await listSavedGrades() });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/vehicles", requireDatabase, async (req, res, next) => {
  try {
    await ensureVehicleMasterMigrated();
    const vehicles = await Vehicle.find()
      .select("value defaultDriver drivers")
      .sort({ value: 1 })
      .lean();
    return res.json({ options: vehicles.map(serializeVehicle) });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/vehicles/driver-association", requireDatabase, async (req, res, next) => {
  try {
    const value = typeof req.query.vehicle === "string" ? req.query.vehicle.trim().slice(0, 40) : "";
    if (!value) return res.json({ defaultDriver: "", drivers: [] });
    await ensureVehicleMasterMigrated();
    const vehicle = await Vehicle.findOne({ normalizedValue: value.toLowerCase() })
      .select("defaultDriver drivers")
      .lean();
    return res.json({
      defaultDriver: vehicle ? vehicle.defaultDriver || "" : "",
      drivers: vehicle && Array.isArray(vehicle.drivers)
        ? vehicle.drivers.map((driver) => driver.name)
        : []
    });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/vehicles", requireDatabase, async (req, res) => {
  try {
    if (!req.body || req.body.type !== "vehicle") {
      return res.status(400).json({ error: "Vehicle data is required." });
    }
    const optionData = parseSavedOptionPayload(req.body);
    const vehicle = await saveVehicleAssociation(optionData.value, optionData.driver);
    return res.status(201).json({ option: serializeVehicle(vehicle) });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.put("/api/vehicles/:id", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Vehicle." });
    }
    const optionData = parseSavedOptionPayload({
      type: "vehicle",
      value: req.body && req.body.value
    });
    await ensureVehicleMasterMigrated();
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ error: "Saved Vehicle was not found." });

    const duplicate = await Vehicle.exists({
      _id: { $ne: vehicle._id },
      normalizedValue: optionData.normalizedValue
    });
    if (duplicate) return res.status(409).json({ error: "That vehicle number already exists." });

    vehicle.value = optionData.value;
    vehicle.normalizedValue = optionData.normalizedValue;
    await vehicle.save();
    return res.json({ option: serializeVehicle(vehicle) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "That vehicle number already exists." });
    }
    return sendApiError(res, error);
  }
});

app.delete("/api/vehicles/:id", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Vehicle." });
    }
    await ensureVehicleMasterMigrated();
    const vehicle = await Vehicle.findByIdAndDelete(req.params.id).select("_id");
    if (!vehicle) return res.status(404).json({ error: "Saved Vehicle was not found." });
    return res.json({ deleted: true });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.put("/api/vehicles/:id/drivers", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Vehicle." });
    }
    const currentDriver = req.body && req.body.currentDriver;
    if (typeof currentDriver !== "string" || !currentDriver.trim() || currentDriver.trim().length > 100) {
      return res.status(400).json({ error: "Choose a valid associated driver." });
    }
    await ensureVehicleMasterMigrated();
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ error: "Saved Vehicle was not found." });
    const optionData = parseSavedOptionPayload({
      type: "vehicle",
      value: vehicle.value,
      driver: req.body && req.body.driver
    });
    if (!optionData.driver) return res.status(400).json({ error: "Enter a driver name." });

    const updated = renameVehicleDriver(
      vehicle.drivers,
      currentDriver,
      optionData.driver,
      vehicle.defaultDriver
    );
    vehicle.drivers = updated.drivers;
    vehicle.defaultDriver = updated.defaultDriver;
    await vehicle.save();
    return res.json({ option: serializeVehicle(vehicle) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "That driver is already associated with this vehicle." });
    }
    return sendApiError(res, error);
  }
});

app.delete("/api/vehicles/:id/drivers", requireDatabase, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid saved Vehicle." });
    }
    const driver = req.body && req.body.driver;
    if (typeof driver !== "string" || !driver.trim() || driver.trim().length > 100) {
      return res.status(400).json({ error: "Choose a valid associated driver." });
    }
    await ensureVehicleMasterMigrated();
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ error: "Saved Vehicle was not found." });

    const updated = removeVehicleDriver(vehicle.drivers, driver, vehicle.defaultDriver);
    vehicle.drivers = updated.drivers;
    vehicle.defaultDriver = updated.defaultDriver;
    await vehicle.save();
    return res.json({ option: serializeVehicle(vehicle) });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.post("/api/grades", requireDatabase, createGradeRecord);
app.put("/api/grades/:id", requireDatabase, updateGradeRecord);
app.delete("/api/grades/:id", requireDatabase, deleteGradeRecord);

app.post("/api/saved-options", requireDatabase, async (req, res) => {
  try {
    if (req.body && req.body.type === "grade") {
      return createGradeRecord(req, res);
    }
    const optionData = parseSavedOptionPayload(req.body);
    if (optionData.type === "vehicle") {
      const vehicle = await saveVehicleAssociation(optionData.value, optionData.driver);
      return res.status(201).json({ option: serializeVehicle(vehicle) });
    }
    const option = await SavedOption.create(optionData);
    return res.status(201).json({
      option: { value: option.value, driver: option.driver }
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "That value already exists in this category." });
    }
    return sendApiError(res, error);
  }
});

app.put("/api/saved-options/:id", requireDatabase, updateGradeRecord);

app.get("/api/challans/navigation", requireDatabase, async (req, res, next) => {
  try {
    const currentId = typeof req.query.currentId === "string" ? req.query.currentId.trim() : "";
    if (!currentId) {
      const previous = await Challan.findOne().sort({ createdAt: -1, _id: -1 }).select("_id").lean();
      return res.json({ previousId: previous ? String(previous._id) : "", nextId: "" });
    }
    if (!mongoose.isValidObjectId(currentId)) {
      return res.status(400).json({ error: "Invalid challan id." });
    }

    const current = await Challan.findById(currentId).select("_id createdAt").lean();
    if (!current) return res.status(404).json({ error: "Challan not found." });

    const [previous, nextChallan] = await Promise.all([
      Challan.findOne({
        $or: [
          { createdAt: { $lt: current.createdAt } },
          { createdAt: current.createdAt, _id: { $lt: current._id } }
        ]
      }).sort({ createdAt: -1, _id: -1 }).select("_id").lean(),
      Challan.findOne({
        $or: [
          { createdAt: { $gt: current.createdAt } },
          { createdAt: current.createdAt, _id: { $gt: current._id } }
        ]
      }).sort({ createdAt: 1, _id: 1 }).select("_id").lean()
    ]);

    return res.json({
      previousId: previous ? String(previous._id) : "",
      nextId: nextChallan ? String(nextChallan._id) : ""
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/challans", requireDatabase, async (req, res, next) => {
  try {
    const challans = await Challan.find().sort({ createdAt: -1 }).limit(100).select("data status issuedAt createdAt").lean();
    return res.json({ challans });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/challans", requireDatabase, async (req, res) => {
  try {
    const data = parseChallanPayload(req.body);
    const priorQty = await getIssuedQuantity(data.orderRef);
    data.cumulativeQty = (Math.round(priorQty * 100) + Math.round(data.batchQty * 100)) / 100;

    const existing = await Challan.findOne({ "data.challanNo": data.challanNo });
    if (existing) {
      if (existing.status !== "Draft") {
        return res.status(409).json({
          error: "This challan number belongs to an issued challan and cannot be overwritten.",
          code: "ISSUED_LOCKED"
        });
      }
      existing.data = data;
      await existing.save();
      await saveVehicleAssociation(data.vehicle, data.driver);
      const salesEntry = await syncSalesRegisterForSave(req);
      return res.json({ challan: existing, ...(salesEntry ? { salesEntry } : {}) });
    }

    const challan = await Challan.create({ data, status: "Draft" });
    await saveVehicleAssociation(data.vehicle, data.driver);
    const salesEntry = await syncSalesRegisterForSave(req);
    return res.status(201).json({ challan, ...(salesEntry ? { salesEntry } : {}) });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.put("/api/challans/:id", requireDatabase, async (req, res) => {
  try {
    const data = parseChallanPayload(req.body);
    const challan = await Challan.findById(req.params.id);
    if (!challan) return res.status(404).json({ error: "Challan not found." });
    if (challan.status !== "Draft") {
      return res.status(409).json({ error: "Issued challans are locked and cannot be overwritten.", code: "ISSUED_LOCKED" });
    }

    const priorQty = await getIssuedQuantity(data.orderRef);
    data.cumulativeQty = (Math.round(priorQty * 100) + Math.round(data.batchQty * 100)) / 100;
    challan.data = data;
    await challan.save();
    await saveVehicleAssociation(data.vehicle, data.driver);
    const salesEntry = await syncSalesRegisterForSave(req);
    return res.json({ challan, ...(salesEntry ? { salesEntry } : {}) });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.delete("/api/challans/:id", requireDatabase, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid challan identifier." });
    }

    const deleted = await Challan.findByIdAndDelete(req.params.id).select("_id");
    if (!deleted) return res.status(404).json({ error: "Challan not found." });
    await Batch.deleteOne({ challanId: deleted._id });
    return res.json({ deletedId: String(deleted._id) });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/challans/:id/issue", requireDatabase, async (req, res) => {
  try {
    const queuedChallan = await Challan.findById(req.params.id);
    if (!queuedChallan) return res.status(404).json({ error: "Challan not found." });

    const issuanceLockKey = queuedChallan.data.orderRef || String(queuedChallan._id);
    return await withOrderIssuanceLock(issuanceLockKey, async () => {
      const challan = await Challan.findById(req.params.id);
      if (!challan) return res.status(404).json({ error: "Challan not found." });
      if (challan.data.orderRef !== queuedChallan.data.orderRef) {
        return res.status(409).json({ error: "The order reference changed while issuing. Retry the issue action.", code: "ORDER_CHANGED" });
      }
      if (challan.status !== "Draft") {
        return res.status(409).json({ error: "This challan has already been issued.", code: "ALREADY_ISSUED" });
      }

      const priorRecords = challan.data.orderRef
        ? await Challan.find({
          "data.orderRef": challan.data.orderRef,
          status: "Issued"
        }).select("data.batchQty data.orderedQty data.customer data.site").lean()
        : [];
      if (priorRecords.some((record) =>
        record.data.customer !== challan.data.customer ||
        record.data.site !== challan.data.site
      )) {
        return res.status(409).json({
          error: "This order reference is already linked to a different customer or site.",
          code: "ORDER_REFERENCE_MISMATCH"
        });
      }
      if (priorRecords.some((record) => Math.round(record.data.orderedQty * 100) !== Math.round(challan.data.orderedQty * 100))) {
        return res.status(409).json({
          error: "The ordered quantity differs from a previously issued challan for this order reference.",
          code: "ORDER_TOTAL_MISMATCH"
        });
      }

      const priorQty = priorRecords.reduce((sum, record) => sum + Math.round(record.data.batchQty * 100), 0) / 100;
      const cumulativeQty = (Math.round(priorQty * 100) + Math.round(challan.data.batchQty * 100)) / 100;
      const exceedsOrder = cumulativeQty > challan.data.orderedQty;
      const approvedBy = typeof req.body.approvedBy === "string" ? req.body.approvedBy.trim() : "";
      const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";

      if (exceedsOrder && !approvedBy && !reason && !req.get("x-challan-override-token")) {
        return res.status(409).json({
          error: `This load would bring the order total to ${cumulativeQty.toFixed(2)} m³, above ${challan.data.orderedQty.toFixed(2)} m³.`,
          code: "OVER_ORDER_CONFIRMATION",
          cumulativeQty
        });
      }
      if (exceedsOrder && !process.env.CHALLAN_OVERRIDE_TOKEN) {
        return res.status(503).json({ error: "Over-order approval is not configured. Set CHALLAN_OVERRIDE_TOKEN before issuing this load." });
      }
      if (exceedsOrder && !validOverrideToken(req.get("x-challan-override-token"))) {
        return res.status(403).json({ error: "Over-order approval key is invalid." });
      }
      if (exceedsOrder && (!approvedBy || approvedBy.length > 120 || !reason || reason.length > 500)) {
        return res.status(400).json({ error: "Enter the approving person's name and a reason for the over-order." });
      }

      challan.data.cumulativeQty = cumulativeQty;
      challan.status = "Issued";
      challan.issuedAt = new Date();
      challan.issuedSnapshot = {
        data: challan.data.toObject(),
        company,
        issuedAt: challan.issuedAt,
        ...(exceedsOrder ? { override: { approvedBy, reason } } : {})
      };
      await challan.save();
      return res.json({ challan });
    });
  } catch (error) {
    return sendApiError(res, error);
  }
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (req.path.startsWith("/api/")) return sendApiError(res, error);
  console.error("Page request failed:", error);
  return res.status(500).send("Unable to load this page. Please try again.");
});

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required. Set it in the environment or in .env before starting the app.");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  await Challan.init();
  await Batch.init();
  await SavedOption.init();
  app.listen(port, () => {
    console.log(`Challan app listening on http://localhost:${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Unable to start challan app:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, start };

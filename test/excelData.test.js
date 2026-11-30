const assert = require("node:assert/strict");
const test = require("node:test");

const ExcelJS = require("exceljs");
const {
  COLUMNS,
  buildSalesRow,
  calculateCumulativeTotals,
  createSalesWorkbookBuffer,
  filterArchivedRowsByDateRange,
  filterArchivedRowsByDateRangeWithIndexes,
  filterRowsByDateRange,
  filterRowsByDateRangeWithIndexes,
  findSalesRowInsertIndex,
  getSalesSheetKey,
  isValidIsoDate,
  normalizeChallanNumber,
  parseArchivedWorksheets,
  parseMonthlyWorksheets,
  validateSalesRow
} = require("../lib/excelData");

test("parses monthly worksheets and ignores workbook support tabs", () => {
  const workbook = new ExcelJS.Workbook();
  const may = workbook.addWorksheet("MAY-2026");
  may.addRow(["SKYLAND RMC INFRA"]);
  may.addRow(COLUMNS);
  may.addRow(["27-05-2026", "B-2", "2", "Customer", "Site", "MH01AB1234", "M-35", "7", "14", "M-35", "6.8", "PUMP", "04.14", "", ""]);
  workbook.addWorksheet("Sheet2").addRow(["Vehicle list"]);
  const april = workbook.addWorksheet("APR-2026");
  april.addRow(["SKYLAND RMC INFRA"]);
  april.addRow(COLUMNS);
  april.addRow([""]);

  const months = parseMonthlyWorksheets(workbook);

  assert.deepEqual(months.map((month) => month.sheetKey), ["APR-2026", "MAY-2026"]);
  assert.equal(months[0].rows.length, 0);
  assert.equal(months[1].rows[0][3], "Customer");
  assert.equal(months[1].rows[0].length, 15);
});

test("imports GO-12 totals and loan data for date filtering", () => {
  const workbook = new ExcelJS.Workbook();
  const go12 = workbook.addWorksheet("GO-12");
  go12.addRow(["", "", "", "", "SKYLAND RMC INFRA"]);
  go12.addRow(["", "", "", "", "2026-04-01"]);
  const go12Columns = ["DATE", "BATCH NO.", "CHALLAN NO.", "PARTY NAME", "SITE LOCATION", "VEHICLE NO.", "CHALLAN GRADE", "CHALLAN QTY", "METHOD OF POURING", "TIME", "REMARKS"];
  go12.addRow(go12Columns);
  go12.addRow([new Date("2026-04-30T00:00:00.000Z"), "100001", "001", "Customer", "Site", "Vehicle", "M-35", 7, "PUMP", 10.5, 0.5]);
  go12.addRow(["", "", "", "", new Date("2026-05-01T00:00:00.000Z")]);
  go12.addRow(go12Columns);
  go12.addRow([new Date("2026-05-02T00:00:00.000Z"), "100002", "002", "Customer", "Site", "Vehicle", "M-35", 7, "PUMP", 11.5, 0.5]);
  go12.addRow(["", "", "", "", "", "", "", "", "TOTAL", "", "1 M3"]);

  const loan = workbook.addWorksheet("LOAN-2026");
  loan.addRow(["SKYLAND RMC INFRA"]);
  loan.addRow(["DATE", "BATCH NO.", "CHALLAN NO.", "PARTY NAME", "SITE LOCATION", "VEHICLE NO.", "CHALLAN GRADE", "CHALLAN QTY", "ACTUAL GRADE", "ACTUAL QTY", "METHOD OF POURING", "TIME"]);
  const loanRow = loan.addRow([new Date("2026-06-05T00:00:00.000Z"), "12671", "5422", "Customer", "Site", "Vehicle", "M-10", 7, "M-10", 6.75, "MANUAL", 10.5]);
  loanRow.getCell(13).value = { formula: "11974+159", result: 12133 };

  const sheets = parseArchivedWorksheets(workbook);
  const go12Archive = sheets.find((sheet) => sheet.sheetKey === "GO-12");
  const loanArchive = sheets.find((sheet) => sheet.sheetKey === "LOAN-2026");

  assert.deepEqual(go12Archive.rows.map((row) => row.date), ["2026-04-30", "2026-05-02", "2026-05-02"]);
  assert.equal(go12Archive.columns.at(-1), "Total Qty");
  assert.deepEqual(go12Archive.rows.map((row) => row.cells.at(-1)), ["7.00", "7.00", ""]);
  assert.equal(go12Archive.rows[2].cells[8], "TOTAL");
  assert.equal(loanArchive.columns[12], "Additional data 13");
  assert.equal(loanArchive.columns[13], "Total Qty");
  assert.equal(loanArchive.rows[0].cells[12], "12133");
  assert.equal(loanArchive.rows[0].cells[13], "7.00");
  assert.deepEqual(filterArchivedRowsByDateRange(go12Archive.rows, "2026-05-01", "2026-05-31"), [
    go12Archive.rows[1].cells,
    go12Archive.rows[2].cells
  ]);
  assert.deepEqual(filterArchivedRowsByDateRangeWithIndexes(go12Archive.rows, "2026-05-01", "2026-05-31"), [
    { cells: go12Archive.rows[1].cells, index: 1 },
    { cells: go12Archive.rows[2].cells, index: 2 }
  ]);
});

test("filters sales rows by inclusive valid date ranges", () => {
  const rows = [
    ["31-05-2026", "B1"],
    ["01-06-2026", "B2"],
    ["not a date", "B3"]
  ];
  assert.equal(isValidIsoDate("2026-06-01"), true);
  assert.equal(isValidIsoDate("2026-02-30"), false);
  assert.deepEqual(filterRowsByDateRange(rows, 0, "2026-06-01", "2026-06-30"), [rows[1]]);
  assert.deepEqual(filterRowsByDateRangeWithIndexes(rows, 0, "2026-06-01", "2026-06-30"), [
    { cells: rows[1], index: 1 }
  ]);
});

test("exports selected cell fill colors while retaining the register headers", async () => {
  const buffer = await createSalesWorkbookBuffer(
    "APR-2026",
    [new Array(COLUMNS.length).fill("")],
    COLUMNS,
    [{ 3: "red", 5: "green", 6: "yellow", 7: "white" }]
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const worksheet = workbook.getWorksheet("APR-2026");

  assert.equal(worksheet.getCell("D3").fill.fgColor.argb, "FFFF0000");
  assert.equal(worksheet.getCell("F3").fill.fgColor.argb, "FF008000");
  assert.equal(worksheet.getCell("G3").fill.fgColor.argb, "FFFFFF00");
  assert.equal(worksheet.getCell("H3").fill.fgColor.argb, "FFFFFFFF");
});

test("validates the full 15-column row and limits cell size", () => {
  assert.equal(validateSalesRow(new Array(COLUMNS.length).fill("")), "");
  assert.match(validateSalesRow(["Date"]), /all 15/);
  const longRow = new Array(COLUMNS.length).fill("");
  longRow[3] = "x".repeat(501);
  assert.match(validateSalesRow(longRow), /500 characters/);
});

test("maps a saved challan to its monthly sales register row", () => {
  const salesRow = buildSalesRow({
    date: "2026-11-28",
    batchNo: "42",
    challanNo: "15432",
    customer: "Customer",
    site: "Site",
    vehicle: "MH01AB1234",
    grade: "M-35",
    batchQty: 7,
    cumulativeQty: 14,
    actualGrade: "M-35",
    actualQty: 6.75,
    methodOfPouring: "PUMP",
    loadingTime: "04:14",
    plantExit: "05:00",
    remarks: "Morning pour",
    bhai: "Montu Bhai"
  });

  assert.deepEqual(salesRow, [
    "28-11-2026", "000042", "0015432", "Customer", "Site", "MH01AB1234",
    "M-35", "7.00", "00.00", "M-35", "6.75", "PUMP", "04.14",
    "Morning pour", "Montu Bhai"
  ]);
  assert.equal(getSalesSheetKey("2026-07-14", ["JULY-2026"]), "JULY-2026");
  assert.equal(getSalesSheetKey("2026-12-01", []), "DEC-2026");
  assert.equal(normalizeChallanNumber("0002668"), "2668");
  assert.equal(findSalesRowInsertIndex([["27-11-2026"], ["30-11-2026"]], salesRow), 1);
});

test("formats Excel dates, padded challan numbers, and decimal quantities for the grid", () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("APR-2026");
  worksheet.addRow(["SKYLAND RMC INFRA"]);
  worksheet.addRow(COLUMNS);
  const row = worksheet.addRow([]);
  row.getCell(1).value = new Date("2026-04-01T00:00:00.000Z");
  row.getCell(3).value = 42;
  row.getCell(3).numFmt = "0000000";
  row.getCell(8).value = 7;
  row.getCell(8).numFmt = "0.00";

  const [month] = parseMonthlyWorksheets(workbook);

  assert.equal(month.rows[0][0], "01-04-2026");
  assert.equal(month.rows[0][2], "0000042");
  assert.equal(month.rows[0][7], "7.00");
});

test("resolves uncached cumulative formulas and rich-text cell values", () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("APR-2026");
  worksheet.addRow(["SKYLAND RMC INFRA"]);
  worksheet.addRow(COLUMNS);
  worksheet.addRow(["01-04-2026", "B1", "1", "Customer", "Site", "Vehicle", "M-35", "0", "0"]);
  const formulaRow = worksheet.addRow(["02-04-2026", "B2", "2", "Customer", "Site", "Vehicle", "M-35", "7"]);
  formulaRow.getCell(9).value = { formula: "SUM(I3+H4)" };
  const sharedFormulaRow = worksheet.addRow(["03-04-2026", "B3", "3", "Customer", "Site", "Vehicle", "M-35", "2"]);
  sharedFormulaRow.getCell(9).value = { sharedFormula: "I4" };
  sharedFormulaRow.getCell(14).value = {
    richText: [{ text: "Concrete " }, { text: "remark" }]
  };

  const [month] = parseMonthlyWorksheets(workbook);

  assert.equal(month.rows[1][8], "7");
  assert.equal(month.rows[2][8], "9");
  assert.equal(month.rows[2][13], "Concrete remark");
});

test("recalculates later monthly totals when a challan quantity changes", () => {
  const first = new Array(COLUMNS.length).fill("");
  first[7] = "7.00";
  first[8] = "7.00";
  const second = new Array(COLUMNS.length).fill("");
  second[7] = "6.85";
  second[8] = "13.85";
  const third = new Array(COLUMNS.length).fill("");
  third[7] = "0.00";
  third[8] = "13.85";

  assert.deepEqual(calculateCumulativeTotals([first, second, third], 1), [
    { rowIndex: 1, value: "13.85" },
    { rowIndex: 2, value: "13.85" }
  ]);
  second[7] = "invalid";
  assert.throws(() => calculateCumulativeTotals([first, second, third], 1), /row 4/);
});

test("creates an Excel workbook with the supplied month rows", async () => {
  const row = new Array(COLUMNS.length).fill("");
  row[0] = "27-05-2026";
  row[3] = "Customer";
  const buffer = await createSalesWorkbookBuffer("MAY-2026", [row]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  assert.deepEqual(workbook.worksheets[0].getRow(2).values.slice(1), COLUMNS);
  assert.equal(workbook.worksheets[0].getRow(3).getCell(4).value, "Customer");
  assert.equal(workbook.worksheets[0].views[0].ySplit, 2);
});

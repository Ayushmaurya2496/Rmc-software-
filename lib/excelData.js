const ExcelJS = require("exceljs");

const COLUMNS = [
  "Date",
  "Batch No.",
  "Challan No.",
  "Party Name",
  "Site Location",
  "Vehicle No.",
  "Challan Grade",
  "Challan Qty",
  "Total Qty",
  "Actual Grade",
  "Actual Qty",
  "Method of Pouring",
  "Time",
  "Remark",
  "Bhai"
];

const CELL_FILL_COLORS = Object.freeze({
  green: "FF008000",
  red: "FFFF0000",
  yellow: "FFFFFF00",
  white: "FFFFFFFF"
});

const MONTHS = [
  ["JAN", "January", 0],
  ["FEB", "February", 1],
  ["MAR", "March", 2],
  ["APR", "April", 3],
  ["MAY", "May", 4],
  ["JUN", "June", 5],
  ["JUL", "July", 6],
  ["JULY", "July", 6],
  ["AUG", "August", 7],
  ["SEP", "September", 8],
  ["SEPT", "September", 8],
  ["OCT", "October", 9],
  ["NOV", "November", 10],
  ["DEC", "December", 11]
];

const ARCHIVE_SHEETS = [
  { sheetKey: "GO-12", headerRow: 3 },
  { sheetKey: "LOAN-2026", headerRow: 2 }
];

function getMonthInfo(sheetKey) {
  const match = /^([A-Z]+)[- ](20\d{2})$/i.exec(sheetKey);
  if (!match) return null;
  const month = MONTHS.find(([abbreviation]) => abbreviation === match[1].toUpperCase());
  if (!month) return null;
  return {
    key: sheetKey,
    label: `${month[1]} ${match[2]}`,
    monthIndex: month[2],
    year: Number(match[2])
  };
}

function isSalesMonthSheet(sheetKey) {
  return Boolean(getMonthInfo(sheetKey));
}

function compareSalesMonths(left, right) {
  const leftInfo = getMonthInfo(left);
  const rightInfo = getMonthInfo(right);
  return leftInfo.year - rightInfo.year || leftInfo.monthIndex - rightInfo.monthIndex;
}

function formatNumber(value, numberFormat) {
  const numericValue = Number(value);
  const format = (numberFormat || "").split(";")[0];
  const decimalMatch = /\.([0#]+)/.exec(format);
  const decimalPlaces = decimalMatch ? decimalMatch[1].length : 0;
  const integerFormat = format.split(".")[0];
  const minimumIntegerDigits = (integerFormat.match(/0/g) || []).length;
  const parts = Math.abs(numericValue).toFixed(decimalPlaces).split(".");
  parts[0] = parts[0].padStart(minimumIntegerDigits, "0");
  return `${numericValue < 0 ? "-" : ""}${parts.join(decimalPlaces ? "." : "")}`;
}

function formatCellValue(cell) {
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const day = String(value.getUTCDate()).padStart(2, "0");
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    return `${day}-${month}-${value.getUTCFullYear()}`;
  }
  if (typeof value === "number") return formatNumber(value, cell.numFmt);
  if (typeof value === "object") {
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || "").join("");
    }
    if (value.result !== undefined && value.result !== null) {
      return typeof value.result === "number"
        ? formatNumber(value.result, cell.numFmt)
        : String(value.result);
    }
    return null;
  }
  return String(cell.text || value).trim();
}

function getCellFillColor(cell) {
  const fill = cell.fill;
  if (!fill || fill.type !== "pattern" || fill.pattern !== "solid" || !fill.fgColor || !fill.fgColor.argb) {
    return "";
  }
  const rgb = String(fill.fgColor.argb).toUpperCase().slice(-6);
  return Object.keys(CELL_FILL_COLORS).find((color) => CELL_FILL_COLORS[color].slice(-6) === rgb) || "";
}

function getCellComment(cell) {
  const note = cell.note;
  if (typeof note === "string") return note.trim();
  if (note && Array.isArray(note.texts)) {
    return note.texts.map((part) => part.text || "").join("\n").trim();
  }
  return "";
}

function parseMonthlyWorksheets(workbook) {
  return workbook.worksheets
    .filter((worksheet) => isSalesMonthSheet(worksheet.name))
    .map((worksheet) => {
      const headerRow = worksheet.getRow(2);
      const headerValues = COLUMNS.map((_, index) => String(headerRow.getCell(index + 1).text || "").trim().toUpperCase());
      if (headerValues[0] !== "DATE" || headerValues[1] !== "BATCH NO.") {
        throw new Error(`The monthly worksheet "${worksheet.name}" does not have the expected sales columns.`);
      }

      const rows = [];
      const cellColors = {};
      const cellComments = {};
      let previousTotal = 0;
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber <= 2) return;
        const values = COLUMNS.map((_, index) => {
          const cell = row.getCell(index + 1);
          const formattedValue = formatCellValue(cell);
          if (formattedValue !== null) return formattedValue;

          const formula = cell.value;
          if (index === 8 && (formula.formula === "SUM(I3+H4)" || formula.sharedFormula)) {
            const quantity = Number(row.getCell(8).value);
            return formatNumber(previousTotal + (Number.isFinite(quantity) ? quantity : 0), cell.numFmt);
          }
          throw new Error(`The value in ${worksheet.name}!${cell.address} cannot be read from the workbook.`);
        });
        const rowComments = values.map((_, columnIndex) => getCellComment(row.getCell(columnIndex + 1)));
        if (values.some(Boolean) || rowComments.some(Boolean)) {
          const rowIndex = rows.length;
          rows.push(values);
          values.forEach((_, columnIndex) => {
            const color = getCellFillColor(row.getCell(columnIndex + 1));
            if (color) cellColors[`${rowIndex}_${columnIndex}`] = color;
            if (rowComments[columnIndex]) cellComments[`${rowIndex}_${columnIndex}`] = rowComments[columnIndex];
          });
        }
        const total = Number(values[8]);
        if (Number.isFinite(total)) previousTotal = total;
      });

      return {
        sheetKey: worksheet.name,
        label: getMonthInfo(worksheet.name).label,
        rows,
        cellColors,
        cellComments
      };
    })
    .sort((left, right) => compareSalesMonths(left.sheetKey, right.sheetKey));
}

function displayDateToIso(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || ""));
  if (!match) return "";
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? "" : iso;
}

function parseArchivedWorksheets(workbook) {
  return ARCHIVE_SHEETS.map((config) => {
    const worksheet = workbook.getWorksheet(config.sheetKey);
    if (!worksheet) throw new Error(`The workbook is missing the "${config.sheetKey}" worksheet.`);

    const headerRow = worksheet.getRow(config.headerRow);
    if (String(headerRow.getCell(1).text || "").trim().toUpperCase() !== "DATE") {
      throw new Error(`The "${config.sheetKey}" worksheet does not have a date column header.`);
    }

    let columnCount = config.sheetKey === "GO-12" ? 11 : 0;
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > config.headerRow) {
        row.eachCell({ includeEmpty: false }, (cell) => {
          columnCount = Math.max(columnCount, cell.col);
        });
      }
    });

    const columns = Array.from({ length: columnCount }, (_, index) => {
      const label = String(headerRow.getCell(index + 1).text || "").trim();
      return label || `Additional data ${index + 1}`;
    });
    const rows = [];
    const cellColors = {};
    const cellComments = {};
    let previousDate = "";
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber <= config.headerRow) return;
      const cells = columns.map((_, index) => {
        const cell = row.getCell(index + 1);
        const value = formatCellValue(cell);
        if (value !== null) return value;
        const formula = cell.value;
        return formula && formula.formula ? `=${formula.formula}` : "";
      });

      const date = displayDateToIso(cells[0]);
      if (date) {
        previousDate = date;
        const rowIndex = rows.length;
        rows.push({ date, cells });
        cells.forEach((_, columnIndex) => {
          const color = getCellFillColor(row.getCell(columnIndex + 1));
          if (color) cellColors[`${rowIndex}_${columnIndex}`] = color;
          const comment = getCellComment(row.getCell(columnIndex + 1));
          if (comment) cellComments[`${rowIndex}_${columnIndex}`] = comment;
        });
        return;
      }
      if (String(cells[0]).trim().toUpperCase() === "DATE") return;

      if (cells.some((cell) => /\bTOTAL\b/i.test(cell)) && previousDate) {
        const rowIndex = rows.length;
        rows.push({ date: previousDate, cells });
        cells.forEach((_, columnIndex) => {
          const color = getCellFillColor(row.getCell(columnIndex + 1));
          if (color) cellColors[`${rowIndex}_${columnIndex}`] = color;
          const comment = getCellComment(row.getCell(columnIndex + 1));
          if (comment) cellComments[`${rowIndex}_${columnIndex}`] = comment;
        });
        return;
      }

      const nonEmptyCells = cells.filter(Boolean);
      if (nonEmptyCells.length === 1 && row.getCell(5).value instanceof Date) return;
      if (nonEmptyCells.length) {
        throw new Error(`The row ${rowNumber} in "${config.sheetKey}" has data but no date or total label.`);
      }
    });

    return addArchiveTotalQuantity({
      sheetKey: config.sheetKey,
      label: config.sheetKey,
      columns,
      rows,
      cellColors,
      cellComments
    });
  });
}

function addArchiveTotalQuantity(sheet) {
  const columns = sheet.columns.slice();
  let totalQuantityIndex = columns.findIndex((column) =>
    ["TOTAL QTY", "TOTAL QUANTITY"].includes(String(column).trim().toUpperCase())
  );
  if (totalQuantityIndex === -1) {
    totalQuantityIndex = columns.length;
    columns.push("Total Qty");
  }

  const rows = sheet.rows.map((row) => ({
    ...row,
    cells: row.cells.slice()
  }));
  rows.forEach((row) => {
    row.cells[totalQuantityIndex] = "";
  });

  const runningTotals = new Map();
  const datedRows = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.date && !row.cells.some((value) => /\bTOTAL\b/i.test(String(value || ""))))
    .sort((left, right) => left.row.date.localeCompare(right.row.date) || left.index - right.index);

  datedRows.forEach(({ row }) => {
    const monthKey = row.date.slice(0, 7);
    const totalCents = (runningTotals.get(monthKey) || 0) + quantityToCents(row.cells[7], 0);
    runningTotals.set(monthKey, totalCents);
    row.cells[totalQuantityIndex] = formatTotalCents(totalCents, "0.00");
  });

  return { ...sheet, columns, rows };
}

async function readWorkbookData(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  return parseWorkbookData(workbook);
}

async function parseWorkbookBuffer(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  return parseWorkbookData(workbook);
}

function parseWorkbookData(workbook) {
  const months = parseMonthlyWorksheets(workbook);
  if (!months.length) throw new Error("The sales workbook does not contain any monthly sales sheets.");
  return { months, archiveSheets: parseArchivedWorksheets(workbook) };
}

async function readMonthlySalesWorkbook(filePath) {
  return (await readWorkbookData(filePath)).months;
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function filterRowsByDateRange(rows, dateColumn, from, to) {
  return filterRowsByDateRangeWithIndexes(rows, dateColumn, from, to).map((entry) => entry.cells);
}

function filterRowsByDateRangeWithIndexes(rows, dateColumn, from, to) {
  const fromKey = from ? from.replace(/-/g, "") : "";
  const toKey = to ? to.replace(/-/g, "") : "";
  return rows
    .map((cells, index) => ({ cells, index, date: displayDateToIso(cells[dateColumn]) }))
    .filter((entry) => entry.date &&
      (!fromKey || entry.date.replace(/-/g, "") >= fromKey) &&
      (!toKey || entry.date.replace(/-/g, "") <= toKey))
    .sort((left, right) => left.date.localeCompare(right.date) || left.index - right.index)
    .map((entry) => ({ cells: entry.cells, index: entry.index }));
}

function filterArchivedRowsByDateRange(rows, from, to) {
  return filterArchivedRowsByDateRangeWithIndexes(rows, from, to).map((entry) => entry.cells);
}

function filterArchivedRowsByDateRangeWithIndexes(rows, from, to) {
  const fromKey = from || "";
  const toKey = to || "";
  return rows
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.date &&
      (!fromKey || entry.date >= fromKey) &&
      (!toKey || entry.date <= toKey))
    .map((entry) => ({ cells: entry.cells, index: entry.index }));
}

function validateSalesRow(cells) {
  if (!Array.isArray(cells) || cells.length !== COLUMNS.length) {
    return "A sales row must contain all 15 workbook columns.";
  }
  if (cells.some((cell) => typeof cell !== "string" || cell.length > 500)) {
    return "Each cell must be text with no more than 500 characters.";
  }
  return "";
}

function getSalesSheetKey(date, existingSheetKeys) {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(date);
  if (!match) throw new Error("A valid challan date is required to select the sales month.");
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const existingKey = existingSheetKeys.find((sheetKey) => {
    const info = getMonthInfo(sheetKey);
    return info && info.year === year && info.monthIndex === monthIndex;
  });
  if (existingKey) return existingKey;

  const month = MONTHS.find((entry) => entry[2] === monthIndex);
  if (!month) throw new Error("The challan date does not map to a sales month.");
  return `${month[0]}-${year}`;
}

function buildSalesRow(challan) {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(challan.date || "");
  if (!date) throw new Error("A valid challan date is required to add an Excel Data entry.");

  const batchNo = String(challan.batchNo || "").trim();
  const challanNo = String(challan.challanNo || "").trim();
  const time = String(challan.loadingTime || challan.plantExit || "").trim();
  const actualQty = challan.actualQty === null || challan.actualQty === undefined || challan.actualQty === ""
    ? ""
    : Number(challan.actualQty).toFixed(2);

  return [
    `${date[3]}-${date[2]}-${date[1]}`,
    /^\d+$/.test(batchNo) ? batchNo.padStart(6, "0") : batchNo,
    /^\d+$/.test(challanNo) ? challanNo.padStart(7, "0") : challanNo,
    String(challan.customer || ""),
    String(challan.site || ""),
    String(challan.vehicle || ""),
    String(challan.grade || ""),
    Number(challan.batchQty).toFixed(2),
    "00.00",
    String(challan.actualGrade || ""),
    actualQty,
    String(challan.methodOfPouring || ""),
    time.replace(/^(\d{2}):(\d{2})$/, "$1.$2"),
    String(challan.remarks || ""),
    String(challan.bhai || "")
  ];
}

function normalizeChallanNumber(value) {
  const challanNo = String(value || "").trim().toUpperCase();
  return /^\d+$/.test(challanNo) ? challanNo.replace(/^0+(?=\d)/, "") : challanNo;
}

function salesDateKey(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || ""));
  return match ? `${match[3]}${match[2]}${match[1]}` : "";
}

function findSalesRowInsertIndex(rows, salesRow) {
  const newDate = salesDateKey(salesRow[0]);
  if (!newDate) throw new Error("A valid sales date is required to position the challan row.");
  const laterRowIndex = rows.findIndex((row) => {
    const existingDate = salesDateKey(row[0]);
    return existingDate && existingDate > newDate;
  });
  return laterRowIndex === -1 ? rows.length : laterRowIndex;
}

function quantityToCents(value, rowNumber) {
  const text = String(value || "").trim();
  if (!text) return 0;
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw new Error(`Challan Qty in row ${rowNumber} must be a non-negative number with up to two decimals.`);
  }
  const cents = Math.round(Number(text) * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Challan Qty in row ${rowNumber} is too large.`);
  }
  return cents;
}

function formatTotalCents(cents, template) {
  const previous = String(template || "0.00");
  const [integerTemplate, decimalTemplate] = previous.split(".");
  const decimalPlaces = decimalTemplate ? decimalTemplate.length : 2;
  const minimumIntegerDigits = /^0\d+$/.test(integerTemplate) ? integerTemplate.length : 1;
  const integer = String(Math.floor(cents / 100)).padStart(minimumIntegerDigits, "0");
  const fraction = String(cents % 100).padStart(2, "0").slice(0, decimalPlaces);
  return decimalPlaces ? `${integer}.${fraction}` : integer;
}

function calculateCumulativeTotals(rows, startIndex) {
  let totalCents = startIndex === 0
    ? 0
    : quantityToCents(rows[startIndex - 1][8], startIndex + 2);
  const totals = [];
  for (let index = startIndex; index < rows.length; index += 1) {
    totalCents += quantityToCents(rows[index][7], index + 3);
    totals.push({
      rowIndex: index,
      value: formatTotalCents(totalCents, rows[index][8])
    });
  }
  return totals;
}

async function createSalesWorkbookBuffer(sheetKey, rows, columns = COLUMNS, cellColors = [], cellComments = []) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetKey.slice(0, 31));
  worksheet.mergeCells(1, 1, 1, columns.length);
  worksheet.getCell(1, 1).value = "SKYLAND RMC INFRA";
  worksheet.getCell(1, 1).font = { bold: true, size: 20, underline: true };
  worksheet.getCell(1, 1).alignment = { horizontal: "center" };
  worksheet.addRow(columns);
  const lastColumn = worksheet.getColumn(columns.length).letter;
  worksheet.autoFilter = `A2:${lastColumn}${Math.max(rows.length + 2, 2)}`;
  worksheet.views = [{ state: "frozen", ySplit: 2 }];

  const widths = [14, 14, 14, 32, 32, 17, 18, 13, 13, 18, 13, 22, 12, 30, 20];
  worksheet.columns = columns.map((_, index) => ({ width: widths[index] || 18 }));
  worksheet.getRow(2).font = { bold: true };
  worksheet.getRow(2).alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  worksheet.getRow(2).height = 30;
  worksheet.getRow(2).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
    cell.border = {
      top: { style: "thin", color: { argb: "FF333333" } },
      bottom: { style: "thin", color: { argb: "FF333333" } },
      left: { style: "thin", color: { argb: "FF333333" } },
      right: { style: "thin", color: { argb: "FF333333" } }
    };
  });

  rows.forEach((values, rowIndex) => {
    const row = worksheet.addRow(values);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FF333333" } },
        bottom: { style: "thin", color: { argb: "FF333333" } },
        left: { style: "thin", color: { argb: "FF333333" } },
        right: { style: "thin", color: { argb: "FF333333" } }
      };
      const color = cellColors[rowIndex] && cellColors[rowIndex][cell.col - 1];
      if (CELL_FILL_COLORS[color]) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CELL_FILL_COLORS[color] } };
      }
      const comment = cellComments[rowIndex] && cellComments[rowIndex][cell.col - 1];
      if (comment) cell.note = comment;
    });
  });

  return workbook.xlsx.writeBuffer();
}

async function createFullWorkbookBuffer(months, archiveSheets) {
  const workbook = new ExcelJS.Workbook();
  const addRegister = (sheetKey, headerRow, columns, rows, cellColors, cellComments) => {
    const worksheet = workbook.addWorksheet(sheetKey);
    worksheet.addRow(["SKYLAND RMC INFRA"]);
    if (headerRow === 3) worksheet.addRow([]);
    worksheet.addRow(columns);
    rows.forEach((values, rowIndex) => {
      const row = worksheet.addRow(values);
      values.forEach((_, columnIndex) => {
        const color = cellColors && cellColors[`${rowIndex}_${columnIndex}`];
        if (CELL_FILL_COLORS[color]) {
          row.getCell(columnIndex + 1).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: CELL_FILL_COLORS[color] }
          };
        }
        const comment = cellComments && cellComments[`${rowIndex}_${columnIndex}`];
        if (comment) row.getCell(columnIndex + 1).note = comment;
      });
    });
  };

  months
    .slice()
    .sort((left, right) => compareSalesMonths(left.sheetKey, right.sheetKey))
    .forEach((month) => addRegister(month.sheetKey, 2, COLUMNS, month.rows, month.cellColors, month.cellComments));
  archiveSheets.forEach((sheet) => {
    const headerRow = sheet.sheetKey === "GO-12" ? 3 : 2;
    addRegister(sheet.sheetKey, headerRow, sheet.columns, sheet.rows.map((row) => row.cells), sheet.cellColors, sheet.cellComments);
  });

  return workbook.xlsx.writeBuffer();
}

module.exports = {
  CELL_FILL_COLORS,
  COLUMNS,
  addArchiveTotalQuantity,
  createFullWorkbookBuffer,
  filterArchivedRowsByDateRange,
  filterArchivedRowsByDateRangeWithIndexes,
  filterRowsByDateRange,
  filterRowsByDateRangeWithIndexes,
  buildSalesRow,
  calculateCumulativeTotals,
  compareSalesMonths,
  createSalesWorkbookBuffer,
  findSalesRowInsertIndex,
  getMonthInfo,
  getSalesSheetKey,
  isValidIsoDate,
  normalizeChallanNumber,
  parseWorkbookBuffer,
  parseArchivedWorksheets,
  parseMonthlyWorksheets,
  readWorkbookData,
  readMonthlySalesWorkbook,
  validateSalesRow
};

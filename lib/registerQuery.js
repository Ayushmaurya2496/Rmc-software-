"use strict";

const PAGE_SIZE = 100;

function normalizeFilters(filters, columnCount) {
  if (!Array.isArray(filters)) {
    const error = new Error("Column filters must be an array.");
    error.statusCode = 400;
    throw error;
  }
  return filters.map((filter) => {
    if (!filter || !Number.isSafeInteger(filter.columnIndex) ||
      filter.columnIndex < 0 || filter.columnIndex >= columnCount ||
      (filter.mode !== "include" && filter.mode !== "exclude") ||
      !Array.isArray(filter.values) ||
      filter.values.some((value) => typeof value !== "string" || value.length > 5000)) {
      const error = new Error("One or more column filters are invalid.");
      error.statusCode = 400;
      throw error;
    }
    return {
      columnIndex: filter.columnIndex,
      mode: filter.mode,
      values: new Set(filter.values)
    };
  });
}

function queryRegister(register, options) {
  const page = Number.isSafeInteger(options.page) && options.page >= 0 ? options.page : 0;
  const search = typeof options.search === "string" ? options.search.trim().toLocaleLowerCase() : "";
  const filters = normalizeFilters(options.filters, register.columns.length);
  const matches = [];

  register.rows.forEach((cells, index) => {
    if (search && !cells.join(" ").toLocaleLowerCase().includes(search)) return;
    for (const filter of filters) {
      const value = cells[filter.columnIndex] === undefined || cells[filter.columnIndex] === null
        ? ""
        : String(cells[filter.columnIndex]);
      const contains = filter.values.has(value);
      if ((filter.mode === "include" && !contains) || (filter.mode === "exclude" && contains)) return;
    }
    matches.push(index);
  });

  const totalRows = matches.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const boundedPage = Math.min(page, totalPages - 1);
  const start = boundedPage * PAGE_SIZE;
  const indexes = matches.slice(start, start + PAGE_SIZE);
  return {
    ...register,
    rows: indexes.map((index) => register.rows[index]),
    rowRefs: indexes.map((index) => register.rowRefs[index]),
    cellColors: indexes.map((index) => register.cellColors[index]),
    cellComments: indexes.map((index) => register.cellComments[index]),
    displayIndexes: indexes,
    page: boundedPage,
    pageSize: PAGE_SIZE,
    totalRows,
    totalPages
  };
}

function getColumnValues(register, columnIndex) {
  if (!Number.isSafeInteger(columnIndex) || columnIndex < 0 || columnIndex >= register.columns.length) {
    const error = new Error("Choose a valid workbook column.");
    error.statusCode = 400;
    throw error;
  }
  const values = new Set(register.rows.map((cells) => {
    const value = cells[columnIndex];
    return value === undefined || value === null ? "" : String(value);
  }));
  return Array.from(values).sort((left, right) =>
    left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })
  );
}

function mapRowMetadata(metadata, rowIndexes, isValidValue) {
  const requestedRows = new Set(rowIndexes);
  const grouped = new Map();
  Object.entries(metadata || {}).forEach(([key, value]) => {
    const match = /^(\d+)_(\d+)$/.exec(key);
    if (!match || !requestedRows.has(Number(match[1])) || !isValidValue(value)) return;
    const rowIndex = Number(match[1]);
    if (!grouped.has(rowIndex)) grouped.set(rowIndex, {});
    grouped.get(rowIndex)[Number(match[2])] = value;
  });
  return rowIndexes.map((rowIndex) => grouped.get(rowIndex) || {});
}

module.exports = { getColumnValues, mapRowMetadata, PAGE_SIZE, queryRegister };

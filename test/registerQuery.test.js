const assert = require("node:assert/strict");
const test = require("node:test");

const { getColumnValues, mapRowMetadata, PAGE_SIZE, queryRegister } = require("../lib/registerQuery");

function register(rows) {
  return {
    sheet: { key: "MAY-2026", label: "May 2026" },
    columns: ["Date", "Party", "Quantity"],
    rows,
    rowRefs: rows.map((_, index) => ({ sheetKey: "MAY-2026", rowIndex: index })),
    cellColors: rows.map((_, index) => index ? {} : { 1: "green" }),
    cellComments: rows.map((_, index) => index ? {} : { 1: "Review" }),
    editable: true
  };
}

test("returns only one page with matching row metadata and total count", () => {
  const source = register(Array.from({ length: PAGE_SIZE + 5 }, (_, index) =>
    ["2026-05-01", "Customer " + index, String(index)]
  ));

  const result = queryRegister(source, { page: 1, filters: [] });

  assert.equal(result.rows.length, 5);
  assert.equal(result.totalRows, PAGE_SIZE + 5);
  assert.equal(result.totalPages, 2);
  assert.equal(result.page, 1);
  assert.deepEqual(result.rowRefs[0], { sheetKey: "MAY-2026", rowIndex: PAGE_SIZE });
  assert.equal(result.displayIndexes[0], PAGE_SIZE);
  assert.deepEqual(result.cellColors[0], {});
});

test("applies case-insensitive full-row search and include/exclude filters", () => {
  const source = register([
    ["2026-05-01", "Concrete North", "7"],
    ["2026-05-02", "Concrete South", "9"],
    ["2026-05-03", "Steel North", "7"]
  ]);

  const result = queryRegister(source, {
    page: 0,
    search: "CONCRETE",
    filters: [{ columnIndex: 2, mode: "exclude", values: ["9"] }]
  });

  assert.deepEqual(result.rows, [["2026-05-01", "Concrete North", "7"]]);
  assert.equal(result.totalRows, 1);
});

test("searches beyond the current page and preserves the source row index", () => {
  const rows = Array.from({ length: PAGE_SIZE * 2 + 5 }, (_, index) =>
    ["2026-05-01", "Customer " + index, String(index)]
  );
  rows[201][1] = "Needle Customer";

  const result = queryRegister(register(rows), { page: 0, search: "needle", filters: [] });

  assert.equal(result.totalRows, 1);
  assert.deepEqual(result.rows[0], rows[201]);
  assert.equal(result.displayIndexes[0], 201);
});

test("returns all-register filter values including blanks", () => {
  const source = register([
    ["2026-05-01", "Zulu", "7"],
    ["2026-05-02", "", "9"],
    ["2026-05-03", "Alpha", "7"]
  ]);

  assert.deepEqual(getColumnValues(source, 1), ["", "Alpha", "Zulu"]);
  assert.throws(() => getColumnValues(source, 4), /valid workbook column/);
});

test("rejects malformed column filters", () => {
  assert.throws(
    () => queryRegister(register([["", "", ""]]), {
      page: 0,
      filters: [{ columnIndex: 1, mode: "include", values: [1] }]
    }),
    (error) => error.statusCode === 400
  );
});

test("groups sparse cell metadata in one pass and skips invalid entries", () => {
  const grouped = mapRowMetadata({
    "0_2": "green",
    "3_1": "blue",
    "3_4": "red",
    malformed: "yellow"
  }, [3, 0, 7], (value) => value === "green" || value === "red");

  assert.deepEqual(grouped, [{ 4: "red" }, { 2: "green" }, {}]);
});

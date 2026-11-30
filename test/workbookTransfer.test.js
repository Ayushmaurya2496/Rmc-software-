const assert = require("node:assert/strict");
const test = require("node:test");

const { createFullWorkbookBuffer, parseWorkbookBuffer } = require("../lib/excelData");

test("full workbook export can be imported without losing register rows or columns", async () => {
  const data = {
    months: [
      {
        sheetKey: "APR-2026",
        label: "April 2026",
        rows: [
          ["30-04-2026", "000001", "0000001", "Customer", "Site", "Vehicle", "M-35", "7.00", "7.00", "M-35", "6.75", "PUMP", "04.14", "", "Bhai"]
        ],
        cellColors: { "0_3": "red", "0_5": "green", "0_6": "yellow" },
        cellComments: { "0_3": "Check the customer details." }
      }
    ],
    archiveSheets: [
      {
        sheetKey: "GO-12",
        label: "GO-12",
        columns: ["DATE", "BATCH NO.", "CHALLAN NO.", "PARTY NAME", "SITE LOCATION", "VEHICLE NO.", "CHALLAN GRADE", "CHALLAN QTY", "METHOD OF POURING", "TIME", "REMARKS", "Total Qty"],
        rows: [
          { date: "2026-04-30", cells: ["30-04-2026", "000001", "0000001", "Customer", "Site", "Vehicle", "M-35", "7", "PUMP", "04.14", "", "7.00"] },
          { date: "2026-04-30", cells: ["", "", "", "", "", "", "", "", "TOTAL", "", "1 M3", ""] }
        ],
        cellColors: { "0_4": "white" },
        cellComments: { "0_4": "Confirm the site." }
      },
      {
        sheetKey: "LOAN-2026",
        label: "LOAN-2026",
        columns: ["DATE", "BATCH NO.", "CHALLAN NO.", "PARTY NAME", "SITE LOCATION", "VEHICLE NO.", "CHALLAN GRADE", "CHALLAN QTY", "ACTUAL GRADE", "ACTUAL QTY", "METHOD OF POURING", "TIME", "Additional data 13", "Total Qty"],
        rows: [
          { date: "2026-04-30", cells: ["30-04-2026", "000001", "0000001", "Customer", "Site", "Vehicle", "M-35", "7", "M-35", "6.75", "PUMP", "04.14", "12133", "7.00"] }
        ],
        cellColors: { "0_2": "yellow" },
        cellComments: { "0_2": "Reference the signed order." }
      }
    ]
  };

  const buffer = await createFullWorkbookBuffer(data.months, data.archiveSheets);
  const imported = await parseWorkbookBuffer(buffer);

  assert.deepEqual(imported, data);
});

const assert = require("node:assert/strict");
const test = require("node:test");

const { parseChallanPayload } = require("../lib/challanValidation");

function validPayload(overrides) {
  return Object.assign({
    customer: "Customer",
    date: "2025-03-08",
    site: "Site",
    challanNo: "CH-001",
    grade: "M-35",
    vehicle: "MH01AB1234",
    driver: "Test Driver",
    plantExit: "10:30",
    orderedQty: "10.00",
    batchQty: "4.25"
  }, overrides || {});
}

test("parses a valid challan and normalizes quantities to hundredths", () => {
  const parsed = parseChallanPayload(validPayload({ customer: "  Customer  " }));
  assert.equal(parsed.customer, "Customer");
  assert.equal(parsed.orderedQty, 10);
  assert.equal(parsed.batchQty, 4.25);
  assert.equal(parsed.cumulativeQty, 0);
});

test("allows optional order references, batch number, actual grade, and other fields", () => {
  const parsed = parseChallanPayload(validPayload({
    orderRef: "",
    work: "",
    batchNo: "BATCH-025",
    methodOfPouring: "PUMP",
    bhai: "Montu Bhai",
    actualGrade: "M-35 Actual",
    actualQty: "0"
  }));
  assert.equal(parsed.orderRef, "");
  assert.equal(parsed.work, "");
  assert.equal(parsed.batchNo, "BATCH-025");
  assert.equal(parsed.methodOfPouring, "PUMP");
  assert.equal(parsed.bhai, "Montu Bhai");
  assert.equal(parsed.actualGrade, "M-35 Actual");
  assert.equal(parsed.actualQty, 0);
});

test("parses optional actual quantity to hundredths and accepts blank input", () => {
  assert.equal(parseChallanPayload(validPayload({ actualQty: "12.34" })).actualQty, 12.34);
  assert.equal(parseChallanPayload(validPayload({ actualQty: "" })).actualQty, null);
});

test("rejects actual quantity with more than two decimal places", () => {
  assert.throws(
    () => parseChallanPayload(validPayload({ actualQty: "12.345" })),
    (error) => error.statusCode === 400 && Boolean(error.fields.actualQty)
  );
});

test("rejects missing required fields", () => {
  assert.throws(
    () => parseChallanPayload(validPayload({ driver: "" })),
    (error) => error.statusCode === 400 && error.fields.driver === "This field is required."
  );
  assert.throws(
    () => parseChallanPayload(validPayload({ plantExit: "" })),
    (error) => error.statusCode === 400 && error.fields.plantExit === "This field is required."
  );
});

test("rejects quantities with more than two decimal places", () => {
  assert.throws(
    () => parseChallanPayload(validPayload({ batchQty: "1.234" })),
    (error) => error.statusCode === 400 && Boolean(error.fields.batchQty)
  );
});

test("rejects impossible dates and malformed times", () => {
  assert.throws(
    () => parseChallanPayload(validPayload({ date: "2025-02-31" })),
    (error) => Boolean(error.fields.date)
  );
  assert.throws(
    () => parseChallanPayload(validPayload({ loadingTime: "25:90" })),
    (error) => Boolean(error.fields.loadingTime)
  );
});

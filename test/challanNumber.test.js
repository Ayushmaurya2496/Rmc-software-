const assert = require("node:assert/strict");
const test = require("node:test");

const { getNextChallanNumber, incrementChallanNumber } = require("../lib/challanNumber");

test("increments the numeric suffix and preserves its prefix and zero padding", () => {
  assert.equal(incrementChallanNumber("ML06919"), "ML06920");
});

test("grows the numeric suffix when it exceeds its current width", () => {
  assert.equal(incrementChallanNumber("CH-99999"), "CH-100000");
});

test("rejects challan numbers without a numeric suffix", () => {
  assert.throws(() => incrementChallanNumber("MANUAL"), /must end with digits/);
});

test("starts from the sample challan number when no saved number exists", async () => {
  const Challan = {
    findOne() {
      return {
        sort() { return this; },
        select() { return this; },
        async lean() { return null; }
      };
    }
  };
  assert.equal(await getNextChallanNumber(Challan), "ML06920");
});

test("increments the latest saved challan number", async () => {
  const Challan = {
    findOne() {
      return {
        sort() { return this; },
        select() { return this; },
        async lean() { return { data: { challanNo: "SITE-00428" } }; }
      };
    }
  };
  assert.equal(await getNextChallanNumber(Challan), "SITE-00429");
});

test("increments the latest numeric challan number from the Excel register", async () => {
  const Challan = {
    findOne() {
      throw new Error("Saved challans should not override the Excel register.");
    }
  };
  assert.equal(await getNextChallanNumber(Challan, "0015875"), "0015876");
});

test("pads an unformatted Excel number to the register's seven-digit width", async () => {
  const Challan = {
    findOne() {
      throw new Error("Saved challans should not override the Excel register.");
    }
  };
  assert.equal(await getNextChallanNumber(Challan, "15875"), "0015876");
});

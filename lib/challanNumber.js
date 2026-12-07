const INITIAL_CHALLAN_NUMBER = "ML06919";

function incrementChallanNumber(challanNumber) {
  const match = /^(.*?)(\d+)$/.exec(challanNumber);
  if (!match) {
    throw new Error("The challan number must end with digits to generate the next number.");
  }

  const nextDigits = (BigInt(match[2]) + 1n).toString().padStart(match[2].length, "0");
  return match[1] + nextDigits;
}

async function getNextChallanNumber(Challan, latestExcelChallanNo) {
  const excelNumber = typeof latestExcelChallanNo === "string" ? latestExcelChallanNo.trim() : "";
  if (excelNumber && /\d+$/.test(excelNumber)) {
    const paddedNumber = /^\d+$/.test(excelNumber)
      ? excelNumber.padStart(7, "0")
      : excelNumber;
    return incrementChallanNumber(paddedNumber);
  }

  const latest = await Challan.findOne({ "data.challanNo": /\d+$/ })
    .sort({ createdAt: -1 })
    .select("data.challanNo")
    .lean();
  return incrementChallanNumber(latest ? latest.data.challanNo : INITIAL_CHALLAN_NUMBER);
}

module.exports = { getNextChallanNumber, incrementChallanNumber };

"use strict";

async function getDailyDispatchSummary(challanModel, date) {
  const [summary] = await challanModel.aggregate([
    { $match: { status: "Issued", "data.date": date } },
    {
      $group: {
        _id: null,
        challanCount: { $sum: 1 },
        totalQuantity: { $sum: "$data.batchQty" }
      }
    }
  ]);
  return {
    challanCount: summary ? summary.challanCount : 0,
    totalQuantity: summary ? summary.totalQuantity : 0
  };
}

module.exports = { getDailyDispatchSummary };

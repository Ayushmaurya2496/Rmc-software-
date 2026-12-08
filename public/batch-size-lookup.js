(function (root) {
  "use strict";

  var sizesByProductionQty = {
    "0.25": "0.25",
    "0.50": "0.50",
    "0.75": "0.75",
    "1.00": "1.00",
    "1.25": "1.25",
    "1.50": "0.75",
    "2.00": "1.00",
    "2.25": "1.13",
    "2.50": "1.25",
    "2.75": "0.92",
    "3.00": "1.00",
    "3.25": "1.02",
    "3.50": "1.17",
    "3.75": "1.25",
    "4.00": "1.00",
    "4.25": "1.06",
    "4.50": "1.13",
    "4.75": "1.19",
    "5.00": "1.25",
    "5.25": "1.05",
    "5.50": "1.10",
    "5.75": "1.15",
    "6.00": "1.20",
    "6.25": "1.25",
    "6.50": "1.08",
    "6.75": "1.13",
    "7.00": "1.17",
    "7.25": "1.208",
    "7.50": "1.25",
    "8.00": "1.142",
    "8.25": "1.16",
    "8.50": "1.06",
    "9.00": "1.125",
    "9.50": "1.187",
    "10.00": "1.25",
    "11.00": "1.22",
    "11.50": "1.15",
    "12.00": "1.20",
    "12.50": "1.25",
    "13.00": "1.18",
    "13.50": "1.23",
    "14.00": "1.16",
    "14.50": "1.21",
    "15.00": "1.25",
    "16.00": "1.14",
    "16.50": "1.1786",
    "18.00": "1.25"
  };

  function getForProductionQty(value) {
    var quantity = Number(String(value || "").trim());
    if (!Number.isFinite(quantity) || quantity <= 0) return "";
    var roundedQuantity = quantity.toFixed(2);
    if (Math.abs(quantity - Number(roundedQuantity)) > 0.0000001) return "";
    return sizesByProductionQty[roundedQuantity] || "";
  }

  var api = { getForProductionQty: getForProductionQty };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.batchSizeLookup = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

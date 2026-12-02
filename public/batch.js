(function () {
  "use strict";

  var batchForm = document.getElementById("batchForm");
  var challanForm = document.getElementById("challanForm");
  if (!batchForm || !challanForm) return;

  var ingredientNames = [
    "R/SAND", "C/SAND", "10MM", "20MM", "Agg5", "Agg6", "Cem1", "CGBS",
    "Cem3", "Cem4", "Flyash", "Water", "Ice", "Slurr", "Silica",
    "Admix1.1", "Admix1.2", "Admix2.1", "Admix2.2"
  ];
  var correctionNames = [
    "G1MoI", "G2MoI", "G3MoI", "G4MoI", "G5MoI", "G6MoI",
    "C1CoI", "C2CoI", "C3CoI", "C4CoI", "C5CoI", "W1.Co",
    "W2.Co", "Si.Co", "Adm11.Co", "Adm12.Co", "Adm21.Co", "Adm22.Co"
  ];
  var actualRowCount = 6;
  var correctionRowCount = 4;
  var message = document.getElementById("batchMessage");
  var saveButton = document.getElementById("saveBatchButton");
  var printButton = document.getElementById("printBatchButton");
  var batchPreviewDocument = document.getElementById("batchPreviewDocument");
  var batchPreviewBatchNo = document.getElementById("batchPreviewBatchNo");
  var batchPreviewSearchForm = document.getElementById("batchPreviewSearchForm");
  var batchPreviewSearchInput = document.getElementById("batchPreviewSearchBatchNo");
  var batchPreviewSearchButton = document.getElementById("batchPreviewSearchButton");
  var batchPreviewSearchMessage = document.getElementById("batchPreviewSearchMessage");
  var restoreCurrentBatchPreviewButton = document.getElementById("restoreCurrentBatchPreviewButton");
  var batchPreviewPreviousButton = document.getElementById("batchPreviewPreviousButton");
  var batchPreviewCurrentButton = document.getElementById("batchPreviewCurrentButton");
  var batchPreviewNextButton = document.getElementById("batchPreviewNextButton");
  var batchNavigationMessage = document.getElementById("batchNavigationMessage");
  var printDocument = document.getElementById("batchPrintDocument");
  var mixSuggestions = document.getElementById("mixSuggestions");
  var mixSuggestionsMessage = document.getElementById("mixSuggestionsMessage");
  var batchLoadRequestId = 0;
  var batchPreviewRequestId = 0;
  var batchNavigationRequestId = 0;
  var batchPreviewScheduled = false;
  var batchPreviewRecord = null;
  function makeCell(tagName, text, className) {
    var cell = document.createElement(tagName);
    if (text !== undefined) cell.textContent = text;
    if (className) cell.className = className;
    return cell;
  }

  function makeReadingInput(attributes) {
    var input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.setAttribute("aria-label", attributes.label);
    input.dataset.ingredientIndex = attributes.ingredientIndex;
    input.dataset.readingType = attributes.readingType;
    if (attributes.rowIndex !== undefined) input.dataset.rowIndex = attributes.rowIndex;
    return input;
  }

  function buildIngredientTable() {
    var head = document.getElementById("ingredientTableHead");
    var body = document.getElementById("ingredientTableBody");
    var headerRow = document.createElement("tr");
    headerRow.appendChild(makeCell("th", "Reading"));
    ingredientNames.forEach(function (name) {
      headerRow.appendChild(makeCell("th", name));
    });
    head.appendChild(headerRow);

    var rowLabels = ["Recipe", "Target"];
    for (var batchIndex = 0; batchIndex < actualRowCount; batchIndex += 1) {
      rowLabels.push("Batch " + (batchIndex + 1));
    }
    rowLabels.push("Total Act.", "Total Tar.");
    rowLabels.forEach(function (rowLabel, rowIndex) {
      var row = document.createElement("tr");
      row.appendChild(makeCell("th", rowLabel));
      ingredientNames.forEach(function (name, ingredientIndex) {
        var type;
        var inputRow;
        if (rowIndex === 0) type = "recipe";
        else if (rowIndex === 1) type = "target";
        else if (rowIndex < 2 + actualRowCount) {
          type = "actual";
          inputRow = rowIndex - 2;
        } else if (rowIndex === 2 + actualRowCount) type = "totalActual";
        else type = "totalTarget";
        var input = makeReadingInput({
          ingredientIndex: ingredientIndex,
          readingType: type,
          rowIndex: inputRow,
          label: rowLabel + " " + name
        });
        var cell = document.createElement("td");
        cell.appendChild(input);
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
  }

  function buildCorrectionTable() {
    var head = document.getElementById("correctionTableHead");
    var body = document.getElementById("correctionTableBody");
    var headerRow = document.createElement("tr");
    headerRow.appendChild(makeCell("th", "Correction"));
    correctionNames.forEach(function (name) {
      headerRow.appendChild(makeCell("th", name));
    });
    head.appendChild(headerRow);

    for (var rowIndex = 0; rowIndex < correctionRowCount; rowIndex += 1) {
      var row = document.createElement("tr");
      row.appendChild(makeCell("th", "Reading " + (rowIndex + 1)));
      correctionNames.forEach(function (name, correctionIndex) {
        var input = document.createElement("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.dataset.correctionIndex = correctionIndex;
        input.dataset.rowIndex = rowIndex;
        input.setAttribute("aria-label", name + " reading " + (rowIndex + 1));
        var cell = document.createElement("td");
        cell.appendChild(input);
        row.appendChild(cell);
      });
      body.appendChild(row);
    }
  }

  function challanValue(name) {
    var field = challanForm.elements.namedItem(name);
    return field ? field.value.trim() : "";
  }

  function setValue(name, value) {
    var field = batchForm.elements.namedItem(name);
    if (field) field.value = value || "";
  }

  function syncFromChallan() {
    setValue("batchNo", challanValue("batchNo"));
    setValue("customerName", challanValue("customer"));
    setValue("siteAddress", challanValue("site"));
    setValue("truckDriver", challanValue("driver"));
    setValue("productionQty", challanValue("batchQty"));
    setValue("totalOrderedQty", challanValue("orderedQty"));
    setValue("withThisLoad", challanValue("batchQty"));
    setValue("truckNo", challanValue("vehicle"));

    if (!batchForm.elements.namedItem("batchDate").value) {
      setValue("batchDate", challanValue("date"));
    }
    if (!batchForm.elements.namedItem("batchStartTime").value) {
      setValue("batchStartTime", challanValue("loadingTime"));
    }
    if (!batchForm.elements.namedItem("recipeName").value) {
      setValue("recipeName", challanValue("grade"));
    }
  }

  function clearBatchReadings() {
    batchForm.querySelectorAll("[data-ingredient-index], [data-correction-index]").forEach(function (input) {
      input.value = "";
    });
    [
      "batchDate", "batchStartTime", "plantSerialNo", "batchEndTime",
      "batcherName", "recipeCode", "recipeName", "returnedQty", "batchSize"
    ].forEach(function (name) {
      setValue(name, "");
    });
  }

  function updateAvailability() {
    var hasChallan = Boolean(batchForm.dataset.challanId);
    var hasBatchNo = Boolean(challanValue("batchNo"));
    var enabled = hasChallan && hasBatchNo;
    saveButton.disabled = !enabled;
    printButton.disabled = !enabled;
    if (!hasChallan) {
      message.textContent = "Save the challan first. Batch reports are saved against the currently open challan.";
      message.classList.add("is-error");
    } else if (!hasBatchNo) {
      message.textContent = "Enter and save a Batch No. in the challan section before generating its batch report.";
      message.classList.add("is-error");
    } else if (message.textContent.indexOf("Save the challan first.") === 0 ||
      message.textContent.indexOf("Enter and save a Batch No.") === 0) {
      showMessage("");
    }
  }

  function showMessage(text, isError) {
    message.textContent = text || "";
    message.classList.toggle("is-error", Boolean(isError));
    message.classList.toggle("is-success", Boolean(text) && !isError);
  }

  function readPayload() {
    var header = {};
    [
      "batchDate", "batchStartTime", "batchEndTime", "plantSerialNo",
      "batcherName", "recipeCode", "recipeName", "returnedQty", "batchSize"
    ].forEach(function (name) {
      header[name] = batchForm.elements.namedItem(name).value;
    });

    var ingredients = ingredientNames.map(function (name, index) {
      var ingredient = { name: name, actuals: [] };
      batchForm.querySelectorAll("[data-ingredient-index='" + index + "']").forEach(function (input) {
        var readingType = input.dataset.readingType;
        if (readingType === "actual") ingredient.actuals[Number(input.dataset.rowIndex)] = input.value;
        else ingredient[readingType] = input.value;
      });
      return ingredient;
    });
    var corrections = correctionNames.map(function (name, index) {
      var correction = { name: name, readings: [] };
      batchForm.querySelectorAll("[data-correction-index='" + index + "']").forEach(function (input) {
        correction.readings[Number(input.dataset.rowIndex)] = input.value;
      });
      return correction;
    });
    return { header: header, ingredients: ingredients, corrections: corrections };
  }

  function fillPayload(data) {
    if (!data) return;
    Object.keys(data.header || {}).forEach(function (name) {
      setValue(name, data.header[name]);
    });
    (data.ingredients || []).forEach(function (ingredient, index) {
      batchForm.querySelectorAll("[data-ingredient-index='" + index + "']").forEach(function (input) {
        var readingType = input.dataset.readingType;
        input.value = readingType === "actual"
          ? (ingredient.actuals || [])[Number(input.dataset.rowIndex)] || ""
          : ingredient[readingType] || "";
      });
    });
    (data.corrections || []).forEach(function (correction, index) {
      batchForm.querySelectorAll("[data-correction-index='" + index + "']").forEach(function (input) {
        input.value = (correction.readings || [])[Number(input.dataset.rowIndex)] || "";
      });
    });
  }

  async function responseJson(response) {
    var result;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error("The server returned an unreadable response.");
    }
    if (!response.ok) {
      var failure = new Error(result.error || "The request failed.");
      failure.fields = result.fields || {};
      throw failure;
    }
    return result;
  }

  async function loadBatch() {
    var challanId = batchForm.dataset.challanId;
    if (!challanId) return;
    var requestId = ++batchLoadRequestId;
    try {
      var response = await fetch("/api/batches/" + encodeURIComponent(challanId));
      var result = await responseJson(response);
      if (requestId !== batchLoadRequestId || challanId !== batchForm.dataset.challanId) return;
      if (result.batch) {
        fillPayload(result.batch.data);
        syncFromChallan();
        renderBatchPreview();
        showMessage("Saved batch report loaded for this challan.", false);
      }
    } catch (error) {
      if (requestId !== batchLoadRequestId || challanId !== batchForm.dataset.challanId) return;
      showMessage("Unable to load batch report: " + error.message, true);
    }
  }

  async function loadSavedMixOptions() {
    try {
      var response = await fetch("/api/saved-options?type=mix");
      var result = await responseJson(response);
      mixSuggestions.replaceChildren();
      result.options.forEach(function (option) {
        var element = document.createElement("option");
        element.value = option.value;
        mixSuggestions.appendChild(element);
      });
      mixSuggestionsMessage.textContent = "";
    } catch (error) {
      mixSuggestionsMessage.textContent = "Unable to load saved mix options: " + error.message;
    }
  }

  async function saveBatch() {
    if (!batchForm.dataset.challanId || !challanValue("batchNo")) {
      updateAvailability();
      return false;
    }
    if (!batchForm.reportValidity()) return false;

    saveButton.disabled = true;
    printButton.disabled = true;
    showMessage("Saving batch report…", false);
    try {
      var response = await fetch("/api/batches/" + encodeURIComponent(batchForm.dataset.challanId), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: readPayload() })
      });
      var result = await responseJson(response);
      showMessage("Batch report saved for Batch No. " + challanValue("batchNo") + ".", false);
      refreshBatchNavigation(batchForm.dataset.challanId);
      return true;
    } catch (error) {
      showMessage(error.message, true);
      return false;
    } finally {
      updateAvailability();
    }
  }

  function appendIdentity(identity, label, value) {
    var line = document.createElement("div");
    var strong = document.createElement("b");
    strong.textContent = label + ": ";
    line.appendChild(strong);
    line.appendChild(document.createTextNode(value || ""));
    identity.appendChild(line);
  }

  function makePrintTable(headers, rows, firstColumnWidth) {
    var table = document.createElement("table");
    if (firstColumnWidth) table.className = "batch-report-table";
    var thead = document.createElement("thead");
    var headerRow = document.createElement("tr");
    headers.forEach(function (header, index) {
      headerRow.appendChild(makeCell("th", header, index === 0 ? "report-row-label" : ""));
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    rows.forEach(function (rowData) {
      var row = document.createElement("tr");
      if (rowData.total) row.className = "batch-total-row";
      row.appendChild(makeCell("th", rowData.label, "report-row-label"));
      rowData.values.forEach(function (value) {
        row.appendChild(makeCell("td", value || ""));
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    return table;
  }

  function getReportHeaderValue(name, previewRecord) {
    if (!previewRecord) return batchForm.elements.namedItem(name).value;

    var challan = previewRecord.challan || {};
    var header = previewRecord.batch.data.header || {};
    var challanFields = {
      batchNo: "batchNo",
      truckDriver: "driver",
      customerName: "customer",
      productionQty: "batchQty",
      siteAddress: "site",
      totalOrderedQty: "orderedQty",
      withThisLoad: "batchQty",
      truckNo: "vehicle"
    };
    var challanField = challanFields[name];
    return challanField ? challan[challanField] || "" : header[name] || "";
  }

  function buildBatchReport(previewRecord) {
    var report = document.createElement("div");
    report.className = "batch-report";

    var reportHeader = document.createElement("header");
    reportHeader.className = "batch-report-header";
    var system = document.createElement("div");
    system.className = "batch-system";
    var systemLogo = document.createElement("img");
    systemLogo.src = "/schewing.png";
    systemLogo.alt = "Schwing Stetter";
    system.appendChild(systemLogo);
    var systemName = document.createElement("span");
    systemName.textContent = "Schwing Stetter / MIC 360 Control System";
    system.appendChild(systemName);
    reportHeader.appendChild(system);
    var companyName = document.createElement("h1");
    companyName.textContent = document.querySelector(".brand-name").textContent;
    reportHeader.appendChild(companyName);
    var title = document.createElement("h2");
    title.textContent = "Autographic / Batch Report / Delivery Note";
    reportHeader.appendChild(title);
    report.appendChild(reportHeader);

    var identity = document.createElement("div");
    identity.className = "batch-report-identity";
    [
      ["Batch Date", "batchDate"],
      ["Batch Start Time", "batchStartTime"],
      ["Plant Serial No.", "plantSerialNo"],
      ["Batch End Time", "batchEndTime"],
      ["Batcher Name", "batcherName"],
      ["Batch No.", "batchNo"],
      ["Truck Driver", "truckDriver"],
      ["Customer Name", "customerName"],
      ["Production Qty.", "productionQty"],
      ["Site Address", "siteAddress"],
      ["Returned Qty.", "returnedQty"],
      ["Recipe Code", "recipeCode"],
      ["Total Ordered Qty.", "totalOrderedQty"],
      ["Recipe Name", "recipeName"],
      ["With This Load", "withThisLoad"],
      ["Truck No.", "truckNo"],
      ["Batch Size", "batchSize"]
    ].forEach(function (entry) {
      appendIdentity(identity, entry[0], getReportHeaderValue(entry[1], previewRecord));
    });
    report.appendChild(identity);

    var ingredientRows = [];
    var names = ["Recipe", "Target"];
    for (var actualIndex = 0; actualIndex < actualRowCount; actualIndex += 1) {
      names.push("Batch " + (actualIndex + 1));
    }
    names.push("Total Act.", "Total Tar.");
    var reportIngredients = previewRecord ? previewRecord.batch.data.ingredients : null;
    names.forEach(function (label, rowIndex) {
      var values = ingredientNames.map(function (name, ingredientIndex) {
        if (reportIngredients) {
          var ingredient = reportIngredients[ingredientIndex] || {};
          if (rowIndex === 0) return ingredient.recipe || "";
          if (rowIndex === 1) return ingredient.target || "";
          if (rowIndex < 2 + actualRowCount) return ingredient.actuals[rowIndex - 2] || "";
          return rowIndex === 2 + actualRowCount ? ingredient.totalActual || "" : ingredient.totalTarget || "";
        }
        var input = batchForm.querySelector(
          "[data-ingredient-index='" + ingredientIndex + "'][data-reading-type='" +
          (rowIndex === 0 ? "recipe" : rowIndex === 1 ? "target" :
            rowIndex < 2 + actualRowCount ? "actual" : rowIndex === 2 + actualRowCount ? "totalActual" : "totalTarget") +
          "']" + (rowIndex >= 2 && rowIndex < 2 + actualRowCount
            ? "[data-row-index='" + (rowIndex - 2) + "']"
            : "")
        );
        return input ? input.value : "";
      });
      ingredientRows.push({
        label: label,
        values: values,
        total: rowIndex >= 2 + actualRowCount
      });
    });
    report.appendChild(makePrintTable(["Reading"].concat(ingredientNames), ingredientRows, true));

    var correctionSection = document.createElement("section");
    correctionSection.className = "batch-report-corrections";
    var correctionTitle = document.createElement("h3");
    correctionTitle.textContent = "Moisture Correction & Other Component Correction";
    correctionSection.appendChild(correctionTitle);
    var correctionRows = [];
    var reportCorrections = previewRecord ? previewRecord.batch.data.corrections : null;
    for (var correctionRow = 0; correctionRow < correctionRowCount; correctionRow += 1) {
      correctionRows.push({
        label: "Reading " + (correctionRow + 1),
        values: correctionNames.map(function (name, correctionIndex) {
          if (reportCorrections) {
            var correction = reportCorrections[correctionIndex] || {};
            return correction.readings[correctionRow] || "";
          }
          var input = batchForm.querySelector(
            "[data-correction-index='" + correctionIndex + "'][data-row-index='" + correctionRow + "']"
          );
          return input ? input.value : "";
        })
      });
    }
    correctionSection.appendChild(makePrintTable(["Correction"].concat(correctionNames), correctionRows, true));
    report.appendChild(correctionSection);
    return report;
  }

  function renderBatchPreview() {
    batchPreviewDocument.replaceChildren(buildBatchReport(batchPreviewRecord));
    batchPreviewBatchNo.value = batchPreviewRecord
      ? (batchPreviewRecord.challan.batchNo || "")
      : challanValue("batchNo");
    restoreCurrentBatchPreviewButton.hidden = !batchPreviewRecord;
  }

  function setBatchNavigation(previousId, nextId) {
    batchPreviewPreviousButton.dataset.targetId = previousId || "";
    batchPreviewPreviousButton.disabled = !previousId;
    batchPreviewNextButton.dataset.targetId = nextId || "";
    batchPreviewNextButton.disabled = !nextId;
  }

  async function refreshBatchNavigation(currentId) {
    var requestId = ++batchNavigationRequestId;
    var url = "/api/batches/navigation";
    if (currentId) url += "?currentId=" + encodeURIComponent(currentId);
    try {
      var response = await fetch(url);
      var result = await responseJson(response);
      if (requestId !== batchNavigationRequestId) return;
      setBatchNavigation(result.previousId, result.nextId);
      batchNavigationMessage.textContent = "";
      batchNavigationMessage.classList.remove("is-error");
    } catch (error) {
      if (requestId !== batchNavigationRequestId) return;
      setBatchNavigation("", "");
      batchNavigationMessage.textContent = "Unable to load batch navigation: " + error.message;
      batchNavigationMessage.classList.add("is-error");
    }
  }

  async function searchBatchPreview(event) {
    event.preventDefault();
    var batchNo = batchPreviewSearchInput.value.trim();
    if (!batchNo) {
      batchPreviewSearchMessage.textContent = "Enter a batch number to search.";
      batchPreviewSearchMessage.classList.add("is-error");
      batchPreviewSearchInput.focus();
      return;
    }

    var requestId = ++batchPreviewRequestId;
    batchPreviewSearchButton.disabled = true;
    batchPreviewSearchMessage.textContent = "Searching…";
    batchPreviewSearchMessage.classList.remove("is-error");
    try {
      var params = new URLSearchParams({ batchNo: batchNo });
      var response = await fetch("/api/batches/search?" + params.toString());
      var result = await responseJson(response);
      if (requestId !== batchPreviewRequestId) return;
      batchPreviewRecord = result;
      renderBatchPreview();
      batchPreviewSearchMessage.textContent =
        "Showing batch " + (result.challan.batchNo || batchNo) + " in preview only. The form is unchanged.";
      await refreshBatchNavigation(result.batch.challanId);
    } catch (error) {
      if (requestId !== batchPreviewRequestId) return;
      batchPreviewSearchMessage.textContent = error.message;
      batchPreviewSearchMessage.classList.add("is-error");
    } finally {
      batchPreviewSearchButton.disabled = false;
    }
  }

  async function openBatchNeighbor(button) {
    var challanId = button.dataset.targetId;
    if (!challanId) return;
    var requestId = ++batchPreviewRequestId;
    button.disabled = true;
    batchNavigationMessage.textContent = "Loading batch report…";
    batchNavigationMessage.classList.remove("is-error");
    try {
      var response = await fetch("/api/batches/" + encodeURIComponent(challanId));
      var result = await responseJson(response);
      if (requestId !== batchPreviewRequestId) return;
      if (!result.batch) throw new Error("No saved batch report was found.");
      batchPreviewRecord = result;
      renderBatchPreview();
      batchPreviewSearchMessage.textContent =
        "Showing batch " + (result.challan.batchNo || "") + " in preview only. The form is unchanged.";
      batchPreviewSearchMessage.classList.remove("is-error");
      await refreshBatchNavigation(result.batch.challanId);
    } catch (error) {
      if (requestId !== batchPreviewRequestId) return;
      batchNavigationMessage.textContent = error.message;
      batchNavigationMessage.classList.add("is-error");
    } finally {
      button.disabled = !button.dataset.targetId;
    }
  }

  function showCurrentBatchPreview() {
    batchPreviewRequestId += 1;
    batchPreviewRecord = null;
    batchPreviewSearchMessage.textContent = "";
    batchPreviewSearchMessage.classList.remove("is-error");
    renderBatchPreview();
    refreshBatchNavigation(batchForm.dataset.challanId);
  }

  function scheduleBatchPreview() {
    batchPreviewRequestId += 1;
    if (batchPreviewRecord) {
      batchPreviewRecord = null;
      batchPreviewSearchMessage.textContent = "";
      batchPreviewSearchMessage.classList.remove("is-error");
    }
    if (batchPreviewScheduled) return;
    batchPreviewScheduled = true;
    window.requestAnimationFrame(function () {
      batchPreviewScheduled = false;
      renderBatchPreview();
    });
  }

  function buildPrintReport() {
    printDocument.replaceChildren(buildBatchReport());
  }

  async function printBatch() {
    var saved = await saveBatch();
    if (!saved) return;
    buildPrintReport();
    document.body.classList.add("printing-batch");
    window.print();
  }

  buildIngredientTable();
  buildCorrectionTable();
  loadSavedMixOptions();
  batchForm.dataset.challanId = challanForm.dataset.recordId || "";
  syncFromChallan();
  updateAvailability();
  renderBatchPreview();
  refreshBatchNavigation(batchForm.dataset.challanId);

  batchForm.addEventListener("input", scheduleBatchPreview);
  batchForm.addEventListener("change", scheduleBatchPreview);
  batchPreviewSearchForm.addEventListener("submit", searchBatchPreview);
  batchPreviewCurrentButton.addEventListener("click", showCurrentBatchPreview);
  restoreCurrentBatchPreviewButton.addEventListener("click", showCurrentBatchPreview);
  batchPreviewPreviousButton.addEventListener("click", function () {
    openBatchNeighbor(batchPreviewPreviousButton);
  });
  batchPreviewNextButton.addEventListener("click", function () {
    openBatchNeighbor(batchPreviewNextButton);
  });

  challanForm.addEventListener("input", function (event) {
    if ([
      "batchNo", "customer", "site", "driver", "batchQty", "orderedQty",
      "vehicle", "date", "loadingTime", "grade"
    ].includes(event.target.name)) {
      syncFromChallan();
      updateAvailability();
      scheduleBatchPreview();
    }
  });
  challanForm.addEventListener("change", function () {
    syncFromChallan();
    updateAvailability();
    scheduleBatchPreview();
  });
  new MutationObserver(function () {
    var previousId = batchForm.dataset.challanId;
    batchForm.dataset.challanId = challanForm.dataset.recordId || "";
    if (previousId && previousId !== batchForm.dataset.challanId) {
      batchLoadRequestId += 1;
      clearBatchReadings();
      batchPreviewRecord = null;
      batchPreviewSearchMessage.textContent = "";
    }
    syncFromChallan();
    updateAvailability();
    scheduleBatchPreview();
    refreshBatchNavigation(batchForm.dataset.challanId);
    if (batchForm.dataset.challanId && batchForm.dataset.challanId !== previousId) loadBatch();
  }).observe(challanForm, { attributes: true, attributeFilter: ["data-record-id"] });

  saveButton.addEventListener("click", saveBatch);
  printButton.addEventListener("click", printBatch);
  window.addEventListener("afterprint", function () {
    document.body.classList.remove("printing-batch");
  });

  if (batchForm.dataset.challanId) loadBatch();
})();

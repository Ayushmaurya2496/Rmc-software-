(function () {
  "use strict";

  var batchForm = document.getElementById("batchForm");
  var challanForm = document.getElementById("challanForm");
  if (!batchForm || !challanForm) return;
  var isDummyMode = challanForm.dataset.dummyMode === "true";
  var batchSizeLookup = window.batchSizeLookup &&
    typeof window.batchSizeLookup.getForProductionQty === "function"
    ? window.batchSizeLookup
    : null;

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
  var actualRowCount = 12;
  var correctionRowCount = 4;
  var message = document.getElementById("batchMessage");
  var batchSizeHint = document.querySelector("#batchSize + small");
  if (!batchSizeLookup) {
    console.error("The batch-size lookup script is unavailable.");
    if (batchSizeHint) {
      batchSizeHint.textContent = "Automatic lookup unavailable; enter Batch Size manually.";
    }
  }
  var saveButton = document.getElementById("saveBatchButton");
  var selectSavedMixButton = document.getElementById("selectSavedMixButton");
  var generateRecipeButton = document.getElementById("generateRecipeButton");
  var savedMixPicker = document.getElementById("savedMixPicker");
  var closeSavedMixPickerButton = document.getElementById("closeSavedMixPicker");
  var savedMixPickerSearch = document.getElementById("savedMixPickerSearch");
  var savedMixPickerMessage = document.getElementById("savedMixPickerMessage");
  var savedMixPickerList = document.getElementById("savedMixPickerList");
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
  var targetCalculationRequestId = 0;
  var targetCalculationPending = false;
  var targetCalculationFailed = false;
  var savedMixRequestId = 0;
  var savedMixPickerRequestId = 0;
  var targetCalculationTimer = null;
  var savedMixPickerRecords = [];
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
    rowLabels.push("Total", "Act.", "Tar.");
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
        } else if (rowIndex === 2 + actualRowCount) type = "totalHeading";
        else if (rowIndex === 3 + actualRowCount) type = "totalActual";
        else type = "totalTarget";
        var cell = document.createElement("td");
        if (type !== "totalHeading") {
          var input = makeReadingInput({
            ingredientIndex: ingredientIndex,
            readingType: type,
            rowIndex: inputRow,
            label: rowLabel + " " + name
          });
          cell.appendChild(input);
        }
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
        input.value = "0.0";
        input.setAttribute("aria-label", name + " reading " + (rowIndex + 1));
        input.addEventListener("blur", function () {
          if (!input.value.trim()) input.value = "0.0";
        });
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

  function correctionReadingValue(value) {
    var reading = value === undefined || value === null ? "" : String(value).trim();
    return !reading || Number(reading) === 0 ? "0.0" : reading;
  }

  function setValue(name, value) {
    var field = batchForm.elements.namedItem(name);
    if (field) field.value = value || "";
  }

  function syncFromChallan(forceBatchSize) {
    var productionQty = challanValue("batchQty");
    setValue("batchNo", challanValue("batchNo"));
    setValue("customerName", challanValue("customer"));
    setValue("siteAddress", challanValue("site"));
    setValue("truckDriver", challanValue("driver"));
    setValue("productionQty", productionQty);
    setValue("totalOrderedQty", challanValue("orderedQty"));
    setValue("withThisLoad", productionQty);
    setValue("truckNo", challanValue("vehicle"));

    var batchSizeField = batchForm.elements.namedItem("batchSize");
    if (batchSizeLookup && (forceBatchSize || !batchSizeField.value.trim())) {
      var mappedBatchSize = batchSizeLookup.getForProductionQty(productionQty);
      var previousBatchSize = batchSizeField.value;
      if (mappedBatchSize || forceBatchSize) {
        batchSizeField.value = mappedBatchSize;
        if (previousBatchSize !== mappedBatchSize) {
          batchSizeField.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    }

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
    batchForm.querySelectorAll("[data-ingredient-index]").forEach(function (input) {
      input.value = "";
    });
    batchForm.querySelectorAll("[data-correction-index]").forEach(function (input) {
      input.value = "0.0";
    });
    [
      "batchDate", "batchStartTime", "plantSerialNo", "batchEndTime",
      "batcherName", "recipeCode", "recipeName", "returnedQty", "batchSize"
    ].forEach(function (name) {
      setValue(name, "");
    });
  }

  function hasCompleteRecipe() {
    var batchSize = batchForm.elements.namedItem("batchSize").value.trim();
    if (!/^\d{1,8}(?:\.\d{1,4})?$/.test(batchSize) || Number(batchSize) <= 0) return false;
    var recipes = ingredientNames.map(function (_, index) {
      var input = batchForm.querySelector(
        "[data-ingredient-index='" + index + "'][data-reading-type='recipe']"
      );
      return input && /^\d{1,8}(?:\.\d{1,3})?$/.test(input.value.trim())
        ? Number(input.value.trim())
        : null;
    });
    return recipes.every(function (value) { return value !== null; }) &&
      recipes.some(function (value) { return value > 0; });
  }

  function scheduleTargetGeneration() {
    targetCalculationRequestId += 1;
    var requestId = targetCalculationRequestId;
    window.clearTimeout(targetCalculationTimer);
    if (!hasCompleteRecipe()) {
      targetCalculationPending = false;
      targetCalculationFailed = false;
      batchForm.querySelectorAll("[data-reading-type='target']").forEach(function (input) {
        input.value = "";
      });
      updateAvailability();
      scheduleBatchPreview();
      return;
    }

    targetCalculationPending = true;
    targetCalculationFailed = false;
    updateAvailability();
    targetCalculationTimer = window.setTimeout(async function () {
      try {
        var recipes = ingredientNames.map(function (name, index) {
          var input = batchForm.querySelector(
            "[data-ingredient-index='" + index + "'][data-reading-type='recipe']"
          );
          return { name: name, value: input ? input.value : "" };
        });
        var response = await fetch("/api/batches/calculate-targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchSize: batchForm.elements.namedItem("batchSize").value,
            recipes: recipes
          })
        });
        var result = await responseJson(response);
        if (requestId !== targetCalculationRequestId) return;
        targetCalculationPending = false;
        result.targets.forEach(function (target, index) {
          var input = batchForm.querySelector(
            "[data-ingredient-index='" + index + "'][data-reading-type='target']"
          );
          if (input) input.value = target.value;
        });
        updateAvailability();
        showMessage("Target values updated from Recipe × Batch Size.", false);
        scheduleBatchPreview();
      } catch (error) {
        if (requestId === targetCalculationRequestId) {
          targetCalculationPending = false;
          targetCalculationFailed = true;
          batchForm.querySelectorAll("[data-reading-type='target']").forEach(function (input) {
            input.value = "";
          });
          updateAvailability();
          showMessage("Unable to recalculate targets: " + error.message, true);
          scheduleBatchPreview();
        }
      }
    }, 250);
  }

  function updateAvailability() {
    var hasChallan = isDummyMode || Boolean(batchForm.dataset.challanId);
    var hasBatchNo = Boolean(challanValue("batchNo"));
    var enabled = hasChallan && hasBatchNo;
    var recipeReady = hasCompleteRecipe();
    var calculationBlocked = targetCalculationPending || (isDummyMode && targetCalculationFailed);
    saveButton.disabled = !enabled || !recipeReady || calculationBlocked;
    printButton.disabled = !enabled || !recipeReady || calculationBlocked;
    if (!hasChallan) {
      message.textContent = "Save the challan first. Batch reports are saved against the currently open challan.";
      message.classList.add("is-error");
    } else if (!hasBatchNo) {
      message.textContent = isDummyMode
        ? "Enter a sample Batch No. in the challan section before printing the batch report."
        : "Enter and save a Batch No. in the challan section before generating its batch report.";
      message.classList.add("is-error");
    } else if (!recipeReady) {
      message.textContent = "Enter a positive batch size and every Recipe per m³ value before preparing the batch. Use 0 for unused materials.";
      message.classList.add("is-error");
    } else if (targetCalculationPending) {
      message.textContent = "Updating target values…";
      message.classList.remove("is-error");
      message.classList.remove("is-success");
    } else if (isDummyMode && targetCalculationFailed) {
      message.textContent = "Target calculation failed. Check the connection, then edit a Recipe or Batch Size value to retry.";
      message.classList.add("is-error");
    } else if (message.textContent.indexOf("Save the challan first.") === 0 ||
      message.textContent.indexOf("Enter and save a Batch No.") === 0 ||
      message.textContent.indexOf("Enter a positive batch size") === 0) {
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
        correction.readings[Number(input.dataset.rowIndex)] = correctionReadingValue(input.value);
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
        var reading = (correction.readings || [])[Number(input.dataset.rowIndex)];
        input.value = correctionReadingValue(reading);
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
        targetCalculationPending = false;
        targetCalculationFailed = false;
        syncFromChallan();
        updateAvailability();
        renderBatchPreview();
        showMessage("Saved batch report loaded for this challan.", false);
      }
    } catch (error) {
      if (requestId !== batchLoadRequestId || challanId !== batchForm.dataset.challanId) return;
      showMessage("Unable to load batch report: " + error.message, true);
    }
  }

  async function loadSavedMixOptions() {
    if (isDummyMode) return;
    try {
      var response = await fetch("/api/saved-options?type=mix");
      var result = await responseJson(response);
      mixSuggestions.replaceChildren();
      result.options.forEach(function (option) {
        var element = document.createElement("option");
        element.value = option.value;
        mixSuggestions.appendChild(element);
      });
      mixSuggestionsMessage.textContent = "Select a saved Mix design to load its Recipe per m³ values.";
    } catch (error) {
      mixSuggestionsMessage.textContent = "Unable to load saved mix options: " + error.message;
    }
  }

  function renderSavedMixPickerOptions() {
    var query = savedMixPickerSearch.value.trim().toLocaleLowerCase();
    var matches = savedMixPickerRecords.filter(function (mix) {
      return [
        mix.mixName,
        mix.party,
        mix.address,
        mix.date,
        mix.time
      ].some(function (value) {
        return String(value || "").toLocaleLowerCase().includes(query);
      });
    });
    savedMixPickerList.replaceChildren();
    matches.forEach(function (mix) {
      var option = document.createElement("button");
      option.className = "saved-mix-choice";
      option.type = "button";

      var title = document.createElement("span");
      title.className = "saved-mix-choice-title";
      title.textContent = mix.mixName + " · " + (mix.standardBatchSize || "1.000") + " m³";
      option.appendChild(title);

      var details = document.createElement("span");
      details.className = "saved-mix-choice-meta";
      details.textContent = [mix.party, mix.address, mix.date, mix.time].filter(Boolean).join(" · ");
      option.appendChild(details);

      var materials = document.createElement("span");
      materials.className = "saved-mix-choice-materials";
      materials.textContent = (mix.materials || [])
        .filter(function (material) { return material.value; })
        .map(function (material) { return material.name + ": " + material.value; })
        .join(" · ") || "No material quantities";
      option.appendChild(materials);

      option.addEventListener("click", function () {
        applySavedMixToBatch(mix);
        closeSavedMixPicker();
      });
      savedMixPickerList.appendChild(option);
    });
    savedMixPickerMessage.classList.remove("is-error");
    if (!savedMixPickerRecords.length) {
      savedMixPickerMessage.textContent = "No saved Mix designs are available.";
    } else {
      savedMixPickerMessage.textContent = matches.length
        ? matches.length + (matches.length === 1 ? " Mix design found." : " Mix designs found.")
        : "No Mix designs match this filter.";
    }
  }

  function closeSavedMixPicker() {
    savedMixPicker.hidden = true;
    savedMixPickerRequestId += 1;
    selectSavedMixButton.focus();
  }

  async function openSavedMixPicker() {
    var requestId = ++savedMixPickerRequestId;
    savedMixPicker.hidden = false;
    savedMixPickerSearch.value = "";
    savedMixPickerSearch.disabled = false;
    savedMixPickerList.replaceChildren();
    savedMixPickerMessage.classList.remove("is-error");
    savedMixPickerMessage.textContent = "Loading saved Mix designs…";
    closeSavedMixPickerButton.focus();
    try {
      var mixes = [];
      var skip = 0;
      var hasMore = true;
      while (hasMore) {
        var response = await fetch("/api/saved-mixes?skip=" + skip);
        var result = await responseJson(response);
        mixes = mixes.concat(result.mixes);
        hasMore = result.hasMore;
        if (hasMore && (!Number.isSafeInteger(result.nextSkip) ||
          result.nextSkip <= skip || result.nextSkip > 10000000)) {
          throw new Error("The saved Mix list returned an invalid page offset.");
        }
        skip = result.nextSkip;
        if (hasMore) {
          savedMixPickerMessage.textContent = "Loading saved Mix designs… " + mixes.length + " loaded.";
        }
        if (requestId !== savedMixPickerRequestId) return;
      }
      if (requestId !== savedMixPickerRequestId) return;
      savedMixPickerRecords = mixes;
      renderSavedMixPickerOptions();
      closeSavedMixPickerButton.focus();
    } catch (error) {
      if (requestId !== savedMixPickerRequestId) return;
      savedMixPickerMessage.textContent = "Unable to load saved Mix designs: " + error.message;
      savedMixPickerMessage.classList.add("is-error");
      savedMixPickerSearch.disabled = true;
    }
  }

  function applySavedMixToBatch(mix) {
    var recipeNameField = batchForm.elements.namedItem("recipeName");
    var batchSizeField = batchForm.elements.namedItem("batchSize");
    var standardBatchSize = Number(mix.standardBatchSize || "1.000");
    if (!Number.isFinite(standardBatchSize) || standardBatchSize <= 0) standardBatchSize = 1;

    recipeNameField.value = mix.mixName || "";
    batchSizeField.value = (batchSizeLookup
      ? batchSizeLookup.getForProductionQty(batchForm.elements.namedItem("productionQty").value)
      : "") || mix.standardBatchSize || "1.000";
    recipeNameField.dispatchEvent(new Event("input", { bubbles: true }));
    batchSizeField.dispatchEvent(new Event("input", { bubbles: true }));

    var materialValues = new Map((mix.materials || []).map(function (material) {
      return [material.name, material.value];
    }));
    ingredientNames.forEach(function (name, index) {
      var input = batchForm.querySelector(
        "[data-ingredient-index='" + index + "'][data-reading-type='recipe']"
      );
      if (!input) return;
      var value = materialValues.get(name) || "";
      input.value = value
        ? (Number(value) / standardBatchSize).toFixed(3).replace(/\.?0+$/, "")
        : "0";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    mixSuggestionsMessage.textContent =
      "Loaded " + mix.mixName + " and its Recipe per m³ values. Targets are recalculating.";
  }

  async function loadSelectedSavedMix() {
    var recipeNameField = batchForm.elements.namedItem("recipeName");
    var mixName = recipeNameField.value.trim();
    if (!mixName) return;
    var requestId = ++savedMixRequestId;
    try {
      var response = await fetch("/api/saved-mixes/by-name?mixName=" + encodeURIComponent(mixName));
      var result = await responseJson(response);
      if (requestId !== savedMixRequestId ||
        recipeNameField.value.trim().toLocaleLowerCase() !== mixName.toLocaleLowerCase() ||
        !result.mix) return;
      applySavedMixToBatch(result.mix);
    } catch (error) {
      if (requestId === savedMixRequestId) {
        mixSuggestionsMessage.textContent = "Unable to load the selected Mix design: " + error.message;
      }
    }
  }

  async function saveBatch() {
    if (isDummyMode) {
      showMessage("Dummy batch reports cannot be saved.", true);
      return false;
    }
    if (!batchForm.dataset.challanId || !challanValue("batchNo")) {
      updateAvailability();
      return false;
    }
    if (targetCalculationPending) {
      showMessage("Wait for target values to finish updating before saving.", true);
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
      var savedIngredients = result.batch && result.batch.data && result.batch.data.ingredients;
      if (Array.isArray(savedIngredients)) {
        savedIngredients.forEach(function (ingredient, index) {
          var targetInput = batchForm.querySelector(
            "[data-ingredient-index='" + index + "'][data-reading-type='target']"
          );
          if (targetInput) targetInput.value = ingredient.target || "";
        });
        targetCalculationFailed = false;
        scheduleBatchPreview();
      }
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

  async function generateRecipeFromTargets() {
    targetCalculationRequestId += 1;
    window.clearTimeout(targetCalculationTimer);
    targetCalculationPending = false;
    targetCalculationFailed = false;
    var targets = ingredientNames.map(function (name, index) {
      var input = batchForm.querySelector(
        "[data-ingredient-index='" + index + "'][data-reading-type='target']"
      );
      return { name: name, value: input ? input.value : "" };
    });

    generateRecipeButton.disabled = true;
    showMessage("Generating recipe from target weights…", false);
    try {
      var response = await fetch("/api/batches/calculate-recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchSize: batchForm.elements.namedItem("batchSize").value,
          targets: targets
        })
      });
      var result = await responseJson(response);
      result.recipes.forEach(function (recipe, index) {
        var input = batchForm.querySelector(
          "[data-ingredient-index='" + index + "'][data-reading-type='recipe']"
        );
        if (input) input.value = recipe.value;
      });
      showMessage(
        "Recipe per m³ generated from target ÷ batch size. Moisture/absorption corrections were not applied.",
        false
      );
      updateAvailability();
      scheduleBatchPreview();
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      generateRecipeButton.disabled = false;
    }
  }

  function appendIdentity(identity, label, value) {
    var line = document.createElement("div");
    if (!label) {
      identity.appendChild(line);
      return;
    }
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
      else if (rowData.summary) row.className = "batch-summary-row";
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

    var identityTop = document.createElement("div");
    identityTop.className = "batch-report-identity-top";
    [
      ["Batch Date", "batchDate"],
      ["Plant Serial No.", "plantSerialNo"],
      ["Batch Start Time", "batchStartTime"],
      ["Batch End Time", "batchEndTime"],
      ["", ""],
      ["Batcher Name", "batcherName"]
    ].forEach(function (entry) {
      appendIdentity(identityTop, entry[0], entry[1] ? getReportHeaderValue(entry[1], previewRecord) : "");
    });
    report.appendChild(identityTop);

    var identity = document.createElement("div");
    identity.className = "batch-report-identity";
    [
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
      names.push("");
    }
    names.push("Total", "Act.", "Tar.");
    var reportIngredients = previewRecord ? previewRecord.batch.data.ingredients : null;
    names.forEach(function (label, rowIndex) {
      var values = ingredientNames.map(function (name, ingredientIndex) {
        if (reportIngredients) {
          var ingredient = reportIngredients[ingredientIndex] || {};
          if (rowIndex === 0) return ingredient.recipe || "";
          if (rowIndex === 1) return ingredient.target || "";
          if (rowIndex < 2 + actualRowCount) return (ingredient.actuals || [])[rowIndex - 2] || "";
          if (rowIndex === 2 + actualRowCount) return "";
          return rowIndex === 3 + actualRowCount
            ? ingredient.totalActual || ""
            : ingredient.totalTarget || "";
        }
        if (rowIndex === 2 + actualRowCount) return "";
        var input = batchForm.querySelector(
          "[data-ingredient-index='" + ingredientIndex + "'][data-reading-type='" +
          (rowIndex === 0 ? "recipe" : rowIndex === 1 ? "target" :
            rowIndex < 2 + actualRowCount ? "actual" :
              rowIndex === 3 + actualRowCount ? "totalActual" : "totalTarget") +
          "']" + (rowIndex >= 2 && rowIndex < 2 + actualRowCount
            ? "[data-row-index='" + (rowIndex - 2) + "']"
            : "")
        );
        return input ? input.value : "";
      });
      ingredientRows.push({
        label: label,
        values: values,
        total: rowIndex === 2 + actualRowCount,
        summary: rowIndex === 3 + actualRowCount || rowIndex === 4 + actualRowCount
      });
    });
    report.appendChild(makePrintTable([""].concat(ingredientNames), ingredientRows, true));

    var correctionSection = document.createElement("section");
    correctionSection.className = "batch-report-corrections";
    var correctionTitle = document.createElement("h3");
    correctionTitle.textContent = "Moisture Correction & Other Component Correction";
    correctionSection.appendChild(correctionTitle);
    var correctionRows = [];
    var reportCorrections = previewRecord ? previewRecord.batch.data.corrections : null;
    for (var correctionRow = 0; correctionRow < correctionRowCount; correctionRow += 1) {
      correctionRows.push({
        label: "",
        values: correctionNames.map(function (name, correctionIndex) {
          if (reportCorrections) {
            var correction = reportCorrections[correctionIndex] || {};
            var reading = correction.readings[correctionRow];
            return correctionReadingValue(reading);
          }
          var input = batchForm.querySelector(
            "[data-correction-index='" + correctionIndex + "'][data-row-index='" + correctionRow + "']"
          );
          return correctionReadingValue(input ? input.value : "");
        })
      });
    }
    correctionSection.appendChild(makePrintTable([""].concat(correctionNames), correctionRows, true));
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
    if (isDummyMode) {
      setBatchNavigation("", "");
      return;
    }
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
    if (isDummyMode) return;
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
    if (isDummyMode) return;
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
    if (isDummyMode) {
      if (!batchForm.reportValidity()) return;
      if (targetCalculationPending || targetCalculationFailed) {
        updateAvailability();
        return;
      }
      if (!hasCompleteRecipe()) {
        showMessage("Enter a positive batch size and every Recipe per m³ value before printing. Use 0 for unused materials.", true);
        return;
      }
      if (!challanValue("batchNo")) {
        updateAvailability();
        return;
      }
      buildPrintReport();
      document.body.classList.add("printing-batch");
      window.print();
      return;
    }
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

  batchForm.addEventListener("input", function (event) {
    scheduleBatchPreview();
    if (event.target.name === "batchSize" || event.target.dataset.readingType === "recipe") {
      scheduleTargetGeneration();
    }
  });
  selectSavedMixButton.addEventListener("click", openSavedMixPicker);
  closeSavedMixPickerButton.addEventListener("click", closeSavedMixPicker);
  savedMixPickerSearch.addEventListener("input", renderSavedMixPickerOptions);
  savedMixPicker.addEventListener("click", function (event) {
    if (event.target === savedMixPicker) closeSavedMixPicker();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !savedMixPicker.hidden) closeSavedMixPicker();
  });
  batchForm.elements.namedItem("recipeName").addEventListener("change", loadSelectedSavedMix);
  batchForm.addEventListener("change", function (event) {
    scheduleBatchPreview();
  });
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
      syncFromChallan(event.target.name === "batchQty");
      updateAvailability();
      scheduleBatchPreview();
    }
  });
  challanForm.addEventListener("change", function (event) {
    syncFromChallan(event.target.name === "batchQty");
    updateAvailability();
    scheduleBatchPreview();
  });
  new MutationObserver(function () {
    var previousId = batchForm.dataset.challanId;
    batchForm.dataset.challanId = challanForm.dataset.recordId || "";
    if (previousId && previousId !== batchForm.dataset.challanId) {
      batchLoadRequestId += 1;
      targetCalculationRequestId += 1;
      window.clearTimeout(targetCalculationTimer);
      targetCalculationPending = false;
      targetCalculationFailed = false;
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
  generateRecipeButton.addEventListener("click", generateRecipeFromTargets);
  printButton.addEventListener("click", printBatch);
  window.addEventListener("afterprint", function () {
    document.body.classList.remove("printing-batch");
  });

  if (batchForm.dataset.challanId) loadBatch();
})();

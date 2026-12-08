(function () {
  "use strict";

  var form = document.getElementById("challanForm");
  if (!form) return;

  var preview = document.getElementById("previewDocument");
  var bmcPreview = document.getElementById("bmcPreviewDocument");
  var printDocument = document.getElementById("printDocument");
  var message = document.getElementById("formMessage");
  var challanFields = document.getElementById("challanFields");
  var editButton = document.getElementById("editChallanButton");
  var newChallanButton = document.getElementById("newChallanButton");
  var deliveryTypeButtons = document.querySelectorAll("button[data-delivery-type]");
  var previousChallanButton = document.getElementById("previousChallanButton");
  var nextChallanButton = document.getElementById("nextChallanButton");
  var deleteChallanButton = document.getElementById("deleteChallanButton");
  var previewCurrentChallanButton = document.getElementById("previewCurrentChallanButton");
  var previewPreviousChallanButton = document.getElementById("previewPreviousChallanButton");
  var previewNextChallanButton = document.getElementById("previewNextChallanButton");
  var navigationMessage = document.getElementById("navigationMessage");
  var previewSearchForm = document.getElementById("previewSearchForm");
  var previewSearchInput = document.getElementById("previewSearchChallanNo");
  var previewSearchButton = document.getElementById("previewSearchButton");
  var previewSearchMessage = document.getElementById("previewSearchMessage");
  var previewBatchNo = document.getElementById("previewBatchNo");
  var restoreCurrentPreviewButton = document.getElementById("restoreCurrentPreviewButton");
  var overridePanel = document.getElementById("overridePanel");
  var summaryTimer;
  var summaryRequestId = 0;
  var navigationRequestId = 0;
  var saveFeedbackTimer;
  var fieldsLocked = false;
  var isDummyMode = form.dataset.dummyMode === "true";

  deleteChallanButton.disabled = !form.dataset.recordId;

  function displayDate(value) {
    if (!value) return "";
    var parts = value.split("-");
    return parts.length === 3 ? parts[2] + "/" + parts[1] + "/" + parts[0] : value;
  }

  function getPreviewCompany() {
    var companyData = {
      logo: preview.querySelector("[data-company-logo]").getAttribute("src")
    };
    Array.prototype.forEach.call(preview.querySelectorAll("[data-company-field]"), function (field) {
      companyData[field.getAttribute("data-company-field")] = field.textContent;
    });
    return companyData;
  }

  var currentPreviewCompany = getPreviewCompany();

  function displayBmcDate(value) {
    if (!value) return "";
    var parts = value.split("-");
    return parts.length === 3 ? parts[2] + "-" + parts[1] + "-" + parts[0] : value;
  }

  function renderBmcPreview(values) {
    var bmcValues = {
      customer: values.customer,
      siteAddress: [values.site, values.work].filter(Boolean).join(" "),
      challanNo: values.challanNo,
      date: displayBmcDate(values.date),
      work: values.work,
      pourLocation: values.pourLocation,
      settingTime: values.settingTime,
      driver: values.driver,
      orderedQty: values.orderedQty,
      vehicle: values.vehicle,
      batchQty: values.batchQty,
      grade: values.grade,
      mixCode: values.actualGrade,
      cement: values.cement,
      slumpPlant: values.slumpPlant,
      admixtureType: values.admixtureType,
      mineralAdmixture: "",
      admixtureName: values.admixtureName,
      minCement: values.minCement,
      wcRatio: values.wcRatio,
      maxAgg: values.maxAgg,
      plantExit: values.plantExit,
      cumulativeQty: values.cumulativeQty,
      temperature: values.temperature,
      siteArrival: values.siteArrival,
      siteExit: values.siteExit,
      siteContact: values.bhai,
      slumpSite: values.slumpSite,
      pourTime: values.pourTime,
      supplierAddition: values.supplierAddition,
      buyerAddition: values.buyerAddition
    };
    Array.prototype.forEach.call(bmcPreview.querySelectorAll("[data-bmc-field]"), function (target) {
      target.textContent = bmcValues[target.getAttribute("data-bmc-field")] || "";
    });
  }

  function syncPrintDocument() {
    var isBmc = form.dataset.deliveryType === "bmc";
    var activePreview = isBmc ? bmcPreview : preview;
    preview.hidden = isBmc;
    bmcPreview.hidden = !isBmc;
    printDocument.className = isBmc ? "bmc-challan" : "challan";
    printDocument.innerHTML = activePreview.innerHTML;
  }

  function applyBmcDefaults(force) {
    if (form.dataset.deliveryType !== "bmc") return;
    var cementField = form.elements.namedItem("cement");
    if (cementField && (force || !cementField.value.trim())) {
      cementField.value = "53 OPC";
    }
  }

  function renderPreview(values, companyData) {
    Array.prototype.forEach.call(preview.querySelectorAll("[data-field]"), function (target) {
      var key = target.getAttribute("data-field");
      var value = values[key] || "";
      if (key === "date") value = displayDate(value);
      target.textContent = value;
    });
    var logo = preview.querySelector("[data-company-logo]");
    logo.setAttribute("src", companyData.logo);
    logo.setAttribute("alt", companyData.name + " logo");
    Array.prototype.forEach.call(preview.querySelectorAll("[data-company-field]"), function (field) {
      var key = field.getAttribute("data-company-field");
      field.textContent = companyData[key] || "";
    });
    renderBmcPreview(values);
    syncPrintDocument();
  }

  function syncDummyFieldMirrors() {
    if (!isDummyMode) return;
    Array.prototype.forEach.call(form.querySelectorAll("[data-dummy-mirror]"), function (mirror) {
      var field = form.elements.namedItem(mirror.dataset.dummyMirror);
      if (field) mirror.value = field.value;
    });
  }

  function initializeDummyFieldMirrors() {
    if (!isDummyMode) return;
    Array.prototype.forEach.call(form.querySelectorAll("[data-dummy-mirror]"), function (mirror) {
      var field = form.elements.namedItem(mirror.dataset.dummyMirror);
      if (!field) return;
      mirror.addEventListener("input", function () {
        field.value = mirror.value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      mirror.addEventListener("change", function () {
        field.value = mirror.value;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });
    syncDummyFieldMirrors();
  }

  function render() {
    syncDummyFieldMirrors();
    var values = {};
    Array.prototype.forEach.call(form.elements, function (field) {
      if (field.name) values[field.name] = field.value;
    });
    renderPreview(values, currentPreviewCompany);
    previewBatchNo.value = values.batchNo || "";
    previewSearchMessage.textContent = "";
    previewSearchMessage.classList.remove("is-error");
    restoreCurrentPreviewButton.hidden = true;
  }

  async function searchPreviewChallan(event) {
    event.preventDefault();
    var challanNo = previewSearchInput.value.trim();
    if (!challanNo) {
      previewSearchMessage.textContent = "Enter a challan number to search.";
      previewSearchMessage.classList.add("is-error");
      previewSearchInput.focus();
      return;
    }

    previewSearchButton.disabled = true;
    previewSearchMessage.textContent = "Searching…";
    previewSearchMessage.classList.remove("is-error");
    try {
      var params = new URLSearchParams({ challanNo: challanNo });
      var response = await fetch("/api/challans/search?" + params.toString());
      var result = await responseJson(response);
      renderPreview(result.challan, result.company);
      previewBatchNo.value = result.challan.batchNo || "";
      restoreCurrentPreviewButton.hidden = false;
      previewSearchMessage.textContent = "Showing challan " + result.challan.challanNo + " in preview only. The form is unchanged.";
    } catch (error) {
      previewSearchMessage.textContent = error.message;
      previewSearchMessage.classList.add("is-error");
    } finally {
      previewSearchButton.disabled = false;
    }
  }

  function showMessage(text, isError) {
    message.textContent = text || "";
    message.classList.toggle("is-error", Boolean(isError));
    message.classList.toggle("is-success", Boolean(text) && !isError);
  }

  function setNavigation(previousId, nextId) {
    [previousChallanButton, previewPreviousChallanButton].forEach(function (button) {
      button.dataset.targetId = previousId || "";
      button.disabled = !previousId;
    });
    [nextChallanButton, previewNextChallanButton].forEach(function (button) {
      button.dataset.targetId = nextId || "";
      button.disabled = !nextId;
    });
  }

  async function refreshNavigation() {
    if (isDummyMode) return;
    var requestId = ++navigationRequestId;
    var currentId = form.dataset.recordId;
    var url = "/api/challans/navigation";
    if (currentId) url += "?currentId=" + encodeURIComponent(currentId);
    try {
      var response = await fetch(url);
      var result = await responseJson(response);
      if (requestId !== navigationRequestId) return;
      setNavigation(result.previousId, result.nextId);
      navigationMessage.textContent = "";
      navigationMessage.hidden = true;
    } catch (error) {
      if (requestId !== navigationRequestId) return;
      setNavigation("", "");
      navigationMessage.textContent = "Challan navigation unavailable: " + error.message;
      navigationMessage.hidden = false;
    }
  }

  function openNeighbor(button) {
    var targetId = button.dataset.targetId;
    if (!button.disabled && targetId) {
      window.location.assign("/challans/" + encodeURIComponent(targetId));
    }
  }

  function collectPayload() {
    var payload = {};
    Array.prototype.forEach.call(form.elements, function (field) {
      if (field.name && field.type !== "button") payload[field.name] = field.value;
    });
    delete payload.cumulativeQty;
    return payload;
  }

  function setFieldsLocked(locked, animate) {
    fieldsLocked = locked || form.dataset.status === "Issued";
    challanFields.disabled = fieldsLocked;
    challanFields.classList.toggle("is-locked", fieldsLocked);
    challanFields.classList.remove("is-locking");
    if (animate && fieldsLocked) {
      void challanFields.offsetWidth;
      challanFields.classList.add("is-locking");
    }
    editButton.hidden = !fieldsLocked || form.dataset.status === "Issued";
  }

  function setStatus(status) {
    form.dataset.status = status;
    var isIssued = status === "Issued";
    if (isIssued) {
      summaryRequestId += 1;
      window.clearTimeout(summaryTimer);
    }
    Array.prototype.forEach.call(form.querySelectorAll("input, textarea"), function (field) {
      if (field.id !== "overrideToken" && field.id !== "overrideApprovedBy" && field.id !== "overrideReason") {
        field.disabled = isIssued;
      }
    });
    document.getElementById("saveChallanButton").disabled = isIssued;
    document.getElementById("issueButton").disabled = isIssued;
    setFieldsLocked(isIssued || fieldsLocked, false);
    if (isIssued) overridePanel.hidden = true;
  }

  function openChallanPrintDialog() {
    render();
    document.body.classList.toggle("printing-bmc", form.dataset.deliveryType === "bmc");
    window.print();
  }

  async function startNewChallan() {
    if (isDummyMode) {
      var selectedType = form.dataset.deliveryType || "commercial";
      window.location.assign("/dummy-delivery?type=" + encodeURIComponent(selectedType));
      return;
    }
    newChallanButton.disabled = true;
    try {
      var response = await fetch("/api/challans/next-number");
      var result = await responseJson(response);
      form.dataset.recordId = "";
      deleteChallanButton.disabled = true;
      setStatus("Draft");
      setFieldsLocked(false, false);
      overridePanel.hidden = true;
      document.getElementById("challanNo").value = result.challanNo;
      document.getElementById("date").value = result.date;

      window.clearTimeout(saveFeedbackTimer);
      var saveButton = document.getElementById("saveChallanButton");
      saveButton.disabled = false;
      saveButton.classList.remove("is-saving", "is-saved");
      saveButton.removeAttribute("aria-busy");
      saveButton.querySelector(".save-button-label").textContent = "Save challan";

      render();
      refreshCumulative();
      refreshNavigation();
      showMessage("New challan number: " + result.challanNo, false);
      document.getElementById("challanNo").focus();
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      newChallanButton.disabled = false;
    }
  }

  function setCumulative(value) {
    document.getElementById("cumulativeQty").value = Number(value).toFixed(2);
    render();
  }

  async function responseJson(response) {
    var result;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error("The server returned an unreadable response.");
    }
    if (!response.ok) {
      if (result.fields) {
        Object.keys(result.fields).forEach(function (fieldName) {
          var field = form.elements.namedItem(fieldName);
          if (field) field.classList.add("invalid-field");
        });
      }
      var err = new Error(result.error || "The request failed.");
      err.code = result.code;
      err.cumulativeQty = result.cumulativeQty;
      throw err;
    }
    Array.prototype.forEach.call(form.querySelectorAll(".invalid-field"), function (field) {
      field.classList.remove("invalid-field");
    });
    return result;
  }

  function enableSuggestions(fieldName, datalistId) {
    var input = document.getElementById(fieldName);
    var datalist = datalistId ? document.getElementById(datalistId) : null;
    var suggestionMenu = datalist ? null : document.getElementById(fieldName + "Suggestions");
    var predefinedSuggestions = datalist
      ? Array.prototype.map.call(datalist.options, function (option) { return option.value; })
      : [];
    var timer;
    var requestId = 0;

    function renderSuggestions(values) {
      if (datalist) {
        datalist.textContent = "";
        values.forEach(function (value) {
          var option = document.createElement("option");
          option.value = value;
          datalist.appendChild(option);
        });
        return;
      }

      suggestionMenu.textContent = "";
      values.forEach(function (value) {
        var option = document.createElement("button");
        option.type = "button";
        option.className = "suggestion-option";
        option.setAttribute("role", "option");
        option.textContent = value;
        option.addEventListener("mousedown", function (event) { event.preventDefault(); });
        option.addEventListener("click", function () {
          window.clearTimeout(timer);
          requestId += 1;
          input.value = value;
          suggestionMenu.hidden = true;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          window.clearTimeout(timer);
          requestId += 1;
          suggestionMenu.hidden = true;
        });
        suggestionMenu.appendChild(option);
      });
      suggestionMenu.hidden = values.length === 0;
    }

    input.addEventListener("input", function () {
      window.clearTimeout(timer);
      requestId += 1;
      var currentRequestId = requestId;
      var query = input.value.trim();
      var matchingPredefined = predefinedSuggestions.filter(function (value) {
        return value.toLocaleLowerCase().includes(query.toLocaleLowerCase());
      });
      renderSuggestions(matchingPredefined);
      if (query.length < 2) {
        if (suggestionMenu) suggestionMenu.hidden = true;
        return;
      }

      timer = window.setTimeout(async function () {
        try {
          var params = new URLSearchParams({ field: fieldName, q: query });
          if (fieldName === "driver") {
            var vehicleInput = form.elements.namedItem("vehicle");
            if (vehicleInput && vehicleInput.value.trim()) {
              params.set("vehicle", vehicleInput.value.trim());
            }
          }
          var response = await fetch("/api/challans/suggestions?" + params.toString());
          var result = await responseJson(response);
          if (currentRequestId !== requestId || input.value.trim() !== query) return;
          var allSuggestions = Array.from(new Set(matchingPredefined.concat(result.suggestions)));
          renderSuggestions(allSuggestions);
          if (message.textContent.indexOf("Suggestions unavailable:") === 0) showMessage("", false);
        } catch (error) {
          if (currentRequestId === requestId) showMessage("Suggestions unavailable: " + error.message, true);
        }
      }, 300);
    });
  }

  function enableTextFieldSuggestions() {
    Array.prototype.forEach.call(form.querySelectorAll('input[type="text"], input:not([type])'), function (input) {
      if (!input.name || input.name === "challanNo") return;

      var datalistId = input.getAttribute("list");
      if (!datalistId) {
        datalistId = input.name + "Suggestions";
        var datalist = document.createElement("datalist");
        datalist.id = datalistId;
        input.insertAdjacentElement("afterend", datalist);
        input.setAttribute("list", datalistId);
      }
      enableSuggestions(input.name, datalistId);
    });

    enableSuggestions("remarks", null);
  }

  function enableVehicleDriverAssociation() {
    var vehicleInput = form.elements.namedItem("vehicle");
    var driverInput = form.elements.namedItem("driver");
    if (!vehicleInput || !driverInput) return;

    var timer;
    var requestId = 0;
    var driverEdited = false;
    var applyingDefault = false;
    var lastVehicle = vehicleInput.value.trim().toLocaleLowerCase();
    var driverSuggestions = document.getElementById(driverInput.getAttribute("list"));

    driverInput.addEventListener("input", function () {
      if (!applyingDefault) driverEdited = true;
    });

    function scheduleLookup() {
      window.clearTimeout(timer);
      requestId += 1;
      var currentRequestId = requestId;
      var vehicle = vehicleInput.value.trim();
      var normalizedVehicle = vehicle.toLocaleLowerCase();
      if (normalizedVehicle !== lastVehicle) {
        lastVehicle = normalizedVehicle;
        driverEdited = false;
        if (driverInput.value) {
          applyingDefault = true;
          driverInput.value = "";
          driverInput.dispatchEvent(new Event("input", { bubbles: true }));
          applyingDefault = false;
        }
      }
      if (!vehicle) {
        if (driverSuggestions) driverSuggestions.replaceChildren();
        return;
      }

      timer = window.setTimeout(async function () {
        try {
          var params = new URLSearchParams({ vehicle: vehicle });
          var response = await fetch("/api/vehicles/driver-association?" + params.toString());
          var result = await responseJson(response);
          if (currentRequestId !== requestId ||
              vehicleInput.value.trim().toLocaleLowerCase() !== vehicle.toLocaleLowerCase()) return;

          if (driverSuggestions) {
            driverSuggestions.replaceChildren();
            result.drivers.forEach(function (name) {
              var option = document.createElement("option");
              option.value = name;
              driverSuggestions.appendChild(option);
            });
          }

          if (!driverEdited && result.defaultDriver) {
            applyingDefault = true;
            driverInput.value = result.defaultDriver;
            driverInput.dispatchEvent(new Event("input", { bubbles: true }));
            applyingDefault = false;
          }
        } catch (error) {
          if (currentRequestId === requestId) {
            showMessage("Driver lookup unavailable: " + error.message, true);
          }
        }
      }, 180);
    }

    vehicleInput.addEventListener("input", scheduleLookup);
    vehicleInput.addEventListener("change", scheduleLookup);
    if (!form.dataset.recordId) scheduleLookup();
  }

  async function saveDraft(syncSalesRegister) {
    if (isDummyMode) {
      showMessage("Dummy delivery records cannot be saved.", true);
      return null;
    }
    if (!form.reportValidity()) return null;
    var recordId = form.dataset.recordId;
    var url = recordId ? "/api/challans/" + encodeURIComponent(recordId) : "/api/challans";
    var method = recordId ? "PUT" : "POST";
    var payload = collectPayload();
    if (syncSalesRegister) payload.syncSalesRegister = true;
    try {
      var response = await fetch(url, {
        method: method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      var result = await responseJson(response);
      var challan = result.challan;
      form.dataset.recordId = challan._id;
      deleteChallanButton.disabled = false;
      setCumulative(challan.data.cumulativeQty);
      refreshNavigation();
      window.history.replaceState({}, "", "/challans/" + encodeURIComponent(challan._id));
      showMessage(result.salesEntry
        ? "Draft saved and added to Excel Data for " + result.salesEntry.label + "."
        : "Draft saved. Challan number: " + challan.data.challanNo, false);
      return challan;
    } catch (error) {
      showMessage(error.message, true);
      return null;
    }
  }

  async function saveChallanWithFeedback() {
    if (isDummyMode) return;
    var button = document.getElementById("saveChallanButton");
    var label = button.querySelector(".save-button-label");
    if (!form.reportValidity() || button.disabled) return;

    window.clearTimeout(saveFeedbackTimer);
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.classList.remove("is-saved");
    button.classList.add("is-saving");
    label.textContent = "Saving...";

    var saved = await saveDraft(true);
    button.classList.remove("is-saving");
    button.removeAttribute("aria-busy");

    if (!saved) {
      label.textContent = "Save challan";
      button.disabled = form.dataset.status === "Issued";
      return;
    }

    setFieldsLocked(true, true);
    button.classList.add("is-saved");
    label.textContent = "Saved successfully";
    button.disabled = form.dataset.status === "Issued";
    saveFeedbackTimer = window.setTimeout(function () {
      button.classList.remove("is-saved");
      label.textContent = "Save challan";
    }, 2200);
  }

  async function issueChallan() {
    if (isDummyMode) {
      await printChallan();
      return;
    }
    var saved = await saveDraft(false);
    if (!saved) return;

    var overrideToken = document.getElementById("overrideToken").value;
    var body = {
      approvedBy: document.getElementById("overrideApprovedBy").value.trim(),
      reason: document.getElementById("overrideReason").value.trim()
    };
    try {
      var response = await fetch("/api/challans/" + encodeURIComponent(saved._id) + "/issue", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Challan-Override-Token": overrideToken
        },
        body: JSON.stringify(body)
      });
      var result = await responseJson(response);
      form.dataset.recordId = result.challan._id;
      setCumulative(result.challan.data.cumulativeQty);
      setStatus("Issued");
      showMessage("Challan issued and locked. Printing document…", false);
      openChallanPrintDialog();
    } catch (error) {
      if (error.code === "OVER_ORDER_CONFIRMATION") {
        if (error.cumulativeQty !== undefined) setCumulative(error.cumulativeQty);
        overridePanel.hidden = false;
        document.getElementById("overrideApprovedBy").focus();
      }
      showMessage(error.message, true);
    }
  }

  async function deleteCurrentChallan() {
    if (isDummyMode) return;
    var recordId = form.dataset.recordId;
    if (!recordId || deleteChallanButton.disabled) return;

    var challanNo = document.getElementById("challanNo").value.trim();
    if (!window.confirm("Permanently delete challan " + challanNo + "? This cannot be undone.")) return;

    deleteChallanButton.disabled = true;
    try {
      var response = await fetch("/api/challans/" + encodeURIComponent(recordId), { method: "DELETE" });
      await responseJson(response);
      showMessage("Challan " + challanNo + " deleted successfully.", false);
      window.setTimeout(function () {
        window.location.assign("/challans");
      }, 700);
    } catch (error) {
      showMessage(error.message, true);
      deleteChallanButton.disabled = false;
    }
  }

  async function printChallan() {
    var printButton = document.getElementById("printButton");
    if (!form.reportValidity()) return;

    if (isDummyMode) {
      showMessage("Opening dummy challan print dialog. This record will not be saved.", false);
      openChallanPrintDialog();
      return;
    }

    if (form.dataset.status !== "Issued") {
      printButton.disabled = true;
      var saved = await saveDraft();
      printButton.disabled = false;
      if (!saved) return;
      showMessage("Challan saved. Opening print dialog…", false);
    }

    openChallanPrintDialog();
  }

  function refreshCumulative() {
    window.clearTimeout(summaryTimer);
    var requestId = ++summaryRequestId;
    if (form.dataset.status === "Issued") return;
    if (isDummyMode) {
      document.getElementById("cumulativeQty").value = "";
      render();
      return;
    }
    summaryTimer = window.setTimeout(async function () {
      var orderRef = document.getElementById("orderRef").value.trim();
      var batchQty = document.getElementById("batchQty").value.trim();
      if (!batchQty) {
        document.getElementById("cumulativeQty").value = "";
        render();
        return;
      }
      if (!orderRef) {
        setCumulative(batchQty);
        return;
      }
      try {
        var params = new URLSearchParams({ orderRef: orderRef, batchQty: batchQty });
        var response = await fetch("/api/challans/summary?" + params.toString());
        var result = await responseJson(response);
        if (requestId !== summaryRequestId || form.dataset.status === "Issued") return;
        setCumulative(result.cumulativeQty);
      } catch (error) {
        if (requestId === summaryRequestId && form.dataset.status !== "Issued") showMessage(error.message, true);
      }
    }, 300);
  }

  form.addEventListener("input", function (event) {
    if (isDummyMode && event.target.name === "batchQty") {
      var orderedQtyField = form.elements.namedItem("orderedQty");
      if (orderedQtyField) orderedQtyField.value = event.target.value;
    }
    render();
    if (event.target.name === "orderRef" || event.target.name === "batchQty") refreshCumulative();
  });
  form.addEventListener("change", render);
  form.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.target.tagName === "TEXTAREA") return;
    if (event.target.tagName !== "INPUT" && event.target.tagName !== "SELECT") return;

    var controls = Array.prototype.filter.call(form.querySelectorAll("input, select, textarea"), function (field) {
      return !field.disabled && field.type !== "hidden" && field.getClientRects().length > 0;
    });
    var currentIndex = controls.indexOf(event.target);
    if (currentIndex < 0) return;

    event.preventDefault();
    var nextControl = controls.slice(currentIndex + 1).find(function (field) { return !field.readOnly; });
    if (nextControl) {
      nextControl.focus();
    } else {
      var actionButtonId = isDummyMode || !overridePanel.hidden ? "issueButton" : "saveChallanButton";
      document.getElementById(actionButtonId).focus();
    }
  });

  document.getElementById("saveChallanButton").addEventListener("click", saveChallanWithFeedback);
  deleteChallanButton.addEventListener("click", deleteCurrentChallan);
  if (!isDummyMode) {
    enableTextFieldSuggestions();
    enableVehicleDriverAssociation();
  }
  newChallanButton.addEventListener("click", startNewChallan);
  previewCurrentChallanButton.addEventListener("click", render);
  previousChallanButton.addEventListener("click", function () { openNeighbor(previousChallanButton); });
  nextChallanButton.addEventListener("click", function () { openNeighbor(nextChallanButton); });
  previewPreviousChallanButton.addEventListener("click", function () { openNeighbor(previewPreviousChallanButton); });
  previewNextChallanButton.addEventListener("click", function () { openNeighbor(previewNextChallanButton); });
  previewSearchForm.addEventListener("submit", searchPreviewChallan);
  restoreCurrentPreviewButton.addEventListener("click", render);
  document.getElementById("issueButton").addEventListener("click", issueChallan);
  document.getElementById("printButton").addEventListener("click", printChallan);
  initializeDummyFieldMirrors();
  Array.prototype.forEach.call(deliveryTypeButtons, function (button) {
    button.addEventListener("click", function () {
      var selectedType = button.dataset.deliveryType;
      form.dataset.deliveryType = selectedType;
      applyBmcDefaults(selectedType === "bmc");
      Array.prototype.forEach.call(deliveryTypeButtons, function (typeButton) {
        var isSelected = typeButton === button;
        typeButton.classList.toggle("is-selected", isSelected);
        typeButton.setAttribute("aria-pressed", String(isSelected));
      });
      document.getElementById("deliveryTypeMessage").textContent =
        selectedType === "bmc" ? "BMC selected." : "Commercial selected.";
      render();
      if (isDummyMode) {
        var url = new URL(window.location.href);
        url.searchParams.set("type", selectedType);
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    });
  });
  editButton.addEventListener("click", function () {
    if (form.dataset.status === "Issued") return;
    setFieldsLocked(false, false);
    showMessage("Editing unlocked. Save the challan to lock it again.", false);
    document.getElementById("customer").focus();
  });
  if (form.dataset.status === "Issued") setStatus("Issued");
  else if (form.dataset.recordId) setFieldsLocked(true, false);
  if (!isDummyMode) refreshNavigation();
  else {
    setNavigation("", "");
    navigationMessage.textContent = "Previous and Next are unavailable for unsaved dummy deliveries.";
    navigationMessage.hidden = false;
  }
  applyBmcDefaults(false);
  render();
  if (form.dataset.status !== "Issued") refreshCumulative();
  window.addEventListener("afterprint", function () {
    document.body.classList.remove("printing-bmc");
  });
}());

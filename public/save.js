(function () {
  "use strict";

  var page = document.getElementById("savePage");
  if (!page) return;

  var type = page.dataset.type;
  var categoryNames = {
    grade: "Grade",
    mix: "Mix",
    vehicle: "Vehicle"
  };
  if (type === "mix") {
    initMixPage();
    return;
  }

  var heading = document.getElementById("savedOptionsHeading");
  var description = document.getElementById("savedOptionsDescription");
  var createButton = document.getElementById("createSavedOptionButton");
  var form = document.getElementById("savedOptionForm");
  var valueInput = document.getElementById("savedOptionValue");
  var pouringTypeField = document.getElementById("savedOptionPouringTypeField");
  var pouringTypeInput = document.getElementById("savedOptionPouringType");
  var driverField = document.getElementById("savedOptionDriverField");
  var driverInput = document.getElementById("savedOptionDriver");
  var formMessage = document.getElementById("savedOptionFormMessage");
  var saveButton = document.getElementById("saveOptionButton");
  var listMessage = document.getElementById("savedOptionsMessage");
  var tableWrap = document.getElementById("savedOptionsTableWrap");
  var tableBody = document.getElementById("savedOptionsBody");
  var pouringTypeHeader = document.getElementById("savedOptionsPouringTypeHeader");
  var driverHeader = document.getElementById("savedOptionsDriverHeader");
  var actionsHeader = document.getElementById("savedOptionsActionsHeader");
  var editingOptionId = "";

  heading.textContent = type === "grade"
    ? "Saved Grade values"
    : "Previous " + categoryNames[type] + " values";
  description.textContent = type === "grade"
    ? "Grades are stored separately from challan history. Edit or delete them here."
    : type === "mix"
      ? "Previous batch recipe names and their associated drivers."
      : "Each vehicle keeps its drivers. Saving a challan remembers the latest driver for next time.";
  document.getElementById("savedOptionValueLabel").textContent = categoryNames[type];
  pouringTypeField.hidden = type !== "grade";
  pouringTypeInput.required = false;
  pouringTypeHeader.hidden = type !== "grade";
  driverField.hidden = type === "grade";
  driverHeader.hidden = type === "grade";
  if (type === "vehicle") driverHeader.textContent = "Associated drivers";
  if (type === "vehicle") {
    document.getElementById("savedOptionDriverLabel").textContent =
      "Driver (optional; latest saved driver becomes default)";
  }
  actionsHeader.hidden = type !== "grade" && type !== "vehicle";

  function showFormMessage(text, isError) {
    formMessage.textContent = text || "";
    formMessage.classList.toggle("is-error", Boolean(isError));
    formMessage.classList.toggle("is-success", Boolean(text) && !isError);
  }

  async function responseJson(response) {
    var result;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error("The server returned an unreadable response.");
    }
    if (!response.ok) throw new Error(result.error || "The request failed.");
    return result;
  }

  function renderOptions(options) {
    tableBody.replaceChildren();
    options.forEach(function (option) {
      var row = document.createElement("tr");
      var valueCell = document.createElement("td");
      var pouringTypeCell = document.createElement("td");
      var driverCell = document.createElement("td");
      valueCell.textContent = option.value;
      pouringTypeCell.textContent = option.pouringType || "None";
      if (type === "vehicle") {
        var drivers = Array.isArray(option.drivers)
          ? option.drivers
          : option.driver ? [option.driver] : [];
        var driverList = document.createElement("div");
        driverList.className = "save-driver-list";
        drivers.forEach(function (driver) {
          var driverItem = document.createElement("div");
          driverItem.className = "save-driver-item";
          var driverName = document.createElement("span");
          var isDefaultDriver = option.defaultDriver &&
            driver.toLocaleLowerCase() === option.defaultDriver.toLocaleLowerCase();
          driverName.textContent = driver + (isDefaultDriver ? " (default)" : "");
          driverItem.appendChild(driverName);

          var editDriverButton = document.createElement("button");
          editDriverButton.className = "button button-secondary";
          editDriverButton.type = "button";
          editDriverButton.textContent = "Edit driver";
          editDriverButton.addEventListener("click", function () {
            editVehicleDriver(option, driver);
          });
          driverItem.appendChild(editDriverButton);

          var deleteDriverButton = document.createElement("button");
          deleteDriverButton.className = "button button-secondary";
          deleteDriverButton.type = "button";
          deleteDriverButton.textContent = "Delete driver";
          deleteDriverButton.addEventListener("click", function () {
            deleteVehicleDriver(option, driver);
          });
          driverItem.appendChild(deleteDriverButton);
          driverList.appendChild(driverItem);
        });
        driverCell.appendChild(driverList);
        if (!drivers.length) driverCell.textContent = "—";
      } else {
        driverCell.textContent = option.driver || "—";
      }
      row.appendChild(valueCell);
      if (type === "grade") {
        row.appendChild(pouringTypeCell);
        var actionsCell = document.createElement("td");
        if (option.id) {
          var actionButtons = document.createElement("div");
          actionButtons.className = "save-row-actions";
          var editButton = document.createElement("button");
          editButton.className = "button button-secondary";
          editButton.type = "button";
          editButton.textContent = "Edit";
          editButton.addEventListener("click", function () {
            editingOptionId = option.id;
            valueInput.value = option.value;
            pouringTypeInput.value = option.pouringType || "";
            form.hidden = false;
            saveButton.textContent = "Update Grade";
            showFormMessage("");
            valueInput.focus();
          });
          actionButtons.appendChild(editButton);

          var deleteButton = document.createElement("button");
          deleteButton.className = "button button-secondary";
          deleteButton.type = "button";
          deleteButton.textContent = "Delete";
          deleteButton.addEventListener("click", function () {
            deleteGrade(option.id);
          });
          actionButtons.appendChild(deleteButton);
          actionsCell.appendChild(actionButtons);
        }
        row.appendChild(actionsCell);
      } else {
        row.appendChild(driverCell);
        if (type === "vehicle") {
          var vehicleActionsCell = document.createElement("td");
          var vehicleActions = document.createElement("div");
          vehicleActions.className = "save-row-actions";
          var editVehicleButton = document.createElement("button");
          editVehicleButton.className = "button button-secondary";
          editVehicleButton.type = "button";
          editVehicleButton.textContent = "Edit number";
          editVehicleButton.addEventListener("click", function () {
            editVehicleNumber(option);
          });
          vehicleActions.appendChild(editVehicleButton);

          var deleteVehicleButton = document.createElement("button");
          deleteVehicleButton.className = "button button-secondary";
          deleteVehicleButton.type = "button";
          deleteVehicleButton.textContent = "Delete vehicle";
          deleteVehicleButton.addEventListener("click", function () {
            deleteVehicle(option);
          });
          vehicleActions.appendChild(deleteVehicleButton);

          var addDriverButton = document.createElement("button");
          addDriverButton.className = "button button-secondary";
          addDriverButton.type = "button";
          addDriverButton.textContent = "Add driver";
          addDriverButton.addEventListener("click", function () {
            addVehicleDriver(option);
          });
          vehicleActions.appendChild(addDriverButton);
          vehicleActionsCell.appendChild(vehicleActions);
          row.appendChild(vehicleActionsCell);
        }
      }
      tableBody.appendChild(row);
    });
    tableWrap.hidden = options.length === 0;
    listMessage.hidden = options.length > 0;
    listMessage.textContent = options.length ? "" : "No previous values yet. Use Create new to add one.";
  }

  async function loadOptions() {
    listMessage.hidden = false;
    listMessage.textContent = "Loading saved values…";
    listMessage.classList.remove("is-error", "is-success");
    tableWrap.hidden = true;
    try {
      var url = type === "grade"
        ? "/api/grades"
        : type === "vehicle"
          ? "/api/vehicles"
        : "/api/saved-options?type=" + encodeURIComponent(type);
      var response = await fetch(url);
      var result = await responseJson(response);
      renderOptions(result.options);
      return true;
    } catch (error) {
      listMessage.textContent = "Unable to load saved values: " + error.message;
      listMessage.classList.add("is-error");
      return false;
    }
  }

  async function deleteGrade(id) {
    if (!window.confirm("Delete this saved Grade?")) return;
    try {
      var response = await fetch("/api/grades/" + encodeURIComponent(id), {
        method: "DELETE"
      });
      await responseJson(response);
      var refreshed = await loadOptions();
      if (refreshed) {
        listMessage.hidden = false;
        listMessage.textContent = "Grade deleted.";
        listMessage.classList.add("is-success");
      }
    } catch (error) {
      listMessage.hidden = false;
      listMessage.textContent = "Unable to delete Grade: " + error.message;
      listMessage.classList.add("is-error");
    }
  }

  async function sendVehicleChange(url, method, payload, successText, errorContext) {
    try {
      var response = await fetch(url, {
        method: method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      await responseJson(response);
      var refreshed = await loadOptions();
      if (refreshed) {
        listMessage.hidden = false;
        listMessage.textContent = successText;
        listMessage.classList.add("is-success");
      }
    } catch (error) {
      listMessage.hidden = false;
      listMessage.textContent = errorContext + error.message;
      listMessage.classList.add("is-error");
    }
  }

  function editVehicleNumber(option) {
    var value = window.prompt("Edit vehicle number:", option.value);
    if (value === null || value.trim() === option.value) return;
    sendVehicleChange(
      "/api/vehicles/" + encodeURIComponent(option.id),
      "PUT",
      { value: value },
      "Vehicle number updated.",
      "Unable to update vehicle number: "
    );
  }

  function deleteVehicle(option) {
    if (!window.confirm("Delete saved vehicle " + option.value +
      " and all its associated drivers? Historical challans will not change.")) return;
    sendVehicleChange(
      "/api/vehicles/" + encodeURIComponent(option.id),
      "DELETE",
      {},
      "Vehicle and its driver associations deleted.",
      "Unable to delete vehicle: "
    );
  }

  function editVehicleDriver(option, currentDriver) {
    var driver = window.prompt("Edit driver for " + option.value + ":", currentDriver);
    if (driver === null || driver.trim() === currentDriver) return;
    sendVehicleChange(
      "/api/vehicles/" + encodeURIComponent(option.id) + "/drivers",
      "PUT",
      { currentDriver: currentDriver, driver: driver },
      "Associated driver updated.",
      "Unable to update driver: "
    );
  }

  function addVehicleDriver(option) {
    var driver = window.prompt("Add a driver for " + option.value + ":");
    if (driver === null || !driver.trim()) return;
    sendVehicleChange(
      "/api/vehicles",
      "POST",
      { type: "vehicle", value: option.value, driver: driver },
      "Driver added to vehicle.",
      "Unable to add driver: "
    );
  }

  function deleteVehicleDriver(option, driver) {
    if (!window.confirm("Remove " + driver + " from vehicle " + option.value + "?")) return;
    sendVehicleChange(
      "/api/vehicles/" + encodeURIComponent(option.id) + "/drivers",
      "DELETE",
      { driver: driver },
      "Associated driver removed.",
      "Unable to remove driver: "
    );
  }

  createButton.addEventListener("click", function () {
    editingOptionId = "";
    form.reset();
    saveButton.textContent = "Save value";
    form.hidden = false;
    showFormMessage("");
    valueInput.focus();
  });

  document.getElementById("cancelSavedOptionButton").addEventListener("click", function () {
    editingOptionId = "";
    form.reset();
    saveButton.textContent = "Save value";
    form.hidden = true;
    showFormMessage("");
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!form.reportValidity()) return;

    var wasEditing = Boolean(editingOptionId);
    saveButton.disabled = true;
    showFormMessage("Saving value…");
    try {
      var payload = {
        type: type,
        value: valueInput.value
      };
      if (type === "grade") {
        payload.pouringType = pouringTypeInput.value;
      } else {
        payload.driver = driverInput.value;
      }
      var url = type === "grade"
        ? "/api/grades"
        : type === "vehicle" ? "/api/vehicles" : "/api/saved-options";
      if (wasEditing) url += "/" + encodeURIComponent(editingOptionId);
      var response = await fetch(url, {
        method: wasEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      await responseJson(response);
      editingOptionId = "";
      form.reset();
      form.hidden = true;
      saveButton.textContent = "Save value";
      showFormMessage("");
      var refreshed = await loadOptions();
      if (refreshed) {
        listMessage.hidden = false;
        listMessage.textContent = categoryNames[type] + (wasEditing ? " updated." : " saved.");
        listMessage.classList.add("is-success");
        window.setTimeout(function () {
          listMessage.classList.remove("is-success");
        }, 2500);
      } else {
        listMessage.textContent = categoryNames[type] +
          (wasEditing ? " updated, but the list could not refresh." : " saved, but the list could not refresh.");
      }
    } catch (error) {
      showFormMessage(error.message, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  loadOptions();

  function initMixPage() {
    var heading = document.getElementById("savedOptionsHeading");
    var description = document.getElementById("savedOptionsDescription");
    var createButton = document.getElementById("createSavedOptionButton");
    var createOptions = document.getElementById("mixCreateOptions");
    var newMixButton = document.getElementById("newMixOption");
    var locateMixButton = document.getElementById("locateMixOption");
    var saveAsNewButton = document.getElementById("saveAsNewMixOption");
    var actionMessage = document.getElementById("mixActionMessage");
    var form = document.getElementById("savedMixForm");
    var formTitle = document.getElementById("savedMixFormTitle");
    var formMessage = document.getElementById("savedMixFormMessage");
    var saveButton = document.getElementById("saveMixButton");
    var cancelButton = document.getElementById("cancelSavedMixButton");
    var listMessage = document.getElementById("savedMixesMessage");
    var loadMessage = document.getElementById("savedMixesLoadMessage");
    var countMessage = document.getElementById("savedMixesCount");
    var tableWrap = document.getElementById("savedMixesTableWrap");
    var tableBody = document.getElementById("savedMixesBody");
    var filterForm = document.getElementById("mixFilterForm");
    var filterInput = document.getElementById("mixFilterInput");
    var clearFilterButton = document.getElementById("clearMixFilter");
    var locatorPanel = document.getElementById("mixLocatorPanel");
    var locatorForm = document.getElementById("locateMixForm");
    var locatorInput = document.getElementById("locateMixSearch");
    var locatorMessage = document.getElementById("locateMixMessage");
    var locatorResults = document.getElementById("locateMixResults");
    var loadMoreLocateButton = document.getElementById("loadMoreLocateResults");
    var mixes = [];
    var nextSkip = 0;
    var hasMore = true;
    var loadingMixes = false;
    var selectedMix = null;
    var saveMode = "new";
    var locateSkip = 0;
    var locateHasMore = false;
    var locating = false;
    var locateQuery = "";
    var mixFilter = "";
    var editingMixId = "";

    heading.textContent = "Saved Mix designs";
    description.textContent = "Filter, use, edit, or delete saved Mix designs. Create a new design or save a copy.";

    function showFormMessage(text, isError) {
      formMessage.textContent = text || "";
      formMessage.classList.toggle("is-error", Boolean(isError));
      formMessage.classList.toggle("is-success", Boolean(text) && !isError);
    }

    function showActionMessage(text, isError) {
      actionMessage.textContent = text || "";
      actionMessage.classList.toggle("is-error", Boolean(isError));
      actionMessage.classList.toggle("is-success", Boolean(text) && !isError);
    }

    async function responseJson(response) {
      var result;
      try {
        result = await response.json();
      } catch (error) {
        throw new Error("The server returned an unreadable response.");
      }
      if (!response.ok) throw new Error(result.error || "The request failed.");
      return result;
    }

    function localDateTime() {
      var now = new Date();
      var pad = function (value) { return String(value).padStart(2, "0"); };
      return {
        date: now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()),
        time: pad(now.getHours()) + ":" + pad(now.getMinutes())
      };
    }

    function setCurrentDateTime() {
      var current = localDateTime();
      document.getElementById("savedMixDate").value = current.date;
      document.getElementById("savedMixTime").value = current.time;
    }

    function updateSelectedRows() {
      tableBody.querySelectorAll("tr[data-mix-id]").forEach(function (row) {
        var isSelected = selectedMix && row.dataset.mixId === selectedMix.id;
        row.classList.toggle("is-selected", Boolean(isSelected));
        var button = row.querySelector("button[data-select-mix]");
        if (button) {
          button.textContent = isSelected ? "Selected" : "Select";
          button.setAttribute("aria-pressed", isSelected ? "true" : "false");
        }
      });
    }

    function renderMixRows(pageMixes) {
      pageMixes.forEach(function (mix) {
        var row = document.createElement("tr");
        row.dataset.mixId = mix.id;
        [
          mix.party,
          mix.address,
          mix.date,
          mix.time,
          mix.mixName,
          mix.standardBatchSize || "1.000"
        ].forEach(function (value) {
          var cell = document.createElement("td");
          cell.textContent = value || "—";
          row.appendChild(cell);
        });
        var materialsCell = document.createElement("td");
        var materialSummary = (mix.materials || [])
          .filter(function (material) { return material.value; })
          .map(function (material) { return material.name + ": " + material.value; })
          .join(", ");
        materialsCell.textContent = materialSummary || "—";
        row.appendChild(materialsCell);
        var actionCell = document.createElement("td");
        var selectButton = document.createElement("button");
        selectButton.className = "button button-secondary";
        selectButton.type = "button";
        selectButton.dataset.selectMix = "";
        selectButton.textContent = selectedMix && selectedMix.id === mix.id ? "Selected" : "Select";
        selectButton.setAttribute("aria-pressed", selectedMix && selectedMix.id === mix.id ? "true" : "false");
        selectButton.addEventListener("click", function () {
          selectMix(mix);
        });
        actionCell.appendChild(selectButton);
        row.appendChild(actionCell);

        var managementCell = document.createElement("td");
        var managementActions = document.createElement("div");
        managementActions.className = "mix-row-actions";
        var editButton = document.createElement("button");
        editButton.className = "button button-secondary";
        editButton.type = "button";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", function () {
          openMixForm(mix, "edit");
        });
        managementActions.appendChild(editButton);

        var deleteButton = document.createElement("button");
        deleteButton.className = "button button-secondary";
        deleteButton.type = "button";
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", function () {
          deleteMix(mix);
        });
        managementActions.appendChild(deleteButton);
        managementCell.appendChild(managementActions);
        row.appendChild(managementCell);
        tableBody.appendChild(row);
      });
      updateSelectedRows();
    }

    function selectMix(mix) {
      selectedMix = mix;
      updateSelectedRows();
      showActionMessage("Selected recipe: " + mix.mixName + " (" + mix.party + ").");
      locatorPanel.hidden = true;
      createOptions.hidden = true;
    }

    async function loadMixPage(reset) {
      if (loadingMixes || (!reset && !hasMore)) return false;
      loadingMixes = true;
      if (reset) {
        mixes = [];
        nextSkip = 0;
        hasMore = true;
        tableBody.replaceChildren();
        tableWrap.hidden = true;
        tableWrap.scrollTop = 0;
        listMessage.hidden = false;
        listMessage.textContent = "Loading saved recipes…";
        listMessage.classList.remove("is-error", "is-success");
        loadMessage.textContent = "";
        loadMessage.classList.remove("is-error");
      } else {
        loadMessage.textContent = "Loading more recipes…";
        loadMessage.classList.remove("is-error");
      }
      try {
        var response = await fetch("/api/saved-mixes?skip=" + nextSkip +
          "&search=" + encodeURIComponent(mixFilter));
        var result = await responseJson(response);
        mixes = reset ? result.mixes : mixes.concat(result.mixes);
        nextSkip = result.nextSkip;
        hasMore = result.hasMore;
        renderMixRows(result.mixes);
        countMessage.textContent = mixes.length + (hasMore ? " recipes loaded" : " recipes");
        tableWrap.hidden = mixes.length === 0;
        listMessage.hidden = mixes.length > 0;
        listMessage.textContent = mixes.length
          ? ""
          : mixFilter ? "No saved Mix designs match this filter." : "No saved Mix designs yet. Use Create New to add one.";
        loadMessage.textContent = hasMore
          ? "Scroll down inside this list to load more."
          : mixes.length ? "All saved recipes are loaded." : "";
        return true;
      } catch (error) {
        var message = "Unable to load saved recipes: " + error.message;
        if (reset) {
          listMessage.hidden = false;
          listMessage.textContent = message;
          listMessage.classList.add("is-error");
        } else {
          loadMessage.textContent = message;
          loadMessage.classList.add("is-error");
        }
        return false;
      } finally {
        loadingMixes = false;
      }
    }

    function openMixForm(sourceMix, mode) {
      form.reset();
      saveMode = mode;
      editingMixId = mode === "edit" && sourceMix ? sourceMix.id : "";
      if (sourceMix) {
        document.getElementById("savedMixParty").value = sourceMix.party || "";
        document.getElementById("savedMixAddress").value = sourceMix.address || "";
        document.getElementById("savedMixName").value = sourceMix.mixName || "";
        document.getElementById("savedMixStandardBatchSize").value =
          sourceMix.standardBatchSize || "1.000";
        if (mode === "edit") {
          document.getElementById("savedMixDate").value = sourceMix.date || "";
          document.getElementById("savedMixTime").value = sourceMix.time || "";
        }
        var materialsByName = new Map((sourceMix.materials || []).map(function (material) {
          return [material.name, material.value];
        }));
        form.querySelectorAll("[data-material]").forEach(function (input) {
          input.value = materialsByName.get(input.dataset.material) || "";
        });
      }
      if (mode !== "edit") setCurrentDateTime();
      formTitle.textContent = mode === "copy"
        ? "Save as new Mix design"
        : mode === "edit" ? "Edit Mix design" : "New Mix design";
      saveButton.textContent = mode === "copy"
        ? "Save as New"
        : mode === "edit" ? "Update Mix design" : "Save Mix design";
      form.hidden = false;
      createOptions.hidden = true;
      locatorPanel.hidden = true;
      showFormMessage("");
      showActionMessage("");
      document.getElementById("savedMixParty").focus();
    }

    function closeMixForm() {
      form.reset();
      form.hidden = true;
      showFormMessage("");
      saveMode = "new";
      editingMixId = "";
    }

    async function deleteMix(mix) {
      if (!window.confirm("Delete Mix design " + mix.mixName + " for " + mix.party + "?")) return;
      try {
        var response = await fetch("/api/saved-mixes/" + encodeURIComponent(mix.id), {
          method: "DELETE"
        });
        await responseJson(response);
        if (selectedMix && selectedMix.id === mix.id) selectedMix = null;
        if (await loadMixPage(true)) showActionMessage("Mix design deleted.");
        else showActionMessage("Mix design deleted, but the list could not refresh.", true);
      } catch (error) {
        showActionMessage("Unable to delete Mix design: " + error.message, true);
      }
    }

    async function loadLocatePage(reset) {
      if (locating || (!reset && !locateHasMore)) return;
      locating = true;
      loadMoreLocateButton.disabled = true;
      locatorMessage.textContent = reset ? "Searching saved recipes…" : "Loading more matches…";
      locatorMessage.classList.remove("is-error");
      if (reset) {
        locateSkip = 0;
        locateHasMore = false;
        locatorResults.replaceChildren();
        loadMoreLocateButton.hidden = true;
      }
      try {
        var url = "/api/saved-mixes?search=" + encodeURIComponent(locateQuery) +
          "&skip=" + locateSkip;
        var response = await fetch(url);
        var result = await responseJson(response);
        result.mixes.forEach(function (mix) {
          var item = document.createElement("li");
          var details = document.createElement("span");
          details.textContent = mix.mixName + " — " + mix.party + " · " + mix.date;
          item.appendChild(details);
          var selectButton = document.createElement("button");
          selectButton.className = "button button-secondary";
          selectButton.type = "button";
          selectButton.textContent = "Select";
          selectButton.addEventListener("click", function () {
            selectMix(mix);
          });
          item.appendChild(selectButton);
          locatorResults.appendChild(item);
        });
        locateSkip = result.nextSkip;
        locateHasMore = result.hasMore;
        locatorMessage.textContent = locatorResults.children.length
          ? "Select a recipe to use it for Save as New."
          : "No matching recipes found.";
        loadMoreLocateButton.hidden = !locateHasMore;
      } catch (error) {
        locatorMessage.textContent = "Unable to locate recipes: " + error.message;
        locatorMessage.classList.add("is-error");
      } finally {
        locating = false;
        loadMoreLocateButton.disabled = false;
      }
    }

    createButton.addEventListener("click", function () {
      createOptions.hidden = !createOptions.hidden;
      locatorPanel.hidden = true;
      showActionMessage("");
    });

    newMixButton.addEventListener("click", function () {
      openMixForm(null, "new");
    });

    locateMixButton.addEventListener("click", function () {
      createOptions.hidden = true;
      locatorPanel.hidden = false;
      locatorMessage.textContent = "Search saved recipes by Mix name, Party, or Address.";
      locatorResults.replaceChildren();
      loadMoreLocateButton.hidden = true;
      locatorInput.focus();
    });

    saveAsNewButton.addEventListener("click", function () {
      if (!selectedMix) {
        createOptions.hidden = true;
        showActionMessage("Select a recipe from the list or use Locate first.", true);
        locatorPanel.hidden = false;
        locatorInput.focus();
        return;
      }
      openMixForm(selectedMix, "copy");
    });

    locatorForm.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!locatorForm.reportValidity()) return;
      locateQuery = locatorInput.value.trim();
      if (!locateQuery) {
        locatorMessage.textContent = "Enter a Mix name, Party, or Address to search.";
        return;
      }
      loadLocatePage(true);
    });

    document.getElementById("closeMixLocator").addEventListener("click", function () {
      locatorPanel.hidden = true;
    });

    loadMoreLocateButton.addEventListener("click", function () {
      loadLocatePage(false);
    });

    filterForm.addEventListener("submit", function (event) {
      event.preventDefault();
      mixFilter = filterInput.value.trim();
      loadMixPage(true);
    });

    clearFilterButton.addEventListener("click", function () {
      filterInput.value = "";
      mixFilter = "";
      loadMixPage(true);
    });

    document.getElementById("savedMixesTableWrap").addEventListener("scroll", function (event) {
      var list = event.currentTarget;
      if (list.scrollTop + list.clientHeight >= list.scrollHeight - 100) {
        loadMixPage(false);
      }
    });

    cancelButton.addEventListener("click", closeMixForm);

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      var materials = {};
      form.querySelectorAll("[data-material]").forEach(function (input) {
        materials[input.dataset.material] = input.value;
      });
      if (!Object.keys(materials).some(function (name) { return materials[name].trim(); })) {
        showFormMessage("Enter at least one material quantity.", true);
        return;
      }

      var payload = {
        party: document.getElementById("savedMixParty").value,
        address: document.getElementById("savedMixAddress").value,
        date: document.getElementById("savedMixDate").value,
        time: document.getElementById("savedMixTime").value,
        mixName: document.getElementById("savedMixName").value,
        standardBatchSize: document.getElementById("savedMixStandardBatchSize").value,
        materials: materials
      };
      var isEditing = saveMode === "edit";
      saveButton.disabled = true;
      showFormMessage(saveMode === "copy"
        ? "Saving as a new Mix design…"
        : isEditing ? "Updating Mix design…" : "Saving Mix design…");
      try {
        var url = "/api/saved-mixes" + (isEditing ? "/" + encodeURIComponent(editingMixId) : "");
        var response = await fetch(url, {
          method: isEditing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        await responseJson(response);
        var savedAsNew = saveMode === "copy";
        closeMixForm();
        selectedMix = null;
        var refreshed = await loadMixPage(true);
        var successText = savedAsNew
          ? "Mix design saved as new."
          : isEditing ? "Mix design updated." : "Mix design saved.";
        showActionMessage(refreshed ? successText : successText + " The list could not refresh.", !refreshed);
      } catch (error) {
        showFormMessage(error.message, true);
      } finally {
        saveButton.disabled = false;
      }
    });

    loadMixPage(true);
  }
})();

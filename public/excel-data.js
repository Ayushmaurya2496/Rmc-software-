(function () {
  let columns = [
    "Date", "Batch No.", "Challan No.", "Party Name", "Site Location",
    "Vehicle No.", "Challan Grade", "Challan Qty", "Total Qty",
    "Actual Grade", "Actual Qty", "Method of Pouring", "Time", "Remark", "Bhai"
  ];
  const pageSize = 100;
  const main = document.querySelector(".excel-main");
  const sheetSelect = document.getElementById("sheet-select");
  const periodMonth = document.getElementById("period-month");
  const fromDate = document.getElementById("from-date");
  const toDate = document.getElementById("to-date");
  const applyMonthButton = document.getElementById("apply-month-filter");
  const applyDateButton = document.getElementById("apply-date-filter");
  const clearFiltersButton = document.getElementById("clear-filters");
  const searchInput = document.getElementById("sales-search");
  const tableHead = document.getElementById("sales-head");
  const tableBody = document.getElementById("sales-body");
  const salesTable = document.querySelector(".sales-table");
  const status = document.getElementById("save-status");
  const activeViewLabel = document.getElementById("active-view-label");
  const rowCount = document.getElementById("row-count");
  const pageLabel = document.getElementById("page-label");
  const previousButton = document.getElementById("previous-page");
  const nextButton = document.getElementById("next-page");
  const addButton = document.getElementById("add-row");
  const importButton = document.getElementById("import-excel");
  const importFileInput = document.getElementById("import-excel-file");
  const exportLink = document.getElementById("export-excel");
  const importButtonLabel = document.getElementById("import-excel-label");
  const importButtonSpinner = importButton.querySelector(".workbook-transfer-spinner");
  const exportLinkLabel = document.getElementById("export-excel-label");
  const exportLinkSpinner = exportLink.querySelector(".workbook-transfer-spinner");
  const cellColorToggle = document.getElementById("cell-color-toggle");
  const cellColorMenu = document.getElementById("cell-color-menu");
  const saveCellColorButton = document.getElementById("save-cell-color");
  const cellColorPreview = cellColorToggle.querySelector(".cell-color-preview");
  const cellContextMenu = document.getElementById("cell-context-menu");
  const addCommentButton = document.getElementById("add-cell-comment");
  const editCommentButton = document.getElementById("edit-cell-comment");
  const deleteCommentButton = document.getElementById("delete-cell-comment");
  const commentDialog = document.getElementById("cell-comment-dialog");
  const commentForm = document.getElementById("cell-comment-form");
  const commentTitle = document.getElementById("cell-comment-title");
  const commentInput = document.getElementById("cell-comment-text");
  const cancelCommentButton = document.getElementById("cancel-cell-comment");
  const saveCommentButton = document.getElementById("save-cell-comment");
  const fillColors = { green: "#008000", red: "#ff0000", yellow: "#ffff00", white: "#ffffff" };

  let selectedSheet = main.dataset.selectedSheet;
  let activeDateRange = null;
  let editable = false;
  let rows = [];
  let page = 0;
  let totalRows = 0;
  let totalPages = 1;
  let queryRequestId = 0;
  let searchTimer;
  let rowSaves = new Map();
  let failedRows = new Set();
  let columnFilters = new Map();
  let activeFilterPopup = null;
  let activeFilterButton = null;
  let rowRefs = [];
  let displayIndexes = [];
  let cellColors = [];
  let cellComments = [];
  let selectedCells = new Set();
  let selectionAnchor = null;
  let visibleRowIndexes = [];
  let pendingColorSave = null;
  let pendingCellColors = new Map();
  let pendingCommentSave = null;
  let failedCommentSave = false;
  let activeCommentCell = null;
  let exportInProgress = false;
  const columnWidths = new Map();
  let resizingColumn = null;

  function getColumnWidthKey(columnIndex) {
    return selectedSheet + ":" + (columnIndex === 0 ? "Row" : columns[columnIndex - 1]);
  }

  function applyColumnWidth(columnIndex, width) {
    const key = getColumnWidthKey(columnIndex);
    const nextWidth = Math.round(width);
    columnWidths.set(key, nextWidth);
    Array.prototype.forEach.call(salesTable.rows, function (row) {
      const cell = row.cells[columnIndex];
      if (cell) cell.style.width = nextWidth + "px";
    });
    const handle = tableHead.querySelector(
      ".column-resizer[data-column-index='" + columnIndex + "']"
    );
    if (handle) handle.setAttribute("aria-valuenow", String(nextWidth));
  }

  function beginColumnResize(event, headerCell, columnIndex, handle) {
    if (event.button !== 0 || resizingColumn) return;
    event.preventDefault();
    event.stopPropagation();
    resizingColumn = {
      columnIndex: columnIndex,
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: headerCell.getBoundingClientRect().width,
      minWidth: parseFloat(window.getComputedStyle(headerCell).minWidth) || 56
    };
    document.body.classList.add("is-resizing-columns");
    handle.setPointerCapture(event.pointerId);
  }

  document.addEventListener("pointermove", function (event) {
    if (!resizingColumn || event.pointerId !== resizingColumn.pointerId) return;
    const width = Math.max(
      resizingColumn.minWidth,
      resizingColumn.startWidth + event.clientX - resizingColumn.startX
    );
    applyColumnWidth(resizingColumn.columnIndex, width);
  });

  function finishColumnResize(event) {
    if (!resizingColumn || event.pointerId !== resizingColumn.pointerId) return;
    resizingColumn = null;
    document.body.classList.remove("is-resizing-columns");
  }

  document.addEventListener("pointerup", finishColumnResize);
  document.addEventListener("pointercancel", finishColumnResize);

  function createColumnResizer(headerCell, columnIndex, columnName) {
    const resizer = document.createElement("span");
    const minWidth = parseFloat(window.getComputedStyle(headerCell).minWidth) || 56;
    resizer.className = "column-resizer";
    resizer.dataset.columnIndex = String(columnIndex);
    resizer.setAttribute("role", "separator");
    resizer.setAttribute("aria-orientation", "vertical");
    resizer.setAttribute("aria-label", "Resize " + columnName + " column");
    resizer.title = "Drag to resize; use left and right arrow keys when focused.";
    resizer.setAttribute("aria-valuemin", String(minWidth));
    resizer.setAttribute("aria-valuenow", String(Math.round(headerCell.getBoundingClientRect().width)));
    resizer.tabIndex = 0;
    resizer.addEventListener("pointerdown", function (event) {
      beginColumnResize(event, headerCell, columnIndex, resizer);
    });
    resizer.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const currentWidth = headerCell.getBoundingClientRect().width;
      const adjustment = event.key === "ArrowRight" ? 10 : -10;
      applyColumnWidth(columnIndex, Math.max(minWidth, currentWidth + adjustment));
    });
    return resizer;
  }

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state || "idle";
  }

  function setTransferLoading(button, label, spinner, loading, loadingText) {
    button.classList.toggle("is-loading", loading);
    button.setAttribute("aria-busy", String(loading));
    if (button === exportLink) button.setAttribute("aria-disabled", String(loading));
    label.textContent = loading ? loadingText : label.dataset.defaultText;
    spinner.hidden = !loading;
  }

  importButtonLabel.dataset.defaultText = importButtonLabel.textContent;
  exportLinkLabel.dataset.defaultText = exportLinkLabel.textContent;

  function closeCellContextMenu() {
    cellContextMenu.hidden = true;
  }

  function closeFilterPopup() {
    if (activeFilterButton) activeFilterButton.setAttribute("aria-expanded", "false");
    if (activeFilterPopup) activeFilterPopup.remove();
    activeFilterPopup = null;
    activeFilterButton = null;
  }

  function cellKey(rowIndex, columnIndex) {
    return rowIndex + ":" + columnIndex;
  }

  function referenceCellKey(reference, columnIndex) {
    return reference.sheetKey + ":" + reference.rowIndex + ":" + columnIndex;
  }

  function renderSelection() {
    tableBody.querySelectorAll("input[data-row][data-column]").forEach(function (input) {
      const selected = selectedCells.has(cellKey(Number(input.dataset.row), Number(input.dataset.column)));
      input.closest("td").classList.toggle("is-selected", selected);
    });
    tableBody.querySelectorAll(".row-select-button").forEach(function (button) {
      const rowIndex = Number(button.dataset.row);
      const rowSelected = rows[rowIndex].every((_, columnIndex) =>
        selectedCells.has(cellKey(rowIndex, columnIndex))
      );
      button.setAttribute("aria-pressed", String(rowSelected));
      button.closest("td").classList.toggle("is-selected", rowSelected);
    });
    cellColorToggle.disabled = selectedCells.size === 0;
    saveCellColorButton.disabled = pendingCellColors.size === 0 || Boolean(pendingColorSave);
    cellColorToggle.setAttribute(
      "aria-label",
      selectedCells.size ? "Cell color for " + selectedCells.size + " selected cell(s)" : "Cell color; select cells first"
    );
  }

  function clearCellSelection() {
    selectedCells.clear();
    selectionAnchor = null;
    renderSelection();
  }

  function selectCell(rowIndex, columnIndex, event) {
    const key = cellKey(rowIndex, columnIndex);
    if (event.shiftKey && selectionAnchor) {
      selectedCells.clear();
      const minRow = Math.min(selectionAnchor.rowIndex, rowIndex);
      const maxRow = Math.max(selectionAnchor.rowIndex, rowIndex);
      if (selectionAnchor.type === "row") {
        visibleRowIndexes
          .filter((visibleRow) => visibleRow >= minRow && visibleRow <= maxRow)
          .forEach((visibleRow) => {
            rows[visibleRow].forEach((_, visibleColumn) => {
              selectedCells.add(cellKey(visibleRow, visibleColumn));
            });
          });
      } else {
        const minColumn = Math.min(selectionAnchor.columnIndex, columnIndex);
        const maxColumn = Math.max(selectionAnchor.columnIndex, columnIndex);
        visibleRowIndexes
          .filter((visibleRow) => visibleRow >= minRow && visibleRow <= maxRow)
          .forEach((visibleRow) => {
            for (let visibleColumn = minColumn; visibleColumn <= maxColumn; visibleColumn += 1) {
              selectedCells.add(cellKey(visibleRow, visibleColumn));
            }
          });
      }
    } else if (event.ctrlKey || event.metaKey) {
      if (selectedCells.has(key)) selectedCells.delete(key);
      else selectedCells.add(key);
      selectionAnchor = { rowIndex, columnIndex, type: "cell" };
    } else {
      selectedCells = new Set([key]);
      selectionAnchor = { rowIndex, columnIndex, type: "cell" };
    }
    renderSelection();
  }

  function selectRow(rowIndex, event) {
    if (event.shiftKey && selectionAnchor) {
      selectedCells.clear();
      const minRow = Math.min(selectionAnchor.rowIndex, rowIndex);
      const maxRow = Math.max(selectionAnchor.rowIndex, rowIndex);
      visibleRowIndexes
        .filter((visibleRow) => visibleRow >= minRow && visibleRow <= maxRow)
        .forEach((visibleRow) => {
          rows[visibleRow].forEach((_, columnIndex) => {
            selectedCells.add(cellKey(visibleRow, columnIndex));
          });
        });
    } else if (event.ctrlKey || event.metaKey) {
      const rowSelected = rows[rowIndex].every((_, columnIndex) =>
        selectedCells.has(cellKey(rowIndex, columnIndex))
      );
      rows[rowIndex].forEach((_, columnIndex) => {
        const key = cellKey(rowIndex, columnIndex);
        if (rowSelected) selectedCells.delete(key);
        else selectedCells.add(key);
      });
      selectionAnchor = { rowIndex, columnIndex: 0, type: "row" };
    } else {
      selectedCells = new Set();
      rows[rowIndex].forEach((_, columnIndex) => {
        selectedCells.add(cellKey(rowIndex, columnIndex));
      });
      selectionAnchor = { rowIndex, columnIndex: 0, type: "row" };
    }
    renderSelection();
  }

  function applyCellColor(color) {
    if (!fillColors[color] || !selectedCells.size) return;
    const selected = Array.from(selectedCells).map((key) => {
      const [rowIndex, columnIndex] = key.split(":").map(Number);
      const reference = rowRefs[rowIndex];
      return reference
        ? { viewRowIndex: rowIndex, columnIndex, sheetKey: reference.sheetKey, rowIndex: reference.rowIndex }
        : null;
    }).filter(Boolean);
    if (!selected.length) return;

    cellColorMenu.hidden = true;
    cellColorToggle.setAttribute("aria-expanded", "false");
    closeCellContextMenu();
    selected.forEach((cell) => {
      pendingCellColors.set(referenceCellKey(cell, cell.columnIndex), { ...cell, color });
    });
    cellColorPreview.style.backgroundColor = fillColors[color];
    render();
    updateStatus();
  }

  async function savePendingCellColors() {
    const groups = new Map();
    pendingCellColors.forEach((cell) => {
      if (!groups.has(cell.color)) groups.set(cell.color, []);
      groups.get(cell.color).push(cell);
    });

    let savedCount = 0;
    const errors = [];
    for (const [color, cells] of groups) {
      for (let offset = 0; offset < cells.length; offset += 1000) {
        const chunk = cells.slice(offset, offset + 1000);
        try {
          const response = await fetch("/api/excel-data/colors", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              color,
              cells: chunk.map(({ sheetKey, rowIndex, columnIndex }) => ({ sheetKey, rowIndex, columnIndex }))
            })
          });
          if (!response.ok) throw new Error(await responseError(response));
          const result = await response.json();
          chunk.forEach((cell) => {
            const key = referenceCellKey(cell, cell.columnIndex);
            if (pendingCellColors.get(key) && pendingCellColors.get(key).color === color) {
              pendingCellColors.delete(key);
            }
            const visibleIndex = rowRefs.findIndex((reference) =>
              reference.sheetKey === cell.sheetKey && reference.rowIndex === cell.rowIndex
            );
            if (visibleIndex >= 0) {
              if (!cellColors[visibleIndex]) cellColors[visibleIndex] = {};
              cellColors[visibleIndex][cell.columnIndex] = color;
            }
          });
          savedCount += result.cellCount;
        } catch (error) {
          errors.push(error.message);
        }
      }
    }

    render();
    if (errors.length) {
      setStatus(
        "Saved " + savedCount + " cell(s); " + pendingCellColors.size + " color change(s) remain. Click Save to retry. " +
        errors.join("; "),
        "error"
      );
    } else {
      setStatus("Color saved for " + savedCount + " cell(s)", "saved");
    }
  }

  function showCellContextMenu(event, viewRowIndex, columnIndex) {
    event.preventDefault();
    const reference = rowRefs[viewRowIndex];
    if (!reference) return;

    activeCommentCell = {
      viewRowIndex,
      sheetKey: reference.sheetKey,
      rowIndex: reference.rowIndex,
      columnIndex
    };
    const comment = cellComments[viewRowIndex] && cellComments[viewRowIndex][columnIndex];
    addCommentButton.hidden = Boolean(comment);
    editCommentButton.hidden = !comment;
    deleteCommentButton.hidden = !comment;
    cellContextMenu.hidden = false;
    const menuWidth = 190;
    const menuHeight = comment ? 112 : 76;
    cellContextMenu.style.left = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)) + "px";
    cellContextMenu.style.top = Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)) + "px";
  }

  function openCellCommentDialog() {
    if (!activeCommentCell) return;
    closeCellContextMenu();
    const comment = cellComments[activeCommentCell.viewRowIndex] &&
      cellComments[activeCommentCell.viewRowIndex][activeCommentCell.columnIndex];
    commentTitle.textContent = comment ? "Edit comment" : "Add comment";
    commentInput.value = comment || "";
    commentDialog.showModal();
    commentInput.focus();
  }

  async function saveCellComment(comment) {
    const target = activeCommentCell;
    if (!target) return;
    failedCommentSave = false;
    setStatus(comment ? "Saving comment..." : "Deleting comment...", "saving");
    const request = (async function () {
      const response = await fetch("/api/excel-data/comments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetKey: target.sheetKey,
          rowIndex: target.rowIndex,
          columnIndex: target.columnIndex,
          comment
        })
      });
      if (!response.ok) throw new Error(await responseError(response));
      return response.json();
    }());
    pendingCommentSave = request;

    try {
      await request;
      if (!cellComments[target.viewRowIndex]) cellComments[target.viewRowIndex] = {};
      if (comment) cellComments[target.viewRowIndex][target.columnIndex] = comment;
      else delete cellComments[target.viewRowIndex][target.columnIndex];
      failedCommentSave = false;
      activeCommentCell = null;
      if (commentDialog.open) commentDialog.close();
      closeCellContextMenu();
      render();
      setStatus(comment ? "Comment saved" : "Comment deleted", "saved");
    } catch (error) {
      failedCommentSave = true;
      setStatus("Comment was not saved: " + error.message, "error");
      throw error;
    } finally {
      if (pendingCommentSave === request) pendingCommentSave = null;
    }
  }

  async function openColumnFilter(columnIndex, button) {
    if (activeFilterButton === button) {
      closeFilterPopup();
      return;
    }
    closeFilterPopup();

    const params = new URLSearchParams({ sheet: selectedSheet, columnIndex: String(columnIndex) });
    if (activeDateRange && activeDateRange.from) params.set("from", activeDateRange.from);
    if (activeDateRange && activeDateRange.to) params.set("to", activeDateRange.to);
    let values;
    try {
      const response = await fetch("/api/excel-data/column-values?" + params.toString());
      if (!response.ok) throw new Error(await responseError(response));
      values = (await response.json()).values;
    } catch (error) {
      setStatus("Unable to load filter values: " + error.message, "error");
      return;
    }
    if (!button.isConnected) return;

    const activeFilter = columnFilters.get(columnIndex);
    const selected = !activeFilter
      ? new Set(values)
      : activeFilter.mode === "include"
        ? new Set(activeFilter.values)
        : new Set(values.filter((value) => !activeFilter.values.has(value)));
    const popup = document.createElement("div");
    popup.className = "filter-popover";
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", "Filter " + columns[columnIndex]);

    const search = document.createElement("input");
    search.type = "search";
    search.className = "filter-value-search";
    search.placeholder = "Search values";
    search.setAttribute("aria-label", "Search " + columns[columnIndex] + " values");

    const selectAllLabel = document.createElement("label");
    selectAllLabel.className = "filter-select-all";
    const selectAll = document.createElement("input");
    selectAll.type = "checkbox";
    const selectAllText = document.createElement("span");
    selectAllText.textContent = "Select all values";
    selectAllLabel.append(selectAll, selectAllText);

    const options = document.createElement("div");
    options.className = "filter-options";
    options.setAttribute("role", "group");
    options.setAttribute("aria-label", columns[columnIndex] + " values");
    const selectionCount = document.createElement("div");
    selectionCount.className = "filter-selection-count";
    const moreButton = document.createElement("button");
    moreButton.type = "button";
    moreButton.className = "filter-show-more";
    const actions = document.createElement("div");
    actions.className = "filter-actions";
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "button button-secondary";
    clearButton.textContent = "Clear";
    const applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.className = "button button-primary";
    applyButton.textContent = "Apply";
    actions.append(clearButton, applyButton);
    popup.append(search, selectAllLabel, options, selectionCount, moreButton, actions);
    document.body.appendChild(popup);

    const buttonRect = button.getBoundingClientRect();
    const popupWidth = Math.min(290, window.innerWidth - 24);
    popup.style.left = Math.max(12, Math.min(buttonRect.left, window.innerWidth - popupWidth - 12)) + "px";
    popup.style.top = Math.max(12, Math.min(buttonRect.bottom + 5, window.innerHeight - 410)) + "px";
    button.setAttribute("aria-expanded", "true");
    activeFilterPopup = popup;
    activeFilterButton = button;

    let visibleLimit = 100;
    let matchingValues = values;

    function getSelectionScope() {
      return search.value.trim() ? matchingValues : values;
    }

    function updateSelectionCount() {
      selectionCount.textContent = selected.size + " of " + values.length + " values selected";
      const scope = getSelectionScope();
      const scopeSelected = scope.filter((value) => selected.has(value)).length;
      selectAllText.textContent = search.value.trim() ? "Select matching values" : "Select all values";
      selectAll.checked = scope.length > 0 && scopeSelected === scope.length;
      selectAll.indeterminate = scopeSelected > 0 && scopeSelected < scope.length;
    }

    function renderOptions() {
      const query = search.value.trim().toLocaleLowerCase();
      matchingValues = values.filter((value) => {
        const label = value || "(Blanks)";
        return label.toLocaleLowerCase().includes(query);
      });
      options.replaceChildren();
      matchingValues.slice(0, visibleLimit).forEach(function (value) {
        const label = document.createElement("label");
        label.className = "filter-option";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = selected.has(value);
        const text = document.createElement("span");
        text.textContent = value || "(Blanks)";
        label.append(checkbox, text);
        checkbox.addEventListener("change", function () {
          if (checkbox.checked) selected.add(value);
          else selected.delete(value);
          updateSelectionCount();
        });
        options.appendChild(label);
      });

      const remaining = matchingValues.length - visibleLimit;
      moreButton.hidden = remaining <= 0;
      moreButton.textContent = remaining > 0
        ? "Show 100 more (" + remaining + " remaining)"
        : "";
      updateSelectionCount();
    }

    search.addEventListener("input", function () {
      visibleLimit = 100;
      renderOptions();
    });
    selectAll.addEventListener("change", function () {
      getSelectionScope().forEach(function (value) {
        if (selectAll.checked) selected.add(value);
        else selected.delete(value);
      });
      renderOptions();
    });
    moreButton.addEventListener("click", function () {
      visibleLimit += 100;
      renderOptions();
    });
    clearButton.addEventListener("click", async function () {
      const previousFilter = columnFilters.get(columnIndex);
      columnFilters.delete(columnIndex);
      closeFilterPopup();
      clearCellSelection();
      try {
        const loaded = await loadSheet(selectedSheet, activeDateRange, null, 0, true);
        if (!loaded && previousFilter) columnFilters.set(columnIndex, previousFilter);
      } catch (error) {
        if (previousFilter) columnFilters.set(columnIndex, previousFilter);
        setStatus(error.message, "error");
      }
    });
    applyButton.addEventListener("click", async function () {
      const hadPreviousFilter = columnFilters.has(columnIndex);
      const previousFilter = columnFilters.get(columnIndex);
      if (selected.size === values.length) {
        columnFilters.delete(columnIndex);
      } else {
        const excluded = values.filter((value) => !selected.has(value));
        const mode = selected.size <= excluded.length ? "include" : "exclude";
        columnFilters.set(columnIndex, {
          mode,
          values: new Set(mode === "include" ? selected : excluded)
        });
      }
      closeFilterPopup();
      clearCellSelection();
      try {
        const loaded = await loadSheet(selectedSheet, activeDateRange, null, 0, true);
        if (!loaded) {
          if (hadPreviousFilter) columnFilters.set(columnIndex, previousFilter);
          else columnFilters.delete(columnIndex);
        }
      } catch (error) {
        if (hadPreviousFilter) columnFilters.set(columnIndex, previousFilter);
        else columnFilters.delete(columnIndex);
        setStatus(error.message, "error");
      }
    });
    popup.addEventListener("click", function (event) {
      event.stopPropagation();
    });
    renderOptions();
    search.focus();
  }

  async function responseError(response) {
    try {
      const body = await response.json();
      return body.error || "Unable to save the sales row.";
    } catch (error) {
      return "Unable to load workbook data.";
    }
  }

  function saveRow(rowIndex) {
    const previous = rowSaves.get(rowIndex) || Promise.resolve();
    const current = previous.catch(function () {}).then(async function () {
      const cells = rows[rowIndex].slice();
      const reference = rowRefs[rowIndex];
      if (!reference) throw new Error("The edited row reference is unavailable.");
      const response = await fetch(
        "/api/excel-data/" + encodeURIComponent(reference.sheetKey) + "/" + reference.rowIndex,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cells })
        }
      );
      if (!response.ok) throw new Error(await responseError(response));
      failedRows.delete(rowIndex);
      return true;
    });
    rowSaves.set(rowIndex, current);
    current.then(function () {
      if (rowSaves.get(rowIndex) === current) {
        rowSaves.delete(rowIndex);
        tableBody.querySelectorAll('[data-row="' + rowIndex + '"]').forEach(function (input) {
          delete input.dataset.save;
        });
      }
      updateStatus();
    }, function (error) {
      failedRows.add(rowIndex);
      if (rowSaves.get(rowIndex) === current) rowSaves.delete(rowIndex);
      const reference = rowRefs[rowIndex];
      setStatus("Row " + (reference ? reference.rowIndex + 3 : rowIndex + 1) + " was not saved: " + error.message, "error");
      tableBody.querySelectorAll('[data-row="' + rowIndex + '"]').forEach(function (input) {
        input.dataset.save = "error";
      });
    });
    return current;
  }

  async function flushSaves() {
    const pending = Array.from(rowSaves.values());
    if (pendingColorSave) pending.push(pendingColorSave);
    if (pendingCommentSave) pending.push(pendingCommentSave);
    if (pending.length) await Promise.allSettled(pending);
    if (failedRows.size) {
      setStatus(failedRows.size + " row(s) need saving. Edit a marked row to retry.", "error");
      return false;
    }
    if (failedCommentSave) {
      setStatus("A comment could not be saved. Reopen the cell menu to retry.", "error");
      return false;
    }
    if (pendingCellColors.size) {
      setStatus(pendingCellColors.size + " color change(s) are not saved. Click Save before continuing.", "error");
      return false;
    }
    return true;
  }

  async function flushPageSaves() {
    const pending = Array.from(rowSaves.values());
    if (pendingColorSave) pending.push(pendingColorSave);
    if (pendingCommentSave) pending.push(pendingCommentSave);
    if (pending.length) await Promise.allSettled(pending);
    if (failedRows.size) {
      setStatus(failedRows.size + " row(s) need saving. Edit a marked row to retry.", "error");
      return false;
    }
    if (failedCommentSave) {
      setStatus("A comment could not be saved. Reopen the cell menu to retry.", "error");
      return false;
    }
    return true;
  }

  function updateStatus() {
    if (failedRows.size) {
      setStatus(failedRows.size + " row(s) need saving. Edit a marked row to retry.", "error");
    } else if (rowSaves.size) {
      setStatus("Saving changes...", "saving");
    } else if (pendingColorSave) {
      setStatus("Saving cell colors...", "saving");
    } else if (pendingCommentSave) {
      setStatus("Saving comment...", "saving");
    } else if (failedCommentSave) {
      setStatus("A comment could not be saved. Reopen the cell menu to retry.", "error");
    } else if (pendingCellColors.size) {
      setStatus(pendingCellColors.size + " color change(s) ready. Click Save to store them.", "pending");
    } else {
      setStatus("All changes saved", "saved");
    }
  }

  function render() {
    closeFilterPopup();
    tableHead.replaceChildren();
    tableBody.replaceChildren();

    const header = document.createElement("tr");
    const serialHeader = document.createElement("th");
    serialHeader.textContent = "Row";
    const serialWidth = columnWidths.get(getColumnWidthKey(0));
    if (serialWidth) serialHeader.style.width = serialWidth + "px";
    serialHeader.appendChild(createColumnResizer(serialHeader, 0, "Row"));
    header.appendChild(serialHeader);
    columns.forEach(function (column, columnIndex) {
      const cell = document.createElement("th");
      const label = document.createElement("span");
      label.textContent = column;
      const filterButton = document.createElement("button");
      filterButton.type = "button";
      filterButton.className = "column-filter-button";
      filterButton.textContent = "▾";
      filterButton.title = "Filter " + column;
      filterButton.setAttribute("aria-label", "Filter " + column);
      filterButton.setAttribute("aria-haspopup", "dialog");
      filterButton.setAttribute("aria-expanded", "false");
      filterButton.classList.toggle("is-filtered", columnFilters.has(columnIndex));
      filterButton.addEventListener("click", function (event) {
        event.stopPropagation();
        openColumnFilter(columnIndex, filterButton);
      });
      const tableColumnIndex = columnIndex + 1;
      const width = columnWidths.get(getColumnWidthKey(tableColumnIndex));
      if (width) cell.style.width = width + "px";
      cell.append(label, filterButton, createColumnResizer(cell, tableColumnIndex, column));
      header.appendChild(cell);
    });
    tableHead.appendChild(header);

    const visibleIndexes = rows.map((_, index) => index);
    visibleRowIndexes = visibleIndexes;
    if (!visibleIndexes.length) {
      const emptyRow = document.createElement("tr");
      const emptyCell = document.createElement("td");
      emptyCell.colSpan = columns.length + 1;
      emptyCell.className = "excel-empty";
      emptyCell.textContent = searchInput.value.trim() || columnFilters.size
        ? "No rows match these filters."
        : activeDateRange ? "No workbook rows match these dates." : "This register has no saved rows.";
      emptyRow.appendChild(emptyCell);
      tableBody.appendChild(emptyRow);
    }

    visibleIndexes.forEach(function (rowIndex) {
      const row = document.createElement("tr");
      const serial = document.createElement("td");
      const serialWidth = columnWidths.get(getColumnWidthKey(0));
      if (serialWidth) serial.style.width = serialWidth + "px";
      const reference = rowRefs[rowIndex];
      const displayedIndex = displayIndexes[rowIndex] === undefined
        ? (reference ? reference.rowIndex : rowIndex)
        : displayIndexes[rowIndex];
      const displayedRowNumber = editable ? displayedIndex + 3 : displayedIndex + 1;
      const rowSelectButton = document.createElement("button");
      rowSelectButton.type = "button";
      rowSelectButton.className = "row-select-button";
      rowSelectButton.textContent = String(displayedRowNumber);
      rowSelectButton.title = "Select entire row " + displayedRowNumber;
      rowSelectButton.setAttribute("aria-label", "Select entire row " + displayedRowNumber);
      rowSelectButton.dataset.row = String(rowIndex);
      rowSelectButton.setAttribute("aria-pressed", "false");
      rowSelectButton.addEventListener("click", function (event) {
        selectRow(rowIndex, event);
      });
      serial.appendChild(rowSelectButton);
      row.appendChild(serial);
      rows[rowIndex].forEach(function (value, columnIndex) {
        const cell = document.createElement("td");
        const width = columnWidths.get(getColumnWidthKey(columnIndex + 1));
        if (width) cell.style.width = width + "px";
        const input = document.createElement("input");
        input.type = "text";
        input.value = value;
        input.maxLength = 500;
        const isCalculated = editable && columnIndex === 8;
        const comment = cellComments[rowIndex] && cellComments[rowIndex][columnIndex];
        input.readOnly = !editable || isCalculated;
        input.setAttribute(
          "aria-label",
          columns[columnIndex] + (isCalculated ? " (calculated)" : !editable ? " (read only)" : "") +
          ", row " + displayedRowNumber + (comment ? ", comment: " + comment : "")
        );
        if (comment) {
          cell.classList.add("has-comment");
          input.title = "Comment: " + comment;
        } else if (isCalculated) {
          input.title = "Calculated from the challan quantities in this month.";
        }
        input.dataset.row = String(rowIndex);
        input.dataset.column = String(columnIndex);
        const stagedColor = reference && pendingCellColors.get(referenceCellKey(reference, columnIndex));
        const savedColor = cellColors[rowIndex] && cellColors[rowIndex][columnIndex];
        const fill = fillColors[stagedColor ? stagedColor.color : savedColor];
        if (fill) {
          cell.style.backgroundColor = fill;
          input.style.backgroundColor = fill;
        }
        if (failedRows.has(rowIndex)) input.dataset.save = "error";
        input.addEventListener("click", function (event) {
          selectCell(rowIndex, columnIndex, event);
        });
        input.addEventListener("contextmenu", function (event) {
          showCellContextMenu(event, rowIndex, columnIndex);
        });
        input.addEventListener("change", function () {
          const nextValue = input.value;
          if (rows[rowIndex][columnIndex] === nextValue) return;
          rows[rowIndex][columnIndex] = nextValue;
          input.dataset.save = "saving";
          saveRow(rowIndex).catch(function () {});
        });
        cell.appendChild(input);
        row.appendChild(cell);
      });
      tableBody.appendChild(row);
    });

    renderSelection();
    const firstRowNumber = totalRows ? page * pageSize + 1 : 0;
    const lastRowNumber = page * pageSize + rows.length;
    rowCount.textContent = totalRows
      ? "Rows " + firstRowNumber + "–" + lastRowNumber + " of " + totalRows
      : "0 rows";
    pageLabel.textContent = "Page " + (page + 1) + " of " + totalPages;
    previousButton.disabled = page === 0;
    nextButton.disabled = page + 1 >= totalPages;
    addButton.hidden = !editable;
    updateStatus();
  }

  function serializeColumnFilters() {
    return Array.from(columnFilters.entries()).map(function (entry) {
      return {
        columnIndex: entry[0],
        mode: entry[1].mode,
        values: Array.from(entry[1].values)
      };
    });
  }

  async function loadSheet(sheet, dateRange, viewLabel, requestedPage, preserveFilters) {
    if (!(await flushPageSaves())) return false;
    if (!preserveFilters) window.clearTimeout(searchTimer);
    const requestId = ++queryRequestId;
    const body = {
      sheet,
      page: Number.isSafeInteger(requestedPage) && requestedPage >= 0 ? requestedPage : 0,
      search: preserveFilters ? searchInput.value.trim() : "",
      filters: preserveFilters ? serializeColumnFilters() : []
    };
    if (dateRange && dateRange.from) body.from = dateRange.from;
    if (dateRange && dateRange.to) body.to = dateRange.to;
    setStatus("Loading workbook records...", "saving");
    const response = await fetch("/api/excel-data/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(await responseError(response));
    const data = await response.json();
    if (requestId !== queryRequestId) return false;
    if (!preserveFilters) {
      columnFilters.clear();
      searchInput.value = "";
    }
    selectedSheet = data.sheet.key;
    sheetSelect.value = selectedSheet;
    activeDateRange = dateRange || null;
    columns = data.columns;
    rows = data.rows;
    rowRefs = data.rowRefs || rows.map((_, index) => ({ sheetKey: selectedSheet, rowIndex: index }));
    displayIndexes = data.displayIndexes || rows.map((_, index) => index);
    cellColors = data.cellColors || rows.map(() => ({}));
    cellComments = data.cellComments || rows.map(() => ({}));
    selectedCells.clear();
    selectionAnchor = null;
    editable = data.editable;
    page = data.page;
    totalRows = data.totalRows;
    totalPages = data.totalPages;
    rowSaves = new Map();
    failedRows = new Set();
    render();
    if (activeDateRange) {
      if (!preserveFilters) {
        activeViewLabel.textContent = (viewLabel || "Date-wise records") + " · " + (data.sheet.label || selectedSheet);
      }
    } else {
      activeViewLabel.textContent = data.sheet.label;
    }
    return true;
  }

  function updateUrl(dateRange) {
    const url = new URL(window.location.href);
    url.searchParams.delete("month");
    url.searchParams.set("sheet", selectedSheet);
    url.searchParams.delete("from");
    url.searchParams.delete("to");
    if (dateRange && dateRange.from) url.searchParams.set("from", dateRange.from);
    if (dateRange && dateRange.to) url.searchParams.set("to", dateRange.to);
    window.history.replaceState({}, "", url);
  }

  sheetSelect.addEventListener("change", async function () {
    const nextSheet = sheetSelect.value;
    if (!(await flushSaves())) {
      sheetSelect.value = selectedSheet;
      return;
    }
    setStatus("Loading " + sheetSelect.options[sheetSelect.selectedIndex].text + "...", "saving");
    try {
      fromDate.value = "";
      toDate.value = "";
      periodMonth.value = "";
      await loadSheet(nextSheet);
      updateUrl(null);
    } catch (error) {
      sheetSelect.value = selectedSheet;
      setStatus(error.message, "error");
    }
  });

  async function applyDateRange(from, to, viewLabel) {
    if (!from && !to) {
      setStatus("Choose a month or enter at least one date.", "error");
      return;
    }
    if (from && to && from > to) {
      setStatus("The start date must be on or before the end date.", "error");
      return;
    }
    if (!(await flushSaves())) return;
    applyMonthButton.disabled = true;
    applyDateButton.disabled = true;
    try {
      await loadSheet(selectedSheet, { from: from, to: to }, viewLabel);
      updateUrl(activeDateRange);
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      applyMonthButton.disabled = false;
      applyDateButton.disabled = false;
    }
  }

  applyMonthButton.addEventListener("click", function () {
    const value = periodMonth.value;
    if (!/^\d{4}-\d{2}$/.test(value)) {
      setStatus("Choose a month to filter.", "error");
      return;
    }
    const parts = value.split("-");
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const from = value + "-01";
    const to = value + "-" + String(lastDay).padStart(2, "0");
    fromDate.value = from;
    toDate.value = to;
    const monthLabel = new Intl.DateTimeFormat("en", {
      month: "long",
      year: "numeric",
      timeZone: "UTC"
    }).format(new Date(from + "T00:00:00.000Z"));
    applyDateRange(from, to, "Month-wise records · " + monthLabel);
  });

  applyDateButton.addEventListener("click", function () {
    applyDateRange(fromDate.value, toDate.value);
  });

  clearFiltersButton.addEventListener("click", async function () {
    if (!(await flushSaves())) return;
    fromDate.value = "";
    toDate.value = "";
    periodMonth.value = "";
    try {
      await loadSheet(selectedSheet);
      updateUrl(null);
    } catch (error) {
      setStatus(error.message, "error");
    }
  });

  searchInput.addEventListener("input", function () {
    selectedCells.clear();
    selectionAnchor = null;
    renderSelection();
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () {
      loadSheet(selectedSheet, activeDateRange, null, 0, true).catch(function (error) {
        setStatus(error.message, "error");
      });
    }, 250);
  });

  previousButton.addEventListener("click", function () {
    if (page > 0) {
      loadSheet(selectedSheet, activeDateRange, null, page - 1, true).catch(function (error) {
        setStatus(error.message, "error");
      });
    }
  });

  nextButton.addEventListener("click", function () {
    if (page + 1 < totalPages) {
      loadSheet(selectedSheet, activeDateRange, null, page + 1, true).catch(function (error) {
        setStatus(error.message, "error");
      });
    }
  });

  addButton.addEventListener("click", async function () {
    if (!(await flushSaves())) return;
    addButton.disabled = true;
    try {
      const response = await fetch(
        "/api/excel-data/" + encodeURIComponent(selectedSheet) + "/rows",
        { method: "POST" }
      );
      if (!response.ok) throw new Error(await responseError(response));
      const result = await response.json();
      await loadSheet(selectedSheet, null, null, Math.floor(result.rowIndex / pageSize));
      failedRows.delete(result.rowIndex);
      setStatus("Blank row added and saved", "saved");
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      addButton.disabled = false;
    }
  });

  exportLink.addEventListener("click", async function (event) {
    event.preventDefault();
    if (exportInProgress) return;
    exportInProgress = true;
    setTransferLoading(exportLink, exportLinkLabel, exportLinkSpinner, true, "Preparing Excel...");
    setStatus("Preparing Excel export...", "saving");
    try {
      if (!(await flushSaves())) return;
      const response = await fetch(exportLink.href);
      if (!response.ok) throw new Error(await responseError(response));
      const workbook = await response.blob();
      if (!workbook.size) throw new Error("The exported workbook is empty.");

      const disposition = response.headers.get("Content-Disposition") || "";
      const filenameMatch = /filename="?([^";]+)"?/i.exec(disposition);
      const filename = filenameMatch ? filenameMatch[1] : "SALES-all-registers.xlsx";
      const downloadUrl = URL.createObjectURL(workbook);
      const download = document.createElement("a");
      download.href = downloadUrl;
      download.download = filename;
      download.hidden = true;
      document.body.appendChild(download);
      download.click();
      download.remove();
      window.setTimeout(function () {
        URL.revokeObjectURL(downloadUrl);
      }, 1000);
      setStatus("Excel workbook downloaded.", "saved");
    } catch (error) {
      setStatus("Workbook export failed: " + error.message, "error");
    } finally {
      exportInProgress = false;
      setTransferLoading(exportLink, exportLinkLabel, exportLinkSpinner, false);
    }
  });

  importButton.addEventListener("click", function () {
    importFileInput.click();
  });

  cellColorToggle.addEventListener("click", function () {
    const opening = cellColorMenu.hidden;
    cellColorMenu.hidden = !opening;
    cellColorToggle.setAttribute("aria-expanded", String(opening));
  });
  cellColorMenu.querySelectorAll("[data-cell-color]").forEach(function (button) {
    button.addEventListener("click", function () {
      applyCellColor(button.dataset.cellColor);
    });
  });
  saveCellColorButton.addEventListener("click", async function () {
    if (!pendingCellColors.size || pendingColorSave) return;
    const request = savePendingCellColors();
    pendingColorSave = request;
    cellColorToggle.disabled = true;
    saveCellColorButton.disabled = true;
    try {
      await request;
    } catch (error) {
      setStatus("Cell color was not saved: " + error.message, "error");
    } finally {
      if (pendingColorSave === request) pendingColorSave = null;
      cellColorToggle.disabled = selectedCells.size === 0;
      saveCellColorButton.disabled = pendingCellColors.size === 0;
    }
  });
  cellColorMenu.addEventListener("click", function (event) {
    event.stopPropagation();
  });
  addCommentButton.addEventListener("click", openCellCommentDialog);
  editCommentButton.addEventListener("click", openCellCommentDialog);
  deleteCommentButton.addEventListener("click", function () {
    if (!activeCommentCell || !window.confirm("Delete the comment on this cell?")) return;
    closeCellContextMenu();
    saveCellComment(null).catch(function () {});
  });
  commentForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const comment = commentInput.value.trim();
    if (!comment) {
      setStatus("Enter a comment before saving.", "error");
      commentInput.focus();
      return;
    }
    saveCommentButton.disabled = true;
    saveCellComment(comment).catch(function () {}).finally(function () {
      saveCommentButton.disabled = false;
    });
  });
  cancelCommentButton.addEventListener("click", function () {
    commentDialog.close();
    activeCommentCell = null;
  });
  commentDialog.addEventListener("close", function () {
    activeCommentCell = null;
  });

  importFileInput.addEventListener("change", async function () {
    const file = importFileInput.files && importFileInput.files[0];
    if (!file) return;

    if (!/\.xlsx$/i.test(file.name)) {
      setStatus("Choose an .xlsx workbook file.", "error");
      importFileInput.value = "";
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setStatus("The workbook is too large. Maximum upload size is 25 MB.", "error");
      importFileInput.value = "";
      return;
    }
    if (!(await flushSaves())) {
      importFileInput.value = "";
      return;
    }
    if (!window.confirm("Registers in this workbook will replace their existing saved data. Registers not included will stay unchanged. Continue?")) {
      importFileInput.value = "";
      return;
    }

    importButton.disabled = true;
    setTransferLoading(importButton, importButtonLabel, importButtonSpinner, true, "Importing Excel...");
    setStatus("Importing workbook registers...", "saving");
    try {
      const response = await fetch("/api/excel-data/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        },
        body: file
      });
      if (!response.ok) throw new Error(await responseError(response));
      const result = await response.json();
      const summary = result.imported;
      setStatus(
        "Imported " + summary.monthlyRows + " monthly rows and " + summary.archivedRows + " archive rows. Reloading...",
        "saved"
      );
      window.setTimeout(function () {
        window.location.reload();
      }, 500);
    } catch (error) {
      setStatus("Workbook import failed: " + error.message, "error");
    } finally {
      importButton.disabled = false;
      setTransferLoading(importButton, importButtonLabel, importButtonSpinner, false);
      importFileInput.value = "";
    }
  });

  document.querySelectorAll('a[href^="/"]').forEach(function (link) {
    if (link === exportLink) return;
    link.addEventListener("click", async function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      if (await flushSaves()) window.location.href = link.href;
    });
  });

  window.addEventListener("beforeunload", function (event) {
    if (rowSaves.size || failedRows.size || pendingColorSave || pendingCellColors.size ||
      pendingCommentSave || failedCommentSave) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  document.addEventListener("click", function (event) {
    if (activeFilterPopup && !activeFilterPopup.contains(event.target) && event.target !== activeFilterButton) {
      closeFilterPopup();
    }
    if (!cellColorMenu.contains(event.target) && !cellColorToggle.contains(event.target)) {
      cellColorMenu.hidden = true;
      cellColorToggle.setAttribute("aria-expanded", "false");
    }
    if (!cellContextMenu.contains(event.target)) closeCellContextMenu();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeFilterPopup();
      cellColorMenu.hidden = true;
      cellColorToggle.setAttribute("aria-expanded", "false");
      closeCellContextMenu();
    }
  });
  window.addEventListener("scroll", function (event) {
    if (activeFilterPopup && !activeFilterPopup.contains(event.target)) closeFilterPopup();
  }, true);
  window.addEventListener("resize", closeFilterPopup);

  const initialParams = new URLSearchParams(window.location.search);
  const initialFrom = initialParams.get("from") || "";
  const initialTo = initialParams.get("to") || "";
  if (initialFrom) fromDate.value = initialFrom;
  if (initialTo) toDate.value = initialTo;
  const initialDateRange = initialFrom || initialTo
    ? { from: initialFrom, to: initialTo }
    : null;
  loadSheet(selectedSheet, initialDateRange).catch(function (error) {
    setStatus(error.message, "error");
    rowCount.textContent = "Could not load workbook rows.";
  });
}());

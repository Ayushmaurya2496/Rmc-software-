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
  let rowSaves = new Map();
  let failedRows = new Set();
  let filteredIndexes = [];
  let columnFilters = new Map();
  let activeFilterPopup = null;
  let activeFilterButton = null;
  let rowRefs = [];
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

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state || "idle";
  }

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
      pendingCellColors.set(cellKey(cell.viewRowIndex, cell.columnIndex), { ...cell, color });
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
            const key = cellKey(cell.viewRowIndex, cell.columnIndex);
            if (pendingCellColors.get(key) && pendingCellColors.get(key).color === color) {
              pendingCellColors.delete(key);
            }
            if (!cellColors[cell.viewRowIndex]) cellColors[cell.viewRowIndex] = {};
            cellColors[cell.viewRowIndex][cell.columnIndex] = color;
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

  function openColumnFilter(columnIndex, button) {
    if (activeFilterButton === button) {
      closeFilterPopup();
      return;
    }
    closeFilterPopup();

    const values = Array.from(new Set(rows.map(function (cells) {
      return cells[columnIndex] === undefined || cells[columnIndex] === null
        ? ""
        : String(cells[columnIndex]);
    }))).sort(function (left, right) {
      return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
    });
    const selected = columnFilters.has(columnIndex)
      ? new Set(columnFilters.get(columnIndex))
      : new Set(values);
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
    clearButton.addEventListener("click", function () {
      columnFilters.delete(columnIndex);
      closeFilterPopup();
      clearCellSelection();
      render();
    });
    applyButton.addEventListener("click", function () {
      if (selected.size === values.length) columnFilters.delete(columnIndex);
      else columnFilters.set(columnIndex, new Set(selected));
      closeFilterPopup();
      clearCellSelection();
      render();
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
      const response = await fetch(
        "/api/excel-data/" + encodeURIComponent(selectedSheet) + "/" + rowIndex,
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
      setStatus("Row " + (rowIndex + 3) + " was not saved: " + error.message, "error");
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

  function updateFilteredIndexes() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    filteredIndexes = [];
    rows.forEach(function (cells, index) {
      const matchesSearch = !query || cells.join(" ").toLocaleLowerCase().includes(query);
      const matchesColumns = Array.from(columnFilters.entries()).every(function (filter) {
        const value = cells[filter[0]] === undefined || cells[filter[0]] === null
          ? ""
          : String(cells[filter[0]]);
        return filter[1].has(value);
      });
      if (matchesSearch && matchesColumns) filteredIndexes.push(index);
    });
    page = Math.min(page, Math.max(0, Math.ceil(filteredIndexes.length / pageSize) - 1));
  }

  function render() {
    closeFilterPopup();
    updateFilteredIndexes();
    tableHead.replaceChildren();
    tableBody.replaceChildren();

    const header = document.createElement("tr");
    const serialHeader = document.createElement("th");
    serialHeader.textContent = "Row";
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
      cell.append(label, filterButton);
      header.appendChild(cell);
    });
    tableHead.appendChild(header);

    const first = page * pageSize;
    const visibleIndexes = filteredIndexes.slice(first, first + pageSize);
    visibleRowIndexes = visibleIndexes;
    if (!visibleIndexes.length) {
      const emptyRow = document.createElement("tr");
      const emptyCell = document.createElement("td");
      emptyCell.colSpan = columns.length + 1;
      emptyCell.className = "excel-empty";
      emptyCell.textContent = rows.length
        ? "No rows match this search."
        : activeDateRange ? "No workbook rows match these dates." : "This register has no saved rows.";
      emptyRow.appendChild(emptyCell);
      tableBody.appendChild(emptyRow);
    }

    visibleIndexes.forEach(function (rowIndex) {
      const row = document.createElement("tr");
      const serial = document.createElement("td");
      const displayedRowNumber = editable ? rowIndex + 3 : rowIndex + 1;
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
        const stagedColor = pendingCellColors.get(cellKey(rowIndex, columnIndex));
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
    rowCount.textContent = filteredIndexes.length + " of " + rows.length + " rows";
    const pageCount = Math.max(1, Math.ceil(filteredIndexes.length / pageSize));
    pageLabel.textContent = "Page " + (page + 1) + " of " + pageCount;
    previousButton.disabled = page === 0;
    nextButton.disabled = page + 1 >= pageCount;
    addButton.hidden = !editable;
    updateStatus();
  }

  async function loadSheet(sheet, dateRange, viewLabel) {
    const params = new URLSearchParams({ sheet: sheet });
    if (dateRange && dateRange.from) params.set("from", dateRange.from);
    if (dateRange && dateRange.to) params.set("to", dateRange.to);
    const response = await fetch("/api/excel-data?" + params.toString());
    if (!response.ok) throw new Error(await responseError(response));
    const data = await response.json();
    selectedSheet = data.sheet.key;
    sheetSelect.value = selectedSheet;
    activeDateRange = dateRange || null;
    columns = data.columns;
    rows = data.rows;
    rowRefs = data.rowRefs || rows.map((_, index) => ({ sheetKey: selectedSheet, rowIndex: index }));
    cellColors = data.cellColors || rows.map(() => ({}));
    cellComments = data.cellComments || rows.map(() => ({}));
    pendingCellColors.clear();
    clearCellSelection();
    editable = data.editable;
    page = 0;
    rowSaves = new Map();
    failedRows = new Set();
    columnFilters.clear();
    searchInput.value = "";
    render();
    if (activeDateRange) {
      activeViewLabel.textContent = (viewLabel || "Date-wise records") + " · " + (data.sheet.label || selectedSheet);
    } else {
      activeViewLabel.textContent = data.sheet.label;
    }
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
    page = 0;
    clearCellSelection();
    render();
  });

  previousButton.addEventListener("click", function () {
    if (page > 0) {
      page -= 1;
      clearCellSelection();
      render();
    }
  });

  nextButton.addEventListener("click", function () {
    if ((page + 1) * pageSize < filteredIndexes.length) {
      page += 1;
      clearCellSelection();
      render();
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
      rows.push(new Array(columns.length).fill(""));
      rowRefs.push({ sheetKey: selectedSheet, rowIndex: result.rowIndex });
      cellColors.push({});
      cellComments.push({});
      searchInput.value = "";
      page = Math.floor((rows.length - 1) / pageSize);
      failedRows.delete(result.rowIndex);
      render();
      setStatus("Blank row added and saved", "saved");
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      addButton.disabled = false;
    }
  });

  exportLink.addEventListener("click", async function (event) {
    event.preventDefault();
    if (!(await flushSaves())) return;
    window.location.href = exportLink.href;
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

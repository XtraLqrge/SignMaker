/* Table editor: the selected table's settings and the cell editor shown while
   editing inside a table. Table data and edits live in Control.js and main.js. */
window.SignMakerTableUI = (() => {
  let initialized = false;
  const element = id => document.getElementById(id);
  const bridge = () => (typeof app === "undefined" ? null : app.exposeToFormHandler);
  const withInherit = values => ["Inherit", ...values.filter(value => value !== "Inherit")];
  const cellSettings = {
    justify: () => TableElement.cellJustifyOptions,
    verticalAlign: () => TableElement.cellVerticalOptions,
    rightDivider: () => TableElement.dividerOverrideOptions,
    bottomDivider: () => TableElement.dividerOverrideOptions,
    backgroundColor: () => withInherit(TextElement.prototype.backgroundColor),
  };
  // Color selects arrive pre-filled with the palette, so add only what is missing.
  const fill = (id, values) => {
    const select = element(id);
    if (!select) return;
    values.forEach((value, index) => {
      if ([...select.options].some(option => option.value === value)) return;
      select.add(new Option(value, value), select.options[index] || null);
    });
  };

  // A short preview of what a cell holds, for the cell grid buttons.
  const describeCell = cell => {
    if (cell.blank) return "Blank";
    const names = cell.blockElements.rows.flat().map(item => {
      if (typeof item.textContent === "string" && item.textContent.trim()) return item.textContent.trim();
      if (item.label) return item.label;
      const kind = Control.prototype.blockToClassElems.getElem(item);
      return Control.prototype.blockElements[kind] || "";
    }).filter(Boolean);
    return names.join(" · ") || "Empty";
  };

  // Buttons are updated in place: a text field's blur can refresh the editor
  // between pointerdown and click, and a replaced button would lose the click.
  const renderGrid = ({ table, cellRow, cellCol }) => {
    const grid = element("sMSPTableCellGrid");
    grid.style.gridTemplateColumns = `repeat(${table.columnCount}, minmax(0, 1fr))`;
    const count = table.rowCount * table.columnCount;
    while (grid.children.length > count) grid.lastElementChild.remove();
    while (grid.children.length < count) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tableCellButton";
      grid.appendChild(button);
    }
    table.forEachCell((cell, row, col) => {
      const button = grid.children[row * table.columnCount + col];
      const position = `Row ${row + 1}, Column ${col + 1}`;
      const summary = describeCell(cell);
      const selected = row === cellRow && col === cellCol;
      button.dataset.cellRow = String(row);
      button.dataset.cellCol = String(col);
      button.classList.toggle("selected", selected);
      button.classList.toggle("blank", cell.blank);
      button.setAttribute("aria-pressed", String(selected));
      button.setAttribute("aria-label", `${position}: ${summary}`);
      button.title = `${position}: ${summary}`;
      if (button.textContent !== summary) button.textContent = summary;
    });
  };

  const setValue = (control, value) => {
    if (!control) return;
    if (control.type === "checkbox") control.checked = value === true;
    else if (control.value !== value) control.value = value;
    control._colorPickerApi?.sync();
  };

  const sync = () => {
    if (!initialized) return;
    const api = bridge();
    if (!api?.getActiveTableContext) return;
    const context = api.getActiveTableContext();
    element("sMSPTableNav").classList.toggle("hidden", !context);
    if (context) {
      const { table, cell, cellRow, cellCol } = context;
      renderGrid(context);
      element("sMSPTableCellLabel").textContent = `Row ${cellRow + 1}, Column ${cellCol + 1}`;
      for (const key of Object.keys(cellSettings)) setValue(element("sdTableCell_" + key), cell[key]);
      setValue(element("sdTableCell_blank"), cell.blank);
      // The last column and row have no inner divider to the right or below.
      element("sdTableCell_rightDivider").disabled = cellCol >= table.columnCount - 1;
      element("sdTableCell_bottomDivider").disabled = cellRow >= table.rowCount - 1;
    }
    const selected = api.getCurrentBlockElem?.();
    const table = context?.table || (selected instanceof TableElement ? selected : null);
    if (table) {
      element("sdTableSizeText").textContent = `${table.rowCount} × ${table.columnCount}`;
      document.querySelectorAll('[data-table-action="deleteRow"]').forEach(button => { button.disabled = table.rowCount <= 1; });
      document.querySelectorAll('[data-table-action="deleteColumn"]').forEach(button => { button.disabled = table.columnCount <= 1; });
    }
  };

  const init = () => {
    if (initialized || typeof TableElement !== "function") return;
    initialized = true;
    fill("sdTable_alignment", TextElement.prototype.alignment);
    fill("sdTable_justifyContent", TableElement.justifyOptions);
    fill("sdTable_verticalAlign", TableElement.verticalOptions);
    fill("sdTable_dividerColor", withInherit(TextElement.prototype.backgroundColor));
    fill("sdTable_backgroundColor", withInherit(TextElement.prototype.backgroundColor));
    for (const [key, values] of Object.entries(cellSettings)) {
      fill("sdTableCell_" + key, values());
      element("sdTableCell_" + key).addEventListener("change", event => {
        app.exposeToFormHandler.setTableCellProperty(key, event.target.value);
      });
    }
    element("sdTableCell_blank").addEventListener("change", event => {
      app.exposeToFormHandler.setTableCellProperty("blank", event.target.checked);
    });
    document.addEventListener("click", event => {
      const button = event.target.closest("[data-table-action]");
      if (button && !button.disabled) app.exposeToFormHandler.editTableStructure(button.dataset.tableAction);
    });
    element("sMSPTableCellGrid").addEventListener("click", event => {
      const button = event.target.closest(".tableCellButton");
      if (button) app.exposeToFormHandler.selectTableCell(Number(button.dataset.cellRow), Number(button.dataset.cellCol));
    });
    element("sMSPEditSelectedTable").addEventListener("click", () => app.enterGroupElement());
    sync();
  };

  return { init, sync };
})();

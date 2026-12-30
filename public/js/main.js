const app = (function () {
  let post = {};
  let currentlySelectedPanelIndex = -1;
  let currentlySelectedSubPanelIndex = 0;
  let currentlySelectedExitTabIndex = 0;
  let currentlySelectedNestedExitTabIndex = -1;
    let previewUpdateInProgress = false;
  let currentlySelectedRowIndex = 0,
    currentlySelectedBlockIndex = 0;

  let fileInfo = {
    fileType: "png",
    panel: -1,
    selectedPanelIndices: [],
  };

  let currentlyEditingGroupPath = [];
  let groupEditingContextKey = "";

  let currentlySelectedAPLArrowIndex = 0;
  let downloadPreviewRequestId = 0;
  let downloadPreviewImageURL = null;
  const DEFAULT_POST_POSITION = "Right";
  const FIRST_RUN_POST_TYPE = "FDOTCantileverRight";
  const DEFAULT_PANEL_SPACING = 1;
  const DEFAULT_PANEL_SPACING_STORAGE_KEY = "signMaker.defaultPanelSpacing";
  const DEFAULT_STACKED_PANEL_SPACING = 0;
  const DEFAULT_STACKED_PANEL_MATCH_WIDTH = false;
  const APP_STORAGE_KEY = "signMaker.autosave.v1";
  const RESTORE_ON_REFRESH_STORAGE_KEY = "signMaker.restoreOnRefresh";
  const SUBPANEL_BLOCK_CLIPBOARD_STORAGE_KEY = "signMaker.subpanelBlockClipboard.v1";
  const EXPORT_RESOLUTION_STORAGE_KEY = "signMaker.exportResolutionScale";
  const DEFAULT_EXPORT_RESOLUTION_SCALE = 4;
  const MIN_EXPORT_RESOLUTION_SCALE = 1;
  const MAX_EXPORT_RESOLUTION_SCALE = 12;
  const PERSISTENCE_DB_NAME = "signMaker.persistence.v1";
  const PERSISTENCE_DB_STORE = "keyValue";
  let persistenceDbPromise = null;
  let subpanelClipboardMemoryPayload = null;

  const normalizeDefaultPanelSpacingValue = (value, fallback = DEFAULT_PANEL_SPACING) => {
    const parsed = value == null ? NaN : typeof value === "string" ? parseFloat(value) : Number(value);
    const fallbackParsed = typeof fallback === "string" ? parseFloat(fallback) : Number(fallback);
    const resolvedFallback = Number.isFinite(fallbackParsed) ? fallbackParsed : DEFAULT_PANEL_SPACING;

    return Number.isFinite(parsed) && parsed >= 0
      ? Math.min(parsed, 8)
      : Math.max(0, Math.min(resolvedFallback, 8));
  };

  const getDefaultPanelSpacing = () => {
    try {
      return normalizeDefaultPanelSpacingValue(
        window.localStorage.getItem(DEFAULT_PANEL_SPACING_STORAGE_KEY),
        DEFAULT_PANEL_SPACING
      );
    } catch (error) {
      return DEFAULT_PANEL_SPACING;
    }
  };

  const openPersistenceDB = () => {
    if (persistenceDbPromise) {
      return persistenceDbPromise;
    }

    persistenceDbPromise = new Promise((resolve, reject) => {
      if (typeof window === "undefined" || !window.indexedDB) {
        reject(new Error("IndexedDB is not available."));
        return;
      }

      const request = window.indexedDB.open(PERSISTENCE_DB_NAME, 1);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(PERSISTENCE_DB_STORE)) {
          db.createObjectStore(PERSISTENCE_DB_STORE, { keyPath: "key" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Unable to open persistence database."));
      request.onblocked = () => reject(new Error("Persistence database open was blocked."));
    });

    persistenceDbPromise.catch(() => {
      persistenceDbPromise = null;
    });

    return persistenceDbPromise;
  };

  const setPersistentValue = async (key, value) => {
    const db = await openPersistenceDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(PERSISTENCE_DB_STORE, "readwrite");
      const store = transaction.objectStore(PERSISTENCE_DB_STORE);
      store.put({
        key,
        value,
        dateModified: new Date().toISOString(),
      });

      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(transaction.error || new Error("Unable to save persistent value."));
      transaction.onabort = () => reject(transaction.error || new Error("Persistent value save was aborted."));
    });
  };

  const getPersistentValue = async (key) => {
    const db = await openPersistenceDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(PERSISTENCE_DB_STORE, "readonly");
      const store = transaction.objectStore(PERSISTENCE_DB_STORE);
      const request = store.get(key);

      request.onsuccess = () => resolve(request.result ? request.result.value : null);
      request.onerror = () => reject(request.error || new Error("Unable to read persistent value."));
    });
  };

  const ensureExtendedGuideArrowOptions = () => {
    if (
      typeof Sign === "undefined" ||
      !Sign.prototype ||
      !Array.isArray(Sign.prototype.guideArrows)
    ) {
      return;
    }

    const additions = [
      "Down (alt):DOWN_ALT",
      "Down (Ontario):DOWN_ON",
    ];

    const getLabel = (entry) => String(entry || "").split(":")[0].trim();
    const existingLabels = new Set(Sign.prototype.guideArrows.map(getLabel));

    let insertIndex = Sign.prototype.guideArrows.findIndex(
      (entry) => getLabel(entry) === "Down Arrow"
    );

    if (insertIndex < 0) {
      insertIndex = Sign.prototype.guideArrows.findIndex(
        (entry) => getLabel(entry) === "None"
      );
    }

    if (insertIndex < 0) {
      insertIndex = Sign.prototype.guideArrows.length - 1;
    }

    for (const addition of additions) {
      const label = getLabel(addition);

      if (existingLabels.has(label)) {
        continue;
      }

      insertIndex += 1;
      Sign.prototype.guideArrows.splice(insertIndex, 0, addition);
      existingLabels.add(label);
    }
  };

  const clearTemplatePanelDropIndicator = () => document.querySelectorAll('.templatePanelDropTarget').forEach(element=>element.classList.remove('templatePanelDropTarget'));
  const handleTemplateCanvasDrag = event => {
    if (!templatePanelDragState) return;
    const panel=event.target.closest?.('.panel[data-panel-index]');
    if (!panel) return;
    event.preventDefault();event.stopPropagation();
    clearTemplatePanelDropIndicator();
    if(event.type==='dragover'){panel.classList.add('templatePanelDropTarget');if(event.dataTransfer)event.dataTransfer.dropEffect='copy';}
    else {const state=templatePanelDragState;endTemplatePanelDrag();loadTemplate(state.templateId,'replace-panel',state.variantId,Number(panel.dataset.panelIndex));}
  };
  document.addEventListener('dragover',handleTemplateCanvasDrag,true);
  document.addEventListener('drop',handleTemplateCanvasDrag,true);
const scheduleAlignmentGuideUpdate = (
    postContainerElmt,
    panelContainerElmt
  ) => {
    const guideElmt = document.getElementById("alignmentGuides");
    if (!guideElmt || !postContainerElmt || !panelContainerElmt) {
      return;
    }

    if (!post.showAlignmentGuides) {
      guideElmt.classList.remove("visible");
      return;
    }

    const spacing = post.normalizeAlignmentGuideSpacing(
      post.alignmentGuideSpacing
    );
    const phase = post.normalizeAlignmentGuidePhase(
      post.alignmentGuidePhase,
      spacing
    );
    post.alignmentGuideSpacing = spacing;
    post.alignmentGuidePhase = phase;
    guideElmt.classList.toggle("visible", !!post.showAlignmentGuides);
    guideElmt.style.setProperty("--alignmentGuideSpacing", spacing + "rem");
    guideElmt.style.setProperty("--alignmentGuidePhase", phase + "rem");

    const update = () => {
      if (!post.showAlignmentGuides) return;
      const panelElmts = Array.from(
        panelContainerElmt.querySelectorAll(".panel[data-panel-index]:not(.panelHiddenFromPost)")
      );
      if (!panelElmts.length) {
        guideElmt.classList.remove("visible");
        return;
      }

      const postRect = postContainerElmt.getBoundingClientRect();
      const scale = postContainerElmt.offsetWidth
        ? postRect.width / postContainerElmt.offsetWidth || 1
        : 1;
      const panelContainerRect = panelContainerElmt.getBoundingClientRect();
      const panelBottom = Math.max(
        ...panelElmts.map((panelElmt) => panelElmt.getBoundingClientRect().bottom)
      );
      const top = Math.min(
        postRect.height,
        Math.max(0, panelBottom - postRect.top)
      );
      const left = Math.max(0, panelContainerRect.left - postRect.left);
      const right = Math.min(
        postRect.width,
        panelContainerRect.right - postRect.left
      );

      guideElmt.style.top = top / scale + "px";
      guideElmt.style.left = left / scale + "px";
      guideElmt.style.width = Math.max(0, right - left) / scale + "px";
    };

    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(update);
    } else {
      update();
    }
  };

  const getCurrentPanel = () => {
    return post.panels[currentlySelectedPanelIndex];
  };

  let selectedGuideArrowPanelIndex = -1;
  let selectedGuideArrowIndex = -1;
  let guideArrowPointerDragActive = false;
  let copiedGuideArrowArea = null;
  const guideArrowProperty = (key) => /^(standardArrow|exitArrow|exitOnly|exitText|exitBackground|exitBorder|exitTopBorder|exitColorEdges|exitTexasBorder|aplArrow)/.test(key) ||
    ["guideArrow", "guideArrowLanes", "arrowMode", "arrowPosition", "arrows", "exitguideArrows", "hideExitArrow", "useCanadianDownArrows"].includes(key);
  const copyGuideArrowArea = (sign) => JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(sign)
    .filter(guideArrowProperty).map((key) => [key, sign[key]]))));

  const isStackedPanelBottom = (panelIndex = currentlySelectedPanelIndex) =>
    !!(
      post &&
      Array.isArray(post.panels) &&
      panelIndex > 0 &&
      post.panels[panelIndex] &&
      post.panels[panelIndex].stackedWithPrevious === true
    );

  const getStackedPanelTopIndex = (panelIndex = currentlySelectedPanelIndex) => {
    if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
      return 0;
    }

    let normalizedIndex = clamp(
      typeof panelIndex === "number" ? panelIndex : currentlySelectedPanelIndex,
      0,
      post.panels.length - 1
    );

    while (
      normalizedIndex > 0 &&
      post.panels[normalizedIndex]?.stackedWithPrevious === true
    ) {
      normalizedIndex--;
    }

    return normalizedIndex;
  };

  const getStackedPanelGroupIndices = (panelIndex = currentlySelectedPanelIndex) => {
    if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
      return [];
    }

    const topIndex = getStackedPanelTopIndex(panelIndex);
    const indices = [topIndex];

    for (let index = topIndex + 1; index < post.panels.length; index++) {
      if (post.panels[index]?.stackedWithPrevious !== true) {
        break;
      }
      indices.push(index);
    }

    return indices;
  };

  const isStackedPanelAboveMain = (panelIndex) =>
    isStackedPanelBottom(panelIndex) &&
    String(post?.panels?.[panelIndex]?.stackedPanelPlacement || "below").toLowerCase() === "above";

  const getStackedPanelVerticalOrder = (panelIndex = currentlySelectedPanelIndex) => {
    const indices = getStackedPanelGroupIndices(panelIndex);

    if (indices.length <= 1) {
      return indices;
    }

    const topIndex = indices[0];
    const additionalIndices = indices.slice(1);
    const aboveIndices = additionalIndices.filter(isStackedPanelAboveMain);
    const belowIndices = additionalIndices.filter((index) => !isStackedPanelAboveMain(index));

    return [...aboveIndices, topIndex, ...belowIndices];
  };

  const getStackedPanelAdditionalIndicesTopToBottom = (panelIndex = currentlySelectedPanelIndex) => {
    const topIndex = getStackedPanelTopIndex(panelIndex);
    return getStackedPanelVerticalOrder(topIndex).filter((index) => index !== topIndex);
  };

  const getAdditionalPanelLetter = (panelIndex) => {
    if (!isStackedPanelBottom(panelIndex)) {
      return "";
    }

    const topIndex = getStackedPanelTopIndex(panelIndex);
    const additionalIndices = getStackedPanelAdditionalIndicesTopToBottom(topIndex);
    const additionalOrderIndex = additionalIndices.indexOf(panelIndex);

    if (additionalOrderIndex < 0) {
      return "A";
    }

    let n = additionalOrderIndex + 1;
    let label = "";

    while (n > 0) {
      n--;
      label = String.fromCharCode(65 + (n % 26)) + label;
      n = Math.floor(n / 26);
    }

    return label;
  };

  const isEmptyDefaultExitTab = (exitTab = {}) =>
    String(exitTab?.variant || "Default") === "Default" &&
    String(exitTab?.number ?? "").trim() === "" &&
    exitTab?.showLeft !== true;

  const isExitTabHighwayGothicFontFamily = (fontFamily) =>
    /^Series\s(?:B|C|D|E|EEM|EM|F)\b/i.test(String(fontFamily || ""));

  const getExitTabAvailableFonts = () => {
    const textElementFonts =
      typeof TextElement !== "undefined" &&
      TextElement.prototype &&
      Array.isArray(TextElement.prototype.fontFamily)
        ? TextElement.prototype.fontFamily
        : [];
    const exitTabFonts =
      typeof ExitTab !== "undefined" &&
      ExitTab.prototype &&
      Array.isArray(ExitTab.prototype.fontFamilies)
        ? ExitTab.prototype.fontFamilies
        : [];
    const normalizedFonts = [...textElementFonts, ...exitTabFonts]
      .map((font) =>
        typeof normalizeTextFontFamilyName === "function"
          ? normalizeTextFontFamilyName(font)
          : String(font || "").trim()
      )
      .filter(Boolean);
    return normalizedFonts.filter((font, index, fonts) => fonts.indexOf(font) === index);
  };

  const normalizeExitTabFontFamily = (exitTab = {}) => {
    const availableFonts = getExitTabAvailableFonts();
    const requested = typeof normalizeTextFontFamilyName === "function"
      ? normalizeTextFontFamilyName(exitTab.fontFamily)
      : String(exitTab.fontFamily || "").trim();
    const legacyFallback = exitTab.FHWAFont === true
      ? ExitTab.prototype.defaultFHWAFontFamily
      : (ExitTab.prototype.defaultClearviewFontFamily || "Series 5WR");
    const fallback = legacyFallback || ExitTab.prototype.defaultFontFamily || "Series E";

    if (requested) {
      if (availableFonts.includes(requested)) {
        return requested;
      }

      const caseInsensitiveMatch = availableFonts.find(
        (font) => String(font).toLowerCase() === requested.toLowerCase()
      );

      if (caseInsensitiveMatch) {
        return caseInsensitiveMatch;
      }

      return requested;
    }

    return availableFonts.includes(fallback)
      ? fallback
      : (availableFonts[0] || fallback || "Series E");
  };

  const normalizeExitTabLegacyFields = (exitTab = {}) => {
    if (!exitTab || typeof exitTab !== "object") {
      return exitTab;
    }

    ExitTab.normalizeFullLeft(exitTab);
    if (exitTab.variant === "Quebec Exit Marker") {
      exitTab.number = QuebecExitMarker.number(exitTab.number);
    }
    exitTab.fontFamily = normalizeExitTabFontFamily(exitTab);
    exitTab.FHWAFont = isExitTabHighwayGothicFontFamily(exitTab.fontFamily);

    const parsedCharacterSpacing = parseFloat(exitTab.characterSpacing);
    exitTab.characterSpacing = Number.isFinite(parsedCharacterSpacing)
      ? Math.max(-0.15, Math.min(0.25, parsedCharacterSpacing))
      : ExitTab.prototype.defaultCharacterSpacing || 0;

    const parsedExitTextVersion = parseInt(exitTab.exitTextSizePercentVersion, 10);
    const parsedExitTextSizePercent = parseFloat(exitTab.exitTextSizePercent);
    if (
      parsedExitTextVersion !== ExitTab.prototype.exitTextSizePercentVersion &&
      Number.isFinite(parsedExitTextSizePercent) &&
      (parsedExitTextSizePercent === 100 || parsedExitTextSizePercent === 60)
    ) {
      exitTab.exitTextSizePercent = ExitTab.prototype.defaultExitTextSizePercent;
    } else {
      exitTab.exitTextSizePercent = Number.isFinite(parsedExitTextSizePercent)
        ? Math.max(25, Math.min(100, parsedExitTextSizePercent))
        : ExitTab.prototype.defaultExitTextSizePercent;
    }
    exitTab.exitTextSizePercentVersion = ExitTab.prototype.exitTextSizePercentVersion;
    exitTab.textColor = typeof exitTab.textColor === "string" && exitTab.textColor.trim().length
      ? exitTab.textColor.trim()
      : ExitTab.prototype.defaultTextColor;
    exitTab.transparent = exitTab.transparent === true || exitTab.transparent === "true";

    return exitTab;
  };

  const getStackedPanelBottomIndex = (panelIndex = currentlySelectedPanelIndex) => {
    if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
      return -1;
    }

    const topIndex = getStackedPanelTopIndex(panelIndex);
    const belowIndex = getStackedPanelGroupIndices(topIndex)
      .slice(1)
      .find((index) => !isStackedPanelAboveMain(index));

    return typeof belowIndex === "number" ? belowIndex : -1;
  };

  const normalizeStackedPanelSpacing = (value) => {
    const parsed = typeof value === "string" ? parseFloat(value) : Number(value);

    if (!Number.isFinite(parsed)) {
      return DEFAULT_STACKED_PANEL_SPACING;
    }

    return Math.max(-4, Math.min(4, parsed));
  };

  const getStackedPanelSettingsForTopIndex = (topIndex) => {
    const panel =
      post &&
      Array.isArray(post.panels) &&
      topIndex >= 0 &&
      topIndex < post.panels.length
        ? post.panels[topIndex]
        : null;

    if (!panel) {
      return {
        spacing: DEFAULT_STACKED_PANEL_SPACING,
        matchWidth: DEFAULT_STACKED_PANEL_MATCH_WIDTH,
      };
    }

    panel.stackedPanelSpacing = normalizeStackedPanelSpacing(
      panel.stackedPanelSpacing
    );
    panel.stackedPanelMatchWidth = panel.stackedPanelMatchWidth === true;

    return {
      spacing: panel.stackedPanelSpacing,
      matchWidth: panel.stackedPanelMatchWidth,
    };
  };

  const getCurrentStackedPanelInfo = () => {
    const topIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);
    const groupIndices = getStackedPanelGroupIndices(topIndex);
    const additionalIndices = groupIndices.slice(1);
    const aboveIndices = additionalIndices.filter(isStackedPanelAboveMain);
    const belowIndices = additionalIndices.filter((index) => !isStackedPanelAboveMain(index));
    const verticalOrder = getStackedPanelVerticalOrder(topIndex);
    const settings = getStackedPanelSettingsForTopIndex(topIndex);

    return {
      topIndex,
      mainIndex: topIndex,
      bottomIndex: belowIndices[0] ?? -1,
      selectedSlot:
        currentlySelectedPanelIndex === topIndex
          ? "Main"
          : getPanelDisplayLabel(currentlySelectedPanelIndex),
      hasBottom: belowIndices.length > 0,
      hasAdditional: additionalIndices.length > 0,
      groupIndices,
      additionalIndices,
      aboveIndices,
      belowIndices,
      verticalOrder,
      spacing: settings.spacing,
      matchWidth: settings.matchWidth,
    };
  };

  const GLOBAL_TOP_SUBPANEL_INDEX = -2;
  const GLOBAL_BOTTOM_SUBPANEL_INDEX = -1;
  const EXIT_TAB_APL_EDGE_WIDTH = "APL Edge";

  const isAplEdgeExitTabWidth = (width) =>
    String(width || "").trim().toLowerCase() ===
    EXIT_TAB_APL_EDGE_WIDTH.toLowerCase();

  const getGlobalBlockPositionFromIndex = (subPanelIndex) =>
    subPanelIndex === GLOBAL_TOP_SUBPANEL_INDEX ? "Top" : "Bottom";

  const getGlobalBlockKey = (position) =>
    String(position || "").toLowerCase() === "top"
      ? "globalTopBlockElements"
      : "globalBottomBlockElements";

  const createDefaultGlobalBlockElement = () => new ActionMessageElement();

  const createDefaultGlobalBlockElements = () =>
    new Control({
      rows: [[createDefaultGlobalBlockElement()]],
      blockProperties: [new Block()],
    });

  const normalizeGlobalBlockElements = (controlData) => {
    const hasRows =
      controlData &&
      typeof controlData === "object" &&
      Array.isArray(controlData.rows);

    const control = hasRows
      ? Object.assign(new Control(), controlData)
      : createDefaultGlobalBlockElements();

    if (!Array.isArray(control.rows) || control.rows.length === 0) {
      control.rows = [[createDefaultGlobalBlockElement()]];
    }

    if (!control.rows.some((row) => Array.isArray(row) && row.length > 0)) {
      control.rows = [[createDefaultGlobalBlockElement()]];
    }

    if (!Array.isArray(control.blockProperties)) {
      control.blockProperties = [];
    }

    while (control.blockProperties.length < control.rows.length) {
      control.blockProperties.push(new Block());
    }

    return control;
  };

  const ensureGlobalBlockElements = (sign, position = "Bottom") => {
    if (!sign) {
      return null;
    }

    const key = getGlobalBlockKey(position);

    if (!sign[key] && sign.blockElements && key === "globalBottomBlockElements") {
      sign[key] = sign.blockElements;
    }

    sign[key] = normalizeGlobalBlockElements(sign[key]);

    return sign[key];
  };

  const getRootSubPanel = () => {
    const panel = getCurrentPanel();

    if (!panel || !panel.sign) {
      return null;
    }

    if (currentlySelectedSubPanelIndex < 0) {
      const position = getGlobalBlockPositionFromIndex(currentlySelectedSubPanelIndex);
      const blockElements = panel.sign[getGlobalBlockKey(position)] ||
        (position === "Bottom" ? panel.sign.blockElements : null);
      // Only an explicit selection of a top or bottom subpanel creates it.
      if (!blockElements) return panel.sign.subPanels?.[0] || null;

      return {
        isGlobalBlockTarget: true,
        globalBlockPosition: position,
        blockElements,
        shields: [],
      };
    }

    return panel.sign.subPanels[currentlySelectedSubPanelIndex];
  };


  const resetGroupEditing = () => { currentlyEditingGroupPath = []; groupEditingContextKey = ""; };
  const getActiveGroupContext = () => {
    const root = getRootSubPanel();
    const key = currentlySelectedPanelIndex + ":" + currentlySelectedSubPanelIndex;
    if (groupEditingContextKey !== key) { currentlyEditingGroupPath = []; groupEditingContextKey = key; }
    let control = root?.blockElements, groupElement = null, tableCell = null;
    const validPath = [];
    for (const segment of currentlyEditingGroupPath) {
      const candidate = control?.rows?.[segment.rowIndex]?.[segment.blockIndex];
      if (candidate instanceof TableElement) {
        // Table segments also name a cell; clamp it after rows or columns are removed.
        const cellRow = clamp(Number(segment.cellRow) || 0, 0, candidate.rowCount - 1);
        const cellCol = clamp(Number(segment.cellCol) || 0, 0, candidate.columnCount - 1);
        validPath.push({ rowIndex: segment.rowIndex, blockIndex: segment.blockIndex, cellRow, cellCol });
        groupElement = candidate;
        tableCell = candidate.getCell(cellRow, cellCol);
        control = tableCell.blockElements;
        continue;
      }
      if (!(candidate instanceof GroupedBlockElement)) break;
      validPath.push({ rowIndex: segment.rowIndex, blockIndex: segment.blockIndex });
      groupElement = candidate;
      tableCell = null;
      control = candidate.blockElements;
    }
    currentlyEditingGroupPath = validPath;
    return { root, control, groupElement, tableCell, path: validPath };
  };
  const getActiveBlockElements = () => getActiveGroupContext().control;
  const getActiveGroupElement = () => getActiveGroupContext().groupElement;
  const getActiveTableContext = () => {
    const context = getActiveGroupContext();
    const segment = context.path[context.path.length - 1];
    if (!context.tableCell || !(context.groupElement instanceof TableElement)) return null;
    return { table: context.groupElement, cell: context.tableCell, cellRow: segment.cellRow, cellCol: segment.cellCol };
  };
  const getCurrentSubPanel = () => {
    const context = getActiveGroupContext();
    if (!context.root || !context.groupElement) return context.root;
    const owner = context.tableCell || context.groupElement;
    return new Proxy(context.root, {
      get(target, key) { return key === "blockElements" ? owner.blockElements : Reflect.get(target, key); },
      set(target, key, value) { if (key === "blockElements") owner.blockElements = value; else Reflect.set(target, key, value); return true; },
    });
  };

const addHeaderFooterRows = (blockElems, placement, backgroundColor) => {
    if (
      !blockElems ||
      !Array.isArray(blockElems.rows) ||
      !Object.prototype.hasOwnProperty.call(lib.colors, backgroundColor)
    ) {
      return false;
    }

    const textFont =
      backgroundColor === "White" || backgroundColor === "Yellow"
        ? "Series E"
        : "Series EM";
    const dividerColor =
      backgroundColor === "Yellow" || backgroundColor === "White"
        ? "Black"
        : "White";
    let textRowIndex;

    if (placement === "header") {
      blockElems.addRow(0, "ActionMessageElement");
      textRowIndex = 0;
      blockElems.addRow(1, "DividerElement");
      if (blockElems.rows[1]?.[0]) {
        blockElems.rows[1][0].dividerColor = dividerColor;
        blockElems.rows[1][0].fullBleed = true;
      }
      blockElems.blockProperties[textRowIndex].bottomPadding = 0.2;
      blockElems.blockProperties[0].edgePlacement = "header";
      blockElems.blockProperties[1].edgePlacement = "header";
    } else {
      const dividerRowIndex = blockElems.rows.length;
      blockElems.addRow(dividerRowIndex, "DividerElement");
      if (blockElems.rows[dividerRowIndex]?.[0]) {
        blockElems.rows[dividerRowIndex][0].dividerColor = dividerColor;
        blockElems.rows[dividerRowIndex][0].fullBleed = true;
      }
      textRowIndex = dividerRowIndex + 1;
      blockElems.addRow(textRowIndex, "ActionMessageElement");
      blockElems.blockProperties[textRowIndex].topPadding = 0.2;
      blockElems.blockProperties[dividerRowIndex].edgePlacement = "footer";
      blockElems.blockProperties[textRowIndex].edgePlacement = "footer";
    }

    const textElement = blockElems.rows[textRowIndex]?.[0];
    if (textElement) {
      textElement.textContent = placement === "header" ? "Header" : "Footer";
      textElement.backgroundColor = "Inherit";
      textElement.textColor = ControlTextElement.defaultTextColor;
      textElement.fontFamily = textFont;
    }
    blockElems.blockProperties[textRowIndex].backgroundColor = backgroundColor;

    normalizeSelectionForCurrentPost();
    formHandler.updateForm();
    redraw();
    return true;
  };

  const getCurrentBlockRows = () => {
    return getCurrentSubPanel().blockElements.rows[currentlySelectedRowIndex];
  };

  const getCurrentBlockElem = () => {
    return getCurrentBlockRows()[currentlySelectedBlockIndex];
  };

const enterGroupElement = (
    rowIndex = currentlySelectedRowIndex,
    blockIndex = currentlySelectedBlockIndex
  ) => {
    const blockElements = getActiveBlockElements();
    const row = blockElements.rows[rowIndex];
    if (!Array.isArray(row)) {
      return false;
    }

    const groupElement = row[blockIndex];
    if (groupElement instanceof TableElement) {
      currentlyEditingGroupPath.push({ rowIndex, blockIndex, cellRow: 0, cellCol: 0 });
    } else if (groupElement instanceof GroupedBlockElement) {
      currentlyEditingGroupPath.push({ rowIndex, blockIndex });
    } else {
      return false;
    }

    currentlySelectedRowIndex = 0;
    currentlySelectedBlockIndex = 0;
    normalizeSelectionForCurrentPost();
    formHandler.updateForm();
    redraw();
    return true;
  };

const exitGroupElement = () => {
    if (!currentlyEditingGroupPath.length) {
      return false;
    }

    const previousGroup = currentlyEditingGroupPath.pop();
    currentlySelectedRowIndex = previousGroup.rowIndex;
    currentlySelectedBlockIndex = previousGroup.blockIndex;
    normalizeSelectionForCurrentPost();
    formHandler.updateForm();
    redraw();
    return true;
  };

  // Table edits apply to the cell being edited, or to a selected table from outside it.
  const getTableEditTarget = () => {
    const active = getActiveTableContext();
    if (active) return { ...active, inside: true };
    const selected = getActiveBlockElements()?.rows?.[currentlySelectedRowIndex]?.[currentlySelectedBlockIndex];
    return selected instanceof TableElement
      ? { table: selected, cell: null, cellRow: selected.rowCount - 1, cellCol: selected.columnCount - 1, inside: false }
      : null;
  };

  const setActiveTableCell = (cellRow, cellCol) => {
    // Validate first: walking the path rebuilds its segment objects.
    if (!getActiveTableContext()) return false;
    const segment = currentlyEditingGroupPath[currentlyEditingGroupPath.length - 1];
    segment.cellRow = cellRow;
    segment.cellCol = cellCol;
    currentlySelectedRowIndex = 0;
    currentlySelectedBlockIndex = 0;
    return true;
  };

  const refreshAfterTableEdit = () => {
    normalizeSelectionForCurrentPost();
    formHandler.updateForm();
    redraw();
    return true;
  };

  const selectTableCell = (cellRow, cellCol) => {
    const context = getActiveTableContext();
    if (!context || !context.table.getCell(cellRow, cellCol)) return false;
    setActiveTableCell(cellRow, cellCol);
    return refreshAfterTableEdit();
  };

  const editTableStructure = (action) => {
    const target = getTableEditTarget();
    if (!target) return false;
    const { table, inside } = target;
    let { cellRow, cellCol } = target;
    switch (action) {
      case "rowAbove": cellRow = table.insertRow(inside ? cellRow : 0); break;
      case "rowBelow": cellRow = table.insertRow(cellRow + 1); break;
      case "columnLeft": cellCol = table.insertColumn(inside ? cellCol : 0); break;
      case "columnRight": cellCol = table.insertColumn(cellCol + 1); break;
      case "deleteRow":
        if (!table.removeRow(cellRow)) return false;
        cellRow = Math.min(cellRow, table.rowCount - 1);
        break;
      case "deleteColumn":
        if (!table.removeColumn(cellCol)) return false;
        cellCol = Math.min(cellCol, table.columnCount - 1);
        break;
      default: return false;
    }
    if (inside) setActiveTableCell(cellRow, cellCol);
    return refreshAfterTableEdit();
  };

  const TABLE_CELL_SETTINGS = ["justify", "verticalAlign", "rightDivider", "bottomDivider", "backgroundColor", "blank"];
  const setTableCellProperty = (key, value) => {
    const context = getActiveTableContext();
    if (!context || !TABLE_CELL_SETTINGS.includes(key)) return false;
    context.cell[key] = TableElement.normalizeCell({ ...context.cell, [key]: value })[key];
    return refreshAfterTableEdit();
  };

const groupSelectedBlockElements = (selectedBlocks = []) => {
    const blockElements = getActiveBlockElements();
    if (
      !blockElements ||
      !Array.isArray(blockElements.rows) ||
      !Array.isArray(selectedBlocks) ||
      selectedBlocks.length < 2
    ) {
      return false;
    }

    const validSelections = selectedBlocks
      .map((selection) => ({
        rowIndex: Number(selection.rowIndex),
        blockIndex: Number(selection.blockIndex),
      }))
      .filter(({ rowIndex, blockIndex }) => {
        const row = blockElements.rows[rowIndex];
        return (
          Number.isInteger(rowIndex) &&
          Number.isInteger(blockIndex) &&
          Array.isArray(row) &&
          blockIndex >= 0 &&
          blockIndex < row.length
        );
      })
      .sort((a, b) =>
        a.rowIndex === b.rowIndex
          ? a.blockIndex - b.blockIndex
          : a.rowIndex - b.rowIndex
      );

    const uniqueSelections = [];
    const seenSelectionKeys = new Set();
    for (const selection of validSelections) {
      const key = `${selection.rowIndex}:${selection.blockIndex}`;
      if (!seenSelectionKeys.has(key)) {
        seenSelectionKeys.add(key);
        uniqueSelections.push(selection);
      }
    }

    if (uniqueSelections.length < 2) {
      return false;
    }

    const firstSelection = uniqueSelections[0];
    const sourceRows = new Map();
    for (const selection of uniqueSelections) {
      if (!sourceRows.has(selection.rowIndex)) {
        sourceRows.set(selection.rowIndex, []);
      }
      sourceRows.get(selection.rowIndex).push(selection.blockIndex);
    }

    const groupedRows = [];
    const groupedBlockProperties = [];
    for (const [rowIndex, blockIndexes] of sourceRows.entries()) {
      const sourceRow = blockElements.rows[rowIndex];
      const groupedRow = blockIndexes.map((blockIndex) => sourceRow[blockIndex]);
      groupedRows.push(groupedRow);
      groupedBlockProperties.push(
        blockElements.cloneBlockProperties(
          blockElements.blockProperties[rowIndex]
        )
      );
    }

    const parentInsertProperties = blockElements.cloneBlockProperties(
      blockElements.blockProperties[firstSelection.rowIndex]
    );

    const rowIndexesDescending = Array.from(sourceRows.keys()).sort(
      (a, b) => b - a
    );
    let firstRowWasRemoved = false;
    let insertBlockIndex = firstSelection.blockIndex;

    for (const rowIndex of rowIndexesDescending) {
      const sourceRow = blockElements.rows[rowIndex];
      const blockIndexesDescending = sourceRows
        .get(rowIndex)
        .slice()
        .sort((a, b) => b - a);

      for (const blockIndex of blockIndexesDescending) {
        sourceRow.splice(blockIndex, 1);
      }

      if (rowIndex === firstSelection.rowIndex) {
        insertBlockIndex = firstSelection.blockIndex;
      }

      if (sourceRow.length === 0) {
        blockElements.rows.splice(rowIndex, 1);
        blockElements.blockProperties.splice(rowIndex, 1);
        if (rowIndex === firstSelection.rowIndex) {
          firstRowWasRemoved = true;
        }
      }
    }

    const groupedBlock = new GroupedBlockElement({
      blockElements: new Control({
        rows: groupedRows,
        blockProperties: groupedBlockProperties,
      }),
    });

    if (firstRowWasRemoved || !blockElements.rows[firstSelection.rowIndex]) {
      const insertRowIndex = clamp(
        firstSelection.rowIndex,
        0,
        blockElements.rows.length
      );
      blockElements.rows.splice(insertRowIndex, 0, [groupedBlock]);
      blockElements.blockProperties.splice(
        insertRowIndex,
        0,
        parentInsertProperties
      );
      currentlySelectedRowIndex = insertRowIndex;
      currentlySelectedBlockIndex = 0;
    } else {
      const targetRow = blockElements.rows[firstSelection.rowIndex];
      targetRow.splice(
        clamp(insertBlockIndex, 0, targetRow.length),
        0,
        groupedBlock
      );
      currentlySelectedRowIndex = firstSelection.rowIndex;
      currentlySelectedBlockIndex = clamp(
        insertBlockIndex,
        0,
        targetRow.length - 1
      );
    }

    formHandler.updateForm();
    redraw();
    return true;
  };

const ungroupSelectedBlockElement = () => {
    const blockElements = getActiveBlockElements();
    const row = blockElements.rows[currentlySelectedRowIndex];
    if (!Array.isArray(row)) {
      return false;
    }

    const groupElement = row[currentlySelectedBlockIndex];
    if (!(groupElement instanceof GroupedBlockElement)) {
      return false;
    }

    const nestedControl = groupElement.blockElements;
    const nestedRows = Array.isArray(nestedControl?.rows)
      ? nestedControl.rows
      : [];
    if (!nestedRows.length) {
      row.splice(currentlySelectedBlockIndex, 1);
      formHandler.updateForm();
      redraw();
      return true;
    }

    const parentRowProperties = blockElements.cloneBlockProperties(
      blockElements.blockProperties[currentlySelectedRowIndex]
    );
    const beforeGroup = row.slice(0, currentlySelectedBlockIndex);
    const afterGroup = row.slice(currentlySelectedBlockIndex + 1);
    const replacementRows = nestedRows.map((nestedRow, index) => {
      const sourceRow = Array.isArray(nestedRow) ? nestedRow : [];
      if (nestedRows.length === 1) {
        return beforeGroup.concat(sourceRow, afterGroup);
      }
      if (index === 0) {
        return beforeGroup.concat(sourceRow);
      }
      if (index === nestedRows.length - 1) {
        return sourceRow.concat(afterGroup);
      }
      return sourceRow;
    });
    const replacementBlockProperties = replacementRows.map((_, index) =>
      nestedControl && typeof nestedControl.cloneBlockProperties === "function"
        ? nestedControl.cloneBlockProperties(
          nestedControl.blockProperties[index] || parentRowProperties
        )
        : blockElements.cloneBlockProperties(parentRowProperties)
    );

    blockElements.rows.splice(
      currentlySelectedRowIndex,
      1,
      ...replacementRows
    );
    blockElements.blockProperties.splice(
      currentlySelectedRowIndex,
      1,
      ...replacementBlockProperties
    );

    currentlySelectedBlockIndex = clamp(
      beforeGroup.length,
      0,
      Math.max(0, replacementRows[0].length - 1)
    );
    formHandler.updateForm();
    redraw();
    return true;
  };

  const clamp = (number, min, max) => Math.max(min, Math.min(number, max));

  const isPanelConfiguredHidden = (panelIndex) =>
    !!(
      post &&
      Array.isArray(post.panels) &&
      post.panels[panelIndex] &&
      post.panels[panelIndex].hiddenFromPost === true
    );

  const isPanelHiddenForLiveRender = (panelIndex) => {
    if (!post || !Array.isArray(post.panels) || !post.panels[panelIndex]) {
      return false;
    }

    const panel = post.panels[panelIndex];
    const topIndex = isStackedPanelBottom(panelIndex) ? getStackedPanelTopIndex(panelIndex) : panelIndex;
    const topPanelHidden =
      topIndex >= 0 && post.panels[topIndex]?.hiddenFromPost === true;

    const hiddenByOwnSetting = panel.hiddenFromPost === true;
    const hiddenByStackTop = isStackedPanelBottom(panelIndex) && topPanelHidden;

    return (hiddenByOwnSetting || hiddenByStackTop) &&
      panelIndex !== currentlySelectedPanelIndex;
  };

  const isPanelHiddenForExport = (panelIndex) => {
    if (!post || !Array.isArray(post.panels) || !post.panels[panelIndex]) {
      return false;
    }

    const topIndex = isStackedPanelBottom(panelIndex) ? getStackedPanelTopIndex(panelIndex) : panelIndex;

    return (
      post.panels[panelIndex].hiddenFromPost === true ||
      (topIndex >= 0 && post.panels[topIndex]?.hiddenFromPost === true)
    );
  };

  const getPanelDisplayNumber = (panelIndex) => {
    if (!post || !Array.isArray(post.panels)) {
      return 1;
    }

    let panelNumber = 0;
    const normalizedPanelIndex = clamp(
      Number(panelIndex),
      0,
      Math.max(0, post.panels.length - 1)
    );

    for (let index = 0; index <= normalizedPanelIndex; index++) {
      if (!post.panels[index]?.stackedWithPrevious) {
        panelNumber++;
      }
    }

    return Math.max(1, panelNumber);
  };

  const getPanelDisplayLabel = (panelIndex) => {
    const number = getPanelDisplayNumber(panelIndex);
    const suffix = isStackedPanelBottom(panelIndex)
      ? getAdditionalPanelLetter(panelIndex)
      : "";

    return `${number}${suffix}`;
  };

  const getExportablePanelGroups = ({ includeHidden = false } = {}) => {
    if (!post || !Array.isArray(post.panels)) {
      return [];
    }

    const groups = [];

    for (let panelIndex = 0; panelIndex < post.panels.length; panelIndex++) {
      if (post.panels[panelIndex]?.stackedWithPrevious === true) {
        continue;
      }

      if (!includeHidden && isPanelHiddenForExport(panelIndex)) {
        continue;
      }

      const groupIndices = getStackedPanelGroupIndices(panelIndex);
      const verticalOrder = getStackedPanelVerticalOrder(panelIndex);
      const exportIndices = verticalOrder.filter(
        (index) => includeHidden || !isPanelHiddenForExport(index)
      );

      if (!exportIndices.length) {
        continue;
      }

      groups.push({
        label: String(getPanelDisplayNumber(panelIndex)),
        topIndex: panelIndex,
        bottomIndex: getStackedPanelBottomIndex(panelIndex),
        indices: exportIndices,
        groupIndices,
        verticalOrder,
      });
    }

    return groups;
  };

  const getDownloadPanelSelection = () => {
    if (!Array.isArray(fileInfo.selectedPanelIndices)) {
      fileInfo.selectedPanelIndices = [];
    }

    const validTopPanelIndices = new Set(
      getExportablePanelGroups().map((group) => group.topIndex)
    );

    fileInfo.selectedPanelIndices = fileInfo.selectedPanelIndices
      .map((panelIndex) => Number(panelIndex))
      .filter(
        (panelIndex, index, panelIndices) =>
          Number.isInteger(panelIndex) &&
          validTopPanelIndices.has(panelIndex) &&
          panelIndices.indexOf(panelIndex) === index
      );

    return fileInfo.selectedPanelIndices;
  };

  const isPanelEffectivelyHiddenWithOverride = (
    panelIndex,
    overrideIndex = -1,
    overrideHidden = null
  ) => {
    if (!post || !Array.isArray(post.panels) || !post.panels[panelIndex]) {
      return false;
    }

    const getHiddenValue = (index) => {
      if (index === overrideIndex && overrideHidden !== null) {
        return overrideHidden === true;
      }

      return post.panels[index]?.hiddenFromPost === true;
    };

    const topIndex = isStackedPanelBottom(panelIndex) ? getStackedPanelTopIndex(panelIndex) : panelIndex;

    return (
      getHiddenValue(panelIndex) ||
      (isStackedPanelBottom(panelIndex) &&
        topIndex >= 0 &&
        getHiddenValue(topIndex))
    );
  };

  const getNearestVisiblePanelIndex = (
    startIndex,
    overrideIndex = -1,
    overrideHidden = null
  ) => {
    if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
      return -1;
    }

    const normalizedStart = clamp(startIndex, 0, post.panels.length - 1);

    for (let panelIndex = normalizedStart + 1; panelIndex < post.panels.length; panelIndex++) {
      if (!isPanelEffectivelyHiddenWithOverride(panelIndex, overrideIndex, overrideHidden)) {
        return panelIndex;
      }
    }

    for (let panelIndex = normalizedStart - 1; panelIndex >= 0; panelIndex--) {
      if (!isPanelEffectivelyHiddenWithOverride(panelIndex, overrideIndex, overrideHidden)) {
        return panelIndex;
      }
    }

    return -1;
  };

  const resetSelectionForPanelChange = ({ preserveSubPanel = false } = {}) => {
    if (!preserveSubPanel) {
      currentlySelectedSubPanelIndex = 0;
    } else {
      const subPanelCount =
        post.panels[currentlySelectedPanelIndex]?.sign?.subPanels?.length || 0;

      currentlySelectedSubPanelIndex = clamp(
        currentlySelectedSubPanelIndex,
        0,
        Math.max(0, subPanelCount - 1)
      );
    }

    currentlySelectedRowIndex = 0;
    currentlySelectedBlockIndex = 0;
    currentlySelectedAPLArrowIndex = 0;
  };

  const unhidePanelForSelection = (panelIndex) => {
    if (!post || !Array.isArray(post.panels) || !post.panels[panelIndex]) {
      return false;
    }

    let changed = false;
    const panel = post.panels[panelIndex];

    if (panel.hiddenFromPost === true) {
      panel.hiddenFromPost = false;
      changed = true;
    }

    if (isStackedPanelBottom(panelIndex)) {
      const topIndex = getStackedPanelTopIndex(panelIndex);

      if (topIndex >= 0 && post.panels[topIndex]?.hiddenFromPost === true) {
        post.panels[topIndex].hiddenFromPost = false;
        changed = true;
      }
    }

    return changed;
  };
  const normalizePostThickness = (value) => {
    const parsed =
      typeof value === "string" ? parseFloat(value) : Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, parsed);
    }
    return typeof Post.prototype.defaultThickness === "number"
      ? Post.prototype.defaultThickness
      : 1;
  };

  const SPECIAL_COLOR_VALUES = new Set([
    "",
    "Inherit",
    "Match BG",
    "Default",
    "Panel Color",
    "Transparent",
  ]);

  const getColorClassToken = (value, fallback = "green") =>
    String(value || fallback).trim().toLowerCase();

  const getResolvedCssColorValue = (value) => {
    const rawValue = String(value || "").trim();
    if (!rawValue || SPECIAL_COLOR_VALUES.has(rawValue)) {
      return "";
    }

    if (typeof lib !== "undefined" && lib.colors && lib.colors[rawValue]) {
      return lib.colors[rawValue];
    }

    return rawValue;
  };

  const isPresetColorName = (value) =>
    !!(typeof lib !== "undefined" && lib.colors && lib.colors[String(value || "").trim()]);

  const isCssColorValue = (value) => {
    const resolvedValue = getResolvedCssColorValue(value);
    if (!resolvedValue) {
      return false;
    }

    if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
      return CSS.supports("color", resolvedValue);
    }

    const probe = document.createElement("span");
    probe.style.color = "";
    probe.style.color = resolvedValue;
    return !!probe.style.color;
  };

  const isCustomCssColorValue = (value) => {
    const rawValue = String(value || "").trim();
    return !!rawValue && !SPECIAL_COLOR_VALUES.has(rawValue) && !isPresetColorName(rawValue) && isCssColorValue(rawValue);
  };

  const resolveCssColorToRgb = (value) => {
    const resolvedValue = getResolvedCssColorValue(value);
    if (!resolvedValue) {
      return null;
    }

    const probe = document.createElement("span");
    probe.style.position = "absolute";
    probe.style.left = "-9999px";
    probe.style.color = resolvedValue;
    document.body.appendChild(probe);
    const computedColor = window.getComputedStyle(probe).color;
    probe.remove();

    const match = computedColor.match(/rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)/i);
    if (!match) {
      return null;
    }

    return {
      r: Math.max(0, Math.min(255, Math.round(Number(match[1])))),
      g: Math.max(0, Math.min(255, Math.round(Number(match[2])))),
      b: Math.max(0, Math.min(255, Math.round(Number(match[3])))),
      a: Math.max(0, Math.min(1, Number(match[4] ?? 1))),
    };
  };

  const rgbToCssString = (rgb = {}) => {
    if (!rgb) {
      return "";
    }

    const { r, g, b, a = 1 } = rgb;
    const red = Math.max(0, Math.min(255, Math.round(Number(r) || 0)));
    const green = Math.max(0, Math.min(255, Math.round(Number(g) || 0)));
    const blue = Math.max(0, Math.min(255, Math.round(Number(b) || 0)));
    const alpha = Math.max(0, Math.min(1, Number(a)));

    return alpha < 1
      ? `rgba(${red}, ${green}, ${blue}, ${Number(alpha.toFixed(3))})`
      : `rgb(${red}, ${green}, ${blue})`;
  };

  const shadeRgb = (rgb, amount = 0) => {
    if (!rgb) {
      return null;
    }

    const mix = amount >= 0 ? 255 : 0;
    const weight = Math.min(1, Math.abs(amount));
    return {
      r: rgb.r + (mix - rgb.r) * weight,
      g: rgb.g + (mix - rgb.g) * weight,
      b: rgb.b + (mix - rgb.b) * weight,
      a: rgb.a,
    };
  };

  const getReadableTextColorForCssColor = (value) => {
    const rgb = resolveCssColorToRgb(value);
    if (!rgb) {
      return "var(--white)";
    }

    const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) * (rgb.a || 1);
    return luminance > 155 ? "var(--black)" : "var(--white)";
  };

  const getExitOnlyContrastColor = (value) => {
    const rgb = resolveCssColorToRgb(value);
    if (!rgb) return getReadableTextColorForCssColor(value);
    const linear = (channel) => {
      const fraction = channel / 255;
      return fraction <= 0.04045 ? fraction / 12.92 : ((fraction + 0.055) / 1.055) ** 2.4;
    };
    const luminance = 0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b);
    return luminance > 0.179 ? "var(--black)" : "var(--white)";
  };

  const exitOnlyArrowMasks = new Map();
  const embeddedExitOnlyArrowMasks = new Map();
  const exitOnlyArrowRatios = new Map();
  const getEmbeddedExitOnlyArrowMask = (src) => {
    if (!exitOnlyArrowMasks.has(src)) {
      exitOnlyArrowMasks.set(src, exportResourceDataURL(src)
        .then((url) => `url("${url}")`)
        .then((mask) => {
          if (mask) embeddedExitOnlyArrowMasks.set(src, mask);
          return mask;
        })
        .catch(() => { exitOnlyArrowMasks.delete(src); return null; }));
    }
    return exitOnlyArrowMasks.get(src);
  };

  const applyCustomPanelColorVars = (panelElmt, colorValue) => {
    if (!panelElmt || !isCustomCssColorValue(colorValue)) {
      return false;
    }

    const resolvedColor = getResolvedCssColorValue(colorValue);
    const textColor = getReadableTextColorForCssColor(resolvedColor);
    panelElmt.classList.add("customPanelColor");
    panelElmt.style.setProperty("--panelCustomBg", resolvedColor);
    panelElmt.style.setProperty("--panelCustomFg", textColor);
    panelElmt.style.setProperty(
      "--panelCustomArrowFilter",
      textColor === "var(--black)" ? "invert(100%)" : "none"
    );
    return true;
  };

  const applyCustomExitTabColorVars = (exitTabElmt, exitTabHolderElmt, exitTabContainerElmt, colorValue) => {
    if (!exitTabElmt || !isCustomCssColorValue(colorValue)) {
      return false;
    }

    const resolvedColor = getResolvedCssColorValue(colorValue);
    const textColor = getReadableTextColorForCssColor(resolvedColor);
    exitTabElmt.classList.add("customExitTabColor");
    exitTabElmt.style.setProperty("--exitTabCustomBg", resolvedColor);
    exitTabElmt.style.setProperty("--exitTabCustomFg", textColor);

    if (exitTabHolderElmt) {
      exitTabHolderElmt.classList.add("customExitTabColor");
      exitTabHolderElmt.style.setProperty("--exitTabCustomBg", resolvedColor);
      exitTabHolderElmt.style.setProperty("--exitTabCustomFg", textColor);
    }

    if (exitTabContainerElmt) {
      exitTabContainerElmt.classList.add("customExitTabColor");
      exitTabContainerElmt.style.setProperty("--exitTabCustomBg", resolvedColor);
      exitTabContainerElmt.style.setProperty("--exitTabCustomFg", textColor);
    }

    return true;
  };

  const applyCustomPostColorVars = (postContainerElmt, colorValue) => {
    if (!postContainerElmt || !isCustomCssColorValue(colorValue)) {
      [
        "--post-color-mid",
        "--post-color-light",
        "--post-color-dark",
        "--postGradient",
      ].forEach((propertyName) => postContainerElmt?.style.removeProperty(propertyName));
      return false;
    }

    const rgb = resolveCssColorToRgb(colorValue);
    const resolvedColor = getResolvedCssColorValue(colorValue);
    const lightColor = rgbToCssString(shadeRgb(rgb, 0.28)) || resolvedColor;
    const darkColor = rgbToCssString(shadeRgb(rgb, -0.38)) || resolvedColor;

    postContainerElmt.style.setProperty("--post-color-mid", resolvedColor);
    postContainerElmt.style.setProperty("--post-color-light", lightColor);
    postContainerElmt.style.setProperty("--post-color-dark", darkColor);
    postContainerElmt.style.setProperty(
      "--postGradient",
      `linear-gradient(90deg, ${resolvedColor} 0%, ${lightColor} 40%, ${darkColor} 100%)`
    );
    return true;
  };

  const FHWA_BASELINE_OFFSET_VAR = "var(--fhwaBaselineShift)";
    const HIGHWAY_GOTHIC_TEXT_RENDER_SCALE = 1.5;
    const isHighwayGothicTextFont = (fontFamily) =>
      /^Series\s/i.test(String(fontFamily || "")) ||
      String(fontFamily || "") === "Highway Gothic" ||
      String(fontFamily || "") === "Highway Gothic Wide";

    const getRenderedHighwayGothicTextSize = (fontSize, usesHighwayGothic) => {
      const parsedSize = parseFloat(fontSize);
      const safeSize = Number.isFinite(parsedSize) ? parsedSize : 0;

      return usesHighwayGothic
        ? safeSize * HIGHWAY_GOTHIC_TEXT_RENDER_SCALE
        : safeSize;
    };

    const scaleRenderedHighwayGothicTextElement = (element) => {
      if (!element || element.dataset.highwayGothicTextScaled === "true") {
        return;
      }

      element.dataset.highwayGothicTextScaled = "true";

      requestAnimationFrame(() => {
        const computedFontSize = parseFloat(
          window.getComputedStyle(element).fontSize
        );

        if (Number.isFinite(computedFontSize) && computedFontSize > 0) {
          element.style.fontSize =
            computedFontSize * HIGHWAY_GOTHIC_TEXT_RENDER_SCALE + "px";
        }
      });
    };
    
    const HISTORY_LIMIT = 100;
    const HISTORY_PERSIST_DELAY_MS = 120;
    let undoStack = [];
    let redoStack = [];
    let isApplyingHistory = false;
    let pendingBeforeSnapshot = null;
    let currentHistorySnapshot = null;
    let pendingHistoryRestoreSnapshot = null;
    let historyRestoreFrame = null;
    let historyRedrawFrame = null;
    let historyFormFrame = null;
    let pendingPersistSnapshot = null;
    let historyPersistTimer = null;
    let clearedWorkspaceSignature = null;

    const singlePanelWorkspaceSignature = () =>
      post?.panels?.length === 1
        ? JSON.stringify(post, (key, value) => key === "layoutId" ? undefined : value)
        : null;

    const isClearedWorkspace = () => clearedWorkspaceSignature !== null &&
      clearedWorkspaceSignature === singlePanelWorkspaceSignature();

    const getSelectionSnapshot = () => ({
      currentlySelectedPanelIndex,
      currentlySelectedSubPanelIndex,
      currentlySelectedExitTabIndex,
      currentlySelectedNestedExitTabIndex,
      currentlySelectedRowIndex,
      currentlySelectedBlockIndex,
      currentlySelectedAPLArrowIndex,
      currentlyEditingGroupPath: currentlyEditingGroupPath.map(segment => ({ ...segment })),
      fileInfo: { ...fileInfo },
    });

    const applySelectionSnapshot = (selection = {}) => {
      currentlyEditingGroupPath = Array.isArray(selection.currentlyEditingGroupPath) ? selection.currentlyEditingGroupPath.map(segment => ({ ...segment })) : [];
      groupEditingContextKey = String(selection.currentlySelectedPanelIndex ?? currentlySelectedPanelIndex) + ":" + String(selection.currentlySelectedSubPanelIndex ?? currentlySelectedSubPanelIndex);
      currentlySelectedPanelIndex =
        typeof selection.currentlySelectedPanelIndex === "number"
          ? selection.currentlySelectedPanelIndex
          : currentlySelectedPanelIndex;
      currentlySelectedSubPanelIndex =
        typeof selection.currentlySelectedSubPanelIndex === "number"
          ? selection.currentlySelectedSubPanelIndex
          : currentlySelectedSubPanelIndex;
      currentlySelectedExitTabIndex =
        typeof selection.currentlySelectedExitTabIndex === "number"
          ? selection.currentlySelectedExitTabIndex
          : currentlySelectedExitTabIndex;
      currentlySelectedNestedExitTabIndex =
        typeof selection.currentlySelectedNestedExitTabIndex === "number"
          ? selection.currentlySelectedNestedExitTabIndex
          : currentlySelectedNestedExitTabIndex;
      currentlySelectedRowIndex =
        typeof selection.currentlySelectedRowIndex === "number"
          ? selection.currentlySelectedRowIndex
          : currentlySelectedRowIndex;
      currentlySelectedBlockIndex =
        typeof selection.currentlySelectedBlockIndex === "number"
          ? selection.currentlySelectedBlockIndex
          : currentlySelectedBlockIndex;
      currentlySelectedAPLArrowIndex =
        typeof selection.currentlySelectedAPLArrowIndex === "number"
          ? selection.currentlySelectedAPLArrowIndex
          : currentlySelectedAPLArrowIndex;

      if (selection.fileInfo && typeof selection.fileInfo === "object") {
        fileInfo = {
          fileType:
            typeof selection.fileInfo.fileType === "string"
              ? selection.fileInfo.fileType
              : fileInfo.fileType,
          panel:
            typeof selection.fileInfo.panel === "number"
              ? selection.fileInfo.panel
              : fileInfo.panel,
          selectedPanelIndices: Array.isArray(selection.fileInfo.selectedPanelIndices)
            ? selection.fileInfo.selectedPanelIndices
                .map((panelIndex) => Number(panelIndex))
                .filter((panelIndex) => Number.isInteger(panelIndex) && panelIndex >= 0)
            : Array.isArray(fileInfo.selectedPanelIndices)
              ? fileInfo.selectedPanelIndices
              : [],
        };
      }
    };
    
    const normalizeSelectionForCurrentPost = () => {
      if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
        currentlySelectedPanelIndex = -1;
        currentlySelectedSubPanelIndex = 0;
        currentlySelectedExitTabIndex = 0;
        currentlySelectedNestedExitTabIndex = -1;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;
        return;
      }

      currentlySelectedPanelIndex = clamp(
        currentlySelectedPanelIndex,
        0,
        post.panels.length - 1
      );

      const panel = post.panels[currentlySelectedPanelIndex];

      if (panel?.warningDiamond && panel.sign?.subPanels?.length) {
        currentlySelectedSubPanelIndex = 0;
      } else if (panel?.sign?.subPanels?.length) {
        currentlySelectedSubPanelIndex = clamp(
          currentlySelectedSubPanelIndex,
          GLOBAL_TOP_SUBPANEL_INDEX,
          panel.sign.subPanels.length - 1
        );
        if (currentlySelectedSubPanelIndex < 0) {
          const key = getGlobalBlockKey(getGlobalBlockPositionFromIndex(currentlySelectedSubPanelIndex));
          const control = panel.sign[key] || (key === "globalBottomBlockElements" ? panel.sign.blockElements : null);
          if (!control?.rows?.some(row => Array.isArray(row) && row.length)) {
            currentlySelectedSubPanelIndex = 0;
          }
        }
      } else {
        currentlySelectedSubPanelIndex = GLOBAL_BOTTOM_SUBPANEL_INDEX;
      }

      if (panel?.exitTabs?.length) {
        currentlySelectedExitTabIndex = clamp(
          currentlySelectedExitTabIndex,
          0,
          panel.exitTabs.length - 1
        );

        const exitTab = panel.exitTabs[currentlySelectedExitTabIndex];
        const nestedCount = Array.isArray(exitTab?.nestedExitTabs)
          ? exitTab.nestedExitTabs.length
          : 0;

        if (nestedCount > 0) {
          currentlySelectedNestedExitTabIndex = clamp(
            currentlySelectedNestedExitTabIndex,
            -1,
            nestedCount - 1
          );
        } else {
          currentlySelectedNestedExitTabIndex = -1;
        }
      } else {
        currentlySelectedExitTabIndex = 0;
        currentlySelectedNestedExitTabIndex = -1;
      }

      const workingSubPanel =
        currentlySelectedSubPanelIndex < 0
          ? getCurrentSubPanel()
          : getCurrentSubPanel();

      const rows = workingSubPanel?.blockElements?.rows;

      if (Array.isArray(rows) && rows.length > 0) {
        currentlySelectedRowIndex = clamp(
          currentlySelectedRowIndex,
          0,
          rows.length - 1
        );

        const row = rows[currentlySelectedRowIndex];
        if (Array.isArray(row) && row.length > 0) {
          currentlySelectedBlockIndex = clamp(
            currentlySelectedBlockIndex,
            0,
            row.length - 1
          );
        } else {
          currentlySelectedBlockIndex = 0;
        }
      } else {
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
      }

      const aplArrows =
        panel.sign.arrowMode === "apl" ? panel.sign.aplArrows || [] : [];
      if (Array.isArray(aplArrows) && aplArrows.length > 0) {
        currentlySelectedAPLArrowIndex = clamp(
          currentlySelectedAPLArrowIndex,
          0,
          aplArrows.length - 1
        );
      } else {
        currentlySelectedAPLArrowIndex = 0;
      }

      if (typeof fileInfo?.panel === "number") {
        if (fileInfo.panel >= post.panels.length) {
          fileInfo.panel = post.panels.length - 1;
        }
        if (fileInfo.panel < -1) {
          fileInfo.panel = -1;
        }
      }

      getDownloadPanelSelection();
    };


    const normalizeSubpanelDividerSettings = (sign) => {
      if (!sign || !Array.isArray(sign.subPanels)) {
        return [];
      }

      const dividerCount = Math.max(0, sign.subPanels.length - 1);

      if (!Array.isArray(sign.disabledSubpanelDividers)) {
        sign.disabledSubpanelDividers = [];
      }

      const normalized = [];

      for (let index = 0; index < dividerCount; index++) {
        normalized[index] = sign.disabledSubpanelDividers[index] === true;
      }

      sign.disabledSubpanelDividers = normalized;
      return sign.disabledSubpanelDividers;
    };

    const isSubpanelDividerVisibleForSign = (sign, dividerIndex) => {
      if (!sign || !Array.isArray(sign.subPanels)) {
        return false;
      }

      const normalizedIndex = Number(dividerIndex);

      if (
        !Number.isFinite(normalizedIndex) ||
        normalizedIndex < 0 ||
        normalizedIndex >= Math.max(0, sign.subPanels.length - 1)
      ) {
        return false;
      }

      const disabledDividers = normalizeSubpanelDividerSettings(sign);
      return disabledDividers[normalizedIndex] !== true;
    };

    const formatSubpanelNumberList = (numbers) => {
      const labels = Array.isArray(numbers) ? numbers.map(String) : [];

      if (labels.length === 0) {
        return "";
      }

      if (labels.length === 1) {
        return labels[0];
      }

      if (labels.length === 2) {
        return `${labels[0]} and ${labels[1]}`;
      }

      return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
    };

    const getAPLSubpanelGroupsForSign = (sign) => {
      if (!sign || !Array.isArray(sign.subPanels) || sign.subPanels.length === 0) {
        return [];
      }

      normalizeSubpanelDividerSettings(sign);

      return sign.subPanels.map((subPanel, index) => ({
        start: index,
        end: index,
        indices: [index],
        groupIndex: index,
        label: `Subpanel ${index + 1}`,
      }));
    };

    const getAPLGroupForSubPanelIndex = (sign, subPanelIndex) => {
      const groups = getAPLSubpanelGroupsForSign(sign);
      const normalizedIndex = Number(subPanelIndex);

      return (
        groups.find((group) => group.indices.includes(normalizedIndex)) ||
        groups[0] ||
        null
      );
    };

    const getAPLGroupStartForSubPanelIndex = (sign, subPanelIndex) => {
      const group = getAPLGroupForSubPanelIndex(sign, subPanelIndex);
      return group ? group.start : 0;
    };

    const getVisibleAPLDividerIndicesForSign = (sign) =>
      getAPLSubpanelGroupsForSign(sign)
        .slice(0, -1)
        .map((group) => group.end)
        .filter((dividerIndex) => isSubpanelDividerVisibleForSign(sign, dividerIndex));

    const signHasVisibleSubpanelDivider = (sign) =>
      getVisibleAPLDividerIndicesForSign(sign).length > 0;

    const canUseAplEdgeExitTab = (panel = getCurrentPanel()) =>
      !!(panel && panel.sign && signHasVisibleSubpanelDivider(panel.sign));

    const normalizeExitTabAplEdgeAvailabilityForPanel = (panel) => {
      if (!panel || !Array.isArray(panel.exitTabs)) {
        return false;
      }

      const hasVisibleDivider = canUseAplEdgeExitTab(panel);
      let changed = false;

      if (hasVisibleDivider) {
        return false;
      }

      const normalizeTab = (tab) => {
        if (!tab || typeof tab !== "object") {
          return;
        }

        if (isAplEdgeExitTabWidth(tab.width)) {
          tab.width = "Edge";
          changed = true;
        }
      };

      panel.exitTabs.forEach((tab) => {
        normalizeTab(tab);

        if (Array.isArray(tab?.nestedExitTabs)) {
          tab.nestedExitTabs.forEach(normalizeTab);
        }
      });

      return changed;
    };

    const getAplEdgeDividerForExitTab = (sign, position = "Right") => {
      const visibleDividers = getVisibleAPLDividerIndicesForSign(sign);

      if (!visibleDividers.length) {
        return null;
      }

      const normalizedPosition = String(position || "Right").toLowerCase();
      return normalizedPosition === "left"
        ? visibleDividers[0]
        : visibleDividers[visibleDividers.length - 1];
    };

    const getNearestVisibleAPLDividerIndex = (sign, dividerIndex) => {
      const visibleDividers = getVisibleAPLDividerIndicesForSign(sign);

      if (!visibleDividers.length) {
        return null;
      }

      const normalizedIndex = Number(dividerIndex);

      if (
        Number.isFinite(normalizedIndex) &&
        visibleDividers.includes(normalizedIndex)
      ) {
        return normalizedIndex;
      }

      return visibleDividers[0];
    };

    const normalizeAPLArrowsForSubpanelDividerGroups = (sign) => {
      if (!sign || !Array.isArray(sign.aplArrows)) {
        return;
      }

      normalizeSubpanelDividerSettings(sign);

      for (const arrow of sign.aplArrows) {
        if (!arrow) {
          continue;
        }

        if (arrow.placement === "divider") {
          arrow.dividerAfterSubPanelIndex = clamp(
            Number.isFinite(Number(arrow.dividerAfterSubPanelIndex))
              ? Number(arrow.dividerAfterSubPanelIndex)
              : 0,
            0,
            Math.max(0, sign.subPanels.length - 2)
          );
          delete arrow.subPanelIndex;
          continue;
        }

        arrow.placement = "subpanel";
        arrow.subPanelIndex = clamp(
          typeof arrow.subPanelIndex === "number" ? arrow.subPanelIndex : 0,
          0,
          Math.max(0, sign.subPanels.length - 1)
        );
        delete arrow.dividerAfterSubPanelIndex;
      }
    };

    const setSubpanelDividerVisible = function (dividerIndex, visible) {
      return runWithUndo(() => {
        const sign = getCurrentPanel()?.sign;

        if (!sign || !Array.isArray(sign.subPanels)) {
          return;
        }

        const rawIndex = Number(dividerIndex);

        if (!Number.isFinite(rawIndex)) {
          return;
        }

        const normalizedIndex = clamp(
          rawIndex,
          0,
          Math.max(0, sign.subPanels.length - 2)
        );

        const disabledDividers = normalizeSubpanelDividerSettings(sign);
        disabledDividers[normalizedIndex] = visible === false;

        normalizeAPLArrowsForSubpanelDividerGroups(sign);
        normalizeExitTabAplEdgeAvailabilityForPanel(getCurrentPanel());

        formHandler.updateForm();
        redraw();
      });
    };

    const getAPLSubpanelGroupsForCurrentPanel = () => {
      const sign = getCurrentPanel()?.sign;
      return getAPLSubpanelGroupsForSign(sign);
    };

    const isSubpanelDividerVisible = (dividerIndex) => {
      const sign = getCurrentPanel()?.sign;
      return isSubpanelDividerVisibleForSign(sign, dividerIndex);
    };

    const historyReplacer = (key, value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return value;
      }

      const ctorName =
        value.constructor && value.constructor.name
          ? value.constructor.name
          : null;

      if (!ctorName || ctorName === "Object") {
        return value;
      }

      return {
        __undoType: ctorName,
        ...value,
      };
    };

    const historyReviver = (key, value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return value;
      }

      const typeName = value.__undoType;
      if (!typeName) {
        return value;
      }

      delete value.__undoType;

      const ctor =
        typeof window !== "undefined" && typeof window[typeName] === "function"
          ? window[typeName]
          : null;

      if (!ctor) {
        return value;
      }

      return Object.assign(Object.create(ctor.prototype), value);
    };

    const serializeAppState = () => {
      try {
        return JSON.stringify(
          {
            post: activeTemplateEditor ? JSON.parse(activeTemplateEditor.workspaceData) : post,
            selection: activeTemplateEditor ? cloneTemplateValue(activeTemplateEditor.workspaceSelection) : getSelectionSnapshot(),
            templateEditor: createTemplateEditorSessionState(),
            clearedWorkspace: !activeTemplateEditor && isClearedWorkspace(),
          },
          historyReplacer
        );
      } catch (error) {
        console.error("Failed to serialize undo state", error);
        return null;
      }
    };
    
    const persistAppStateSnapshot = (snapshot) => {
      if (typeof snapshot !== "string" || !snapshot) {
        return;
      }
      window.SignMakerFonts?.remember(document.getElementById("panelContainer"));

      try {
        window.localStorage.setItem(APP_STORAGE_KEY, snapshot);
        window.localStorage.setItem(`${APP_STORAGE_KEY}.backend`, "localStorage");
      } catch (localStorageError) {
        console.warn(
          "App state was too large for localStorage; saving it in IndexedDB instead.",
          localStorageError
        );
        try {
          window.localStorage.removeItem(APP_STORAGE_KEY);
          window.localStorage.setItem(`${APP_STORAGE_KEY}.backend`, "indexedDB");
        } catch (markerError) {
          // IndexedDB still stores the actual state if localStorage is unavailable.
        }
      }

      setPersistentValue(APP_STORAGE_KEY, snapshot).catch((idbError) => {
        console.error("Failed to save app state in IndexedDB", idbError);
      });
    };

    const cancelScheduledAppStateSave = () => {
      if (historyPersistTimer !== null) {
        clearTimeout(historyPersistTimer);
        historyPersistTimer = null;
      }
      pendingPersistSnapshot = null;
    };

    const saveAppState = (snapshotOverride = null) => {
      if (isSessionPersisting) return null;
      try {
        const snapshot =
          typeof snapshotOverride === "string"
            ? snapshotOverride
            : pendingHistoryRestoreSnapshot || serializeAppState();

        if (!snapshot) {
          return null;
        }

        currentHistorySnapshot = snapshot;
        cancelScheduledAppStateSave();
        persistAppStateSnapshot(snapshot);
        return snapshot;
      } catch (error) {
        console.error("Failed to save app state", error);
        return null;
      }
    };

    const scheduleAppStateSave = (snapshotOverride = null) => {
      const snapshot =
        typeof snapshotOverride === "string"
          ? snapshotOverride
          : pendingHistoryRestoreSnapshot || serializeAppState();

      if (!snapshot) {
        return null;
      }

      currentHistorySnapshot = snapshot;
      pendingPersistSnapshot = snapshot;

      if (historyPersistTimer !== null) {
        clearTimeout(historyPersistTimer);
      }

      historyPersistTimer = setTimeout(() => {
        historyPersistTimer = null;
        const snapshotToPersist = pendingPersistSnapshot;
        pendingPersistSnapshot = null;
        persistAppStateSnapshot(snapshotToPersist);
      }, HISTORY_PERSIST_DELAY_MS);

      return snapshot;
    };

    const flushScheduledAppStateSave = (snapshotOverride = null) => {
      const snapshot =
        typeof snapshotOverride === "string"
          ? snapshotOverride
          : pendingPersistSnapshot ||
            pendingHistoryRestoreSnapshot ||
            currentHistorySnapshot ||
            serializeAppState();

      if (historyPersistTimer !== null) {
        clearTimeout(historyPersistTimer);
        historyPersistTimer = null;
      }
      pendingPersistSnapshot = null;

      if (!snapshot) {
        return;
      }

      currentHistorySnapshot = snapshot;
      persistAppStateSnapshot(snapshot);
    };
    
    const normalizeRestoreOnRefreshMode = (value) => {
      const normalized = String(value || "").toLowerCase();
      if (normalized === "always" || normalized === "prompt" || normalized === "never") {
        return normalized;
      }
      return "always";
    };

    const getRestoreOnRefreshMode = () => {
      try {
        return normalizeRestoreOnRefreshMode(
          window.localStorage.getItem(RESTORE_ON_REFRESH_STORAGE_KEY)
        );
      } catch (error) {
        console.error("Failed to read restore-on-refresh setting", error);
        return "always";
      }
    };

    const readSavedAppStateSnapshot = async () => {
      try {
        let snapshot = null;

        try {
          snapshot = window.localStorage.getItem(APP_STORAGE_KEY);
        } catch (localStorageError) {
          console.warn("Unable to read saved app state from localStorage", localStorageError);
        }

        if (!snapshot) {
          try {
            snapshot = await getPersistentValue(APP_STORAGE_KEY);
          } catch (idbError) {
            console.warn("Unable to read saved app state from IndexedDB", idbError);
          }
        }

        return snapshot;
      } catch (error) {
        console.error("Failed to read saved app state", error);
        return null;
      }
    };

    const loadSavedAppState = async (savedSnapshot = readSavedAppStateSnapshot()) => {
      try {
        const restoreMode = getRestoreOnRefreshMode();

        if (restoreMode === "never") {
          return false;
        }

        const snapshot = await savedSnapshot;
        if (!snapshot) {
          return false;
        }

        if (restoreMode === "prompt") {
          const shouldRestore = window.confirm(
            "Restore your previous sign from the last refresh?"
          );
          if (!shouldRestore) {
            return false;
          }
        }

        restoreAppState(snapshot, { skipUi: true });
        return true;
      } catch (error) {
        console.error("Failed to load saved app state", error);
        return false;
      }
    };

    const reconstructPostFromSnapshot = (postData) => {
      if (!postData) {
        return null;
      }

      const reconstructControl = (controlData) => {
        const control = new Control();
        const rows = [];
        const blockProperties = [];

        if (Array.isArray(controlData?.rows)) {
          for (const rowData of controlData.rows) {
            const row = [];

            if (Array.isArray(rowData)) {
              for (const elemData of rowData) {
                let elemType = elemData?._elementType || elemData?.__undoType;

                if (!elemType && Control.prototype.blockToClassElems) {
                  if (Array.isArray(elemData?.cells)) {
                    elemType = "TableElement";
                  } else if (elemData?.blockElements && Array.isArray(elemData.blockElements.rows)) {
                    elemType = "GroupedBlockElement";
                  } else if (elemData.icon !== undefined) {
                    elemType = "IconElement";
                  } else if (elemData.arrow !== undefined) {
                    elemType = "ArrowElement";
                  } else if (
                    elemData.logo !== undefined ||
                    elemData.tollLogo !== undefined
                  ) {
                    elemType = "TollLogoElement";
                  } else if (
                    elemData.shieldBase !== undefined ||
                    elemData.type !== undefined
                  ) {
                    elemType = "ShieldElement";
                  } else if (elemData.dividerWidth !== undefined) {
                    elemType = "DividerElement";
                  } else if (
                    elemData.beacon !== undefined ||
                    (elemData.size !== undefined &&
                      elemData.color !== undefined &&
                      !elemData.textContent)
                  ) {
                    elemType = "BeaconElement";
                  } else if (elemData.textContent !== undefined) {
                    if (elemData.glow !== undefined) {
                      elemType = "ElectronicSignElement";
                    } else if (
                      elemData.borderRadius !== undefined &&
                      elemData.horizPadding !== undefined
                    ) {
                      elemType = "AdvisoryMessageElement";
                    } else if (elemData.spacing !== undefined) {
                      elemType = "ControlTextElement";
                    } else {
                      elemType = "ActionMessageElement";
                    }
                  }
                }

                if (
                  elemType &&
                  Control.prototype.blockToClassElems &&
                  Control.prototype.blockToClassElems[elemType]
                ) {
                  const ElemClass = Control.prototype.blockToClassElems[elemType];
                  const elem = new ElemClass(elemType === "GroupedBlockElement" ? { ...elemData, blockElements: new Control() }
                    : elemType === "TableElement" ? { ...elemData, cells: undefined } : elemData);
                  Object.assign(elem, elemData);
                  if (elem instanceof ElectronicSignElement) elem.realisticLED = elemData.realisticLED === true;
                  if (elemType === "GroupedBlockElement") elem.blockElements = reconstructControl(elemData.blockElements);
                  if (elemType === "TableElement") {
                    elem.cells = TableElement.reviveCells((Array.isArray(elemData.cells) ? elemData.cells : []).map(row =>
                      Array.isArray(row) ? row.map(cell => ({ ...cell, blockElements: reconstructControl(cell?.blockElements) })) : row));
                  }
                  if (typeof elem.fontFamily === "string") {
                    elem.fontFamily = normalizeTextFontFamilyName(elem.fontFamily);
                  }
                  if (elemType === "ShieldElement") {
                    for (const key of ["bannerFontFamily", "bannerFontFamily1", "bannerFontFamily2", "roadNameFontFamily"]) {
                      if (typeof elem[key] === "string") elem[key] = normalizeTextFontFamilyName(elem[key]);
                    }
                  }
                  if (elemType === "ArrowElement") {
                    if (elem.arrow === "TYPE_C") {
                      elem.arrow = "DOWN";
                      elem.rotation = ((Number(elem.rotation) || 0) + 180) % 360;
                    } else if (elem.arrow === "DOWN_CA") {
                      elem.arrow = "DOWN_ON";
                    } else if (elem.arrow === "DOWN_IL") {
                      elem.arrow = "DOWN_ALT";
                    }
                  }
                  delete elem._elementType;
                  delete elem.__undoType;
                  row.push(elem);
                }
              }
            }

            rows.push(row);

            const blockIndex = rows.length - 1;
            const blockData = controlData?.blockProperties?.[blockIndex];
            if (blockData) {
              const block = new Block(blockData);
              Object.assign(block, blockData);
              blockProperties.push(block);
            } else {
              blockProperties.push(new Block());
            }
          }
        }

        control.rows = rows;
        control.blockProperties = blockProperties;
        return control;
      };

      const newPost = new Post(
        postData.polePosition || "Right",
        postData.lanesWide || 1,
        postData.color || Post.prototype.colors[0]
      );

      Object.assign(newPost, postData);

      if (typeof postData.panelSpacing === "number") {
        newPost.panelSpacing = postData.panelSpacing;
      }
      if (typeof postData.thickness === "number") {
        newPost.thickness = postData.thickness;
      }
      if (typeof postData.showPost === "boolean") {
        newPost.showPost = postData.showPost;
      }
      if (typeof postData.disableFlash === "boolean") {
        newPost.disableFlash = postData.disableFlash;
      }
      if (typeof postData.secondExitOnly === "boolean") {
        newPost.secondExitOnly = postData.secondExitOnly;
      }
      if (postData.exitTabProfiles && typeof postData.exitTabProfiles === "object") {
        try {
          newPost.exitTabProfiles = JSON.parse(JSON.stringify(postData.exitTabProfiles));
        } catch (error) {
          newPost.exitTabProfiles = postData.exitTabProfiles;
        }
      }

      for (const key of ["copySignsOnly","joinMatchingBanners","showBlockBoundingBoxes","showAlignmentGuides"]) {
        if(typeof postData[key] === "boolean") newPost[key]=postData[key];
      }
      newPost.alignmentGuideSpacing=newPost.normalizeAlignmentGuideSpacing(postData.alignmentGuideSpacing);
      newPost.alignmentGuidePhase=newPost.normalizeAlignmentGuidePhase(postData.alignmentGuidePhase,newPost.alignmentGuideSpacing);
      newPost.panels = [];

      if (Array.isArray(postData.panels)) {
        for (const panelData of postData.panels) {
          const subPanels = [];

          if (Array.isArray(panelData.sign?.subPanels)) {
            for (const subPanelData of panelData.sign.subPanels) {
              const blockElements = reconstructControl(subPanelData.blockElements);

              const subPanel = new SubPanels({
                blockElements,
              });
              Object.assign(subPanel, subPanelData);
              subPanel.blockElements = blockElements;
              subPanels.push(subPanel);
            }
          }

          const signData = panelData.sign || {};
          const sign = new Sign({
            subPanels,
          });

          Object.assign(sign, signData);
          if (Array.isArray(signData.shields)) {
            sign.shields = signData.shields.map((shieldData) => {
              const shield = new Shield(shieldData);
              Object.assign(shield, shieldData);
              for (const key of ["bannerFontFamily", "bannerFontFamily1", "bannerFontFamily2", "roadNameFontFamily"]) {
                if (typeof shield[key] === "string") shield[key] = normalizeTextFontFamilyName(shield[key]);
              }
              return shield;
            });
          }

          if (typeof sign.exitTextFont === "string") {
            sign.exitTextFont = normalizeTextFontFamilyName(sign.exitTextFont);
          }
          if (sign.exitOnlyEditorVersion === 1) {
            sign.exitColorEdges = true;
            sign.exitOnlyEditorVersion = 2;
          }
          if (sign.standardArrowType === "TYPE_C") {
            sign.standardArrowType = "DOWN";
            sign.standardArrowAngle = ((Number(sign.standardArrowAngle) || 0) + 180) % 360;
          } else if (sign.standardArrowType === "DOWN_CA") {
            sign.standardArrowType = "DOWN_ON";
          } else if (sign.standardArrowType === "DOWN_IL") {
            sign.standardArrowType = "DOWN_ALT";
          }
          sign.subPanels = subPanels;
          
          if (signData.globalTopBlockElements) {
            sign.globalTopBlockElements = reconstructControl(signData.globalTopBlockElements);
          }

          if (signData.globalBottomBlockElements) {
            sign.globalBottomBlockElements = reconstructControl(signData.globalBottomBlockElements);
          } else if (signData.blockElements) {
            sign.globalBottomBlockElements = reconstructControl(signData.blockElements);
          }

          const panel = new Panel(
            sign,
            panelData.color,
            [],
            panelData.corner,
            panelData.borderRadius
          );

          const restoreExitTab = (tabData) => {
            const tab = Object.assign(new ExitTab(tabData), tabData);
            tab.borderThickness = Panel.getExitTabBorderThickness(panelData, tabData);
            normalizeExitTabLegacyFields(tab);
            if (Array.isArray(tabData.nestedExitTabs)) {
              tab.nestedExitTabs = tabData.nestedExitTabs.map(restoreExitTab);
            }
            return tab;
          };
          const normalizedExitTabs = Array.isArray(panelData.exitTabs)
            ? panelData.exitTabs.map(restoreExitTab)
            : panel.exitTabs;

          Object.assign(panel, panelData);
          panel.verticalOffsetRem = Panel.normalizeVerticalOffset(panelData.verticalOffsetRem);
          panel.borderThickness = Panel.getBorderThickness(panelData);
          delete panel.hideBorder;
          Object.assign(panel, VmsPanel.settings(panelData));
          panel.exitTabs = QuebecExitMarker.migrate(sign, normalizedExitTabs, panel.borderThickness);
          panel.sign = sign;
          newPost.panels.push(panel);
        }
      }

      return newPost;
    };
    
    
    
    const cancelScheduledHistoryUiRefresh = () => {
      if (historyRedrawFrame !== null) {
        cancelAnimationFrame(historyRedrawFrame);
        historyRedrawFrame = null;
      }
      if (historyFormFrame !== null) {
        cancelAnimationFrame(historyFormFrame);
        historyFormFrame = null;
      }
    };

    const scheduleHistoryUiRefresh = () => {
      if (historyFormFrame !== null) {
        cancelAnimationFrame(historyFormFrame);
        historyFormFrame = null;
      }

      if (historyRedrawFrame !== null) {
        return;
      }

      historyRedrawFrame = requestAnimationFrame(() => {
        historyRedrawFrame = null;
        redraw();

        historyFormFrame = requestAnimationFrame(() => {
          historyFormFrame = null;
          formHandler.updateForm();
        });
      });
    };

    const restoreAppState = (snapshot, { deferUi = false, skipUi = false } = {}) => {
      if (!snapshot) {
        return;
      }

      try {
        const parsed = JSON.parse(snapshot);
        if (!parsed || !parsed.post) {
          return;
        }

        isApplyingHistory = true;
        if (parsed.templateEditor) {
          restoreTemplateEditorSession(parsed.templateEditor, parsed.post, parsed.selection, {skipUi});
          currentHistorySnapshot = snapshot;
          return;
        }
        activeTemplateEditor = null;

        const rebuiltPost = reconstructPostFromSnapshot(parsed.post);
        if (!rebuiltPost) {
          return;
        }

        const previousPost = post;
        post = rebuiltPost;
        if (!skipUi) formHandler.persistPostAppearance(post, previousPost);
        clearedWorkspaceSignature = parsed.clearedWorkspace === true ? singlePanelWorkspaceSignature() : null;

        const clampSelection = (value, min, max, fallback) => {
          if (typeof value !== "number" || Number.isNaN(value)) {
            return fallback;
          }
          return Math.max(min, Math.min(value, max));
        };

        const panelCount = post?.panels?.length ?? 0;
        currentlySelectedPanelIndex = clampSelection(
          parsed.selection?.currentlySelectedPanelIndex ?? 0,
          0,
          Math.max(0, panelCount - 1),
          0
        );

        const currentPanel = post?.panels?.[currentlySelectedPanelIndex];

        const subPanelCount = currentPanel?.sign?.subPanels?.length ?? 0;
        currentlySelectedSubPanelIndex = clampSelection(
          parsed.selection?.currentlySelectedSubPanelIndex ?? 0,
          GLOBAL_TOP_SUBPANEL_INDEX,
          Math.max(GLOBAL_BOTTOM_SUBPANEL_INDEX, subPanelCount - 1),
          0
        );

        const exitTabCount = currentPanel?.exitTabs?.length ?? 0;
        currentlySelectedExitTabIndex = clampSelection(
          parsed.selection?.currentlySelectedExitTabIndex ?? 0,
          0,
          Math.max(0, exitTabCount - 1),
          0
        );

        const currentExitTab =
          currentPanel?.exitTabs?.[currentlySelectedExitTabIndex];
        const nestedCount = currentExitTab?.nestedExitTabs?.length ?? 0;
        currentlySelectedNestedExitTabIndex = clampSelection(
          parsed.selection?.currentlySelectedNestedExitTabIndex ?? -1,
          -1,
          Math.max(-1, nestedCount - 1),
          -1
        );

        currentlyEditingGroupPath = Array.isArray(parsed.selection?.currentlyEditingGroupPath) ? parsed.selection.currentlyEditingGroupPath.map(segment => ({ ...segment })) : [];
        groupEditingContextKey = currentlySelectedPanelIndex + ":" + currentlySelectedSubPanelIndex;
        const workingSubPanel = getCurrentSubPanel();

        const rowCount = workingSubPanel?.blockElements?.rows?.length ?? 0;
        currentlySelectedRowIndex = clampSelection(
          parsed.selection?.currentlySelectedRowIndex ?? 0,
          0,
          Math.max(0, rowCount - 1),
          0
        );

        const rowLength =
          workingSubPanel?.blockElements?.rows?.[currentlySelectedRowIndex]?.length ?? 0;

        currentlySelectedBlockIndex = clampSelection(
          parsed.selection?.currentlySelectedBlockIndex ?? 0,
          0,
          Math.max(0, rowLength - 1),
          0
        );

        const aplCount = currentPanel?.sign?.aplArrows?.length ?? 0;
        currentlySelectedAPLArrowIndex = clampSelection(
          parsed.selection?.currentlySelectedAPLArrowIndex ?? 0,
          0,
          Math.max(0, aplCount - 1),
          0
        );

        if (parsed.selection?.fileInfo && typeof parsed.selection.fileInfo === "object") {
          fileInfo = {
            fileType:
              typeof parsed.selection.fileInfo.fileType === "string"
                ? parsed.selection.fileInfo.fileType
                : fileInfo.fileType,
            panel:
              typeof parsed.selection.fileInfo.panel === "number"
                ? parsed.selection.fileInfo.panel
                : fileInfo.panel,
          };
        }

        currentHistorySnapshot = snapshot;

        if (skipUi) {
          cancelScheduledHistoryUiRefresh();
        } else if (deferUi) {
          scheduleHistoryUiRefresh();
        } else {
          cancelScheduledHistoryUiRefresh();
          formHandler.updateForm();
          redraw();
        }
      } catch (error) {
        console.error("Failed to restore undo state", error);
      } finally {
        isApplyingHistory = false;
      }
    };

    const applyPendingHistoryRestore = () => {
      historyRestoreFrame = null;
      const snapshot = pendingHistoryRestoreSnapshot;
      pendingHistoryRestoreSnapshot = null;

      if (!snapshot) {
        return;
      }

      restoreAppState(snapshot, { deferUi: true });
      scheduleAppStateSave(snapshot);
    };

    const scheduleHistoryRestore = (snapshot) => {
      if (!snapshot) {
        return;
      }

      pendingHistoryRestoreSnapshot = snapshot;
      currentHistorySnapshot = snapshot;
      cancelScheduledHistoryUiRefresh();

      if (historyRestoreFrame !== null) {
        return;
      }

      historyRestoreFrame = requestAnimationFrame(applyPendingHistoryRestore);
    };

    const flushPendingHistoryRestore = () => {
      if (!pendingHistoryRestoreSnapshot) {
        return false;
      }

      if (historyRestoreFrame !== null) {
        cancelAnimationFrame(historyRestoreFrame);
        historyRestoreFrame = null;
      }

      const snapshot = pendingHistoryRestoreSnapshot;
      pendingHistoryRestoreSnapshot = null;
      restoreAppState(snapshot);
      scheduleAppStateSave(snapshot);
      return true;
    };
    const updateUndoButtons = () => {
      const undoButtons = document.querySelectorAll(
        "#undo, #undoButton, #undoBtn, [data-action='undo'], [aria-label='Undo'], [title='Undo (CTRL+Z)']"
      );
      const redoButtons = document.querySelectorAll(
        "#redoButton, #redoBtn, [data-action='redo'], [aria-label='Redo (CTRL+Y)'], [title='Redo (CTRL+Y)']"
      );

      const undoDisabled = !!activeTemplateEditor || undoStack.length === 0;
      const redoDisabled = !!activeTemplateEditor || redoStack.length === 0;

      undoButtons.forEach((button) => {
        if (button.disabled !== undoDisabled) {
          button.disabled = undoDisabled;
        }
      });
      redoButtons.forEach((button) => {
        if (button.disabled !== redoDisabled) {
          button.disabled = redoDisabled;
        }
      });
    };

    const pushUndoSnapshot = (snapshot, updateButtons = true) => {
      if (!snapshot) {
        return;
      }
      if (undoStack.length && undoStack[undoStack.length - 1] === snapshot) {
        return;
      }
      undoStack.push(snapshot);
      if (undoStack.length > HISTORY_LIMIT) {
        undoStack.shift();
      }
      if (updateButtons) {
        updateUndoButtons();
      }
    };

    const beginUndoableChange = () => {
      if (activeTemplateEditor) return;
      if (isApplyingHistory) {
        return;
      }
      if (pendingBeforeSnapshot !== null) {
        return;
      }

      flushPendingHistoryRestore();
      pendingBeforeSnapshot = serializeAppState();
      if (pendingBeforeSnapshot) {
        currentHistorySnapshot = pendingBeforeSnapshot;
      }
    };

    const endUndoableChange = ({ preserveRedo = false } = {}) => {
      if (activeTemplateEditor) { scheduleAppStateSave(); return; }
      if (isApplyingHistory) {
        pendingBeforeSnapshot = null;
        return;
      }

      if (pendingBeforeSnapshot === null) {
        return;
      }

      const beforeSnapshot = pendingBeforeSnapshot;
      const afterSnapshot = serializeAppState();
      pendingBeforeSnapshot = null;

      if (!afterSnapshot) {
        return;
      }

      currentHistorySnapshot = afterSnapshot;

      if (afterSnapshot !== beforeSnapshot) {
        pushUndoSnapshot(beforeSnapshot, false);
        if (!preserveRedo) redoStack.length = 0;
        updateUndoButtons();
      }

      scheduleAppStateSave(afterSnapshot);
    };

    const runWithUndo = (callback, { live = false } = {}) => {
      beginUndoableChange();
      const result = callback();
      if (!live) endUndoableChange();
      return result;
    };

    const undo = () => {
      if (activeTemplateEditor) return false;
      if (!undoStack.length || isApplyingHistory) {
        return;
      }

      const currentSnapshot =
        pendingHistoryRestoreSnapshot || serializeAppState();
      const previousSnapshot = undoStack.pop();

      if (currentSnapshot) {
        redoStack.push(currentSnapshot);
        if (redoStack.length > HISTORY_LIMIT) {
          redoStack.shift();
        }
      }

      scheduleHistoryRestore(previousSnapshot);
      updateUndoButtons();
    };

    const redo = () => {
      if (activeTemplateEditor) return false;
      if (!redoStack.length || isApplyingHistory) {
        return;
      }

      const currentSnapshot =
        pendingHistoryRestoreSnapshot || serializeAppState();
      const nextSnapshot = redoStack.pop();

      if (currentSnapshot) {
        pushUndoSnapshot(currentSnapshot, false);
      }

      scheduleHistoryRestore(nextSnapshot);
      updateUndoButtons();
    };
    
    const clearAll = () => {
      const previousExitTabProfiles = (() => {
        if (!post || !post.exitTabProfiles || typeof post.exitTabProfiles !== "object") {
          return null;
        }

        try {
          return JSON.parse(JSON.stringify(post.exitTabProfiles));
        } catch (error) {
          return post.exitTabProfiles;
        }
      })();

      return runWithUndo(() => {
          const previousShowPost =
            typeof post?.showPost === "boolean" ? post.showPost : true;
          const previousPanelCorner = post?.panels?.[currentlySelectedPanelIndex]?.corner;

          post = new Post(DEFAULT_POST_POSITION);
          post.panelSpacing = getDefaultPanelSpacing();
          post.showPost = previousShowPost;

          if (previousExitTabProfiles) {
            post.exitTabProfiles = previousExitTabProfiles;
            if (
              typeof formHandler !== "undefined" &&
              typeof formHandler.applyExitTabDefaultProfileToPrototype === "function"
            ) {
              formHandler.applyExitTabDefaultProfileToPrototype();
            }
          }

          try {
            window.localStorage.setItem("signMaker.postPosition", DEFAULT_POST_POSITION);
            window.localStorage.setItem("signMaker.showPost", String(!!post.showPost));
          } catch (error) {
            console.warn("Unable to reset saved post settings", error);
          }

        currentlySelectedPanelIndex = -1;
        currentlySelectedSubPanelIndex = 0;
        currentlySelectedExitTabIndex = 0;
        currentlySelectedNestedExitTabIndex = -1;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        fileInfo = {
          fileType: "png",
          panel: -1,
          selectedPanelIndices: [],
        };

        post.newPanel();
        currentlySelectedPanelIndex = post.panels.length - 1;
        if (Panel.prototype.cornerType.includes(previousPanelCorner)) {
          post.panels[currentlySelectedPanelIndex].corner = previousPanelCorner;
        }

        const freshExitTab = post.panels[currentlySelectedPanelIndex]?.exitTabs?.[0];
        if (
          freshExitTab &&
          typeof formHandler !== "undefined" &&
          typeof formHandler.applyDefaultExitTabProfileToTab === "function"
        ) {
          formHandler.applyDefaultExitTabProfileToTab(freshExitTab);
        }

        redoStack.length = 0;

        formHandler.updateForm();
        redraw();
        clearedWorkspaceSignature = singlePanelWorkspaceSignature();
        saveAppState();
      });
    };
    
  const applyHighwayGothicStyling = (element, fontFamily = "Series E") => {
    if (!element) {
      return;
    }
    element.style.fontFamily = fontFamily;
    element.style.setProperty("--fhwaBaselineOffset", FHWA_BASELINE_OFFSET_VAR);
  };
    

    const applyExitOnlyTextSizing = (element) => {
      if (!element) {
        return;
      }

      if (post.fontType === true) {
        applyHighwayGothicStyling(element);
      } else {
        element.style.removeProperty("font-family");
        element.style.removeProperty("--fhwaBaselineOffset");
      }
    };
    
  const applyExitTabAttachedOverlap = (element, tab, borderThickness, transparent = false) => {
    // Full-width tabs meet the panel at its top edge. Extending their side
    // borders below that seam leaves a visible step in the panel border.
    if (tab.fullBorder === true || transparent || String(tab.width || "").trim().toLowerCase() === "full") return;
    const overlapRem = Math.max(borderThickness + 0.42, 0.54);
    const computed = window.getComputedStyle(element);
    element.style.borderBottomWidth = "0";
    element.style.borderBottomStyle = "none";
    element.style.paddingBottom = `calc(${computed.paddingBottom} + ${overlapRem}rem)`;
    element.style.marginBottom = `-${overlapRem}rem`;
  };

  const applyPanelBorderGradient = (signElmt) => {
    if (!signElmt || !signElmt.isConnected) {
      return;
    }

    const computed = window.getComputedStyle(signElmt);
    PanelBorders.recordFills(signElmt);
    signElmt.querySelectorAll(".fullBleedDividerPainted").forEach(divider =>
      divider.classList.remove("fullBleedDividerPainted"));

    const getNamedColor = (name, fallback) =>
      typeof lib !== "undefined" && lib.colors && lib.colors[name]
        ? lib.colors[name]
        : fallback;

    const isTransparentColor = (value) => {
      const normalized = String(value || "").replace(/\s+/g, "").toLowerCase();
      return (
        !normalized ||
        normalized === "transparent" ||
        normalized === "rgba(0,0,0,0)" ||
        normalized === "rgb(0,0,0,0)"
      );
    };

    const fillColor =
      computed.backgroundColor && !isTransparentColor(computed.backgroundColor)
        ? computed.backgroundColor
        : "transparent";

    const defaultBorderColor = computed.getPropertyValue("--panelBorderColor").trim() ||
      (computed.borderTopColor && !isTransparentColor(computed.borderTopColor)
        ? computed.borderTopColor
        : computed.color && !isTransparentColor(computed.color)
          ? computed.color
          : getNamedColor("White", "white"));
    const hasCustomPanelBorder = signElmt.closest(".panel")?.classList.contains("customPanelBorder");

    const getSignContainer = () => signElmt.closest(".signContainer");

    const clearDynamicDividerPaint = () => {
      signElmt.querySelectorAll(".subDivider.hasDynamicDividerPaint").forEach(
        (dividerElmt) => {
          dividerElmt.classList.remove("hasDynamicDividerPaint");
          dividerElmt.removeAttribute("data-dynamic-divider-uses-before");
          dividerElmt.style.removeProperty("--dynamicSubDividerPaint");
        }
      );
    };

    const removeDynamicArtifacts = () => {
      const signContainerElmt = getSignContainer();

      clearDynamicDividerPaint();
      signElmt.querySelectorAll(".fullBleedBackgroundPainted").forEach(row =>
        row.classList.remove("fullBleedBackgroundPainted"));

      signElmt
        .querySelectorAll(
          ":scope > .dynamicSignCornerPatch, :scope > .dynamicSignFullBleedLayer"
        )
        .forEach((overlay) => overlay.remove());

      signContainerElmt
        ?.querySelectorAll(
          ":scope > .dynamicSignCornerPatch, :scope > .dynamicSignFullBleedLayer"
        )
        .forEach((overlay) => overlay.remove());

      signElmt.classList.remove("hasDynamicSignFullBleedLayer");
      signContainerElmt?.classList.remove("hasDynamicSignCornerPatches");

      ["topLeft", "topRight", "bottomLeft", "bottomRight"].forEach(
        (position) => {
          signContainerElmt?.removeAttribute(`data-dynamic-${position}-corner`);
          signContainerElmt?.style.removeProperty(
            `--dynamicSign${position[0].toUpperCase()}${position.slice(1)}CornerColor`
          );
        }
      );
    };

    const clearDynamicPanelBackground = () => {
      signElmt.style.removeProperty("background-image");
      signElmt.style.removeProperty("background-origin");
      signElmt.style.removeProperty("background-clip");
      signElmt.style.removeProperty("background-repeat");
      signElmt.style.removeProperty("background-position");
      signElmt.style.removeProperty("background-size");
      signElmt.style.removeProperty("background-color");
      signElmt.style.removeProperty("border-color");
      signElmt.style.removeProperty("border-image-source");
      signElmt.style.removeProperty("border-image-slice");
      signElmt.style.removeProperty("border-image-width");
      signElmt.style.removeProperty("border-image-outset");
      signElmt.style.removeProperty("border-image-repeat");
      removeDynamicArtifacts();
    };

    const fullBleedRows = Array.from(
      signElmt.querySelectorAll(
        ".blockElementRow[data-full-bleed-background-color], .blockElementRow[data-full-bleed-border-color], .blockElementRow.fullBleed[data-row-full-border], .blockElementRow.fullBleedDividerRow"
      )
    ).filter(
      (row, index, rows) =>
        rows.indexOf(row) === index &&
          (row.dataset.fullBleedBackgroundColor || row.dataset.fullBleedBorderColor || row.dataset.rowFullBorder ||
            row.classList.contains("fullBleedDividerRow"))
    );

    if (!fullBleedRows.length) {
      clearDynamicPanelBackground();
      return;
    }

    const signRect = signElmt.getBoundingClientRect();
    // offsetWidth/Height round to integers; that shifts background paint away
    // from fractional DOM boundaries, especially when the canvas is scaled.
    const layoutSize = (axis, edges) => {
      const size = parseFloat(computed[axis]);
      if (!Number.isFinite(size)) return axis === "width" ? signElmt.offsetWidth : signElmt.offsetHeight;
      return size + (computed.boxSizing === "border-box" ? 0 : edges.reduce((sum, edge) =>
        sum + (parseFloat(computed[`padding${edge}`]) || 0) + (parseFloat(computed[`border${edge}Width`]) || 0), 0));
    };
    const signCssWidth = layoutSize("width", ["Left", "Right"]) || signRect.width;
    const signCssHeight = layoutSize("height", ["Top", "Bottom"]) || signRect.height;
    const signScaleX = signRect.width ? signCssWidth / signRect.width : 1;
    const signScaleY = signRect.height ? signCssHeight / signRect.height : signScaleX;
    const signWidth = signCssWidth;
    const signHeight = signCssHeight;
    const borderWidths = {
      top: parseFloat(computed.borderTopWidth) || 0,
      right: parseFloat(computed.borderRightWidth) || 0,
      bottom: parseFloat(computed.borderBottomWidth) || 0,
      left: parseFloat(computed.borderLeftWidth) || 0,
    };
    const borderWidth = Math.max(
      1,
      borderWidths.top,
      borderWidths.right,
      borderWidths.bottom,
      borderWidths.left
    );

    if (!signWidth || !signHeight) {
      clearDynamicPanelBackground();
      return;
    }

    const toSignCssX = (screenPx) => screenPx * signScaleX;
    const toSignCssY = (screenPx) => screenPx * signScaleY;

    const resolveCssColor = (color) => {
      const rawColor = String(color || "").trim();

      if (!rawColor) {
        return "";
      }

      if (/^rgba?\(/i.test(rawColor)) {
        return rawColor;
      }

      const probe = document.createElement("span");
      probe.style.color = rawColor;
      probe.style.position = "absolute";
      probe.style.left = "-9999px";
      probe.style.top = "-9999px";
      probe.style.pointerEvents = "none";
      document.body.appendChild(probe);
      const resolvedColor = window.getComputedStyle(probe).color;
      probe.remove();
      return resolvedColor || rawColor;
    };

    const getContrastingBorderColor = (backgroundColor) => {
      const resolvedColor = resolveCssColor(backgroundColor);
      const match = resolvedColor.match(
        /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i
      );

      if (!match) {
        return defaultBorderColor;
      }

      const r = Number(match[1]);
      const g = Number(match[2]);
      const b = Number(match[3]);

      if (![r, g, b].every(Number.isFinite)) {
        return defaultBorderColor;
      }

      const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      return luminance > 0.58
        ? getNamedColor("Black", "black")
        : getNamedColor("White", "white");
    };


    const getPaintColorLuminance = (color) => {
      const resolvedColor = resolveCssColor(color);
      const match = String(resolvedColor || "").match(
        /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i
      );

      if (!match) {
        return String(color || "").trim().toLowerCase() === "black" ? 0 : 1;
      }

      const red = Number(match[1]);
      const green = Number(match[2]);
      const blue = Number(match[3]);

      if (![red, green, blue].every(Number.isFinite)) {
        return 1;
      }

      return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
    };

    const getDarkestPaintColor = (colors, fallback = defaultBorderColor) => {
      const candidates = colors.filter((color) => String(color || "").trim());

      if (!candidates.length) {
        return fallback;
      }

      return candidates.reduce((darkest, color) =>
        getPaintColorLuminance(color) < getPaintColorLuminance(darkest)
          ? color
          : darkest
      );
    };


    const globalTopElmt = signElmt.querySelector(":scope > .globalTop");
    const globalBottomElmt = signElmt.querySelector(":scope > .globalBottom");
    const hasGlobalTopRows = !!globalTopElmt?.querySelector(".blockElementRow");
    const hasGlobalBottomRows = !!globalBottomElmt?.querySelector(".blockElementRow");

    const getRowsInMaster = (rowEl) => {
      const blockMaster = rowEl.closest(".blockElementMaster");
      return blockMaster
        ? Array.from(blockMaster.querySelectorAll(":scope > .blockElementRow")).sort((a, b) => Number(a.style.order || 0) - Number(b.style.order || 0))
        : [];
    };

    const getGlobalRows = (root) =>
      root ? Array.from(root.querySelectorAll(".blockElementRow")) : [];

    const clampRectValue = (value, min, max) =>
      Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

    const snapCssValue = (value) =>
      Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0;

    const cssLengthToPx = (value, contextElmt = signElmt) => {
      const rawValue = String(value || "").trim();

      if (!rawValue || rawValue === "0") {
        return 0;
      }

      const numericValue = parseFloat(rawValue);

      if (!Number.isFinite(numericValue)) {
        return 0;
      }

      if (rawValue.endsWith("px")) {
        return numericValue;
      }

      if (rawValue.endsWith("rem")) {
        const rootFontSize = parseFloat(
          window.getComputedStyle(document.documentElement).fontSize
        );
        return numericValue * (Number.isFinite(rootFontSize) ? rootFontSize : 16);
      }

      if (rawValue.endsWith("em")) {
        const contextFontSize = parseFloat(
          window.getComputedStyle(contextElmt || signElmt).fontSize
        );
        return numericValue * (Number.isFinite(contextFontSize) ? contextFontSize : 16);
      }

      if (rawValue.endsWith("%")) {
        return 0;
      }

      return numericValue;
    };

    const edgeSnapTolerance = Math.max(1.5, borderWidth + 0.5);
    const rowDividerEdges = new WeakMap();

    const getLocalizedRowRect = (rowEl) => {
      const rowRect = rowEl.getBoundingClientRect();
      rowDividerEdges.set(rowEl, []);

      if (!rowRect.width || !rowRect.height) {
        return null;
      }

      const globalTop = rowEl.closest(".globalTop");
      const globalBottom = rowEl.closest(".globalBottom");
      const subPanelDisplay = rowEl.closest(".subPanelDisplay");
      const rowsInMaster = getRowsInMaster(rowEl);
      const rowsInGlobalTop = globalTop ? getGlobalRows(globalTop) : [];
      const rowsInGlobalBottom = globalBottom ? getGlobalRows(globalBottom) : [];

      let left = toSignCssX(rowRect.left - signRect.left);
      let right = toSignCssX(rowRect.right - signRect.left);
      let top = toSignCssY(rowRect.top - signRect.top);
      let bottom = toSignCssY(rowRect.bottom - signRect.top);

      if (rowEl.closest(".bE-groupedBlockElement") || rowEl.closest(".bE-tableElement")) {
        // Nested rows keep the measured bounds of their own group.
      } else if (globalTop || globalBottom) {
        left = 0;
        right = signWidth;
      } else if (subPanelDisplay) {
        const signHolder = subPanelDisplay.closest(".signHolder");
        const blockMaster = rowEl.closest(".blockElementMaster");
        const rawSubPanelIndex =
          blockMaster?.dataset?.subpanel ??
          subPanelDisplay?.dataset?.subpanelIndex ??
          "";
        const subPanelIndex = Number(rawSubPanelIndex);
        const subPanelRect = subPanelDisplay.getBoundingClientRect();
        let groupLeft = toSignCssX(subPanelRect.left - signRect.left);
        let groupRight = toSignCssX(subPanelRect.right - signRect.left);

        const dividerEdges = [];

        if (signHolder) {
          const subPanelDisplays = Array.from(
            signHolder.querySelectorAll(
              ":scope > .subPanelDisplay:not(.aplArrowSubPanelDisplay)"
            )
          );
          const subPanelOrderIndex = subPanelDisplays.indexOf(subPanelDisplay);
          const normalizedSubPanelIndex = Number.isFinite(subPanelIndex)
            ? subPanelIndex
            : subPanelOrderIndex;
          const isFirstSubPanel = subPanelOrderIndex === 0;
          const isLastSubPanel =
            subPanelOrderIndex === subPanelDisplays.length - 1;

          const getDividerPaintRect = (dividerElmt) => {
            if (
              !dividerElmt ||
              dividerElmt.classList.contains("hiddenDividerWithAplArrow")
            ) {
              return null;
            }

            const dividerStyle = window.getComputedStyle(dividerElmt);
            const dividerRect = dividerElmt.getBoundingClientRect();

            if (
              dividerStyle.display === "none" ||
              dividerStyle.visibility === "hidden" ||
              dividerRect.width <= 0 ||
              dividerRect.height <= 0
            ) {
              return null;
            }

            let dividerLeft = toSignCssX(dividerRect.left - signRect.left);
            let dividerRight = toSignCssX(dividerRect.right - signRect.left);
            let dividerTop = toSignCssY(dividerRect.top - signRect.top);
            let dividerBottom = toSignCssY(dividerRect.bottom - signRect.top);
            const beforeStyle = window.getComputedStyle(dividerElmt, "::before");
            const hasPaintedBefore =
              beforeStyle &&
              beforeStyle.display !== "none" &&
              beforeStyle.visibility !== "hidden" &&
              beforeStyle.content !== "none" &&
              !isTransparentColor(beforeStyle.backgroundColor);

            if (hasPaintedBefore) {
              const beforeTop = cssLengthToPx(beforeStyle.top, dividerElmt);
              const beforeBottom = cssLengthToPx(beforeStyle.bottom, dividerElmt);
              const beforeLeft = cssLengthToPx(beforeStyle.left, dividerElmt);
              const beforeWidth = cssLengthToPx(beforeStyle.width, dividerElmt);

              dividerTop += beforeTop;
              dividerBottom -= beforeBottom;

              if (beforeWidth > 0) {
                if (String(beforeStyle.left || "").trim() !== "auto") {
                  dividerLeft += beforeLeft;
                } else {
                  dividerLeft += Math.max(
                    0,
                    (dividerRight - dividerLeft - beforeWidth) / 2
                  );
                }
                dividerRight = dividerLeft + beforeWidth;
              }
            }

            if (
              dividerRight <= dividerLeft ||
              dividerBottom <= dividerTop
            ) {
              return null;
            }

            return {
              left: dividerLeft,
              right: dividerRight,
              top: dividerTop,
              bottom: dividerBottom,
              dividerElmt,
              usesBefore: hasPaintedBefore,
            };
          };

          const leftDivider = Number.isFinite(normalizedSubPanelIndex)
            ? signHolder.querySelector(
                `:scope > #subDivider${normalizedSubPanelIndex}`
              )
            : null;
          const rightDivider = Number.isFinite(normalizedSubPanelIndex)
            ? signHolder.querySelector(
                `:scope > #subDivider${normalizedSubPanelIndex + 1}`
              )
            : null;
          const leftDividerRect = getDividerPaintRect(leftDivider);
          const rightDividerRect = getDividerPaintRect(rightDivider);

          if (isFirstSubPanel) {
            groupLeft = 0;
          } else if (leftDividerRect) {
            groupLeft = leftDividerRect.right;
            dividerEdges.push(leftDividerRect);
          }

          if (isLastSubPanel) {
            groupRight = signWidth;
          } else if (rightDividerRect) {
            groupRight = rightDividerRect.left;
            dividerEdges.push(rightDividerRect);
          }
        }

        left = groupLeft;
        right = groupRight;

        rowDividerEdges.set(rowEl, dividerEdges);
      }

      const rowComputed = window.getComputedStyle(rowEl);
      const bleedTop = cssLengthToPx(
        rowComputed.getPropertyValue("--blockBleedTop"),
        rowEl
      );
      const bleedBottom = cssLengthToPx(
        rowComputed.getPropertyValue("--blockBleedBottom"),
        rowEl
      );

      const extendTopToEdge = () => {
        top -= bleedTop;

        if (top <= edgeSnapTolerance) {
          top = 0;
        }
      };

      const extendBottomToEdge = () => {
        bottom += bleedBottom;

        if (bottom >= signHeight - edgeSnapTolerance) {
          bottom = signHeight;
        }
      };

      if (globalTop && rowsInGlobalTop[0] === rowEl) {
        // The first full-bleed global row owns the sign's rounded top edge.
        top = 0;
      }

      if (
        globalBottom &&
        rowsInGlobalBottom[rowsInGlobalBottom.length - 1] === rowEl
      ) {
        // Match the rounded bottom edge for the last full-bleed global row.
        bottom = signHeight;
      }

      const isLocalSubpanelRow = !globalTop && !globalBottom;

      if (isLocalSubpanelRow && rowsInMaster[0] === rowEl && !hasGlobalTopRows) {
        extendTopToEdge();
      }

      if (
        isLocalSubpanelRow &&
        rowsInMaster[rowsInMaster.length - 1] === rowEl &&
        !hasGlobalBottomRows
      ) {
        extendBottomToEdge();
      }

      left = clampRectValue(left, 0, signWidth);
      right = clampRectValue(right, 0, signWidth);
      top = clampRectValue(top, 0, signHeight);
      bottom = clampRectValue(bottom, 0, signHeight);

      if (right <= left || bottom <= top) {
        return null;
      }

      return {
        left: snapCssValue(left),
        top: snapCssValue(top),
        width: snapCssValue(right - left),
        height: snapCssValue(bottom - top),
      };
    };

    const makeRectLayer = (color, rect) => ({
      image: `linear-gradient(${color}, ${color})`,
      position: `${rect.left}px ${rect.top}px`,
      size: `${rect.width}px ${rect.height}px`,
    });

    const touchesSignEdge = (rect, edge) => {
      const epsilon = Math.max(1.5, borderWidth + 0.5);
      if (edge === "left") return rect.left <= epsilon;
      if (edge === "right") return rect.left + rect.width >= signWidth - epsilon;
      if (edge === "top") return rect.top <= epsilon;
      if (edge === "bottom") return rect.top + rect.height >= signHeight - epsilon;
      return false;
    };

    const contentLayers = [];
    const fullBleedDividerLayers = [];
    const dividerJoins = [];
    const rowBorderLayers = [];
    const fillInfos = [];
    const resolvedBackdropRows = [];
    const rowInfos = [];
    const dividerInfos = [];
    const cornerColors = {};

    const getCornerRadius = (cssPropertyName) =>
      Math.max(
        0,
        Math.min(
          parseFloat(computed[cssPropertyName]) || 0,
          signWidth / 2,
          signHeight / 2
        )
      );

    const signOuterCornerRadii = {
      topLeft: getCornerRadius("borderTopLeftRadius"),
      topRight: getCornerRadius("borderTopRightRadius"),
      bottomRight: getCornerRadius("borderBottomRightRadius"),
      bottomLeft: getCornerRadius("borderBottomLeftRadius"),
    };

    const fullBleedInnerCornerRadii = {
      topLeft: Math.max(0, signOuterCornerRadii.topLeft - borderWidth),
      topRight: Math.max(0, signOuterCornerRadii.topRight - borderWidth),
      bottomRight: Math.max(0, signOuterCornerRadii.bottomRight - borderWidth),
      bottomLeft: Math.max(0, signOuterCornerRadii.bottomLeft - borderWidth),
    };

    const setRowCornerRadius = (rowEl, cornerName, shouldRound) => {
      const cssName = `--fullBleed${cornerName[0].toUpperCase()}${cornerName.slice(1)}Radius`;
      const radius = shouldRound ? fullBleedInnerCornerRadii[cornerName] || 0 : 0;
      rowEl.style.setProperty(cssName, `${snapCssValue(radius)}px`);
    };

    fullBleedRows.forEach((rowEl) => {
      const rect = getLocalizedRowRect(rowEl);

      if (!rect) {
        ["TopLeft", "TopRight", "BottomRight", "BottomLeft"].forEach(
          (cornerName) => rowEl.style.setProperty(`--fullBleed${cornerName}Radius`, "0px")
        );
        rowEl.classList.remove(
          "fullBleedTouchesTop",
          "fullBleedTouchesRight",
          "fullBleedTouchesBottom",
          "fullBleedTouchesLeft"
        );
        return;
      }

      const backgroundColor = rowEl.dataset.fullBleedBackgroundColor || "";
      // A tab or arrow can widen the sign beyond the content column. Paint
      // full-bleed dividers across the same resolved bounds as row backgrounds,
      // while retaining the divider's actual vertical position and thickness.
      for (const divider of rowEl.querySelectorAll(".dividerElement.fullBleed:not(.vertical)")) {
        if (divider.closest(".blockElementRow") !== rowEl) continue;
        const style = window.getComputedStyle(divider);
        const bounds = divider.getBoundingClientRect();
        if (style.visibility === "hidden" || style.display === "none" || !bounds.height) continue;
        const line = {
          left: rect.left,
          width: rect.width,
          top: snapCssValue(toSignCssY(bounds.top - signRect.top)),
          height: snapCssValue(toSignCssY(bounds.height)),
        };
        fullBleedDividerLayers.push(makeRectLayer(style.backgroundColor, line));
        // Round Adjacent Corners draws from the painted line, not the hidden element.
        divider._paintedLineRect = line;
        if (rowEl.classList.contains("fullBleedDividerRow") && !rowEl.closest(".bE-groupedBlockElement")) {
          dividerJoins.push({ row: rect, line });
        }
        divider.classList.add("fullBleedDividerPainted");
      }
      const fullRowBorder =
        rowEl.dataset.rowFullBorder === "true" && !(rowEl.closest(".bE-groupedBlockElement") || rowEl.closest(".bE-tableElement"));
      const borderColor =
        rowEl.dataset.fullBleedBorderColor ||
        (backgroundColor || fullRowBorder
          ? hasCustomPanelBorder || !backgroundColor
            ? defaultBorderColor : getContrastingBorderColor(backgroundColor)
          : "");

      if (fullRowBorder) {
        const { left, top, width, height } = rect;
        const line = Math.min(borderWidth, width / 2, height / 2);
        rowBorderLayers.push(
          makeRectLayer(borderColor, { left, top, width, height: line }),
          makeRectLayer(borderColor, { left, top: top + height - line, width, height: line }),
          makeRectLayer(borderColor, { left, top, width: line, height }),
          makeRectLayer(borderColor, { left: left + width - line, top, width: line, height })
        );
      }
      const reachesTop = touchesSignEdge(rect, "top");
      const reachesRight = touchesSignEdge(rect, "right");
      const reachesBottom = touchesSignEdge(rect, "bottom");
      const reachesLeft = touchesSignEdge(rect, "left");

      rowEl.classList.toggle("fullBleedTouchesTop", reachesTop);
      rowEl.classList.toggle("fullBleedTouchesRight", reachesRight);
      rowEl.classList.toggle("fullBleedTouchesBottom", reachesBottom);
      rowEl.classList.toggle("fullBleedTouchesLeft", reachesLeft);
      setRowCornerRadius(rowEl, "topLeft", reachesTop && reachesLeft);
      setRowCornerRadius(rowEl, "topRight", reachesTop && reachesRight);
      setRowCornerRadius(rowEl, "bottomRight", reachesBottom && reachesRight);
      setRowCornerRadius(rowEl, "bottomLeft", reachesBottom && reachesLeft);

      rowEl.style.setProperty(
        "--fullBleedResolvedBackgroundColor",
        backgroundColor || "transparent"
      );
      rowEl.style.setProperty(
        "--fullBleedResolvedBorderColor",
        borderColor || defaultBorderColor
      );

      ["Top", "Right", "Bottom", "Left"].forEach((edgeName) => {
        rowEl.style.setProperty(`--fullBleed${edgeName}EdgeColor`, "transparent");
      });

      rowEl.classList.toggle("fullBleedHasResolvedBackground", !!backgroundColor);

      if (backgroundColor) {
        contentLayers.push(makeRectLayer(backgroundColor, rect));
        fillInfos.push({ rect, color: backgroundColor });
        if (!(rowEl.closest(".bE-groupedBlockElement") || rowEl.closest(".bE-tableElement"))) resolvedBackdropRows.push(rowEl);

        if (reachesTop && reachesLeft) {
          cornerColors.topLeft = backgroundColor;
        }
        if (reachesTop && reachesRight) {
          cornerColors.topRight = backgroundColor;
        }
        if (reachesBottom && reachesLeft) {
          cornerColors.bottomLeft = backgroundColor;
        }
        if (reachesBottom && reachesRight) {
          cornerColors.bottomRight = backgroundColor;
        }
      }

      if (borderColor) {
        const dividerEdges = rowDividerEdges.get(rowEl) || [];
        rowInfos.push({ rect, borderColor });

        const rowTop = rect.top;
        const rowBottom = rect.top + rect.height;

        dividerEdges.forEach((dividerRect) => {
          const dividerTop = Math.max(rowTop, dividerRect.top);
          const dividerBottom = Math.min(rowBottom, dividerRect.bottom);

          if (dividerBottom <= dividerTop) {
            return;
          }

          dividerInfos.push({
            left: dividerRect.left,
            top: dividerTop,
            width: dividerRect.right - dividerRect.left,
            height: dividerBottom - dividerTop,
            borderColor,
            dividerElmt: dividerRect.dividerElmt,
            usesBefore: dividerRect.usesBefore === true,
            paintTop: dividerRect.top,
            paintBottom: dividerRect.bottom,
          });
        });
      }
    });

    // Continue adjacent row colors under a dedicated divider so its paint
    // covers the color boundary, including fractional edges and row padding.
    for (const { row, line } of dividerJoins) {
      const seam = line.top + line.height / 2;
      for (const { rect, color } of fillInfos) {
        const bottom = rect.top + rect.height;
        const left = Math.max(rect.left, line.left);
        const right = Math.min(rect.left + rect.width, line.left + line.width);
        if (right <= left) continue;
        if (Math.abs(bottom - row.top) < 0.05 && bottom < seam) {
          const top = Math.max(rect.top, bottom - 1);
          contentLayers.push(makeRectLayer(color, { left, top, width: right - left, height: seam - top }));
        } else if (Math.abs(rect.top - row.top - row.height) < 0.05 && rect.top > seam) {
          const bottom = Math.min(rect.top + 1, rect.top + rect.height);
          contentLayers.push(makeRectLayer(color, { left, top: seam, width: right - left, height: bottom - seam }));
        }
      }
    }
    PanelBorders.recordFills(signElmt, fillInfos);
    if (!contentLayers.length && !rowInfos.length && !fullBleedDividerLayers.length) {
      clearDynamicPanelBackground();
      return;
    }

    removeDynamicArtifacts();

    const syncDynamicCornerPatches = () => {
      const signContainerElmt = getSignContainer();

      if (!signContainerElmt) {
        return;
      }

      // Only sharp material without a separate rim needs paint outside the face.
      if (!signElmt.closest(".panel.sharp:not(.hasPanelOuterBorder)")) return;

      const signContainerRect = signContainerElmt.getBoundingClientRect();
      const containerScaleX = signContainerRect.width
        ? (signContainerElmt.offsetWidth || signContainerRect.width) / signContainerRect.width
        : 1;
      const containerScaleY = signContainerRect.height
        ? (signContainerElmt.offsetHeight || signContainerRect.height) / signContainerRect.height
        : containerScaleX;
      const signLeft = (signRect.left - signContainerRect.left) * containerScaleX;
      const signTop = (signRect.top - signContainerRect.top) * containerScaleY;
      const signRight = (signRect.right - signContainerRect.left) * containerScaleX;
      const signBottom = (signRect.bottom - signContainerRect.top) * containerScaleY;
      const positions = ["topLeft", "topRight", "bottomLeft", "bottomRight"];
      const getPatchRadius = (position) =>
        Math.max(
          0,
          Math.min(
            signOuterCornerRadii[position] || 0,
            signWidth / 2,
            signHeight / 2
          )
        );

      const ensurePatch = (position) => {
        let patchElmt = signContainerElmt.querySelector(
          `:scope > .dynamicSignCornerPatch.${position}`
        );

        if (!patchElmt) {
          patchElmt = document.createElement("div");
          patchElmt.className = `dynamicSignCornerPatch ${position}`;
          signContainerElmt.insertBefore(patchElmt, signContainerElmt.firstChild);
        }

        return patchElmt;
      };

      positions.forEach((position) => {
        const color = cornerColors[position] || "";

        if (!color) {
          signContainerElmt
            .querySelector(`:scope > .dynamicSignCornerPatch.${position}`)
            ?.remove();
          signContainerElmt.removeAttribute(`data-dynamic-${position}-corner`);
          signContainerElmt.style.removeProperty(
            `--dynamicSign${position[0].toUpperCase()}${position.slice(1)}CornerColor`
          );
          return;
        }

        const patchElmt = ensurePatch(position);
        const isRight = position.toLowerCase().includes("right");
        const isBottom = position.toLowerCase().includes("bottom");
        const patchRadius = getPatchRadius(position);
        const patchSize = Math.max(0, patchRadius);
        patchElmt.style.width = `${snapCssValue(patchSize)}px`;
        patchElmt.style.height = `${snapCssValue(patchSize)}px`;
        patchElmt.style.left = `${snapCssValue(
          isRight ? signRight - patchSize : signLeft
        )}px`;
        patchElmt.style.top = `${snapCssValue(
          isBottom ? signBottom - patchSize : signTop
        )}px`;
        patchElmt.style.backgroundColor = color;
        signContainerElmt.dataset[`dynamic${position[0].toUpperCase()}${position.slice(1)}Corner`] = "true";
        signContainerElmt.style.setProperty(
          `--dynamicSign${position[0].toUpperCase()}${position.slice(1)}CornerColor`,
          color
        );
      });

      const hasPatches = !!signContainerElmt.querySelector(
        ":scope > .dynamicSignCornerPatch"
      );
      signContainerElmt.classList.toggle(
        "hasDynamicSignCornerPatches",
        hasPatches
      );
    };

    const renderDynamicFullBleedLayer = () => {
      let layer = signElmt.querySelector(":scope > .dynamicSignFullBleedLayer");

      if (!fillInfos.length) {
        layer?.remove();
        signElmt.classList.remove("hasDynamicSignFullBleedLayer");
        return;
      }

      if (!layer) {
        layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        layer.classList.add("dynamicSignFullBleedLayer");
        signElmt.insertBefore(layer, signElmt.firstChild);
      }

      while (layer.firstChild) {
        layer.removeChild(layer.firstChild);
      }

      const safeWidth = Math.max(
        1,
        signElmt.clientWidth || signWidth - borderWidths.left - borderWidths.right
      );
      const safeHeight = Math.max(
        1,
        signElmt.clientHeight || signHeight - borderWidths.top - borderWidths.bottom
      );
      const radius = Math.max(
        0,
        Math.min(
          (parseFloat(computed.borderTopLeftRadius) || 0) - borderWidth,
          safeWidth / 2,
          safeHeight / 2
        )
      );

      const clipId =
        signElmt.dataset.dynamicFullBleedClipId ||
        `dynamicFullBleedClip-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2)}`;
      signElmt.dataset.dynamicFullBleedClipId = clipId;

      layer.setAttribute("viewBox", `0 0 ${safeWidth} ${safeHeight}`);
      layer.setAttribute("width", safeWidth);
      layer.setAttribute("height", safeHeight);
      layer.style.width = `${safeWidth}px`;
      layer.style.height = `${safeHeight}px`;

      const addSvgElmt = (parent, tagName, attrs = {}) => {
        const elmt = document.createElementNS("http://www.w3.org/2000/svg", tagName);
        Object.entries(attrs).forEach(([name, value]) => {
          elmt.setAttribute(name, String(value));
        });
        parent.appendChild(elmt);
        return elmt;
      };

      const defs = addSvgElmt(layer, "defs");
      const clipPath = addSvgElmt(defs, "clipPath", { id: clipId });
      addSvgElmt(clipPath, "rect", {
        x: 0,
        y: 0,
        width: safeWidth,
        height: safeHeight,
        rx: radius,
        ry: radius,
      });

      const fillGroup = addSvgElmt(layer, "g", {
        "clip-path": `url(#${clipId})`,
      });

      for (const { rect, color } of fillInfos) {
        const reachesLeft = touchesSignEdge(rect, "left");
        const reachesRight = touchesSignEdge(rect, "right");
        const reachesTop = touchesSignEdge(rect, "top");
        const reachesBottom = touchesSignEdge(rect, "bottom");
        const overlap = Math.max(0.75, borderWidth * 0.5);
        const contentLeft = rect.left - borderWidths.left;
        const contentTop = rect.top - borderWidths.top;
        const contentRight = rect.left + rect.width - borderWidths.left;
        const contentBottom = rect.top + rect.height - borderWidths.top;
        const x = reachesLeft ? -overlap : clampRectValue(contentLeft, 0, safeWidth);
        const y = reachesTop ? -overlap : clampRectValue(contentTop, 0, safeHeight);
        const right = reachesRight
          ? safeWidth + overlap
          : clampRectValue(contentRight, 0, safeWidth);
        const bottom = reachesBottom
          ? safeHeight + overlap
          : clampRectValue(contentBottom, 0, safeHeight);

        addSvgElmt(fillGroup, "rect", {
          x: snapCssValue(x),
          y: snapCssValue(y),
          width: snapCssValue(Math.max(0, right - x)),
          height: snapCssValue(Math.max(0, bottom - y)),
          fill: color,
        });
      }

      signElmt.classList.add("hasDynamicSignFullBleedLayer");
    };

    const resolvedDividerBorderInfos = [];

    const applyDynamicDividerPaint = () => {
      const groups = new Map();
      resolvedDividerBorderInfos.length = 0;

      dividerInfos.forEach((info) => {
        const dividerElmt = info.dividerElmt;

        if (!dividerElmt || !dividerElmt.isConnected) {
          return;
        }

        let group = groups.get(dividerElmt);

        if (!group) {
          group = {
            dividerElmt,
            usesBefore: info.usesBefore === true,
            left: info.left,
            right: info.left + info.width,
            paintTop: info.paintTop,
            paintBottom: info.paintBottom,
            segments: [],
          };
          groups.set(dividerElmt, group);
        }

        group.left = Math.min(group.left, info.left);
        group.right = Math.max(group.right, info.left + info.width);
        group.paintTop = Math.min(group.paintTop, info.paintTop);
        group.paintBottom = Math.max(group.paintBottom, info.paintBottom);
        group.usesBefore = group.usesBefore || info.usesBefore === true;
        group.segments.push({
          top: info.top,
          bottom: info.top + info.height,
          color: info.borderColor,
        });
      });

      const colorsMatch = (left, right) =>
        String(resolveCssColor(left) || left || "").replace(/\s+/g, "").toLowerCase() ===
        String(resolveCssColor(right) || right || "").replace(/\s+/g, "").toLowerCase();

      groups.forEach((group) => {
        const height = group.paintBottom - group.paintTop;

        if (!(height > 0)) {
          return;
        }

        const boundaries = [group.paintTop, group.paintBottom];
        group.segments.forEach((segment) => {
          boundaries.push(
            clampRectValue(segment.top, group.paintTop, group.paintBottom),
            clampRectValue(segment.bottom, group.paintTop, group.paintBottom)
          );
        });

        const sortedBoundaries = boundaries
          .filter(Number.isFinite)
          .sort((a, b) => a - b)
          .filter((value, index, values) =>
            index === 0 || Math.abs(value - values[index - 1]) > 0.01
          );
        const intervals = [];

        for (let index = 0; index < sortedBoundaries.length - 1; index++) {
          const top = sortedBoundaries[index];
          const bottom = sortedBoundaries[index + 1];

          if (bottom <= top) {
            continue;
          }

          const midpoint = (top + bottom) / 2;
          const matchingSegments = group.segments.filter(
            (segment) => midpoint >= segment.top && midpoint <= segment.bottom
          );
          const color = getDarkestPaintColor(
            [defaultBorderColor, ...matchingSegments.map((segment) => segment.color)],
            defaultBorderColor
          );
          const previous = intervals[intervals.length - 1];

          if (previous && colorsMatch(previous.color, color)) {
            previous.bottom = bottom;
          } else {
            intervals.push({ top, bottom, color });
          }
        }

        if (!intervals.length) {
          return;
        }

        intervals.forEach((interval) => {
          resolvedDividerBorderInfos.push({
            rect: {
              left: group.left,
              top: interval.top,
              width: Math.max(0, group.right - group.left),
              height: Math.max(0, interval.bottom - interval.top),
            },
            borderColor: interval.color,
          });
        });

        const stops = [];
        intervals.forEach((interval) => {
          const startPercent = ((interval.top - group.paintTop) / height) * 100;
          const endPercent = ((interval.bottom - group.paintTop) / height) * 100;
          stops.push(
            `${interval.color} ${snapCssValue(startPercent)}%`,
            `${interval.color} ${snapCssValue(endPercent)}%`
          );
        });

        group.dividerElmt.classList.add("hasDynamicDividerPaint");
        group.dividerElmt.dataset.dynamicDividerUsesBefore = group.usesBefore
          ? "true"
          : "false";
        group.dividerElmt.style.setProperty(
          "--dynamicSubDividerPaint",
          `linear-gradient(to bottom, ${stops.join(", ")})`
        );
      });
    };

    let nativeBorderColor = defaultBorderColor;
    const createDynamicBorderPaintLayer = () => {
      if (!Object.values(borderWidths).some((width) => width > 0)) return null;
      const borderRows = [...rowInfos, ...resolvedDividerBorderInfos].filter(({ rect }) =>
        ["top", "right", "bottom", "left"].some((edge) =>
          touchesSignEdge(rect, edge)
        )
      );

      if (!borderRows.length) {
        return null;
      }

      const safeWidth = Math.max(1, signWidth);
      const safeHeight = Math.max(1, signHeight);
      const innerLeft = borderWidths.left;
      const innerTop = borderWidths.top;
      const innerRight = Math.max(innerLeft, safeWidth - borderWidths.right);
      const innerBottom = Math.max(innerTop, safeHeight - borderWidths.bottom);
      const limitRadius = (value, width, height) =>
        Math.max(0, Math.min(value || 0, width / 2, height / 2));
      const makeRoundedRectPath = (x1, y1, x2, y2, radii = {}) => {
        const width = Math.max(0, x2 - x1);
        const height = Math.max(0, y2 - y1);
        const tl = limitRadius(radii.tl, width, height);
        const tr = limitRadius(radii.tr, width, height);
        const br = limitRadius(radii.br, width, height);
        const bl = limitRadius(radii.bl, width, height);

        return [
          `M ${snapCssValue(x1 + tl)} ${snapCssValue(y1)}`,
          `H ${snapCssValue(x2 - tr)}`,
          tr
            ? `A ${snapCssValue(tr)} ${snapCssValue(tr)} 0 0 1 ${snapCssValue(x2)} ${snapCssValue(y1 + tr)}`
            : "",
          `V ${snapCssValue(y2 - br)}`,
          br
            ? `A ${snapCssValue(br)} ${snapCssValue(br)} 0 0 1 ${snapCssValue(x2 - br)} ${snapCssValue(y2)}`
            : "",
          `H ${snapCssValue(x1 + bl)}`,
          bl
            ? `A ${snapCssValue(bl)} ${snapCssValue(bl)} 0 0 1 ${snapCssValue(x1)} ${snapCssValue(y2 - bl)}`
            : "",
          `V ${snapCssValue(y1 + tl)}`,
          tl
            ? `A ${snapCssValue(tl)} ${snapCssValue(tl)} 0 0 1 ${snapCssValue(x1 + tl)} ${snapCssValue(y1)}`
            : "",
          "Z",
        ].filter(Boolean).join(" ");
      };
      const outerBleed = Math.max(0.75, borderWidth * 0.25);
      const outerPath = makeRoundedRectPath(
        -outerBleed,
        -outerBleed,
        safeWidth + outerBleed,
        safeHeight + outerBleed,
        {
          tl: signOuterCornerRadii.topLeft + outerBleed,
          tr: signOuterCornerRadii.topRight + outerBleed,
          br: signOuterCornerRadii.bottomRight + outerBleed,
          bl: signOuterCornerRadii.bottomLeft + outerBleed,
        }
      );
      const innerPath = makeRoundedRectPath(
        innerLeft,
        innerTop,
        innerRight,
        innerBottom,
        {
          tl: Math.max(0, signOuterCornerRadii.topLeft - Math.max(borderWidths.top, borderWidths.left)),
          tr: Math.max(0, signOuterCornerRadii.topRight - Math.max(borderWidths.top, borderWidths.right)),
          br: Math.max(0, signOuterCornerRadii.bottomRight - Math.max(borderWidths.bottom, borderWidths.right)),
          bl: Math.max(0, signOuterCornerRadii.bottomLeft - Math.max(borderWidths.bottom, borderWidths.left)),
        }
      );
      const escapeXml = (value) =>
        String(value ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&apos;");
      const paintRects = borderRows.map(
        ({ rect, borderColor }, index) => {
          const reachesLeft = touchesSignEdge(rect, "left");
          const reachesTop = touchesSignEdge(rect, "top");
          const reachesRight = touchesSignEdge(rect, "right");
          const reachesBottom = touchesSignEdge(rect, "bottom");
          const left = reachesLeft
            ? 0
            : clampRectValue(rect.left, 0, safeWidth);
          const top = reachesTop
            ? 0
            : clampRectValue(rect.top, 0, safeHeight);
          const right = reachesRight
            ? safeWidth
            : clampRectValue(rect.left + rect.width, 0, safeWidth);
          const bottom = reachesBottom
            ? safeHeight
            : clampRectValue(rect.top + rect.height, 0, safeHeight);

          return {
            index,
            left,
            top,
            width: Math.max(0, right - left),
            height: Math.max(0, bottom - top),
            color: borderColor,
          };
        }
      ).filter((entry) => entry.width > 0 && entry.height > 0);
      const ringPathId = "dynamicBorderRingPath";
      const normalizePaintColor = (color) => {
        const resolved = String(resolveCssColor(color) || color || "").toLowerCase();
        const rgb = resolved.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
        return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), Number(rgb[4] ?? 1)].join(",")
          : resolved.replace(/\s+/g, "");
      };
      const xBoundaries = [0, safeWidth];
      const yBoundaries = [0, safeHeight];

      paintRects.forEach((entry) => {
        xBoundaries.push(entry.left, entry.left + entry.width);
        yBoundaries.push(entry.top, entry.top + entry.height);
      });

      const uniqueSorted = (values) =>
        values
          .map((value) => clampRectValue(value, 0, Number.MAX_SAFE_INTEGER))
          .filter(Number.isFinite)
          .sort((left, right) => left - right)
          .filter(
            (value, index, sortedValues) =>
              index === 0 || Math.abs(value - sortedValues[index - 1]) > 0.01
          );
      const sortedX = uniqueSorted(xBoundaries).map((value) =>
        clampRectValue(value, 0, safeWidth)
      );
      const sortedY = uniqueSorted(yBoundaries).map((value) =>
        clampRectValue(value, 0, safeHeight)
      );
      const borderCells = [];

      for (let yIndex = 0; yIndex < sortedY.length - 1; yIndex++) {
        const top = sortedY[yIndex];
        const bottom = sortedY[yIndex + 1];

        if (bottom <= top) {
          continue;
        }

        const midpointY = (top + bottom) / 2;
        const rowCells = [];

        for (let xIndex = 0; xIndex < sortedX.length - 1; xIndex++) {
          const left = sortedX[xIndex];
          const right = sortedX[xIndex + 1];

          if (right <= left) {
            continue;
          }

          const midpointX = (left + right) / 2;
          const matchingEntries = paintRects.filter(
            (entry) =>
              midpointX >= entry.left &&
              midpointX <= entry.left + entry.width &&
              midpointY >= entry.top &&
              midpointY <= entry.top + entry.height
          );
          const color = matchingEntries.length
            ? getDarkestPaintColor(
                matchingEntries.map((entry) => entry.color),
                defaultBorderColor
              )
            : defaultBorderColor;
          const previous = rowCells[rowCells.length - 1];

          if (
            previous &&
            normalizePaintColor(previous.color) === normalizePaintColor(color) &&
            Math.abs(previous.right - left) <= 0.01
          ) {
            previous.right = right;
          } else {
            rowCells.push({ left, right, top, bottom, color });
          }
        }

        borderCells.push(...rowCells);
      }

      // Colored rows do not require custom border geometry when the resulting
      // border is uniform. Keep the browser's own corner and edge rendering.
      if (borderCells.length && borderCells.every(cell =>
        normalizePaintColor(cell.color) === normalizePaintColor(borderCells[0].color))) {
        nativeBorderColor = borderCells[0].color;
        return null;
      }

      // Draw the ring itself as a path. Clip only its color regions so the
      // browser never rasterizes a curved clipping boundary at layout scale.
      const svgParts = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${snapCssValue(safeWidth)}" height="${snapCssValue(safeHeight)}" viewBox="0 0 ${snapCssValue(safeWidth)} ${snapCssValue(safeHeight)}" preserveAspectRatio="none" shape-rendering="geometricPrecision">`,
        "<defs>",
        `<path id="${ringPathId}" d="${escapeXml(`${outerPath} ${innerPath}`)}" fill-rule="evenodd"/>`,
        "</defs>",
      ];

      borderCells
        .slice()
        .sort(
          (leftCell, rightCell) =>
            getPaintColorLuminance(rightCell.color) -
            getPaintColorLuminance(leftCell.color)
        )
        .forEach((cell, index) => {
          const cellClipId = `dynamicBorderCell${index}`;
          svgParts.push(
            `<defs><clipPath id="${cellClipId}" clipPathUnits="userSpaceOnUse"><rect x="${snapCssValue(cell.left)}" y="${snapCssValue(cell.top)}" width="${snapCssValue(cell.right - cell.left)}" height="${snapCssValue(cell.bottom - cell.top)}" shape-rendering="crispEdges"/></clipPath></defs>`,
            `<use href="#${ringPathId}" fill="${escapeXml(resolveCssColor(cell.color))}" clip-path="url(#${cellClipId})" shape-rendering="geometricPrecision"/>`
          );
        });

      svgParts.push("</svg>");
      const svg = svgParts.join("");

      return {
        image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
        position: "0 0",
        size: "100% 100%",
      };
    };

    const layerImages = [];
    const layerPositions = [];
    const layerSizes = [];
    const layerOrigins = [];
    const layerClips = [];
    const layerRepeats = [];

    const addLayer = (layer, clip = "padding-box") => {
      layerImages.push(layer.image);
      layerPositions.push(layer.position);
      layerSizes.push(layer.size);
      layerOrigins.push("border-box");
      layerClips.push(clip);
      layerRepeats.push("no-repeat");
    };

    applyDynamicDividerPaint();

    // Paint the segmented colors through the sign's actual CSS border image.
    // No second border element or background-ring overlay is placed over it.
    const dynamicBorderImage = createDynamicBorderPaintLayer();

    if (dynamicBorderImage) {
      // Paint the segmented border as a sign background layer, clipped to the
      // real border box. This avoids border-image nine-slice scaling while
      // still keeping the paint inside the actual sign border area.
      addLayer(dynamicBorderImage, "border-box");
    }

    // Paint full-bleed row fills on the sign background itself, not in an
    // absolutely positioned child. Background layers are clipped by the sign's
    // own radius, which keeps colored edge rows consistent with normal panels.
    rowBorderLayers.forEach((layer) => addLayer(layer, "border-box"));
    fullBleedDividerLayers.forEach((layer) => addLayer(layer, "border-box"));
    contentLayers.forEach((layer) => addLayer(layer, "border-box"));

    addLayer(
      {
        image: `linear-gradient(${fillColor}, ${fillColor})`,
        position: "0 0",
        size: "100% 100%",
      },
      "padding-box"
    );

    syncDynamicCornerPatches();

    if (dynamicBorderImage) {
      // The generated border paint is part of the sign background stack. Keep
      // the physical CSS border transparent so its size remains unchanged while
      // the background layer supplies the segmented colors.
      signElmt.style.borderColor = "transparent";
    } else {
      signElmt.style.borderColor = nativeBorderColor;
    }

    signElmt.style.removeProperty("border-image-source");
    signElmt.style.removeProperty("border-image-slice");
    signElmt.style.removeProperty("border-image-width");
    signElmt.style.removeProperty("border-image-outset");
    signElmt.style.removeProperty("border-image-repeat");

    signElmt.style.backgroundColor = fillColor;
    signElmt.style.backgroundImage = layerImages.join(", ");
    signElmt.style.backgroundOrigin = layerOrigins.join(", ");
    signElmt.style.backgroundClip = layerClips.join(", ");
    signElmt.style.backgroundRepeat = layerRepeats.join(", ");
    signElmt.style.backgroundPosition = layerPositions.join(", ");
    signElmt.style.backgroundSize = layerSizes.join(", ");
    // The row background is only a pre-paint fallback. Leaving it above the
    // completed sign paint can cover the inner edge of a segmented border.
    resolvedBackdropRows.forEach(row => row.classList.add("fullBleedBackgroundPainted"));
  };

  const refreshDynamicPanelBorders = (rootElmt) => {
    if (!rootElmt) {
      return;
    }

    const signs = rootElmt.classList?.contains("sign")
      ? [rootElmt]
      : Array.from(rootElmt.querySelectorAll(".sign"));

    for (const signElmt of signs) {
      window.SignMakerSpecialPanelLayout?.layoutVerticalFullBleedDividers(signElmt);
      if (window.SignMakerSpecialPanelLayout?.renderWarningFace(signElmt, post)) continue;
      applyPanelBorderGradient(signElmt);
      window.SignMakerDividerCorners?.refresh(signElmt);
    }
    PanelBorders.refreshAll(rootElmt);
    // Button copy follows the final border, text and shield positions.
    window.SignMakerButtonCopy?.refresh(rootElmt);
  };

  const panelBorderGradientWatches = new Map();
  const schedulePanelBorderGradientUpdate = (panelContainerElmt) => {
    for (const [root, stop] of panelBorderGradientWatches) {
      if (!root.isConnected) {
        stop();
        panelBorderGradientWatches.delete(root);
      }
    }
    panelBorderGradientWatches.get(panelContainerElmt)?.();
    if (!panelContainerElmt) {
      return;
    }

    /*
      Paint full-bleed row backgrounds immediately during redraw.
      Without this, the new DOM is visible for a frame with the normal panel
      background before the rAF border/background pass paints the row color.
    */
    refreshDynamicPanelBorders(panelContainerElmt);

    let pending = false, active = true, observer;
    const imageListeners = [];
    const update = () => {
      pending = false;
      if (active && panelContainerElmt.isConnected) refreshDynamicPanelBorders(panelContainerElmt);
    };

    const runAfterLayout = () => {
      if (!active || pending || !panelContainerElmt.isConnected) {
        return;
      }
      pending = true;
      if (typeof window.requestAnimationFrame === "function") {
        // Reconcile cached-image and banner metrics before the first paint,
        // rather than displaying a border sized for the previous layout.
        window.requestAnimationFrame(update);
      } else {
        update();
      }
    };

    runAfterLayout();

    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(runAfterLayout);
        });
      });
    }

    panelContainerElmt.querySelectorAll("img").forEach((img) => {
      if (!img.complete) {
        img.addEventListener("load", runAfterLayout, { once: true });
        imageListeners.push(img);
      }
    });

    if (typeof ResizeObserver === "function") {
      const resizeTargets = [
        ...panelContainerElmt.querySelectorAll(
          ".sign, .signContainer, .blockElementRow, .exitTab, .guideArrows, .modernExitColoredLane, .modernExitPlainLane"
        ),
      ];

      if (resizeTargets.length) {
        observer = new ResizeObserver(runAfterLayout);
        resizeTargets.forEach((target) => observer.observe(target));
      }
    }
    const afterTransform = (event) => {
      if (event.target?.id === "postContainer" && event.propertyName === "transform") runAfterLayout();
    };
    document.fonts?.addEventListener("loadingdone", runAfterLayout);
    document.fonts?.ready?.then(runAfterLayout).catch(() => {});
    document.addEventListener("transitionend", afterTransform);
    panelBorderGradientWatches.set(panelContainerElmt, () => {
      active = false;
      observer?.disconnect();
      imageListeners.forEach(img => img.removeEventListener("load", runAfterLayout));
      document.fonts?.removeEventListener("loadingdone", runAfterLayout);
      document.removeEventListener("transitionend", afterTransform);
    });
  };
    
    const SIDE_MENU_VIEWPORT_GAP = 24;
    let postViewportLayoutFrame = null;
    let postViewportLayoutObserver = null;
    let ruralPostLayoutFrame = null;
    let ruralPostResizeObserver = null;
    let ruralPostResizeBound = false;

    const updateRuralPostLayout = (container = document.getElementById("postContainer")) => {
      if (!container?.classList.contains("polePositionRural") || post.showPost === true) return;

      const firstGroup = container.querySelector("#panelContainer")?.firstElementChild;
      const mainPanel = firstGroup?.classList.contains("panelStack")
        ? firstGroup.querySelector(":scope > .panel.stackedPanelMain")
        : firstGroup;
      const mainSign = mainPanel?.querySelector(":scope > .signContainer");
      const posts = Array.from(container.querySelectorAll(":scope > .post"));
      // The phone's single-panel view removes the supports from layout.
      if (!mainSign || posts.length !== 2 || posts.some(support => !support.offsetWidth)) return;

      const mainRect = mainSign.getBoundingClientRect();
      if (mainRect.width <= 0 || mainRect.height <= 0) return;
      const containerRect = container.getBoundingClientRect();
      const scaleX = container.offsetWidth
        ? containerRect.width / container.offsetWidth : 1;
      const scaleY = container.offsetHeight
        ? containerRect.height / container.offsetHeight : scaleX;
      const unitX = Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1;
      const unitY = Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const top = (mainRect.top - containerRect.top) / unitY;
      // The supports start at the main panel, but must reach below any panels
      // stacked beneath it. Keep only a short length exposed below the sign.
      const lowestSignBottom = Array.from(
        firstGroup.querySelectorAll(".signContainer, .exitTabContainer.tabVisible")
      ).reduce((bottom, part) => {
        const rect = part.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 ? Math.max(bottom, rect.bottom) : bottom;
      }, mainRect.bottom);
      const heightAdjustment = Post.normalizeHeight(post.height) - Post.defaultHeight;
      const height = Math.max(2 * rem, Math.max(8 * rem, (lowestSignBottom - mainRect.top) / unitY + 6 * rem) + heightAdjustment * rem);

      posts.forEach((support, index) => {
        const centerX = mainRect.left + mainRect.width * (index === 0 ? 0.1 : 0.9);
        support.style.left = `${(centerX - containerRect.left) / unitX - support.offsetWidth / 2}px`;
        support.style.top = `${top}px`;
        support.style.height = `${height}px`;
        support.style.visibility = "visible";
      });
    };

    const refreshPostSupportLayout = (container) => {
      if (container.classList.contains("fdotSupportContainer")) {
        const panels = container.querySelector("#panelContainer");
        if (panels) window.SignMakerFDOTSupports?.render(post, container, panels);
      } else {
        updateRuralPostLayout(container);
      }
    };

    const scheduleRuralPostLayoutUpdate = () => {
      if (ruralPostLayoutFrame !== null) cancelAnimationFrame(ruralPostLayoutFrame);
      ruralPostLayoutFrame = requestAnimationFrame(() => {
        ruralPostLayoutFrame = null;
        updateRuralPostLayout();
      });
    };

    const watchRuralPostLayout = () => {
      ruralPostResizeObserver?.disconnect();
      const container = document.getElementById("postContainer");
      if (!container?.classList.contains("polePositionRural")) return;

      updateRuralPostLayout();
      if (typeof ResizeObserver !== "undefined") {
        ruralPostResizeObserver = new ResizeObserver(scheduleRuralPostLayoutUpdate);
        container.querySelectorAll("#panelContainer .signContainer, #panelContainer .exitTabContainer.tabVisible")
          .forEach((part) => ruralPostResizeObserver.observe(part));
      }
      if (!ruralPostResizeBound) {
        window.addEventListener("resize", scheduleRuralPostLayoutUpdate);
        ruralPostResizeBound = true;
      }
      scheduleRuralPostLayoutUpdate();
      if (document.fonts?.ready) {
        document.fonts.ready.then(scheduleRuralPostLayoutUpdate).catch(() => {});
      }
    };

    const getVisibleSideMenuElements = () => {
      const viewportWidth =
        window.innerWidth || document.documentElement.clientWidth || 0;

      const rawCandidates = [
        document.getElementById("sMConfigBar"),
        document.getElementById("panelSelect"),
        ...document.querySelectorAll(".sMModal"),
      ].filter(Boolean);

      const seen = new Set();
      const candidates = [];

      for (const element of rawCandidates) {
        if (seen.has(element)) {
          continue;
        }
        seen.add(element);

        const styles = window.getComputedStyle(element);

        if (
          styles.display === "none" ||
          styles.visibility === "hidden" ||
          styles.opacity === "0" ||
          element.classList.contains("hidden") ||
          element.classList.contains("invisible")
        ) {
          continue;
        }

        const rect = element.getBoundingClientRect();

        if (rect.width <= 0 || rect.height <= 0) {
          continue;
        }

        if (rect.right <= 0 || rect.left >= viewportWidth) {
          continue;
        }

        const center = rect.left + rect.width / 2;

        candidates.push({
          rect,
          pushDirection: element.id === "sMConfigBar" && ["top", "bottom"].includes(element.dataset.position)
            ? element.dataset.position : center < viewportWidth / 2 ? "left" : "right",
        });
      }

      return candidates;
    };

    const getMainVisualScale = () => {
      const mainEl = document.querySelector("main");
      if (!mainEl) {
        return 1;
      }

      const layoutWidth = mainEl.offsetWidth || mainEl.clientWidth || 0;
      const visualWidth = mainEl.getBoundingClientRect().width || 0;

      if (!layoutWidth || !visualWidth) {
        return 1;
      }

      const scale = visualWidth / layoutWidth;
      return Number.isFinite(scale) && scale > 0 ? scale : 1;
    };

    const getPostPreviewBounds = (container, panel) => {
      if (!panel && window.SignMakerMobile?.active) refreshPostSupportLayout(container);
      const root = panel || container;
      const parts = root.querySelectorAll(".signContainer, .sign, .vmsPanelDisplay, .panelOuterFace, .warningDiamondFace, .exitTab, .exitTabHolder, .guideArrows, .aplArrows, .post, .fdotSupport");
      const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      for (const part of parts) {
        if (part.matches(".warningDiamond > .signContainer > :not(.warningDiamondFace)")) continue;
        const rect = part.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const { visibility, opacity } = getComputedStyle(part);
        if (visibility !== "visible" || opacity === "0") continue;
        bounds.left = Math.min(bounds.left, rect.left);
        bounds.top = Math.min(bounds.top, rect.top);
        bounds.right = Math.max(bounds.right, rect.right);
        bounds.bottom = Math.max(bounds.bottom, rect.bottom);
      }
      if (!panel && container.classList.contains("polePositionCenter")) {
        // The standard center pole is painted as a background instead of an element.
        const panels = container.querySelector("#panelContainer");
        if (panels && getComputedStyle(panels).backgroundImage !== "none") {
          const rect = panels.getBoundingClientRect();
          if (rect.width && rect.height) bounds.bottom = Math.max(bounds.bottom, rect.bottom);
        }
      }
      return Number.isFinite(bounds.left) ? bounds : root.getBoundingClientRect();
    };

    const fitPostPreview = (bounds, viewport, preferred, transform, shrinkForMenus) => {
      const { matrix, originX, originY, zoom, rect } = transform;
      const pivotX = rect.left + matrix.a * originX * zoom;
      const pivotY = rect.top + matrix.d * originY * zoom;
      const fitArea = shrinkForMenus ? preferred : viewport;
      const width = bounds.right - bounds.left;
      const height = bounds.bottom - bounds.top;
      if (width <= 0 || height <= 0) return { x: 0, y: 0, scale: 1 };

      const limit = Math.min(1,
        matrix.a * (fitArea.right - fitArea.left) / width,
        matrix.d * (fitArea.bottom - fitArea.top) / height);
      // Subpixel rounding keeps repeated measurements from changing the fit.
      const scale = limit >= 0.00001 ? Math.floor(limit * 1e5 + 1e-7) / 1e5 : limit;
      const fitAxis = (start, end, pivot, currentScale, offset, preferredStart, preferredEnd, viewStart, viewEnd) => {
        const anchor = pivot - offset * zoom;
        const outputStart = anchor + (start - pivot) * scale / currentScale;
        const outputEnd = anchor + (end - pivot) * scale / currentScale;
        const min = preferredStart - outputStart;
        const max = preferredEnd - outputEnd;
        const shift = min <= max ? clamp(0, min, max)
          : clamp((min + max) / 2, viewStart - outputStart, viewEnd - outputEnd);
        return Math.round(shift / zoom * 1000) / 1000;
      };
      return {
        x: fitAxis(bounds.left, bounds.right, pivotX, matrix.a, matrix.e,
          preferred.left, preferred.right, viewport.left, viewport.right),
        y: fitAxis(bounds.top, bounds.bottom, pivotY, matrix.d, matrix.f,
          preferred.top, preferred.bottom, viewport.top, viewport.bottom),
        scale,
      };
    };

    const updatePostViewportLayout = () => {
      const visual = window.visualViewport;
      // A pinch magnifies the existing layout. Fitting to the smaller visual viewport cancels that zoom.
      if (visual?.scale > 1) return;
      if (window.SignMakerMobile?.active) {
        window.SignMakerMobile.schedule();
        return;
      }
      const container = document.getElementById("postContainer");
      const canvas = container?.parentElement;
      if (!canvas || canvas.hasAttribute("data-diagrammatic-camera")) return;
      const canvasRect = canvas.getBoundingClientRect();
      const left = visual?.offsetLeft || 0;
      const top = visual?.offsetTop || 0;
      const width = visual?.width || document.documentElement.clientWidth || window.innerWidth;
      const height = visual?.height || document.documentElement.clientHeight || window.innerHeight;
      const navBottom = document.querySelector(".site-navigation")?.getBoundingClientRect().bottom || top;
      const gap = Math.min(SIDE_MENU_VIEWPORT_GAP, width / 16, height / 16);
      const viewport = {
        left: Math.max(left, canvasRect.left) + gap,
        top: Math.max(top, navBottom, canvasRect.top) + gap,
        right: Math.min(left + width, canvasRect.right) - gap,
        bottom: Math.min(top + height, canvasRect.bottom) - gap,
      };
      if (viewport.right <= viewport.left || viewport.bottom <= viewport.top) return;

      const preferred = { ...viewport };
      for (const { pushDirection, rect } of getVisibleSideMenuElements()) {
        if (pushDirection === "left") preferred.left = Math.max(preferred.left, rect.right + gap);
        if (pushDirection === "right") preferred.right = Math.min(preferred.right, rect.left - gap);
        if (pushDirection === "top") preferred.top = Math.max(preferred.top, rect.bottom + gap);
        if (pushDirection === "bottom") preferred.bottom = Math.min(preferred.bottom, rect.top - gap);
      }
      if (preferred.left >= preferred.right) {
        preferred.left = viewport.left;
        preferred.right = viewport.right;
      }
      if (preferred.top >= preferred.bottom) {
        preferred.top = viewport.top;
        preferred.bottom = viewport.bottom;
      }

      const style = getComputedStyle(container);
      const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
      const [originX, originY] = style.transformOrigin.split(" ").map(parseFloat);
      const transform = { matrix, originX, originY, zoom: getMainVisualScale(), rect: container.getBoundingClientRect() };
      const next = fitPostPreview(getPostPreviewBounds(container), viewport, preferred, transform,
        document.documentElement.dataset.shrinkSignsForPanels !== "false");
      const value = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
      if (container.style.transform !== value) container.style.transform = value;
    };

    const fitToolbarBelowSiteNavigation = () => {
      const navigation = document.querySelector(".site-navigation");
      const toolbar = document.getElementById("sMConfigBar");
      if (!navigation || !toolbar) return;

      const root = document.documentElement;
      const { bottom } = navigation.getBoundingClientRect();
      const position = toolbar.dataset.position || "right";
      let top = "";
      let maxHeight = "";

      if (position === "right" && !toolbar.classList.contains("invisible") && toolbar.scrollHeight) {
        const rootStyle = getComputedStyle(root);
        const gap = (parseFloat(rootStyle.fontSize) || 20) / 2;
        const clearTop = bottom + gap;
        const zoom = parseFloat(rootStyle.getPropertyValue("--sm-app-zoom")) || 1;
        const naturalHeight = toolbar.scrollHeight * zoom;
        const available = Math.max(1, root.clientHeight - clearTop - gap);
        const center = clearTop + Math.min(naturalHeight, available) / 2;
        if (center > root.clientHeight / 2) top = `${center}px`;
        if (naturalHeight > available) maxHeight = `${available / zoom}px`;
      }

      for (const [name, value] of [
        ["--sm-toolbar-top", top],
        ["--sm-right-toolbar-max-height", maxHeight],
        ["--sm-right-toolbar-overflow", maxHeight ? "hidden auto" : ""],
      ]) {
        if (toolbar.style.getPropertyValue(name) !== value) toolbar.style.setProperty(name, value);
      }
    };

    const schedulePostViewportLayoutUpdate = () => {
      if (postViewportLayoutFrame !== null) {
        return;
      }

      postViewportLayoutFrame = window.requestAnimationFrame(() => {
        postViewportLayoutFrame = null;
        fitToolbarBelowSiteNavigation();
        updatePostViewportLayout();
        VmsPanel.refreshPreviews();
      });
    };
    


    const clearPanelGlobalBlockElements = (panel) => {
      if (!panel || !panel.sign) {
        return;
      }

      delete panel.sign.globalTopBlockElements;
      delete panel.sign.globalBottomBlockElements;
      delete panel.sign.blockElements;
    };

    const setPanelDefaultAdvisoryMessage = (panel) => {
      if (!panel?.sign || !Array.isArray(panel.sign.subPanels) || !panel.sign.subPanels.length) {
        return;
      }

      panel.sign.subPanels[0].blockElements = new Control({
        rows: [[new AdvisoryMessageElement()]],
        blockProperties: [new Block()],
      });
    };

    const setPanelDefaultActionMessage = (panel) => {
      if (!panel?.sign || !Array.isArray(panel.sign.subPanels) || !panel.sign.subPanels.length) {
        return;
      }

      panel.sign.subPanels[0].blockElements = new Control({
        rows: [[new ActionMessageElement()]],
        blockProperties: [new Block()],
      });
    };

    const createFreshPanelFromDefaults = ({
      clearGlobals = true,
      advisoryMessage = false,
      actionMessage = false,
      stacked = false,
    } = {}) => {
      const previousPanels = Array.isArray(post.panels)
        ? post.panels.slice()
        : [];
      post.newPanel();

      let newPanelIndex = -1;

      if (Array.isArray(post.panels)) {
        newPanelIndex = post.panels.findIndex(
          (panel) => !previousPanels.includes(panel)
        );

        if (newPanelIndex < 0 && post.panels.length > previousPanels.length) {
          newPanelIndex = post.panels.length - 1;
        }
      }

      const newPanel = newPanelIndex >= 0 ? post.panels[newPanelIndex] : null;

      if (newPanelIndex >= 0) {
        post.panels.splice(newPanelIndex, 1);
      }

      if (!newPanel) {
        return null;
      }

      newPanel.stackedWithPrevious = stacked;
      delete newPanel.stackedPanelPlacement;

      const previousPanel = previousPanels[currentlySelectedPanelIndex];
      if (previousPanel) {
        newPanel.corner = previousPanel.corner;
        newPanel.borderRadius = previousPanel.borderRadius;
        newPanel.roundedCorners = Panel.normalizeRoundedCorners(previousPanel.roundedCorners);
      }

      if (clearGlobals) {
        clearPanelGlobalBlockElements(newPanel);
      }

      if (actionMessage) {
        setPanelDefaultActionMessage(newPanel);
      } else if (advisoryMessage) {
        setPanelDefaultAdvisoryMessage(newPanel);
      }

      return newPanel;
    };

    const bindPostViewportLayoutWatcher = () => {
      if (postViewportLayoutObserver) {
        return;
      }

      const schedule = schedulePostViewportLayoutUpdate;

      const targets = [
        document.body,
        document.documentElement,
        document.querySelector(".modals"),
        document.getElementById("panelSelect"),
        document.getElementById("sMConfigBar"),
      ].filter(Boolean);

      postViewportLayoutObserver = new MutationObserver(schedule);

      for (const target of targets) {
        postViewportLayoutObserver.observe(target, {
          attributes: true,
          subtree: false,
          attributeFilter: [
            "style",
            "class",
            "hidden",
            "open",
            "data-current-menu",
            "data-position",
            "data-shrink-signs-for-panels",
            "data-mobile-ui",
          ],
        });
      }

      // Observe sizes, not the descendants' inline styles or the preview transform.
      if (typeof ResizeObserver === "function") {
        const sizes = new ResizeObserver(schedule);
        const layoutTargets = [
          document.getElementById("postContainer"), document.getElementById("panelContainer"),
          document.getElementById("sMConfigBar"),
          document.getElementById("panelSelect"), document.querySelector(".site-navigation"),
          ...document.querySelectorAll(".sMModal"),
        ];
        layoutTargets.filter(Boolean).forEach(target => sizes.observe(target));
      }
      for (const target of document.querySelectorAll(".modals, #sMConfigBar, #panelSelect")) target.addEventListener("transitionend", schedule);

      window.addEventListener("resize", schedule);
      window.visualViewport?.addEventListener("resize", schedule);
      window.visualViewport?.addEventListener("scroll", schedule);
      window.addEventListener("load", schedule);
      document.fonts?.addEventListener("loadingdone", schedule);
      document.getElementById("postContainer")?.addEventListener("load", schedule, true);

      schedule();
    };

  // Initialize the application, and populates dropdowns and the default post.


    const migrateSavedSignTypographyOnce = (readSnapshot = readSavedAppStateSnapshot) =>
      window.SignMakerMigrations?.runOnce({
        readSnapshot, readPersistent: getPersistentValue,
        writePersistent: setPersistentValue, migratePreferences: formHandler.migrateSavedTypographyPreferences,
        getTemplates: initTemplateDB, snapshotKey: APP_STORAGE_KEY,
      }) ?? null;

    const migrateSavedSignLayoutOnce = async (snapshot, existingPreferences) => {
      const chooseBorder = () => new Promise(resolve => {
        const dialog = document.getElementById("panelBorderUpgrade");
        dialog.addEventListener("cancel", event => event.preventDefault());
        dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
        dialog.showModal();
      });

      const upgrade = await window.SignMakerMigrations?.runSignLayoutOnce({
        readSnapshot: () => snapshot, readPersistent: getPersistentValue,
        writePersistent: setPersistentValue, getTemplates: initTemplateDB,
        snapshotKey: APP_STORAGE_KEY, existingPreferences, chooseBorder,
      });
      // The setting wins over the answer given to the one-time upgrade prompt.
      if (Panel.readOldBorderWidthSetting() ?? upgrade?.choice === "legacy") {
        Panel.useOldBorderWidth(true);
        Panel.setBorderThickness(post.panels[0], Panel.defaultBorderThickness);
      }
      return upgrade?.snapshot;
    };

    let initializationStarted = false;
    const init = async function () {
      if (initializationStarted) return;
      initializationStarted = true;
      window.performance?.mark?.("signmaker:init-start");
      post = new Post(DEFAULT_POST_POSITION);
      post.panelSpacing = getDefaultPanelSpacing();
      post.newPanel();
      currentlySelectedPanelIndex = 0;

      ensureExtendedGuideArrowOptions();
      bindDownloadResolutionControl();

      // A fresh sign needs no editor registries. Paint it before loading them.
      const storedSnapshot = await readSavedAppStateSnapshot();
      let savedSnapshot = getRestoreOnRefreshMode() === "never" ? null : storedSnapshot;
      let restored = false;
      const paintSign = async ({ withPostSupports = false } = {}) => {
        await Promise.all([
          prepareIconImagesForPost(post),
          window.SignMakerFonts?.preparePost(post),
          withPostSupports && window.SignMakerBoot?.loadPostSupports(),
        ]);
        redraw();
        await window.SignMakerFonts?.prepareElement(document.getElementById("panelContainer"));
        document.documentElement.removeAttribute("data-sign-loading");
        window.performance?.mark?.("signmaker:sign-ready");
        window.performance?.measure?.("signmaker:sign-startup", "signmaker:init-start", "signmaker:sign-ready");
        if (document.visibilityState !== "hidden") {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))));
        }
      };
      let hasStoredPostPreferences = false;
      try {
        hasStoredPostPreferences = ["signMaker.postPosition", "signMaker.showPost", "signMaker.postColor", "signMaker.postThickness"]
          .some(key => window.localStorage.getItem(key) !== null);
      } catch (_) {}
      const paintedFreshSign = !savedSnapshot && !hasStoredPostPreferences;
      if (paintedFreshSign) {
        post.polePosition = FIRST_RUN_POST_TYPE;
        await paintSign({ withPostSupports: true });
      }
      await window.SignMakerBoot?.loadEditor();
      initializeVmsRendering();
      const typographySnapshot = await migrateSavedSignTypographyOnce(() => storedSnapshot) ?? storedSnapshot;
      let existingPreferences = hasStoredPostPreferences;
      try { existingPreferences ||= window.localStorage.getItem("closedWelcome") !== null; } catch {}
      const layoutSnapshot = await migrateSavedSignLayoutOnce(typographySnapshot, existingPreferences);
      if (getRestoreOnRefreshMode() !== "never") savedSnapshot = layoutSnapshot ?? typographySnapshot;
      window.customShields = new CustomShields();
      await formHandler.init(exposeToFormHandler, {
        beforeUI: async () => {
          restored = await loadSavedAppState(savedSnapshot);
          if (post.panels.length === 0) {
            post.newPanel();
            currentlySelectedPanelIndex = post.panels.length - 1;
          }
          if (!paintedFreshSign) await paintSign();
        },
      });
      // Attach deferred layout and selection handlers after the first sign paint.
      if (paintedFreshSign) redraw();
      window.SignMakerEditorRuntime?.init();
      window.SignMakerMergeUI?.init();
      window.SignMakerSettings22?.sync();
      window.SignMakerDropdowns?.init();
      finishTemplateEditorSessionUi();
      await window.SignMakerEditorRuntime?.yieldToMain();
      formHandler.updateForm();

      // Font loading can change layout without rebuilding every panel or
      // discarding an in-flight VMS render.
      const refreshStartupLayout = () => {
        document.querySelectorAll("#panelContainer .panel[data-panel-index]").forEach((element) => {
          const panel = post.panels[Number(element.dataset.panelIndex)];
          if (panel) applyRenderedExitTabAnchors(element, panel);
          schedulePanelBorderGradientUpdate(element);
        });
        schedulePostViewportLayoutUpdate();
        VmsPanel.refreshPreviews();
      };
      requestAnimationFrame(refreshStartupLayout);
      document.fonts?.ready?.then(refreshStartupLayout).catch(() => {});

        if (!restored) {
          clearedWorkspaceSignature = singlePanelWorkspaceSignature();
          saveAppState();
        }

        window.addEventListener("beforeunload", () => {
          flushScheduledAppStateSave(
            pendingHistoryRestoreSnapshot || serializeAppState() || currentHistorySnapshot || null
          );
        });
        document.addEventListener("keydown", (event) => {
          if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.defaultPrevented) return;
          const key = event.key.toLowerCase();
          if (!["c", "x", "v"].includes(key)) return;
          if (event.isComposing || formHandler.isAppMenuOpen(event) || formHandler.isNativeKeyboardTarget(event)) return;
          if (key === "v" && !copiedGuideArrowArea) return;
          if (key !== "v" && (selectedGuideArrowPanelIndex !== currentlySelectedPanelIndex ||
              getCurrentPanel()?.sign?.guideArrow === "None" && getCurrentPanel()?.sign?.arrowMode !== "apl")) return;
          const sign = getCurrentPanel()?.sign;
          if (!sign) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          if (key === "c" || key === "x") copiedGuideArrowArea = copyGuideArrowArea(sign);
          if (key === "x" || key === "v") {
            runWithUndo(() => {
              if (key === "x") {
                sign.guideArrow = "None";
                sign.arrowMode = "standard";
                sign.guideArrowLanes = 0;
                sign.aplArrows = [];
                sign.standardArrowIndividuals = [];
                selectedGuideArrowPanelIndex = -1;
                selectedGuideArrowIndex = -1;
              } else {
                Object.assign(sign, JSON.parse(JSON.stringify(copiedGuideArrowArea)));
                selectedGuideArrowPanelIndex = currentlySelectedPanelIndex;
                selectedGuideArrowIndex = -1;
              }
              formHandler.updateForm();
              redraw();
            });
          }
        }, true);
        window.addEventListener("keydown", (event) => {
          const modifierPressed = event.ctrlKey || event.metaKey;

          if (!modifierPressed || !event.shiftKey) {
            return;
          }

          if (event.defaultPrevented || event.isComposing ||
              formHandler.isAppMenuOpen(event) || formHandler.isNativeKeyboardTarget(event)) return;

          if (event.key === "." && event.shiftKey) {
            event.preventDefault();
            selectNextPanel();
          } else if (event.key === "," && event.shiftKey) {
            event.preventDefault();
            selectPreviousPanel();
          }
        });

      bindPostViewportLayoutWatcher();
      schedulePostViewportLayoutUpdate();
      document.documentElement.dataset.appReady = "true";
      document.querySelectorAll('[data-startup-inert]').forEach(element => {
        element.inert = false;
        element.removeAttribute('inert');
        element.removeAttribute('data-startup-inert');
      });
      window.SignMakerMobile?.init();
      window.performance?.mark?.("signmaker:editor-ready");
      window.performance?.measure?.("signmaker:editor-startup", "signmaker:init-start", "signmaker:editor-ready");
      if (!savedSnapshot && !hasStoredPostPreferences && getRestoreOnRefreshMode() !== "never") {
        formHandler.showWelcomeHelp();
      }
    };

  // Create a new panel, set the current editing panel to that panel, update the form, and redraw.
    const getNewPanelInsertionIndex = () => {
      if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
        return 0;
      }

      if (
        !Number.isInteger(currentlySelectedPanelIndex) ||
        currentlySelectedPanelIndex < 0 ||
        currentlySelectedPanelIndex >= post.panels.length
      ) {
        return post.panels.length;
      }

      const selectedGroup = getStackedPanelGroupIndices(currentlySelectedPanelIndex);

      if (!selectedGroup.length) {
        return Math.min(post.panels.length, currentlySelectedPanelIndex + 1);
      }

      return Math.min(
        post.panels.length,
        selectedGroup[selectedGroup.length - 1] + 1
      );
    };

    const newPanel = function () {
      return runWithUndo(() => {
        const newPanel = createFreshPanelFromDefaults({ clearGlobals: true });

        if (!newPanel) {
          return;
        }

        const insertIndex = getNewPanelInsertionIndex();
        post.panels.splice(insertIndex, 0, newPanel);
        currentlySelectedPanelIndex = insertIndex;
        resetSelectionForPanelChange();
        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
        requestAnimationFrame(() => {
          redraw();
          schedulePostViewportLayoutUpdate();
        });
      });
    };

  // Clone the panel, set the current editing panel to that panel, update the form and redraw.
    const duplicatePanel = function () {
      return runWithUndo(() => {
        post.duplicatePanel(currentlySelectedPanelIndex);
        currentlySelectedPanelIndex++;
        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
        requestAnimationFrame(() => {
          redraw();
          schedulePostViewportLayoutUpdate();
        });
      });
    };

  /*
    Delete the current panel, set the current editing panel to the panel before, update the form and redraw.
    If no panel is found, create a new one.
  */
    const deletePanel = function () {
      return runWithUndo(() => {
        post.deletePanel(currentlySelectedPanelIndex);
        const cleared = post.panels.length === 0;
        if (currentlySelectedPanelIndex > 0) {
          currentlySelectedPanelIndex--;
        }
        if (cleared) {
          post.newPanel();
          currentlySelectedPanelIndex = post.panels.length - 1;
        }
        formHandler.updateForm();
        redraw();
        if (cleared) clearedWorkspaceSignature = singlePanelWorkspaceSignature();
      });
    };
    const deletePanelAt = function (panelIndex = currentlySelectedPanelIndex) {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
          return;
        }

        const deleteIndex = clamp(panelIndex, 0, post.panels.length - 1);
        const indicesToDelete = isStackedPanelBottom(deleteIndex)
          ? [deleteIndex]
          : getStackedPanelGroupIndices(deleteIndex);
        const firstDeletedIndex = indicesToDelete[0];
        const selectedPanelRef =
          currentlySelectedPanelIndex >= 0 &&
          currentlySelectedPanelIndex < post.panels.length
            ? post.panels[currentlySelectedPanelIndex]
            : null;

        for (let i = indicesToDelete.length - 1; i >= 0; i--) {
          post.deletePanel(indicesToDelete[i]);
        }

        if (post.panels[0]) {
          post.panels[0].stackedWithPrevious = false;
          delete post.panels[0].stackedPanelPlacement;
        }

        const cleared = post.panels.length === 0;
        if (cleared) {
          const replacementPanel = createFreshPanelFromDefaults({ clearGlobals: true });
          if (replacementPanel) {
            post.panels.push(replacementPanel);
          } else {
            post.newPanel();
            clearPanelGlobalBlockElements(post.panels[post.panels.length - 1]);
          }
          currentlySelectedPanelIndex = 0;
        } else if (selectedPanelRef && post.panels.includes(selectedPanelRef)) {
          currentlySelectedPanelIndex = post.panels.indexOf(selectedPanelRef);
        } else {
          currentlySelectedPanelIndex = clamp(
            firstDeletedIndex,
            0,
            post.panels.length - 1
          );
        }

        currentlySelectedSubPanelIndex = 0;
        currentlySelectedExitTabIndex = 0;
        currentlySelectedNestedExitTabIndex = -1;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
        if (cleared) clearedWorkspaceSignature = singlePanelWorkspaceSignature();
      });
    };

    const togglePanelHidden = function (panelIndex = currentlySelectedPanelIndex) {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
          return;
        }

        const normalizedIndex = clamp(panelIndex, 0, post.panels.length - 1);
        const panel = post.panels[normalizedIndex];

        if (!panel) {
          return;
        }

        const willHide = panel.hiddenFromPost !== true;
        const selectedPanelWouldBeHidden =
          willHide &&
          isPanelEffectivelyHiddenWithOverride(
            currentlySelectedPanelIndex,
            normalizedIndex,
            true
          );

        panel.hiddenFromPost = willHide;

        if (selectedPanelWouldBeHidden) {
          const nextPanelIndex = getNearestVisiblePanelIndex(
            currentlySelectedPanelIndex,
            normalizedIndex,
            true
          );

          if (nextPanelIndex >= 0) {
            currentlySelectedPanelIndex = nextPanelIndex;
            resetSelectionForPanelChange();
          }
        }

        getDownloadPanelSelection();

        formHandler.updateForm();
        redraw();

        const downloadDialog = document.getElementById("downloadContent");
        if (downloadDialog && downloadDialog.open) {
          updatePreview();
        }
      });
    };

  // Shift a panel to the left, and redraw.
    const shiftLeft = function () {
      return runWithUndo(() => {
        currentlySelectedPanelIndex = post.shiftLeft(currentlySelectedPanelIndex);
        redraw();
      });
    };

  // Shift a panel to the right, and redraw.
    const shiftRight = function () {
      return runWithUndo(() => {
        currentlySelectedPanelIndex = post.shiftRight(currentlySelectedPanelIndex);
        redraw();
      });
    };
    
    const selectNextPanel = function () {
      if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
        return;
      }

      const currentMainIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);

      for (let panelIndex = currentMainIndex + 1; panelIndex < post.panels.length; panelIndex++) {
        if (post.panels[panelIndex]?.stackedWithPrevious !== true) {
          changeEditingPanel(panelIndex);
          return;
        }
      }
    };

    const selectPreviousPanel = function () {
      if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
        return;
      }

      const currentMainIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);

      for (let panelIndex = currentMainIndex - 1; panelIndex >= 0; panelIndex--) {
        if (post.panels[panelIndex]?.stackedWithPrevious !== true) {
          changeEditingPanel(panelIndex);
          return;
        }
      }
    };

    const movePanel = function (fromIndex, toIndex) {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length < 2) {
          return;
        }

        const fromPanelIndex = clamp(
          typeof fromIndex === "number" ? fromIndex : currentlySelectedPanelIndex,
          0,
          post.panels.length - 1
        );
        const fromGroup = getStackedPanelGroupIndices(fromPanelIndex);
        const fromStart = fromGroup[0];
        const fromCount = fromGroup.length;
        const fromEnd = fromStart + fromCount;
        let targetIndex = clamp(
          typeof toIndex === "number" ? toIndex : fromStart,
          0,
          post.panels.length
        );

        if (
          targetIndex < post.panels.length &&
          post.panels[targetIndex]?.stackedWithPrevious === true
        ) {
          const targetGroup = getStackedPanelGroupIndices(targetIndex);
          targetIndex = targetGroup.length
            ? targetGroup[targetGroup.length - 1] + 1
            : targetIndex;
        }

        if (targetIndex >= fromStart && targetIndex <= fromEnd) {
          return;
        }

        const selectedPanelRef =
          currentlySelectedPanelIndex >= 0 &&
          currentlySelectedPanelIndex < post.panels.length
            ? post.panels[currentlySelectedPanelIndex]
            : null;
        const movingPanels = post.panels.splice(fromStart, fromCount);

        if (targetIndex > fromStart) {
          targetIndex -= fromCount;
        }

        post.panels.splice(targetIndex, 0, ...movingPanels);

        if (post.panels[0]) {
          post.panels[0].stackedWithPrevious = false;
          delete post.panels[0].stackedPanelPlacement;
        }

        if (selectedPanelRef) {
          const updatedIndex = post.panels.indexOf(selectedPanelRef);
          currentlySelectedPanelIndex = updatedIndex !== -1
            ? updatedIndex
            : clamp(targetIndex, 0, post.panels.length - 1);
        } else {
          currentlySelectedPanelIndex = clamp(targetIndex, 0, post.panels.length - 1);
        }

        formHandler.updateForm();
        redraw();
      });
    };

  // --- Rendered Panel Drag and Drop ---
  let renderedPanelDragState = null;

  const toggleRenderedPanelWiggle = (isActive) => {
    const panels = document.querySelectorAll("#panelContainer .panel");
    for (const panel of panels) {
      const shouldWiggle =
        isActive &&
        !panel.classList.contains("panelHiddenFromPost") &&
        isRenderedPanelDragTargetVisible(panel);

      panel.classList.toggle("panelWiggle", shouldWiggle);

      if (shouldWiggle) {
        panel.style.setProperty("--wiggle-delay", `${Math.random() * 0.12}s`);
      } else {
        panel.style.removeProperty("--wiggle-delay");
      }
    }
  };

  const clearRenderedPanelDropIndicators = () => {
    document
      .querySelectorAll(".panel.dropBefore, .panel.dropAfter")
      .forEach((el) => el.classList.remove("dropBefore", "dropAfter"));
  };

  const endRenderedPanelDrag = () => {
    toggleRenderedPanelWiggle(false);
    clearRenderedPanelDropIndicators();
    document
      .querySelectorAll(".panel.dragging")
      .forEach((el) => {
        el.classList.remove("dragging");
        delete el.dataset.dragging;
      });
    renderedPanelDragState = null;
  };

  const getRenderedPanelIndexFromElement = (panelElement) => {
    const panelIndex = Number(panelElement?.dataset?.panelIndex);
    return Number.isInteger(panelIndex) ? panelIndex : null;
  };

  const getRenderedPanelGroupStartIndex = (panelIndex) => {
    if (!Number.isInteger(panelIndex)) {
      return null;
    }

    const group = getStackedPanelGroupIndices(panelIndex);
    return group.length ? group[0] : panelIndex;
  };

  const getRenderedPanelGroupEndIndex = (panelIndex) => {
    if (!Number.isInteger(panelIndex)) {
      return null;
    }

    const group = getStackedPanelGroupIndices(panelIndex);
    return group.length ? group[group.length - 1] : panelIndex;
  };

  const isRenderedPanelDragTargetVisible = (panelElement) => {
    const panelIndex = getRenderedPanelIndexFromElement(panelElement);

    if (panelIndex === null || panelElement.classList.contains("panelHiddenFromPost")) {
      return false;
    }

    if (renderedPanelDragState) {
      const draggedGroupStart = getRenderedPanelGroupStartIndex(
        renderedPanelDragState.fromIndex
      );
      const targetGroupStart = getRenderedPanelGroupStartIndex(panelIndex);

      if (draggedGroupStart !== null && draggedGroupStart === targetGroupStart) {
        return false;
      }
    }

    return true;
  };

  const getRenderedPanelDropPosition = (container, clientX) => {
    const panels = Array.from(container.querySelectorAll(".panel"))
      .filter(isRenderedPanelDragTargetVisible);

    if (!panels.length) {
      return {
        dropIndex: renderedPanelDragState?.fromIndex ?? 0,
        targetPanel: null,
        placement: null,
      };
    }

    for (const panel of panels) {
      const rect = panel.getBoundingClientRect();
      const midpoint = rect.left + rect.width / 2;

      if (clientX < midpoint) {
        const panelIndex = getRenderedPanelIndexFromElement(panel);
        const groupStart = getRenderedPanelGroupStartIndex(panelIndex);

        return {
          dropIndex: groupStart ?? panelIndex ?? 0,
          targetPanel: panel,
          placement: "before",
        };
      }
    }

    const lastPanel = panels[panels.length - 1];
    const lastPanelIndex = getRenderedPanelIndexFromElement(lastPanel);
    const lastGroupEnd = getRenderedPanelGroupEndIndex(lastPanelIndex);

    return {
      dropIndex: (lastGroupEnd ?? lastPanelIndex ?? post.panels.length - 1) + 1,
      targetPanel: lastPanel,
      placement: "after",
    };
  };

  const handleRenderedPanelDragStart = (event) => {
    if (guideArrowPointerDragActive) {
      event.preventDefault();
      return;
    }
    const panel = event.currentTarget;
    const fromIndex = Number(panel.dataset.panelIndex);
    if (Number.isNaN(fromIndex)) {
      return;
    }
    renderedPanelDragState = { fromIndex, dropIndex: fromIndex };
    panel.dataset.dragging = "true";
    panel.classList.add("dragging");
    toggleRenderedPanelWiggle(true);
    clearRenderedPanelDropIndicators();

    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.dropEffect = "move";
      event.dataTransfer.setData("text/plain", "");
    }
  };

  const handleRenderedPanelDragOver = (event) => {
    if (!renderedPanelDragState) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }

    const container = document.getElementById("panelContainer");
    if (!container) {
      return;
    }
    const { dropIndex, targetPanel, placement } = getRenderedPanelDropPosition(
      container,
      event.clientX
    );
    renderedPanelDragState.dropIndex = dropIndex;

    clearRenderedPanelDropIndicators();
    if (targetPanel && placement) {
      targetPanel.classList.add(
        placement === "before" ? "dropBefore" : "dropAfter"
      );
    }
  };

  const handleRenderedPanelDrop = (event) => {
    if (!renderedPanelDragState) {
      return;
    }
    event.preventDefault();
    const fromIndex = renderedPanelDragState.fromIndex;
    const dropIndex =
      renderedPanelDragState.dropIndex !== undefined
        ? renderedPanelDragState.dropIndex
        : fromIndex;
    movePanel(fromIndex, dropIndex);
    endRenderedPanelDrag();
  };

  const handleRenderedPanelDragLeave = (event) => {
    if (!renderedPanelDragState) {
      return;
    }
    const container = document.getElementById("panelContainer");
    const related = event.relatedTarget;
    if (related && container && container.contains(related)) {
      return;
    }
    clearRenderedPanelDropIndicators();
  };

  const handleRenderedPanelDragEnd = () => {
    if (renderedPanelDragState) {
      endRenderedPanelDrag();
    }
  };

  // Set the current panel based off parameter number, within the correct range (0 < # of panels - 1)

    const changeEditingPanel = function (
      panelNumber,
      { suppressFlash = false, preserveSubPanel = false } = {}
    ) {
      resetGroupEditing();
      if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
        return;
      }

      currentlySelectedPanelIndex = clamp(panelNumber, 0, post.panels.length - 1);
      selectedGuideArrowPanelIndex = -1;
      selectedGuideArrowIndex = -1;

      const unhidPanel = unhidePanelForSelection(currentlySelectedPanelIndex);
      if (unhidPanel) {
        getDownloadPanelSelection();
      }

      resetSelectionForPanelChange({ preserveSubPanel });

      formHandler.updateForm();
      redraw();

      if (suppressFlash) {
        return;
      }

        flashElementAfterPostTransform(() => {
          const panelElmt = document.getElementById(
            "panel" + currentlySelectedPanelIndex
          );
          if (!panelElmt) {
            return null;
          }

          return panelElmt.querySelector(".sign");
        });
    };

    const setPanelSpacing = function (value, options = {}) {
      return runWithUndo(() => {
        if (!post) {
          return;
        }
        const parsedValue = parseFloat(value);
          const normalized =
            Number.isFinite(parsedValue) && parsedValue >= 0
              ? Math.min(parsedValue, 10)
              : 0;
        if (post.panelSpacing === normalized) {
          return;
        }
        post.panelSpacing = normalized;
        formHandler.updateForm();
        redraw();
      }, options);
    };

    const setSubpanelGap = (panelIndex, value) => {
      const panel = post.panels[panelIndex];
      if (!panel) return 0;
      const gap = Panel.normalizeSubpanelGap(value);
      if (gap !== Panel.normalizeSubpanelGap(panel.subpanelGap)) {
        runWithUndo(() => {
          panel.subpanelGap = gap;
          redraw({ preserveOtherPanels: true, changedPanelIndex: panelIndex });
        });
      }
      return gap;
    };

    const addSubPanel = function () {
      if (formHandler.blockHighwayOnlyFeature("Adding a subpanel")) return;
      return runWithUndo(() => {
        const sign = getCurrentPanel()?.sign;

        if (!sign || !Array.isArray(sign.subPanels)) {
          return;
        }

        sign.newSubPanel();

        currentlySelectedSubPanelIndex = sign.subPanels.length - 1;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw({ preserveOtherPanels: true, changedPanelIndex: currentlySelectedPanelIndex });
      });
    };

    const removeSubPanel = function (subPanelIndex = currentlySelectedSubPanelIndex) {
      if (formHandler.blockHighwayOnlyFeature("Removing a subpanel")) return;
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        const sign = panel?.sign;

        if (!sign) {
          return;
        }

        const targetIndex = Number(subPanelIndex);

        if (
          targetIndex === GLOBAL_TOP_SUBPANEL_INDEX ||
          targetIndex === GLOBAL_BOTTOM_SUBPANEL_INDEX
        ) {
          const globalPosition = getGlobalBlockPositionFromIndex(targetIndex);
          const globalKey = getGlobalBlockKey(globalPosition);

          delete sign[globalKey];

          if (currentlySelectedSubPanelIndex === targetIndex) {
            currentlySelectedSubPanelIndex =
              Array.isArray(sign.subPanels) && sign.subPanels.length > 0
                ? 0
                : GLOBAL_BOTTOM_SUBPANEL_INDEX;
          }

          currentlySelectedRowIndex = 0;
          currentlySelectedBlockIndex = 0;
          currentlySelectedAPLArrowIndex = 0;

          formHandler.updateForm();
          redraw();
          return;
        }

        if (!Array.isArray(sign.subPanels) || sign.subPanels.length <= 1) {
          return;
        }

        const deleteIndex = clamp(targetIndex, 0, sign.subPanels.length - 1);

        sign.deleteSubPanel(deleteIndex);

        if (currentlySelectedSubPanelIndex === deleteIndex) {
          currentlySelectedSubPanelIndex = clamp(
            deleteIndex,
            0,
            sign.subPanels.length - 1
          );
        } else if (currentlySelectedSubPanelIndex > deleteIndex) {
          currentlySelectedSubPanelIndex--;
        }

        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
      });
    };

  // Duplicate the current subpanel, set the editing to that subpanel, update the form, and redraw.
    const duplicateSubPanel = function () {
      if (formHandler.blockHighwayOnlyFeature("Duplicating a subpanel")) return;
      return runWithUndo(() => {
        const sign = getCurrentPanel()?.sign;

        if (
          !sign ||
          !Array.isArray(sign.subPanels) ||
          currentlySelectedSubPanelIndex < 0 ||
          currentlySelectedSubPanelIndex >= sign.subPanels.length
        ) {
          return;
        }

        const sourceIndex = currentlySelectedSubPanelIndex;

        if (typeof sign.duplicateSubPanel === "function") {
          sign.duplicateSubPanel(sourceIndex);
        } else {
          const sourcePanel = sign.subPanels[sourceIndex];
          const duplicatePanel = new SubPanels({});
          Object.assign(
            duplicatePanel,
            JSON.parse(JSON.stringify(sourcePanel || {}))
          );
          duplicatePanel.blockElements = normalizeGlobalBlockElements(
            duplicatePanel.blockElements
          );
          sign.subPanels.splice(sourceIndex + 1, 0, duplicatePanel);
        }

        currentlySelectedSubPanelIndex = sourceIndex + 1;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
        flashSelectedSubPanel();
      });
    };

    const moveSubPanel = function (fromIndex, toIndex) {
      return runWithUndo(() => {
        const sign = getCurrentPanel()?.sign;

        if (!sign || !Array.isArray(sign.subPanels) || sign.subPanels.length < 2) {
          return;
        }

        const normalizedFrom = clamp(Number(fromIndex), 0, sign.subPanels.length - 1);
        let normalizedTo = clamp(Number(toIndex), 0, sign.subPanels.length);

        if (
          normalizedFrom === normalizedTo ||
          normalizedFrom + 1 === normalizedTo
        ) {
          return;
        }

        const oldOrder = sign.subPanels.slice();
        const selectedSubPanelRef = sign.subPanels[currentlySelectedSubPanelIndex] || null;
        const [movedSubPanel] = sign.subPanels.splice(normalizedFrom, 1);

        if (normalizedTo > normalizedFrom) {
          normalizedTo--;
        }

        sign.subPanels.splice(normalizedTo, 0, movedSubPanel);

        if (Array.isArray(sign.aplArrows)) {
          sign.aplArrows.forEach((arrow) => {
            const oldIndex = clamp(
              typeof arrow.subPanelIndex === "number" ? arrow.subPanelIndex : 0,
              0,
              oldOrder.length - 1
            );
            const subPanelRef = oldOrder[oldIndex];
            const newIndex = sign.subPanels.indexOf(subPanelRef);

            if (newIndex >= 0) {
              arrow.subPanelIndex = newIndex;
            }
          });
        }

        if (selectedSubPanelRef) {
          const updatedSelectedIndex = sign.subPanels.indexOf(selectedSubPanelRef);
          currentlySelectedSubPanelIndex = updatedSelectedIndex >= 0
            ? updatedSelectedIndex
            : clamp(normalizedTo, 0, sign.subPanels.length - 1);
        } else {
          currentlySelectedSubPanelIndex = clamp(normalizedTo, 0, sign.subPanels.length - 1);
        }

        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSubpanelDividerSettings(sign);
        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
        flashSelectedSubPanel();
      });
    };

  // Set the current editing (SUB)panel based off paramter number, within the correct range (0 < # of panels - 1)
    const changeEditingSubPanel = function (subPanelNumber) {
      if (Number(subPanelNumber) !== 0 && formHandler.blockHighwayOnlyFeature("Editing a subpanel")) return;
      resetGroupEditing();
      selectedGuideArrowPanelIndex = -1;
      selectedGuideArrowIndex = -1;
      const sign = getCurrentPanel()?.sign;

      if (!sign) {
        return;
      }

      currentlySelectedSubPanelIndex = clamp(
        subPanelNumber,
        GLOBAL_TOP_SUBPANEL_INDEX,
        Array.isArray(sign.subPanels)
          ? sign.subPanels.length - 1
          : GLOBAL_BOTTOM_SUBPANEL_INDEX
      );

      if (currentlySelectedSubPanelIndex < 0) {
        ensureGlobalBlockElements(
          sign,
          getGlobalBlockPositionFromIndex(currentlySelectedSubPanelIndex)
        );
      }

      currentlySelectedRowIndex = 0;
      currentlySelectedBlockIndex = 0;
      currentlySelectedAPLArrowIndex = 0;

      formHandler.updateForm();
      redraw();
      flashSelectedSubPanel();
    };
    
    const flashSelectedSubPanel = () => {
      flashElementAfterPostTransform(() => {
        const panelElmt = document.getElementById(
          "panel" + currentlySelectedPanelIndex
        );

        if (!panelElmt) {
          return null;
        }

        if (currentlySelectedSubPanelIndex === GLOBAL_TOP_SUBPANEL_INDEX) {
          return panelElmt.querySelector(".globalTop");
        }

        if (currentlySelectedSubPanelIndex === GLOBAL_BOTTOM_SUBPANEL_INDEX) {
          return panelElmt.querySelector(".globalBottom");
        }

        return panelElmt.querySelector(
          `[data-subpanel-index="${currentlySelectedSubPanelIndex}"]`
        );
      });
    };
    
    const isGuideArrowMenuOpen = () => {
      const guideArrowMenu = document.querySelector(".sMModal.guideArrowConfig");

      if (!guideArrowMenu) {
        return false;
      }

      const styles = window.getComputedStyle(guideArrowMenu);

      return styles.display !== "none" && styles.visibility !== "hidden";
    };

    const isAPLMenuOpen = () => {
      const aplTab = document.getElementById("sMAPL");

      if (!aplTab) {
        return false;
      }

      return !aplTab.classList.contains("tabHidden");
    };

    const newExitTabLayoutId = () =>
      globalThis.crypto?.randomUUID?.() ||
      `layout-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const ensureExitTabLayoutIds = (panel) => {
      const subpanelIds = new Set();
      panel.sign?.subPanels?.forEach((subpanel) => {
        if (!subpanel.layoutId || subpanelIds.has(subpanel.layoutId)) {
          subpanel.layoutId = newExitTabLayoutId();
        }
        subpanelIds.add(subpanel.layoutId);
      });
      const tabIds = new Set();
      panel.exitTabs?.forEach((tab) => {
        [tab, ...(tab.nestedExitTabs || [])].forEach((item) => {
          if (!item.layoutId || tabIds.has(item.layoutId)) {
            item.layoutId = newExitTabLayoutId();
          }
          tabIds.add(item.layoutId);

          const hasDragPlacement = !!item.dragSnapAnchor || !!Number(item.dragOffsetRem);
          if (hasDragPlacement && (
            (item.dragLayoutPosition !== undefined && item.dragLayoutPosition !== item.position) ||
            (item !== tab && item.dragParentLayoutPosition !== undefined &&
              item.dragParentLayoutPosition !== tab.position)
          )) {
            item.dragOffsetRem = 0;
            item.dragSnapAnchor = null;
          }
          if (item.dragSnapAnchor || Number(item.dragOffsetRem)) {
            item.dragLayoutPosition = item.position;
            if (item !== tab) item.dragParentLayoutPosition = tab.position;
          } else {
            delete item.dragLayoutPosition;
            delete item.dragParentLayoutPosition;
          }
        });
      });
    };

    const getExitTabAnchorRect = (panelElmt, anchor) => {
      if (anchor?.kind === "panel") {
        return panelElmt.querySelector(":scope > .signContainer > .sign")?.getBoundingClientRect();
      }
      if (anchor?.kind === "subpanel") {
        const target = Array.from(panelElmt.querySelectorAll(".sign .subPanelDisplay"))
          .find((elmt) => elmt.dataset.layoutId === anchor.id);
        return target?.getClientRects().length ? target.getBoundingClientRect() : null;
      }
      if (anchor?.kind === "tab") {
        const target = Array.from(panelElmt.querySelectorAll(".exitTabHolder > .exitTab"))
          .find((elmt) => elmt.dataset.layoutId === anchor.id);
        return target?.getClientRects().length && getComputedStyle(target).visibility === "visible"
          ? target.getBoundingClientRect() : null;
      }
      return null;
    };

    const exitTabAnchorPoint = (rect, point) =>
      point === "left" ? rect.left : point === "right" ? rect.right : (rect.left + rect.right) / 2;

    const getExitTabAnchorPoint = (panelElmt, anchor, rect) => {
      if (anchor.kind === "subpanel" && anchor.seam && anchor.point !== "center") {
        const subpanel = Array.from(panelElmt.querySelectorAll(".sign .subPanelDisplay"))
          .find((elmt) => elmt.dataset.layoutId === anchor.id);
        const divider = anchor.point === "left"
          ? subpanel?.previousElementSibling
          : subpanel?.nextElementSibling;
        if (divider?.classList.contains("subDivider")) {
          const dividerRect = divider.getBoundingClientRect();
          return (dividerRect.left + dividerRect.right) / 2;
        }
      }
      return exitTabAnchorPoint(rect, anchor.point);
    };

    const getAnchoredExitTabLeft = (panelElmt, tabElmt, anchor) => {
      const first = getExitTabAnchorRect(panelElmt, anchor);
      if (!first) return null;
      const second = anchor.between && getExitTabAnchorRect(panelElmt, anchor.between);
      if (anchor.between && !second) return null;
      const target = second
        ? (getExitTabAnchorPoint(panelElmt, anchor, first) +
            getExitTabAnchorPoint(panelElmt, anchor.between, second)) / 2
        : getExitTabAnchorPoint(panelElmt, anchor, first);
      const tabWidth = tabElmt.getBoundingClientRect().width;
      const borderSide = anchor.seam && anchor.self !== "center"
        ? parseFloat(getComputedStyle(tabElmt)[anchor.self === "right"
          ? "borderRightWidth" : "borderLeftWidth"]) / 2 || 0
        : 0;
      const selfPoint = anchor.self === "right"
        ? tabWidth - borderSide
        : anchor.self === "center" ? tabWidth / 2 : borderSide;
      return target - selfPoint;
    };

    const wouldCycleExitTabAnchor = (panelElmt, tabElmt, anchor) => {
      const panel = post.panels[Number(panelElmt.dataset.panelIndex)];
      const byId = new Map();
      panel?.exitTabs?.forEach((tab) => {
        [tab, ...(tab.nestedExitTabs || [])].forEach((item) => byId.set(item.layoutId, item));
      });
      const visited = new Set();
      const pointsToDraggedTab = (target) => {
        if (target?.kind !== "tab") return false;
        if (target.id === tabElmt.dataset.layoutId) return true;
        if (visited.has(target.id)) return false;
        visited.add(target.id);
        const next = byId.get(target.id)?.dragSnapAnchor;
        return next && (pointsToDraggedTab(next) || pointsToDraggedTab(next.between));
      };
      return pointsToDraggedTab(anchor) || pointsToDraggedTab(anchor?.between);
    };

    // Work in rendered coordinates so snapping also follows the post's zoom.
    const resolveExitTabDragPlacement = (
      panelElmt, tabElmt, requestedLeft, snap = true, allowCrossing = false
    ) => {
      const signElmt = panelElmt.querySelector(":scope > .signContainer > .sign");
      if (!signElmt) return { left: requestedLeft, anchor: null };
      const sign = signElmt.getBoundingClientRect();
      const tab = tabElmt.getBoundingClientRect();
      const width = tab.width;
      if (!width || width > sign.width) return { left: tab.left, anchor: null };

      const blockers = Array.from(panelElmt.querySelectorAll(".exitTabHolder > .exitTab"))
        .filter((other) => other !== tabElmt && other.getClientRects().length &&
          getComputedStyle(other).visibility === "visible")
        .map((element) => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 0 && rect.top < tab.bottom - 1 && rect.bottom > tab.top + 1)
        .sort((a, b) => a.rect.left - b.rect.left);

      const allowed = allowCrossing ? [[sign.left, sign.right - width]] : [];
      if (!allowCrossing) {
        let edge = sign.left;
        for (const { rect: other } of blockers) {
          if (other.left - edge >= width) allowed.push([edge, other.left - width]);
          edge = Math.max(edge, other.right);
        }
        if (sign.right - edge >= width) allowed.push([edge, sign.right - width]);
      }
      if (!allowed.length) return { left: tab.left, anchor: null };

      const clampToAllowed = (left) => allowed.reduce((best, range) => {
        const clamped = Math.max(range[0], Math.min(range[1], left));
        return Math.abs(clamped - left) < Math.abs(best - left) ? clamped : best;
      }, allowed[0][0]);
      if (!snap) return { left: clampToAllowed(requestedLeft), anchor: null };

      const candidates = [];
      const addCandidates = (rect, target, element = null) => {
        const leftAnchor = { ...target, point: "left", self: "left",
          ...(element?.previousElementSibling?.classList.contains("subDivider") ? { seam: true } : {}) };
        const rightAnchor = { ...target, point: "right", self: "right",
          ...(element?.nextElementSibling?.classList.contains("subDivider") ? { seam: true } : {}) };
        candidates.push(
          { left: element ? getAnchoredExitTabLeft(panelElmt, tabElmt, leftAnchor) : rect.left,
            anchor: leftAnchor },
          { left: element ? getAnchoredExitTabLeft(panelElmt, tabElmt, rightAnchor) : rect.right - width,
            anchor: rightAnchor },
          { left: (rect.left + rect.right - width) / 2,
            anchor: { ...target, point: "center", self: "center" } }
        );
      };
      addCandidates(sign, { kind: "panel" });
      signElmt.querySelectorAll(".subPanelDisplay").forEach((subpanel) => {
        const rect = subpanel.getBoundingClientRect();
        addCandidates(rect, { kind: "subpanel", id: subpanel.dataset.layoutId }, subpanel);
      });
      blockers.forEach(({ element, rect: other }, index) => {
        const target = { kind: "tab", id: element.dataset.layoutId };
        candidates.push(
          { left: other.left - width, anchor: { ...target, point: "left", self: "right" } },
          { left: other.right, anchor: { ...target, point: "right", self: "left" } },
          { left: (other.left + other.right - width) / 2,
            anchor: { ...target, point: "center", self: "center" } }
        );
        if (index > 0) {
          const previous = blockers[index - 1];
          candidates.push(
            { left: (previous.rect.right + other.left - width) / 2,
              anchor: { kind: "tab", id: previous.element.dataset.layoutId,
                point: "right", self: "center", between: { ...target, point: "left" } } },
            { left: ((previous.rect.left + previous.rect.right + other.left + other.right) / 4) - width / 2,
              anchor: { kind: "tab", id: previous.element.dataset.layoutId,
                point: "center", self: "center", between: { ...target, point: "center" } } }
          );
        }
      });
      const scale = signElmt.offsetWidth ? sign.width / signElmt.offsetWidth : 1;
      const threshold = 10 * scale;
      const nearby = candidates
        .filter(({ left }) => Number.isFinite(left) &&
          allowed.some(([low, high]) => left >= low - 0.5 && left <= high + 0.5))
        .filter(({ anchor }) => !allowCrossing || anchor.kind !== "tab" ||
          anchor.self !== "center" || !!anchor.between)
        .filter(({ anchor }) => !wouldCycleExitTabAnchor(panelElmt, tabElmt, anchor))
        .filter(({ left }) => Math.abs(left - requestedLeft) <= threshold)
        .sort((a, b) => Math.abs(a.left - requestedLeft) - Math.abs(b.left - requestedLeft))[0];
      return nearby
        ? { left: clampToAllowed(nearby.left), anchor: nearby.anchor }
        : { left: clampToAllowed(requestedLeft), anchor: null };
    };

    const setRenderedExitTabOffset = (holder, offset) => {
      holder.style.translate = offset ? `${offset}rem 0` : "";
      holder.dataset.dragOffsetRem = String(offset);
      const container = holder.closest(".exitTabContainer");
      if (container) {
        container.classList.toggle("hasDraggedExitTab",
          Array.from(container.querySelectorAll(".exitTabHolder"))
            .some((item) => Number(item.dataset.dragOffsetRem || 0) !== 0));
      }
    };

    const getExitTabRemPixels = (tabElmt) => {
      const rect = tabElmt.getBoundingClientRect();
      const scale = tabElmt.offsetWidth ? rect.width / tabElmt.offsetWidth : 1;
      return (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * scale;
    };

    const moveRenderedExitTabToLeft = (holder, tabElmt, tab, left) => {
      const rect = tabElmt.getBoundingClientRect();
      if (Math.abs(left - rect.left) < 0.05) return false;
      tab.dragOffsetRem = Math.round(((Number(tab.dragOffsetRem) || 0) +
        (left - rect.left) / getExitTabRemPixels(tabElmt)) * 10000) / 10000;
      setRenderedExitTabOffset(holder, tab.dragOffsetRem);
      return true;
    };

    // Older saved tabs have a numeric drag offset but no stored snap target.
    // Adopt a target only when that saved position already lines up closely.
    const adoptNearbyExitTabAnchors = (panelElmt, panel) => {
      panelElmt.querySelectorAll(".exitTabHolder > .exitTab.draggableExitTab").forEach((tabElmt) => {
        const holder = tabElmt.parentElement;
        const parentTab = panel.exitTabs[Number(holder.dataset.exitTabIndex)];
        const nestedIndex = Number(holder.dataset.nestedExitTabIndex);
        const tab = nestedIndex >= 0 ? parentTab?.nestedExitTabs?.[nestedIndex] : parentTab;
        if (!tab || Object.prototype.hasOwnProperty.call(tab, "dragSnapAnchor") ||
            !Number(tab.dragOffsetRem) ||
            !tabElmt.getClientRects().length ||
            getComputedStyle(tabElmt).visibility !== "visible") return;
        const rect = tabElmt.getBoundingClientRect();
        const placement = resolveExitTabDragPlacement(panelElmt, tabElmt, rect.left);
        const scale = tabElmt.offsetWidth ? rect.width / tabElmt.offsetWidth : 1;
        tab.dragSnapAnchor = placement.anchor &&
          Math.abs(placement.left - rect.left) <= 5 * scale
          ? placement.anchor : null;
      });
    };

    const syncExitTabFaceWidth = (panelElmt) => {
      const firstTab = panelElmt.querySelector(":scope > .exitTabContainer[data-panel-width-source]");
      const face = panelElmt.querySelector(":scope > .signContainer");
      if (!firstTab?.offsetWidth || !face) return;

      // A full or wide tab can stretch with the face. Measure its own
      // content so a previous face width cannot become its new minimum.
      const stretched = firstTab.matches(".full, .wide");
      const widthStyle = firstTab.style.width;
      if (stretched) firstTab.style.width = "max-content";
      const fullLeft = firstTab.querySelector(".exitTab.fullLeft:is(.edge, .full)");
      const fullLeftWidth = fullLeft ? parseFloat(getComputedStyle(fullLeft).width) || 0 : 0;
      const minimum = fullLeftWidth && !firstTab.classList.contains("hasNestedExitTabs")
        ? fullLeftWidth
        : Math.max(firstTab.clientWidth, fullLeftWidth);
      if (stretched) firstTab.style.width = widthStyle;

      // Leave the face free to grow when its text or images finish loading.
      const value = `${minimum}px`;
      if (face.style.getPropertyValue("--exitTabPanelMinWidth") !== value) {
        face.style.setProperty("--exitTabPanelMinWidth", value);
      }
      const sign = face.querySelector(":scope > .sign");
      if (sign) {
        face.classList.toggle("exitTabCutsTopRight",
          sign.classList.contains("exitTabCutsTopRight") ||
          !!fullLeft?.classList.contains("fullLeftJoinsPanel") &&
          Math.abs(fullLeft.offsetWidth - sign.offsetWidth) <= 1);
      }
    };

    const applyRenderedExitTabAnchors = (panelElmt, panel) => {
      if (!panelElmt.isConnected || panelElmt.dataset.exitTabDragActive === "true") return;
      const tabs = Array.from(panelElmt.querySelectorAll(".exitTabHolder > .exitTab.draggableExitTab"));
      const byId = new Map(tabs.map((element) => [element.dataset.layoutId, element]));
      const completed = new Set();
      const visiting = new Set();
      const signRect = panelElmt.querySelector(":scope > .signContainer > .sign")?.getBoundingClientRect();
      const apply = (tabElmt) => {
        if (completed.has(tabElmt) || visiting.has(tabElmt)) return;
        visiting.add(tabElmt);
        const holder = tabElmt.parentElement;
        const parentTab = panel.exitTabs[Number(holder.dataset.exitTabIndex)];
        const nestedIndex = Number(holder.dataset.nestedExitTabIndex);
        const tab = nestedIndex >= 0 ? parentTab?.nestedExitTabs?.[nestedIndex] : parentTab;
        const anchor = tab?.dragSnapAnchor;
        if (anchor && tabElmt.getClientRects().length &&
            getComputedStyle(tabElmt).visibility === "visible") {
          if (anchor.kind === "subpanel" && (anchor.point === "left" || anchor.point === "right")) {
            anchor.seam = true;
          }
          for (const target of [anchor, anchor.between].filter(Boolean)) {
            const dependency = target.kind === "tab" ? byId.get(target.id) : null;
            if (dependency && dependency !== tabElmt && !visiting.has(dependency)) apply(dependency);
          }
          const desiredLeft = getAnchoredExitTabLeft(panelElmt, tabElmt, anchor);
          if (desiredLeft !== null) {
            const rect = tabElmt.getBoundingClientRect();
            // Move all anchors to their new positions before collision checks.
            // Otherwise a tab can be blocked by a neighbor's old position.
            const safeLeft = signRect && rect.width <= signRect.width
              ? Math.max(signRect.left, Math.min(signRect.right - rect.width, desiredLeft))
              : rect.left;
            if (Math.abs(safeLeft - rect.left) >= 0.05) {
              const offset = Math.round(((Number(tab.dragOffsetRem) || 0) +
                (safeLeft - rect.left) / getExitTabRemPixels(tabElmt)) * 10000) / 10000;
              tab.dragOffsetRem = offset;
              setRenderedExitTabOffset(holder, offset);
            }
          }
        }
        visiting.delete(tabElmt);
        completed.add(tabElmt);
      };
      tabs.forEach(apply);
      // A changed alignment can shift an unanchored tab beyond the sign too.
      // Bring every visible tab inside before resolving collisions between tabs.
      tabs.forEach((tabElmt) => {
        const holder = tabElmt.parentElement;
        const parentTab = panel.exitTabs[Number(holder.dataset.exitTabIndex)];
        const nestedIndex = Number(holder.dataset.nestedExitTabIndex);
        const tab = nestedIndex >= 0 ? parentTab?.nestedExitTabs?.[nestedIndex] : parentTab;
        if (!tab || !signRect || !tabElmt.getClientRects().length ||
            getComputedStyle(tabElmt).visibility !== "visible") return;
        const rect = tabElmt.getBoundingClientRect();
        if (rect.width > signRect.width) return;
        const boundedLeft = Math.max(signRect.left, Math.min(signRect.right - rect.width, rect.left));
        if (Math.abs(boundedLeft - rect.left) > 1) {
          moveRenderedExitTabToLeft(holder, tabElmt, tab, boundedLeft);
          tab.dragLayoutPosition = tab.position;
          if (nestedIndex >= 0) tab.dragParentLayoutPosition = parentTab.position;
        }
      });
      for (let pass = 0; pass < tabs.length; pass++) {
        let changed = false;
        tabs.forEach((tabElmt) => {
          const holder = tabElmt.parentElement;
          const parentTab = panel.exitTabs[Number(holder.dataset.exitTabIndex)];
          const nestedIndex = Number(holder.dataset.nestedExitTabIndex);
          const tab = nestedIndex >= 0 ? parentTab?.nestedExitTabs?.[nestedIndex] : parentTab;
          if (!tab || !tabElmt.getClientRects().length ||
              getComputedStyle(tabElmt).visibility !== "visible") return;
          const rect = tabElmt.getBoundingClientRect();
          const safeLeft = resolveExitTabDragPlacement(panelElmt, tabElmt, rect.left, false).left;
          if (Math.abs(safeLeft - rect.left) < (tab.dragSnapAnchor ? 0.05 : 0.5)) return;
          if (moveRenderedExitTabToLeft(holder, tabElmt, tab, safeLeft)) {
            changed = true;
            tab.dragLayoutPosition = tab.position;
            if (nestedIndex >= 0) tab.dragParentLayoutPosition = parentTab.position;
          }
        });
        if (!changed) break;
      }

      // Two tabs can overlap so much that neither has a free interval on its
      // own. Pack that row together when their combined width fits the sign.
      if (signRect) {
        const visible = tabs.filter((element) => element.getClientRects().length &&
          getComputedStyle(element).visibility === "visible");
        const bands = [];
        visible.forEach((element) => {
          const rect = element.getBoundingClientRect();
          const band = bands.find((item) => rect.top < item.bottom - 1 &&
            rect.bottom > item.top + 1);
          if (band) {
            band.tabs.push(element);
            band.top = Math.min(band.top, rect.top);
            band.bottom = Math.max(band.bottom, rect.bottom);
          } else {
            bands.push({ tabs: [element], top: rect.top, bottom: rect.bottom });
          }
        });
        bands.forEach(({ tabs: bandTabs }) => {
          if (bandTabs.length < 2) return;
          const positions = bandTabs.map((element) => ({
            element, rect: element.getBoundingClientRect(), left: element.getBoundingClientRect().left,
          })).sort((a, b) => a.left - b.left);
          const totalWidth = positions.reduce((sum, item) => sum + item.rect.width, 0);
          if (totalWidth > signRect.width + 0.5) return;
          let right = signRect.left;
          positions.forEach((item) => {
            item.left = Math.max(right, Math.min(item.left, signRect.right - item.rect.width));
            right = item.left + item.rect.width;
          });
          if (right > signRect.right) {
            right = signRect.right;
            for (let i = positions.length - 1; i >= 0; i--) {
              positions[i].left = Math.min(positions[i].left, right - positions[i].rect.width);
              right = positions[i].left;
            }
          }
          positions.forEach(({ element, left }) => {
            const holder = element.parentElement;
            const parentTab = panel.exitTabs[Number(holder.dataset.exitTabIndex)];
            const nestedIndex = Number(holder.dataset.nestedExitTabIndex);
            const tab = nestedIndex >= 0 ? parentTab?.nestedExitTabs?.[nestedIndex] : parentTab;
            if (tab && moveRenderedExitTabToLeft(holder, element, tab, left)) {
              tab.dragLayoutPosition = tab.position;
              if (nestedIndex >= 0) tab.dragParentLayoutPosition = parentTab.position;
            }
          });
        });
      }
      if (panel.outerBorder === true) PanelBorders.refreshAll(panelElmt);
    };

    let exitTabAnchorObservers = [];
    const watchRenderedExitTabAnchors = (panelElmt, panel) => {
      if (!panelElmt.querySelector(".exitTab.draggableExitTab, [data-panel-width-source]")) return;
      let frame = 0;
      const schedule = () => {
        if (frame || !panelElmt.isConnected) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!panelElmt.isConnected) return;
          syncExitTabFaceWidth(panelElmt);
          applyRenderedExitTabAnchors(panelElmt, panel);
        });
      };
      if (typeof ResizeObserver === "function") {
        const observer = new ResizeObserver(schedule);
        [panelElmt, ...panelElmt.querySelectorAll(".sign, .subPanelDisplay, .exitTab, [data-panel-width-source]")]
          .forEach((element) => observer.observe(element));
        exitTabAnchorObservers.push(observer);
      }
      document.fonts?.ready?.then(schedule).catch(() => {});
    };

    const getExitTabDragPeers = (panelElmt, tabElmt) => {
      const draggedRect = tabElmt.getBoundingClientRect();
      return Array.from(panelElmt.querySelectorAll(".exitTabHolder > .exitTab.draggableExitTab"))
        .filter((element) => element.getClientRects().length &&
          getComputedStyle(element).visibility === "visible")
        .map((element) => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ rect }) => rect.top < draggedRect.bottom - 1 &&
          rect.bottom > draggedRect.top + 1)
        .sort((a, b) => a.rect.left - b.rect.left);
    };

    const settleDraggedExitTabOrder = (panelElmt, tabElmt, exitTab, initialPeers) => {
      const panel = post.panels[Number(panelElmt.dataset.panelIndex)];
      const signElmt = panelElmt.querySelector(":scope > .signContainer > .sign");
      if (!panel || !signElmt) return;
      const signRect = signElmt.getBoundingClientRect();
      const draggedRect = tabElmt.getBoundingClientRect();
      const originalIndex = initialPeers.findIndex(({ element }) => element === tabElmt);
      const others = initialPeers.filter(({ element }) => element !== tabElmt &&
        element.isConnected && element.getClientRects().length);
      if (originalIndex < 0 || !others.length) {
        const placement = resolveExitTabDragPlacement(panelElmt, tabElmt, draggedRect.left);
        moveRenderedExitTabToLeft(tabElmt.parentElement, tabElmt, exitTab, placement.left);
        exitTab.dragSnapAnchor = placement.anchor;
        applyRenderedExitTabAnchors(panelElmt, panel);
        return;
      }

      const center = draggedRect.left + draggedRect.width / 2;
      const nextIndex = others.filter(({ rect }) => center > rect.left + rect.width / 2).length;
      if (nextIndex !== originalIndex) {
        const ordered = others.slice();
        ordered.splice(nextIndex, 0, { element: tabElmt, rect: draggedRect });
        const totalWidth = ordered.reduce((sum, entry) => sum + entry.rect.width, 0);
        if (totalWidth <= signRect.width + 0.5) {
          const slots = initialPeers.map(({ rect }) => rect.left);
          const positions = ordered.map((entry, index) => ({
            element: entry.element,
            width: entry.rect.width,
            left: entry.element === tabElmt ? draggedRect.left : slots[index],
          }));
          let right = signRect.left;
          positions.forEach((entry) => {
            entry.left = Math.max(right, Math.min(entry.left, signRect.right - entry.width));
            right = entry.left + entry.width;
          });
          if (right > signRect.right) {
            right = signRect.right;
            for (let i = positions.length - 1; i >= 0; i--) {
              positions[i].left = Math.min(positions[i].left, right - positions[i].width);
              right = positions[i].left;
            }
          }
          positions.forEach(({ element, left }) => {
            const holder = element.parentElement;
            const parentTab = panel.exitTabs[Number(holder.dataset.exitTabIndex)];
            const nestedIndex = Number(holder.dataset.nestedExitTabIndex);
            const tab = nestedIndex >= 0 ? parentTab?.nestedExitTabs?.[nestedIndex] : parentTab;
            if (!tab || !moveRenderedExitTabToLeft(holder, element, tab, left)) return;
            tab.dragSnapAnchor = null;
            tab.dragLayoutPosition = tab.position;
            if (nestedIndex >= 0) tab.dragParentLayoutPosition = parentTab.position;
          });
          exitTab.dragSnapAnchor = null;
        }
      }

      const placement = resolveExitTabDragPlacement(
        panelElmt, tabElmt, tabElmt.getBoundingClientRect().left
      );
      moveRenderedExitTabToLeft(tabElmt.parentElement, tabElmt, exitTab, placement.left);
      exitTab.dragSnapAnchor = placement.anchor;
      applyRenderedExitTabAnchors(panelElmt, panel);
    };

    const shouldDragPanelFromAccessory = (panelElmt, event) =>
      window.SignMakerMobile?.active || (panelElmt.classList.contains("panelDragHandle") && !event.altKey);

    const bindRenderedExitTabDrag = (panelElmt, holder, tabElmt, exitTab) => {
      if (!panelElmt || !holder || !tabElmt || !exitTab || exitTab.caStyle === true || exitTab.variant === "California") return;
      if (exitTab.variant === "Full Left") return;
      tabElmt.classList.add("draggableExitTab");
      const initialOffset = Number(exitTab.dragOffsetRem) || 0;
      setRenderedExitTabOffset(holder, initialOffset);

      let suppressClick = false;
      holder.addEventListener("click", (event) => {
        if (!suppressClick) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressClick = false;
      }, true);
      tabElmt.addEventListener("dragstart", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      tabElmt.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || shouldDragPanelFromAccessory(panelElmt, event)) return;
        const signElmt = panelElmt.querySelector(":scope > .signContainer > .sign");
        if (!signElmt) return;
        const startRect = tabElmt.getBoundingClientRect();
        if (startRect.width >= signElmt.getBoundingClientRect().width - 1) return;
        event.stopPropagation();
        const startX = event.clientX;
        const initialPeers = getExitTabDragPeers(panelElmt, tabElmt);
        const previousZIndex = holder.style.zIndex;
        const dragContainer = holder.closest(".exitTabContainer");
        const previousContainerZIndex = dragContainer?.style.zIndex;
        const startOffset = Number(exitTab.dragOffsetRem) || 0;
        const startAnchor = exitTab.dragSnapAnchor || null;
        const startLayoutPosition = exitTab.dragLayoutPosition;
        const startParentLayoutPosition = exitTab.dragParentLayoutPosition;
        const scale = tabElmt.offsetWidth ? startRect.width / tabElmt.offsetWidth : 1;
        const remPixels = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * scale;
        const wasPanelDraggable = panelElmt.draggable;
        panelElmt.draggable = false;
        tabElmt.setPointerCapture(event.pointerId);
        let moved = false;

        const finish = (endEvent, cancelled) => {
          endEvent.stopPropagation();
          tabElmt.removeEventListener("pointermove", move);
          tabElmt.removeEventListener("pointerup", up);
          tabElmt.removeEventListener("pointercancel", cancel);
          if (tabElmt.hasPointerCapture(endEvent.pointerId)) tabElmt.releasePointerCapture(endEvent.pointerId);
          panelElmt.draggable = wasPanelDraggable;
          if (!moved) return;
          delete panelElmt.dataset.exitTabDragActive;
          window.SignMakerDragFeedback?.end();
          tabElmt.classList.remove("draggingExitTab");
          holder.style.zIndex = previousZIndex;
          if (dragContainer) dragContainer.style.zIndex = previousContainerZIndex;
          if (cancelled) {
            exitTab.dragOffsetRem = startOffset;
            exitTab.dragSnapAnchor = startAnchor;
            if (startLayoutPosition === undefined) delete exitTab.dragLayoutPosition;
            else exitTab.dragLayoutPosition = startLayoutPosition;
            if (startParentLayoutPosition === undefined) delete exitTab.dragParentLayoutPosition;
            else exitTab.dragParentLayoutPosition = startParentLayoutPosition;
            setRenderedExitTabOffset(holder, startOffset);
            applyRenderedExitTabAnchors(panelElmt, post.panels[Number(panelElmt.dataset.panelIndex)]);
          } else {
            suppressClick = true;
            setTimeout(() => { suppressClick = false; }, 0);
            settleDraggedExitTabOrder(panelElmt, tabElmt, exitTab, initialPeers);
            schedulePanelBorderGradientUpdate(panelElmt);
          }
          endUndoableChange();
        };
        const move = (moveEvent) => {
          if (moveEvent.pointerId !== event.pointerId) return;
          moveEvent.preventDefault();
          moveEvent.stopPropagation();
          if (!moved && Math.abs(moveEvent.clientX - startX) < 3) return;
          if (!moved) {
            moved = true;
            beginUndoableChange();
            panelElmt.dataset.exitTabDragActive = "true";
            tabElmt.classList.add("draggingExitTab");
            window.SignMakerDragFeedback?.begin([tabElmt]);
            holder.style.zIndex = "5";
            if (dragContainer) dragContainer.style.zIndex = "4";
          }
          const placement = resolveExitTabDragPlacement(
            panelElmt, tabElmt, startRect.left + moveEvent.clientX - startX,
            true, true
          );
          const offset = Math.round((startOffset + (placement.left - startRect.left) / remPixels) * 10000) / 10000;
          exitTab.dragOffsetRem = offset;
          exitTab.dragSnapAnchor = placement.anchor;
          exitTab.dragLayoutPosition = exitTab.position;
          const parentTab = post.panels[Number(panelElmt.dataset.panelIndex)]
            ?.exitTabs?.[Number(holder.dataset.exitTabIndex)];
          if (parentTab && parentTab !== exitTab) {
            exitTab.dragParentLayoutPosition = parentTab.position;
          }
          setRenderedExitTabOffset(holder, offset);
          if (panelElmt.classList.contains("hasPanelOuterBorder")) PanelBorders.refreshAll(panelElmt);
        };
        const up = (upEvent) => finish(upEvent, false);
        const cancel = (cancelEvent) => finish(cancelEvent, true);
        tabElmt.addEventListener("pointermove", move);
        tabElmt.addEventListener("pointerup", up);
        tabElmt.addEventListener("pointercancel", cancel);
      });
    };
    
    const selectRenderedPanelArea = ({
      panelIndex,
      subPanelIndex = 0,
      rowIndex = 0,
      blockIndex = 0,
      exitTabIndex = null,
      nestedExitTabIndex = -1,
      menu = "subpanel",
      guideMode = null,
      groupPath = [],
      flashTarget = null,
      suppressRedraw = false,
      deferMenu = false,
    } = {}) => {
      const elementOnly = menu === 'subpanel' && panelIndex === currentlySelectedPanelIndex &&
        Number(subPanelIndex) === currentlySelectedSubPanelIndex &&
        JSON.stringify(groupPath) === JSON.stringify(currentlyEditingGroupPath);
      const selectedPanelIndex = clamp(panelIndex, 0, post.panels.length - 1);
      currentlySelectedPanelIndex = selectedPanelIndex;
      selectedGuideArrowPanelIndex = menu === "guideArrows" ? selectedPanelIndex : -1;
      if (menu !== "guideArrows") selectedGuideArrowIndex = -1;

      const selectedPanel = getCurrentPanel();
      const subPanelCount = selectedPanel?.sign?.subPanels?.length || 0;

      const requestedSubPanelIndex = selectedPanel?.warningDiamond ? 0 : Number(subPanelIndex);
      if (
        requestedSubPanelIndex === GLOBAL_TOP_SUBPANEL_INDEX ||
        requestedSubPanelIndex === GLOBAL_BOTTOM_SUBPANEL_INDEX
      ) {
        currentlySelectedSubPanelIndex = requestedSubPanelIndex;
        ensureGlobalBlockElements(
          selectedPanel.sign,
          getGlobalBlockPositionFromIndex(requestedSubPanelIndex)
        );
      } else {
        currentlySelectedSubPanelIndex = clamp(
          Number.isFinite(requestedSubPanelIndex) ? requestedSubPanelIndex : 0,
          0,
          Math.max(0, subPanelCount - 1)
        );
      }

      currentlyEditingGroupPath = groupPath.map(segment => ({ ...segment }));
      groupEditingContextKey = currentlySelectedPanelIndex + ":" + currentlySelectedSubPanelIndex;
      const selectedTarget = getCurrentSubPanel();
      const selectedRows = selectedTarget?.blockElements?.rows || [];
      const requestedRowIndex = Number(rowIndex);
      currentlySelectedRowIndex = clamp(
        Number.isFinite(requestedRowIndex) ? requestedRowIndex : 0,
        0,
        Math.max(0, selectedRows.length - 1)
      );
      const selectedBlocks = selectedRows[currentlySelectedRowIndex] || [];
      const requestedBlockIndex = Number(blockIndex);
      currentlySelectedBlockIndex = clamp(
        Number.isFinite(requestedBlockIndex) ? requestedBlockIndex : 0,
        0,
        Math.max(0, selectedBlocks.length - 1)
      );

      if (exitTabIndex !== null && selectedPanel?.exitTabs?.length) {
        currentlySelectedExitTabIndex = clamp(
          exitTabIndex,
          0,
          selectedPanel.exitTabs.length - 1
        );

        const selectedExitTab = selectedPanel.exitTabs[currentlySelectedExitTabIndex];
        const nestedTabs = Array.isArray(selectedExitTab?.nestedExitTabs)
          ? selectedExitTab.nestedExitTabs
          : [];
        const requestedNestedExitTabIndex = Number(nestedExitTabIndex);
        currentlySelectedNestedExitTabIndex =
          Number.isFinite(requestedNestedExitTabIndex) &&
          requestedNestedExitTabIndex >= 0 &&
          nestedTabs.length > 0
            ? clamp(requestedNestedExitTabIndex, 0, nestedTabs.length - 1)
            : -1;
      }

      formHandler.updateForm({ elementOnly });

      if (!deferMenu && menu === "exitTabs" &&
          typeof formHandler.ensureExitTabMenuOpen === "function") {
        formHandler.ensureExitTabMenuOpen();
      } else if (!deferMenu && menu === "guideArrows" &&
          typeof formHandler.ensureGuideArrowMenuOpen === "function") {
        const mode =
          guideMode ||
          (selectedPanel?.sign?.arrowMode === "apl" ? "apl" : "standard");

        formHandler.ensureGuideArrowMenuOpen(mode);
      } else if (!deferMenu && menu === "subpanel" &&
          typeof formHandler.ensureSubpanelMenuOpen === "function") {
        formHandler.ensureSubpanelMenuOpen();
      }

      if (elementOnly) {
        if (flashTarget) flashElementAfterPostTransform(() => flashTarget);
        return;
      }

      if (menu === "guideArrows") {
        stopSelectionFlash?.();
        if (!suppressRedraw) redraw();
        return;
      }

      if (suppressRedraw) {
        if (flashTarget) flashElementAfterPostTransform(() => flashTarget);
        return;
      }

        const flashTargetKind = flashTarget?.matches?.("[data-sign-row][data-sign-block]")
          ? "block"
          : flashTarget?.classList?.contains("blockElementRow")
            ? "row"
            : menu === "exitTabs"
              ? "exitTab"
              : "subpanel";

        const resolveFlashTargetAfterRedraw = () => {
          const panelElmt = document.getElementById("panel" + selectedPanelIndex);

          if (!panelElmt) {
            return null;
          }

          if (flashTargetKind === "exitTab") {
            return panelElmt.querySelector(
              `[data-exit-tab-index="${currentlySelectedExitTabIndex}"][data-nested-exit-tab-index="${currentlySelectedNestedExitTabIndex}"]`
            ) || panelElmt.querySelector(
              `[data-exit-tab-index="${currentlySelectedExitTabIndex}"]`
            ) || panelElmt.querySelector(".exitTabContainer.tabVisible");
          }

          if (flashTargetKind === "block") {
            return panelElmt.querySelector(".selectedRenderedBlockElement");
          }

          if (flashTargetKind === "row") {
            return panelElmt.querySelector(".selectedRenderedBlockRow");
          }

          if (currentlySelectedSubPanelIndex === GLOBAL_TOP_SUBPANEL_INDEX) {
            return panelElmt.querySelector(".globalTop");
          }

          if (currentlySelectedSubPanelIndex === GLOBAL_BOTTOM_SUBPANEL_INDEX) {
            return panelElmt.querySelector(".globalBottom");
          }

          return panelElmt.querySelector(
            `[data-subpanel-index="${currentlySelectedSubPanelIndex}"]`
          );
        };

        redraw();

        if (flashTarget) {
          flashElementAfterPostTransform(resolveFlashTargetAfterRedraw);
        } else {
          flashSelectedSubPanel();
        }
    };

    const getElementVisualScale = (element) => {
      if (!element) {
        return 1;
      }

      const rect = element.getBoundingClientRect();
      const layoutWidth = element.offsetWidth || element.clientWidth || 0;
      const layoutHeight = element.offsetHeight || element.clientHeight || 0;

      const scaleX =
        layoutWidth > 0 && rect.width > 0 ? rect.width / layoutWidth : 1;

      const scaleY =
        layoutHeight > 0 && rect.height > 0 ? rect.height / layoutHeight : scaleX;

      return {
        x: Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1,
        y: Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1,
      };
    };

    let stopSelectionFlash;
    const flashElementAfterPostTransform = targetResolver => {
      stopSelectionFlash?.();
      if (post?.disableFlash) return;

      const overlay = document.createElement("div");
      overlay.className = "flash-selection";
      overlay.style.position = "fixed";
      overlay.style.zIndex = "999999";

      let frame;
      let target;
      let previousRect;
      let startedAt;
      stopSelectionFlash = () => {
        cancelAnimationFrame(frame);
        overlay.remove();
        stopSelectionFlash = null;
      };

      // The editor can move and scale the post after the flash starts.
      const followTarget = timestamp => {
        if (post?.disableFlash || (startedAt !== undefined && timestamp - startedAt >= 500)) {
          stopSelectionFlash();
          return;
        }
        if (!target?.isConnected) {
          target = targetResolver();
          if (!target?.isConnected) {
            stopSelectionFlash();
            return;
          }
          overlay.style.borderRadius = window.getComputedStyle(target).borderRadius || "0.25rem";
        }

        const rect = target.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          stopSelectionFlash();
          return;
        }
        if (rect.left !== previousRect?.left || rect.top !== previousRect?.top ||
            rect.width !== previousRect?.width || rect.height !== previousRect?.height) {
          overlay.style.left = rect.left + "px";
          overlay.style.top = rect.top + "px";
          overlay.style.width = rect.width + "px";
          overlay.style.height = rect.height + "px";
          previousRect = rect;
        }
        if (startedAt === undefined) {
          startedAt = performance.now();
          document.body.appendChild(overlay);
        }
        frame = requestAnimationFrame(followTarget);
      };
      frame = requestAnimationFrame(followTarget);
    };

    const getFreshFlashTarget = ({
      panelIndex = currentlySelectedPanelIndex,
      subPanelIndex = currentlySelectedSubPanelIndex,
      exitTabIndex = null,
      targetType = "subpanel",
    } = {}) => {
      const panelElmt = document.getElementById("panel" + panelIndex);

      if (!panelElmt) {
        return null;
      }

      if (targetType === "panel") {
        return panelElmt;
      }

      if (targetType === "exitTab") {
        return panelElmt.querySelector(
          `.exitTabContainer[data-exit-tab-index="${exitTabIndex ?? 0}"], .exitTabCont[data-exit-tab-index="${exitTabIndex ?? 0}"]`
        );
      }

      if (targetType === "guideArrows") {
        return panelElmt.querySelector(".guideArrows, .aplArrows, .subpanelAplArrows");
      }

      return panelElmt.querySelector(
        `.subPanelDisplay[data-subpanel-index="${subPanelIndex}"]`
      );
    };

  const copyExitTabFormatting = (sourceTab, targetTab) => {
    if (!sourceTab || !targetTab) {
      return targetTab;
    }

    const formattingKeys = [
      "variant",
      "position",
      "width",
      "color",
      "borderThickness",
      "minHeight",
      "fontSize",
      "fontFamily",
      "characterSpacing",
      "horizontalPadding",
      "exitTextSizePercent",
      "exitTextSizePercentVersion",
      "textColor",
      "FHWAFont",
      "showLeft",
      "fullBorder",
      "squareCorners",
      "topOffset",
      "verticalArrangement",
      "caStyle",
      "bilingual",
      "bilingualBottomText",
      "icon",
      "useTextBasedIcon",
      "tollLogoOnly",
      "tollLogoSize",
      "tollLogoSquare",
      "assetHorizontalPadding",
      "assetVerticalPadding",
      "transparent",
      "quebecMarkerSizeRem",
      "quebecMarkerFlipped",
      "normalFontSizeBeforeAsset",
      "nestedTabSpacing",
    ];

    formattingKeys.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(sourceTab, key)) {
        try {
          targetTab[key] = JSON.parse(JSON.stringify(sourceTab[key]));
        } catch (error) {
          targetTab[key] = sourceTab[key];
        }
      }
    });

    return targetTab;
  };

  const getNestedExitTabLimit = () => null;

  const trimNestedExitTabsToLimit = (exitTab) => {
    const limit = getNestedExitTabLimit();
    if (
      limit == null ||
      !exitTab ||
      !Array.isArray(exitTab.nestedExitTabs)
    ) {
      return;
    }

    exitTab.nestedExitTabs.splice(limit);
  };

  // Create a new exit tab, update the form, and redraw.
    const newExitTab = function () {
      if (formHandler.blockHighwayOnlyFeature("Adding an exit tab")) return;
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        if (!panel) {
          return;
        }

        const previousExitTab = Array.isArray(panel.exitTabs) && panel.exitTabs.length
          ? panel.exitTabs[panel.exitTabs.length - 1]
          : null;

        if (typeof formHandler.applyExitTabDefaultProfileToPrototype === "function") {
          formHandler.applyExitTabDefaultProfileToPrototype();
        }

        panel.newExitTab();

        const newTab = panel.exitTabs[panel.exitTabs.length - 1];
        if (newTab) {
          if (typeof formHandler.applyDefaultExitTabProfileToTab === "function") {
            formHandler.applyDefaultExitTabProfileToTab(newTab);
          } else if (previousExitTab) {
            copyExitTabFormatting(previousExitTab, newTab);
          }
          newTab.borderThickness = Panel.getNewLineThickness(panel);
          newTab.number = "";
          newTab.bilingualTopText = "EXIT";
          newTab.nestedExitTabs = [];
        }

        normalizeExitTabAplEdgeAvailabilityForPanel(panel);
        currentlySelectedExitTabIndex = panel.exitTabs.length - 1;
        currentlySelectedNestedExitTabIndex = -1;
        if (typeof formHandler.resetExitTabCurrentProfileSelection === "function") {
          formHandler.resetExitTabCurrentProfileSelection();
        }
        formHandler.updateForm();
        redraw();
      });
    };

  // Create a new nested exit tab within the parent exit tab.
    const newNestExitTab = function () {
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        if (!panel || !panel.exitTabs.length) {
          return;
        }

        const parentExitTab = panel.exitTabs[currentlySelectedExitTabIndex];
        if (!parentExitTab) {
          return;
        }

        if (!Array.isArray(parentExitTab.nestedExitTabs)) {
          parentExitTab.nestedExitTabs = [];
        }

        const nestedLimit = getNestedExitTabLimit();

        if (
          nestedLimit != null &&
          parentExitTab.nestedExitTabs.length >= nestedLimit
        ) {
          currentlySelectedNestedExitTabIndex = Math.max(
            0,
            parentExitTab.nestedExitTabs.length - 1
          );
          formHandler.updateForm();
          redraw();
          return;
        }

        if (typeof ExitTab !== "undefined" && ExitTab.prototype && nestedLimit != null) {
          ExitTab.prototype.maxNested = Math.max(
            nestedLimit,
            Number(ExitTab.prototype.maxNested) || 0
          );
        }

        const nested =
          typeof parentExitTab.nestExitTab === "function"
            ? parentExitTab.nestExitTab()
            : null;

        let createdNested =
          nested || parentExitTab.nestedExitTabs[parentExitTab.nestedExitTabs.length - 1];

        if (!createdNested && typeof ExitTab !== "undefined") {
          createdNested = new ExitTab();
          parentExitTab.nestedExitTabs.push(createdNested);
        }

        if (!createdNested) {
          return;
        }

        copyExitTabFormatting(parentExitTab, createdNested);
        createdNested.borderThickness = Panel.getNewLineThickness(panel);
        createdNested.number = "";
        createdNested.bilingualTopText = "EXIT";
        createdNested.nestedExitTabs = [];
        trimNestedExitTabsToLimit(parentExitTab);
        normalizeExitTabAplEdgeAvailabilityForPanel(panel);

        currentlySelectedNestedExitTabIndex = parentExitTab.nestedExitTabs.length - 1;
        formHandler.updateForm();
        redraw();
      });
    };
    
  // Create a duplicate of the exit tab.
    const duplicateExitTab = function (exitTabIndex = currentlySelectedExitTabIndex) {
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        if (!panel || !panel.exitTabs.length) {
          return;
        }
        exitTabIndex = clamp(exitTabIndex, 0, panel.exitTabs.length - 1);
        panel.duplicateExitTab(exitTabIndex);
        currentlySelectedExitTabIndex = clamp(
          exitTabIndex + 1,
          0,
          panel.exitTabs.length - 1
        );
        currentlySelectedNestedExitTabIndex = -1;
        if (typeof formHandler.resetExitTabCurrentProfileSelection === "function") {
          formHandler.resetExitTabCurrentProfileSelection();
        }
        formHandler.updateForm();
        redraw();
      });
    };

  // Delete the exit tab.
    const removeExitTab = function (exitTabIndex = currentlySelectedExitTabIndex) {
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        if (!panel || !panel.exitTabs.length) {
          return;
        }

        exitTabIndex = clamp(exitTabIndex, 0, panel.exitTabs.length - 1);
        panel.deleteExitTab(exitTabIndex);

        if (!panel.exitTabs.length) {
          panel.newExitTab();
          currentlySelectedExitTabIndex = 0;
        } else {
          currentlySelectedExitTabIndex = clamp(
            exitTabIndex,
            0,
            panel.exitTabs.length - 1
          );
        }

        currentlySelectedNestedExitTabIndex = -1;
        formHandler.updateForm();
        redraw();
      });
    };

  // Delete the exit tab within the parent exitTab
    const deleteNestExitTab = function (
      nestExitTabIndex = currentlySelectedNestedExitTabIndex
    ) {
      return runWithUndo(() => {
        const exitTab = getCurrentPanel().exitTabs[currentlySelectedExitTabIndex];
        if (!exitTab || !exitTab.nestedExitTabs.length) {
          return;
        }

        nestExitTabIndex = clamp(
          nestExitTabIndex,
          0,
          exitTab.nestedExitTabs.length - 1
        );

        exitTab.deleteNestExitTab(nestExitTabIndex);

        if (exitTab.nestedExitTabs.length === 0) {
          currentlySelectedNestedExitTabIndex = -1;
        } else {
          currentlySelectedNestedExitTabIndex = Math.min(
            nestExitTabIndex,
            exitTab.nestedExitTabs.length - 1
          );
        }

        formHandler.updateForm();
        redraw();
      });
    };
    
    const moveExitTab = function (fromIndex, toIndex) {
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        if (!panel || !panel.exitTabs || panel.exitTabs.length < 2) {
          return;
        }

        const exitTabs = panel.exitTabs;
        const maxIndex = exitTabs.length - 1;
        const normalizedFrom = clamp(fromIndex, 0, maxIndex);
        let normalizedTo = clamp(toIndex, 0, exitTabs.length);

        if (
          normalizedTo === normalizedFrom ||
          normalizedTo === normalizedFrom + 1
        ) {
          return;
        }

        const [movedExitTab] = exitTabs.splice(normalizedFrom, 1);
        if (!movedExitTab) {
          return;
        }

        if (normalizedTo > normalizedFrom) {
          normalizedTo--;
        }

        normalizedTo = clamp(normalizedTo, 0, exitTabs.length);
        exitTabs.splice(normalizedTo, 0, movedExitTab);

        currentlySelectedExitTabIndex = normalizedTo;
        currentlySelectedNestedExitTabIndex = -1;
        formHandler.updateForm();
        redraw();
      });
    };

    const moveNestedExitTab = function (parentIndex, fromIndex, toIndex) {
      const panel = getCurrentPanel();
      if (!panel || !Array.isArray(panel.exitTabs)) {
        return;
      }

      const rawParentIndex = Number(parentIndex);
      if (!Number.isFinite(rawParentIndex)) {
        return;
      }

      const normalizedParentIndex = clamp(
        rawParentIndex,
        0,
        panel.exitTabs.length - 1
      );
      const parentExitTab = panel.exitTabs[normalizedParentIndex];
      const nestedExitTabs = Array.isArray(parentExitTab?.nestedExitTabs)
        ? parentExitTab.nestedExitTabs
        : [];

      if (nestedExitTabs.length < 2) {
        return;
      }

      const rawFromIndex = Number(fromIndex);
      const rawToIndex = Number(toIndex);
      if (!Number.isFinite(rawFromIndex) || !Number.isFinite(rawToIndex)) {
        return;
      }

      const maxIndex = nestedExitTabs.length - 1;
      const normalizedFrom = clamp(rawFromIndex, 0, maxIndex);
      let normalizedTo = clamp(rawToIndex, 0, nestedExitTabs.length);

      if (
        normalizedTo === normalizedFrom ||
        normalizedTo === normalizedFrom + 1
      ) {
        return;
      }

      const selectedNestedTab =
        currentlySelectedExitTabIndex === normalizedParentIndex &&
        currentlySelectedNestedExitTabIndex >= 0
          ? nestedExitTabs[currentlySelectedNestedExitTabIndex]
          : null;

      const [movedNestedTab] = nestedExitTabs.splice(normalizedFrom, 1);
      if (!movedNestedTab) {
        return;
      }

      if (normalizedTo > normalizedFrom) {
        normalizedTo--;
      }

      normalizedTo = clamp(normalizedTo, 0, nestedExitTabs.length);
      nestedExitTabs.splice(normalizedTo, 0, movedNestedTab);

      currentlySelectedExitTabIndex = normalizedParentIndex;
      if (selectedNestedTab) {
        const selectedIndex = nestedExitTabs.indexOf(selectedNestedTab);
        currentlySelectedNestedExitTabIndex = selectedIndex >= 0 ? selectedIndex : normalizedTo;
      } else {
        currentlySelectedNestedExitTabIndex = normalizedTo;
      }

      formHandler.updateForm();
      redraw();
    };

    const moveExitTabWithinRow = function (parentIndex, fromFlatIndex, toIndex) {
      const panel = getCurrentPanel();
      if (!panel || !Array.isArray(panel.exitTabs)) {
        return;
      }

      const rawParentIndex = Number(parentIndex);
      const rawFromIndex = Number(fromFlatIndex);
      const rawToIndex = Number(toIndex);

      if (
        !Number.isFinite(rawParentIndex) ||
        !Number.isFinite(rawFromIndex) ||
        !Number.isFinite(rawToIndex)
      ) {
        return;
      }

      const normalizedParentIndex = clamp(
        rawParentIndex,
        0,
        panel.exitTabs.length - 1
      );
      const parentExitTab = panel.exitTabs[normalizedParentIndex];
      if (!parentExitTab) {
        return;
      }

      const nestedExitTabs = Array.isArray(parentExitTab.nestedExitTabs)
        ? parentExitTab.nestedExitTabs
        : [];
      const rowTabs = [parentExitTab, ...nestedExitTabs];

      if (rowTabs.length < 2) {
        return;
      }

      const normalizedFrom = clamp(rawFromIndex, 0, rowTabs.length - 1);
      let normalizedTo = clamp(rawToIndex, 0, rowTabs.length);

      if (
        normalizedTo === normalizedFrom ||
        normalizedTo === normalizedFrom + 1
      ) {
        return;
      }

      const selectedTab =
        currentlySelectedExitTabIndex === normalizedParentIndex
          ? currentlySelectedNestedExitTabIndex >= 0
            ? nestedExitTabs[currentlySelectedNestedExitTabIndex]
            : parentExitTab
          : null;

      const [movedTab] = rowTabs.splice(normalizedFrom, 1);
      if (!movedTab) {
        return;
      }

      if (normalizedTo > normalizedFrom) {
        normalizedTo--;
      }

      normalizedTo = clamp(normalizedTo, 0, rowTabs.length);
      rowTabs.splice(normalizedTo, 0, movedTab);

      rowTabs.forEach((tab) => {
        if (tab && typeof tab === "object") {
          tab.nestedExitTabs = [];
        }
      });

      const nextParentTab = rowTabs[0];
      const nextNestedTabs = rowTabs.slice(1);
      nextParentTab.nestedExitTabs = nextNestedTabs;
      panel.exitTabs[normalizedParentIndex] = nextParentTab;

      if (selectedTab) {
        currentlySelectedExitTabIndex = normalizedParentIndex;
        const selectedFlatIndex = rowTabs.indexOf(selectedTab);
        currentlySelectedNestedExitTabIndex = selectedFlatIndex > 0
          ? selectedFlatIndex - 1
          : -1;
      }

      formHandler.updateForm();
      redraw();
    };

  // Set the current editing exit tab based off paramter number, its child, within the correct range (0 < # of exit Tabs - 1 // Secondary: 0 < # of child exit Tabs)
  const changeEditingExitTab = function (exitTabNumber, nestedExitTabNumber = -1) {
    const panel = getCurrentPanel();

    if (!panel || !Array.isArray(panel.exitTabs) || !panel.exitTabs.length) {
      currentlySelectedExitTabIndex = 0;
      currentlySelectedNestedExitTabIndex = -1;
      formHandler.updateForm();
      return;
    }

    currentlySelectedExitTabIndex = clamp(
      Number(exitTabNumber),
      0,
      panel.exitTabs.length - 1
    );

    const currentExitTab = panel.exitTabs[currentlySelectedExitTabIndex];
    const nestedTabs = Array.isArray(currentExitTab?.nestedExitTabs)
      ? currentExitTab.nestedExitTabs
      : [];

    currentlySelectedNestedExitTabIndex =
      nestedExitTabNumber != null && Number(nestedExitTabNumber) >= 0
        ? clamp(Number(nestedExitTabNumber), 0, nestedTabs.length - 1)
        : -1;

    if (typeof formHandler.resetExitTabCurrentProfileSelection === "function") {
      formHandler.resetExitTabCurrentProfileSelection();
    }
    formHandler.updateForm();
  };

  // Add a new shield to the current panel's sign, update the shield subform, and redraw the sign.
    const newShield = function () {
      return runWithUndo(() => {
        const sign = getCurrentPanel().sign;
        sign.newShield(currentlySelectedSubPanelIndex);
        formHandler.updateShieldSubform();
        redraw();
      });
    };

  // Delete the current shield, update the shield subform, and redraw the sign
    const deleteShield = function (shieldIndex) {
      return runWithUndo(() => {
        const sign = getCurrentPanel().sign;
        sign.deleteShield(shieldIndex, currentlySelectedSubPanelIndex);
        formHandler.updateShieldSubform();
        redraw();
      });
    };

  // Delete all shields of a sign
    const clearShields = function () {
      return runWithUndo(() => {
        const subPanel = getCurrentSubPanel();
        const shields = subPanel.shields;
        const sign = getCurrentPanel().sign;

        while (shields.length > 0) {
          sign.deleteShield(shields.length - 1, currentlySelectedSubPanelIndex);
        }

        formHandler.updateShieldSubform();
        redraw();
      });
    };

  // Duplicate a shield
    const duplicateShield = function (shieldIndex) {
      return runWithUndo(() => {
        const sign = getCurrentPanel().sign;
        sign.duplicateShield(shieldIndex, currentlySelectedSubPanelIndex);
        formHandler.updateShieldSubform();
        redraw();
      });
    };

  const checkSpecialShield = function (shieldIndex, specialShield) {
    const shields = getCurrentSubPanel().shields;
    const shield = shields[shieldIndex];
    const specialShieldType =
      Shield.prototype.specialBannerTypes[shield.type][specialShield];

    if (specialShieldType != undefined) {
      if (shield.routeNumber.length >= specialShieldType) {
        return true;
      }
    }

    return false;
  };

  // Revised Control Panel
  
  const SETTINGS_DEFAULTS_STORAGE_KEY = "signMaker.settingsDefaults";

  const getStoredSettingsDefaultsForNewBlocks = () => {
    try {
      const raw = window.localStorage.getItem(SETTINGS_DEFAULTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      return {};
    }
  };

  const getSettingsDefaultValue = (defaults, key, fallback) => {
    return Object.prototype.hasOwnProperty.call(defaults, key)
      ? defaults[key]
      : fallback;
  };

  const getValidShieldBannerPositionDefault = (value, fallback) => {
    const options = ShieldElement.prototype.blockBannerPositions || [];

    return options.includes(value) ? value : fallback;
  };

  const applyStoredShieldDefaultsToBlock = (blockElement) => {
    if (
      typeof ShieldElement === "undefined" ||
      !(blockElement instanceof ShieldElement)
    ) {
      return blockElement;
    }

    const defaults = getStoredSettingsDefaultsForNewBlocks();

    const defaultShieldBase =
      getSettingsDefaultValue(
        defaults,
        "settingsDefaultsShieldType",
        ShieldElement.prototype.defaultShieldBase || "I"
      ) || ShieldElement.prototype.defaultShieldBase || "I";

    const defaultRouteNumber = getSettingsDefaultValue(
      defaults,
      "settingsDefaultsShieldRouteNumber",
      ""
    );

    const defaultShieldSizeRaw = getSettingsDefaultValue(
      defaults,
      "settingsDefaultsShieldSize",
      ShieldElement.prototype.defaultShieldSize
    );

    const defaultShieldSize = parseFloat(defaultShieldSizeRaw);

    blockElement.shieldBase = defaultShieldBase;
    blockElement.type = defaultShieldBase;
    blockElement.routeNumber =
      defaultRouteNumber === null || defaultRouteNumber === undefined
        ? ""
        : String(defaultRouteNumber);

    if (Number.isFinite(defaultShieldSize) && defaultShieldSize > 0) {
      blockElement.shieldSize = defaultShieldSize;
    }

    blockElement.bannerPosition = getValidShieldBannerPositionDefault(
      getSettingsDefaultValue(defaults, "settingsDefaultsShieldBanner1", "Right"),
      "Right"
    );

    blockElement.bannerPosition2 = getValidShieldBannerPositionDefault(
      getSettingsDefaultValue(defaults, "settingsDefaultsShieldBanner2", "Above"),
      "Above"
    );

    return blockElement;
  };

  const applyStoredShieldDefaultsToCurrentBlock = () => {
    const row =
      getCurrentSubPanel()?.blockElements?.rows?.[currentlySelectedRowIndex];

    if (!Array.isArray(row)) {
      return null;
    }

    return applyStoredShieldDefaultsToBlock(row[currentlySelectedBlockIndex]);
  };
  
    // A panel with its border turned off still gets visible dividers.
    const getNewDividerThickness = () =>
      Panel.getNewLineThickness(getCurrentPanel()) || Panel.defaultBorderThickness;

    const getNewControlElemOptions = (type) =>
      type === "DividerElement" ? { dividerHeight: getNewDividerThickness() } :
      type === "TableElement" ? { dividerThickness: getNewDividerThickness() } :
      type === "ElectronicSignElement" && getCurrentPanel()?.isVms === true ? { glow: false } : {};

    const addControlRow = (blockElems, index, type) =>
      blockElems.addRow(index, type, { elementOptions: getNewControlElemOptions(type) });

    const newRow = (selectedBlock, evt) => {
      return runWithUndo(() => {
        const blockElems = getCurrentSubPanel().blockElements;
        const insertAbove = evt && evt.shiftKey;
        currentlySelectedBlockIndex = 0;
        if (insertAbove) {
          addControlRow(blockElems, currentlySelectedRowIndex, selectedBlock);
        } else {
          addControlRow(blockElems, ++currentlySelectedRowIndex, selectedBlock);
        }
        applyStoredShieldDefaultsToCurrentBlock();
        formHandler.updateForm();
        redraw();
      });
    };

    const dupRow = () => {
      return runWithUndo(() => {
        const blockElems = getCurrentSubPanel().blockElements;
        blockElems.duplicateRow(currentlySelectedRowIndex++);
        formHandler.updateForm();
        redraw();
      });
    };

    const delRow = (deleteIndex = currentlySelectedRowIndex) => {
      const blockElems = getActiveBlockElements();
      if (!Number.isInteger(deleteIndex) || !blockElems?.rows[deleteIndex] ||
          !blockElems.rows.some((row, index) => index !== deleteIndex && row.length)) {
        return null;
      }

      return runWithUndo(() => {
        blockElems.deleteRow(deleteIndex);

        if (deleteIndex < currentlySelectedRowIndex) {
          currentlySelectedRowIndex--;
        } else if (deleteIndex === currentlySelectedRowIndex) {
          currentlySelectedBlockIndex = 0;
        }

        normalizeSelectionForCurrentPost();
        redraw();
        formHandler.updateForm();
        return deleteIndex;
      });
    };
    
    const createPanelRightOfSelected = () => {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels)) {
          return;
        }

        const selectedGroup = getStackedPanelGroupIndices(currentlySelectedPanelIndex);
        const groupEndIndex = selectedGroup.length
          ? selectedGroup[selectedGroup.length - 1] + 1
          : currentlySelectedPanelIndex + 1;
        const insertIndex = clamp(groupEndIndex, 0, post.panels.length);
        const newPanel = createFreshPanelFromDefaults({ clearGlobals: true });

        if (!newPanel) {
          return;
        }

        post.panels.splice(insertIndex, 0, newPanel);

        currentlySelectedPanelIndex = insertIndex;
        currentlySelectedSubPanelIndex = 0;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;

        normalizeSelectionForCurrentPost();
        redraw();
        formHandler.updateForm();
      });
    };

    const createPanelLeftOfSelected = () => {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels)) {
          return;
        }

        const insertIndex = clamp(getStackedPanelTopIndex(currentlySelectedPanelIndex), 0, post.panels.length);
        const newPanel = createFreshPanelFromDefaults({ clearGlobals: true });

        if (!newPanel) {
          return;
        }

        post.panels.splice(insertIndex, 0, newPanel);

        currentlySelectedPanelIndex = insertIndex;
        currentlySelectedSubPanelIndex = 0;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;

        normalizeSelectionForCurrentPost();
        redraw();
        formHandler.updateForm();
      });
    };

    const createAdditionalPanelForCurrentStack = (placement = "below") => {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
          return;
        }

        const topIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);
        const topPanel = post.panels[topIndex];

        if (!topPanel) {
          return;
        }

        getStackedPanelSettingsForTopIndex(topIndex);

        const groupIndices = getStackedPanelGroupIndices(topIndex);
        const insertIndex = groupIndices.length
          ? groupIndices[groupIndices.length - 1] + 1
          : topIndex + 1;
        const newPanel = createFreshPanelFromDefaults({
          clearGlobals: true,
          actionMessage: true,
          stacked: true,
        });

        if (!newPanel) {
          return;
        }

        newPanel.color = topPanel.color;
        newPanel.stackedPanelPlacement =
          String(placement || "below").toLowerCase() === "above" ? "above" : "below";
        post.panels.splice(insertIndex, 0, newPanel);

        currentlySelectedPanelIndex = insertIndex;
        currentlySelectedSubPanelIndex = 0;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        redraw();
        formHandler.updateForm();
      });
    };

    const createStackedPanelAboveSelected = () => createAdditionalPanelForCurrentStack("above");
    const createStackedPanelBelowSelected = () => createAdditionalPanelForCurrentStack("below");

    const changeEditingStackedPanelSlot = (slot) => {
      if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
        return;
      }

      const normalizedSlot = String(slot || "Main").toLowerCase();
      const topIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);

      if (normalizedSlot === "bottom" || normalizedSlot === "below") {
        const belowIndex = getStackedPanelGroupIndices(topIndex)
          .slice(1)
          .find((index) => !isStackedPanelAboveMain(index));

        if (typeof belowIndex === "number") {
          changeEditingPanel(belowIndex);
        } else {
          createStackedPanelBelowSelected();
        }
        return;
      }

      if (normalizedSlot === "above") {
        const aboveIndex = getStackedPanelGroupIndices(topIndex)
          .slice(1)
          .find(isStackedPanelAboveMain);

        if (typeof aboveIndex === "number") {
          changeEditingPanel(aboveIndex);
        } else {
          createStackedPanelAboveSelected();
        }
        return;
      }

      changeEditingPanel(topIndex);
    };

    const removeStackedPanelSlot = (slot) => {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
          return;
        }

        const numericSlot =
          typeof slot === "number"
            ? slot
            : /^\d+$/.test(String(slot || "").trim())
              ? parseInt(String(slot).trim(), 10)
              : NaN;
        const normalizedSlot = String(slot || "current").toLowerCase();
        const topIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);
        const groupIndices = getStackedPanelGroupIndices(topIndex);
        let deleteIndex = -1;

        if (
          Number.isInteger(numericSlot) &&
          numericSlot >= 0 &&
          numericSlot < post.panels.length &&
          post.panels[numericSlot]?.stackedWithPrevious === true &&
          groupIndices.includes(numericSlot)
        ) {
          deleteIndex = numericSlot;
        } else if (normalizedSlot === "above") {
          deleteIndex = groupIndices.slice(1).find(isStackedPanelAboveMain) ?? -1;
        } else if (normalizedSlot === "bottom" || normalizedSlot === "below") {
          deleteIndex = groupIndices.slice(1).find((index) => !isStackedPanelAboveMain(index)) ?? -1;
        } else if (isStackedPanelBottom(currentlySelectedPanelIndex)) {
          deleteIndex = currentlySelectedPanelIndex;
        }

        if (deleteIndex < 0) {
          return;
        }

        post.deletePanel(deleteIndex);
        currentlySelectedPanelIndex = clamp(topIndex, 0, post.panels.length - 1);
        currentlySelectedSubPanelIndex = 0;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        redraw();
        formHandler.updateForm();
      });
    };


    const moveStackedPanel = (panelIndex, dropSlot) => {
      const mainIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);
      const order = getStackedPanelVerticalOrder(mainIndex);
      const startSlot = order.indexOf(panelIndex);
      if (panelIndex === mainIndex || startSlot < 0 || !Number.isInteger(dropSlot) ||
          dropSlot < 0 || dropSlot > order.length || dropSlot === startSlot || dropSlot === startSlot + 1) {
        return;
      }

      runWithUndo(() => {
        const selected = post.panels[currentlySelectedPanelIndex];
        const [movingIndex] = order.splice(startSlot, 1);
        const newSlot = dropSlot > startSlot ? dropSlot - 1 : dropSlot;
        order.splice(newSlot, 0, movingIndex);
        const moving = post.panels[movingIndex];
        moving.stackedPanelPlacement = newSlot < order.indexOf(mainIndex) ? "above" : "below";

        const additional = order.filter(index => index !== mainIndex).map(index => post.panels[index]);
        post.panels.splice(mainIndex + 1, additional.length, ...additional);
        currentlySelectedPanelIndex = post.panels.indexOf(selected);
        redraw();
        formHandler.updateForm();
      });
    };

    const setStackedPanelSpacing = (value, options = {}) => {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
          return;
        }

        const topIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);
        const topPanel = post.panels[topIndex];

        if (!topPanel) {
          return;
        }

        topPanel.stackedPanelSpacing = normalizeStackedPanelSpacing(value);

        redraw();
      }, options);
    };

    const setStackedPanelMatchWidth = (matchWidth) => {
      return runWithUndo(() => {
        if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
          return;
        }

        const topIndex = getStackedPanelTopIndex(currentlySelectedPanelIndex);
        const topPanel = post.panels[topIndex];

        if (!topPanel) {
          return;
        }

        topPanel.stackedPanelMatchWidth = matchWidth === true;

        redraw();
      });
    };

    const createSubPanelRightOfSelected = () => {
      if (formHandler.blockHighwayOnlyFeature("Adding a subpanel")) return;
      return runWithUndo(() => {
        const sign = getCurrentPanel()?.sign;

        if (!sign || !Array.isArray(sign.subPanels)) {
          return;
        }

        const insertIndex = clamp(
          currentlySelectedSubPanelIndex + 1,
          0,
          sign.subPanels.length
        );

        sign.newSubPanel();

        const newSubPanel = sign.subPanels.pop();

        if (!newSubPanel) {
          return;
        }

        sign.subPanels.splice(insertIndex, 0, newSubPanel);

        currentlySelectedSubPanelIndex = insertIndex;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();

        requestAnimationFrame(() => {
          redraw();
        });
      });
    };

    const createSubPanelLeftOfSelected = () => {
      if (formHandler.blockHighwayOnlyFeature("Adding a subpanel")) return;
      return runWithUndo(() => {
        const sign = getCurrentPanel()?.sign;

        if (!sign || !Array.isArray(sign.subPanels)) {
          return;
        }

        const insertIndex = clamp(
          currentlySelectedSubPanelIndex,
          0,
          sign.subPanels.length
        );

        sign.newSubPanel();

        const newSubPanel = sign.subPanels.pop();

        if (!newSubPanel) {
          return;
        }

        sign.subPanels.splice(insertIndex, 0, newSubPanel);

        currentlySelectedSubPanelIndex = insertIndex;
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        currentlySelectedAPLArrowIndex = 0;

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();

        requestAnimationFrame(() => {
          redraw();
        });
      });
    };

    const createRowBelowSelected = () => {
      return runWithUndo(() => {
        const blockElems = getCurrentSubPanel()?.blockElements;
        const selectedElem =
          document.querySelector("#sMSPElementSelect")?.value || "ControlTextElement";

        if (!blockElems || typeof blockElems.addRow !== "function") {
          return;
        }

        const insertIndex = currentlySelectedRowIndex + 1;
        addControlRow(blockElems, insertIndex, selectedElem);
        currentlySelectedRowIndex = insertIndex;
        currentlySelectedBlockIndex = 0;
        applyStoredShieldDefaultsToCurrentBlock();
        formHandler.updateForm();
        redraw();
      });
    };

    const createRowAboveSelected = () => {
      return runWithUndo(() => {
        const blockElems = getCurrentSubPanel()?.blockElements;
        const selectedElem =
          document.querySelector("#sMSPElementSelect")?.value || "ControlTextElement";

        if (!blockElems || typeof blockElems.addRow !== "function") {
          return;
        }

        const insertIndex = currentlySelectedRowIndex;
        addControlRow(blockElems, insertIndex, selectedElem);
        currentlySelectedRowIndex = insertIndex;
        currentlySelectedBlockIndex = 0;
        applyStoredShieldDefaultsToCurrentBlock();
        formHandler.updateForm();
        redraw();
      });
    };

    const selectNextSubPanel = () => {
      const sign = getCurrentPanel()?.sign;
      if (!sign || !Array.isArray(sign.subPanels) || sign.subPanels.length === 0) {
        return;
      }

      const nextIndex = clamp(
        currentlySelectedSubPanelIndex + 1,
        0,
        sign.subPanels.length - 1
      );

      if (nextIndex !== currentlySelectedSubPanelIndex) {
        changeEditingSubPanel(nextIndex);
        redraw();
      }
    };

    const selectPreviousSubPanel = () => {
      const sign = getCurrentPanel()?.sign;
      if (!sign || !Array.isArray(sign.subPanels) || sign.subPanels.length === 0) {
        return;
      }

      const prevIndex = clamp(
        currentlySelectedSubPanelIndex - 1,
        0,
        sign.subPanels.length - 1
      );

      if (prevIndex !== currentlySelectedSubPanelIndex) {
        changeEditingSubPanel(prevIndex);
        redraw();
      }
    };

    const selectNextRow = () => {
      const rows = getCurrentSubPanel()?.blockElements?.rows || [];
      if (!rows.length) {
        return;
      }

      const nextIndex = clamp(
        currentlySelectedRowIndex + 1,
        0,
        rows.length - 1
      );

      if (nextIndex !== currentlySelectedRowIndex) {
        setSelectedRow(nextIndex);
        redraw();
      }
    };

    const selectPreviousRow = () => {
      const rows = getCurrentSubPanel()?.blockElements?.rows || [];
      if (!rows.length) {
        return;
      }

      const prevIndex = clamp(
        currentlySelectedRowIndex - 1,
        0,
        rows.length - 1
      );

      if (prevIndex !== currentlySelectedRowIndex) {
        setSelectedRow(prevIndex);
        redraw();
      }
    };

    const deleteCurrentPanelShortcut = () => {
      if (!post || !Array.isArray(post.panels) || post.panels.length <= 1) {
        return null;
      }

      const deletedIndex = currentlySelectedPanelIndex;
      deletePanel();
      return deletedIndex;
    };

    const deleteCurrentSubPanelShortcut = () => {
      const deletedIndex = currentlySelectedSubPanelIndex;
      removeSubPanel(deletedIndex);
      return deletedIndex;
    };

    const deleteCurrentRowShortcut = () => delRow();

    const moveRow = (fromIndex, toIndex) => {
      return runWithUndo(() => {
        const blockElements = getCurrentSubPanel().blockElements;
        const rows = blockElements.rows;
        const blockProps = blockElements.blockProperties;
        const rowCount = rows.length;

        if (rowCount < 2) {
          return fromIndex;
        }

        const clampIdx = (val, max) => Math.max(0, Math.min(val, max));
        const normalizedFrom = clampIdx(fromIndex, rowCount - 1);
        let normalizedTo = clampIdx(toIndex, rowCount);

        if (normalizedFrom === normalizedTo || normalizedFrom + 1 === normalizedTo) {
          return normalizedFrom;
        }

        const [movedRow] = rows.splice(normalizedFrom, 1);
        const [movedProps] = blockProps.splice(normalizedFrom, 1);

        if (normalizedTo > normalizedFrom) {
          normalizedTo--;
        }

        rows.splice(normalizedTo, 0, movedRow);
        blockProps.splice(normalizedTo, 0, movedProps);

        currentlySelectedRowIndex = normalizedTo;
        currentlySelectedBlockIndex = 0;
        formHandler.updateForm();
        redraw();
        return normalizedTo;
      });
    };
    const setSelectedRow = (row) => {
      const rows = getCurrentSubPanel()?.blockElements?.rows || [];
      const normalizedRow = clamp(row, 0, Math.max(0, rows.length - 1));

      if (normalizedRow === currentlySelectedRowIndex) {
        return;
      }

      currentlySelectedRowIndex = normalizedRow;
      currentlySelectedBlockIndex = 0;
      formHandler.updateForm({ elementOnly: true });
    };
    
    const setSelectedRowAndBlock = (row, block) => {
      const rows = getCurrentSubPanel()?.blockElements?.rows || [];
      const requestedRow = Number(row);
      const normalizedRow = clamp(
        Number.isFinite(requestedRow) ? requestedRow : 0,
        0,
        Math.max(0, rows.length - 1)
      );
      const blocksInRow = rows[normalizedRow] || [];
      const requestedBlock = Number(block);

      currentlySelectedRowIndex = normalizedRow;
      currentlySelectedBlockIndex = clamp(
        Number.isFinite(requestedBlock) ? requestedBlock : 0,
        0,
        Math.max(0, blocksInRow.length - 1)
      );

      formHandler.updateForm({ elementOnly: true });
      flashElementAfterPostTransform(() => {
        const panel = document.getElementById("panel" + currentlySelectedPanelIndex);
        const master = panel?.querySelector(`.blockElementMaster[data-subpanel="${currentlySelectedSubPanelIndex}"]`);
        return master?.querySelector(`[data-sign-row="${currentlySelectedRowIndex}"][data-sign-block="${currentlySelectedBlockIndex}"]`);
      });
    };

    const newControlElem = (selectedElem, evt = null) => {
      return runWithUndo(() => {
        const blockElems = getCurrentSubPanel().blockElements;
        if (evt?.newRow) {
          currentlySelectedRowIndex = Number.isInteger(evt.newRowIndex)
            ? Math.max(0, Math.min(blockElems.rows.length, evt.newRowIndex))
            : blockElems.rows.length;
          addControlRow(blockElems, currentlySelectedRowIndex, selectedElem);
          currentlySelectedBlockIndex = 0;
          applyStoredShieldDefaultsToCurrentBlock();
          formHandler.updateForm();
          redraw();
          return;
        }
        if (Number.isInteger(evt?.dropRow)) currentlySelectedRowIndex = evt.dropRow;
        const insertBeforeSelected = !!(evt && evt.shiftKey);
        const insertIndex = Number.isInteger(evt?.dropIndex) ? evt.dropIndex : insertBeforeSelected
          ? currentlySelectedBlockIndex
          : currentlySelectedBlockIndex + 1;

        blockElems.addElement(
          Control.prototype.blockToClassElems[selectedElem],
          getNewControlElemOptions(selectedElem),
          currentlySelectedRowIndex,
          insertIndex
        );

        currentlySelectedBlockIndex = insertIndex;

        applyStoredShieldDefaultsToCurrentBlock();

        formHandler.updateForm();
        redraw();
      });
    };
  
    const isTextControlBlock = (blockElement) =>
      typeof TextElement !== "undefined" && blockElement instanceof TextElement;

    const createReplacementControlElem = (nextElemType) => {
      const Constructor = Control.prototype.blockToClassElems[nextElemType];

      if (typeof Constructor !== "function") {
        return null;
      }

      const nextBlock = new Constructor(getNewControlElemOptions(nextElemType));

      const nextIsShield =
        typeof ShieldElement !== "undefined" && nextBlock instanceof ShieldElement;

      if (nextIsShield) {
        applyStoredShieldDefaultsToBlock(nextBlock);
      }

      // Shield -> Control Text / Action Message / Advisory Message:
      // do not clear textContent. Their constructors already apply the saved/default text.
      return nextBlock;
    };

    const replaceControlElemTypeAt = (rowIndex, blockIndex, nextElemType) => {
      return runWithUndo(() => {
        if (!Control.prototype.blockToClassElems[nextElemType]) {
          return;
        }

        const subPanel = getCurrentSubPanel();

        if (!subPanel || !subPanel.blockElements) {
          return;
        }

        const rows = subPanel.blockElements.rows;

        if (!Array.isArray(rows) || rows.length === 0) {
          return;
        }

        const normalizedRowIndex = clamp(
          rowIndex,
          0,
          Math.max(0, rows.length - 1)
        );

        const row = rows[normalizedRowIndex];

        if (!Array.isArray(row) || row.length === 0) {
          return;
        }

        const normalizedBlockIndex = clamp(
          blockIndex,
          0,
          Math.max(0, row.length - 1)
        );

        const previousBlock = row[normalizedBlockIndex];

        if (!previousBlock) {
          return;
        }

        const previousElemType =
          Control.prototype.blockToClassElems.getElem(previousBlock);

        if (previousElemType === nextElemType) {
          currentlySelectedRowIndex = normalizedRowIndex;
          currentlySelectedBlockIndex = normalizedBlockIndex;
          formHandler.updateForm();
          return;
        }

        const nextBlock = createReplacementControlElem(nextElemType);

        if (!nextBlock) {
          return;
        }

        row[normalizedBlockIndex] = nextBlock;
        currentlySelectedRowIndex = normalizedRowIndex;
        currentlySelectedBlockIndex = normalizedBlockIndex;

        formHandler.updateForm();
        redraw();
      });
    };

    const delControlElem = (
      rowIndex = currentlySelectedRowIndex,
      blockIndex = currentlySelectedBlockIndex
    ) => {
      const blockElems = getActiveBlockElements();
      const row = blockElems?.rows[rowIndex];
      if (!Number.isInteger(rowIndex) || !Number.isInteger(blockIndex) || !row?.[blockIndex]) return;

      if (row.length === 1) {
        return delRow(rowIndex);
      }

      return runWithUndo(() => {
        blockElems.removeElement(rowIndex, blockIndex);
        if (rowIndex === currentlySelectedRowIndex && blockIndex < currentlySelectedBlockIndex) {
          currentlySelectedBlockIndex--;
        }
        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();
      });
    };

    const getCurrentEditableSubPanelForClipboard = () => getCurrentSubPanel();

    const serializeSubpanelClipboardValue = (value) => {
      try {
        const serialized = JSON.parse(JSON.stringify(value, historyReplacer));

        if (serialized && typeof serialized === "object") {
          const blockElemType = Control.prototype.blockToClassElems?.getElem?.(value);
          if (blockElemType) {
            serialized._elementType = blockElemType;
          }
        }

        return serialized;
      } catch (error) {
        console.error("Unable to serialize copied subpanel block", error);
        return null;
      }
    };

    const reviveSubpanelClipboardValue = (value) => {
      try {
        if (!value || typeof value !== "object") {
          return value;
        }

        const data = JSON.parse(JSON.stringify(value));
        const elemType = data._elementType || data.__undoType;

        if (
          elemType &&
          Control.prototype.blockToClassElems &&
          Control.prototype.blockToClassElems[elemType]
        ) {
          const ElemClass = Control.prototype.blockToClassElems[elemType];
          const elem = new ElemClass(elemType === "GroupedBlockElement" ? { ...data, blockElements: new Control() }
            : elemType === "TableElement" ? { ...data, cells: undefined } : data);
          Object.assign(elem, data);
          if (elem instanceof ElectronicSignElement) elem.realisticLED = data.realisticLED === true;
          if (typeof elem.fontFamily === "string") elem.fontFamily = normalizeTextFontFamilyName(elem.fontFamily);
          if (elemType === "GroupedBlockElement") elem.blockElements = Control.fromData(data.blockElements);
          if (elemType === "TableElement") elem.cells = TableElement.reviveCells(Array.isArray(data.cells) ? data.cells : []);
          delete elem._elementType;
          delete elem.__undoType;
          return elem;
        }

        if (
          elemType === "Block" ||
          data.topPadding !== undefined ||
          data.bottomPadding !== undefined ||
          data.backgroundFullWidth !== undefined
        ) {
          const block = new Block(data);
          Object.assign(block, data);
          delete block.__undoType;
          return block;
        }

        return JSON.parse(JSON.stringify(value), historyReviver);
      } catch (error) {
        console.error("Unable to restore copied subpanel block", error);
        return null;
      }
    };

    const cloneSubpanelClipboardValue = (value) =>
      reviveSubpanelClipboardValue(serializeSubpanelClipboardValue(value));

    const createDefaultSubpanelBlockElements = () => {
      const sign = getCurrentPanel()?.sign;

      if (
        sign &&
        Array.isArray(sign.subPanels) &&
        typeof sign.newSubPanel === "function"
      ) {
        const originalLength = sign.subPanels.length;
        const originalDisabledDividers = Array.isArray(sign.disabledSubpanelDividers)
          ? [...sign.disabledSubpanelDividers]
          : null;

        sign.newSubPanel();
        const defaultSubPanel = sign.subPanels.pop();
        sign.subPanels.length = originalLength;

        if (originalDisabledDividers) {
          sign.disabledSubpanelDividers = originalDisabledDividers;
        }

        if (defaultSubPanel?.blockElements) {
          const defaultBlockElements = defaultSubPanel.blockElements;
          return new Control({
            rows: Array.isArray(defaultBlockElements.rows)
              ? defaultBlockElements.rows.map((row) =>
                  Array.isArray(row)
                    ? row.map(cloneSubpanelClipboardValue).filter(Boolean)
                    : []
                )
              : [],
            blockProperties: Array.isArray(defaultBlockElements.blockProperties)
              ? defaultBlockElements.blockProperties.map(
                  (blockProperty) =>
                    cloneSubpanelClipboardValue(blockProperty) || new Block()
                )
              : [],
          });
        }
      }

      return new Control({
        rows: [[new ControlTextElement()]],
        blockProperties: [new Block()],
      });
    };

    const ensureSubpanelHasEditableRows = (subPanel) => {
      if (!subPanel) {
        return null;
      }

      const rows = subPanel.blockElements?.rows;

      if (Array.isArray(rows) && rows.some((row) => Array.isArray(row) && row.length > 0)) {
        return subPanel.blockElements;
      }

      const defaultBlockElements = createDefaultSubpanelBlockElements();
      subPanel.blockElements = defaultBlockElements;

      if (subPanel.isGlobalBlockTarget) {
        const sign = getCurrentPanel()?.sign;
        if (sign) {
          sign[getGlobalBlockKey(subPanel.globalBlockPosition)] = defaultBlockElements;
        }
      }

      return subPanel.blockElements;
    };

    const normalizeSubpanelClipboardPayload = (payload) => {
      if (!payload || payload.type !== "subpanel-block-elements") {
        return null;
      }

      if (!Array.isArray(payload.rows) || payload.rows.length === 0) {
        return null;
      }

      return payload;
    };

    const getSubpanelClipboardPayload = () => {
      try {
        const raw = window.localStorage.getItem(SUBPANEL_BLOCK_CLIPBOARD_STORAGE_KEY);
        if (raw) {
          const parsed = normalizeSubpanelClipboardPayload(JSON.parse(raw));
          if (parsed) {
            subpanelClipboardMemoryPayload = parsed;
            return parsed;
          }
        }
      } catch (error) {
        console.warn("Unable to read copied subpanel elements from localStorage", error);
      }

      return normalizeSubpanelClipboardPayload(subpanelClipboardMemoryPayload);
    };

    const hasSubpanelClipboard = () => !!getSubpanelClipboardPayload();

    const saveSubpanelClipboardPayload = (payload) => {
      const normalizedPayload = normalizeSubpanelClipboardPayload(payload);
      if (!normalizedPayload) {
        return false;
      }

      subpanelClipboardMemoryPayload = normalizedPayload;

      try {
        window.localStorage.setItem(
          SUBPANEL_BLOCK_CLIPBOARD_STORAGE_KEY,
          JSON.stringify(normalizedPayload)
        );
      } catch (error) {
        console.warn("Copied subpanel elements were too large for localStorage; using in-memory clipboard instead.", error);
      }

      return true;
    };

    const normalizeSubpanelSelectionPayload = (selection, rows) => {
      const normalizedRows = Array.isArray(rows) ? rows : [];
      const allowEmpty = selection?.allowEmpty === true;
      const entriesByRow = new Map();

      const addEntry = (rowIndex, blockIndices, fullRow = false) => {
        const normalizedRowIndex = Number(rowIndex);

        if (
          !Number.isInteger(normalizedRowIndex) ||
          normalizedRowIndex < 0 ||
          normalizedRowIndex >= normalizedRows.length
        ) {
          return;
        }

        const row = normalizedRows[normalizedRowIndex];
        if (!Array.isArray(row) || row.length === 0) {
          return;
        }

        const existing = entriesByRow.get(normalizedRowIndex) || {
          rowIndex: normalizedRowIndex,
          selectedBlockIndices: [],
          fullRow: false,
        };

        const selectedIndices = fullRow
          ? row.map((_, index) => index)
          : Array.isArray(blockIndices)
            ? blockIndices
            : [];

        for (const blockIndex of selectedIndices) {
          const normalizedBlockIndex = Number(blockIndex);
          if (
            Number.isInteger(normalizedBlockIndex) &&
            normalizedBlockIndex >= 0 &&
            normalizedBlockIndex < row.length &&
            !existing.selectedBlockIndices.includes(normalizedBlockIndex)
          ) {
            existing.selectedBlockIndices.push(normalizedBlockIndex);
          }
        }

        existing.selectedBlockIndices.sort((a, b) => a - b);
        existing.fullRow =
          existing.fullRow ||
          fullRow === true ||
          (selection?.standardOnly !== true && existing.selectedBlockIndices.length === row.length);

        entriesByRow.set(normalizedRowIndex, existing);
      };

      if (
        selection &&
        Number(selection.panelIndex) === currentlySelectedPanelIndex &&
        Number(selection.subPanelIndex) === currentlySelectedSubPanelIndex &&
        Array.isArray(selection.rows)
      ) {
        for (const rowSelection of selection.rows) {
          addEntry(
            rowSelection.rowIndex,
            rowSelection.selectedBlockIndices,
            rowSelection.fullRow === true
          );
        }
      }

      if (!entriesByRow.size && !allowEmpty) {
        const currentRow = normalizedRows[currentlySelectedRowIndex];
        if (Array.isArray(currentRow) && currentRow.length > 0) {
          addEntry(currentlySelectedRowIndex, [currentlySelectedBlockIndex], false);
        }
      }

      const rowEntries = Array.from(entriesByRow.values())
        .filter((entry) => entry.selectedBlockIndices.length > 0)
        .sort((a, b) => a.rowIndex - b.rowIndex);

      return {
        rows: rowEntries,
        selectedBlockCount: rowEntries.reduce(
          (total, entry) => total + entry.selectedBlockIndices.length,
          0
        ),
        selectedRowCount: rowEntries.length,
      };
    };

    const copySubpanelClipboard = (selection) => {
      const subPanel = getCurrentEditableSubPanelForClipboard();
      const blockElements = subPanel?.blockElements;
      const rows = Array.isArray(blockElements?.rows) ? blockElements.rows : [];

      if (!subPanel || !rows.length) {
        return {
          copied: false,
          copiedBlockCount: 0,
          rowCount: 0,
          reason: "No subpanel is selected.",
        };
      }

      const normalizedSelection = normalizeSubpanelSelectionPayload(selection, rows);

      if (!normalizedSelection.selectedBlockCount) {
        return {
          copied: false,
          copiedBlockCount: 0,
          rowCount: 0,
          reason: "No elements selected.",
        };
      }

      const payloadRows = normalizedSelection.rows.map((rowSelection) => {
        const row = rows[rowSelection.rowIndex] || [];
        const blockProperty =
          blockElements.blockProperties?.[rowSelection.rowIndex] || new Block();

        return {
          rowIndex: rowSelection.rowIndex,
          fullRow: rowSelection.fullRow === true,
          selectedBlockIndices: [...rowSelection.selectedBlockIndices],
          rowProperty: serializeSubpanelClipboardValue(blockProperty),
          blocks: rowSelection.selectedBlockIndices
            .map((blockIndex) => ({
              blockIndex,
              block: serializeSubpanelClipboardValue(row[blockIndex]),
            }))
            .filter((entry) => entry.block),
        };
      }).filter((rowPayload) => rowPayload.blocks.length > 0);

      const copiedBlockCount = payloadRows.reduce(
        (total, rowPayload) => total + rowPayload.blocks.length,
        0
      );

      if (!copiedBlockCount) {
        return {
          copied: false,
          copiedBlockCount: 0,
          rowCount: 0,
          reason: "No elements selected.",
        };
      }

      const payload = {
        type: "subpanel-block-elements",
        version: 1,
        dateCopied: new Date().toISOString(),
        rows: payloadRows,
        copiedBlockCount,
        rowCount: payloadRows.length,
      };

      const saved = saveSubpanelClipboardPayload(payload);

      return {
        copied: saved,
        copiedBlockCount,
        rowCount: payloadRows.length,
        reason: saved ? "" : "Unable to save copied elements.",
      };
    };

    const getNormalizedClipboardRows = () => {
      const payload = getSubpanelClipboardPayload();

      if (!payload) {
        return [];
      }

      return payload.rows
        .map((rowPayload) => {
          const blocks = Array.isArray(rowPayload.blocks)
            ? rowPayload.blocks
                .map((entry) => reviveSubpanelClipboardValue(entry.block))
                .filter(Boolean)
            : [];

          if (!blocks.length) {
            return null;
          }

          const rowProperty = reviveSubpanelClipboardValue(rowPayload.rowProperty) || new Block();

          return {
            blocks,
            rowProperty,
            fullRow: rowPayload.fullRow === true,
          };
        })
        .filter(Boolean);
    };

    const cloneSubpanelClipboardRowBlocks = (clipboardRow) =>
      Array.isArray(clipboardRow?.blocks)
        ? clipboardRow.blocks.map(cloneSubpanelClipboardValue).filter(Boolean)
        : [];

    const cloneSubpanelClipboardRowProperty = (clipboardRow) =>
      cloneSubpanelClipboardValue(clipboardRow?.rowProperty || new Block()) ||
      new Block();

    const replaceSubpanelRowsWithClipboardRows = (
      blockElements,
      targetRowIndices,
      clipboardRows
    ) => {
      const rows = blockElements?.rows;
      const blockProperties = blockElements?.blockProperties;

      if (!Array.isArray(rows) || !Array.isArray(blockProperties)) {
        return null;
      }

      const validTargetRows = Array.from(
        new Set(
          (Array.isArray(targetRowIndices) ? targetRowIndices : [])
            .map((rowIndex) => Number(rowIndex))
            .filter(
              (rowIndex) =>
                Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < rows.length
            )
        )
      ).sort((a, b) => a - b);

      if (!validTargetRows.length || !clipboardRows.length) {
        return null;
      }

      const insertIndex = validTargetRows[0];

      for (let index = validTargetRows.length - 1; index >= 0; index--) {
        const rowIndex = validTargetRows[index];
        rows.splice(rowIndex, 1);
        blockProperties.splice(rowIndex, 1);
      }

      const rowsToInsert = clipboardRows
        .map(cloneSubpanelClipboardRowBlocks)
        .filter((row) => row.length > 0);
      const propertiesToInsert = clipboardRows
        .map(cloneSubpanelClipboardRowProperty)
        .slice(0, rowsToInsert.length);

      if (!rowsToInsert.length) {
        return null;
      }

      rows.splice(insertIndex, 0, ...rowsToInsert);
      blockProperties.splice(insertIndex, 0, ...propertiesToInsert);

      currentlySelectedRowIndex = clamp(insertIndex, 0, Math.max(0, rows.length - 1));
      currentlySelectedBlockIndex = 0;

      return {
        rowIndex: currentlySelectedRowIndex,
        blockIndex: currentlySelectedBlockIndex,
      };
    };

    const replaceSubpanelBlocksWithClipboardBlocks = (
      blockElements,
      targetRowIndex,
      targetBlockIndices,
      clipboardRow
    ) => {
      const rows = blockElements?.rows;

      if (!Array.isArray(rows) || !clipboardRow || !Array.isArray(clipboardRow.blocks)) {
        return null;
      }

      const rowIndex = Number(targetRowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
        return null;
      }

      const row = rows[rowIndex];
      if (!Array.isArray(row) || row.length === 0 || !clipboardRow.blocks.length) {
        return null;
      }

      const validBlockIndices = Array.from(
        new Set(
          (Array.isArray(targetBlockIndices) ? targetBlockIndices : [])
            .map((blockIndex) => Number(blockIndex))
            .filter(
              (blockIndex) =>
                Number.isInteger(blockIndex) && blockIndex >= 0 && blockIndex < row.length
            )
        )
      ).sort((a, b) => a - b);

      if (!validBlockIndices.length) {
        return null;
      }

      const insertIndex = validBlockIndices[0];

      for (let index = validBlockIndices.length - 1; index >= 0; index--) {
        row.splice(validBlockIndices[index], 1);
      }

      const blocksToInsert = cloneSubpanelClipboardRowBlocks(clipboardRow);

      if (!blocksToInsert.length) {
        return null;
      }

      row.splice(insertIndex, 0, ...blocksToInsert);

      currentlySelectedRowIndex = rowIndex;
      currentlySelectedBlockIndex = clamp(insertIndex, 0, Math.max(0, row.length - 1));

      return {
        rowIndex: currentlySelectedRowIndex,
        blockIndex: currentlySelectedBlockIndex,
      };
    };

    const insertSubpanelClipboardRowsAfterRow = (
      blockElements,
      targetRowIndex,
      clipboardRows
    ) => {
      const rows = blockElements?.rows;
      const blockProperties = blockElements?.blockProperties;

      if (!Array.isArray(rows) || !Array.isArray(blockProperties) || !clipboardRows.length) {
        return null;
      }

      const rowIndex = Number(targetRowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
        return null;
      }

      const rowsToInsert = clipboardRows
        .map(cloneSubpanelClipboardRowBlocks)
        .filter((row) => row.length > 0);
      const propertiesToInsert = clipboardRows
        .map(cloneSubpanelClipboardRowProperty)
        .slice(0, rowsToInsert.length);

      if (!rowsToInsert.length) {
        return null;
      }

      const insertIndex = clamp(rowIndex + 1, 0, rows.length);
      rows.splice(insertIndex, 0, ...rowsToInsert);
      blockProperties.splice(insertIndex, 0, ...propertiesToInsert);

      currentlySelectedRowIndex = clamp(insertIndex, 0, Math.max(0, rows.length - 1));
      currentlySelectedBlockIndex = 0;

      return {
        rowIndex: currentlySelectedRowIndex,
        blockIndex: currentlySelectedBlockIndex,
      };
    };

    const insertSubpanelClipboardAfterBlock = (
      blockElements,
      targetRowIndex,
      targetBlockIndex,
      clipboardRows
    ) => {
      const rows = blockElements?.rows;
      const blockProperties = blockElements?.blockProperties;

      if (!Array.isArray(rows) || !Array.isArray(blockProperties) || !clipboardRows.length) {
        return null;
      }

      const rowIndex = Number(targetRowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
        return null;
      }

      const row = rows[rowIndex];
      if (!Array.isArray(row) || row.length === 0) {
        return null;
      }

      const blockIndex = clamp(
        Number.isInteger(Number(targetBlockIndex)) ? Number(targetBlockIndex) : row.length - 1,
        0,
        Math.max(0, row.length - 1)
      );
      const firstClipboardRow = clipboardRows[0];
      const firstBlocks = cloneSubpanelClipboardRowBlocks(firstClipboardRow);

      if (!firstBlocks.length) {
        return null;
      }

      const insertBlockIndex = clamp(blockIndex + 1, 0, row.length);
      row.splice(insertBlockIndex, 0, ...firstBlocks);

      const additionalRows = clipboardRows.slice(1);
      const rowsToInsert = additionalRows
        .map(cloneSubpanelClipboardRowBlocks)
        .filter((nextRow) => nextRow.length > 0);
      const propertiesToInsert = additionalRows
        .map(cloneSubpanelClipboardRowProperty)
        .slice(0, rowsToInsert.length);

      if (rowsToInsert.length) {
        rows.splice(rowIndex + 1, 0, ...rowsToInsert);
        blockProperties.splice(rowIndex + 1, 0, ...propertiesToInsert);
      }

      currentlySelectedRowIndex = rowIndex;
      currentlySelectedBlockIndex = clamp(insertBlockIndex, 0, Math.max(0, row.length - 1));

      return {
        rowIndex: currentlySelectedRowIndex,
        blockIndex: currentlySelectedBlockIndex,
      };
    };

    const pasteSubpanelClipboardAfterSelection = (
      blockElements,
      normalizedSelection,
      clipboardRows
    ) => {
      const rows = blockElements?.rows;

      if (!Array.isArray(rows) || !clipboardRows.length) {
        return null;
      }

      const selectedRows = Array.isArray(normalizedSelection?.rows)
        ? normalizedSelection.rows.slice().sort((a, b) => a.rowIndex - b.rowIndex)
        : [];

      if (!selectedRows.length || !normalizedSelection?.selectedBlockCount) {
        return null;
      }

      const latestRowSelection = selectedRows[selectedRows.length - 1];
      const rowIndex = Number(latestRowSelection?.rowIndex);
      const row = rows[rowIndex];

      if (!Array.isArray(row) || row.length === 0) {
        return null;
      }

      const selectedBlockIndices = Array.isArray(latestRowSelection.selectedBlockIndices)
        ? latestRowSelection.selectedBlockIndices
            .map((blockIndex) => Number(blockIndex))
            .filter(
              (blockIndex) =>
                Number.isInteger(blockIndex) && blockIndex >= 0 && blockIndex < row.length
            )
        : [];

      if (!selectedBlockIndices.length) {
        return null;
      }

      const rowIsFullySelected =
        latestRowSelection.fullRow === true || selectedBlockIndices.length >= row.length;

      if (rowIsFullySelected) {
        return insertSubpanelClipboardRowsAfterRow(
          blockElements,
          rowIndex,
          clipboardRows
        );
      }

      return insertSubpanelClipboardAfterBlock(
        blockElements,
        rowIndex,
        Math.max(...selectedBlockIndices),
        clipboardRows
      );
    };

    const removeSubpanelSelectionFromBlockElements = (
      blockElements,
      normalizedSelection
    ) => {
      const rows = blockElements?.rows;
      const blockProperties = blockElements?.blockProperties;

      if (
        !Array.isArray(rows) ||
        !Array.isArray(blockProperties) ||
        !normalizedSelection?.selectedBlockCount
      ) {
        return false;
      }

      const rowSelections = Array.isArray(normalizedSelection.rows)
        ? normalizedSelection.rows.slice().sort((a, b) => b.rowIndex - a.rowIndex)
        : [];

      let changed = false;

      for (const rowSelection of rowSelections) {
        const rowIndex = Number(rowSelection.rowIndex);

        if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
          continue;
        }

        const row = rows[rowIndex];

        if (!Array.isArray(row) || row.length === 0) {
          continue;
        }

        const selectedBlockIndices = Array.from(
          new Set(
            (Array.isArray(rowSelection.selectedBlockIndices)
              ? rowSelection.selectedBlockIndices
              : []
            )
              .map((blockIndex) => Number(blockIndex))
              .filter(
                (blockIndex) =>
                  Number.isInteger(blockIndex) &&
                  blockIndex >= 0 &&
                  blockIndex < row.length
              )
          )
        ).sort((a, b) => b - a);

        if (!selectedBlockIndices.length) {
          continue;
        }

        const removeWholeRow =
          rowSelection.fullRow === true || selectedBlockIndices.length >= row.length;

        if (removeWholeRow) {
          rows.splice(rowIndex, 1);
          blockProperties.splice(rowIndex, 1);
          changed = true;
          continue;
        }

        for (const blockIndex of selectedBlockIndices) {
          row.splice(blockIndex, 1);
          changed = true;
        }

        if (row.length === 0) {
          rows.splice(rowIndex, 1);
          blockProperties.splice(rowIndex, 1);
        }
      }

      return changed;
    };

    const cutSubpanelClipboard = (selection) => {
      const subPanel = getCurrentEditableSubPanelForClipboard();
      const blockElements = subPanel?.blockElements;
      const rows = Array.isArray(blockElements?.rows) ? blockElements.rows : [];

      if (!subPanel || !rows.length) {
        return {
          cut: false,
          copiedBlockCount: 0,
          rowCount: 0,
          reason: "No subpanel is selected.",
        };
      }

      const normalizedSelection = normalizeSubpanelSelectionPayload(selection, rows);

      if (!normalizedSelection.selectedBlockCount) {
        return {
          cut: false,
          copiedBlockCount: 0,
          rowCount: 0,
          reason: "No elements selected.",
        };
      }

      const copied = copySubpanelClipboard(selection);

      if (!copied?.copied) {
        return {
          cut: false,
          copiedBlockCount: 0,
          rowCount: 0,
          reason: copied?.reason || "Unable to copy selected elements before cutting.",
        };
      }

      return runWithUndo(() => {
        const changed = removeSubpanelSelectionFromBlockElements(
          blockElements,
          normalizedSelection
        );

        if (!changed) {
          return {
            cut: false,
            copiedBlockCount: copied.copiedBlockCount || 0,
            rowCount: copied.rowCount || 0,
            reason: "Could not cut the selected elements.",
          };
        }

        ensureSubpanelHasEditableRows(subPanel);
        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();

        return {
          cut: true,
          copiedBlockCount: copied.copiedBlockCount || 0,
          rowCount: copied.rowCount || 0,
          reason: "",
        };
      });
    };

    const pasteSubpanelClipboard = ({
      targetRowIndex = null,
      selection = null,
      pasteAfter = false,
    } = {}) => {
      const subPanel = getCurrentEditableSubPanelForClipboard();
      const blockElements = subPanel?.blockElements;
      const rows = Array.isArray(blockElements?.rows) ? blockElements.rows : [];
      const clipboardRows = getNormalizedClipboardRows();

      if (!subPanel || !rows.length) {
        return {
          pasted: false,
          pastedBlockCount: 0,
          rowCount: 0,
          reason: "Open a subpanel before pasting.",
        };
      }

      if (!clipboardRows.length) {
        return {
          pasted: false,
          pastedBlockCount: 0,
          rowCount: 0,
          reason: "Nothing has been copied yet.",
        };
      }

      return runWithUndo(() => {
        let pasteResult = null;

        if (pasteAfter === true) {
          const normalizedSelection = normalizeSubpanelSelectionPayload(selection, rows);
          pasteResult = pasteSubpanelClipboardAfterSelection(
            blockElements,
            normalizedSelection,
            clipboardRows
          );

          if (!pasteResult) {
            return {
              pasted: false,
              pastedBlockCount: 0,
              rowCount: 0,
              reason: "Select a block or row before pasting after.",
            };
          }
        } else if (
          targetRowIndex !== null &&
          targetRowIndex !== undefined &&
          targetRowIndex !== "" &&
          Number.isInteger(Number(targetRowIndex))
        ) {
          const normalizedTargetRow = clamp(
            Number(targetRowIndex),
            0,
            Math.max(0, rows.length - 1)
          );
          pasteResult = replaceSubpanelRowsWithClipboardRows(
            blockElements,
            [normalizedTargetRow],
            clipboardRows
          );
        } else {
          const normalizedSelection = normalizeSubpanelSelectionPayload(selection, rows);
          const selectedRows = normalizedSelection.rows;
          const selectedBlockCount = normalizedSelection.selectedBlockCount;

          if (!selectedRows.length || !selectedBlockCount) {
            return {
              pasted: false,
              pastedBlockCount: 0,
              rowCount: 0,
              reason: "Select a block or row before pasting.",
            };
          }

          const allSelectedRowsAreFull = selectedRows.every(
            (rowSelection) => rowSelection.fullRow === true
          );

          if (
            selectedRows.length === 1 &&
            selectedBlockCount >= 1 &&
            allSelectedRowsAreFull === false &&
            clipboardRows.length === 1
          ) {
            pasteResult = replaceSubpanelBlocksWithClipboardBlocks(
              blockElements,
              selectedRows[0].rowIndex,
              selectedRows[0].selectedBlockIndices,
              clipboardRows[0]
            );
          } else {
            pasteResult = replaceSubpanelRowsWithClipboardRows(
              blockElements,
              selectedRows.map((rowSelection) => rowSelection.rowIndex),
              clipboardRows
            );
          }
        }

        if (!pasteResult) {
          return {
            pasted: false,
            pastedBlockCount: 0,
            rowCount: 0,
            reason: "Could not paste the copied elements here.",
          };
        }

        normalizeSelectionForCurrentPost();
        formHandler.updateForm();
        redraw();

        return {
          pasted: true,
          pastedBlockCount: clipboardRows.reduce(
            (total, clipboardRow) => total + clipboardRow.blocks.length,
            0
          ),
          rowCount: clipboardRows.length,
          after: pasteAfter === true,
          reason: "",
        };
      });
    };

    const moveControlElem = (
      fromRowIndex,
      fromBlockIndex,
      toRowIndex,
      toBlockIndex
    ) => {
      return runWithUndo(() => {
        const blockElements = getCurrentSubPanel().blockElements;
        const sourceRow = blockElements.rows[fromRowIndex];
        if (!sourceRow || !sourceRow.length) {
          return;
        }

        const movingWithinRow = fromRowIndex === toRowIndex;
        const rowLengthBeforeRemoval = sourceRow.length;

        const normalizedFrom = clamp(
          fromBlockIndex,
          0,
          Math.max(0, rowLengthBeforeRemoval - 1)
        );
        const [movedElem] = sourceRow.splice(normalizedFrom, 1);
        if (!movedElem) {
          return;
        }

        let destinationRowIndex = toRowIndex;
        if (!movingWithinRow && sourceRow.length === 0) {
          blockElements.rows.splice(fromRowIndex, 1);
          blockElements.blockProperties.splice(fromRowIndex, 1);
          if (fromRowIndex < toRowIndex) {
            destinationRowIndex = Math.max(0, toRowIndex - 1);
          }
        }

        const targetRow = blockElements.rows[destinationRowIndex];
        if (!targetRow) {
          return;
        }

        let normalizedTo;
        if (movingWithinRow) {
          const maxIndex = rowLengthBeforeRemoval;
          normalizedTo = clamp(toBlockIndex, 0, maxIndex);
          if (normalizedTo > normalizedFrom) {
            normalizedTo--;
          }
        } else {
          normalizedTo = clamp(toBlockIndex, 0, targetRow.length);
        }

        targetRow.splice(normalizedTo, 0, movedElem);

        currentlySelectedRowIndex = destinationRowIndex;
        currentlySelectedBlockIndex = normalizedTo;
        formHandler.updateForm();
        redraw();
      });
    };
    const duplicateBlockIntoNewRow = (sourceRowIndex, sourceBlockIndex) => {
      return runWithUndo(() => {
        const blockElements = getCurrentSubPanel().blockElements;
        if (
          !blockElements ||
          !Array.isArray(blockElements.rows) ||
          !blockElements.rows.length
        ) {
          return;
        }

        const normalizedRow = clamp(
          sourceRowIndex,
          0,
          blockElements.rows.length - 1
        );
        const sourceRow = blockElements.rows[normalizedRow];
        if (!Array.isArray(sourceRow) || !sourceRow.length) {
          return;
        }

        const normalizedBlock = clamp(
          sourceBlockIndex,
          0,
          Math.max(0, sourceRow.length - 1)
        );
        const sourceBlock = sourceRow[normalizedBlock];
        if (!sourceBlock) {
          return;
        }

        const blockElemType =
          Control.prototype.blockToClassElems.getElem(sourceBlock);
        if (!blockElemType) {
          return;
        }
        const Constructor = Control.prototype.blockToClassElems[blockElemType];
        if (typeof Constructor !== "function") {
          return;
        }

        const duplicatedBlock = blockElements.cloneElement(sourceBlock);
        const insertRowIndex = clamp(
          normalizedRow + 1,
          0,
          blockElements.rows.length
        );

        blockElements.rows.splice(insertRowIndex, 0, [duplicatedBlock]);
        blockElements.blockProperties.splice(insertRowIndex, 0, new Block());

        currentlySelectedRowIndex = insertRowIndex;
        currentlySelectedBlockIndex = 0;
        formHandler.updateForm();
        redraw();
      });
    };

  const setSelectedControlElem = (block) => {
    currentlySelectedBlockIndex = clamp(
      block,
      0,
      getCurrentBlockRows().length - 1
    );
    formHandler.updateForm();

    // Flash the selected block element on the sign
    const subPanelContainer = document.querySelector(
      `.blockElementMaster[data-panel-index="${currentlySelectedPanelIndex}"][data-subpanel="${currentlySelectedSubPanelIndex}"]`
    );
    if (subPanelContainer) {
      const signBlockElmt = subPanelContainer.querySelector(
        `[data-sign-row="${currentlySelectedRowIndex}"][data-sign-block="${currentlySelectedBlockIndex}"]`
      );
        if (signBlockElmt) {
          flashElementAfterPostTransform(() => {
            const freshSubPanelContainer = document.querySelector(
              `.blockElementMaster[data-panel-index="${currentlySelectedPanelIndex}"][data-subpanel="${currentlySelectedSubPanelIndex}"]`
            );
            if (!freshSubPanelContainer) {
              return null;
            }

            return freshSubPanelContainer.querySelector(
              `[data-sign-row="${currentlySelectedRowIndex}"][data-sign-block="${currentlySelectedBlockIndex}"]`
            );
          });
        }
    }
  };

    const duplicateControlElem = () => {
      return runWithUndo(() => {
        const subPanel = getCurrentSubPanel();
        if (!subPanel || !subPanel.blockElements) {
          return;
        }
        const blockElements = subPanel.blockElements;
        const rows = blockElements.rows || [];
        const row = rows[currentlySelectedRowIndex];
        if (!Array.isArray(row) || !row.length) {
          return;
        }
        const sourceBlock = row[currentlySelectedBlockIndex];
        if (!sourceBlock) {
          return;
        }
        const blockElemType =
          Control.prototype.blockToClassElems.getElem(sourceBlock);
        const Constructor = blockElemType
          ? Control.prototype.blockToClassElems[blockElemType]
          : null;
        if (typeof Constructor !== "function") {
          return;
        }
        const duplicatedBlock = blockElements.cloneElement(sourceBlock);
        const insertIndex = clamp(
          currentlySelectedBlockIndex + 1,
          0,
          row.length
        );
        row.splice(insertIndex, 0, duplicatedBlock);
        currentlySelectedBlockIndex = insertIndex;
        formHandler.updateForm();
        redraw();
      });
    };
    
    // APL Arrow Management Functions
      const APL_ARROW_TYPES = {
        UP: {
          label: "Up",
          type: "APL_UP",
          flip: false,
        },
        UP_LEFT: {
          label: "Up Left Turn",
          type: "APL_UP_TURN",
          flip: true,
        },
        UP_RIGHT: {
          label: "Up Right Turn",
          type: "APL_UP_TURN",
          flip: false,
        },
        DUAL_TURN: {
          label: "Dual Turn",
          type: "APL_DUAL_TURN",
          flip: false,
        },
        LEFT_TURN: {
          label: "Left Turn",
          type: "APL_TURN",
          flip: true,
        },
        RIGHT_TURN: {
          label: "Right Turn",
          type: "APL_TURN",
          flip: false,
        },
        UP_CFX: {
          label: "CFX Up",
          type: "APL_UP_CFX",
          flip: false,
        },
        UP_LEFT_CFX: {
          label: "CFX Up Left Turn",
          type: "APL_UP_TURN_CFX",
          flip: true,
        },
        UP_RIGHT_CFX: {
          label: "CFX Up Right Turn",
          type: "APL_UP_TURN_CFX",
          flip: false,
        },
        LEFT_TURN_CFX: {
          label: "CFX Left Turn",
          type: "APL_TURN_CFX",
          flip: true,
        },
        RIGHT_TURN_CFX: {
          label: "CFX Right Turn",
          type: "APL_TURN_CFX",
          flip: false,
        },
      };

        const getDefaultAPLArrowSizeRem = (arrowType) => {
          if (arrowType === "APL_TURN") {
            return 3.5;
          }

          if (arrowType === "APL_TURN_CFX") {
            return 3.25;
          }

          if (arrowType === "APL_DUAL_TURN") {
            return 4.5;
          }

          return 4.75;
        };

        const DEFAULT_APL_ARROW_SPACING_REM = 12;
        const APL_EDGE_PADDING_REM = 0.45;
        const APL_EXIT_ONLY_LABEL_WIDTH_REM = 3.25;
        const APL_EXIT_ONLY_STRAIGHT_GAP_REM = 1.15;
        const APL_EXIT_ONLY_TURN_GAP_REM = 0.72;
        const APL_EXIT_ONLY_TURN_STEM_OFFSET_REM = 1.1;
        const APL_ARROW_ZONE_EXTRA_REM = 1.15;
        const APL_DIVIDER_ARROW_BOTTOM_OFFSET_REM = 0.45;
        const APL_DIVIDER_LINE_GAP_REM = 0.25;

        const normalizeAPLArrowKind = (kind) =>
          APL_ARROW_TYPES[kind] ? kind : "UP";

        const normalizeArrowMode = (mode) =>
          ["apl", "diagrammatic", "roundabout"].includes(mode) ? mode : "standard";

        const setCurrentPanelArrowMode = function (mode) {
          return runWithUndo(() => {
            const panel = getCurrentPanel();
            const sign = panel?.sign;

            if (!sign) {
              return;
            }

            const nextMode = normalizeArrowMode(mode);
            if (["apl", "roundabout"].includes(nextMode) && formHandler.blockHighwayOnlyFeature("This arrow type")) return;
            sign.arrowMode = nextMode;
            if (nextMode === "roundabout") window.SignMakerRoundabout.ensureSubpanels(sign);
            if (nextMode === "diagrammatic") window.SignMakerDiagrammatics.ensureStarter(sign);

            if (nextMode === "apl") {
              sign.guideArrow = "None";

              const guideArrowSelect = document.getElementById("guideArrow");
              if (guideArrowSelect) {
                guideArrowSelect.value = "None";
              }
            }

            formHandler.updateForm();
            redraw();
          });
        };

        const normalizeAPLArrowSpacing = (value, fallback = DEFAULT_APL_ARROW_SPACING_REM) => {
          const parsed = Number(value);
          return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
        };

      const getAPLArrowKindFromArrow = (arrow) => {
        if (!arrow) {
          return "UP";
        }

        if (arrow.type === "APL_UP") {
          return "UP";
        }

        if (arrow.type === "APL_UP_TURN") {
          return arrow.flip ? "UP_LEFT" : "UP_RIGHT";
        }

        if (arrow.type === "APL_DUAL_TURN") {
          return "DUAL_TURN";
        }

        if (arrow.type === "APL_TURN") {
          return arrow.flip ? "LEFT_TURN" : "RIGHT_TURN";
        }

        if (arrow.type === "APL_UP_CFX") {
          return "UP_CFX";
        }

        if (arrow.type === "APL_UP_TURN_CFX") {
          return arrow.flip ? "UP_LEFT_CFX" : "UP_RIGHT_CFX";
        }

        if (arrow.type === "APL_TURN_CFX") {
          return arrow.flip ? "LEFT_TURN_CFX" : "RIGHT_TURN_CFX";
        }

        return "UP";
      };

        const shouldResetAPLArrowSizeForTypeChange = (oldKind, newKind) => {
          const oldPreset = APL_ARROW_TYPES[normalizeAPLArrowKind(oldKind)];
          const newPreset = APL_ARROW_TYPES[normalizeAPLArrowKind(newKind)];

          if (!oldPreset || !newPreset) {
            return false;
          }

          return oldPreset.type !== newPreset.type;
        };

        const applyAPLArrowKind = (arrow, kind, { resetSizeOnTypeChange = false } = {}) => {
          const oldKind = arrow.kind || getAPLArrowKindFromArrow(arrow);
          const normalizedKind = normalizeAPLArrowKind(kind);
          const preset = APL_ARROW_TYPES[normalizedKind];

          arrow.kind = normalizedKind;
          arrow.type = preset.type;
          arrow.flip = preset.flip;

          if (
            resetSizeOnTypeChange &&
            shouldResetAPLArrowSizeForTypeChange(oldKind, normalizedKind)
          ) {
            arrow.arrowSizeRem = getDefaultAPLArrowSizeRem(arrow.type);
          }

          return arrow;
        };

      const normalizeAPLArrowObject = (arrow, fallbackSubPanelIndex = 0) => {
        if (!arrow) {
          return null;
        }

        const sign = getCurrentPanel().sign;
        const maxSubPanelIndex = Math.max(0, sign.subPanels.length - 1);

        if (!arrow.kind) {
          arrow.kind = getAPLArrowKindFromArrow(arrow);
        }

        applyAPLArrowKind(arrow, arrow.kind);

        if (arrow.placement !== "divider") {
          arrow.placement = "subpanel";
        }

        if (arrow.placement === "divider") {
          const dividerIndex =
            typeof arrow.dividerAfterSubPanelIndex === "number"
              ? arrow.dividerAfterSubPanelIndex
              : typeof arrow.subPanelIndex === "number"
                ? arrow.subPanelIndex
                : fallbackSubPanelIndex;

          arrow.dividerAfterSubPanelIndex = clamp(
            dividerIndex,
            0,
            Math.max(0, sign.subPanels.length - 2)
          );

          delete arrow.subPanelIndex;
        } else {
          arrow.subPanelIndex = clamp(
            typeof arrow.subPanelIndex === "number"
              ? arrow.subPanelIndex
              : fallbackSubPanelIndex,
            0,
            maxSubPanelIndex
          );

          delete arrow.dividerAfterSubPanelIndex;
        }

        arrow.dividerAfter = false;
        arrow.groupedWithDivider = false;

          const afterSpacing = Number(arrow.spacingAfterRem);
          const beforeSpacing = Number(arrow.spacingBeforeRem);

          if (arrow.aplSpacingInitialized !== true) {
            arrow.spacingAfterRem =
              Number.isFinite(afterSpacing) && afterSpacing > 0
                ? afterSpacing
                : DEFAULT_APL_ARROW_SPACING_REM;

            arrow.spacingBeforeRem =
              Number.isFinite(beforeSpacing) && beforeSpacing > 0
                ? beforeSpacing
                : DEFAULT_APL_ARROW_SPACING_REM;

            arrow.aplSpacingInitialized = true;
          } else {
            arrow.spacingAfterRem =
              Number.isFinite(afterSpacing) && afterSpacing >= 0
                ? afterSpacing
                : DEFAULT_APL_ARROW_SPACING_REM;

            arrow.spacingBeforeRem =
              Number.isFinite(beforeSpacing) && beforeSpacing >= 0
                ? beforeSpacing
                : DEFAULT_APL_ARROW_SPACING_REM;
          }

          if (!Number.isFinite(Number(arrow.arrowSizeRem))) {
            arrow.arrowSizeRem = getDefaultAPLArrowSizeRem(arrow.type);
          }

          return arrow;
      };

      const normalizeAllAPLArrows = () => {
        const sign = getCurrentPanel().sign;

        if (!Array.isArray(sign.aplArrows)) {
          sign.aplArrows = [];
        }

        sign.aplArrows.forEach((arrow, index) => {
          normalizeAPLArrowObject(arrow, index);
        });

        normalizeAPLArrowsForSubpanelDividerGroups(sign);
      };

    const getDefaultAPLArrowKindForSubPanel = (
      subPanelIndex,
      { useAdjacentDividerSuggestions = false } = {}
    ) => {
      const panel = getCurrentPanel();
      const sign = panel?.sign;
      const count = sign?.subPanels?.length || 0;

      const index = clamp(
        typeof subPanelIndex === "number"
          ? subPanelIndex
          : currentlySelectedSubPanelIndex,
        0,
        Math.max(0, count - 1)
      );

      const hasLeftExitTab =
        Array.isArray(panel?.exitTabs) &&
        panel.exitTabs.some(
          (exitTab) =>
            String(exitTab?.position || "").toLowerCase() === "left"
        );

      const getFallbackKind = () => {
        if (count === 2) {
          if (index === 0) {
            return hasLeftExitTab ? "LEFT_TURN" : "UP";
          }

          if (index === 1) {
            return hasLeftExitTab ? "UP" : "RIGHT_TURN";
          }
        }

        if (count === 3) {
          if (index === 0) return "LEFT_TURN";
          if (index === 1) return "UP";
          if (index === 2) return "RIGHT_TURN";
        }

        return "UP";
      };

      const getAdjacentDividerSuggestion = (side) => {
        const dividerAfterSubPanelIndex =
          side === "left" ? index - 1 : index;

        if (
          dividerAfterSubPanelIndex < 0 ||
          dividerAfterSubPanelIndex > count - 2
        ) {
          return null;
        }

        const dividerArrow = (sign.aplArrows || []).find(
          (arrow) =>
            arrow.placement === "divider" &&
            arrow.dividerAfterSubPanelIndex === dividerAfterSubPanelIndex
        );

        if (!dividerArrow) {
          return null;
        }

        const dividerKind = normalizeAPLArrowKind(
          dividerArrow.kind || getAPLArrowKindFromArrow(dividerArrow)
        );

        const isStrongDividerKind =
          dividerKind === "DUAL_TURN" ||
          dividerKind === "UP_LEFT" ||
          dividerKind === "UP_RIGHT";

        let suggestedKind = null;

        if (dividerKind === "UP") {
          suggestedKind = "UP";
        } else if (side === "left") {
          if (
            dividerKind === "UP_RIGHT" ||
            dividerKind === "DUAL_TURN" ||
            dividerKind === "RIGHT_TURN"
          ) {
            suggestedKind = "RIGHT_TURN";
          } else if (
            dividerKind === "UP_LEFT" ||
            dividerKind === "LEFT_TURN"
          ) {
            suggestedKind = "LEFT_TURN";
          }
        } else if (side === "right") {
          if (
            dividerKind === "UP_LEFT" ||
            dividerKind === "DUAL_TURN" ||
            dividerKind === "LEFT_TURN"
          ) {
            suggestedKind = "LEFT_TURN";
          } else if (
            dividerKind === "UP_RIGHT" ||
            dividerKind === "RIGHT_TURN"
          ) {
            suggestedKind = "RIGHT_TURN";
          }
        }

        if (!suggestedKind) {
          suggestedKind = dividerKind;
        }

        return {
          dividerKind,
          suggestedKind: normalizeAPLArrowKind(suggestedKind),
          isStrongDividerKind,
        };
      };

      if (useAdjacentDividerSuggestions) {
        const leftSuggestion = getAdjacentDividerSuggestion("left");
        const rightSuggestion = getAdjacentDividerSuggestion("right");

        if (leftSuggestion && rightSuggestion) {
          if (leftSuggestion.dividerKind === rightSuggestion.dividerKind) {
            return leftSuggestion.dividerKind;
          }

          if (leftSuggestion.suggestedKind === rightSuggestion.suggestedKind) {
            return leftSuggestion.suggestedKind;
          }

          if (
            leftSuggestion.isStrongDividerKind &&
            !rightSuggestion.isStrongDividerKind
          ) {
            return leftSuggestion.suggestedKind;
          }

          if (
            rightSuggestion.isStrongDividerKind &&
            !leftSuggestion.isStrongDividerKind
          ) {
            return rightSuggestion.suggestedKind;
          }

          return getFallbackKind();
        }

        if (leftSuggestion) {
          return leftSuggestion.suggestedKind;
        }

        if (rightSuggestion) {
          return rightSuggestion.suggestedKind;
        }
      }

      return getFallbackKind();
    };

    const getDefaultAPLDividerKind = (dividerAfterSubPanelIndex) => {
      const sign = getCurrentPanel().sign;
      const count = sign.subPanels.length;
      const index = clamp(
        typeof dividerAfterSubPanelIndex === "number" ? dividerAfterSubPanelIndex : 0,
        0,
        Math.max(0, count - 2)
      );

      if (count === 2) {
        return "UP_RIGHT";
      }

      if (count === 3) {
        return index === 0 ? "UP_LEFT" : "UP_RIGHT";
      }

      return "UP_RIGHT";
    };

    const getDefaultAPLArrowKindForSelectedSubPanel = () =>
      getDefaultAPLArrowKindForSubPanel(currentlySelectedSubPanelIndex);

    const getPreviousAPLSpacingForPlacement = ({
      placement,
      subPanelIndex,
      dividerAfterSubPanelIndex,
    }) => {
      const sign = getCurrentPanel().sign;

      if (placement === "divider") {
        const normalizedDividerIndex = getNearestVisibleAPLDividerIndex(
          sign,
          dividerAfterSubPanelIndex
        );

        const previousDividerArrows = sign.aplArrows.filter(
          (arrow) =>
            arrow.placement === "divider" &&
            arrow.dividerAfterSubPanelIndex === normalizedDividerIndex
        );

        const previousArrow = previousDividerArrows[previousDividerArrows.length - 1];

        if (previousArrow) {
          return normalizeAPLArrowSpacing(previousArrow.spacingAfterRem);
        }

        return DEFAULT_APL_ARROW_SPACING_REM;
      }

      const normalizedSubPanelIndex = getAPLGroupStartForSubPanelIndex(
        sign,
        subPanelIndex
      );

      const previousSubpanelArrows = sign.aplArrows.filter(
        (arrow) =>
          arrow.placement !== "divider" &&
          arrow.subPanelIndex === normalizedSubPanelIndex
      );

      const previousArrow = previousSubpanelArrows[previousSubpanelArrows.length - 1];

      if (previousArrow) {
        return normalizeAPLArrowSpacing(previousArrow.spacingAfterRem);
      }

      return DEFAULT_APL_ARROW_SPACING_REM;
    };

    const addAPLArrow = function (
      kind = null,
      {
        placement = "subpanel",
        subPanelIndex = currentlySelectedSubPanelIndex,
        dividerAfterSubPanelIndex = Math.max(0, currentlySelectedSubPanelIndex),
      } = {}
    ) {
      return runWithUndo(() => {
        const sign = getCurrentPanel().sign;
        normalizeAllAPLArrows();

        const normalizedPlacement = placement === "divider" ? "divider" : "subpanel";

        const normalizedSubPanelIndex = getAPLGroupStartForSubPanelIndex(
          sign,
          clamp(subPanelIndex, 0, Math.max(0, sign.subPanels.length - 1))
        );

        const normalizedDividerIndex = getNearestVisibleAPLDividerIndex(
          sign,
          clamp(dividerAfterSubPanelIndex, 0, Math.max(0, sign.subPanels.length - 2))
        );

        if (normalizedPlacement === "divider" && normalizedDividerIndex === null) {
          return;
        }

          const targetSubpanelAlreadyHasArrows =
            normalizedPlacement !== "divider" &&
            sign.aplArrows.some(
              (arrow) =>
                arrow.placement !== "divider" &&
                arrow.subPanelIndex === normalizedSubPanelIndex
            );

          const arrowKind = normalizeAPLArrowKind(
            kind || window.SignMakerGuideDefaults?.apl.kind ||
              (normalizedPlacement === "divider"
                ? getDefaultAPLDividerKind(normalizedDividerIndex)
                : getDefaultAPLArrowKindForSubPanel(normalizedSubPanelIndex, {
                    useAdjacentDividerSuggestions: !targetSubpanelAlreadyHasArrows,
                  }))
          );

        if (
          normalizedPlacement === "divider" &&
          sign.aplArrows.some(
            (arrow) =>
              arrow.placement === "divider" &&
              arrow.dividerAfterSubPanelIndex === normalizedDividerIndex
          )
        ) {
          return;
        }

        const inheritedSpacing = getPreviousAPLSpacingForPlacement({
          placement: normalizedPlacement,
          subPanelIndex: normalizedSubPanelIndex,
          dividerAfterSubPanelIndex: normalizedDividerIndex,
        });

        sign.newAPLArrow(APL_ARROW_TYPES[arrowKind].type);

        const newArrowIndex = sign.aplArrows.length - 1;
        const newArrow = sign.aplArrows[newArrowIndex];

        applyAPLArrowKind(newArrow, arrowKind);

        newArrow.placement = normalizedPlacement;

        if (newArrow.placement === "divider") {
          newArrow.dividerAfterSubPanelIndex = normalizedDividerIndex;
          delete newArrow.subPanelIndex;
        } else {
          newArrow.subPanelIndex = normalizedSubPanelIndex;
          delete newArrow.dividerAfterSubPanelIndex;
        }

        const defaults = window.SignMakerGuideDefaults?.apl || {};
        newArrow.spacingAfterRem = defaults.spacing ?? inheritedSpacing;
        newArrow.spacingBeforeRem = defaults.spacing ?? inheritedSpacing;
        newArrow.aplSpacingInitialized = true;
        newArrow.arrowSizeRem = defaults.size ?? getDefaultAPLArrowSizeRem(newArrow.type);
        newArrow.exitOnly = defaults.exitOnly === true;
        newArrow.dividerAfter = false;
        newArrow.groupedWithDivider = false;

        currentlySelectedAPLArrowIndex = newArrowIndex;

        formHandler.updateForm();
        redraw();
      });
    };

      const removeAPLArrowAt = function (arrowIndex) {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          normalizeAllAPLArrows();

          if (arrowIndex < 0 || arrowIndex >= sign.aplArrows.length) {
            return;
          }

          sign.aplArrows.splice(arrowIndex, 1);

          currentlySelectedAPLArrowIndex = clamp(
            currentlySelectedAPLArrowIndex,
            0,
            Math.max(0, sign.aplArrows.length - 1)
          );

          formHandler.updateForm();
          redraw();
        });
      };

      const removeAPLArrow = function () {
        return removeAPLArrowAt(currentlySelectedAPLArrowIndex);
      };

      const selectAPLArrow = function (index) {
        const sign = getCurrentPanel().sign;
        normalizeAllAPLArrows();

        currentlySelectedAPLArrowIndex = clamp(
          index,
          0,
          Math.max(0, sign.aplArrows.length - 1)
        );

        const arrow = sign.aplArrows[currentlySelectedAPLArrowIndex];

        if (arrow?.placement === "subpanel") {
          currentlySelectedSubPanelIndex = clamp(
            arrow.subPanelIndex,
            0,
            sign.subPanels.length - 1
          );
        } else if (arrow?.placement === "divider") {
          currentlySelectedSubPanelIndex = clamp(
            arrow.dividerAfterSubPanelIndex,
            0,
            sign.subPanels.length - 1
          );
        }

        formHandler.updateForm();
      };

      const updateAPLArrowType = function (kind, index = currentlySelectedAPLArrowIndex) {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          normalizeAllAPLArrows();

          if (index >= 0 && index < sign.aplArrows.length) {
              applyAPLArrowKind(sign.aplArrows[index], kind, {
                resetSizeOnTypeChange: true,
              });
            currentlySelectedAPLArrowIndex = index;

            formHandler.updateForm();
            redraw();
          }
        });
      };

      const toggleAPLArrowFlip = function (index) {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          normalizeAllAPLArrows();

          const targetIndex =
            typeof index === "number" ? index : currentlySelectedAPLArrowIndex;

          if (targetIndex >= 0 && targetIndex < sign.aplArrows.length) {
            const arrow = sign.aplArrows[targetIndex];

            if (arrow.kind === "UP_LEFT") {
              applyAPLArrowKind(arrow, "UP_RIGHT");
            } else if (arrow.kind === "UP_RIGHT") {
              applyAPLArrowKind(arrow, "UP_LEFT");
            } else if (arrow.kind === "LEFT_TURN") {
              applyAPLArrowKind(arrow, "RIGHT_TURN");
            } else if (arrow.kind === "RIGHT_TURN") {
              applyAPLArrowKind(arrow, "LEFT_TURN");
            } else if (arrow.kind === "UP_LEFT_CFX") {
              applyAPLArrowKind(arrow, "UP_RIGHT_CFX");
            } else if (arrow.kind === "UP_RIGHT_CFX") {
              applyAPLArrowKind(arrow, "UP_LEFT_CFX");
            } else if (arrow.kind === "LEFT_TURN_CFX") {
              applyAPLArrowKind(arrow, "RIGHT_TURN_CFX");
            } else if (arrow.kind === "RIGHT_TURN_CFX") {
              applyAPLArrowKind(arrow, "LEFT_TURN_CFX");
            } else {
              arrow.flip = !arrow.flip;
            }

            currentlySelectedAPLArrowIndex = targetIndex;

            formHandler.updateForm();
            redraw();
          }
        });
      };

      const addAPLDivider = function () {
        return;
      };

      const setAPLArrowSpacing = function (arrowIndex, spacingRem, options = {}) {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          normalizeAllAPLArrows();

          if (arrowIndex >= 0 && arrowIndex < sign.aplArrows.length) {
            const parsedSpacing = parseFloat(spacingRem);
              sign.aplArrows[arrowIndex].spacingAfterRem =
                Number.isFinite(parsedSpacing) && parsedSpacing >= 0
                  ? parsedSpacing
                  : DEFAULT_APL_ARROW_SPACING_REM;
              sign.aplArrows[arrowIndex].aplSpacingInitialized = true;

            formHandler.updateForm();
            redraw();
          }
        }, options);
      };
    
        const setAPLArrowBeforeSpacing = function (arrowIndex, spacingRem, options = {}) {
          return runWithUndo(() => {
            const sign = getCurrentPanel().sign;

            if (arrowIndex >= 0 && arrowIndex < sign.aplArrows.length) {
              const parsedSpacing = parseFloat(spacingRem);
                sign.aplArrows[arrowIndex].spacingBeforeRem =
                  Number.isFinite(parsedSpacing) && parsedSpacing >= 0
                    ? parsedSpacing
                    : DEFAULT_APL_ARROW_SPACING_REM;
                sign.aplArrows[arrowIndex].aplSpacingInitialized = true;

              formHandler.updateForm();
              redraw();
            }
          }, options);
        };
    
        const setAPLArrowSize = function (arrowIndex, sizeRem, options = {}) {
          return runWithUndo(() => {
            const sign = getCurrentPanel().sign;
            normalizeAllAPLArrows();

            if (arrowIndex >= 0 && arrowIndex < sign.aplArrows.length) {
              const parsedSize = parseFloat(sizeRem);
              sign.aplArrows[arrowIndex].arrowSizeRem =
                Number.isFinite(parsedSize) && parsedSize > 0
                  ? parsedSize
                  : getDefaultAPLArrowSizeRem(sign.aplArrows[arrowIndex].type);

              formHandler.updateForm();
              redraw();
            }
          }, options);
        };

      const setAPLExitOnly = function (index, isExitOnly) {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          normalizeAllAPLArrows();

          if (index >= 0 && index < sign.aplArrows.length) {
            sign.aplArrows[index].exitOnly = !!isExitOnly;
            currentlySelectedAPLArrowIndex = index;

            formHandler.updateForm();
            redraw();
          }
        });
      };

      const setAPLExitOnlyMergeAdjacent = function (mergeAdjacent) {
        return runWithUndo(() => {
          getCurrentPanel().sign.aplExitOnlyMergeAdjacent = !!mergeAdjacent;
          formHandler.updateForm();
          redraw();
        });
      };

      const setAPLLayoutSetting = function (property, value) {
        if (!["aplExtendSubpanelDividers", "aplArrowDivider"].includes(property)) return;
        return runWithUndo(() => {
          getCurrentPanel().sign[property] = value === true;
          formHandler.updateForm();
          redraw();
        });
      };

      const setAPLExitOnlyTextSetting = function (index, property, value, { live = false } = {}) {
        const sign = getCurrentPanel().sign;
        const arrow = sign.aplArrows?.[index];
        if (!arrow || !["left", "right", "font", "size", "spacing"].includes(property)) return;
        beginUndoableChange();
        arrow.aplExitText ||= {};
        arrow.aplExitText[property] = value;
        formHandler.updateForm();
        redraw();
        if (!live) endUndoableChange();
      };

      const moveAPLArrow = function (
        fromIndex,
        {
          placement = "subpanel",
          subPanelIndex = 0,
          dividerAfterSubPanelIndex = 0,
          beforeIndex = null,
        } = {}
      ) {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          normalizeAllAPLArrows();

          if (fromIndex < 0 || fromIndex >= sign.aplArrows.length) {
            return;
          }

            if (
              placement === "divider" &&
              sign.aplArrows.some(
                (arrow, index) =>
                  index !== fromIndex &&
                  arrow.placement === "divider" &&
                  arrow.dividerAfterSubPanelIndex === dividerAfterSubPanelIndex
              )
            ) {
              return;
            }

            const [arrow] = sign.aplArrows.splice(fromIndex, 1);

          arrow.placement = placement === "divider" ? "divider" : "subpanel";

          if (arrow.placement === "divider") {
            const normalizedDividerIndex = clamp(
              Number.isFinite(Number(dividerAfterSubPanelIndex)) ? Number(dividerAfterSubPanelIndex) : 0,
              0,
              Math.max(0, sign.subPanels.length - 2)
            );
            arrow.dividerAfterSubPanelIndex = normalizedDividerIndex;
            delete arrow.subPanelIndex;
          } else {
            arrow.subPanelIndex = clamp(
              subPanelIndex,
              0,
              Math.max(0, sign.subPanels.length - 1)
            );
            delete arrow.dividerAfterSubPanelIndex;
          }

          let insertIndex =
            typeof beforeIndex === "number"
              ? clamp(beforeIndex, 0, sign.aplArrows.length)
              : sign.aplArrows.length;

          if (fromIndex < insertIndex) {
            insertIndex--;
          }

          sign.aplArrows.splice(insertIndex, 0, arrow);
          currentlySelectedAPLArrowIndex = insertIndex;

          formHandler.updateForm();
          redraw();
        });
      };

    const initializeAPLArrowsForCurrentPanel = function () {
      return runWithUndo(() => {
        const panel = getCurrentPanel();
        const sign = panel?.sign;

        if (!sign || !Array.isArray(sign.subPanels)) {
          return;
        }

          normalizeAllAPLArrows();

          sign.arrowMode = "apl";
          sign.guideArrow = "None";

          const guideArrowSelect = document.getElementById("guideArrow");
          if (guideArrowSelect) {
            guideArrowSelect.value = "None";
          }

          if (sign.aplPresetInitialized || sign.aplArrows.length > 0) {
            sign.aplPresetInitialized = true;
            formHandler.updateForm();
            redraw();
            return;
          }

        const makePresetArrow = ({
          kind,
          type,
          flip,
          placement,
          subPanelIndex,
          dividerAfterSubPanelIndex,
        }) => {
          sign.newAPLArrow(type);

          const arrow = sign.aplArrows[sign.aplArrows.length - 1];

          Object.assign(arrow, {
            kind,
            type,
            flip,
            placement,
            spacingAfterRem: window.SignMakerGuideDefaults?.apl.spacing ?? DEFAULT_APL_ARROW_SPACING_REM,
            spacingBeforeRem: window.SignMakerGuideDefaults?.apl.spacing ?? DEFAULT_APL_ARROW_SPACING_REM,
            aplSpacingInitialized: true,
            arrowSizeRem: window.SignMakerGuideDefaults?.apl.size ?? getDefaultAPLArrowSizeRem(type),
            exitOnly: window.SignMakerGuideDefaults?.apl.exitOnly === true,
            dividerAfter: false,
            groupedWithDivider: false,
          });

          if (placement === "divider") {
            arrow.dividerAfterSubPanelIndex = dividerAfterSubPanelIndex;
            delete arrow.subPanelIndex;
          } else {
            arrow.subPanelIndex = subPanelIndex;
            delete arrow.dividerAfterSubPanelIndex;
          }
        };

        const aplGroups = getAPLSubpanelGroupsForSign(sign);
        const count = aplGroups.length;

        if (count === 1) {
          makePresetArrow({
            kind: "UP",
            type: "APL_UP",
            flip: false,
            placement: "subpanel",
            subPanelIndex: aplGroups[0]?.start || 0,
          });
        } else if (count === 2) {
          makePresetArrow({
            kind: "UP",
            type: "APL_UP",
            flip: false,
            placement: "subpanel",
            subPanelIndex: aplGroups[0].start,
          });

          makePresetArrow({
            kind: "RIGHT_TURN",
            type: "APL_TURN",
            flip: false,
            placement: "subpanel",
            subPanelIndex: aplGroups[1].start,
          });

          makePresetArrow({
            kind: "UP_RIGHT",
            type: "APL_UP_TURN",
            flip: false,
            placement: "divider",
            dividerAfterSubPanelIndex: aplGroups[0].end,
          });
        } else if (count === 3) {
          makePresetArrow({
            kind: "LEFT_TURN",
            type: "APL_TURN",
            flip: true,
            placement: "subpanel",
            subPanelIndex: aplGroups[0].start,
          });

          makePresetArrow({
            kind: "UP",
            type: "APL_UP",
            flip: false,
            placement: "subpanel",
            subPanelIndex: aplGroups[1].start,
          });

          makePresetArrow({
            kind: "RIGHT_TURN",
            type: "APL_TURN",
            flip: false,
            placement: "subpanel",
            subPanelIndex: aplGroups[2].start,
          });

          makePresetArrow({
            kind: "UP_LEFT",
            type: "APL_UP_TURN",
            flip: true,
            placement: "divider",
            dividerAfterSubPanelIndex: aplGroups[0].end,
          });

          makePresetArrow({
            kind: "UP_RIGHT",
            type: "APL_UP_TURN",
            flip: false,
            placement: "divider",
            dividerAfterSubPanelIndex: aplGroups[1].end,
          });
        } else {
          aplGroups.forEach((group, groupIndex) => {
            makePresetArrow({
              kind:
                groupIndex === 0
                  ? "LEFT_TURN"
                  : groupIndex === aplGroups.length - 1
                    ? "RIGHT_TURN"
                    : "UP",
              type:
                groupIndex === 0 || groupIndex === aplGroups.length - 1
                  ? "APL_TURN"
                  : "APL_UP",
              flip: groupIndex === 0,
              placement: "subpanel",
              subPanelIndex: group.start,
            });

            if (groupIndex < aplGroups.length - 1) {
              makePresetArrow({
                kind: groupIndex === 0 ? "UP_LEFT" : "UP_RIGHT",
                type: "APL_UP_TURN",
                flip: groupIndex === 0,
                placement: "divider",
                dividerAfterSubPanelIndex: group.end,
              });
            }
          });
        }

        sign.aplPresetInitialized = true;
        currentlySelectedAPLArrowIndex = 0;

        formHandler.updateForm();
        redraw();
      });
    };

      const addAPLSubPanelLeftAndOpen = function () {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          const oldSelected = currentlySelectedSubPanelIndex;

          sign.newSubPanel();
          const newSubPanel = sign.subPanels.pop();
          sign.subPanels.splice(oldSelected, 0, newSubPanel);

          currentlySelectedSubPanelIndex = oldSelected;
          currentlySelectedRowIndex = 0;
          currentlySelectedBlockIndex = 0;

          formHandler.updateForm();
          redraw();
        });
      };

      const addAPLSubPanelRightAndOpen = function () {
        return runWithUndo(() => {
          const sign = getCurrentPanel().sign;
          const oldSelected = currentlySelectedSubPanelIndex;

          sign.newSubPanel();
          const newSubPanel = sign.subPanels.pop();
          sign.subPanels.splice(oldSelected + 1, 0, newSubPanel);

          currentlySelectedSubPanelIndex = oldSelected;
          currentlySelectedRowIndex = 0;
          currentlySelectedBlockIndex = 0;

          formHandler.updateForm();
          redraw();
        });
      };

// END OF APL_ARROW_TYPES

  const buildMileageTemplate = () => {
    const destinations = ["A", "B", "C"];
    const rows = destinations.map((label) => [
      new ControlTextElement({ textContent: `Destination ${label}` }),
      new DividerElement({ visible: false, dividerWidth: 3, dividerMeasurement: "rem" }),
      new ControlTextElement({ textContent: "X" }),
    ]);
    const blockProperties = rows.map(() => new Block());
    return { rows, blockProperties };
  };

  const buildSimpleExitTemplate = () => {
    const actionMessage = new ActionMessageElement();
    actionMessage.textContent = "Distance";
    actionMessage.fontFamily = "Series EM";

    const rows = [
      [new ShieldElement({ shieldBase: "I", routeNumber: "X" })],
      [new ControlTextElement({ textContent: "Destination" })],
      [actionMessage],
    ];
    const blockProperties = [new Block(), new Block(), new Block()];
    return { rows, blockProperties };
  };

  const buildTolledExitTemplate = () => {
    const rows = [
      [
        new TollLogoElement({ logo: "MUTCD", logoHeight: 2 }),
        new ControlTextElement({
          textContent: "OR",
          fontSize: 50,
          fontFamily: "Series E",
          textColor: "Black",
        }),
        new ControlTextElement({
          textContent: "PAY BY\\nPLATE",
          fontSize: 50,
          fontFamily: "Series E",
          textColor: "Black",
        }),
      ],
      [
        new DividerElement({
          dividerWidth: 100,
          dividerMeasurement: "%",
          dividerColor: "Black",
          fullBleed: true,
        }),
      ],
      [new ControlTextElement({ textContent: "Destination" })],
    ];
    const blockProperties = [
      new Block({ backgroundColor: "White", bottomPadding: 0.25 }),
      new Block(),
      new Block(),
    ];
    return { rows, blockProperties };
  };

  const buildControlCitiesAdvanceJunctionTemplate = () => {
    const actionMessage = new ActionMessageElement();
    actionMessage.textContent = "Distance";
    actionMessage.fontFamily = "Series EM";

    const rows = [
      [
        new ShieldElement({
          shieldBase: "I",
          routeNumber: "X",
          bannerType: "Jct",
          bannerPosition: "Left",
        }),
      ],
      [new ControlTextElement({ textContent: "Destination A\\nDestination B" })],
      [actionMessage],
    ];
    const blockProperties = [new Block(), new Block(), new Block()];
    return { rows, blockProperties };
  };

    const applyTemplate = (templateName) => {
      return runWithUndo(() => {
        const confirmationMessage =
          "Are you sure you want to apply this template? THIS WILL OVERRIDE YOUR CURRENT SUBPANEL!";
        if (!window.confirm(confirmationMessage)) {
          return;
        }
        const subPanel = getCurrentSubPanel();
        if (!subPanel) {
          return;
        }
        let templateData = null;
        switch (templateName) {
          case "mileage-sign":
            templateData = buildMileageTemplate();
            break;
          case "simple-exit":
            templateData = buildSimpleExitTemplate();
            break;
          case "tolled-exit":
            templateData = buildTolledExitTemplate();
            break;
          case "control-cities-advance-junction":
            templateData = buildControlCitiesAdvanceJunctionTemplate();
            break;
          default:
            return;
        }
        subPanel.blockElements = new Control(templateData);
        currentlySelectedRowIndex = 0;
        currentlySelectedBlockIndex = 0;
        formHandler.updateForm();
        redraw();
      });
    };

  /**
    Download the sign from options
  */

  function getFile() {
    if (fileInfo.panel == -1) {
      /*
        post.showPost === true means the post is hidden.
        When hidden, export only the panel container so the old post area is not captured.
      */
      if (post.showPost === true) {
        return document.querySelector("#panelContainer");
      }

      return document.querySelector("#postContainer");
    }

    const selectedPanels = getDownloadPanelSelection();

    if (!selectedPanels.length) {
      return null;
    }

    return document.querySelector("#panelContainer");
  }

  const downloadFile = function (url, ending, baseName = "downloadedSign") {
    const now = new Date();
    const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
    const timestamp = localTime.toISOString().slice(0, -1).replaceAll(":", "");
    const link = document.createElement("a");
    link.href = url;
    link.download = `${baseName} - ${timestamp}${ending}`;
    link.hidden = true;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  };

  const dataUrlToBlob = async (dataURL, fallbackMimeType = "application/octet-stream") => {
    const response = await fetch(dataURL);
    const blob = await response.blob();

    if (blob.type || !fallbackMimeType) {
      return blob;
    }

    return new Blob([await blob.arrayBuffer()], { type: fallbackMimeType });
  };

  let imageExportLibraryPromise = null;
  const loadImageExportLibrary = () => {
    if (window.htmlToImage) return Promise.resolve(window.htmlToImage);
    if (imageExportLibraryPromise) return imageExportLibraryPromise;
    imageExportLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      let timer;
      const finish = error => {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        script.remove();
        if (error || !window.htmlToImage) {
          imageExportLibraryPromise = null;
          reject(error || new Error("The image export library did not initialize."));
        } else resolve(window.htmlToImage);
      };
      script.src = new URL("js/HtmlToImage.js", document.baseURI).href;
      script.async = true;
      script.onload = () => finish();
      script.onerror = () => finish(new Error("Unable to load the image export library. Please retry."));
      timer = setTimeout(() => finish(new Error("Loading the image export library timed out. Please retry.")), 20000);
      document.head.appendChild(script);
    });
    return imageExportLibraryPromise;
  };

  const trimTransparentExportRows = (canvas) => {
    const { width, height } = canvas;
    const context = canvas.getContext("2d");
    const rowsPerRead = Math.max(1, Math.floor(65536 / width));
    const findPaintedRow = (step) => {
      let row = step === 1 ? 0 : height - 1;
      while (row >= 0 && row < height) {
        const count = Math.min(rowsPerRead, step === 1 ? height - row : row + 1);
        const start = step === 1 ? row : row - count + 1;
        const { data } = context.getImageData(0, start, width, count);
        const stride = width * 4;
        for (let offset = step === 1 ? 0 : count - 1; offset >= 0 && offset < count; offset += step) {
          const end = (offset + 1) * stride;
          for (let alpha = offset * stride + 3; alpha < end; alpha += 4) {
            if (data[alpha] !== 0) return start + offset;
          }
        }
        row += step * count;
      }
      return -1;
    };
    const top = findPaintedRow(1);
    if (top < 0) return canvas;
    const bottom = findPaintedRow(-1);
    if (top === 0 && bottom === height - 1) return canvas;

    const cropped = document.createElement("canvas");
    cropped.width = width;
    cropped.height = bottom - top + 1;
    cropped.getContext("2d").drawImage(canvas, 0, top, width, cropped.height, 0, 0, width, cropped.height);
    return cropped;
  };

  const renderExportImage = async (exportElement, exportOptions, trimRows) => {
    const pixelRatio = getExportPixelRatio();
    const options = { ...exportOptions, pixelRatio, skipAutoScale: true };
    const htmlToImage = await loadImageExportLibrary();
    if (trimRows) {
      const canvas = trimTransparentExportRows(await htmlToImage.toCanvas(exportElement, options));
      return { pngDataUrl: canvas.toDataURL(), width: canvas.width, height: canvas.height };
    }
    return {
      pngDataUrl: await htmlToImage.toPng(exportElement, options),
      width: Math.max(1, Math.ceil(options.width * pixelRatio)),
      height: Math.max(1, Math.ceil(options.height * pixelRatio)),
    };
  };

  const shouldUseVectorPNG = () => {
    const { userAgent = "", maxTouchPoints = 0 } = window.navigator || {};
    return window.SignMakerMobile?.active === true ||
      /\b(?:iPhone|iPad|iPod)\b/i.test(userAgent) ||
      (maxTouchPoints > 1 && /\bMacintosh\b/i.test(userAgent));
  };

  const rasterizeVectorArtwork = async (svg, width, height, trimRows) => {
    const imageURL = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const image = new Image();
      image.src = imageURL;
      await image.decode();

      // Paint the sign artwork onto an alpha-enabled canvas, without the
      // HTML capture path that can introduce a matte on iOS.
      const pixelRatio = getExportPixelRatio();
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(width * pixelRatio));
      canvas.height = Math.max(1, Math.ceil(height * pixelRatio));
      const context = canvas.getContext("2d", { alpha: true });
      if (!context) throw new Error("Unable to create a canvas for image export.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      return trimRows ? trimTransparentExportRows(canvas) : canvas;
    } finally {
      URL.revokeObjectURL(imageURL);
    }
  };

  const encodePNG = canvas => new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Unable to encode the sign as PNG."));
    }, "image/png");
  });

  const lazyExportScript = (source, exportName, label) => {
    let loaded;
    return () => {
      if (loaded) return loaded;
      loaded = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const finish = error => {
          clearTimeout(timer);
          script.remove();
          if (error) reject(error);
          else resolve(window[exportName]);
        };
        const timer = setTimeout(() => finish(new Error(`Loading ${label} timed out. Please retry.`)), 20000);
        script.src = new URL(source, document.baseURI).href;
        script.onload = () => finish(window[exportName] ? null : new Error(`${label} did not initialize.`));
        script.onerror = () => finish(new Error(`Unable to load ${label}. Please retry.`));
        document.head.appendChild(script);
      }).catch(error => { loaded = null; throw error; });
      return loaded;
    };
  };
  const loadVectorExport = lazyExportScript("js/VectorExport.js", "SignMakerVectorExport", "SVG export");
  const loadWebPEncoder = lazyExportScript("js/vendor/webp/encoder.js", "SignMakerWebPEncoder", "WebP export");

  const rasterDownloadFormat = () => window.SignMakerMobile?.isIPad?.() ? "WebP" : "PNG";

  let copyButtonRestoreTimer=null,copySignInProgress=false;
  const setCopyButtonState = (state) => {
    const button = document.getElementById("copySign");
    const icon = button?.querySelector(".material-symbols-outlined");

    if (!button || !icon) {
      return;
    }

    if (copyButtonRestoreTimer) {
      clearTimeout(copyButtonRestoreTimer);
      copyButtonRestoreTimer = null;
    }

    const restore = () => {
      button.disabled = false;
      button.classList.remove("activated");
      button.dataset.tooltip = "Copy Sign (right-click to choose a panel)";
      icon.textContent = "content_copy";
    };

    if (state === "copying") {
      button.disabled = true;
      button.classList.remove("activated");
      button.dataset.tooltip = "Copying...";
      icon.textContent = "hourglass_empty";
      return;
    }

    if (state === "copied") {
      button.disabled = false;
      button.classList.add("activated");
      button.dataset.tooltip = "Copied";
      icon.textContent = "check";
      copyButtonRestoreTimer = setTimeout(restore, 1400);
      return;
    }

    if (state === "downloaded") {
      button.disabled = false;
      button.classList.add("activated");
      button.dataset.tooltip = "Downloaded PNG";
      icon.textContent = "download_done";
      copyButtonRestoreTimer = setTimeout(restore, 1800);
      return;
    }

    if (state === "error") {
      button.disabled = false;
      button.classList.remove("activated");
      button.dataset.tooltip = "Copy Failed";
      icon.textContent = "error";
      copyButtonRestoreTimer = setTimeout(restore, 1800);
      return;
    }

    restore();
  };

const downloadBlob = function (blob, ending, name) {
    const url = URL.createObjectURL(blob);
    downloadFile(url, ending, name);
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const decodeRasterBlob = async blob => {
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { alpha: true });
      if (!context) throw new Error("Unable to create a canvas for WebP export.");
      context.drawImage(image, 0, 0);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const downloadRasterImage = async (source, name) => {
    const isBlob = source instanceof Blob;
    if (rasterDownloadFormat() === "PNG") {
      downloadBlob(isBlob ? source : await encodePNG(source), ".png", name);
      return;
    }

    const encode = await loadWebPEncoder();
    const canvas = isBlob ? await decodeRasterBlob(source) : source;
    if (canvas.width > 16383 || canvas.height > 16383) {
      throw new Error("WebP supports up to 16,383 pixels per side. Lower the export resolution and try again.");
    }
    const context = canvas.getContext("2d", { alpha: true });
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const bytes = await encode(imageData);
    downloadBlob(new Blob([bytes], { type: "image/webp" }), ".webp", name);
  };

const copyExportTargetToClipboard = async function (file, selectedPanelIndexSet) {
    if (!file) {
      throw new Error("No export target found");
    }

    const blobPromise = saveSign(file, true, false, selectedPanelIndexSet);
    let renderedBlob = null;
    const getRenderedBlob = async () => {
      if (!renderedBlob) {
        renderedBlob = await blobPromise;
      }
      return renderedBlob;
    };
    const canWriteImage =
      navigator.clipboard &&
      typeof navigator.clipboard.write === "function" &&
      typeof ClipboardItem !== "undefined";

    if (canWriteImage) {
      try {
        let clipboardItem;
        try {
          clipboardItem = new ClipboardItem({ "image/png": blobPromise });
        } catch (itemError) {
          clipboardItem = new ClipboardItem({
            "image/png": await getRenderedBlob(),
          });
        }

        await navigator.clipboard.write([clipboardItem]);
        return "copied";
      } catch (clipboardError) {
        console.error("Clipboard image write failed", clipboardError);
        const blob = await getRenderedBlob();
        await downloadRasterImage(blob);
        alert(
          `This browser blocked image clipboard access, so the ${rasterDownloadFormat()} was downloaded instead.`
        );
        return "downloaded";
      }
    }

    const blob = await getRenderedBlob();
    await downloadRasterImage(blob);
    alert(
      `This browser does not support copying images directly, so the ${rasterDownloadFormat()} was downloaded instead.`
    );
    return "downloaded";
  };
  const copySignToClipboard = async function(panelIndex=null) {
    flushPendingLivePreview();
    if(copySignInProgress) return false;
    copySignInProgress=true;setCopyButtonState('copying');
    try {
      const selectedPanelIndexSet=Number.isInteger(panelIndex)?new Set([panelIndex]):null;
      const file=Number.isInteger(panelIndex)||post.copySignsOnly!==false?document.getElementById('panelContainer'):document.getElementById('postContainer');
      const result=await copyExportTargetToClipboard(file,selectedPanelIndexSet);
      setCopyButtonState(result);return result==='copied';
    }catch(error){setCopyButtonState('error');alert('Unable to copy the sign: '+error.message);return false;}
    finally {copySignInProgress=false;}
  };
  const closeCopyPanelContextMenu = (restoreFocus = false) => window.SignMakerCopyPanelMenu.close(restoreFocus);
  const openCopyPanelContextMenu = event => window.SignMakerCopyPanelMenu.open(event, {
    getExportablePanelGroups, copySignToClipboard, copySignInProgress
  });

  const copyBlobToClipboard = async (blobOrPromise, mimeType, fileName = "copiedSign") => {
    if (
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== "function" ||
      typeof ClipboardItem === "undefined"
    ) {
      throw new Error("This browser does not support copying images directly.");
    }

    if (
      typeof ClipboardItem.supports === "function" &&
      !ClipboardItem.supports(mimeType)
    ) {
      throw new Error(`This browser does not support copying ${mimeType} to the clipboard.`);
    }

    const clipboardBlob = Promise.resolve(blobOrPromise).then((blob) =>
      typeof File !== "undefined" && fileName
        ? new File([blob], fileName, { type: mimeType })
        : blob
    );
    // A clipboard rejection can arrive before a pending export finishes.
    clipboardBlob.catch(() => {});

    let clipboardItem;

    try {
      clipboardItem = new ClipboardItem({ [mimeType]: clipboardBlob });
    } catch (error) {
      clipboardItem = new ClipboardItem({ [mimeType]: await clipboardBlob });
    }

    await navigator.clipboard.write([clipboardItem]);
  };

  const copyTextToClipboard = async (text) => {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      throw new Error("This browser does not support copying text directly.");
    }

    await navigator.clipboard.writeText(text);
  };

  const flashDownloadActionButton = (buttonId, labelText, iconText = "check") => {
    const button = document.getElementById(buttonId);

    if (!button) {
      return;
    }

    const icon = button.querySelector(".material-symbols-outlined");
    const label = button.querySelector(".downloadActionLabel, .buttonLabel");
    const originalIcon = icon ? icon.textContent : "";
    const originalLabel = label ? label.textContent : "";

    if (button._downloadActionRestoreTimer) {
      window.clearTimeout(button._downloadActionRestoreTimer);
    }

    button.classList.add("activated");

    if (icon) {
      icon.textContent = iconText;
    }

    if (label) {
      label.textContent = labelText;
    }

    button._downloadActionRestoreTimer = window.setTimeout(() => {
      button.classList.remove("activated");

      if (icon) {
        icon.textContent = originalIcon;
      }

      if (label) {
        label.textContent = originalLabel;
      }
    }, 1400);
  };
    
    const waitForImagesInElement = async (root, timeoutMs = 2500) => {
      if (!root) {
        return;
      }

      const images = Array.from(root.querySelectorAll("img"));
      if (!images.length) {
        return;
      }

      for (const img of images) {
        img.loading = "eager";
        img.decoding = "sync";
      }

      const imagePromises = images.map((img) => {
        if (img.complete) {
          return Promise.resolve();
        }

        return new Promise((resolve) => {
          const done = () => {
            img.removeEventListener("load", done);
            img.removeEventListener("error", done);
            resolve();
          };
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        });
      });

      await Promise.race([
        Promise.all(imagePromises),
        new Promise((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
    };
  
  const waitForNextFrame = () =>
    new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve);
      });
    });

  const normalizeExportResolutionScale = (value) => {
    const rawValue = value == null ? "" : String(value).trim();
    const parsed = rawValue === "" ? NaN : Number(rawValue);
    const safeValue = Number.isFinite(parsed)
      ? Math.round(parsed)
      : DEFAULT_EXPORT_RESOLUTION_SCALE;

    return Math.max(
      MIN_EXPORT_RESOLUTION_SCALE,
      Math.min(MAX_EXPORT_RESOLUTION_SCALE, safeValue)
    );
  };

  const getStoredExportResolutionScale = () => {
    try {
      return normalizeExportResolutionScale(
        window.localStorage.getItem(EXPORT_RESOLUTION_STORAGE_KEY)
      );
    } catch (error) {
      return DEFAULT_EXPORT_RESOLUTION_SCALE;
    }
  };

  const getSelectedExportResolutionScale = () => {
    const slider = document.getElementById("downloadResolution");
    return normalizeExportResolutionScale(
      slider ? slider.value : getStoredExportResolutionScale()
    );
  };

  const updateDownloadResolutionDisplay = () => {
    const slider = document.getElementById("downloadResolution");
    const output = document.getElementById("downloadResolutionValue");

    if (!slider) {
      return;
    }

    const scale = normalizeExportResolutionScale(slider.value);
    slider.value = String(scale);

    if (output) {
      output.value = `${scale}×`;
      output.textContent = `${scale}×`;
    }
  };

  const bindDownloadResolutionControl = () => {
    const slider = document.getElementById("downloadResolution");

    if (!slider || slider.dataset.exportResolutionBound === "true") {
      return;
    }

    slider.dataset.exportResolutionBound = "true";
    slider.min = String(MIN_EXPORT_RESOLUTION_SCALE);
    slider.max = String(MAX_EXPORT_RESOLUTION_SCALE);
    slider.step = "1";
    slider.value = String(getStoredExportResolutionScale());
    updateDownloadResolutionDisplay();

    let previewTimer = null;

    slider.addEventListener("input", () => {
      updateDownloadResolutionDisplay();

      try {
        window.localStorage.setItem(
          EXPORT_RESOLUTION_STORAGE_KEY,
          String(getSelectedExportResolutionScale())
        );
      } catch (error) {
      }

      window.clearTimeout(previewTimer);
      previewTimer = window.setTimeout(() => {
        updatePreview();
      }, 180);
    });
  };

  const getExportPixelRatio = () => getSelectedExportResolutionScale();

  const getExportBox = (element) => {
    const rect = element.getBoundingClientRect();

    // The static wrapper is the deliberate crop. Its scrollWidth can include
    // overflowing descendants even though they are clipped by the wrapper.
    if (element.classList.contains("exportStaticCaptureWrapper")) {
      return {
        width: Math.ceil(Math.max(rect.width, 1)),
        height: Math.ceil(Math.max(rect.height, 1)),
      };
    }

    return {
      width: Math.ceil(
        Math.max(rect.width, element.scrollWidth, element.offsetWidth, 1)
      ),
      height: Math.ceil(
        Math.max(rect.height, element.scrollHeight, element.offsetHeight, 1)
      ),
    };
  };

  const fitDownloadPreviewImage = (image, previewArea) => {
    if (!image || !previewArea) {
      return;
    }

    const previewStyle = window.getComputedStyle(previewArea);
    const horizontalPadding =
      (parseFloat(previewStyle.paddingLeft) || 0) +
      (parseFloat(previewStyle.paddingRight) || 0);
    const verticalPadding =
      (parseFloat(previewStyle.paddingTop) || 0) +
      (parseFloat(previewStyle.paddingBottom) || 0);
    const availableWidth = Math.max(1, previewArea.clientWidth - horizontalPadding);
    const availableHeight = Math.max(1, previewArea.clientHeight - verticalPadding);
    const imageWidth = image.naturalWidth || availableWidth;
    const imageHeight = image.naturalHeight || availableHeight;
    const fitScale = Math.min(
      availableWidth / imageWidth,
      availableHeight / imageHeight
    );

    image.style.width = Math.max(1, Math.floor(imageWidth * fitScale)) + "px";
    image.style.height = Math.max(1, Math.floor(imageHeight * fitScale)) + "px";
    image.style.maxWidth = availableWidth + "px";
    image.style.maxHeight = availableHeight + "px";
  };

  const readBlobAsDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

  let exportAssetLibraryPromise;
  const loadExportAssetLibrary = () => {
    if (!exportAssetLibraryPromise) {
      exportAssetLibraryPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const finish = error => {
          clearTimeout(timer);script.remove();
          script.onload = script.onerror = null;
          error ? reject(error) : resolve(window.SignMakerExportAssets);
        };
        const timer = setTimeout(() => finish(new Error('Export resources timed out. Please retry.')), 20000);
        script.src = new URL('js/ExportAssets.js', document.baseURI).href;
        script.onload = () => finish(window.SignMakerExportAssets ? null : new Error('Export resources are unavailable.'));
        script.onerror = () => finish(new Error('Unable to load export resources. Please rebuild the app.'));
        document.head.appendChild(script);
      }).catch(error => {exportAssetLibraryPromise = null;throw error;});
    }
    return exportAssetLibraryPromise;
  };
  const readExportResource = async source => {
    const url = new URL(source, document.baseURI);
    if (url.protocol === "file:") {
      const library = await loadExportAssetLibrary();
      return fetch(await library.read(url.href));
    }
    const response = await fetch(url.href, {cache:'force-cache'});
    if (!response.ok) throw new Error('Unable to embed export resource: '+url.href);
    return response;
  };

  const exportResourceCache = new Map();
  const exportResourceDataURL = source => {
    const url = new URL(source, document.baseURI).href;
    if (url.startsWith('data:')) return Promise.resolve(url);
    if (!exportResourceCache.has(url)) {
      exportResourceCache.set(url, readExportResource(url).then(response => response.blob())
        .then(readBlobAsDataUrl).catch(error => {exportResourceCache.delete(url);throw error;}));
    }
    return exportResourceCache.get(url);
  };

  const inlineExportResources = async root => {
    const nodes = [root, ...root.querySelectorAll('*')];
    const inlineURLs = async value => {
      const matches = [...value.matchAll(/url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)/g)];
      for (const match of matches) {
        const source=(match[1] ?? match[2] ?? match[3]).trim();
        if (!source || source.startsWith('data:') || source.startsWith('#')) continue;
        value=value.split(match[0]).join('url("'+await exportResourceDataURL(source)+'")');
      }
      return value;
    };
    const pseudoRules=[];
    for (const [index,node] of nodes.entries()) {
      if (node instanceof HTMLImageElement) {
        const source=node.currentSrc || node.src;
        if (source) {node.removeAttribute('srcset');node.removeAttribute('sizes');node.src=await exportResourceDataURL(source);}
      } else if (node instanceof SVGElement && node.tagName.toLowerCase()==='image') {
        const source=node.getAttribute('href') || node.getAttribute('xlink:href');
        if(source){const data=await exportResourceDataURL(source);node.setAttribute('href',data);node.setAttributeNS('http://www.w3.org/1999/xlink','href',data);}
      }
      for (const pseudo of [null,'::before','::after']) {
        const style=getComputedStyle(node,pseudo);
        if(pseudo && ['none','normal',''].includes(style.content))continue;
        const declarations=[];
        for(const property of ['background-image','mask-image','-webkit-mask-image','border-image-source','list-style-image','content']){
          const value=style.getPropertyValue(property);
          if(!value.includes('url('))continue;
          const inlined=await inlineURLs(value);
          if(pseudo)declarations.push(property+':'+inlined+' !important;');
          else node.style.setProperty(property,inlined,style.getPropertyPriority(property));
        }
        if(declarations.length){
          node.setAttribute('data-export-resource',String(index));
          pseudoRules.push('[data-export-resource="'+index+'"]'+pseudo+'{'+declarations.join('')+'}');
        }
      }
    }
    if(pseudoRules.length){const style=document.createElement('style');style.textContent=pseudoRules.join('\n');root.appendChild(style);}
  };

  const preparedExportFonts = new Map();
  const prepareExportFonts = async root => {
    const css = await getSafeExportFontEmbedCSS(root);
    if (css && !preparedExportFonts.has(css)) {
      const style=document.createElement('style');style.dataset.exportFonts='true';style.textContent=css;
      document.head.appendChild(style);
      const families=new Set([root,...root.querySelectorAll('*')].map(node=>getComputedStyle(node).fontFamily));
      const ready=Promise.all([...families].map(family=>document.fonts.load('16px '+family)));
      preparedExportFonts.set(css,ready);
      try {await ready;} catch(error){style.remove();preparedExportFonts.delete(css);throw error;}
    } else if(css) await preparedExportFonts.get(css);
    return css;
  };

  const inlineFontFaceUrls = async (cssText, baseHref) => {
    if (!cssText || !cssText.includes("url(")) {
      return cssText || "";
    }

    const replacements = [];
    const urlRegex = /url\((['"]?)([^'")]+)\1\)/g;
    let match;

    while ((match = urlRegex.exec(cssText)) !== null) {
      const fullMatch = match[0];
      const rawUrl = String(match[2] || "").trim();

      if (!rawUrl || rawUrl.startsWith("data:")) {
        continue;
      }

      try {
        const resolvedUrl = new URL(rawUrl, baseHref || document.baseURI).href;
        const response = await readExportResource(resolvedUrl);

        if (!response.ok) {
          continue;
        }

        const dataUrl = await readBlobAsDataUrl(await response.blob());
        replacements.push([fullMatch, `url(${dataUrl})`]);
      } catch (error) {
        // Leave this URL as-is if it cannot be read.
      }
    }

    let inlinedCss = cssText;
    for (const [from, to] of replacements) {
      inlinedCss = inlinedCss.split(from).join(to);
    }

    return inlinedCss;
  };

  const vmsFontFaceCache = new Map();
  const inlineVmsFontFace = async (rule) => {
    const urls = Array.from(rule.cssText.matchAll(/url\((['"]?)([^'"\)]+)\1\)/g), (match) => match[2]);
    const rank = (url) => /\.woff2(?:[?#]|$)/i.test(url) ? 0 : /\.woff(?:[?#]|$)/i.test(url) ? 1 : 2;
    urls.sort((a, b) => rank(a) - rank(b));
    for (const url of urls) {
      try {
        const response = await readExportResource(new URL(url, rule.baseHref || document.baseURI).href);
        if (!response.ok) continue;
        const blob = await response.blob();
        const signature = String.fromCharCode(...new Uint8Array(await blob.slice(0, 4).arrayBuffer()));
        if (!["wOFF", "wOF2", "OTTO", "true", "typ1", "ttcf", "\u0000\u0001\u0000\u0000"].includes(signature)) continue;
        const data = await readBlobAsDataUrl(blob);
        return rule.cssText.replace(/src\s*:[^;]+;/i, `src: url("${data}");`);
      } catch (error) {}
    }
    throw new Error("Unable to embed a font required by the sign: " + rule.cssText.slice(0,120));
  };
  const getSafeExportFontEmbedCSS = async (root = null) => {
    root ||= document.getElementById("panelContainer");
    const fontFaceRules = [];
    const normalizeFamily = (value) => String(value || "").trim().replace(/^["']|["']$/g, "").toLowerCase();
    const usedFamilies = root ? new Set([root, ...root.querySelectorAll("*")].flatMap((element) =>
      getComputedStyle(element).fontFamily.split(",").map(normalizeFamily))) : null;

    if (new URL(document.baseURI).protocol === 'file:') {
      // Safari treats file stylesheets as opaque to CSSOM even when it paints
      // their fonts. The build supplies the same font-face definitions as data.
      const library = await loadExportAssetLibrary();
      for (const rule of library.fontFaces) {
        if (usedFamilies && !usedFamilies.has(normalizeFamily(rule.family))) continue;
        fontFaceRules.push({cssText:rule.cssText,baseHref:new URL(rule.stylesheet,document.baseURI).href});
      }
    }

    for (const sheet of Array.from(document.styleSheets)) {
      if (sheet.ownerNode?.dataset?.exportFonts === "true") continue;
      let rules;

      try {
        rules = Array.from(sheet.cssRules || []);
      } catch (error) {
        // Skip cross-origin stylesheets, such as Google Material Symbols.
        continue;
      }

      for (const rule of rules) {
        if (rule.type === CSSRule.FONT_FACE_RULE) {
          if (usedFamilies && !usedFamilies.has(normalizeFamily(rule.style.fontFamily))) continue;
          fontFaceRules.push({
            cssText: rule.cssText,
            baseHref: sheet.href || document.baseURI,
          });
        }
      }
    }

    const inlinedRules = await Promise.all(
      fontFaceRules.map((rule) => {
        if (!root) return inlineFontFaceUrls(rule.cssText, rule.baseHref);
        const key = rule.baseHref + ":" + rule.cssText;
        if (!vmsFontFaceCache.has(key)) vmsFontFaceCache.set(key, inlineVmsFontFace(rule).catch(error => {
          vmsFontFaceCache.delete(key);
          throw error;
        }));
        return vmsFontFaceCache.get(key);
      })
    );

    return inlinedRules.join("\n");
  };
  
  const materializeExportBannerFirstLetters = (root, { plainTextOnly = false } = {}) => {
    if (!root) {
      return () => {};
    }

    const bannerElements = Array.from(
      root.querySelectorAll(".bannerA:not(.TOLL):not(.noIndent):not(.exportRealFirstLetter), .bannerB:not(.TOLL):not(.noIndent):not(.exportRealFirstLetter)")
    );

    const restoreCallbacks = [];

    for (const bannerEl of bannerElements) {
      // Extra "\n" lines live in their own span; only the first line gets the letter.
      const extraLines = bannerEl.querySelector(":scope > .bannerExtraLines");
      if (plainTextOnly && bannerEl.children.length !== (extraLines ? 1 : 0)) continue;
      const text = extraLines
        ? Array.from(bannerEl.childNodes, (node) => node === extraLines ? "" : node.textContent).join("")
        : bannerEl.textContent || "";

      if (!text.trim()) {
        continue;
      }

      const firstVisibleMatch = text.match(/\S/);

      if (!firstVisibleMatch) {
        continue;
      }

      const baseStyle = window.getComputedStyle(bannerEl);
      const firstLetterStyle = window.getComputedStyle(
        bannerEl,
        "::first-letter"
      );

      const originalHTML = bannerEl.innerHTML;
      const originalClassName = bannerEl.className;

      const firstIndex = firstVisibleMatch.index;
      const beforeFirst = text.slice(0, firstIndex);
      const firstLetter = text.charAt(firstIndex);
      const afterFirst = text.slice(firstIndex + 1);

      const firstLetterSpan = document.createElement("span");
      firstLetterSpan.className = "exportBannerFirstLetter";
      firstLetterSpan.textContent = firstLetter;

      const copiedProperties = [
        "fontFamily",
        "fontSize",
        "fontWeight",
        "fontStyle",
        "fontStretch",
        "letterSpacing",
        "lineHeight",
        "color",
        "textTransform",
      ];

      for (const property of copiedProperties) {
        const value = firstLetterStyle[property];

        if (value && value !== baseStyle[property]) {
          firstLetterSpan.style[property] = value;
        }
      }

      bannerEl.classList.add("exportRealFirstLetter");
      bannerEl.replaceChildren();

      if (beforeFirst) {
        bannerEl.appendChild(document.createTextNode(beforeFirst));
      }

      bannerEl.appendChild(firstLetterSpan);

      if (afterFirst) {
        bannerEl.appendChild(document.createTextNode(afterFirst));
      }

      if (extraLines) {
        bannerEl.appendChild(extraLines);
      }

      restoreCallbacks.push(() => {
        bannerEl.className = originalClassName;
        bannerEl.innerHTML = originalHTML;
      });
    }

    return () => {
      for (const restore of restoreCallbacks.reverse()) {
        restore();
      }
    };
  };


  const isElementVisibleForExport = (node) => {
    if (!node || !(node instanceof Element)) {
      return false;
    }

    const style = window.getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.opacity === "0"
    ) {
      return false;
    }

    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const fixedPanelFaceSelector = ".signContainer:is(.panelFixedWidth, .panelFixedHeight), .warningDiamond > .signContainer";

  const getElementAndDescendantBounds = (
    element,
    { includeSelf = true, includePanelContainerBackground = false } = {}
  ) => {
    const rects = [];
    const addRect = (node, { force = false } = {}) => {
      if (node.closest("#alignmentGuides, .panelHiddenFromPost")) return;
      if (node.id === "panelContainer" && !force) return;
      // The diagrammatic face and VMS housing bound their clipped contents.
      // Their descendants, including diagrammatic editor handles, cannot
      // extend the crop beyond the visible face.
      if (node?.closest?.(".panel.vmsPanel > .signContainer, .panel.vmsPanel > .vmsPanelDisplay, .diagrammaticSign *")) {
        return;
      }
      const fixedFace = node?.closest?.(fixedPanelFaceSelector);
      if (fixedFace && node !== fixedFace) return;
      if (fixedFace) force = true;
      const isTransparentPanelWrapper =
        node &&
        node.classList &&
        (node.classList.contains("panel") ||
          node.classList.contains("panelStack"));

      if (!force && isTransparentPanelWrapper) {
        return;
      }

      if (!force && !isElementVisibleForExport(node)) {
        return;
      }

      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const artworkTop = Number(node.dataset?.fdotArtworkTopRatio);
      if (artworkTop > 0 && artworkTop < 1) {
        rects.push({
          left: rect.left,
          top: rect.top + rect.height * artworkTop,
          right: rect.right,
          bottom: rect.bottom,
        });
      } else {
        rects.push(rect);
      }
    };

    if (includeSelf) {
      addRect(element);
    }

    element.querySelectorAll("*").forEach((node) => {
      const forcePanelContainerBackground =
        includePanelContainerBackground && node.id === "panelContainer";
      addRect(node, { force: forcePanelContainerBackground });
    });

    if (!rects.length) {
      const fallbackRect = element.getBoundingClientRect();
      return {
        left: fallbackRect.left,
        top: fallbackRect.top,
        right: fallbackRect.right,
        bottom: fallbackRect.bottom,
        width: Math.max(fallbackRect.width, 1),
        height: Math.max(fallbackRect.height, 1),
      };
    }

    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    const right = Math.max(...rects.map((rect) => rect.right));
    const bottom = Math.max(...rects.map((rect) => rect.bottom));

    return {
      left,
      top,
      right,
      bottom,
      width: Math.max(right - left, 1),
      height: Math.max(bottom - top, 1),
    };
  };

  const isPanelExportSourceElement = (child) =>
    child?.classList &&
    (child.classList.contains("panel") || child.classList.contains("panelStack"));

  const getPanelExportTopIndexFromElement = (element) => {
    if (!element || !element.dataset) {
      return null;
    }

    if (element.classList.contains("panelStack")) {
      const stackIndex = Number(element.dataset.stackTopPanelIndex);
      return Number.isInteger(stackIndex) ? stackIndex : null;
    }

    const panelIndex = Number(element.dataset.panelIndex);
    return Number.isInteger(panelIndex) ? panelIndex : null;
  };

  const getSelectedExportPanelIndexSet = () => {
    if (fileInfo.panel == -1) {
      return null;
    }

    const selectedPanels = getDownloadPanelSelection();

    if (!selectedPanels.length) {
      return new Set();
    }

    return new Set(selectedPanels);
  };

  const isPanelSourceAllowedForExport = (element, selectedPanelIndexSet) => {
    if (!isPanelExportSourceElement(element)) {
      return false;
    }

    const topPanelIndex = getPanelExportTopIndexFromElement(element);

    if (selectedPanelIndexSet) {
      return selectedPanelIndexSet.has(topPanelIndex);
    }

    return true;
  };

  const getExportCloneSourceElements = (element, selectedPanelIndexSet = getSelectedExportPanelIndexSet()) => {
    if (!element) {
      return [];
    }


    if (element.id === "panelContainer") {
      return Array.from(element.children).filter((child) =>
        isPanelSourceAllowedForExport(child, selectedPanelIndexSet)
      );
    }

    if (element.id === "postContainer") {
      const panelContainer = element.querySelector("#panelContainer");

      const posts =
        selectedPanelIndexSet && selectedPanelIndexSet.size > 0
          ? []
          : Array.from(element.children).filter(
              (child) =>
                child.classList &&
                child.matches(".post, .fdotSupport") &&
                isElementVisibleForExport(child)
            );

      if (!selectedPanelIndexSet) {
        const fullPanelContainer =
          panelContainer && isElementVisibleForExport(panelContainer)
            ? [panelContainer]
            : [];

        return [...posts, ...fullPanelContainer];
      }

      const panels = panelContainer
        ? Array.from(panelContainer.children).filter((child) =>
            isPanelSourceAllowedForExport(child, selectedPanelIndexSet)
          )
        : [];

      return [...posts, ...panels];
    }

    return [element];
  };

  const getExportLayoutScale = (element) => {
    if (!element) {
      return 1;
    }

    const rect = element.getBoundingClientRect();
    const layoutWidth = element.offsetWidth || element.scrollWidth || 0;
    const layoutHeight = element.offsetHeight || element.scrollHeight || 0;

    const scaleX =
      layoutWidth > 0 && rect.width > 0 ? rect.width / layoutWidth : 1;
    const scaleY =
      layoutHeight > 0 && rect.height > 0 ? rect.height / layoutHeight : scaleX;

    const scales = [scaleX, scaleY].filter(
      (value) => Number.isFinite(value) && value > 0
    );

    if (!scales.length) {
      return 1;
    }

    return Math.max(0.01, Math.min(...scales));
  };

  // Undoing the preview scale can add a tiny fraction to a whole-pixel edge.
  const roundExportExtent = (size) => Math.ceil(size - 0.0001);

  const freezeExportGuideArrowAlignment = (source, clone, layoutScale) => {
    const selector = ".guideArrows:not(.exit_only, .half_exit, .split_exit) .arrowContainer";
    const rows = clone.querySelectorAll(selector);
    source.querySelectorAll(selector).forEach((row, index) => {
      const copy = rows[index];
      if (!copy || !isElementVisibleForExport(row)) return;
      const { width, left, right } = row.getBoundingClientRect();
      const parent = row.parentElement;
      const bounds = parent.getBoundingClientRect();
      const style = window.getComputedStyle(parent);
      const inset = (border, padding) => (parseFloat(border) || 0) + (parseFloat(padding) || 0);
      const marginLeft = (left - bounds.left) / layoutScale - inset(style.borderLeftWidth, style.paddingLeft);
      const marginRight = (bounds.right - right) / layoutScale - inset(style.borderRightWidth, style.paddingRight);
      copy.style.boxSizing = "border-box";
      copy.style.width = width / layoutScale + "px";
      copy.style.marginLeft = marginLeft + "px";
      copy.style.marginRight = marginRight + "px";
    });
  };

  const cloneExportArtwork = (element, vector) => {
    const clone = element.cloneNode(true);
    if (vector) {
      const copies = clone.querySelectorAll(".ledElementImage");
      element.querySelectorAll(".ledElementImage").forEach((image, index) => {
        copies[index]._signMakerLedSamples = image._signMakerLedSamples;
      });
    }
    return clone;
  };

  const appendLegacyPostExportSupports = (wrapper, sourcePanels, clone, bounds, layoutScale) => {
    const centered = clone.classList.contains("polePositionCenter");
    const cantileverOrOverhead = clone.matches(".polePositionLeft, .polePositionRight, .polePositionOverhead");
    if (!centered && !cantileverOrOverhead) return;

    const panelStyle = window.getComputedStyle(sourcePanels);
    if (!panelStyle.backgroundImage || panelStyle.backgroundImage === "none") return;

    const panelRect = sourcePanels.getBoundingClientRect();
    const localPixels = length => length / layoutScale + "px";
    const supportLayer = document.createElement("div");
    Object.assign(supportLayer.style, {
      position: "absolute",
      left: localPixels(panelRect.left - bounds.left),
      top: localPixels(panelRect.top - bounds.top),
      width: localPixels(panelRect.width),
      height: localPixels(panelRect.height),
      overflow: "hidden",
      pointerEvents: "none",
    });

    const property = name => panelStyle.getPropertyValue(name).trim();
    const thickness = property("--postThickness") || "1rem";
    const gradient = property(centered ? "--postGradient" : "--post-arm-gradient");
    const positions = centered ? [{
      width: thickness, height: property("--post-upright-height"),
      left: "calc(50% - " + thickness + " / 2)", bottom: "0",
    }] : ["--post-arm-upper", "--post-arm-lower"].map(name => ({
      width: "100%", height: thickness, left: "0",
      top: "calc(" + property(name) + " - " + thickness + " / 2)",
    }));
    for (const position of positions) {
      const support = document.createElement("div");
      Object.assign(support.style, { position: "absolute", backgroundImage: gradient }, position);
      supportLayer.append(support);
    }

    // Paint each beam as a bounded shape. This keeps multi-layer CSS
    // background sizing out of both the SVG and HTML export renderers.
    clone.querySelector("#panelContainer").style.background = "none";
    wrapper.append(supportLayer);
  };

  const createFullPostStaticExportClone = (element, vector) => {
    if (!element || element.id !== "postContainer" || !element.isConnected) {
      return null;
    }

    // Mobile export temporarily restores the full layout before it gets here.
    // Place the supports in that layout before measuring the crop and cloning.
    refreshPostSupportLayout(element);
    const layoutScale = getExportLayoutScale(element);
    const normalizeMeasurement = (value) => value / layoutScale;
    const sourceRect = element.getBoundingClientRect();
    const panelContainerElmt = element.querySelector("#panelContainer");
    const panelContainerStyle = panelContainerElmt
      ? window.getComputedStyle(panelContainerElmt)
      : null;
    const panelContainerHasPaintedBackground = !!(
      panelContainerStyle &&
      (
        (panelContainerStyle.backgroundImage && panelContainerStyle.backgroundImage !== "none") ||
        (panelContainerStyle.backgroundColor &&
          !/^rgba?\(\s*0\s*,\s*0\s*,\s*0\s*(?:,\s*0\s*)?\)$/i.test(panelContainerStyle.backgroundColor) &&
          panelContainerStyle.backgroundColor !== "transparent")
      )
    );
    const bounds = getElementAndDescendantBounds(element, {
      includeSelf: false,
      includePanelContainerBackground: panelContainerHasPaintedBackground,
    });
    const padding = 0;
    const exportWidth = roundExportExtent(normalizeMeasurement(bounds.width) + padding * 2);
    const exportHeight = roundExportExtent(normalizeMeasurement(bounds.height) + padding * 2);

    const host = document.createElement("div");
    host.className = "exportStaticCaptureHost";
    host.style.position = "fixed";
    host.style.left = "calc(100vw + 100px)";
    host.style.top = "0";
    host.style.width = exportWidth + "px";
    host.style.height = exportHeight + "px";
    host.style.overflow = "hidden";
    host.style.background = "transparent";
    host.style.pointerEvents = "none";
    host.style.zIndex = "0";
    host.style.boxSizing = "border-box";

    const wrapper = document.createElement("div");
    wrapper.className = "exportStaticCaptureWrapper";
    wrapper.style.position = "relative";
    wrapper.style.left = "0";
    wrapper.style.top = "0";
    wrapper.style.width = exportWidth + "px";
    wrapper.style.height = exportHeight + "px";
    wrapper.style.overflow = "hidden";
    wrapper.style.background = "transparent";
    wrapper.style.pointerEvents = "none";
    wrapper.style.boxSizing = "border-box";

    const clone = cloneExportArtwork(element, vector);
    window.SignMakerBannerExport.freeze(element, clone, layoutScale, getExportPixelRatio(), {vector});
    freezeExportGuideArrowAlignment(element, clone, layoutScale);
    clone.classList.remove("showBlockBoundingBoxes");
    clone.querySelectorAll(".diagrammaticEditing").forEach(node=>node.classList.remove("diagrammaticEditing"));
    clone.querySelectorAll("#alignmentGuides, .diagrammaticLiveLayer, .diagrammaticPanelHandle, .diagrammaticSubpanelHandle").forEach(guide=>guide.remove());
    Array.from(clone.querySelectorAll(".panelHiddenFromPost")).forEach(
      (hiddenPanelClone) => hiddenPanelClone.remove()
    );

    const sourceStyle = window.getComputedStyle(element);
    [
      "--post-color-mid",
      "--post-color-light",
      "--post-color-dark",
      "--postThickness",
      "--postGradient",
      "--panelSpacing",
    ].forEach((propertyName) => {
      const propertyValue = sourceStyle.getPropertyValue(propertyName);
      if (propertyValue) {
        clone.style.setProperty(propertyName, propertyValue);
      }
    });

    clone.classList.add("exportStaticFullPostClone");
    clone.style.position = "absolute";
    clone.style.left =
      normalizeMeasurement(sourceRect.left - bounds.left) + padding + "px";
    clone.style.top =
      normalizeMeasurement(sourceRect.top - bounds.top) + padding + "px";
    clone.style.width = normalizeMeasurement(sourceRect.width) + "px";
    clone.style.height = normalizeMeasurement(sourceRect.height) + "px";
    clone.style.margin = "0";
    clone.style.transform = "none";
    clone.style.transition = "none";
    clone.style.pointerEvents = "none";
    clone.style.overflow = "visible";

    if (panelContainerHasPaintedBackground) {
      appendLegacyPostExportSupports(wrapper, panelContainerElmt, clone, bounds, layoutScale);
    }
    wrapper.appendChild(clone);
    host.appendChild(wrapper);
    document.body.appendChild(host);

    return {
      node: wrapper,
      cleanup: () => host.remove(),
    };
  };

  const createStaticExportClone = (element, selectedPanelIndexSet = getSelectedExportPanelIndexSet(), vector = false) => {
    if (!element || !element.isConnected) {
      return null;
    }


    if (element.id === "postContainer" && !selectedPanelIndexSet) {
      return createFullPostStaticExportClone(element, vector);
    }

    const sourceElements = getExportCloneSourceElements(element, selectedPanelIndexSet).filter(
      isElementVisibleForExport
    );

    if (!sourceElements.length) {
      return null;
    }

    const shouldCompactSelectedPanels =
      selectedPanelIndexSet &&
      selectedPanelIndexSet.size > 0 &&
      (element.id === "panelContainer" || element.id === "postContainer");

    const layoutScale = getExportLayoutScale(element);
    const normalizeMeasurement = (value) => value / layoutScale;

    const panelContainer =
      element.id === "panelContainer"
        ? element
        : element.querySelector("#panelContainer");
    const panelContainerStyle = panelContainer
      ? window.getComputedStyle(panelContainer)
      : null;
    const selectedPanelGap = shouldCompactSelectedPanels
      ? normalizeMeasurement(
          parseFloat(
            panelContainerStyle?.columnGap ||
              panelContainerStyle?.gap ||
              panelContainerStyle?.getPropertyValue("gap") ||
              "0"
          ) || 0
        )
      : 0;

    const sourceInfos = sourceElements.map((sourceElement) => {
      const sourceRect = sourceElement.getBoundingClientRect();
      const bounds = getElementAndDescendantBounds(sourceElement, {
        includeSelf: true,
      });

      // Panel wrappers may be wider than the rendered sign, especially for
      // narrow panels. Crop horizontally to painted sections rather than the
      // wrapper or every nested layout box.
      if (
        sourceElements.length === 1 &&
        isPanelExportSourceElement(sourceElement)
      ) {
        const paintedRects = Array.from(
          sourceElement.querySelectorAll(
            `${fixedPanelFaceSelector}, .sign, .warningDiamondFace, .exitTab, .globalTop, .globalBottom, .vmsPanelFrame, .panelOuterFace, .qcDiagrammaticFooter`
          )
        )
          .filter(node => {
            const fixedFace = node.closest(fixedPanelFaceSelector);
            return fixedFace ? fixedFace === node : isElementVisibleForExport(node);
          })
          .map((node) => node.getBoundingClientRect());

        if (paintedRects.length) {
          bounds.left = Math.min(...paintedRects.map((rect) => rect.left));
          bounds.right = Math.max(...paintedRects.map((rect) => rect.right));
          bounds.width = Math.max(bounds.right - bounds.left, 1);
        }
      }

      return { sourceElement, sourceRect, bounds };
    });

    const left = Math.min(...sourceInfos.map((info) => info.bounds.left));
    const top = Math.min(...sourceInfos.map((info) => info.bounds.top));
    const right = Math.max(...sourceInfos.map((info) => info.bounds.right));
    const bottom = Math.max(...sourceInfos.map((info) => info.bounds.bottom));
    const padding = 0;

    const compactContentWidth = sourceInfos.reduce((totalWidth, info, index) => {
      const boundsWidth = normalizeMeasurement(info.bounds.width);
      return totalWidth + boundsWidth + (index > 0 ? selectedPanelGap : 0);
    }, 0);

    const exportWidth = roundExportExtent(
      (shouldCompactSelectedPanels
        ? compactContentWidth
        : normalizeMeasurement(right - left)) +
        padding * 2
    );
    const exportHeight = roundExportExtent(normalizeMeasurement(bottom - top) + padding * 2);

    const host = document.createElement("div");
    host.className = "exportStaticCaptureHost";
    host.style.position = "fixed";
    host.style.left = "calc(100vw + 100px)";
    host.style.top = "0";
    host.style.width = exportWidth + "px";
    host.style.height = exportHeight + "px";
    host.style.overflow = "hidden";
    host.style.background = "transparent";
    host.style.pointerEvents = "none";
    host.style.zIndex = "0";
    host.style.boxSizing = "border-box";

    const wrapper = document.createElement("div");
    wrapper.className = "exportStaticCaptureWrapper";
    wrapper.style.position = "relative";
    wrapper.style.left = "0";
    wrapper.style.top = "0";
    wrapper.style.width = exportWidth + "px";
    wrapper.style.height = exportHeight + "px";
    wrapper.style.overflow = "hidden";
    wrapper.style.background = "transparent";
    wrapper.style.pointerEvents = "none";
    wrapper.style.boxSizing = "border-box";

    let compactLeft = padding;

    const freezeStaticCloneLayoutMetrics = (sourceRoot, cloneRoot) =>
      window.SignMakerBannerExport.freezeLayout(sourceRoot, cloneRoot, normalizeMeasurement);

    sourceInfos.forEach(({ sourceElement, sourceRect, bounds }) => {
      const clone = cloneExportArtwork(sourceElement, vector);
      freezeStaticCloneLayoutMetrics(sourceElement, clone);
      window.SignMakerBannerExport.freeze(sourceElement, clone, layoutScale, getExportPixelRatio(), {vector});
      freezeExportGuideArrowAlignment(sourceElement, clone, layoutScale);
      clone.querySelectorAll('.diagrammaticLiveLayer, .diagrammaticPanelHandle, .diagrammaticSubpanelHandle').forEach(node=>node.remove());
      clone.querySelectorAll('.diagrammaticEditing').forEach(node=>node.classList.remove('diagrammaticEditing'));

      if (clone.classList.contains("panelHiddenFromPost")) {
        return;
      }

      Array.from(clone.querySelectorAll(".panelHiddenFromPost")).forEach(
        (hiddenPanelClone) => hiddenPanelClone.remove()
      );

      if (clone.classList.contains("panelStack") && !clone.querySelector(".panel")) {
        return;
      }

      const cloneLeft = shouldCompactSelectedPanels
        ? compactLeft + normalizeMeasurement(sourceRect.left - bounds.left)
        : normalizeMeasurement(sourceRect.left - left) + padding;

      const sourceStyle = window.getComputedStyle(sourceElement);
      const exportComputedPropertiesToCopy = [
        "background",
        "background-color",
        "background-image",
        "background-position",
        "background-size",
        "background-repeat",
        "background-origin",
        "background-clip",
      ];

      exportComputedPropertiesToCopy.forEach((propertyName) => {
        const propertyValue = sourceStyle.getPropertyValue(propertyName);
        if (propertyValue) {
          clone.style.setProperty(propertyName, propertyValue);
        }
      });

      [
        "--post-color-mid",
        "--post-color-light",
        "--post-color-dark",
        "--postThickness",
        "--postGradient",
        "--panelSpacing",
      ].forEach((propertyName) => {
        const propertyValue = sourceStyle.getPropertyValue(propertyName);
        if (propertyValue) {
          clone.style.setProperty(propertyName, propertyValue);
        }
      });

      const isPanelLikeClone = isPanelExportSourceElement(sourceElement);
      const isSinglePanelClone =
        sourceElement.classList && sourceElement.classList.contains("panel");

      clone.classList.add("exportStaticCaptureClone");
      clone.style.position = "absolute";
      clone.style.left = cloneLeft + "px";
      clone.style.top = normalizeMeasurement(sourceRect.top - top) + padding + "px";
      clone.style.boxSizing = clone.classList.contains("hasPanelOuterBorder")
        ? "border-box" : sourceStyle.boxSizing || "content-box";
      clone.style.paddingTop = sourceStyle.paddingTop;
      clone.style.paddingRight = sourceStyle.paddingRight;
      clone.style.paddingBottom = sourceStyle.paddingBottom;
      clone.style.paddingLeft = sourceStyle.paddingLeft;

      if (isSinglePanelClone) {
        clone.style.width = normalizeMeasurement(sourceRect.width) + "px";
        clone.style.height = normalizeMeasurement(sourceRect.height) + "px";
        clone.style.minWidth = normalizeMeasurement(sourceRect.width) + "px";
        clone.style.maxWidth = normalizeMeasurement(sourceRect.width) + "px";
        clone.style.minHeight = normalizeMeasurement(sourceRect.height) + "px";
        clone.style.maxHeight = "none";
      } else {
        clone.style.width = isPanelLikeClone
          ? normalizeMeasurement(sourceRect.width) + "px"
          : normalizeMeasurement(sourceRect.width) + "px";
        clone.style.height = isPanelLikeClone
          ? normalizeMeasurement(sourceRect.height) + "px"
          : normalizeMeasurement(sourceRect.height) + "px";
        clone.style.minWidth = isPanelLikeClone
          ? normalizeMeasurement(sourceRect.width) + "px"
          : "0";
        clone.style.maxWidth = isPanelLikeClone
          ? normalizeMeasurement(sourceRect.width) + "px"
          : "none";
        clone.style.minHeight = isPanelLikeClone
          ? normalizeMeasurement(sourceRect.height) + "px"
          : "0";
        clone.style.maxHeight = isPanelLikeClone ? "none" : "none";
      }

      clone.style.margin = "0";
      clone.style.overflow = "visible";
      clone.style.transform = "none";
      clone.style.transition = "none";
      clone.style.pointerEvents = "none";

      wrapper.appendChild(clone);

      if (shouldCompactSelectedPanels) {
        compactLeft += normalizeMeasurement(bounds.width) + selectedPanelGap;
      }
    });

    host.appendChild(wrapper);
    document.body.appendChild(host);

    return {
      node: wrapper,
      cleanup: () => host.remove(),
    };
  };

  const withTemporaryExportStyles = async (element, callback, selectedPanelIndexSet = getSelectedExportPanelIndexSet(), { vector = false, embedSignDocument = false } = {}) => {
    const exportFontCSS = await prepareExportFonts(element);
    await waitForPendingRenderedArrows(element);
    const prepareElementDisplays = () => {
      window.CaliforniaExit?.refresh(element);
      return window.VmsElement.refresh(element);
    };
    await (window.SignMakerMobile?.active
      ? window.SignMakerMobile.withFullLayout(prepareElementDisplays)
      : prepareElementDisplays());
    await VmsPanel.refresh(element);
    const cloneFullLayout = () => {
      refreshDynamicPanelBorders(element);
      return createStaticExportClone(element, selectedPanelIndexSet, vector);
    };
    const staticClone = window.SignMakerMobile?.active
      ? window.SignMakerMobile.withFullLayout(cloneFullLayout)
      : createStaticExportClone(element, selectedPanelIndexSet, vector);
    // Snapshot at the same time as the artwork clone, before asynchronous asset
    // preparation. Later edits must not change the document inside this export.
    const signDocumentJSON = embedSignDocument ? serializeSignJSON(selectedPanelIndexSet) : null;
    const exportElement = staticClone ? staticClone.node : element;
    exportElement._exportFontCSS = exportFontCSS;
    const oldInline = staticClone
      ? null
      : {
          transform: element.style.transform,
          transition: element.style.transition,
          width: element.style.width,
          minWidth: element.style.minWidth,
          height: element.style.height,
          overflow: element.style.overflow,
          padding: element.style.padding,
          background: element.style.background,
        };

    if (!staticClone) {
      element.classList.add("exportCaptureTarget");
      element.style.transform = "none";
      element.style.transition = "none";
      element.style.overflow = "visible";
    }

    let restoreExportBannerFirstLetters = () => {};

    try {
      await inlineExportResources(exportElement);
      await waitForNextFrame();

      restoreExportBannerFirstLetters =
        materializeExportBannerFirstLetters(exportElement);

      await waitForNextFrame();
      await waitForImagesInElement(exportElement);
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, 700)),
        ]);
      }
      await waitForNextFrame();

      // Static export clones do not keep the exact same layout metrics as the
      // live editor node, so any full-bleed border/background measurements
      // cloned from the live sign can be stale. Recalculate them on the actual
      // export node immediately before measuring and rasterizing, then run one
      // more pass after layout settles so action/advisory text changes cannot
      // leave the sign-level background or border overlay one frame behind.
      refreshDynamicPanelBorders(exportElement);
      await waitForNextFrame();
      refreshDynamicPanelBorders(exportElement);
      await waitForNextFrame();

      await VmsPanel.refresh(exportElement, { force: true, exporting: true });
      await waitForNextFrame();

      let exportWithoutPanelBackground = false;
      try {
        exportWithoutPanelBackground = localStorage.getItem("signMaker.exportWithoutPanelBackground") === "true";
      } catch (error) {}
      if (exportWithoutPanelBackground) {
        exportElement.classList.add("exportWithoutPanelBackground");
        await waitForNextFrame();
      }

      const box = getExportBox(exportElement);
      return await callback(box, exportElement, signDocumentJSON);
    } finally {
      restoreExportBannerFirstLetters();
      exportElement.classList.remove("exportWithoutPanelBackground");

      if (staticClone) {
        staticClone.cleanup();
      } else {
        element.classList.remove("exportCaptureTarget");
        element.style.transform = oldInline.transform;
        element.style.transition = oldInline.transition;
        element.style.width = oldInline.width;
        element.style.minWidth = oldInline.minWidth;
        element.style.height = oldInline.height;
        element.style.overflow = oldInline.overflow;
        element.style.padding = oldInline.padding;
        element.style.background = oldInline.background;
      }
    }
  };

  const saveSign = async function (file, isPreview, isSVG, selectedPanelIndexSet = getSelectedExportPanelIndexSet()) {
    flushPendingLivePreview();
    try {
      if (!file) {
        throw new Error("No export target found");
      }

      const useVectorArtwork = isSVG || shouldUseVectorPNG();
      const vectorExport = useVectorArtwork ? await loadVectorExport() : null;
      return await withTemporaryExportStyles(file, async ({ width, height }, exportElement, signDocumentJSON) => {
        const trimRows = !selectedPanelIndexSet;
        if (vectorExport) {
          const svg = await vectorExport.render(exportElement, {
            width, height,
            metadata: isSVG ? SignMakerSignDocument.svgMetadata(signDocumentJSON) : null,
            fontsCSS: exportElement._exportFontCSS,
            readResource: readExportResource,
            readDataURL: exportResourceDataURL,
            ledSamples: image => image._signMakerLedSamples,
          });
          if (isSVG) {
            if (isPreview) return svg;
            downloadBlob(new Blob([svg], { type: "image/svg+xml" }), ".svg");
          } else {
            const canvas = await rasterizeVectorArtwork(svg, width, height, trimRows);
            if (isPreview) return encodePNG(canvas);
            await downloadRasterImage(canvas);
          }
          return true;
        }
        const exportOptions = {
          cacheBust: false,
          width,
          height,
          backgroundColor: "transparent",
          fontEmbedCSS: exportElement._exportFontCSS,
          style: {
            transform: "none",
            transition: "none",
          },
        };

        const image = await renderExportImage(exportElement, exportOptions, trimRows);
        const png = await dataUrlToBlob(image.pngDataUrl, "image/png");
        if (isPreview) return png;
        await downloadRasterImage(png);
        return true;
      }, selectedPanelIndexSet, { vector: useVectorArtwork, embedSignDocument: isSVG });
    } catch (error) {
      console.error("Error Saving!", error);
      throw error;
    }
  };

    const setDownloadButtonsDisabled = (disabled) => {
      ["downloadPNG", "downloadSVG", "downloadJSON", "copyPNG", "copySVG", "copyJSON"].forEach((buttonId) => {
        const button = document.getElementById(buttonId);
        if (button) {
          button.disabled = !!disabled;
        }
      });
    };

    const renderDownloadPanelButtons = () => {
      const buttonContainer = document.getElementById("downloadPanelButtons");
      const message = document.getElementById("downloadPanelButtonsMessage");

      if (!buttonContainer) {
        return;
      }

      const groups = getExportablePanelGroups();
      const selectedPanels = new Set(getDownloadPanelSelection());

      buttonContainer.replaceChildren();

      groups.forEach((group) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "downloadPanelSelectButton" +
          (selectedPanels.has(group.topIndex) ? " selected" : "");
        button.textContent = group.label;
        button.dataset.panelIndex = String(group.topIndex);
        button.setAttribute(
          "aria-pressed",
          selectedPanels.has(group.topIndex) ? "true" : "false"
        );
        button.title = "Export Panel " + group.label;

        button.addEventListener("click", () => {
          const currentSelection = new Set(getDownloadPanelSelection());

          if (currentSelection.has(group.topIndex)) {
            currentSelection.delete(group.topIndex);
          } else {
            currentSelection.add(group.topIndex);
          }

          fileInfo.selectedPanelIndices = Array.from(currentSelection);
          fileInfo.panel = fileInfo.selectedPanelIndices.length
            ? fileInfo.selectedPanelIndices[0]
            : null;

          updatePreview();
        });

        buttonContainer.appendChild(button);
      });

      if (message) {
        if (!groups.length) {
          message.textContent = "No visible panels are available to export.";
        } else if (!selectedPanels.size) {
          message.textContent = "Select at least one panel to export.";
        } else {
          message.textContent = "";
        }
      }
    };

    const getMobileExportPanelIndex = () => {
      const group = getExportablePanelGroups().find(group => group.indices.includes(currentlySelectedPanelIndex));
      return group?.topIndex ?? currentlySelectedPanelIndex;
    };
    const prepareMobilePanelExport = () => {
      const index = getMobileExportPanelIndex();
      fileInfo.panel = index;
      fileInfo.selectedPanelIndices = [index];
      const entirePost = document.getElementById('entirePost');
      if (entirePost) entirePost.checked = false;
    };

    const syncDownloadSelection = () => {
      const entirePost_option = document.getElementById("entirePost");
      const panelNumberSelector = document.getElementById("singularPanel");
      const downloadContents = document.getElementById("downloadContents");

      if (entirePost_option && entirePost_option.checked === true) {
        fileInfo.panel = -1;
        fileInfo.selectedPanelIndices = [];

        if (panelNumberSelector) {
          panelNumberSelector.style.display = "none";
        }

        if (downloadContents) {
          downloadContents.style.verticalAlign = "10rem";
        }

        setDownloadButtonsDisabled(false);
        return true;
      }

      if (panelNumberSelector) {
        panelNumberSelector.style.display = "block";
      }

      if (downloadContents) {
        downloadContents.style.verticalAlign = "";
      }

      renderDownloadPanelButtons();

      const selectedPanels = getDownloadPanelSelection();
      fileInfo.panel = selectedPanels.length ? selectedPanels[0] : null;

      const hasSelection = selectedPanels.length > 0;
      setDownloadButtonsDisabled(!hasSelection);

      return hasSelection;
    };

    const serializeSignJSON = function (selected = getSelectedExportPanelIndexSet()) {
      flushPendingLivePreview();
      const snapshot = JSON.parse(serializePostWithElementTypes(), (key, value) => key === "__undoType" ? undefined : value);
      if (selected) {
        const indices = new Set(getExportablePanelGroups().filter(group => selected.has(group.topIndex)).flatMap(group => group.indices));
        snapshot.panels = snapshot.panels.filter((panel, index) => indices.has(index));
        snapshot.showPost = true;
      }
      return SignMakerSignDocument.encode(snapshot, formHandler.exportSignAssets(snapshot), selected ? "panels" : "post");
    };

    const downloadJSONSign = function () {
      if (!syncDownloadSelection()) return;
      try {
        downloadBlob(new Blob([serializeSignJSON()], {type: "application/json"}), ".json");
        document.getElementById("signJSONStatus").textContent = "Editable JSON downloaded.";
      } catch (error) {
        document.getElementById("signJSONStatus").textContent = error.message;
      }
    };

    const copyJSONFileToClipboard = async (json) => {
      if (!navigator.clipboard || typeof navigator.clipboard.write !== "function" ||
          typeof ClipboardItem === "undefined" || typeof File === "undefined" ||
          (typeof ClipboardItem.supports === "function" && !ClipboardItem.supports("application/json"))) {
        throw new Error("JSON file copying is unavailable in this browser.");
      }
      const file = new File([json], "copiedSign.json", { type: "application/json" });
      const item = new ClipboardItem({ "application/json": file }, { presentationStyle: "attachment" });
      if (item.presentationStyle !== "attachment") {
        throw new Error("Clipboard file attachments are unavailable in this browser.");
      }
      await navigator.clipboard.write([item]);
    };

    const copyJSONSign = async function () {
      if (!syncDownloadSelection()) return false;
      setDownloadButtonsDisabled(true);
      try {
        const json = serializeSignJSON();
        try {
          await copyJSONFileToClipboard(json);
          flashDownloadActionButton("copyJSON", "Copied");
          document.getElementById("signJSONStatus").textContent = "JSON file attachment copied.";
        } catch {
          downloadBlob(new Blob([json], { type: "application/json" }), ".json");
          flashDownloadActionButton("copyJSON", "Saved", "download");
          document.getElementById("signJSONStatus").textContent = "This browser could not copy a JSON file. A .json file was downloaded instead.";
        }
        return true;
      } catch (error) {
        flashDownloadActionButton("copyJSON", "Failed", "error");
        document.getElementById("signJSONStatus").textContent = "Could not export JSON: " + error.message;
        return false;
      } finally {
        syncDownloadSelection();
      }
    };

    const importSignJSON = function (text) {
      if (activeTemplateEditor) throw new Error("Close the template editor before importing a sign.");
      const documentData = SignMakerSignDocument.decode(text);
      const validateTypes = value => {
        if (!value || typeof value !== "object") return;
        const type = value._elementType || value.__undoType;
        if (value._elementType && !Object.hasOwn(Control.prototype.blockToClassElems, type)) throw new Error("Unsupported block type: " + type);
        Object.values(value).forEach(validateTypes);
      };
      validateTypes(documentData.post);
      // Reconstruct before touching the current canvas. Constructors and existing
      // migrations fill defaults for fields absent from older saved files.
      let rebuilt = reconstructPostFromSnapshot(documentData.post);
      if (documentData.customShields.length) {
        formHandler.importSignAssets(documentData.customShields, documentData.post);
        rebuilt = reconstructPostFromSnapshot(documentData.post);
      }
      flushPendingLivePreview();
      endUndoableChange({ preserveRedo: true });
      beginUndoableChange();
      const previous = pendingBeforeSnapshot;
      const append = documentData.panelsOnly && !isClearedWorkspace();
      try {
        if (append) {
          const firstImportedIndex = post.panels.length;
          // The first imported panel starts a new group while subsequent
          // panels can remain stacked with others from the same file.
          rebuilt.panels[0].stackedWithPrevious = false;
          delete rebuilt.panels[0].stackedPanelPlacement;
          post.panels = post.panels.concat(rebuilt.panels);
          setPost(post, {
            currentlySelectedPanelIndex: firstImportedIndex,
            currentlySelectedSubPanelIndex: 0,
            currentlySelectedExitTabIndex: 0,
            currentlySelectedNestedExitTabIndex: -1,
            currentlySelectedRowIndex: 0,
            currentlySelectedBlockIndex: 0,
            currentlySelectedAPLArrowIndex: 0,
          });
        } else {
          setPost(rebuilt);
        }
      } catch (error) {
        pendingBeforeSnapshot = null;
        restoreAppState(previous);
        scheduleAppStateSave(previous);
        throw error;
      }
      endUndoableChange({ preserveRedo: true });
      return true;
    };

    const importSignSVG = text => importSignJSON(SignMakerSignDocument.fromSVG(text));

    const importJSONFile = async function (input) {
      const file = input.files?.[0];
      if (!file) return;
      const status = document.getElementById("signJSONStatus");
      try {
        const text = await file.text();
        if (/\.svg$/i.test(file.name) || file.type === "image/svg+xml" || text.trimStart().startsWith("<")) importSignSVG(text);
        else importSignJSON(text);
        status.textContent = "Sign imported. Undo restores the previous canvas.";
        flashDownloadActionButton("importJSON", "Imported");
        if (document.getElementById("downloadContent")?.style.display === "flex") updatePreview();
      } catch (error) {
        status.textContent = "Could not import sign: " + error.message;
        flashDownloadActionButton("importJSON", "Failed", "error");
        alert(status.textContent);
      } finally {
        input.value = "";
      }
    };

    const downloadPNGSign = async function () {
      if (!syncDownloadSelection()) {
        return;
      }

      const file = getFile();

      if (!file) {
        return;
      }

      try {
        await saveSign(file, false, false);
      } catch (error) {
        alert("Unable to download the sign image. " + error.message);
      }
    };

    const downloadSVGSign = async function () {
      if (!syncDownloadSelection()) {
        return;
      }

      const file = getFile();

      if (!file) {
        return;
      }

      await saveSign(file, false, true);
    };

    const copyPNGSign = async function () {
      if (!syncDownloadSelection()) {
        return;
      }

      const file = getFile();

      if (!file) {
        return;
      }

      setDownloadButtonsDisabled(true);

      try {
        const pngBlob = saveSign(file, true, false);
        await copyBlobToClipboard(pngBlob, "image/png", "copiedSign.png");
        flashDownloadActionButton("copyPNG", "Copied");
      } catch (error) {
        console.error("Unable to copy PNG", error);
        flashDownloadActionButton("copyPNG", "Failed", "error");
        alert(/document is not focused/i.test(String(error?.message || error))
          ? "Bring this tab to the front and click Copy PNG again."
          : "Unable to copy PNG: " + (error?.message || error));
      } finally {
        syncDownloadSelection();
      }
    };


    const copyPanelPNG = async function (panelIndex) {
      const requestedIndex = Number(panelIndex);
      if (!Number.isInteger(requestedIndex)) {
        return false;
      }

      const group = getExportablePanelGroups().find((candidate) => {
        return candidate.topIndex === requestedIndex ||
          (Array.isArray(candidate.indices) && candidate.indices.includes(requestedIndex));
      });

      if (!group) {
        alert("Unable to copy panel: that panel is hidden or cannot be exported.");
        return false;
      }

      const previousFileInfo = {
        fileType: fileInfo.fileType,
        panel: fileInfo.panel,
        selectedPanelIndices: Array.isArray(fileInfo.selectedPanelIndices)
          ? fileInfo.selectedPanelIndices.slice()
          : [],
      };

      try {
        fileInfo.fileType = "png";
        fileInfo.panel = group.topIndex;
        fileInfo.selectedPanelIndices = [group.topIndex];

        const file = getFile();
        if (!file) {
          alert("Unable to copy panel: no export target was found.");
          return false;
        }

        const pngBlob = saveSign(file, true, false);
        await copyBlobToClipboard(
          pngBlob,
          "image/png",
          `copiedSign-panel-${group.label || requestedIndex + 1}.png`
        );
        return true;
      } catch (error) {
        console.error("Unable to copy panel PNG", error);
        alert(/document is not focused/i.test(String(error?.message || error))
          ? "Bring this tab to the front and click Copy PNG again."
          : "Unable to copy panel PNG: " + (error?.message || error));
        return false;
      } finally {
        fileInfo.fileType = previousFileInfo.fileType;
        fileInfo.panel = previousFileInfo.panel;
        fileInfo.selectedPanelIndices = previousFileInfo.selectedPanelIndices;

        if (document.getElementById("downloadContent")?.open) {
          syncDownloadSelection();
        }
      }
    };

    const copySVGSign = async function () {
      if (!syncDownloadSelection()) {
        return;
      }

      const file = getFile();

      if (!file) {
        return;
      }

      setDownloadButtonsDisabled(true);

      try {
        const svgText = await saveSign(file, true, true);
        const svgBlob = new Blob([svgText], { type: "image/svg+xml" });

        try {
          await copyBlobToClipboard(svgBlob, "image/svg+xml", "copiedSign.svg");
          flashDownloadActionButton("copySVG", "Copied");
        } catch (imageClipboardError) {
          await copyTextToClipboard(svgText);
          flashDownloadActionButton("copySVG", "Copied Text");
          console.warn("SVG image clipboard write was not available, so SVG markup was copied instead.", imageClipboardError);
        }
      } catch (error) {
        console.error("Unable to copy SVG", error);
        flashDownloadActionButton("copySVG", "Failed", "error");
        alert("Unable to copy SVG: " + (error?.message || error));
      } finally {
        syncDownloadSelection();
      }
    };

    const updatePreview = async function () {
      const downloadPreview = document.getElementById("downloadPreview");

      if (!downloadPreview) {
        return;
      }

      const requestId = ++downloadPreviewRequestId;
      const hasSelection = syncDownloadSelection();

      while (downloadPreview.firstChild) {
        downloadPreview.removeChild(downloadPreview.lastChild);
      }
      if (downloadPreviewImageURL) {
        URL.revokeObjectURL(downloadPreviewImageURL);
        downloadPreviewImageURL = null;
      }

      if (!hasSelection) {
        const emptyBox = document.createElement("div");
        emptyBox.textContent = "Select at least one panel to preview or download.";
        emptyBox.className = "downloadPreviewLoading";
        downloadPreview.appendChild(emptyBox);
        return;
      }

      const loadingBox = document.createElement("div");
      loadingBox.textContent = "Loading...";
      loadingBox.className = "downloadPreviewLoading";
      downloadPreview.appendChild(loadingBox);

      try {
        const file = getFile();

        if (!file) {
          throw new Error("No export target found");
        }

        const png = await saveSign(file, true, false);

        if (requestId !== downloadPreviewRequestId) {
          return;
        }

        while (downloadPreview.firstChild) {
          downloadPreview.removeChild(downloadPreview.lastChild);
        }

        const previewImg = new Image();
        previewImg.className = "downloadPreviewImage";
        previewImg.alt = "Export preview";
        previewImg.decoding = "async";
        previewImg.draggable = false;
        previewImg.addEventListener("load", () => {
          fitDownloadPreviewImage(previewImg, downloadPreview);
        });
        downloadPreviewImageURL = URL.createObjectURL(png);
        previewImg.src = downloadPreviewImageURL;

        downloadPreview.appendChild(previewImg);
        fitDownloadPreviewImage(previewImg, downloadPreview);
      } catch (error) {
        if (requestId !== downloadPreviewRequestId) {
          return;
        }

        console.error("Preview failed", error);

        while (downloadPreview.firstChild) {
          downloadPreview.removeChild(downloadPreview.lastChild);
        }

        const errorBox = document.createElement("div");
        errorBox.textContent = "Preview failed";
        errorBox.style.padding = "1rem";
        errorBox.style.background = "white";
        errorBox.style.color = "black";
        errorBox.style.fontFamily = "sans-serif";
        downloadPreview.appendChild(errorBox);
      }
    };

    const toggleVmsPanel = () => runWithUndo(() => {
      const panel = getCurrentPanel();
      if (!panel) return;
      VmsPanel.setEnabled(panel, panel.isVms !== true);
      formHandler.updateForm();
      redraw({ preserveOtherPanels: true, changedPanelIndex: currentlySelectedPanelIndex });
    });

    const resetPadding = function (mode, params) {
      return runWithUndo(() => {
        getCurrentPanel().sign.padding = "0.3rem 0.75rem 0.3rem 0.75rem";

        document.getElementById("paddingTop").value = 0.3;
        document.getElementById("paddingRight").value = 0.75;
        document.getElementById("paddingBottom").value = 0.3;
        document.getElementById("paddingLeft").value = 0.75;

        formHandler.updateForm();
        redraw();
      });
    };

  /**
   * Redraw the panels on the post.
   */
  const renderedArrowKinds = [
    ".standardGuideArrowFrame", ".modernExitArrowFrame", ".aplArrowSlot",
    ".bE-arrowElement",
    "img.arrow, img.exitOnlyArrow, img.halfarrow, img.sideLeftArrow, img.sideRightArrow",
  ];
  const renderedArrowReadiness = new WeakMap();
  const pendingRenderedArrows = new WeakMap();
  const renderedArrowMaskLoads = new Map();
  const renderedArrowImages = (frame) => frame.tagName === "IMG"
    ? [frame] : Array.from(frame.querySelectorAll("img"));

  const waitForRenderedArrowImage = async (image) => {
    image.loading = "eager";
    image.decoding = "sync";
    if (!image.complete) {
      const loaded = await new Promise((resolve) => {
        const finish = (ok) => {
          image.removeEventListener("load", loaded);
          image.removeEventListener("error", failed);
          resolve(ok);
        };
        const loaded = () => finish(true), failed = () => finish(false);
        image.addEventListener("load", loaded, { once: true });
        image.addEventListener("error", failed, { once: true });
        if (image.complete) finish(image.naturalWidth > 0);
      });
      if (!loaded) return false;
    }
    if (!image.naturalWidth || !image.naturalHeight) return false;
    if (typeof image.decode === "function") {
      try { await image.decode(); } catch (error) { return false; }
    }
    return true;
  };

  const waitForRenderedArrow = (frame) => {
    const cached = renderedArrowReadiness.get(frame);
    if (cached) return cached.promise;
    const state = { ready: false, promise: null };
    renderedArrowReadiness.set(frame, state);
    state.promise = Promise.all([
      ...renderedArrowImages(frame).map(waitForRenderedArrowImage),
      frame._arrowMaskReady || true,
    ]).then((results) => {
      state.ready = results.every(Boolean);
      if (state.ready) frame._refreshArrowLayout?.();
      return state.ready;
    }).catch(() => false);
    return state.promise;
  };

  const waitForRenderedArrowMask = (mask, source) => {
    const key = mask || source;
    if (renderedArrowMaskLoads.has(key)) return renderedArrowMaskLoads.get(key);
    const image = document.createElement("img");
    image.src = mask ? mask.slice(5, -2) : source;
    const ready = waitForRenderedArrowImage(image).then(async (ok) => {
      if (!ok) { renderedArrowMaskLoads.delete(key); return false; }
      await waitForNextFrame();
      await waitForNextFrame();
      return true;
    });
    renderedArrowMaskLoads.set(key, ready);
    return ready;
  };

  const collectRenderedArrows = (root) => {
    const frames = new Map();
    const panels = Array.from(root.querySelectorAll(".panel[data-panel-index]"));
    if (root.matches?.(".panel[data-panel-index]")) panels.unshift(root);
    panels.forEach((panel) => {
      renderedArrowKinds.forEach((selector, kind) => {
        panel.querySelectorAll(selector).forEach((frame, index) => {
          frames.set(`${panel.dataset.panelIndex}/${kind}/${index}`, frame);
        });
      });
    });
    return frames;
  };

  const retainRenderedArrows = (root, previousFrames) => {
    collectRenderedArrows(root).forEach((frame, key) => {
      const previous = previousFrames.get(key);
      if (previous === frame) return;
      const ready = waitForRenderedArrow(frame);
      if (!previous || !renderedArrowReadiness.get(previous)?.ready) return;
      // Move the actual painted frame, including its geometry and color mask.
      // A cloned image can have its own undecoded interval even after preload.
      const request = { parent: frame.parentElement, promise: null };
      pendingRenderedArrows.set(previous, request);
      frame.replaceWith(previous);
      request.promise = ready.then((ok) => {
        if (pendingRenderedArrows.get(previous) !== request) return;
        pendingRenderedArrows.delete(previous);
        if (!ok || !previous.isConnected || previous.parentElement !== request.parent) return;
        previous.replaceWith(frame);
        frame._refreshArrowLayout?.();
        const panel = frame.closest(".panel[data-panel-index]");
        if (panel) {
          const model = post.panels[Number(panel.dataset.panelIndex)];
          if (model) applyRenderedExitTabAnchors(panel, model);
          schedulePanelBorderGradientUpdate(panel);
        }
        schedulePostViewportLayoutUpdate();
      });
    });
  };

  const waitForPendingRenderedArrows = async (root) => {
    let pending;
    do {
      pending = Array.from(collectRenderedArrows(root).values())
        .map((frame) => pendingRenderedArrows.get(frame)?.promise).filter(Boolean);
      await Promise.all(pending);
    } while (pending.length);
  };

  let livePreviewInputPending = false;
  let livePreviewRedrawOptions = null;
  let livePreviewRenderFrame = null;
  let livePreviewInputCleanup = null;
  const flushPendingLivePreview = () => {
    if (livePreviewRenderFrame !== null) cancelAnimationFrame(livePreviewRenderFrame);
    livePreviewInputCleanup?.();
    livePreviewInputCleanup = null;
    livePreviewRenderFrame = null;
    livePreviewInputPending = false;
    const options = livePreviewRedrawOptions;
    livePreviewRedrawOptions = null;
    if (options) redraw(options);
  };
  document.addEventListener("input", event => {
    if (!event.target?.matches?.('input[type="range"], input[type="number"], input[type="text"], input[type="color"], textarea')) return;
    if (livePreviewInputPending) return;
    livePreviewInputPending = true;
    // A single input can reach a paired-control handler, a property handler,
    // and the form fallback. Draw their final model once, before the next paint.
    // Register after the existing bubble handlers. Unlike a capture-phase
    // microtask this also batches native events, and unlike drawing in rAF it
    // leaves time for image/font layout callbacks before the frame is painted.
    const finishInput = finished => {
      if (finished === event && !window.SignMakerMobile?.active) flushPendingLivePreview();
    };
    window.addEventListener("input", finishInput);
    livePreviewInputCleanup = () => window.removeEventListener("input", finishInput);
    // Mobile batches input and commit events into one render per animation frame.
    // Controls which stop propagation also get this bounded flush.
    livePreviewRenderFrame = requestAnimationFrame(flushPendingLivePreview);
  }, true);

  const retainedPanelRootAt = (roots, index) => {
    for (const [key, node] of roots) {
      const indices = key.split(',').map(Number);
      if (Math.min(...indices) === index) return { node, lastIndex: Math.max(...indices) };
    }
    return null;
  };

  const redraw = function (options = {}) {
    if (livePreviewInputPending) {
      // A whole-post redraw wins if any handler requests one.
      if (!livePreviewRedrawOptions || options.preserveOtherPanels !== true) {
        livePreviewRedrawOptions = options;
      } else if (livePreviewRedrawOptions.preserveOtherPanels === true &&
                 livePreviewRedrawOptions.changedPanelIndex !== options.changedPanelIndex) {
        livePreviewRedrawOptions = {};
      }
      return;
    }
    VmsPanel.disconnect();
    window.VmsElement?.disconnect();
    window.CaliforniaExit?.disconnect();
    const postContainerElmt = document.getElementById("postContainer");
    const panelContainerElmt = document.getElementById("panelContainer");
    const previousArrowFrames = collectRenderedArrows(panelContainerElmt);
    exitTabAnchorObservers.forEach((observer) => observer.disconnect());
    exitTabAnchorObservers = [];
    const panelsToKeep = new Map();
    if (options?.preserveOtherPanels === true && Number.isInteger(options.changedPanelIndex)) {
      Array.from(panelContainerElmt.children).forEach((panelNode) => {
        const indices = Array.from(panelNode.classList.contains("panel")
          ? [panelNode]
          : panelNode.querySelectorAll(".panel[data-panel-index]"))
          .map((panel) => Number(panel.dataset.panelIndex));
        if (indices.length && indices.every((index) => Number.isInteger(index) && index !== options.changedPanelIndex)) {
          panelsToKeep.set(indices.join(","), panelNode);
        }
      });
    }
    const posts = document.getElementsByClassName("post");
    const availablePolePositions = Post.prototype.polePositions;
    const polePosition = availablePolePositions.includes(post.polePosition)
      ? post.polePosition
      : DEFAULT_POST_POSITION;
    const fdot = window.SignMakerFDOTSupports;
    const fdotSupport = fdot?.get(polePosition);
    const supportsVerticalPanelDrag = !!fdotSupport || ["Left", "Right", "Overhead"].includes(polePosition);
    const hadFdotSupport = postContainerElmt.classList.contains("fdotSupportContainer");
    const polePositionClass = `polePosition${polePosition}`;
    const availableColors = Post.prototype.colors;
    const postUsesCustomColor = isCustomCssColorValue(post.color);
    const normalizedPostColor = !postUsesCustomColor && availableColors.includes(post.color)
      ? post.color
      : availableColors[0];
    const colorClass = normalizedPostColor && !postUsesCustomColor ? ` postColor${normalizedPostColor}` : "";
    postContainerElmt.className = `${polePositionClass}${colorClass}`;
    postContainerElmt.classList.toggle("showBlockBoundingBoxes", !!post.showBlockBoundingBoxes);
    applyCustomPostColorVars(postContainerElmt, postUsesCustomColor ? post.color : "");
    const normalizedThickness = post.normalizeThickness(post.thickness);
    postContainerElmt.style.setProperty("--post-height", `${Post.normalizeHeight(post.height)}rem`);
    post.thickness = normalizedThickness;
    postContainerElmt.style.setProperty(
      "--postThickness",
      normalizedThickness + "rem"
    );

    // post

    if (polePosition !== "Rural") {
      for (const support of posts) {
        support.style.removeProperty("left");
        support.style.removeProperty("top");
        support.style.removeProperty("height");
      }
    }

    if (post.showPost == true) {
      for (let i = 0; i < posts.length; i++) {
        posts[i].style.visibility = "hidden";
      }
      panelContainerElmt.style.background = "none";
    } else {
      const polePosition = (post.polePosition || "").toLowerCase();
      for (let i = 0; i < posts.length; i++) {
        posts[i].style.visibility = "hidden";
      }
      if (polePosition === "overhead") {
        for (let i = 0; i < posts.length; i++) {
          posts[i].style.visibility = "visible";
        }
      } else if (polePosition === "left") {
        if (posts[0]) {
          posts[0].style.visibility = "visible";
        }
      } else if (polePosition === "right") {
        if (posts[1]) {
          posts[1].style.visibility = "visible";
        }
      } else if (polePosition === "rural") {
        // Reveal supports only after the main sign has been measured.
      } else if (polePosition === "center") {
        // The centered support is painted on the panel container.
      } else {
        for (let i = 0; i < posts.length; i++) {
          posts[i].style.visibility = "visible";
        }
      }
      panelContainerElmt.style.background = "";
    }

    if (fdotSupport || hadFdotSupport) {
      fdot.prepare(post, postContainerElmt, panelContainerElmt);
    }
    lib.clearChildren(panelContainerElmt);
    if (panelContainerElmt) {
      // Attach drag handlers to panelContainer once
      if (!panelContainerElmt.dataset.panelDragAttached) {
        panelContainerElmt.addEventListener("dragover", handleRenderedPanelDragOver);
        panelContainerElmt.addEventListener("drop", handleRenderedPanelDrop);
        panelContainerElmt.addEventListener("dragleave", handleRenderedPanelDragLeave);
        panelContainerElmt.dataset.panelDragAttached = "true";
      }
      const spacingValue =
        typeof post.panelSpacing === "number" && post.panelSpacing > 0
          ? Math.max(0, post.panelSpacing)
          : 0;

      panelContainerElmt.style.setProperty(
        "--panelSpacing",
        spacingValue + "rem"
      );
    }

    let currentPanelStackElmt = null;

      const isPanelVisibleInCurrentPost = (panelIndex) =>
        !isPanelHiddenForLiveRender(panelIndex);



      for (let index = 0; index < post.panels.length; index++) {
          const retained = retainedPanelRootAt(panelsToKeep, index);
          if (retained) {
            panelContainerElmt.appendChild(retained.node);
            currentPanelStackElmt = null;
            index = retained.lastIndex;
            continue;
          }
          const panel = post.panels[index];
          const warningDiamond = panel.warningDiamond === true;
          const renderedExitTabs = warningDiamond ? [] : panel.exitTabs;
          const sign = panel.sign;
          const savedArrowMode = normalizeArrowMode(sign.arrowMode);
          const arrowMode = warningDiamond && savedArrowMode !== "diagrammatic" ? "standard" : savedArrowMode;
          const guideArrow = warningDiamond && (savedArrowMode !== "standard" || sign.guideArrow !== "Standard Arrow")
            ? "None" : sign.guideArrow;
          ensureExitTabLayoutIds(panel);

          normalizeExitTabAplEdgeAvailabilityForPanel(panel);

          if (!isPanelVisibleInCurrentPost(index)) {
            if (!isStackedPanelBottom(index)) {
              currentPanelStackElmt = null;
            }
            continue;
          }

          const panelElmt = document.createElement("div");
          const panelColorClass = isCustomCssColorValue(panel.color)
            ? "customPanelColor"
            : getColorClassToken(panel.color, "green");
          panelElmt.className = `panel ${panelColorClass} ${panel.corner.toLowerCase()}`;
          const subpanelGap = Panel.normalizeSubpanelGap(panel.subpanelGap);
          if (subpanelGap > 0) {
            panelElmt.classList.add("hasSubpanelGap");
            panelElmt.style.setProperty("--subpanel-gap", `${subpanelGap}rem`);
          }
          panelElmt.classList.toggle("warningDiamond", warningDiamond);
          const panelBorderThickness = Panel.getBorderThickness(panel);
          panelElmt.classList.toggle("panelBorderHidden", panelBorderThickness === 0);
          panelElmt.style.setProperty("--panelBorderWidth", `${panelBorderThickness}rem`);
          const panelFillColor = getResolvedCssColorValue(panel.color) || "var(--green)";
          const customPanelBorder = !!panel.borderColor && panel.borderColor !== "Inherit";
          const panelBorderColor = (customPanelBorder && getResolvedCssColorValue(panel.borderColor)) ||
            getExitOnlyContrastColor(panelFillColor);
          panelElmt.style.setProperty("--panelFillColor", panelFillColor);
          panelElmt.style.setProperty("--panelBorderColor", panelBorderColor);
          panelElmt.classList.toggle("customPanelBorder", customPanelBorder);
          panelElmt.classList.toggle("hasPanelOuterBorder", panel.outerBorder === true);
          const outerBorderWidth = Panel.getOuterBorderThickness(panel);
          panelElmt.style.setProperty("--panelOuterBorderWidth", `${panel.outerBorder === true ? outerBorderWidth : 0}rem`);
          const buttonCopyLayers = Panel.getButtonCopyLayers(panel);
          if (buttonCopyLayers.length) panelElmt.dataset.buttonCopy = buttonCopyLayers.join(" ");
          else delete panelElmt.dataset.buttonCopy;
          if (!warningDiamond) VmsPanel.configure(panelElmt, panel);
          applyCustomPanelColorVars(panelElmt, panel.color);
          if (isPanelConfiguredHidden(index)) {
            panelElmt.classList.add("panelHiddenFromPost");
          }
          const numericPanelBorderRadius =
          typeof panel.borderRadius === "number"
          ? panel.borderRadius
          : parseFloat(panel.borderRadius);
          const panelBorderRadius = Number.isFinite(numericPanelBorderRadius)
          ? Math.max(0, numericPanelBorderRadius)
          : Panel.prototype.defaultBorderRadius;
          panelElmt.style.setProperty(
                                      "--signBorderRadius",
                                      panelBorderRadius + "rem"
                                      );
          const panelCornerRadii = Panel.getCornerRadii(panel);
          panelElmt.style.setProperty("--signTopRadius", panelCornerRadii.top + "rem");
          panelElmt.style.setProperty("--signBottomRadius", panelCornerRadii.bottom + "rem");
          panelElmt.id = "panel" + index;
          panelElmt.dataset.panelIndex = index.toString();
          if (window.SignMakerMobile?.active) {
            const current = index === currentlySelectedPanelIndex;
            const visible = current || window.SignMakerMobile.showingWholePost;
            panelElmt.classList.toggle('mobileCurrentPanel', current);
            panelElmt.inert = !visible;
            if (!visible) panelElmt.setAttribute('aria-hidden', 'true');
          }
          panelElmt.addEventListener("click", (event) => {
              const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);
              
              if (Number.isNaN(clickedPanelIndex)) {
                  return;
              }
              
              selectRenderedPanelArea({
                  panelIndex: clickedPanelIndex,
                  subPanelIndex: 0,
                  menu: "subpanel",
                  flashTarget: event.currentTarget.querySelector(".subPanelDisplay"),
              });
          });
          const isAdditionalStackedPanel = isStackedPanelBottom(index);
          const canPositionPanelVertically = supportsVerticalPanelDrag && !isPanelConfiguredHidden(index);
          panelElmt.draggable =
            !canPositionPanelVertically &&
            !isAdditionalStackedPanel &&
            post.panels.length > 1 &&
            !isPanelConfiguredHidden(index);
          if (panelElmt.draggable) {
            panelElmt.addEventListener("dragstart", handleRenderedPanelDragStart);
            panelElmt.addEventListener("dragend", handleRenderedPanelDragEnd);
          }

          const stackTopIndex = getStackedPanelTopIndex(index);
          const visibleAdditionalPanelsForThisMain = !isAdditionalStackedPanel
            ? getStackedPanelGroupIndices(index)
                .slice(1)
                .some((stackIndex) => isPanelVisibleInCurrentPost(stackIndex))
            : false;
          const panelIsPartOfStack = isAdditionalStackedPanel || visibleAdditionalPanelsForThisMain;

          if (isAdditionalStackedPanel && currentPanelStackElmt) {
            const isAboveMain = isStackedPanelAboveMain(index);
            panelElmt.classList.add(
              "stackedPanelAdditional",
              isAboveMain ? "stackedPanelAbove" : "stackedPanelBelow"
            );

            if (isAboveMain) {
              const mainPanelElmt = currentPanelStackElmt.querySelector(".stackedPanelMain");
              if (mainPanelElmt) {
                currentPanelStackElmt.insertBefore(panelElmt, mainPanelElmt);
              } else {
                currentPanelStackElmt.appendChild(panelElmt);
              }
            } else {
              currentPanelStackElmt.appendChild(panelElmt);
            }
          } else if (visibleAdditionalPanelsForThisMain) {
            currentPanelStackElmt = document.createElement("div");
            const stackedPanelSettings = getStackedPanelSettingsForTopIndex(index);
            const rawStackedPanelSpacing = Number(stackedPanelSettings.spacing);
            const normalizedStackedPanelSpacing = Number.isFinite(rawStackedPanelSpacing)
              ? Math.max(-4, Math.min(4, rawStackedPanelSpacing))
              : 0;
            const positiveStackedPanelGap = Math.max(0, normalizedStackedPanelSpacing);
            const negativeStackedPanelOverlap = Math.min(0, normalizedStackedPanelSpacing);
            currentPanelStackElmt.className =
              "panelStack" +
              (stackedPanelSettings.matchWidth ? " stackedPanelMatchWidth" : "") +
              (normalizedStackedPanelSpacing <= 0 ? " zeroStackedPanelSpacing" : "") +
              (normalizedStackedPanelSpacing < 0 ? " negativeStackedPanelSpacing" : "");
            currentPanelStackElmt.dataset.stackTopPanelIndex = String(index);
            currentPanelStackElmt.style.setProperty(
              "--stackedPanelSpacing",
              positiveStackedPanelGap + "rem"
            );
            currentPanelStackElmt.style.setProperty(
              "--stackedPanelOverlap",
              negativeStackedPanelOverlap + "rem"
            );
            panelElmt.classList.add("stackedPanelMain");
            panelContainerElmt.appendChild(currentPanelStackElmt);
            currentPanelStackElmt.appendChild(panelElmt);
          } else {
            currentPanelStackElmt = null;
            panelContainerElmt.appendChild(panelElmt);
          }

          if (canPositionPanelVertically) {
            const movementRoot = currentPanelStackElmt || panelElmt;
            const positionPanel = post.panels[stackTopIndex];
            positionPanel.verticalOffsetRem = Panel.normalizeVerticalOffset(positionPanel.verticalOffsetRem);
            window.SignMakerPanelDrag.bind(panelElmt, movementRoot, {
              index: stackTopIndex,
              limit: Panel.maxVerticalOffset,
              getOffset: () => Panel.normalizeVerticalOffset(positionPanel.verticalOffsetRem),
              getEndIndex: peerIndex => getRenderedPanelGroupEndIndex(peerIndex),
              onCommit: (offset, dropIndex) => {
                if (post.panels[stackTopIndex] !== positionPanel) return;
                const end = getRenderedPanelGroupEndIndex(stackTopIndex) + 1;
                const reorder = dropIndex < stackTopIndex || dropIndex > end;
                if (!reorder && offset === positionPanel.verticalOffsetRem) return;
                runWithUndo(() => {
                  positionPanel.verticalOffsetRem = Panel.normalizeVerticalOffset(offset);
                  if (reorder) movePanel(stackTopIndex, dropIndex);
                  else redraw();
                });
              },
            });
          } else {
            const offset = Panel.normalizeVerticalOffset(post.panels[stackTopIndex].verticalOffsetRem);
            if (offset) (currentPanelStackElmt || panelElmt).style.top = `${offset}rem`;
          }

          // Store CA style exit tabs to append inside sign later
          const caStyleExitTabs = [];
          let firstExitTab = null;
          for (
               let exitTabIndex = renderedExitTabs.length - 1;
               exitTabIndex > -1;
               exitTabIndex--
               ) {
                   const parentTab = panel.exitTabs[exitTabIndex];
                   const isQuebecTab = parentTab.variant === "Quebec Exit Marker";
                   const layoutTab = isQuebecTab
                     ? parentTab.nestedExitTabs?.find(tab => tab.variant !== "Quebec Exit Marker")
                     : parentTab;
                   if (!layoutTab) continue;
                   ExitTab.normalizeFullLeft(layoutTab);
                   var exitTab = window.CaliforniaExit?.view(layoutTab) || layoutTab;
                   
                   const exitTabCont = document.createElement("div");
                   exitTabCont.className = `exitTabContainer ${exitTab.position.toLowerCase()} ${exitTab.width.toLowerCase()}`;
                   if (isAplEdgeExitTabWidth(exitTab.width)) {
                     exitTabCont.classList.add("aplEdge");
                     exitTabCont.dataset.aplEdgePosition = String(exitTab.position || "Right");
                   }
                   const nestedExitTabListForLayout = parentTab.nestedExitTabs || [];
                   const visibleNestedTabCount = nestedExitTabListForLayout.filter(tab => tab.variant !== "Quebec Exit Marker").length;
                   const shouldCollapseEmptyExitTab =
                     isEmptyDefaultExitTab(exitTab) && !visibleNestedTabCount;
                   if (shouldCollapseEmptyExitTab) {
                     exitTabCont.classList.add("emptyExitTab");
                     exitTabCont.style.display = "none";
                   }
                   exitTabCont.style.position = "relative";
                   exitTabCont.style.zIndex = "1";
                   
                   panelElmt.appendChild(exitTabCont);
                   
                   // Apply nested tab spacing CSS variable
                   const nestedTabSpacingValue =
                   typeof exitTab.nestedTabSpacing === "number" && exitTab.nestedTabSpacing > 0
                   ? exitTab.nestedTabSpacing
                   : 0;
                   exitTabCont.style.setProperty("--nestedTabSpacing", nestedTabSpacingValue + "rem");
                   exitTabCont.dataset.panelIndex = String(index);
                   exitTabCont.dataset.exitTabIndex = String(exitTabIndex);
                   
                   exitTabCont.addEventListener("click", (event) => {
                       event.stopPropagation();
                       
                       const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);
                       const clickedExitTabIndex = Number(event.currentTarget.dataset.exitTabIndex);
                       
                       selectRenderedPanelArea({
                           panelIndex: clickedPanelIndex,
                           subPanelIndex: 0,
                           exitTabIndex: Number.isNaN(clickedExitTabIndex) ? 0 : clickedExitTabIndex,
                           menu: "exitTabs",
                           flashTarget: event.currentTarget,
                       });
                   });
                   
                   const parentExitTabForNestedLayout = exitTab;
                   const parentExitTabAlignment = String(
                     parentExitTabForNestedLayout?.position || "Right"
                   ).toLowerCase();
                   const hasMixedNestedExitTabAlignment = nestedExitTabListForLayout.some(
                     (nestedTab) =>
                       nestedTab.variant !== "Quebec Exit Marker" && String(
                         nestedTab?.position || parentExitTabForNestedLayout?.position || "Right"
                       ).toLowerCase() !== parentExitTabAlignment
                   );

                   if (hasMixedNestedExitTabAlignment) {
                     exitTabCont.classList.add("mixedNestedExitAlignment");
                   }

                   var nestedExitTabs = nestedExitTabListForLayout.length;
                   if (visibleNestedTabCount > (isQuebecTab ? 1 : 0)) {
                     exitTabCont.classList.add("hasNestedExitTabs");
                   }
                   
                   for (let nestIndex = isQuebecTab ? 0 : -1; nestIndex < nestedExitTabs; nestIndex++) {
                       if (nestIndex != -1) {
                           exitTab = window.CaliforniaExit?.view(nestedExitTabListForLayout[nestIndex]) || nestedExitTabListForLayout[nestIndex];
                       }

                       if (!exitTab || exitTab.variant === "Quebec Exit Marker") continue;

                       normalizeExitTabLegacyFields(exitTab);
                       const exitTabElmt = document.createElement("div");
                       exitTabElmt.className = `exitTab ${exitTab.position.toLowerCase()} ${exitTab.width.toLowerCase()}`;
                       const normalizedExitTabFontFamily = normalizeExitTabFontFamily(exitTab);
                       let renderedExitTabFontFamily = typeof resolveTextFontFamilyForRender === "function"
                         ? resolveTextFontFamilyForRender(
                             normalizedExitTabFontFamily,
                             { backgroundColor: exitTab.color || panel.color || "Green" },
                             { color: panel.color || "Green" }
                           )
                         : normalizedExitTabFontFamily;
                       if (isMotorwayFont(renderedExitTabFontFamily)) {
                         renderedExitTabFontFamily = getMotorwayFallbackFont(renderedExitTabFontFamily);
                       }
                       const normalizedExitTabCharacterSpacing = (() => {
                         const parsed = parseFloat(exitTab.characterSpacing);
                         return Number.isFinite(parsed)
                           ? Math.max(-0.15, Math.min(0.25, parsed))
                           : ExitTab.prototype.defaultCharacterSpacing || 0;
                       })();
                       const isAssetExitTabVariantForSpacing = exitTab.variant === "Toll Logo" || exitTab.variant === "Icon";
                       const isTransparentAssetExitTab =
                         isAssetExitTabVariantForSpacing && exitTab.transparent === true;
                       const normalizedExitTabHorizontalPadding = (() => {
                         const parsed = parseFloat(isAssetExitTabVariantForSpacing ? exitTab.assetHorizontalPadding : exitTab.horizontalPadding);
                         return Number.isFinite(parsed)
                           ? (isAssetExitTabVariantForSpacing ? Math.max(-3, Math.min(3, parsed)) : Math.max(-1, Math.min(3, parsed)))
                           : (isAssetExitTabVariantForSpacing ? 0 : ExitTab.prototype.defaultHorizontalPadding);
                       })();
                       const normalizedAssetVerticalPadding = (() => {
                         const parsed = parseFloat(exitTab.assetVerticalPadding);
                         return Number.isFinite(parsed) ? Math.max(-3, Math.min(3, parsed)) : 0;
                       })();
                       const normalizedExitTabTextSizePercent = (() => {
                         const parsed = parseFloat(exitTab.exitTextSizePercent);
                         const parsedVersion = parseInt(exitTab.exitTextSizePercentVersion, 10);
                         if (
                           parsedVersion !== ExitTab.prototype.exitTextSizePercentVersion &&
                           Number.isFinite(parsed) &&
                           (parsed === 100 || parsed === 60)
                         ) {
                           return ExitTab.prototype.defaultExitTextSizePercent;
                         }
                         return Number.isFinite(parsed)
                           ? Math.max(25, Math.min(100, parsed))
                           : ExitTab.prototype.defaultExitTextSizePercent;
                       })();
                       exitTab.fontFamily = normalizedExitTabFontFamily;
                       exitTab.FHWAFont = isExitTabHighwayGothicFontFamily(normalizedExitTabFontFamily);
                       exitTab.characterSpacing = normalizedExitTabCharacterSpacing;
                       if (isAssetExitTabVariantForSpacing) {
                         exitTab.assetHorizontalPadding = normalizedExitTabHorizontalPadding;
                         exitTab.assetVerticalPadding = normalizedAssetVerticalPadding;
                       } else {
                         exitTab.horizontalPadding = normalizedExitTabHorizontalPadding;
                         exitTab.exitTextSizePercent = normalizedExitTabTextSizePercent;
                       }
                       exitTab.exitTextSizePercentVersion = ExitTab.prototype.exitTextSizePercentVersion;
                       exitTabElmt.style.setProperty(
                         "--exitTabFontFamily",
                         '"' + String(renderedExitTabFontFamily).replace(/"/g, '\\"') + '"'
                       );
                       exitTabElmt.style.setProperty(
                         "--exitTabCharacterSpacing",
                         normalizedExitTabCharacterSpacing.toString()
                       );
                       exitTabElmt.style.setProperty(
                         "--exitTabHorizontalPadding",
                         normalizedExitTabHorizontalPadding.toString() + "rem"
                       );
                       exitTabElmt.style.setProperty(
                         "--exitTabAssetVerticalPadding",
                         normalizedAssetVerticalPadding.toString() + "rem"
                       );
                       exitTabElmt.style.setProperty(
                         "--exitTabVerticalPadding",
                         (isAssetExitTabVariantForSpacing ? 0 : Math.max(0, Math.min(3, parseFloat(exitTab.verticalPadding) || 0))) + "rem"
                       );
                       exitTabElmt.style.setProperty(
                         "--exitTabPrefixScale",
                         (normalizedExitTabTextSizePercent / 100).toString()
                       );
                       if (isAplEdgeExitTabWidth(exitTab.width)) {
                         exitTabElmt.classList.add("aplEdge");
                       }
                       if (exitTab.squareCorners) {
                           exitTabElmt.className += " squareCorners";
                       }
                       const normalizedBorderThickness = Panel.getExitTabBorderThickness(panel, exitTab);
                       const isBorderlessTab =
                         normalizedBorderThickness <= 0 || isTransparentAssetExitTab;
                       const borderThicknessRem = normalizedBorderThickness.toString() + "rem";
                       exitTabElmt.style.setProperty("--exitTabBorderWidth", borderThicknessRem);
                       if (isBorderlessTab) {
                           exitTabElmt.classList.add("borderless");
                       }
                       const usesHighwayGothicFont =
                         isExitTabHighwayGothicFontFamily(renderedExitTabFontFamily);
                       const registerExitTabText = (element) => {
                           if (!element) {
                               return element;
                           }
                           element.classList.add("exitTabText");
                           return element;
                       };
                       const appendStandardExitNumber = (parentElmt) => {
                           if (!parentElmt || !String(exitTab.number ?? "").trim()) {
                               return;
                           }
                           const normalizedNumberText = String(exitTab.number).replace(
                                                                                       /\\n/g,
                                                                                       "\n"
                                                                                       );
                           const numberLines = normalizedNumberText.split("\n");
                           const renderExitNumberSegments = (targetElmt, lineText) => {
                               if (!targetElmt) {
                                   return;
                               }
                               const safeLineText =
                               typeof lineText === "string" ? lineText : String(lineText || "");
                               const txtArr = safeLineText.toUpperCase().split(/(\d+\S*)/);
                               const rawTrailingText = txtArr.slice(2).join("");
                               const separatedSuffixMatch = rawTrailingText.match(/^(\s+)(\S[\s\S]*?)\s*$/);
                               const trailingText = separatedSuffixMatch ? separatedSuffixMatch[2] : rawTrailingText;
                               const suffixWasSeparated = !!separatedSuffixMatch;
                               const separatedSuffixSpaceCount = suffixWasSeparated
                                 ? Math.max(1, separatedSuffixMatch[1].length)
                                 : 0;
                               
                               // Handle vertical arrangement
                               if (exitTab.verticalArrangement && txtArr.length > 1) {
                                   // #endregion
                                   const verticalContainer = document.createElement("div");
                                   verticalContainer.className = "exitTabVerticalContainer";
                                   registerExitTabText(verticalContainer);
                                   
                                   const leadingText = txtArr[0] || "";
                                   if (leadingText && leadingText.trim().length > 0) {
                                       const topTextElmt = document.createElement("div");
                                       topTextElmt.className = "exitTabVerticalText exitFormat";
                                       registerExitTabText(topTextElmt);
                                       if (usesHighwayGothicFont) {
                                           topTextElmt.style.setProperty(
                                                                         "--exitTabAdditionalOffset",
                                                                         "-0.5px"
                                                                         );
                                       }
                                       topTextElmt.appendChild(document.createTextNode(leadingText));
                                       if (exitTab.topOffset == false) {
                                           topTextElmt.style.setProperty("--exitTabTextBaseOffset", "0rem");
                                       }
                                       verticalContainer.appendChild(topTextElmt);
                                   }
                                   
                                   const bottomNumberElmt = document.createElement("div");
                                   bottomNumberElmt.className = "exitTabVerticalNumber";
                                   registerExitTabText(bottomNumberElmt);
                                   const spanNumeralElmt = document.createElement("span");
                                   spanNumeralElmt.className = "numeral";
                                   registerExitTabText(spanNumeralElmt);
                                   spanNumeralElmt.appendChild(document.createTextNode(txtArr[1]));
                                   bottomNumberElmt.appendChild(spanNumeralElmt);
                                   if (trailingText) {
                                       const trailingSpanElmt = document.createElement("span");
                                       trailingSpanElmt.className = "numeral exitTabTrailing exitTabVerticalTrailing";
                                       trailingSpanElmt.textContent = trailingText;

                                       if (suffixWasSeparated) {
                                           trailingSpanElmt.classList.add("exitTabSeparatedSuffix");
                                           trailingSpanElmt.style.setProperty(
                                               "--exitTabTrailingGap",
                                               `${separatedSuffixSpaceCount * 0.02}em`
                                           );
                                       }

                                       registerExitTabText(trailingSpanElmt);
                                       bottomNumberElmt.appendChild(trailingSpanElmt);
                                   }
                                   verticalContainer.appendChild(bottomNumberElmt);
                                   targetElmt.appendChild(verticalContainer);
                                   // #endregion
                                   return;
                               }
                               
                               // Original horizontal arrangement
                               const divTextElmt = document.createElement("div");
                               registerExitTabText(divTextElmt);
                               if (usesHighwayGothicFont) {
                                   divTextElmt.style.setProperty(
                                     "--exitTabAdditionalOffset",
                                     "-0.5px"
                                     );
                               }
                               const leadingText = txtArr[0] || "";
                               divTextElmt.appendChild(
                               document.createTextNode(
                               leadingText.length > 0
                               ? leadingText
                               : safeLineText.length === 0
                               ? "\u00a0"
                               : ""
                               )
                               );
                               if (exitTab.variant !== "Full Left" || leadingText.trim() || txtArr.length === 1) {
                                   targetElmt.appendChild(divTextElmt);
                               }

                               if (txtArr.length > 1) {
                                   divTextElmt.classList.add("exitFormat");
                                   if (leadingText && leadingText.trim().length > 0) {
                                     const spacerElmt = document.createElement("span");
                                     spacerElmt.textContent = " ";
                                     spacerElmt.classList.add("exitTabTextSpacer");

                                     if (suffixWasSeparated) {
                                         spacerElmt.classList.add("exitTabSeparatedSuffixSpacer");
                                     }

                                     registerExitTabText(spacerElmt);
                                     targetElmt.appendChild(spacerElmt);
                                   }
                                   const spanNumeralElmt = document.createElement("span");
                                   spanNumeralElmt.className = "numeral";
                                   registerExitTabText(spanNumeralElmt);
                                   spanNumeralElmt.appendChild(document.createTextNode(txtArr[1]));
                                   targetElmt.appendChild(spanNumeralElmt);
                                   if (trailingText) {
                                       const trailingSpanElmt = document.createElement("span");
                                       trailingSpanElmt.className = "numeral exitTabTrailing";
                                       trailingSpanElmt.textContent = trailingText;

                                       if (suffixWasSeparated) {
                                           trailingSpanElmt.classList.add("exitTabSeparatedSuffix");
                                           trailingSpanElmt.style.setProperty(
                                               "--exitTabTrailingGap",
                                               `${separatedSuffixSpaceCount * 0.02}em`
                                           );
                                       }

                                       registerExitTabText(trailingSpanElmt);
                                       targetElmt.appendChild(trailingSpanElmt);
                                   }
                                   if (exitTab.topOffset == false) {
                                       divTextElmt.style.setProperty("--exitTabTextBaseOffset", "0rem");
                                   }
                               }
                           };
                           
                           if (numberLines.length <= 1) {
                               renderExitNumberSegments(parentElmt, normalizedNumberText);
                               return;
                           }
                           
                           const multiLineContainerElmt = document.createElement("div");
                           multiLineContainerElmt.className = "exitTabNumberLinesContainer";
                           parentElmt.appendChild(multiLineContainerElmt);
                           
                           numberLines.forEach((lineText) => {
                               const lineWrapperElmt = document.createElement("div");
                               lineWrapperElmt.className = "exitTabNumberLine";
                               multiLineContainerElmt.appendChild(lineWrapperElmt);
                               renderExitNumberSegments(lineWrapperElmt, lineText || "");
                           });
                       };
                     
                       const appendBilingualExitNumber = (parentElmt) => {
                         if (!parentElmt) {
                           return;
                         }

                         const cleanBilingualExitNumber = (value) => {
                           return String(value || "")
                             .replace(/\n/g, " ")
                             .replace(/\b(EXIT|SORTIE)\b/gi, "")
                             .replace(/\s+/g, " ")
                             .trim();
                         };

                         const numberText = cleanBilingualExitNumber(exitTab.number);
                         const topText = String(exitTab.bilingualTopText || "EXIT").trim() || "EXIT";
                         const bottomText =
                           String(exitTab.bilingualBottomText || "SORTIE").trim() || "SORTIE";

                         const bilingualWrapper = document.createElement("div");
                         bilingualWrapper.className = "exitTabBilingualBlock";
                         registerExitTabText(bilingualWrapper);

                         const topLine = document.createElement("div");
                         topLine.className = "exitTabBilingualLine exitTabBilingualTopLine";
                         registerExitTabText(topLine);

                         const topLabel = document.createElement("span");
                         topLabel.className = "exitTabBilingualLabelText";
                         registerExitTabText(topLabel);
                         topLabel.appendChild(document.createTextNode(topText.toUpperCase()));
                         topLine.appendChild(topLabel);

                         const bottomLine = document.createElement("div");
                         bottomLine.className = "exitTabBilingualLine exitTabBilingualBottomLine";
                         registerExitTabText(bottomLine);

                         const bottomLabel = document.createElement("span");
                         bottomLabel.className = "exitTabBilingualLabelText";
                         registerExitTabText(bottomLabel);
                         bottomLabel.appendChild(document.createTextNode(bottomText.toUpperCase()));
                         bottomLine.appendChild(bottomLabel);

                         if (numberText) {
                           const numberElmt = document.createElement("span");
                           numberElmt.className = "numeral exitTabBilingualNumber";
                           registerExitTabText(numberElmt);
                           numberElmt.appendChild(document.createTextNode(numberText.toUpperCase()));
                           bottomLine.appendChild(numberElmt);
                         }

                         bilingualWrapper.appendChild(topLine);
                         bilingualWrapper.appendChild(bottomLine);
                         parentElmt.appendChild(bilingualWrapper);
                       };
                       
                       const exitTabHolderElmt = document.createElement("div");
                       exitTabHolderElmt.className = "exitTabHolder";
                       const exitTabHolderPositionClass = String(
                         exitTab.position || "Right"
                       ).toLowerCase();
                       const exitTabHolderWidthClass = isAplEdgeExitTabWidth(exitTab.width)
                         ? "aplEdge"
                         : String(exitTab.width || "Edge")
                             .toLowerCase()
                             .replace(/\s+/g, "");
                       exitTabHolderElmt.classList.add(
                         exitTabHolderPositionClass,
                         exitTabHolderWidthClass
                       );
                       exitTabHolderElmt.style.position = "relative";
                       exitTabHolderElmt.style.zIndex = "1";
                       exitTabHolderElmt.dataset.panelIndex = String(index);
                       exitTabHolderElmt.dataset.exitTabIndex = String(exitTabIndex);
                       exitTabHolderElmt.dataset.nestedExitTabIndex = String(nestIndex);
                       exitTabElmt.dataset.panelIndex = String(index);
                       exitTabElmt.dataset.exitTabIndex = String(exitTabIndex);
                       exitTabElmt.dataset.nestedExitTabIndex = String(nestIndex);
                       exitTabElmt.dataset.layoutId = exitTab.layoutId;
                       exitTabHolderElmt.addEventListener("click", (event) => {
                         event.stopPropagation();

                         const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);
                         const clickedExitTabIndex = Number(event.currentTarget.dataset.exitTabIndex);
                         const clickedNestedExitTabIndex = Number(event.currentTarget.dataset.nestedExitTabIndex);

                         selectRenderedPanelArea({
                           panelIndex: clickedPanelIndex,
                           subPanelIndex: 0,
                           exitTabIndex: Number.isNaN(clickedExitTabIndex) ? 0 : clickedExitTabIndex,
                           nestedExitTabIndex: Number.isNaN(clickedNestedExitTabIndex) ? -1 : clickedNestedExitTabIndex,
                           menu: "exitTabs",
                           flashTarget: event.currentTarget,
                         });
                       });
                       exitTabHolderElmt.appendChild(exitTabElmt);
                       
                       exitTabCont.appendChild(exitTabHolderElmt);
                       if (exitTab.caStyle === true) {
                         exitTabHolderElmt.classList.add("californiaExitTab");
                         caStyleExitTabs.push({ exitTabCont: exitTabHolderElmt, exitTabIndex, nestedExitTabIndex: nestIndex });
                       }
                       if (!shouldCollapseEmptyExitTab) {
                         bindRenderedExitTabDrag(panelElmt, exitTabHolderElmt, exitTabElmt, exitTab);
                       }

                       if (isTransparentAssetExitTab) {
                         exitTabElmt.classList.add("transparentAsset");
                         exitTabHolderElmt.classList.add("transparentAsset");
                         exitTabCont.classList.add("transparentAsset");
                       }
                       
                       const resolvedExitTabColor =
                         exitTab.color && !/^(Panel Color|Inherit)$/i.test(exitTab.color)
                           ? exitTab.color
                           : panel.color;

                       if (!applyCustomExitTabColorVars(exitTabElmt, exitTabHolderElmt, exitTabCont, resolvedExitTabColor)) {
                           const exitTabColorClass = getColorClassToken(resolvedExitTabColor, panel.color || "green");
                           const exitTabColorClasses = exitTabColorClass.split(/\s+/).filter(Boolean);
                           const exitTabKnownColorClasses = [
                             "green",
                             "blue",
                             "brown",
                             "yellow",
                             "white",
                             "black",
                             "red",
                             "purple",
                             "orange",
                             "fluorescent",
                             "pink",
                             "yellow-green"
                           ];
                           exitTabElmt.classList.add(...exitTabColorClasses);
                           exitTabHolderElmt.classList.remove(...exitTabKnownColorClasses);
                           exitTabHolderElmt.classList.add(...exitTabColorClasses);
                           exitTabCont.classList.remove(...exitTabKnownColorClasses);
                           exitTabCont.classList.add(...exitTabColorClasses);
                       }

                       if (
                         exitTab.textColor &&
                         exitTab.textColor !== ExitTab.prototype.defaultTextColor &&
                         exitTab.textColor !== "Panel Color"
                       ) {
                         const resolvedExitTabTextColor = getResolvedCssColorValue(exitTab.textColor);
                         if (resolvedExitTabTextColor) {
                           exitTabElmt.style.setProperty("--exitTabTextColor", resolvedExitTabTextColor);
                           exitTabElmt.style.color = resolvedExitTabTextColor;
                           exitTabElmt.classList.add("customExitTabTextColor");
                         }
                       }
                       
                       if (exitTab.verticalArrangement && exitTab.variant == "Default") {
                           exitTabElmt.classList.add("verticalArrangement");
                           // #endregion
                       }
                       
                       if (usesHighwayGothicFont) {
                           applyHighwayGothicStyling(exitTabElmt, renderedExitTabFontFamily);
                           exitTabElmt.style.setProperty(
                             "--fhwaBaselineOffset",
                             "calc(var(--fhwaBaselineShift) + 1px)"
                             );
                           exitTabElmt.style.setProperty("--exitTabNumeralScale", "0.95");
                       }
                       
                       if (
                           exitTab.number ||
                           exitTab.showLeft ||
                           exitTab.variant != "Default"
                           ) {
                               if (exitTab.variant == "Default") {
                                   const leftElmt = document.createElement("div");
                                   const standaloneLeftLabel =
                                     exitTab.showLeft === true &&
                                     exitTab.bilingual !== true &&
                                     String(exitTab.number ?? "").trim() === "";
                                   const shouldLeftAlignFullLeftExitTab =
                                     exitTab.showLeft === true &&
                                     String(exitTab.position || "").toLowerCase() === "left" &&
                                     String(exitTab.width || "").toLowerCase() === "full";
                                   
                                   if (exitTab.showLeft) {
                                       leftElmt.classList.add("yellowElmt", "leftExitLabel");
                                       registerExitTabText(leftElmt);
                                       const leftTextElmt = document.createElement("span");
                                       leftTextElmt.className = "leftExitLabelText";
                                       leftTextElmt.textContent = "LEFT";
                                       leftElmt.appendChild(leftTextElmt);
                                       exitTabElmt.appendChild(leftElmt);
                                       exitTabElmt.style.display = "inline-block";
                                       if (shouldLeftAlignFullLeftExitTab) {
                                           exitTabElmt.classList.add("fullLeftPositionedWithLeftLabel");
                                       }

                                       if (standaloneLeftLabel) {
                                           exitTabElmt.classList.add("standaloneLeftExitTab");
                                           exitTabHolderElmt.classList.add("standaloneLeftExitTab");
                                           if (nestedExitTabs === 0) {
                                               exitTabCont.classList.add("standaloneLeftExitTab");
                                           }
                                       } else {
                                           leftElmt.classList.add("withExitText");
                                       }
                                   }
                                   
                                   exitTabElmt.classList.remove(
                                     "bilingualExitTab",
                                     "bilingualCompactExitTab"
                                   );

                                   exitTabHolderElmt.classList.remove(
                                     "bilingualCompactExitTabHolder"
                                   );

                                   exitTabCont.classList.remove(
                                     "bilingualCompactExitTabContainer"
                                   );

                                   if (exitTab.bilingual === true) {
                                     exitTabElmt.classList.add("bilingualExitTab");

                                     const exitTabWidthClass = String(exitTab.width || "").toLowerCase();

                                     if (exitTabWidthClass === "edge" || exitTabWidthClass === "narrow") {
                                       exitTabElmt.classList.add("bilingualCompactExitTab");
                                       exitTabHolderElmt.classList.add("bilingualCompactExitTabHolder");
                                       exitTabCont.classList.add("bilingualCompactExitTabContainer");
                                     }

                                     appendBilingualExitNumber(exitTabElmt);
                                   } else {
                                     appendStandardExitNumber(exitTabElmt);
                                     if (exitTab.showLeft && !standaloneLeftLabel && !exitTab.verticalArrangement &&
                                         !String(exitTab.number ?? "").replace(/\\n/g, "\n").includes("\n")) {
                                       const prefixElmt = leftElmt.nextElementSibling;
                                       const spacerElmt = prefixElmt?.nextElementSibling;
                                       const numeralElmt = spacerElmt?.nextElementSibling;
                                       if (prefixElmt?.classList.contains("exitFormat") &&
                                           spacerElmt?.classList.contains("exitTabTextSpacer") &&
                                           numeralElmt?.classList.contains("numeral")) {
                                         const trailingElmt = numeralElmt.nextElementSibling;
                                         const leadingGroup = document.createElement("div");
                                         leadingGroup.className = "leftExitNumberLeading";
                                         leadingGroup.append(prefixElmt, spacerElmt);
                                         const numberGroup = document.createElement("div");
                                         numberGroup.className = "leftExitNumberValue";
                                         numberGroup.appendChild(numeralElmt);
                                         if (trailingElmt?.classList.contains("exitTabTrailing")) {
                                           numberGroup.appendChild(trailingElmt);
                                         }
                                         exitTabElmt.append(leadingGroup, numberGroup);
                                         exitTabElmt.classList.add("leftExitNumberAligned");
                                       }
                                     }
                                   }
                               } else if (exitTab.variant == "Toll Logo") {
                                   exitTabCont.classList.add("tollLogoExitTabContainer");
                                   exitTabHolderElmt.classList.add("tollLogoExitHolder");
                                   const tollLogoContainerElmt = document.createElement("div");
                                   tollLogoContainerElmt.className = "tollLogoLogoWrapper";
                                   const tollLogoHolderElmt = document.createElement("div");
                                   tollLogoHolderElmt.className = "tollLogoImageHolder";
                                   if (exitTab.tollLogoSquare) {
                                       tollLogoHolderElmt.classList.add("squareIcon");
                                   }
                                   const defaultTollLogoSize =
                                   typeof ExitTab.prototype.defaultTollLogoSize === "number"
                                   ? ExitTab.prototype.defaultTollLogoSize
                                   : 3;
                                   let resolvedTollLogoSize = parseFloat(exitTab.tollLogoSize);
                                   if (!Number.isFinite(resolvedTollLogoSize) || resolvedTollLogoSize <= 0) {
                                       resolvedTollLogoSize = defaultTollLogoSize;
                                   }
                                   exitTabElmt.style.setProperty(
                                                                 "--tollLogoSize",
                                                                 resolvedTollLogoSize.toString() + "rem"
                                                                 );
                                   tollLogoHolderElmt.style.setProperty(
                                                                        "--tollLogoSize",
                                                                        resolvedTollLogoSize.toString() + "rem"
                                                                        );
                                   const tollLogos = TollLogoElement.prototype.logos;
                                   const tollLogoKey =
                                   tollLogos && exitTab.icon && tollLogos[exitTab.icon]
                                   ? exitTab.icon
                                   : (tollLogos && tollLogos.TxTag ? "TxTag" : TollLogoElement.prototype.defaultLogo);
                                   const tollLogoDef = tollLogos && tollLogos[tollLogoKey];
                                   if (tollLogoDef) {
                                       const tollLogoImgElmt = document.createElement("img");
                                       tollLogoImgElmt.src = tollLogoDef.src;
                                       tollLogoImgElmt.alt = tollLogoDef.label || "Toll logo";
                                       tollLogoImgElmt.className = "tollLogoImage";
                                       tollLogoImgElmt.loading = "lazy";
                                       tollLogoImgElmt.decoding = "async";
                                       tollLogoHolderElmt.appendChild(tollLogoImgElmt);
                                   } else if (exitTab.icon) {
                                       const logoTextElmt = document.createElement("span");
                                       logoTextElmt.textContent = exitTab.icon.toUpperCase();
                                       registerExitTabText(logoTextElmt);
                                       tollLogoHolderElmt.appendChild(logoTextElmt);
                                   }
                                   tollLogoContainerElmt.appendChild(tollLogoHolderElmt);
                                   exitTabElmt.appendChild(tollLogoContainerElmt);
                                   exitTabElmt.classList.add("tollLogoExitTab");
                                   if (exitTab.tollLogoOnly) {
                                       exitTabElmt.classList.add("logoOnly");
                                       exitTabHolderElmt.classList.add("logoOnly");
                                       exitTabCont.classList.add("logoOnly");
                                   } else {
                                       const tollLogoNumberWrapperElmt = document.createElement("div");
                                       tollLogoNumberWrapperElmt.className = "tollLogoNumberWrapper";
                                       appendStandardExitNumber(tollLogoNumberWrapperElmt);
                                       exitTabElmt.appendChild(tollLogoNumberWrapperElmt);
                                   }
                               } else if (exitTab.variant == "Icon") {
                                   exitTabCont.classList.add("iconExitTabContainer");
                                   exitTabHolderElmt.classList.add("iconExitTabHolder");
                                   exitTabElmt.classList.add("iconExitTab");

                                   const iconOptions = typeof IconElement !== "undefined" && IconElement.prototype
                                     ? IconElement.prototype.icons || {}
                                     : {};
                                   const iconKey = iconOptions[exitTab.icon]
                                     ? exitTab.icon
                                     : (iconOptions.AIRPORT ? "AIRPORT" : (IconElement?.prototype?.defaultIcon || ""));
                                   const iconDef = iconOptions[iconKey];
                                   const iconSize = Number.isFinite(parseFloat(exitTab.tollLogoSize))
                                     ? Math.max(1, Math.min(6, parseFloat(exitTab.tollLogoSize)))
                                     : 3;
                                   exitTabElmt.style.setProperty("--exitIconSize", `${iconSize}rem`);

                                   if (iconDef) {
                                       const iconWrapperElmt = document.createElement("div");
                                       iconWrapperElmt.className = "exitTabIconWrapper";
                                       const iconImgElmt = createPreparedIconImage(
                                         iconDef.src || iconDef.asset || iconDef.url || ""
                                       );
                                       iconImgElmt.className = "exitTabIconImage";
                                       iconImgElmt.alt = iconDef.label || iconDef.name || iconKey;
                                       iconWrapperElmt.appendChild(iconImgElmt);
                                       exitTabElmt.appendChild(iconWrapperElmt);
                                   }
                               } else if (exitTab.variant == "Full Left") {
                                   exitTabElmt.classList.add("fullLeft");
                                   const joinsPanelEdge = ["Full", "Edge"].includes(exitTab.width) &&
                                       (!exitTab.fullBorder || !panel.outerBorder);
                                   exitTabElmt.classList.toggle("fullLeftJoinsPanel", joinsPanelEdge);
                                   if (!joinsPanelEdge && (exitTab.fullBorder || exitTab.width === "Out")) {
                                       exitTabElmt.classList.add("fullLeftHasBottomBorder");
                                   }
                                   exitTabHolderElmt.classList.add("fullLeftHolder");
                                   exitTabCont.classList.add("hasFullLeftTab");
                                   exitTabElmt.style.setProperty("--fullLeftExitFill", getResolvedCssColorValue(resolvedExitTabColor));
                                   const bannerPlate = document.createElement("div");
                                   bannerPlate.className = "fullLeftBannerPlate";
                                   const bannerElmt = document.createElement("div");
                                   bannerElmt.className = "fullLeftBanner";
                                   const bannerText = document.createElement("span");
                                   bannerText.className = "leftExitLabelText";
                                   bannerText.textContent = "LEFT";
                                   bannerElmt.appendChild(bannerText);
                                   bannerPlate.appendChild(bannerElmt);
                                   exitTabElmt.appendChild(bannerPlate);
                                   
                                   const numberWrapperElmt = document.createElement("div");
                                   numberWrapperElmt.className = "fullLeftNumber";
                                   exitTabElmt.appendChild(numberWrapperElmt);
                                   appendStandardExitNumber(numberWrapperElmt);
                               } else if (false && exitTab.variant == "HOV 1") {
                                   exitTabCont.classList.add("hovExitTabContainer");
                                   exitTabHolderElmt.classList.add("hovExitTabHolder");
                                   exitTabElmt.classList.add("hovExitTab");
                                   
                                   const hovIconColumnElmt = document.createElement("div");
                                   hovIconColumnElmt.className = "hovIconColumn";
                                   const hovIconImgElmt = document.createElement("img");
                                   hovIconImgElmt.className = "hovIcon";
                                   hovIconImgElmt.src = "img/icons/HOV.png";
                                   hovIconImgElmt.alt = "HOV symbol";
                                   hovIconColumnElmt.appendChild(hovIconImgElmt);
                                   
                                   const hovContentColumnElmt = document.createElement("div");
                                   hovContentColumnElmt.className = "hovContentColumn";
                                   
                                   const hovTextRowElmt = document.createElement("div");
                                   hovTextRowElmt.className = "hovTextRow";
                                   const hovTextElmt = document.createElement("span");
                                   registerExitTabText(hovTextElmt);
                                   const hovExitNumber =
                                   typeof exitTab.number === "string"
                                   ? exitTab.number.trim().toUpperCase()
                                   : "";
                                   hovTextElmt.textContent = hovExitNumber
                                   ? `HOV EXIT ${hovExitNumber}`
                                   : "HOV EXIT";
                                   hovTextRowElmt.appendChild(hovTextElmt);
                                   hovContentColumnElmt.appendChild(hovTextRowElmt);
                                   
                                   const hovBottomBarElmt = document.createElement("div");
                                   hovBottomBarElmt.className = "hovBottomBar";
                                   hovContentColumnElmt.appendChild(hovBottomBarElmt);
                                   
                                   exitTabElmt.appendChild(hovIconColumnElmt);
                                   exitTabElmt.appendChild(hovContentColumnElmt);
                               } else if (false && exitTab.variant == "HOV 2") {
                               }
                               let firstExitTab = null;
                               let hasRightEdgeExitTab = false;
                               let hasLeftEdgeExitTab = false;
                               
                               if (!shouldCollapseEmptyExitTab) {
                                   exitTabElmt.style.visibility = "visible";
                                   exitTabCont.classList.add("tabVisible");
                               }
                               if (exitTab.variant === "Default" || exitTab.variant === "Full Left") {
                                   const exitTabPosition =
                                   typeof exitTab.position === "string" ? exitTab.position.toLowerCase() : "";
                                   
                                   const exitTabWidth =
                                   typeof exitTab.width === "string" ? exitTab.width.toLowerCase() : "";
                                   
                                   if (exitTabWidth === "edge" || isAplEdgeExitTabWidth(exitTab.width)) {
                                       if (exitTabPosition === "right") {
                                           hasRightEdgeExitTab = true;
                                       } else if (exitTabPosition === "left") {
                                           hasLeftEdgeExitTab = true;
                                       }
                                   }
                               }
                               const configuredRadius = Number(exitTab.cornerRadius);
                               const cornerRadius = exitTab.squareCorners
                                 ? "0.25rem"
                                 : exitTab.cornerRadius == null || exitTab.cornerRadius === "panel" || !Number.isFinite(configuredRadius)
                                   ? `${Panel.getCornerRadii(panel).top}rem`
                                   : `${Math.max(0, configuredRadius)}rem`;
                               
                               const applyExitTabCornerShape = (elmt, fullBorder, borderless) => {
                                   if (!elmt) return;
                                   
                                   if (fullBorder === true) {
                                       if (borderless) {
                                           elmt.style.borderTopLeftRadius = "0";
                                           elmt.style.borderTopRightRadius = "0";
                                           elmt.style.borderBottomLeftRadius = "0";
                                           elmt.style.borderBottomRightRadius = "0";
                                       } else {
                                           elmt.style.borderTopLeftRadius = cornerRadius;
                                           elmt.style.borderTopRightRadius = cornerRadius;
                                           elmt.style.borderBottomLeftRadius = cornerRadius;
                                           elmt.style.borderBottomRightRadius = cornerRadius;
                                       }
                                   } else {
                                       if (borderless) {
                                           elmt.style.borderTopLeftRadius = "0";
                                           elmt.style.borderTopRightRadius = "0";
                                       } else {
                                           elmt.style.borderTopLeftRadius = cornerRadius;
                                           elmt.style.borderTopRightRadius = cornerRadius;
                                       }
                                       
                                       elmt.style.borderBottomLeftRadius = "0";
                                       elmt.style.borderBottomRightRadius = "0";
                                   }
                               };
                               
                               if (exitTab.fullBorder == true) {
                                   exitTabElmt.style.borderBottomWidth = borderThicknessRem;
                                   exitTabElmt.style.borderBottomStyle = isBorderlessTab ? "" : "solid";
                                   if (panel.outerBorder === true && !isBorderlessTab) {
                                       const bottomStyle = window.getComputedStyle(exitTabElmt);
                                       const clearance = Panel.getExitTabOuterClearance(panel, {
                                           bottomBorder: bottomStyle.borderBottomWidth,
                                           embedded: exitTab.caStyle === true && exitTab.variant === "Default",
                                       });
                                       if (clearance > 0) {
                                           exitTabElmt.style.marginBottom = `calc(${bottomStyle.marginBottom || "0px"} + ${clearance}rem)`;
                                       }
                                   }
                               } else {
                                   exitTabElmt.style.borderBottomWidth = "0";
                                   exitTabElmt.style.borderBottomStyle = "none";
                               }
                               
                               applyExitTabCornerShape(exitTabElmt, exitTab.fullBorder, isBorderlessTab);
                               if (exitTab.variant === "Full Left") {
                                   exitTabElmt.style.setProperty("--fullLeftBannerRadius", isBorderlessTab ? "0" : cornerRadius);
                               } else {
                                   applyExitTabAttachedOverlap(exitTabElmt, exitTab, normalizedBorderThickness, isTransparentAssetExitTab);
                               }
                               
                               if (hasRightEdgeExitTab) {
                                   panelElmt.style.borderTopRightRadius = "0";
                               }
                               
                               if (hasLeftEdgeExitTab) {
                                   panelElmt.style.borderTopLeftRadius = "0";
                               }
                               
                               
                               exitTabElmt.style.borderTopWidth = borderThicknessRem;
                               exitTabElmt.style.borderLeftWidth = borderThicknessRem;
                               exitTabElmt.style.borderRightWidth = borderThicknessRem;
                               let resolvedFontSize = exitTab.fontSize;
                               if (typeof resolvedFontSize === "string") {
                                 resolvedFontSize = parseFloat(resolvedFontSize);
                               }
                               if (!Number.isFinite(resolvedFontSize)) {
                                 resolvedFontSize = 0;
                               }

                               resolvedFontSize = getRenderedHighwayGothicTextSize(
                                 resolvedFontSize,
                                 usesHighwayGothicFont
                               );

                               exitTabElmt.style.fontSize = resolvedFontSize.toString() + "px";
                               if ((exitTab.showLeft === true && exitTab.variant === "Default") || exitTab.variant === "Full Left") {
                                 // Both font families use the same LEFT label size at
                                 // their respective default text sizes (18 and 22).
                                 const leftLabelFontSize = usesHighwayGothicFont
                                   ? resolvedFontSize
                                   : resolvedFontSize * (27 / 22);
                                 exitTabElmt.style.setProperty(
                                   "--leftExitLabelFontSize",
                                   Math.max(1, leftLabelFontSize).toString() + "px"
                                 );
                               }
                               // #endregion
                               // Increase minHeight when vertical arrangement is enabled to accommodate stacked content
                               // Large numerals (1.5em scale) need extra space, so increase minHeight more
                               if (exitTab._californiaRender) {
                                   const minimum = parseFloat(exitTab.minHeight);
                                   exitTabElmt.style.minHeight = (Number.isFinite(minimum) ? Math.max(0, minimum) : ExitTab.prototype.defaultMinHeight) + "rem";
                               } else if (exitTab.variant === "Full Left") {
                                   const minimum = parseFloat(exitTab.minHeight);
                                   const numberMinHeight = Number.isFinite(minimum)
                                     ? Math.max(0, minimum)
                                     : ExitTab.prototype.defaultMinHeight;
                                   exitTabElmt.style.setProperty("--fullLeftNumberMinHeight", numberMinHeight + "rem");
                               } else if (exitTab.verticalArrangement && exitTab.variant == "Default") {
                                   const baseMinHeight = parseFloat(exitTab.minHeight) || 2.25;
                                   // Account for numeral scaling (1.5em) and vertical spacing
                                   const calculatedMinHeight = Math.max(baseMinHeight * 1.5, 3.75);
                                   exitTabElmt.style.minHeight = `calc(${calculatedMinHeight}rem + 2 * var(--exitTabVerticalPadding, 0rem))`;
                                   // #endregion
                               } else {
                                   exitTabElmt.style.minHeight = `calc(${exitTab.minHeight}rem + 2 * var(--exitTabVerticalPadding, 0rem))`;
                               }
                               if (isTransparentAssetExitTab) {
                                   exitTabElmt.style.minHeight = "0";
                               }
                           }
                   }
                   
                   if (!shouldCollapseEmptyExitTab) firstExitTab = exitTabCont;
                   
                   exitTabCont.style.display = "flex";
               }
          
          function createShield(i, p) {
              /*
               i: index (table parent)
               p: parent (object)
               */
            
              const hasLegacyShieldBannerValue = (value) =>
                  String(value ?? "").length > 0;

              var position;
        
              for (const shield of i) {
                  if (
                      shield.bannerPosition != "Above" &&
                      (hasLegacyShieldBannerValue(shield.bannerType) || hasLegacyShieldBannerValue(shield.bannerType2))
                      ) {
                          position = shield.bannerPosition;
                          break;
                      }
              }
              
              for (const shield of i) {
                  /*
                   * The current Florida collection comes from v2.2 and uses its
                   * official-dimension ShieldElement renderer. The legacy shield
                   * renderer below still forces Florida through its old 2-digit
                   * image/class path, so route-number placement never reaches the
                   * v2.2 formatting. Route Florida shields through the newer
                   * renderer here instead.
                   */
                  const normalizedFloridaShieldCode =
                    typeof ShieldElement !== "undefined" &&
                    ShieldElement.prototype &&
                    typeof ShieldElement.prototype.normalizeShieldCode === "function"
                      ? ShieldElement.prototype.normalizeShieldCode(shield?.type || "")
                      : String(shield?.type || "").replace(/\s+/g, "");
                  const normalizedFloridaShieldType =
                    normalizedFloridaShieldCode.toLowerCase();

                  const usesOfficialFloridaShieldRenderer = [
                    "fl",
                    "fltoll",
                    "flcfx",
                    "fltp",
                  ].includes(normalizedFloridaShieldType);

                  if (
                    usesOfficialFloridaShieldRenderer &&
                    typeof ShieldElement !== "undefined" &&
                    ShieldElement.prototype &&
                    typeof ShieldElement.prototype.getBlockShieldConfig === "function"
                  ) {
                    const rawLegacyVariant = String(
                      shield?.shieldType ??
                      shield?.variant ??
                      shield?.specialBannerType ??
                      ""
                    ).trim();

                    const requestedVariant =
                      rawLegacyVariant &&
                      rawLegacyVariant.toLowerCase() !== "none"
                        ? rawLegacyVariant
                        : "Auto";

                    const parsedShieldSize = parseFloat(
                      shield?.shieldSize ?? shield?.size
                    );

                    const floridaShieldElement = new ShieldElement({
                      shieldBase: normalizedFloridaShieldCode || shield.type,
                      shieldType: requestedVariant,
                      routeNumber: String(shield?.routeNumber ?? ""),
                      to: !!shield?.to,
                      alignment: shield?.alignment || "Center",
                      bannerType: shield?.bannerType ?? "",
                      bannerType2: shield?.bannerType2 ?? "",
                      bannerPosition: shield?.bannerPosition || "Above",
                      bannerPosition2:
                        shield?.bannerPosition2 ||
                        shield?.bannerPosition ||
                        "Above",
                      indentFirstLetter: shield?.indentFirstLetter !== false,
                      indentFirstLetter2:
                        shield?.indentFirstLetter2 !== undefined
                          ? shield.indentFirstLetter2 !== false
                          : shield?.indentFirstLetter !== false,
                      smallCaps: shield?.smallCaps !== false,
                      smallCaps2:
                        shield?.smallCaps2 !== undefined
                          ? shield.smallCaps2 !== false
                          : shield?.smallCaps !== false,
                      fontSize: shield?.fontSize,
                      bannerFontFamily: shield?.bannerFontFamily,
                      shieldSize:
                        Number.isFinite(parsedShieldSize) && parsedShieldSize > 0
                          ? parsedShieldSize
                          : 3,
                      useOfficialDimensions: true,
                      scaleBannersWithShield:
                        shield?.scaleBannersWithShield !== false,
                      manualBanners: true,
                    });

                    const renderedFloridaShield =
                      floridaShieldElement.createElement(panel);

                    renderedFloridaShield.classList.add(
                      "legacyFloridaOfficialRenderer"
                    );

                    p.appendChild(renderedFloridaShield);
                    continue;
                  }

                  if (
                      (shield.bannerPosition != "Above" && hasLegacyShieldBannerValue(shield.bannerType)) ||
                      (hasLegacyShieldBannerValue(shield.bannerType2) && !locked)
                      ) {
                          position = shield.bannerPosition;
                          locked = true;
                      }
                  
                  const toElmt = document.createElement("p");
                  toElmt.className = "to";
                  toElmt.appendChild(document.createTextNode("TO"));
                  p.appendChild(toElmt);
                  
                  const bannerShieldContainerElmt = document.createElement("div");
                  bannerShieldContainerElmt.className = `bannerShieldContainer ${shield.type
            } ${shield.specialBannerType.toLowerCase()} bannerPosition${shield.bannerPosition
            }`;
                  
                  switch (shield.routeNumber.length) {
                      case 1:
                          bannerShieldContainerElmt.className += " one";
                          break;
                      case 2:
                          bannerShieldContainerElmt.className += " two";
                          break;
                      case 3:
                          bannerShieldContainerElmt.className += " three";
                          break;
                      default:
                          bannerShieldContainerElmt.className += " three";
                          break;
                  }
                  
                  p.appendChild(bannerShieldContainerElmt);
                  
                  const bannerContainerElmt = document.createElement("div");
                  bannerContainerElmt.className = `bannerContainer`;
                  bannerShieldContainerElmt.appendChild(bannerContainerElmt);
                  
                  const bannerElmt = document.createElement("p");
                  bannerElmt.className =
                  "bannerA" + (!shield.indentFirstLetter ? " noIndent" : "");
                  bannerElmt.style = "--fontSize:" + shield.fontSize;
                  bannerContainerElmt.appendChild(bannerElmt);
                  
                  const shieldElmt = document.createElement("div");
                  shieldElmt.className = "shield";
                  shieldElmt.id = "shield" + i.indexOf(shield).toString();
                  bannerShieldContainerElmt.appendChild(shieldElmt);
                  
                  const shieldImgElmt = document.createElement("img");
                  shieldImgElmt.type = "image/png";
                  shieldImgElmt.className = "shieldImg";
                  
                  switch (shield.routeNumber.length) {
                      case 1:
                          shieldImgElmt.className += " one";
                          break;
                      case 2:
                          shieldImgElmt.className += " two";
                          break;
                      case 3:
                          shieldImgElmt.className += " three";
                          break;
                      case 4:
                          shieldImgElmt.className += " four";
                          break;
                      default:
                          shieldImgElmt.className += " three";
                          break;
                  }
                  
                  shieldElmt.appendChild(shieldImgElmt);
                  
                  const bannerContainerElmt2 = document.createElement("div");
                  bannerContainerElmt2.className = `bannerContainer2`;
                  bannerShieldContainerElmt.appendChild(bannerContainerElmt2);
                  
                  const bannerElmt2 = document.createElement("p");
                  bannerElmt2.className =
                  "bannerB" +
                  (!(shield.indentFirstLetter2 ?? shield.indentFirstLetter)
                   ? " noIndent"
                   : "");
                  bannerElmt2.style = "--fontSize:" + shield.fontSize;
                  bannerContainerElmt2.appendChild(bannerElmt2);
                  
                  if (shield.bannerType2 == "Toll") {
                      bannerElmt2.className += " TOLL";
                  }
                  
                  const routeNumberElmt = document.createElement("p");
                  routeNumberElmt.className = "routeNumber";
                  shieldElmt.appendChild(routeNumberElmt);
                  
                  if (shield.to) {
                      toElmt.style.display = "inline";
                      bannerShieldContainerElmt.style.marginLeft = "0";
                  }
                  
                  // Shield type
                  var lengthValue = shield.routeNumber.length;
                  
                  if (shield.routeNumber.length == 1) {
                      lengthValue = 2;
                  }
                  
                  const sameElement = [
                      "AK",
                      "C",
                      "CO",
                      "FL",
                      "CD",
                      "DC",
                      "HI",
                      "ID",
                      "MI",
                      "MN",
                      "MT",
                      "MT2",
                      "NB",
                      "NC",
                      "NE",
                      "NH",
                      "NM",
                      "NV",
                      "PEI",
                      "QC2",
                      "REC2",
                      "SC",
                      "TN",
                      "UT",
                      "VA2",
                      "WA",
                      "WI",
                      "WY",
                  ];
                  
                  if (sameElement.includes(shield.type)) {
                      lengthValue = 2;
                  }
                  
                  var imgFileConstr = shield.type + "-" + lengthValue;
                  
                  if (shield.specialBannerType != "None") {
                      imgFileConstr += "-" + shield.specialBannerType.toUpperCase();
                  }
                  
                  const resolvedShieldPath = Shield.prototype.getDirectoryFromShield(
                      shield.type,
                      lengthValue + "Digit" + (
                      shield.specialBannerType != "None"
                      ? "-" + shield.specialBannerType.toUpperCase()
                      : ""
                      )
                  );
                  
                  console.log("[Shield render]", {
                      type: shield.type,
                      routeNumber: shield.routeNumber,
                      lengthValue,
                      specialBannerType: shield.specialBannerType,
                      resolvedShieldPath,
                  });
                  
                  shieldImgElmt.src = resolvedShieldPath;
                  
                  shieldImgElmt.src =
                  resolvedShieldPath && !resolvedShieldPath.endsWith("null")
                  ? resolvedShieldPath
                  : "img/shields/" + imgFileConstr + ".svg";
                  
                  //shield
                  
                  if (shield.type == "I" && shield.routeNumber.length == 3) {
                      shieldImgElmt.style.width = "3.8rem";
                  }
                  
                  if (position == "Right") {
                      var shieldDistance;
                      
                      if (i == panel.sign.shields) {
                          shieldDistance = panel.sign.shieldDistance;
                      } else {
                          shieldDistance =
                          panel.sign.subPanels[currentlySelectedSubPanelIndex]
                          .shieldDistance;
                      }
                      
                      shieldElmt.style.right = shieldDistance.toString() + "rem";
                      
                      if (hasLegacyShieldBannerValue(shield.bannerType2)) {
                          bannerContainerElmt2.style.right =
                          (shieldDistance * 2).toString() + "rem";
                          bannerContainerElmt2.style.position = "relative";
                          p.style.marginLeft =
                          (i.length * shieldDistance * 2).toString() + "rem";
                      } else {
                          p.style.marginLeft =
                          (i.length * shieldDistance).toString() + "rem";
                      }
                  } else if (position == "Left") {
                      var shieldDistance;
                      
                      if (i == panel.sign.shields) {
                          shieldDistance = panel.sign.shieldDistance;
                      } else {
                          shieldDistance =
                          panel.sign.subPanels[currentlySelectedSubPanelIndex]
                          .shieldDistance;
                      }
                      
                      shieldElmt.style.left = shieldDistance.toString() + "rem";
                      
                      if (hasLegacyShieldBannerValue(shield.bannerType2)) {
                          bannerContainerElmt2.style.left =
                          (shieldDistance * 2).toString() + "rem";
                          bannerContainerElmt2.style.position = "relative";
                          p.style.marginRight =
                          (i.length * shieldDistance * 2).toString() + "rem";
                      } else {
                          p.style.marginRight =
                          (i.length * shieldDistance).toString() + "rem";
                      }
                  }
                  
                  // Route Number
                  routeNumberElmt.appendChild(
                                              document.createTextNode(shield.routeNumber)
                                              );
                  
                  // Route banner
                  
                  if (shield.bannerType == "Toll") {
                      bannerElmt.className += " TOLL";
                  }
                  
                  // A typed "\n" breaks the banner onto another line.
                  for (const [elmt, text] of [[bannerElmt, shield.bannerType], [bannerElmt2, shield.bannerType2]]) {
                      const value = text != "None" ? String(text ?? "").replace(/\\n/g, "\n") : " ";
                      elmt.appendChild(document.createTextNode(value));
                      setMultilineBannerText(elmt, value);
                  }
                  
                  // Font change
                  
                  if (post.fontType == true) {
                      applyHighwayGothicStyling(toElmt);
                      applyHighwayGothicStyling(bannerElmt);
                      applyHighwayGothicStyling(bannerElmt2);
                  }
              }
          }
          
          function monitorActionMessage(i, p) {
              /*
               i: Array
               p: Parent (element)
               */
              
              if (i.actionMessage != "") {
                  if (post.fontType == true) {
                    applyHighwayGothicStyling(p);
                    scaleRenderedHighwayGothicTextElement(p);
                  } else {
                    p.style.fontFamily = "Clearview 5WR";
                  }
                  p.style.visibility = "visible";
                  p.style.display = "inline-flex";
                  p.className = `actionMessage action_message`;
                  const txtArr = i.actionMessage.split(/(\d+\S*)/);
                  const txtFrac = txtArr[0].split(/([\u00BC-\u00BE]+\S*)/);
                  
                  p.appendChild(document.createTextNode(txtFrac[0]));
                  
                  if (
                      (i.actionMessage.includes("Ã‚Â½") ||
                       i.actionMessage.includes("Ã‚Â¼") ||
                       i.actionMessage.includes("Ã‚Â¾")) &&
                      txtArr.length > 2
                      ) {
                          const spanElmt = document.createElement("span");
                          spanElmt.className = "numeral special";
                          
                          if (post.fontType) {
                              spanElmt.style.fontSize = "1.5rem";
                          }
                          
                          spanElmt.appendChild(document.createTextNode(txtArr[1]));
                          p.appendChild(spanElmt);
                          
                          const spanFractionElmt = document.createElement("span");
                          spanFractionElmt.className = "fraction special";
                          
                          if (post.fontType) {
                              spanFractionElmt.style.fontSize = "1.15rem";
                              spanFractionElmt.style.top = "-0.15rem";
                              spanFractionElmt.style.position = "relative";
                          }
                          
                          spanFractionElmt.appendChild(
                               document.createTextNode(
                               txtArr[2].split(/([\u00BC-\u00BE]+\S*)/)[1]
                                                       )
                         );
                          p.appendChild(spanFractionElmt);
                          p.appendChild(
                            document.createTextNode(
                            txtArr[2]
                            .split(/([\u00BC-\u00BE]+\S*)/)
                            .slice(2)
                            .join("")
                            )
                        );
                      } else {
                          if (txtArr.length > 1) {
                              const spanElmt = document.createElement("span");
                              spanElmt.className = "numeral";
                              
                              if (post.fontType) {
                                  spanElmt.style.fontSize = "1.5rem";
                              }
                              
                              spanElmt.appendChild(document.createTextNode(txtArr[1]));
                              p.appendChild(spanElmt);
                              p.appendChild(document.createTextNode(txtArr.slice(2).join("")));
                          }
                          if (txtFrac.length > 1) {
                              const spanFractionElmt = document.createElement("span");
                              spanFractionElmt.className = "fraction";
                              
                              if (post.fontType) {
                                  spanFractionElmt.style.fontSize = "1.15rem";
                                  spanFractionElmt.style.top = "-0.15rem";
                                  spanFractionElmt.style.position = "relative";
                              }
                              
                              spanFractionElmt.appendChild(document.createTextNode(txtFrac[1]));
                              p.appendChild(spanFractionElmt);
                              p.appendChild(document.createTextNode(txtFrac.slice(2).join("")));
                          }
                      }
              } else {
                  p.style.display = "none";
              }
          }
          
          function monitorControlText(i, p) {
              function LineEditor(line) {
                  if (line.includes("</>")) {
                      line = line.split("</>");
                      p.appendChild(
                                    document.createTextNode(line[0] + "Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬" + line[1])
                                    );
                  } else if (line.includes("<-->")) {
                  } else {
                      p.appendChild(document.createTextNode(line));
                  }
              }
              
              const controlTextArray = i.controlText.split("\n");
              for (
                   let lineNum = 0, length = controlTextArray.length - 1;
                   lineNum < length;
                   lineNum++
                   ) {
                       LineEditor(controlTextArray[lineNum]);
                       p.appendChild(document.createElement("br"));
                   }
              
              LineEditor(controlTextArray[controlTextArray.length - 1]);
          }
          
          const visibleExitTabsForSignShape = Array.isArray(renderedExitTabs)
            ? renderedExitTabs.filter(
                (exitTab) =>
                  exitTab &&
                  exitTab.variant !== "Quebec Exit Marker" &&
                  exitTab.variant !== "California" && exitTab.caStyle !== true &&
                  !isEmptyDefaultExitTab(exitTab)
              )
            : [];
          const signShapeExitTab = visibleExitTabsForSignShape[0] ||
            renderedExitTabs?.find(tab => tab.variant !== "California" && tab.caStyle !== true && tab.variant !== "Quebec Exit Marker") || {};
          const getExitTabWidthClassForSignShape = (exitTab = {}) => {
              if (isAplEdgeExitTabWidth(exitTab.width)) {
                  return "edge aplEdge";
              }
              return String(exitTab.width || "Edge")
                .toLowerCase()
                .replace(/\s+/g, "");
          };
          const signShapeWidthClass = getExitTabWidthClassForSignShape(signShapeExitTab);
          const signShapePositionClass = String(signShapeExitTab.position || "")
            .toLowerCase()
            .trim();
          const exitTabCornerCuts = visibleExitTabsForSignShape.reduce(
            (cuts, exitTab) => {
                const hasFullBorder =
                  exitTab.fullBorder === true ||
                  String(exitTab.fullBorder || "").toLowerCase() === "true";

                if (hasFullBorder && (exitTab.variant !== "Full Left" || panel.outerBorder)) {
                    return cuts;
                }

                const width = isAplEdgeExitTabWidth(exitTab.width)
                  ? "edge"
                  : String(exitTab.width || "").toLowerCase().trim();
                const position = String(exitTab.position || "").toLowerCase().trim();

                if (width === "full") {
                    cuts.left = true;
                    cuts.right = true;
                } else if (width === "edge") {
                    if (position === "left") {
                        cuts.left = true;
                    } else if (position === "right") {
                        cuts.right = true;
                    }
                }

                return cuts;
            },
            { left: false, right: false }
          );
          
          const signCont = document.createElement("div");
          signCont.className = `signContainer ${signShapeWidthClass}`;
          const fixedWidth = warningDiamond ? null : Panel.fixedDimension(panel.fixedWidthRem);
          const fixedHeight = warningDiamond ? null : Panel.fixedDimension(panel.fixedHeightRem);
          if (fixedWidth !== null) {
            signCont.classList.add("panelFixedWidth");
            signCont.style.setProperty("--panelFixedWidth", fixedWidth + "rem");
          }
          if (fixedHeight !== null) {
            signCont.classList.add("panelFixedHeight");
            signCont.style.setProperty("--panelFixedHeight", fixedHeight + "rem");
          }
          panelElmt.appendChild(signCont);
          
          const signElmt = document.createElement("div");
          signElmt.className = `sign ${signShapeWidthClass}`;
          if (signShapePositionClass) {
              signElmt.classList.add(signShapePositionClass);
          }
          signElmt.style.position = "relative";
          signElmt.style.zIndex = "2";
          
          if (visibleExitTabsForSignShape.length > 0) {
              signElmt.classList.add("tabVisible");
          }
          if (exitTabCornerCuts.left) {
              signCont.classList.add("exitTabCutsTopLeft");
              signElmt.classList.add("exitTabCutsTopLeft");
              signElmt.style.borderTopLeftRadius = "0";
          }
          if (exitTabCornerCuts.right) {
              signCont.classList.add("exitTabCutsTopRight");
              signElmt.classList.add("exitTabCutsTopRight");
              signElmt.style.borderTopRightRadius = "0";
          }
          if (exitTabCornerCuts.left && exitTabCornerCuts.right) {
              signElmt.style.borderTopLeftRadius = "0";
              signElmt.style.borderTopRightRadius = "0";
          }
          
          signCont.appendChild(signElmt);
          if (polePosition === "Rural") {
            scheduleRuralPostLayoutUpdate();
          }
          
          const markSelectedRenderedSubpanel = (targetElmt, subPanelIndex) => {
            targetElmt.classList.toggle(
              "selectedRenderedSubpanel",
              index === currentlySelectedPanelIndex &&
                subPanelIndex === currentlySelectedSubPanelIndex
            );
          };

          const bindRenderedBlockSelection = (blockMasterElmt, subPanelIndex) =>
            window.SignMakerSpecialPanelLayout?.bindRenderedBlockSelection(blockMasterElmt, {
              index, subPanelIndex, currentlyEditingGroupPath, currentlySelectedPanelIndex,
              currentlySelectedSubPanelIndex, currentlySelectedRowIndex, currentlySelectedBlockIndex,
              selectRenderedPanelArea
            });

          const qcMarker = QuebecExitMarker.find(renderedExitTabs);
          const qcMarkerEnabled = !!qcMarker;
          const makeQuebecMarker = side => QuebecExitMarker.create(qcMarker.tab, side, marker => {
            if (document.querySelector(".exitTabConfig.defaultConfigMode")) {
              formHandler.setExitTabEditorMode("current");
            }
            const { exitTabIndex, nestedExitTabIndex } = qcMarker;
            selectRenderedPanelArea({ panelIndex: index, exitTabIndex, nestedExitTabIndex,
              menu: "exitTabs", flashTarget: marker, suppressRedraw: true });
          });
          const appendQuebecFooter = (side = QuebecExitMarker.side(qcMarker.tab, "Center")) => {
            QuebecExitMarker.appendFooter(signElmt, makeQuebecMarker(side), side);
          };

          if (qcMarkerEnabled && arrowMode === "diagrammatic") {
            const side = QuebecExitMarker.side(qcMarker.tab, "Center");
            const footer = QuebecExitMarker.appendFooter(signCont, makeQuebecMarker(side), side);
            footer.classList.add("qcDiagrammaticFooter");
            footer.style.backgroundColor = panelFillColor;
          }
          if (window.SignMakerSpecialPanelLayout?.render({
            mode: arrowMode, panel, index, signElmt,
            createShield, markSelectedRenderedSubpanel, bindRenderedBlockSelection, selectRenderedPanelArea
          })) {
            if (qcMarkerEnabled && arrowMode !== "diagrammatic") appendQuebecFooter();
            window.CaliforniaExit?.mount(panelElmt, panel, caStyleExitTabs);
            refreshDynamicPanelBorders(panelElmt);
            continue;
          }

          const g_top = document.createElement("div");
          g_top.className = `globalTop`;
          g_top.dataset.subpanelIndex = String(GLOBAL_TOP_SUBPANEL_INDEX);
          g_top.dataset.globalPosition = "Top";
          signElmt.appendChild(g_top);
          
          const signHolderElmt = document.createElement("div");
          signHolderElmt.className = `signHolder`;
          signElmt.appendChild(signHolderElmt);

          const hasGuideArrowThatCanWidenPanel = !warningDiamond && (
            arrowMode === "apl"
              ? Array.isArray(panel.sign.aplArrows) && panel.sign.aplArrows.length > 0
              : String(guideArrow || "None") !== "None");

          const hasExitTabThatCanWidenPanel =
            Array.isArray(renderedExitTabs) &&
            renderedExitTabs.some((tab) => tab.variant !== "Quebec Exit Marker" && !isEmptyDefaultExitTab(tab));

          if (hasGuideArrowThatCanWidenPanel || hasExitTabThatCanWidenPanel) {
            signElmt.classList.add("hasWideningPanelFeature");
            signHolderElmt.classList.add("forceWidenedSubpanels");
          }

          let exitTabAnchorsReady = false;
          const syncWidenedSubpanelFill = () => {
            const apply = () => {
              if (!signElmt.isConnected) return;
              const signStyle = getComputedStyle(signElmt);
              const contentWidth = signElmt.clientWidth -
                (parseFloat(signStyle.paddingLeft) || 0) -
                (parseFloat(signStyle.paddingRight) || 0);
              if (contentWidth > signHolderElmt.clientWidth + 1) {
                signHolderElmt.classList.add("forceWidenedSubpanels");
              }
              // Flex layout fills the holder. Feeding a prior subpanel width
              // back as a minimum can make its padding shrink or shift.
              if (exitTabAnchorsReady) applyRenderedExitTabAnchors(panelElmt, panel);
            };

            apply();
            requestAnimationFrame(() => {
              apply();
              requestAnimationFrame(apply);
            });
            if (document.fonts?.ready) {
              document.fonts.ready.then(apply).catch(() => {});
            }
          };

          const applyAplEdgeExitTabLayout = () => {
            const aplEdgeTabs = Array.from(
              panelElmt.querySelectorAll(
                ":scope > .exitTabContainer.aplEdge, :scope > .exitTabContainer .exitTabContainer.aplEdge"
              )
            );

            if (!aplEdgeTabs.length || !signElmt || !signHolderElmt) {
              return;
            }

            const signRect = signElmt.getBoundingClientRect();
            if (!signRect.width) {
              return;
            }

            aplEdgeTabs.forEach((tabContainer) => {
              const tabPosition = String(
                tabContainer.dataset.aplEdgePosition ||
                (tabContainer.classList.contains("left") ? "Left" : "Right")
              ).toLowerCase();

              const dividerIndex = getAplEdgeDividerForExitTab(
                panel.sign,
                tabPosition
              );

              if (dividerIndex == null) {
                tabContainer.classList.remove("aplEdge");
                tabContainer.style.removeProperty("--aplEdgeTabWidth");
                tabContainer.style.removeProperty("width");
                tabContainer.style.removeProperty("min-width");
                tabContainer.style.removeProperty("max-width");
                return;
              }

              const dividerElmt = signHolderElmt.querySelector(
                `:scope > #subDivider${dividerIndex + 1}`
              );

              if (!dividerElmt) {
                return;
              }

              const dividerRect = dividerElmt.getBoundingClientRect();
              const rawWidth = tabPosition === "left"
                ? dividerRect.right - signRect.left
                : signRect.right - dividerRect.left;

              const tabWidth = Math.max(0, Math.ceil(rawWidth));

              if (!tabWidth) {
                return;
              }

              tabContainer.style.setProperty("--aplEdgeTabWidth", `${tabWidth}px`);
              tabContainer.style.width = `${tabWidth}px`;
              tabContainer.style.minWidth = `${tabWidth}px`;
              tabContainer.style.maxWidth = `${tabWidth}px`;

              if (tabPosition === "left") {
                tabContainer.style.marginLeft = "0";
                tabContainer.style.marginRight = "auto";
              } else {
                tabContainer.style.marginLeft = "auto";
                tabContainer.style.marginRight = "0";
              }
            });
          };
          
          const g_bottom = document.createElement("div");
          g_bottom.className = `globalBottom`;
          g_bottom.dataset.subpanelIndex = String(GLOBAL_BOTTOM_SUBPANEL_INDEX);
          g_bottom.dataset.globalPosition = "Bottom";
          signElmt.appendChild(g_bottom);

          const applyContentPadding = (element, { top, bottom }) => {
            element.style.padding = panel.sign.padding;
            if (!top) element.style.paddingTop = "0";
            if (!bottom) element.style.paddingBottom = "0";
          };

          const renderGlobalBlockElements = () => {
            const renderGlobalBlocksForPosition = (position, targetElmt) => {
              const key = getGlobalBlockKey(position);
              const globalBlockElements = panel.sign?.[key];

              const hasGlobalRows =
                globalBlockElements &&
                Array.isArray(globalBlockElements.rows) &&
                globalBlockElements.rows.some(
                  (row) => Array.isArray(row) && row.length > 0
                );

              if (!hasGlobalRows) {
                return;
              }

              if (typeof globalBlockElements.createElement !== "function") {
                panel.sign[key] = normalizeGlobalBlockElements(globalBlockElements);
              }

              if (typeof panel.sign[key]?.createElement !== "function") {
                return;
              }

              const globalRenderTarget = {
                isGlobalBlockTarget: true,
                globalBlockPosition: position,
                blockElements: panel.sign[key],
                shields: [],
              };

              const paddingEdges = { top: position === "Top", bottom: position === "Bottom" };
              const globalBlockElement = panel.sign[key].createElement(
                panel,
                globalRenderTarget,
                paddingEdges
              );

              const globalIndex =
                position === "Top"
                  ? GLOBAL_TOP_SUBPANEL_INDEX
                  : GLOBAL_BOTTOM_SUBPANEL_INDEX;

              globalBlockElement.classList.add("globalPanelBlockElements");
              globalBlockElement.dataset.panelIndex = String(index);
              globalBlockElement.dataset.subpanel = String(globalIndex);
              bindRenderedBlockSelection(globalBlockElement, globalIndex);
              markSelectedRenderedSubpanel(targetElmt, globalIndex);
              targetElmt.addEventListener("click", (event) => {
                if (event.target.closest("[data-sign-row][data-sign-block]")) {
                  return;
                }

                event.stopPropagation();
                selectRenderedPanelArea({
                  panelIndex: index,
                  subPanelIndex: globalIndex,
                  rowIndex: 0,
                  blockIndex: 0,
                  menu: "subpanel",
                  flashTarget: targetElmt,
                });
              });
              targetElmt.appendChild(globalBlockElement);
              targetElmt.classList.add("hasGlobalBlocks");
              applyContentPadding(targetElmt, paddingEdges);
            };

            renderGlobalBlocksForPosition("Top", g_top);
            renderGlobalBlocksForPosition("Bottom", g_bottom);
          };
          if (!warningDiamond) renderGlobalBlockElements();
          const mainPaddingEdges = {
            top: !g_top.classList.contains("hasGlobalBlocks"),
            bottom: !g_bottom.classList.contains("hasGlobalBlocks"),
          };
          
          const g_shieldsContainerElmt = document.createElement("div");
          g_shieldsContainerElmt.className = `shieldsContainer ${panel.sign.shieldBacks ? "shieldBacks" : ""
        }`;
          
          createShield(panel.sign.shields, g_shieldsContainerElmt);
          
          /*
           const g_controlTextElmt = document.createElement("p");
           g_controlTextElmt.className = "controlText";
           
           if (post.fontType) {
           applyHighwayGothicStyling(g_controlTextElmt, "Series EM");
           }
           
           monitorControlText(panel.sign, g_controlTextElmt);
           
           const g_actionMessageElmt = document.createElement("div");
           g_actionMessageElmt.className = `actionMessage`;
           
           if (post.fontType) {
           applyHighwayGothicStyling(g_actionMessageElmt);
           }
           
           monitorActionMessage(panel.sign, g_actionMessageElmt);
           
           if (
           panel.sign.shields.length != 0 ||
           panel.sign.controlText != "" ||
           panel.sign.actionMessage != ""
           ) {
           if (panel.sign.globalPositioning.toLowerCase() == "top") {
           g_top.appendChild(g_shieldsContainerElmt);
           g_top.appendChild(g_controlTextElmt);
           g_top.appendChild(g_actionMessageElmt);
           g_top.style.padding = "0.5rem 0rem 0.5rem 0rem";
           } else if (panel.sign.globalPositioning.toLowerCase() == "bottom") {
           g_bottom.appendChild(g_shieldsContainerElmt);
           g_bottom.appendChild(g_controlTextElmt);
           g_bottom.appendChild(g_actionMessageElmt);
           g_bottom.style.padding = "0.5rem 0rem 0.5rem 0rem";
           } else if (panel.sign.globalPositioning.toLowerCase() == "shield top") {
           g_top.appendChild(g_shieldsContainerElmt);
           g_bottom.appendChild(g_controlTextElmt);
           g_bottom.appendChild(g_actionMessageElmt);
           g_top.style.padding = "0.5rem 0rem 0.5rem 0rem";
           g_bottom.style.padding = "0.5rem 0rem 0.5rem 0rem";
           } else if (
           panel.sign.globalPositioning.toLowerCase() == "control top"
           ) {
           g_bottom.appendChild(g_shieldsContainerElmt);
           g_top.appendChild(g_controlTextElmt);
           g_top.appendChild(g_actionMessageElmt);
           g_top.style.padding = "0.5rem 0rem 0.5rem 0rem";
           g_bottom.style.padding = "0.5rem 0rem 0.5rem 0rem";
           }
           }
           */
          
          if (!warningDiamond) sign.arrowMode = arrowMode;
          
          const guideArrowsElmt = document.createElement("div");
          guideArrowsElmt.className = `guideArrows ${guideArrow
          .replace("/", "-")
          .replace(" ", "_")
          .toLowerCase()} ${panel.sign.arrowPosition.toLowerCase()}`;
          const standardGuideArrowSpacing = parseFloat(panel.sign.exitOnlyPadding);
          const resolvedGuideArrowSpacing = Number.isFinite(standardGuideArrowSpacing)
            ? standardGuideArrowSpacing
            : 0.25;
          guideArrowsElmt.style.setProperty(
            "--guideArrowSpacing",
            resolvedGuideArrowSpacing + "rem"
          );
          const applyGuideArrowVerticalSpacing = (element) => {
            if (!element) {
              return;
            }

            const spacingValue = resolvedGuideArrowSpacing + "rem";
            element.style.setProperty("--guideArrowSpacing", spacingValue);
            element.style.setProperty("padding-top", spacingValue, "important");
            element.style.setProperty("padding-bottom", spacingValue, "important");
          };
          
          if (arrowMode === "apl") {
              guideArrowsElmt.style.display = "none";
              guideArrowsElmt.style.visibility = "hidden";
          }
          
          signCont.appendChild(guideArrowsElmt);
          guideArrowsElmt.dataset.panelIndex = String(index);
          let suppressArrowBandClickUntil = 0;
          const openStandardGuideArrowMenu = () => {
            selectRenderedPanelArea({ panelIndex: index, menu: "guideArrows",
              guideMode: "standard", suppressRedraw: true, deferMenu: true });
            formHandler.ensureGuideArrowMenuOpen("standard");
          };
          
          guideArrowsElmt.addEventListener("click", (event) => {
              if (event.target.closest(".standardGuideArrowFrame") ||
                  performance.now() < suppressArrowBandClickUntil) return;
              event.stopPropagation();
              
              const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);
              
              selectRenderedPanelArea({
                  panelIndex: clickedPanelIndex,
                  subPanelIndex: 0,
                  menu: "guideArrows",
                  guideMode: "standard",
                  suppressRedraw: true,
              });
          });
          
          const otherSymbolsElmt = document.createElement("div");
          otherSymbolsElmt.className = `otherSymbols ${panel.sign.otherSymbol
        .replace("/", "-")
        .replace(" ", "_")
        .toLowerCase()}`;
          guideArrowsElmt.appendChild(otherSymbolsElmt);
          
          const oSNumElmt = document.createElement("div");
          oSNumElmt.className = `oSNum`;
          otherSymbolsElmt.appendChild(oSNumElmt);
          
          const arrowContElmt = document.createElement("div");
          arrowContElmt.className = `arrowContainer`;
          guideArrowsElmt.appendChild(arrowContElmt);
          
          // APL Arrows Container
          const aplArrowsElmt = document.createElement("div");
          aplArrowsElmt.className = "aplArrows";
          signCont.appendChild(aplArrowsElmt);
          if (arrowMode !== "apl") {
            aplArrowsElmt.style.display = "none";
            aplArrowsElmt.style.visibility = "hidden";
          }
          
          const sideLeftArrowElmt = document.createElement("img");
          sideLeftArrowElmt.className = "sideLeftArrow";
          sideLeftArrowElmt.src = ArrowElement.prototype.arrows.TYPE_A.src;
          sideLeftArrowElmt.dataset.panelIndex = String(index);
          sideLeftArrowElmt.addEventListener("click", (event) => {
              event.preventDefault();
              event.stopPropagation();

              const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);

              selectRenderedPanelArea({
                  panelIndex: Number.isNaN(clickedPanelIndex) ? index : clickedPanelIndex,
                  subPanelIndex: 0,
                  menu: "guideArrows",
                  guideMode: "standard",
              });
          });
          signElmt.appendChild(sideLeftArrowElmt);
          
          // subpanels
          
          // Calculate APL arrow groups before the loop
          const aplArrows =
            arrowMode === "apl" ? panel.sign.aplArrows || [] : [];
          const separateAPLExitOnlyLabels = panel.sign.aplExitOnlyMergeAdjacent !== true;
          
          const aplSubpanelGroups = getAPLSubpanelGroupsForSign(panel.sign);
          const aplVisualArrowOrder = [];

          aplSubpanelGroups.forEach((group, groupIndex) => {
            aplArrows.forEach((arrow, index) => {
              if (
                arrow.placement !== "divider" &&
                group.indices.includes(arrow.subPanelIndex)
              ) {
                aplVisualArrowOrder.push(index);
              }
            });

            if (groupIndex < aplSubpanelGroups.length - 1) {
              aplArrows.forEach((arrow, index) => {
                if (
                  arrow.placement === "divider" &&
                  arrow.dividerAfterSubPanelIndex === group.end
                ) {
                  aplVisualArrowOrder.push(index);
                }
              });
            }
          });

          const shouldRenderAPLSpacingAfter = (arrowIndex) => {
              const visualIndex = aplVisualArrowOrder.indexOf(arrowIndex);
              return visualIndex >= 0 && visualIndex < aplVisualArrowOrder.length - 1;
          };
          
          const arrowGroups = Array.from(
             { length: panel.sign.subPanels.length },
             () => []
             );
          
          const APL_EDGE_PADDING_REM = 1;
          const APL_EXIT_ONLY_LABEL_WIDTH_REM = 3.25;
          const APL_EXIT_ONLY_STRAIGHT_GAP_REM = 1.15;
          const APL_EXIT_ONLY_TURN_GAP_REM = 0.72;
          const APL_EXIT_ONLY_TURN_STEM_OFFSET_REM = 1.1;

          const getSafeAPLSpacingRem = (value) => {
            const parsed = parseFloat(value);
            return Number.isFinite(parsed) && parsed >= 0
              ? parsed
              : DEFAULT_APL_ARROW_SPACING_REM;
          };

          const getSafeAPLSizeRem = (arrow) => {
            const parsed = parseFloat(arrow?.arrowSizeRem);
            if (Number.isFinite(parsed) && parsed > 0) {
              return parsed;
            }

            return getDefaultAPLArrowSizeRem(arrow?.type);
          };

          const isAPLTurnArrowWithOffset = (arrow) => {
            const type = String(arrow?.type || "");
            return (
              type === "APL_TURN" ||
              type === "APL_UP_TURN" ||
              type === "APL_TURN_CFX" ||
              type === "APL_UP_TURN_CFX"
            );
          };

          const getAPLExitOnlyGapRem = (arrow) =>
            isAPLTurnArrowWithOffset(arrow)
              ? APL_EXIT_ONLY_TURN_GAP_REM
              : APL_EXIT_ONLY_STRAIGHT_GAP_REM;

          const getAPLExitOnlyStemOffsetRem = (arrow) => {
            if (!isAPLTurnArrowWithOffset(arrow)) {
              return 0;
            }

            const sizeBasedOffset = getSafeAPLSizeRem(arrow) * 0.32;
            const offset = Math.max(
              0.9,
              Math.min(1.2, sizeBasedOffset || APL_EXIT_ONLY_TURN_STEM_OFFSET_REM)
            );

            return arrow?.flip ? offset : -offset;
          };

          const applyAPLExitOnlyLabelPlacementStyles = (slot, arrow) => {
            if (!slot || !arrow) {
              return;
            }

            slot.style.setProperty(
              "--aplExitOnlyGap",
              `${getAPLExitOnlyGapRem(arrow)}rem`
            );
            slot.style.setProperty(
              "--aplExitOnlyStemOffset",
              `${getAPLExitOnlyStemOffsetRem(arrow)}rem`
            );
          };

          const aplExitText = (arrow) => arrow?.aplExitText || {};
          const makeAPLExitLabel = (arrow, text, className) => {
            const label = document.createElement("span");
            label.className = `aplExitOnlyLabel ${className}`;
            label.textContent = text;
            label.style.whiteSpace = "pre";
            const settings = aplExitText(arrow);
            if (settings.font) {
              const font = typeof resolveTextFontFamilyForRender === "function"
                ? resolveTextFontFamilyForRender(settings.font, {}, panel)
                : settings.font;
              label.style.fontFamily = `"${String(font).replace(/["\\]/g, "")}"`;
            }
            const size = Number(settings.size);
            label.style.fontSize = `${1.28 * Math.max(50, Math.min(150,
              settings.size != null && Number.isFinite(size) ? size : 70)) / 70}rem`;
            const spacing = Number(settings.spacing);
            if (settings.spacing != null && Number.isFinite(spacing)) {
              label.style.letterSpacing = `${Math.max(-0.15, Math.min(0.5, spacing))}em`;
            }
            return label;
          };
          const aplExitWord = (arrow, side) =>
            String(aplExitText(arrow)[side] ?? (side === "left" ? "EXIT" : "ONLY"))
              .replace(/\\n|\r?\n/g, " ");
          const aplExitCombined = (arrow) => {
            const left = aplExitWord(arrow, "left");
            const right = aplExitWord(arrow, "right");
            return left + (left && right ? " " : "") + right;
          };
          const aplExitMeasureContext = document.createElement("canvas").getContext("2d");
          const getAPLExitLabelWidthRem = (arrow, text = aplExitCombined(arrow)) => {
            const settings = aplExitText(arrow);
            const fontSizeRem = 1.28 * Math.max(50, Math.min(150, Number(settings.size) || 70)) / 70;
            const rootPixels = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
            const font = typeof resolveTextFontFamilyForRender === "function"
              ? resolveTextFontFamilyForRender(settings.font || "Series E", {}, panel)
              : (settings.font || "Series E");
            aplExitMeasureContext.font = `500 ${fontSizeRem * rootPixels}px "${String(font).replace(/["\\]/g, "")}"`;
            const letterSpacing = Number(settings.spacing) || 0;
            const textRem = aplExitMeasureContext.measureText(text).width / rootPixels +
              Math.max(0, text.length - 1) * fontSizeRem * letterSpacing;
            return Math.max(4, textRem + 0.84);
          };
          
          const getAPLArrowZoneHeightRem = () => {
            const maxArrowHeightRem = aplArrows.reduce((maxHeight, arrow) => {
              return Math.max(maxHeight, getSafeAPLSizeRem(arrow));
            }, 0);

            return maxArrowHeightRem > 0
              ? maxArrowHeightRem + APL_ARROW_ZONE_EXTRA_REM
              : 5.95;
          };

          const aplArrowZoneHeightRem = getAPLArrowZoneHeightRem();
          const aplUnifiedDividerStopOffsetRem = Math.max(
            0,
            aplArrowZoneHeightRem -
              APL_ARROW_ZONE_EXTRA_REM +
              APL_DIVIDER_LINE_GAP_REM
          );

          if (arrowMode === "apl" && aplArrows.length > 0) {
            [signElmt, signHolderElmt].forEach((targetElmt) => {
              targetElmt.style.setProperty(
                "--aplArrowZoneHeight",
                `${aplArrowZoneHeightRem}rem`
              );
              targetElmt.style.setProperty(
                "--aplUnifiedDividerStopOffset",
                `${aplUnifiedDividerStopOffsetRem}rem`
              );
            });
          }

        const getAPLExitOnlyExtentsRem = (arrow, subPanelIndex) => {
          if (!isExitOnlyValue(arrow?.exitOnly)) {
            return { left: 0, right: 0 };
          }

          const gap = getAPLExitOnlyGapRem(arrow);
          const stemOffset = getAPLExitOnlyStemOffsetRem(arrow);
          const group = getAPLArrowGroup(subPanelIndex);
          const position = group.findIndex((item) => item.arrow === arrow);
          const sharedInsideSubpanel = position >= 0 && (
            isExitOnlyValue(group[position - 1]?.arrow?.exitOnly) ||
            isExitOnlyValue(group[position + 1]?.arrow?.exitOnly)
          );
          const sharedAcrossBoundary = position >= 0 &&
            isBoundarySharedExitOnlyArrow(subPanelIndex, position);
          if (!separateAPLExitOnlyLabels && (sharedInsideSubpanel || sharedAcrossBoundary)) {
            return { left: 0, right: 0 };
          }

          return {
            left: separateAPLExitOnlyLabels
              ? getAPLExitLabelWidthRem(arrow, aplExitWord(arrow, "left")) + gap - stemOffset
              : 0,
            right: getAPLExitLabelWidthRem(
              arrow, separateAPLExitOnlyLabels ? aplExitWord(arrow, "right") : aplExitCombined(arrow)
            ) + gap + stemOffset,
          };
        };

          const getAPLArrowHalfWidthRem = (arrow) => {
            const size = getSafeAPLSizeRem(arrow);

            switch (arrow?.type) {
              case "APL_UP":
                return Math.max(0.65, size * 0.16);

              case "APL_UP_CFX":
                return Math.max(0.8, size * 0.207);

              case "APL_TURN":
                return Math.max(1.1, size * 0.31);

              case "APL_TURN_CFX":
                return Math.max(1.1, size * 0.5);

              case "APL_UP_TURN":
                return Math.max(1.25, size * 0.34);

              case "APL_UP_TURN_CFX":
                return Math.max(1.25, size * 0.425);

              case "APL_DUAL_TURN":
                return Math.max(1.45, size * 0.38);

              default:
                return Math.max(0.9, size * 0.25);
            }
          };

          const getAPLVisualExtentsRem = (arrow, subPanelIndex) => {
            const arrowHalfWidth = getAPLArrowHalfWidthRem(arrow);
            const labelExtents = getAPLExitOnlyExtentsRem(arrow, subPanelIndex);

            return {
              left: Math.max(arrowHalfWidth, labelExtents.left) + APL_EDGE_PADDING_REM,
              right: Math.max(arrowHalfWidth, labelExtents.right) + APL_EDGE_PADDING_REM,
            };
          };

          const getAPLLeftReserveRem = (arrow, subPanelIndex) => {
            if (!arrow) {
              return 0;
            }

            const visual = getAPLVisualExtentsRem(arrow, subPanelIndex);

            if (subPanelIndex === 0) {
              return visual.left;
            }

            return Math.max(getSafeAPLSpacingRem(arrow.spacingBeforeRem), visual.left);
          };

          const getAPLRightReserveRem = (arrow, subPanelIndex) => {
            if (!arrow) {
              return 0;
            }

            const visual = getAPLVisualExtentsRem(arrow, subPanelIndex);

            if (subPanelIndex >= panel.sign.subPanels.length - 1) {
              return visual.right;
            }

            return Math.max(getSafeAPLSpacingRem(arrow.spacingAfterRem), visual.right);
          };

          const getAPLSubpanelMinWidthRem = (arrowGroup = [], subPanelIndex = 0) => {
            if (!Array.isArray(arrowGroup) || arrowGroup.length === 0) {
              return 0;
            }

            const firstArrow = arrowGroup[0]?.arrow;
            const lastArrow = arrowGroup[arrowGroup.length - 1]?.arrow;

            let widthRem = getAPLLeftReserveRem(firstArrow, subPanelIndex);

            for (let i = 1; i < arrowGroup.length; i++) {
              const previousArrow = arrowGroup[i - 1]?.arrow;
              widthRem += getSafeAPLSpacingRem(previousArrow?.spacingAfterRem);
            }

            widthRem += getAPLRightReserveRem(lastArrow, subPanelIndex);

            return widthRem;
          };

          for (let ai = 0; ai < aplArrows.length; ai++) {
            const arrow = aplArrows[ai];

            if (!arrow || arrow.placement === "divider") {
              continue;
            }

            const targetSubPanelIndex = clamp(
              typeof arrow.subPanelIndex === "number" ? arrow.subPanelIndex : 0,
              0,
              Math.max(0, panel.sign.subPanels.length - 1)
            );

            if (targetSubPanelIndex >= 0 && targetSubPanelIndex < arrowGroups.length) {
              arrowGroups[targetSubPanelIndex].push({ arrow, index: ai });
            }
          }

          const getAPLArrowGroup = (subPanelIndex) => {
            return arrowGroups.length > 0 &&
              subPanelIndex >= 0 &&
              subPanelIndex < arrowGroups.length
              ? arrowGroups[subPanelIndex]
              : [];
          };

          const isExitOnlyValue = (value) =>
            value === true ||
            value === "true" ||
            value === "on" ||
            value === 1 ||
            value === "1";

          const isAPLExitOnlyArrowAt = (subPanelIndex, arrowIndex) => {
            const group = getAPLArrowGroup(subPanelIndex);
            return isExitOnlyValue(group[arrowIndex]?.arrow?.exitOnly);
          };

          const getAPLBoundaryArrowKey = (subPanelIndex, arrowIndex) =>
            `${subPanelIndex}:${arrowIndex}`;

          const getAPLBoundaryDividerKey = (dividerSubPanelIndex) =>
            `divider:${dividerSubPanelIndex}`;

          const sharedExitOnlyBoundaryDividers = new Set();
          const sharedExitOnlyBoundaryArrowKeys = new Set();
          const sharedExitOnlyBoundaryDividerArrowKeys = new Set();

          if (arrowMode === "apl" && !separateAPLExitOnlyLabels) {
            for (
              let dividerSubPanelIndex = 1;
              dividerSubPanelIndex < panel.sign.subPanels.length;
              dividerSubPanelIndex++
            ) {
              const leftSubPanelIndex = dividerSubPanelIndex - 1;
              const rightSubPanelIndex = dividerSubPanelIndex;

              if (!isSubpanelDividerVisibleForSign(panel.sign, leftSubPanelIndex)) {
                continue;
              }

              const leftGroup = getAPLArrowGroup(leftSubPanelIndex);
              const rightGroup = getAPLArrowGroup(rightSubPanelIndex);

              const leftArrowIndex = leftGroup.length - 1;
              const rightArrowIndex = 0;

              const dividerArrow = (panel.sign.aplArrows || []).find(
                (arrow) =>
                  arrow.placement === "divider" &&
                  arrow.dividerAfterSubPanelIndex === leftSubPanelIndex
              );

              const leftExitOnly =
                leftArrowIndex >= 0 &&
                isAPLExitOnlyArrowAt(leftSubPanelIndex, leftArrowIndex);

              const rightExitOnly =
                rightGroup.length > 0 &&
                isAPLExitOnlyArrowAt(rightSubPanelIndex, rightArrowIndex);

              const dividerExitOnly = isExitOnlyValue(dividerArrow?.exitOnly);

              const shouldShareAcrossBoundary =
                (leftExitOnly && rightExitOnly) ||
                (leftExitOnly && dividerExitOnly) ||
                (dividerExitOnly && rightExitOnly);

              if (shouldShareAcrossBoundary) {
                sharedExitOnlyBoundaryDividers.add(dividerSubPanelIndex);

                if (leftExitOnly) {
                  sharedExitOnlyBoundaryArrowKeys.add(
                    getAPLBoundaryArrowKey(leftSubPanelIndex, leftArrowIndex)
                  );
                }

                if (rightExitOnly) {
                  sharedExitOnlyBoundaryArrowKeys.add(
                    getAPLBoundaryArrowKey(rightSubPanelIndex, rightArrowIndex)
                  );
                }

                if (dividerExitOnly) {
                  sharedExitOnlyBoundaryDividerArrowKeys.add(
                    getAPLBoundaryDividerKey(dividerSubPanelIndex)
                  );
                }
              }
            }
          }

          const isBoundarySharedExitOnlyArrow = (subPanelIndex, arrowIndex) =>
            sharedExitOnlyBoundaryArrowKeys.has(
              getAPLBoundaryArrowKey(subPanelIndex, arrowIndex)
            );

          const isBoundarySharedExitOnlyDividerArrow = (dividerSubPanelIndex) =>
            sharedExitOnlyBoundaryDividerArrowKeys.has(
              getAPLBoundaryDividerKey(dividerSubPanelIndex)
            );
        const getSharedExitOnlyBoundaryCenterOffsetRem = (dividerSubPanelIndex) => {
          const leftSubPanelIndex = dividerSubPanelIndex - 1;
          const rightSubPanelIndex = dividerSubPanelIndex;

          const leftGroup = getAPLArrowGroup(leftSubPanelIndex);
          const rightGroup = getAPLArrowGroup(rightSubPanelIndex);

          const leftArrow = leftGroup[leftGroup.length - 1]?.arrow;
          const rightArrow = rightGroup[0]?.arrow;

          const dividerArrow = (panel.sign.aplArrows || []).find(
            (arrow) =>
              arrow.placement === "divider" &&
              arrow.dividerAfterSubPanelIndex === leftSubPanelIndex
          );

          const leftExitOnly = isExitOnlyValue(leftArrow?.exitOnly);
          const rightExitOnly = isExitOnlyValue(rightArrow?.exitOnly);
          const dividerExitOnly = isExitOnlyValue(dividerArrow?.exitOnly);

          /*
            Positive = move right from the divider.
            Negative = move left from the divider.
            This places the plaque between the two arrows instead of directly on the divider.
          */
          if (dividerExitOnly && rightExitOnly) {
            return getAPLLeftReserveRem(rightArrow, rightSubPanelIndex) / 2;
          }

          if (leftExitOnly && dividerExitOnly) {
            return -getAPLRightReserveRem(leftArrow, leftSubPanelIndex) / 2;
          }

          if (leftExitOnly && rightExitOnly) {
            return (
              getAPLLeftReserveRem(rightArrow, rightSubPanelIndex) -
              getAPLRightReserveRem(leftArrow, leftSubPanelIndex)
            ) / 2;
          }

          return 0;
        };
        
          for (
               let subPanelIndex = 0;
               subPanelIndex < (warningDiamond ? Math.min(1, sign.subPanels.length) : sign.subPanels.length);
               subPanelIndex++
               ) {
                   const subPanel = panel.sign.subPanels[subPanelIndex];
                   let locked = false;
                   
                   if (subPanelIndex > 0) {
                       const dividerIsVisible = isSubpanelDividerVisibleForSign(panel.sign, subPanelIndex - 1);
                       const subPanel = panel.sign.subPanels[subPanelIndex];
                       const subDivider = document.createElement("div");
                       subDivider.className = "subDivider" + (dividerIsVisible ? "" : " hiddenDividerWithAplArrow");
                       subDivider.id = "subDivider" + subPanelIndex.toString();
                       window.SignMakerDividerCorners?.mark(
                         subDivider,
                         window.SignMakerDividerCorners.settings(panel.sign, "subDividerRoundCorner")
                       );
                       
                       const dividerArrow =
                       arrowMode === "apl"
                       ? (panel.sign.aplArrows || []).find(
                                                           (arrow) =>
                                                           arrow.placement === "divider" &&
                                                           arrow.dividerAfterSubPanelIndex === subPanelIndex - 1
                                                           )
                       : null;
                       
                       if (dividerArrow) {
                           const arrowDef = ArrowElement.prototype.arrows[dividerArrow.type];
                           if (arrowDef) {
                               const divArrowSlot = document.createElement("div");
                               divArrowSlot.className = "aplArrowSlot aplDividerArrowSlot";
                               divArrowSlot.dataset.arrowType = dividerArrow.type;
                               
                               if (dividerArrow.flip) {
                                   divArrowSlot.dataset.flipped = "true";
                               }
                               
                               const dividerArrowSizeRem = getSafeAPLSizeRem(dividerArrow);
                               const dividerStopOffsetRem =
                                 dividerArrowSizeRem +
                                 APL_DIVIDER_ARROW_BOTTOM_OFFSET_REM +
                                 APL_DIVIDER_LINE_GAP_REM;

                               subDivider.style.setProperty(
                                 "--aplDividerStopOffset",
                                 `${dividerStopOffsetRem}rem`
                               );

                               subDivider.style.setProperty(
                                 "--aplDividerArrowBottomOffset",
                                 `${APL_DIVIDER_ARROW_BOTTOM_OFFSET_REM}rem`
                               );

                               divArrowSlot.style.setProperty(
                                 "--aplArrowSlotHeight",
                                 `${dividerArrowSizeRem}rem`
                               );
                               
                               const divArrowImg = document.createElement("img");
                               divArrowImg.className = "aplArrow aplDividerArrow";
                               divArrowImg.dataset.type = dividerArrow.type;
                               divArrowImg.src = arrowDef.src;
                               divArrowImg.alt = arrowDef.label;
                               
                               divArrowImg.style.height = `${dividerArrowSizeRem}rem`;
                               
                               divArrowSlot.appendChild(divArrowImg);
                               
                               if (isExitOnlyValue(dividerArrow.exitOnly)) {
                                   divArrowSlot.classList.add("aplExitOnlyContainer");
                                   applyAPLExitOnlyLabelPlacementStyles(divArrowSlot, dividerArrow);
                                   if (separateAPLExitOnlyLabels) {
                                     divArrowSlot.appendChild(makeAPLExitLabel(
                                       dividerArrow, aplExitWord(dividerArrow, "left"), "aplExitOnlyExit aplExitOnlyFlexibleLabel"
                                     ));
                                     divArrowSlot.appendChild(makeAPLExitLabel(
                                       dividerArrow, aplExitWord(dividerArrow, "right"), "aplExitOnlyOnly aplExitOnlyFlexibleLabel"
                                     ));
                                   } else if (isBoundarySharedExitOnlyDividerArrow(subPanelIndex)) {
                                     divArrowSlot.classList.add("aplExitOnlySharedRunMember");
                                   } else {
                                     divArrowSlot.appendChild(makeAPLExitLabel(
                                       dividerArrow, aplExitCombined(dividerArrow), "aplExitOnlyIndividualLabel"
                                     ));
                                   }
                               }
                               
                               subDivider.appendChild(divArrowSlot);
                               subDivider.classList.add("hasArrow");
                               
                           }
                       }
                     if (sharedExitOnlyBoundaryDividers.has(subPanelIndex)) {
                       subDivider.classList.add("hasSharedExitOnlyBoundary");
                       const boundaryArrow = (panel.sign.aplArrows || []).find(
                         (item) => item.placement === "divider" &&
                           item.dividerAfterSubPanelIndex === subPanelIndex - 1 &&
                           isExitOnlyValue(item.exitOnly)
                       ) || getAPLArrowGroup(subPanelIndex - 1).at(-1)?.arrow ||
                         getAPLArrowGroup(subPanelIndex)[0]?.arrow;
                       const sharedBoundaryLabel = makeAPLExitLabel(
                         boundaryArrow, aplExitCombined(boundaryArrow),
                         "aplExitOnlySharedLabel aplExitOnlyBoundarySharedLabel aplExitOnlyFlexibleLabel"
                       );
                       sharedBoundaryLabel.style.setProperty(
                         "--aplExitOnlyBoundaryCenterOffset",
                         `${getSharedExitOnlyBoundaryCenterOffsetRem(subPanelIndex)}rem`
                       );
                       subDivider.appendChild(sharedBoundaryLabel);
                     }

                       
                       const dividerHeight = (subPanel && subPanel.height) || "";
                       if (
                           
                           subPanel &&
                           subPanel.customDividerHeight &&
                           typeof dividerHeight === "string" &&
                           dividerHeight.trim().length
                           ) {
                               subDivider.style.height = dividerHeight;
                           } else {
                               subDivider.style.removeProperty("height");
                           }
                       subDivider.style.alignSelf = "stretch";
                       signHolderElmt.appendChild(subDivider);
                   }
                   
                   const new_subPanel = document.createElement("div");
                   new_subPanel.className = "subPanelDisplay";
                   if (subPanel.verticalAlign) new_subPanel.dataset.valign = subPanel.verticalAlign;
                   new_subPanel.id = "S_subPanel" + subPanelIndex.toString();
                   new_subPanel.dataset.panelIndex = String(index);
                   new_subPanel.dataset.subpanelIndex = String(subPanelIndex);
                   new_subPanel.dataset.layoutId = subPanel.layoutId;
                   const bottomBlocks = subPanel.blockElements?.rows?.at(-1);
                   const textOnlyBottomRow = arrowMode === "apl" &&
                       panel.sign.aplArrows?.length > 0 &&
                       Array.isArray(bottomBlocks) && bottomBlocks.length > 0 &&
                       bottomBlocks.every((block) => block instanceof TextElement &&
                           !(block instanceof ElectronicSignElement) &&
                           String(block.textContent ?? "").trim().length > 0);
                   new_subPanel.classList.toggle("aplTextOnlyBottomRow", textOnlyBottomRow);
                   
                   markSelectedRenderedSubpanel(new_subPanel, subPanelIndex);
                   new_subPanel.addEventListener("click", (event) => {
                       if (event.target.closest("[data-sign-row][data-sign-block]")) {
                         return;
                       }

                       event.stopPropagation();
                       
                       const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);
                       const clickedSubPanelIndex = Number(event.currentTarget.dataset.subpanelIndex);
                       const guideArrowMenuOpen = isGuideArrowMenuOpen();
                       
                       selectRenderedPanelArea({
                           panelIndex: Number.isNaN(clickedPanelIndex) ? 0 : clickedPanelIndex,
                           subPanelIndex: Number.isNaN(clickedSubPanelIndex) ? 0 : clickedSubPanelIndex,
                           rowIndex: 0,
                           blockIndex: 0,
                           menu: guideArrowMenuOpen ? "none" : "subpanel",
                           flashTarget: event.currentTarget,
                       });
                   });
                   signHolderElmt.appendChild(new_subPanel);
                   
                   const signContentContainerElmt = document.createElement("div");
                   signContentContainerElmt.className = `signContentContainer shieldPosition${panel.sign.shieldPosition}`;
                   signContentContainerElmt.id =
                   "signContentContainer" + subPanelIndex.toString();
                   new_subPanel.appendChild(signContentContainerElmt);
                   
                   const shieldsContainerElmt = document.createElement("div");
                   shieldsContainerElmt.className = `shieldsContainer ${panel.sign.shieldBacks ? "shieldBacks" : ""
          }`;
                   shieldsContainerElmt.id = "shieldsContainer" + subPanelIndex.toString();
                   signContentContainerElmt.appendChild(shieldsContainerElmt);
                   
                   /*
                    const controlTextElmt = document.createElement("p");
                    controlTextElmt.className = "controlText";
                    controlTextElmt.id = "controlText" + subPanelIndex.toString();
                    signContentContainerElmt.appendChild(controlTextElmt);
                    
                    
                    const actionMessageElmt = document.createElement("div");
                    actionMessageElmt.className = `actionMessage`;
                    actionMessageElmt.id = "actionMessage" + subPanelIndex.toString();
                    signContentContainerElmt.appendChild(actionMessageElmt);
                    */
                   
                   const blockElement = subPanel.blockElements.createElement(
                                                                             panel,
                                                                             subPanel,
                                                                             mainPaddingEdges
                                                                             );
                   blockElement.dataset.panelIndex = String(index);
                   blockElement.dataset.subpanel = String(subPanelIndex);
                   bindRenderedBlockSelection(blockElement, subPanelIndex);
                   signContentContainerElmt.appendChild(blockElement);
                   
                   // Shields
                   createShield(subPanel.shields, shieldsContainerElmt);
                   if (blockElement.classList.contains("hasEdgeRows")) {
                     signContentContainerElmt.classList.add("hasAnchoredRows");
                     if (subPanel.shields.length) {
                       shieldsContainerElmt.style.order = "2";
                       blockElement.insertBefore(shieldsContainerElmt, blockElement.firstChild);
                     }
                   }
                   
                   // sign
                   applyContentPadding(signContentContainerElmt, mainPaddingEdges);
                   
                   // APL Arrows for this subpanel - always create container if APL arrows exist on sign
                   if (arrowMode === "apl" && panel.sign.aplArrows && panel.sign.aplArrows.length > 0) {
                       const subPanelArrowContainer = document.createElement("div");
                       subPanelArrowContainer.className = "aplArrows subpanelAplArrows";
                       const arrowGroupForWidth =
                       arrowGroups.length > 0 && subPanelIndex < arrowGroups.length
                       ? arrowGroups[subPanelIndex]
                       : [];
                       
                       const aplSubpanelMinWidthRem = getAPLSubpanelMinWidthRem(
                                                                                arrowGroupForWidth,
                                                                                subPanelIndex
                                                                                );
                       
                       if (aplSubpanelMinWidthRem > 0) {
                           new_subPanel.style.setProperty(
                                                          "--aplSubpanelMinWidth",
                                                          `${aplSubpanelMinWidthRem}rem`
                                                          );
                           new_subPanel.classList.add("hasAplWidthReserve");
                       }
                       const subPanelHasExitOnlyArrow =
                       arrowGroups.length > 0 &&
                       subPanelIndex < arrowGroups.length &&
                       arrowGroups[subPanelIndex].some((arrowData) => arrowData.arrow?.exitOnly);
                       
                       if (subPanelHasExitOnlyArrow) {
                           subPanelArrowContainer.classList.add("hasAplExitOnly");
                           new_subPanel.classList.add("hasAplExitOnlySubpanel");
                           
                           if (subPanelIndex === 0) {
                               new_subPanel.classList.add("hasAplExitOnlyLeftEdge");
                           }
                           
                           if (subPanelIndex === panel.sign.subPanels.length - 1) {
                               new_subPanel.classList.add("hasAplExitOnlyRightEdge");
                           }
                       }
                       subPanelArrowContainer.style.display = "flex";
                       subPanelArrowContainer.dataset.panelIndex = String(index);
                       subPanelArrowContainer.dataset.subpanelIndex = String(subPanelIndex);
                       
                       subPanelArrowContainer.addEventListener("click", (event) => {
                           event.stopPropagation();
                           
                           const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);
                           const clickedSubPanelIndex = Number(event.currentTarget.dataset.subpanelIndex);
                           
                           selectRenderedPanelArea({
                               panelIndex: clickedPanelIndex,
                               subPanelIndex: Number.isNaN(clickedSubPanelIndex) ? 0 : clickedSubPanelIndex,
                               menu: "guideArrows",
                               guideMode: "apl",
                           });
                       });
                       
                       subPanelArrowContainer.style.gap = "0";
                       
                       // Only add arrows if this subpanel has an arrow group
                       // Only add arrows if this subpanel has an arrow group
                     if (arrowGroupForWidth.length > 0) {
                         const arrowGroup = arrowGroupForWidth;

                       const isExitOnlyAPLArrow = (group, arrowIndex) =>
                         isExitOnlyValue(group[arrowIndex]?.arrow?.exitOnly);

                         const isInSharedExitOnlyRun = (group, arrowIndex) =>
                           isExitOnlyAPLArrow(group, arrowIndex) &&
                           (
                             isExitOnlyAPLArrow(group, arrowIndex - 1) ||
                             isExitOnlyAPLArrow(group, arrowIndex + 1)
                           );

                         const isFirstSharedExitOnlyArrow = (group, arrowIndex) =>
                           isExitOnlyAPLArrow(group, arrowIndex) &&
                           !isExitOnlyAPLArrow(group, arrowIndex - 1) &&
                           isExitOnlyAPLArrow(group, arrowIndex + 1);

                         const getSharedExitOnlyRunEndIndex = (group, startIndex) => {
                           let endIndex = startIndex;

                           while (isExitOnlyAPLArrow(group, endIndex + 1)) {
                             endIndex++;
                           }

                           return endIndex;
                         };

                         const getSharedExitOnlyCenterOffsetRem = (group, startIndex, endIndex) => {
                           let totalSpacingRem = 0;

                           for (let i = startIndex + 1; i <= endIndex; i++) {
                             totalSpacingRem += getSafeAPLSpacingRem(
                               group[i - 1]?.arrow?.spacingAfterRem
                             );
                           }

                           return totalSpacingRem / 2;
                         };
                         
                         for (let gi = 0; gi < arrowGroup.length; gi++) {
                               const arrowData = arrowGroup[gi];
                               const arrow = arrowData.arrow;
                               
                               const arrowDef = ArrowElement.prototype.arrows[arrow.type];
                               if (!arrowDef) {
                                   continue;
                               }
                               
                               const arrowImg = document.createElement("img");
                               arrowImg.className = "aplArrow";
                               arrowImg.dataset.type = arrow.type;
                               arrowImg.src = arrowDef.src;
                               arrowImg.alt = arrowDef.label;
                               
                               const arrowSizeRem = Number(arrow.arrowSizeRem);
                               if (Number.isFinite(arrowSizeRem) && arrowSizeRem > 0) {
                                   arrowImg.style.height = `${arrowSizeRem}rem`;
                               }
                               
                               if (arrow.groupedWithDivider) {
                                   arrowImg.style.visibility = "hidden";
                               }
                               
                               const arrowSlot = document.createElement("div");
                               arrowSlot.className = "aplArrowSlot";
                               arrowSlot.dataset.arrowType = arrow.type;
                               
                               if (arrow.flip) {
                                   arrowSlot.dataset.flipped = "true";
                               }
                               
                               const arrowSizeForSlot = Number(arrow.arrowSizeRem);
                               if (Number.isFinite(arrowSizeForSlot) && arrowSizeForSlot > 0) {
                                   arrowSlot.style.setProperty("--aplArrowSlotHeight", `${arrowSizeForSlot}rem`);
                               }
                               
                               arrowImg.style.margin = "0";
                               arrowImg.style.transform = "";
                               arrowSlot.appendChild(arrowImg);
                               
                           if (isExitOnlyValue(arrow.exitOnly)) {
                               arrowSlot.classList.add("aplExitOnlyContainer");
                               applyAPLExitOnlyLabelPlacementStyles(arrowSlot, arrow);
                               if (separateAPLExitOnlyLabels) {
                                 arrowSlot.appendChild(makeAPLExitLabel(
                                   arrow, aplExitWord(arrow, "left"), "aplExitOnlyExit aplExitOnlyFlexibleLabel"
                                 ));
                                 arrowSlot.appendChild(makeAPLExitLabel(
                                   arrow, aplExitWord(arrow, "right"), "aplExitOnlyOnly aplExitOnlyFlexibleLabel"
                                 ));
                               } else {
                                 const boundaryShared = isBoundarySharedExitOnlyArrow(subPanelIndex, gi);
                                 const sharedRun = isInSharedExitOnlyRun(arrowGroup, gi);
                                 if (boundaryShared || sharedRun) {
                                   arrowSlot.classList.add("aplExitOnlySharedRunMember");
                                 }
                                 if (isFirstSharedExitOnlyArrow(arrowGroup, gi) && !boundaryShared) {
                                   const runEndIndex = getSharedExitOnlyRunEndIndex(arrowGroup, gi);
                                   const sharedSpan = makeAPLExitLabel(
                                     arrow, aplExitCombined(arrow),
                                     "aplExitOnlySharedLabel aplExitOnlyFlexibleLabel"
                                   );
                                   sharedSpan.style.setProperty(
                                     "--aplExitOnlySharedCenterOffset",
                                     `${getSharedExitOnlyCenterOffsetRem(arrowGroup, gi, runEndIndex)}rem`
                                   );
                                   arrowSlot.classList.add("aplExitOnlySharedLead");
                                   arrowSlot.appendChild(sharedSpan);
                                 } else if (!boundaryShared && !sharedRun) {
                                   arrowSlot.appendChild(makeAPLExitLabel(
                                     arrow, aplExitCombined(arrow), "aplExitOnlyIndividualLabel"
                                   ));
                                 }
                               }
                           }
                               
                               subPanelArrowContainer.appendChild(arrowSlot);
                               
                               const isFirstArrowInSubpanel = gi === 0;
                               const isLastArrowInSubpanel = gi === arrowGroup.length - 1;
                               const previousArrow = gi > 0 ? arrowGroup[gi - 1]?.arrow : null;

                               arrowSlot.style.marginLeft = isFirstArrowInSubpanel
                                 ? `${getAPLLeftReserveRem(arrow, subPanelIndex)}rem`
                                 : `${getSafeAPLSpacingRem(previousArrow?.spacingAfterRem)}rem`;

                               arrowSlot.style.marginRight = isLastArrowInSubpanel
                                 ? `${getAPLRightReserveRem(arrow, subPanelIndex)}rem`
                                 : "0";
                           }
                       }
                       
                       new_subPanel.appendChild(subPanelArrowContainer);
                       
                   }
                   
               }

        const relocateAplArrowsBelowGlobalBottom = () => {
          if (
            arrowMode !== "apl" ||
            !Array.isArray(panel.sign.aplArrows) ||
            panel.sign.aplArrows.length === 0 ||
            !signHolderElmt ||
            !g_bottom
          ) {
            return;
          }

          const subpanelArrowContainers = signHolderElmt.querySelectorAll(
            ":scope > .subPanelDisplay > .subpanelAplArrows"
          );

          if (!subpanelArrowContainers.length) {
            return;
          }

          const aplBottomRow = document.createElement("div");
          aplBottomRow.className = "signHolder aplBottomRow forceWidenedSubpanels";
          aplBottomRow.dataset.aplBottomRow = "true";
          aplBottomRow.style.setProperty(
            "--aplArrowZoneHeight",
            `${aplArrowZoneHeightRem}rem`
          );
          aplBottomRow.style.setProperty(
            "--aplUnifiedDividerStopOffset",
            `${aplUnifiedDividerStopOffsetRem}rem`
          );

          Array.from(signHolderElmt.children).forEach((child) => {
            if (child.classList.contains("subPanelDisplay")) {
              const arrowCell = document.createElement("div");
              arrowCell.className = "subPanelDisplay aplArrowSubPanelDisplay";
              arrowCell.dataset.panelIndex = child.dataset.panelIndex || String(index);
              arrowCell.dataset.subpanelIndex = child.dataset.subpanelIndex || "";

              [
                "hasAplWidthReserve",
                "hasAplExitOnlySubpanel",
                "hasAplExitOnlyLeftEdge",
                "hasAplExitOnlyRightEdge",
              ].forEach((className) => {
                if (child.classList.contains(className)) {
                  arrowCell.classList.add(className);
                }
              });

              const aplMinWidth = child.style.getPropertyValue("--aplSubpanelMinWidth");
              if (aplMinWidth) {
                arrowCell.style.setProperty("--aplSubpanelMinWidth", aplMinWidth);
              }

              const arrowContainer = child.querySelector(":scope > .subpanelAplArrows");
              if (arrowContainer) {
                arrowContainer.remove();
                arrowCell.appendChild(arrowContainer);
              }

              aplBottomRow.appendChild(arrowCell);
              return;
            }

            if (child.classList.contains("subDivider")) {
              const arrowDivider = child.cloneNode(true);
              arrowDivider.id = child.id ? `${child.id}AplArrowRow` : "";
              arrowDivider.classList.add("aplArrowRowDivider");
              arrowDivider.dataset.aplArrowRowDivider = "true";
              aplBottomRow.appendChild(arrowDivider);

              child.querySelectorAll(".aplArrowSlot, .aplExitOnlyLabel").forEach((element) => {
                element.remove();
              });
              child.classList.remove("hasArrow", "hasSharedExitOnlyBoundary");
              child.style.removeProperty("--aplDividerStopOffset");
              child.style.removeProperty("--aplDividerArrowBottomOffset");
              child.style.removeProperty("margin-bottom");
              child.style.backgroundColor = "";
            }
          });

          const syncAplDetachedColumnWidths = () => {
            if (!signElmt.isConnected) return;

            const contentCells = Array.from(
              signHolderElmt.querySelectorAll(
                ":scope > .subPanelDisplay:not(.aplArrowSubPanelDisplay)"
              )
            );
            const arrowCells = Array.from(
              aplBottomRow.querySelectorAll(":scope > .aplArrowSubPanelDisplay")
            );

            if (!contentCells.length || contentCells.length !== arrowCells.length) {
              return;
            }

            const readRemPx = () => {
              const rootFontSize = parseFloat(
                window.getComputedStyle(document.documentElement).fontSize
              );
              return Number.isFinite(rootFontSize) && rootFontSize > 0
                ? rootFontSize
                : 16;
            };

            const clearLinkedWidth = (cell) => {
              if (!cell) {
                return;
              }

              cell.style.removeProperty("--linkedSubpanelWidth");
              cell.style.removeProperty("width");
              cell.style.removeProperty("min-width");
              cell.style.removeProperty("max-width");
              cell.style.removeProperty("flex");
            };

            const getNaturalWidth = (element) => {
              return Math.max(element?.scrollWidth || 0, element?.offsetWidth || 0);
            };

            const remPx = readRemPx();

            /*
              Clear the previous linked widths before measuring. Otherwise a prior
              APL/guide-arrow reserve becomes the new "natural" width and later
              arrow changes cannot widen or shrink the owning subpanel correctly.
            */
            [...contentCells, ...arrowCells].forEach(clearLinkedWidth);
            window.SignMakerAplSpacing?.(contentCells, arrowCells, remPx);

            const desiredWidths = contentCells.map((contentCell, cellIndex) => {
              const arrowCell = arrowCells[cellIndex];
              const contentContainer = contentCell.querySelector(
                ":scope > .signContentContainer"
              );
              const arrowContainer = arrowCell.querySelector(
                ":scope > .subpanelAplArrows"
              );
              const aplReserveRem = parseFloat(
                contentCell.style.getPropertyValue("--aplSubpanelMinWidth") ||
                  arrowCell.style.getPropertyValue("--aplSubpanelMinWidth") ||
                  "0"
              );
              const aplReservePx = Number.isFinite(aplReserveRem)
                ? aplReserveRem * remPx
                : 0;

              return Math.ceil(
                Math.max(
                  getNaturalWidth(contentCell),
                  getNaturalWidth(contentContainer),
                  getNaturalWidth(arrowCell),
                  getNaturalWidth(arrowContainer),
                  aplReservePx,
                  1
                )
              );
            });

            /*
              Divider-mounted APL arrows are external to both adjacent subpanels.
              Give the neighboring columns enough minimum width for the visible
              half of that divider arrow so it can widen the lane instead of just
              floating on top of a too-narrow subpanel layout.
            */
            const arrowRowChildren = Array.from(aplBottomRow.children);
            arrowRowChildren.forEach((child, childIndex) => {
              if (!child.classList.contains("subDivider")) {
                return;
              }

              const dividerSlot = child.querySelector(
                ".aplDividerArrowSlot, .aplDividerArrow"
              );

              if (!dividerSlot) {
                return;
              }

              const dividerRect = child.getBoundingClientRect();
              const slotRect = dividerSlot.getBoundingClientRect();

              if (!dividerRect.width || !slotRect.width) {
                return;
              }

              const dividerCenter = dividerRect.left + dividerRect.width / 2;
              const scale = dividerRect.width / (child.offsetWidth || dividerRect.width);
              const leftNeeded = Math.max(0, dividerCenter - slotRect.left) / scale;
              const rightNeeded = Math.max(0, slotRect.right - dividerCenter) / scale;
              const leftCellIndex = arrowRowChildren
                .slice(0, childIndex)
                .filter((node) => node.classList.contains("aplArrowSubPanelDisplay"))
                .length - 1;
              const rightCellIndex = leftCellIndex + 1;

              if (leftCellIndex >= 0 && leftCellIndex < desiredWidths.length) {
                desiredWidths[leftCellIndex] = Math.ceil(
                  Math.max(desiredWidths[leftCellIndex], leftNeeded * 2)
                );
              }

              if (rightCellIndex >= 0 && rightCellIndex < desiredWidths.length) {
                desiredWidths[rightCellIndex] = Math.ceil(
                  Math.max(desiredWidths[rightCellIndex], rightNeeded * 2)
                );
              }
            });

            desiredWidths.forEach((resolvedWidth, cellIndex) => {
              const widthPx = `${resolvedWidth}px`;
              const contentCell = contentCells[cellIndex];
              const arrowCell = arrowCells[cellIndex];

              [contentCell, arrowCell].forEach((cell) => {
                if (!cell) {
                  return;
                }

                cell.style.setProperty("--linkedSubpanelWidth", widthPx);
                cell.style.flex = "0 0 auto";
                cell.style.width = widthPx;
                cell.style.minWidth = widthPx;
                cell.style.maxWidth = "none";
              });
            });
          };

          signHolderElmt.classList.add("aplContentHolder", "forceWidenedSubpanels");
          g_bottom.insertAdjacentElement("afterend", aplBottomRow);
          // Australian-style lanes: subpanel dividers run down between the
          // arrows to the border, and a full-width divider can sit above them.
          aplBottomRow.classList.toggle("aplExtendDividers", panel.sign.aplExtendSubpanelDividers === true);
          if (panel.sign.aplArrowDivider === true) {
            const arrowDivider = document.createElement("div");
            arrowDivider.className = "aplArrowDivider";
            // Bleed through the sign's side padding (CSS shorthand: 1-4 values).
            const padding = String(panel.sign.padding || "").trim().split(/\s+/).filter(Boolean);
            const right = padding[1] || padding[0] || "0rem";
            const left = padding[3] || right;
            arrowDivider.style.setProperty("--aplArrowDividerBleedLeft", left);
            arrowDivider.style.setProperty("--aplArrowDividerBleedRight", right);
            window.SignMakerDividerCorners?.mark(
              arrowDivider,
              window.SignMakerDividerCorners.settings(panel.sign, "subDividerRoundCorner")
            );
            aplBottomRow.insertAdjacentElement("beforebegin", arrowDivider);
          }
          syncAplDetachedColumnWidths();
          requestAnimationFrame(() => {
            syncAplDetachedColumnWidths();
            requestAnimationFrame(syncAplDetachedColumnWidths);
          });
          if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(syncAplDetachedColumnWidths).catch(() => {});
          }
        };

        // WebKit can revise the intrinsic width of ::first-letter after its
        // first paint. Use the same explicit glyph as export before measuring
        // live banners, while preserving any structured banner content.
        materializeExportBannerFirstLetters(panelElmt, { plainTextOnly: true });
        relocateAplArrowsBelowGlobalBottom();
        applyAplEdgeExitTabLayout();
               
          
        const sideRightArrowElmt = document.createElement("img");
        sideRightArrowElmt.className = "sideRightArrow";
        sideRightArrowElmt.src = ArrowElement.prototype.arrows.TYPE_A.src;
        sideRightArrowElmt.dataset.panelIndex = String(index);
        sideRightArrowElmt.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();

            const clickedPanelIndex = Number(event.currentTarget.dataset.panelIndex);

            selectRenderedPanelArea({
                panelIndex: Number.isNaN(clickedPanelIndex) ? index : clickedPanelIndex,
                subPanelIndex: 0,
                menu: "guideArrows",
                guideMode: "standard",
            });
        });
        signElmt.appendChild(sideRightArrowElmt);

        let watchingStandardGuideArrowWidth = false;
        const syncStandardGuideArrowSubpanelWidth = () => {
          const isStandardGuideArrow = !warningDiamond &&
            arrowMode !== "apl" &&
            guideArrow !== "None" &&
            guideArrow !== "Side Left" &&
            guideArrow !== "Side Right" &&
            !(["Exit Only", "Half Exit Only", "Split Exit Only"].includes(guideArrow) &&
              Number(panel.sign.exitOnlyEditorVersion) >= 1) &&
            !(guideArrow === "Standard Arrow" &&
              (Number(panel.sign.guideArrowLanes) === 0 ||
               ["Left", "Right"].includes(panel.sign.standardArrowPosition)));

          if (!isStandardGuideArrow || !arrowContElmt || !signHolderElmt) {
            return;
          }

          const apply = () => {
            if (!signElmt.isConnected) return;
            // Measure the unreserved columns and band together. Both may
            // have changed since the last pass as images or fonts loaded.
            signHolderElmt.classList.remove("hasStandardGuideArrowWidthReserve");
            const columns = Array.from(signHolderElmt.children).filter(child =>
              child.matches(".subPanelDisplay, .subDivider") && getComputedStyle(child).display !== "none");
            const holderStyle = getComputedStyle(signHolderElmt);
            const gapWidth = (parseFloat(holderStyle.columnGap) || 0) * Math.max(0, columns.length - 1);
            const intrinsicWidth = columns.reduce((width, child) => width + child.offsetWidth, gapWidth);
            const arrowWidth = Math.max(
              arrowContElmt.scrollWidth, arrowContElmt.offsetWidth,
              guideArrowsElmt.scrollWidth, guideArrowsElmt.clientWidth
            );
            if (columns.length && arrowWidth > intrinsicWidth + 1) {
              signHolderElmt.style.setProperty(
                "--standardGuideArrowMinWidth",
                `${Math.max(arrowWidth, signHolderElmt.clientWidth)}px`
              );
              signHolderElmt.classList.add("hasStandardGuideArrowWidthReserve");
            } else {
              signHolderElmt.style.removeProperty("--standardGuideArrowMinWidth");
            }

            const standardDividers = Array.from(
              signHolderElmt.querySelectorAll(":scope > .subDivider")
            );

            const standardGuideArrowImgs = Array.from(
              arrowContElmt.querySelectorAll("img.arrow, img.standardGuideArrowImage, img.exitOnlyArrow")
            ).filter((img) => {
              const rect = img.getBoundingClientRect();
              const styles = window.getComputedStyle(img);

              return (
                rect.width > 0 &&
                rect.height > 0 &&
                styles.display !== "none" &&
                styles.visibility !== "hidden"
              );
            });

            const arrowRects = standardGuideArrowImgs.map((img) => {
              const rect = img.getBoundingClientRect();

              return {
                left: rect.left,
                right: rect.right,
                center: rect.left + rect.width / 2,
                width: rect.width,
                height: rect.height,
              };
            });

            standardDividers.forEach((divider) => {
              divider.classList.remove("hasStandardGuideArrowBelow");
              divider.style.removeProperty("--standardGuideArrowDividerStopOffset");

              const dividerRect = divider.getBoundingClientRect();
              const dividerCenter = dividerRect.left + dividerRect.width / 2;

              const arrowDirectlyBelow = arrowRects.find((arrowRect) => {
                const horizontalPadding = Math.max(6, arrowRect.width * 0.18);

                return (
                  dividerCenter >= arrowRect.left - horizontalPadding &&
                  dividerCenter <= arrowRect.right + horizontalPadding
                );
              });

              if (!arrowDirectlyBelow) {
                return;
              }

              divider.classList.add("hasStandardGuideArrowBelow");
              divider.style.setProperty(
                "--standardGuideArrowDividerStopOffset",
                `${Math.max(7, Math.min(12, arrowDirectlyBelow.height * 0.18))}px`
              );
            });
          };

          apply();
          if (watchingStandardGuideArrowWidth) return;
          watchingStandardGuideArrowWidth = true;
          requestAnimationFrame(() => {
            apply();
            requestAnimationFrame(apply);
            signCont.querySelectorAll("img").forEach(img => {
              if (!img.complete) img.addEventListener("load", apply, { once: true });
            });
          });
          document.fonts?.ready.then(apply).catch(() => {});
        };
          
          // Guide arrows
          
          var path;
          
          const createArrowElmt = function (key, dir, name, extra) {
              if (dir == "MainArrows!ExitOnly") {
                  key = key.split("/")[1];
              } else {
                  key = key.split("/")[0];
              }

              key = String(key || "").trim();
              const inverted = /^E(?=[ABC]-)/i.test(key);
              const legacyArrow = window.resolveLegacyGuideArrow(key);
              if (legacyArrow) {
                      const downArrowElmt = document.createElement("img");
                      downArrowElmt.className = name || "exitOnlyArrow ";

                      if (extra) {
                          downArrowElmt.className += " " + extra;
                      }

                      if (inverted) {
                          downArrowElmt.style.filter = "invert(1)";
                      }

                      const shouldUseOntarioDownArrow =
                          panel.sign.useCanadianDownArrows && legacyArrow.code === "C-1";
                      downArrowElmt.src = shouldUseOntarioDownArrow
                          ? ArrowElement.prototype.arrows.DOWN_ON.src : legacyArrow.src;
                      downArrowElmt.dataset.legacyArrow = legacyArrow.code;
                      downArrowElmt.style.setProperty("--legacyArrowRotation", `${legacyArrow.rotation}deg`);
                      if (legacyArrow.code === "A-1" || legacyArrow.code === "A-4") {
                          downArrowElmt.style.setProperty("--legacyArrowScale", "1.14");
                      }
                      if (shouldUseOntarioDownArrow) downArrowElmt.classList.add("canadianDownArrow");
                      if (legacyArrow.code === "DOWN_ALT") downArrowElmt.classList.add("illinoisDownArrow", "downarrow");
                      if (legacyArrow.code === "DOWN_ON") downArrowElmt.classList.add("canadianDownArrow", "downarrow");

                      return downArrowElmt;
                  }
          };

        const canAlignStandardGuideArrow =
          guideArrow != "Exit Only" &&
          guideArrow != "Side Left" &&
          guideArrow != "Side Right" &&
          guideArrow != "Half Exit Only";

        if (canAlignStandardGuideArrow) {
          arrowContElmt.style.cssFloat = "none";
          arrowContElmt.style.float = "none";
          arrowContElmt.style.width = "max-content";

          if (panel.sign.arrowPosition == "Left") {
            arrowContElmt.style.marginLeft = "0";
            arrowContElmt.style.marginRight = "auto";
            arrowContElmt.style.paddingLeft = "0";
            arrowContElmt.style.paddingRight = "0";
            arrowContElmt.style.justifyContent = "flex-start";
          } else if (panel.sign.arrowPosition == "Right") {
            arrowContElmt.style.marginLeft = "auto";
            arrowContElmt.style.marginRight = "0";
            arrowContElmt.style.paddingLeft = "0";
            arrowContElmt.style.paddingRight = "0";
            arrowContElmt.style.justifyContent = "flex-end";
          } else {
            arrowContElmt.style.marginLeft = "auto";
            arrowContElmt.style.marginRight = "auto";
            arrowContElmt.style.paddingLeft = "0";
            arrowContElmt.style.paddingRight = "0";
            arrowContElmt.style.justifyContent = "center";
          }
        }
          
          
          if (guideArrow.includes("Exit Only") && Number(panel.sign.exitOnlyEditorVersion) < 1) {
              const createExitOnlyArrowElmt = (direction) => {
                const arrowImg = ArrowElmt(direction, "", true);
                  arrowImg.classList.remove("arrow");
                  arrowImg.classList.add("exitOnlyArrow");
                  
                  const directionClass = String(direction)
                  .toLowerCase()
                  .replace(/\s+/g, "-")
                  .replace(/\//g, "-");
                  
                  arrowImg.classList.add(`exitOnlyArrow--${directionClass}`);
                  return arrowImg;
              };
              
              const applyExitOnlyTextSizing = (element) => {
                if (!element) {
                  return;
                }

                if (post.fontType === true) {
                  applyHighwayGothicStyling(element);
                } else {
                  element.style.removeProperty("font-family");
                  element.style.removeProperty("--fhwaBaselineOffset");
                }
              };
              
              const createExitOnlyTextElmt = (text, bonusClass = "") => {
                  const span = document.createElement("span");
                  span.className = "exitOnlyText" + bonusClass;
                  span.appendChild(document.createTextNode(text));
                  return span;
              };
              
              const getExitOnlyBonusClass = () => {
                  return guideArrow == "Split Exit Only" ? " split" : "";
              };
              const borderWidthValue = "0.2rem";
              const exitOnlyBorderModes = Sign.prototype.exitOnlyBorderModes;
              const resolvedExitOnlyBorderMode = exitOnlyBorderModes.includes(
                                                                              panel.sign.exitOnlyBorderMode
                                                                              )
              ? panel.sign.exitOnlyBorderMode
              : exitOnlyBorderModes[0];
              const hideExitOnlyArrows = panel.sign.hideExitArrow === true;
              arrowContElmt.classList.toggle("hideExitOnlyArrows", hideExitOnlyArrows);
              if (
                  !panel.sign.secondExitOnly &&
                  guideArrow != "Split Exit Only" &&
                  guideArrow != "Half Exit Only"
                  ) {
                      guideArrowsElmt.style.padding = panel.sign.exitOnlyPadding + "rem";
                  }
              
              
              
              if (
                  guideArrow == "Exit Only" &&
                  !panel.sign.secondExitOnly
                  ) {
                      guideArrowsElmt.style.borderTopWidth =
                      resolvedExitOnlyBorderMode === "edge" ? borderWidthValue : "0";
                  }
              
              const isHalfExitOnly = guideArrow == "Half Exit Only";

              const rawHalfExitArrowPosition =
                typeof panel.sign.arrowPosition === "string"
                  ? panel.sign.arrowPosition
                  : "Middle";

              const halfExitRenderPosition =
                rawHalfExitArrowPosition === "Middle" ? "Right" : rawHalfExitArrowPosition;

              const halfExitRenderPositionLower = halfExitRenderPosition.toLowerCase();
              
              if (isHalfExitOnly) {
                  const secondaryContainer = document.createElement("div");
                  secondaryContainer.className = `arrowContainer ${guideArrow
                    .replace("/", "-")
                    .replace(" ", "_")
                    .toLowerCase()} ${halfExitRenderPositionLower}`;
                  applyGuideArrowVerticalSpacing(secondaryContainer);
                  
                  guideArrowsElmt.className += panel.sign.secondExitOnly
                  ? " new2"
                  : " default";
                  guideArrowsElmt.classList.remove("halfExitNoBorder");
                  
                  if (!panel.sign.secondExitOnly) {
                      const borderMode = resolvedExitOnlyBorderMode;
                      halfExitRenderPositionLower;
                      const overlap = `-${borderWidthValue}`;
                      const touchesLeftEdge =
                        halfExitRenderPositionLower === "left" ||
                        halfExitRenderPositionLower === "middle";

                      const touchesRightEdge =
                        halfExitRenderPositionLower === "right" ||
                        halfExitRenderPositionLower === "middle";
                      
                      secondaryContainer.style.backgroundColor = "var(--yellow)";
                      secondaryContainer.style.color = "var(--black)";
                      secondaryContainer.style.borderStyle = "solid";
                      secondaryContainer.style.borderColor = "var(--black)";
                      secondaryContainer.style.borderTopWidth = "0";
                      secondaryContainer.style.borderRightWidth = "0";
                      secondaryContainer.style.borderBottomWidth = "0";
                      secondaryContainer.style.borderLeftWidth = "0";
                      secondaryContainer.style.marginBottom = "0";
                      secondaryContainer.style.marginLeft = "0";
                      secondaryContainer.style.marginRight = "0";
                      
                      if (borderMode !== "none") {
                          const edges = {
                              top: borderMode === "edge",
                              right: borderMode === "edge",
                              bottom: true,
                              left: borderMode === "edge",
                          };
                          
                          if (borderMode === "white-edge") {
                              edges.top = false;
                              edges.left = touchesLeftEdge;
                              edges.right = touchesRightEdge;
                          }
                          
                          secondaryContainer.style.borderTopWidth = edges.top
                          ? borderWidthValue
                          : "0";
                          secondaryContainer.style.borderRightWidth = edges.right
                          ? borderWidthValue
                          : "0";
                          secondaryContainer.style.borderBottomWidth = edges.bottom
                          ? borderWidthValue
                          : "0";
                          secondaryContainer.style.borderLeftWidth = edges.left
                          ? borderWidthValue
                          : "0";
                          
                          if (edges.bottom) {
                              secondaryContainer.style.marginBottom = overlap;
                          }
                          if (edges.left) {
                              secondaryContainer.style.marginLeft = overlap;
                          }
                          if (edges.right) {
                              secondaryContainer.style.marginRight = overlap;
                          }
                      } else {
                          secondaryContainer.style.borderStyle = "none";
                          const sideOverlap = "-0.02rem";
                          if (touchesLeftEdge) {
                              secondaryContainer.style.marginLeft = sideOverlap;
                          }
                          if (touchesRightEdge) {
                              secondaryContainer.style.marginRight = sideOverlap;
                          }
                          secondaryContainer.style.marginBottom = overlap;
                      }
                      
                      const leftRadius =
                      touchesLeftEdge && borderMode === "none" ? "0.85rem" : "0.75rem";
                      const rightRadius =
                      touchesRightEdge && borderMode === "none" ? "0.85rem" : "0.75rem";
                      secondaryContainer.style.borderBottomLeftRadius = touchesLeftEdge
                      ? leftRadius
                      : "0";
                      secondaryContainer.style.borderBottomRightRadius = touchesRightEdge
                      ? rightRadius
                      : "0";
                      
                      if (borderMode === "none") {
                          secondaryContainer.style.zIndex = "0";
                      } else {
                          secondaryContainer.style.removeProperty("z-index");
                      }
                  }
                  
                  guideArrowsElmt.classList.remove("halfExitNoBorder");
                  path = secondaryContainer;

                  const halfExitGuideLane = document.createElement("div");
                  halfExitGuideLane.className = `arrowContainer halfExitGuideLane ${
                    halfExitRenderPositionLower === "left" ? "right" : "left"
                  }`;
                  applyGuideArrowVerticalSpacing(halfExitGuideLane);

                  const arrow = createArrowElmt(
                    panel.sign.exitguideArrows.split(":")[1],
                    "MainArrows!ExitOnly",
                    "halfarrow",
                    halfExitRenderPositionLower
                  );

                  halfExitGuideLane.appendChild(arrow);

                  if (halfExitRenderPositionLower === "left") {
                    arrowContElmt.appendChild(secondaryContainer);
                    arrowContElmt.appendChild(halfExitGuideLane);
                  } else {
                    arrowContElmt.appendChild(halfExitGuideLane);
                    arrowContElmt.appendChild(secondaryContainer);
                  }

                  applyGuideArrowVerticalSpacing(path);
              } else {
                  path = arrowContElmt;
              }
          }
          
        if (guideArrow === "Standard Arrow" && arrowMode !== "apl") {
            const arrowCount = Math.max(0, Math.min(Panel.standardArrowLimit(panel), Math.round(Number(panel.sign.guideArrowLanes) || 0)));
            if (arrowCount > 0) {
                let key = ArrowElement.prototype.arrows[panel.sign.standardArrowType]
                    ? panel.sign.standardArrowType : "DOWN";
                let src = ArrowElement.prototype.arrows[key].src;
                let angle = ((Math.round(Number(panel.sign.standardArrowAngle) || 0) % 360) + 360) % 360;
                let fixedDirection = key.startsWith("TYPE_C_") || key === "TYPE_E";
                let renderedAngle = fixedDirection ? 0 : angle;
                let flipped = fixedDirection && panel.sign.standardArrowFlip === true;
                const size = Math.max(1, Math.min(5, Number(panel.sign.standardArrowSize) || 3));
                const padding = Math.max(0, Math.min(5, Number(panel.sign.standardArrowPadding) || 0));
                // Left/right padding scales the automatic outer margins; 0.2 keeps them as drawn.
                const horizontalPaddingScale = Math.max(0, Math.min(4, Number(panel.sign.standardArrowHorizontalPadding ?? 0.2) || 0)) * 5;
                const spacing = Math.max(0, Math.min(25, Number(panel.sign.standardArrowSpacing) || 0));
                const position = ["Left", "Right"].includes(panel.sign.standardArrowPosition)
                    ? panel.sign.standardArrowPosition : "Down";
                const alignment = ["Left", "Right"].includes(panel.sign.standardArrowAlignment)
                    ? panel.sign.standardArrowAlignment : "Center";
                let extendedScale, adjustArrowBandPadding, initialArrowHeight, diagonalAmount;
                let verticalPadding, diagonalHorizontalReduction, horizontalPadding, diagonalHeightScale, diagonalHeightReduction;
                const configureStandardArrow = (detail = {}) => {
                  key = ArrowElement.prototype.arrows[detail.type] ? detail.type :
                    ArrowElement.prototype.arrows[panel.sign.standardArrowType] ? panel.sign.standardArrowType : "DOWN";
                  src = ArrowElement.prototype.arrows[key].src;
                  angle = ((Math.round(Number(detail.angle ?? panel.sign.standardArrowAngle) || 0) % 360) + 360) % 360;
                  fixedDirection = key.startsWith("TYPE_C_") || key === "TYPE_E";
                  renderedAngle = fixedDirection ? 0 : angle;
                  flipped = fixedDirection && panel.sign.standardArrowFlip === true;
                  extendedScale = key === "TYPE_A_EXTENDED" ? 1.15 : 1;
                  adjustArrowBandPadding = ["DOWN", "DOWN_ALT", "TYPE_A", "TYPE_A_EXTENDED", "TYPE_B"].includes(key);
                  initialArrowHeight = (key.startsWith("DOWN") ? 1.5 : 1.85) * size / 3 * extendedScale;
                  diagonalAmount = Math.abs(Math.sin(renderedAngle * Math.PI / 90));
                  verticalPadding = padding * (2 - 1.5 * diagonalAmount) + (key === "TYPE_B" ? 0.08 : 0);
                  diagonalHorizontalReduction = key === "TYPE_B" ? 0.25
                    : ["TYPE_A", "TYPE_A_EXTENDED"].includes(key) ? 0.4 : 0.6;
                  horizontalPadding = ["TYPE_D", "TYPE_E"].includes(key) ? 0 : adjustArrowBandPadding
                    ? Math.max(0, 0.65 - diagonalHorizontalReduction * size / 3 * diagonalAmount)
                    : key.startsWith("TYPE_C_") ? 0.75
                    : 1;
                  diagonalHeightScale = ["DOWN", "DOWN_ALT"].includes(key) ? 0.9
                    : ["TYPE_A", "TYPE_A_EXTENDED"].includes(key) ? 0.4 * extendedScale
                    : key === "TYPE_B" ? 0.55 : 0;
                  diagonalHeightReduction = diagonalHeightScale * size / 3 * diagonalAmount;
                };
                configureStandardArrow();
                const createStandardArrow = () => {
                    const arrowKey = key, arrowSrc = src, arrowAngle = renderedAngle;
                    const arrowFlip = flipped, arrowExtendedScale = extendedScale;
                    const arrowVerticalPadding = verticalPadding, arrowDiagonalAmount = diagonalAmount;
                    const arrowDiagonalHeightReduction = diagonalHeightReduction;
                    const frame = document.createElement("span");
                    frame.className = "standardGuideArrowFrame";
                    frame.style.width = `${initialArrowHeight}rem`;
                    frame.style.height = `${Math.max(0.1, initialArrowHeight + arrowVerticalPadding * 2 - arrowDiagonalHeightReduction)}rem`;
                    const image = document.createElement("img");
                    image.className = "standardGuideArrowImage";
                    image.alt = "";
                    image.style.width = "auto";
                    image.style.height = `${initialArrowHeight}rem`;
                    image.style.transform = `translate(-50%, -50%) rotate(${arrowAngle}deg) scaleX(${arrowFlip ? -1 : 1})`;
                    frame.appendChild(image);
                    image.draggable = false;
                    const resizeFrame = () => {
                        const measuredRatio = image.naturalWidth / image.naturalHeight ||
                            image.offsetWidth / image.offsetHeight || 1;
                        const ratio = Number.isFinite(measuredRatio) && measuredRatio > 0 ? measuredRatio : 1;
                        const originalDiagonalArea = 1.85 * 1.85;
                        const baseHeight = arrowKey.startsWith("DOWN") ? 1.5 :
                            arrowKey === "TYPE_B" ? 1.85 : Math.sqrt(originalDiagonalArea / ratio);
                        const arrowHeight = baseHeight * size / 3 * arrowExtendedScale;
                        image.style.height = `${arrowHeight}rem`;
                        const radians = arrowAngle * Math.PI / 180;
                        const width = arrowHeight * ratio;
                        const boundsWidth = Math.abs(width * Math.cos(radians)) + Math.abs(arrowHeight * Math.sin(radians));
                        const boundsHeight = Math.abs(width * Math.sin(radians)) + Math.abs(arrowHeight * Math.cos(radians));
                        frame.style.width = `${boundsWidth}rem`;
                        frame.style.height = `${Math.max(0.1, boundsHeight + arrowVerticalPadding * 2 - arrowDiagonalHeightReduction)}rem`;
                        if (!warningDiamond && position !== "Down") {
                            // The rotated rectangle is tallest at diagonal angles, but much
                            // of its top and bottom corners are empty. Reduce that empty
                            // vertical space while leaving horizontal placement unchanged.
                            const opticalInset = Math.min(boundsWidth * 0.25, 0.55 * size / 3 * arrowDiagonalAmount);
                            signElmt.style.setProperty("--sideGuideArrowReserve", `${Math.max(0.1, boundsWidth + padding * 2 + 0.3 - opticalInset)}rem`);
                            signElmt.style.minHeight = `${Math.max(0.5, boundsHeight + 0.45 - 1.1 * size / 3 * arrowDiagonalAmount + 2 * arrowVerticalPadding)}rem`;
                        } else {
                            syncStandardGuideArrowSubpanelWidth();
                        }
                    };
                    image.addEventListener("load", resizeFrame);
                    frame._refreshArrowLayout = resizeFrame;
                    image.src = arrowSrc;
                    if (image.complete && image.naturalWidth) resizeFrame();
                    requestAnimationFrame(resizeFrame);
                    return frame;
                };
                if (warningDiamond) {
                    configureStandardArrow(sign.standardArrowIndividuals?.[0] || {});
                    const frame = createStandardArrow();
                    const arrow = document.createElement("div");
                    arrow.className = "warningStandardArrow";
                    arrow.style.justifyContent = alignment === "Left" ? "flex-start"
                      : alignment === "Right" ? "flex-end" : "center";
                    arrow.addEventListener("click", event => {
                        event.stopPropagation();
                        openStandardGuideArrowMenu();
                    });
                    arrow.append(frame);
                    signElmt.append(arrow);
                    if (position !== "Down") signElmt.classList.add(`warningArrow${position}`);
                } else if (position === "Down") {
                    signElmt.style.borderBottomLeftRadius = "0";
                    signElmt.style.borderBottomRightRadius = "0";
                    signElmt.style.borderBottomWidth = "0";
                    signElmt.style.width = "100%";
                    guideArrowsElmt.classList.add("standardGuideArrowBand");
                    guideArrowsElmt.style.display = "block";
                    guideArrowsElmt.style.visibility = "visible";
                    if (!panel.sign.oSNum && panel.sign.otherSymbol === "None") {
                        otherSymbolsElmt.style.display = "none";
                    }
                    arrowContElmt.style.gap = "0";
                    arrowContElmt.style.marginLeft = alignment === "Left" ? "0" : "auto";
                    arrowContElmt.style.marginRight = alignment === "Right" ? "0" : "auto";
                    for (let i = 0; i < arrowCount; i++) {
                        const detail = panel.sign.standardArrowIndividuals?.[i] || {};
                        configureStandardArrow(detail);
                        const frame = createStandardArrow();
                        frame.dataset.standardArrowIndex = String(i);
                        frame.dataset.panelIndex = String(index);
                        frame.draggable = false;
                        frame.classList.toggle("selectedGuideArrow", selectedGuideArrowPanelIndex === index && selectedGuideArrowIndex === i);
                        frame.style.left = `${Math.max(-25, Math.min(25, Number(detail.offsetX) || 0))}rem`;
                        frame.addEventListener("pointerdown", (event) => {
                          if (event.button !== 0 || shouldDragPanelFromAccessory(panelElmt, event)) return;
                          event.preventDefault();
                          event.stopPropagation();
                          const canDrag = arrowCount > 1 &&
                            selectedGuideArrowPanelIndex === index &&
                            currentlySelectedPanelIndex === index &&
                            document.getElementById("sMConfigBar")?.dataset.currentMenu === "guideArrowConfig" &&
                            document.querySelector(".guideArrowConfig")?.dataset.currentMenu === "sMStandardArrows" &&
                            document.getElementById("standardArrowIndividual")?.open === true &&
                            document.getElementById("standardArrowIndividual")?.inert !== true;
                          if (!canDrag) {
                            suppressArrowBandClickUntil = performance.now() + 750;
                            openStandardGuideArrowMenu();
                            return;
                          }
                          suppressArrowBandClickUntil = performance.now() + 750;
                          const origin = event.clientX;
                          const initial = Number(detail.offsetX) || 0;
                          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
                          const canvasScale = arrowContElmt.offsetWidth
                            ? arrowContElmt.getBoundingClientRect().width / arrowContElmt.offsetWidth : 1;
                          let moved = false;
                          const panelWasDraggable = panelElmt.draggable;
                          panelElmt.draggable = false;
                          guideArrowPointerDragActive = true;
                          frame.setPointerCapture(event.pointerId);
                          selectedGuideArrowIndex = i;
                          arrowContElmt.querySelectorAll(".standardGuideArrowFrame").forEach((arrow) =>
                            arrow.classList.toggle("selectedGuideArrow", arrow === frame));
                          formHandler.selectStandardArrowIndividual(i);
                          const restorePanelDrag = () => {
                            window.SignMakerDragFeedback?.end();
                            panelElmt.draggable = panelWasDraggable;
                            guideArrowPointerDragActive = false;
                          };
                          const move = (moveEvent) => {
                            if (moveEvent.pointerId !== event.pointerId) return;
                            if (arrowCount < 2) return;
                            const delta = (moveEvent.clientX - origin) / (rem * (canvasScale || 1));
                            if (!moved && Math.abs(delta) > 0.1) {
                              moved = true;
                              window.SignMakerDragFeedback?.begin([...arrowContElmt.querySelectorAll(".standardGuideArrowFrame")]);
                            }
                            frame.style.left = `${Math.max(-100, Math.min(100, initial + delta))}rem`;
                          };
                          frame.addEventListener("pointermove", move);
                          const finish = (upEvent) => {
                            if (upEvent.pointerId !== event.pointerId) return;
                            suppressArrowBandClickUntil = performance.now() + 750;
                            frame.removeEventListener("pointermove", move);
                            restorePanelDrag();
                            if (moved) runWithUndo(() => {
                              const frames = Array.from(arrowContElmt.querySelectorAll(".standardGuideArrowFrame"));
                              const positions = frames.map((node, originalIndex) => ({
                                originalIndex, rect: node.getBoundingClientRect()
                              })).sort((a, b) =>
                                (a.rect.left + a.rect.right) - (b.rect.left + b.rect.right));
                              const previous = Array.from({ length: arrowCount }, (_, arrowIndex) =>
                                ({ ...(panel.sign.standardArrowIndividuals?.[arrowIndex] || {}) }));
                              const updated = positions.map(({ originalIndex }) => ({
                                ...previous[originalIndex], offsetX: 0
                              }));
                              for (let gapIndex = 0; gapIndex < updated.length - 1; gapIndex++) {
                                const pixels = positions[gapIndex + 1].rect.left - positions[gapIndex].rect.right;
                                updated[gapIndex].spacingAfter = Math.round(
                                  Math.max(0, Math.min(25, pixels / (rem * (canvasScale || 1)))) * 100
                                ) / 100;
                              }
                              selectedGuideArrowIndex = positions.findIndex(({ originalIndex }) => originalIndex === i);
                              panel.sign.standardArrowIndividuals = updated;
                              redraw();
                              formHandler.selectStandardArrowIndividual(selectedGuideArrowIndex);
                            });
                          };
                          frame.addEventListener("pointerup", finish, { once: true });
                          frame.addEventListener("pointercancel", () => {
                            frame.removeEventListener("pointermove", move);
                            frame.style.left = `${initial}rem`;
                            restorePanelDrag();
                          }, { once: true });
                        });
                        frame.addEventListener("click", (event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          if (shouldDragPanelFromAccessory(panelElmt, event)) openStandardGuideArrowMenu();
                        });
                        if (i === 0) frame.style.marginLeft = `${horizontalPadding * horizontalPaddingScale}rem`;
                        if (i === arrowCount - 1) frame.style.marginRight = `${horizontalPadding * horizontalPaddingScale}rem`;
                        arrowContElmt.appendChild(frame);
                        if (i < arrowCount - 1) {
                          const gap = document.createElement("span");
                          gap.className = "standardGuideArrowGap";
                          gap.style.width = `${Math.max(0, Math.min(25, Number(detail.spacingAfter ?? spacing) || 0))}rem`;
                          gap.style.flexShrink = "0";
                          arrowContElmt.appendChild(gap);
                        }
                    }
                } else {
                    signElmt.classList.add("hasSideGuideArrow", `hasSide${position}GuideArrow`);
                    signHolderElmt.classList.add("hasSideGuideArrow", `hasSide${position}GuideArrow`);
                    sideLeftArrowElmt.remove();
                    sideRightArrowElmt.remove();
                    configureStandardArrow(panel.sign.standardArrowIndividuals?.[0] || {});
                    const sideFrame = createStandardArrow();
                    sideFrame.classList.add("standardSideGuideArrow", `standardSide${position}`);
                    sideFrame.style.setProperty("--standardSideInset", `${["TYPE_D", "TYPE_E"].includes(key) ? 0 : 0.35 * horizontalPaddingScale}rem`);
                    sideFrame.dataset.panelIndex = String(index);
                    sideFrame.addEventListener("click", (event) => {
                        event.stopPropagation();
                        selectRenderedPanelArea({ panelIndex: index, subPanelIndex: 0,
                            menu: "guideArrows", guideMode: "standard" });
                        selectedGuideArrowIndex = 0;
                        formHandler.selectStandardArrowIndividual(0);
                    });
                    signElmt.appendChild(sideFrame);
                }
            }
        } else if (["Exit Only", "Half Exit Only", "Split Exit Only"].includes(guideArrow) &&
                   Number(panel.sign.exitOnlyEditorVersion) >= 1 && arrowMode !== "apl") {
            const variant = guideArrow === "Half Exit Only" ? "laneSplit" :
                guideArrow === "Split Exit Only" ? "boxed" : "standard";
            const count = Math.max(0, Math.min(6, Math.round(Number(sign.guideArrowLanes) || 0)));
            const key = ArrowElement.prototype.arrows[sign.exitArrowType] ? sign.exitArrowType : "DOWN";
            const src = ArrowElement.prototype.arrows[key].src;
            const fixed = key.startsWith("TYPE_C_") || key === "TYPE_E";
            const angle = fixed ? 0 : ((Math.round(Number(sign.exitArrowAngle) || 0) % 360) + 360) % 360;
            const size = clamp(Number(sign.exitArrowSize) || 3, 1, 5);
            const padding = clamp(Number(sign.exitArrowPadding) || 0, 0, 4);
            const spacing = clamp(Number(sign.exitArrowSpacing) || 0, 0, 25);
            const diagonalAmount = Math.abs(Math.sin(angle * Math.PI / 90));
            const extendedScale = key === "TYPE_A_EXTENDED" ? 1.15 : 1;
            const verticalPadding = padding * (2 - 1.5 * diagonalAmount) + (key === "TYPE_B" ? 0.08 : 0);
            const horizontalReduction = key === "TYPE_B" ? 0.43 :
                ["TYPE_A", "TYPE_A_EXTENDED"].includes(key) ? 0.55 : 0.6;
            const noHorizontalPadding = ["TYPE_D", "TYPE_E"].includes(key);
            const horizontalPaddingScale = clamp(Number(sign.exitArrowHorizontalPadding ?? 0.2) || 0, 0, 4) * 5;
            const horizontalPadding = noHorizontalPadding ? 0 :
                ["DOWN", "DOWN_ALT", "TYPE_A", "TYPE_A_EXTENDED", "TYPE_B"].includes(key)
                    ? Math.max(0, 0.65 - horizontalReduction * size / 3 * diagonalAmount)
                    : key.startsWith("TYPE_C_") ? 0.75
                    : 1;
            const standardHorizontalPadding = noHorizontalPadding ? 0 :
                ["DOWN", "DOWN_ALT", "TYPE_A", "TYPE_A_EXTENDED", "TYPE_B"].includes(key)
                    ? Math.max(0, 0.65 - (key === "TYPE_B" ? 0.25 :
                        ["TYPE_A", "TYPE_A_EXTENDED"].includes(key) ? 0.4 : 0.6) * size / 3 * diagonalAmount)
                    : key.startsWith("TYPE_C_") ? 0.75 : 1;
            const coloredEdgePadding = variant === "boxed" ? standardHorizontalPadding :
                horizontalPadding + (noHorizontalPadding ? 0 :
                    variant === "laneSplit" ? 0.18 : ["DOWN", "DOWN_ALT", "TYPE_A", "TYPE_A_EXTENDED"].includes(key) ? 0.12 : 0);
            const heightReduction =
                (["DOWN", "DOWN_ALT"].includes(key) ? 0.9 :
                 ["TYPE_A", "TYPE_A_EXTENDED"].includes(key) ? 0.4 * extendedScale :
                 key === "TYPE_B" ? 0.55 : 0) * size / 3 * diagonalAmount;
            const exitBackgroundInherits = sign.exitBackgroundColor === "Inherit";
            const background = exitBackgroundInherits ? panelFillColor
                : getResolvedCssColorValue(sign.exitBackgroundColor || "Yellow") || "var(--yellow)";
            const inherited = getExitOnlyContrastColor(background);
            const textColor = sign.exitTextColor && sign.exitTextColor !== "Inherit"
                ? getResolvedCssColorValue(sign.exitTextColor) : inherited;
            const borderColor = sign.exitBorderColor && sign.exitBorderColor !== "Inherit"
                ? getResolvedCssColorValue(sign.exitBorderColor)
                : customPanelBorder || exitBackgroundInherits ? panelBorderColor : inherited;
            const cornerColored = sign.exitColorEdges === true && panel.corner === "Sharp" && variant !== "boxed";
            const borderWidth = `${panelBorderThickness}rem`;

            signElmt.style.borderBottomLeftRadius = "0";
            signElmt.style.borderBottomRightRadius = "0";
            signElmt.style.borderBottomWidth = "0";
            signElmt.style.width = "100%";
            guideArrowsElmt.classList.add("modernExitOnly", `modernExitOnly-${variant}`);
            guideArrowsElmt.classList.toggle("modernExitOnlyColoredEdges", cornerColored);
            guideArrowsElmt.classList.toggle("modernExitOnlyTexasBorder",
                sign.exitColorEdges === false && sign.exitTexasBorder !== false && variant !== "boxed");
            guideArrowsElmt.classList.toggle("modernExitOnlyTopBorder", !!sign.exitTopBorder);
            guideArrowsElmt.style.display = "flex";
            guideArrowsElmt.style.visibility = "visible";
            guideArrowsElmt.style.setProperty("--exitOnlyBackground", background);
            signCont.style.setProperty("--exitOnlyBackground", background);
            guideArrowsElmt.style.setProperty("--exitOnlyTextColor", textColor);
            guideArrowsElmt.style.setProperty("--exitOnlyBorderColor", borderColor);
            guideArrowsElmt.style.setProperty("--exitOnlyPanelColor", panelFillColor);
            guideArrowsElmt.style.setProperty("--exitOnlyPanelBorderColor", panelBorderColor);
            guideArrowsElmt.style.setProperty("--exitOnlyTopBorder", sign.exitTopBorder ? borderWidth : "0px");
            guideArrowsElmt.style.setProperty("--exitOnlyVerticalPadding", `${verticalPadding}rem`);
            guideArrowsElmt.style.setProperty("--exitOnlyHorizontalPadding", `${coloredEdgePadding * horizontalPaddingScale}rem`);
            guideArrowsElmt.style.setProperty("--exitOnlyPlainOuterPadding", `${(noHorizontalPadding ? 0 : Math.max(0.45, standardHorizontalPadding)) * horizontalPaddingScale}rem`);
            // Shift left/right moves the text and arrows together. A lane
            // split's colored lane grows toward the plain lane by the same
            // amount, so the group never leaves its background on that side.
            // Toward the panel edge it can only use the room the lane has.
            const contentOffset = variant === "boxed" ? 0 : clamp(Number(sign.exitContentOffset) || 0, -30, 30);
            const splitOutwardSign = sign.exitArrowAlignment === "Left" ? -1 : 1;
            const contentInnerGrowth = variant === "laneSplit"
                ? Math.max(0, -splitOutwardSign * contentOffset) : 0;
            const initialContentOffset = variant === "laneSplit" && contentOffset * splitOutwardSign > 0
                ? splitOutwardSign * Math.min(Math.abs(contentOffset), coloredEdgePadding * horizontalPaddingScale)
                : contentOffset;
            guideArrowsElmt.style.setProperty("--exitOnlyContentOffset", `${initialContentOffset}rem`);
            guideArrowsElmt.style.setProperty("--exitOnlyInnerGrowth", `${contentInnerGrowth}rem`);
            guideArrowsElmt.style.setProperty("--exitOnlyEdgeRadius", "var(--signBorderRadius, 0.75rem)");
            otherSymbolsElmt.style.display = "none";
            sideLeftArrowElmt.remove();
            sideRightArrowElmt.remove();

            let splitPlainArrowDragging = false;
            const syncSplitExitLanePlacement = () => {
                if (variant !== "laneSplit" || splitPlainArrowDragging || !signElmt.isConnected) return;
                const colored = arrowContElmt.querySelector(":scope > .modernExitColoredLane");
                const plain = arrowContElmt.querySelector(":scope > .modernExitPlainLane");
                const plainArrow = plain?.querySelector(":scope > .modernExitArrowFrame");
                if (!colored || !plain) return;
                const layoutScale = signCont.getBoundingClientRect().width / (signCont.offsetWidth || 1) || 1;

                // Measure the intrinsic colored area before assigning it a
                // subpanel's width. This also clears a previous balanced layout
                // when a text edit makes that layout too narrow to fit.
                colored.style.removeProperty("width");
                colored.style.removeProperty("flex");
                colored.style.removeProperty("--exitOnlyInnerGrowth");
                if (plainArrow) {
                    plainArrow.style.removeProperty("left");
                    plainArrow.style.removeProperty("right");
                    plainArrow.style.removeProperty("transform");
                }

                const subpanels = Array.from(signHolderElmt.children)
                    .filter((child) => child.classList.contains("subPanelDisplay"));
                const dividers = Array.from(signHolderElmt.children)
                    .filter((child) => child.classList.contains("subDivider"));
                const coloredLeft = colored.classList.contains("onLeft");
                const correspondingSubpanel = subpanels[coloredLeft ? 0 : 1];
                if (sign.exitForceSubpanelWidth && subpanels.length === 2 && correspondingSubpanel) {
                    correspondingSubpanel.style.removeProperty("--linkedSubpanelWidth");
                    const subpanelWidth = correspondingSubpanel.offsetWidth;
                    const intrinsicWidth = colored.offsetWidth;
                    if (intrinsicWidth > subpanelWidth + 1) {
                        correspondingSubpanel.style.setProperty("--linkedSubpanelWidth",
                            `${intrinsicWidth}px`);
                    }
                }
                const rowRect = arrowContElmt.getBoundingClientRect();
                const coloredRect = colored.getBoundingClientRect();
                const leftWidth = subpanels[0]?.getBoundingClientRect().width || 0;
                const rightWidth = subpanels[1]?.getBoundingClientRect().width || 0;
                const divider = dividers[0];
                const dividerRect = divider?.getBoundingClientRect();
                const dividerVisible = dividerRect?.width > 0 &&
                    !divider.classList.contains("hiddenDividerWithAplArrow") &&
                    getComputedStyle(divider).display !== "none";
                const division = dividerVisible
                    ? (coloredLeft ? dividerRect.right : dividerRect.left)
                    : (coloredLeft ? subpanels[0]?.getBoundingClientRect().right
                        : subpanels[1]?.getBoundingClientRect().left);
                const coloredWidth = coloredLeft
                    ? division - rowRect.left : rowRect.right - division;
                const plainWidth = coloredLeft
                    ? rowRect.right - division : division - rowRect.left;
                const balanced = count === 1 && subpanels.length === 2 && dividers.length === 1 &&
                    leftWidth > 0 && rightWidth > 0 &&
                    Math.min(leftWidth, rightWidth) / Math.max(leftWidth, rightWidth) >= 0.8 &&
                    coloredWidth >= coloredRect.width - layoutScale &&
                    plainWidth >= (plainArrow?.getBoundingClientRect().width || 0) + 2 *
                        (parseFloat(getComputedStyle(plain).paddingLeft) || 0) * layoutScale;
                const forceWidth = sign.exitForceSubpanelWidth && subpanels.length === 2 &&
                    coloredWidth > coloredRect.width + layoutScale;

                if (balanced || forceWidth) {
                    // The divider is the boundary between the two arrow areas.
                    // Keep each area aligned with the subpanel directly above it.
                    const width = `${coloredWidth / layoutScale}px`;
                    // A fixed-width lane already has room to shift within.
                    colored.style.setProperty("--exitOnlyInnerGrowth", "0px");
                    colored.style.width = width;
                    colored.style.flex = `0 0 ${width}`;
                    if (balanced && plainArrow) {
                        plainArrow.style.left = "50%";
                        plainArrow.style.transform = "translate(-50%, -50%)";
                    }
                }
                const sequence = colored.querySelector(":scope > .modernExitSequence");
                colored.style.removeProperty("--exitOnlyContentOffset");
                if (sequence && contentOffset * splitOutwardSign > 0) {
                    // Shift toward the panel edge only as far as the colored
                    // lane's own edge, measured from the unshifted position.
                    colored.style.setProperty("--exitOnlyContentOffset", "0px");
                    const laneRect = colored.getBoundingClientRect();
                    const sequenceRect = sequence.getBoundingClientRect();
                    const laneStyle = getComputedStyle(colored);
                    const room = coloredLeft
                        ? sequenceRect.left - laneRect.left - (parseFloat(laneStyle.borderLeftWidth) || 0) * layoutScale
                        : laneRect.right - (parseFloat(laneStyle.borderRightWidth) || 0) * layoutScale - sequenceRect.right;
                    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
                    const shift = Math.min(Math.abs(contentOffset) * rootSize * layoutScale,
                        Math.max(0, room - 0.2 * rootSize * layoutScale));
                    colored.style.setProperty("--exitOnlyContentOffset",
                        `${splitOutwardSign * shift / layoutScale}px`);
                }
                if (plainArrow && !balanced) {
                    // The plain lane can grow without taking its arrow farther
                    // than the requested gap from the adjacent exit arrow.
                    const exitArrows = colored.querySelectorAll(".modernExitArrowFrame");
                    const exitArrow = coloredLeft ? exitArrows[exitArrows.length - 1] : exitArrows[0];
                    if (!exitArrow) return;
                    const plainRect = plain.getBoundingClientRect();
                    const plainArrowRect = plainArrow.getBoundingClientRect();
                    const exitArrowRect = exitArrow.getBoundingClientRect();
                    const plainStyle = getComputedStyle(plain);
                    const outerPadding = parseFloat(coloredLeft
                        ? plainStyle.paddingRight : plainStyle.paddingLeft) * layoutScale || 0;
                    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
                    const minCenter = plainRect.left + plainArrowRect.width / 2;
                    const maxCenter = plainRect.right - plainArrowRect.width / 2;
                    const farCenter = coloredLeft
                        ? maxCenter - outerPadding : minCenter + outerPadding;
                    const gap = spacing * rootSize * layoutScale;
                    const gapCenter = coloredLeft
                        ? exitArrowRect.right + gap + plainArrowRect.width / 2
                        : exitArrowRect.left - gap - plainArrowRect.width / 2;
                    const center = Math.max(minCenter, Math.min(maxCenter,
                        coloredLeft ? Math.min(farCenter, gapCenter) : Math.max(farCenter, gapCenter)));
                    plainArrow.style.left = `${(center - plainRect.left) / layoutScale}px`;
                    plainArrow.style.transform = "translate(-50%, -50%)";
                }
                if (plainArrow && sign.exitSplitPlainArrowPosition != null) {
                    const plainRect = plain.getBoundingClientRect();
                    const arrowWidth = plainArrow.getBoundingClientRect().width;
                    const fraction = Math.max(0, Math.min(1, Number(sign.exitSplitPlainArrowPosition) || 0));
                    const center = Math.max(arrowWidth / 2, Math.min(plainRect.width - arrowWidth / 2,
                        fraction * plainRect.width));
                    plainArrow.style.left = `${center / layoutScale}px`;
                    plainArrow.style.transform = "translate(-50%, -50%)";
                }
            };

            const syncExitOnlyPanelWidth = () => {
              const apply = () => {
                if (splitPlainArrowDragging || !signElmt.isConnected) return;
                signHolderElmt.classList.remove("hasStandardGuideArrowWidthReserve");
                signHolderElmt.style.removeProperty("--standardGuideArrowMinWidth");
                signHolderElmt.style.removeProperty("width");
                signHolderElmt.style.removeProperty("min-width");
                signElmt.style.removeProperty("min-width");
                signCont.style.removeProperty("min-width");
                const colored = arrowContElmt.querySelector(".modernExitColoredLane");
                const sequence = colored?.querySelector(".modernExitSequence");
                if (!sequence) return;
                if (variant === "laneSplit") {
                  colored.style.removeProperty("width");
                  colored.style.removeProperty("flex");
                }
                const pixels = (value) => parseFloat(value) || 0;
                const styles = getComputedStyle(sequence);
                const items = [...sequence.children];
                const sequenceWidth = items.reduce((width, item) =>
                    width + item.offsetWidth, 0) +
                    Math.max(0, items.length - 1) * pixels(styles.columnGap);
                const coloredStyle = getComputedStyle(colored);
                const rootFontSize = pixels(getComputedStyle(document.documentElement).fontSize) || 16;
                const coloredWidth = sequenceWidth +
                    (variant === "standard" ? 2 * Math.abs(contentOffset) * rootFontSize : 0) +
                    pixels(coloredStyle.paddingLeft) + pixels(coloredStyle.paddingRight) +
                    pixels(coloredStyle.borderLeftWidth) + pixels(coloredStyle.borderRightWidth);
                colored.dataset.intrinsicWidth = String(coloredWidth);
                const plain = arrowContElmt.querySelector(".modernExitPlainLane");
                const guideStyle = getComputedStyle(guideArrowsElmt);
                const arrowFrames = [...sequence.querySelectorAll(".modernExitArrowFrame")];
                const rootSize = pixels(getComputedStyle(document.documentElement).fontSize) || 16;
                const standardArrowWidth = arrowFrames.length && variant !== "laneSplit"
                    ? arrowFrames.reduce((width, frame) =>
                        width + (Number(frame.dataset.standardBoundsWidth) * rootSize || frame.offsetWidth), 0) +
                      Math.max(0, arrowFrames.length - 1) * spacing * rootSize +
                      2 * standardHorizontalPadding * rootSize + 0.4 * rootSize
                    : 0;
                const areaWidth = Math.ceil(Math.max(
                    coloredWidth + (plain?.offsetWidth || 0) +
                        pixels(guideStyle.borderLeftWidth) + pixels(guideStyle.borderRightWidth) +
                        pixels(guideStyle.paddingLeft) + pixels(guideStyle.paddingRight),
                    standardArrowWidth,
                    guideArrowsElmt.scrollWidth,
                    guideArrowsElmt.offsetWidth,
                    arrowContElmt.scrollWidth,
                    arrowContElmt.offsetWidth
                ));
                const signWidth = signElmt.offsetWidth;
                const holderWidth = signHolderElmt.offsetWidth;
                if (areaWidth > holderWidth + 1) {
                    signHolderElmt.classList.add("hasStandardGuideArrowWidthReserve");
                    signHolderElmt.style.setProperty("--standardGuideArrowMinWidth", `${areaWidth}px`);
                    signHolderElmt.style.width = `${areaWidth}px`;
                    signHolderElmt.style.minWidth = `${areaWidth}px`;
                }
                if (areaWidth > signWidth + 1) {
                    signElmt.style.minWidth = `${areaWidth}px`;
                    signCont.style.setProperty("--guideArrowPanelMinWidth", `${areaWidth}px`);
                }
                // The text slots of a single-arrow exit area may grow after the
                // sequence's intrinsic width was measured. Fill the subpanel row
                // against the final rendered area, not that earlier estimate.
                if (variant === "laneSplit") {
                    // Position the arrows before this redraw can be painted.
                    // Later measurements cover font and SVG loading without
                    // exposing the temporary edge position.
                    syncWidenedSubpanelFill();
                    syncSplitExitLanePlacement();
                    const forcedHolderWidth = Math.ceil(signHolderElmt.scrollWidth || 0);
                    if (sign.exitForceSubpanelWidth && forcedHolderWidth > signElmt.offsetWidth + 1) {
                        signElmt.style.minWidth = `${forcedHolderWidth}px`;
                        signCont.style.setProperty("--guideArrowPanelMinWidth", `${forcedHolderWidth}px`);
                        syncSplitExitLanePlacement();
                    }
                    requestAnimationFrame(() => {
                        syncSplitExitLanePlacement();
                        requestAnimationFrame(syncSplitExitLanePlacement);
                    });
                } else {
                    requestAnimationFrame(syncWidenedSubpanelFill);
                }
              };
              apply();
              requestAnimationFrame(() => {
                apply();
                requestAnimationFrame(apply);
              });
              if (document.fonts?.ready) {
                document.fonts.ready.then(apply).catch(() => {});
              }
            };

            const makeArrow = (plain = false) => {
                const frame = document.createElement("span");
                frame.className = "modernExitArrowFrame";
                const image = document.createElement("img");
                image.className = "modernExitArrowImage";
                image.src = src;
                image.alt = "";
                image.style.transform = `translate(-50%, -50%) rotate(${angle}deg) scaleX(${fixed && sign.exitArrowFlip ? -1 : 1})`;
                const arrowTone = plain && (!sign.exitTextColor || sign.exitTextColor === "Inherit")
                    ? getReadableTextColorForCssColor(getResolvedCssColorValue(panel.color) || "var(--green)")
                    : textColor;
                frame.appendChild(image);
                const shape = document.createElement("span");
                shape.className = "modernExitArrowImage modernExitArrowShape";
                shape.style.transform = image.style.transform;
                shape.style.backgroundColor = arrowTone;
                const mask = `url("${src.replace(/"/g, "%22")}")`;
                shape.style.maskImage = embeddedExitOnlyArrowMasks.get(src) || mask;
                shape.style.webkitMaskImage = shape.style.maskImage;
                frame.appendChild(shape);
                // Keep the ordinary image visible until the embedded mask is
                // ready; file:// Safari cannot fetch or mask a local SVG URL.
                shape.style.visibility = "hidden";
                image.style.filter = arrowTone.includes("black") ? "brightness(0)" : "brightness(0) invert(1)";
                frame._arrowMaskReady = getEmbeddedExitOnlyArrowMask(src).then((embeddedMask) => {
                    if (embeddedMask) {
                        shape.style.maskImage = embeddedMask;
                        shape.style.webkitMaskImage = embeddedMask;
                    }
                    return waitForRenderedArrowMask(embeddedMask, src).then(() => {
                        if (embeddedMask) { shape.style.visibility = "visible"; image.style.visibility = "hidden"; }
                    });
                });
                let lastRatio = 0;
                const resize = (ratio) => {
                    if (!Number.isFinite(ratio) || ratio <= 0 || ratio === lastRatio) return;
                    lastRatio = ratio;
                    const baseHeight = key.startsWith("DOWN") ? 1.5 : key === "TYPE_B" ? 1.85 : Math.sqrt(1.85 * 1.85 / ratio);
                    const height = baseHeight * size / 3 * extendedScale;
                    const radians = angle * Math.PI / 180;
                    const width = height * ratio;
                    const boundsWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians));
                    const boundsHeight = Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians));
                    const opticalInset = ["DOWN", "DOWN_ALT", "TYPE_A", "TYPE_A_EXTENDED", "TYPE_B", "TYPE_D"]
                        .includes(key) ? Math.min(boundsWidth * 0.18, 0.55) * diagonalAmount : 0;
                    image.style.height = `${height}rem`;
                    shape.style.width = `${width}rem`;
                    shape.style.height = `${height}rem`;
                    frame.dataset.standardBoundsWidth = String(boundsWidth);
                    frame.style.width = `${Math.max(0.3, boundsWidth - (plain || variant === "boxed" ? 0 : opticalInset))}rem`;
                    frame.style.height = `${Math.max(0.1, boundsHeight - heightReduction)}rem`;
                    syncExitOnlyPanelWidth();
                };
                image.addEventListener("load", () => {
                    const ratio = image.naturalWidth / image.naturalHeight;
                    if (Number.isFinite(ratio) && ratio > 0) {
                        exitOnlyArrowRatios.set(src, ratio);
                        resize(ratio);
                    }
                });
                const cachedRatio = exitOnlyArrowRatios.get(src) ||
                    (image.complete && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 0);
                if (cachedRatio) resize(cachedRatio);
                frame._refreshArrowLayout = syncExitOnlyPanelWidth;
                return frame;
            };
            const makeText = (value, name) => {
                const el = document.createElement("span");
                el.className = `modernExitText modernExitText-${name}`;
                const displayedText = String(value).replace(/\\n/g, "\n");
                el.textContent = displayedText;
                if (displayedText.includes("\n")) el.classList.add("modernExitMultiline");
                if (variant === "boxed") {
                    el.classList.add(/[gjpqy]/.test(displayedText.split("\n").at(-1))
                        ? "modernExitHasDescender" : "modernExitNoDescender");
                }
                let font = typeof resolveTextFontFamilyForRender === "function"
                    ? resolveTextFontFamilyForRender(sign.exitTextFont || "Series E",
                        { backgroundColor: sign.exitBackgroundColor || "Yellow" }, panel)
                    : sign.exitTextFont || "Series E";
                if (isMotorwayFont(font)) font = getMotorwayFallbackFont(font);
                el.style.fontFamily = `"${String(font).replace(/["\\]/g, "")}"`;
                const gothic = /^Series\s(?:B|C|D|E|EEM|EM|F)\b/i.test(sign.exitTextFont || "Series E");
                el.style.fontSize = `${1.75 * Math.max(50, Math.min(100, Number(sign.exitTextSize) || 70)) / 100 * (gothic ? 1.2 : 1)}rem`;
                const letterSpacing = Number(sign.exitTextSpacing);
                el.style.letterSpacing = `${Number.isFinite(letterSpacing) ? letterSpacing : 0}em`;
                return el;
            };
            const makeColoredLane = (laneCount) => {
                const lane = document.createElement("div");
                lane.className = "modernExitColoredLane";
                const sequence = document.createElement("div");
                sequence.className = "modernExitSequence";
                sequence.style.setProperty("--exitOnlyArrowGap", `${spacing}rem`);
                const appendArrow = () => sequence.appendChild(makeArrow(variant === "boxed"));
                const appendGap = () => {
                    const gap = document.createElement("span");
                    gap.className = "modernExitArrowGap";
                    sequence.appendChild(gap);
                };
                const appendArrows = (number) => {
                    for (let i = 0; i < number; i++) {
                        if (i) appendGap();
                        appendArrow();
                    }
                };
                const makeTextSlot = (value, name) => {
                    const slot = document.createElement("span");
                    slot.className = "modernExitTextSlot";
                    slot.appendChild(makeText(value, name));
                    return slot;
                };
                const leftText = makeTextSlot(sign.exitOnlyLeftText ?? "EXIT", "left");
                const rightText = makeTextSlot(sign.exitOnlyRightText ?? "ONLY", "right");
                const combinedText = laneCount === 0 || (laneCount > 1 && laneCount % 2 === 0);
                const appendTexts = () => {
                    if (combinedText) {
                        const left = String(sign.exitOnlyLeftText ?? "EXIT");
                        const right = String(sign.exitOnlyRightText ?? "ONLY");
                        const joined = left + (left.length && right.length ? " " : "") + right;
                        sequence.appendChild(makeTextSlot(joined, "combined"));
                    } else {
                        sequence.append(leftText, rightText);
                    }
                };
                // A split exit's alignment moves the colored area as a unit. Its
                // text and arrows keep their normal order inside that area.
                const alignment = variant === "laneSplit" || laneCount > 1
                    ? "Center" : sign.exitArrowAlignment || "Center";
                sequence.dataset.arrowCount = String(laneCount);
                sequence.dataset.alignment = alignment.toLowerCase();
                if (laneCount === 1 && alignment === "Center") {
                    // Keep both words next to the arrow as the panel widens.
                    sequence.style.justifyContent = "center";
                    sequence.style.columnGap = "0.55rem";
                    for (const slot of [leftText, rightText]) {
                        slot.style.flex = "0 0 auto";
                        slot.style.width = "max-content";
                        slot.style.minWidth = "max-content";
                    }
                }
                if (laneCount === 0) {
                    appendTexts();
                } else if (alignment === "Left") {
                    appendArrows(laneCount);
                    appendTexts();
                } else if (alignment === "Right") {
                    appendTexts();
                    appendArrows(laneCount);
                } else if (laneCount === 1) {
                    sequence.appendChild(leftText);
                    appendArrow();
                    sequence.appendChild(rightText);
                } else if (laneCount % 2 === 0) {
                    appendArrows(laneCount / 2);
                    appendTexts();
                    appendArrows(laneCount / 2);
                } else {
                    appendArrows(Math.floor(laneCount / 2));
                    sequence.appendChild(leftText);
                    appendArrow();
                    sequence.appendChild(rightText);
                    appendArrows(Math.floor(laneCount / 2));
                }
                if (qcMarkerEnabled) {
                    const exitsLeft = variant === "laneSplit" ? sign.exitArrowAlignment === "Left" :
                        sign.arrowPosition === "Left" || angle > 180 || (fixed && sign.exitArrowFlip);
                    const side = variant === "laneSplit" ? (exitsLeft ? "Left" : "Right") :
                        QuebecExitMarker.side(qcMarker.tab, exitsLeft ? "Left" : "Right");
                    QuebecExitMarker.replaceExitText(sequence, ".modernExitTextSlot", makeQuebecMarker(side), side);
                }
                lane.appendChild(sequence);
                document.fonts?.ready?.then(syncExitOnlyPanelWidth);
                return lane;
            };

            arrowContElmt.classList.add("modernExitLayout");
            if (variant === "laneSplit") {
                const colored = makeColoredLane(count);
                const plain = document.createElement("div");
                plain.className = "modernExitPlainLane";
                if (count > 0) {
                    const plainArrow = makeArrow(true);
                    plainArrow.draggable = false;
                    plainArrow.addEventListener("click", (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (shouldDragPanelFromAccessory(panelElmt, event)) openStandardGuideArrowMenu();
                    });
                    plainArrow.addEventListener("pointerdown", (event) => {
                        if (event.button !== 0 || shouldDragPanelFromAccessory(panelElmt, event)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        suppressArrowBandClickUntil = performance.now() + 750;
                        const original = sign.exitSplitPlainArrowPosition;
                        const initialX = event.clientX;
                        const laneRect = plain.getBoundingClientRect();
                        const arrowRect = plainArrow.getBoundingClientRect();
                        const initialCenter = arrowRect.left + arrowRect.width / 2;
                        const scale = laneRect.width / (plain.offsetWidth || laneRect.width);
                        const wasDraggable = panelElmt.draggable;
                        panelElmt.draggable = false;
                        guideArrowPointerDragActive = true;
                        splitPlainArrowDragging = true;
                        plainArrow.setPointerCapture(event.pointerId);
                        let moved = false;
                        let position = original;
                        const move = (moveEvent) => {
                            if (moveEvent.pointerId !== event.pointerId) return;
                            moveEvent.preventDefault();
                            moveEvent.stopPropagation();
                            if (laneRect.width <= arrowRect.width) return;
                            if (!moved && Math.abs(moveEvent.clientX - initialX) > 3) {
                              moved = true;
                              window.SignMakerDragFeedback?.begin([plainArrow]);
                            }
                            if (!moved) return;
                            const rawCenter = Math.max(laneRect.left + arrowRect.width / 2,
                                Math.min(laneRect.right - arrowRect.width / 2,
                                    initialCenter + moveEvent.clientX - initialX));
                            const midpoint = laneRect.left + laneRect.width / 2;
                            const center = Math.abs(rawCenter - midpoint) <= 10 ? midpoint : rawCenter;
                            position = (center - laneRect.left) / laneRect.width;
                            plainArrow.style.left = `${(center - laneRect.left) / (scale || 1)}px`;
                            plainArrow.style.transform = "translate(-50%, -50%)";
                        };
                        const restore = () => {
                            window.SignMakerDragFeedback?.end();
                            window.removeEventListener("pointermove", move, true);
                            window.removeEventListener("pointerup", finish, true);
                            window.removeEventListener("pointercancel", cancel, true);
                            plainArrow.removeEventListener("lostpointercapture", cancel);
                            panelElmt.draggable = wasDraggable;
                            guideArrowPointerDragActive = false;
                            splitPlainArrowDragging = false;
                            suppressArrowBandClickUntil = performance.now() + 750;
                        };
                        const finish = (upEvent) => {
                            if (upEvent.pointerId !== event.pointerId) return;
                            upEvent.preventDefault();
                            upEvent.stopPropagation();
                            move(upEvent);
                            restore();
                            if (moved && position != null) {
                                runWithUndo(() => {
                                    sign.exitSplitPlainArrowPosition = position;
                                });
                                document.dispatchEvent(new CustomEvent("signmaker:split-arrow-moved"));
                            }
                            else selectRenderedPanelArea({ panelIndex: index, menu: "guideArrows",
                                guideMode: "standard", suppressRedraw: true });
                        };
                        const cancel = (cancelEvent) => {
                            if (cancelEvent.pointerId !== event.pointerId) return;
                            cancelEvent.stopPropagation();
                            restore();
                            syncSplitExitLanePlacement();
                        };
                        window.addEventListener("pointermove", move, true);
                        window.addEventListener("pointerup", finish, true);
                        window.addEventListener("pointercancel", cancel, true);
                        plainArrow.addEventListener("lostpointercapture", cancel);
                    });
                    plain.appendChild(plainArrow);
                }
                const coloredLeft = sign.exitArrowAlignment === "Left";
                arrowContElmt.appendChild(coloredLeft ? colored : plain);
                arrowContElmt.appendChild(coloredLeft ? plain : colored);
                colored.classList.add(coloredLeft ? "onLeft" : "onRight");
                colored.style.borderTopWidth = sign.exitTopBorder ? borderWidth : "0";
            } else {
                arrowContElmt.appendChild(makeColoredLane(count));
            }
            syncExitOnlyPanelWidth();
        } else if ("Side Left" == guideArrow) {
            signElmt.classList.add("hasSideGuideArrow", "hasSideLeftGuideArrow");
            signHolderElmt.classList.add("hasSideGuideArrow", "hasSideLeftGuideArrow");
            sideLeftArrowElmt.style.display = "block";
        } else if ("Side Right" == guideArrow) {
            signElmt.classList.add("hasSideGuideArrow", "hasSideRightGuideArrow");
            signHolderElmt.classList.add("hasSideGuideArrow", "hasSideRightGuideArrow");
            sideRightArrowElmt.style.display = "block";
        } else if ("None" != guideArrow) {
              signElmt.style.borderBottomLeftRadius = "0";
              signElmt.style.borderBottomRightRadius = "0";
              signElmt.style.borderBottomWidth = "0";
              signElmt.style.width = "100%";
              guideArrowsElmt.style.display = "block";
              guideArrowsElmt.style.visibility = "visible";
              if (
                  "Exit Only" == guideArrow ||
                  "Split Exit Only" == guideArrow ||
                  "Half Exit Only" == guideArrow
                  ) {
                      if (
                          panel.sign.secondExitOnly == true ||
                          guideArrow == "Half Exit Only"
                          ) {
                              if (guideArrow == "Exit Only") {
                                  guideArrowsElmt.className += " new";
                                  arrowContElmt.className += " new";
                              }
                              if (guideArrow == "Half Exit Only") {
                                  path.classList.add("new2");
                                  arrowContElmt.classList.add("new2", "halfExitWrapper");

                                  arrowContElmt.style.justifyContent = "stretch";
                                  arrowContElmt.style.gap = "0";
                                  arrowContElmt.style.width = "max-content";
                                  arrowContElmt.style.minWidth = "100%";

                                  guideArrowsElmt.style.width = "max-content";
                                  guideArrowsElmt.style.minWidth = "100%";

                                  signCont.style.width = "max-content";
                              }
                              guideArrowsElmt.style.display = "flex";
                          }
                      
                      if (panel.sign.secondExitOnly && guideArrow == "Exit Only") {
                          applyGuideArrowVerticalSpacing(path);
                      }
                      
                      /*
                       
                       if (panel.sign.advisoryMessage) {
                       actionMessageElmt.style.fontFamily = "Series E";
                       }
                       
                       */
                      
                      // Interlase arrows and the words EXIT and ONLY, ensuring
                      //   EXIT ONLY is centered between all the arrows.
                      if (
                          panel.sign.guideArrowLanes == 0 &&
                          panel.sign.advisoryMessage == true
                          ) {
                              const actionMessage = document.createElement("span");
                              actionMessage.className = "exitOnlyText";
                              actionMessage.appendChild(
                                                        document.createTextNode(panel.sign.advisoryText)
                                                        );
                              path.appendChild(actionMessage);
                          } else {
                              
                              const exitOnlyLabelLeft = (typeof panel.sign.exitOnlyLeftText === "string" ? panel.sign.exitOnlyLeftText : "EXIT").trim();
                              
                              const exitOnlyLabelRight = (typeof panel.sign.exitOnlyRightText === "string" ? panel.sign.exitOnlyRightText : "ONLY").trim();
                              
                              const exitOnlyLabelFull = [exitOnlyLabelLeft, exitOnlyLabelRight]
                              .filter((text) => text && text.length > 0)
                              .join(" ")
                              .trim();
                              const isSplitExitOnly = guideArrow == "Split Exit Only";
                              const shouldRenderLabel = (text) =>
                              !(panel.sign.showExitOnly == false &&
                                isSplitExitOnly &&
                                (!text || text.length === 0));
                              for (
                                   let arrowIndex = 0, length = panel.sign.guideArrowLanes;
                                   arrowIndex < length;
                                   arrowIndex++
                                   ) {
                                       // Evens
                                       if (length % 2 == 0) {
                                           if (arrowIndex == Math.floor(length / 2)) {
                                               if (length == 2 && guideArrow == "Exit Only") {
                                               } else {
                                                   if (shouldRenderLabel(exitOnlyLabelFull)) {
                                                       const textExitOnlySpanElmt = document.createElement("span");
                                                       if (panel.sign.showExitOnly == false) {
                                                           textExitOnlySpanElmt.appendChild(
                                                                                            document.createTextNode(exitOnlyLabelFull)
                                                                                            );
                                                           
                                                           var bonus = "";
                                                           
                                                           if (guideArrow == "Split Exit Only") {
                                                               bonus = " yellowElmt";
                                                           }
                                                           
                                                           textExitOnlySpanElmt.className = "exitOnlyText" + bonus;
                                                           applyExitOnlyTextSizing(textExitOnlySpanElmt);
                                                       } else {
                                                           textExitOnlySpanElmt.appendChild(
                                                                                            document.createTextNode("Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬ Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬")
                                                                                            );
                                                           textExitOnlySpanElmt.className = "exitOnlyText";
                                                           applyExitOnlyTextSizing(textExitOnlySpanElmt);
                                                       }
                                                       path.appendChild(textExitOnlySpanElmt);
                                                   }
                                                   
                                                   if (guideArrow == "Split Exit Only") {
                                                       path.appendChild(
                                                                        createArrowElmt(
                                                                                        panel.sign.exitguideArrows.split(":")[1],
                                                                                        "MainArrows!ExitOnly"
                                                                                        )
                                                                        );
                                                   } else {
                                                       path.appendChild(
                                                                        createArrowElmt(panel.sign.exitguideArrows.split(":")[1])
                                                                        );
                                                   }
                                                   
                                                   if (arrowIndex + 1 < length && length != 2) {
                                                       const space = document.createElement("span");
                                                       space.className = "exitOnlySpace";
                                                       path.appendChild(space);
                                                   }
                                               }
                                           } else if (
                                                      length == 2 &&
                                                      guideArrow == "Exit Only"
                                                      ) {
                                                          let arrowEl1 = createArrowElmt(
                                                                                         panel.sign.exitguideArrows.split(":")[1]
                                                                                         );
                                                          let arrowEl2 = createArrowElmt(
                                                                                         panel.sign.exitguideArrows.split(":")[1]
                                                                                         );
                                                          
                                                          let fullTextEl = null;
                                                          if (shouldRenderLabel(exitOnlyLabelFull)) {
                                                              fullTextEl = document.createElement("span");
                                                              if (panel.sign.showExitOnly == false) {
                                                                  fullTextEl.appendChild(
                                                                                         document.createTextNode(exitOnlyLabelFull)
                                                                                         );
                                                              } else {
                                                                  fullTextEl.appendChild(
                                                                                         document.createTextNode("Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬ Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬")
                                                                                         );
                                                              }
                                                              fullTextEl.className = "exitOnlyText exitOnlyTextFull";
                                                              applyExitOnlyTextSizing(fullTextEl);
                                                          }
                                                          
                                                          if (arrowEl1) path.appendChild(arrowEl1);
                                                          if (fullTextEl) path.appendChild(fullTextEl);
                                                          if (arrowEl2) path.appendChild(arrowEl2);
                                                          
                                                      } else {
                                                          if (guideArrow == "Split Exit Only") {
                                                              path.appendChild(
                                                                               createArrowElmt(
                                                                                               panel.sign.exitguideArrows.split(":")[1],
                                                                                               "MainArrows!ExitOnly"
                                                                                               )
                                                                               );
                                                          } else {
                                                              path.appendChild(
                                                                               createArrowElmt(panel.sign.exitguideArrows.split(":")[1])
                                                                               );
                                                          }
                                                          
                                                          if (
                                                              arrowIndex + 1 < length &&
                                                              arrowIndex + 1 != Math.ceil(length / 2) &&
                                                              length != 2
                                                              ) {
                                                                  const space = document.createElement("span");
                                                                  space.className = "exitOnlySpace";
                                                                  path.appendChild(space);
                                                              }
                                                      }
                                       } else {
                                           // Odds
                                           if (arrowIndex == Math.floor(length / 2)) {
                                               let leftTextEl = null;
                                               if (shouldRenderLabel(exitOnlyLabelLeft)) {
                                                   leftTextEl = document.createElement("span");
                                                   if (panel.sign.showExitOnly == false) {
                                                       leftTextEl.appendChild(
                                                                              document.createTextNode(exitOnlyLabelLeft)
                                                                              );
                                                       
                                                       var bonus = "";
                                                       
                                                       if (guideArrow == "Split Exit Only") {
                                                           bonus = " yellowElmt";
                                                       }
                                                       
                                                       leftTextEl.className = "exitOnlyText" + bonus;
                                                       applyExitOnlyTextSizing(leftTextEl);
                                                   } else {
                                                       leftTextEl.appendChild(
                                                                              document.createTextNode("Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬")
                                                                              );
                                                       leftTextEl.className = "exitOnlyText";
                                                       applyExitOnlyTextSizing(leftTextEl);
                                                   }
                                               }
                                               
                                               let arrowEl = null;
                                               if (guideArrow == "Split Exit Only") {
                                                   arrowEl = createArrowElmt(
                                                                             panel.sign.exitguideArrows.split(":")[1],
                                                                             "MainArrows!ExitOnly"
                                                                             );
                                               } else {
                                                   arrowEl = createArrowElmt(
                                                                             panel.sign.exitguideArrows.split(":")[1]
                                                                             );
                                               }
                                               
                                               let rightTextEl = null;
                                               if (shouldRenderLabel(exitOnlyLabelRight)) {
                                                   rightTextEl = document.createElement("span");
                                                   if (panel.sign.showExitOnly == false) {
                                                       rightTextEl.appendChild(
                                                                               document.createTextNode(exitOnlyLabelRight)
                                                                               );
                                                       
                                                       var bonus = "";
                                                       
                                                       if (guideArrow == "Split Exit Only") {
                                                           bonus = " yellowElmt";
                                                       }
                                                       
                                                       rightTextEl.className = "exitOnlyText" + bonus;
                                                       applyExitOnlyTextSizing(rightTextEl);
                                                   } else {
                                                       rightTextEl.appendChild(
                                                                               document.createTextNode("Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬Ã¢ â‚¬")
                                                                               );
                                                       rightTextEl.className = "exitOnlyText";
                                                       applyExitOnlyTextSizing(rightTextEl);
                                                   }
                                               }
                                               
                                               const isExitOnlySingle =
                                                   guideArrow == "Exit Only" && length == 1;

                                               const arrowPos = isExitOnlySingle
                                                   ? (sign.arrowPosition || "Middle").toLowerCase()
                                                   : "middle";

                                               if (arrowPos === "left") {
                                                   if (arrowEl) path.appendChild(arrowEl);
                                                   if (leftTextEl) path.appendChild(leftTextEl);
                                                   if (rightTextEl) path.appendChild(rightTextEl);
                                               } else if (arrowPos === "right") {
                                                   if (leftTextEl) path.appendChild(leftTextEl);
                                                   if (rightTextEl) path.appendChild(rightTextEl);
                                                   if (arrowEl) path.appendChild(arrowEl);
                                               } else {
                                                   if (leftTextEl) path.appendChild(leftTextEl);
                                                   if (arrowEl) path.appendChild(arrowEl);
                                                   if (rightTextEl) path.appendChild(rightTextEl);
                                               }
                                           } else if (arrowIndex == Math.ceil(length / 2)) {
                                               if (guideArrow == "Split Exit Only") {
                                                   path.appendChild(
                                                                    createArrowElmt(
                                                                                    panel.sign.exitguideArrows.split(":")[1],
                                                                                    "MainArrows!ExitOnly"
                                                                                    )
                                                                    );
                                               } else {
                                                   path.appendChild(
                                                                    createArrowElmt(panel.sign.exitguideArrows.split(":")[1])
                                                                    );
                                               }
                                               
                                               if (
                                                   arrowIndex + 1 < length &&
                                                   arrowIndex + 1 != Math.floor(length / 2) &&
                                                   length != 2
                                                   ) {
                                                       const space = document.createElement("span");
                                                       space.className = "exitOnlySpace";
                                                       path.appendChild(space);
                                                   }
                                           } else {
                                               if (guideArrow == "Split Exit Only") {
                                                   path.appendChild(
                                                                    createArrowElmt(
                                                                                    panel.sign.exitguideArrows.split(":")[1],
                                                                                    "MainArrows!ExitOnly"
                                                                                    )
                                                                    );
                                               } else {
                                                   path.appendChild(
                                                                    createArrowElmt(panel.sign.exitguideArrows.split(":")[1])
                                                                    );
                                               }
                                               
                                               if (
                                                   arrowIndex + 1 < length &&
                                                   arrowIndex + 1 != Math.floor(length / 2) &&
                                                   length != 2
                                                   ) {
                                                       const space = document.createElement("span");
                                                       space.className = "exitOnlySpace";
                                                       path.appendChild(space);
                                                   }
                                           }
                                       }
                                   }
                          }
                  } else {
                      arrowContElmt.classList.remove("hideExitOnlyArrows");
                      guideArrowsElmt.style.paddingTop = resolvedGuideArrowSpacing + "rem";
                      guideArrowsElmt.style.paddingBottom = resolvedGuideArrowSpacing + "rem";
                      for (
                           let arrowIndex = 0, length = panel.sign.guideArrowLanes;
                           arrowIndex < length;
                           arrowIndex++
                           ) {
                               const guideArrowType = guideArrow
                               .split(":")[0]
                               .toLowerCase()
                               .replace(/ /g, "");
                               
                               if (arrowIndex % 2 == 0) {
                                   arrowContElmt.insertBefore(
                                                              createArrowElmt(
                                                                              guideArrow.split(":")[1],
                                                                              "MainArrows",
                                                                              "arrow",
                                                                              guideArrowType
                                                                              ),
                                                              arrowContElmt.childNodes[0]
                                                              );
                               } else {
                                   arrowContElmt.appendChild(
                                                             createArrowElmt(
                                                                             guideArrow.split(":")[1],
                                                                             "MainArrows",
                                                                             "arrow",
                                                                             guideArrowType
                                                                             )
                                                             );
                               }
                           }
                  }
          }

          syncStandardGuideArrowSubpanelWidth();
          if (!warningDiamond) syncWidenedSubpanelFill();

          // Bottom Symbols
          
          if (!warningDiamond && panel.sign.oSNum != "" && panel.sign.otherSymbol != "None") {
              signElmt.style.borderBottomLeftRadius = "0";
              signElmt.style.borderBottomRightRadius = "0";
              signElmt.style.borderBottomWidth = "0";
              guideArrowsElmt.style.display = "block";
              guideArrowsElmt.style.visibility = "visible";
              oSNumElmt.style.visibility = "visible";
              oSNumElmt.className = `oSNum`;
              oSNumElmt.appendChild(document.createTextNode(panel.sign.oSNum));
              switch (panel.sign.oSNum.length) {
                  case 1:
                      oSNumElmt.className += " short";
                      break;
                  case 2:
                      oSNumElmt.className += " short";
                      break;
                  case 3:
                      oSNumElmt.className += " three";
                      break;
                  case 5:
                      oSNumElmt.className += " five";
                      break;
                  default:
                      oSNumElmt.className += " three";
                      break;
              }
          } else {
              otherSymbolsElmt.style.display = "none";
          }
          
          switch (warningDiamond ? "None" : panel.sign.otherSymbol) {
              case "Quebec-Style Exit Marker": //Fallthrough
              case "Quebec-Left":
                  const markerElmt = document.createElement("object");
                  markerElmt.className = "markerImg";
                  markerElmt.type = "image/svg+xml";
                  markerElmt.data = "img/other-symbols/QC-Exit.svg";
                  if (panel.sign.otherSymbol == "Quebec-Left") {
                      otherSymbolsElmt.className += " left";
                  }
                  otherSymbolsElmt.appendChild(markerElmt);
              default:
          }
          if (qcMarkerEnabled) {
            if (path && sign.arrowMode !== "apl") {
              const fallback = sign.arrowPosition === "Left" ? "Left" : "Right";
              const side = guideArrow === "Half Exit Only" ? fallback :
                QuebecExitMarker.side(qcMarker.tab, fallback);
              path.style.setProperty("--qc-lane-marker-width", QuebecExitMarker.width(qcMarker.tab) + "rem");
              QuebecExitMarker.replaceExitText(path, ".exitOnlyText", makeQuebecMarker(side), side);
            } else if (!guideArrowsElmt.classList.contains("modernExitOnly")) {
              const arrows = sign.arrowMode !== "apl"
                ? [...arrowContElmt.querySelectorAll(".standardGuideArrowFrame, img.arrow")]
                : [];
              const fallback = [sign.standardArrowPosition, sign.standardArrowAlignment, sign.arrowPosition,
                guideArrow].some(value => value === "Left" || value === "Side Left")
                ? "Left" : "Right";
              if (arrows.length > 1) {
                const marker = makeQuebecMarker(QuebecExitMarker.side(qcMarker.tab, fallback));
                const rightArrow = arrows[Math.ceil(arrows.length / 2)];
                const gap = rightArrow.previousElementSibling;
                if (gap?.classList.contains("standardGuideArrowGap")) {
                  gap.classList.add("qcStandardArrowGap");
                  gap.append(marker);
                } else {
                  rightArrow.before(marker);
                }
              } else if (arrows.length === 1) {
                const side = QuebecExitMarker.side(qcMarker.tab, fallback);
                const marker = makeQuebecMarker(side);
                const row = document.createElement("div");
                row.className = "qcStandardArrowRow";
                arrowContElmt.before(row);
                if (side === "Left") row.append(marker, arrowContElmt);
                else row.append(arrowContElmt, marker);
              } else if (signElmt.classList.contains("hasSideGuideArrow")) {
                appendQuebecFooter(QuebecExitMarker.side(qcMarker.tab, fallback));
              } else {
                appendQuebecFooter();
              }
              syncStandardGuideArrowSubpanelWidth();
              syncWidenedSubpanelFill();
            }
          }

          // APL Arrows Rendering
          // aplArrows is already defined above
            if (arrowMode === "apl" && aplArrows.length > 0) {
                signElmt.style.removeProperty("border-bottom-width");
                signElmt.style.removeProperty("width");
            }

          // CSSOM normalizes an assigned "0" width to "0px". The former
          // string comparison skipped the seam fix for every modern band.
          if (signElmt.style.borderBottomWidth &&
              parseFloat(signElmt.style.borderBottomWidth) === 0) {
              signCont.classList.add("hasBottomGuideArrows");
              // Full exit tabs can apply an important border-radius shorthand
              // to the sign. Keep the seam square so its side border reaches
              // the guide band without curving away at either edge.
              signElmt.style.setProperty("border-bottom-left-radius", "0", "important");
              signElmt.style.setProperty("border-bottom-right-radius", "0", "important");
          }
          
          window.CaliforniaExit?.mount(panelElmt, panel, caStyleExitTabs);
          if (firstExitTab) firstExitTab.dataset.panelWidthSource = "";
          syncExitTabFaceWidth(panelElmt);

          adoptNearbyExitTabAnchors(panelElmt, panel);
          exitTabAnchorsReady = true;
          applyRenderedExitTabAnchors(panelElmt, panel);
          
          refreshDynamicPanelBorders(panelElmt);
          }
      retainRenderedArrows(panelContainerElmt, previousArrowFrames);
      panelContainerElmt.querySelectorAll(".panel[data-panel-index]").forEach((panelElmt) => {
        const panel = post.panels[Number(panelElmt.dataset.panelIndex)];
        if (panel) {
          applyRenderedExitTabAnchors(panelElmt, panel);
          watchRenderedExitTabAnchors(panelElmt, panel);
          schedulePanelBorderGradientUpdate(panelElmt);
          if (!panel.warningDiamond) window.CaliforniaExit?.mount(panelElmt, panel);
          VmsPanel.mount(panelElmt);
          window.VmsElement?.mount(panelElmt);
        }
      });
      if (fdotSupport) fdot.render(post, postContainerElmt, panelContainerElmt);
      scheduleAlignmentGuideUpdate(postContainerElmt, panelContainerElmt);
      }
      
      watchRuralPostLayout();
      schedulePostViewportLayoutUpdate();
    
    // end of redraw //

  const initializeVmsRendering = () => {
    window.VmsElement.setProviders(getSafeExportFontEmbedCSS, async (screen, options) =>
      (await loadImageExportLibrary()).toCanvas(screen, options));
    VmsPanel.setFontProvider((root) => getSafeExportFontEmbedCSS(root));
    VmsPanel.setCaptureProvider(async (screen, options) => {
      const panel = screen.closest(".panel");
      const captureClone = panel ? createStaticExportClone(panel) : null;
      const source = captureClone?.node.querySelector(".signContainer");
      if (!source) {
        captureClone?.cleanup();
        throw new Error("Unable to prepare an isolated VMS capture.");
      }
      source.dataset.vmsCaptureSource = "true";
      let restore = () => {};
      try {
        restore = materializeExportBannerFirstLetters(source);
        await waitForImagesInElement(source);
        const htmlToImage = await loadImageExportLibrary();
        return await htmlToImage.toCanvas(source, options);
      } finally {
        restore();
        captureClone?.cleanup();
      }
    });
  };

  const downloadCustomShieldPNG = async (stage, name) => {
    // Keep an independent copy in the preview's styling context. The
    // displayed variant can change while fonts and artwork are being loaded.
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:100%;top:0;width:max-content;pointer-events:none";
    host.setAttribute("aria-hidden", "true");
    const capture = stage.cloneNode(true);
    capture.style.transform = "none";
    const image = capture.querySelector(".shieldImg");
    image.loading = "eager";
    host.append(capture);
    stage.after(host);
    try {
      await inlineExportResources(capture);
      await waitForImagesInElement(capture);
      if (!image.naturalWidth) throw new Error("The shield artwork could not be loaded.");
      const fontsCSS = await getSafeExportFontEmbedCSS(capture);
      await document.fonts?.ready;

      const shell = capture.querySelector(".customShieldMakerShieldShell");
      const route = shell.querySelector(".routeNumber:not([hidden])");
      const artwork = shell.getBoundingClientRect();
      const label = route?.getBoundingClientRect() || artwork;
      const { width: cssWidth, height: cssHeight } = getComputedStyle(shell);
      const width = parseFloat(cssWidth);
      const height = parseFloat(cssHeight);
      if (!width || !height) throw new Error("The shield preview is unavailable.");
      const scaleX = artwork.width / width;
      const scaleY = artwork.height / height;
      const left = Math.max(0, (artwork.left - label.left) / scaleX);
      const top = Math.max(0, (artwork.top - label.top) / scaleY);
      const right = Math.max(0, (label.right - artwork.right) / scaleX);
      const bottom = Math.max(0, (label.bottom - artwork.bottom) / scaleY);
      const exportWidth = Math.ceil(width + left + right);
      const exportHeight = Math.ceil(height + top + bottom);
      Object.assign(shell.style, { position: "absolute", width: cssWidth, height: cssHeight,
        left: `${left}px`, top: `${top}px` });
      Object.assign(capture.style, { width: `${exportWidth}px`, height: `${exportHeight}px` });

      const { pngDataUrl } = await renderExportImage(capture, {
        width: exportWidth,
        height: exportHeight,
        backgroundColor: "transparent",
        fontEmbedCSS: fontsCSS,
      }, false);
      await downloadRasterImage(await dataUrlToBlob(pngDataUrl, "image/png"), name);
    } finally {
      host.remove();
    }
  };

  // Expose necessary variables and functions to formHandler
    const exposeToFormHandler = {
        downloadCustomShieldPNG,
        getActiveBlockElements,
        getActiveGroupElement,
        getGroupEditingPath: () => currentlyEditingGroupPath.map(segment => ({ ...segment })),
        enterGroupElement,
        exitGroupElement,
        getActiveTableContext,
        selectTableCell,
        editTableStructure: action => runWithUndo(() => editTableStructure(action)),
        setTableCellProperty: (key, value) => runWithUndo(() => setTableCellProperty(key, value)),
        groupSelectedBlockElements: (...args) => runWithUndo(() => groupSelectedBlockElements(...args)),
        ungroupSelectedBlockElement: (...args) => runWithUndo(() => ungroupSelectedBlockElement(...args)),
        addHeaderFooter: (placement, color) => {
          if (formHandler.blockHighwayOnlyFeature("Adding a header or footer")) return;
          return runWithUndo(() => addHeaderFooterRows(getActiveBlockElements(), placement, color));
        },

        getCurrentPanel,
        normalizeSelectionForCurrentPost,
        getCurrentSubPanel,
        getPanelContrastColor: () => getExitOnlyContrastColor(getResolvedCssColorValue(getCurrentPanel()?.color) || "var(--green)"),
        getCurrentBlockRows,
        getCurrentBlockElem,
        getPost: () => post,
        getCurrentStackedPanelInfo,
        moveStackedPanel,
        setStackedPanelSpacing,
        setStackedPanelMatchWidth,
        checkSpecialShield,
        redraw,
        schedulePostViewportLayoutUpdate,
        setSelectedRow,
        setSelectedControlElem,
        setSelectedRowAndBlock,
        replaceControlElemTypeAt,
        delRow,
        delControlElem,
        copySubpanelClipboard,
        cutSubpanelClipboard,
        pasteSubpanelClipboard,
        hasSubpanelClipboard,
        beginUndoableChange,
        endUndoableChange,
        undo,

        newControlElem: (...args) => runWithUndo(() => newControlElem(...args)),
        moveControlElem: (...args) => runWithUndo(() => moveControlElem(...args)),
        moveRow: (...args) => runWithUndo(() => moveRow(...args)),
        changeEditingPanel,
        movePanel: (...args) => runWithUndo(() => movePanel(...args)),
        newPanel: (...args) => runWithUndo(() => newPanel(...args)),
        duplicatePanel: (...args) => runWithUndo(() => duplicatePanel(...args)),
        deletePanel: (...args) => runWithUndo(() => deletePanel(...args)),
        togglePanelHidden,
        changeEditingSubPanel,
        addSubPanel: (...args) => runWithUndo(() => addSubPanel(...args)),
        removeSubPanel: (...args) => runWithUndo(() => removeSubPanel(...args)),
        duplicateSubPanel: (...args) => runWithUndo(() => duplicateSubPanel(...args)),
        moveSubPanel,
        changeEditingExitTab,
        newExitTab: (...args) => runWithUndo(() => newExitTab(...args)),
        duplicateExitTab: (...args) => runWithUndo(() => duplicateExitTab(...args)),
        removeExitTab,
        moveExitTab: (...args) => runWithUndo(() => moveExitTab(...args)),
        moveNestedExitTab: (...args) => runWithUndo(() => moveNestedExitTab(...args)),
        moveExitTabWithinRow: (...args) => runWithUndo(() => moveExitTabWithinRow(...args)),
        newNestExitTab: (...args) => runWithUndo(() => newNestExitTab(...args)),
        deleteNestExitTab: (...args) => runWithUndo(() => deleteNestExitTab(...args)),
        setPanelSpacing: setPanelSpacing,
        setSubpanelGap,
        setSubpanelDividerVisible,
        isSubpanelDividerVisible,
        canUseAplEdgeExitTab,
        getAPLSubpanelGroups: getAPLSubpanelGroupsForCurrentPanel,
        duplicateBlockIntoNewRow: (...args) =>
        runWithUndo(() => duplicateBlockIntoNewRow(...args)),
        deleteShield: (...args) => runWithUndo(() => deleteShield(...args)),
        duplicateShield: (...args) => runWithUndo(() => duplicateShield(...args)),
        addAPLArrow: (...args) => runWithUndo(() => addAPLArrow(...args)),
        removeAPLArrow: (...args) => runWithUndo(() => removeAPLArrow(...args)),
        selectAPLArrow,
        updateAPLArrowType: (...args) => runWithUndo(() => updateAPLArrowType(...args)),
        toggleAPLArrowFlip: (...args) => runWithUndo(() => toggleAPLArrowFlip(...args)),
        addAPLDivider: (...args) => runWithUndo(() => addAPLDivider(...args)),
        setAPLGroupedWithDivider: () => {},
        setAPLExitOnly,
        setAPLExitOnlyMergeAdjacent,
        setAPLLayoutSetting,
        setAPLExitOnlyTextSetting,
        setAPLArrowSpacing,
        setAPLArrowBeforeSpacing,
        setAPLArrowSize,
        moveAPLArrow,
        removeAPLArrowAt,
        initializeAPLArrowsForCurrentPanel,
        setCurrentPanelArrowMode,
        addDiagrammaticSubpanel: bounds => {
          if (formHandler.blockHighwayOnlyFeature("Placing a subpanel")) return;
          return runWithUndo(() => window.SignMakerSpecialPanelLayout.addSubpanel({
            sign: getCurrentPanel()?.sign, bounds, panelIndex: currentlySelectedPanelIndex,
            selectRenderedPanelArea, updateForm: formHandler.updateForm, redraw, clamp
          }));
        },
        editRoundabout: change => runWithUndo(() => window.SignMakerSpecialPanelLayout.editModel(
          getCurrentPanel()?.sign, "roundabout", change, formHandler.updateForm, redraw
        )),
        editRoundaboutDestination: subPanelIndex => {
          if(![0,1,2].includes(subPanelIndex))return;
          selectRenderedPanelArea({panelIndex:currentlySelectedPanelIndex,subPanelIndex,menu:'subpanel'});
        },
        editDiagrammatic: (change, {redraw: shouldRedraw = true} = {}) => runWithUndo(() =>
          window.SignMakerSpecialPanelLayout.editModel(getCurrentPanel()?.sign, "diagrammatic", change,
            formHandler.updateForm, redraw, shouldRedraw)),
        addAPLSubPanelLeftAndOpen,
        addAPLSubPanelRightAndOpen,
      vars: {
        get currentlySelectedPanelIndex() {
          return currentlySelectedPanelIndex;
        },
        get currentlySelectedSubPanelIndex() {
          return currentlySelectedSubPanelIndex;
        },
        get currentlySelectedExitTabIndex() {
          return currentlySelectedExitTabIndex;
        },
        get currentlySelectedNestedExitTabIndex() {
          return currentlySelectedNestedExitTabIndex;
        },
        get currentlySelectedRowIndex() {
          return currentlySelectedRowIndex;
        },
        get currentlySelectedBlockIndex() {
          return currentlySelectedBlockIndex;
        },
        get currentlySelectedAPLArrowIndex() {
          return currentlySelectedAPLArrowIndex;
        },
      },
    };
    
  const getPost = function () {
    return post;
  };

  const setPost = function (newPost, selection, {skipUi=false}={}) {
    if (newPost !== post) clearedWorkspaceSignature = null;
    post = newPost;
    if (!post) {
      return;
    }
    if (typeof post.panelSpacing !== "number" || post.panelSpacing < 0) {
      post.panelSpacing = getDefaultPanelSpacing();
    }
    post.thickness = post.normalizeThickness(post.thickness);
    resetGroupEditing();
    if (selection) applySelectionSnapshot(selection);
    else { currentlySelectedPanelIndex=0; currentlySelectedSubPanelIndex=0; currentlySelectedRowIndex=0; currentlySelectedBlockIndex=0; }
    normalizeSelectionForCurrentPost();
    if (!skipUi) { formHandler.updateForm(); redraw(); }
      saveAppState();
  };

  const addElementTypes = (obj, visited = new WeakSet()) => {
    if (!obj || typeof obj !== "object" || visited.has(obj)) {
      return;
    }

    visited.add(obj);

    if (Array.isArray(obj)) {
      obj.forEach((item) => addElementTypes(item, visited));
      return;
    }

    if (Control.prototype.blockToClassElems) {
      try {
        const elemType = Control.prototype.blockToClassElems.getElem?.(obj);
        if (elemType) {
          obj._elementType = elemType;
        }
      } catch (error) {
        // Not a Control element instance.
      }
    }

    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key) && key !== "_elementType") {
        addElementTypes(obj[key], visited);
      }
    }
  };

const removeElementTypes = (obj, visited = new WeakSet()) => {
    if (!obj || typeof obj !== "object" || visited.has(obj)) {
      return;
    }

    visited.add(obj);

    if (Array.isArray(obj)) {
      obj.forEach((item) => removeElementTypes(item, visited));
      return;
    }

    if (obj._elementType) {
      delete obj._elementType;
    }

    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        removeElementTypes(obj[key], visited);
      }
    }
  };

const serializePostWithElementTypes = (space) => {
    addElementTypes(post);
    try {
      return JSON.stringify(post, null, space);
    } finally {
      removeElementTypes(post);
    }
  };

  // Template management functions
  let isSessionPersisting = false;
  let templatePanelDragState = null;
  let pendingTemplateEditorUiState = null;
  let templateDB = null;
  let defaultTemplatesPromise = null;
  let activeTemplateEditor = null;
  const TEMPLATE_LOAD_WARNING_STORAGE_KEY = "signMaker.templateLoadWarning";
  const DEFAULT_TEMPLATE_DATE = "2026-08-24T00:00:00.000Z";
  const DEFAULT_TEMPLATE_DEFINITIONS = [
    {
      id: "default-simple-exit",
      name: "Simple Exit",
      build: buildSimpleExitTemplate,
      document: "simple_exit",
      presetRevision: 1,
    },
    {
      id: "default-mileage-sign",
      name: "Mileage Sign",
      build: buildMileageTemplate,
      document: "mileage_sign",
      presetRevision: 1,
    },
    {
      // mile_marker.json holds both panels: the base is the first, each variant names its own.
      id: "default-mile-marker",
      name: "Mile Marker",
      document: "mile_marker",
      presetRevision: 1,
      panel: 0,
      baseName: "Enhanced",
      variants: [{ id: "standard", name: "Standard", panel: 1 }],
    },
    {
      id: "default-tolled-exit",
      name: "Tolled Exit",
      build: buildTolledExitTemplate,
    },
    {
      id: "default-control-cities-advance-junction",
      name: "Control Cities Advance Junction",
      build: buildControlCitiesAdvanceJunctionTemplate,
    },
    { id: "default-standard-apl", name: "Standard APL", document: "standard_apl", presetRevision: 1 },
    { id: "default-vms", name: "VMS", document: "vms", presetRevision: 1 },
  ];

  let presetDocumentsPromise;
  const loadPresetDocuments = () => {
    if (window.SignMakerPresetTemplates) return Promise.resolve(window.SignMakerPresetTemplates);
    if (!presetDocumentsPromise) {
      presetDocumentsPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = new URL("js/PresetTemplates.js", document.baseURI).href;
        script.onload = () => window.SignMakerPresetTemplates
          ? resolve(window.SignMakerPresetTemplates) : reject(new Error("Preset documents are missing."));
        script.onerror = () => { script.remove(); reject(new Error("Unable to load preset documents.")); };
        document.head.appendChild(script);
      }).catch(error => { presetDocumentsPromise = null; throw error; });
    }
    return presetDocumentsPromise;
  };

  const initTemplateDB = async function () {
    if (!templateDB) {
      templateDB = new IndexDB();
      await templateDB.dbInitialized;
    }
    return templateDB;
  };

  const getTemplateLoadWarningEnabled = function () {
    try {
      return window.localStorage.getItem(TEMPLATE_LOAD_WARNING_STORAGE_KEY) === "true";
    } catch (error) {
      return false;
    }
  };

  const setTemplateLoadWarningEnabled = function (enabled) {
    try {
      window.localStorage.setItem(
        TEMPLATE_LOAD_WARNING_STORAGE_KEY,
        enabled ? "true" : "false"
      );
    } catch (error) {
      console.warn("Unable to save template load warning setting", error);
    }
  };

  const cloneTemplateValue = (value) => JSON.parse(JSON.stringify(value));

  const createDefaultTemplateData = (buildTemplate) => {
    const defaultPost = new Post(DEFAULT_POST_POSITION);
    // Built-in templates are stored, so they never take this device's defaults.
    defaultPost.newPanel({ useDeviceDefaults: false });
    defaultPost.panels[0].sign.subPanels[0].blockElements = new Control(
      buildTemplate()
    );

    addElementTypes(defaultPost);
    try {
      return JSON.stringify(defaultPost, null, 2);
    } finally {
      removeElementTypes(defaultPost);
    }
  };

  const ensureDefaultTemplates = async function (db) {
    if (!defaultTemplatesPromise) {
      defaultTemplatesPromise = (async () => {
        const existingTemplates = await db.getAllTemplates();
        const existingById = new Map(existingTemplates.map(template => [String(template.id), template]));
        const documents = await loadPresetDocuments();
        for (const definition of DEFAULT_TEMPLATE_DEFINITIONS) {
          const existing = existingById.get(definition.id);
          if (existing && (!definition.document || existing.presetRevision === definition.presetRevision)) continue;
          const source = definition.document ? documents[definition.document]?.post : null;
          if (definition.document && !source?.panels?.length) throw new Error(`Invalid preset: ${definition.document}`);
          const snapshot = source && cloneTemplateValue(source);
          if (snapshot) {
            window.SignMakerMigrations.migrateSignLayout(snapshot,
              Panel.defaultBorderThickness === Panel.legacyBorderThickness ? "legacy" : "current",
              { preset: true });
          }
          const presetPanel = (index) => {
            if (index === undefined) return JSON.stringify(snapshot);
            if (!snapshot.panels[index]) throw new Error(`Invalid preset panel: ${definition.document}[${index}]`);
            return JSON.stringify({ ...snapshot, panels: [snapshot.panels[index]] });
          };
          // Preset variants are refreshed with each revision; variants the user added are kept.
          const presetVariants = (definition.variants || []).map(({ id, name, panel }) => ({ id, name, data: presetPanel(panel) }));
          const presetVariantIds = new Set(presetVariants.map(variant => variant.id));
          await db.saveTemplate({
            ...existing,
            id: definition.id,
            name: definition.name,
            data: snapshot ? presetPanel(definition.panel) : createDefaultTemplateData(definition.build),
            templateScope: "panel",
            variants: [...presetVariants, ...(existing?.variants || []).filter(variant => !presetVariantIds.has(String(variant?.id)))],
            ...(definition.baseName ? { baseName: definition.baseName } : {}),
            isDefault: true,
            ...(definition.document ? { presetRevision: definition.presetRevision } : {}),
            dateCreated: existing?.dateCreated || DEFAULT_TEMPLATE_DATE,
            dateModified: definition.document ? "2026-11-16T00:00:00.000Z" : DEFAULT_TEMPLATE_DATE,
          });
        }
      })().catch((error) => {
        defaultTemplatesPromise = null;
        throw error;
      });
    }

    return defaultTemplatesPromise;
  };

  // The first panel of a saved or loaded stack starts its own stack.
  const detachTemplateStack = (panels) => {
    if (panels[0]) {
      panels[0].stackedWithPrevious = false;
      delete panels[0].stackedPanelPlacement;
    }
    return panels;
  };

  const serializeTemplateData = function (scope = "post") {
    if (!post || !Array.isArray(post.panels) || post.panels.length === 0) {
      throw new Error("There is no sign to save.");
    }

    addElementTypes(post);
    let snapshot;
    try {
      snapshot = cloneTemplateValue(post);
    } finally {
      removeElementTypes(post);
    }

    if (scope === "panel") {
      // A panel with vertically attached panels is saved as its whole stack.
      const stackPanels = getStackedPanelGroupIndices(currentlySelectedPanelIndex)
        .map((index) => snapshot.panels?.[index])
        .filter(Boolean);
      if (!stackPanels.length) {
        throw new Error("There is no selected panel to save.");
      }
      detachTemplateStack(stackPanels);
      snapshot.panels = stackPanels;
    }

    return JSON.stringify(snapshot, null, 2);
  };

  const normalizeTemplateSnapshot = (snapshot) => {
    if (!snapshot || typeof snapshot !== "object") {
      throw new Error("Template data is invalid.");
    }

    if (snapshot.panel && typeof snapshot.panel === "object") {
      return { panels: [snapshot.panel] };
    }

    if (snapshot.sign && typeof snapshot.sign === "object") {
      return { panels: [snapshot] };
    }

    if (Array.isArray(snapshot.panels)) {
      return snapshot;
    }

    throw new Error("Template does not contain any panels.");
  };

  const inferTemplateScope = (template) => {
    if (template?.templateScope === "post") {
      return "post";
    }
    if (template?.templateScope === "panel") {
      return "panel";
    }

    try {
      const snapshot = JSON.parse(template?.data || "{}");
      return Array.isArray(snapshot.panels) && snapshot.panels.length > 1
        ? "post"
        : "panel";
    } catch (error) {
      return "panel";
    }
  };

  const normalizeTemplateVariants = (template) => {
    if (!Array.isArray(template?.variants)) {
      return [];
    }

    const usedVariantIds = new Set();
    return template.variants
      .filter((variant) => variant && typeof variant === "object")
      .map((variant, index) => {
        const originalId = String(variant.id || `variant-${index + 1}`);
        let uniqueId = originalId;
        let duplicateNumber = 2;
        while (usedVariantIds.has(uniqueId)) {
          uniqueId = `${originalId}-${duplicateNumber}`;
          duplicateNumber += 1;
        }
        usedVariantIds.add(uniqueId);

        return {
          ...variant,
          id: uniqueId,
          name: String(variant.name || `Variant ${index + 1}`),
          data:
            typeof variant.data === "string" && variant.data.length > 0
              ? variant.data
              : template.data,
          fontFamily:
            normalizeTextFontFamilyName(variant.fontFamily),
        };
      });
  };

  const applyFontFamilyToTemplateData = (value, fontFamily, visited = new WeakSet()) => {
    if (!value || typeof value !== "object" || visited.has(value)) {
      return;
    }

    visited.add(value);
    if (Array.isArray(value)) {
      value.forEach((item) =>
        applyFontFamilyToTemplateData(item, fontFamily, visited)
      );
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === "fontFamily") {
        value[key] = fontFamily;
      } else {
        applyFontFamilyToTemplateData(child, fontFamily, visited);
      }
    }
  };

  const getTemplateVariant = (template, variantId) => {
    const normalizedId = String(variantId || "");
    if (!normalizedId) {
      return null;
    }

    const variant = normalizeTemplateVariants(template).find(
      (candidate) => candidate.id === normalizedId
    );
    if (!variant) {
      throw new Error(
        `Template variant "${normalizedId}" no longer exists. Base was not changed.`
      );
    }
    return variant;
  };

  const getTemplateSnapshot = (template, variantId) => {
    const variant = getTemplateVariant(template, variantId);
    const builtIn = DEFAULT_TEMPLATE_DEFINITIONS.find(definition => definition.id === String(template?.id));
    const serializedData = variant?.data || (builtIn && !builtIn.document
      ? createDefaultTemplateData(builtIn.build) : template?.data);
    if (typeof serializedData !== "string") {
      throw new Error("Template data is missing.");
    }

    const snapshot = normalizeTemplateSnapshot(JSON.parse(serializedData));
    if (variant?.fontFamily) {
      applyFontFamilyToTemplateData(snapshot, variant.fontFamily);
    }
    return snapshot;
  };

  const getTemplatePostFromData = (template, variantId) =>
    reconstructPostFromSnapshot(getTemplateSnapshot(template, variantId));

  const getTemplatePanelsFromData = (template, variantId) => {
    const rebuiltPost = getTemplatePostFromData(template, variantId);
    return Array.isArray(rebuiltPost?.panels) ? rebuiltPost.panels : [];
  };

  const saveTemplate = async function (templateName, scope = "post") {
    if (activeTemplateEditor) {
      showTemplateTab("sMTemplateEditor");
      alert("Save or cancel the current template edit before creating another template.");
      return;
    }

    if (!templateName || templateName.trim() === "") {
      alert("Please enter a template name");
      return;
    }

    try {
      if (formHandler && typeof formHandler.readForm === "function") {
        formHandler.readForm();
      }

      const db = await initTemplateDB();
      await ensureDefaultTemplates(db);
      const normalizedScope = scope === "panel" ? "panel" : "post";
      const serializedData = serializeTemplateData(normalizedScope);
      const now = new Date().toISOString();

      const templateData = {
        name: templateName.trim(),
        data: serializedData,
        templateScope: normalizedScope,
        variants: [],
        dateCreated: now,
        dateModified: now,
      };

      await db.saveTemplate(templateData);

      const templateNameInput = document.getElementById("templateNameInput");
      if (templateNameInput) {
        templateNameInput.value = "";
      }

      await refreshTemplatesList();
    } catch (error) {
      console.error("Error saving template:", error);
      alert("Failed to save template: " + error.message);
    }
  };

  const savePanelTemplate = function (templateName) {
    return saveTemplate(templateName, "panel");
  };

  const savePostTemplate = function (templateName) {
    return saveTemplate(templateName, "post");
  };

  const normalizeTemplateLoadMode = (mode) => {
    const normalized = String(mode || "replace-post").toLowerCase();
    if (normalized === "replace-panel" || normalized === "add") {
      return normalized;
    }
    return "replace-post";
  };

  const getTemplateLoadConfirmationMessage = (mode) =>
    mode === "replace-panel"
      ? "Are you sure you want to load this template? THIS WILL REPLACE THE SELECTED PANEL!"
      : "Are you sure you want to load this template? THIS WILL REPLACE YOUR CURRENT POST!";

  const recordTemplateUse = async function (db, template) {
    try {
      await db.saveTemplate({
        ...template,
        dateLastUsed: new Date().toISOString(),
      });
      if (getTemplateSortMode() === "last-used") {
        await refreshTemplatesList();
      }
    } catch (error) {
      console.warn("Unable to update template last-used date", error);
    }
  };

  // Variants people add to a built-in template keep the widths they saved.
  const isBuiltInTemplateVersion = (template, variantId) => {
    const definition = DEFAULT_TEMPLATE_DEFINITIONS.find(({ id }) => id === String(template.id));
    return !!definition && (!variantId || (definition.variants || []).some(({ id }) => id === variantId));
  };

  const loadTemplate = async function (
    templateId,
    mode = "replace-post",
    variantId = "",
    targetPanelIndex = null
  ) {
    if (!templateId) {
      return;
    }

    if (activeTemplateEditor) {
      showTemplateTab("sMTemplateEditor");
      alert("Save or cancel the current template edit before loading another template.");
      return;
    }

    const loadMode = normalizeTemplateLoadMode(mode);
    if (
      loadMode !== "add" &&
      getTemplateLoadWarningEnabled() &&
      !window.confirm(getTemplateLoadConfirmationMessage(loadMode))
    ) {
      return;
    }

    try {
      const db = await initTemplateDB();
      const template = await db.getTemplate(templateId);

      if (!template) {
        alert("Template not found");
        return;
      }

      if (loadMode === "replace-post") {
        const newPost = getTemplatePostFromData(template, variantId);
        if (!newPost || !Array.isArray(newPost.panels) || !newPost.panels.length) {
          throw new Error("Template does not contain any panels.");
        }
        if (isBuiltInTemplateVersion(template, variantId)) Panel.applyDefaultLineWidths(newPost.panels);
        runWithUndo(() => setPost(newPost));
        await recordTemplateUse(db, template);
        return;
      }

      const templatePanels = getTemplatePanelsFromData(template, variantId);
      if (!templatePanels.length) {
        throw new Error("Template does not contain any panels.");
      }
      if (isBuiltInTemplateVersion(template, variantId)) Panel.applyDefaultLineWidths(templatePanels);

      const hasRequestedIndex =
        targetPanelIndex !== null && targetPanelIndex !== undefined;
      const requestedIndex = hasRequestedIndex
        ? Number(targetPanelIndex)
        : Number.NaN;
      const selectedIndex = clamp(
        Number.isInteger(requestedIndex)
          ? requestedIndex
          : currentlySelectedPanelIndex,
        0,
        Math.max(0, post.panels.length - 1)
      );

      // Older panel templates may begin with a panel that was attached to another.
      detachTemplateStack(templatePanels);
      // Replace or follow the selected panel's whole stack so stacks are not split.
      const stackIndices = getStackedPanelGroupIndices(selectedIndex);
      const stackStart = stackIndices[0] ?? selectedIndex;
      const stackLength = stackIndices.length || 1;

      beginUndoableChange();
      if (loadMode === "replace-panel") {
        post.panels.splice(stackStart, stackLength, ...templatePanels);
        currentlySelectedPanelIndex = stackStart;
      } else {
        post.panels.splice(stackStart + stackLength, 0, ...templatePanels);
        currentlySelectedPanelIndex = stackStart + stackLength;
      }

      currentlySelectedSubPanelIndex = 0;
      currentlySelectedExitTabIndex = 0;
      currentlySelectedNestedExitTabIndex = -1;
      currentlySelectedRowIndex = 0;
      currentlySelectedBlockIndex = 0;
      currentlySelectedAPLArrowIndex = 0;
      resetGroupEditing();
      normalizeSelectionForCurrentPost();
      formHandler.updateForm();
      redraw();
      endUndoableChange();
      await recordTemplateUse(db, template);
    } catch (error) {
      console.error("Error loading template:", error);
      alert("Failed to load template: " + error.message);
    }
  };

  const deleteTemplate = async function (templateId) {
    if (!templateId) {
      return;
    }

    if (activeTemplateEditor) {
      showTemplateTab("sMTemplateEditor");
      alert("Save or cancel the current template edit before deleting a template.");
      return;
    }

    try {
      const db = await initTemplateDB();
      const template = await db.getTemplate(templateId);
      if (template?.isDefault || String(templateId).startsWith("default-")) {
        return;
      }
      await db.deleteTemplate(templateId);
      await refreshTemplatesList();
    } catch (error) {
      console.error("Error deleting template:", error);
      alert("Failed to delete template: " + error.message);
    }
  };

  const renameTemplate = async function (templateId) {
    if (!templateId || String(templateId).startsWith("default-")) {
      return;
    }

    if (activeTemplateEditor) {
      showTemplateTab("sMTemplateEditor");
      alert("Save or cancel the current template edit before renaming a template.");
      return;
    }

    try {
      const db = await initTemplateDB();
      const template = await db.getTemplate(templateId);
      if (!template || template.isDefault) {
        return;
      }

      const newName = window.prompt("Rename template:", template.name || "");
      if (newName === null) {
        return;
      }
      const trimmedName = newName.trim();
      if (!trimmedName) {
        alert("Please enter a template name");
        return;
      }

      await db.updateTemplate(templateId, {
        ...template,
        name: trimmedName,
        dateModified: new Date().toISOString(),
      });
      await refreshTemplatesList();
    } catch (error) {
      console.error("Error renaming template:", error);
      alert("Failed to rename template: " + error.message);
    }
  };

  const getTemplateSearchValue = function () {
    const searchInput = document.getElementById("templateSearchInput");
    return String(searchInput?.value || "").trim().toLowerCase();
  };

  const getTemplateSortMode = function () {
    const sortSelect = document.getElementById("templateSortSelect");
    const sortMode = sortSelect?.value;
    return sortMode === "alphabetical" || sortMode === "last-used"
      ? sortMode
      : "date-created";
  };

  const createTemplateActionButton = (className, icon, label, title) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.title = title || label;
    button.setAttribute("aria-label", title || label);

    const iconElement = document.createElement("span");
    iconElement.className = "material-symbols-outlined";
    iconElement.textContent = icon;
    button.appendChild(iconElement);

    if (label) {
      const labelElement = document.createElement("span");
      labelElement.textContent = label;
      labelElement.className = "templateDesktopLabel";
      const mobileLabel = document.createElement("span");
      mobileLabel.className = "templateMobileLabel";
      mobileLabel.textContent = label.replace("Replace ", "");
      button.appendChild(mobileLabel);
      button.appendChild(labelElement);
    }
    return button;
  };

  const endTemplatePanelDrag = () => {
    templatePanelDragState = null;
    clearTemplatePanelDropIndicator();
    document
      .querySelectorAll(".templateReplacePanelBtn.templateDragging")
      .forEach((button) => button.classList.remove("templateDragging"));
  };

  const getTemplateEditorFormState = () => ({
    name: String(document.getElementById("templateEditorName")?.value || ""),
    variantName: String(
      document.getElementById("templateEditorVariantName")?.value || ""
    ),
    variantFont: String(
      document.getElementById("templateEditorVariantFont")?.value || ""
    ),
    newVariantName: String(
      document.getElementById("templateNewVariantName")?.value || ""
    ),
    newVariantFont: String(
      document.getElementById("templateNewVariantFont")?.value || ""
    ),
  });

  const applyTemplateEditorFormState = (formState) => {
    if (!formState || typeof formState !== "object") {
      return;
    }

    const valuesById = {
      templateEditorName: formState.name,
      templateEditorVariantName: formState.variantName,
      templateEditorVariantFont: formState.variantFont,
      templateNewVariantName: formState.newVariantName,
      templateNewVariantFont: formState.newVariantFont,
    };
    for (const [id, value] of Object.entries(valuesById)) {
      const input = document.getElementById(id);
      if (input && typeof value === "string") {
        input.value = value;
      }
    }
  };

  const createTemplateEditorSessionState = () => {
    if (!activeTemplateEditor) {
      return null;
    }

    const templatesModal = document.querySelector(".sMModal.templates");
    const selectedTab = ["sMTemplatesSaved", "sMTemplateEditor"].includes(
      templatesModal?.dataset.currentMenu
    )
      ? templatesModal.dataset.currentMenu
      : "sMTemplateEditor";

    return {
      draft: cloneTemplateValue(activeTemplateEditor.draft),
      activeVariantId: String(activeTemplateEditor.activeVariantId || ""),
      editorData: JSON.parse(serializePostWithElementTypes()),
      editorSelection: cloneTemplateValue(getSelectionSnapshot()),
      selectedTab,
      modalOpen:
        document.getElementById("sMConfigBar")?.dataset.currentMenu ===
        "templates",
      formState: getTemplateEditorFormState(),
    };
  };

  const restoreTemplateEditorSession = (
    editorSession,
    workspaceData,
    workspaceSelection,
    {skipUi=false}={}
  ) => {
    if (!editorSession || typeof editorSession !== "object") {
      throw new Error("Template editor session is invalid.");
    }

    const draft = cloneTemplateValue(editorSession.draft);
    if (!draft || typeof draft !== "object") {
      throw new Error("Template editor draft is missing.");
    }
    draft.templateScope = inferTemplateScope(draft);
    draft.variants = normalizeTemplateVariants(draft);

    const activeVariantId = String(editorSession.activeVariantId || "");
    if (activeVariantId) {
      getTemplateVariant(draft, activeVariantId);
    }

    const editorData = editorSession.editorData;
    if (
      !editorData ||
      typeof editorData !== "object" ||
      !Array.isArray(editorData.panels) ||
      !editorData.panels.length
    ) {
      throw new Error("Template editor canvas is missing.");
    }

    activeTemplateEditor = {
      draft,
      activeVariantId,
      workspaceData: JSON.stringify(workspaceData, null, 2),
      workspaceSelection: cloneTemplateValue(workspaceSelection),
    };

    isSessionPersisting = true;
    try {
      setPost(
        reconstructPostFromSnapshot(editorData),
        editorSession.editorSelection,
        {skipUi}
      );
    } finally {
      isSessionPersisting = false;
    }

    if (skipUi) { pendingTemplateEditorUiState=cloneTemplateValue(editorSession); return; }
    updateTemplateEditorControls();
    applyTemplateEditorFormState(editorSession.formState);
    updateTemplateEditorStatus();

    const selectedTab = ["sMTemplatesSaved", "sMTemplateEditor"].includes(
      editorSession.selectedTab
    )
      ? editorSession.selectedTab
      : "sMTemplateEditor";
    showTemplateTab(selectedTab);

    if (editorSession.modalOpen) {
      const configBar = document.getElementById("sMConfigBar");
      if (configBar?.dataset.currentMenu !== "templates") {
        document.getElementById("templates")?.click();
      }
    }
  };


  const finishTemplateEditorSessionUi = () => {
    if(!pendingTemplateEditorUiState || !activeTemplateEditor) return;
    const pending=pendingTemplateEditorUiState;pendingTemplateEditorUiState=null;
    updateTemplateEditorControls();applyTemplateEditorFormState(pending.formState);updateTemplateEditorStatus();
    if(pending.modalOpen && document.getElementById('sMConfigBar')?.dataset.currentMenu!=='templates')document.getElementById('templates')?.click();
    showTemplateTab(pending.selectedTab==='sMTemplatesSaved'?'sMTemplatesSaved':'sMTemplateEditor');
  };

  const updateTemplateEditorStatus = () => {
    const hasEditor = !!activeTemplateEditor;
    const nameInput = document.getElementById("templateEditorName");
    const variantNameInput = document.getElementById(
      "templateEditorVariantName"
    );
    const templateName = hasEditor
      ? String(nameInput?.value || activeTemplateEditor.draft.name || "").trim() ||
        "Untitled Template"
      : "";
    const activeVariant = hasEditor && activeTemplateEditor.activeVariantId
      ? activeTemplateEditor.draft.variants.find(
          (variant) => variant.id === activeTemplateEditor.activeVariantId
        )
      : null;
    const versionName = !hasEditor
      ? ""
      : activeTemplateEditor.activeVariantId
        ? String(variantNameInput?.value || activeVariant?.name || "").trim() ||
          "Missing Variant"
        : activeTemplateEditor.draft.baseName || "Base";
    const statusText = hasEditor
      ? `Editing “${templateName}” - ${versionName}`
      : "";

    const templatesButtonLabel = document.getElementById(
      "templatesButtonLabel"
    );
    if (templatesButtonLabel) {
      templatesButtonLabel.textContent = hasEditor
        ? "Templates (Editing)"
        : "Templates";
    }

    const templatesButton = document.getElementById("templates");
    if (templatesButton) {
      if (hasEditor) {
        templatesButton.title = statusText;
        templatesButton.setAttribute("aria-label", statusText);
      } else {
        templatesButton.removeAttribute("title");
        templatesButton.removeAttribute("aria-label");
      }
    }

    const editorTab = document.getElementById("sMTemplateEditorTab");
    if (editorTab) {
      editorTab.textContent = hasEditor
        ? "Template Editor (Editing)"
        : "Template Editor";
      editorTab.title = hasEditor ? statusText : "";
    }

    const heading = document.getElementById("templateEditorHeading");
    if (heading) {
      heading.textContent = hasEditor ? statusText : "Template Editor";
    }

    const notice = document.getElementById("templateEditingNotice");
    if (notice) {
      notice.hidden = !hasEditor;
    }
    const noticeText = document.getElementById("templateEditingNoticeText");
    if (noticeText) {
      noticeText.textContent = hasEditor
        ? `${statusText}. Unsaved changes are preserved.`
        : "";
    }

    const saveButton = document.getElementById("templateEditorSaveBtn");
    if (saveButton) {
      const saveLabel = hasEditor
        ? `Save ${templateName} - ${versionName} and exit`
        : "Save template and exit";
      saveButton.title = saveLabel;
      saveButton.setAttribute("aria-label", saveLabel);
    }
  
    updateUndoButtons();
    if (activeTemplateEditor) scheduleAppStateSave();
  };

  const showTemplateTab = (tabId) => {
    const modal = document.querySelector(".sMModal.templates");
    if (!modal) {
      return;
    }

    modal.dataset.currentMenu = tabId;
    modal.querySelectorAll(":scope > .sMModalContent > div").forEach((holder) => {
      holder.classList.toggle("tabHidden", holder.id !== tabId);
    });
    modal.querySelectorAll(":scope > .sMModalBar .sMModalTab").forEach((tab) => {
      tab.classList.toggle("selected", tab.dataset.tab === tabId);
    });
    updateTemplateEditorStatus();
  };

  const showActiveTemplateEditor = () => {
    if (!activeTemplateEditor) {
      return;
    }
    const configBar = document.getElementById("sMConfigBar");
    if (configBar?.dataset.currentMenu !== "templates") {
      document.getElementById("templates")?.click();
    }
    showTemplateTab("sMTemplateEditor");
    saveAppState();
  };

  const populateTemplateFontSelect = (select, emptyLabel) => {
    if (!select) {
      return;
    }
    select.innerHTML = "";
    if (emptyLabel) {
      const emptyOption = document.createElement("option");
      emptyOption.value = "";
      emptyOption.textContent = emptyLabel;
      select.appendChild(emptyOption);
    }
    for (const fontFamily of TextElement.prototype.fontFamily || []) {
      const option = document.createElement("option");
      option.value = fontFamily;
      option.textContent = fontFamily;
      select.appendChild(option);
    }
  };

  const getActiveTemplateEditorVariant = () => {
    if (!activeTemplateEditor?.activeVariantId) {
      return null;
    }
    const variant = activeTemplateEditor.draft.variants.find(
      (variant) => variant.id === activeTemplateEditor.activeVariantId
    );
    if (!variant) {
      throw new Error(
        `The selected template variant "${activeTemplateEditor.activeVariantId}" no longer exists. Base was not changed.`
      );
    }
    return variant;
  };

  const updateTemplateEditorControls = () => {
    const empty = document.getElementById("templateEditorEmpty");
    const form = document.getElementById("templateEditorForm");
    if (!empty || !form) {
      return;
    }

    const hasEditor = !!activeTemplateEditor;
    empty.hidden = hasEditor;
    form.hidden = !hasEditor;
    if (!hasEditor) {
      updateTemplateEditorStatus();
      return;
    }

    const draft = activeTemplateEditor.draft;
    const nameInput = document.getElementById("templateEditorName");
    const scopeLabel = document.getElementById("templateEditorScope");
    const versionSelect = document.getElementById("templateEditorVariantSelect");
    const variantNameInput = document.getElementById("templateEditorVariantName");
    const variantFontSelect = document.getElementById("templateEditorVariantFont");
    const applyFontButton = document.getElementById("templateEditorApplyFont");
    const deleteVariantButton = document.getElementById("templateEditorDeleteVariant");

    nameInput.value = draft.name || "";
    scopeLabel.textContent = draft.templateScope === "post" ? "Post" : "Panel";

    versionSelect.innerHTML = "";
    const baseOption = document.createElement("option");
    baseOption.value = "";
    baseOption.textContent = draft.baseName || "Base";
    versionSelect.appendChild(baseOption);
    for (const variant of draft.variants) {
      const option = document.createElement("option");
      option.value = variant.id;
      option.textContent = variant.name;
      versionSelect.appendChild(option);
    }
    versionSelect.value = activeTemplateEditor.activeVariantId || "";

    const activeVariant = getActiveTemplateEditorVariant();
    variantNameInput.disabled = !activeVariant;
    variantNameInput.value = activeVariant?.name || draft.baseName || "Base";
    populateTemplateFontSelect(variantFontSelect, "Keep Current Fonts");
    variantFontSelect.disabled = !activeVariant;
    variantFontSelect.value = activeVariant?.fontFamily || "";
    applyFontButton.disabled = !activeVariant;
    deleteVariantButton.disabled = !activeVariant;

    const newVariantFont = document.getElementById("templateNewVariantFont");
    if (newVariantFont && !newVariantFont.options.length) {
      populateTemplateFontSelect(newVariantFont, "Keep Current Fonts");
    }
    updateTemplateEditorStatus();
    window.nativeSelectPickers?.forEach(picker=>picker.sync());
  };

  const captureActiveTemplateEditorVersion = () => {
    if (!activeTemplateEditor) {
      return;
    }
    if (formHandler && typeof formHandler.readForm === "function") {
      formHandler.readForm();
    }

    const nameInput = document.getElementById("templateEditorName");
    const variantNameInput = document.getElementById("templateEditorVariantName");
    const variantFontSelect = document.getElementById("templateEditorVariantFont");
    const activeVariant = getActiveTemplateEditorVariant();
    activeTemplateEditor.draft.name = String(nameInput?.value || "").trim();
    const serializedData = serializeTemplateData(
      activeTemplateEditor.draft.templateScope
    );
    if (activeVariant) {
      activeVariant.name = String(variantNameInput?.value || activeVariant.name).trim();
      activeVariant.fontFamily = String(variantFontSelect?.value || "");
      activeVariant.data = serializedData;
      activeVariant.dateModified = new Date().toISOString();
    } else {
      activeTemplateEditor.draft.data = serializedData;
    }
  };

  const loadActiveTemplateEditorVersion = () => {
    if (!activeTemplateEditor) {
      return;
    }
    const editorPost = getTemplatePostFromData(
      activeTemplateEditor.draft,
      activeTemplateEditor.activeVariantId
    );
    setPost(editorPost);
  };

  const restoreTemplateEditorWorkspace = () => {
    if (!activeTemplateEditor) {
      return;
    }
    const { workspaceData, workspaceSelection } = activeTemplateEditor;
    activeTemplateEditor = null;
    setPost(
      reconstructPostFromSnapshot(JSON.parse(workspaceData)),
      workspaceSelection
    );
    updateTemplateEditorControls();
  };

  const editTemplate = async function (templateId, variantId = "") {
    if (!templateId) {
      return;
    }

    if (activeTemplateEditor) {
      if (!window.confirm("Discard the current template editing session?")) {
        return;
      }
      restoreTemplateEditorWorkspace();
    }

    try {
      if (formHandler && typeof formHandler.readForm === "function") {
        formHandler.readForm();
      }
      const db = await initTemplateDB();
      const template = await db.getTemplate(templateId);
      if (!template) {
        throw new Error("Template not found.");
      }

      const draft = cloneTemplateValue(template);
      draft.templateScope = inferTemplateScope(draft);
      draft.variants = normalizeTemplateVariants(draft);
      const normalizedVariantId = String(variantId || "");
      const requestedVariant = draft.variants.find(
        (variant) => variant.id === normalizedVariantId
      );
      if (normalizedVariantId && !requestedVariant) {
        throw new Error(
          `Template variant "${normalizedVariantId}" no longer exists. Base was not opened.`
        );
      }

      activeTemplateEditor = {
        draft,
        activeVariantId: normalizedVariantId,
        workspaceData: serializePostWithElementTypes(2),
        workspaceSelection: cloneTemplateValue(getSelectionSnapshot()),
      };

      updateTemplateEditorControls();
      showTemplateTab("sMTemplateEditor");
      loadActiveTemplateEditorVersion();
    } catch (error) {
      if (activeTemplateEditor) {
        try {
          restoreTemplateEditorWorkspace();
          showTemplateTab("sMTemplatesSaved");
        } catch (restoreError) {
          activeTemplateEditor = null;
          updateTemplateEditorControls();
        }
      }
      console.error("Error opening template editor:", error);
      alert("Failed to open template editor: " + error.message);
    }
  };

  const switchTemplateEditorVariant = function (variantId) {
    if (!activeTemplateEditor) {
      return;
    }
    try {
      captureActiveTemplateEditorVersion();
      const normalizedId = String(variantId || "");
      if (
        normalizedId &&
        !activeTemplateEditor.draft.variants.some(
          (variant) => variant.id === normalizedId
        )
      ) {
        throw new Error(
          `Template variant "${normalizedId}" no longer exists. Base was not selected.`
        );
      }
      activeTemplateEditor.activeVariantId = normalizedId;
      updateTemplateEditorControls();
      loadActiveTemplateEditorVersion();
    } catch (error) {
      updateTemplateEditorControls();
      console.error("Error switching template variant:", error);
      alert("Failed to switch template variant: " + error.message);
    }
  };

  const createTemplateVariantId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `variant-${crypto.randomUUID()}`
      : `variant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const addTemplateEditorVariant = function () {
    if (!activeTemplateEditor) {
      return;
    }

    const nameInput = document.getElementById("templateNewVariantName");
    const fontSelect = document.getElementById("templateNewVariantFont");
    const variantName = String(nameInput?.value || "").trim();
    if (!variantName) {
      alert("Please enter a variant name");
      return;
    }

    try {
      captureActiveTemplateEditorVersion();
      const sourceVariant = getActiveTemplateEditorVariant();
      const sourceData = sourceVariant?.data || activeTemplateEditor.draft.data;
      const snapshot = normalizeTemplateSnapshot(JSON.parse(sourceData));
      const fontFamily = String(fontSelect?.value || "");
      if (fontFamily) {
        applyFontFamilyToTemplateData(snapshot, fontFamily);
      }

      const variant = {
        id: createTemplateVariantId(),
        name: variantName,
        data: JSON.stringify(snapshot, null, 2),
        fontFamily,
        dateCreated: new Date().toISOString(),
        dateModified: new Date().toISOString(),
      };
      activeTemplateEditor.draft.variants.push(variant);
      activeTemplateEditor.activeVariantId = variant.id;
      if (nameInput) {
        nameInput.value = "";
      }
      if (fontSelect) {
        fontSelect.value = "";
      }
      updateTemplateEditorControls();
      loadActiveTemplateEditorVersion();
    } catch (error) {
      console.error("Error adding template variant:", error);
      alert("Failed to add template variant: " + error.message);
    }
  };

  const applyTemplateEditorFont = function () {
    const variant = getActiveTemplateEditorVariant();
    if (!variant) {
      return;
    }
    const fontSelect = document.getElementById("templateEditorVariantFont");
    const fontFamily = String(fontSelect?.value || "");
    variant.fontFamily = fontFamily;
    if (!fontFamily) {
      return;
    }
    applyFontFamilyToTemplateData(post, fontFamily);
    formHandler.updateForm();
    redraw();
  };

  const deleteTemplateEditorVariant = function () {
    const variant = getActiveTemplateEditorVariant();
    if (!activeTemplateEditor || !variant) {
      return;
    }
    if (!window.confirm(`Delete the "${variant.name}" variant?`)) {
      return;
    }

    activeTemplateEditor.draft.variants = activeTemplateEditor.draft.variants.filter(
      (candidate) => candidate.id !== variant.id
    );
    activeTemplateEditor.activeVariantId = "";
    updateTemplateEditorControls();
    loadActiveTemplateEditorVersion();
  };

  const saveTemplateEditor = async function () {
    if (!activeTemplateEditor) {
      return;
    }

    try {
      captureActiveTemplateEditorVersion();
      if (!activeTemplateEditor.draft.name) {
        alert("Please enter a template name");
        return;
      }

      const db = await initTemplateDB();
      const updatedTemplate = {
        ...activeTemplateEditor.draft,
        variants: activeTemplateEditor.draft.variants,
        dateModified: new Date().toISOString(),
      };
      await db.updateTemplate(updatedTemplate.id, updatedTemplate);
      restoreTemplateEditorWorkspace();
      showTemplateTab("sMTemplatesSaved");
      await refreshTemplatesList();
    } catch (error) {
      console.error("Error saving template:", error);
      alert("Failed to save template: " + error.message);
    }
  };

  const cancelTemplateEditor = function () {
    restoreTemplateEditorWorkspace();
    showTemplateTab("sMTemplatesSaved");
    refreshTemplatesList();
  };

  const refreshTemplatesList = async function () {
    try {
      const db = await initTemplateDB();
      await ensureDefaultTemplates(db);
      let templates = (await db.getAllTemplates()).map(template => ({ ...template, isDefault: !!template.isDefault || String(template.id).startsWith("default-") }));

      const templatesList = document.getElementById("savedTemplatesList");
      if (!templatesList) {
        return;
      }

      templatesList.innerHTML = "";
      const presetsList = document.getElementById("presetTemplatesList");
      if (presetsList) presetsList.innerHTML = "";

      const warningCheckbox = document.getElementById("templateLoadWarning");
      if (warningCheckbox) {
        warningCheckbox.checked = getTemplateLoadWarningEnabled();
      }

      const searchValue = getTemplateSearchValue();
      const presetSearchValue = String(document.getElementById("presetTemplateSearch")?.value || "").trim().toLowerCase();
      if (searchValue || presetSearchValue) {
        templates = templates.filter((template) => {
          const variantNames = normalizeTemplateVariants(template)
            .map((variant) => variant.name)
            .join(" ");
          return `${template.name || ""} ${variantNames}`
            .toLowerCase()
            .includes(template.isDefault ? presetSearchValue : searchValue);
        });
      }

      const sortMode = getTemplateSortMode();
      templates.sort((a, b) => {
        if (sortMode === "last-used") {
          const dateLastUsedA = Date.parse(a.dateLastUsed || "") || 0;
          const dateLastUsedB = Date.parse(b.dateLastUsed || "") || 0;
          const lastUsedDifference = dateLastUsedB - dateLastUsedA;
          if (lastUsedDifference) {
            return lastUsedDifference;
          }
        }
        const defaultDifference = Number(!!b.isDefault) - Number(!!a.isDefault);
        if (defaultDifference) {
          return defaultDifference;
        }
        if (sortMode === "alphabetical") {
          return String(a.name || "").localeCompare(
            String(b.name || ""),
            undefined,
            { sensitivity: "base", numeric: true }
          );
        }
        const dateA = new Date(a.dateCreated || a.dateModified || 0);
        const dateB = new Date(b.dateCreated || b.dateModified || 0);
        return dateB - dateA;
      });

      templates.forEach((template) => {
        const variants = normalizeTemplateVariants(template);
        const templateItem = document.createElement("div");
        templateItem.className = "templateItem";

        const info = document.createElement("div");
        info.className = "templateItemInfo";
        const nameRow = document.createElement("div");
        nameRow.className = "templateNameRow";
        const name = document.createElement("span");
        name.className = "templateItemName";
        name.textContent = template.name || "Untitled Template";
        nameRow.appendChild(name);

        let variantSelect = null;
        if (variants.length) {
          variantSelect = document.createElement("select");
          variantSelect.className = "templateVariantSelect";
          variantSelect.setAttribute("aria-label", `${template.name} variant`);
          const baseOption = document.createElement("option");
          baseOption.value = "";
          baseOption.textContent = template.baseName || "Base";
          variantSelect.appendChild(baseOption);
          for (const variant of variants) {
            const option = document.createElement("option");
            option.value = variant.id;
            option.textContent = variant.name;
            variantSelect.appendChild(option);
          }
          nameRow.appendChild(variantSelect);
        }

        const selectedVariantId = () => variantSelect?.value || "";
        const editButton = createTemplateActionButton(
          "templateEditBtn",
          "edit",
          "",
          "Edit Template"
        );
        editButton.setAttribute("aria-label", "Edit Template");
        editButton.addEventListener("click", () =>
          editTemplate(template.id, selectedVariantId())
        );
        nameRow.appendChild(editButton);
        if (!template.isDefault && !String(template.id).startsWith("default-")) {
          const renameButton = createTemplateActionButton(
            "templateRenameBtn templateDesktopRename",
            "edit_note",
            "",
            "Rename Template"
          );
          renameButton.setAttribute("aria-label", "Rename Template");
          renameButton.addEventListener("click", () => renameTemplate(template.id));
          nameRow.appendChild(renameButton);
        }
        info.appendChild(nameRow);

        const metadata = document.createElement("span");
        metadata.className = "templateItemDate";
        const scope = inferTemplateScope(template) === "post" ? "Post" : "Panel";
        metadata.textContent = `${template.isDefault ? "Default · " : ""}${scope} · ${formatDate(
          template.dateModified || template.dateCreated
        )}`;
        info.appendChild(metadata);
        templateItem.appendChild(info);

        const actions = document.createElement("div");
        actions.className = "templateItemActions";
        const replacePostButton = createTemplateActionButton(
          "templateLoadBtn templateLoadPostBtn",
          "upload",
          "Replace Post"
        );
        replacePostButton.addEventListener("click", () =>
          loadTemplate(template.id, "replace-post", selectedVariantId())
        );
        actions.appendChild(replacePostButton);

        const replacePanelButton = createTemplateActionButton(
          "templateLoadBtn templateReplacePanelBtn",
          "move_down",
          "Replace Panel",
          "Replace the selected panel, or drag this button onto a panel"
        );
        replacePanelButton.draggable = true;
        replacePanelButton.addEventListener("click", () =>
          loadTemplate(template.id, "replace-panel", selectedVariantId())
        );
        replacePanelButton.addEventListener("dragstart", (event) => {
          templatePanelDragState = {
            templateId: template.id,
            variantId: selectedVariantId(),
          };
          replacePanelButton.classList.add("templateDragging");
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "copy";
            event.dataTransfer.setData(
              "application/x-signmaker-template",
              JSON.stringify(templatePanelDragState)
            );
            event.dataTransfer.setData("text/plain", template.name || "Template");
          }
        });
        replacePanelButton.addEventListener("dragend", endTemplatePanelDrag);
        actions.appendChild(replacePanelButton);

        const addButton = createTemplateActionButton(
          "templateLoadBtn templateAddBtn",
          "add",
          "Add",
          "Add template after the selected panel"
        );
        addButton.addEventListener("click", () =>
          loadTemplate(template.id, "add", selectedVariantId())
        );
        actions.appendChild(addButton);

        if (!template.isDefault && !String(template.id).startsWith("default-")) {
          const rename = createTemplateActionButton("templateRenameBtn templateMobileRename", "edit_note", "", "Rename Template");
          rename.addEventListener("click", () => renameTemplate(template.id));
          actions.appendChild(rename);
        }

        if (!template.isDefault && !String(template.id).startsWith("default-")) {
          const deleteButton = createTemplateActionButton(
            "templateDeleteBtn",
            "delete",
            "",
            "Delete Template"
          );
          deleteButton.setAttribute("aria-label", "Delete Template");
          deleteButton.addEventListener("click", () => deleteTemplate(template.id));
          actions.appendChild(deleteButton);
        }
        templateItem.appendChild(actions);
        (template.isDefault && presetsList ? presetsList : templatesList).appendChild(templateItem);
      });
      for (const [holder, message] of [[templatesList, "No saved templates"], [presetsList, "No presets match your search"]]) {
        if (holder && !holder.children.length) { const empty=document.createElement("p"); empty.className="templateEmptyMessage"; empty.textContent=message; holder.appendChild(empty); }
      }
      window.SignMakerEditorRuntime?.ensure();
    } catch (error) {
      console.error("Error refreshing templates list:", error);
    }
  };

  const escapeHtml = function (text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  };

  const formatDate = function (dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString() + " " + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

    return {

        getActiveBlockElements,
        getActiveGroupElement,
        getGroupEditingPath: () => currentlyEditingGroupPath.map(segment => ({ ...segment })),
        enterGroupElement,
        exitGroupElement,
        getActiveTableContext,
        selectTableCell,
        editTableStructure: action => runWithUndo(() => editTableStructure(action)),
        setTableCellProperty: (key, value) => runWithUndo(() => setTableCellProperty(key, value)),
        groupSelectedBlockElements: (...args) => runWithUndo(() => groupSelectedBlockElements(...args)),
        ungroupSelectedBlockElement: (...args) => runWithUndo(() => ungroupSelectedBlockElement(...args)),
        addHeaderFooter: (placement, color) => {
          if (formHandler.blockHighwayOnlyFeature("Adding a header or footer")) return;
          return runWithUndo(() => addHeaderFooterRows(getActiveBlockElements(), placement, color));
        },

        init: init,
        newPanel: (...args) => runWithUndo(() => newPanel(...args)),
        duplicatePanel: (...args) => runWithUndo(() => duplicatePanel(...args)),
        deletePanel: (...args) => runWithUndo(() => deletePanel(...args)),
        deletePanelAt: deletePanelAt,
        togglePanelHidden: togglePanelHidden,
        shiftLeft: shiftLeft,
        shiftRight: shiftRight,
        movePanel: (...args) => runWithUndo(() => movePanel(...args)),
        changeEditingPanel: changeEditingPanel,
        setPanelSpacing: (...args) => runWithUndo(() => setPanelSpacing(...args)),
        setSubpanelDividerVisible,
        isSubpanelDividerVisible,
        canUseAplEdgeExitTab,
        getAPLSubpanelGroups: getAPLSubpanelGroupsForCurrentPanel,
        newShield: (...args) => runWithUndo(() => newShield(...args)),
        clearShields: (...args) => runWithUndo(() => clearShields(...args)),
        newSubPanel: (...args) => runWithUndo(() => addSubPanel(...args)),
        removeSubPanel: (...args) => runWithUndo(() => removeSubPanel(...args)),
        changeEditingSubPanel: changeEditingSubPanel,
        duplicateSubPanel: (...args) => runWithUndo(() => duplicateSubPanel(...args)),
        moveSubPanel,
        downloadPNGSign: downloadPNGSign,
        downloadSVGSign: downloadSVGSign,
        downloadJSONSign, copyJSONSign, serializeSignJSON, importSignJSON, importSignSVG, importJSONFile,
        copyPNGSign: copyPNGSign,
        copySignToClipboard,
        openCopyPanelContextMenu, closeCopyPanelContextMenu,
        editTemplate, showActiveTemplateEditor, updateTemplateEditorStatus, switchTemplateEditorVariant, addTemplateEditorVariant, applyTemplateEditorFont, deleteTemplateEditorVariant, saveTemplateEditor, cancelTemplateEditor,
        copySVGSign: copySVGSign,
        copyPanelPNG: copyPanelPNG,
        getMobileExportPanelIndex, prepareMobilePanelExport,
        updatePreview: updatePreview,
        toggleVmsPanel,
        resetPadding: (...args) => runWithUndo(() => resetPadding(...args)),
        duplicateControlElem: (...args) => runWithUndo(() => duplicateControlElem(...args)),
        applyTemplate: (...args) => runWithUndo(() => applyTemplate(...args)),
        newExitTab: (...args) => runWithUndo(() => newExitTab(...args)),
        duplicateExitTab: (...args) => runWithUndo(() => duplicateExitTab(...args)),
        removeExitTab: (...args) => runWithUndo(() => removeExitTab(...args)),
        moveExitTab: (...args) => runWithUndo(() => moveExitTab(...args)),
        moveNestedExitTab: (...args) => runWithUndo(() => moveNestedExitTab(...args)),
        moveExitTabWithinRow: (...args) => runWithUndo(() => moveExitTabWithinRow(...args)),
        changeEditingExitTab: changeEditingExitTab,
        newNestExitTab: (...args) => runWithUndo(() => newNestExitTab(...args)),
        deleteNestExitTab: (...args) => runWithUndo(() => deleteNestExitTab(...args)),
        getPost: getPost,
        getPostPreviewBounds,
        setPost: setPost,
        post: post,

        newRow: (...args) => runWithUndo(() => newRow(...args)),
        dupRow: (...args) => runWithUndo(() => dupRow(...args)),
        delRow,
        newControlElem: (...args) => runWithUndo(() => newControlElem(...args)),
        delControlElem,
        copySubpanelClipboard,
        cutSubpanelClipboard,
        pasteSubpanelClipboard,
        hasSubpanelClipboard,
        clearAll: clearAll,
        saveTemplate: saveTemplate,
        savePanelTemplate: savePanelTemplate,
        savePostTemplate: savePostTemplate,
        loadTemplate: loadTemplate,
        renameTemplate: renameTemplate,
        deleteTemplate: deleteTemplate,
        refreshTemplatesList: refreshTemplatesList,
        setTemplateLoadWarningEnabled: setTemplateLoadWarningEnabled,

        undo,
        redo,
        
        setSelectedRowAndBlock,

        exposeToFormHandler,
        
        createPanelRightOfSelected,
        createPanelLeftOfSelected,
        createStackedPanelAboveSelected,
        createStackedPanelBelowSelected,
        changeEditingStackedPanelSlot,
        removeStackedPanelSlot,
        setStackedPanelSpacing,
        setStackedPanelMatchWidth,
        createSubPanelRightOfSelected,
        createSubPanelLeftOfSelected,
        createRowBelowSelected,
        createRowAboveSelected,
        selectNextPanel,
        selectPreviousPanel,
        selectNextSubPanel,
        selectPreviousSubPanel,
        selectNextRow,
        selectPreviousRow,
        deleteCurrentPanelShortcut,
        deleteCurrentSubPanelShortcut,
        deleteCurrentRowShortcut,
    };
})();

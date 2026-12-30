class Panel {
  static standardBorderThickness = 0.18;
  static legacyBorderThickness = 0.2;
  static oldBorderWidthKey = "signMaker.oldBorderWidth";
  static defaultBorderThickness = Panel.standardBorderThickness;

  /** The saved Old 0.2 rem borders setting, or null when it was never changed. */
  static readOldBorderWidthSetting() {
    try {
      const saved = window.localStorage.getItem(Panel.oldBorderWidthKey);
      return saved === "true" ? true : saved === "false" ? false : null;
    } catch { return null; }
  }

  static useOldBorderWidth(enabled) {
    Panel.defaultBorderThickness = enabled ? Panel.legacyBorderThickness : Panel.standardBorderThickness;
  }

  /**
   * Width for a border or divider being added to a panel. It matches the panel,
   * except that the old default also applies on panels with the standard border.
   */
  static getNewLineThickness(panel) {
    const width = Panel.getBorderThickness(panel);
    return width === Panel.standardBorderThickness ? Panel.defaultBorderThickness : width;
  }

  /** Give a built-in template the current default width; custom widths stay. */
  static applyDefaultLineWidths(value) {
    if (!value || typeof value !== "object") return;
    for (const [name, child] of Object.entries(value)) {
      if (["borderThickness", "outerBorderThickness", "dividerHeight", "dividerThickness"].includes(name)) {
        if ([Panel.standardBorderThickness, Panel.legacyBorderThickness].includes(parseFloat(child))) {
          value[name] = Panel.defaultBorderThickness;
        }
      } else {
        Panel.applyDefaultLineWidths(child);
      }
    }
  }

  /**
   * Creates a new Panel consisting of a sign and an exit tab.
   * @param {string} color - Background color of the sign and exit tab.
   * @param {Sign} sign - Sign to make up the panel.
   * @param {String} corner - Choice of Sharp or Rounded Corners on the Panel
   * @param {ExitTab} [exitTab=null] - Optional exit tab to include in the panel.
   */
  constructor(sign, color, exitTabs = [], corner, borderRadius) {
    if (Object.keys(lib.colors).includes(color)) {
      this.color = color;
    } else {
      this.color = "Green";
    }
    if (this.cornerType.includes(corner)) {
      this.corner = corner;
    } else {
      this.corner = this.cornerType[0];
    }

    this.sign = sign;
    this.exitTabs = exitTabs;
    this.verticalOffsetRem = 0;
    this.isVms = false;
    this.borderThickness = Panel.defaultBorderThickness;
    this.borderColor = "Inherit";
    this.outerBorder = false;
    this.outerBorderThickness = null;
    this.vmsResolution = "medium";
    this.vmsResolutionVersion = 5;
    this.vmsAntialias = true;
    this.vmsFrameColor = "#3c3e42";

    if (typeof borderRadius === "number" && borderRadius >= 0) {
      this.borderRadius = borderRadius;
    } else {
      this.borderRadius = Panel.prototype.defaultBorderRadius;
    }
    this.roundedCorners = "All";
  }

  /** Which corners the border radius rounds: "All", "Top" or "Bottom". */
  static normalizeRoundedCorners(value) {
    return value === "Top" || value === "Bottom" ? value : "All";
  }

  /** The rem radius of the top and bottom corner pairs. */
  static getCornerRadii(panel) {
    const parsed = parseFloat(panel?.borderRadius);
    const radius = Number.isFinite(parsed) ? Math.max(0, parsed) : Panel.prototype.defaultBorderRadius;
    const rounded = Panel.normalizeRoundedCorners(panel?.roundedCorners);
    return {
      top: rounded === "Bottom" ? 0 : radius,
      bottom: rounded === "Top" ? 0 : radius,
    };
  }

  newExitTab() {
    const exitTab = new ExitTab();
    exitTab.borderThickness = Panel.getNewLineThickness(this);

    this.exitTabs.push(exitTab);
  }

  static get maxVerticalOffset() { return 6; }

  static normalizeSubpanelGap(value) {
    const gap = parseFloat(value);
    return Number.isFinite(gap) ? Math.round(Math.min(12, Math.max(0, gap)) * 100) / 100 : 0;
  }

  static normalizeVerticalOffset(value) {
    const offset = Number(value);
    return Number.isFinite(offset)
      ? Math.max(-Panel.maxVerticalOffset, Math.min(Panel.maxVerticalOffset, offset)) : 0;
  }

  static fixedDimension(value) {
    if (typeof value !== "number" && typeof value !== "string") return null;
    const dimension = Number(value);
    return Number.isFinite(dimension) && dimension >= 1 ? dimension : null;
  }

  static getBorderThickness(panel = {}) {
    if (panel.hideBorder === true && panel.borderThickness == null) return 0;
    const value = parseFloat(panel.borderThickness);
    return Number.isFinite(value) ? Math.round(Math.max(0, Math.min(0.4, value)) * 100) / 100 : Panel.defaultBorderThickness;
  }

  static getExitTabBorderThickness(panel, tab) {
    const value = parseFloat(tab?.borderThickness);
    return Number.isFinite(value) && value >= 0 ? value : Panel.getBorderThickness(panel);
  }

  static getOuterBorderThickness(panel = {}) {
    return panel.outerBorderThickness == null
      ? Panel.defaultBorderThickness
      : Panel.getBorderThickness({ borderThickness: panel.outerBorderThickness });
  }

  static setOuterBorderEnabled(panel, enabled) {
    if (enabled && panel.outerBorderThickness == null) {
      panel.outerBorderThickness = Panel.defaultBorderThickness;
    }
    panel.outerBorder = enabled === true;
  }

  static setWarningDiamond(panel, enabled) {
    if ((panel.warningDiamond === true) === enabled) return;
    if (enabled && !panel.warningDiamondInitialized) {
      panel.color = "Yellow";
      panel.borderColor = "Black";
      panel.corner = "Round";
      Panel.setOuterBorderEnabled(panel, true);
    }
    panel.warningDiamondInitialized = true;
    panel.warningDiamond = enabled;
  }

  static standardArrowLimit(panel) {
    return panel?.warningDiamond ? 1 : 6;
  }

  static getExitTabOuterClearance(panel, { bottomBorder = 0, embedded = false } = {}) {
    // A separately bordered tab needs room for its lower material and the
    // panel's upper material. Existing normal-border spacing is retained.
    return panel.outerBorder === true && !embedded && parseFloat(bottomBorder) > 0
      ? Panel.getOuterBorderThickness(panel) * 2 : 0;
  }

  // Button copy layers drawn over this panel, in drawing order. "glow" is a
  // display mode for the other layers, so it only counts alongside one.
  static getButtonCopyLayers(panel = {}) {
    if (panel.isVms === true) return [];
    const layers = Panel.buttonCopyLayers.filter(({ key }) => panel[key] === true).map(({ layer }) => layer);
    return layers.some(layer => layer !== "glow") ? layers : [];
  }

  static get buttonCopyLayers() {
    return [
      { key: "buttonCopyBorders", layer: "borders" },
      { key: "buttonCopyText", layer: "text" },
      { key: "buttonCopyShields", layer: "shields" },
      { key: "buttonCopyArrows", layer: "arrows" },
      { key: "buttonCopyGlow", layer: "glow" },
    ];
  }

  static setBorderThickness(panel, value) {
    panel.borderThickness = Panel.getBorderThickness({ borderThickness: value });
    delete panel.hideBorder;
    const syncTabs = (tabs) => (tabs || []).forEach((tab) => {
      tab.borderThickness = panel.borderThickness;
      syncTabs(tab.nestedExitTabs);
    });
    syncTabs(panel.exitTabs);
  }

  deleteExitTab(index, secondaryIndex) {
    const exitTab = this.exitTabs[index];
    if (!exitTab) {
      return;
    }

    if (
      typeof secondaryIndex === "number" &&
      secondaryIndex > -1 &&
      exitTab.nestedExitTabs &&
      secondaryIndex < exitTab.nestedExitTabs.length
    ) {
      exitTab.nestedExitTabs.splice(secondaryIndex, 1);
      return;
    }

    this.exitTabs.splice(index, 1);
  }

  duplicateExitTab(index) {
    const exisitingTab = this.exitTabs[index];

    const newNest = [];

    const maxNested =
      typeof ExitTab !== "undefined" && ExitTab.prototype.maxNested != null
        ? ExitTab.prototype.maxNested
        : exisitingTab.nestedExitTabs.length;

    for (const nest of exisitingTab.nestedExitTabs) {
      if (newNest.length >= maxNested) {
        break;
      }
      newNest.push(Object.assign(new ExitTab(), nest));
    }

    const exitTab = new ExitTab({
      number: exisitingTab.number,
      position: exisitingTab.position,
      width: exisitingTab.width,
      color: exisitingTab.color,
      variant: exisitingTab.variant,
      icon: exisitingTab.icon,
      squareCorners: exisitingTab.squareCorners,
      fullBorder: exisitingTab.fullBorder,
      borderThickness: exisitingTab.borderThickness,
      minHeight: exisitingTab.minHeight,
      nestedExitTabs: newNest,
      verticalArrangement: exisitingTab.verticalArrangement,
      caStyle: exisitingTab.caStyle,
      profileId: exisitingTab.profileId,
    });

    this.exitTabs.push(exitTab);
  }
}

/* vvv DO NOT CHANGE THIS, IDK WHY BUT THE ENTIRE PROGRAM BREAKS WITHOUT THIS LINE vvv */
Panel.prototype.cornerType = ["Sharp", "Round"];
/* ^^^ DO NOT CHANGE THIS, IDK WHY BUT THE ENTIRE PROGRAM BREAKS WITHOUT THIS LINE ^^^ */

Panel.prototype.defaultBorderRadius = 0.75;

// Apply the saved default before the first panel is made.
Panel.useOldBorderWidth(Panel.readOldBorderWidthSetting() === true);

const cloneSignMakerValue = (value, seen = new WeakMap()) => {
  if (value === null || typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return seen.get(value);
  }

  if (Array.isArray(value)) {
    const clonedArray = [];
    seen.set(value, clonedArray);

    for (const item of value) {
      clonedArray.push(cloneSignMakerValue(item, seen));
    }

    return clonedArray;
  }

  const clonedObject = Object.create(Object.getPrototypeOf(value));
  seen.set(value, clonedObject);

  for (const key of Object.keys(value)) {
    clonedObject[key] = cloneSignMakerValue(value[key], seen);
  }

  return clonedObject;
};

class Post {
  /**
   * Post that contains the panels.
   * @param {string} polePosition - Position of the poles on which to display the panels.
   * @param {number} [lanesWide=1] - How many lanes wide the post should appear to be.
   * @param {string} [color=Post.prototype.colors[0]] - Visual color treatment for the post.
   */
  constructor(polePosition = "Right", lanesWide = 1, color = Post.prototype.colors?.[0]) {
    polePosition = Post.retiredPolePositions[polePosition] ?? polePosition;
    if (this.polePositions.includes(polePosition)) {
      this.polePosition = polePosition;
    } else {
      this.polePosition = "Right";
    }
    if (lanesWide >= 1 && lanesWide <= 6) {
      this.lanesWide = lanesWide;
    } else {
      this.lanesWide = 1;
    }
    const availableColors = Array.isArray(Post.prototype.colors)
      ? Post.prototype.colors
      : ["Silver"];
    if (availableColors.includes(color)) {
      this.color = color;
    } else {
      this.color = availableColors[0];
    }

    const defaultThickness =
      typeof Post.prototype.defaultThickness === "number"
        ? Post.prototype.defaultThickness
        : 1;
    this.thickness = this.normalizeThickness(defaultThickness);

    this.copySignsOnly = true;
    this.joinMatchingBanners = true;
    this.showBlockBoundingBoxes = false;
    this.showAlignmentGuides = false;
    this.alignmentGuideSpacing = 4;
    this.alignmentGuidePhase = 0;
    this.panels = [];
    this.panelSpacing = 1;
  }

  /**
   * Create a new panel for the post. Add it to the end of the list of existing panels.
   */
  newPanel({ useDeviceDefaults = true } = {}) {
    const newSign = new Sign();
    // Settings → Defaults (GuideArrowDefaults.js) for new panels only; built-in
    // templates opt out. Panels made before that editor script loads wait for it.
    if (useDeviceDefaults) (Post.applyDefaults || Post.pendingDefaults.push.bind(Post.pendingDefaults))(newSign);
    newSign.newSubPanel();


    const newPanel = new Panel(newSign, undefined);
    newPanel.newExitTab();

    this.panels.push(newPanel);
  }

  /**
   * Duplicate an existing panel. Add it immediately after the panel being duplicated.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post.
   */
  /**
   * Duplicate an existing panel. Add it immediately after the panel being duplicated.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post.
   */
  duplicatePanel(panelIndex) {
    const existingPanel = this.panels[panelIndex];

    if (!existingPanel) {
      return;
    }

    const newPanel = cloneSignMakerValue(existingPanel);
    this.panels.splice(panelIndex + 1, 0, newPanel);
  }

  /**
   * Delete an existing panel at the requested index.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post to delete.
   */
  deletePanel(panelIndex) {
    this.panels.splice(panelIndex, 1);
  }

  /**
   * Shift the requested panel to the left one position swapping it with that panel to the left.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post to shift left.
   * @return {number} The new index of the shifted panel.
   */
  shiftLeft(panelIndex) {
    // If already at the far left end, return.
    if (panelIndex <= 0) {
      return panelIndex;
    }
    this.panels.splice(panelIndex - 1, 2, this.panels[panelIndex], this.panels[panelIndex - 1]);
    return panelIndex - 1;
  }

  /**
   * Shift the requested panel to the right one position swaping it with that panel to the right.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post to shift right.
   * @return {number} The new index of the shifted panel.
   */
  shiftRight(panelIndex) {
    // If already at the far right end, return.
    if (panelIndex >= this.panels.length - 1) {
      return panelIndex;
    }
    this.panels.splice(panelIndex, 2, this.panels[panelIndex + 1], this.panels[panelIndex]);
    return panelIndex + 1;
  }

  /**
   * Move a panel to a new position within the list.
   * @param {number} fromIndex - Current position of the panel.
   * @param {number} toIndex - Target insertion index (before adjustment for removal).
   * @return {number} The new index of the moved panel.
   */
  movePanel(fromIndex, toIndex) {
    const panelCount = this.panels.length;
    if (panelCount < 2) {
      return fromIndex;
    }

    const clampIndex = (value, max) => Math.max(0, Math.min(value, max));
    const normalizedFrom = clampIndex(fromIndex, panelCount - 1);
    let normalizedTo = clampIndex(toIndex, panelCount);

    if (
      normalizedFrom === normalizedTo ||
      normalizedFrom + 1 === normalizedTo
    ) {
      return normalizedFrom;
    }

    const [panel] = this.panels.splice(normalizedFrom, 1);
    if (!panel) {
      return normalizedFrom;
    }

    if (normalizedTo > normalizedFrom) {
      normalizedTo--;
    }

    this.panels.splice(normalizedTo, 0, panel);
    return normalizedTo;
  }

  normalizeThickness(value) {
    const fallback =
      typeof Post.prototype.defaultThickness === "number"
        ? Post.prototype.defaultThickness
        : 1;
    const parsed =
      typeof value === "string" ? parseFloat(value) : Number(value);
    return Math.min(2.5, Math.max(0, Number.isFinite(parsed) ? parsed : fallback));
  }

  static get defaultHeight() { return 30; }

  static normalizeHeight(value) {
    const height = parseFloat(value);
    return Number.isFinite(height) ? Math.min(60, Math.max(24, height)) : Post.defaultHeight;
  }
}

// Removed presets, and the standard position each one opens with now.
Post.retiredPolePositions = {
  FDOTStreetMastLeft: "Left",
  FDOTStreetMastRight: "Right",
  FDOTStreetBracketLeft: "Left",
  FDOTStreetBracketRight: "Right",
};

Post.prototype.polePositions = [
  "Left",
  "Right",
  "Overhead",
  "Rural",
  "Center"
];

Post.prototype.colors = [
  "Silver",
  "Black",
  "Brown",
  "Red"
];

Post.prototype.defaultThickness = 1;

Post.prototype.normalizeAlignmentGuideSpacing = function (value) {
		const fallback = Post.prototype.defaultAlignmentGuideSpacing || 4;
		const parsed =
			typeof value === "string" ? parseFloat(value) : Number(value);
		return Number.isFinite(parsed)
			? Math.min(15, Math.max(1, parsed))
			: fallback;
	};

Post.prototype.normalizeAlignmentGuidePhase = function (value, spacing = this.alignmentGuideSpacing) {
		const normalizedSpacing = this.normalizeAlignmentGuideSpacing(spacing);
		const fallback = Post.prototype.defaultAlignmentGuidePhase || 0;
		const parsed =
			typeof value === "string" ? parseFloat(value) : Number(value);
		return Number.isFinite(parsed)
			? Math.min(normalizedSpacing, Math.max(0, parsed))
			: Math.min(normalizedSpacing, Math.max(0, fallback));
	};

Post.prototype.defaultAlignmentGuideSpacing=4;
Post.prototype.defaultAlignmentGuidePhase=0;
Post.pendingDefaults=[];

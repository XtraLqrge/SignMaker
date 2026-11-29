/* Round adjacent corners: where a divider meets the panel border or another
   divider, fill the corners of the areas on either side with an inverse
   quarter circle, as on Australian guide signs. The fills are drawn in one SVG
   per sign after layout, from each divider's painted position. */
window.SignMakerDividerCorners = (() => {
  const LAYER_CLASS = "dividerCornerLayer";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const sideLabels = {
    horizontal: { Both: "Both", Start: "Top", End: "Bottom" },
    vertical: { Both: "Both", Start: "Left", End: "Right" },
  };
  const sides = ["Both", "Start", "End"];
  const radiusLimits = [0, 5];

  const normalizeSides = value => sides.includes(value) ? value : "Both";
  const normalizeRadius = (value, fallback = 0.75) => {
    const radius = Number(value);
    return Number.isFinite(radius)
      ? Math.round(Math.max(radiusLimits[0], Math.min(radiusLimits[1], radius)) * 100) / 100
      : fallback;
  };

  // Settings are stored flat, under a prefix: "roundCorner" on a divider block
  // and "subDividerRoundCorner" on a sign (for its subpanel dividers).
  const settings = (source = {}, prefix = "roundCorner") => ({
    enabled: source[prefix + "s"] === true || source[prefix + "s"] === "true",
    radius: normalizeRadius(source[prefix + "Radius"]),
    matchPanel: source[prefix + "MatchPanel"] === true || source[prefix + "MatchPanel"] === "true",
    sides: normalizeSides(source[prefix + "Sides"]),
  });

  const normalize = (target, prefix = "roundCorner") => {
    if (!target) return target;
    const value = settings(target, prefix);
    target[prefix + "s"] = value.enabled;
    target[prefix + "Radius"] = value.radius;
    target[prefix + "MatchPanel"] = value.matchPanel;
    target[prefix + "Sides"] = value.sides;
    return target;
  };

  const mark = (node, value) => {
    if (!node) return;
    if (!value?.enabled) {
      delete node.dataset.roundCorners;
      delete node.dataset.roundCornerRadius;
      return;
    }
    node.dataset.roundCorners = value.sides;
    node.dataset.roundCornerRadius = value.matchPanel ? "panel" : String(value.radius);
  };

  const labelsFor = vertical => sideLabels[vertical ? "vertical" : "horizontal"];

  const cssPx = (value, context) => {
    const raw = String(value || "").trim();
    const number = parseFloat(raw);
    if (!Number.isFinite(number)) return 0;
    if (raw.endsWith("rem")) return number * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
    if (raw.endsWith("em")) return number * (parseFloat(getComputedStyle(context).fontSize) || 16);
    return number;
  };

  const isPainted = color => {
    const normalized = String(color || "").replace(/\s+/g, "").toLowerCase();
    return !!normalized && normalized !== "transparent" && normalized !== "rgba(0,0,0,0)";
  };

  const signGeometry = signElmt => {
    const style = getComputedStyle(signElmt);
    const rect = signElmt.getBoundingClientRect();
    const border = {
      top: parseFloat(style.borderTopWidth) || 0,
      right: parseFloat(style.borderRightWidth) || 0,
      bottom: parseFloat(style.borderBottomWidth) || 0,
      left: parseFloat(style.borderLeftWidth) || 0,
    };
    // offsetWidth rounds; the layout width keeps fractional pixels.
    const extent = (axis, start, end) => {
      const size = parseFloat(style[axis]);
      if (!Number.isFinite(size)) return 0;
      if (style.boxSizing === "border-box") return size;
      const pad = (parseFloat(style["padding" + start]) || 0) + (parseFloat(style["padding" + end]) || 0);
      return size + pad + border[start.toLowerCase()] + border[end.toLowerCase()];
    };
    const width = extent("width", "Left", "Right") || signElmt.offsetWidth;
    const height = extent("height", "Top", "Bottom") || signElmt.offsetHeight;
    const scaleX = rect.width ? width / rect.width : 1;
    const scaleY = rect.height ? height / rect.height : scaleX;
    const outerRadius = Math.max(0, parseFloat(style.borderTopLeftRadius) || 0);
    return {
      style, rect, border, width, height, scaleX, scaleY,
      inner: { left: border.left, top: border.top, right: width - border.right, bottom: height - border.bottom },
      panelRadius: Math.max(0, outerRadius - Math.max(border.top, border.left)),
    };
  };

  const localRect = (geometry, rect) => ({
    left: (rect.left - geometry.rect.left) * geometry.scaleX,
    right: (rect.right - geometry.rect.left) * geometry.scaleX,
    top: (rect.top - geometry.rect.top) * geometry.scaleY,
    bottom: (rect.bottom - geometry.rect.top) * geometry.scaleY,
  });

  const visible = node => {
    const style = getComputedStyle(node);
    return style.display !== "none" && style.visibility !== "hidden";
  };

  // The painted line of a divider, in sign coordinates (relative to its border box).
  const lineFor = (node, geometry) => {
    if (!visible(node)) return null;
    const isSubDivider = node.classList.contains("subDivider");
    if (isSubDivider && node.classList.contains("hiddenDividerWithAplArrow")) return null;
    // The APL arrow row's divider cells draw nothing unless the dividers are extended.
    if (node.classList.contains("aplArrowRowDivider") && !node.closest(".aplExtendDividers")) return null;
    const vertical = isSubDivider || node.classList.contains("vertical");
    const style = getComputedStyle(node);
    let color = style.backgroundColor;
    let rect;
    if (node._paintedLineRect && node.classList.contains("fullBleedDividerPainted")) {
      const painted = node._paintedLineRect;
      rect = { left: painted.left, right: painted.left + painted.width, top: painted.top, bottom: painted.top + painted.height };
    } else {
      rect = localRect(geometry, node.getBoundingClientRect());
    }
    if (isSubDivider && node.classList.contains("hasArrow")) {
      // The visible line is the ::before, which stops above the divider arrow.
      const before = getComputedStyle(node, "::before");
      if (before.content && before.content !== "none") {
        const top = cssPx(before.top, node), bottom = cssPx(before.bottom, node);
        const width = cssPx(before.width, node) || (rect.right - rect.left);
        const center = (rect.left + rect.right) / 2;
        rect = { left: center - width / 2, right: center + width / 2, top: rect.top + top, bottom: rect.bottom - bottom };
        color = before.backgroundColor;
      }
    }
    if (!isPainted(color)) color = geometry.style.getPropertyValue("--panelBorderColor").trim() || geometry.style.borderTopColor;
    if (rect.right - rect.left <= 0 || rect.bottom - rect.top <= 0) return null;
    return { node, vertical, rect, color };
  };

  // Where one end of a line meets the border or a crossing divider, return the
  // edge it meets and the far side of that divider (for the border, its inner
  // edge); otherwise null (the end is free).
  const meetingEdge = (line, end, geometry, lines, tolerance) => {
    const { rect } = line;
    const crosses = (other, from, to) => other.rect[from] - tolerance <= rect[from] && rect[to] <= other.rect[to] + tolerance;
    const [low, high, crossFrom, crossTo, innerLow, innerHigh] = line.vertical
      ? ["top", "bottom", "left", "right", geometry.inner.top, geometry.inner.bottom]
      : ["left", "right", "top", "bottom", geometry.inner.left, geometry.inner.right];
    const at = end === "start" ? rect[low] : rect[high];
    if (end === "start" && at <= innerLow + tolerance) return { edge: innerLow, far: innerLow };
    if (end === "end" && at >= innerHigh - tolerance) return { edge: innerHigh, far: innerHigh };
    for (const other of lines) {
      if (other === line || other.vertical === line.vertical || !crosses(other, crossFrom, crossTo)) continue;
      if (at >= other.rect[low] - tolerance && at <= other.rect[high] + tolerance) {
        return end === "start"
          ? { edge: other.rect[high], far: other.rect[low] }
          : { edge: other.rect[low], far: other.rect[high] };
      }
    }
    return null;
  };

  // The area outside a quarter circle, in the corner at (x, y). dx and dy
  // point from the corner into the rounded area. The fill also reaches a pixel
  // back into the divider and the edge it meets, so antialiasing leaves no seam.
  const OVERLAP = 1;
  const filletPath = (x, y, dx, dy, r) => {
    const sweep = dx * dy > 0 ? 0 : 1;
    const f = value => Math.round(value * 1000) / 1000;
    const ox = x - dx * OVERLAP, oy = y - dy * OVERLAP;
    return `M${f(ox)} ${f(y + dy * r)}L${f(ox)} ${f(oy)}L${f(x + dx * r)} ${f(oy)}L${f(x + dx * r)} ${f(y)}` +
      `A${f(r)} ${f(r)} 0 0 ${sweep} ${f(x)} ${f(y + dy * r)}Z`;
  };

  const rectPath = (left, top, right, bottom) => {
    const f = value => Math.round(value * 1000) / 1000;
    return `M${f(left)} ${f(top)}H${f(right)}V${f(bottom)}H${f(left)}Z`;
  };

  const filletsFor = (line, geometry, lines, tolerance) => {
    const { rect, node } = line;
    const mode = normalizeSides(node.dataset.roundCorners);
    const radiusSetting = node.dataset.roundCornerRadius;
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    let r = radiusSetting === "panel" ? geometry.panelRadius : normalizeRadius(radiusSetting) * rootSize;
    const startMeet = meetingEdge(line, "start", geometry, lines, tolerance);
    const endMeet = meetingEdge(line, "end", geometry, lines, tolerance);
    if (!(r > 0) || (!startMeet && !endMeet)) return [];
    const start = startMeet ? startMeet.edge : null, end = endMeet ? endMeet.edge : null;
    // Join the line's end to the edge it meets, across a crossing divider.
    const bridge = (meet, lineEnd) => [Math.min(meet.far, meet.edge, lineEnd) - OVERLAP, Math.max(meet.far, meet.edge, lineEnd) + OVERLAP];
    const startSide = mode !== "End", endSide = mode !== "Start";
    const paths = [];
    if (!line.vertical) {
      const span = (end ?? rect.right) - (start ?? rect.left);
      r = Math.min(r, start !== null && end !== null ? span / 2 : span);
      for (const [x, dx, meet] of [[start, 1, startMeet], [end, -1, endMeet]]) {
        if (x === null) continue;
        const [from, to] = bridge(meet, dx > 0 ? rect.left : rect.right);
        paths.push(rectPath(from, rect.top, to, rect.bottom));
        if (startSide) paths.push(filletPath(x, rect.top, dx, -1, r));
        if (endSide) paths.push(filletPath(x, rect.bottom, dx, 1, r));
      }
    } else {
      const span = (end ?? rect.bottom) - (start ?? rect.top);
      r = Math.min(r, start !== null && end !== null ? span / 2 : span);
      for (const [y, dy, meet] of [[start, 1, startMeet], [end, -1, endMeet]]) {
        if (y === null) continue;
        const [from, to] = bridge(meet, dy > 0 ? rect.top : rect.bottom);
        paths.push(rectPath(rect.left, from, rect.right, to));
        if (startSide) paths.push(filletPath(rect.left, y, -1, dy, r));
        if (endSide) paths.push(filletPath(rect.right, y, 1, dy, r));
      }
    }
    return paths;
  };

  const clear = signElmt => signElmt?.querySelectorAll(`:scope > .${LAYER_CLASS}`).forEach(layer => layer.remove());

  const refresh = signElmt => {
    if (!signElmt?.isConnected) return;
    const rounded = signElmt.querySelectorAll(":is(.dividerElement, .subDivider, .aplArrowDivider)[data-round-corners]");
    if (!rounded.length) {
      clear(signElmt);
      return;
    }
    const geometry = signGeometry(signElmt);
    const lines = [...signElmt.querySelectorAll(".dividerElement, .subDivider, .aplArrowDivider")]
      .filter(node => !node.closest(`.${LAYER_CLASS}`))
      .map(node => lineFor(node, geometry)).filter(Boolean);
    const tolerance = Math.max(2, Math.max(geometry.border.top, geometry.border.left) / 2);
    const groups = new Map();
    for (const line of lines) {
      if (!line.node.dataset.roundCorners) continue;
      const paths = filletsFor(line, geometry, lines, tolerance);
      if (!paths.length) continue;
      groups.set(line.color, [...(groups.get(line.color) || []), ...paths]);
    }
    clear(signElmt);
    if (!groups.size) return;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.classList.add(LAYER_CLASS);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", String(geometry.width));
    svg.setAttribute("height", String(geometry.height));
    svg.setAttribute("viewBox", `0 0 ${geometry.width} ${geometry.height}`);
    // Absolute children are placed from the padding box; shift to the border box.
    svg.style.left = `${-geometry.border.left}px`;
    svg.style.top = `${-geometry.border.top}px`;
    // One path per shape: overlapping subpaths of opposite winding in a single
    // path would cancel out and leave holes.
    for (const [color, paths] of groups) {
      const group = document.createElementNS(SVG_NS, "g");
      group.setAttribute("fill", color);
      for (const d of paths) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", d);
        group.appendChild(path);
      }
      svg.appendChild(group);
    }
    signElmt.appendChild(svg);
  };

  return { sides, radiusLimits, labelsFor, settings, normalize, normalizeRadius, mark, refresh, clear };
})();

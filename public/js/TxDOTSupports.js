/* TxDOT overhead sign structures, drawn head on: the elevation a driver sees.
 * See docs/txdot-supports.md for the standard sheet behind each preset.
 * Dimensions come from the sheets in feet (1 rem = 1 ft = 12 in) and member
 * sizes scale with Post Thickness. They register with the FDOT renderer, which
 * owns the Post Type menu, mounting line and export.
 */
(() => {
  const api = window.SignMakerFDOTSupports;
  if (!api?.register) return;
  const inch = (value) => value / 12;
  const MACADAMIA = "#ccac86"; // Sherman Williams SW 6142, San Antonio theme base color

  /* ---------- Presets ---------- */

  const state = "TxDOT", houston = "TxDOT Houston", sanAntonio = "TxDOT San Antonio";
  const sides = (id, label, index, kind, options) => ["Left", "Right"].map((position) =>
    [`${id}${position}`, label, index, position, kind, { ...options, side: position.toLowerCase() }]);
  const truss = { trussSettings: true, trussDepth: 4.5, trussPanelLength: 5, tones: true };
  const definitions = [
    // Statewide. Sign bridges: a four-chord box truss on two-column W-shape towers (OSBT).
    ["TxDOTOSB", "Sign bridge", "OSB-Z1 / OSBT / OSBC", "Overhead", "txTruss", { ...truss, group: state, span: "bridge", upright: "tower", column: 12 }],
    ["TxDOTHOSB", "High-level sign bridge", "HOSB-Z1 / OSBT", "Overhead", "txTruss", { ...truss, group: state, span: "bridge", upright: "tower", column: 18 }],
    ["TxDOTOSBSingleColumn", "Sign bridge, single columns", "OSBC-SC-Z1 / OSBS-SC", "Overhead", "txTruss", { ...truss, group: state, span: "bridge", upright: "round", diameter: 36 }],
    ["TxDOTOSBDMS", "DMS sign bridge", "OSB-Z1 / DMS(TM)", "Overhead", "txTruss", { ...truss, group: state, span: "bridge", upright: "tower", column: 12, dms: true }],
    // Cantilevers: the same truss clamped to a steel pipe tower (COSSD).
    ...sides("TxDOTCOSS", "Cantilever", "COSS-Z1 / COSSD", "txTruss", { ...truss, group: state, span: "cantilever", upright: "pipe", pipe: 24 }),
    ...sides("TxDOTHCOSS", "High-level cantilever", "HCOSS-Z1 / COSSD", "txTruss", { ...truss, group: state, span: "cantilever", upright: "pipe", pipe: 30 }),
    ...sides("TxDOTCOSSDMS", "DMS cantilever", "COSS-Z1 / DMS(TM)", "txTruss", { ...truss, group: state, span: "cantilever", upright: "pipe", pipe: 24, dms: true }),
    ["TxDOTCOSSDouble", "Double cantilever", "COSSD", "Center", "txTruss", { ...truss, group: state, span: "tee", upright: "pipe", pipe: 30 }],
    // Monotubes: a 24-inch pipe with hot-bent 90-degree elbows.
    ["TxDOTMonotubeSpan", "Monotube span", "MS(1)-22", "Overhead", "txMonotube", { group: state, radius: 11 }],
    ...sides("TxDOTMonotube", "Monotube cantilever", "MC(1)-22", "txMonotube", { group: state, radius: 11 }),
    ...sides("TxDOTMonotubeDMS", "Monotube DMS cantilever", "MDM(1)-07", "txMonotube", { group: state, radius: 12, dms: true }),
  ];
  // Houston District: cast-in-place concrete columns in three surface schemes.
  const schemes = [["WS", "wave"], ["VS", "vertical"], ["HS", "horizontal"]];
  for (const [code, name] of schemes) {
    const options = { ...truss, group: houston, upright: "houston", scheme: code };
    definitions.push(
      [`TxDOTHouOSB${code}`, `Sign bridge, ${name} scheme`, `OSB-${code}-25 (HOU)`, "Overhead", "txTruss", { ...options, span: "bridge" }],
      ...sides(`TxDOTHouCOSS${code}`, `Cantilever, ${name} scheme`, `COSS-${code}-25 (HOU)`, "txTruss", { ...options, span: "cantilever" }),
      [`TxDOTHouBTOSS${code}`, `Braced tee, ${name} scheme`, `BTOSS-${code}-25 (HOU)`, "Center", "txTruss", { ...options, span: "tee" }],
    );
  }
  definitions.push(["TxDOTHouOSBBarrier", "Sign bridge, towers in barrier", "CTB(OSB-1)-24 (HOU) / OSB-Z1", "Overhead", "txTruss",
    { ...truss, group: houston, span: "bridge", upright: "tower", column: 12, barrier: true }]);
  // San Antonio District: themed concrete columns. Sign bridges use a 5.5 ft truss.
  for (const [code, name] of [["HillCountry", "Hill Country"], ["Mission", "Mission"]]) {
    const theme = code === "HillCountry" ? "hill" : "mission";
    const sheet = `${name} Theme`;
    definitions.push(
      [`TxDOTSatOSB${code}`, `Sign bridge, ${name} theme`, `${sheet} OSB`, "Overhead", "txTruss", { ...truss, trussDepth: 5.5, group: sanAntonio, span: "bridge", upright: "sat", theme }],
      ...sides(`TxDOTSatCOSB${code}`, `Cantilever, ${name} theme`, `${sheet} COSB`, "txTruss", { ...truss, group: sanAntonio, span: "cantilever", upright: "sat", theme }),
    );
  }

  /* ---------- Truss layout ---------- */

  // Bridges: standard panels from each end, with one to three shorter panels at
  // midspan (OSB-Z1: "Vary panel(s) 2'-6" to 5'-0""). Diagonals slope down
  // toward midspan; a center panel with an odd count is X-braced (detail H).
  function bridgePoints(start, end, panel) {
    const length = end - start;
    let each = Math.floor(length / (2 * panel));
    let middle = length - 2 * each * panel;
    let parts = [];
    if (middle > 0.01) {
      if (middle < panel / 2 && each > 0) { each -= 1; middle += 2 * panel; }
      const count = middle <= panel ? 1 : middle <= 2 * panel ? 2 : 3;
      parts = Array(count).fill(middle / count);
    }
    const lengths = [...Array(each).fill(panel), ...parts, ...Array(each).fill(panel)];
    const points = [start];
    for (const value of lengths) points.push(points[points.length - 1] + value);
    points[points.length - 1] = end;
    return points;
  }

  // Cantilevers: standard panels out from the tower, closing with one between
  // half and a whole panel (COSSD: 2'-6" min, 5'-0" max).
  function cantileverPoints(from, to, panel) {
    const dir = Math.sign(to - from) || 1;
    const length = Math.abs(to - from);
    const lengths = Array(Math.floor(length / panel)).fill(panel);
    const rest = length - lengths.length * panel;
    if (rest > 0.01) {
      if (rest >= panel / 2 || !lengths.length) lengths.push(rest);
      else { lengths.pop(); lengths.push((panel + rest) / 2, (panel + rest) / 2); }
    }
    const points = [from];
    for (const value of lengths) points.push(points[points.length - 1] + dir * value);
    return points;
  }

  /* ---------- Shared pieces ---------- */

  function concreteDefs(id, base) {
    return `<linearGradient id="${id}"><stop stop-color="${base.dark}"/><stop offset="0.12" stop-color="${base.mid}"/>` +
      `<stop offset="0.45" stop-color="${base.light}"/><stop offset="0.8" stop-color="${base.mid}"/><stop offset="1" stop-color="${base.dark}"/></linearGradient>`;
  }

  function context(ctx) {
    const { parts, n, rect, path, mixColor, light, mid, dark, t, bottom } = ctx;
    const gray = { light: "#dcdcd6", mid: "#c6c6bf", dark: "#a2a29b" };
    const tan = { light: mixColor(MACADAMIA, "#fff", 0.3), mid: MACADAMIA, dark: mixColor(MACADAMIA, "#000", 0.25) };
    parts.push(`<defs>${concreteDefs("txConcrete", gray)}${concreteDefs("txTan", tan)}</defs>`);
    const plate = (x, y, width, height, fill = "url(#metalHorizontal)") =>
      rect(x - width / 2, y, width, height, fill, `stroke="${dark}" stroke-width="0.025"`);
    const nut = (x, y) => rect(x - 0.07, y - 0.1, 0.14, 0.1, dark, `stroke="${light}" stroke-width="0.015"`);
    // Base plate on anchor bolts over the drilled shaft (COSSF, OSB-FD).
    const anchorBase = (x, width) => {
      rect(x - width * 1.1, bottom - 0.05, width * 2.2, 0.6, "url(#concrete)", 'rx="0.06"');
      plate(x, bottom - 0.22, width + 0.7, 0.18);
      for (const dir of [-1, 1]) for (const offset of [0.12, 0.32]) {
        const bx = x + dir * (width / 2 + offset);
        rect(bx - 0.035, bottom - 0.42, 0.07, 0.22, mid);
        nut(bx, bottom - 0.22);
      }
    };
    return { ...ctx, gray, tan, plate, nut, anchorBase, line: (d, stroke = dark, width = 0.03, extra = "") => path(d, "none", stroke, width, extra), t: Math.min(2.5, Math.max(0.08, t)) };
  }

  /* ---------- Uprights ---------- */

  // OSBT tower: two W-shape columns S apart along the road, so the near column
  // hides the far one and the bracing. The webs run along the span, so the
  // driver sees the full depth, with both flanges edge-on (OSBT plan at truss
  // bearing angle). The column rises 10" above the top chord.
  function wColumn(c, x, top, lower, chord) {
    const { rect, mid, light, dark, t, anchorBase, bottom } = c;
    const depth = inch(c.support.column) * t;
    const flange = Math.max(0.05, inch(0.6) * t);
    const columnTop = top - chord / 2 - inch(10);
    rect(x - depth / 2, columnTop, depth, bottom - columnTop, `url(#plate-middle)`, `stroke="${dark}" stroke-width="0.03"`);
    for (const dir of [-1, 1]) rect(x + dir * (depth / 2 - flange / 2) - flange / 2, columnTop, flange, bottom - columnTop, `url(#metal)`, `stroke="${dark}" stroke-width="0.02"`);
    // The truss bearing angle and top strut run between the columns, behind this one;
    // the strut's end plate shows near the top.
    rect(x - depth / 2, columnTop + inch(2), depth, inch(3), mid, `stroke="${dark}" stroke-width="0.02"`);
    anchorBase(x, depth);
    return columnTop;
  }

  // OSBC-SC: a round reinforced-concrete column (30" to 42"), its top D/2 minus
  // 10 1/4" above the truss centerline. A W8x18 bearing beam (seen end-on) under
  // the top chord carries the truss; a friction collar wraps the bottom chord.
  function roundColumn(c, x, top, lower, chord) {
    const { rect, dark, mid, light, t, bottom, n, parts } = c;
    const diameter = inch(c.support.diameter) * t;
    const center = (top + lower) / 2;
    const columnTop = center - ((lower - top) / 2 - inch(10.25));
    rect(x - diameter / 2, columnTop, diameter, bottom - columnTop, "url(#txConcrete)", `stroke="#9a9a93" stroke-width="0.03"`);
    // Friction collar (PL 4" x 3/8") at the bottom chord.
    rect(x - diameter / 2 - inch(0.4), lower - inch(2), diameter + inch(0.8), inch(4), "url(#metalHorizontal)", `stroke="${dark}" stroke-width="0.02"`);
    // Bearing plates and anchor rods up to the bearing beam.
    const beamDepth = inch(8) * t, beamFlange = inch(5.25) * t;
    const beamTop = top - beamDepth / 2;
    for (const dir of [-1, 1]) {
      rect(x + dir * diameter * 0.22 - inch(0.5), beamTop + beamDepth, inch(1), columnTop - beamTop - beamDepth, mid);
      rect(x + dir * diameter * 0.22 - inch(2.5), columnTop - inch(0.75), inch(5), inch(0.75), dark);
    }
    const web = Math.max(0.03, inch(0.23) * t);
    parts.push(`<path d="M${n(x - beamFlange / 2)} ${n(beamTop)} h${n(beamFlange)} v${n(inch(0.33))} h${n(-(beamFlange - web) / 2)} ` +
      `v${n(beamDepth - inch(0.66))} h${n((beamFlange - web) / 2)} v${n(inch(0.33))} h${n(-beamFlange)} v${n(-inch(0.33))} ` +
      `h${n((beamFlange - web) / 2)} v${n(-(beamDepth - inch(0.66)))} h${n(-(beamFlange - web) / 2)} Z" fill="url(#plate-near)" stroke="${dark}" stroke-width="0.02"/>`);
    rect(x - diameter * 0.75, bottom - 0.02, diameter * 1.5, 0.5, "url(#concrete)", 'rx="0.06"');
    return columnTop;
  }

  // COSSD: a steel pipe tower (16" to 30" OD) between the front and back chords,
  // capped with a 3/8" plate and vent plug. Connection plates at each chord are
  // seen edge-on, with stiffener plates beside the pipe.
  function pipeTower(c, x, top, lower, chord) {
    const { rect, path, n, dark, mid, light, t, plate, anchorBase, parts } = c;
    const od = inch(c.support.pipe) * t;
    const columnTop = top - chord / 2 - inch(3);
    rect(x - od / 2, columnTop, od, c.bottom - columnTop, "url(#metal)", `stroke="${dark}" stroke-width="0.03"`);
    plate(x, columnTop - inch(0.375), od + inch(1), inch(0.375));
    rect(x - inch(0.75), columnTop - inch(1.4), inch(1.5), inch(1), dark, 'rx="0.02"');
    for (const y of [top, lower]) {
      const width = od + 1.1;
      plate(x, y - chord / 2 - inch(1), width, inch(1));
      plate(x, y + chord / 2, width, inch(1));
      for (const dir of [-1, 1]) {
        const sx = x + dir * (od / 2 + 0.02);
        const outward = y === top ? -1 : 1;
        const base = y + outward * (chord / 2 + inch(1));
        path(`M${n(sx)} ${n(base)} L${n(sx + dir * 0.4)} ${n(base)} L${n(sx)} ${n(base + outward * 0.75)} Z`, mid, dark, 0.02);
        for (let b = 0; b < 3; b++) parts.push(`<circle cx="${n(x + dir * (od / 2 + 0.15 + b * 0.16))}" cy="${n(y)}" r="0.04" fill="${dark}"/>`);
      }
    }
    // Hand hole above the base (COSSF).
    rect(x - od * 0.16, c.bottom - 2.1, od * 0.32, 0.55, dark, 'rx="0.08"');
    anchorBase(x, od);
    return columnTop;
  }

  // Houston concrete columns (OSB / COSS / BTOSS -25 (HOU)). The driver sees
  // the narrow face: 3'-0" for the wave scheme, 2'-3" for vertical and
  // horizontal. Sign bridge columns are flush with the top of the chord angles;
  // cantilever and tee columns rise 3'-3" above the truss centerline.
  function houstonColumn(c, x, top, lower, chord) {
    const { rect, n, parts, line, bottom, support } = c;
    const center = (top + lower) / 2;
    const columnTop = support.span === "bridge" ? top - chord / 2 : center - 3.25;
    const width = support.scheme === "WS" ? 3 : 2.25;
    const left = x - width / 2, height = bottom - columnTop;
    if (support.scheme === "VS") {
      // Half-round flutes (3", 4" and 6" radii) on the long face stand proud of the
      // narrow face; the fractured granite form liner gives the face its texture.
      const outward = x < c.w / 2 ? -1 : 1;
      const ribX = outward < 0 ? left - inch(6) : left + width;
      rect(ribX, columnTop + 0.3, inch(6), height - 0.3, "url(#txConcrete)", `stroke="#9a9a93" stroke-width="0.025"`);
      rect(left, columnTop, width, height, "url(#txConcrete)", `stroke="#9a9a93" stroke-width="0.03"`);
      for (const offset of [0.35, 0.75, 1.3, 1.75]) line(`M${n(left + offset * width / 2.25)} ${n(columnTop + 0.4)} V${n(bottom)}`, "#a9a9a2", 0.025);
      let seed = Math.round(x * 97 + columnTop * 13);
      const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      const flecks = [];
      for (let i = 0; i < Math.round(height * width * 1.2); i++) {
        flecks.push(`M${n(left + 0.05 + random() * (width - 0.2))} ${n(columnTop + 0.3 + random() * (height - 0.4))}h${n(0.04 + random() * 0.12)}`);
      }
      parts.push(`<path d="${flecks.join("")}" stroke="#b9b9b2" stroke-width="0.035" stroke-opacity="0.7" stroke-linecap="round"/>`);
    } else {
      const fill = support.scheme === "WS" ? "url(#txConvex)" : "url(#txConcrete)";
      rect(left, columnTop, width, height, fill, `stroke="#9a9a93" stroke-width="0.03"`);
      // 2" x 1" reveals: 5'-0" apart (wave) or 2'-6" (horizontal), notching both edges.
      const spacing = support.scheme === "WS" ? 5 : 2.5;
      for (let y = bottom - 1.2; y > columnTop + 1; y -= spacing) {
        rect(left, y - inch(1), width, inch(2), "#b2b2ab");
        line(`M${n(left)} ${n(y + inch(1))} H${n(left + width)}`, "#ecece8", 0.02);
        parts.push(`<path d="M${n(left)} ${n(y - inch(1))} l${n(inch(1))} ${n(inch(0.5))} v${n(inch(1))} l${n(-inch(1))} ${n(inch(0.5))} Z M${n(left + width)} ${n(y - inch(1))} l${n(-inch(1))} ${n(inch(0.5))} v${n(inch(1))} l${n(inch(1))} ${n(inch(0.5))} Z" fill="#8f8f88"/>`);
      }
    }
    // 3/4" chamfers along the vertical edges.
    for (const edge of [left + inch(0.75), left + width - inch(0.75)]) line(`M${n(edge)} ${n(columnTop)} V${n(bottom)}`, "#b0b0a9", 0.02);
    rect(left - 0.5, bottom - 0.02, width + 1, 0.5, "url(#concrete)", 'rx="0.06"');
    return columnTop;
  }

  // San Antonio themes, seen from the side (the face toward traffic). Both are
  // 3'-0" deep and painted SW 6142 "Macadamia".
  function satColumn(c, x, top, lower, chord) {
    const { rect, n, parts, line, bottom, support } = c;
    const center = (top + lower) / 2;
    const depth = lower - top;
    const width = 3;
    const left = x - width / 2;
    const joint = mixTan(c, 0.35);
    if (support.theme === "hill") {
      // Hill Country: chiseled stone courses, smooth bands (3'-6" wide, 1'-6"
      // and 1'-0" tall), and rough stone below the lower band.
      const columnTop = Math.min(center - (support.span === "bridge" ? 2.83 : 3), top - chord / 2 - inch(1));
      rect(left, columnTop, width, bottom - columnTop, "url(#txTan)", `stroke="${joint}" stroke-width="0.03"`);
      const lowerBand = Math.max(columnTop + 6, bottom - 8.25);
      const upperBand = center + depth / 2 + 9.3;
      const bandF = center + depth / 2 + 0.2;
      const courses = (from, to, height) => {
        let row = 0;
        for (let y = from; y < to - 0.2; y += height, row++) {
          line(`M${n(left)} ${n(y)} H${n(left + width)}`, joint, 0.05);
          const split = left + width * (row % 2 ? 0.62 : 0.38);
          line(`M${n(split)} ${n(y)} V${n(Math.min(to, y + height))}`, joint, 0.04);
        }
        stipple(c, left, from, width, to - from);
      };
      courses(columnTop, bandF, 2);
      const band = (y, height, w = 3.5) => rect(x - w / 2, y, w, height, "url(#txTan)", `stroke="${joint}" stroke-width="0.04"`);
      band(bandF, inch(11.25), 3.375);
      if (upperBand > bandF + 2 && upperBand + 1.5 < lowerBand - 1) {
        courses(bandF + inch(11.25), upperBand, 2);
        band(upperBand, 1.5);
        courses(upperBand + 1.5, lowerBand, 2);
      } else {
        courses(bandF + inch(11.25), lowerBand, 2);
      }
      band(lowerBand, 1);
      // Rough stone finish down to the finished grade.
      let seed = Math.round(x * 31);
      const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      for (let y = lowerBand + 1; y < bottom - 0.3; y += 1.4) {
        let sx = left + 0.05;
        while (sx < left + width - 0.3) {
          const sw = Math.min(left + width - 0.05 - sx, 0.8 + random() * 0.9);
          parts.push(`<rect x="${n(sx)}" y="${n(y + 0.06)}" width="${n(sw - 0.08)}" height="${n(Math.min(1.28, bottom - y - 0.1))}" rx="0.18" fill="${mixTan(c, 0.08 + random() * 0.12)}" stroke="${joint}" stroke-width="0.04"/>`);
          sx += sw;
        }
      }
      rect(left - 0.5, bottom - 0.02, width + 1, 0.5, "url(#concrete)", 'rx="0.06"');
      return columnTop;
    }
    // Mission: a cornice (detail A) at the top and below the truss, a 2'-0"
    // band between beads (detail B), and a random-stone panel down the face.
    const columnTop = center - 2.83 - (support.span === "bridge" ? 0 : 0.17);
    rect(left, columnTop, width, bottom - columnTop, "url(#txTan)", `stroke="${joint}" stroke-width="0.03"`);
    const stoneTop = columnTop + 0.67 + 2;
    const stoneWidth = inch(8);
    parts.push(`<path d="M${n(x - stoneWidth / 2)} ${n(bottom)} V${n(stoneTop + stoneWidth / 2)} A${n(stoneWidth / 2)} ${n(stoneWidth / 2)} 0 0 1 ${n(x + stoneWidth / 2)} ${n(stoneTop + stoneWidth / 2)} V${n(bottom)} Z" fill="${mixTan(c, 0.18)}" stroke="${joint}" stroke-width="0.04"/>`);
    stipple(c, x - stoneWidth / 2, stoneTop + 0.2, stoneWidth, bottom - stoneTop - 0.2, 6);
    const cornice = (y) => {
      parts.push(`<path d="M${n(left - 0.42)} ${n(y)} H${n(left + width + 0.42)} V${n(y + inch(2))} L${n(left + width)} ${n(y + inch(8))} H${n(left)} L${n(left - 0.42)} ${n(y + inch(2))} Z" fill="url(#txTan)" stroke="${joint}" stroke-width="0.04"/>`);
    };
    const bead = (y) => rect(left - inch(2), y - inch(2), width + inch(4), inch(4), "url(#txTan)", `stroke="${joint}" stroke-width="0.03" rx="0.06"`);
    cornice(columnTop);
    const midCornice = center + depth / 2 + 4.25;
    if (midCornice + 2 < bottom - 8) cornice(midCornice);
    const bandBottom = bottom - 6;
    if (bandBottom - 2 > midCornice + 1) { bead(bandBottom); bead(bandBottom - 2); }
    rect(left - 0.5, bottom - 0.02, width + 1, 0.5, "url(#concrete)", 'rx="0.06"');
    return columnTop;
  }

  function mixTan(c, amount) { return c.mixColor(MACADAMIA, "#000", amount); }

  function stipple(c, x, y, width, height, density = 2) {
    let seed = Math.round(x * 53 + y * 7);
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const dots = [];
    for (let i = 0; i < Math.round(width * height * density); i++) {
      dots.push(`M${c.n(x + random() * width)} ${c.n(y + random() * height)}h0.04`);
    }
    if (dots.length) c.parts.push(`<path d="${dots.join("")}" stroke="${mixTan(c, 0.3)}" stroke-width="0.04" stroke-linecap="round"/>`);
  }

  const uprights = { tower: wColumn, round: roundColumn, pipe: pipeTower, houston: houstonColumn, sat: satColumn };

  /* ---------- DMS walkway ---------- */

  // A grated walkway beside the DMS, toward the upright, with cable handrails
  // on S4x7.7 brackets (MDM(1)-07; SB(SWL-1) and SWW(1) for truss supports).
  function walkway(c, from, to, floor, bracketTop) {
    const { rect, bar, n, parts, dark, mid } = c;
    const start = Math.min(from, to), end = Math.max(from, to);
    if (end - start < 1) return;
    rect(start, floor, end - start, inch(4), "url(#metalHorizontal)", `stroke="${dark}" stroke-width="0.02"`);
    for (let x = start + 0.1; x < end; x += 0.22) rect(x, floor + inch(0.5), 0.03, inch(3), dark);
    const count = Math.max(2, Math.ceil((end - start) / 5) + 1);
    const posts = Array.from({ length: count }, (_, i) => start + (end - start) * i / (count - 1));
    // Brackets hang from the structure and carry a 3'-6" cable handrail (three strands at 1'-0").
    for (const x of posts) bar(x, Math.min(bracketTop, floor - 3.5), x, floor + inch(17), inch(4), "url(#metal)");
    for (const height of [1.5, 2.5, 3.5]) {
      parts.push(`<path d="M${n(start)} ${n(floor - height)} H${n(end)}" stroke="${mid}" stroke-width="0.04"/>`);
    }
  }

  /* ---------- Truss structures ---------- */

  function renderTruss(ctx) {
    const c = context(ctx);
    const { support, member, rect, tones, t, left, right, px, pw, faces, mountCenter, n, parts } = c;
    const depth = c.truss.depth;
    const panel = c.truss.panelLength;
    const top = Math.max(1.15 + (support.span === "bridge" ? 0 : 1), mountCenter - depth / 2);
    const lower = top + depth;
    // Angles: chords L3x3 to L4x4, webs L2x2 to L3x3 (OSB-Z1 / COSS-Z1 truss details).
    const chord = Math.max(0.12, inch(3.5) * t);
    const web = Math.max(0.08, inch(2.5) * t);
    const signLeft = px, signRight = px + pw;
    let spans, uprightXs;
    if (support.span === "bridge") {
      uprightXs = [left, right];
      spans = [{ points: bridgePoints(left, right, panel), toward: null }];
    } else if (support.span === "tee") {
      const x = (signLeft + signRight) / 2;
      uprightXs = [x];
      spans = [
        { points: cantileverPoints(x, Math.max(0.3, signLeft - 0.4), panel), toward: x },
        { points: cantileverPoints(x, Math.min(c.w - 0.3, signRight + 0.4), panel), toward: x },
      ];
    } else {
      const x = support.side === "left" ? left : right;
      const free = support.side === "left" ? Math.min(c.w - 0.3, signRight + 0.4) : Math.max(0.3, signLeft - 0.4);
      uprightXs = [x];
      spans = [{ points: cantileverPoints(x, free, panel), toward: x }];
    }
    parts.push(`<g data-txdot-part="truss" data-panels="${spans.reduce((sum, span) => sum + span.points.length - 1, 0)}" data-depth="${n(depth)}">`);
    for (const { points, toward } of spans) {
      const mid = (left + right) / 2;
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1];
        const x1 = Math.min(a, b), x2 = Math.max(a, b);
        if (toward === null) {
          // Sign bridge: slope down toward midspan; X-brace a panel across it.
          if (x2 <= mid + 0.01) member(x1, top, x2, lower, web, tones.near);
          else if (x1 >= mid - 0.01) member(x1, lower, x2, top, web, tones.near);
          else { member(x1, top, x2, lower, web, tones.near); member(x1, lower, x2, top, web, tones.near); }
        } else {
          // Cantilever: each diagonal rises toward the upright (COSSD elevation).
          const towerSide = Math.abs(a - toward) < Math.abs(b - toward) ? a : b;
          const outer = towerSide === a ? b : a;
          member(outer, lower, towerSide, top, web, tones.near);
        }
      }
      for (const x of points) {
        if (uprightXs.some((u) => Math.abs(u - x) < 0.01) && support.upright !== "pipe") continue;
        member(x, top, x, lower, web, tones.near);
        for (const y of [top, lower]) {
          const dir = y === top ? 1 : -1;
          rect(x - 0.28, y + (dir > 0 ? 0 : -0.36), 0.56, 0.36, tones.near.base, `stroke="${tones.near.edge}" stroke-width="0.02"`);
          parts.push(`<circle cx="${n(x - 0.12)}" cy="${n(y + dir * 0.2)}" r="0.04" fill="${tones.near.lo}"/><circle cx="${n(x + 0.12)}" cy="${n(y + dir * 0.2)}" r="0.04" fill="${tones.near.lo}"/>`);
        }
      }
      // Chords run past the end vertical at a free end (COSSD: 4 1/2").
      const first = points[0], last = points[points.length - 1];
      const startX = toward === null ? first : first - Math.sign(last - first) * (support.upright === "pipe" ? inch(c.support.pipe) * t / 2 + 0.3 : 0.6);
      const endX = toward === null ? last : last + Math.sign(last - first) * inch(4.5);
      for (const y of [top, lower]) member(Math.min(startX, endX), y, Math.max(startX, endX), y, chord, tones.near);
    }
    parts.push("</g>");
    parts.push(`<g data-txdot-part="uprights">`);
    const draw = uprights[support.upright];
    for (const x of uprightXs) draw(c, x, top, lower, chord);
    if (support.barrier) {
      // CTB(OSB-1)-24 (HOU): the barrier flares to 6'-0"-7'-6" around each tower,
      // 2'-8" tall with a vertical face.
      for (const x of uprightXs) {
        rect(x - 3.375, c.bottom - 2.67, 6.75, 2.67, "url(#txConcrete)", `stroke="#9a9a93" stroke-width="0.03" rx="0.06"`);
        c.line(`M${n(x - 3.375)} ${n(c.bottom - 2.67 + inch(2))} H${n(x + 3.375)}`, "#ecece8", 0.02);
      }
    }
    parts.push("</g>");
    if (support.dms) {
      const face = faces.length ? faces : [{ x: px, w: pw, y: c.py, h: c.ph }];
      const dmsBottom = Math.max(...face.map((f) => f.y + f.h));
      const floor = Math.max(lower + 0.6, dmsBottom - 0.2);
      if (support.span === "bridge") walkway(c, signRight + 0.2, right - 0.8, floor, lower);
      else {
        const x = uprightXs[0];
        walkway(c, x < signLeft ? x + 1.3 : x - 1.3, x < signLeft ? signLeft - 0.2 : signRight + 0.2, floor, lower);
      }
    }
  }

  /* ---------- Monotubes ---------- */

  // MS(1)-22 / MC(1)-22 / MDM(1)-07: a 24" pipe post bent through 90 degrees
  // (11'-0" bend radius, 12'-0" for DMS) into the arm. Bolted flange splices
  // join the arm about 14' from each post; arms have up to four sections.
  function renderMonotube(ctx) {
    const c = context(ctx);
    const { support, rect, n, parts, dark, mid, light, t, left, right, px, pw, bottom, mountCenter, faces } = c;
    const tube = Math.max(0.35, inch(24) * t);
    const armY = mountCenter;
    const uprightXs = support.side ? [support.side === "left" ? left : right] : [left, right];
    const signLeft = px, signRight = px + pw;
    const free = support.side === "left" ? Math.min(c.w - 0.3, signRight + 0.5)
      : support.side === "right" ? Math.max(0.3, signLeft - 0.5) : null;
    const room = support.side ? Math.abs(free - uprightXs[0]) - 1.5 : (right - left) / 2 - 1.5;
    // The post keeps 1'-3" of straight pipe below the elbow.
    const radius = Math.max(tube, Math.min(support.radius, bottom - armY - 1.25, room));
    let d;
    if (support.side === "left") d = `M${n(left)} ${n(bottom)} V${n(armY + radius)} A${n(radius)} ${n(radius)} 0 0 1 ${n(left + radius)} ${n(armY)} H${n(free)}`;
    else if (support.side === "right") d = `M${n(right)} ${n(bottom)} V${n(armY + radius)} A${n(radius)} ${n(radius)} 0 0 0 ${n(right - radius)} ${n(armY)} H${n(free)}`;
    else d = `M${n(left)} ${n(bottom)} V${n(armY + radius)} A${n(radius)} ${n(radius)} 0 0 1 ${n(left + radius)} ${n(armY)} H${n(right - radius)} A${n(radius)} ${n(radius)} 0 0 1 ${n(right)} ${n(armY + radius)} V${n(bottom)}`;
    parts.push(`<g data-txdot-part="monotube" data-radius="${n(radius)}" fill="none" stroke-linecap="butt">`);
    parts.push(`<path d="${d}" stroke="${dark}" stroke-width="${n(tube)}"/>`);
    parts.push(`<path d="${d}" stroke="${mid}" stroke-width="${n(tube * 0.84)}"/>`);
    parts.push(`<path d="${d}" stroke="${light}" stroke-width="${n(tube * 0.26)}" stroke-opacity="0.85"/>`);
    parts.push("</g>");
    // Field splices: flange plates (2'-10" across, 2 1/2" + 3 1/2" thick) seen edge-on.
    const flange = (x) => {
      rect(x - inch(3), armY - inch(17), inch(6), inch(34), "url(#metal)", `stroke="${dark}" stroke-width="0.02"`);
      for (let k = -3; k <= 3; k++) {
        const y = armY + k * inch(4.6);
        rect(x - inch(5), y - inch(0.6), inch(10), inch(1.2), dark);
      }
    };
    const splices = [];
    if (support.side) {
      const post = uprightXs[0];
      const dir = Math.sign(free - post);
      const splice = post + dir * Math.max(radius + 1.5, Math.min(14, Math.abs(free - post) - 2));
      if (Math.abs(free - splice) > 1) splices.push(splice);
    } else {
      // Splices sit on straight arm; a span short enough to be all elbow has none.
      const a = left + Math.max(radius + 1.5, Math.min(14, (right - left) / 2 - 1)), b = right - (a - left);
      if (b - a > 2) {
        splices.push(a, b);
        const sections = Math.min(4, Math.max(1, Math.ceil((b - a) / 27.5)));
        for (let i = 1; i < sections; i++) splices.push(a + (b - a) * i / sections);
      }
    }
    splices.forEach(flange);
    // Hand holes (6" x 4 1/2"): on each post 2'-3" above the base, and on the arm beside each splice.
    for (const x of uprightXs) rect(x - inch(2.25), bottom - 2.25 - inch(3), inch(4.5), inch(6), dark, 'rx="0.06"');
    for (const x of splices) rect(x + (x < c.w / 2 ? 1.5 : -1.5) - inch(3), armY + tube / 2 - inch(2.25) - 0.05, inch(6), inch(2.25), dark, 'rx="0.04"');
    if (free !== null) rect(support.side === "left" ? free : free - inch(1), armY - tube / 2 - inch(0.5), inch(1), tube + inch(1), dark, 'rx="0.03"');
    for (const x of uprightXs) c.anchorBase(x, tube);
    if (support.dms) {
      const face = faces.length ? faces : [{ x: px, w: pw, y: c.py, h: c.ph }];
      const dmsBottom = Math.max(...face.map((f) => f.y + f.h));
      const post = uprightXs[0];
      const near = post < signLeft ? signLeft - 0.2 : signRight + 0.2;
      const end = post < signLeft ? Math.max(near - 12.25, post + radius * 0.35) : Math.min(near + 12.25, post - radius * 0.35);
      walkway(c, near, end, dmsBottom - 0.1, armY - 2);
    }
  }

  api.register(definitions, {
    txTruss: { frontView: true, tones: true, render: (ctx) => renderTruss(withDefs(ctx)) },
    txMonotube: {
      frontView: true, padding: 12,
      render: (ctx) => renderMonotube(withDefs(ctx)),
    },
  });

  // The wave scheme's convex faces read as a soft highlight across the column.
  function withDefs(ctx) {
    ctx.parts.push(`<defs><linearGradient id="txConvex"><stop stop-color="#a6a69f"/><stop offset="0.25" stop-color="#d0d0ca"/>` +
      `<stop offset="0.5" stop-color="#e4e4df"/><stop offset="0.75" stop-color="#d0d0ca"/><stop offset="1" stop-color="#a6a69f"/></linearGradient></defs>`);
    return ctx;
  }
})();

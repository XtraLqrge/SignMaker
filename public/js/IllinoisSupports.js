/* Illinois overhead sign structures (IDOT and the Illinois Tollway), drawn
 * head on: the elevation a driver sees. See docs/illinois-supports.md for the
 * sheet behind each preset. Dimensions are in feet (1 rem = 12 in); member
 * sizes scale with Post Thickness. Registers with the FDOT renderer.
 */
(() => {
  const api = window.SignMakerFDOTSupports;
  if (!api?.register) return;
  const inch = (value) => value / 12;

  /* ---------- Presets ---------- */

  const idot = "IDOT", tollway = "Illinois Tollway";
  const sides = (id, label, index, kind, options) => ["Left", "Right"].map((position) =>
    [`${id}${position}`, label, index, position, kind, { ...options, side: position.toLowerCase() }]);
  const truss = (depth, panel) => ({ trussSettings: true, trussDepth: depth, trussPanelLength: panel, tones: true });
  const definitions = [
    // IDOT: four-chord aluminum box truss, X-braced in every bay (front and back
    // vertical diagonals alternate), verticals only at the ends of each unit.
    ["IDOTSpanAluminum", "Span, aluminum truss", "OS-A-1 / OS-A-2 / OS-A-6", "Overhead", "ilBox",
      { ...truss(4.5, 5), group: idot, span: "bridge", bracing: "x", verticals: "units", unitPanels: 6, support: "idotFrame" }],
    ...sides("IDOTCantileverAluminum", "Cantilever, aluminum truss", "OSC-A-1 / OSC-A-2 / OSC-A-5", "ilBox",
      { ...truss(5.5, 4.5), group: idot, span: "cantilever", bracing: "x", verticals: "units", unitPanels: 99, support: "post", post: 24 }),
    ...sides("IDOTCantileverSteel", "Cantilever, steel truss", "OSC-S-1 / OSC-S-2 / OSC-S-5", "ilBox",
      { ...truss(5.5, 4.5), group: idot, span: "cantilever", bracing: "x", verticals: "units", unitPanels: 99, support: "post", post: 24 }),
    ["IDOTMonotube", "Monotube", "MONOTUBE-1", "Overhead", "ilMonotube", { group: idot, arms: 1 }],
    ["IDOTMonotubeDual", "Dual monotube", "DUALTUBE-1", "Overhead", "ilMonotube", { group: idot, arms: 2 }],
    // Illinois Tollway (Standard Drawings, Section F, 2026).
    ["TollwaySpanAluminum", "Span, aluminum truss", "F1-16", "Overhead", "ilTriChord",
      { ...truss(6, 12), group: tollway }],
    ["TollwaySpanSteel", "Span, steel truss (DMS)", "F17-11", "Overhead", "ilBox",
      { ...truss(7, 5), group: tollway, span: "bridge", bracing: "x", verticals: "all", unitPanels: 8, flanges: true, support: "post", post: 24 }],
    ...sides("TollwayCantilever", "Cantilever", "F4-16", "ilBox",
      { ...truss(7, 6), group: tollway, span: "cantilever", bracing: "alternate", verticals: "all", square: true, support: "post", post: 24 }),
    ["TollwayButterfly", "Butterfly (DMS)", "F14-09", "Center", "ilBox",
      { ...truss(7, 5), group: tollway, span: "butterfly", bracing: "x", verticals: "units", unitPanels: 99, square: true, flanges: true, support: "post", post: 24 }],
    ["TollwayMonotubeMainline", "Monotube frame, mainline", "F13-11", "Overhead", "ilFrame",
      { group: tollway, member: 18, overhang: 2.5, lane: 12 }],
    ["TollwayMonotubeRamp", "Monotube frame, AET ramp", "F21-01", "Overhead", "ilFrame",
      { group: tollway, member: 12.75, boxes: true, lane: 14 }],
    ["TollwayMonotubeRampBarrier", "Monotube frame, AET ramp on barrier", "F22-01", "Overhead", "ilFrame",
      { group: tollway, member: 12.75, boxes: true, lane: 14, barrier: true }],
  ];

  /* ---------- Shared drawing pieces ---------- */

  function context(ctx) {
    const { rect, dark, mid, light, t, bottom } = ctx;
    const scale = Math.min(2.5, Math.max(0.08, t));
    const plate = (x, y, width, height, fill = "url(#metalHorizontal)") =>
      rect(x - width / 2, y, width, height, fill, `stroke="${dark}" stroke-width="0.025"`);
    const nut = (x, y) => rect(x - 0.07, y - 0.1, 0.14, 0.1, dark, `stroke="${light}" stroke-width="0.015"`);
    // Base plate on anchor rods over a drilled shaft (or the barrier top).
    const anchorBase = (x, width, ground = bottom, foundation = true) => {
      if (foundation) rect(x - width * 1.1, ground - 0.05, width * 2.2, 0.6, "url(#concrete)", 'rx="0.06"');
      plate(x, ground - inch(2), width + 0.7, inch(2));
      for (const dir of [-1, 1]) for (const offset of [0.12, 0.3]) {
        const bx = x + dir * (width / 2 + offset);
        rect(bx - 0.035, ground - inch(5), 0.07, inch(3), mid);
        nut(bx, ground - inch(2));
      }
    };
    // A wide-flange beam seen end-on (an I).
    const wideFlangeEnd = (x, y, depth, flange) => {
      const web = Math.max(0.03, inch(0.3) * scale), tf = Math.max(0.03, inch(0.45) * scale);
      rect(x - flange / 2, y, flange, tf, "url(#plate-near)", `stroke="${dark}" stroke-width="0.015"`);
      rect(x - web / 2, y + tf, web, depth - 2 * tf, "url(#plate-near)", `stroke="${dark}" stroke-width="0.015"`);
      rect(x - flange / 2, y + depth - tf, flange, tf, "url(#plate-near)", `stroke="${dark}" stroke-width="0.015"`);
    };
    // A round tube or pole; `tip` narrows it toward its top for tapered poles.
    const pole = (x, top, bottomY, base, tip = base) => {
      ctx.path(`M${ctx.n(x - base / 2)} ${ctx.n(bottomY)} L${ctx.n(x - tip / 2)} ${ctx.n(top)} H${ctx.n(x + tip / 2)} L${ctx.n(x + base / 2)} ${ctx.n(bottomY)} Z`,
        "url(#metal)", dark, 0.03);
    };
    return { ...ctx, s: scale, plate, nut, anchorBase, wideFlangeEnd, pole };
  }

  // Equal panels between two points (IDOT: "Panel spacing shall be uniform").
  function equalPoints(from, to, panel, min = 1) {
    const count = Math.max(min, Math.round(Math.abs(to - from) / panel));
    return Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
  }

  /* ---------- Box trusses ---------- */

  // Front face nearest, back face behind it. With "x" bracing the front and back
  // vertical diagonals slope opposite ways in each bay and alternate bay to bay,
  // so every bay reads as an X (OS-A-2, OSC-S-2, F14-09, F17-11). "alternate"
  // is a single diagonal per bay with verticals at every panel point (F4-16).
  function drawBox(c, points, top, lower, { chord, web, unitPanels, verticals, flanges, square }) {
    const { member, tones, rect, plate, n, parts } = c;
    const kind = square ? "angle" : "pipe";
    const bays = points.length - 1;
    const unitEnds = new Set([0, bays]);
    if (verticals === "units") for (let i = unitPanels; i < bays; i += unitPanels) unitEnds.add(i);
    if (verticals === "all") for (let i = 0; i <= bays; i++) unitEnds.add(i);
    for (let i = 0; i < bays; i++) {
      const a = points[i], b = points[i + 1];
      const down = i % 2 === 0;
      if (c.support.bracing === "x") member(a, down ? lower : top, b, down ? top : lower, web * 0.85, tones.far, kind);
      member(a, down ? top : lower, b, down ? lower : top, web, tones.near, kind);
    }
    for (const i of unitEnds) {
      const x = points[i];
      member(x, top, x, lower, web, tones.near, kind);
      // Splicing flanges (or unit end plates) where truss units meet.
      const unitJoint = i > 0 && i < bays && (verticals !== "all" || i % unitPanels === 0);
      if (flanges && unitJoint) {
        for (const y of [top, lower]) plate(x, y - chord * 1.1, inch(2.5), chord * 2.2, "url(#metal)");
      }
    }
    for (const y of [top, lower]) {
      member(Math.min(points[0], points[bays]), y, Math.max(points[0], points[bays]), y, chord, tones.near, kind);
    }
    // Gusset bolts at the near-face nodes.
    for (const x of points) for (const y of [top, lower]) {
      parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(Math.max(0.03, chord * 0.18))}" fill="${tones.near.lo}"/>`);
    }
    return { top, lower };
  }

  function renderBox(ctx) {
    const c = context(ctx);
    const { support, left, right, px, pw, mountCenter, w, s } = c;
    const depth = c.truss.depth, panel = c.truss.panelLength;
    const top = Math.max(1.15 + (support.span === "bridge" ? 0 : 0.6), mountCenter - depth / 2);
    const lower = top + depth;
    const chord = Math.max(0.12, inch(support.square ? 6 : 6.5) * s);
    const web = Math.max(0.07, inch(2.5) * s);
    const signLeft = px, signRight = px + pw;
    const options = { chord, web, unitPanels: support.unitPanels || 99, verticals: support.verticals, flanges: support.flanges, square: support.square };
    let posts;
    c.parts.push(`<g data-illinois-part="truss" data-depth="${c.n(depth)}">`);
    if (support.span === "bridge") {
      // Chords run about 9 1/2" past each support centerline (OS-A-2).
      posts = [left, right];
      drawBox(c, equalPoints(left - 0.8, right + 0.8, panel, 2), top, lower, options);
    } else if (support.span === "butterfly") {
      // Unit 1 and unit 2 are unequal; the post stands where they meet (F14-09).
      const x = signLeft + pw * 0.62;
      posts = [x];
      const gap = 1.75;
      drawBox(c, equalPoints(Math.max(0.3, signLeft - 0.4), x - gap, panel), top, lower, options);
      drawBox(c, equalPoints(x + gap, Math.min(w - 0.3, signRight + 0.4), panel), top, lower, options);
      // Short stub between the post and each unit, with its own verticals.
      c.member(x - gap, top, x + gap, top, chord, c.tones.near, "angle");
      c.member(x - gap, lower, x + gap, lower, chord, c.tones.near, "angle");
    } else {
      const x = support.side === "left" ? left : right;
      const free = support.side === "left" ? Math.min(w - 0.3, signRight + 0.4) : Math.max(0.3, signLeft - 0.4);
      posts = [x];
      // The truss reaches past the post by s + 3" (OSC-S-2, F4-16).
      const beyond = x + (x < free ? -1 : 1) * (inch(c.support.post) * s / 2 + inch(9));
      drawBox(c, equalPoints(beyond, free, panel), top, lower, options);
    }
    c.parts.push("</g>");
    for (const x of posts) (support.support === "idotFrame" ? idotFrameLeg : roundPost)(c, x, top, lower, chord);
  }

  // OS-A-6: a 10" pipe frame. Its two legs lean together along the road, so the
  // driver sees one leg; a W8x28 (seen end-on) carries the lower chord 4" below
  // it and U-bolts clamp both chords. The leg tops out 7 1/2" above the upper chord.
  function idotFrameLeg(c, x, top, lower, chord) {
    const { rect, dark, s, plate, wideFlangeEnd, anchorBase, pole, bottom } = c;
    const od = inch(10.75) * s;
    const legTop = top - inch(7.5);
    pole(x, legTop, bottom, od);
    plate(x, legTop - inch(0.25), od + inch(1), inch(0.25));
    for (const y of [top, lower]) rect(x - od / 2 - inch(0.75), y - inch(3), od + inch(1.5), inch(6), "url(#metalHorizontal)", `stroke="${dark}" stroke-width="0.02" rx="0.04"`);
    wideFlangeEnd(x, lower + chord / 2 + inch(4), inch(8) * s, inch(6.5) * s);
    for (const y of [top + 1, bottom - 1.25]) rect(x - inch(2.25), y, inch(4.5), inch(6.5), dark, 'rx="0.05"');
    anchorBase(x, od);
  }

  // A single round steel post (IDOT OSC: 16" or 24"; Tollway F4/F14/F17: 24"),
  // capped at the top chord, with the chord collars seen edge-on.
  function roundPost(c, x, top, lower, chord) {
    const { rect, dark, s, plate, anchorBase, pole, bottom } = c;
    const od = inch(c.support.post) * s;
    const postTop = top - chord / 2 - inch(3);
    pole(x, postTop, bottom, od);
    plate(x, postTop - inch(0.75), od + inch(2), inch(0.75));
    for (const y of [top, lower]) {
      plate(x, y - chord / 2 - inch(1), od + inch(10), inch(1));
      plate(x, y + chord / 2, od + inch(10), inch(1));
    }
    rect(x - od * 0.15, bottom - 2, od * 0.3, 0.55, dark, 'rx="0.06"');
    anchorBase(x, od);
  }

  /* ---------- Tollway tri-chord span (F1-16) ---------- */

  // Two front chords and a rear chord at mid-depth (section A-A). Front
  // diagonals zigzag with no verticals; the rear diagonals in the inclined faces
  // show through between them. Segments meet at flat-face splice flanges, and
  // each end bears on a twin HSS column support (seen as one column) on W8x28s.
  function renderTriChord(ctx) {
    const c = context(ctx);
    const { member, tones, plate, left, right, mountCenter, s, n, parts } = c;
    const depth = c.truss.depth, panel = c.truss.panelLength;
    const top = Math.max(1.6, mountCenter - depth / 2), lower = top + depth, back = (top + lower) / 2;
    const chord = Math.max(0.14, inch(7) * s), web = Math.max(0.08, inch(3.5) * s);
    const start = left - inch(8), end = right + inch(8);
    const points = equalPoints(left + 3.5, right - 3.5, panel, 2);
    parts.push(`<g data-illinois-part="tri-chord" data-depth="${n(depth)}">`);
    member(start, back, end, back, chord * 0.9, tones.far, "pipe");
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1], m = (a + b) / 2;
      for (const y of [top, lower]) { member(a, back, m, y, web * 0.85, tones.middle, "pipe"); member(m, y, b, back, web * 0.85, tones.middle, "pipe"); }
    }
    // Front face: a zigzag from the end supports through every panel and half panel.
    const nodes = [left, ...points.flatMap((x, i) => i < points.length - 1 ? [x, (x + points[i + 1]) / 2] : [x]), right];
    for (let i = 0; i < nodes.length - 1; i++) member(nodes[i], i % 2 ? top : lower, nodes[i + 1], i % 2 ? lower : top, web, tones.near, "pipe");
    for (const y of [top, lower]) member(start, y, end, y, chord, tones.near, "pipe");
    // End, middle and end segments joined by splice flanges (Table A: 13"-20 1/2").
    const segments = Math.max(2, Math.ceil((right - left) / 50));
    for (let k = 1; k < segments; k++) {
      const x = left + (right - left) * k / segments;
      for (const y of [top, lower, back]) plate(x, y - inch(8), inch(1.5), inch(16), "url(#metal)");
    }
    for (const x of [start, end]) for (const y of [top, lower]) plate(x, y - chord * 0.6, inch(0.75), chord * 1.2, c.dark);
    parts.push("</g>");
    for (const x of [left, right]) {
      const od = inch(14) * s;
      const columnTop = top - inch(14);
      c.pole(x, columnTop, c.bottom, od);
      plate(x, columnTop - inch(0.75), od + inch(1), inch(0.75));
      for (const y of [top, lower]) c.wideFlangeEnd(x, y + chord / 2 + inch(1), inch(8) * s, inch(6.5) * s);
      c.rect(x - od * 0.15, c.bottom - 2, od * 0.3, 0.55, c.dark, 'rx="0.06"');
      c.anchorBase(x, od);
    }
  }

  /* ---------- Tollway monotube frames (F13-11, F21-01, F22-01) ---------- */

  // A portal of round HSS: two columns and a frame beam on top. The mainline beam
  // runs 2'-6" past each column with its ends cut at 45 degrees; the AET ramp
  // beam ends in junction boxes over the columns. Bolted field splices sit
  // 1'-3" inside each column, with an optional one near midspan. Signs and
  // tolling equipment hang below on 1'-0" brackets.
  function renderFrame(ctx) {
    const c = context(ctx);
    const { support, rect, path, plate, n, parts, dark, mid, light, left, right, faces, py, s, bottom } = c;
    const d = Math.max(0.35, inch(support.member) * s);
    const signTop = faces.length ? Math.min(...faces.map((f) => f.y)) : py;
    const beamY = Math.max(1.2, signTop - 0.9);
    const ground = support.barrier ? bottom - 2.67 : bottom;
    if (support.barrier) {
      // Concrete barrier foundation under each column (F22-01).
      for (const x of [left, right]) {
        path(`M${n(x - 1.25)} ${n(bottom)} L${n(x - 0.6)} ${n(ground)} H${n(x + 0.6)} L${n(x + 1.25)} ${n(bottom)} Z`, "url(#concrete)", "#aaa9a2", 0.03);
      }
    }
    for (const x of [left, right]) {
      c.pole(x, beamY, ground, d);
      // Base plate skirt (stainless mesh band) and hand hole.
      rect(x - d / 2 - inch(2), ground - inch(6), d + inch(4), inch(4), mid, `stroke="${dark}" stroke-width="0.02"`);
      rect(x - inch(2.25), ground - 1.5, inch(4.5), inch(6.5), dark, 'rx="0.05"');
      c.anchorBase(x, d, ground, !support.barrier);
    }
    // The beam end stays within the drawing beside the columns.
    const over = Math.min(support.overhang ?? 0, left - 0.3);
    const beamLeft = left - (over || d * 0.6), beamRight = right + (over || d * 0.6);
    const yTop = beamY - d / 2, yBottom = beamY + d / 2;
    const cut = over ? d : 0;
    path(`M${n(beamLeft + cut)} ${n(yTop)} H${n(beamRight - cut)} L${n(beamRight)} ${n(yBottom)} H${n(beamLeft)} Z`, "url(#metalHorizontal)", dark, 0.03);
    parts.push(`<path d="M${n(beamLeft + cut)} ${n(beamY - d * 0.12)} H${n(beamRight - cut)}" stroke="${light}" stroke-width="${n(d * 0.16)}" stroke-opacity="0.7"/>`);
    if (support.boxes) for (const x of [left, right]) rect(x - inch(9), yTop - inch(3), inch(18), inch(18) + d * 0.2, mid, `stroke="${dark}" stroke-width="0.03" rx="0.03"`);
    // Bolted field splices: flanges seen edge-on.
    const splices = [left + 1.25 + d / 2, right - 1.25 - d / 2];
    if (right - left > 50) splices.push((left + right) / 2);
    for (const x of splices) {
      plate(x, beamY - d / 2 - inch(3), inch(3), d + inch(6), "url(#metal)");
    }
    // Equipment and sign brackets (1'-0" pipe stubs in pairs) at each lane.
    for (let x = left + support.lane / 2 + 1; x < right - 1; x += support.lane) {
      for (const dx of [-1.67, 1.67]) rect(x + dx - inch(2), yBottom, inch(4), 1, "url(#metal)", `stroke="${dark}" stroke-width="0.02"`);
    }
    parts.push(`<g data-illinois-part="frame" data-member="${n(d)}"></g>`);
  }

  /* ---------- IDOT monotubes (MONOTUBE-1, DUALTUBE-1) ---------- */

  // Tapered arms pinned and clamped to mast-arm poles; the poles rise 1'-0"
  // above the top arm under a removable cap. The dual structure carries two
  // arms at least 3'-0" apart with the signs centered on them.
  function renderMonotube(ctx) {
    const c = context(ctx);
    const { support, rect, n, parts, dark, mid, left, right, faces, mountCenter, s, bottom, plate } = c;
    const heights = faces.length ? faces.map((f) => f.h) : [c.ph];
    const half = support.arms === 2 ? Math.max(1.5, Math.max(...heights) * 0.3) : 0;
    const arms = support.arms === 2 ? [mountCenter - half, mountCenter + half] : [mountCenter];
    const poleTop = arms[0] - 1;
    const poleBase = Math.max(0.5, inch(16) * s), poleTip = Math.max(0.4, inch(11) * s);
    for (const x of [left, right]) {
      c.pole(x, poleTop, bottom, poleBase, poleTip);
      rect(x - poleTip / 2 - inch(0.5), poleTop - inch(2), poleTip + inch(1), inch(2), mid, `stroke="${dark}" stroke-width="0.02" rx="0.03"`);
      rect(x - inch(2.25), bottom - 1.5 - inch(6.5), inch(4.5), inch(6.5), dark, 'rx="0.05"');
      c.anchorBase(x, poleBase);
    }
    const center = (left + right) / 2;
    for (const y of arms) {
      const root = Math.max(0.35, inch(10) * s), tip = Math.max(0.25, inch(7) * s);
      for (const [from, dir] of [[left, 1], [right, -1]]) {
        const x0 = from + dir * poleTip / 2, x1 = center;
        c.path(`M${n(x0)} ${n(y - root / 2)} L${n(x1)} ${n(y - tip / 2)} V${n(y + tip / 2)} L${n(x0)} ${n(y + root / 2)} Z`, "url(#metalHorizontal)", dark, 0.03);
      }
      // Center splice sleeve and the clamped pin connections at each pole.
      plate(center, y - tip / 2 - inch(1), inch(10), tip + inch(2), "url(#metal)");
      for (const x of [left, right]) {
        rect(x - poleTip / 2 - inch(2), y - inch(9), poleTip + inch(4), inch(18), "url(#metal)", `stroke="${dark}" stroke-width="0.025" rx="0.04"`);
        parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(inch(1.5))}" fill="${dark}"/>`);
      }
    }
    parts.push(`<g data-illinois-part="monotube" data-arms="${arms.length}"></g>`);
  }

  api.register(definitions, {
    ilBox: { frontView: true, tones: true, render: renderBox },
    ilTriChord: { frontView: true, tones: true, render: renderTriChord },
    ilFrame: { frontView: true, tones: true, render: renderFrame },
    ilMonotube: { frontView: true, tones: true, render: renderMonotube },
  });
})();

/* Button copy: white reflector dots laid over a panel's text, borders, dividers,
   arrows and Interstate/US shields. The artwork underneath is never changed; the dots
   live in one SVG layer per panel that is rebuilt whenever the borders are. */
window.SignMakerButtonCopy = (() => {
  // Every button is the same size, in panel layout pixels, on every kind of copy.
  const DOT_RADIUS = 0.8;
  // Center to center along a stroke.
  const DOT_PITCH = 2.4;
  // Outlined shapes (arrows, shield fields) carry their buttons this far
  // inside the edge, in button radii.
  const OUTLINE_INSET = 1.7;
  const MAX_RASTER_PIXELS = 3000000;
  const cache = new Map();
  const remember = (key, value) => {
    if (cache.size > 400) cache.delete(cache.keys().next().value);
    cache.set(key, value);
    return value;
  };

  const transparent = value => !value || value === "transparent" ||
    /rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(value) || /\/\s*0(?:\.0+)?\s*\)$/.test(value);

  /* ---------- Raster analysis ---------- */

  // Exact squared distance transform of one row or column (Felzenszwalb).
  function distance1d(f, n, d, v, z) {
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  }

  // Distance from every inked pixel to the nearest blank pixel.
  function distanceInside(mask, w, h) {
    const grid = new Float64Array(w * h);
    for (let i = 0; i < grid.length; i++) grid[i] = mask[i] ? 1e20 : 0;
    const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n);
    const v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
      distance1d(f, h, d, v, z);
      for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) f[x] = grid[row + x];
      distance1d(f, w, d, v, z);
      for (let x = 0; x < w; x++) grid[row + x] = d[x];
    }
    const out = new Float32Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(grid[i]);
    return out;
  }

  function largestComponent(mask, w, h) {
    const label = new Int32Array(w * h), stack = [];
    let best = 0, bestSize = 0, next = 0;
    for (let start = 0; start < mask.length; start++) {
      if (!mask[start] || label[start]) continue;
      next++;
      let size = 0;
      label[start] = next; stack.push(start);
      while (stack.length) {
        const i = stack.pop(), x = i % w;
        size++;
        for (const j of [i - w, i + w, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1]) {
          if (j >= 0 && j < mask.length && mask[j] && !label[j]) { label[j] = next; stack.push(j); }
        }
      }
      if (size > bestSize) { best = next; bestSize = size; }
    }
    const out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = label[i] === best && best ? 1 : 0;
    return out;
  }

  // Zhang–Suen thinning to a one-pixel centerline.
  function thin(mask, w, h) {
    const img = Uint8Array.from(mask), remove = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        remove.length = 0;
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            if (!img[i]) continue;
            const p2 = img[i - w], p3 = img[i - w + 1], p4 = img[i + 1], p5 = img[i + w + 1];
            const p6 = img[i + w], p7 = img[i + w - 1], p8 = img[i - 1], p9 = img[i - w - 1];
            const count = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
            if (count < 2 || count > 6) continue;
            const transitions = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) +
              (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
            if (transitions !== 1) continue;
            if (pass === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)) continue;
            remove.push(i);
          }
        }
        for (const i of remove) img[i] = 0;
        if (remove.length) changed = true;
      }
    }
    return img;
  }

  // Neighbor offsets clockwise from north; even entries are the 4-neighbors.
  const ring = w => [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];

  // Remove staircase corners so every centerline pixel has at most two
  // neighbors except at real junctions.
  function removeStaircases(img, w, h) {
    const offsets = ring(w);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!img[i]) continue;
        const on = offsets.map(offset => img[i + offset]);
        const count = on.reduce((sum, value) => sum + value, 0);
        if (count < 2) continue;
        // Neighbors stay connected without this pixel when they form one run.
        const parent = [0, 1, 2, 3, 4, 5, 6, 7];
        const find = a => (parent[a] === a ? a : (parent[a] = find(parent[a])));
        for (let a = 0; a < 8; a++) {
          if (!on[a]) continue;
          if (on[(a + 1) % 8]) parent[find(a)] = find((a + 1) % 8);
          if (a % 2 === 0 && on[(a + 2) % 8]) parent[find(a)] = find((a + 2) % 8);
        }
        const roots = new Set();
        for (let a = 0; a < 8; a++) if (on[a]) roots.add(find(a));
        if (roots.size === 1) img[i] = 0;
      }
    }
  }

  // Split the centerline into strokes between ends and junctions.
  function tracePaths(img, w, h) {
    const offsets = ring(w), degree = new Uint8Array(w * h), pixels = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!img[i]) continue;
        pixels.push(i);
        for (const offset of offsets) degree[i] += img[i + offset];
      }
    }
    const neighbors = i => offsets.map(offset => i + offset).filter(j => img[j]);
    const walked = new Set(), used = new Uint8Array(w * h), paths = [];
    const edge = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
    for (const node of pixels) {
      if (degree[node] === 2) continue;
      if (degree[node] === 0) { paths.push({ pixels: [node], ends: [0, 0], closed: false }); continue; }
      for (const first of neighbors(node)) {
        if (walked.has(edge(node, first))) continue;
        walked.add(edge(node, first));
        const path = [node];
        let previous = node, current = first;
        while (degree[current] === 2 && !used[current]) {
          used[current] = 1;
          path.push(current);
          const next = neighbors(current).find(j => j !== previous && !walked.has(edge(current, j)));
          if (next === undefined) break;
          walked.add(edge(current, next));
          previous = current; current = next;
        }
        if (path[path.length - 1] !== current) path.push(current);
        paths.push({ pixels: path, ends: [degree[node], degree[current]], closed: false });
      }
    }
    // Closed loops, such as the letter O, have no ends or junctions.
    for (const start of pixels) {
      if (degree[start] !== 2 || used[start]) continue;
      const path = [];
      let previous = -1, current = start;
      while (current !== undefined && !used[current]) {
        used[current] = 1;
        path.push(current);
        const next = neighbors(current).find(j => j !== previous && !used[j]);
        previous = current; current = next;
      }
      paths.push({ pixels: path, ends: [2, 2], closed: true });
    }
    return paths;
  }

  function smooth(points, closed) {
    if (points.length < 5) return points;
    return points.map((point, index) => {
      if (!closed && (index < 2 || index > points.length - 3)) return point;
      let x = 0, y = 0;
      for (let k = -2; k <= 2; k++) {
        const other = points[(index + k + points.length) % points.length];
        x += other[0]; y += other[1];
      }
      return [x / 5, y / 5];
    });
  }

  // Evenly spaced positions along a polyline, ends included when open.
  function resample(points, closed, spacing) {
    const lengths = [0];
    const count = points.length + (closed ? 1 : 0);
    for (let i = 1; i < count; i++) {
      const a = points[i - 1], b = points[i % points.length];
      lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = lengths[lengths.length - 1];
    if (total < spacing * 0.4) {
      const middle = points[Math.floor(points.length / 2)];
      return [middle];
    }
    const steps = closed ? Math.max(3, Math.round(total / spacing)) : Math.max(1, Math.round(total / spacing));
    const out = [];
    let segment = 1;
    for (let k = 0; k < (closed ? steps : steps + 1); k++) {
      const target = (total * k) / steps;
      while (segment < lengths.length - 1 && lengths[segment] < target) segment++;
      const a = points[segment - 1], b = points[segment % points.length];
      const span = lengths[segment] - lengths[segment - 1] || 1;
      const t = Math.max(0, Math.min(1, (target - lengths[segment - 1]) / span));
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  }

  // The strokes of a one-pixel centerline, each with its median width.
  function strokesOf(skeleton, depth, w, h) {
    return tracePaths(skeleton, w, h).map(path => {
      const depths = path.pixels.map(i => depth[i]).sort((a, b) => a - b);
      return { ...path, width: 2 * depths[Math.floor(depths.length / 2)], length: path.pixels.length };
    }).filter(path => path.width >= 1).sort((a, b) => b.length - a.length);
  }

  /* Thinning leaves short branches into the corners of flat or wedge-shaped
     ends (the feet of a W, the top of a t). A branch is dropped when every
     point a button could sit on lies inside the circle that fits at the
     junction, so it adds nothing a button could show. Repeats until stable,
     since dropping branches can leave new ones. */
  function pruneSpurs(skeleton, depth, w, h, need, pitch) {
    for (let round = 0; round < 6; round++) {
      removeStaircases(skeleton, w, h);
      const paths = tracePaths(skeleton, w, h).filter(path => !path.closed && path.pixels.length > 1);
      const touching = new Map();
      for (const path of paths) {
        for (const end of [path.pixels[0], path.pixels[path.pixels.length - 1]]) {
          if (!touching.has(end)) touching.set(end, []);
          touching.get(end).push(path);
        }
      }
      // Direction a path leaves a junction in, looking a stroke's width along.
      const leaving = (path, junction) => {
        const pixels = path.pixels[0] === junction ? path.pixels : [...path.pixels].reverse();
        const far = pixels[Math.min(pixels.length - 1, Math.max(3, Math.round(depth[junction])))];
        const dx = (far % w) - (junction % w), dy = Math.floor(far / w) - Math.floor(junction / w), length = Math.hypot(dx, dy) || 1;
        return [dx / length, dy / length];
      };
      const byJunction = new Map();
      for (const path of paths) {
        const [a, b] = path.ends;
        if ((a === 1) === (b === 1) || Math.max(a, b) < 3) continue;
        const junction = a >= 3 ? path.pixels[0] : path.pixels[path.pixels.length - 1];
        const jx = junction % w, jy = Math.floor(junction / w);
        let reach = 0;
        for (const i of path.pixels) if (depth[i] >= need) reach = Math.max(reach, Math.hypot((i % w) - jx, Math.floor(i / w) - jy));
        if (reach > depth[junction] + pitch * 0.5) continue;
        if (!byJunction.has(junction)) byJunction.set(junction, []);
        byJunction.get(junction).push(path);
      }
      let erased = false;
      for (const [junction, spurs] of byJunction) {
        const others = touching.get(junction).filter(path => !spurs.includes(path));
        // A lone branch out of the point where two strokes meet in a V (the
        // feet of a w) runs into that point, so it stays.
        if (spurs.length === 1 && others.length === 2) {
          const [a, b] = others.map(path => leaving(path, junction));
          if (a[0] * b[0] + a[1] * b[1] > -0.5) continue;
        }
        // Never strip a junction bare; its longest branch is then the stroke.
        if (!others.length) spurs.sort((a, b) => b.pixels.length - a.pixels.length).shift();
        for (const path of spurs) for (const i of path.pixels) if (i !== junction) { skeleton[i] = 0; erased = true; }
      }
      if (!erased) break;
    }
    removeStaircases(skeleton, w, h);
  }

  /* Evenly spaced buttons of one size on every stroke in the mask, in raster
     pixels. Strokes carry one row down their middle; with `outline`, shapes
     carry a row just inside their edge instead, and parts too narrow for
     that fall back to one row down the middle. */
  function strokeDots(mask, w, h, { radius = 4, pitch = (radius * DOT_PITCH) / DOT_RADIUS, outline = false, largestOnly = false } = {}) {
    const region = largestOnly ? largestComponent(mask, w, h) : mask;
    const depth = distanceInside(region, w, h);
    const centerline = thin(region, w, h);
    // End buttons keep a little of the stroke showing beyond them.
    const need = radius * 1.4;
    pruneSpurs(centerline, depth, w, h, need, pitch);
    let strokes;
    if (outline) {
      const inset = radius * OUTLINE_INSET;
      const contour = region.map((value, i) => (value && depth[i] >= inset && depth[i] < inset + 2 ? 1 : 0));
      const narrow = centerline.map((value, i) => (value && depth[i] < inset ? 1 : 0));
      const loops = thin(contour, w, h);
      removeStaircases(loops, w, h);
      removeStaircases(narrow, w, h);
      strokes = [...strokesOf(loops, depth, w, h), ...strokesOf(narrow, depth, w, h)];
    } else {
      strokes = strokesOf(centerline, depth, w, h);
    }

    const dots = [], cell = new Map(), gap = pitch * 0.8;
    const near = (x, y) => {
      const cx = Math.floor(x / 16), cy = Math.floor(y / 16), reach = Math.ceil(gap / 16);
      for (let gx = cx - reach; gx <= cx + reach; gx++) {
        for (let gy = cy - reach; gy <= cy + reach; gy++) {
          for (const dot of cell.get(gx + "," + gy) || []) {
            if (Math.hypot(dot.x - x, dot.y - y) < gap) return true;
          }
        }
      }
      return false;
    };
    const add = (x, y) => {
      if (near(x, y)) return;
      const dot = { x, y, r: radius };
      dots.push(dot);
      const key = Math.floor(x / 16) + "," + Math.floor(y / 16);
      if (!cell.has(key)) cell.set(key, []);
      cell.get(key).push(dot);
    };

    for (const stroke of strokes) {
      let pixels = stroke.pixels;
      // Keep end buttons inside the stroke, as far as its width allows.
      const fit = Math.min(need, stroke.width * 0.45);
      if (!stroke.closed) {
        let start = 0, end = pixels.length - 1;
        if (stroke.ends[0] === 1) while (start < end && depth[pixels[start]] < fit) start++;
        if (stroke.ends[1] === 1) while (end > start && depth[pixels[end]] < fit) end--;
        pixels = pixels.slice(start, end + 1);
      }
      if (!pixels.length) continue;
      let points = smooth(pixels.map(i => [(i % w) + 0.5, Math.floor(i / w) + 0.5]), stroke.closed);
      if (!stroke.closed && !outline && points.length > 1) {
        // A centerline stops short of a flat or wedge-shaped end; carry it on
        // straight until a button would no longer fit.
        const reach = (fromStart) => {
          const n = points.length, back = Math.min(n - 1, Math.max(3, Math.round(stroke.width * 0.75)));
          const [ex, ey] = fromStart ? points[0] : points[n - 1], [bx, by] = fromStart ? points[back] : points[n - 1 - back];
          const length = Math.hypot(ex - bx, ey - by);
          if (!length) return [];
          const dx = (ex - bx) / length, dy = (ey - by) / length, added = [];
          for (let t = 0.5; t < stroke.width * 4; t += 0.5) {
            const x = Math.floor(ex + dx * t), y = Math.floor(ey + dy * t);
            if (x < 0 || y < 0 || x >= w || y >= h || depth[y * w + x] < fit) break;
            added.push([ex + dx * t, ey + dy * t]);
          }
          return added;
        };
        const head = stroke.ends[0] === 1 ? reach(true).reverse() : [];
        const tail = stroke.ends[1] === 1 ? reach(false) : [];
        points = [...head, ...points, ...tail];
      }
      for (const [x, y] of resample(points, stroke.closed, pitch)) add(x, y);
    }
    return dots;
  }

  /* ---------- Panel content ---------- */

  const displayChar = (char, transform, previous) => {
    if (transform === "uppercase") return char.toUpperCase();
    if (transform === "lowercase") return char.toLowerCase();
    if (transform === "capitalize" && (!previous || /\s/.test(previous))) return char.toUpperCase();
    return char;
  };

  // Each glyph with its on-screen box and the style it is drawn in.
  function collectGlyphs(textNodes) {
    const glyphs = [], range = document.createRange();
    for (const node of textNodes) {
      const parent = node.parentElement, style = getComputedStyle(parent);
      if (style.visibility !== "visible" || transparent(style.color)) continue;
      const text = node.textContent;
      for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (/\s/.test(char)) continue;
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const rect = range.getBoundingClientRect();
        if (rect.width < 0.5 || rect.height < 0.5) continue;
        glyphs.push({ char: displayChar(char, style.textTransform, text[index - 1]), rect, style });
      }
    }
    range.detach?.();
    return glyphs;
  }

  function canvasFor(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    return canvas.getContext("2d", { willReadFrequently: true });
  }

  // `scale` is screen pixels per panel layout pixel.
  function textDotsFor(glyphs, scale) {
    if (!glyphs.length) return [];
    const left = Math.min(...glyphs.map(g => g.rect.left)), top = Math.min(...glyphs.map(g => g.rect.top));
    const right = Math.max(...glyphs.map(g => g.rect.right)), bottom = Math.max(...glyphs.map(g => g.rect.bottom));
    const heights = glyphs.map(g => g.rect.height).sort((a, b) => a - b);
    // About 14 raster pixels across a stroke, and enough to place buttons finely.
    const screenRadius = DOT_RADIUS * scale, screenPitch = DOT_PITCH * scale;
    let raster = Math.max(110 / heights[Math.floor(heights.length / 2)], 9 / screenPitch);
    raster = Math.min(raster, Math.sqrt(MAX_RASTER_PIXELS / Math.max(1, (right - left) * (bottom - top))));
    const pad = 4;
    const width = Math.ceil((right - left) * raster) + pad * 2, height = Math.ceil((bottom - top) * raster) + pad * 2;
    const key = "t|" + Math.round(raster * 100) + "|" + Math.round(scale * 1000) + "|" + glyphs.map(g => [g.char, g.style.fontFamily, g.style.fontStyle,
      g.style.fontWeight, g.style.fontVariantCaps, g.style.letterSpacing, g.style.fontSize,
      Math.round((g.rect.left - left) * 4), Math.round((g.rect.top - top) * 4),
      Math.round(g.rect.width * 4), Math.round(g.rect.height * 4)].join(",")).join(";");
    const cached = cache.get(key) || remember(key, (() => {
      const context = canvasFor(width, height);
      context.fillStyle = "#fff";
      for (const { char, rect, style } of glyphs) {
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.font = `${style.fontStyle} ${style.fontWeight} 100px ${style.fontFamily}`;
        if ("fontVariantCaps" in context) context.fontVariantCaps = style.fontVariantCaps || "normal";
        const metrics = context.measureText(char);
        const fontSize = parseFloat(style.fontSize) || 16;
        const spacing = (parseFloat(style.letterSpacing) || 0) * (100 / fontSize);
        const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
        const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
        const sx = (rect.width * raster) / Math.max(1, metrics.width + spacing);
        const sy = (rect.height * raster) / Math.max(1, ascent + descent);
        context.setTransform(sx, 0, 0, sy, pad + (rect.left - left) * raster, pad + (rect.top - top) * raster + ascent * sy);
        context.fillText(char, 0, 0);
      }
      const pixels = context.getImageData(0, 0, width, height).data;
      const mask = new Uint8Array(width * height);
      for (let i = 0; i < mask.length; i++) mask[i] = pixels[i * 4 + 3] > 110 ? 1 : 0;
      return strokeDots(mask, width, height, { radius: screenRadius * raster, pitch: screenPitch * raster })
        .map(d => ({ x: (d.x - pad) / raster, y: (d.y - pad) / raster, r: screenRadius }));
    })());
    return cached.map(d => ({ x: d.x + left, y: d.y + top, r: d.r }));
  }

  const hashString = text => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36) + text.length;
  };

  // The linear transform from an element's own layout box to the screen,
  // including rotations and flips on the element and its panel ancestors.
  function screenTransform(element, panel, scale) {
    let [a, b, c, d] = [scale, 0, 0, scale];
    const chain = [];
    for (let node = element; node && node !== panel; node = node.parentElement) chain.push(node);
    for (const node of chain.reverse()) {
      const value = getComputedStyle(node).transform;
      if (!value || value === "none") continue;
      const m = new DOMMatrixReadOnly(value);
      [a, b, c, d] = [a * m.a + c * m.b, b * m.a + d * m.b, a * m.c + c * m.d, b * m.c + d * m.d];
    }
    return { a, b, c, d };
  }

  /* Artwork is read from an embedded (data URL) copy of each image file.
     Reading pixels back from a canvas that drew the page's own <img> can be
     refused by the browser (Safari, file pages), which left shield and arrow
     outlines bare in the editor while exports, whose images are already
     embedded, were fine. SVGs sized in percent also get a fixed size so every
     browser can draw them. */
  const artwork = new Map();
  let refreshQueued = false;
  const refreshSoon = () => {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => { refreshQueued = false; refresh(); });
  };
  const readDataUrl = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const fixedSizeSvg = text => text.replace(/<svg\b[^>]*>/i, root => {
    const viewBox = root.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    const absolute = name => new RegExp(`\\s${name}\\s*=\\s*["']\\s*[\\d.]+(?:px)?\\s*["']`, "i").test(root);
    if (!viewBox || (absolute("width") && absolute("height"))) return root;
    return root.replace(/\s(?:width|height)\s*=\s*["'][^"']*["']/gi, "")
      .replace(/^<svg/i, `<svg width="${viewBox[1]}" height="${viewBox[2]}"`);
  });
  function loadArtwork(src, entry) {
    fetch(src)
      .then(response => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then(async blob => (/svg/i.test(blob.type) || /\.svg(?:$|[?#])/i.test(src)
        ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(fixedSizeSvg(await blob.text()))
        : readDataUrl(blob)))
      .then(dataUrl => new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = dataUrl;
      }))
      .then(image => { entry.image = image; refreshSoon(); })
      // Without a fetchable copy (e.g. a file:// page), fall back to the page image.
      .catch(() => { entry.fallback = true; refreshSoon(); });
  }
  function artworkFor(img) {
    const src = img.currentSrc || img.src;
    if (!src) return null;
    if (/^data:/i.test(src)) return img.complete && img.naturalWidth ? img : null;
    let entry = artwork.get(src);
    if (!entry) {
      entry = { image: null, fallback: false };
      artwork.set(src, entry);
      loadArtwork(src, entry);
    }
    if (entry.image) return entry.image;
    return entry.fallback && img.complete && img.naturalWidth ? img : null;
  }

  /* Dots for an image's artwork. `white` limits the copy to white pixels
     (shield faces); otherwise every opaque pixel is copy (arrows). */
  function imageDots(img, panel, scale, { white = false, outline = false, largestOnly = false } = {}) {
    const source = artworkFor(img);
    if (!source || !source.naturalWidth || !source.naturalHeight) return [];
    const boxWidth = img.offsetWidth, boxHeight = img.offsetHeight;
    if (boxWidth < 2 || boxHeight < 2) return [];
    // Fit the artwork the same way the browser does (SVG default: meet).
    const aspect = source.naturalWidth / source.naturalHeight;
    let drawWidth = boxWidth, drawHeight = boxHeight;
    if (drawWidth / drawHeight > aspect) drawWidth = drawHeight * aspect; else drawHeight = drawWidth / aspect;
    // Map from the unrotated layout box through the element's transforms.
    const m = screenTransform(img, panel, scale);
    const stretch = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    // Panel layout pixels per artwork layout pixel (CSS scaling inside the panel).
    const grow = stretch / scale || 1;
    const shownWidth = drawWidth * grow, shownHeight = drawHeight * grow;
    const raster = Math.min(Math.max(320 / Math.max(shownWidth, shownHeight), 9 / DOT_PITCH),
      Math.sqrt(MAX_RASTER_PIXELS / Math.max(1, shownWidth * shownHeight)));
    const pad = 4;
    const width = Math.ceil(shownWidth * raster) + pad * 2, height = Math.ceil(shownHeight * raster) + pad * 2;
    const key = ["i", hashString(img.currentSrc || img.src), Math.round(shownWidth * 2), Math.round(shownHeight * 2),
      white, outline, largestOnly].join("|");
    let cached = cache.get(key);
    if (!cached) {
      const computed = (() => {
        const context = canvasFor(width, height);
        try {
          context.drawImage(source, pad, pad, width - pad * 2, height - pad * 2);
          const pixels = context.getImageData(0, 0, width, height).data, mask = new Uint8Array(width * height);
          for (let i = 0; i < mask.length; i++) {
            const o = i * 4;
            mask[i] = pixels[o + 3] > 160 && (!white || (pixels[o] > 205 && pixels[o + 1] > 205 && pixels[o + 2] > 205)) ? 1 : 0;
          }
          // Stored as fractions of the artwork so any zoom level can reuse them.
          const spanX = width - pad * 2, spanY = height - pad * 2;
          return strokeDots(mask, width, height, { largestOnly, outline, radius: DOT_RADIUS * raster, pitch: DOT_PITCH * raster })
            .map(dot => ({ x: (dot.x - pad) / spanX, y: (dot.y - pad) / spanY }));
        } catch {
          return null;
        }
      })();
      // A failed or blank read is retried on the next refresh, never kept.
      if (!computed?.length) return [];
      cached = remember(key, computed);
    }
    const box = img.getBoundingClientRect();
    const centerX = box.left + box.width / 2, centerY = box.top + box.height / 2;
    const left = (boxWidth - drawWidth) / 2 - boxWidth / 2, top = (boxHeight - drawHeight) / 2 - boxHeight / 2;
    return cached.map(dot => {
      const x = left + dot.x * drawWidth, y = top + dot.y * drawHeight;
      return { x: centerX + m.a * x + m.c * y, y: centerY + m.b * x + m.d * y, r: DOT_RADIUS * scale };
    });
  }

  const isButtonCopyShield = container =>
    container.classList.contains("I") || container.classList.contains("US");

  function textNodesUnder(root, skip) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: node => (!node.textContent.trim() || skip(node.parentElement)
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function textDots(panel, scale) {
    const nodes = textNodesUnder(panel, element =>
      !element || element.closest(".shield, svg, .buttonCopyOverlay, .vmsDisplay, .vmsScreen"));
    // One raster per parent element keeps each canvas small and cacheable.
    const groups = new Map();
    for (const node of nodes) {
      if (!groups.has(node.parentElement)) groups.set(node.parentElement, []);
      groups.get(node.parentElement).push(node);
    }
    return [...groups.values()].flatMap(group => textDotsFor(collectGlyphs(group), scale));
  }

  function shieldDots(panel, scale) {
    const dots = [];
    for (const container of panel.querySelectorAll(".bannerShieldContainer")) {
      if (!isButtonCopyShield(container)) continue;
      for (const shield of container.querySelectorAll(".shield")) {
        // The white outline (Interstate) or white field (US) of the artwork.
        for (const img of shield.querySelectorAll("img")) {
          dots.push(...imageDots(img, panel, scale, { white: true, largestOnly: true, outline: true }));
        }
        dots.push(...textDotsFor(collectGlyphs(textNodesUnder(shield, () => false)), scale));
      }
    }
    return dots;
  }

  // Guide arrows (including side and Exit Only arrows), APL arrows (lanes
  // and divider arrows) and Arrow blocks.
  function arrowDots(panel, scale) {
    const dots = [];
    const images = panel.querySelectorAll(".guideArrows img, .bE-arrowElement img, img.sideLeftArrow, img.sideRightArrow, img.aplArrow");
    for (const img of images) {
      if (img.closest(".otherSymbols, .buttonCopyOverlay")) continue;
      // Exit Only arrows paint a masked copy of this image, which may be hidden.
      if (!img.closest(".modernExitArrowFrame")) {
        const style = getComputedStyle(img);
        if (style.visibility !== "visible" || Number(style.opacity) === 0) continue;
      }
      // The buttons trace the arrow's outline.
      dots.push(...imageDots(img, panel, scale, { outline: true }));
    }
    return dots;
  }

  /* ---------- Borders and dividers ---------- */

  function behindColor(element) {
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (!transparent(color)) return color;
    }
    return "";
  }

  function arcPoints(cx, cy, rx, ry, from, to, out) {
    const steps = Math.max(2, Math.ceil(Math.max(rx, ry) / 2));
    for (let k = 0; k <= steps; k++) {
      const angle = from + ((to - from) * k) / steps;
      out.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
    }
  }

  // Buttons down the middle of a border or divider line, in screen pixels.
  function lineDots(points, closed, scale, inset = 0) {
    const radius = DOT_RADIUS * scale, spacing = DOT_PITCH * scale;
    if (closed) return resample(points, true, spacing).map(([x, y]) => ({ x, y, r: radius }));
    // Open lines stop short of their ends so the end buttons sit inside.
    inset = Math.max(inset, radius * 1.05);
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    const total = lengths[lengths.length - 1];
    const at = target => {
      let i = 1;
      while (i < lengths.length - 1 && lengths[i] < target) i++;
      const t = Math.max(0, Math.min(1, (target - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)));
      return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t];
    };
    if (total <= inset * 2) {
      const [x, y] = at(total / 2);
      return [{ x, y, r: radius }];
    }
    const path = [at(inset), ...points.filter((_, i) => lengths[i] > inset && lengths[i] < total - inset), at(total - inset)];
    return resample(path, false, spacing).map(([x, y]) => ({ x, y, r: radius }));
  }

  const radiusOf = (value, scale) => {
    const [x, y = x] = String(value).split(/\s+/).map(part => parseFloat(part) || 0);
    return { x: x * scale, y: y * scale };
  };

  /* The middle line of a CSS border as runs of points: one closed loop when
     every side shows, otherwise one open run per stretch of shown sides.
     Corners follow the border radius wherever both of their sides show. */
  function borderRuns(rect, [top, right, bottom, left], shown, style, scale) {
    const x0 = rect.left + left / 2, x1 = rect.right - right / 2, y0 = rect.top + top / 2, y1 = rect.bottom - bottom / 2;
    const corner = (name, halfX, halfY) => {
      const r = radiusOf(style[name], scale);
      return { x: Math.max(0, Math.min(r.x, rect.width / 2) - halfX), y: Math.max(0, Math.min(r.y, rect.height / 2) - halfY) };
    };
    const tl = corner("borderTopLeftRadius", left / 2, top / 2), tr = corner("borderTopRightRadius", right / 2, top / 2);
    const br = corner("borderBottomRightRadius", right / 2, bottom / 2), bl = corner("borderBottomLeftRadius", left / 2, bottom / 2);
    const [showTop, showRight, showBottom, showLeft] = shown;
    // Clockwise from the top; a side runs to the box edge where its neighbor is hidden.
    const pieces = [
      { on: showTop, inset: top / 2, points: [[showLeft ? x0 + tl.x : rect.left, y0], [showRight ? x1 - tr.x : rect.right, y0]] },
      { on: showTop && showRight, arc: [x1 - tr.x, y0 + tr.y, tr.x, tr.y, Math.PI * 1.5, Math.PI * 2] },
      { on: showRight, inset: right / 2, points: [[x1, showTop ? y0 + tr.y : rect.top], [x1, showBottom ? y1 - br.y : rect.bottom]] },
      { on: showRight && showBottom, arc: [x1 - br.x, y1 - br.y, br.x, br.y, 0, Math.PI / 2] },
      { on: showBottom, inset: bottom / 2, points: [[showRight ? x1 - br.x : rect.right, y1], [showLeft ? x0 + bl.x : rect.left, y1]] },
      { on: showBottom && showLeft, arc: [x0 + bl.x, y1 - bl.y, bl.x, bl.y, Math.PI / 2, Math.PI] },
      { on: showLeft, inset: left / 2, points: [[x0, showBottom ? y1 - bl.y : rect.bottom], [x0, showTop ? y0 + tl.y : rect.top]] },
      { on: showLeft && showTop, arc: [x0 + tl.x, y0 + tl.y, tl.x, tl.y, Math.PI, Math.PI * 1.5] },
    ];
    for (const piece of pieces) {
      if (piece.arc) { piece.points = []; arcPoints(...piece.arc, piece.points); piece.inset = 0; }
    }
    if (pieces.every(piece => piece.on)) return [{ points: pieces.flatMap(piece => piece.points), closed: true }];
    // Start just after a hidden piece so no run wraps around the start.
    const first = pieces.findIndex(piece => !piece.on), runs = [];
    let run = null;
    for (let k = 1; k <= pieces.length; k++) {
      const piece = pieces[(first + k) % pieces.length];
      if (!piece.on) { run = null; continue; }
      if (!run) runs.push(run = { points: [], closed: false, inset: 0 });
      run.points.push(...piece.points);
      run.inset = Math.max(run.inset, piece.inset);
    }
    return runs;
  }

  function borderDots(panel, scale) {
    const dots = [];
    for (const element of panel.querySelectorAll("*")) {
      if (element.closest(".shield, svg, .buttonCopyOverlay")) continue;
      const style = getComputedStyle(element);
      const names = ["Top", "Right", "Bottom", "Left"];
      const widths = names.map(name => parseFloat(style[`border${name}Width`]) || 0);
      if (widths.every(width => width < 0.5)) continue;
      // Pure border shapes (CSS triangles) are not border lines.
      if (!element.clientWidth && !element.clientHeight) continue;
      if (style.visibility !== "visible") continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const behind = behindColor(element.parentElement);
      const shown = names.map((name, index) => {
        const color = style[`border${name}Color`], line = style[`border${name}Style`];
        return widths[index] >= 0.5 && line !== "none" && line !== "hidden" &&
          (style.borderImageSource !== "none" || (!transparent(color) && color !== behind));
      });
      if (!shown.some(Boolean)) continue;
      const [top, right, bottom, left] = widths.map(width => width * scale);
      for (const run of borderRuns(rect, [top, right, bottom, left], shown, style, scale)) {
        dots.push(...lineDots(run.points, run.closed, scale, run.inset));
      }
    }
    for (const divider of panel.querySelectorAll(".dividerElement, .subDivider, .aplArrowDivider")) {
      if (divider.closest(".buttonCopyOverlay")) continue;
      const style = getComputedStyle(divider);
      if (style.visibility !== "visible" || transparent(style.backgroundColor)) continue;
      if (style.backgroundColor === behindColor(divider.parentElement)) continue;
      const box = divider.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      const thickness = Math.min(box.width, box.height);
      // Full-bleed dividers run under the sign border; keep their dots inside it.
      let { left, right, top, bottom } = box;
      const sign = divider.closest(".sign");
      if (sign) {
        const edge = sign.getBoundingClientRect(), signStyle = getComputedStyle(sign);
        left = Math.max(left, edge.left + (parseFloat(signStyle.borderLeftWidth) || 0) * scale);
        right = Math.min(right, edge.right - (parseFloat(signStyle.borderRightWidth) || 0) * scale);
        top = Math.max(top, edge.top + (parseFloat(signStyle.borderTopWidth) || 0) * scale);
        bottom = Math.min(bottom, edge.bottom - (parseFloat(signStyle.borderBottomWidth) || 0) * scale);
      }
      const horizontal = box.width >= box.height;
      if ((horizontal ? right - left : bottom - top) < 1) continue;
      const points = horizontal
        ? [[left, box.top + box.height / 2], [right, box.top + box.height / 2]]
        : [[box.left + box.width / 2, top], [box.left + box.width / 2, bottom]];
      dots.push(...lineDots(points, false, scale, thickness / 2));
    }
    return dots;
  }

  /* ---------- Overlay ---------- */

  const fixed = value => Math.round(value * 100) / 100;
  const GLOW_DIM = "brightness(0.28) saturate(0.8)";
  let glowIds = 0;

  // Glow dims the panel's own artwork; the dot layer is left at full strength.
  function setGlowDimming(panel, glow) {
    for (const child of panel.children) {
      if (child.classList.contains("buttonCopyOverlay")) continue;
      if (glow) {
        if (child.style.filter !== GLOW_DIM) child.style.filter = GLOW_DIM;
        child.dataset.buttonCopyDim = "";
      } else if (child.dataset && "buttonCopyDim" in child.dataset) {
        child.style.filter = "";
        delete child.dataset.buttonCopyDim;
      }
    }
  }

  function renderPanel(panel) {
    const layers = new Set((panel.dataset.buttonCopy || "").split(/\s+/).filter(Boolean));
    let overlay = panel.querySelector(":scope > .buttonCopyOverlay");
    const glow = layers.delete("glow");
    if (!layers.size || !panel.isConnected || !panel.offsetWidth) {
      overlay?.remove();
      setGlowDimming(panel, false);
      return;
    }
    if (!overlay) {
      overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      overlay.setAttribute("class", "buttonCopyOverlay");
      overlay.setAttribute("aria-hidden", "true");
      overlay.setAttribute("width", "1");
      overlay.setAttribute("height", "1");
      overlay.style.cssText = "position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:30;";
    }
    // Keep the layer last so it paints over everything in the panel.
    if (panel.lastElementChild !== overlay) panel.appendChild(overlay);
    const scale = panel.getBoundingClientRect().width / panel.offsetWidth || 1;
    const origin = overlay.getBoundingClientRect();
    const dots = [];
    if (layers.has("borders")) dots.push(...borderDots(panel, scale));
    if (layers.has("text")) dots.push(...textDots(panel, scale));
    if (layers.has("shields")) dots.push(...shieldDots(panel, scale));
    if (layers.has("arrows")) dots.push(...arrowDots(panel, scale));
    const placed = dots.map(dot => ({ x: fixed((dot.x - origin.left) / scale), y: fixed((dot.y - origin.top) / scale), r: DOT_RADIUS }));
    let content;
    if (glow) {
      // Each button lit as if by headlights: a soft halo under a bright core.
      overlay.dataset.glowId ||= `buttonCopyGlow${++glowIds}`;
      const id = overlay.dataset.glowId;
      const halos = placed.map(d => `<circle cx="${d.x}" cy="${d.y}" r="${fixed(d.r * 2.6)}"/>`).join("");
      const cores = placed.map(d => `<circle cx="${d.x}" cy="${d.y}" r="${fixed(d.r)}"/>`).join("");
      content = `<defs><radialGradient id="${id}"><stop offset="0" stop-color="#fffbe8" stop-opacity="0.95"/>` +
        `<stop offset="0.38" stop-color="#fff4c8" stop-opacity="0.55"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient></defs>` +
        `<g fill="url(#${id})">${halos}</g><g fill="#fffdf4">${cores}</g>`;
    } else {
      const markup = placed.map(d => `<circle cx="${d.x}" cy="${d.y}" r="${fixed(d.r)}" stroke-width="${fixed(d.r * 0.22)}"/>`).join("");
      content = `<g fill="#ffffff" stroke="#8a8a8a" stroke-opacity="0.65">${markup}</g>`;
    }
    setGlowDimming(panel, glow);
    if (overlay.dataset.markup !== String(content.length) || overlay.innerHTML !== content) {
      overlay.innerHTML = content;
      overlay.dataset.markup = String(content.length);
    }
  }

  function refresh(root = document.getElementById("postContainer")) {
    if (!root) return;
    const panels = root.matches?.(".panel") ? [root] : [...root.querySelectorAll(".panel")];
    for (const panel of panels) {
      try {
        renderPanel(panel);
      } catch (error) {
        console.warn("Button copy could not be drawn for a panel.", error);
      }
    }
  }

  // This script loads after the first render; draw any saved button copy now.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => refresh(), { once: true });
  else refresh();
  document.fonts?.ready?.then(() => refresh()).catch(() => {});

  return { refresh, strokeDots };
})();

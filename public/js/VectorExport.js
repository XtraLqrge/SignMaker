/* Paint the measured export layout using native SVG geometry. The HTML stays
 * in the editor; the exported file needs neither a browser layout nor the app. */
window.SignMakerVectorExport = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const XLINK = "http://www.w3.org/1999/xlink";
  const fonts = new Map();
  const requests = new Map();
  const round = value => Math.round(value * 1000) / 1000;
  const number = value => parseFloat(value) || 0;
  const normFamily = value => value.trim().replace(/^["']|["']$/g, "").toLowerCase();
  const painted = color => color && color !== "transparent" && color !== "none" &&
    !/^rgba\([^)]*,\s*0\s*\)$/.test(color);
  const sides = ["Top", "Right", "Bottom", "Left"];
  const corners = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"];
  const ignored = "script, style, link, template, .alignmentGuides, .dropPreview, .diagrammaticLiveLayer";
  const script = path => {
    if (!requests.has(path)) {
      requests.set(path, new Promise((resolve, reject) => {
        const tag = document.createElement("script");
        const finish = error => {
          clearTimeout(timer);
          tag.remove();
          error ? reject(error) : resolve();
        };
        const timer = setTimeout(() => finish(new Error("Loading SVG font outlines timed out.")), 20000);
        tag.src = new URL(path, document.baseURI).href;
        tag.onload = () => finish();
        tag.onerror = () => finish(new Error("Unable to load SVG font outlines."));
        document.head.append(tag);
      }).catch(error => { requests.delete(path); throw error; }));
    }
    return requests.get(path);
  };

  const create = (name, attributes = {}, parent = null) => {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) {
      node.setAttribute(key, typeof value === "number" ? round(value) : value);
    }
    parent?.append(node);
    return node;
  };
  const box = (x, y, width, height) => ({x, y, width: Math.max(0, width), height: Math.max(0, height)});
  const inset = (rect, [top, right, bottom, left]) =>
    box(rect.x + left, rect.y + top, rect.width - left - right, rect.height - top - bottom);
  const length = (value, size) => {
    if (!value) return 0;
    if (value.startsWith("calc(")) {
      return (value.match(/[+-]?\s*\d*\.?\d+(?:px|%)/g) || [])
        .reduce((sum, term) => sum + length(term.replace(/\s/g, ""), size), 0);
    }
    return value.endsWith("%") ? number(value) * size / 100 : number(value);
  };
  const split = (value = "", delimiter = ",") => {
    // Commas and spaces inside colors, calc() and data URLs belong to a layer.
    const result = [];
    let start = 0, depth = 0, quote = "";
    for (let index = 0; index < value.length; index++) {
      const char = value[index];
      if (quote) {
        if (char === "\\") index++;
        else if (char === quote) quote = "";
      } else if (char === '"' || char === "'") quote = char;
      else if (char === "(") depth++;
      else if (char === ")") depth--;
      else if (char === delimiter && depth === 0) {
        const part = value.slice(start, index).trim();
        if (part) result.push(part);
        start = index + 1;
      }
    }
    const part = value.slice(start).trim();
    if (part) result.push(part);
    return result;
  };
  const expand = ([a = "0", b = a, c = a, d = b]) => [a, b, c, d];
  const radiiFor = (rect, style) => {
    const radii = corners.map(corner => {
      const [x, y = x] = split(style["border" + corner + "Radius"] || "0", " ");
      const rx = length(x, rect.width), ry = length(y, rect.height);
      return rx && ry ? [rx, ry] : [0, 0];
    });
    const [tl, tr, br, bl] = radii;
    const scale = Math.min(1, rect.width / (tl[0] + tr[0]), rect.width / (bl[0] + br[0]),
      rect.height / (tl[1] + bl[1]), rect.height / (tr[1] + br[1]));
    return Number.isFinite(scale) ? radii.map(pair => pair.map(radius => radius * scale)) : radii;
  };
  const insetRadii = (radii, [top, right, bottom, left]) =>
    radii.map(([x, y], i) => {
      const rx = x - [left, right, right, left][i];
      const ry = y - [top, top, bottom, bottom][i];
      return rx > 0 && ry > 0 ? [rx, ry] : [0, 0];
    });
  const outline = ({x, y, width, height}, radii) => {
    const right = x + width, bottom = y + height;
    const [tl, tr, br, bl] = radii;
    const at = (px, py) => round(px) + " " + round(py);
    const arc = ([rx, ry], px, py) => rx && ry ? "A" + at(rx, ry) + " 0 0 1 " + at(px, py) : "L" + at(px, py);
    return "M" + at(x + tl[0], y) + "H" + round(right - tr[0]) + arc(tr, right, y + tr[1]) +
      "V" + round(bottom - br[1]) + arc(br, right - br[0], bottom) +
      "H" + round(x + bl[0]) + arc(bl, x, bottom - bl[1]) +
      "V" + round(y + tl[1]) + arc(tl, x + tl[0], y) + "Z";
  };
  const paintBox = (parent, rect, radii, fill) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    if (radii.some(([x, y]) => x && y)) create("path", {d: outline(rect, radii), fill}, parent);
    else create("rect", {...rect, fill}, parent);
  };
  const group = (parent, attributes) => create("g", attributes, parent);

  // Generated borders and shield plaques use CSS pseudo-elements. Let the
  // browser resolve their exact positions before measuring the export copy.
  const materializePseudos = (root, nodes) => {
    const rules = document.createElement("style");
    rules.textContent = "[data-vector-before]::before,[data-vector-after]::after{content:none!important}";
    root.append(rules);
    for (const node of nodes) {
      for (const side of ["before", "after"]) {
        const style = getComputedStyle(node, "::" + side);
        if (["none", "normal"].includes(style.content) || style.display === "none") continue;
        if (!/^["']/.test(style.content)) continue;
        const replacement = document.createElement("span");
        replacement.textContent = style.content.slice(1, -1);
        for (const property of Array.from(style)) {
          if (property !== "content") replacement.style.setProperty(property, style.getPropertyValue(property));
        }
        node.setAttribute("data-vector-" + side, "");
        if (side === "before") node.prepend(replacement);
        else node.append(replacement);
      }
    }
    return () => {
      rules.remove();
      for (const node of nodes) {
        if (node.hasAttribute("data-vector-before")) { node.firstChild.remove(); node.removeAttribute("data-vector-before"); }
        if (node.hasAttribute("data-vector-after")) { node.lastChild.remove(); node.removeAttribute("data-vector-after"); }
      }
    };
  };

  const embeddedArtwork = (source, prefix) => {
    const svg = source.cloneNode(true);
    const nodes = [svg, ...svg.querySelectorAll("*")];
    // Inline artwork may use the sign's custom properties for its paint.
    // Resolve them before detaching it from its panel.
    if (source.isConnected) {
      [source, ...source.querySelectorAll("*")].forEach((original, index) => {
        const style = getComputedStyle(original);
        for (const attr of original.attributes) {
          if (!attr.value.includes("var(")) continue;
          if (attr.name === "style") {
            for (const property of Array.from(original.style)) {
              if (original.style.getPropertyValue(property).includes("var(")) {
                nodes[index].style.setProperty(property, style.getPropertyValue(property));
              }
            }
          } else {
            const resolved = style.getPropertyValue(attr.name);
            if (resolved) nodes[index].setAttribute(attr.name, resolved);
          }
        }
      });
    }
    const ids = new Map();
    for (const node of nodes) {
      if (node.id) ids.set(node.id, prefix + "-" + ids.size);
    }
    const references = value => value.replace(/url\(\s*["']?#([^)"'\s]+)["']?\s*\)/g,
      (match, id) => ids.has(id) ? "url(#" + ids.get(id) + ")" : "none");
    const scope = prefix + "-root";
    const scopeStyles = source => references(source).replace(/([^{}]+)\{([^{}]*)\}/g, (_, selectors, body) => {
      // Only scope ordinary artwork rules. Exclude imports and external URLs.
      if (selectors.includes("@") || /url\(\s*[^#]/i.test(body)) return "";
      return selectors.split(",").map(selector => {
        const scoped = selector.trim().replace(/#([\w-]+)/g, (match, id) => ids.has(id) ? "#" + ids.get(id) : match);
        return "#" + scope + " " + scoped;
      }).join(",") + "{" + body + "}";
    });
    for (const node of nodes) {
      if (node.namespaceURI !== NS || /^(?:script|foreignObject|metadata|a|animate\w*|set)$/i.test(node.localName)) {
        node.remove();
        continue;
      }
      if (node.id) node.id = ids.get(node.id);
      for (const attr of Array.from(node.attributes)) {
        let value = references(attr.value);
        if (attr.localName === "href" || attr.localName === "src") {
          if (ids.has(value.slice(1)) && value.startsWith("#")) value = "#" + ids.get(value.slice(1));
          else if (node.localName !== "image" || !/^data:image\/(?:png|gif|jpe?g|webp);/i.test(value)) {
            node.removeAttributeNode(attr);
            continue;
          }
        }
        if (/^on/i.test(attr.localName) || /url\(\s*["']?(?!["']?#)[^#\s]/i.test(value)) node.removeAttributeNode(attr);
        else if (value !== attr.value) attr.value = value;
      }
      if (["image", "use"].includes(node.localName) && node.hasAttribute("href")) {
        node.setAttributeNS(XLINK, "xlink:href", node.getAttribute("href"));
      }
      if (node.localName === "style") node.textContent = scopeStyles(node.textContent);
    }
    const container = group(null, {id: scope});
    container.append(svg);
    return {container, svg};
  };

  const takeTransforms = nodes => {
    const transforms = new Map();
    for (const node of nodes) {
      const style = getComputedStyle(node);
      if ([style.transform, style.translate, style.rotate, style.scale].every(value => !value || value === "none")) continue;
      const translate = style.translate && style.translate !== "none" ? split(style.translate, " ") : [];
      const original = ["transform", "translate", "rotate", "scale"].map(property =>
        [property, node.style.getPropertyValue(property), node.style.getPropertyPriority(property)]);
      transforms.set(node, {translate, rotate: style.rotate, scale: style.scale,
        transform: style.transform, origin: split(style.transformOrigin, " "), original});
    }
    for (const node of transforms.keys()) {
      // Keep the original containing block while reading the untransformed layout.
      node.style.setProperty("transform", "matrix(1,0,0,1,0,0)", "important");
      for (const property of ["translate", "rotate", "scale"]) node.style.setProperty(property, "none", "important");
    }
    return transforms;
  };
  const svgTransform = (entry, rect) => {
    if (!entry) return "";
    const {translate, rotate, scale, transform, origin} = entry;
    const matrix = new DOMMatrix();
    const x = rect.x + length(origin[0], rect.width), y = rect.y + length(origin[1], rect.height);
    matrix.translateSelf(x, y);
    matrix.translateSelf(length(translate[0], rect.width), length(translate[1], rect.height));
    if (rotate && rotate !== "none") matrix.rotateSelf(number(rotate));
    if (scale && scale !== "none") {
      const [sx, sy = sx] = scale.split(/\s+/).map(Number);
      matrix.scaleSelf(sx, sy);
    }
    if (transform !== "none") matrix.multiplySelf(new DOMMatrix(transform));
    matrix.translateSelf(-x, -y);
    return "matrix(" + [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].map(round).join(" ") + ")";
  };

  const render = async (root, {width, height, metadata, fontsCSS, readResource, readDataURL, ledSamples}) => {
    const svg = create("svg", {width, height, viewBox: `0 0 ${width} ${height}`});
    svg.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:xlink", XLINK);
    if (metadata) svg.append(new DOMParser().parseFromString(`<svg xmlns="${NS}">${metadata}</svg>`, "image/svg+xml").documentElement.firstElementChild);
    const defs = create("defs", {}, svg);
    const paint = group(svg, {});
    const origin = root.getBoundingClientRect();
    const relative = rect => box(rect.left - origin.left, rect.top - origin.top, rect.width, rect.height);
    let nextId = 0;
    const uid = () => "smv" + ++nextId;
    const fallbackFamilies = new Set();
    const originals = [...root.querySelectorAll("*")].filter(node => node instanceof HTMLElement && !node.matches(ignored));
    const restorePseudos = materializePseudos(root, originals);
    const nodes = [root, ...root.querySelectorAll("*")].filter(node => node instanceof HTMLElement && !node.matches(ignored));
    const transforms = takeTransforms(nodes);
    const range = document.createRange();
    const metrics = document.createElement("canvas").getContext("2d");
    const bannerBaselines = new Map();
    for (const firstLetter of root.querySelectorAll(".bannerA > .exportBannerFirstLetter, .bannerB > .exportBannerFirstLetter")) {
      // The initial and the rest of the first line share the browser's baseline.
      // Reading it directly avoids rounding font ascent separately at two sizes.
      const marker = document.createElement("span");
      marker.style.cssText = "all:initial;display:inline-block;width:0;height:0;vertical-align:baseline";
      firstLetter.after(marker);
      const baseline = marker.getBoundingClientRect().top - origin.top;
      marker.remove();
      for (const node of [...firstLetter.childNodes, ...firstLetter.parentElement.childNodes]) {
        if (node.nodeType === Node.TEXT_NODE) bannerBaselines.set(node, baseline);
      }
    }
    const assets = new Map();
    const clip = (parent, shape) => {
      const id = uid();
      create("clipPath", {id}, defs).append(shape);
      return group(parent, {"clip-path": `url(#${id})`});
    };
    const filter = (parent, value) => {
      const functions = [...value.matchAll(/(brightness|invert|grayscale|opacity)\(([^)]+)\)/g)];
      if (!functions.length) return parent;
      const id = uid();
      const definition = create("filter", {id, "color-interpolation-filters": "sRGB"}, defs);
      for (const [, fn, arg] of functions) {
        const amount = length(arg, 1);
        if (fn === "grayscale") create("feColorMatrix", {type: "saturate", values: 1 - amount}, definition);
        else {
          const table = create("feComponentTransfer", {}, definition);
          for (const channel of (fn === "opacity" ? "A" : "RGB")) {
            create("feFunc" + channel, {type: "linear", slope: fn === "invert" ? 1 - 2 * amount : amount,
              intercept: fn === "invert" ? amount : 0}, table);
          }
        }
      }
      return group(parent, {filter: `url(#${id})`});
    };
    const asset = source => {
      if (!assets.has(source)) assets.set(source, (async () => {
        const data = await readDataURL(source);
        if (/^data:image\/svg\+xml(?:;|,)/i.test(data) || /\.svg(?:$|[?#])/i.test(source)) {
          const text = await (await readResource(source)).text();
          const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
          if (root.namespaceURI !== NS) throw new Error("Invalid SVG artwork in sign.");
          const view = root.getAttribute("viewBox")?.trim().split(/[ ,]+/).map(Number);
          const dimension = (name, index) => {
            const value = root.getAttribute(name);
            return value && !value.endsWith("%") ? number(value) : view?.[index];
          };
          return {root, width: dimension("width", 2), height: dimension("height", 3)};
        }
        if (!/^data:image\/(?:png|gif|jpe?g|webp|avif|bmp);/i.test(data)) throw new Error("Unsupported sign image format.");
        return {data};
      })());
      return assets.get(source);
    };
    const placement = {fill: "none", contain: "xMidYMid meet", cover: "xMidYMid slice"};
    const paintAsset = (parent, artwork, rect, fit, intrinsicWidth, intrinsicHeight) => {
      if (rect.width <= 0 || rect.height <= 0) return;
      const alignment = placement[fit] || placement.contain;
      if (artwork.data) {
        const image = create("image", {...rect, preserveAspectRatio: alignment}, parent);
        image.setAttributeNS(XLINK, "xlink:href", artwork.data);
        return;
      }
      const {container, svg: art} = embeddedArtwork(artwork.root, uid());
      // WebKit can report the rendered <img> size as the natural size of an
      // SVG. Use the source dimensions so its paths stay in their own space.
      const w = artwork.width || intrinsicWidth || rect.width;
      const h = artwork.height || intrinsicHeight || rect.height;
      const viewport = create("svg", {...rect, viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: alignment, overflow: "hidden"}, parent);
      art.setAttribute("x", "0");
      art.setAttribute("y", "0");
      art.setAttribute("width", w);
      art.setAttribute("height", h);
      if (!art.hasAttribute("viewBox")) art.setAttribute("viewBox", `0 0 ${w} ${h}`);
      viewport.append(container);
    };

    const paintExitArrow = async (parent, rect, style) => {
      const maskImage = style.maskImage && style.maskImage !== "none" ? style.maskImage : style.webkitMaskImage;
      const source = maskImage?.match(/^url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)$/);
      if (!source || !painted(style.backgroundColor)) return false;
      const artwork = await asset(source[1] ?? source[2] ?? source[3]);
      const path = artwork.root?.firstElementChild;
      if (path?.localName === "path" && artwork.root.childElementCount === 1) {
        // The bundled single-path arrows can carry their own fill. This also
        // keeps them editable in SVG viewers that have limited mask support.
        const silhouette = artwork.root.cloneNode(true);
        silhouette.firstElementChild.style.fill = style.backgroundColor;
        paintAsset(parent, {...artwork, root: silhouette}, rect, "fill");
      } else {
        // CSS uses the image's alpha for the arrow shape. Make that alpha
        // work in SVG luminance masks regardless of the source artwork's color.
        const id = uid();
        const alpha = uid();
        const mask = create("mask", {id, ...rect, maskUnits: "userSpaceOnUse", maskContentUnits: "userSpaceOnUse"}, defs);
        const filter = create("filter", {id: alpha, ...rect, filterUnits: "userSpaceOnUse"}, defs);
        create("feColorMatrix", {type: "matrix", values: "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"}, filter);
        paintAsset(group(mask, {filter: `url(#${alpha})`}), artwork, rect, "fill");
        create("rect", {...rect, fill: style.backgroundColor, mask: `url(#${id})`}, parent);
      }
      return true;
    };

    const gradient = (value, rect) => {
      const args = split(value.slice(value.indexOf("(") + 1, -1));
      let angle = 180;
      if (/^(?:-?\d+(?:\.\d+)?(?:deg|turn|rad)|to\s)/.test(args[0])) {
        const direction = args.shift();
        if (direction.startsWith("to ")) {
          const [, vertical, horizontal] = direction.split(" ");
          const side = {top: 0, right: 90, bottom: 180, left: 270};
          if (!horizontal) angle = side[vertical];
          else {
            const words = direction.split(" ");
            angle = Math.atan2(words.includes("right") ? rect.height : -rect.height,
              words.includes("top") ? rect.width : -rect.width) * 180 / Math.PI;
          }
        } else angle = number(direction) * (direction.endsWith("turn") ? 360 : direction.endsWith("rad") ? 180 / Math.PI : 1);
      }
      const rad = angle * Math.PI / 180, dx = Math.sin(rad), dy = -Math.cos(rad);
      const distance = Math.abs(rect.width * dx) + Math.abs(rect.height * dy);
      const stops = args.flatMap(part => {
        const [color, ...offsets] = split(part, " ");
        return (offsets.length ? offsets : [null]).map(offset => ({color, at: offset === null ? null : length(offset, distance)}));
      });
      if (!stops.length) return "none";
      if (stops.every(stop => stop.color === stops[0].color)) return stops[0].color;
      stops[0].at ??= 0;
      stops[stops.length - 1].at ??= distance;
      let previous = 0;
      for (let i = 1; i < stops.length; i++) {
        if (stops[i].at === null) continue;
        stops[i].at = Math.max(stops[i].at, stops[previous].at);
        for (let j = previous + 1; j < i; j++) {
          stops[j].at = stops[previous].at + (stops[i].at - stops[previous].at) * (j - previous) / (i - previous);
        }
        previous = i;
      }
      const id = uid(), cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
      const repeating = value.startsWith("repeating-");
      const start = repeating ? stops[0].at : Math.min(0, stops[0].at);
      const end = repeating ? stops.at(-1).at : Math.max(distance, stops.at(-1).at);
      const definition = create("linearGradient", {id, gradientUnits: "userSpaceOnUse",
        x1: cx + dx * (start - distance / 2), y1: cy + dy * (start - distance / 2),
        x2: cx + dx * (end - distance / 2), y2: cy + dy * (end - distance / 2),
        spreadMethod: repeating ? "repeat" : "pad"}, defs);
      for (const {color, at} of stops) {
        create("stop", {offset: (at - start) / (end - start || 1), "stop-color": color}, definition);
      }
      return `url(#${id})`;
    };
    const paintBackground = async (parent, rect, style, border, radii) => {
      const padding = sides.map(side => number(style["padding" + side]));
      const positionBox = name => {
        if (name === "content-box") return border.map((size, i) => size + padding[i]);
        return name === "padding-box" ? border : [0, 0, 0, 0];
      };
      const layerAt = (property, index) => {
        const values = split(style[property]);
        return values[index % values.length];
      };
      const layers = split(style.backgroundImage);
      if (painted(style.backgroundColor)) {
        const trim = positionBox(layerAt("backgroundClip", layers.length - 1));
        paintBox(parent, inset(rect, trim), insetRadii(radii, trim), style.backgroundColor);
      }
      for (let index = layers.length - 1; index >= 0; index--) {
        const image = layers[index];
        if (image === "none") continue;
        const area = inset(rect, positionBox(layerAt("backgroundOrigin", index)));
        const trimming = positionBox(layerAt("backgroundClip", index));
        const clippedRect = inset(rect, trimming), clippedRadii = insetRadii(radii, trimming);
        const w = area.width, h = area.height;
        if (!w || !h) continue;
        const match = image.match(/^url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)$/);
        if (!match && !/^(?:repeating-)?linear-gradient\(/.test(image)) continue;
        const artwork = match ? await asset(match[1] ?? match[2] ?? match[3]) : null;
        const [sizeX, sizeY = "auto"] = split(layerAt("backgroundSize", index), " ");
        const aspect = artwork?.width && artwork?.height ? artwork.width / artwork.height : 0;
        let width = sizeX === "auto" ? artwork?.width || w : length(sizeX, w);
        let height = sizeY === "auto" ? artwork?.height || h : length(sizeY, h);
        if (sizeX === "contain" || sizeX === "cover") {
          const scale = sizeX === "contain" ? Math.min : Math.max;
          width = aspect ? scale(w, h * aspect) : w;
          height = aspect ? width / aspect : h;
        } else if (aspect && sizeX === "auto" && sizeY !== "auto") width = height * aspect;
        else if (aspect && sizeX !== "auto" && sizeY === "auto") height = width / aspect;
        const start = (position, available) => {
          const [first, value] = split(position, " ");
          if (value && ["right", "bottom"].includes(first)) return available - length(value, available);
          if (value && ["left", "top"].includes(first)) return length(value, available);
          if (first === "center") return available / 2;
          if (first === "right" || first === "bottom") return available;
          return length(first, available);
        };
        const target = box(area.x + start(layerAt("backgroundPositionX", index) || "0", w - width),
          area.y + start(layerAt("backgroundPositionY", index) || "0", h - height), width, height);
        if (target.width <= 0 || target.height <= 0) continue;
        if (artwork || target.x !== clippedRect.x || target.y !== clippedRect.y ||
          target.width !== clippedRect.width || target.height !== clippedRect.height) {
          const targetGroup = clip(parent, create("path", {d: outline(clippedRect, clippedRadii)}));
          if (artwork) paintAsset(targetGroup, artwork, target, "fill");
          else create("rect", {...target, fill: gradient(image, target)}, targetGroup);
        } else paintBox(parent, clippedRect, clippedRadii, gradient(image, target));
      }
    };

    const paintShadows = (parent, rect, radii, shadow, insetOnly) => {
      for (const layer of split(shadow).reverse()) {
        if (layer === "none") continue;
        const parts = split(layer, " ");
        const inner = parts.includes("inset");
        if (inner !== insetOnly) continue;
        const [x, y, blur, spread] = parts.filter(part => /^-?\d/.test(part)).map(number);
        const color = parts.find(part => !/^-?\d/.test(part) && part !== "inset");
        if (!painted(color)) continue;
        const amount = spread || 0;
        const shadowBox = inset(rect, [-amount, -amount, -amount, -amount]);
        const shadowRadii = insetRadii(radii, [-amount, -amount, -amount, -amount]);
        shadowBox.x += x;
        shadowBox.y += y;
        let shadowGroup = parent;
        if (blur) {
          const id = uid();
          const definition = create("filter", {id, x: "-50%", y: "-50%", width: "200%", height: "200%"}, defs);
          create("feGaussianBlur", {stdDeviation: blur / 2}, definition);
          shadowGroup = group(parent, {filter: `url(#${id})`});
        }
        if (inner) {
          const hole = inset(rect, [amount, amount, amount, amount]);
          hole.x += x;
          hole.y += y;
          create("path", {d: outline(rect, radii) + outline(hole, insetRadii(radii, [amount, amount, amount, amount])),
            fill: color, "fill-rule": "evenodd"}, shadowGroup);
        } else paintBox(shadowGroup, shadowBox, shadowRadii, color);
      }
    };

    const paintBorder = (parent, rect, style, border, radii) => {
      const colors = sides.map(side => style["border" + side + "Color"]);
      if (!colors.some((color, i) => border[i] && painted(color))) return;
      const inner = inset(rect, border);
      const ring = outline(rect, radii) + (inner.width && inner.height ? outline(inner, insetRadii(radii, border)) : "");
      const {x, y, width, height} = rect;
      const right = x + width, bottom = y + height;
      const edges = [[x, y], [right, y], [right, bottom], [x, bottom]];
      const innerEdges = [[inner.x, inner.y], [inner.x + inner.width, inner.y],
        [inner.x + inner.width, inner.y + inner.height], [inner.x, inner.y + inner.height]];
      if (colors.every(color => color === colors[0])) {
        create("path", {d: ring, fill: colors[0], "fill-rule": "evenodd"}, parent);
        return;
      }
      colors.forEach((color, i) => {
        if (!border[i] || !painted(color)) return;
        const j = (i + 1) % 4;
        const points = [edges[i], edges[j], innerEdges[j], innerEdges[i]];
        const side = clip(parent, create("polygon", {points: points.map(point => point.map(round).join(",")).join(" ")}));
        create("path", {d: ring, fill: color, "fill-rule": "evenodd"}, side);
      });
    };

    const joinedGuideFaces = new Set();
    const paintJoinedGuideBand = (parent, container) => {
      if (!container.matches(".signContainer.hasBottomGuideArrows")) return;
      const face = container.querySelector(":scope > .sign");
      const band = container.querySelector(":scope > .guideArrows, :scope > .aplArrows");
      if (!face || !band || transforms.has(face) || transforms.has(band)) return;
      const upper = getComputedStyle(face), lower = getComputedStyle(band);
      if (lower.display === "none" || upper.visibility !== "visible" || lower.visibility !== "visible" ||
          upper.opacity !== "1" || lower.opacity !== "1" ||
          upper.clipPath !== "none" || lower.clipPath !== "none" ||
          upper.backgroundClip !== "border-box" || lower.backgroundClip !== "border-box" ||
          upper.backgroundImage !== "none" || lower.backgroundImage !== "none" ||
          upper.backgroundColor !== lower.backgroundColor || !painted(upper.backgroundColor) ||
          number(upper.borderBottomWidth) || number(lower.borderTopWidth)) return;
      if (["Left", "Right"].some(side => upper["border" + side + "Width"] !== lower["border" + side + "Width"] ||
          upper["border" + side + "Color"] !== lower["border" + side + "Color"])) return;

      const top = relative(face.getBoundingClientRect()), bottom = relative(band.getBoundingClientRect());
      if (!top.height || !bottom.height || !top.width ||
          Math.abs(top.x - bottom.x) > 0.02 || Math.abs(top.width - bottom.width) > 0.02 ||
          bottom.y > top.y + top.height + 0.02 || bottom.y + bottom.height < top.y + top.height) return;
      const topRadii = radiiFor(top, upper), bottomRadii = radiiFor(bottom, lower);
      if ([...topRadii.slice(2), ...bottomRadii.slice(0, 2)].some(([x, y]) => x || y)) return;

      // Rasterizers can blend two separately drawn edges at a fractional
      // join. Paint one face and rim before drawing each section's content.
      const joined = box(top.x, top.y, top.width, bottom.y + bottom.height - top.y);
      const radii = [...topRadii.slice(0, 2), ...bottomRadii.slice(2)];
      const border = [upper.borderTopWidth, upper.borderRightWidth, lower.borderBottomWidth, upper.borderLeftWidth].map(number);
      paintBox(parent, joined, radii, upper.backgroundColor);
      paintBorder(parent, joined, {
        borderTopColor: upper.borderTopColor, borderRightColor: upper.borderRightColor,
        borderBottomColor: lower.borderBottomColor, borderLeftColor: upper.borderLeftColor,
      }, border, radii);
      joinedGuideFaces.add(face);
      joinedGuideFaces.add(band);
    };

    const paintLed = (parent, samples, rect, preserveTransparency) => {
      // Cached panel samples are decoded images, while LED blocks keep the
      // sample canvas itself. Read the native LED cells in either case.
      const columns = samples.naturalWidth || samples.width, rows = samples.naturalHeight || samples.height;
      let context = samples.getContext?.("2d");
      if (!context) {
        const canvas = document.createElement("canvas");
        canvas.width = columns;
        canvas.height = rows;
        context = canvas.getContext("2d");
        context.drawImage(samples, 0, 0);
      }
      const {data} = context.getImageData(0, 0, columns, rows);
      const colors = new Map();
      const width = rect.width / columns, height = rect.height / rows;
      const cell = (x, y, w, h) => `M${round(x)} ${round(y)}h${round(w)}v${round(h)}h${round(-w)}Z`;
      const gap = .14, darkWidth = width * gap, darkHeight = height * gap;
      const add = (key, path) => {
        if (!colors.has(key)) colors.set(key, []);
        colors.get(key).push(path);
      };
      const rgba = index => data[index] * 16777216 + data[index + 1] * 65536 + data[index + 2] * 256 + data[index + 3];
      for (let y = 0; y < rows; y++) {
        const top = rect.y + y * height;
        for (let x = 0; x < columns;) {
          const index = (y * columns + x) * 4;
          const key = rgba(index), alpha = data[index + 3], left = rect.x + x * width;
          let count = 1;
          if (!preserveTransparency || key < 256 || !alpha) {
            while (x + count < columns && rgba(index + count * 4) === key) count++;
            if (alpha) add(key, cell(left, top, count * width, height));
          } else {
            // The LED block may have a transparent background. Keep grid ink
            // inside the same colored pixels as the preview's source-atop grid.
            add(key, cell(left + darkWidth, top + darkHeight, width - darkWidth, height - darkHeight));
            add(alpha, cell(left, top, darkWidth, height) + cell(left + darkWidth, top, width - darkWidth, darkHeight));
          }
          x += count;
        }
      }
      for (const [color, cells] of colors) {
        create("path", {d: cells.join(""), fill: "#" + Math.floor(color / 256).toString(16).padStart(6, "0"),
          "fill-opacity": (color % 256) / 255}, parent);
      }
      if (!preserveTransparency) {
        const id = uid();
        const grid = create("pattern", {id, x: rect.x, y: rect.y, width, height, patternUnits: "userSpaceOnUse"}, defs);
        create("path", {d: cell(0, 0, darkWidth, height) + cell(darkWidth, 0, width - darkWidth, darkHeight), fill: "#000"}, grid);
        create("rect", {...rect, fill: `url(#${id})`}, parent);
      }
    };

    const textTransform = (text, mode) => {
      if (mode === "uppercase") return text.toUpperCase();
      if (mode === "lowercase") return text.toLowerCase();
      if (mode === "capitalize") return text.replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toUpperCase());
      return text;
    };
    const measureGlyphRect = (node, start, end) => {
      range.setStart(node, start);
      range.setEnd(node, end);
      const rect = range.getBoundingClientRect();
      // WebKit can expose the banner's first letter through its inline span
      // while returning an empty rectangle for the span's text node.
      if (!rect.width && start === 0 && end === node.length &&
          node.parentElement.matches(".exportBannerFirstLetter, .bE-bannerFirstLetter")) {
        return relative(node.parentElement.getBoundingClientRect());
      }
      return relative(rect);
    };
    const paintText = (parent, node, style) => {
      const value = node.nodeValue;
      if (!value.trim() || !painted(style.color) || style.visibility !== "visible") return;
      const size = number(style.fontSize);
      metrics.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const ascent = metrics.measureText("Mg").fontBoundingBoxAscent ?? size * .8;
      const bannerBaseline = bannerBaselines.get(node);
      const baselineAt = y => bannerBaseline ?? y + ascent;
      const font = fonts.get(normFamily(style.fontFamily.split(",")[0]));
      const weight = number(style.fontWeight);
      // Shield banners request weight 1 from single-face sign fonts.
      const useOutlineWeight = weight === 400 || (weight === 1 &&
        node.parentElement.matches(".bannerA, .bannerB, .exportBannerFirstLetter, .bannerExtraLines"));
      const transformed = textTransform(value, style.textTransform);
      // Range includes the actual CSS kerning, letter spacing, and wrapping
      // of each glyph. Complex shaping, fallback fonts and uncommon glyphs
      // are retained as font-embedded vector text.
      if (font && style.direction === "ltr" && style.fontStyle === "normal" && useOutlineWeight &&
          style.fontVariantCaps === "normal" && value.length === transformed.length &&
          Array.from(transformed).every(char => !char.trim() || Object.hasOwn(font[1], char))) {
        const label = group(parent, {fill: style.color, "aria-label": transformed});
        let offset = 0;
        for (const char of transformed) {
          const next = offset + char.length;
          if (font[1][char]) {
            const rect = measureGlyphRect(node, offset, next);
            const scale = size / font[0];
            if (rect.width) create("path", {d: font[1][char],
              transform: `translate(${round(rect.x)} ${round(baselineAt(rect.y))}) scale(${round(scale * 100000) / 100000} ${-round(scale * 100000) / 100000})`}, label);
          }
          offset = next;
        }
        return;
      }
      for (const family of split(style.fontFamily)) fallbackFamilies.add(normFamily(family));
      const lines = new Map();
      let offset = 0;
      for (const char of value) {
        const next = offset + char.length;
        const rect = measureGlyphRect(node, offset, next);
        offset = next;
        if (!rect.width || !rect.height || /[\r\n]/.test(char)) continue;
        const line = lines.get(rect.y);
        if (!line) lines.set(rect.y, {x: rect.x, text: char});
        else { line.x = Math.min(line.x, rect.x); line.text += char; }
      }
      for (const [y, line] of lines) {
        const text = create("text", {x: line.x, y: baselineAt(y), fill: style.color, "font-family": style.fontFamily,
          "font-size": size, "font-weight": style.fontWeight, "font-style": style.fontStyle,
          "letter-spacing": style.letterSpacing, "word-spacing": style.wordSpacing,
          "font-variant": style.fontVariantCaps, direction: style.direction}, parent);
        text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
        text.textContent = textTransform(line.text, style.textTransform);
      }
    };

    const paintNode = async (parent, node) => {
      if (node.matches(ignored)) return;
      const style = getComputedStyle(node);
      if (style.display === "none" || number(style.opacity) === 0) return;
      const rect = relative(node.getBoundingClientRect());
      const isVisible = style.visibility === "visible";
      if (node.namespaceURI === NS) {
        if (!isVisible || node.localName !== "svg" || !rect.width || !rect.height) return;
        const {container, svg: art} = embeddedArtwork(node, uid());
        for (const [key, value] of Object.entries(rect)) art.setAttribute(key, round(value));
        art.removeAttribute("style");
        art.setAttribute("color", style.color);
        art.setAttribute("opacity", style.opacity);
        filter(parent, style.filter).append(container);
        return;
      }
      const matrix = svgTransform(transforms.get(node), rect);
      if (matrix || style.opacity !== "1") {
        parent = group(parent, {...(matrix ? {transform: matrix} : {}), ...(style.opacity !== "1" ? {opacity: style.opacity} : {})});
      }
      parent = filter(parent, style.filter);
      const border = sides.map(side => number(style["border" + side + "Width"]));
      const radii = radiiFor(rect, style);
      if (style.clipPath?.startsWith("inset(")) {
        const [distances] = style.clipPath.slice(6, -1).split(" round ");
        const edges = expand(split(distances, " ")).map((value, i) => length(value, i % 2 ? rect.width : rect.height));
        parent = clip(parent, create("rect", inset(rect, edges)));
      }
      if (isVisible && rect.width && rect.height) {
        if (node.classList.contains("modernExitArrowShape") && await paintExitArrow(parent, rect, style)) return;
        paintShadows(parent, rect, radii, style.boxShadow, false);
        if (!joinedGuideFaces.has(node)) await paintBackground(parent, rect, style, border, radii);
        paintShadows(parent, rect, radii, style.boxShadow, true);
        if (!joinedGuideFaces.has(node)) paintBorder(parent, rect, style, border, radii);
      }
      const hiddenOverflow = ["hidden", "clip", "scroll", "auto"].some(value => style.overflowX === value || style.overflowY === value);
      if (hiddenOverflow && rect.width && rect.height) {
        parent = clip(parent, create("path", {d: outline(inset(rect, border), insetRadii(radii, border))}));
      }
      if (isVisible) paintJoinedGuideBand(parent, node);
      if (node instanceof HTMLImageElement || node instanceof HTMLObjectElement) {
        if (!isVisible || !rect.width || !rect.height) return;
        const source = node.currentSrc || node.src || node.data;
        if (!source) return;
        const content = inset(rect, border.map((width, i) => width + number(style["padding" + sides[i]])));
        const samples = ledSamples?.(node);
        if (samples) paintLed(parent, samples, content, node.classList.contains("ledElementImage"));
        else paintAsset(parent, await asset(source), content, style.objectFit, node.naturalWidth, node.naturalHeight);
        return;
      }
      const children = Array.from(node.childNodes, child => {
        if (child.nodeType !== Node.ELEMENT_NODE) return {child, order: 0, z: 0};
        const childStyle = getComputedStyle(child);
        const positioned = childStyle.position !== "static";
        const z = positioned || /flex|grid/.test(style.display) ? number(childStyle.zIndex) : 0;
        return {child, z, order: positioned || transforms.has(child) ? 1 : 0};
      }).sort((a, b) => a.z - b.z || a.order - b.order);
      for (const {child} of children) {
        if (child.nodeType === Node.TEXT_NODE) paintText(parent, child, style);
        else if (child.nodeType === Node.ELEMENT_NODE) await paintNode(parent, child);
      }
    };

    try {
      await script("js/VectorFontIndex.js");
      const families = new Set(nodes.map(node => normFamily(getComputedStyle(node).fontFamily.split(",")[0])));
      await Promise.all([...families].map(family => {
        const index = window.SignMakerVectorFontIndex;
        return Object.hasOwn(index, family) ? script("fonts/vector/" + index[family]) : null;
      }));
      await paintNode(paint, root);
      if (fallbackFamilies.size && fontsCSS) {
        const styles = new Set();
        for (const rule of fontsCSS.match(/@font-face\s*\{[^}]+\}/g) || []) {
          const family = rule.match(/font-family:\s*([^;]+);/)?.[1];
          if (family && fallbackFamilies.has(normFamily(family))) styles.add(rule);
        }
        if (styles.size) create("style", {}, defs).textContent = [...styles].join("\n");
      }
      return new XMLSerializer().serializeToString(svg);
    } finally {
      for (const [node, {original}] of transforms) {
        for (const [property, value, priority] of original) {
          if (value) node.style.setProperty(property, value, priority);
          else node.style.removeProperty(property);
        }
      }
      restorePseudos();
    }
  };

  return {render, registerFont: (family, outlines) => fonts.set(family, outlines)};
})();

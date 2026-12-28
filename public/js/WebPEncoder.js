/* A small lossless WebP (VP8L) encoder. Safari can show WebP but cannot create it.
 * Runs as a worker: post {width, height, pixels}, where pixels is an RGBA buffer. */
const encodeWebP = (() => {
  const MAX_SIDE = 16383, MIN_MATCH = 3, MAX_MATCH = 4096, HASH_BITS = 16;
  const MAX_DISTANCE = (1 << 20) - 120; // The farthest the format can refer back.
  const CODE_LENGTH_ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

  const bitWriter = () => {
    let bytes = new Uint8Array(65536), size = 0, buffer = 0, used = 0;
    const push = value => {
      if (size === bytes.length) { const grown = new Uint8Array(size * 2); grown.set(bytes); bytes = grown; }
      bytes[size++] = value;
    };
    return {
      write(value, count) {
        while (count > 0) {
          const take = Math.min(count, 8 - used);
          buffer |= (value & ((1 << take) - 1)) << used;
          used += take; value >>>= take; count -= take;
          if (used === 8) { push(buffer); buffer = used = 0; }
        }
      },
      finish() { if (used) push(buffer); return bytes.subarray(0, size); },
    };
  };

  /* Huffman code lengths, flattening the counts until the longest code fits. */
  const codeLengths = (counts, limit) => {
    const lengths = new Uint8Array(counts.length);
    const symbols = [...counts.keys()].filter(symbol => counts[symbol]);
    if (symbols.length < 2) { if (symbols.length) lengths[symbols[0]] = 1; return lengths; }
    for (let floor = 1; ; floor *= 2) {
      const leaves = symbols.map(symbol => ({ symbol, count: Math.max(counts[symbol], floor) }))
        .sort((a, b) => a.count - b.count || a.symbol - b.symbol);
      const joined = [];
      let leaf = 0, join = 0;
      const next = () => join >= joined.length || (leaf < leaves.length && leaves[leaf].count <= joined[join].count)
        ? leaves[leaf++] : joined[join++];
      for (let step = 1; step < leaves.length; step++) {
        const left = next(), right = next();
        joined.push({ left, right, count: left.count + right.count });
      }
      let longest = 0;
      const stack = [[joined[joined.length - 1], 0]];
      while (stack.length) {
        const [node, depth] = stack.pop();
        if (node.left) stack.push([node.left, depth + 1], [node.right, depth + 1]);
        else { lengths[node.symbol] = depth; longest = Math.max(longest, depth); }
      }
      if (longest <= limit) return lengths;
    }
  };

  /* Canonical codes, bit-reversed because VP8L reads the first bit first. */
  const canonicalCodes = lengths => {
    const next = new Uint32Array(17), codes = new Uint16Array(lengths.length);
    const totals = new Uint32Array(17);
    for (const length of lengths) if (length) totals[length]++;
    for (let length = 1, code = 0; length <= 15; length++) next[length] = code = (code + totals[length - 1]) << 1;
    lengths.forEach((length, symbol) => {
      if (!length) return;
      let code = next[length]++, reversed = 0;
      for (let bit = 0; bit < length; bit++) { reversed = (reversed << 1) | (code & 1); code >>= 1; }
      codes[symbol] = reversed;
    });
    return codes;
  };

  const writePrefixCode = (bits, counts) => {
    const used = [...counts.keys()].filter(symbol => counts[symbol]);
    if (used.length < 2 && (used[0] ?? 0) < 256) {
      // One symbol costs no bits in the image data.
      bits.write(1, 1); bits.write(0, 1); bits.write(1, 1); bits.write(used[0] ?? 0, 8);
      return { lengths: new Uint8Array(counts.length), codes: new Uint16Array(counts.length) };
    }
    const lengths = codeLengths(counts, 15);
    if (used.length < 2) lengths[used[0] ? 0 : 1] = 1;
    const runs = [];
    for (let i = 0; i < lengths.length;) {
      let end = i + 1;
      while (end < lengths.length && lengths[end] === lengths[i]) end++;
      let left = end - i;
      if (lengths[i]) { runs.push([lengths[i], 0, 0]); left--; }
      while (left >= 3) {
        const [symbol, base, extra, most] = lengths[i] ? [16, 3, 2, 6] : left > 10 ? [18, 11, 7, 138] : [17, 3, 3, 10];
        const run = Math.min(left, most);
        runs.push([symbol, run - base, extra]); left -= run;
      }
      while (left-- > 0) runs.push([lengths[i], 0, 0]);
      i = end;
    }
    const runCounts = new Uint32Array(19);
    for (const [symbol] of runs) runCounts[symbol]++;
    const runLengths = codeLengths(runCounts, 7), runCodes = canonicalCodes(runLengths);
    let listed = 19;
    while (listed > 4 && !runLengths[CODE_LENGTH_ORDER[listed - 1]]) listed--;
    bits.write(0, 1); bits.write(listed - 4, 4);
    for (let i = 0; i < listed; i++) bits.write(runLengths[CODE_LENGTH_ORDER[i]], 3);
    bits.write(0, 1);
    const single = runs.every(([symbol]) => symbol === runs[0][0]);
    for (const [symbol, extra, extraBits] of runs) {
      if (!single) bits.write(runCodes[symbol], runLengths[symbol]);
      bits.write(extra, extraBits);
    }
    return { lengths, codes: canonicalCodes(lengths) };
  };

  /* Lengths and distances are stored as a prefix symbol plus extra bits. */
  const prefix = value => {
    if (value <= 4) return [value - 1, 0, 0];
    const offset = value - 1, high = 31 - Math.clz32(offset), second = (offset >> (high - 1)) & 1;
    return [2 * high + second, high - 1, offset & ((1 << (high - 1)) - 1)];
  };

  return ({ width, height, pixels }) => {
    if (!(width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE)) throw new RangeError("The image is too large for WebP.");
    const rgba = new Uint8Array(pixels), total = width * height;
    if (rgba.length !== total * 4) throw new RangeError("The pixel data does not match the image size.");
    // Storing red and blue relative to green makes greys and whites cheaper.
    for (let i = 0; i < rgba.length; i += 4) { rgba[i] -= rgba[i + 1]; rgba[i + 2] -= rgba[i + 1]; }
    const colors = new Uint32Array(rgba.buffer, rgba.byteOffset, total);

    const heads = new Int32Array(1 << HASH_BITS).fill(-1);
    const hash = i => (Math.imul(colors[i], 0x9e3779b1) ^ Math.imul(colors[i + 1], 0x85ebca6b) ^ Math.imul(colors[i + 2], 0xc2b2ae35)) >>> (32 - HASH_BITS);
    const matchLength = (from, at) => {
      const most = Math.min(MAX_MATCH, total - at);
      let length = 0;
      while (length < most && colors[from + length] === colors[at + length]) length++;
      return length;
    };
    const distanceCode = distance => distance === width ? 1 : distance === 1 ? 2 : distance === width + 1 ? 3
      : distance === width - 1 ? 4 : distance + 120;

    // Tokens are [pixel index, 0] or [distance code, match length].
    let tokens = new Uint32Array(65536), used = 0;
    const greens = new Uint32Array(280), reds = new Uint32Array(256), blues = new Uint32Array(256);
    const alphas = new Uint32Array(256), distances = new Uint32Array(40);
    for (let at = 0; at < total;) {
      let best = 0, distance = 0;
      const consider = from => {
        if (from < 0 || from >= at || at - from > MAX_DISTANCE) return;
        const length = matchLength(from, at);
        if (length > best) { best = length; distance = at - from; }
      };
      consider(at - width); consider(at - 1); consider(at - width - 1); consider(at - width + 1);
      if (at + 2 < total) { const key = hash(at); consider(heads[key]); heads[key] = at; }
      if (used + 2 > tokens.length) { const grown = new Uint32Array(tokens.length * 2); grown.set(tokens); tokens = grown; }
      if (best >= MIN_MATCH) {
        const code = distanceCode(distance);
        greens[256 + prefix(best)[0]]++; distances[prefix(code)[0]]++;
        tokens[used++] = code; tokens[used++] = best;
        const end = Math.min(at + best, total - 2);
        for (let i = at + 1; i < end; i += best > 64 ? 8 : 1) heads[hash(i)] = i;
        at += best;
      } else {
        const i = at * 4;
        reds[rgba[i]]++; greens[rgba[i + 1]]++; blues[rgba[i + 2]]++; alphas[rgba[i + 3]]++;
        tokens[used++] = at++; tokens[used++] = 0;
      }
    }

    const bits = bitWriter();
    bits.write(0x2f, 8); bits.write(width - 1, 14); bits.write(height - 1, 14);
    bits.write(1, 1); bits.write(0, 3); // Has alpha, version 0.
    bits.write(1, 1); bits.write(2, 2); // Subtract-green transform.
    bits.write(0, 1); bits.write(0, 1); bits.write(0, 1); // No more transforms, color cache or code groups.
    const [green, red, blue, alpha, far] = [greens, reds, blues, alphas, distances].map(counts => writePrefixCode(bits, counts));
    const put = (code, symbol) => bits.write(code.codes[symbol], code.lengths[symbol]);
    for (let t = 0; t < used; t += 2) {
      if (tokens[t + 1]) {
        const [size, sizeBits, sizeExtra] = prefix(tokens[t + 1]), [step, stepBits, stepExtra] = prefix(tokens[t]);
        put(green, 256 + size); bits.write(sizeExtra, sizeBits);
        put(far, step); bits.write(stepExtra, stepBits);
      } else {
        const i = tokens[t] * 4;
        put(green, rgba[i + 1]); put(red, rgba[i]); put(blue, rgba[i + 2]); put(alpha, rgba[i + 3]);
      }
    }

    const data = bits.finish(), padded = data.length + (data.length & 1);
    const file = new Uint8Array(20 + padded), view = new DataView(file.buffer);
    const label = (text, at) => [...text].forEach((letter, i) => { file[at + i] = letter.charCodeAt(0); });
    label("RIFF", 0); view.setUint32(4, 12 + padded, true);
    label("WEBPVP8L", 8); view.setUint32(16, data.length, true);
    file.set(data, 20);
    return file;
  };
})();

self.onmessage = ({ data }) => {
  try {
    const file = encodeWebP(data);
    self.postMessage({ file }, [file.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

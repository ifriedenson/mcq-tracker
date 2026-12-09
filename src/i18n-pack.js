"use strict";
/*
 * Compressed form of the two language catalogues in the shipped bundle.
 *
 * `src/i18n-en.js` and `src/i18n-es.js` stay readable key -> string tables in
 * the repository. They are the source of truth a person edits and reviews, and
 * `tools/i18n-merge.mjs` writes them. Only `scripts/build.js` replaces each
 * table with a base64 DEFLATE payload inside `main.js`, because the two tables
 * are 1.19 MB of a bundle that Obsidian Sync's Standard plan (5 MB per file)
 * refuses, and the readable text compresses to about a third of that.
 *
 * `unpack()` decodes a payload the first time a language is used: English on the
 * first `t()` call, Spanish only when that language is chosen. It is a plain
 * DEFLATE decoder (RFC 1951) with no dependency, so it runs on desktop and
 * mobile and needs no download. A payload that is not a string is returned
 * unchanged, which is what the readable catalogues in the repository are.
 */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
// The order RFC 1951 stores the code-length code lengths in.
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** A canonical Huffman decoding table: symbol counts per bit length, and symbols in code order. */
function table(lengths) {
  const counts = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) counts[lengths[i]] += 1;
  counts[0] = 0;
  const offsets = new Uint16Array(16);
  for (let len = 1; len < 16; len++) offsets[len] = offsets[len - 1] + counts[len - 1];
  const symbols = new Uint16Array(lengths.length);
  for (let symbol = 0; symbol < lengths.length; symbol++) {
    const len = lengths[symbol];
    if (len) {
      symbols[offsets[len]] = symbol;
      offsets[len] += 1;
    }
  }
  return { counts, symbols };
}

const FIXED_LITERAL = (() => {
  const lengths = new Uint8Array(288);
  for (let i = 0; i < 144; i++) lengths[i] = 8;
  for (let i = 144; i < 256; i++) lengths[i] = 9;
  for (let i = 256; i < 280; i++) lengths[i] = 7;
  for (let i = 280; i < 288; i++) lengths[i] = 8;
  return table(lengths);
})();
const FIXED_DISTANCE = table(new Uint8Array(32).fill(5));

/** Base64 (standard alphabet, padding optional) to bytes. */
function decodeBase64(text) {
  let length = text.length;
  while (length > 0 && text[length - 1] === "=") length -= 1;
  const bytes = new Uint8Array((length * 3) >> 2);
  let written = 0;
  let buffer = 0;
  let held = 0;
  for (let i = 0; i < length; i++) {
    const code = text.charCodeAt(i);
    const value =
      code >= 65 && code <= 90 ? code - 65 :
      code >= 97 && code <= 122 ? code - 71 :
      code >= 48 && code <= 57 ? code + 4 :
      code === 43 ? 62 :
      code === 47 ? 63 : -1;
    if (value < 0) throw new Error("i18n: catalogue payload is not base64");
    buffer = (buffer << 6) | value;
    held += 6;
    if (held >= 8) {
      held -= 8;
      bytes[written] = (buffer >> held) & 255;
      written += 1;
    }
  }
  return written === bytes.length ? bytes : bytes.subarray(0, written);
}

/** Decode one raw DEFLATE stream (RFC 1951) into bytes. */
function inflateRaw(input) {
  let pos = 0;
  let bitBuf = 0;
  let bitCount = 0;
  let out = new Uint8Array(Math.max(1024, input.length * 4));
  let outLen = 0;

  function bits(n) {
    while (bitCount < n) {
      if (pos >= input.length) throw new Error("i18n: compressed catalogue ends early");
      bitBuf |= input[pos] << bitCount;
      pos += 1;
      bitCount += 8;
    }
    const value = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCount -= n;
    return value;
  }

  function grow(extra) {
    if (outLen + extra <= out.length) return;
    let size = out.length * 2;
    while (size < outLen + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(out.subarray(0, outLen));
    out = next;
  }

  function symbol(code) {
    let value = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= 15; len++) {
      value |= bits(1);
      const count = code.counts[len];
      if (value - count < first) return code.symbols[index + (value - first)];
      index += count;
      first += count;
      first <<= 1;
      value <<= 1;
    }
    throw new Error("i18n: bad Huffman code in catalogue");
  }

  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      // Stored block: drop the bits of the current byte, then copy LEN bytes.
      bitBuf = 0;
      bitCount = 0;
      if (pos + 4 > input.length) throw new Error("i18n: stored block ends early");
      const len = input[pos] | (input[pos + 1] << 8);
      const nlen = input[pos + 2] | (input[pos + 3] << 8);
      pos += 4;
      if ((len ^ 0xffff) !== nlen) throw new Error("i18n: stored block length does not match");
      if (pos + len > input.length) throw new Error("i18n: stored block ends early");
      grow(len);
      out.set(input.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
      continue;
    }
    let literal = FIXED_LITERAL;
    let distance = FIXED_DISTANCE;
    if (type === 2) {
      const literalCount = bits(5) + 257;
      const distanceCount = bits(5) + 1;
      const codeLengthCount = bits(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < codeLengthCount; i++) codeLengths[CODE_LENGTH_ORDER[i]] = bits(3);
      const codeLengthTree = table(codeLengths);
      const lengths = new Uint8Array(literalCount + distanceCount);
      let i = 0;
      while (i < lengths.length) {
        const code = symbol(codeLengthTree);
        if (code < 16) {
          lengths[i] = code;
          i += 1;
          continue;
        }
        let repeat;
        let value = 0;
        if (code === 16) {
          if (i === 0) throw new Error("i18n: repeated length has no previous value");
          value = lengths[i - 1];
          repeat = 3 + bits(2);
        } else if (code === 17) {
          repeat = 3 + bits(3);
        } else {
          repeat = 11 + bits(7);
        }
        if (i + repeat > lengths.length) throw new Error("i18n: too many code lengths");
        while (repeat > 0) {
          lengths[i] = value;
          i += 1;
          repeat -= 1;
        }
      }
      literal = table(lengths.subarray(0, literalCount));
      distance = table(lengths.subarray(literalCount));
    } else if (type !== 1) {
      throw new Error("i18n: unknown deflate block type");
    }
    for (;;) {
      const code = symbol(literal);
      if (code < 256) {
        grow(1);
        out[outLen] = code;
        outLen += 1;
        continue;
      }
      if (code === 256) break;
      const lengthIndex = code - 257;
      if (lengthIndex >= 29) throw new Error("i18n: bad length code");
      const length = LEN_BASE[lengthIndex] + bits(LEN_EXTRA[lengthIndex]);
      const distanceCode = symbol(distance);
      if (distanceCode >= 30) throw new Error("i18n: bad distance code");
      const back = DIST_BASE[distanceCode] + bits(DIST_EXTRA[distanceCode]);
      if (back > outLen) throw new Error("i18n: distance points before the catalogue start");
      grow(length);
      let from = outLen - back;
      for (let i = 0; i < length; i++) {
        out[outLen] = out[from];
        outLen += 1;
        from += 1;
      }
    }
  }
  return out.subarray(0, outLen);
}

/**
 * The catalogue table for a packed payload. A readable table (an object) is
 * returned unchanged, so the repository catalogues and the shipped bundle take
 * the same path through src/strings.js.
 */
function unpack(payload) {
  if (typeof payload !== "string") return payload;
  const json = new TextDecoder("utf-8").decode(inflateRaw(decodeBase64(payload)));
  return JSON.parse(json);
}

module.exports = { unpack, inflateRaw, decodeBase64 };

/* Core I Ching logic: pure functions, shared by the UI and the Node test suite. */
(function (global) {
  'use strict';

  // King Wen number for each 6-bit figure (index = figure, bit 0 = bottom line, 1 = yang).
  var KING_WEN = [
    2, 24, 7, 19, 15, 36, 46, 11, 16, 51, 40, 54, 62, 55, 32, 34,
    8, 3, 29, 60, 39, 63, 48, 5, 45, 17, 47, 58, 31, 49, 28, 43,
    23, 27, 4, 41, 52, 22, 18, 26, 35, 21, 64, 38, 56, 30, 50, 14,
    20, 42, 59, 61, 53, 37, 57, 9, 12, 25, 6, 10, 33, 13, 44, 1
  ];

  var POSITIONS = ['at the beginning', 'in the second place', 'in the third place',
    'in the fourth place', 'in the fifth place', 'at the top'];

  // Trigrams keyed by 3 bits, bit 0 = bottom line.
  var TRIGRAMS = {
    7: { key: 'qian', name: "Ch'ien", pinyin: 'Qián', english: 'The Creative', image: 'Heaven', glyph: '\u2630', element: 'Metal', attribute: 'strong, creative, initiating', family: 'father', direction: 'northwest' },
    0: { key: 'kun', name: "K'un", pinyin: 'Kūn', english: 'The Receptive', image: 'Earth', glyph: '\u2637', element: 'Earth', attribute: 'yielding, devoted, sustaining', family: 'mother', direction: 'southwest' },
    1: { key: 'zhen', name: 'Ch\u00ean', pinyin: 'Zh\u00e8n', english: 'The Arousing', image: 'Thunder', glyph: '\u2633', element: 'Wood', attribute: 'arousing, moving, initiating shock', family: 'eldest son', direction: 'east' },
    2: { key: 'kan', name: "K'an", pinyin: 'K\u01cen', english: 'The Abysmal', image: 'Water', glyph: '\u2635', element: 'Water', attribute: 'dangerous, deep, flowing through', family: 'middle son', direction: 'north' },
    4: { key: 'gen', name: 'K\u00ean', pinyin: 'G\u00e8n', english: 'Keeping Still', image: 'Mountain', glyph: '\u2636', element: 'Earth', attribute: 'still, resting, stopping', family: 'youngest son', direction: 'northeast' },
    6: { key: 'xun', name: 'Sun', pinyin: 'X\u00f9n', english: 'The Gentle', image: 'Wind', glyph: '\u2634', element: 'Wood', attribute: 'gentle, penetrating, gradual', family: 'eldest daughter', direction: 'southeast' },
    5: { key: 'li', name: 'Li', pinyin: 'L\u00ed', english: 'The Clinging', image: 'Fire', glyph: '\u2632', element: 'Fire', attribute: 'bright, clinging, clarifying', family: 'middle daughter', direction: 'south' },
    3: { key: 'dui', name: 'Tui', pinyin: 'Du\u00ec', english: 'The Joyous', image: 'Lake', glyph: '\u2631', element: 'Metal', attribute: 'joyful, open, exchanging', family: 'youngest daughter', direction: 'west' }
  };

  function kingWen(figure) { return KING_WEN[figure & 63]; }
  function hexagramChar(kw) { return String.fromCodePoint(0x4DC0 + kw - 1); }
  function lowerTrigram(figure) { return TRIGRAMS[figure & 7]; }
  function upperTrigram(figure) { return TRIGRAMS[(figure >> 3) & 7]; }

  /* Nuclear hexagram: lower nuclear = lines 2,3,4; upper nuclear = lines 3,4,5 (lines counted from the bottom). */
  function nuclear(figure) {
    var l2 = (figure >> 1) & 1, l3 = (figure >> 2) & 1, l4 = (figure >> 3) & 1, l5 = (figure >> 4) & 1;
    return (l2 | (l3 << 1) | (l4 << 2)) | ((l3 | (l4 << 1) | (l5 << 2)) << 3);
  }

  /* ---------- line generation from a uniform byte stream ---------- */
  function ByteStream(bytes) { this.b = bytes; this.i = 0; }
  ByteStream.prototype.next = function () {
    if (this.i >= this.b.length) throw new Error('entropy stream exhausted');
    return this.b[this.i++];
  };
  // Unbiased integer in [0, n) by rejection sampling.
  ByteStream.prototype.uniform = function (n) {
    var limit = 256 - (256 % n);
    for (;;) { var x = this.next(); if (x < limit) return x % n; }
  };

  function coinLine(stream) {
    var coins = [stream.uniform(2), stream.uniform(2), stream.uniform(2)].map(function (b) { return b ? 3 : 2; });
    return { coins: coins, value: coins[0] + coins[1] + coins[2] };
  }
  function yarrowLine(stream) {
    var n = stream.uniform(16);
    return { nibble: n, value: n === 0 ? 6 : n <= 5 ? 7 : n <= 12 ? 8 : 9 };
  }

  /* ---------- Token Method (signature method) ----------
     Per line, two draws from the verifiable seed stream:
       1. Polarity token: 1 bit. 1 = yang, 0 = yin.                       (fair 1/2)
       2. Momentum token: 3 bits -> m in 0..7.
          yang moves when m < 3 (3 of 8); yin moves when m < 1 (1 of 8).
     yin+still = 8, yin+moving = 6, yang+still = 7, yang+moving = 9.
     Over the 16 equally likely (polarity, momentum) pairs:
       6: 1/16, 7: 5/16, 8: 7/16, 9: 3/16  -> exactly the yarrow odds 1:5:7:3. */
  function tokenFromBits(polarityBit, momentum) {
    var yang = polarityBit === 1;
    var threshold = yang ? 3 : 1;
    var moving = momentum < threshold;
    var value = yang ? (moving ? 9 : 7) : (moving ? 6 : 8);
    return {
      polarityBit: polarityBit,
      polarity: yang ? 'yang' : 'yin',
      momentum: momentum,
      momentumBits: momentum.toString(2).padStart(3, '0'),
      threshold: threshold,
      moving: moving,
      value: value
    };
  }
  function tokenFromNibble(n) { n = n & 15; return tokenFromBits(n & 1, (n >> 1) & 7); }
  function tokenLine(stream) {
    var p = stream.uniform(2);
    var m = stream.uniform(8);
    var t = tokenFromBits(p, m);
    t.token = true;
    return t;
  }

  function linesFromBytes(method, bytes) {
    var s = new ByteStream(bytes), lines = [];
    for (var i = 0; i < 6; i++) {
      lines.push(method === 'token' ? tokenLine(s) : method === 'yarrow' ? yarrowLine(s) : coinLine(s));
    }
    return lines;
  }

  /* Onchain derivation: line i (bottom = 0) comes from hex character i of the seed hash,
     exactly as IChingOracle.aml reveal_cast and the Rust Circle core do. */
  function lineFromNibble(method, n) {
    n = n & 15;
    if (method === 'token') { var t = tokenFromNibble(n); t.token = true; t.nibble = n; return t; }
    if (method === 'yarrow') return { nibble: n, value: n === 0 ? 6 : n <= 5 ? 7 : n <= 12 ? 8 : 9 };
    var r = n % 8;
    return { nibble: n, value: r === 0 ? 6 : r <= 3 ? 7 : r <= 6 ? 8 : 9 };
  }
  function linesFromSeedHex(method, seedHex) {
    var lines = [];
    for (var i = 0; i < 6; i++) lines.push(lineFromNibble(method, parseInt(String(seedHex).charAt(i), 16) || 0));
    return lines;
  }

  function analyze(lines) {
    var primary = 0, mask = 0;
    lines = lines.map(function (l, i) {
      var v = typeof l === 'number' ? l : l.value;
      var o = typeof l === 'number' ? { value: v } : Object.assign({}, l);
      o.yang = v === 7 || v === 9;
      o.changing = v === 6 || v === 9;
      o.changedValue = v === 6 ? 7 : v === 9 ? 8 : v;
      if (o.yang) primary |= 1 << i;
      if (o.changing) mask |= 1 << i;
      return o;
    });
    var relating = primary ^ mask;
    var nuc = nuclear(primary);
    return {
      lines: lines, primary: primary, relating: relating, changingMask: mask, nuclear: nuc,
      movingLines: lines.map(function (l, i) { return l.changing ? i : -1; }).filter(function (i) { return i >= 0; }),
      stableLines: lines.map(function (l, i) { return l.changing ? -1 : i; }).filter(function (i) { return i >= 0; }),
      primaryKingWen: kingWen(primary), relatingKingWen: kingWen(relating), nuclearKingWen: kingWen(nuc)
    };
  }

  /* ---------- traditional reading emphasis by number of changing lines (Zhu Xi's rules) ---------- */
  function readingGuidance(r) {
    var n = r.movingLines.length, m = r.movingLines, s = r.stableLines;
    switch (n) {
      case 0: return { rule: 'No changing lines', text: 'Read the Judgement of the primary hexagram; the situation is stable.', primary: ['judgment'], lines: [], relating: [] };
      case 1: return { rule: 'One changing line', text: 'Read the primary Judgement, then chiefly the text of the changing line.', primary: ['judgment'], lines: m.slice(), relating: ['judgment'], secondaryLines: [] };
      case 2: return { rule: 'Two changing lines', text: 'Read both changing lines; the upper of the two carries more weight.', primary: ['judgment'], lines: m.slice(), emphasis: m[1], relating: ['judgment'] };
      case 3: return { rule: 'Three changing lines', text: 'Read the Judgements of both the primary and the relating hexagram; the primary is the main voice.', primary: ['judgment'], lines: m.slice(), relating: ['judgment'] };
      case 4: return { rule: 'Four changing lines', text: 'Read the two unchanging lines in the relating hexagram; the lower of them carries more weight.', primary: ['judgment'], lines: [], relatingLines: s.slice(), emphasisRelating: s[0], relating: ['judgment'] };
      case 5: return { rule: 'Five changing lines', text: 'Read the single unchanging line in the relating hexagram.', primary: ['judgment'], lines: [], relatingLines: s.slice(), relating: ['judgment'] };
      default:
        if (r.primaryKingWen === 1) return { rule: 'All six lines change (The Creative)', text: 'Use the special text "When all the lines are nines", then the relating hexagram.', primary: ['allLines'], lines: [], relating: ['judgment'] };
        if (r.primaryKingWen === 2) return { rule: 'All six lines change (The Receptive)', text: 'Use the special text "When all the lines are sixes", then the relating hexagram.', primary: ['allLines'], lines: [], relating: ['judgment'] };
        return { rule: 'All six lines change', text: 'Read the Judgement of the relating hexagram as the main voice.', primary: [], lines: [], relating: ['judgment'] };
    }
  }

  function lineTitle(value, index) {
    return (value === 7 || value === 9 ? 'Nine ' : 'Six ') + POSITIONS[index];
  }

  /* ---------- Fu Xi / Shao Yong circular arrangement (先天六十四卦圓圖) ----------
     Position p = 0 is at the top (south): Qian, all yang.
     Going clockwise from the top the Fu Xi binary value descends 31, 30, ... 0, reaching
     Kun (all yin) at the bottom; continuing clockwise it ascends 32, 33, ... 62 back to the top.
     The Fu Xi binary value reads the hexagram from the TOP line downward, yang = 1, so it is
     the bit-reversal of our figure (bit 0 = bottom line). Matches Legge, SBE vol. XVI (1882), Plate II. */
  function reverseBits6(f) {
    var o = 0;
    for (var i = 0; i < 6; i++) o |= ((f >> i) & 1) << (5 - i);
    return o;
  }
  function fuxiValueAt(p) {
    p = ((p % 64) + 64) % 64;
    if (p === 0) return 63;
    if (p <= 32) return 32 - p;
    return p - 1;
  }
  function fuxiCircle() {
    var out = [];
    for (var p = 0; p < 64; p++) {
      var v = fuxiValueAt(p);
      var figure = reverseBits6(v);
      out.push({ position: p, fuxiValue: v, figure: figure, kingWen: kingWen(figure), angleDeg: p * 360 / 64 });
    }
    return out;
  }

  /* ---------- hashing helpers (Web Crypto in browsers and Node 19+) ---------- */
  function toHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
  }
  function utf8(s) { return new TextEncoder().encode(s); }
  async function sha256(bytes) { return new Uint8Array(await global.crypto.subtle.digest('SHA-256', bytes)); }
  async function sha256Hex(str) { return toHex(await sha256(utf8(str))); }

  // Expand a 32-byte seed into a long byte stream: block k = SHA-256(seed || k).
  async function expandSeed(seed32, blocks) {
    var out = [];
    for (var k = 0; k < (blocks || 4); k++) {
      var buf = new Uint8Array(36);
      buf.set(seed32, 0);
      buf[35] = k;
      var h = await sha256(buf);
      for (var j = 0; j < h.length; j++) out.push(h[j]);
    }
    return new Uint8Array(out);
  }

  function csprngBytes(n) { var a = new Uint8Array(n); global.crypto.getRandomValues(a); return a; }

  /* Hybrid seed = SHA-256( CSPRNG(32) || ritual entropy || question || timestamp ) */
  async function hybridSeed(ritual, question) {
    var sys = csprngBytes(32);
    var material = toHex(sys) + '|' + (ritual || '') + '|' + (question || '') + '|' + Date.now() + '|' + (global.performance ? global.performance.now() : 0);
    var seed = await sha256(utf8(material));
    return { seed: seed, system: toHex(sys) };
  }

  /* ---------- layered commit-reveal seed (v1) ----------
     Layers, none of which alone controls the result:
       quantum  : bytes from a quantum RNG service (may be absent -> "")
       gesture  : hash of the querent's gesture/stillness (timings, pointer, hold, shake)
       question : SHA-256 fingerprint of the question (never the plaintext)
       salt     : 32 fresh local CSPRNG bytes, kept secret until reveal
       beacon   : drand quicknet signature of a FUTURE round, fixed at commit time
     commitment = SHA-256("iching-commit-v1|" + quantum + "|" + gesture + "|" + questionHash + "|" + salt + "|" + round)
     seed       = SHA-256("iching-seed-v1|"  + commitment + "|" + drandSignature + "|" + round)
     The same strings are recomputed by IChingOracle.aml (reveal_cast) and the Rust Circle core. */
  var SEED_SCHEME = 'iching-layered-v1';
  function commitString(p) {
    return 'iching-commit-v1|' + (p.quantum || '') + '|' + (p.gesture || '') + '|' + (p.questionHash || '') + '|' + (p.salt || '') + '|' + String(p.round);
  }
  function seedString(commitment, drandSignature, round) {
    return 'iching-seed-v1|' + commitment + '|' + (drandSignature || '') + '|' + String(round);
  }
  async function commitHash(p) { return sha256Hex(commitString(p)); }
  async function layeredSeed(commitment, drandSignature, round) { return sha256Hex(seedString(commitment, drandSignature, round)); }
  async function verifyReveal(p, commitment) { return (await commitHash(p)) === String(commitment).toLowerCase(); }
  function hexToBytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }

  /* drand quicknet (bls-unchained-g1-rfc9380): signature on G1, public key on G2.
     message = SHA-256(uint64_be(round)); H = hash_to_G1(message, DST "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_").
     Uses the vendored @noble/curves bls12-381 bundle (app/vendor/noble-bls12-381.min.js). */
  var DRAND_QUICKNET_PK = '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a';
  var DRAND_DST = 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_';
  async function verifyDrandQuicknet(round, signatureHex, publicKeyHex) {
    var nb = global.NobleBls && global.NobleBls.bls;
    if (!nb) return { verified: false, reason: 'verification library not loaded' };
    try {
      var msg = new Uint8Array(8);
      new DataView(msg.buffer).setBigUint64(0, BigInt(round));
      var digest = await sha256(msg);
      var H = nb.shortSignatures.hash(digest, DRAND_DST);
      var ok = nb.shortSignatures.verify(hexToBytes(signatureHex), H, hexToBytes(publicKeyHex || DRAND_QUICKNET_PK));
      return { verified: !!ok, reason: ok ? 'BLS signature valid for this round' : 'BLS signature does not match this round' };
    } catch (e) {
      return { verified: false, reason: 'signature could not be checked: ' + e.message };
    }
  }
  async function drandRandomness(signatureHex) { return toHex(await sha256(hexToBytes(signatureHex))); }

  global.IChingCore = {
    KING_WEN: KING_WEN, POSITIONS: POSITIONS, TRIGRAMS: TRIGRAMS,
    kingWen: kingWen, hexagramChar: hexagramChar, lowerTrigram: lowerTrigram, upperTrigram: upperTrigram,
    nuclear: nuclear, linesFromBytes: linesFromBytes,
    tokenFromBits: tokenFromBits, tokenFromNibble: tokenFromNibble, analyze: analyze, readingGuidance: readingGuidance,
    lineTitle: lineTitle, fuxiCircle: fuxiCircle, fuxiValueAt: fuxiValueAt, reverseBits6: reverseBits6, lineFromNibble: lineFromNibble, linesFromSeedHex: linesFromSeedHex, toHex: toHex, sha256: sha256, sha256Hex: sha256Hex, expandSeed: expandSeed,
    csprngBytes: csprngBytes, hybridSeed: hybridSeed, ByteStream: ByteStream,
    SEED_SCHEME: SEED_SCHEME, commitString: commitString, seedString: seedString, commitHash: commitHash,
    layeredSeed: layeredSeed, verifyReveal: verifyReveal, verifyDrandQuicknet: verifyDrandQuicknet,
    drandRandomness: drandRandomness, hexToBytes: hexToBytes, DRAND_QUICKNET_PK: DRAND_QUICKNET_PK
  };
})(typeof window !== 'undefined' ? window : globalThis);

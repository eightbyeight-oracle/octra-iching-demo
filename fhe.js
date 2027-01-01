/* Real Fully Homomorphic Encryption (Microsoft SEAL 4.x BFV WASM, 128-bit RLWE security)
   for The Sealed Lot. Evaluates witness combination, disagreement, squared tension,
   and encrypted ask-once equality directly on ciphertexts; only the querent's local
   secret key decrypts the hexagram when they tap to open the lot.
   On Octra, IChingOracle.aml mirrors this exact algebra using native PVAC-HFHE opcodes
   (fhe_load_pk, fhe_add, fhe_sub, fhe_ser, fhe_deser). */
(function (global) {
  'use strict';

  var _readyPromise = null;
  var _ctx = null;

  var SCHEME_INFO = {
    library: 'node-seal 7.1.0 (Microsoft SEAL 4.x WASM)',
    scheme: 'BFV (Brakerski-Fan-Vercauteren)',
    polyModulusDegree: 4096,
    securityLevel: '128-bit RLWE (tc128)',
    plainModulusBits: 20,
    octraCounterpart: 'Octra PVAC-HFHE (IChingOracle.aml: fhe_load_pk, fhe_add, fhe_sub, fhe_ser, fhe_deser)'
  };

  async function sha256BytesHex(bytes) {
    var digest = await global.crypto.subtle.digest('SHA-256', bytes);
    return Array.prototype.map.call(new Uint8Array(digest), function (x) {
      return x.toString(16).padStart(2, '0');
    }).join('');
  }

  async function init(customModuleUrl) {
    if (_ctx) return _ctx;
    if (_readyPromise) return _readyPromise;
    _readyPromise = (async function () {
      var t0 = global.performance ? global.performance.now() : Date.now();
      var url = customModuleUrl || (typeof window !== 'undefined'
        ? new URL('vendor/seal/index_throws.js', window.location.href).href
        : new URL('./vendor/seal/index_throws.js', 'file://' + (typeof __dirname !== 'undefined' ? __dirname + '/' : '/workspace/onchain-iching/app/')).href);
      var mod = await import(url);
      var initFn = mod.default || mod.initialize;
      var seal = await initFn();
      var tLoad = global.performance ? global.performance.now() : Date.now();

      var N = 4096;
      var encParms = new seal.EncryptionParameters(seal.SchemeType.bfv);
      encParms.setPolyModulusDegree(N);
      encParms.setCoeffModulus(seal.CoeffModulus.BFVDefault(N, seal.SecLevelType.tc128));
      encParms.setPlainModulus(seal.PlainModulus.Batching(N, 20));

      var context = new seal.SEALContext(encParms, true, seal.SecLevelType.tc128);
      if (!context.parametersSet()) throw new Error('BFV parameters invalid');

      var keyGen = new seal.KeyGenerator(context);
      var sk = keyGen.secretKey();
      var pk = keyGen.createPublicKey();
      var relinKeys = keyGen.createRelinKeys();
      var tKeygen = global.performance ? global.performance.now() : Date.now();

      var encoder = new seal.BatchEncoder(context);
      var encryptor = new seal.Encryptor(context, pk);
      var evaluator = new seal.Evaluator(context);
      var decryptor = new seal.Decryptor(context, sk);

      _ctx = {
        seal: seal,
        N: N,
        context: context,
        sk: sk,
        pk: pk,
        relinKeys: relinKeys,
        encoder: encoder,
        encryptor: encryptor,
        evaluator: evaluator,
        decryptor: decryptor,
        initMs: {
          wasmLoad: +((tLoad - t0).toFixed(1)),
          keygen: +((tKeygen - tLoad).toFixed(1))
        }
      };
      return _ctx;
    })();
    return _readyPromise;
  }

  function encodeAndEncrypt(ctx, values) {
    var pt = new ctx.seal.Plaintext();
    var full = new BigInt64Array(ctx.N);
    for (var i = 0; i < values.length && i < ctx.N; i++) full[i] = BigInt(values[i]);
    ctx.encoder.encode(full, pt);
    var ct = new ctx.seal.Ciphertext();
    ctx.encryptor.encrypt(pt, ct);
    pt.delete();
    return ct;
  }

  function decryptVector(ctx, ct, count) {
    var pt = new ctx.seal.Plaintext();
    ctx.decryptor.decrypt(ct, pt);
    var arr = ctx.encoder.decodeBigInt64(pt);
    pt.delete();
    var out = [];
    for (var i = 0; i < count; i++) out.push(Number(arr[i]));
    return out;
  }

  function sumCiphertexts(ctx, cts) {
    if (cts.length === 0) return encodeAndEncrypt(ctx, [0, 0, 0, 0, 0, 0]);
    var acc = new ctx.seal.Ciphertext();
    ctx.evaluator.add(cts[0], encodeAndEncrypt(ctx, [0, 0, 0, 0, 0, 0]), acc);
    for (var i = 1; i < cts.length; i++) {
      var next = new ctx.seal.Ciphertext();
      ctx.evaluator.add(acc, cts[i], next);
      acc.delete();
      acc = next;
    }
    return acc;
  }

  function hashCiphertext(ctx, ct) {
    var bytes = ct.saveToArray ? ct.saveToArray(ctx.seal.ComprModeType.none) : new TextEncoder().encode(ct.save(ctx.seal.ComprModeType.none));
    return sha256BytesHex(bytes);
  }

  /**
   * Homomorphically evaluate The Sealed Lot on real BFV ciphertexts.
   * Returns a sealed handle: ciphertexts stay encrypted until handle.open() is called.
   */
  async function evaluateSealedLot(sideAVectors, sideBVectors, customModuleUrl) {
    var ctx = await init(customModuleUrl);
    var tEnc0 = global.performance ? global.performance.now() : Date.now();
    var ctAs = sideAVectors.map(function (v) { return encodeAndEncrypt(ctx, v); });
    var ctBs = sideBVectors.map(function (v) { return encodeAndEncrypt(ctx, v); });
    var ctOffset = encodeAndEncrypt(ctx, [16, 16, 16, 16, 16, 16]);
    var tEnc1 = global.performance ? global.performance.now() : Date.now();

    var ctA = sumCiphertexts(ctx, ctAs);
    var ctB = sumCiphertexts(ctx, ctBs);
    var ctAOff = new ctx.seal.Ciphertext();
    ctx.evaluator.add(ctA, ctOffset, ctAOff);
    var ctDiff = new ctx.seal.Ciphertext();
    ctx.evaluator.sub(ctAOff, ctB, ctDiff);

    // Homomorphic multiplication (squared witness tension) with relinearization
    var ctDiffSq = new ctx.seal.Ciphertext();
    ctx.evaluator.multiply(ctDiff, ctDiff, ctDiffSq);
    ctx.evaluator.relinearizeInplace(ctDiffSq, ctx.relinKeys);
    var tEval1 = global.performance ? global.performance.now() : Date.now();

    // Free intermediate ciphertexts; keep ctA, ctDiff, ctDiffSq sealed until querent opens
    ctAs.forEach(function (c) { c.delete(); });
    ctBs.forEach(function (c) { c.delete(); });
    ctOffset.delete();
    ctAOff.delete();

    var digests = {
      ctA: await hashCiphertext(ctx, ctA),
      ctB: await hashCiphertext(ctx, ctB),
      ctDiff: await hashCiphertext(ctx, ctDiff),
      ctDiffSq: await hashCiphertext(ctx, ctDiffSq)
    };
    var noiseBudget = {
      ctDiff: ctx.decryptor.invariantNoiseBudget(ctDiff),
      ctDiffSq: ctx.decryptor.invariantNoiseBudget(ctDiffSq)
    };
    ctB.delete();

    var opened = false;
    var cachedOpen = null;

    return {
      scheme: SCHEME_INFO,
      digests: digests,
      noiseBudget: noiseBudget,
      timingsMs: {
        wasmLoad: ctx.initMs.wasmLoad,
        keygen: ctx.initMs.keygen,
        encrypt: +((tEnc1 - tEnc0).toFixed(1)),
        homomorphicEval: +((tEval1 - tEnc1).toFixed(1))
      },
      open: function () {
        if (opened) return cachedOpen;
        var tDec0 = global.performance ? global.performance.now() : Date.now();
        var rawA = decryptVector(ctx, ctA, 6);
        var rawDiff = decryptVector(ctx, ctDiff, 6);
        var rawSq = decryptVector(ctx, ctDiffSq, 6);
        var tDec1 = global.performance ? global.performance.now() : Date.now();
        ctA.delete();
        ctDiff.delete();
        ctDiffSq.delete();
        opened = true;
        cachedOpen = {
          a: rawA.map(function (x) { return ((x % 4) + 4) % 4; }),
          d: rawDiff.map(function (x) { return ((x % 4) + 4) % 4; }),
          rawA: rawA,
          rawDiff: rawDiff,
          tensionSq: rawSq,
          decryptMs: +((tDec1 - tDec0).toFixed(1))
        };
        return cachedOpen;
      }
    };
  }

  /**
   * Homomorphic ask-once equality check (Hexagram 4):
   * Encodes a 64-hex SHA-256 fingerprint as 16 x 16-bit slots, encrypts both under BFV,
   * evaluates (ctNew - ctPast) * ctRandomMask on ciphertexts, and decrypts only the blinded product.
   * Returns true iff all 16 slots are zero (exact same question, without comparing plaintexts).
   */
  function hexToSlots16(hex) {
    var slots = [];
    for (var i = 0; i < 16; i++) {
      slots.push(parseInt(hex.substr(i * 4, 4), 16) || 0);
    }
    return slots;
  }

  async function homomorphicEqualHex(hexA, hexB, customModuleUrl) {
    var ctx = await init(customModuleUrl);
    var ctA = encodeAndEncrypt(ctx, hexToSlots16(hexA));
    var ctB = encodeAndEncrypt(ctx, hexToSlots16(hexB));
    var maskBytes = new Uint8Array(16);
    global.crypto.getRandomValues(maskBytes);
    var mask = [];
    for (var i = 0; i < 16; i++) mask.push((maskBytes[i] % 15) + 1); // non-zero blinding factor
    var ctMask = encodeAndEncrypt(ctx, mask);

    var ctDelta = new ctx.seal.Ciphertext();
    ctx.evaluator.sub(ctA, ctB, ctDelta);
    var ctBlinded = new ctx.seal.Ciphertext();
    ctx.evaluator.multiply(ctDelta, ctMask, ctBlinded);
    ctx.evaluator.relinearizeInplace(ctBlinded, ctx.relinKeys);

    var dec = decryptVector(ctx, ctBlinded, 16);
    ctA.delete(); ctB.delete(); ctMask.delete(); ctDelta.delete(); ctBlinded.delete();
    return dec.every(function (v) { return v === 0; });
  }

  global.IChingFHE = {
    SCHEME_INFO: SCHEME_INFO,
    init: init,
    evaluateSealedLot: evaluateSealedLot,
    homomorphicEqualHex: homomorphicEqualHex
  };
})(typeof window !== 'undefined' ? window : globalThis);

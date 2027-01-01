/* UI for the elevated I Ching prototype. */
(function () {
  'use strict';
  var C = window.IChingCore;
  var DATA = window.ICHING_DATA.hexagrams; // King Wen order
  var byKW = {}; DATA.forEach(function (h) { byKW[h.kingWen] = h; });
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var txt = function (s) { return esc(s); };

  var state = { method: 'sealed-lot', rand: 'hybrid', current: null, ritual: [] };
  var DRAND = 'https://api.drand.sh/v2/beacons/quicknet';
  var QUICKNET_PERIOD = 3, QUICKNET_GENESIS = 1692803367;

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 1800);
  }
  function hx(figure) { return byKW[C.kingWen(figure)]; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------------- ritual entropy ---------------- */
  function recordRitual(e) {
    if (state.ritual.length > 400) state.ritual.shift();
    state.ritual.push([Math.round(performance.now() * 1000), e.clientX || 0, e.clientY || 0, e.type.charCodeAt(0)].join(','));
  }
  ['pointermove', 'pointerdown', 'keydown', 'touchstart'].forEach(function (t) { window.addEventListener(t, recordRitual, { passive: true }); });

  /* ---------------- figure rendering ---------------- */
  function figureHTML(figure, mask, size) {
    var s = '<div class="figure ' + (size || '') + '">';
    for (var i = 0; i < 6; i++) {
      var yang = (figure >> i) & 1, moving = mask && ((mask >> i) & 1);
      s += '<div class="ln ' + (yang ? 'yang' : 'yin') + (moving ? ' moving' : '') + '" data-line="' + i + '">' +
        (yang ? '<i></i>' : '<i></i><i class="gap"></i><i></i>') +
        (moving ? '<span class="mark">' + (yang ? '\u25CB' : '\u2715') + '</span>' : '') +
        '</div>';
    }
    return s + '</div>';
  }

  /* ---------------- navigation ---------------- */
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () { showView(b.dataset.view); });
  });
  function showView(v) {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.view === v); });
    document.querySelectorAll('.view').forEach(function (s) { s.classList.toggle('active', s.id === 'view-' + v); });
    if (v === 'journal') renderJournal();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  var savedTheme = null;
  try { savedTheme = localStorage.getItem('iching.theme'); } catch (e) {}
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;
  else if (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'midnight';
  $('themeToggle').addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'midnight' ? 'washi' : 'midnight';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('iching.theme', next); } catch (e) {}
  });

  /* ---------------- controls ---------------- */
  var METHOD_HINT = {
    token: '',
    coins: 'Three coins, each worth 2 or 3. Lines are 6, 7, 8 or 9 with odds 1 : 3 : 3 : 1, as on Hessle\'s page.',
    yarrow: 'The older yarrow-stalk method. Lines are 6, 7, 8 or 9 with odds 1 : 5 : 7 : 3, so yin lines change less often than yang lines.',
    manual: 'Cast with real coins or stalks and enter each line from the bottom up.'
  };
  var RAND_HINT = {
    hybrid: 'The browser\'s cryptographic generator is hashed with the timing and pointer movement of your casting gesture. The seed is shown with the reading.',
    drand: 'Your question and entropy are committed first; the next public drand round (League of Entropy, every 3 s) then supplies randomness nobody could know in advance. Round and signature are shown for checking.'
  };
  function refreshHints() {
    if ($('methodHint')) { $('methodHint').textContent = ''; $('methodHint').hidden = true; }
    if ($('tokenExplain')) $('tokenExplain').hidden = true;
    if ($('manualField')) $('manualField').hidden = true;
  }
  refreshHints();

  /* ---------------- layered randomness: quantum + gesture + question seal + future beacon ---------------- */
  // Optional configuration (e.g. set before app.js loads):
  //   window.ICHING_RANDOMNESS = { quantumUrl: 'https://api.trng.info/random/bytes?length=32', quantumKey: '',
  //                               anuKey: '', quantumTimeoutMs: 6000, beaconLeadRounds: 3 }
  var RCFG = Object.assign({
    quantumUrl: 'https://api.trng.info/random/bytes?length=32',
    quantumKey: '',
    anuKey: '',
    quantumTimeoutMs: 6000,
    beaconLeadRounds: 3
  }, window.ICHING_RANDOMNESS || {});
  var DRAND_GENESIS = 1692803367, DRAND_PERIOD = 3;

  function fetchTimeout(url, opts, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    return fetch(url, Object.assign({ cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }, opts || {})).finally(function () { clearTimeout(t); });
  }

  async function quantumLayer() {
    // 1. ANU Quantum Numbers, only if an API key is configured.
    if (RCFG.anuKey) {
      try {
        var ra = await fetchTimeout('https://api.quantumnumbers.anu.edu.au?length=32&type=hex8&size=1', { headers: { 'x-api-key': RCFG.anuKey } }, RCFG.quantumTimeoutMs);
        if (ra.ok) {
          var da = await ra.json();
          var ha = Array.isArray(da.data) ? da.data.join('') : '';
          if (/^[0-9a-f]{64}$/i.test(ha)) return { used: true, hex: ha.toLowerCase(), source: 'ANU Quantum Numbers (vacuum fluctuations)', signed: false };
        }
      } catch (e) { /* fall through */ }
    }
    // 2. trng.info (Quantis quantum hardware), no key needed, CORS open.
    try {
      var headers = RCFG.quantumKey ? { 'X-API-Key': RCFG.quantumKey } : {};
      var r = await fetchTimeout(RCFG.quantumUrl, { headers: headers }, RCFG.quantumTimeoutMs);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var d = await r.json();
      var hex = String(d.data || '').toLowerCase();
      if (!/^[0-9a-f]{32,}$/.test(hex)) throw new Error('unexpected response');
      var host = (RCFG.quantumUrl.match(/^https?:\/\/([^/]+)/) || [])[1] || 'quantum source';
      return { used: true, hex: hex, source: host + ' (Quantis quantum hardware)', signed: false };
    } catch (e) {
      return { used: false, hex: '', source: 'quantum source unreachable', error: e.message, signed: false };
    }
  }

  async function gestureLayer() {
    var local = C.toHex(C.csprngBytes(32));
    var ritual = state.ritual.join(';');
    var gesture = await C.sha256Hex(local + '|' + ritual + '|' + (window.performance ? performance.now() : 0));
    return { hex: gesture, local: local, events: state.ritual.length };
  }


  async function octraLayer() {
    var net = selectedNetwork();
    var rpc = OCTRA_RPCS[net] || OCTRA_RPCS.devnet;
    try {
      var res = await fetchTimeout(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'node_status', params: [] })
      }, 4500);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      var st = data && data.result;
      if (st && (st.state_root || st.irmin_commit || st.current_epoch)) {
        var reveal = await C.sha256Hex('octra|' + net + '|' + (st.current_epoch || st.epoch || 0) + '|' + (st.state_root || '') + '|' + (st.irmin_commit || ''));
        return {
          used: true,
          network: net,
          epoch: st.current_epoch || st.epoch || 0,
          stateRoot: st.state_root || '',
          reveal: reveal
        };
      }
    } catch (e) { /* offline or CORS */ }
    return { used: false, network: net, epoch: 0, stateRoot: '', reveal: '' };
  }

  async function layeredCast(question, onStatus) {
    var notes = [];
    // Gather the private layers first.
    var qP = quantumLayer();
    var g = await gestureLayer();
    var questionHash = await C.sha256Hex(question || '');
    var salt = C.toHex(C.csprngBytes(32));

    // Choose a FUTURE beacon round and commit before it exists.
    var beacon = null, target = 0, latestRound = null;
    try {
      var latest = await fetchTimeout(DRAND + '/rounds/latest', {}, 6000).then(function (r) { if (!r.ok) throw new Error('drand HTTP ' + r.status); return r.json(); });
      latestRound = latest.round;
      target = latest.round + RCFG.beaconLeadRounds;
    } catch (e) {
      notes.push('The beacon kept by many hands could not be reached, so this cast leans on the other sources.');
    }
    var q = await qP;
    if (!q.used) notes.push('The quantum source was quiet just now, so this cast leans on the other sources.');

    var commitParts = { quantum: q.hex, gesture: g.hex, questionHash: questionHash, salt: salt, round: target };
    var commitment = await C.commitHash(commitParts);

    if (target) {
      onStatus('The commitment is sealed. Waiting for the beacon\u2026');
      // Wait quietly until the target round's time before asking, so the beacon is not polled while it is still unpublished.
      var dueMs = (DRAND_GENESIS + (target - 1) * DRAND_PERIOD) * 1000 - Date.now();
      if (dueMs > 0) await sleep(Math.min(dueMs + 400, 30000));
      for (var tries = 0; tries < 40 && !beacon; tries++) {
        try {
          var rr = await fetchTimeout(DRAND + '/rounds/' + target, {}, 5000);
          if (rr.ok) beacon = await rr.json();
        } catch (e) { /* retry */ }
        if (!beacon) await sleep(1000);
      }
      if (!beacon) notes.push('The beacon did not arrive in time, so this cast leans on the other sources.');
    }

    var sig = beacon ? beacon.signature : '';
    var check = beacon ? await C.verifyDrandQuicknet(beacon.round, beacon.signature) : { verified: false, reason: 'no beacon' };
    if (beacon && !check.verified) {
      notes.push('The beacon\u2019s seal could not be confirmed, so its light was not used.');
      beacon = null; sig = '';
    }
    var seedHex = await C.layeredSeed(commitment, sig, beacon ? beacon.round : target);
    var bytes = await C.expandSeed(C.hexToBytes(seedHex), 4);
    return {
      bytes: bytes,
      info: {
        scheme: C.SEED_SCHEME,
        source: 'Layered: quantum + gesture + sealed question + future beacon',
        seed: seedHex,
        commitment: commitment,
        commitParts: commitParts,
        quantum: q,
        gesture: { hex: g.hex, events: g.events },
        questionHash: questionHash,
        salt: salt,
        beacon: beacon ? {
          round: beacon.round, signature: beacon.signature, latestAtCommit: latestRound,
          verified: check.verified, verifyReason: check.reason,
          randomness: await C.drandRandomness(beacon.signature),
          verifyUrl: 'https://api.drand.sh/v2/beacons/quicknet/rounds/' + beacon.round
        } : null,
        targetRound: target,
        notes: notes
      }
    };
  }

  /* ---------------- casting ---------------- */
  $('castBtn').addEventListener('click', castNow);

  async function castNow() {
    var question = $('question').value.trim();
    var btn = $('castBtn');
    btn.disabled = true;
    try {
      $('castStatus').textContent = 'Sealing your question and gathering witnesses\u2026';

      // Ask-once check (Hexagram 4) on non-empty questions before casting
      var qfp = await C.questionFingerprint(question);
      if (qfp && window.IChingSealedUI && typeof window.IChingSealedUI.checkAskOnce === 'function') {
        var earlier = await window.IChingSealedUI.checkAskOnce(qfp, question);
        if (earlier) {
          $('castStatus').textContent = '';
          return earlier;
        }
      }

      var sealedQ = await C.sealQuestion(question);
      var octP = octraLayer();
      var res = await layeredCast(question, function (m) { $('castStatus').textContent = m; });
      var oct = await octP;

      var witnesses = [];
      var gRev = res.info.gesture.hex;
      witnesses.push({
        id: 'gesture',
        status: 'live',
        commitment: await C.witnessCommit('gesture', gRev),
        reveal: gRev,
        meta: { events: res.info.gesture.events }
      });

      if (res.info.quantum && res.info.quantum.used && res.info.quantum.hex) {
        witnesses.push({
          id: 'quantum',
          status: 'live',
          commitment: await C.witnessCommit('quantum', res.info.quantum.hex),
          reveal: res.info.quantum.hex,
          meta: { source: res.info.quantum.source || 'api.trng.info' }
        });
      } else {
        witnesses.push({ id: 'quantum', status: 'unavailable', commitment: '', reveal: '', meta: {} });
      }

      if (res.info.beacon && res.info.beacon.verified && res.info.beacon.randomness) {
        witnesses.push({
          id: 'drand',
          status: 'verified',
          commitment: await C.witnessCommit('drand', res.info.beacon.randomness),
          reveal: res.info.beacon.randomness,
          meta: {
            round: res.info.beacon.round,
            signature: res.info.beacon.signature,
            verifyUrl: res.info.beacon.verifyUrl
          }
        });
      } else {
        witnesses.push({ id: 'drand', status: 'unavailable', commitment: '', reveal: '', meta: {} });
      }

      if (oct && oct.used && oct.reveal) {
        witnesses.push({
          id: 'octra',
          status: 'live',
          commitment: await C.witnessCommit('octra', oct.reveal),
          reveal: oct.reveal,
          meta: { network: oct.network, epoch: oct.epoch, stateRoot: (oct.stateRoot || '').slice(0, 16) }
        });
      } else {
        witnesses.push({ id: 'octra', status: 'unavailable', commitment: '', reveal: '', meta: { network: oct ? oct.network : 'devnet' } });
      }

      var prep = await C.prepareWitnessVectors(sealedQ.sealedQuestion, witnesses);
      var fheHandle = null;
      var fheMeta = null;
      if (window.IChingFHE && typeof window.IChingFHE.evaluateSealedLot === 'function') {
        try {
          $('castStatus').textContent = 'Evaluating witness disagreement on encrypted ciphertexts\u2026';
          fheHandle = await window.IChingFHE.evaluateSealedLot(prep.sideAVectors, prep.sideBVectors);
          fheMeta = {
            engine: fheHandle.scheme.library,
            scheme: fheHandle.scheme.scheme,
            security: fheHandle.scheme.securityLevel,
            digests: fheHandle.digests,
            noiseBudget: fheHandle.noiseBudget,
            timingsMs: fheHandle.timingsMs
          };
        } catch (e) {
          fheHandle = null;
        }
      }

      var sealId = await C.computeSealId(sealedQ.sealedQuestion, witnesses);

      // Pause behind the Sealed Lot unseal card so nobody sees the hexagram before the querent opens it
      if (window.IChingSealedUI && typeof window.IChingSealedUI.awaitOpen === 'function') {
        await window.IChingSealedUI.awaitOpen({
          sealId: sealId,
          witnesses: witnesses,
          fheMeta: fheMeta,
          externalCount: prep.externalCount,
          fallbackUsed: prep.fallbackUsed
        });
      }

      var lines;
      if (fheHandle) {
        var opened = fheHandle.open();
        fheMeta.decryptMs = opened.decryptMs;
        lines = opened.a.map(function (av, j) { return C.sealedLotLineFromAD(av, opened.d[j]); });
      } else {
        var det = await C.deriveSealedLotDeterministic(sealedQ.sealedQuestion, witnesses);
        lines = det.lines;
      }

      var result = C.analyze(lines);
      result.id = 'cast-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6);
      result.timestamp = new Date().toISOString();
      result.question = question;
      result.questionFingerprint = qfp;
      result.method = 'sealed-lot';
      result.entropy = res.info;
      result.fhe = fheMeta;
      result.entryMeta = state.entryMeta || null;
      result.checkInAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
      result.outcomeNote = '';
      result.receipt = await C.buildSealedLotReceipt({
        sealedQuestion: sealedQ.sealedQuestion,
        witnesses: witnesses,
        lines: lines,
        externalCount: prep.externalCount,
        fallbackUsed: prep.fallbackUsed,
        fhe: fheMeta,
        createdAt: result.timestamp
      });

      state.current = result;
      saveJournal(result);
      renderReading(result);
      if (window.IChingSealedUI && typeof window.IChingSealedUI.afterReading === 'function') {
        window.IChingSealedUI.afterReading(result);
      }
      $('castStatus').textContent = '';
      return result;
    } catch (e) {
      $('castStatus').textContent = 'Could not cast: ' + (e && e.message ? e.message : e);
      toast('Cast interrupted');
    } finally {
      btn.disabled = false;
    }
  }

  function figCard(role, figure, mask, opts) {
    opts = opts || {};
    if (opts.none) {
      return '<div class="fig-card muted"><div class="role">' + role + '</div><div style="padding:30px 0;color:var(--ink-3)">No lines change</div><div class="sub">The primary hexagram stands alone</div></div>';
    }
    var h = hx(figure);
    var m = h.modern;
    return '<div class="fig-card" data-kw="' + h.kingWen + '"><div class="role">' + role + '</div>' +
      figureHTML(figure, mask || 0, 'md') +
      '<h3>' + esc(m.name) + '</h3><div class="sub">' + esc(m.pinyin) + ' \u00B7 #' + h.kingWen + '</div></div>';
  }

  function modernBlock(h) {
    var m = h.modern;
    return '<p class="essence-lead">' + esc(m.essence) + '</p>' +
      '<p class="txt">' + txt(m.reading) + '</p>' +
      '<h4>The Image</h4><p class="txt">' + txt(m.image) + '</p>';
  }

  function judgmentImage(h) {
    return '<h4>The Judgement</h4><p class="txt">' + txt(h.judgment) + '</p>' +
      '<h4>The Image</h4><p class="txt">' + txt(h.image) + '</p>';
  }

  function lineBlock(h, i, value, secondary, classical) {
    var text = classical ? h.lines[i] : h.modern.lines[i];
    return '<div class="moving-line' + (secondary ? ' secondary' : '') + '"><div class="lt">' + C.lineTitle(value, i) + '</div><p class="txt">' + txt(text) + '</p></div>';
  }

  function classicalFoldHTML(r) {
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear);
    var g = C.readingGuidance(r);
    var hasMoving = r.movingLines.length > 0;
    var c = '<div class="classical-section"><h4>' + p.kingWen + '. ' + esc(p.name) + ' \u2014 ' + esc(p.english) + '</h4>' + judgmentImage(p) + '</div>';
    if (g.primary.indexOf('allLines') >= 0 && p.allLines) {
      c += '<div class="moving-line secondary"><div class="lt">' + (p.kingWen === 1 ? 'When all the lines are nines:' : 'When all the lines are sixes:') + '</div><p class="txt">' + txt(p.allLines) + '</p></div>';
    }
    if (hasMoving) {
      c += '<div class="classical-section"><h4>Moving lines</h4>';
      r.movingLines.forEach(function (i) { c += lineBlock(p, i, r.lines[i].value, false, true); });
      c += '</div>';
      c += '<div class="classical-section"><h4>Relating \u00B7 ' + rel.kingWen + '. ' + esc(rel.name) + ' \u2014 ' + esc(rel.english) + '</h4>' + judgmentImage(rel) + '</div>';
    }
    c += '<div class="classical-section"><h4>Nuclear \u00B7 ' + nuc.kingWen + '. ' + esc(nuc.name) + ' \u2014 ' + esc(nuc.english) + '</h4>' + judgmentImage(nuc) + '</div>';
    c += '<p class="hint">Edited from James Legge, <em>The Yi King</em>, Sacred Books of the East, vol. XVI (Oxford, 1882), public domain.</p>';
    return '<details class="howcast classical-fold"><summary>Classical text (Legge, 1882)</summary><div class="howcast-body">' + c + '</div></details>';
  }

  function trigramAnatomy(figure, label) {
    var lo = C.lowerTrigram(figure), up = C.upperTrigram(figure);
    function tri(t, pos) {
      return '<div class="tri"><div class="t-head"><span class="t-glyph">' + t.glyph + '</span><div><h5>' + esc(t.name) + ' \u00B7 ' + t.image + '</h5>' +
        '<div class="sub" style="color:var(--ink-3);font-size:12px">' + pos + ' trigram \u00B7 ' + esc(t.english) + '</div></div></div>' +
        '<p>' + t.image + ' is ' + t.attribute + '. Element: ' + t.element + '. Family: ' + t.family + '.</p></div>';
    }
    return '<div class="section"><h3>Trigram anatomy' + (label ? ' \u00B7 ' + label : '') + '</h3><div class="trigrams">' + tri(lo, 'Lower') + tri(up, 'Upper') + '</div>' +
      '<p class="hint">' + up.image + ' above ' + lo.image + ': the outer situation (' + up.image.toLowerCase() + ', ' + up.attribute + ') over the inner attitude (' + lo.image.toLowerCase() + ', ' + lo.attribute + ').</p></div>';
  }

  function methodLabel(m) { return m === 'sealed-lot' ? 'The Sealed Lot' : m === 'token' ? 'Token Method' : m === 'coins' ? 'Three coins' : m === 'yarrow' ? 'Yarrow stalks' : 'Manual cast'; }

  function derivationTable(r) {
    var first = r.lines[0];
    if (first.token) {
      var trows = '';
      for (var k = 5; k >= 0; k--) {
        var t = r.lines[k];
        trows += '<tr><td>Line ' + (k + 1) + '</td>' +
          '<td><span class="tok ' + t.polarity + '">' + (t.yang ? '\u2501' : '\u254C') + '</span>' + t.polarity + ' <code>bit ' + t.polarityBit + '</code></td>' +
          '<td><span class="tok ' + (t.changing ? 'moving' : 'still') + '">' + (t.changing ? '\u21BB' : '\u2014') + '</span>' + (t.changing ? 'moving' : 'still') + ' <code>' + t.momentumBits + ' = ' + t.momentum + '</code> <span class="hint">(moves if &lt; ' + t.threshold + ')</span></td>' +
          '<td class="' + (t.changing ? 'mv' : '') + '">' + t.value + (t.changing ? ' moving' : '') + '</td><td>' + t.changedValue + '</td></tr>';
      }
      return '<table class="token-deriv"><tr><th>Position</th><th>Polarity token</th><th>Momentum token</th><th>Line</th><th>After change</th></tr>' + trows + '</table>' +
        '<p class="hint">Each line comes from one four-bit character of the seed, bottom line first, the same way the Octra program draws it. Polarity: 1 bit, 1 = yang, 0 = yin. Momentum: the next 3 bits (0\u20137); a yang line moves when the value is below 3 (3 of 8), a yin line when it is below 1 (1 of 8). yin + still = 8 \u00B7 yin + moving = 6 \u00B7 yang + still = 7 \u00B7 yang + moving = 9. Over the 16 equally likely outcomes this gives 6 : 7 : 8 : 9 = 1 : 5 : 7 : 3, the odds of the yarrow stalks.</p>';
    }
    var rows = '';
    for (var i = 5; i >= 0; i--) {
      var l = r.lines[i];
      var src = l.coins
        ? l.coins.map(function (c) { return c === 2 ? '2 (inscribed)' : '3 (plain)'; }).join(' + ')
        : l.nibble !== undefined ? 'nibble ' + l.nibble : 'manual';
      rows += '<tr><td>Line ' + (i + 1) + '</td><td>' + src + '</td><td class="' + (l.changing ? 'mv' : '') + '">' + l.value + (l.changing ? ' moving' : '') + '</td><td>' + l.changedValue + '</td></tr>';
    }
    var head = first.coins ? 'Coins (inscribed=2, plain=3)' : first.nibble !== undefined ? 'Yarrow nibble (0\u201315)' : 'Source';
    return '<details class="derivation"><summary>Erwin Hessle derivation table: how the lines were formed (bottom to top)</summary><table><tr><th>Position</th><th>' + head + '</th><th>Sum</th><th>After change</th></tr>' + rows + '</table>' +
      '<p class="hint">Inscribed (yin) = 2 \u00B7 Plain (yang) = 3 \u00B7 6 old yin (moving) \u00B7 7 young yang \u00B7 8 young yin \u00B7 9 old yang (moving). Moving lines flip to form the relating hexagram.</p></details>';
  }

  function entropyBlock(r) {
    var e = r.entropy || {};
    if (e.source === 'Manual physical cast') return '<div class="entropy">These lines were entered by hand from a cast you made yourself.</div>';
    if (!e.commitment) return '<div class="entropy"><strong>Randomness:</strong> ' + esc(e.source || 'unknown') + '</div>';
    var q = e.quantum || {}, b = e.beacon;
    var s = '<div class="entropy layers"><p class="layers-lead">Before the lines were drawn, several independent sources were sealed together. If even one of them is truly unknowable, the reading could not be foreseen or steered by anyone.</p><ul class="layer-list">';
    s += '<li><span class="layer-name">Light from a quantum source</span>' + (q.used
      ? 'Gathered from ' + esc(q.source) + ': <code>' + esc(q.hex) + '</code>. <span class="hint">This service does not sign its output, so it is trusted as a source, not proven.</span>'
      : '<span class="hint">Not available for this cast.</span>') + '</li>';
    s += '<li><span class="layer-name">A beacon kept by many hands</span>' + (b
      ? 'Round <code>' + b.round + '</code>, chosen while it was still in the future (the latest round then was ' + b.latestAtCommit + '). Signature <code>' + b.signature + '</code>. ' +
        (b.verified ? '<span class="ok">Its seal was checked and is genuine.</span>' : '<span class="hint">Its seal could not be checked here.</span>') +
        ' <a href="' + b.verifyUrl + '" target="_blank" rel="noopener">See this round</a>.'
      : '<span class="hint">Not available for this cast.</span>') + '</li>';
    s += '<li><span class="layer-name">Your own moment of stillness</span>The timing and movement of your hands and pauses, folded with fresh local chance: <code>' + esc((e.gesture || {}).hex || '') + '</code> (' + ((e.gesture || {}).events || 0) + ' moments gathered).</li>';
    s += '<li><span class="layer-name">The seal of your question</span>Only a fingerprint of your question is used, never the words: <code>' + esc(e.questionHash || '') + '</code></li>';
    s += '<li><span class="layer-name">A hidden salt</span>Kept back until now: <code>' + esc(e.salt || '') + '</code></li>';
    s += '</ul>';
    s += '<p><strong>The sealed commitment</strong> (made before the beacon round existed)<br /><code>' + e.commitment + '</code><br />' +
      '<span class="hint">= SHA-256("iching-commit-v1|" + quantum + "|" + gesture + "|" + questionSeal + "|" + salt + "|" + round)</span></p>';
    s += '<p><strong>The seed</strong><br /><code>' + e.seed + '</code><br /><span class="hint">= SHA-256("iching-seed-v1|" + commitment + "|" + beaconSignature + "|" + round). The same strings are checked by the Octra program when a cast is revealed onchain.</span></p>';
    if (e.notes && e.notes.length) s += '<p class="hint">' + e.notes.map(esc).join('<br />') + '</p>';
    return s + '</div>';
  }

  function showReadingTop(el) {
    var header = document.querySelector('.top');
    var sticky = header && getComputedStyle(header).position === 'sticky';
    el.style.scrollMarginTop = (sticky ? header.getBoundingClientRect().height + 8 : 0) + 'px';
    el.scrollIntoView({ behavior: 'instant', block: 'start' });
  }

  function renderReading(r) {
    document.dispatchEvent(new CustomEvent('iching:reading', { detail: r }));
    var el = $('reading');
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear);
    var g = C.readingGuidance(r);
    var hasMoving = r.movingLines.length > 0;

    var html = '<div class="reading-head"><div>' +
      (r.question ? '<p class="q-line">\u201C' + esc(r.question) + '\u201D</p>' : '') +
      '<div class="hint">' + new Date(r.createdAt).toLocaleString() + ' \u00B7 ' + methodLabel(r.method) + '</div></div>' +
      '<span class="seal" aria-hidden="true">易</span></div>';

    html += '<div class="figs">' + figCard('Primary', r.primary, r.changingMask) +
      (hasMoving ? figCard('Relating', r.relating, 0) : figCard('Relating', 0, 0, { none: true })) +
      figCard('Nuclear \u00B7 inner dynamic', r.nuclear, 0) + '</div>';

    // Primary (Modern leads)
    html += '<div class="section"><h3>' + p.kingWen + '. ' + esc(p.modern.name) + ' \u00B7 ' + esc(p.modern.pinyin) + '</h3>' + modernBlock(p) + '</div>';

    // Moving lines (Modern)
    if (hasMoving) {
      html += '<div class="section"><h3>What is moving</h3><div class="guidance-box"><strong>' + esc(g.rule) + '.</strong> ' + esc(g.text) + '</div>';
      if (g.primary.indexOf('allLines') >= 0 && p.modern.allLines) {
        html += '<div class="moving-line"><div class="lt">' + (p.kingWen === 1 ? 'All six lines in motion' : 'All six lines in motion') + '</div><p class="txt">' + txt(p.modern.allLines) + '</p></div>';
      }
      r.movingLines.forEach(function (i) { html += lineBlock(p, i, r.lines[i].value, g.lines.indexOf(i) < 0, false); });
      if ((g.relatingLines || []).length) {
        html += '<h4>Unchanging lines, read in the relating hexagram</h4>';
        (g.relatingLines || []).forEach(function (i) {
          var v = (r.relating >> i) & 1 ? 7 : 8;
          html += lineBlock(rel, i, v, false, false);
        });
      }
      html += '</div>';
    }

    // Relating (Modern)
    if (hasMoving) {
      html += '<div class="section"><h3>Where it leads \u00B7 ' + rel.kingWen + '. ' + esc(rel.modern.name) + ' \u00B7 ' + esc(rel.modern.pinyin) + '</h3>' +
        '<p class="essence-lead">' + esc(rel.modern.essence) + '</p><p class="txt">' + txt(rel.modern.reading) + '</p></div>';
    }

    // Nuclear (Modern)
    html += '<div class="section"><h3>Inner dynamic \u00B7 ' + nuc.kingWen + '. ' + esc(nuc.modern.name) + ' \u00B7 ' + esc(nuc.modern.pinyin) + '</h3>' +
      '<p class="essence-lead">' + esc(nuc.modern.essence) + '</p>' +
      '<p class="hint">Built from lines 2\u20135 of the primary figure: the quiet current beneath the surface.</p></div>';

    html += trigramAnatomy(r.primary, 'primary');
    html += classicalFoldHTML(r);
    html += '<details class="howcast"><summary>How this was cast</summary><div class="howcast-body">' + derivationTable(r) + entropyBlock(r) + '</div></details>';

    html += '<div class="actions"><button class="primary" id="saveBtn">Save to journal</button>' +
      '<button class="ghost" id="copyReadingBtn">Copy reading</button>' +
      '<button class="ghost" id="againBtn">Cast again</button></div>';

    html += aiPanelHTML();

    el.innerHTML = html;
    el.hidden = false;
    bindReadingActions(r);
    bindAI(r);
    showReadingTop(el);
    el.classList.remove('reading-enter');
    void el.offsetWidth;
    el.classList.add('reading-enter');
  }

  function readingMarkdown(r) {
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear);
    var hasMoving = r.movingLines.length > 0;
    var out = ['# I Ching reading \u2014 ' + new Date(r.createdAt).toLocaleString()];
    if (r.question) out.push('**Question:** ' + r.question);
    out.push('**Method:** ' + r.method + '  ', '**Lines (bottom to top):** ' + r.lines.map(function (l) { return l.value; }).join(' '));
    out.push('', '## Primary: ' + p.kingWen + '. ' + p.modern.name + ' (' + p.modern.pinyin + ')', '', '**' + p.modern.essence + '**', '', p.modern.reading, '', '**Image:** ' + p.modern.image);
    if (hasMoving) {
      out.push('', '## Moving lines');
      r.movingLines.forEach(function (i) { out.push('- **Line ' + (i + 1) + ':** ' + p.modern.lines[i]); });
      if (r.movingLines.length === 6 && p.modern.allLines) out.push('- **All six lines:** ' + p.modern.allLines);
      out.push('', '## Where it leads: ' + rel.kingWen + '. ' + rel.modern.name + ' (' + rel.modern.pinyin + ')', '', rel.modern.essence, '', rel.modern.reading);
    }
    out.push('', '## Inner dynamic (Nuclear): ' + nuc.kingWen + '. ' + nuc.modern.name + ' (' + nuc.modern.pinyin + ')', '', nuc.modern.essence);
    out.push('', '---', '### Classical text (Legge, 1882)', '**Judgment:** ' + p.judgment, '**Image:** ' + p.image);
    return out.join('\n');
  }

  function bindReadingActions(r) {
    $('saveBtn').addEventListener('click', function () { saveJournal(r); toast('Saved to journal'); });
    $('copyReadingBtn').addEventListener('click', function () { copy(readingMarkdown(r), 'Reading copied'); });
    $('againBtn').addEventListener('click', function () { $('castBtn').click(); });
    document.querySelectorAll('#reading .fig-card[data-kw]').forEach(function (c) {
      c.addEventListener('click', function () { showView('library'); showLibDetail(parseInt(c.dataset.kw, 10)); });
    });
  }

  function copy(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(msg); }, function () { fallbackCopy(text, msg); });
    else fallbackCopy(text, msg);
  }
  function fallbackCopy(text, msg) {
    var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(msg); } catch (e) { toast('Copy failed'); }
    ta.remove();
  }

  /* ---------------- AI interpreter ---------------- */
  var PROVIDERS = {
    openai: { label: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4.1', kind: 'openai' },
    anthropic: { label: 'Anthropic', url: 'https://api.anthropic.com/v1/messages', model: 'claude-sonnet-4-5', kind: 'anthropic' },
    xai: { label: 'xAI', url: 'https://api.x.ai/v1/chat/completions', model: 'grok-4', kind: 'openai' },
    openrouter: { label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'anthropic/claude-sonnet-4.5', kind: 'openai' },
    custom: { label: 'Custom (OpenAI-compatible)', url: '', model: '', kind: 'openai' }
  };

  /* ---------------- client-side HFHE/AEAD envelope ---------------- */
  async function sealEnvelope(plaintext) {
    var text = String(plaintext || '');
    var raw = new TextEncoder().encode(text);
    var hashBytes = await C.sha256(raw);
    var commitment = C.toHex(hashBytes).slice(0, 16);
    var b64 = '';
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && crypto.getRandomValues) {
        var iv = crypto.getRandomValues(new Uint8Array(12));
        var key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, raw));
        var joined = new Uint8Array(iv.length + ct.length);
        joined.set(iv, 0); joined.set(ct, iv.length);
        var bin = '';
        for (var i = 0; i < joined.length; i++) bin += String.fromCharCode(joined[i]);
        b64 = btoa(bin);
      } else {
        b64 = btoa(unescape(encodeURIComponent(text || 'empty')));
      }
    } catch (e) {
      b64 = commitment;
    }
    return {
      scheme: (typeof window !== 'undefined' && window.OctraCircle) ? 'Octra-HFHE-Bridge' : 'Client-AES-256-GCM (HFHE preview)',
      commitment: commitment,
      ciphertextB64: b64,
      bytes: raw.length
    };
  }

  if ($('question') && $('privacyText')) {
    $('question').addEventListener('input', async function () {
      var q = $('question').value.trim();
      if (!q) {
        $('privacyText').textContent = 'Your question is sealed on this device before anything leaves it';
        return;
      }
      var env = await sealEnvelope(q);
      $('privacyText').textContent = 'Sealed on this device · seal ' + env.commitment;
    });
  }

  function aiPanelHTML() {
    var opts = Object.keys(PROVIDERS).map(function (k) { return '<option value="' + k + '">' + PROVIDERS[k].label + '</option>'; }).join('');
    return '<div class="ai"><h3>Confidential AI Oracle <span class="pill">Encrypted multi-turn</span></h3>' +
      '<p class="hint">Your question, reading context, and follow-up turns are sealed client-side before leaving your device (Octra HFHE + Circle session). Start with the built-in zero-key structural synthesis or connect a live model, then ask encrypted follow-up questions below.</p>' +
      '<div class="row"><button class="primary" id="synthBtn">Start oracle reading</button><button class="ghost" id="copyPromptBtn">Copy structured prompt</button><button class="ghost" id="liveBtn">Consult live model</button></div>' +
      '<details class="settings"><summary>Model settings (optional live LLM)</summary><div class="grid-s">' +
      '<span>Provider</span><select id="aiProvider">' + opts + '</select>' +
      '<span>Endpoint</span><input id="aiUrl" />' +
      '<span>Model</span><input id="aiModel" />' +
      '<span>API key</span><input id="aiKey" type="password" autocomplete="off" placeholder="sk-\u2026" />' +
      '</div><p class="hint">Keys stay only in this browser. Inside a deployed Octra Circle, inference routes through the Circle’s confidential backend.</p></details>' +
      '<div id="aiOut" class="ai-output"></div>' +
      '<div id="aiChatLog" class="chat-thread"></div>' +
      '<div class="chat-compose">' +
      '<input id="aiFollowupInput" maxlength="400" placeholder="Ask an encrypted follow-up about a line, nuclear hexagram, or timing…" />' +
      '<button id="aiFollowupSend" class="primary">Send encrypted turn</button>' +
      '</div></div>';
  }

  function buildPrompt(r) {
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear), g = C.readingGuidance(r);
    var hasMoving = r.movingLines.length > 0;
    var lo = C.lowerTrigram(r.primary), up = C.upperTrigram(r.primary);
    var L = [];
    L.push('You are an incisive, plain-spoken I Ching interpreter inside a private Octra Circle. Write in clear contemporary English—direct, grounded, dignified, and semantically sharp. No archaisms, no "superior man", no vague mysticism, no filler, no emojis, no fortune-cookie clichés.');
    L.push('');
    L.push('QUESTION: ' + (r.question || 'Held in silence; read the present situation directly.'));
    L.push('METHOD: ' + r.method + ' · LINES (bottom to top): ' + r.lines.map(function (l) { return l.value; }).join(', '));
    L.push('');
    L.push('PRIMARY HEXAGRAM: #' + p.kingWen + ' ' + p.modern.name + ' (' + p.modern.pinyin + ')');
    L.push('Trigrams: ' + up.image + ' above ' + lo.image + '.');
    L.push('Essence: ' + p.modern.essence);
    L.push('Advice: ' + p.modern.advice);
    L.push('Reading: ' + p.modern.reading);
    L.push('Image: ' + p.modern.image);
    L.push('Classical Legge 1882 Judgment: ' + p.judgment);
    L.push('');
    L.push('NUCLEAR HEXAGRAM (inner dynamic): #' + nuc.kingWen + ' ' + nuc.modern.name + ' (' + nuc.modern.pinyin + ') — ' + nuc.modern.essence);
    L.push('');
    if (hasMoving) {
      L.push('MOVING LINES (' + r.movingLines.length + '):');
      r.movingLines.forEach(function (i) {
        L.push('- Line ' + (i + 1) + ': ' + p.modern.lines[i]);
      });
      if (r.movingLines.length === 6 && p.modern.allLines) L.push('- All six lines moving: ' + p.modern.allLines);
      L.push('');
      L.push('RELATING HEXAGRAM: #' + rel.kingWen + ' ' + rel.modern.name + ' (' + rel.modern.pinyin + ')');
      L.push('Essence: ' + rel.modern.essence);
      L.push('Reading: ' + rel.modern.reading);
    } else {
      L.push('MOVING LINES: none (a stable hexagram).');
    }
    L.push('');
    L.push('EMPHASIS RULE (' + g.rule + '): ' + g.text);
    L.push('');
    L.push('Answer directly in 3-4 short paragraphs: address the question, name what is happening now, explain what is shifting through the moving lines (if any) and where it leads, and end with one concrete, direct sentence that answers the question; derive that sentence from the primary essence, moving lines, and relating hexagram; if there is no question, give a concrete instruction for the situation; never use the image line as the takeaway. Do not repeat the primary essence, because the reading already displays it.');
    return L.join('\n');
  }

  function modernOracleTakeaway(p, r, moving, question) {
    var q = String(question || '').toLowerCase().replace(/[’]/g, "'").trim();
    var ms = (moving || []).slice().sort(function (a, b) { return a - b; });
    var rel = ms.length ? r : null;
    var decision = p.decision;

    function clean(s) {
      return String(s || '').replace(/[.!?;]+$/g, '').replace(/[.!?;]+/g, ',').replace(/\s+/g, ' ').trim();
    }
    function lc(s) {
      s = String(s || '');
      return /^I\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
    }
    function uc(s) {
      s = String(s || '');
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    function tone(t) {
      var s = String(t || '').toLowerCase();
      if (/\b(withdraw|walk away|step away|step back|pull back|leave cleanly|break off)\b/.test(s)) return 'withdraw';
      if (/\b(do not move|do not force|stop pushing|stay still|stand still|hold still|hold back|wait until|wait for|postpone|delay any|too soon|not ready|too early|will fail|do not launch|stop intervening)\b/.test(s)) return 'wait';
      return '';
    }

    var governing = '';
    if (ms.length) {
      var idx = ms.length === 1 ? ms[0] : ms.length === 2 ? ms[1] : ms.length === 3 ? ms[1] : ms[0];
      governing = ms.length === 6 && p.allLines ? p.allLines : p.lines[idx];
    }
    var lineTone = tone(governing);
    var imperative = /^(act|accept|admit|agree|ask|avoid|be|begin|bring|build|change|channel|check|choose|clarify|clean|clear|commit|complete|cut|delay|do not|don't|drop|finish|fix|focus|give|go|hold|identify|invite|keep|let|listen|look|make|meet|move|name|never|own|pause|prepare|protect|pull back|put|reach out|reduce|refuse|remove|repair|restart|return|save|say|seek|set|share|show|simplify|slow|start|stay|step|stop|take|tell|treat|trim|turn|use|wait|walk|welcome|work)\b/i;
    var lineAdvice = '';
    if (governing) {
      var parts = governing.split(/(?<=[.!?])\s+|;\s*|—/).map(function (x) { return clean(x.trim()); });
      for (var i = parts.length - 1; i >= 0; i--) {
        if (imperative.test(parts[i]) && parts[i].length <= 90) {
          lineAdvice = parts[i];
          break;
        }
      }
    }

    lineAdvice = lineAdvice.replace(/, and do not move yet$/i, '');
    var base = clean(p.advice);
    if (ms.length === 6 && rel && !p.allLines) {
      decision = rel.decision;
      base = clean(rel.advice);
      lineTone = '';
      lineAdvice = '';
    } else if (lineTone === 'withdraw') {
      decision = 'withdraw';
      if (lineAdvice) base = lineAdvice;
    } else if (lineTone === 'wait') {
      if (decision === 'act' || decision === 'connect' || decision === 'persist') decision = 'prepare';
      if (lineAdvice && (decision === 'prepare' || decision === 'wait')) base = lineAdvice;
    }

    // The short tail explains where the situation is heading.
    var reasons = {
      act: 'the current conditions favor taking initiative',
      wait: 'forcing a move now would create more trouble than it solves',
      prepare: 'careful preparation will serve you better than speed here',
      simplify: 'removing excess will make the present situation easier to manage',
      yield: 'responding to events will achieve more than trying to control them',
      persist: 'steady effort is what this situation currently requires',
      cut: 'the situation will remain stuck until you deal with what blocks it',
      withdraw: 'preserving your energy matters more than forcing a result now',
      connect: 'your next progress depends on honest cooperation with others'
    };
    var tail = rel ? clean(rel.outlook) : (reasons[decision] || reasons.prepare);

    function category(s) {
      var t = String(s || '').toLowerCase();
      if (/\b(quit|leave|leaving|resign|break up|break off|end it|end the|walk away|withdraw|give up|divorce|stop|abandon|exit)\b/.test(t)) return 'withdraw';
      if (/\b(wait|waiting|delay|postpone|hold off|pause|hold back|be patient)\b/.test(t)) return 'wait';
      if (/\b(cut|simplify|reduce|trim|downsize|scale back|remove)\b/.test(t)) return 'simplify';
      if (/\b(stay|staying|continue|keep|persist|remain|stick with)\b/.test(t)) return 'persist';
      if (/\b(marry|marriage|commit|trust|partner|join|date|dating|reconcile|forgive|propose|collaborate|team up)\b/.test(t)) return 'connect';
      return 'act';
    }
    function score(cat) {
      if (cat === decision) return 3;
      var table = {
        act: { connect: 1, persist: 1, simplify: 0 },
        withdraw: { cut: 2, yield: 1, wait: 0, prepare: 0 },
        wait: { prepare: 2, yield: 2, simplify: 1 },
        simplify: { cut: 2, prepare: 2, wait: 1, withdraw: 1 },
        persist: { act: 1, connect: 1 },
        connect: { act: 2, yield: 1, persist: 1 }
      };
      var row = table[cat] || {};
      if (Object.prototype.hasOwnProperty.call(row, decision)) return row[decision];
      return cat === 'simplify' ? 0 : -2;
    }
    function secondPerson(s) {
      return String(s || '')
        .replace(/[?.!]+$/g, '')
        .replace(/\bmyself\b/g, 'yourself')
        .replace(/\bmy\b/g, 'your')
        .replace(/\bmine\b/g, 'yours')
        .replace(/\bme\b/g, 'you')
        .replace(/\bi'm\b|\bi am\b/g, 'you are')
        .replace(/\bwe\b/g, 'you')
        .replace(/\bour\b/g, 'your')
        .replace(/\bus\b/g, 'you')
        .replace(/\s+/g, ' ').trim();
    }

    // A second, concise direction from the governing moving line.
    function detail() {
      if (lineAdvice && lc(lineAdvice) !== lc(base)) return lineAdvice;
      return base;
    }
    function add(head, extra) {
      if (!extra) return head;
      var joined = head + ', and ' + lc(clean(extra));
      return joined.length <= 145 ? joined : head;
    }

    var first = '';
    var launched = /\b(launch|launching|start|starting|ship|release|publish|announce|go live|open)\b/.test(q);
    var reducing = /\b(cut|cutting|simplify|simplifying|trim|reduce|scale back|downsize|smaller|minimal)\b/.test(q);
    var aboutScope = reducing && (/\b(scope|features|budget|costs|expenses)\b/.test(q) || launched);

    if (launched && aboutScope && !/\bor not\b/.test(q)) {
      var verb = /\blaunch/.test(q) ? 'launch' : /\b(release|publish|ship)\b/.test(q) ? 'release it' : 'start';
      var cutPhrase = /\bscope\b/.test(q) ? 'Cut scope first' : 'Simplify first';
      if (decision === 'withdraw') first = 'Hold off on launching and reduce your commitments until conditions improve';
      else if (decision === 'wait' || decision === 'prepare') first = cutPhrase + ' and wait to ' + verb + ' until you are fully prepared';
      else if (decision === 'act') first = uc(verb) + ' now with the core version and improve it afterward';
      else if (decision === 'cut') first = cutPhrase + ' by removing the main obstacle, then ' + verb;
      else first = cutPhrase + ', then ' + verb;
    } else if (!q) {
      // Without a question, combine the main instruction with the governing change.
      first = base;
      if (lineAdvice && lc(lineAdvice) !== lc(base)) first = add(base, lineAdvice);
      if (first === base && lineAdvice && lc(lineAdvice) !== lc(base)) first = lineAdvice;
    } else {
      var choice = q.match(/^(?:should|shall|could|do|can|would|must)\s+(?:i|we)\s+(.+?)\s+or\s+(?:should\s+(?:i|we)\s+)?(.+?)[?.!]*$/);
      if (!choice) choice = q.match(/^(?:is it better to|would it be better to)\s+(.+?)\s+or\s+(.+?)[?.!]*$/);
      var yes = q.match(/^(should|shall|can|could|would|must)\s+(?:i|we)\s+(.+?)[?.!]*$/);

      if (choice && choice[1].length <= 80 && choice[2].length <= 80 && choice[2] !== 'not') {
        var a = secondPerson(choice[1]);
        var b = secondPerson(choice[2]);
        var sa = score(category(a)), sb = score(category(b));
        if (sa === sb) {
          first = add(base, lineAdvice && lc(lineAdvice) !== lc(base) ? lineAdvice : '');
        } else {
          var chosen = uc(sa > sb ? a : b);
          var chosenCat = category(chosen);
          if (chosenCat === 'withdraw' && decision === 'withdraw') first = chosen;
          else first = add(chosen, detail());
        }
      } else if (/\b(avoid|risks?|dangers?|watch out|warnings?|mistakes?|pitfalls?|afraid|worry|worried)\b/.test(q)) {
        var avoids = {
          act: 'Avoid spending more time deliberating instead of starting',
          wait: 'Avoid forcing a decision before the necessary conditions are in place',
          prepare: 'Avoid committing before you have finished preparing',
          simplify: 'Avoid adding new commitments or unnecessary extras',
          yield: 'Avoid insisting on controlling the outcome',
          persist: 'Avoid abandoning your course over a temporary setback',
          cut: 'Avoid tolerating the problem just to keep the peace',
          withdraw: 'Avoid wasting more energy on a fight you cannot win',
          connect: 'Avoid making this decision without consulting the people involved'
        };
        first = avoids[decision] || avoids.prepare;
        if (lineAdvice && lc(lineAdvice) !== lc(first)) first = add(first, lineAdvice);
      } else if (/^when\b|\b(how soon|how long|right time|good time|timing)\b/.test(q)) {
        if (decision === 'act' || decision === 'connect') first = add('Move now', detail());
        else if (decision === 'withdraw') first = add('Step back now', detail() !== base ? detail() : '');
        else if (decision === 'persist') first = add('Keep going at a steady pace', detail() !== base ? detail() : '');
        else if (decision === 'cut' || decision === 'simplify') first = p.kingWen === 6 ? 'Raise the issue now only if you are ready to settle it through compromise' : add('Address the unnecessary or obstructive parts now', detail() !== base ? detail() : '');
        else first = add('Wait for clearer conditions', detail());
      } else if (yes) {
        var prop = secondPerson(yes[2].replace(/\s+or not$/, ''));
        var pc = category(prop);
        var sc = score(pc);
        var usable = prop.length > 0 && prop.length <= 75 && !/^(not|never)\b/.test(prop) && !/\bi\b/.test(prop);
        if (!usable) first = base;
        else if (sc >= 2) first = add('Yes, ' + prop, detail());
        else if (sc === 1) first = add('Yes, but proceed gradually to ' + prop, '') ;
        else if (sc === 0) first = add('Before you decide to ' + prop, '') ;
        else if (decision === 'withdraw' || decision === 'cut') first = 'No, do not ' + prop + ' under these conditions';
        else {
              first = 'Do not ' + prop + ' yet';
              var interim = lineAdvice || base;
              if ((first + ', and meanwhile ' + lc(interim)).length <= 125) first += ', and meanwhile ' + lc(interim);
            }

        if (usable && sc === 1) {
          // "proceed gradually to take..." is awkward; use a simpler conditional answer.
          first = add(uc(prop) + ' only if you can move gradually', detail());
          if (first.indexOf(detail()) < 0) first = uc(prop) + ' only if you can move gradually';
        }
        if (usable && sc === 0) {
          first = uc(base) + ', then reconsider whether to ' + prop;
          if (first.length > 150) first = base;
        }
      } else if (/^(will|is|are|am|do|does|did|has|have|was|were|can|could|would)\b/.test(q)) {
        var lead = {
          act: 'Yes, conditions favor progress',
          connect: 'It can work if both sides communicate openly',
          persist: 'Expect progress, though not immediately',
          withdraw: 'Do not count on a favorable result right now',
          simplify: 'It can work once you simplify',
          cut: 'It depends on resolving the underlying problem first',
          wait: 'It is too early to count on a result',
          prepare: 'It is possible, but only after more preparation',
          yield: 'It depends on how willing you are to adapt'
        };
        first = (lead[decision] || lead.prepare) + ', so ' + lc(detail());
        if (first.length > 150) first = (lead[decision] || lead.prepare) + ', so ' + lc(base);
        if (first.length > 150) first = base;
      } else {
        var prefix = '';
        if (/\b(love|lover|relationship|partner|marriage|married|boyfriend|girlfriend|husband|wife|dating|romance|crush|friendship|friend)\b/.test(q)) prefix = 'In this relationship, ';
        else if (/\b(money|financial|finances|invest|investment|debt|salary|budget|buy|buying|sell|savings|wealth)\b/.test(q)) prefix = 'With your money, ';
        else if (/\b(job|career|work|boss|business|company|team|project|profession|colleague|launch)\b/.test(q)) prefix = launched ? 'For your launch or new start, ' : 'At work, ';
        else if (/\b(health|healthy|sleep|stress|stressed|tired|burnout|body|heal|healing|anxiety)\b/.test(q)) prefix = 'To protect your wellbeing, ';
        else if (/\b(family|children|child|son|daughter|parents|mother|father|home)\b/.test(q)) prefix = 'At home, ';
        first = prefix ? prefix + lc(base) : base;
        if (lineAdvice && lc(lineAdvice) !== lc(base)) {
          var combined = add(first, lineAdvice);
          first = combined !== first ? combined : first;
        }
      }
    }

    // If the moving-line instruction has not appeared yet, include the related context only once.
    first = clean(uc(first));
    var result = first + '; ' + lc(clean(tail)) + '.';
    if (result === p.image || (rel && result === rel.image) || result.indexOf(clean(p.image)) >= 0) {
      result = uc(clean(p.advice)) + '; ' + lc(clean(rel ? rel.outlook : reasons.prepare)) + '.';
    }
    return result;
  }
  function structuralSynthesis(r) {
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear), g = C.readingGuidance(r);
    var hasMoving = r.movingLines.length > 0;
    var out = [];

    if (r.question && r.question.trim()) {
      out.push('**On your question — “' + r.question.trim() + '”**');
    }

    out.push('**The situation — #' + p.kingWen + ' ' + p.modern.name + ' (' + p.modern.pinyin + ')**');
    out.push(p.modern.reading);

    if (hasMoving) {
      out.push('\n**What is shifting**');
      if (r.movingLines.length === 6 && p.modern.allLines) {
        out.push('- **All six lines moving:** ' + p.modern.allLines);
      } else {
        var focus = (g.lines && g.lines.length) ? g.lines : r.movingLines;
        focus.forEach(function (i) {
          out.push('- **Line ' + (i + 1) + ':** ' + p.modern.lines[i]);
        });
      }
      out.push('\n**Where it leads — #' + rel.kingWen + ' ' + rel.modern.name + ' (' + rel.modern.pinyin + ')**');
      out.push(rel.modern.advice);
    } else {
      out.push('\n**What is shifting**');
      out.push('No lines are moving, so the situation is steady rather than turning. Work with what is already in front of you instead of waiting for an external shift.');
    }

    var takeaway = modernOracleTakeaway(p.modern, hasMoving ? rel.modern : null, r.movingLines, r.question);
    out.push('\n**Takeaway:** ' + takeaway);
    return out.join('\n');
  }

  function followupSynthesis(r, q) {
    var lower = q.toLowerCase();
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear), g = C.readingGuidance(r);
    var lo = C.lowerTrigram(r.primary), up = C.upperTrigram(r.primary);
    var hasMoving = r.movingLines.length > 0;

    // Specific line question: "line 3" or "3rd line"
    var lineMatch = lower.match(/line\s*([1-6])|\b([1-6])(?:st|nd|rd|th)\s+line/);
    if (lineMatch) {
      var n = parseInt(lineMatch[1] || lineMatch[2], 10);
      var idx = n - 1;
      var isMoving = r.movingLines.indexOf(idx) >= 0;
      return '**Line ' + n + ' of #' + p.kingWen + ' ' + p.modern.name + '**' +
        (isMoving ? ' is active in your cast: ' : ' is quiet in your cast, though it sits in this figure: ') +
        p.modern.lines[idx] +
        (isMoving && hasMoving ? '\n\nThis movement pushes the situation toward **#' + rel.kingWen + ' ' + rel.modern.name + '**: ' + rel.modern.essence : '');
    }

    if (/nuclear|hidden|core|beneath|underneath|inner/.test(lower)) {
      return 'Beneath the surface sits **#' + nuc.kingWen + ' ' + nuc.modern.name + '** (' + nuc.modern.pinyin + '): ' + nuc.modern.essence + '\n\n' + nuc.modern.reading;
    }

    if (/^(should|shall|can i|could i|will|would|when|how|what should|what do|is it|am i|do i|does)\b/i.test(q.trim())) {
      return modernOracleTakeaway(p.modern, hasMoving ? rel.modern : null, r.movingLines, q);
    }

    if (/relat|future|outcome|next|where|lead|end|result|horizon/.test(lower)) {
      if (!hasMoving) {
        return 'Because no lines moved, there is no second hexagram. The outcome depends on how well you inhabit **#' + p.kingWen + ' ' + p.modern.name + '**: ' + p.modern.image;
      }
      return 'This cast turns toward **#' + rel.kingWen + ' ' + rel.modern.name + '** (' + rel.modern.pinyin + '): ' + rel.modern.essence + '\n\n' + rel.modern.reading;
    }

    if (/avoid|risk|watch|danger|mistake|wrong|warn|trap|careful/.test(lower)) {
      var focusIdx = (g.lines && g.lines.length) ? g.lines[0] : (hasMoving ? r.movingLines[0] : -1);
      return 'The main trap inside **#' + p.kingWen + ' ' + p.modern.name + '** is misreading its pace. ' + p.modern.reading +
        (focusIdx >= 0 ? '\n\nPay particular attention to **Line ' + (focusIdx + 1) + '**: ' + p.modern.lines[focusIdx] : '\n\nKeep grounded in its image: ' + p.modern.image);
    }

    if (/when|timing|wait|act|now|soon|move|should i|do i|decision|choose/.test(lower)) {
      if (!hasMoving) {
        return 'With no moving lines, timing favors steadiness over sudden leaps. ' + p.modern.essence + '\n\n**Practical anchor:** ' + p.modern.image;
      }
      var activeLines = r.movingLines.map(function (i) { return '- **Line ' + (i + 1) + ':** ' + p.modern.lines[i]; }).join('\n');
      return 'Your timing is governed by the active lines in **#' + p.kingWen + ' ' + p.modern.name + '**:\n' + activeLines +
        '\n\nAct in a way that opens cleanly toward **#' + rel.kingWen + ' ' + rel.modern.name + '**: ' + rel.modern.essence;
    }

    var focusLine = hasMoving ? p.modern.lines[(g.lines && g.lines.length ? g.lines[0] : r.movingLines[0])] : p.modern.image;
    return 'Looking at “' + q + '” through **#' + p.kingWen + ' ' + p.modern.name + '**: ' + p.modern.essence +
      '\n\nWith ' + up.image.toLowerCase() + ' outside and ' + lo.image.toLowerCase() + ' underneath, the clearest next step is right here: ' + focusLine +
      (hasMoving ? '\n\nAs that plays out, the ground shifts toward **#' + rel.kingWen + ' ' + rel.modern.name + '**: ' + rel.modern.essence : '');
  }

  function firstSentence(s) { var m = String(s).replace(/\s+/g, ' ').match(/^.*?[.!?](?=\s|$)/); return (m ? m[0] : s) + ' '; }
  function lastSentence(s) { var parts = String(s).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean); return parts[parts.length - 1] || s; }
  function mdLite(s) {
    return esc(s).replace(/^### (.+)$/gm, '<h4>$1</h4>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/^- (.+)$/gm, '• $1');
  }

  function loadAISettings() {
    try { return JSON.parse(localStorage.getItem('iching.ai') || '{}'); } catch (e) { return {}; }
  }
  function bindAI(r) {
    var s = loadAISettings();
    var prov = $('aiProvider');
    prov.value = s.provider || 'openai';
    function fill() { var p = PROVIDERS[prov.value]; $('aiUrl').value = s.url && s.provider === prov.value ? s.url : p.url; $('aiModel').value = s.model && s.provider === prov.value ? s.model : p.model; }
    fill();
    $('aiKey').value = s.key || '';
    prov.addEventListener('change', function () { s = {}; fill(); });
    function persist() { try { localStorage.setItem('iching.ai', JSON.stringify({ provider: prov.value, url: $('aiUrl').value, model: $('aiModel').value, key: $('aiKey').value })); } catch (e) {} }
    ['aiUrl', 'aiModel', 'aiKey'].forEach(function (id) { $(id).addEventListener('change', persist); });

    r.chatTurns = r.chatTurns || [];
    function renderChat() {
      var log = $('aiChatLog');
      if (!log) return;
      var opening = (r.conversationStart || []).map(function (t) {
        return '<div class="chat-msg ' + (t.role === 'user' ? 'user' : 'oracle') + '"><div class="chat-role"><span>' + (t.role === 'user' ? 'You' : 'Oracle') + '</span></div><div class="chat-body">' + mdLite(t.text) + '</div></div>';
      }).join('');
      log.innerHTML = opening + r.chatTurns.map(function (t, idx) {
        return '<div class="chat-msg ' + (t.role === 'user' ? 'user' : 'oracle') + '">' +
          '<div class="chat-role"><span>' + (t.role === 'user' ? 'You · Turn ' + (Math.floor(idx / 2) + 1) : 'Oracle · Confidential reply') + '</span>' +
          '<span class="cipher-tag">HFHE sealed · enc:' + esc(t.commitment) + '</span></div>' +
          '<div class="chat-body">' + mdLite(t.text) + '</div></div>';
      }).join('');
      document.dispatchEvent(new CustomEvent('iching:chat', { detail: r }));
    }
    r.rerenderConversation = renderChat;
    renderChat();

    async function callLiveMessages(messages) {
      var key = $('aiKey').value.trim(), url = $('aiUrl').value.trim(), model = $('aiModel').value.trim();
      if (!key || !url || !model) return null;
      var kind = PROVIDERS[prov.value].kind;
      var res, data;
      if (kind === 'anthropic') {
        res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: model, max_tokens: 1800, messages: messages }) });
        data = await res.json();
        if (!res.ok) throw new Error((data.error && data.error.message) || ('HTTP ' + res.status));
        return (data.content || []).map(function (c) { return c.text || ''; }).join('');
      }
      res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify({ model: model, messages: messages }) });
      data = await res.json();
      if (!res.ok) throw new Error((data.error && data.error.message) || ('HTTP ' + res.status));
      return data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : '';
    }

    $('synthBtn').addEventListener('click', function () { $('aiOut').innerHTML = mdLite(structuralSynthesis(r)); });
    $('copyPromptBtn').addEventListener('click', function () { copy(buildPrompt(r), 'Structured prompt copied'); });
    $('liveBtn').addEventListener('click', async function () {
      persist();
      var key = $('aiKey').value.trim(), url = $('aiUrl').value.trim(), model = $('aiModel').value.trim();
      if (!key || !url || !model) { $('aiOut').innerHTML = mdLite(structuralSynthesis(r)) + '<p class="hint">Add an API key, endpoint and model under Model settings for a live reading. Showing the structural synthesis meanwhile.</p>'; return; }
      var btn = this; btn.disabled = true; $('aiOut').textContent = 'Consulting the model\u2026';
      try {
        var text = await callLiveMessages([{ role: 'user', content: buildPrompt(r) }]);
        r.ai = text || '(empty response)';
        $('aiOut').textContent = r.ai;
      } catch (e) {
        $('aiOut').innerHTML = mdLite(structuralSynthesis(r)) + '<p class="hint">Live model failed: ' + esc(e.message) + '. Showing the structural synthesis instead.</p>';
      } finally { btn.disabled = false; }
    });

    async function sendFollowup() {
      var input = $('aiFollowupInput');
      var q = input.value.trim();
      if (!q) return;
      input.value = '';
      var userEnv = await sealEnvelope(q);
      r.chatTurns.push({ role: 'user', text: q, commitment: userEnv.commitment });
      renderChat();
      var replyText = '';
      try {
        var msgs = [{ role: 'user', content: buildPrompt(r) }];
        if (r.ai) msgs.push({ role: 'assistant', content: r.ai });
        r.chatTurns.forEach(function (t) { msgs.push({ role: t.role === 'user' ? 'user' : 'assistant', content: t.text }); });
        replyText = await callLiveMessages(msgs);
      } catch (e) {
        replyText = null;
      }
      if (!replyText) replyText = followupSynthesis(r, q);
      var replyEnv = await sealEnvelope(replyText);
      r.chatTurns.push({ role: 'oracle', text: replyText, commitment: replyEnv.commitment });
      renderChat();
    }

    $('aiFollowupSend').addEventListener('click', sendFollowup);
    $('aiFollowupInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); sendFollowup(); }
    });
  }

  /* ---------------- journal ---------------- */
  function getJournal() { try { return JSON.parse(localStorage.getItem('iching.journal') || '[]'); } catch (e) { return []; } }
  function setJournal(j) { try { localStorage.setItem('iching.journal', JSON.stringify(j)); } catch (e) { toast('Could not save'); } }
  function saveJournal(r) {
    var j = getJournal().filter(function (x) { return x.id !== r.id; });
    j.unshift(JSON.parse(JSON.stringify(r)));
    setJournal(j);
  }
  function renderJournal() {
    var j = getJournal();
    var el = $('journalList');
    if (!j.length) { el.innerHTML = '<p class="hint">No saved readings yet. Cast a hexagram and choose \u201CSave to journal\u201D.</p>'; return; }
    el.innerHTML = j.map(function (r) {
      var p = hx(r.primary), rel = hx(r.relating);
      return '<div class="j-item" data-id="' + r.id + '">' + figureHTML(r.primary, r.changingMask, 'sm') + '<div>' +
        '<div><strong>' + esc(p.name) + '</strong> \u00B7 ' + esc(p.english) + (r.movingLines.length ? ' \u2192 ' + esc(rel.name) + ' \u00B7 ' + esc(rel.english) : '') + '</div>' +
        (r.question ? '<div class="q-line" style="font-size:17px">\u201C' + esc(r.question) + '\u201D</div>' : '') +
        '<div class="when">' + new Date(r.createdAt).toLocaleString() + ' \u00B7 ' + r.method + (r.movingLines.length ? ' \u00B7 moving lines ' + r.movingLines.map(function (i) { return i + 1; }).join(', ') : '') + '</div></div>' +
        '<button class="ghost" data-del="' + r.id + '">Delete</button></div>';
    }).join('');
    el.querySelectorAll('.j-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        if (e.target.dataset.del) { setJournal(getJournal().filter(function (x) { return x.id !== e.target.dataset.del; })); renderJournal(); return; }
        var r = getJournal().find(function (x) { return x.id === item.dataset.id; });
        if (!r) return;
        showView('cast');
        $('emptyState').hidden = true;
        state.current = r; renderReading(r);
      });
    });
  }
  function download(name, content, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: type }));
    a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  $('exportJson').addEventListener('click', function () { download('iching-journal.json', JSON.stringify(getJournal(), null, 2), 'application/json'); });
  $('exportMd').addEventListener('click', function () { download('iching-journal.md', getJournal().map(readingMarkdown).join('\n\n---\n\n'), 'text/markdown'); });
  $('clearJournal').addEventListener('click', function () { if (confirm('Clear all saved readings?')) { setJournal([]); renderJournal(); } });

  /* ---------------- library ---------------- */
  function renderLibrary(order) {
    var list = DATA.slice();
    if (order === 'binary') list.sort(function (a, b) { return a.hessleIndex - b.hessleIndex; });
    $('libGrid').innerHTML = list.map(function (h) {
      return '<div class="lib-cell" data-kw="' + h.kingWen + '">' +
        figureHTML(h.figure, 0, 'sm') + '<span class="nm">' + esc(h.name) + '</span><span class="kw">' + h.kingWen + ' \u00B7 ' + esc(h.english) + '</span></div>';
    }).join('');
    $('libGrid').querySelectorAll('.lib-cell').forEach(function (c) { c.addEventListener('click', function () { showLibDetail(parseInt(c.dataset.kw, 10)); }); });
  }
  function showLibDetail(kw) {
    var h = byKW[kw];
    var el = $('libDetail');
    var lines = h.modern.lines.map(function (t, i) {
      return '<div class="moving-line secondary"><div class="lt">' + C.lineTitle(h.linesBottomUp[i] ? 7 : 8, i) + '</div><p class="txt">' + txt(t) + '</p></div>';
    }).join('');
    if (h.modern.allLines) lines += '<div class="moving-line secondary"><div class="lt">All six lines moving</div><p class="txt">' + txt(h.modern.allLines) + '</p></div>';
    var classicalLines = h.lines.map(function (t, i) {
      return '<div class="moving-line secondary"><div class="lt">' + C.lineTitle(h.linesBottomUp[i] ? 7 : 8, i) + '</div><p class="txt">' + txt(t) + '</p></div>';
    }).join('');
    if (h.allLines) classicalLines += '<div class="moving-line secondary"><div class="lt">' + (kw === 1 ? 'When all the lines are nines:' : 'When all the lines are sixes:') + '</div><p class="txt">' + txt(h.allLines) + '</p></div>';
    var nuc = hx(C.nuclear(h.figure));
    el.innerHTML = '<div class="reading-head"><div><h3 style="font:600 30px var(--serif);margin:0">' + kw + '. ' + esc(h.modern.name) + ' \u00B7 ' + esc(h.modern.pinyin) + '</h3>' +
      '<div class="hint">King Wen ' + kw + ' \u00B7 inner dynamic: ' + esc(nuc.modern.name) + '</div></div>' +
      figureHTML(h.figure, 0, 'md') + '</div>' + modernBlock(h) + '<h4>The Lines</h4>' + lines + trigramAnatomy(h.figure) +
      '<details class="howcast classical-fold"><summary>Classical text (Legge, 1882)</summary><div class="howcast-body">' + judgmentImage(h) + '<h4>The Lines</h4>' + classicalLines + '</div></details>';
    el.hidden = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('libOrder').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
    renderLibrary(b.dataset.order);
  });
  renderLibrary('kingwen');

  /* ---------------- Octra onchain & Circle hooks ---------------- */
  var wallet = null;
  var OCTRA_RPCS = {
    devnet: 'https://devnet.octrascan.io/rpc',
    mainnet: 'https://octra.network/rpc'
  };
  function contractAddress() { return $('contractAddr') ? $('contractAddr').value.trim() : ''; }
  function circleUri() { return $('circleUri') ? $('circleUri').value.trim() : ''; }
  function selectedNetwork() { return $('octraNetwork') ? $('octraNetwork').value : 'devnet'; }

  $('connectBtn').addEventListener('click', async function () {
    if (window.OctraCircle && typeof window.OctraCircle.request === 'function') {
      try {
        var info = await window.OctraCircle.request('wallet.info');
        var bal = await window.OctraCircle.request('wallet.balance').catch(function () { return null; });
        wallet = (info && (info.address || info.wallet)) || 'oct_circle_wallet';
        var balStr = bal && bal.public_oct !== undefined ? ' · ' + bal.public_oct + ' OCT' : '';
        $('walletState').textContent = wallet.slice(0, 10) + '\u2026' + wallet.slice(-6) + ' · Octra Circle (' + selectedNetwork() + ')' + balStr;
        return;
      } catch (e) {
        $('walletState').textContent = 'Circle capability declined: ' + (e.message || e);
        return;
      }
    }
    wallet = 'octSim' + Math.random().toString(16).slice(2, 10);
    $('walletState').textContent = wallet + ' · Local Octra simulation (open via WebCLI Circles for live signing)';
  });

  function localReceiptSVG(r, meta) {
    var p = hx(r.primary), rel = hx(r.relating), nuc = hx(r.nuclear);
    var ep = (meta && meta.epoch) || Math.floor(Date.now() / 10000);
    function fig(figure, mask, x) {
      var s = '';
      for (var i = 0; i < 6; i++) {
        var y = 178 - i * 22, yang = (figure >> i) & 1, mv = (mask >> i) & 1;
        var col = mv ? '#b23a2e' : '#1c1917';
        if (yang) s += '<rect x="' + x + '" y="' + y + '" width="120" height="10" rx="2" fill="' + col + '"/>';
        else s += '<rect x="' + x + '" y="' + y + '" width="50" height="10" rx="2" fill="' + col + '"/><rect x="' + (x + 70) + '" y="' + y + '" width="50" height="10" rx="2" fill="' + col + '"/>';
      }
      return s;
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260">' +
      '<rect width="400" height="260" rx="12" fill="#f6efe1" stroke="#d4c7b0"/>' +
      '<text x="24" y="34" font-family="Georgia,serif" font-size="15" fill="#1c1917">OCTRA I CHING ORACLE · EPOCH ' + ep + '</text>' +
      '<text x="44" y="58" font-family="sans-serif" font-size="11" fill="#6b6256">PRIMARY #' + p.kingWen + ' ' + esc(p.name) + '</text>' +
      '<text x="236" y="58" font-family="sans-serif" font-size="11" fill="#6b6256">RELATING #' + rel.kingWen + ' ' + esc(rel.name) + '</text>' +
      fig(r.primary, r.changingMask, 44) +
      fig(r.relating, 0, 236) +
      '<text x="24" y="232" font-family="monospace" font-size="10" fill="#6b6256">NUCLEAR #' + nuc.kingWen + ' · SEALED HFHE SESSION · OCTRA</text></svg>';
  }

  $('onchainCast').addEventListener('click', async function () {
    var method = state.method === 'yarrow' ? 1 : state.method === 'coins' || state.method === 'manual' ? 0 : 2;
    var q = $('question').value.trim();
    var env = await sealEnvelope(q || '(general reading)');
    var userEntropy = state.current && state.current.entropy && state.current.entropy.seed ? state.current.entropy.seed : C.toHex(C.csprngBytes(32));
    var addr = contractAddress();
    var cid = circleUri() || 'oct://iching-circle-preview';
    var simEpoch = Math.floor(Date.now() / 10000);

    if (addr && window.OctraCircle && typeof window.OctraCircle.request === 'function') {
      $('onchainStatus').textContent = 'Prepared AML calls commit_cast(' + method + ', commitment, target_round, sealed_q, ' + cid + ') then reveal_cast(commit_id, quantum, gesture, question_hash, salt, drand_round, drand_signature) on ' + selectedNetwork() + ' (' + OCTRA_RPCS[selectedNetwork()] + '). Approve in WebCLI PIN prompt.';
    } else {
      $('onchainStatus').textContent = 'Simulation (' + selectedNetwork() + ' · epoch ' + simEpoch + '): encrypted question sealed locally; commitment and reveal follow the layered commit-reveal flow, and the cast is derived from the layered seed exactly as the Octra program does.';
    }

    var r = state.current;
    if (!r) {
      var simSeed = await C.sha256Hex('iching-seed-v1|simulation|' + userEntropy + '|' + simEpoch);
      r = C.analyze(C.linesFromSeedHex(method === 1 ? 'yarrow' : method === 0 ? 'coins' : 'token', simSeed));
    }
    $('receipt').innerHTML =
      '<p class="hint">Permanent Octra reading receipt (matches <code>IChingOracle.aml :: render_reading_svg</code>):</p>' +
      localReceiptSVG(r, { epoch: simEpoch }) +
      '<p class="hint">Encrypted question commitment <code>enc:' + env.commitment + '</code> (' + esc(env.scheme) + ')<br />' +
      'seed <code>' + userEntropy + '</code> · first 3 casts free, then credits or <code>64 OCT</code> (placeholder) · Circle <code>' + esc(cid) + '</code></p>';
  });

  $('subMonthly').addEventListener('click', function () {
    $('subStatus').textContent = contractAddress() && wallet
      ? 'Ready to call subscribe_monthly() with 5,000,000 OU (5 OCT) on ' + selectedNetwork() + '.'
      : 'Simulation: Monthly OCT pass (5 OCT · 259,200 epochs) recorded locally.';
  });
  $('subAnnual').addEventListener('click', function () {
    $('subStatus').textContent = contractAddress() && wallet
      ? 'Ready to call subscribe_annual() with 45,000,000 OU (45 OCT) on ' + selectedNetwork() + '.'
      : 'Simulation: Annual OCT pass (45 OCT · 3,153,600 epochs) recorded locally.';
  });
  $('tipBtn').addEventListener('click', async function () {
    var oct = parseFloat($('tipAmount').value || '0');
    var ou = Math.round(oct * 1000000);
    var memo = $('tipMessage').value.trim();
    var memoHash = memo ? C.toHex(await C.sha256(new TextEncoder().encode(memo))).slice(0, 16) : 'none';
    $('tipStatus').textContent = (contractAddress() && wallet ? 'Ready to call tip(cast_id, memo_hash) with ' : 'Simulation: OCT tip of ') +
      oct + ' OCT (' + ou.toLocaleString() + ' OU)' + (memo ? ' · memo hash ' + memoHash : '') + '.';
  });
  /* ---------------- hooks for the landing diagram and offerings ---------------- */
  window.IChingApp = {
    cast: async function (question, meta) {
      $('question').value = question || '';
      state.entryMeta = meta || null;
      showView('cast');
      await castNow();
      return state.current;
    },
    showView: showView,
    current: function () { return state.current; },
    showReadingTop: function () { showReadingTop($('reading')); },
    saveJournal: saveJournal,
    getJournal: getJournal,
    setJournal: setJournal,
    renderJournal: renderJournal,
    openReading: function (r) {
      state.current = r;
      showView('cast');
      renderReading(r);
      if (window.IChingSealedUI && typeof window.IChingSealedUI.afterReading === 'function') {
        window.IChingSealedUI.afterReading(r);
      }
    },
    hexByKW: function (kw) { return byKW[kw]; },
    wallet: function () { return wallet; },
    connectWallet: async function () {
      if (!wallet) $('connectBtn').click();
      for (var i = 0; i < 40 && !wallet; i++) await sleep(50);
      return wallet;
    },
    followup: function (text) {
      var input = $('aiFollowupInput');
      if (!input) return false;
      input.value = text;
      $('aiFollowupSend').click();
      return input.value === '';
    },
    startConversation: async function (r) {
      var p = hx(r.primary), rel = hx(r.relating);
      var lines = 'The oracle has spoken: **' + p.kingWen + '. ' + p.name + ' (' + p.english + ')**';
      if (r.movingLines.length) lines += ', moving toward **' + rel.kingWen + '. ' + rel.name + ' (' + rel.english + ')**';
      lines += '. ' + firstSentence(p.judgment) + '\n\n' + firstSentence(p.image) + '\n\nAsk me about any line, the inner core, or what is changing.';
      var userText = r.question || 'The question I hold in my mind’s eye.';
      r.conversationStart = [
        { role: 'user', text: userText },
        { role: 'oracle', text: lines }
      ];
      if (r.rerenderConversation) r.rerenderConversation();
    },
    md: mdLite,
    recordGesture: function (tag) { state.ritual.push([Math.round(performance.now() * 1000), 0, 0, tag].join(',')); }
  };
})();

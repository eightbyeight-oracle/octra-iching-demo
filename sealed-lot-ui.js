/* Sealed Lot UI controller: First-run story, Sealed unseal step, Ask-once (Hexagram 4),
   Public Recheck verifier, Private memory patterns, Check-in loop, Voice playback,
   Live AI endpoint bridge, and the About hero Fu Xi ring. */
(function () {
  'use strict';
  var C = window.IChingCore;
  var FHE = window.IChingFHE;
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ---------------- 1. First-run story (once, skippable) ---------------- */
  function initFirstRun() {
    var ov = $('firstRunOverlay');
    if (!ov) return;
    var seen = false;
    try { seen = localStorage.getItem('iching.firstRunSeen') === '1'; } catch (e) {}
    var hasDeepLink = window.location.search.indexOf('recheck=') >= 0 || window.location.hash === '#recheck' || window.location.hash === '#about';
    if (!seen && !hasDeepLink) ov.hidden = false;

    function dismiss() {
      ov.hidden = true;
      try { localStorage.setItem('iching.firstRunSeen', '1'); } catch (e) {}
    }
    if ($('firstRunBegin')) $('firstRunBegin').addEventListener('click', dismiss);
    if ($('firstRunStory')) $('firstRunStory').addEventListener('click', function () {
      dismiss();
      document.body.classList.remove('landing-active');
      if (window.IChingApp) window.IChingApp.showView('about');
    });
  }

  /* ---------------- 2. Sealed Lot Unseal Overlay ---------------- */
  function awaitOpen(meta) {
    return new Promise(function (resolve) {
      var ov = $('sealedLotOverlay');
      if (!ov) { resolve(); return; }
      var active = (meta.witnesses || []).filter(function (w) { return w.status !== 'unavailable'; });
      var lines = [];
      lines.push('<strong>Seal:</strong> <code>' + esc((meta.sealId || '').slice(0, 24)) + '\u2026</code>');
      lines.push('<strong>Witnesses (' + active.length + '):</strong> ' + active.map(function (w) { return esc(w.id) + ' (' + esc(w.status) + ')'; }).join(', '));
      if (meta.fheMeta) {
        lines.push('<strong>Encrypted compute:</strong> ' + esc(meta.fheMeta.engine) + ' · ' + esc(meta.fheMeta.security) +
          ' (encrypt ' + meta.fheMeta.timingsMs.encrypt + ' ms, eval ' + meta.fheMeta.timingsMs.homomorphicEval + ' ms)');
        lines.push('<strong>Ciphertext digest:</strong> <code>' + esc(meta.fheMeta.digests.ctDiff.slice(0, 24)) + '\u2026</code>');
      } else {
        lines.push('<strong>Compute:</strong> deterministic witness-disagreement fallback');
      }
      if (meta.fallbackUsed) {
        lines.push('<em>Note: external witnesses were offline, so this cast used the local offline fallback.</em>');
      }
      $('sealedLotMeta').innerHTML = lines.join('<br />');
      ov.hidden = false;

      var btn = $('openSealedLotBtn');
      function onOpen() {
        btn.removeEventListener('click', onOpen);
        ov.hidden = true;
        resolve();
      }
      btn.addEventListener('click', onOpen);
    });
  }

  /* ---------------- 3. Ask-Once Rule (Hexagram 4) ---------------- */
  async function checkAskOnce(qfp, question) {
    if (!qfp || !window.IChingApp) return null;
    var journal = window.IChingApp.getJournal() || [];
    var match = null;
    for (var i = 0; i < journal.length; i++) {
      var item = journal[i];
      if (!item || !item.questionFingerprint) continue;
      if (item.questionFingerprint === qfp) {
        // Also confirm homomorphically on BFV ciphertexts when available
        if (FHE && typeof FHE.homomorphicEqualHex === 'function') {
          try {
            var ok = await FHE.homomorphicEqualHex(qfp, item.questionFingerprint);
            if (ok) { match = item; break; }
          } catch (e) { match = item; break; }
        } else {
          match = item; break;
        }
      }
    }
    if (!match) return null;

    var ov = $('askOnceOverlay');
    if (!ov) return null;
    var h = window.IChingApp.hexByKW(match.primaryKingWen);
    $('askOnceText').textContent = 'You already asked "' + question + '" on ' +
      new Date(match.timestamp).toLocaleDateString() + ', and received #' +
      match.primaryKingWen + (h ? ' ' + h.modern.name : '') +
      '. In the I Ching tradition (Hexagram 4), the first consultation stands.';
    ov.hidden = false;

    return new Promise(function (resolve) {
      var viewBtn = $('askOnceViewBtn');
      var closeBtn = $('askOnceCloseBtn');
      function cleanup() {
        viewBtn.removeEventListener('click', onView);
        closeBtn.removeEventListener('click', onClose);
        ov.hidden = true;
      }
      function onView() {
        cleanup();
        document.body.classList.remove('landing-active');
        window.IChingApp.openReading(match);
        resolve(match);
      }
      function onClose() {
        cleanup();
        resolve(match);
      }
      viewBtn.addEventListener('click', onView);
      closeBtn.addEventListener('click', onClose);
    });
  }

  /* ---------------- 4. Voice Playback (speechSynthesis) ---------------- */
  function voiceEnabled() {
    var opt = $('voiceSpeakOpt');
    if (opt) return !!opt.checked;
    try { return localStorage.getItem('iching.voiceSpeak') === '1'; } catch (e) { return false; }
  }

  function speakText(text) {
    if (!window.speechSynthesis || !text) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 0.94;
      u.pitch = 0.98;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function stopSpeaking() {
    if (window.speechSynthesis) try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  /* ---------------- 5. After Reading: Memory patterns, Receipt, Check-in, Voice, Live AI ---------------- */
  function afterReading(r) {
    var el = $('reading');
    if (!el || !r) return;

    // Remove previous injected blocks if re-rendering
    el.querySelectorAll('.sl-injected').forEach(function (n) { n.remove(); });

    // A. Private memory pattern notice
    var journal = window.IChingApp ? window.IChingApp.getJournal() : [];
    var patterns = C.detectMemoryPatterns(journal, r);
    if (patterns.length) {
      var note = document.createElement('div');
      note.className = 'memory-note sl-injected';
      note.innerHTML = '<strong>Private memory:</strong> ' + patterns.map(esc).join(' ');
      el.insertBefore(note, el.firstChild);
    }

    // B. Voice playback button + auto-speak if enabled or spoken question
    var h = window.IChingApp ? window.IChingApp.hexByKW(r.primaryKingWen) : null;
    var spokenSummary = h ? ('Hexagram ' + h.kingWen + ', ' + h.modern.name + '. ' + h.modern.essence + ' ' + h.modern.reading) : '';
    var voiceBar = document.createElement('div');
    voiceBar.className = 'row sl-injected';
    voiceBar.style.margin = '0.75rem 0';
    voiceBar.innerHTML = '<button type="button" class="ghost" id="slSpeakBtn">Speak reading aloud</button>' +
      '<button type="button" class="ghost" id="slStopSpeakBtn" hidden>Stop voice</button>';
    el.insertBefore(voiceBar, el.children[patterns.length ? 1 : 0]);
    var spkBtn = $('slSpeakBtn'), stopBtn = $('slStopSpeakBtn');
    spkBtn.addEventListener('click', function () {
      speakText(spokenSummary);
      stopBtn.hidden = false;
    });
    stopBtn.addEventListener('click', function () {
      stopSpeaking();
      stopBtn.hidden = true;
    });
    if (voiceEnabled() || (r.entryMeta && r.entryMeta.entry === 'hold')) {
      speakText(spokenSummary);
      stopBtn.hidden = false;
    }

    // C. Cast Receipt card (no question text!)
    if (r.receipt) {
      var rc = document.createElement('section');
      rc.className = 'receipt-card sl-injected';
      var recheckUrl = window.location.origin + window.location.pathname + '?recheck=' + C.encodeReceiptParam(r.receipt);
      var fheLine = r.fhe
        ? 'Encrypted compute: ' + esc(r.fhe.engine) + ' (' + esc(r.fhe.security) + ', decrypt ' + (r.fhe.decryptMs || 0) + ' ms)'
        : 'Deterministic witness-disagreement derivation';
      rc.innerHTML =
        '<h3>Sealed Lot cast receipt</h3>' +
        '<p class="hint">Seal <code>' + esc(r.receipt.sealId.slice(0, 24)) + '\u2026</code> · ' + fheLine + '. Contains no question text.</p>' +
        '<div class="row">' +
          '<button type="button" class="ghost" id="slCopyReceiptBtn">Copy receipt JSON</button>' +
          '<button type="button" class="ghost" id="slCopyLinkBtn">Copy recheck link</button>' +
          '<button type="button" class="primary" id="slOpenRecheckBtn">Recheck now</button>' +
        '</div>';
      el.appendChild(rc);

      $('slCopyReceiptBtn').addEventListener('click', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(r.receipt, null, 2));
      });
      $('slCopyLinkBtn').addEventListener('click', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(recheckUrl);
      });
      $('slOpenRecheckBtn').addEventListener('click', function () {
        openRecheckWithReceipt(r.receipt);
      });
    }

    // D. Close the loop: Check-in date (default 3 days) & outcome note
    var ci = document.createElement('section');
    ci.className = 'checkin-card sl-injected';
    var dateVal = (r.checkInAt || new Date(Date.now() + 3 * 86400000).toISOString()).slice(0, 10);
    ci.innerHTML =
      '<h3>Close the loop</h3>' +
      '<p class="hint">Stored privately on this device. Choose when the oracle should ask how this reading played out.</p>' +
      '<div class="row" style="margin-bottom:.6rem"><label>Check-in date <input type="date" id="slCheckInDate" value="' + esc(dateVal) + '" /></label>' +
      '<button type="button" class="ghost" id="slSaveDateBtn">Update date</button></div>' +
      '<label class="field"><span>What happened? (optional outcome note)</span>' +
      '<textarea id="slOutcomeNote" rows="2" placeholder="Record how the situation unfolded\u2026">' + esc(r.outcomeNote || '') + '</textarea></label>' +
      '<button type="button" class="ghost" id="slSaveOutcomeBtn">Save outcome privately</button>';
    el.appendChild(ci);

    $('slSaveDateBtn').addEventListener('click', function () {
      var d = $('slCheckInDate').value;
      if (!d) return;
      r.checkInAt = new Date(d + 'T12:00:00Z').toISOString();
      window.IChingApp.saveJournal(r);
      checkDueCheckIns();
    });
    $('slSaveOutcomeBtn').addEventListener('click', function () {
      r.outcomeNote = $('slOutcomeNote').value.trim();
      r.outcomeRecordedAt = new Date().toISOString();
      window.IChingApp.saveJournal(r);
      checkDueCheckIns();
    });

    // E. Optional Live AI Endpoint call (if user configured Hono server URL)
    maybeCallOracleEndpoint(r);
  }

  /* ---------------- 6. Due Check-In Banner ---------------- */
  function checkDueCheckIns() {
    var banner = $('checkinBanner');
    if (!banner || !window.IChingApp) return;
    var journal = window.IChingApp.getJournal() || [];
    var now = Date.now();
    var due = journal.find(function (item) {
      return item && item.checkInAt && !item.outcomeNote && Date.parse(item.checkInAt) <= now;
    });
    if (!due) {
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }
    var h = window.IChingApp.hexByKW(due.primaryKingWen);
    banner.hidden = false;
    banner.innerHTML =
      '<h3>Check-in on your earlier reading</h3>' +
      '<p>You drew <strong>#' + due.primaryKingWen + (h ? ' ' + esc(h.modern.name) : '') + '</strong>' +
      (due.question ? ' for "' + esc(due.question) + '"' : '') + '. What happened?</p>' +
      '<textarea id="ciBannerInput" rows="2" placeholder="Write what unfolded (stays on this device)\u2026"></textarea>' +
      '<div class="row">' +
        '<button type="button" class="primary" id="ciBannerSave">Save outcome</button>' +
        '<button type="button" class="ghost" id="ciBannerView">Open reading</button>' +
        '<button type="button" class="ghost" id="ciBannerSnooze">Remind in 3 days</button>' +
      '</div>';

    $('ciBannerSave').addEventListener('click', function () {
      due.outcomeNote = $('ciBannerInput').value.trim() || 'Reviewed';
      due.outcomeRecordedAt = new Date().toISOString();
      window.IChingApp.saveJournal(due);
      checkDueCheckIns();
    });
    $('ciBannerView').addEventListener('click', function () {
      document.body.classList.remove('landing-active');
      window.IChingApp.openReading(due);
    });
    $('ciBannerSnooze').addEventListener('click', function () {
      due.checkInAt = new Date(Date.now() + 3 * 86400000).toISOString();
      window.IChingApp.saveJournal(due);
      checkDueCheckIns();
    });
  }

  /* ---------------- 7. Public Recheck View ---------------- */
  async function runRecheck(jsonText) {
    var out = $('recheckOutput');
    if (!out) return;
    out.innerHTML = '<p class="hint">Verifying commitments, beacon signature, and line derivation\u2026</p>';
    try {
      var receipt = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
      var res = await C.verifySealedLotReceipt(receipt);
      var listHtml = res.checks.map(function (c) {
        return '<li>' + (c.ok ? '[PASS] ' : '[FAIL] ') + esc(c.name) + (c.note ? ' — ' + esc(c.note) : '') + '</li>';
      }).join('');
      var pH = res.recomputed && window.IChingApp ? window.IChingApp.hexByKW(res.recomputed.analysis.primaryKingWen) : null;
      var relH = res.recomputed && res.recomputed.analysis.hasChanges && window.IChingApp ? window.IChingApp.hexByKW(res.recomputed.analysis.relatingKingWen) : null;
      var heading = res.ok
        ? 'Verified: nothing was altered. Recomputed #' + res.recomputed.analysis.primaryKingWen + (pH ? ' ' + esc(pH.modern.name) : '') +
          (relH ? ' changing to #' + relH.kingWen + ' ' + esc(relH.modern.name) : '') + '.'
        : 'Verification failed: ' + esc(res.errors.join('; '));
      out.innerHTML = '<div class="' + (res.ok ? 'recheck-ok' : 'recheck-fail') + '">' +
        '<strong>' + heading + '</strong>' +
        '<ul class="recheck-list">' + listHtml + '</ul></div>';
    } catch (e) {
      out.innerHTML = '<div class="recheck-fail"><strong>Could not parse receipt:</strong> ' + esc(e.message) + '</div>';
    }
  }

  function openRecheckWithReceipt(receipt) {
    document.body.classList.remove('landing-active');
    if (window.IChingApp) window.IChingApp.showView('recheck');
    if ($('recheckInput')) $('recheckInput').value = JSON.stringify(receipt, null, 2);
    runRecheck(receipt);
  }

  function initRecheck() {
    if ($('recheckBtn')) $('recheckBtn').addEventListener('click', function () {
      runRecheck($('recheckInput').value);
    });
    if ($('recheckLoadLastBtn')) $('recheckLoadLastBtn').addEventListener('click', function () {
      var j = window.IChingApp ? window.IChingApp.getJournal() : [];
      var latest = j.find(function (x) { return x && x.receipt; });
      if (!latest) { $('recheckOutput').innerHTML = '<p class="hint">No Sealed Lot receipts in your journal yet.</p>'; return; }
      $('recheckInput').value = JSON.stringify(latest.receipt, null, 2);
      runRecheck(latest.receipt);
    });
    if ($('recheckClearBtn')) $('recheckClearBtn').addEventListener('click', function () {
      $('recheckInput').value = '';
      $('recheckOutput').innerHTML = '';
    });

    // Handle ?recheck=<base64url> or #recheck or #about on load
    var params = new URLSearchParams(window.location.search);
    var recParam = params.get('recheck');
    if (recParam) {
      try {
        var decoded = C.decodeReceiptParam(recParam);
        openRecheckWithReceipt(decoded);
      } catch (e) {
        document.body.classList.remove('landing-active');
        if (window.IChingApp) window.IChingApp.showView('recheck');
        if ($('recheckOutput')) $('recheckOutput').innerHTML = '<div class="recheck-fail">Invalid recheck link.</div>';
      }
    } else if (window.location.hash === '#recheck') {
      document.body.classList.remove('landing-active');
      if (window.IChingApp) window.IChingApp.showView('recheck');
    } else if (window.location.hash === '#about') {
      document.body.classList.remove('landing-active');
      if (window.IChingApp) window.IChingApp.showView('about');
    }
  }

  /* ---------------- 8. Live AI Oracle Endpoint (Hono server wiring) ---------------- */
  function initOracleEndpoint() {
    var inp = $('oracleEndpointInput');
    var consent = $('memoryConsentOpt');
    var saveBtn = $('saveOracleEndpointBtn');
    var status = $('oracleEndpointStatus');
    try {
      if (inp) inp.value = window.ICHING_ORACLE_API_URL || localStorage.getItem('iching.oracleApiUrl') || '';
      if (consent) consent.checked = localStorage.getItem('iching.memoryConsent') === '1';
    } catch (e) {}
    if (saveBtn) saveBtn.addEventListener('click', function () {
      try {
        localStorage.setItem('iching.oracleApiUrl', (inp.value || '').trim());
        localStorage.setItem('iching.memoryConsent', consent && consent.checked ? '1' : '0');
        if (status) status.textContent = inp.value.trim() ? 'Saved. New readings will consult this endpoint.' : 'Cleared. Using local on-device composer.';
      } catch (e) {}
    });
  }

  async function maybeCallOracleEndpoint(r) {
    var url = window.ICHING_ORACLE_API_URL || '';
    var includeMem = false;
    try {
      if (!url) url = localStorage.getItem('iching.oracleApiUrl') || '';
      includeMem = localStorage.getItem('iching.memoryConsent') === '1';
    } catch (e) {}
    if (!url || !/^https?:\/\//i.test(url)) return;
    var p = window.IChingApp.hexByKW(r.primaryKingWen);
    var rel = r.hasChanges ? window.IChingApp.hexByKW(r.relatingKingWen) : null;
    var payload = {
      question: r.question || '',
      primaryKingWen: r.primaryKingWen,
      relatingKingWen: r.hasChanges ? r.relatingKingWen : null,
      movingLines: r.movingLines.map(function (i) { return i + 1; }),
      modernTexts: {
        primary: p ? p.modern : null,
        relating: rel ? rel.modern : null
      },
      memorySummary: includeMem ? C.detectMemoryPatterns(window.IChingApp.getJournal(), r).join(' ') : undefined,
      history: []
    };
    try {
      var res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) return;
      var data = await res.json();
      if (data && data.reply && $('aiOut')) $('aiOut').textContent = data.reply;
    } catch (e) { /* silent fallback to on-device composer */ }
  }

  /* ---------------- 9. About Story Hero Ring (distinct 64 hexagrams) ---------------- */
  function drawAboutRing() {
    var svg = $('aboutRingSvg');
    if (!svg || !C || !C.fuxiCircle) return;
    var ns = 'http://www.w3.org/2000/svg';
    var ring = C.fuxiCircle();
    var cx = 210, cy = 210, rInner = 148, rOuter = 194;
    var g = document.createElementNS(ns, 'g');
    // Subtle center circle & taiji motif
    var bg = document.createElementNS(ns, 'circle');
    bg.setAttribute('cx', cx); bg.setAttribute('cy', cy); bg.setAttribute('r', 124);
    bg.setAttribute('fill', 'none'); bg.setAttribute('stroke', '#0000db'); bg.setAttribute('stroke-opacity', '0.28'); bg.setAttribute('stroke-width', '1.5');
    g.appendChild(bg);

    ring.forEach(function (item, idx) {
      var angle = (item.angleDeg - 90) * Math.PI / 180;
      var grp = document.createElementNS(ns, 'g');
      var tx = cx + Math.cos(angle) * ((rInner + rOuter) / 2);
      var ty = cy + Math.sin(angle) * ((rInner + rOuter) / 2);
      grp.setAttribute('transform', 'translate(' + tx.toFixed(1) + ',' + ty.toFixed(1) + ') rotate(' + item.angleDeg.toFixed(2) + ')');
      var col = (idx === 0 || idx === 32) ? '#0000db' : (idx % 8 === 0 ? '#0000db' : 'currentColor');
      for (var line = 0; line < 6; line++) {
        var yang = (item.figure >> line) & 1;
        var y = 14 - line * 5.2;
        if (yang) {
          var rect = document.createElementNS(ns, 'rect');
          rect.setAttribute('x', -4.2); rect.setAttribute('y', y.toFixed(1));
          rect.setAttribute('width', 8.4); rect.setAttribute('height', 2.1);
          rect.setAttribute('fill', col);
          grp.appendChild(rect);
        } else {
          var r1 = document.createElementNS(ns, 'rect');
          r1.setAttribute('x', -4.2); r1.setAttribute('y', y.toFixed(1)); r1.setAttribute('width', 3.4); r1.setAttribute('height', 2.1); r1.setAttribute('fill', col);
          var r2 = document.createElementNS(ns, 'rect');
          r2.setAttribute('x', 0.8); r2.setAttribute('y', y.toFixed(1)); r2.setAttribute('width', 3.4); r2.setAttribute('height', 2.1); r2.setAttribute('fill', col);
          grp.appendChild(r1); grp.appendChild(r2);
        }
      }
      g.appendChild(grp);
    });
    svg.innerHTML = '';
    svg.appendChild(g);

    if ($('storyCastCta')) $('storyCastCta').addEventListener('click', function () {
      document.body.classList.add('landing-active');
    });
    if ($('storyRecheckCta')) $('storyRecheckCta').addEventListener('click', function () {
      if (window.IChingApp) window.IChingApp.showView('recheck');
    });
  }

  /* ---------------- 10. Voice toggle persistence ---------------- */
  function initVoiceOpt() {
    var opt = $('voiceSpeakOpt');
    if (!opt) return;
    try { opt.checked = localStorage.getItem('iching.voiceSpeak') === '1'; } catch (e) {}
    opt.addEventListener('change', function () {
      try { localStorage.setItem('iching.voiceSpeak', opt.checked ? '1' : '0'); } catch (e) {}
      if (!opt.checked) stopSpeaking();
    });
  }

  window.IChingSealedUI = {
    awaitOpen: awaitOpen,
    checkAskOnce: checkAskOnce,
    afterReading: afterReading,
    checkDueCheckIns: checkDueCheckIns,
    openRecheckWithReceipt: openRecheckWithReceipt
  };

  /* First-run story disabled: the diagram is always the first screen; About lives in the corner menu. */
  initVoiceOpt();
  initOracleEndpoint();
  initRecheck();
  drawAboutRing();
  checkDueCheckIns();
})();

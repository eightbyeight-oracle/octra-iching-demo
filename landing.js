/* Landing diagram and entry flow: tap to cast, hold to speak, swipe to write.
   Offerings (free casts, packs, Keeper, kept readings, offerings bowl) live here too,
   and never appear before the oracle has given something. */
(function () {
  'use strict';
  var C = window.IChingCore;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---------------- the diagram ---------------- */
  function diagramDefs() {
    return '<defs>' +
      // Soft directional drop shadow (top-left light -> bottom-right shadow), applied once to the ring group
      '<filter id="hexTileShadow" x="-12%" y="-12%" width="128%" height="128%">' +
        '<feDropShadow dx="1.8" dy="3.2" stdDeviation="2.1" flood-color="var(--diagram-shadow, rgba(0,0,120,0.28))" flood-opacity="1"/>' +
      '</filter>' +
      // Deep soft floor shadow for the domed taijitu disc (no per-frame heavy blur; lightweight single primitive)
      '<radialGradient id="discFloorShadow" cx="50%" cy="50%" r="50%">' +
        '<stop offset="55%" stop-color="var(--disc-shadow, rgba(0,0,90,0.30))"/>' +
        '<stop offset="82%" stop-color="var(--disc-shadow-mid, rgba(0,0,90,0.12))"/>' +
        '<stop offset="100%" stop-color="rgba(0,0,90,0)"/>' +
      '</radialGradient>' +
      // Domed specular highlight (top-left light source)
      '<radialGradient id="domeSpecular" cx="33%" cy="28%" r="68%">' +
        '<stop offset="0%" stop-color="rgba(255,255,255,0.44)"/>' +
        '<stop offset="32%" stop-color="rgba(255,255,255,0.14)"/>' +
        '<stop offset="68%" stop-color="rgba(0,0,60,0.03)"/>' +
        '<stop offset="100%" stop-color="rgba(0,0,50,0.28)"/>' +
      '</radialGradient>' +
      // Subtle bevel sheen for raised hexagram tiles
      '<linearGradient id="tileBevel" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" stop-color="var(--tile-hi, #2d38ff)"/>' +
        '<stop offset="45%" stop-color="var(--tile-mid, #0000db)"/>' +
        '<stop offset="100%" stop-color="var(--tile-lo, #00009e)"/>' +
      '</linearGradient>' +
      // Inset eye bevel (reverse gradient so dots read as gently recessed)
      '<radialGradient id="eyeInsetDark" cx="65%" cy="68%" r="65%">' +
        '<stop offset="0%" stop-color="rgba(255,255,255,0.28)"/>' +
        '<stop offset="65%" stop-color="rgba(0,0,40,0)"/>' +
        '<stop offset="100%" stop-color="rgba(0,0,40,0.34)"/>' +
      '</radialGradient>' +
      '<radialGradient id="eyeInsetLight" cx="65%" cy="68%" r="65%">' +
        '<stop offset="0%" stop-color="rgba(255,255,255,0.55)"/>' +
        '<stop offset="60%" stop-color="rgba(0,0,120,0.04)"/>' +
        '<stop offset="100%" stop-color="rgba(0,0,120,0.28)"/>' +
      '</radialGradient>' +
      '<clipPath id="taijiClip"><circle cx="400" cy="400" r="118"/></clipPath>' +
    '</defs>';
  }

  function taijitu(cx, cy, r) {
    // Classic taijitu as a gently domed disc with top-left directional highlight, floor shadow, and slightly inset eyes.
    var s = '<g class="taiji">';
    // Soft directional floor shadow shifted down-right (light source top-left)
    s += '<ellipse cx="' + (cx + 10) + '" cy="' + (cy + 16) + '" rx="' + (r * 1.12) + '" ry="' + (r * 1.12) + '" fill="url(#discFloorShadow)" class="tj-shadow"/>';
    s += '<g clip-path="url(#taijiClip)">';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" class="tj-yang"/>';
    s += '<path class="tj-yin" d="M ' + cx + ' ' + (cy - r) +
      ' A ' + r + ' ' + r + ' 0 0 1 ' + cx + ' ' + (cy + r) +
      ' A ' + (r / 2) + ' ' + (r / 2) + ' 0 0 1 ' + cx + ' ' + cy +
      ' A ' + (r / 2) + ' ' + (r / 2) + ' 0 0 0 ' + cx + ' ' + (cy - r) + ' Z"/>';
    // Domed specular & edge curvature overlay across the disc
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="url(#domeSpecular)" pointer-events="none"/>';
    // Slightly inset eyes (base + inner shadow rim)
    s += '<circle cx="' + cx + '" cy="' + (cy - r / 2) + '" r="' + (r / 7) + '" class="tj-yin"/>';
    s += '<circle cx="' + cx + '" cy="' + (cy - r / 2) + '" r="' + (r / 7) + '" fill="url(#eyeInsetDark)" pointer-events="none"/>';
    s += '<circle cx="' + cx + '" cy="' + (cy + r / 2) + '" r="' + (r / 7) + '" class="tj-yang"/>';
    s += '<circle cx="' + cx + '" cy="' + (cy + r / 2) + '" r="' + (r / 7) + '" fill="url(#eyeInsetLight)" pointer-events="none"/>';
    s += '</g>';
    // Crisp top-left rim sheen + subtle disc rim
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" class="tj-rim"/>';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 1.5) + '" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.2" pointer-events="none"/>';
    return s + '</g>';
  }

  function hexagramGlyph(figure, w, lineH, gap) {
    // Orient each glyph radially with the bottom line toward the centre; subtle top highlight edge gives raised-tile bevel.
    var s = '';
    var total = 6 * lineH + 5 * gap;
    for (var i = 0; i < 6; i++) {
      var yang = (figure >> i) & 1;
      var y = total / 2 - lineH - i * (lineH + gap);
      if (yang) {
        s += '<rect class="hex-bar" x="' + (-w / 2) + '" y="' + y + '" width="' + w + '" height="' + lineH + '" rx="1.1"/>';
        s += '<rect class="hex-bevel" x="' + (-w / 2 + 0.6) + '" y="' + (y + 0.45) + '" width="' + (w - 1.2) + '" height="1.15" rx="0.5"/>';
      } else {
        var seg = w * 0.38;
        s += '<rect class="hex-bar" x="' + (-w / 2) + '" y="' + y + '" width="' + seg + '" height="' + lineH + '" rx="1.1"/>';
        s += '<rect class="hex-bevel" x="' + (-w / 2 + 0.5) + '" y="' + (y + 0.45) + '" width="' + (seg - 1.0) + '" height="1.15" rx="0.5"/>';
        s += '<rect class="hex-bar" x="' + (w / 2 - seg) + '" y="' + y + '" width="' + seg + '" height="' + lineH + '" rx="1.1"/>';
        s += '<rect class="hex-bevel" x="' + (w / 2 - seg + 0.5) + '" y="' + (y + 0.45) + '" width="' + (seg - 1.0) + '" height="1.15" rx="0.5"/>';
      }
    }
    return s;
  }

  function buildDiagram() {
    var svg = $('diagram');
    var cx = 400, cy = 400;
    var ring = C.fuxiCircle();
    var s = diagramDefs();
    s += '<circle class="ring-guide" cx="400" cy="400" r="387"/>';
    s += '<circle class="ring-guide inner" cx="400" cy="400" r="296"/>';
    s += '<g class="hex-ring" filter="url(#hexTileShadow)">';
    ring.forEach(function (h) {
      var a = h.angleDeg; // 0 at top, clockwise
      var pure = h.figure === 63 || h.figure === 0;
      s += '<g class="hex' + (pure ? ' pure' : '') + '" data-kw="' + h.kingWen + '" data-pos="' + h.position + '" data-fuxi="' + h.fuxiValue + '" transform="rotate(' + a + ' 400 400) translate(400 58)">' +
        hexagramGlyph(h.figure, 21, 6, 4.6) + '</g>';
    });
    s += '</g>';
    s += '<g class="pulse-rings"><circle cx="400" cy="400" r="150"/><circle cx="400" cy="400" r="180"/><circle cx="400" cy="400" r="210"/></g>';
    s += taijitu(cx, cy, 118);
    svg.innerHTML = s;
  }

  /* ---------------- offerings ledger (local mirror of IChingOracle.aml rules) ---------------- */
  var OU = 1000000;
  var PRICES = Object.assign({
    freeCasts: 3,            // first casts ever, owner-configurable onchain
    castFeeOct: 64,          // placeholder, owner-adjustable
    pack100Oct: 5120,        // placeholder, 20% off
    pack1000Oct: 38400,      // placeholder, 40% off
    keeperMonthOct: 640,     // placeholder
    keeperYearOct: 6400,     // placeholder
    keepReadingOct: 1,       // placeholder mint price
    keeperKeepDiscount: 0.5,
    freeFollowups: 3
  }, window.ICHING_PRICES || {});
  var LKEY = 'iching.offerings';
  function ledger() {
    var d = { freeUsed: 0, credits: 0, keeperUntil: 0, kept: {}, tips: [], wallet: null, followups: {} };
    try { return Object.assign(d, JSON.parse(localStorage.getItem(LKEY) || '{}')); } catch (e) { return d; }
  }
  function saveLedger(l) { try { localStorage.setItem(LKEY, JSON.stringify(l)); } catch (e) {} }
  function isKeeper(l) { return l.keeperUntil > Date.now(); }
  function freeRemaining(l) { return Math.max(0, PRICES.freeCasts - l.freeUsed); }
  // Order: Keeper, then free cast, then prepaid credit, then fee.
  function nextSource(l) {
    if (isKeeper(l)) return 'keeper';
    if (freeRemaining(l) > 0) return 'free';
    if (l.credits > 0) return 'credit';
    return 'fee';
  }
  function consumeCast(l) {
    var src = nextSource(l);
    if (src === 'free') l.freeUsed++;
    if (src === 'credit') l.credits--;
    saveLedger(l);
    return src;
  }
  function offerSummary() {
    var l = ledger();
    var parts = [];
    if (isKeeper(l)) parts.push('Keeper · unlimited casts');
    else {
      var f = freeRemaining(l);
      parts.push(f + ' free cast' + (f === 1 ? '' : 's') + ' left');
      if (l.credits) parts.push(l.credits + ' cast credit' + (l.credits === 1 ? '' : 's'));
    }
    $('cornerOffer').textContent = parts.join(' · ');
  }

  // Lazy wallet: only requested at the first payment or keeping.
  async function ensureWallet() {
    var l = ledger();
    if (l.wallet) return l.wallet;
    var w = await window.IChingApp.connectWallet();
    l = ledger(); l.wallet = w || 'local'; saveLedger(l);
    return l.wallet;
  }

  /* ---------------- entry flow ---------------- */
  var landing = $('landing');
  var wrap = $('diagramWrap');
  var pending = null; // gesture waiting on an offering choice
  var paidFlag = false;
  var busy = false;

  function showLanding() {
    resetChatSheet();
    landing.hidden = false;
    document.body.classList.add('landing-active');
    closeChat();
    offerSummary();
  }
  function hideLanding() {
    if (conversation) resetChatSheet();
    clearTimeout(closeTimer);
    $('chatSheet').classList.remove('open');
    $('chatSheet').hidden = true;
    landing.classList.remove('chat-open');
    landing.hidden = true;
    document.body.classList.remove('landing-active');
  }
  function status(t) { $('landingStatus').textContent = t || ''; }

  async function beginCast(question, meta, paidOnce) {
    if (busy) return;
    var l = ledger();
    var src = paidOnce ? 'paid' : nextSource(l);
    if (src === 'fee') {
      pending = { question: question, meta: meta };
      openOffer();
      return;
    }
    busy = true;
    consumeCast(l);
    meta = meta || {};
    meta.cost = src;
    window.IChingApp.recordGesture('entry:' + (meta.entry || 'tap') + ':' + Math.round(meta.holdMs || 0));
    status('Gathering the oracle’s light…');
    try {
      var r = await window.IChingApp.cast(question || '', meta);
      hideLanding();
      status('');
      if (r) {
        window.IChingApp.showReadingTop();
        r.entry = meta;
        afterReading(r);
        if (meta.entry === 'chat') await continueConversation(r);
      }
    } catch (e) {
      hideLanding();
      status('');
      throw e;
    } finally {
      busy = false;
      offerSummary();
    }
  }

  /* ----- pointer gestures ----- */
  var down = null, holdTimer = null, holding = false, recorder = null, audioChunks = [], recognition = null, transcript = '';
  var HOLD_MS = 450, SWIPE_PX = 48;

  function startHold() {
    holding = true;
    wrap.classList.add('listening');
    status('Listening… release to cast');
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
    startAudio();
  }
  async function startAudio() {
    audioChunks = []; transcript = '';
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder) {
      try {
        var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!holding) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = function (e) { if (e.data && e.data.size) audioChunks.push(e.data); };
        recorder._stream = stream;
        recorder.start();
      } catch (e) { recorder = null; }
    }
    // Optional transcription, off by default: some browsers send audio to a cloud speech service.
    var opt = $('voiceTranscribeOpt');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (opt && opt.checked && SR) {
      try {
        recognition = new SR();
        recognition.interimResults = false;
        recognition.onresult = function (e) { transcript = Array.prototype.map.call(e.results, function (r) { return r[0].transcript; }).join(' ').trim(); };
        recognition.start();
      } catch (e) { recognition = null; }
    }
  }
  async function stopAudio() {
    var blobHash = '';
    if (recorder) {
      var rec = recorder; recorder = null;
      await new Promise(function (res) { rec.onstop = res; try { rec.stop(); } catch (e) { res(); } setTimeout(res, 800); });
      if (rec._stream) rec._stream.getTracks().forEach(function (t) { t.stop(); });
      if (audioChunks.length) {
        var buf = await new Blob(audioChunks).arrayBuffer();
        blobHash = C.toHex(await C.sha256(buf));
      }
      audioChunks = [];
    }
    if (recognition) { try { recognition.stop(); } catch (e) {} recognition = null; await new Promise(function (r) { setTimeout(r, 250); }); }
    return blobHash;
  }


  /* ---------------- unified gesture classifiers (diagram + entry sheet) ---------------- */
  function classifyDiagramSwipe(dx, dy, dtMs, threshold) {
    var thr = threshold || 48;
    var dt = Math.max(1, dtMs || 1);
    var adx = Math.abs(dx), ady = Math.abs(dy);
    // Swipe UP, LEFT, or RIGHT opens text entry; swipe DOWN does not.
    if (ady >= adx * 0.7 && dy < 0) {
      if (-dy >= thr || (-dy >= 28 && (-dy / dt) >= 0.45)) return 'open-entry';
    }
    if (adx >= ady * 0.7 && adx > 0) {
      if (adx >= thr || (adx >= 28 && (adx / dt) >= 0.45)) return 'open-entry';
    }
    return 'none';
  }

  function classifyEntrySwipe(opts) {
    if (!opts || opts.hasSelection) return 'none';
    var dx = opts.dx || 0, dy = opts.dy || 0, dt = Math.max(1, opts.dtMs || 1);
    var inInput = !!opts.startedInInput;
    var minDist = inInput ? 64 : 44;
    var velDist = inInput ? 40 : 28;
    var minVel = inInput ? 0.55 : 0.35;
    var adx = Math.abs(dx), ady = Math.abs(dy);
    if (adx >= ady) {
      if (adx >= minDist || (adx >= velDist && (adx / dt) >= minVel)) return 'send';
      return 'none';
    }
    if (dy < 0) {
      if (inInput && opts.inputCanScrollDown) return 'none';
      if (-dy >= minDist || (-dy >= velDist && (-dy / dt) >= minVel)) return 'send';
      return 'none';
    }
    if (dy > 0) {
      if (inInput && (opts.inputScrollTop || 0) > 2) return 'none';
      if (dy >= minDist || (dy >= velDist && (dy / dt) >= minVel)) return 'dismiss';
      return 'none';
    }
    return 'none';
  }

  window.IChingGestures = {
    classifyDiagramSwipe: classifyDiagramSwipe,
    classifyEntrySwipe: classifyEntrySwipe
  };

  var touchActive = false;
  function diagramStart(x, y, id) {
    down = { x: x, y: y, t: performance.now(), id: id, moved: false };
    holding = false;
    holdTimer = setTimeout(function () { if (down && !down.moved) startHold(); }, HOLD_MS);
  }
  function diagramMove(x, y) {
    if (!down) return;
    var dx = x - down.x, dy = y - down.y;
    if (Math.hypot(dx, dy) > 10 && !holding) down.moved = true;
    window.IChingApp.recordGesture('m' + Math.round(x) + ',' + Math.round(y));
  }
  async function diagramEnd(x, y) {
    if (!down) return;
    clearTimeout(holdTimer);
    var d = down; down = null;
    var dx = x - d.x, dy = y - d.y;
    var held = performance.now() - d.t;
    if (holding) {
      holding = false;
      wrap.classList.remove('listening');
      status('The question is received.');
      if (navigator.vibrate) try { navigator.vibrate([10, 30, 10]); } catch (err) {}
      var voiceHash = await stopAudio();
      var q = transcript || '';
      status('');
      beginCast(q, { entry: 'hold', holdMs: held, voiceHash: voiceHash, voiceStoredLocally: true, transcribed: !!q });
      return;
    }
    if (classifyDiagramSwipe(dx, dy, held, SWIPE_PX) === 'open-entry') {
      if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) {}
      openChat();
      return;
    }
    if (Math.hypot(dx, dy) >= SWIPE_PX) {
      // Swipe down on diagram: ignore (neither cast nor open)
      return;
    }
    if (navigator.vibrate) try { navigator.vibrate(10); } catch (err) {}
    beginCast('', { entry: 'tap', holdMs: held });
  }
  wrap.addEventListener('pointerdown', function (e) {
    if (touchActive || (e.button !== undefined && e.button !== 0)) return;
    try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    diagramStart(e.clientX, e.clientY, e.pointerId);
  });
  wrap.addEventListener('pointermove', function (e) {
    if (touchActive) return;
    diagramMove(e.clientX, e.clientY);
  });
  wrap.addEventListener('pointerup', function (e) {
    if (touchActive) return;
    diagramEnd(e.clientX, e.clientY);
  });
  wrap.addEventListener('pointercancel', function () { clearTimeout(holdTimer); down = null; holding = false; wrap.classList.remove('listening'); });
  wrap.addEventListener('touchstart', function (e) {
    if (!e.touches || !e.touches.length) return;
    touchActive = true;
    var t = e.touches[0];
    diagramStart(t.clientX, t.clientY, t.identifier);
  }, { passive: true });
  wrap.addEventListener('touchmove', function (e) {
    if (!e.touches || !e.touches.length) return;
    var t = e.touches[0];
    diagramMove(t.clientX, t.clientY);
  }, { passive: true });
  wrap.addEventListener('touchend', function (e) {
    var t = (e.changedTouches && e.changedTouches[0]) || null;
    if (t) diagramEnd(t.clientX, t.clientY);
    setTimeout(function () { touchActive = false; }, 350);
  });
  wrap.addEventListener('touchcancel', function () { clearTimeout(holdTimer); down = null; holding = false; wrap.classList.remove('listening'); touchActive = false; });
  wrap.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ----- keyboard ----- */
  var spaceDown = 0, spaceHold = null, spaceHolding = false;
  wrap.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); beginCast('', { entry: 'tap', keyboard: true }); }
    else if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      if (e.repeat) return;
      spaceDown = performance.now();
      spaceHold = setTimeout(function () { spaceHolding = true; startHold(); }, HOLD_MS);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); openChat(); }
  });
  wrap.addEventListener('keyup', async function (e) {
    if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      clearTimeout(spaceHold);
      var held = performance.now() - spaceDown;
      if (spaceHolding) {
        spaceHolding = false;
        wrap.classList.remove('listening');
        var voiceHash = await stopAudio();
        var q = transcript || '';
        status('');
        beginCast(q, { entry: 'hold', holdMs: held, voiceHash: voiceHash, keyboard: true, transcribed: !!q });
      } else {
        beginCast('', { entry: 'tap', keyboard: true });
      }
    }
  });

  /* ----- chat sheet: one conversation from the first question through follow-ups ----- */
  var conversation = null;
  var closeTimer = null;
  var leadInitial = $('chatSheetLead').textContent;

  function setConversationExpanded(expanded) {
    var sheet = $('chatSheet');
    sheet.classList.toggle('collapsed', !expanded);
    $('chatSheetLog').hidden = !expanded;
    $('chatSheetToggle').setAttribute('aria-expanded', String(expanded));
    renderConversation();
  }

  function renderConversation() {
    if (!conversation) return;
    var r = conversation;
    var log = $('chatSheetLog');
    var turns = (r.conversationStart || []).concat(r.chatTurns || []);
    log.innerHTML = turns.map(function (t) {
      return '<div class="chat-msg ' + (t.role === 'user' ? 'user' : 'oracle') + '"><div class="chat-role"><span>' +
        (t.role === 'user' ? 'You' : 'Oracle') + '</span></div><div class="chat-body">' + window.IChingApp.md(t.text) + '</div></div>';
    }).join('');
    log.scrollTop = log.scrollHeight;
    var nudge = $('reading').querySelector('.keeper-nudge');
    var notice = $('chatSheetNotice');
    if (nudge && !isKeeper(ledger())) {
      notice.hidden = false;
      if (!notice.childNodes.length) {
        notice.innerHTML = '<p>The free conversation has run its course. Become a Keeper to continue speaking with the oracle.</p>' +
          '<button type="button" class="ghost" data-sheet-keeper="month">Keeper · ' + PRICES.keeperMonthOct + ' OCT a month</button> ' +
          '<button type="button" class="ghost" data-sheet-keeper="year">Keeper · ' + PRICES.keeperYearOct + ' OCT a year</button>';
        notice.querySelectorAll('button').forEach(function (b) {
          b.addEventListener('click', function () {
            var source = $('reading').querySelector('.keeper-nudge [data-k="' + b.dataset.sheetKeeper + '"]');
            if (source) source.click();
          });
        });
      }
    } else {
      notice.hidden = true;
      notice.innerHTML = '';
    }
  }

  function resetChatSheet() {
    var sheet = $('chatSheet');
    if (conversation) $('chatSheetInput').value = '';
    conversation = null;
    if (sheet.parentNode !== landing) landing.insertBefore(sheet, $('offerSheet'));
    sheet.classList.remove('continued', 'collapsed');
    document.body.classList.remove('conversation-docked');
    $('chatSheetLog').hidden = true;
    $('chatSheetLog').innerHTML = '';
    $('chatSheetNotice').hidden = true;
    $('chatSheetNotice').innerHTML = '';
    $('chatContinuedHead').hidden = true;
    $('chatSheetLead').hidden = false;
    $('chatSheetLead').textContent = leadInitial;
    $('chatSheetInput').placeholder = 'The question in your mind’s eye…';
    $('chatSheetInput').setAttribute('aria-label', 'Your question');
    $('chatSheetClose').hidden = false;
  }

  async function continueConversation(r) {
    await window.IChingApp.startConversation(r);
    conversation = r;
    var sheet = $('chatSheet');
    clearTimeout(closeTimer);
    document.body.appendChild(sheet);
    sheet.classList.add('continued');
    document.body.classList.add('conversation-docked');
    $('chatContinuedHead').hidden = false;
    $('chatSheetLead').hidden = true;
    $('chatSheetClose').hidden = true;
    $('chatSheetInput').placeholder = 'Continue the conversation…';
    $('chatSheetInput').setAttribute('aria-label', 'Continue the conversation');
    sheet.setAttribute('aria-label', 'Your conversation with the oracle');
    var ai = $('reading').querySelector('.ai');
    var bowl = ai && ai.querySelector('.offering-bowl');
    if (bowl) bowl.classList.add('shown');
    sheet.classList.remove('open');
    sheet.hidden = false;
    // Keep the reading itself visible; the same chat waits at the bottom, ready to continue.
    setConversationExpanded(!window.matchMedia || !matchMedia('(max-width: 700px)').matches);
    requestAnimationFrame(function () { sheet.classList.add('open'); });
  }

  function openChat() {
    var sheet = $('chatSheet');
    clearTimeout(closeTimer);
    if (conversation) resetChatSheet();
    sheet.setAttribute('aria-label', 'Write your question');
    sheet.hidden = false;
    requestAnimationFrame(function () { sheet.classList.add('open'); });
    landing.classList.add('chat-open');
    setTimeout(function () { $('chatSheetInput').focus({ preventScroll: true }); }, 350);
  }
  function closeChat() {
    var sheet = $('chatSheet');
    clearTimeout(closeTimer);
    if (conversation) { setConversationExpanded(false); return; }
    sheet.classList.remove('open');
    landing.classList.remove('chat-open');
    closeTimer = setTimeout(function () { sheet.hidden = true; }, 300);
  }
  $('chatSheetClose').addEventListener('click', closeChat);
  $('chatSheetToggle').addEventListener('click', function () {
    setConversationExpanded($('chatSheet').classList.contains('collapsed'));
  });
  $('chatSheetInput').addEventListener('focus', function () {
    if (conversation && $('chatSheet').classList.contains('collapsed')) setConversationExpanded(true);
  });
  $('chatSheetInput').addEventListener('keydown', function (e) {
    if (conversation && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $('chatSheetForm').requestSubmit();
    }
  });
  $('chatSheetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('chatSheetInput').value.trim();
    if (conversation) {
      if (!q) return;
      setConversationExpanded(true);
      window.IChingApp.followup(q);
      var blocked = !!$('reading').querySelector('.keeper-nudge');
      if (!blocked) $('chatSheetInput').value = '';
      renderConversation();
      return;
    }
    $('chatSheetInput').value = '';
    beginCast(q, { entry: 'chat', mindEye: !q });
  });

  document.addEventListener('iching:chat', function () { if (conversation) renderConversation(); });
  document.addEventListener('iching:reading', function (e) {
    if (conversation && e.detail !== conversation) {
      resetChatSheet();
      $('chatSheet').hidden = true;
      $('chatSheet').classList.remove('open');
    }
  });

  // Entry view gestures: swipe UP / LEFT / RIGHT casts (same as send arrow, including empty); swipe DOWN dismisses.
  (function () {
    var sheet = $('chatSheet');
    var start = null;
    var sheetTouch = false;

    function hasActiveSelection(el) {
      if (el && el.tagName === 'TEXTAREA') {
        try { if (el.selectionStart !== el.selectionEnd) return true; } catch (e) {}
      }
      var sel = window.getSelection ? String(window.getSelection()) : '';
      return sel.length > 0;
    }

    function beginSheetGesture(x, y, target) {
      if (target && target.closest && target.closest('#chatSheetLog, #chatSheetNotice, button, a')) {
        start = null;
        return;
      }
      var inInput = !!(target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT'));
      start = { x: x, y: y, t: performance.now(), inInput: inInput, target: target };
    }

    function endSheetGesture(x, y) {
      if (!start) return;
      var s = start; start = null;
      if (conversation) {
        // In continued conversation drawer, only swipe down outside log closes
        if (!s.inInput && (y - s.y) > 60) closeChat();
        return;
      }
      var ta = $('chatSheetInput');
      var canScrollDown = false, scrollTop = 0;
      if (s.inInput && ta) {
        scrollTop = ta.scrollTop || 0;
        canScrollDown = (ta.scrollHeight - ta.clientHeight - scrollTop) > 2;
      }
      var action = classifyEntrySwipe({
        dx: x - s.x,
        dy: y - s.y,
        dtMs: performance.now() - s.t,
        startedInInput: s.inInput,
        hasSelection: hasActiveSelection(s.target),
        inputCanScrollDown: canScrollDown,
        inputScrollTop: scrollTop
      });
      if (action === 'send') {
        if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) {}
        var q = ta ? ta.value.trim() : '';
        if (ta) ta.value = '';
        window.IChingApp.recordGesture('s' + Math.round(x - s.x) + ',' + Math.round(y - s.y));
        beginCast(q, { entry: 'chat-swipe', mindEye: !q, swipeDx: Math.round(x - s.x), swipeDy: Math.round(y - s.y) });
      } else if (action === 'dismiss') {
        closeChat();
      }
    }

    sheet.addEventListener('pointerdown', function (e) {
      if (sheetTouch || (e.button !== undefined && e.button !== 0)) return;
      beginSheetGesture(e.clientX, e.clientY, e.target);
    });
    sheet.addEventListener('pointerup', function (e) {
      if (sheetTouch) return;
      endSheetGesture(e.clientX, e.clientY);
    });
    sheet.addEventListener('pointercancel', function () { start = null; });
    sheet.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      sheetTouch = true;
      var t = e.touches[0];
      beginSheetGesture(t.clientX, t.clientY, e.target);
    }, { passive: true });
    sheet.addEventListener('touchend', function (e) {
      var t = (e.changedTouches && e.changedTouches[0]) || null;
      if (t) endSheetGesture(t.clientX, t.clientY);
      setTimeout(function () { sheetTouch = false; }, 350);
    });
    sheet.addEventListener('touchcancel', function () { start = null; sheetTouch = false; });

    // Keyboard: Enter (without Shift) sends/casts; Escape dismisses
    $('chatSheetInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('chatSheetForm').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeChat();
      }
    });
  })();

  /* ----- offering choice (only after free casts and credits are gone) ----- */
  function fmt(n) { return n.toLocaleString() + ' OCT'; }
  function openOffer() {
    $('offerFeePrice').textContent = fmt(PRICES.castFeeOct);
    $('offerPack100').textContent = fmt(PRICES.pack100Oct) + ' · 100 casts';
    $('offerPack1000').textContent = fmt(PRICES.pack1000Oct) + ' · 1000 casts';
    $('offerMonth').textContent = fmt(PRICES.keeperMonthOct) + ' a month · unlimited casts';
    $('offerYear').textContent = fmt(PRICES.keeperYearOct) + ' a year · unlimited casts';
    $('offerStatus').textContent = '';
    $('offerSheet').hidden = false;
  }
  $('offerClose').addEventListener('click', function () { $('offerSheet').hidden = true; pending = null; });
  document.querySelectorAll('.offer-choice').forEach(function (b) {
    b.addEventListener('click', async function () {
      var kind = b.dataset.offer;
      $('offerStatus').textContent = 'Opening your Octra wallet…';
      await ensureWallet();
      var l = ledger();
      if (kind === 'fee') paidFlag = true;
      if (kind === 'pack100') l.credits += 100;
      if (kind === 'pack1000') l.credits += 1000;
      if (kind === 'month') l.keeperUntil = Date.now() + 30 * 86400000;
      if (kind === 'year') l.keeperUntil = Date.now() + 365 * 86400000;
      saveLedger(l);
      $('offerSheet').hidden = true;
      offerSummary();
      var p = pending; pending = null;
      if (p) beginCast(p.question, p.meta, paidFlag);
      paidFlag = false;
    });
  });

  /* ---------------- after the reading: keep, offering bowl, follow-ups ---------------- */
  function readingSvgCard(r) {
    var e = r.entropy || {};
    var lines = r.lines.map(function (l, i) {
      var y = 170 - i * 22, yang = l.value === 7 || l.value === 9, moving = l.value === 6 || l.value === 9;
      var rv = l.value === 6 ? 7 : l.value === 9 ? 8 : l.value, ry = rv === 7 || rv === 9;
      function bar(x, yy, isYang, color) {
        return isYang ? "<rect x='" + x + "' y='" + yy + "' width='110' height='10' rx='2' fill='" + color + "'/>"
          : "<rect x='" + x + "' y='" + yy + "' width='46' height='10' rx='2' fill='" + color + "'/><rect x='" + (x + 64) + "' y='" + yy + "' width='46' height='10' rx='2' fill='" + color + "'/>";
      }
      return bar(40, y, yang, moving ? '#0000db' : '#0000db') + bar(240, y, ry, '#0000db');
    }).join('');
    return "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 260'><rect width='400' height='260' rx='12' fill='#ffffff' stroke='#d4c7b0'/>" +
      "<text x='24' y='34' font-family='serif' font-size='16' fill='#0000db'>OCTRA I CHING ORACLE · " + esc(new Date(r.createdAt).toISOString().slice(0, 10)) + "</text>" +
      "<text x='40' y='58' font-family='sans-serif' font-size='11' fill='#6b6256'>PRIMARY #" + r.primaryKingWen + "</text><text x='240' y='58' font-family='sans-serif' font-size='11' fill='#6b6256'>RELATING #" + r.relatingKingWen + "</text>" +
      lines + "<text x='24' y='232' font-family='monospace' font-size='9' fill='#0000db'>SEAL " + esc((e.commitment || e.seed || '').slice(0, 32)) + (e.beacon ? ' · BEACON ROUND ' + e.beacon.round : '') + "</text></svg>";
  }

  function keptMetadata(r, tokenId) {
    var e = r.entropy || {};
    // Public card data only. The question, its fingerprint and any voice are never included.
    return {
      name: 'I Ching reading · ' + r.primaryKingWen + (r.movingLines.length ? ' → ' + r.relatingKingWen : ''),
      tokenId: tokenId,
      primary: r.primaryKingWen,
      relating: r.relatingKingWen,
      nuclear: r.nuclearKingWen,
      lines: r.lines.map(function (l) { return l.value; }),
      date: r.createdAt,
      proof: { scheme: e.scheme || null, commitment: e.commitment || null, seed: e.seed || null, drandRound: e.beacon ? e.beacon.round : null },
      svg: readingSvgCard(r)
    };
  }

  function afterReading(r) {
    var reading = $('reading');
    if (!reading || reading.querySelector('.offering-row')) return;
    var row = document.createElement('div');
    row.className = 'offering-row';
    row.innerHTML =
      '<button class="keep-seal" id="keepBtn" title="Keep this reading"><span class="keep-seal-mark" aria-hidden="true">藏</span><span class="keep-seal-label">Keep this reading</span></button>' +
      '<div class="keep-detail" id="keepDetail" hidden></div>';
    reading.appendChild(row);
    row.classList.add('settled');

    $('keepBtn').addEventListener('click', async function () {
      var l = ledger();
      var detail = $('keepDetail');
      if (l.kept[r.id]) { detail.hidden = false; detail.innerHTML = keptHTML(l.kept[r.id]); return; }
      await ensureWallet();
      l = ledger();
      var price = isKeeper(l) ? PRICES.keepReadingOct * (1 - PRICES.keeperKeepDiscount) : PRICES.keepReadingOct;
      var tokenId = Object.keys(l.kept).length + 1;
      var meta = keptMetadata(r, tokenId);
      l.kept[r.id] = { owner: l.wallet, priceOct: price, meta: meta };
      saveLedger(l);
      detail.hidden = false;
      detail.innerHTML = keptHTML(l.kept[r.id]);
      row.classList.add('kept');
    });

    // offering bowl at the end of the conversation
    var ai = reading.querySelector('.ai');
    if (ai && !ai.querySelector('.offering-bowl')) ai.appendChild(bowlEl(r));

    // follow-up gating: first interpretation + 3 follow-ups free
    var send = $('aiFollowupSend');
    if (send) {
      send.addEventListener('click', function (ev) {
        var l = ledger();
        var input = $('aiFollowupInput');
        if (!input || !input.value.trim()) return;
        var used = l.followups[r.id] || 0;
        if (!isKeeper(l) && used >= PRICES.freeFollowups) {
          ev.stopImmediatePropagation();
          showKeeperNudge(r);
          return;
        }
        l.followups[r.id] = used + 1; saveLedger(l);
        setTimeout(function () { var b = reading.querySelector('.offering-bowl'); if (b) b.classList.add('shown'); }, 600);
      }, true);
    }
  }

  function keptHTML(k) {
    return '<div class="kept-card">' + k.meta.svg + '<p class="hint">Kept in your wallet' + (k.owner ? ' · ' + esc(String(k.owner).slice(0, 12)) : '') + ' · ' + k.priceOct + ' OCT. The card holds the hexagrams, the date and the cast proof, never your question.</p></div>';
  }

  function bowlEl(r) {
    var b = document.createElement('div');
    b.className = 'offering-bowl';
    b.innerHTML = '<button class="bowl-btn" aria-expanded="false"><span class="bowl-icon" aria-hidden="true">◠</span> Leave an offering</button>' +
      '<div class="bowl-panel" hidden><p class="hint">If the reading served you, you may leave something in the bowl.</p>' +
      '<div class="bowl-amts"><button data-oct="1">1 OCT</button><button data-oct="8">8 OCT</button><button data-oct="64">64 OCT</button><input type="number" min="0" step="1" placeholder="other" class="bowl-custom" /></div>' +
      '<button class="primary bowl-send">Place the offering</button><p class="hint bowl-status"></p></div>';
    b.querySelector('.bowl-btn').addEventListener('click', function () {
      var p = b.querySelector('.bowl-panel'); p.hidden = !p.hidden; this.setAttribute('aria-expanded', String(!p.hidden));
    });
    var chosen = 1;
    b.querySelectorAll('.bowl-amts button').forEach(function (x) {
      x.addEventListener('click', function () { chosen = parseFloat(x.dataset.oct); b.querySelectorAll('.bowl-amts button').forEach(function (y) { y.classList.toggle('active', y === x); }); });
    });
    b.querySelector('.bowl-send').addEventListener('click', async function () {
      var custom = parseFloat(b.querySelector('.bowl-custom').value);
      var amt = custom > 0 ? custom : chosen;
      await ensureWallet();
      var l = ledger(); l.tips.push({ reading: r.id, oct: amt, at: new Date().toISOString() }); saveLedger(l);
      b.querySelector('.bowl-status').textContent = 'Your offering of ' + amt + ' OCT rests in the bowl. Thank you.';
    });
    return b;
  }

  function showKeeperNudge(r) {
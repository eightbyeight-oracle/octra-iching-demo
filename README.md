# Octra I Ching demo

A static browser prototype of an I Ching oracle designed for Octra.

- Tap the circle to cast.
- Press and hold to speak a question; release to cast.
- Swipe across the circle to write a question and continue the conversation after the reading.

Keyboard: Enter casts, holding Space records, and Arrow Up opens the chat.

Casts combine quantum randomness from TRNG.info, a future drand quicknet round, the visitor's gesture, and a hash of the question. The oracle's default replies are generated locally in the browser.

This demo is not deployed to Octra. Wallet connections, payments, cast packs, subscriptions, and keeping a reading are simulated.

## Run locally

Serve this directory with any static web server, for example `python3 -m http.server 8000`, and open http://localhost:8000/.

## Text and credits

The I Ching text is edited from James Legge's translation, *The Yi King*, Sacred Books of the East, vol. XVI (Oxford, 1882), which is in the public domain. Legge's parenthetical interpolations have been removed or folded into the sentences, and obvious scanning errors corrected.

The bundled drand signature verification code uses [@noble/curves](https://github.com/paulmillr/noble-curves), MIT License, copyright 2022 Paul Miller.

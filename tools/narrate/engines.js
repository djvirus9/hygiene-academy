'use strict';
const { execFileSync } = require('node:child_process');

// Each engine: synth(text, wavOrAiffPath). Pluggable; add more here.
// "say" is macOS-only and meant for PLACEHOLDER audio during development. Its output must not be
// shipped to schools without checking the voice licence (see docs/provenance.md).
const engines = {
  say: {
    ext: 'aiff',
    synth(text, out) { execFileSync('say', ['-v', process.env.NARRATE_VOICE || 'Lekha', '-o', out, text]); },
  },
  // Piper: set PIPER_MODEL to a Hindi .onnx voice, piper must be on PATH.
  piper: {
    ext: 'wav',
    synth(text, out) {
      execFileSync('piper', ['--model', process.env.PIPER_MODEL, '--output_file', out], { input: text });
    },
  },
};

module.exports = { engines };

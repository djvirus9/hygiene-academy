'use strict';
const fs = require('node:fs');
const path = require('node:path');

/** List narratable clips of one module folder: { rel, text }. */
function collectClips(moduleDir) {
  const clips = [];
  const mod = JSON.parse(fs.readFileSync(path.join(moduleDir, 'module.json'), 'utf8'));
  for (const it of mod.items || []) {
    if (it.type === 'reading' && it.audio && it.audio.hi && it.text && it.text.hi) clips.push({ rel: it.audio.hi, text: it.text.hi });
    if (it.type === 'quiz') {
      const q = JSON.parse(fs.readFileSync(path.join(moduleDir, it.file), 'utf8'));
      for (const x of q.questions || []) {
        if (x.audio && x.audio.hi && x.text && x.text.hi) clips.push({ rel: x.audio.hi, text: x.text.hi });
        if (x.audioExplanation && x.audioExplanation.hi && x.explanation && x.explanation.hi) clips.push({ rel: x.audioExplanation.hi, text: x.explanation.hi });
      }
    }
  }
  return clips;
}

module.exports = { collectClips };

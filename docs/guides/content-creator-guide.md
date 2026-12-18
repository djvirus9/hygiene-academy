# Content creator guide

Content is plain files under `content/<class>/<module-folder>/`. No code changes are needed.

1. Copy `content/class-4/module-01-clean-hands` as a starting point and edit `module.json` and `quiz.json`. Hindi text is required everywhere; English is optional but recommended.
2. Question types: `single`, `truefalse`, `multi`, `image`, `scenario`, `sequence`. Single, truefalse, image and scenario need exactly one correct option. Sequence options need `order` 1..n.
3. Games are JSON files in `content/games/` (type `order-steps`). Reference one with `{ "type": "game", "gameId": "<file name>" }`.
4. Generate narration: `npm run narrate` (needs `ffmpeg` and a TTS engine; see `tools/narrate/engines.js`). Only clips whose Hindi text changed are regenerated.
5. Check: `npm run content:validate` prints each problem and how to fix it.
6. Keep `status` as `draft` until an educator and a health reviewer have approved the module. Then fill in the `review` block and set `published`. Schools only see `published` modules.
7. Record the licence of every new image, font, voice and model in `docs/provenance.md`.

## Packs
- Build: `npm run pack:build -- <packId> <version> out.zip [contentDir] [class-4/module-01-clean-hands ...]`. The source is validated first and a bad source is refused.
- Check a pack without installing it: `npm run pack:import -- out.zip <targetContentDir>` (dry run). Add `--apply` to install.
- In the app: Teacher area, Packs and results. Every file is checked against its SHA-256, the content validator runs on a staging copy, and only then are folders swapped in. A failure changes nothing. Modules a teacher made themselves are never overwritten by a pack.
- Teacher-made lessons (`"source": "teacher"` in `module.json`) may omit narration, thumbnail, captions and the review block. Packs for schools should come from reviewed `published` content only.

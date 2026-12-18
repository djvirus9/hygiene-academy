# ADR-007 Narration

Status: Accepted

## Context

## Decision

Pre-rendered mono MP3 at about 64 kbps, central AudioService. TTS engine undecided (open decision O1.2).

## Consequences

Open: TTS engine and voice. `tools/narrate` has two adapters: `say` (macOS Hindi voice, **placeholder only**, redistribution not cleared) and `piper` (set `PIPER_MODEL`). A listening test with native Hindi speakers must decide before release.

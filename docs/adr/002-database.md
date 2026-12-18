# ADR-002 Database

Status: Accepted

## Context

## Decision

SQLite via better-sqlite3 in main process only; WAL, foreign keys, integrity check, numbered migrations, online backup API.

## Consequences

better-sqlite3 13.2.0 uses prebuilt N-API binaries for Windows, Linux and macOS, so no native rebuild is needed against Electron (`npmRebuild: false`). Verified by loading it in Node, in Electron, and in the packaged app. Windows and Linux installers were cross-built on macOS; the Windows build itself has not been run.

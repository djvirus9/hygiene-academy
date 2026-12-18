# Security review (T6.6)

Checked against ADR-004. Evidence is the automated test that proves it.

| Control | Result | Evidence |
|---|---|---|
| `nodeIntegration:false`, `contextIsolation:true`, `sandbox:true` | Yes | `src/main/window.js`; arch-check rule `no-node-integration`; e2e `shell.spec.js` (`require` and `process` undefined in the renderer) |
| No generic IPC bridge | Yes | preload exposes named methods only; `shell.spec.js` checks `window.api.invoke` is undefined and lists the namespaces |
| Strict CSP, no inline script | Yes | `shell.spec.js` injects an inline script and it does not run. Inline style attributes are also blocked, so views set styles through the CSSOM |
| Navigation and `window.open` blocked | Yes | `shell.spec.js` |
| DevTools disabled in production | Yes | `authoring.spec.js` ("production mode"): `openDevTools()` does not open |
| `app-media://` cannot leave the content roots | Yes | `tests/unit/config-logger-protocol.test.js` (encoded `..`, absolute paths, NUL) and `media.spec.js` in a real window |
| Every IPC handler validates input and returns the envelope | Yes | `tests/integration/ipc.test.js`; **fuzz test** `tests/integration/fuzz.test.js` sends about 5,000 junk and malformed inputs at every channel at three session levels (no session, student, admin). No handler throws, none returns `INTERNAL` or `DB_ERROR`, prototype pollution is not possible, and the database still passes `integrity_check` and `foreign_key_check` |
| Teacher methods unreachable without login | Yes | `teacher.test.js` (every teacher and backup channel returns `UNAUTHORIZED`, a student session is not enough); session expires after inactivity |
| Scoring cannot be forged | Yes | scoring is in the main process; `learning.test.js` rejects extra fields such as `score` |
| SQL parameterised | Yes | all statements use `?` or named parameters; the only template strings insert fixed column lists |
| Passwords and PINs | scrypt with per-secret salt; recovery key stored hashed | `passwords.js`, `teacher.test.js` |
| Login lockout | 5 wrong tries lock the username for 30 s; student PIN locks after 5 until a teacher resets it (survives restart) | tests above |
| Backups | optional AES-256-GCM, scrypt key; tampering or a wrong password fails cleanly; plain text is not visible in the file | `phase45.test.js` |
| Packs | zip entries are checked for traversal and size, every file must be listed and match its SHA-256, content is validated in staging before anything is copied, and a failed copy rolls back | `pack.test.js` |
| Imported media | checked by content (magic bytes, MP3 header), size limits; SVG with script, event handlers or `foreignObject` is refused | `phase45.test.js` |
| CSV export | cells starting with `=`, `+`, `-`, `@` are prefixed to stop spreadsheet formula injection | `teacher.test.js` |
| Network | no network calls in core code (arch-check rule `no-network`). The app works with the network disabled because it never uses it | arch-check |
| Dependencies | `npm audit --omit=dev`: 0 vulnerabilities in what ships. `npm audit` (all) reports a moderate `glob` advisory inside electron-builder's own toolchain, used only when building installers on the developer machine and not shipped. Dependabot is on | `npm audit` |

## Known limits

- The student session is trusted by selection (class, roll, optional picture PIN). There are no student passwords by design. Anyone at a shared PC can pick a roll number without a PIN.
- Backups are only as private as their USB stick. Use the password option.
- Electron and Chromium must be upgraded about quarterly. Dependabot opens the pull requests.

# ADR-013 Target hardware and budget

Status: Accepted

## Context

## Decision

Windows 10 64-bit, 4 GB RAM, dual-core, 1024x768. Cold start <=8 s, idle <=300 MB, transitions <=200 ms, install <=250 MB.

## Consequences

## Measured (not a low-end PC)

| Where | Cold start to first screen | Idle memory, sum of all Electron processes |
|---|---|---|
| macOS, Apple silicon | 0.3 to 0.4 s | 370 to 425 MB |
| GitHub Actions, Ubuntu, xvfb (software rendering) | 0.65 s | 548 MB |

**The 300 MB idle-memory budget is not met.** Electron's own multi-process baseline (browser, renderer, network utility, GPU) is higher than that. Summing per-process working sets also counts shared pages more than once, so real use is lower, but this was not measured with a better tool. Tried without a useful gain: `--in-process-gpu` and lite JS mode (about 15 to 20 MB saved).

Open decision for the owner: (a) accept about 500 MB on PCs with 4 GB RAM and keep Electron, (b) raise the budget in this ADR, or (c) a much lighter shell. Measure on the slowest school PC first. The end-to-end test uses a 700 MB regression ceiling (`HA_MEM_CEILING_MB`), which is **not** the budget.

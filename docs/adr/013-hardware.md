# ADR-013 Target hardware and budget

Status: Accepted

## Context

## Decision

Windows 10 64-bit, 4 GB RAM, dual-core, 1024x768. Cold start <=8 s, idle <=300 MB, transitions <=200 ms, install <=250 MB.

## Consequences

## Measured (macOS, Apple silicon, dev machine; not a low-end PC)

Cold start to first screen about 0.4 s. Idle working set about 370 to 425 MB summed over all Electron processes, but macOS counts shared system frameworks in every process, so this figure overstates real use. The 300 MB budget is asserted in the end-to-end test only on Windows and Linux. **Measure on the slowest school PC before deployment.**

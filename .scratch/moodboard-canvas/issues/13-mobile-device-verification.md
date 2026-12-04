# 13 — Verify touch, pinch and 60fps on a real device

Status: ready-for-human

Mobile touch and pinch are implemented in
`src/components/moodboard/CameraRig.tsx` but have never been run on a physical
device, and the canvas's 60fps-on-mobile target has never been measured.

This ticket needs a human with a phone. It cannot be satisfied by browser
device emulation, which does not reproduce real touch behaviour or real GPU
limits.

## Do

1. Serve the dev server on the local network and open the board on a real
   phone.
2. Verify single-finger drag pans, two-finger pinch zooms, tap opens the detail
   overlay, and the filter bar and mode switch are usable at that size.
3. Measure frame rate during drag and pinch using the stats overlay (Shift+D)
   or remote device profiling, following
   `docs/testing/performance-monitoring-guide.md`.
4. Record the device, OS version, browser and the measured numbers in the
   ticket comments.

## Done when

- Drag, pinch and tap are confirmed working on at least one real phone.
- A frame-rate number is recorded against the 60fps target — including if it
  misses, in which case open a follow-up ticket rather than fixing it here.

## Comments

### 2026-12-04 closeout audit

Open for a maintainer with a physical phone. [CameraRig](../../../src/components/moodboard/CameraRig.tsx) implements touch drag and pinch. The [older performance benchmark](../../../docs/testing/performance-benchmark.md#known-performance-characteristics) lists 45–55 FPS on an iPhone 14 for the April configuration, without a current gesture run, phone OS, browser, or per-gesture measurements. The browser replay and mobile-sized parity captures do not supply those measurements. Test pan, pinch, tap, and controls on current production and record the device details and observed frame rate.

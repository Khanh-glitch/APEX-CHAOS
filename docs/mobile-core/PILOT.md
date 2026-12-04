# Mobile Core P1 — native Flick pilot

Baseline: 4f0c41d8e25927cd62895f9eef2d07b3db40bcf3. Branch only; not approved for production or mobile launch.

Run existing app with pnpm dev. Open app URL with `?apexMobileCore=flick`. Enter Bot Battle, choose NEWBOT, swipe the arena (desktop mouse drag also works). Normal A1/A2 buttons remain unchanged. Flick alters only native normalized heading. A real wall rebound after at least 130 world units displacement and 0.18 simulation seconds restores charge. Tap, long press, blocked/CC or paused gestures cost nothing. No flag means no active Flick. Local, Quest and Lab remain excluded. The canvas marker is temporary, not final portrait UI.

Tests: `node --test tests/mobile-core-flick.test.cjs`. Inspect `window.APEX_MOBILE_FLICK.snapshot()`; use existing `?apexPerf=1&apexMobileCore=flick` for comparative profiling. Controller tests passed in an isolated JS harness. Actual app build, real browser/device playtest, native skill integration and frame-time benchmark still required. No new RAF, engine, dependencies or assets. P2 chapter remains pending.

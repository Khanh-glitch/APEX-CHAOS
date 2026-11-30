# APEX CHAOS release candidate — 2026-11-30

Target: guest-first itch.io HTML5. This candidate improves production reliability, combat input, presentation stability, accessibility, and release integrity. It is not evidence of AAA production quality, complete content, or certification across all devices.

## Changes

- Impulse, perfect deflect, weapon clash and wall slam now call the canonical Fighter status API. Previously, the presentation could play while the intended push or stun was absent.
- Arena taps invert the displayed camera transform; held keyboard input clears between matches and cannot steer combat while typing, paused, or viewing results.
- Asset preparation uses independent subscribers to shared fetch/decode work. Cancelling one surface does not cancel another; immediate retries do not join abandoned work.
- Robot presentation ignores invalid or zero frame deltas before differentiating velocity. This prevents persistent NaN springs and failed impact drawing after pause/resume.
- Hunter image/derivation failures reject the real readiness promises instead of silently succeeding or leaving a pending load forever.
- BOT WAVE health indicators share the correct update scope, preventing its synchronous HUD installation from failing with an undefined health ratio.
- Asynchronous boot failures show a localized recovery screen. Engine loading, classic runtime loading, Home preparation and arena reveal have bounded deadlines. Waiting for the player's START gesture has no deadline.
- Reduced Motion controls live parallax, fighter swaps, sparks, transition beats and roster scrolling. Pause contains keyboard focus, isolates the background and restores focus on close. Pause controls emit one semantic sound per interaction.
- Keyboard START works while the boot door is sealed. Tutorial preference and help surfaces have explicit, reachable positioning and touch targets.
- Gold source integrity accepts Windows checkout line endings while preserving binary asset receipts. Web and portable builds have final SHA256 inventories; packaging verifies its input and preserves it unchanged.
- Battle HUD, Lucky Draw and arena materials resolve from the captured entry root on nested hosting. Legacy Wave/arena consumers share that same root.

## Repeatable checks

Use Node 22 and pnpm 9.15.9. CI performs installation, the regression suite, web build, portable packaging and inventory verification.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm verify:release
node tools/packItchPortable.mjs
pnpm verify:itch
node tools/createItchZip.mjs
pnpm exec playwright install chromium
pnpm test:browser
```

Regression coverage includes the real Fighter status integration, actual Robot Canvas rendering, fetch/decode cancellation races, runtime admission and cleanup, modal focus, live motion settings, audio event ownership, source receipts, and resource integrity.

The Playwright suite serves only the verified inventory under `/html/apex/`, rejects origin-root escapes, and exercises real controls with normal hit testing. It covers solo input/rendering, pause/focus, desktop-to-portrait layout, Vietnamese recovery with saved data preserved, Lucky Draw return without spending credits, and starting native BOT WAVE combat.

Browser acceptance should exercise root hosting and `/html/<id>/` hosting with a server that rejects origin-root escapes. Verify START with keyboard and pointer, tutorial choices, solo and local combat, touch aim, pause/resume/rematch/leave, results and rewards, BOT WAVE, settings persistence, and injected network failures. Inspect console and network failures rather than treating visible UI as sufficient proof.

## Publication gates still requiring product QA

- Playtest all available fighters and matchups, arenas, weapon combinations, difficulty settings and progression/reward loops over complete sessions. Corrected push/stun effects particularly need balance playtesting.
- Run device testing on physical Android/iOS hardware and current Chrome, Edge, Firefox and Safari. Desktop viewport emulation does not establish mobile GPU, memory, audio unlock or touch quality.
- Establish measured frame-time, memory and initial-download budgets on target hardware. Automated functional tests do not certify 60 FPS or sustained stability.
- Decide which locked/coming-soon surfaces belong in the release. Story, shop, upgrades and unavailable roster entries retain their existing product gates.
- Review final credits/licensing, store copy, screenshots, age/content declarations and support information before submitting the store build.

No store upload or public deployment is performed by the local packaging commands.

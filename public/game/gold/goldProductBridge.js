// ---------------------------------------------------------------------------
// APEX CHAOS — Gold product production bridge (runtime truth seam).
//
// Loaded by the Gold shell (/gold/shell.html) BEFORE the canonical shell
// script. This is the ONLY place the Gold surfaces touch production runtimes.
// The Gold donor surfaces stay canonical; this bridge supplies production
// truth underneath them and translates real production events into the
// canonical Gold HUD presentation callbacks (window.APEX_GOLD_HUD).
//
// Contracts implemented here (see docs/gold-ui/preload relocks):
//   · roster/credits/economy   — APEX_ARSENAL_SHELLS + APEX_ARSENAL_META
//   · match start               — the real product match entry
//                                 (startMatch → startArsenalBattleMode)
//   · battle presentation       — APEX_COMBAT_HUD projection + damage events
//   · ability presentation      — heroRegistry skill defs + AIL 'Cast' events
//   · music                     — owner Forward Drive theme (AV preload):
//                                 playhead preservation, global M mute,
//                                 tab-hidden pause, outside the battle graph
//   · arena ownership           — the live #game-canvas occupies the donor's
//                                 authored arena slot (same-document mount)
//
// Idempotent: every listener installs once and survives battle sessions.
// ---------------------------------------------------------------------------
(function apexGoldProductBridge() {
  'use strict';
  if (window.APEX_GOLD_PRODUCTION_BRIDGE === 'ready') return;
  window.APEX_GOLD_PRODUCTION_BRIDGE = 'ready';

  // ── canonical hero copy (Gold pack identity; ids are production ids) ─────
  // Canonical Gold shell keys ↔ production storage ids (productSurface.js
  // PLAYABLE_ROSTER_IDS; ICE displays as FROST, CRYSTAL as CRYSTALA).
  const GOLD_SHELL_KEY_BY_PRODUCTION_ID = {
    ROBOT: 'newbot', HUNTER: 'hunter', CRYSTAL: 'crystala',
    MAGNET: 'magnet', ICE: 'frost', MIRROR: 'mirror', BOXE: 'boxe', SHURI: 'shuri',
  };
  const PRODUCTION_ID_BY_SHELL_KEY = {
    newbot: 'ROBOT', hunter: 'HUNTER', crystala: 'CRYSTAL',
    magnet: 'MAGNET', frost: 'ICE', mirror: 'MIRROR', boxe: 'BOXE', shuri: 'SHURI',
  };
  // ── immutable Git art authority (R44 owner-playtest media manifest) ─────
  // Every URL below is a gitPath recorded in
  // docs/gold-ui/preload/OWNER_PLAYTEST_MEDIA_R44_MANIFEST.json — nothing is
  // inferred, fabricated or substituted. Production state MERGES into this
  // mapping (see rosterFromProduction); it never replaces it, so a state
  // projection can no longer drop a resolved Core Six art role.
  // MIRROR deliberately has NO static selected pose: its selected presentation
  // is the accepted opponent-derived/translucent mirror treatment, so
  // PICK_SELECTED_LARGE is absent by design and is never replaced by a broken
  // or placeholder image.
  const HERO_UI_ART_ROOT = '/assets/gold-ui/heroes/';
  const HERO_UI_ART_REVISION = (() => {
    try {
      const src = document.currentScript && document.currentScript.src;
      if (!src) return '';
      return new URL(src, window.location.href).searchParams.get('v') || '';
    } catch (error) { return ''; }
  })();
  function heroUiAsset(relativePath) {
    const url = HERO_UI_ART_ROOT + String(relativePath || '').replace(/^\/+/, '');
    return HERO_UI_ART_REVISION
      ? url + '?v=' + encodeURIComponent(HERO_UI_ART_REVISION)
      : url;
  }
  const HERO_UI_ART = {
    newbot: {
      portrait: heroUiAsset('newbot/pick_roster_cover.webp'),
      art: heroUiAsset('newbot/pick_selected_large.webp'),
      battleAvatar: heroUiAsset('newbot/battle_avatar.webp'),
      skillIcons: [
        heroUiAsset('newbot/skill_passive.webp'),
        heroUiAsset('newbot/skill_a1.webp'),
        heroUiAsset('newbot/skill_a2.webp'),
      ],
    },
    hunter: {
      portrait: heroUiAsset('hunter/pick_roster_cover.webp'),
      art: heroUiAsset('hunter/pick_selected_large.webp'),
      battleAvatar: heroUiAsset('hunter/battle_avatar.webp'),
      skillIcons: [
        heroUiAsset('hunter/skill_passive.webp'),
        heroUiAsset('hunter/skill_a1.webp'),
        heroUiAsset('hunter/skill_a2.webp'),
      ],
    },
    crystala: {
      portrait: heroUiAsset('crystala/pick_roster_cover.webp'),
      art: heroUiAsset('crystala/pick_selected_large.webp'),
      battleAvatar: heroUiAsset('crystala/battle_avatar.webp'),
      skillIcons: [
        heroUiAsset('crystala/skill_passive.webp'),
        heroUiAsset('crystala/skill_a1.webp'),
        heroUiAsset('crystala/skill_a2.webp'),
      ],
    },
    magnet: {
      portrait: heroUiAsset('magnet/pick_roster_cover.webp'),
      art: heroUiAsset('magnet/pick_selected_large.webp'),
      battleAvatar: heroUiAsset('magnet/battle_avatar.webp'),
      skillIcons: [
        heroUiAsset('magnet/skill_passive.webp'),
        heroUiAsset('magnet/skill_a1.webp'),
        heroUiAsset('magnet/skill_a2.webp'),
      ],
    },
    frost: {
      portrait: heroUiAsset('frost/pick_roster_cover.webp'),
      art: heroUiAsset('frost/pick_selected_large.webp'),
      battleAvatar: heroUiAsset('frost/battle_avatar.webp'),
      skillIcons: [
        heroUiAsset('frost/skill_passive.webp'),
        heroUiAsset('frost/skill_a1.webp'),
        heroUiAsset('frost/skill_a2.webp'),
      ],
    },
    shuri: {
      // Owner SHURI V5 art: dedicated full-body, cinematic cover and locked goggles.
      // Keep the battle Gold rig under shuri/source/ completely unchanged.
      portrait: '/assets/dictionary/heroes/shuri/cover.webp',
      art: '/assets/dictionary/heroes/shuri/standing.webp',
      battleAvatar: '/assets/dictionary/heroes/shuri/avatar.webp',
      skillIcons: [
        '/assets/dictionary/heroes/shuri/passive.webp',
        '/assets/dictionary/heroes/shuri/a1.webp',
        '/assets/dictionary/heroes/shuri/a2.webp',
      ],
    },
    boxe: {
      portrait: '/assets/dictionary/heroes/boxe/cover.webp',
      art: '/assets/dictionary/heroes/boxe/standing.webp',
      battleAvatar: '/assets/dictionary/heroes/boxe/avatar.webp',
      skillIcons: [
        '/assets/dictionary/heroes/boxe/passive.webp',
        '/assets/dictionary/heroes/boxe/a1.webp',
        '/assets/dictionary/heroes/boxe/a2.webp',
      ],
    },
    // Mirror: no PICK_SELECTED_LARGE by owner decision.
    mirror: {
      portrait: heroUiAsset('mirror/pick_roster_cover.webp'),
      battleAvatar: heroUiAsset('mirror/battle_avatar.webp'),
      skillIcons: [
        heroUiAsset('mirror/skill_passive.webp'),
        heroUiAsset('mirror/skill_a1.webp'),
        heroUiAsset('mirror/skill_a2.webp'),
      ],
    },
  };
  // Roles the manifest resolves for the current Core Six (mirror's selected
  // pose is intentionally absent — 5 roles, not 6).
  const HERO_UI_ART_ROLES = ['portrait', 'art', 'battleAvatar', 'skillIcons'];
  function heroUiArt(shellKey) {
    const art = HERO_UI_ART[shellKey];
    if (!art) return null;
    // Clone so a consumer can never mutate the immutable Git authority.
    const out = {};
    for (const role of HERO_UI_ART_ROLES) {
      if (Object.prototype.hasOwnProperty.call(art, role)) out[role] = Array.isArray(art[role]) ? art[role].slice() : art[role];
    }
    return out;
  }

  const GOLD_HERO_COPY = {
    newbot: { name: 'NEWBOT', tag: 'APEX COMBAT FRAME' },
    hunter: { name: 'HUNTER', tag: 'MANTIS ASSASSIN' },
    crystala: { name: 'CRYSTALA', tag: 'ANCIENT CRYSTAL ENTITY' },
    magnet: { name: 'MAGNET', tag: 'FIELD CONTROL UNIT' },
    frost: { name: 'FROST', tag: 'CRYO EDGE UNIT' },
    mirror: { name: 'MIRROR', tag: 'ECHO DUPLICATE' },
    boxe: { name: 'BOXE', tag: 'THE FIST OF DAWN' },
    shuri: { name: 'SHURI', tag: 'SCRAP ENGINEER' },
    black_hole: { name: 'BLACK HOLE', tag: 'NOT YET AWAKENED' },
    math_v2: { name: 'MATH V2', tag: 'NOT YET AWAKENED' },
    rubber: { name: 'RUBBER', tag: 'NOT YET AWAKENED' },
    time: { name: 'TIME', tag: 'NOT YET AWAKENED' },
    slime: { name: 'SLIME', tag: 'NOT YET AWAKENED' },
    sniper: { name: 'SNIPER', tag: 'NOT YET AWAKENED' },
  };
  // ONE accent per hero. These are FALLBACKS for the case where the shell
  // registry is not loaded yet; the live value is APEX_ARSENAL_SHELLS.typeFor()
  // -> the fighter type's own authored colour. CRYSTALA is violet because her
  // whole authored palette is violet (AMETHYST ramp, crystalaGoldV6.js); the
  // former #55bfff / engine #6ed3d8 were another hero's colour language and
  // showed up as soon as a crit/heavy slash or a rail plate took her accent.
  const FALLBACK_ACCENTS = {
    newbot: '#ff941f', hunter: '#96ca2d', crystala: '#a066f0',
    magnet: '#c7c5e9', frost: '#7ee8ff', mirror: '#e9e5df', boxe: '#ffac42', shuri: '#f16c41',
  };

  // Production-visible roster authority (2026-10-05): the Gold roster is
  // NEVER hard-capped to the Core Six. Every production-VISIBLE fighter is
  // published; playability/ownership stay production authority, and future
  // visible fighters present as LOCKED cards (fallback copy, no fake
  // mechanics) instead of being silently omitted.
  function productionVisibleIds() {
    const shells = window.APEX_ARSENAL_SHELLS;
    const read = (v) => {
      if (Array.isArray(v)) return v;
      if (typeof v === 'function') { try { return v() || []; } catch (e) { return []; } }
      return [];
    };
    if (shells) {
      const visible = read(shells.visibleIds);
      if (visible.length) return visible.map((id) => String(id).toUpperCase());
      const all = read(shells.ids);
      if (all.length) return all.map((id) => String(id).toUpperCase());
    }
    return [];
  }
  function productionPlayableIds() {
    const shells = window.APEX_ARSENAL_SHELLS;
    const read = (v) => {
      if (Array.isArray(v)) return v;
      if (typeof v === 'function') { try { return v() || []; } catch (e) { return []; } }
      return [];
    };
    if (shells) {
      const playable = read(shells.playableIds);
      if (playable.length) return new Set(playable.map((id) => String(id).toUpperCase()));
      if (typeof shells.isPlayable === 'function') return null; // predicate fallback below
    }
    return new Set();
  }
  function isProductionPlayable(productionId) {
    const shells = window.APEX_ARSENAL_SHELLS;
    const playable = productionPlayableIds();
    if (playable) return playable.has(productionId);
    return !!(shells && typeof shells.isPlayable === 'function' && shells.isPlayable(productionId));
  }
  function rosterFromProduction() {
    const shells = window.APEX_ARSENAL_SHELLS;
    const meta = window.APEX_ARSENAL_META;
    const heroes = {};
    for (const productionId of productionVisibleIds()) {
      const key = GOLD_SHELL_KEY_BY_PRODUCTION_ID[productionId] || productionId.toLowerCase();
      const shell = (shells && typeof shells.typeFor === 'function') ? shells.typeFor(productionId) : null;
      const copy = GOLD_HERO_COPY[key];
      const playable = isProductionPlayable(productionId);
      // Locked/fallback presentation for future visible fighters: no fabricated
      // mechanics, no invented art, just a real locked card.
      const color = (shell && shell.color) || (copy && copy.color) || FALLBACK_ACCENTS[key] || '#8d8375';
      const name = (copy && copy.name)
        || (shell && shell.name ? String(shell.name).toUpperCase() : productionId);
      // Ownership is production authority (the meta save). A missing/absent
      // ownership API simply means "not owned yet" — never "owned".
      const owned = !!(meta && typeof meta.owns === 'function' && meta.owns(productionId));
      // MERGE, never replace: the immutable Git art authority is the base and
      // the production state projection is layered on top. Art roles are
      // therefore always present for a resolved Core Six fighter even when the
      // state projection is partial, and a Gold placeholder is never used for
      // a role that has a real Git asset.
      const art = heroUiArt(key);
      heroes[key] = Object.assign({}, art, {
        name,
        color,
        accent: color,
        tag: (copy && copy.tag) || 'NOT YET AWAKENED',
        productionId,
        playable,
        // A locked future fighter is never "owned" for selection purposes; the
        // Core Six keep real production ownership.
        owned: playable ? owned : false,
        locked: !playable,
        // Explicit art roles (survive the state projection by construction).
        portrait: (art && art.portrait) || '',
        // Mirror has no static selected pose: leave it undefined rather than
        // emitting a broken or placeholder image.
        art: art && Object.prototype.hasOwnProperty.call(art, 'art') ? art.art : undefined,
        // Lucky Draw consumes the same production presentation registry. Most
        // fighters use the transparent stand-pick art; fighters with an
        // intentional special Pick treatment (currently Mirror) fall back to
        // their real roster art rather than a fabricated placeholder.
        drawArt: (art && art.art) || (art && art.portrait) || (art && art.battleAvatar) || '',
        battleAvatar: (art && art.battleAvatar) || (art && art.portrait) || '',
        skillIcons: (art && art.skillIcons) ? art.skillIcons.slice() : [],
      });
    }
    return heroes;
  }

  // Published for the canonical shell script (patch SHL-S2 resolves the
  // canonical HEROES contract from this when production is present; the
  // canonical shell roster is the fallback).
  Object.defineProperty(window, 'APEX_GOLD_ROSTER', {
    configurable: true,
    get() {
      const prod = rosterFromProduction();
      return Object.keys(prod).length ? prod : null;
    },
  });

  // Production ownership gate for the canonical fighter-select screen.
  window.APEX_GOLD_LOCKED = function isGoldHeroLocked(shellKey) {
    const roster = rosterFromProduction();
    const hero = roster[shellKey];
    if (!hero) return true; // not in the production visible roster
    if (hero.playable === false) return true; // future visible fighter: locked
    // ONE selection authority: the production meta's canPublicSelect(), which
    // owns the single fenced owner-playtest selection override. This bridge
    // never implements a second bypass, and ownership/Lucky Draw/Shop keep
    // reading production truth (owns()).
    const meta = window.APEX_ARSENAL_META;
    if (meta && typeof meta.canPublicSelect === 'function') {
      return !meta.canPublicSelect(hero.productionId);
    }
    return !hero.owned;
  };
  // Full production-visible roster (playable + locked) for the shell picker.
  // Issue #105 Pick order (product rule): NEWBOT (production ROBOT) first and
  // playable; then the remaining playable fighters alphabetically; then the six
  // roadmap-locked fighters in roadmap order. Ownership never changes position.
  const PICK_ROADMAP_LOCKED_ORDER = ['BLACK_HOLE', 'MATH_V2', 'RUBBER', 'TIME', 'SLIME', 'SNIPER'];
  function pickGroupRank(entry) {
    const pid = String(entry.productionId);
    if (entry.playable === false) {
      const i = PICK_ROADMAP_LOCKED_ORDER.indexOf(pid);
      return { group: 2, index: i < 0 ? 999 : i };
    }
    return pid === 'ROBOT' ? { group: 0, index: 0 } : { group: 1, index: 0 };
  }
  window.APEX_GOLD_ROSTER_ORDER = function goldRosterOrder() {
    const roster = rosterFromProduction();
    return Object.keys(roster).sort((a, b) => {
      const ra = pickGroupRank(roster[a]);
      const rb = pickGroupRank(roster[b]);
      if (ra.group !== rb.group) return ra.group - rb.group;
      if (ra.group === 2) return ra.index - rb.index;
      return String(roster[a].productionId).localeCompare(String(roster[b].productionId));
    });
  };
  // The one BOT opponent identity: production owns it, presentation derives it.
  BRIDGE_BOT_HELPERS: {
    const botProductionId = () => {
      const shells = window.APEX_ARSENAL_SHELLS;
      if (shells && typeof shells.botOpponentId === 'function') {
        const id = shells.botOpponentId();
        if (id) return String(id).toUpperCase();
      }
      return 'HUNTER';
    };
    const BRIDGE0 = window.APEX_GOLD || (window.APEX_GOLD = {});
    BRIDGE0.botOpponentProductionId = botProductionId;
    BRIDGE0.botOpponentShellKey = function botOpponentShellKey() {
      const id = botProductionId();
      return GOLD_SHELL_KEY_BY_PRODUCTION_ID[id] || id.toLowerCase();
    };
    // Owner R2 P0-B: the effective CPU for a given P1 (production ids). Production
    // resolves it (P1 HUNTER -> ROBOT, never a mirror). Falls back to the choice.
    BRIDGE0.botOpponentProductionIdFor = function botOpponentProductionIdFor(p1ProductionId) {
      const shells = window.APEX_ARSENAL_SHELLS;
      if (shells && typeof shells.botOpponentFor === 'function') {
        const id = shells.botOpponentFor(String(p1ProductionId || '').toUpperCase());
        if (id) return String(id).toUpperCase();
      }
      return botProductionId();
    };
    BRIDGE0.botOpponentShellKeyFor = function botOpponentShellKeyFor(p1ShellKey) {
      const p1Prod = PRODUCTION_ID_BY_SHELL_KEY[String(p1ShellKey || '').toLowerCase()] || '';
      const id = BRIDGE0.botOpponentProductionIdFor(p1Prod);
      return GOLD_SHELL_KEY_BY_PRODUCTION_ID[id] || id.toLowerCase();
    };
    // The player's BOT choice (owner law 2026-10-06) is written through the ONE
    // production authority, never stored a second time in presentation: resolve
    // the shell key to its production id and let production validate it. A
    // rejected id leaves the accepted default untouched and returns false, so
    // the pick screen can never advertise a fighter the CPU will not use.
    BRIDGE0.setBotOpponent = function setBotOpponent(shellKey) {
      const key = String(shellKey || '').toLowerCase();
      const production = PRODUCTION_ID_BY_SHELL_KEY[key];
      if (!production) return false;
      const shells = window.APEX_ARSENAL_SHELLS;
      if (!shells || typeof shells.setBotOpponentId !== 'function') return false;
      const applied = shells.setBotOpponentId(production) === true;
      if (applied) {
        // Keep the pick-screen presentation in step with production truth in the
        // same tick (the transition identity and the HUD read the bridge, not a
        // stale copy). This is a notification, never a second store.
        try { document.dispatchEvent(new CustomEvent('apex:bot-opponent', { detail: { shellKey: key, productionId: production } })); } catch (_) {}
      }
      return applied;
    };
    // Production-visible roster authority (one explicit mapping covering EVERY
    // production-visible entry; no hard cap, nothing silently omitted).
    BRIDGE0.roster = function goldRoster() {
      const prod = rosterFromProduction();
      return Object.keys(prod).map((key) => Object.assign({ id: key }, prod[key]));
    };
    // Lucky Draw presentation registry. This is deliberately derived from the
    // same production-visible roster as Fighter Pick, while ownership remains
    // exclusively in APEX_ARSENAL_META.poolLocked()/spin(). Adding a future
    // playable fighter therefore requires no Lucky-specific switch/case.
    BRIDGE0.luckyRoster = function goldLuckyRoster() {
      return BRIDGE0.roster()
        .filter((hero) => hero && hero.playable !== false)
        .map((hero) => ({
          shellKey: hero.id,
          productionId: hero.productionId,
          name: hero.name,
          tag: hero.tag,
          accent: hero.accent || hero.color || '#8d8375',
          drawArt: hero.drawArt || hero.art || hero.portrait || hero.battleAvatar || '',
        }));
    };
    BRIDGE0.rosterOrder = function goldRosterOrder() {
      return window.APEX_GOLD_ROSTER_ORDER();
    };
    BRIDGE0.isPlayable = function goldIsPlayable(shellKey) {
      const prod = rosterFromProduction();
      const hero = prod[String(shellKey || '')];
      return !!hero && hero.playable !== false;
    };
  }

  // ── owner theme music — ONE authority (2026-10-05 correction slice) ─────
  // The product music authority lives in src/App.jsx: ONE persistent
  // HTMLMediaElement whose source is the Forward Drive theme. This bridge
  // NEVER creates a second Audio element and NEVER opens a music AudioContext;
  // it only tells that authority which product surface is showing. Surface
  // policy, fades (300–450ms), playhead preservation, hidden/blur pause and
  // the M key (music only) all live in that single authority.
  const THEME_SRC = '/assets/audio/forward_drive_theme.ogg';
  const productMusic = () => (typeof window !== 'undefined' ? window.apexProductMusic : null);
  const theme = {
    // Surfaces where the Forward Drive theme plays: Home, mode select, fighter
    // select and the battle-entry transition. Everything else is music-off.
    ALLOWED: ['home', 'mode', 'fighter', 'transition'],
    started: false,
    ensure() {
      // The single existing element is created by the product authority; the
      // bridge only verifies that its source really is the Forward Drive theme.
      const music = productMusic();
      const state = music && typeof music.state === 'function' ? music.state() : null;
      const ok = !!music && !!state && /forward_drive_theme\.ogg/.test(String(state.src || ''));
      window.__apexGoldThemeSourceOk = ok;
      return ok ? music : null;
    },
    start() {
      const music = this.ensure();
      if (this.started) return;
      this.started = true;
      if (music && typeof music.fadeIn === 'function') music.fadeIn();
    },
    stop() {
      this.started = false;
      const music = productMusic();
      if (music && typeof music.fadeOut === 'function') music.fadeOut();
    },
    // The actual match starting fades the theme out (playhead preserved).
    fadeOutForMatch() {
      const music = productMusic();
      if (music && typeof music.fadeOut === 'function') music.fadeOut();
    },
    setSurface(surfaceId) {
      const music = productMusic();
      if (music && typeof music.setSurface === 'function') music.setSurface(surfaceId);
    },
    toggleMute() {
      const music = productMusic();
      if (music && typeof music.toggleMute === 'function') return music.toggleMute();
      return false;
    },
    state() {
      const music = productMusic();
      return music && typeof music.state === 'function' ? music.state() : null;
    },
  };
  // hidden/blur pause and visible/focus resume (only when playback was
  // previously allowed) are owned by the single product authority in App.jsx.
  // M is the global music mute — handled there too, so this bridge must not
  // install a second M handler (that would double-toggle the same element).
  window.__apexGoldMusicMuted = false;

  // ── battle HUD mount (same document, canonical donor DOM) ────────────────
  const BRIDGE = window.APEX_GOLD || (window.APEX_GOLD = {});
  // Product surface notifications (Home / mode / fighter / transition /
  // lucky / locked surfaces) drive the single music authority's policy.
  BRIDGE.onSurface = function onSurface(surfaceId) {
    // ACTIVE-state notification only. Fetch/decode/evaluation belongs to the
    // awaited prepareSurface() contract so the Mechanical Door can hold until
    // the exact destination requirement set is READY.
    theme.setSurface(surfaceId);
  };
  BRIDGE.prepareSurface = async function prepareSurface(surfaceId, context = {}) {
    const surface = String(surfaceId || '').toLowerCase();
    const assets = window.apexProductAssets;
    const heroIds = Array.isArray(context.heroIds) ? context.heroIds.filter(Boolean) : [];
    const tasks = [];

    if (surface === 'battle' || surface === 'transition') {
      const quest = Boolean(context.quest);
      tasks.push(
        ensureSelectedBattleRuntimes(heroIds, { quest }).then(async (ok) => {
          if (ok !== true) throw new Error('selected battle runtime set did not reach READY');
          // R58: transition HOLD includes audio readiness. The destination is
          // not "ready" while first-use SFX can still be downloading/decoding.
          await warmMatchHeroAudio(...heroIds);
          // One shared decode/preprocess contract for EVERY selected hero.
          // Script READY and product image-byte READY do not imply the hero's
          // offscreen atlases are safe to draw on its first ability.
          await prepareMatchHeroPresentations(...heroIds);
          return true;
        })
      );
    }

    // E2: only the three cues that can be the FIRST Home interaction are part
    // of Home readiness. This uses uiSfxAuthority.warm(), which prepares the
    // exact cached elements play() later reuses; it does not preload all 18
    // cues and never manufactures audible playback.
    if (surface === 'home' && window.apexUiSfx?.warm) {
      tasks.push(window.apexUiSfx.warm([
        'ui.button.press',
        'ui.focus.move',
        'ui.screen.transition',
      ]));
    }

    if (assets && typeof assets.prepare === 'function') {
      if (surface === 'home') {
        tasks.push(assets.prepare('home', { scope: 'surface:home', intent: 'required' }));
      } else if (surface === 'mode') {
        tasks.push(assets.prepare('mode', { scope: 'surface:mode', intent: 'required' }));
      } else if (surface === 'fighter') {
        tasks.push(assets.prepare('fighter', { scope: 'surface:fighter', heroIds, intent: 'required' }));
      } else if (surface === 'battle' || surface === 'transition') {
        tasks.push(assets.prepare('battle', { scope: 'surface:battle', heroIds, intent: 'required' }));
      } else if (surface === 'lucky') {
        // Fetch the donor document on intent; the iframe owns DOM/evaluation.
        tasks.push(assets.prepare('lucky', { scope: 'surface:lucky', decode: false, intent: 'required' }));
      }
    }
    await Promise.all(tasks);
    return true;
  };
  let hudHost = null;
  let hudMounted = false;
  let battleLiveRunning = false;
  // Invalidate any deferred battle launch that outlives its Gold HUD session.
  // A user can ESC while arsenalProduct runtimes are still loading; without a
  // session token that stale continuation can start the engine after Pick is
  // already visible again.
  let battleSessionToken = 0;
  let arenaOriginParent = null;
  let arenaOriginNext = null;

  // Same-document mount: the canonical donor DOM lives inside #battleHudHost
  // next to the real engine roots. Two consequences are handled explicitly:
  //   1. The donor's document-scoped selectors ($('#hud'), $('#stage'), …) must
  //      resolve to the DONOR's own elements. Any element outside the host that
  //      shares an id with a donor element (the legacy engine #hud, the shell's
  //      #stage/#p1Side/#p2Side) is id-parked for the duration of the mount and
  //      restored on unmount — production truth is never removed or rewritten.
  //   2. Re-created scripts must be appended to the LIVE document (appending to
  //      the detached parse document never executes them).
  const parkedIdElements = [];
  function parkCollidingIds() {
    const host = document.getElementById('battleHudHost');
    if (!host) return;
    const innerIds = new Set();
    for (const el of Array.from(host.querySelectorAll('[id]'))) innerIds.add(el.id);
    for (const id of innerIds) {
      let outside = [];
      try {
        outside = Array.from(document.querySelectorAll('[id="' + id + '"]'))
          .filter((el) => !host.contains(el));
      } catch (error) { outside = []; }
      for (const el of outside) {
        el.setAttribute('data-apex-parked-id', id);
        el.removeAttribute('id');
        parkedIdElements.push(el);
      }
    }
  }
  function restoreParkedIds() {
    for (const el of parkedIdElements) {
      const id = el.getAttribute('data-apex-parked-id');
      if (id) el.setAttribute('id', id);
      el.removeAttribute('data-apex-parked-id');
    }
    parkedIdElements.length = 0;
  }

  // Gold CSS is a compiled shell component, never transformed at runtime.
  function requireBattleComponent() {
    if (!document.getElementById('apex-battle-component-css'))
      throw Error('Gold Battle component stylesheet missing; rebuild the shell');
  }

  BRIDGE.mountBattleHud = function mountBattleHud(html, onready) {
    const host = document.getElementById('battleHudHost');
    if (!host) return;
    BRIDGE.unmountBattleHud();
    requireBattleComponent();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const root = doc.body.firstElementChild || doc.documentElement;
    if (root) host.appendChild(document.importNode(root, true));
    // Capture the exact legacy node references BEFORE their ids are parked, so
    // no later legacy hide can resolve (and hide) the Gold donor instead.
    captureLegacyBattleUi();
    // Park BEFORE the donor scripts run so their lookups hit their own DOM.
    parkCollidingIds();
    // The production seam closes over donor-local renderer state. A remount
    // must create a FRESH seam; retaining window.APEX_GOLD_HUD would preserve
    // functions bound to the removed previous donor DOM.
    try { delete window.APEX_GOLD_HUD; } catch (error) { window.APEX_GOLD_HUD = undefined; }
    // The donor's inline scripts share one top-level lexical scope (the seam
    // script, the render script and the handoff bridge read each other's
    // declarations). Executing them as separate <script> elements would make a
    // REMOUNT fail: classic scripts share the document's global lexical scope,
    // so re-declaring the donor's top-level consts throws
    // "Identifier 'IC' has already been declared" and the HUD never boots.
    // Concatenating them into ONE freshly-scoped IIFE per mount keeps the
    // shared scope AND makes mount/unmount/remount idempotent.
    const scripts = Array.from(doc.querySelectorAll('script'));
    const inline = scripts.filter((node) => !node.src).map((node) => node.textContent || '').filter((t) => t.trim());
    if (inline.length) {
      const run = document.createElement('script');
      run.textContent = '(function apexGoldHudMount() {\n' + inline.join('\n;\n') + '\n})();';
      run.async = false;
      host.appendChild(run);
    }
    for (const src of scripts) {
      if (!src.src) continue;
      const run = document.createElement('script');
      run.src = src.src;
      run.async = false;
      host.appendChild(run);
    }
    hudHost = host;
    hudMounted = true;
    // Surface/music state is owned by the Gold shell. The bridge owns only
    // donor/runtime lifecycle; it must not create a competing fade sequence.
    const ready = () => { if (onready) onready(); };
    if (window.APEX_GOLD_HUD && window.APEX_GOLD_HUD.version) ready();
    else setTimeout(ready, 0);
  };

  BRIDGE.unmountBattleHud = function unmountBattleHud() {
    // Defensive/idempotent teardown. Invalidate any in-flight deferred launch
    // before removing the donor so it cannot resume against detached DOM.
    battleSessionToken += 1;
    if (battleLiveRunning || window.__apexGoldBattleHosted === true) BRIDGE.exitBattle?.();
    try { window.APEX_GOLD_HUD?.dispose?.(); } catch (error) { console.warn('[Gold HUD] disposal failed', error); }
    restoreArena();
    showLegacyBattleUi();
    stopEventTranslation();
    if (pumpId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pumpId);
      pumpId = 0;
    }
    if (hudHost) { hudHost.textContent = ''; delete hudHost.dataset.layoutReady; }
    hudHost = null;
    hudMounted = false;
    restoreParkedIds();
    battleLiveRunning = false;
    window.__apexGoldBattleHosted = false;
    cancelResultReturn();
    clearGoldResult();
    try { delete window.APEX_GOLD_HUD; } catch (error) { window.APEX_GOLD_HUD = undefined; }
  };

  // ── live arena ownership: the real canvas occupies the authored slot ─────
  function arenaElement() {
    return document.getElementById('arena');
  }
  function arenaCanvas() {
    return document.getElementById('game-canvas');
  }
  function hideLegacyProductScreens() {
    // Public menu/picker DOM no longer exists. Only suppress the engine HUD
    // writer surface while the Gold battle compositor is live.
    const legacyHud = legacyUiElement('hud');
    if (legacyHud) legacyHud.style.opacity = 0;
  }
  // This owner alone sizes the live engine canvas while hosted by Gold.
  // Gold defines the arena slot; engine owns its drawing buffer, never CSS size.
  const arenaViewport = {
    canvas:null, slot:null, observer:null, originalStyle:null,
    fit() {
      if(!this.canvas||!this.slot)return false;
      const size=Math.floor(Math.min(this.slot.clientWidth,this.slot.clientHeight));
      if(size<2)return false;
      const px=size+'px';
      if(this.canvas.style.width!==px)this.canvas.style.setProperty('width',px,'important');
      if(this.canvas.style.height!==px)this.canvas.style.setProperty('height',px,'important');
      return true;
    },
    attach(canvas,slot) {
      this.release();this.canvas=canvas;this.slot=slot;
      this.originalStyle=canvas.getAttribute('style');
      canvas.setAttribute('data-apex-live-arena','');
      this.observer=new ResizeObserver(()=>this.fit());
      this.observer.observe(slot);this.fit();
    },
    release() {
      this.observer?.disconnect();this.observer=null;
      if(this.canvas){
        this.canvas.removeAttribute('data-apex-live-arena');
        if(this.originalStyle===null)this.canvas.removeAttribute('style');
        else this.canvas.setAttribute('style',this.originalStyle);
      }
      this.canvas=null;this.slot=null;this.originalStyle=null;
    },
    ready() {
      if(!this.fit())return false;
      const {canvas,slot}=this;
      return canvas.parentElement===slot && Math.abs(slot.clientWidth-slot.clientHeight)<=1
        &&canvas.offsetWidth>1&&Math.abs(canvas.offsetWidth-canvas.offsetHeight)<=1;
    }
  };
  function relocateArena() {
    const canvas=arenaCanvas(),arena=arenaElement();
    if(!canvas||!arena)return false;
    if(canvas.parentElement===arena)return arenaViewport.canvas===canvas;
    arenaOriginParent=canvas.parentElement;arenaOriginNext=canvas.nextElementSibling;
    arena.appendChild(canvas);arenaViewport.attach(canvas,arena);
    return true;
  }
  async function awaitBattleLayout(token) {
    const host=document.getElementById('battleHudHost');
    const deadline=performance.now()+5000;
    let consecutive=0;
    host.dataset.layoutReady='pending';
    while(performance.now()<deadline){
      if(token!==battleSessionToken||!hudMounted||!battleLiveRunning)
        throw Error('Gold Battle layout preparation cancelled');
      const stage=host.querySelector('#stage'),hud=host.querySelector('#hud');
      const valid=getComputedStyle(host).getPropertyValue('--apex-battle-component').trim()==='1'
        &&stage&&hud&&getComputedStyle(stage).containerType==='size'
        &&getComputedStyle(hud).display==='grid'&&arenaViewport.ready();
      consecutive=valid?consecutive+1:0;
      if(consecutive>=2){host.dataset.layoutReady='ready';return;}
      await new Promise(resolve=>setTimeout(resolve,16));
    }
    host.dataset.layoutReady='failed';
    throw Error('Gold Battle layout is not ready; match was not started');
  }
  function restoreArena() {
    arenaViewport.release();
    const canvas = arenaCanvas();
    if (!canvas || !arenaOriginParent) return;
    if (arenaOriginNext && arenaOriginNext.parentElement === arenaOriginParent) {
      arenaOriginParent.insertBefore(canvas, arenaOriginNext);
    } else {
      arenaOriginParent.appendChild(canvas);
    }
    arenaOriginParent = null;
    arenaOriginNext = null;
  }

  // ── legacy visible battle UI must not survive beside Gold ────────────────
  // OWNER LAW 2026-10-05 (P0 black battle screen): a global
  // document.getElementById(id) is AMBIGUOUS once the Gold donor owns the same
  // id. The donor HUD owns #hud (and #stage/#p1Side/#p2Side), so a legacy hide
  // that resolved by global id hid the GOLD HUD itself — the battle ran with
  // audio but a black/invisible presentation. Legacy nodes are therefore
  // captured by exact reference BEFORE the donor mount parks their ids, and
  // only those references are ever hidden.
  const LEGACY_BATTLE_IDS = [
    'hud', 'battle-controls', 'battle-pause-btn', 'challenge-caption',
    'countdown-overlay', 'end-screen', 'p1-name', 'p2-name', 'combat-inspector',
    // arsenalBattleRuntime creates this overlay only AFTER startMatch(); it
    // contains the legacy B/ESC hint, EXIT button, debug and result layer.
    'aq-dom-hud', 'aq-hint', 'aq-battle-exit', 'aq-debug', 'aq-win',
  ];
  // Elements a legacy hide must NEVER touch (hard invariant): the Gold host,
  // every authored donor node, the authored arena slot, #game-wrapper and
  // #game-canvas. Membership is captured by EXACT REFERENCE before the arena
  // relocation, because relocateArena() intentionally moves #game-wrapper (and
  // the legacy overlays inside it) into the donor's arena slot — a live
  // containment test would then misclassify those legacy overlays as donor
  // nodes and let them survive beside Gold.
  const PROTECTED_HIDE_IDS = ['battleHudHost', 'game-wrapper', 'game-canvas', 'arena'];
  const legacyBattleRefs = [];
  const protectedHideRefs = new Set();
  function isProtectedFromLegacyHide(el) {
    if (!el) return true;
    return protectedHideRefs.has(el);
  }
  // Resolve a legacy production node without ever resolving the Gold donor:
  // a node parked by the mount (id temporarily removed) is addressable through
  // its parked-id marker, otherwise the element with that id OUTSIDE the host.
  function legacyUiElement(id) {
    const key = String(id || '');
    if (!key) return null;
    let parked = null;
    try { parked = document.querySelector('[data-apex-parked-id="' + key + '"]'); } catch (error) { parked = null; }
    if (parked) return parked;
    const host = document.getElementById('battleHudHost');
    let nodes = [];
    try { nodes = Array.from(document.querySelectorAll('[id="' + key + '"]')); } catch (error) { nodes = []; }
    for (const el of nodes) {
      if (host && host.contains(el)) continue;
      return el;
    }
    return null;
  }
  function captureLegacyBattleUi(reset = true) {
    if (reset) {
      legacyBattleRefs.length = 0;
      protectedHideRefs.clear();
    }
    const protect = (el) => { if (el) protectedHideRefs.add(el); };
    const host = document.getElementById('battleHudHost');
    if (host) {
      protect(host);
      // Every authored donor node present at mount time (the donor root and
      // its whole subtree) — captured by reference, never re-derived later.
      const donorRoot = host.firstElementChild;
      protect(donorRoot);
      let donorNodes = [];
      try { donorNodes = Array.from(host.querySelectorAll('[id]')); } catch (error) { donorNodes = []; }
      for (const el of donorNodes) protect(el);
    }
    protect(document.getElementById('arena'));
    protect(document.getElementById('game-wrapper'));
    protect(document.getElementById('game-canvas'));
    for (const id of LEGACY_BATTLE_IDS) {
      const el = legacyUiElement(id);
      if (!el || protectedHideRefs.has(el) || legacyBattleRefs.includes(el)) continue;
      legacyBattleRefs.push(el);
    }
    return legacyBattleRefs.length;
  }
  function hideLegacyBattleUi() {
    for (const el of legacyBattleRefs) {
      if (!el || isProtectedFromLegacyHide(el)) continue;
      if (el.__apexGoldHidden === undefined) el.__apexGoldHidden = el.style.display;
      el.style.display = 'none';
    }
  }
  function showLegacyBattleUi() {
    for (const el of legacyBattleRefs) {
      if (!el || el.__apexGoldHidden === undefined) continue;
      el.style.display = el.__apexGoldHidden || '';
      delete el.__apexGoldHidden;
    }
    legacyBattleRefs.length = 0;
  }
  // Published so production code that legitimately needs a legacy node (the
  // engine's own HUD opacity handling) can never resolve the Gold donor.
  BRIDGE.legacyUiElement = legacyUiElement;
  BRIDGE.captureLegacyBattleUi = captureLegacyBattleUi;

  // ── handoff identity (accents from production) ───────────────────────────
  BRIDGE.onHandoff = function onHandoff(cfg) {
    const players = Array.isArray(cfg && cfg.players) ? cfg.players : [];
    for (const p of players) {
      if (!p) continue;
      const shellKey = String(p.id || p.name || '').toLowerCase();
      const productionId = PRODUCTION_ID_BY_SHELL_KEY[shellKey];
      if (!productionId) continue;
      const shells = window.APEX_ARSENAL_SHELLS;
      const shell = shells && typeof shells.typeFor === 'function' ? shells.typeFor(productionId) : null;
      const color = (shell && shell.color) || FALLBACK_ACCENTS[shellKey];
      if (color) p.accent = color;
      p.productionId = productionId;
    }
  };

  // ── real match start at the authored handoff beat ────────────────────────
  // The product match entry lives in the deferred 'arsenalProduct' group
  // (arsenalShellSelectRuntime.startMatch + arsenalBattleRuntime + the combat
  // HUD + presentation/SFX runtimes). Gold's shell mount only warms the hub
  // group, so the group must be loaded HERE — before any production trigger
  // is wired or fired — or startMatch/the HUD observer simply do not exist.
  function ensureDeferredRuntimes(group, timeoutMs = 10000) {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        const loader = window.__apexEnsureDeferredRuntimes;
        if (typeof loader === 'function') {
          try {
            Promise.resolve(loader(group)).then(
              () => resolve(true),
              () => resolve(false)
            );
          } catch (error) {
            resolve(false);
          }
          return;
        }
        if (Date.now() - started > timeoutMs) {
          console.warn('[gold-bridge] deferred runtime loader never became available.');
          resolve(false);
          return;
        }
        setTimeout(tick, 50);
      };
      tick();
    });
  }
  // E4 selected-runtime seam. Current App publishes this as soon as the menu
  // runtime is ready. Standalone/older hosts fail open to the canonical full
  // arsenalProduct graph; optimization must never become a boot dependency.
  function ensureSelectedBattleRuntimes(heroIds, options = {}) {
    const loader = window.__apexEnsureBattleRuntimes;
    if (typeof loader !== 'function') return ensureDeferredRuntimes('arsenalProduct');
    try {
      return Promise.resolve(loader(heroIds, options)).then(() => true, () => false);
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  // ONE match-audio readiness seam. R58 deliberately waits for the existing
  // owners instead of inventing another player: Arsenal/Hunter uses decoded
  // AudioBuffers, Core-Six uses its cached HTMLAudioElements, Robot uses its
  // accepted decoded buffer bank. The transition may hold; the first gameplay
  // trigger may not become the downloader.
  async function warmMatchHeroAudio(...keys) {
    const ids = [];
    for (const raw of keys) {
      const key = String(raw || '').toLowerCase();
      if (!key) continue;
      ids.push(key);
      const production = PRODUCTION_ID_BY_SHELL_KEY[key];
      if (production) ids.push(production);
    }
    const tasks = [];
    try {
      if (window.APEX_ARSENAL_AV?.warmAudio) {
        tasks.push(Promise.resolve(window.APEX_ARSENAL_AV.warmAudio()));
      }
    } catch (_) {}
    try {
      if (window.apexHeroSfx?.warm) {
        tasks.push(Promise.resolve(window.apexHeroSfx.warm(ids)));
      }
    } catch (_) {}
    try {
      if (ids.some((id) => id === 'robot' || id === 'newbot')) {
        tasks.push(Promise.resolve(window.APEX_ROBOT_PRESENTATION?.loadRobotAudio?.()));
      }
    } catch (_) {}
    await Promise.all(tasks);
    return true;
  }

  async function prepareMatchHeroPresentations(...heroIds) {
    const assets = window.apexProductAssets;
    if (!assets || typeof assets.preparePresentations !== 'function')
      throw new Error('Shared hero presentation readiness authority is unavailable');
    await assets.preparePresentations(heroIds);
    // Source-locked Gold BOXE sprites must decode BEFORE the arena opens;
    // missing HUD artwork is intentionally not part of the gameplay gate.
    if (heroIds.some(id => String(id).toLowerCase()==='boxe')) {
      if (!window.APEX_BOXE_GOLD_LIBRARY?.preloadSprites) throw Error('BOXE Gold renderer unavailable');
      await window.APEX_BOXE_GOLD_LIBRARY.preloadSprites();
    }
    // SHURI is admitted through the SAME selected-hero READY authority.
    // The arena cannot reveal an empty actor while the approved Gold 8
    // original source sprites are decoding.
    if (heroIds.some(id => String(id).toLowerCase()==='shuri')) {
      const gold = window.APEX_SHURI_GOLD_PRESENTATION;
      if (!gold?.whenReady) throw Error('SHURI Gold renderer unavailable');
      if (await gold.whenReady() !== true || !gold.ready())
        throw Error('SHURI approved Gold sprites failed readiness');
    }
    // Battle READY certifies the SELECTED cosmetic packs too, not merely the
    // base hero atlas. No first-cast asset downloads and no missing skin is
    // silently counted as a ready presentation.
    const looks=window.APEX_COSMETICS;
    if (!looks || typeof looks.ready !== 'function')
      throw new Error('Cosmetic presentation authority is unavailable');
    await looks.ready(heroIds.map((heroId,index)=>({side:index===0?'p1':'p2',heroId})));
    return true;
  }

  BRIDGE.onBattleLive = async function onBattleLive(pick) {
    if (battleLiveRunning) return false;
    const sessionToken = ++battleSessionToken;
    // Story FIRST WAKE uses the exact same prepared Gold battle compositor
    // as CP04, but enters through the separately signed E02 Story route.
    const questFirstWakeStory=pick && pick.mode==='quest-first-wake-story';
    const questScrapSwarmStory=pick && pick.mode==='quest-scrap-swarm-story';
    const questWeaponRainStory=pick && pick.mode==='quest-weapon-rain-story';
    const questBreakerChargeStory=pick && pick.mode==='quest-breaker-charge-story';
    const questBreachStory=pick && pick.mode==='quest-breach-story';
    const questRivetStory=pick && pick.mode==='quest-rivet-story';
    const questTotStory=pick && pick.mode==='quest-tot-story';
    const questFirstWake = pick && pick.mode === 'quest-first-wake';
    const questReflexPreview=pick && pick.mode==='quest-reflex-preview';
    const questPreview=questFirstWake||questFirstWakeStory||questScrapSwarmStory||questWeaponRainStory||questBreakerChargeStory||questBreachStory||questRivetStory||questTotStory||questReflexPreview;
    const mode = questPreview || (pick && pick.mode === 'bot') ? 'BOT' : 'LOCAL';
    const mobileTour=!questPreview&&mode==='BOT'&&/(?:^\?|&)apexMobileCore=tour(?:&|$)/.test(window.location.search);
    // Quest story pilots canonical NEWBOT/ROBOT, never a chosen combat hero.
    // Free Battle still uses its ordinary separate character picker.
    const p1Shell = questPreview||mobileTour ? 'newbot'
      : String((pick && pick.p1) || 'newbot').toLowerCase();
    // BOT OPPONENT = ONE TRUTH: the production CPU identity, never a second
    // hardcoded presentation identity.
    const p2Shell = mobileTour ? 'hunter' : questPreview ? 'newbot'
      : mode === 'BOT' ? BRIDGE.botOpponentShellKeyFor(p1Shell)
      : String((pick && pick.p2) || 'newbot').toLowerCase();
    const p1 = PRODUCTION_ID_BY_SHELL_KEY[p1Shell] || 'ROBOT';
    const p2 = PRODUCTION_ID_BY_SHELL_KEY[p2Shell] || 'ROBOT';
    if (window.APEX_GOLD_LOCKED && (window.APEX_GOLD_LOCKED(p1Shell) || (!mobileTour&&window.APEX_GOLD_LOCKED(p2Shell)))) return false;
    // Owner R2 P0-B: no battle may pair a fighter with itself. Quest is the only exception.
    if (!questPreview && p1 === p2) return false;
    clearGoldResult();
    battleLiveRunning = true;
    try {
      // Suppress only engine battle chrome before deferred runtime work. The
      // retired menu/picker DOM has been removed from production entirely.
      hideLegacyProductScreens();

      // Runtime FIRST, handoff state SECOND. This order is mandatory: on a cold
      // load arsenalShellSelectRuntime creates APEX_ARSENAL_SHELLS and its
      // pending-selection state. Writing those fields before the script exists
      // makes the flow timing-dependent and lets slow loads erase the handoff.
      const loaded = await ensureSelectedBattleRuntimes([p1Shell, p2Shell], { quest: Boolean(questPreview||mobileTour) });
      if (!loaded || sessionToken !== battleSessionToken || !hudMounted || !battleLiveRunning) {
        battleLiveRunning = false;
        return false;
      }
      const shells = window.APEX_ARSENAL_SHELLS;
      if (!shells || typeof shells.typeFor !== 'function') {
        battleLiveRunning = false;
        return false;
      }
      const p1Type = shells.typeFor(p1);
      const p2Type = shells.typeFor(p2);
      if (!p1Type || !p2Type) {
        battleLiveRunning = false;
        return false;
      }
      window.__apexArsenalSelectionMode = mode.toLowerCase();
      window.__apexArsenalBotBattle = mode === 'BOT';
      window.__apexArsenalFreeBattle = mode !== 'BOT';
      window.p1Selection = p1Type;
      window.p2Selection = p2Type;
      window.__apexArsenalSelectPending = !questPreview&&!mobileTour;

      // The Gold shell already published the music-off battle surface. From
      // here the bridge starts only the real engine + presentation projection.
      hideLegacyProductScreens();
      captureLegacyBattleUi(false);
      hideLegacyBattleUi();
      if (!relocateArena()) {
        console.warn('[gold-bridge] gameplay canvas unavailable; battle did not start.');
        battleLiveRunning = false;
        return false;
      }
      // Wrap the real HUD observer only after the group is present.
      installEventTranslation();

      // Direct-entry safety: prepareSurface normally warmed audio behind the
      // transition seam, but onBattleLive is also an API boundary. Await the
      // same idempotent readiness contract before the engine can accept input.
      await warmMatchHeroAudio(p1Shell, p2Shell);
      await prepareMatchHeroPresentations(p1Shell, p2Shell);
      if (sessionToken !== battleSessionToken || !hudMounted || !battleLiveRunning) {
        battleLiveRunning = false;
        restoreArena();
        return false;
      }

      await awaitBattleLayout(sessionToken);

      // Gold-hosted status is set BEFORE startMatch so every fallback branch
      // knows it must never resurrect the legacy selection surface.
      window.__apexGoldBattleHosted = true;
      if (!questPreview&&!mobileTour && typeof window.startMatch !== 'function') {
        console.warn('[gold-bridge] startMatch unavailable; battle did not start.');
        battleLiveRunning = false;
        window.__apexGoldBattleHosted = false;
        return false;
      }
      // CP04 playtest alone uses the opt-in Quest entry. Both modes still
      // resolve through the ONE real Arsenal startArsenalBattleMode and the
      // same Gold READY contract; no second battle engine or fake art scene.
      const started = mobileTour ? window.APEX_MOBILE_TOUR?.start()===true : questPreview ? (() => {
        window.__APEX_QUEST_DEV = true;
        try { return (questReflexPreview
          ? window.__apexQuestReflexStart?.()
          : questTotStory
            ? window.__apexQuestTotStoryStart?.()
          : questRivetStory
            ? window.__apexQuestRivetStoryStart?.()
          : questBreachStory
            ? window.__apexQuestBreachStoryStart?.()
          : questBreakerChargeStory
            ? window.__apexQuestBreakerChargeStoryStart?.()
            : questWeaponRainStory
              ? window.__apexQuestWeaponRainStoryStart?.()
            : questScrapSwarmStory
              ? window.__apexQuestScrapSwarmStoryStart?.()
            : questFirstWakeStory
              ? window.__apexQuestFirstWakeStoryStart?.()
              : window.__apexQuestFirstWakeStart?.()) === true; }
        finally { delete window.__APEX_QUEST_DEV; }
      })() : await Promise.resolve(window.startMatch());
      if (started !== true || sessionToken !== battleSessionToken || !hudMounted || !battleLiveRunning) {
        if(mobileTour){window.exitArsenalBattleMode?.({goldHosted:true,silentGoldExit:true});window.APEX_MOBILE_TOUR?.close();}
        console.warn('[gold-bridge] production match start did not reach READY.');
        battleLiveRunning = false;
        window.__apexGoldBattleHosted = false;
        restoreArena();
        return false;
      }

      // arsenalBattleRuntime may create its DOM HUD during match start. Capture
      // and suppress it after the engine is real, then push one truthful frame
      // synchronously so Gold is never revealed with donor defaults (0 HP,
      // A1/A2 labels, fake 10s cooldowns, placeholder weapon glyphs).
      hideLegacyProductScreens();
      captureLegacyBattleUi(false);
      hideLegacyBattleUi();
      const seam = window.APEX_GOLD_HUD;
      if (!seam) {
        battleLiveRunning = false;
        window.__apexGoldBattleHosted = false;
        restoreArena();
        return false;
      }
      const first = projection();
      if (typeof seam.applyState === 'function') seam.applyState(first.state);
      if (typeof seam.syncFighters === 'function') seam.syncFighters(first.fighters);
      // The host owns presentation now: finish the first skill/FX frame before
      // READY, rather than waiting for the removed donor RAF to do that work.
      seam.tick?.(0, performance.now());
      // Audio was already awaited before startMatch; projection can begin with
      // no first-trigger network/decode debt.
      startPump();
      return true;
    } catch (error) {
      console.warn('[gold-bridge] battle live failed.', error);
      // A cancelled session must not tear down a subsequently mounted match.
      if (sessionToken !== battleSessionToken) return false;
      battleLiveRunning = false;
      window.__apexGoldBattleHosted = false;
      restoreArena();
      return false;
    }
  };

  // Gold shell owns the destination. The engine runtime only tears the live
  // match down; it must not open the legacy product menu or restart BGM.
  BRIDGE.exitBattle = function exitBattle() {
    window.__apexBattlePaused = false;
    window.APEX_BATTLE_PAUSE?.close?.(true);
    window.dispatchEvent(new Event('apex:gold-battle-exited'));
    const hadBattle = battleLiveRunning || window.__apexGoldBattleHosted === true;
    // Always invalidate a deferred launch, even when startMatch has not been
    // reached yet. This makes ESC-during-load a real cancellation.
    battleSessionToken += 1;
    clearGoldResult();
    if (!hadBattle) return false;
    if (pumpId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pumpId);
      pumpId = 0;
    }
    try {
      if (typeof window.exitArsenalBattleMode === 'function') {
        window.exitArsenalBattleMode({ goldHosted: true, silentGoldExit: true });
      }
    } catch (error) { /* shell still completes presentation teardown */ }
    battleLiveRunning = false;
    window.__apexGoldBattleHosted = false;
    return true;
  };

  // Instant Free Battle rematch from Tactical Pause without leaving Gold HUD.
  BRIDGE.rematchBattle = async function rematchBattle() {
    window.__apexBattlePaused = false;
    window.APEX_BATTLE_PAUSE?.close?.(true);
    const st = window.APEX_ARSENAL?.state;
    const isQuest = Boolean(st?.questMultiActor || st?.questStage || st?.questBreachEncounter);
    if (isQuest || !battleLiveRunning || !hudMounted || typeof window.startMatch !== 'function') return false;
    cancelResultReturn();
    clearGoldResult();
    lastKo = null;
    lastKoAt = 0;
    try {
      document.body?.classList?.remove('battle-result');
      window.dispatchEvent(new Event('apex:battle-result-changed'));
    } catch (_) {}
    try {
      // Re-arm the production shell-select match-start token consumed by Match 1.
      window.__apexArsenalSelectPending = true;
      const ok = await Promise.resolve(window.startMatch());
      if (ok !== true || !battleLiveRunning || !hudMounted) {
        window.__apexArsenalSelectPending = false;
        return false;
      }
      hideLegacyProductScreens();
      captureLegacyBattleUi(false);
      hideLegacyBattleUi();
      const seam = window.APEX_GOLD_HUD;
      if (seam) {
        seam.resetForMatch?.();
        const first = projection();
        seam.applyState?.(first.state);
        seam.syncFighters?.(first.fighters);
        seam.tick?.(0, performance.now());
      }
      try {
        window.dispatchEvent(new CustomEvent('apex:beyond-state', { detail: { active: true, rematch: true } }));
      } catch (_) {}
      startPump();
      return true;
    } catch (error) {
      window.__apexArsenalSelectPending = false;
      console.warn('[gold-bridge] rematch failed.', error);
      return false;
    }
  };

  // ── mobile skill cards / weapon panel through the production adapter ────
  BRIDGE.pressSkill = function pressSkill(pi, ai, sourceMeta) {
    if (window.__apexBattlePaused) return false;
    const quest=window.APEX_ARSENAL?.state;
    if (quest?.over||window.APEX_MOBILE_TOUR?.paused()) return false;
    if(quest?.questBreachEncounter===true){
      // Only one human skill pair during Quest. Gold touch cards follow the
      // same recipient/skill executor as keyboard J/K after a withdrawal.
      if(pi!==0)return false;
      const kit=quest.questBreachCompanionSkills;
      if(kit?.currentRecipient?.()!=='NEWBOT'){
        return Boolean(kit?.press?.(ai===1?'K':'J','pointer'));
      }
    }
    const heroRework = window.APEX_HERO_REWORK;
    const fighters = window.fighters;
    if (!heroRework || typeof heroRework.pressAbility !== 'function') return false;
    if (!Array.isArray(fighters) || !fighters[pi]) return false;
    // A withdrawn 100HP Quest ally is still a Fighter for the HP rail,
    // but neither it nor an old Gold touch lease may activate a skill.
    if(window.APEX_ARSENAL?.state?.questMultiActor===true
       &&fighters[pi].withdrawn===true)return false;
    const side = pi === 1 ? 'p2' : 'p1';
    const meta = Object.assign({ side, source: 'pointer' }, sourceMeta || {});
    meta.side = side; // caller may describe the pointer, never reassign ownership
    try {
      const res = heroRework.pressAbility(fighters[pi], ai === 1 ? 'A2' : 'A1', meta);
      return Boolean(res && res.ok);
    } catch (e) {
      return false;
    }
  };
  BRIDGE.pressSwap = function pressSwap() {
    // Production weapons are acquired by real pickup; there is no manual swap
    // command. The Gold weapon panel reflects the real equipped weapon.
  };

  // ── real damage events → canonical HUD presentation ─────────────────────
  // Locked owner law:
  //   Heavy  = >200 realized damage to the same victim in a rolling 1.20s
  //            window; one Heavy response per burst.
  //   A confirmed Stormbreaker damaging hit = Heavy family + separate
  //            Thunder/Lightning family.
  //   Critical response color follows the attacker/source accent.
  const HEAVY_WINDOW_MS = 1200;
  const HEAVY_THRESHOLD = 200;
  const heavyWindows = [[], []];
  // Locked owner law: one Heavy response per burst. The burst is the rolling
  // window; once a Heavy response has fired inside it, later hits of the same
  // burst present as their own tier (normal/crit) instead of re-triggering the
  // Heavy family. The latch clears when the window drains (new burst).
  const heavyLatch = [0, 0];
  // Q3: Quest teams have independent physical victims, not one HP pool.
  const questHeavyByVictim = new Map();
  let translationInstalled = false;

  function sideOfBody(body) {
    if (window.APEX_ARSENAL?.state?.questMultiActor) {
      return body?.questTeam === 'ALLY' ? 0 : body?.questTeam === 'HOSTILE' ? 1 : -1;
    }
    const id = body && body.id;
    return (id === 1 || id === 2) ? id - 1 : -1;
  }
  function questTeamHp(team) {
    const actors = Array.isArray(window.fighters) ? window.fighters : [];
    return actors.filter(f => f?.questTeam === team).reduce((sum, f) => sum + Math.max(0, Number(f.hp) || 0), 0);
  }
  function heavyTierFor(victimIdx, amount, now, victim) {
    // Quest Heavy is per real VICTIM; summing different robots into one
    // side-based burst would falsely classify ordinary hits as Heavy.
    if (window.APEX_ARSENAL?.state?.questMultiActor && victim?.questId) {
      const key = String(victim.questId);
      let h = questHeavyByVictim.get(key);
      if (!h) { h = { window: [], latch: 0 }; questHeavyByVictim.set(key, h); }
      h.window.push({ t: now, amount });
      while (h.window.length && now - h.window[0].t > HEAVY_WINDOW_MS) h.window.shift();
      if (h.window.reduce((sum, e) => sum + e.amount, 0) <= HEAVY_THRESHOLD) return false;
      if (h.latch && now - h.latch <= HEAVY_WINDOW_MS) return false;
      h.latch = now;
      return true;
    }
    const w = heavyWindows[victimIdx];
    w.push({ t: now, amount });
    while (w.length && now - w[0].t > HEAVY_WINDOW_MS) w.shift();
    let sum = 0;
    for (const e of w) sum += e.amount;
    if (sum <= HEAVY_THRESHOLD) return false;
    if (heavyLatch[victimIdx] && now - heavyLatch[victimIdx] <= HEAVY_WINDOW_MS) return false;
    heavyLatch[victimIdx] = now;
    return true;
  }
  function stormbreakerHit(ev) {
    const attacker = ev && ev.attacker;
    const holder = attacker && attacker.data && attacker.data.arsenal;
    return !!(holder && holder.weaponId === 'STORMBREAKER');
  }
  function accentOf(body) {
    return (body && body.color) || '#ff8a1e';
  }
  function onRealizedDamage(ev) {
    if (!hudMounted || !ev) return;
    const seam = window.APEX_GOLD_HUD;
    if (!seam || typeof seam.hit !== 'function') return;
    const v = sideOfBody(ev.victim);
    const a = sideOfBody(ev.attacker);
    if (v < 0 || a < 0) return;
    const now = performance.now();
    const amount = Math.max(0, Number(ev.amount) || 0);
    if (!(amount > 0)) return;
    const victimHp = window.APEX_ARSENAL?.state?.questMultiActor
      ? questTeamHp(ev.victim.questTeam)
      : ((ev.victim && typeof ev.victim.hp === 'number') ? ev.victim.hp : null);
    // Capture the source accent on THIS transaction. Never mutate one shared
    // CSS variable: simultaneous Local hits must keep their own source color.
    const impactAccent = accentOf(ev.attacker);
    const storm = stormbreakerHit(ev);
    const heavy = heavyTierFor(v, amount, now, ev.victim);
    if (storm) {
      if (seam.hitStorm) seam.hitStorm(a, v, amount, victimHp, impactAccent);
      else seam.hit(a, v, amount, 'heavy', victimHp, impactAccent);
      return;
    }
    if (heavy) {
      if (seam.hit) seam.hit(a, v, amount, 'heavy', victimHp, impactAccent);
      return;
    }
    if (ev.critical) {
      if (seam.hit) seam.hit(a, v, amount, 'crit', victimHp, impactAccent);
      return;
    }
    if (seam.hit) seam.hit(a, v, amount, 'normal', victimHp, impactAccent);
  }

  function installEventTranslation() {
    if (translationInstalled) return;
    translationInstalled = true;
    // Wrap (never replace) the production combat HUD observer so the existing
    // energy/vitals math keeps running untouched.
    const hud = window.APEX_COMBAT_HUD;
    if (hud && typeof hud.onRealizedDamage === 'function' && !hud.__apexGoldWrapped) {
      const prev = hud.onRealizedDamage;
      hud.__apexGoldWrapped = true;
      hud.onRealizedDamage = function apexGoldObserved(ev) {
        try { prev.call(this, ev); } catch (e) {}
        try { onRealizedDamage(ev); } catch (e) {}
      };
    }
    // Real ability casts drive the canonical skill cards.
    const ail = window.APEX_HERO_REWORK_AIL;
    if (ail && ail.bus && typeof ail.bus.on === 'function' && !ail.bus.__apexGoldCast) {
      ail.bus.__apexGoldCast = true;
      ail.bus.on('Cast', (evt) => {
        if (!hudMounted) return;
        const seam = window.APEX_GOLD_HUD;
        const payload = evt && evt.payload;
        if (!seam || !payload) return;
        const fighters = window.fighters;
        if (!Array.isArray(fighters)) return;
        const hero = String(payload.hero || '').toUpperCase();
        const slot = payload.slot === 'A2' ? 1 : 0;
        let targetIndex = payload.side === 'p2' || payload.combatantId === 'p2' ? 1
          : (payload.side === 'p1' || payload.combatantId === 'p1' ? 0 : -1);
        // Backward compatibility for old recorded events only. New runtime
        // events always carry side/combatantId, so same-hero Local cannot
        // collapse onto the first matching fighter.
        if (targetIndex < 0) {
          for (let i = 0; i < 2; i++) {
            const f = fighters[i];
            if (f && heroIdOf(f) === hero) { targetIndex = i; break; }
          }
        }
        if (targetIndex < 0 || !fighters[targetIndex]) return;
        try {
          // Visual cue only. Cooldown/charge authority stays with the
          // production combatant and is projected per frame below.
          const meta = heroSkillMeta(heroIdOf(fighters[targetIndex]) || hero, payload.slot === 'A2' ? 'A2' : 'A1');
          if (typeof seam.cast === 'function') seam.cast(targetIndex, slot);
          if (typeof seam.setSkill === 'function') seam.setSkill(targetIndex, slot, {
            castUntil: true,
            activeFor: meta.kind === 'duration' ? meta.duration : 0,
            kind: meta.kind,
          });
        } catch (e) {}
      });
      ail.bus.on('CastFailCue', (evt) => {
        if (!hudMounted) return;
        const seam = window.APEX_GOLD_HUD;
        const payload = evt && evt.payload;
        if (!seam || !payload || payload.source === 'p2-ai') return;
        let targetIndex = payload.side === 'p2' || payload.combatantId === 'p2' ? 1
          : (payload.side === 'p1' || payload.combatantId === 'p1' ? 0 : -1);
        if (targetIndex < 0) return;
        const slot = payload.slot === 'A2' ? 1 : 0;
        try {
          if (typeof seam.castFail === 'function') {
            seam.castFail(targetIndex, slot, String(payload.reason || 'condition'));
          }
        } catch (e) {}
      });
    }
  }
  function stopEventTranslation() {
    // Listeners stay installed (idempotent across sessions); the hudMounted
    // flag above gates them. Heavy windows/latches reset per match.
    heavyWindows[0].length = 0;
    heavyWindows[1].length = 0;
    heavyLatch[0] = 0;
    heavyLatch[1] = 0;
    questHeavyByVictim.clear();
  }

  // ── per-frame production projection → canonical HUD state ───────────────
  function heroRegistry() {
    return window.APEX_HERO_REWORK_REGISTRY || null;
  }
  // Canonical player-facing skill names (CP6): one name per skill on every
  // surface. The registry carries the same names as Title-Case displayName;
  // this table is the Pick/HUD uppercase projection and must stay in sync.
  const GOLD_SKILL_COPY = {
    ROBOT: { PASSIVE: 'ROLLING BURST', A1: 'WEAPON DASH', A2: 'VIRTUAL ARMOR' },
    HUNTER: { PASSIVE: "PREDATOR'S LAW", A1: 'TRAP DEPLOY', A2: 'DASH / STRIKE' },
    CRYSTAL: { PASSIVE: 'REFRACTION', A1: 'HEXA CONSTRUCT', A2: 'AWAKENING' },
    MAGNET: { PASSIVE: 'MAGNETIC ACCELERATION', A1: 'MAGNETIC ATTRACTION', A2: 'MAGNETIC REPEL' },
    ICE: { PASSIVE: 'FROZEN BULLET', A1: 'FROST BREATH', A2: 'FROST RUSH' },
    MIRROR: { PASSIVE: 'MIRROR SHARDS', A1: 'MIRROR ARSENAL', A2: 'ATOMIC EXCHANGE' },
    BOXE: { PASSIVE: 'CÀNG ĐÁNH CÀNG HĂNG', A1: 'FIST ROCKET', A2: 'BLOCK & HIT' },
    SHURI: { PASSIVE: 'RECYCLE SNAP', A1: 'SHOCK RECOIL', A2: 'MECHANICAL GENESIS' },
  };
  function canonicalHeroId(heroId) {
    const id = String(heroId || '').toUpperCase();
    return id === 'FROST' ? 'ICE' : id;
  }
  function skillSemantic(kind, maxCharges, cooldown, duration) {
    const cd = Number(cooldown) || 0;
    const dur = Number(duration) || 0;
    if (kind === 'charges') return String(maxCharges) + ' CHARGES · ' + cd.toFixed(1) + 'S RECHARGE';
    if (kind === 'duration') return dur.toFixed(1) + 'S ACTIVE · ' + cd.toFixed(1) + 'S CD';
    return cd.toFixed(1) + 'S COOLDOWN';
  }
  function heroSkillMeta(heroId, slot) {
    const id = canonicalHeroId(heroId);
    const reg = heroRegistry();
    let def = null, cfg = null;
    try {
      const hero = reg && reg.HEROES ? reg.HEROES[id] : null;
      def = hero && hero.skills ? hero.skills[slot] : null;
      cfg = reg && typeof reg.resolveSkillLevel === 'function'
        ? reg.resolveSkillLevel(id, slot, 1)
        : (def && def.baseConfig ? def.baseConfig : null);
    } catch (e) { cfg = def && def.baseConfig ? def.baseConfig : null; }
    cfg = cfg || {};
    const cooldown = Number.isFinite(Number(cfg.cooldown)) ? Number(cfg.cooldown) : 10;
    const maxCharges = Number(cfg.maxCharges) > 0 ? Number(cfg.maxCharges) : 1;
    const durationKeys = ['activeWindow', 'gameplayDuration', 'active', 'duration'];
    let duration = 0;
    for (const key of durationKeys) {
      const value = Number(cfg[key]);
      if (Number.isFinite(value) && value > 0) { duration = value; break; }
    }
    const kind = maxCharges > 1 ? 'charges' : (duration > 0 ? 'duration' : 'cooldown');
    const shellKey = GOLD_SHELL_KEY_BY_PRODUCTION_ID[id] || id.toLowerCase();
    const art = heroUiArt(shellKey);
    const iconIndex = slot === 'A2' ? 2 : 1;
    const icon = art && Array.isArray(art.skillIcons) ? (art.skillIcons[iconIndex] || '') : '';
    const fallbackName = def && def.id
      ? String(def.id).split('.').pop().replace(/_/g, ' ').toUpperCase()
      : slot;
    // Registry displayName is authored copy; mechanicId derivation is a
    // last-resort dev fallback and must never win while a name exists.
    const name = (GOLD_SKILL_COPY[id] && GOLD_SKILL_COPY[id][slot])
      || (def && def.displayName ? String(def.displayName).toUpperCase() : fallbackName);
    return {
      name,
      cooldown,
      maxCharges,
      duration,
      kind,
      icon,
      desc: skillSemantic(kind, maxCharges, cooldown, duration),
    };
  }
  function heroSkillCooldown(heroId, slot) {
    return heroSkillMeta(heroId, slot).cooldown;
  }
  function heroSkillName(heroId, slot) {
    return heroSkillMeta(heroId, slot).name;
  }
  // Shared display-name authority for Fighter Pick preview + Battle handoff.
  // Passive copy stays authored by the shell, while A1/A2 always come from the
  // same production mapping used by the live HUD projection.
  BRIDGE.skillDisplay = function skillDisplay(shellKey, fallback) {
    const key = String(shellKey || '').toLowerCase();
    const productionId = PRODUCTION_ID_BY_SHELL_KEY[key] || canonicalHeroId(key);
    const base = Array.isArray(fallback) ? fallback : ['PASSIVE', 'A1', 'A2'];
    const copy = GOLD_SKILL_COPY[productionId] || {};
    return [
      copy.PASSIVE || base[0] || 'PASSIVE',
      copy.A1 || base[1] || 'A1',
      copy.A2 || base[2] || 'A2',
    ];
  };
  // A1.5 — the ONE skill-details projection for BOTH Fighter Select sides.
  // P1, P2 and the BOT opponent all resolve through this exact function:
  // heroRegistry (displayName + archiveProfile.description + resolved L1
  // config) is the single skill-data authority, GOLD_SKILL_COPY supplies the
  // canonical Pick/HUD names, and heroUiArt supplies the approved icons.
  // Nothing is fabricated: a slot without an authored description returns an
  // empty desc, and numeric facts are exposed only when the resolved config
  // actually carries them. Presentation only — this never unlocks, selects
  // or mutates anything.
  function passiveSemantic(id) {
    const reg = heroRegistry();
    let cfg = null;
    try {
      cfg = reg && typeof reg.resolveSkillLevel === 'function'
        ? reg.resolveSkillLevel(id, 'PASSIVE', 1) : null;
    } catch (e) { cfg = null; }
    cfg = cfg || {};
    const cooldown = Number(cfg.cooldown) || 0;
    const maxCharges = Number(cfg.maxCharges) > 0 ? Number(cfg.maxCharges) : 1;
    let duration = 0;
    for (const key of ['activeWindow', 'gameplayDuration', 'active', 'duration']) {
      const value = Number(cfg[key]);
      if (Number.isFinite(value) && value > 0) { duration = value; break; }
    }
    if (maxCharges > 1) return skillSemantic('charges', maxCharges, cooldown, duration);
    if (duration > 0) return skillSemantic('duration', maxCharges, cooldown, duration);
    if (cooldown > 0) return skillSemantic('cooldown', maxCharges, cooldown, duration);
    return 'ALWAYS ACTIVE';
  }
  BRIDGE.skillDetailsFor = function skillDetailsFor(shellKey) {
    const key = String(shellKey || '').toLowerCase();
    if (!key) return null;
    const productionId = PRODUCTION_ID_BY_SHELL_KEY[key] || canonicalHeroId(key);
    const reg = heroRegistry();
    const hero = reg && reg.HEROES ? reg.HEROES[productionId] : null;
    if (!hero || !hero.skills) return null;
    const art = heroUiArt(key) || {};
    const copy = GOLD_SKILL_COPY[productionId] || {};
    const heroCopy = GOLD_HERO_COPY[key] || {};
    const meta = window.APEX_ARSENAL_META;
    const slots = ['PASSIVE', 'A1', 'A2'];
    const skills = slots.map((slot, index) => {
      const def = hero.skills[slot] || null;
      const skillMeta = slot === 'PASSIVE' ? null : heroSkillMeta(productionId, slot);
      return {
        slot,
        name: copy[slot]
          || (def && def.displayName ? String(def.displayName).toUpperCase() : slot),
        // Authored gameplay description (Field Archive copy). Never invented.
        desc: (def && def.archiveProfile && def.archiveProfile.description) || '',
        meta: slot === 'PASSIVE' ? passiveSemantic(productionId) : skillMeta.desc,
        icon: Array.isArray(art.skillIcons) ? (art.skillIcons[index] || '') : '',
        cooldown: skillMeta ? skillMeta.cooldown : 0,
        duration: skillMeta ? skillMeta.duration : 0,
        maxCharges: skillMeta ? skillMeta.maxCharges : 1,
      };
    });
    return {
      shellKey: key,
      productionId,
      name: heroCopy.name
        || (reg && typeof reg.displayNameFor === 'function' && reg.displayNameFor(productionId))
        || productionId,
      tag: heroCopy.tag || '',
      accent: FALLBACK_ACCENTS[key] || '#d7bd72',
      portrait: art.battleAvatar || art.portrait || art.art || '',
      playable: isProductionPlayable(productionId),
      owned: !!(meta && typeof meta.owns === 'function' && meta.owns(productionId)),
      skills,
    };
  };
  function heroIdOf(fighter) {
    return (fighter && (fighter.heroId || fighter.name)) ? String(fighter.heroId || fighter.name).toUpperCase() : null;
  }
  // Real production skill state (hero-rework combatants own the truth):
  //   ct.skills[slot].{charges, rechargeLeft, cdLeft, cfg.{maxCharges,cooldown}}
  //   ct.__ctl.cooldownLeft(slot) -> seconds until usable (0 = ready)
  // The Gold cards project THAT truth every frame. A Cast event is a visual
  // cue only and can never become cooldown authority.
  function skillTruthFor(fighter, slot) {
    const ct = fighter && (fighter.__hrCombatant || (fighter.anchor && fighter.anchor.__hrCombatant));
    if (!ct) return null;
    const s = ct.skills && ct.skills[slot];
    if (!s) return null;
    const cfg = s.cfg || {};
    const maxCharges = Number(cfg.maxCharges) > 0 ? Number(cfg.maxCharges) : 1;
    const cooldown = Number.isFinite(Number(cfg.cooldown)) && Number(cfg.cooldown) > 0
      ? Number(cfg.cooldown) : 10;
    let charges = Number.isFinite(Number(s.charges)) ? Number(s.charges) : maxCharges;
    charges = Math.max(0, Math.min(maxCharges, charges));
    let nextIn;
    if (maxCharges > 1) {
      // Charge skills may be READY with one charge while another charge is
      // already recharging. cooldownLeft() intentionally reports 0 in that
      // playable state, so rechargeLeft is the truthful HUD source.
      nextIn = charges < maxCharges ? Math.max(0, Number(s.rechargeLeft) || 0) : 0;
    } else if (ct.__ctl && typeof ct.__ctl.cooldownLeft === 'function') {
      nextIn = Math.max(0, Number(ct.__ctl.cooldownLeft(slot)) || 0);
    } else {
      nextIn = Math.max(0, Number(s.cdLeft) || 0);
    }
    if (maxCharges <= 1) {
      // cdLeft-authoritative skills own no charge pool (the runtime leaves
      // s.charges undefined), so the fallback above would report a permanent
      // charge. The Gold tile law is charges>0 -> READY: a fabricated charge
      // makes the tile say READY through the whole cooldown while tryCast
      // rejects. For these skills the one truthful charge count IS
      // castability — the same nextIn the authority gates on.
      charges = nextIn > 0 ? 0 : 1;
    }
    const meta = heroSkillMeta(heroIdOf(fighter) || (ct.heroId || ''), slot);
    const kind = maxCharges > 1 ? 'charges' : meta.kind;
    return {
      name: meta.name,
      cd: cooldown,
      max: maxCharges,
      charges,
      nextIn,
      truth: true,
      kind,
      duration: meta.duration,
      icon: meta.icon,
      desc: skillSemantic(kind, maxCharges, cooldown, meta.duration),
    };
  }
  function skillProjection(fighter) {
    const quest=window.APEX_ARSENAL?.state;
    if(quest?.questBreachEncounter===true&&fighter===window.fighters?.[0]){
      const companion=quest.questBreachCompanionSkills?.skillProjection?.();
      if(companion)return companion;
    }
    const heroId = heroIdOf(fighter);
    const out = [];
    for (let k = 0; k < 2; k++) {
      const slot = k === 0 ? 'A1' : 'A2';
      const truth = skillTruthFor(fighter, slot);
      if (truth) {
        out.push(truth);
        continue;
      }
      // No production combatant yet (pre-match / non-rework): report the
      // authored cooldown with an explicit not-truth marker so the HUD never
      // presents invented readiness.
      const meta = heroId ? heroSkillMeta(heroId, slot) : { name: slot, cooldown: 10, maxCharges: 1, duration: 0, kind: 'cooldown', icon: '', desc: '10.0S COOLDOWN' };
      out.push({
        name: meta.name,
        cd: meta.cooldown,
        max: meta.maxCharges,
        charges: meta.maxCharges,
        nextIn: 0,
        castUntil: false,
        truth: false,
        castable: false,
        castReason: 'syncing',
        mechanic: '',
        activeRemainSec: 0,
        mitigationPct: 0,
        kind: meta.kind,
        duration: meta.duration,
        icon: meta.icon,
        desc: meta.desc,
      });
    }
    return out;
  }
  function weaponProjection(fighter) {
    const holder = fighter && fighter.data && fighter.data.arsenal;
    if (!holder || !holder.def) return null;
    const def = holder.def;
    const weaponId = String(holder.weaponId || '').toUpperCase();
    // OWNER LAW (R52, ammo x/y like Gold): the magazine/ammo authority is the
    // ONE weapon config table (`APEX_ARSENAL_CONFIG.WEAPONS`), never the
    // behaviour def — the behaviour def carries routing (activate/update/
    // spriteKey), not numbers, so reading `def.shots` reported every firearm as
    // UNARMED and the HUD could never count ammo.
    const cfg = window.APEX_ARSENAL_CONFIG;
    const spec = (cfg && cfg.WEAPONS && cfg.WEAPONS[weaponId]) || null;
    const shots = Number(def.shots) || Number(spec && spec.shots) || 0;
    const fired = Number(holder.shotsFired) || 0;
    const name = (cfg && cfg.weaponDisplayName && weaponId)
      ? cfg.weaponDisplayName(weaponId)
      : (def.art || (spec && spec.art) || weaponId.replace(/_/g, ' ') || 'UNARMED');
    const family = def.family || (spec && spec.family) || (def.category === 'ranged' ? 'RANGED' : 'MELEE');
    let asset = '';
    try {
      const av = window.APEX_ARSENAL_AV;
      const meta = av && typeof av.weaponMeta === 'function' ? av.weaponMeta(weaponId) : null;
      if (meta && meta.file) asset = '/assets/arsenal/' + String(meta.file).replace(/^\/+/, '');
    } catch (e) {}
    const usesAmmo = shots > 0;
    let tier = holder && holder.meta && holder.meta.tier ? String(holder.meta.tier) : '';
    if (!tier && cfg && typeof cfg.tierOf === 'function') {
      try { tier = String(cfg.tierOf(weaponId) || ''); } catch (e) {}
    }
    const tierColor = tier && cfg && cfg.TIER_COLORS ? String(cfg.TIER_COLORS[tier] || '') : '';
    return {
      id: weaponId,
      name: String(name).toUpperCase(),
      type: String(family).toUpperCase(),
      asset,
      tier,
      tierColor,
      index: 0,
      mag: usesAmmo ? shots : 0,
      ammo: usesAmmo ? Math.max(0, shots - fired) : 0,
      usesAmmo,
      reloading: false,
      alt: 'UNARMED',
    };
  }
  function vitalsProjection(fighter) {
    if (!fighter) return null;
    return {
      hp: Number(fighter.hp) || 0,
      maxHp: Number(fighter.maxHp) || 1000,
    };
  }
  function projection() {
    const arsenal = window.APEX_ARSENAL;
    const state = arsenal && arsenal.state ? arsenal.state : null;
    const combat = window.APEX_COMBAT_HUD;
    const base = (combat && typeof combat.projection === 'function') ? combat.projection() : null;
    const fighters = window.fighters;
    const questRoster = state?.questMultiActor && Array.isArray(fighters)
      ? [fighters.filter(f => f?.questTeam === 'ALLY'), fighters.filter(f => f?.questTeam === 'HOSTILE')] : null;
    const sides = [];
    const fighterPos = [];
    for (let i = 0; i < 2; i++) {
      const group = questRoster ? questRoster[i] : null;
      const f = questRoster ? (group[0] || null) : (Array.isArray(fighters) ? fighters[i] : null);
      // 1v1 combat projection names the first two bodies. Quest is two TEAMS.
      const projSide = questRoster ? null : (base && Array.isArray(base.sides) ? base.sides[i] : null);
      const identity = (projSide && projSide.identity) || {};
      const vitals = (projSide && projSide.vitals) || {};
      const liveHeroId = canonicalHeroId(identity.heroId || heroIdOf(f) || '');
      const shellKey = GOLD_SHELL_KEY_BY_PRODUCTION_ID[liveHeroId] || liveHeroId.toLowerCase();
      const art = heroUiArt(shellKey) || {};
      const copy = GOLD_HERO_COPY[shellKey] || {};
      const skills = skillProjection(f);
      // Read-only legality + real simulation active duration come strictly from
      // heroReworkRuntime authorities (zero side effects, zero wall-clock drift).
      if (f && window.APEX_HERO_REWORK) {
        const hr = window.APEX_HERO_REWORK;
        const cfg = window.APEX_ARSENAL_CONFIG;
        for (let k = 0; k < skills.length; k++) {
          const slot = k ? 'A2' : 'A1';
          if (typeof hr.observeAbilityCastability === 'function') {
            const legality = hr.observeAbilityCastability(f, slot);
            if (legality) {
              skills[k].castable = legality.known !== false && legality.castable === true;
              skills[k].castReason = legality.reason || 'condition';
              skills[k].mechanic = legality.mechanic || '';
              if (legality.targetWeaponId) {
                skills[k].targetWeaponId = legality.targetWeaponId;
                const disp = (cfg && typeof cfg.weaponDisplayName === 'function')
                  ? cfg.weaponDisplayName(legality.targetWeaponId)
                  : String(legality.targetWeaponId).replace(/_/g, ' ');
                skills[k].targetName = String(disp || legality.targetWeaponId).toUpperCase();
              } else {
                skills[k].targetWeaponId = '';
                skills[k].targetName = '';
              }
              if (legality.targetSlotId != null) skills[k].targetSlotId = legality.targetSlotId;
            }
          }
          if (typeof hr.observeAbilityActiveWindow === 'function') {
            const activeWin = hr.observeAbilityActiveWindow(f, slot);
            if (activeWin) {
              skills[k].activeRemainSec = activeWin.active ? activeWin.remainSec : 0;
              skills[k].mitigationPct = activeWin.active ? (activeWin.mitigationPct || 0) : 0;
            }
          }
        }
      }
      // E01 J unlock after R2, K unlock only on successful J Cast.
      if(state?.questReflex===true&&i===0){
        const phase=state.questReflexGate?.snapshot()?.phase;
        skills[0].locked=!['J_CAST','K_CAST','BOTH_HALF'].includes(phase);
        skills[1].locked=!['K_CAST','BOTH_HALF'].includes(phase);
      }
      const isVie = window.APEX_I18N?.getLanguage?.() === 'vie';
      const battleMode = String(state?.battleMode || '').toUpperCase();
      const isBotMode = battleMode === 'BOT' || !!state?.questMultiActor;
      const roleHint = isBotMode
        ? (i === 0 ? (isVie ? 'BẠN · TỰ ĐÁNH' : 'YOU · AUTO FIGHT') : (isVie ? 'BOT · TỰ ĐỘNG' : 'BOT · AUTO AI'))
        : (i === 0 ? (isVie ? 'P1 · TỰ ĐÁNH' : 'P1 · AUTO FIGHT') : (isVie ? 'P2 · TỰ ĐÁNH' : 'P2 · AUTO FIGHT'));
      const unarmedType = isVie ? 'TỰ ĐỘNG NHẶT' : 'AUTO PICKUP';
      const weapon = weaponProjection(f) || { id: 'UNARMED', name: 'UNARMED', type: 'AUTO PICKUP', asset: '', tier: '', tierColor: '', index: 0, mag: 0, ammo: 0, usesAmmo: false, reloading: false, alt: '' };
      if (weapon.id === 'UNARMED') {
        weapon.name = isVie ? 'TAY KHÔNG' : 'UNARMED';
        weapon.type = unarmedType;
      }
      const vitalsFallback = vitalsProjection(f) || { hp: 0, maxHp: 1000 };
      const teamVitals = group ? {
        hp: group.reduce((sum, actor) => sum + Math.max(0, Number(actor.hp) || 0), 0),
        maxHp: group.reduce((sum, actor) => sum + Math.max(0, Number(actor.maxHp) || 0), 0)
      } : null;
      const teamName = group ? (i===0?'NEWBOT':state?.mobileTour&&f?.name==='HUNTER'?'HUNTER':(state?.questReflex?'T.O.T':'SCRAP')) : null;
      sides.push({
        hp: teamVitals ? teamVitals.hp : ((vitals && Number.isFinite(vitals.hp)) ? vitals.hp : vitalsFallback.hp),
        maxHp: teamVitals ? teamVitals.maxHp : ((vitals && Number.isFinite(vitals.maxHp)) ? vitals.maxHp : vitalsFallback.maxHp),
        rage: (vitals && Number.isFinite(vitals.rage)) ? vitals.rage : 0,
        accent: identity.color || (f && f.color) || '#ffffff',
        name: teamName || identity.name || (f && f.name) || '',
        identity: {
          heroId: liveHeroId,
          name: teamName || identity.name || (f && f.name) || '',
          tag: copy.tag || '',
          roleHint,
          battleAvatar: art.battleAvatar || art.portrait || '',
          accent: identity.color || (f && f.color) || '#ffffff',
        },
        skills,
        weapon,
        // Control labels come from the ACCEPTED production key law, so the HUD
        // can never advertise a key the engine does not accept:
        //   P1 J/K; Local P2 = the right-hand numpad pair (Numpad1/Numpad2 —
        //   the top-row Digit1/Digit2 pair is inert by owner law); BOT P2 = CPU
        //   (no human keys).
        keyLabels: keyLabelsForSide(i),
      });
      if (f) fighterPos.push({ x: f.x, y: f.y, aim: Number.isFinite(f.aim) ? f.aim : 0 });
      else fighterPos.push(null);
    }
    // TIMER TRUTH (2026-10-05): production Arsenal owns ELAPSED time only
    // (AQ.state.time starts at 0 and increases) and has no best-of-three
    // round/win system. Present it as elapsed time; never fabricate a
    // countdown, a round number or win pips.
    const elapsed = state && Number.isFinite(state.time) ? Math.max(0, Number(state.time)) : 0;
    const matchState = {
      timer: elapsed,
      timeSemantics: 'elapsed',
      roundAuthority: false,
      ko: !!(state && state.over && !state.questMultiActor),
      sides,
      // Metadata only: the live Gold HUD still has TWO original rails.
      // Q3 segmentation will use these independent real actor HP entries.
      questTeams: questRoster ? questRoster.map(group => group.map(f => ({
        id: f.questId, hp: Math.max(0, Number(f.hp)||0), maxHp: Math.max(0, Number(f.maxHp)||0)
      }))) : null,
    };
    return { state: matchState, fighters: fighterPos };
  }
  // Accepted production key law per side (see heroReworkRuntime J/K and the
  // Local P2 right-hand numpad seam: Numpad1 -> A1, Numpad2 -> A2).
  //
  // OWNER CORRECTION (2026-10-07): the tile badge used to read "1"/"2" while
  // the accepted physical pair is the RIGHT-HAND NUMPAD. A bare "1" reads as
  // the number row, so the badge now names the pair it means ("NUM1"/"NUM2")
  // and matches the desk control line ("LOCAL · NUM 1 2"). This is a copy
  // truth fix, not a second input law: the accepted codes are unchanged.
  function keyLabelsForSide(sideIndex) {
    const arsenal = window.APEX_ARSENAL;
    const battleMode = arsenal && arsenal.state ? arsenal.state.battleMode : null;
    if (sideIndex === 0) return ['J', 'K'];
    return battleMode === 'BOT' ? ['CPU', 'CPU'] : ['NUM1', 'NUM2'];
  }

  let pumpId = 0;
  let lastKo = null;
  let lastKoAt = 0;
  // ── result / return ─────────────────────────────────────────────────────
  // The Gold HUD owns the result presentation (canonical K.O./TIME stamp +
  // win counter). Once that presentation has played out (or the player taps /
  // presses Escape/Enter/Space after the brief K.O. impact grace window), the
  // six-phase owner Gold Result Summary mounts inside #apex-real-match-result.
  const RESULT_HOLD_MS = 2400; // donor K.O. stamp (1700ms) + crisp readout margin
  const RESULT_SKIP_GRACE_MS = 600; // protects against accidental last-hit taps
  let resultFrame=null,resultData=null,resultReady=false,resultTimeout=0,resultRetryTimer=0;
  // No route guessed: the real game bridge owns the only 1v1 outcome and
  // keeps the six-phase owner Gold inside an isolated iframe.
  function clearGoldResult(){
    if(resultTimeout){clearTimeout(resultTimeout);resultTimeout=0;}
    if(resultRetryTimer){clearTimeout(resultRetryTimer);resultRetryTimer=0;}
    if(resultFrame){resultFrame.remove();resultFrame=null;}
    resultData=null;resultReady=false;
  }
  function returnFromGoldResult(){
    clearGoldResult();
    // Leaving the match ends the result hold; a stale battle-result class would
    // otherwise keep Escape/Enter/Space and pause gating in the post-match state.
    try{
      if(document.body?.classList?.contains('battle-result')){
        document.body.classList.remove('battle-result');
        window.dispatchEvent(new Event('apex:battle-result-changed'));
      }
    }catch(_){}
    try{window.postMessage({type:'APEX_CHAOS_BATTLE_EXIT'},window.location.origin);}catch(_){
      try{window.postMessage({type:'APEX_CHAOS_BATTLE_EXIT'},'*');}catch(__){}
    }
  }
  function resultGoldUrl(){
    // CP4: resolve through the app entry base (root and nested /html/<id>/
    // hosting alike). Append runtime revision to prevent stale browser caches.
    const rev=typeof window.APEX_ARSENAL_RUNTIME_REVISION==='string'&&window.APEX_ARSENAL_RUNTIME_REVISION
      ?('?v='+encodeURIComponent(window.APEX_ARSENAL_RUNTIME_REVISION)):'';
    try{
      const base=window.APEX_APP_ENTRY_BASE;
      if(base)return new URL('result-gold/index.html'+rev,base).href;
    }catch(_){}
    try{return new URL('../result-gold/index.html'+rev,document.baseURI).href;}catch(_){}
    return '/result-gold/index.html'+rev;
  }
  function postResultPayload(frame,data){
    try{
      if(!frame||!frame.contentWindow||!data)return;
      frame.contentWindow.postMessage({
        type:'APEX_RESULT_GOLD_PAYLOAD',match:data
      },window.location.origin);
      try{frame.focus?.({preventScroll:true});frame.contentWindow.focus?.();}catch(_){}
    }catch(_){}
  }
  function showGoldResult(data){
    if(!data||!battleLiveRunning||!hudMounted)return false;
    if(resultFrame&&resultFrame.isConnected)return true;
    clearGoldResult();
    // Ensure Tactical Pause is closed and inactive before mounting Result Summary.
    window.__apexBattlePaused=false;
    try{window.APEX_BATTLE_PAUSE?.close?.(true);}catch(_){}
    const frame=document.createElement('iframe');
    frame.id='apex-real-match-result';
    frame.title='APEX CHAOS — Kết quả trận đấu';
    frame.setAttribute('aria-label','Kết quả trận đấu');
    frame.style.cssText='position:fixed;inset:0;width:100vw;height:100dvh;'+
      'border:0;background:#07080b;z-index:2147483600;display:block';
    resultFrame=frame;resultData=data;resultReady=false;
    frame.addEventListener('load',()=>{
      if(resultFrame!==frame||!resultData)return;
      // Defensive handshake retry: if the iframe mounted and sent READY cleanly,
      // onGoldResultMessage handles it immediately; if a slow script tick settles
      // right after load, resend the payload so the summary never stalls blank.
      if(resultRetryTimer)clearTimeout(resultRetryTimer);
      resultRetryTimer=setTimeout(()=>{
        resultRetryTimer=0;
        if(resultFrame===frame&&resultData&&!resultReady){
          resultReady=true;
          if(resultTimeout){clearTimeout(resultTimeout);resultTimeout=0;}
          postResultPayload(frame,resultData);
          try{window.dispatchEvent(new Event('apex:gold-result-ready'));}catch(_){}
        }
      },320);
    });
    frame.src=resultGoldUrl();
    document.body.appendChild(frame);
    try{
      const local=String(data?.meta?.mode||'').toUpperCase().includes('LOCAL');
      const p1Won=data?.players?.[0]?.outcome==='victory';
      window.apexUiSfx?.play?.(local||p1Won?'result.win':'result.loss');
    }catch(_){/* result presentation never depends on optional UI audio */}
    // A missing build must not trap users in a black screen forever.
    resultTimeout=setTimeout(()=>{if(!resultReady&&resultFrame===frame)returnFromGoldResult()},12000);
    return true;
  }
  BRIDGE.isResultOpen=function isResultOpen(){
    return Boolean(resultFrame&&resultFrame.isConnected);
  };
  BRIDGE.presentResultNow=function presentResultNow(opts){
    if(resultFrame&&resultFrame.isConnected)return 'open';
    const state=window.APEX_ARSENAL?.state;
    if(!hudMounted||!battleLiveRunning||!state||state.questMultiActor||!state.over)return false;
    const force=Boolean(opts&&opts.force===true);
    if(!force&&lastKoAt>0&&(performance.now()-lastKoAt)<RESULT_SKIP_GRACE_MS){
      return 'grace';
    }
    cancelResultReturn();
    const resolved=state.resultGold||null;
    if(showGoldResult(resolved))return 'shown';
    returnFromGoldResult();
    return 'exited';
  };
  window.addEventListener('message',function onGoldResultMessage(event){
    if(!resultFrame||event.source!==resultFrame.contentWindow
        ||event.origin!==window.location.origin)return;
    if(event.data?.type==='APEX_RESULT_GOLD_READY'){
      resultReady=true;
      if(resultTimeout){clearTimeout(resultTimeout);resultTimeout=0;}
      if(resultRetryTimer){clearTimeout(resultRetryTimer);resultRetryTimer=0;}
      postResultPayload(resultFrame,resultData);
      window.dispatchEvent(new Event('apex:gold-result-ready'));
    }else if(event.data?.type==='APEX_RESULT_GOLD_CONTINUE'
      &&resultData&&(!event.data.matchId||event.data.matchId===resultData?.meta?.id)){
      if (window.APEX_OWNER_TOOLS?.isRecordingResultHold?.()) {
        window.addEventListener('apex:owner-result-recorded',returnFromGoldResult,{once:true});
      } else returnFromGoldResult();
    }
  });

  let resultReturnTimer = 0;
  function scheduleResultReturn() {
    if (resultReturnTimer) return;
    resultReturnTimer = setTimeout(() => {
      resultReturnTimer = 0;
      if (!hudMounted) return;
      const resolved=window.APEX_ARSENAL?.state?.resultGold||null;
      if(!showGoldResult(resolved))returnFromGoldResult();
    }, RESULT_HOLD_MS);
  }
  function cancelResultReturn() {
    if (resultReturnTimer) {
      clearTimeout(resultReturnTimer);
      resultReturnTimer = 0;
    }
  }

  let lastHudTick=0;
  function pump(now) {
    // An already queued callback after unmount clears itself instead of
    // recreating a permanent background RAF chain.
    if (!hudMounted) { pumpId = 0; return; }
    pumpId = requestAnimationFrame(pump);
    // Pause HUD telemetry projection only when Tactical Pause is active.
    // (__apexParentRuntimePaused belongs to the suspended Home #stage behind battle.)
    if (window.__apexBattlePaused) {
      lastHudTick = now;
      return;
    }
    const seam = window.APEX_GOLD_HUD;
    if (!seam) return;
    const proj = projection();
    if (typeof seam.applyState === 'function') seam.applyState(proj.state);
    if (typeof seam.syncFighters === 'function') seam.syncFighters(proj.fighters);
    const dt=lastHudTick?Math.min(.05,Math.max(0,(now-lastHudTick)/1000)):0;
    lastHudTick=now;seam.tick?.(dt,now);
    const arsenal = window.APEX_ARSENAL;
    const state = arsenal && arsenal.state ? arsenal.state : null;
    // Quest result is owned by the Quest Director, not Gold's 1v1 win
    // counter or 2400 ms auto-return. The two systems must not race.
    const over = state && !state.questMultiActor && state.over ? String(state.over) : null;
    if (over && over !== lastKo) {
      lastKo = over;
      lastKoAt = performance.now();
      // ONE result signal for the shell: once the brief K.O. impact grace
      // window passes, any tap/Escape/Enter/Space fast-forwards straight into
      // the Gold Result Summary (never skipping or deleting resultGold).
      try {
        document.body.classList.add('battle-result');
        window.dispatchEvent(new Event('apex:battle-result-changed'));
      } catch (error) {}
      // Production truth: winnerSide is combatant identity and survives
      // same-hero Local matches. state.over is legacy display copy only.
      const fighters = window.fighters;
      let winnerIdx = state && state.winnerSide === 'P1' ? 0
        : (state && state.winnerSide === 'P2' ? 1 : -1);
      // Compatibility for old recorded states that predate winnerSide: resolve
      // by name ONLY when exactly one side matches. Same-name ambiguity stays
      // unknown instead of silently crediting P1.
      if (winnerIdx < 0 && Array.isArray(fighters)) {
        const matches = [];
        for (let i = 0; i < fighters.length; i++) {
          if (fighters[i] && String(fighters[i].name) === over) matches.push(i);
        }
        if (matches.length === 1) winnerIdx = matches[0];
      }
      const loserIdx = winnerIdx === 0 ? 1 : winnerIdx === 1 ? 0 : -1;
      if (winnerIdx >= 0 && typeof seam.ko === 'function') seam.ko(winnerIdx, loserIdx);
      else if (typeof seam.ko === 'function') seam.ko(-1, -1);
      // Draw/time-out still returns: the stamp reads TIME and the shell goes
      // back to fighter select either way.
      scheduleResultReturn();
    }
    if (!over) {
      lastKo = null;
      lastKoAt = 0;
      if (document.body.classList.contains('battle-result')) {
        document.body.classList.remove('battle-result');
        try { window.dispatchEvent(new Event('apex:battle-result-changed')); } catch (_) {}
      }
    }
  }
  function startPump() {
    lastHudTick=0;
    lastKo = null;
    if (document.body.classList.contains('battle-result')) document.body.classList.remove('battle-result');
    cancelResultReturn();
    if (!pumpId) pumpId = requestAnimationFrame(pump);
  }

  // ── production event surface for tooling/evidence (read-only) ────────────
  window.APEX_GOLD_PROJECTION = projection;

  window.apexGoldProductBridge = 'ready';
})();

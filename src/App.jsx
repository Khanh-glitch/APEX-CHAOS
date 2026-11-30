import React, { useEffect, useRef, useState } from 'react';
import { attachBootStartViewportGuard } from './game/bootStartViewportGuard.js';
import {
  loadBattleGameRuntimes,
  loadDeferredGameRuntimes,
  loadMenuInteractiveRuntimes,
  loadProductMusicBootRuntime,
  scheduleDeferredGameRuntimes,
} from './game/runtimeLoader.js';
import { APEX_ARSENAL_RUNTIME_REVISION, preloadRuntimeSources } from './game/runtimeManifest.js';
import {
  getProductSurface,
  installProductSurfaceAuthority,
} from './game/productSurface.js';
import {
  beginPerfSpan,
  markBootInteractive,
  markBootPhase,
  markLoaderHidden,
} from './game/performanceMetrics.js';
import { GOLD_SHELL_URL, HERO_BATTLE_RIGS, HERO_BATTLE_RIG_ASSETS } from './game/goldAssetManifest.js';
import { apexAppUrl } from './game/appRoot.js';
import { installSceneTransitionCoordinator } from './game/sceneTransitionCoordinator.js';
import goldFontParityCSS from './game/goldFontParity.css?raw';
import goldSkillArtBoundsCSS from './game/goldSkillArtBounds.css?raw';
import CosmeticLocker from './game/cosmetics/FieldArchiveC03.jsx';
import GoldMissionAccountHost from './ui/GoldMissionAccountHost.jsx';
import ProductSessionNavigator from './ui/ProductSessionNavigator.jsx';
import FirstPlayGuide from './ui/FirstPlayGuide.jsx';
import RewardToast from './ui/RewardToast.jsx';
import AchievementToast from './ui/AchievementToast.jsx';
import SkinUnlockCelebration from './ui/SkinUnlockCelebration.jsx';
import FreeBattleBeyondHud from './ui/FreeBattleBeyondHud.jsx';
import BattlePauseOverlay from './ui/BattlePauseOverlay.jsx';
import AaaVisualPolishController from './ui/AaaVisualPolishController.jsx';
import BootRecovery from './ui/BootRecovery.jsx';
import { withLoadDeadline } from './game/loadDeadline.js';
import './game/botWave/wavePreviewEntry.css';

const once = { loaded: false };
// §A4 / 2026-10-05 correction slice — ONE product music authority.
// The single existing menu-media element IS the product theme element: there
// is exactly one persistent HTMLMediaElement for product music (the Gold
// bridge must never create a second Audio for music) and its source is the
// owner Forward Drive theme (AV preload), not a second menu BGM.
// Owner law: music fades in/out over ~300–450ms.
const MENU_MUSIC_FADE_MS = 380;
const MENU_MUSIC_VOLUME = 0.48;
// Product surfaces where the Forward Drive theme is allowed. Everything else
// (Lucky Draw, Upgrade, Missions, Shop, an actual match) is music-off.
const MENU_MUSIC_ALLOWED_SURFACES = new Set(['home', 'mode', 'fighter', 'transition']);

function injectApexEngine(scriptRef, engineSrc) {
  if (window.__apexEngineReady) return Promise.resolve();
  if (window.__apexEngineLoadPromise) return window.__apexEngineLoadPromise;
  const endEngineTiming = beginPerfSpan('engine', engineSrc);
  window.__apexEngineLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = engineSrc;
    script.async = false;
    script.dataset.apexEngine = 'true';
    const finishRuntimeLoad = () => {
      const bridge = document.createElement('script');
      bridge.textContent = `
        try { window.goToMenu = goToMenu; } catch (error) {}
        try { window.startMatch = startMatch; } catch (error) {}
      `;
      bridge.dataset.apexEngineBridge = 'true';
      document.body.appendChild(bridge);
      window.__apexEngineReady = true;
      endEngineTiming({ ok: true });
      resolve();
    };
    script.onload = async () => {
      try {
        markBootPhase('engine-ready');
        // Tier 1 — only the menu-interactive runtime chain (§A2). Everything
        // else loads as background warmup or route intent.
        await loadMenuInteractiveRuntimes();
        markBootPhase('menu-runtime-ready');
        window.__apexEnsureDeferredRuntimes = loadDeferredGameRuntimes;
        window.APEX_ARSENAL_RUNTIME_REVISION = APEX_ARSENAL_RUNTIME_REVISION;
        window.__apexEnsureBattleRuntimes = loadBattleGameRuntimes;
        finishRuntimeLoad();
      } catch (error) {
        console.warn('[asset-loader] Failed menu-interactive game runtime.', error);
        window.__apexEngineLoadPromise = null;
        endEngineTiming({ ok: false, error: String(error?.message || error) });
        reject(error);
      }
    };
    script.onerror = () => {
      console.warn(`[asset-loader] Failed engine script: ${engineSrc}`);
      window.__apexEngineLoadPromise = null;
      endEngineTiming({ ok: false, error: `Failed to load ${engineSrc}` });
      reject(new Error(`Failed to load ${engineSrc}`));
    };
    document.body.appendChild(script);
    scriptRef.current = script;
  });
  return window.__apexEngineLoadPromise;
}

// PASS B — universal combat HUD side panel (authority §3/§6).
// React owns this markup; the engine + APEX_COMBAT_HUD only WRITE into these
// ids (cached refs, change-only). Engine-owned ids (p1/p2-name, -hp,
// -hp-loss, -hp-text, -rage) are MOVED here from the legacy top header —
// the engine keeps writing them exactly as before.
function CombatPanelSide({ side }) {
  const p = `p${side}`;
  const isP1 = side === 1;
  return (
    <aside id={`${p}-combat-panel`} className={`combat-panel cp-side-p${side}`} aria-label={`Player ${side} combat panel`}>
      <section className="cp-identity">
        <div className="cp-fighter-head">
          <div className="cp-fighter-copy">
            <div className="cp-eyebrow">{isP1 ? 'P1 · PLAYER SIDE' : 'P2 · RIVAL SIDE'}</div>
            <div className="name" id={`${p}-name`}>P{side}</div>
          </div>
          <span className="cp-chip" id={`${p}-cp-chip`} />
        </div>
        <div className="cp-hp-wrap">
          <div className="cp-hp-label">
            <span>HP</span>
            <span className="hp-text" id={`${p}-hp-text`}>1000 / 1000</span>
          </div>
          <div className="hp-bar-bg">
            <div className="hp-loss-trail" id={`${p}-hp-loss`} />
            <div className="hp-bar-fill" id={`${p}-hp`} />
            <div className="cp-hp-ticks" />
          </div>
          <div className="rage-indicator" id={`${p}-rage`}>RAGE ACTIVE</div>
        </div>
      </section>

      <div className="cp-section-title cp-pressure-title">RECENT PRESSURE</div>
      <section className="cp-burst" id={`${p}-burst`}>
        <div className="cp-burst-top">
          <div className="cp-burst-stack">
            <div className="cp-burst-kicker">ROLLING 1.2S</div>
            <div className="cp-burst-readout">
              <span className="cp-burst-total" id={`${p}-burst-total`}>0</span>
              <span className="cp-burst-unit">DMG</span>
            </div>
            <div className="cp-burst-meta">
              <span className="cp-burst-hits" id={`${p}-burst-hits`}>0 HITS</span>
              <span className="cp-burst-crits" id={`${p}-burst-crits`}>0 CRIT</span>
            </div>
          </div>
          <div className="cp-burst-label" id={`${p}-burst-label`} />
        </div>
        <div className="cp-burst-track">
          <div className="cp-burst-fill" id={`${p}-burst-fill`} />
        </div>
      </section>

      <section className="cp-combat-stage">
        <div className="cp-loadout-shell" id={`${p}-loadout`}>
          <div className="cp-loadout-kicker">CURRENT LOADOUT</div>
          <div className="cp-loadout-top">
            <div className="cp-loadout-copy">
              <div className="cp-loadout-name" id={`${p}-loadout-name`}>—</div>
              <div className="cp-loadout-line">
                <span className="cp-loadout-family" id={`${p}-loadout-family`} />
                <span className="cp-loadout-tier" id={`${p}-loadout-tier`} />
              </div>
              <div className="cp-loadout-state" id={`${p}-loadout-state`}>UNARMED</div>
            </div>
            <div className="cp-loadout-art">
              <canvas id={`${p}-loadout-canvas`} className="cp-loadout-canvas" width="480" height="240" />
              <div className="cp-loadout-fallback" id={`${p}-loadout-fallback`}>
                <span className="cp-glyph" id={`${p}-cp-glyph`}>—</span>
                <span className="cp-fallback-label" id={`${p}-loadout-fallback-label`}>UNARMED</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="cp-section-title cp-energy-title-row">ENERGY</div>
      <section className="cp-energy" id={`${p}-energy`}>
        <div className="cp-energy-head">
          <span className="cp-energy-kicker">COMBAT RESOURCE</span>
          <span className="cp-energy-val" id={`${p}-energy-val`}>0</span>
        </div>
        <div className="cp-energy-track">
          <div className="cp-energy-fill" id={`${p}-energy-fill`} />
          <span className="cp-energy-ready" id={`${p}-energy-state`} />
        </div>
      </section>

      <section className="cp-robot-passive" id={`${p}-robot-passive`} hidden aria-label="Robot rolling burst milestones">
        <div className="cp-robot-head"><span>BURST 1.2S</span><strong id={`${p}-robot-count`}>0 / 150</strong></div>
        <div className="cp-robot-rail">{[0,1,2,3,4,5].map(i => <span key={i} id={`${p}-robot-step-${i}`} />)}</div>
        <div id={`${p}-robot-progress`} />
        <div className="cp-robot-refund" id={`${p}-robot-refund`} aria-live="polite" />
      </section>
      <section className="cp-mode" id={`${p}-mode-slot`} />
    </aside>
  );
}

export default function App() {
  // Reassert on hot reloads / test mounts before any deferred classic script.
  installProductSurfaceAuthority(window);
  const scriptRef = useRef(null);
  const menuAudioRef = useRef(null);
  const waveOverlayRef = useRef(null);
  const waveReturnBusyRef = useRef(false);
  // Product music lifecycle is owned by productMusicAuthority. React keeps
  // only the single persistent element ref for diagnostics/fallback cleanup.
  const [gameReady, setGameReady] = useState(false);
  const [bootError, setBootError] = useState(null);

  useEffect(() => {
    // In-battle hero rig intent (ONE authority, generated): the product asset
    // runtime preloads these with the match so a hero body never loads during
    // the first visible frames (owner report: MAGNET showed nothing at all,
    // FROST loaded later than the others). Published read-only for the classic
    // product runtimes, which cannot import the bundle.
    window.APEX_HERO_RIGS = HERO_BATTLE_RIGS;
    window.APEX_HERO_RIG_ASSETS = HERO_BATTLE_RIG_ASSETS;
    return () => {
      if (window.APEX_HERO_RIGS === HERO_BATTLE_RIGS) delete window.APEX_HERO_RIGS;
      if (window.APEX_HERO_RIG_ASSETS === HERO_BATTLE_RIG_ASSETS) delete window.APEX_HERO_RIG_ASSETS;
    };
  }, []);

  useEffect(() => {
    const canvas = document.getElementById('apex-scene-transition');
    const blackout = document.getElementById('apex-boot-blackout');
    const contentRoot = document.getElementById('gold-shell-host');
    const coordinator = installSceneTransitionCoordinator({ canvas, blackout, contentRoot });
    const onBootTransitionComplete = () => {
      markLoaderHidden();
      window.dispatchEvent(new CustomEvent('apex:boot-interactive'));
    };
    window.addEventListener('apex:boot-transition-complete', onBootTransitionComplete);
    return () => {
      window.removeEventListener('apex:boot-transition-complete', onBootTransitionComplete);
      if (window.APEX_SCENE_TRANSITION === coordinator) {
        // The product root normally lives for the whole page. HMR/test unmounts
        // still release the Gold engine RAF + resize listener before reinstall.
        coordinator.dispose?.();
        delete window.APEX_SCENE_TRANSITION;
      }
    };
  }, []);

  useEffect(() => {
    if (once.loaded) return undefined;
    let cancelled = false;
    // Cache-bust the classic engine the same way as the other public
    // runtimes so a stable Cloudflare alias can never serve stale bytes.
    const engineSrc = `/apexEngine.js?v=${APEX_ARSENAL_RUNTIME_REVISION}`;

    const boot = async () => {
      markBootPhase('boot-start');
      preloadRuntimeSources();
      await withLoadDeadline(injectApexEngine(scriptRef, engineSrc), 45000, 'Game engine');
      if (cancelled) return;
      once.loaded = true;
      setGameReady(true);
      markBootInteractive();
      markBootPhase('menu-interactive');
      // Tier 2 stays opportunistic and never blocks the visible Home reveal.
      scheduleDeferredGameRuntimes();
    };

    boot().catch((error) => {
      if (cancelled) return;
      console.warn('[asset-loader] Boot failed.', error);
      document.body.dataset.apexBootError = 'true';
      setBootError(error);
    });

    return () => {
      cancelled = true;
      scriptRef.current = null;
    };
  }, []);

  const stopMenuMusic = () => {
    const audio = menuAudioRef.current;
    if (!audio) return;
    // The ONE product music authority owns stop/fade semantics. Compatibility
    // callers may ask to "reset", but owner law forbids seeking the theme.
    const authority = window.apexProductMusic;
    if (authority && typeof authority.fadeOut === 'function') {
      authority.fadeOut(MENU_MUSIC_FADE_MS);
      return;
    }
    // Fallback only when the authority failed to install: pause in place.
    audio.pause();
  };

  const playMenuMusic = () => {
    const audio = menuAudioRef.current;
    if (!audio) return;
    // Playback is requested through the ONE product music authority so browser
    // rejection and interruption recovery share one state machine.
    const musicAuthority = window.apexProductMusic;
    if (musicAuthority && typeof musicAuthority.request === 'function') {
      musicAuthority.request('menu');
      return;
    }
    // Without the authority there is no semantic surface owner. Fail silent
    // rather than guessing from retired DOM; the next Gold surface event will
    // use the installed authority in normal production.
    if (!window.apexProductMusic) {
      audio.pause();
      return;
    }
    audio.volume = 0.48;
    const playPromise = audio.play();
    if (playPromise && playPromise.catch) playPromise.catch(() => {});
  };

  useEffect(() => {
    // E1 — boot music is independent of apexEngine. The initial Mechanical
    // Door starts immediately; in parallel we fetch/evaluate ONLY the one
    // Forward Drive authority runtime. As soon as it exists, the boot scene is
    // announced as "transition", which causes the authority itself to issue
    // the earliest honest play() request on its ONE persistent media element.
    //
    // If browser autoplay policy rejects that request, the authority records
    // blocked=true and arms its one-shot gesture unlock. We never claim audible
    // playback from preload/readiness alone, and we never create a second
    // element as a workaround.
    let disposed = false;
    let musicHandle = null;
    let audio = null;

    const exposeMusicDiagnostics = (musicAuthority) => {
      window.__apexMenuBgmState = () => {
        const a = menuAudioRef.current;
        if (!a) return null;
        const st = musicAuthority?.state?.() || null;
        const diag = musicAuthority?.diagnostics?.() || null;
        return {
          preload: a.preload,
          readyState: a.readyState,
          networkState: a.networkState,
          paused: st ? st.paused : a.paused,
          src: st ? st.src : (a.currentSrc || a.src),
          blocked: st ? !!st.blocked : null,
          requested: diag ? diag.requested : null,
          success: diag ? diag.success : null,
          rejected: diag ? diag.rejected : null,
          surface: st && st.surface ? st.surface.id : null,
        };
      };
    };

    const installBootMusic = async () => {
      try {
        await loadProductMusicBootRuntime();
        if (disposed) return;

        musicHandle = window.installProductMusicAuthority
          ? window.installProductMusicAuthority({
            window, document,
            allowedSurfaces: [...MENU_MUSIC_ALLOWED_SURFACES],
          })
          : window.__apexProductMusicHandle || null;

        audio = musicHandle?.audio || window.__apexProductMusicHandle?.audio || null;
        const musicAuthority = musicHandle?.api || window.apexProductMusic || null;
        if (!audio || !musicAuthority) return;

        audio.__apexMenuMusic = true;
        menuAudioRef.current = audio;
        window.apexProductMusic = musicAuthority;
        exposeMusicDiagnostics(musicAuthority);

        window.apexStopMenuMusic = () => {
          if (typeof musicAuthority.fadeOut === 'function') {
            musicAuthority.fadeOut(MENU_MUSIC_FADE_MS);
            return;
          }
          audio.pause();
        };
        window.apexPlayMenuMusic = () => {
          const st = musicAuthority.state?.();
          if (!st || !st.allowed) return;
          if (typeof musicAuthority.request === 'function') {
            musicAuthority.request('legacy-menu');
            return;
          }
          audio.volume = MENU_MUSIC_VOLUME;
          const p = audio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        };

        // Critical ordering: "transition" is published here, before Gold Home
        // is mounted/READY. setSurface owns the play() request, so boot playback
        // begins during the loading transition when policy permits it.
        musicAuthority.setSurface?.('transition');
        window.__apexBootThemeRequested = true;
      } catch (error) {
        // Audio failure may not strand the boot door or the Home surface.
        // The state is explicit so owner/browser diagnostics can distinguish
        // "runtime failed" from an ordinary NotAllowedError autoplay block.
        window.__apexBootThemeRequested = false;
        window.__apexBootThemeError = String(error?.message || error);
        console.warn('[product-music] Boot theme authority failed to load.', error);
      }
    };

    window.__apexBootMusicReady = installBootMusic();

    return () => {
      disposed = true;
      if (audio) audio.pause();
      if (menuAudioRef.current === audio) menuAudioRef.current = null;
      if (window.apexStopMenuMusic) delete window.apexStopMenuMusic;
      if (window.apexPlayMenuMusic) delete window.apexPlayMenuMusic;
      if (window.__apexMenuBgmState) delete window.__apexMenuBgmState;
      delete window.__apexBootThemeRequested;
      delete window.__apexBootThemeError;
      delete window.__apexBootMusicReady;
      if (musicHandle && typeof musicHandle.dispose === 'function') musicHandle.dispose();
    };
  }, []);

  const launchProductSurface = async (surfaceId, { admin = false } = {}) => {
    const surface = getProductSurface(surfaceId);
    const authority = window.APEX_PRODUCT_SURFACE;
    // A1: the `admin` option is a request, not proof. ADMIN surfaces launch
    // only when the Admin authority confirms a verified admin identity
    // (cloud role, or dev-build opt-in) — a console caller passing
    // { admin: true } no longer self-authorizes.
    const adminAuthorized = admin === true
      && window.APEX_ADMIN_AUTHORITY?.canLaunchAdminSurface?.() === true;
    if (!surface || !authority?.canLaunch?.(surface.id, { admin: adminAuthorized })) return false;
    if (!gameReady) return false;

    if (surface.route === 'wave') {
      // Preserve the LIVE Home surface while the approved Mechanical Door V4
      // seals it. One native Gold iframe (not a nested wrapper) is mounted
      // behind the cover, so returning needs neither browser reload nor START.
      if(waveOverlayRef.current)return true;
      const cover=document.createElement('section');
      cover.id='apex-wave-host';
      cover.setAttribute('aria-label','BOT WAVE — BOXE / ARSENAL SURVIVAL');
      Object.assign(cover.style,{position:'fixed',inset:'0',zIndex:'900',background:'#090c11',
        opacity:'0',pointerEvents:'none',isolation:'isolate'});
      const frame=document.createElement('iframe');
      frame.id='wave';frame.title='APEX CHAOS · BOT WAVE — BOXE / ARSENAL SURVIVAL';
      frame.allow='autoplay; fullscreen';
      Object.assign(frame.style,{position:'absolute',inset:'0',width:'100%',height:'100%',border:'0'});
      const close=document.createElement('button');
      close.id='return';close.type='button';close.textContent='← APEX HOME';
      close.setAttribute('aria-label','Trở về APEX Home');
      // R13: BOT WAVE owns its exit through the Ring Command pause menu.
      // Keep this legacy host control non-visual so it can never cover the
      // wave spine or minimap; App still returns via APEX_BOT_WAVE_EXIT.
      close.hidden=true;
      Object.assign(close.style,{display:'none',position:'absolute',top:'max(7px, env(safe-area-inset-top))',
        left:'50%',transform:'translateX(-50%)',zIndex:'5',
        padding:'6px 13px',border:'1px solid #c68c58',borderRadius:'4px',
        font:'850 11px system-ui',background:'#0b1019ee',color:'#ffe1af',cursor:'pointer'});
      const status=document.createElement('div');
      status.id='status';
      status.className='apex-surface-loader';
      status.dataset.apexNoLocalize='';
      const isVie=window.APEX_I18N?.getLanguage?.()==='vie';
      status.innerHTML='<div class="apex-surface-loader-plate">'
        +`<span class="apex-surface-loader-kicker">${isVie?'ĐẤU TRƯỜNG SINH TỒN':'SURVIVAL ARENA'}</span>`
        +'<span class="apex-surface-loader-title">BOT WAVE</span>'
        +'<span class="apex-surface-loader-bar" aria-hidden="true"></span>'
        +'</div>';
      cover.append(frame,status,close);
      const goHome=async()=>{
        if(waveReturnBusyRef.current || waveOverlayRef.current!==cover)return;
        waveReturnBusyRef.current=true;close.disabled=true;
        const coordinator=window.APEX_SCENE_TRANSITION;
        try{
          if(coordinator?.run){
            await coordinator.run({name:'bot-wave-return',source:cover,
              target:document.getElementById('gold-shell-host'),
              prepare:()=>Promise.resolve(),
              commit:()=>{cleanup();window.APEX_GOLD_PARENT_RUNTIME?.resume?.();cover.remove();waveOverlayRef.current=null;
                if(location.href!==apexAppUrl('/'))history.replaceState({},'',apexAppUrl('/'));
                playMenuMusic();}});
          }else{
            cleanup();window.APEX_GOLD_PARENT_RUNTIME?.resume?.();cover.remove();waveOverlayRef.current=null;history.replaceState({},'',apexAppUrl('/'));
            playMenuMusic();
          }
        }finally{
          waveReturnBusyRef.current=false;
          if(waveOverlayRef.current===cover)close.disabled=false;
        }
      };
      close.addEventListener('click',()=>{void goHome()});
      // Back key behaves like the in-product return button.
      const onPop=()=>{if(waveOverlayRef.current===cover)void goHome()};
      const onMessage=e=>{
        if(e.origin===location.origin&&e.source===frame.contentWindow&&
          e.data?.type==='APEX_BOT_WAVE_EXIT')void goHome();
      };
      window.addEventListener('popstate',onPop);
      window.addEventListener('message',onMessage);
      const cleanup=()=>{window.removeEventListener('popstate',onPop);
        window.removeEventListener('message',onMessage);
        document.body.classList.remove('apex-bot-wave-active')};
      const waitReady=()=>new Promise((resolve,reject)=>{
        let done=false;
        const timeout=setTimeout(()=>finish(Error('BOT WAVE Gold V2 admission timed out')),24000);
        const finish=error=>{
          if(done)return;done=true;clearInterval(poll);clearTimeout(timeout);
          error?reject(error):resolve();
        };
        const attach=()=>{
          let doc;
          try{doc=frame.contentDocument}catch(e){return}
          if(!doc?.getElementById('wave-hud')||!doc.querySelector('#wave-modal .w-dialog'))return;
          if(!doc.getElementById('bw-v2-styles')){
            const css=doc.createElement('link');css.rel='stylesheet';css.id='bw-v2-styles';
            css.href=apexAppUrl('/game/bot-wave/botWavePresentationV2.css?v='+APEX_ARSENAL_RUNTIME_REVISION);doc.head.append(css);
          }
          if(!doc.getElementById('bw-v2-script')){
            const script=doc.createElement('script');script.id='bw-v2-script';
            script.src=apexAppUrl('/game/bot-wave/botWavePresentationV2.js?v='+APEX_ARSENAL_RUNTIME_REVISION);doc.head.append(script);
          }
          const win=frame.contentWindow;
          if(win?.BOXE_WAVE_PILOT&&win?.APEX_BOT_WAVE_INTERFACE_V2?.installed &&
             doc.getElementById('bw-v2-styles')?.sheet){
            try{window.APEX_SETTINGS?.sync?.();}catch(_){}
            status.remove();finish();
          }
        };
        const poll=setInterval(attach,80);attach();
      });
      document.body.append(cover);waveOverlayRef.current=cover;
      document.body.classList.add('apex-bot-wave-active');
      const coordinator=window.APEX_SCENE_TRANSITION;
      try{
        const result=await coordinator.run({
          name:'bot-wave-enter',
          source:document.getElementById('gold-shell-host'),target:cover,
          prepare:()=>{frame.src=apexAppUrl('/bot-wave/game.html');return waitReady();},
          commit:()=>{cover.style.opacity='1';cover.style.pointerEvents='auto';status.remove();
            history.pushState({apexWave:true},'',apexAppUrl('/bot-wave/index.html'));
            window.APEX_GOLD_PARENT_RUNTIME?.pause?.();stopMenuMusic();
            try{frame.focus?.({preventScroll:true});frame.contentWindow?.focus?.();}catch(_){}},
          rollback:()=>{window.APEX_GOLD_PARENT_RUNTIME?.resume?.();cover.remove();waveOverlayRef.current=null;cleanup();}
        });
        if(result?.ok===false && waveOverlayRef.current!==cover)return false;
        if(!waveOverlayRef.current)return false;
        return true;
      }catch(error){
        cleanup();window.APEX_GOLD_PARENT_RUNTIME?.resume?.();cover.remove();waveOverlayRef.current=null;
        console.error('[bot-wave] transition/Gold admission',error);
        return false;
      }
    }
    if (surface.route === 'skins') {
      // The locker is a sibling product surface, never an alternate Gold
      // shell or a replacement for the locked Fighter Shop. One existing
      // arsenalHub manifest owns the catalogue metadata.
      window.dispatchEvent(new Event('apex-open-cosmetics'));
      return true;
    }
    if (surface.route === 'account') {
      // The single account entry opens the real Account Center (the
      // component owns open/close/focus; this seam is only routing).
      const center = window.APEX_ACCOUNT_CENTER;
      if (!center || typeof center.open !== 'function') return false;
      center.open();
      return true;
    }
    if (surface.route === 'progress') {
      // Missions + Achievements share one progression panel; the surface
      // id selects its initial tab.
      window.dispatchEvent(new CustomEvent('apex:progress-open', {
        detail: { tab: surface.id === 'achievements' ? 'achievement' : 'mission' },
      }));
      return true;
    }
    if (surface.route === 'shop' || surface.route === 'draw' || surface.route === 'local' || surface.route === 'bot') {
      await loadDeferredGameRuntimes('arsenalHub');
      const meta = window.APEX_ARSENAL_META;
      if (!meta) throw new Error('Arsenal product meta runtime did not register.');
      if (surface.route === 'shop') meta.paintShop?.();
      if (surface.route === 'draw') meta.paintDraw?.();
      if (surface.route === 'local') meta.openFreePick?.();
      if (surface.route === 'bot') meta.openBotPick?.();
      return true;
    }

    if (surface.route === 'lab' && admin) {
      // ADMIN only: the real Lab keeps the accepted Arsenal battle core. It
      // is deliberately launchable through this seam but absent from public UI.
      await loadDeferredGameRuntimes('arsenalProduct');
      stopMenuMusic();
      const ready = window.apexArsenalGameplayBarrierSync?.('lab')
        || await window.apexArsenalGameplayBarrier?.('lab');
      if (ready === false) return false;
      window.startArsenalLab?.();
      return true;
    }
    return false;
  };

  useEffect(() => {
    let timer = 0;
    const showLockedRouteFeedback = () => {
      let toast = document.getElementById('apex-locked-route-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'apex-locked-route-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.dataset.apexNoLocalize = '';
        Object.assign(toast.style, {
          position: 'fixed', left: '50%', bottom: 'max(18px, env(safe-area-inset-bottom))',
          transform: 'translate(-50%, 16px)', zIndex: '1200',
          opacity: '0', pointerEvents: 'none', transition: 'opacity .22s ease, transform .22s cubic-bezier(.16,1,.3,1)',
        });
        document.body.appendChild(toast);
      }
      const isVie = window.APEX_I18N?.getLanguage?.() === 'vie';
      toast.innerHTML =
        '<span class="apex-locked-toast-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>' +
        '</span>' +
        '<span class="apex-locked-toast-copy">' +
          '<span class="apex-locked-toast-kicker">' + (isVie ? 'KHU VỰC KHÓA // ĐANG PHÁT TRIỂN' : 'SECTOR LOCKED // DEVELOPMENT') + '</span>' +
          '<span class="apex-locked-toast-title">' + (isVie ? 'SẮP RA MẮT' : 'COMING SOON') + '</span>' +
        '</span>';
      try { window.apexUiSfx?.play?.('ui.locked'); } catch (_) {}
      toast.style.opacity = '1';
      toast.style.transform = 'translate(-50%, 0)';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translate(-50%, 16px)';
      }, 1900);
    };
    const onLockedRouteClick = (event) => {
      const route = event.target?.closest?.('[data-locked-route]');
      if (!route) return;
      event.preventDefault();
      event.stopPropagation();
      showLockedRouteFeedback();
    };
    document.addEventListener('click', onLockedRouteClick, true);
    return () => {
      document.removeEventListener('click', onLockedRouteClick, true);
      window.clearTimeout(timer);
      document.getElementById('apex-locked-route-toast')?.remove();
    };
  }, []);

  // ── Gold product shell ──────────────────────────────────────────────────
  // The Gold pack (docs/gold-ui/current, owner authority) is the visible
  // product UI: Home, Mode/Fighter select, Lucky Draw and the Battle HUD.
  // Production truth stays in this document — the engine canvas, runtimes and
  // economy — and public/game/gold/goldProductBridge.js is the only seam.
  // The canonical iframe boundary is relaxed ONLY so the live arena canvas can
  // occupy the donor's authored arena slot (same-document mount).
  const [goldReady, setGoldReady] = useState(false);
  useEffect(() => {
    if (!gameReady || goldReady) return;
    const host = document.getElementById('gold-shell-host');
    if (!host || host.dataset.apexGoldMounted === '1') return;
    let cancelled = false;
    const controller = new AbortController();
    // Bound preparation only. Waiting for the player's START gesture has no
    // deadline, and must never be mistaken for a failed network request.
    const failBoot = (error) => {
      if (cancelled) return;
      cancelled = true;
      controller.abort();
      document.body.dataset.apexBootError = 'true';
      setBootError(error);
      console.warn('[gold-shell] Gold product shell mount failed.', error);
    };
    const preparationTimer = window.setTimeout(() => failBoot(new Error('Home preparation timed out')), 60000);
    const mountGoldShell = async () => {
      try {
        // Shop/Draw/selection save + shell authority (hub group) before mount.
        await loadDeferredGameRuntimes('arsenalHub');
        // The Gold document is executable product UI. Never pin stale HTML in a returning browser.
        const response = await fetch(GOLD_SHELL_URL, { cache: 'no-cache', signal: controller.signal });
        if (!response.ok) throw new Error(`gold shell HTTP ${response.status}`);
        const html = await response.text();
        if (cancelled) return;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const base = doc.createElement('base');
        base.href = '/gold/';
        doc.head.insertBefore(base, doc.head.firstChild);
        const executableScripts = [...doc.querySelectorAll('script')].filter((node) => {
          const type = String(node.getAttribute('type') || '').toLowerCase();
          return !type || type === 'text/javascript' || type === 'application/javascript' || type === 'module';
        });
        // DOMParser-created executable scripts are inert. Snapshot their authored
        // order/bytes, then REMOVE them before importing the Gold DOM so there is
        // exactly one execution path. Non-executable payload scripts (notably
        // #battleHudPayload text/plain) remain in the imported DOM.
        const scriptPlan = executableScripts.map((node) => ({
          type: String(node.getAttribute('type') || '').toLowerCase(),
          src: node.getAttribute('src') || '',
          text: node.textContent || '',
        }));
        executableScripts.forEach((node) => node.remove());

        for (const node of [...doc.head.children]) host.appendChild(document.importNode(node, true));
        for (const node of [...doc.body.children]) host.appendChild(document.importNode(node, true));

        // Typeface must not drift between desktop and mobile platform font
        // fallbacks. The Gold source is generated; do NOT edit donor CSS.
        // Mount the localized font faces + single parity layer AFTER donor
        // styles so both shell and embedded battle use the same WOFF2 bytes.
        const faceSheet = document.createElement('link');
        faceSheet.rel = 'stylesheet';
        faceSheet.href = apexAppUrl('/gold/fonts.css');
        faceSheet.id = 'apex-gold-font-faces';
        const fontSheetReady = new Promise((resolve) => {
          faceSheet.onload = () => resolve(true);
          faceSheet.onerror = () => resolve(false);
        });
        host.appendChild(faceSheet);
        const paritySheet = document.createElement('style');
        paritySheet.id = 'apex-gold-font-parity';
        paritySheet.textContent = goldFontParityCSS;
        host.appendChild(paritySheet);
        // R90 visual containment: native Gold portrait-tablet BOT media well
        // resolves a 504px-square image into a 117px-high art row. Place this
        // surgical layer AFTER the original donor; DO NOT alter Gold layout.
        const skillArtSheet = document.createElement('style');
        skillArtSheet.id = 'apex-gold-skill-art-bounds';
        skillArtSheet.textContent = goldSkillArtBoundsCSS;
        host.appendChild(skillArtSheet);
        const facesLoaded = await fontSheetReady;
        if (facesLoaded) {
          try {
            await Promise.all([
              document.fonts.load('400 16px Oswald'),
              document.fonts.load('700 36px Oswald'),
            ]);
          } catch (error) {
            console.warn('[apex-gold-font-parity] localized face unavailable', error);
          }
        } else {
          // Font failure is visible to diagnostics, never a permanent
          // boot/transition block if an asset server is temporarily down.
          console.warn('[apex-gold-font-parity] font stylesheet failed');
        }

        // The background deferred-runtime queue can race the Gold mount. Match
        // script identity by resolved URL (relative/absolute spellings are the
        // same resource), and share the data-apex-loaded contract so neither
        // side double-loads nor waits forever on an already-finished script.
        const findExistingGoldScript = (src) => {
          const baseUrl = document.baseURI || window.location.href;
          let target;
          try { target = new URL(src, baseUrl).href; } catch (error) { target = String(src); }
          for (const node of document.querySelectorAll('script[src]')) {
            const raw = node.getAttribute('src');
            if (!raw) continue;
            let candidate;
            try { candidate = new URL(raw, baseUrl).href; } catch (error) { candidate = raw; }
            if (candidate === target) return node;
          }
          return null;
        };

        for (const planned of scriptPlan) {
          if (cancelled) return;
          // Netlify can inject /.netlify/scripts/cdp into BOTH the document
          // and the fetched Gold HTML at deploy-preview time. Its pre-existing
          // script already fired load before Gold was fetched and never carries
          // our data-apex-loaded flag. Re-awaiting that past event deadlocks the
          // entire mount BEFORE START; it is NOT an authored Gold runtime.
          // Provider scripts belong to the host page, not the Gold importer.
          if (planned.src) {
            const pathname = new URL(planned.src, document.baseURI).pathname;
            if (pathname.startsWith('/.netlify/scripts/')) continue;
          }
          const run = document.createElement('script');
          if (planned.type) run.type = planned.type;
          if (planned.src) {
            const existing = findExistingGoldScript(planned.src);
            if (existing) {
              if (existing.dataset.apexLoaded !== 'true') {
                await new Promise((resolve, reject) => {
                  existing.addEventListener('load', () => {
                    existing.dataset.apexLoaded = 'true';
                    resolve();
                  }, { once: true });
                  existing.addEventListener('error', () => reject(new Error(`gold script failed: ${planned.src}`)), { once: true });
                });
              }
              continue;
            }
            await new Promise((resolve, reject) => {
              run.onload = () => {
                run.dataset.apexLoaded = 'true';
                resolve();
              };
              run.onerror = () => reject(new Error(`gold script failed: ${planned.src}`));
              // Resolve the authored src (never the parsed node's IDL src,
              // which absolutizes against the donor document) against the
              // live document base — the Gold <base> is already imported —
              // and assign the ABSOLUTE URL. The runtime loader assigns
              // absolute app-root URLs too, so script identity is shared
              // and stable on root and subpath (itch) hosting alike.
              run.src = new URL(planned.src, document.baseURI).href;
              run.async = false;
              host.appendChild(run);
            });
          } else if (planned.type === 'module') {
            await new Promise((resolve, reject) => {
              run.onload = resolve;
              run.onerror = () => reject(new Error('gold inline module failed'));
              run.textContent = planned.text;
              host.appendChild(run);
            });
          } else {
            run.textContent = planned.text;
            host.appendChild(run);
          }
        }
        // R76 diagnostic only: inspect Android's real visual viewport and tap stack.
        // No layout/style/interaction changes. Available in DevTools as
        // window.__apexHomeInputDiagnostics.snapshot().
        if (!window.__apexHomeInputDiagnostics) {
          const snapshot = () => {
            const rect = (selector) => {
              const el = document.querySelector(selector);
              if (!el) return null;
              const r = el.getBoundingClientRect();
              const css = getComputedStyle(el);
              return { x:r.x, y:r.y, width:r.width, height:r.height,
                bottom:r.bottom, zIndex:css.zIndex, pointerEvents:css.pointerEvents };
            };
            const a=rect('#freeBattle'), b=rect('#stage .routes');
            const overlap=Boolean(a&&b&&a.x < b.x+b.width&&a.x+a.width>b.x&&a.y<b.bottom&&a.bottom>b.y);
            return { url:location.href, shell:GOLD_SHELL_URL,
              inner:{ width:innerWidth,height:innerHeight },
              visual:window.visualViewport?{width:visualViewport.width,height:visualViewport.height,
                offsetTop:visualViewport.offsetTop,offsetLeft:visualViewport.offsetLeft,scale:visualViewport.scale}:null,
              battle:a,routes:b,overlap };
          };
          let lastOverlap=false;
          const measure=()=>{
            const d=snapshot();
            if(d.overlap!==lastOverlap){lastOverlap=d.overlap;
              if(d.overlap)console.warn('[apex-home-hit-test] overlap detected',d);
            }
          };
          const tap=(e)=>{
            const target=e.target?.closest?.('#freeBattle,#stage .routes,.route');
            if(!target)return;
            const d=snapshot();
            console.info('[apex-home-hit-test] input', { target:target.id||target.className,
              type:e.type, hit:document.elementFromPoint(e.clientX,e.clientY)?.id||
              document.elementFromPoint(e.clientX,e.clientY)?.className, geometry:d });
          };
          window.__apexHomeInputDiagnostics={snapshot};
          const diagEnabled = Boolean(import.meta.env?.DEV)
            || new URLSearchParams(window.location.search).get('apexHitTest') === '1';
          if (diagEnabled) {
            window.addEventListener('resize',measure,{passive:true});
            window.visualViewport?.addEventListener('resize',measure,{passive:true});
            window.visualViewport?.addEventListener('scroll',measure,{passive:true});
            document.addEventListener('pointerdown',tap,{capture:true,passive:true});
            requestAnimationFrame(measure);
          }
        }
        // R78: production-only Home geometry authority.
        // The donor shell is imported into React's document, so viewport units
        // observed by a standalone /gold/shell.html test are not authoritative.
        // Measure the ACTUAL two button bands after mount instead of assuming
        // that a particular phone aspect ratio predicts their hit rectangles.
        if (!window.__apexHomeGeometryGuard) {
          const stage = document.getElementById('stage');
          const actions = stage?.querySelector('.actions');
          const routes = stage?.querySelector('.routes');
          const story = stage?.querySelector('.story');
          // R86: evaluate the existing geometry authority in an opt-in lab.
          // No effect at all on ordinary Gold URLs.
          const homeSolverLab = new URLSearchParams(window.location.search).get('apexHomeSolver') === '1';
          if (stage && actions && routes) {
            let scheduled = false;
            let last = null;
            const layout = () => {
              scheduled = false;
              if (!stage.isConnected) return;
              const portrait = matchMedia('(orientation: portrait)').matches;
              const home = !stage.classList.contains('screen-mode')
                && !stage.classList.contains('screen-fighter')
                && !stage.classList.contains('screen-battle');
              if (!portrait || !home) {
                actions.style.removeProperty('top');
                actions.style.removeProperty('transition-property');
                if (homeSolverLab && story) {
                  story.style.removeProperty('top');
                  story.style.removeProperty('transition-property');
                }
                return;
              }
              // Gold flow animations include "top" in their transition list.
              // During Chrome mobile viewport changes that interpolates HITBOXES
              // toward stale coordinates for 380ms. Preserve scene fades/slide
              // but make all measured Home geometry changes atomic.
              actions.style.transitionProperty = 'opacity, transform, translate, filter';
              const stageRect = stage.getBoundingClientRect();
              const bandRect = routes.getBoundingClientRect();
              const actionRect = actions.getBoundingClientRect();
              if (!(stageRect.height > 0 && actionRect.height > 0)) return;
              const compact = matchMedia('(max-height: 700px)').matches;
              const authoredTop = stageRect.height * (compact ? .654 : .671);
              // R86 opt-in: the painted route bar can still be translating
              // after Home readiness. getBoundingClientRect() includes that
              // temporary transform and yields a stale, too-low ceiling.
              // offsetTop is the layout position before transitions. The
              // routes live directly under #stage, so their offset is stable.
              const stableRouteTop = homeSolverLab && routes.offsetParent === stage
                ? routes.offsetTop
                : bandRect.top - stageRect.top;
              const ceiling = stableRouteTop - actionRect.height - 10;
              const top = Math.max(0, Math.min(authoredTop, ceiling));
              actions.style.top = top.toFixed(2) + 'px';
              let storyGeometry = null;
              if (homeSolverLab && story) {
                // One authority for both stacked content islands. Always
                // remeasure the donor's *authored* story top, never the last
                // corrective value (prevents cumulative resize drift).
                story.style.transitionProperty = 'opacity, transform, translate, filter';
                story.style.removeProperty('top');
                const sr = story.getBoundingClientRect();
                const authoredStoryTop = sr.top - stageRect.top;
                const storyCeiling = top - sr.height - 12;
                const minStoryTop = stageRect.height * .18;
                const storyTop = Math.max(minStoryTop, Math.min(authoredStoryTop, storyCeiling));
                if (storyTop < authoredStoryTop - .5) {
                  story.style.top = storyTop.toFixed(2) + 'px';
                }
                storyGeometry = {
                  authoredStoryTop, storyTop, storyHeight: sr.height,
                  storyCeiling, storyToActions: top - storyTop - sr.height,
                  feasible: storyCeiling >= minStoryTop
                };
              }
              last = { stageHeight: stageRect.height, authoredTop, top,
                ceiling, shifted: top < authoredTop - .5,
                gap: bandRect.top - (stageRect.top + top + actionRect.height),
                story: storyGeometry };
              if (last.shifted) {
                console.info('[apex-home-geometry] short portrait safety constraint', last);
              }
            };
            const request = () => {
              if (scheduled) return;
              scheduled = true;
              requestAnimationFrame(layout);
            };
            const observer = new ResizeObserver(request);
            observer.observe(stage);
            observer.observe(actions);
            observer.observe(routes);
            if (homeSolverLab && story) observer.observe(story);
            const mutation = new MutationObserver(request);
            mutation.observe(stage, { attributes:true, attributeFilter:['class'] });
            window.addEventListener('resize', request, { passive:true });
            window.addEventListener('orientationchange', request, { passive:true });
            window.visualViewport?.addEventListener('resize', request, { passive:true });
            window.visualViewport?.addEventListener('scroll', request, { passive:true });
            window.__apexHomeGeometryGuard = {
              snapshot: () => ({ ...last, visualHeight: window.visualViewport?.height ?? null }),
              remeasure: request,
              dispose: () => {
                observer.disconnect();
                mutation.disconnect();
                window.removeEventListener('resize', request);
                window.removeEventListener('orientationchange', request);
                window.visualViewport?.removeEventListener('resize', request);
                window.visualViewport?.removeEventListener('scroll', request);
                actions.style.removeProperty('top');
                actions.style.removeProperty('transition-property');
                if (homeSolverLab && story) {
                  story.style.removeProperty('top');
                  story.style.removeProperty('transition-property');
                }
                delete window.__apexHomeGeometryGuard;
              },
            };
            request();
          }
        }
        host.dataset.apexGoldMounted = '1';
        document.body.classList.add('apex-gold-mounted');
        // Boot READY includes the explicit Home Core asset set (including CSS
        // layer art), then the coordinator verifies DOM decode/font/layout.
        if (window.APEX_GOLD?.prepareSurface) {
          await window.APEX_GOLD.prepareSurface('home');
        }
        // Owner boot START: user gesture is needed for reliable audible music.
        // Home assets are settled BEFORE this control is shown; the mechanical
        // door remains closed until the player's explicit START interaction.
        // START must not become actionable before the single music authority has
        // loaded (a fast Home mount can otherwise race the async audio module).
        await window.__apexBootMusicReady;
        if (cancelled) return;
        // Decode the only START art before presenting it; Home and music readiness
        // remain the authority. The original vector is a safe asset-failure fallback.
        const startArtUrl = apexAppUrl('/assets/ui/apex-transition-start-r72.webp');
        const startArt = new Image();
        startArt.src = startArtUrl;
        try { await startArt.decode(); } catch (_) {}
        if (cancelled) return;
        window.clearTimeout(preparationTimer);
        await new Promise((resolve) => {
          if (cancelled) { resolve(); return; }
          const start = document.createElement('button');
          start.type = 'button';
          start.id = 'apex-boot-start';
          start.innerHTML = '<img class="apex-boot-start-art" src="' +
            (startArt.naturalWidth ? startArtUrl : apexAppUrl('/assets/ui/apex-transition-start-plate.svg')) +
            '" alt="" draggable="false">';
          start.setAttribute('aria-label', 'Start APEX CHAOS');
          start.className = 'apex-boot-start-plate';
          let activated = false;
          let cleanupQueued = false;
          let stopStartGuard = () => {};
          const retireStart = (delay = 0) => {
            if (cleanupQueued) return;
            cleanupQueued = true;
            // Do not remove a target DURING pointerdown: pointerup/click may
            // otherwise land on Free Battle behind the opened Door.
            setTimeout(() => start.remove(), delay);
          };
          const activateStart = () => {
            if (activated) return;
            activated = true;
            stopStartGuard();
            // Visual disappears in the SAME trusted event, while the old
            // invisible hit surface intercepts the remaining pointer sequence.
            start.style.transition = 'none';
            start.style.opacity = '0';
            if (document.activeElement === start) start.blur();
            start.setAttribute('aria-hidden', 'true');
            start.tabIndex = -1;
            try {
              const music = window.apexProductMusic;
              if (music?.request) music.request('boot-start');
              else window.apexPlayMenuMusic?.();
            } catch (error) { console.warn('[boot-start] music request', error); }
            resolve();
          };
          start.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            event.stopPropagation();
            activateStart();
          }, { capture: true });
          start.addEventListener('pointerup', (event) => {
            event.stopPropagation();
            // Touch synthetic click is sometimes delivered after pointerup.
            // The invisible target remains for that event, then disposes.
            if (activated) retireStart(200);
          }, { capture: true });
          start.addEventListener('pointercancel', () => {
            if (activated) retireStart(200);
          });
          // Enter/Space and assistive activation, plus normal click cleanup.
          start.addEventListener('click', (event) => {
            event.stopPropagation();
            activateStart();
            retireStart();
          }, { capture: true });
          document.body.appendChild(start);
          stopStartGuard = attachBootStartViewportGuard(start);
          // Fallback for a hard-reloaded/deep-linked Wave route. The normal
          // Wave entry never reloads React; this one-shot resume prevents
          // another mandatory START after choosing APEX HOME in standalone.
          try{
            if(sessionStorage.getItem('apexWaveReturn')==='1'){
              sessionStorage.removeItem('apexWaveReturn');
              activateStart();retireStart();
            }
          }catch(_){}
        });
        if (cancelled) return;
        await withLoadDeadline(window.APEX_SCENE_TRANSITION?.signalBootReady?.(), 30000, 'Arena reveal');
        if (cancelled) return;
        host.querySelector('#freeBattle')?.focus({ preventScroll: true });
        // Publish state only after the complete boot handshake: setting this
        // earlier triggers the effect cleanup, setting cancelled=true while
        // Home preparation / START is still pending.
        setGoldReady(true);
      } catch (error) {
        failBoot(error);
      } finally {
        window.clearTimeout(preparationTimer);
      }
    };
    mountGoldShell();
    return () => { cancelled = true; controller.abort(); window.clearTimeout(preparationTimer); };
  }, [gameReady, goldReady]);

  useEffect(() => {
    // Recovery CP1: special-event Home destination. This is a freestanding
    // stage-level emblem, NEVER a seventh route or a Free Battle mode card.
    if (!goldReady) return;
    const stage=document.getElementById('stage');
    if(!stage||document.getElementById('botWaveEntry'))return;
    const entry=document.createElement('button');
    entry.id='botWaveEntry';entry.type='button';entry.className='apex-special-wave-emblem';
    entry.setAttribute('aria-label','BOT WAVE — chế độ sinh tồn đặc biệt');
    entry.innerHTML='<span class="apex-wave-entry-art" aria-hidden="true"><img src="'+apexAppUrl('/assets/dictionary/heroes/boxe/avatar.webp')+'" alt="" decoding="async" draggable="false"></span><span class="apex-wave-entry-copy"><span class="apex-special-wave-top">SPECIAL EVENT <i></i></span><strong>BOT WAVE</strong><small>BOXE / ARSENAL SURVIVAL</small><span class="apex-wave-entry-go" aria-hidden="true">↗</span></span>';
    const onClick=async ()=>{
      if(window.APEX_SCENE_TRANSITION?.active?.())return;
      entry.disabled=true;
      try{
        const ok=await window.apexLaunchProductSurface?.('bot-wave');
        if(!ok)throw Error('BOT WAVE surface unavailable');
        // Home stays mounted behind Wave; do not leave its entry disabled.
        entry.disabled=false;
      }catch(e){console.warn('[bot-wave] launch',e);entry.disabled=false;}
    };
    entry.addEventListener('click',onClick);
    stage.appendChild(entry);
    return ()=>{entry.removeEventListener('click',onClick);entry.remove();};
  }, [goldReady]);

  useEffect(() => {
    const launchAdminLab = () => launchProductSurface('arsenal-lab', { admin: true });
    const launchAny = (id, options = {}) => launchProductSurface(id, options);
    window.apexLaunchArsenalLab = launchAdminLab;
    window.apexLaunchProductSurface = launchAny;
    return () => {
      if (window.apexLaunchArsenalLab === launchAdminLab) delete window.apexLaunchArsenalLab;
      if (window.apexLaunchProductSurface === launchAny) delete window.apexLaunchProductSurface;
    };
  }, [gameReady]);

  return (
    <>
    {bootError && <BootRecovery />}
    <AaaVisualPolishController />
    <CosmeticLocker />
    <GoldMissionAccountHost />
    <ProductSessionNavigator />
    <FirstPlayGuide />
    <RewardToast />
    <AchievementToast />
    <SkinUnlockCelebration />
    <div id="apex-boot-blackout" aria-hidden="true" />
    <canvas id="apex-scene-transition" aria-hidden="true" />
    {/* Gold is the only public product surface. The host below the Gold mount
        contains engine/combat infrastructure only; no legacy menu or picker DOM. */}
    <div id="gold-shell-host" aria-label="APEX CHAOS product surface" />
    <FreeBattleBeyondHud />
    <BattlePauseOverlay />
    {/* Engine-owned battle infrastructure remains mounted for production truth.
        Gold relocates the live canvas into its authored arena during battle. */}
    <div id="battle-shell">
      <CombatPanelSide side={1} />
    <div id="game-wrapper">
      <canvas id="game-canvas" width="1000" height="1000" />

      <div id="countdown-overlay">
        <div className="count-num" id="countdown-num">3</div>
        <div className="count-sub" id="countdown-sub">ARSENAL BATTLE</div>
      </div>

      <div className="ui-layer" id="hud" style={{ opacity: 0 }} />



    </div>
      <CombatPanelSide side={2} />
    </div>

    <div id="combat-inspector" aria-hidden="true">
      <div className="ci-card ci-left">
        <div className="ci-head"><span id="ci-p1-title">P1</span><b id="ci-p1-mode">READY</b></div>
        <div className="ci-rows" id="ci-p1-rows" />
      </div>
      <div className="ci-card ci-right">
        <div className="ci-head"><span id="ci-p2-title">P2</span><b id="ci-p2-mode">READY</b></div>
        <div className="ci-rows" id="ci-p2-rows" />
      </div>
    </div>
    </>
  );
}

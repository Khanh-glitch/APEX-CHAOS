import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { JSDOM } from 'jsdom';

const source = fs.readFileSync(new URL('../public/game/hero-rework/robotPresentationRuntime.js', import.meta.url), 'utf8');

function createRobotRenderer(t) {
  const dom = new JSDOM();
  t.after(() => dom.window.close());
  const warnings = [];
  const subscriptions = [];
  const bus = { on(type, callback) { subscriptions.push(callback); return () => {}; } };
  class Fighter {
    constructor(id, x, y) {
      Object.assign(this, { id, x, y, radius: 75, name: 'ROBOT', color: '#ffb84d',
        hp: 1000, dir: { x: 1, y: 0 }, type: { __hrHero: 'ROBOT' } });
    }
    draw() {}
    resolveWalls() { return null; }
    hasStatus() { return false; }
  }
  const win = {
    Fighter, fighters: [new Fighter(1, 300, 500), new Fighter(2, 700, 500)],
    gameState: 'ARSENAL', update() {}, addEventListener() {},
    APEX_HERO_REWORK_AIL: { bus },
    APEX_HERO_REWORK: { byCombatant: () => ({ heroId: 'ROBOT', store: {} }) },
  };
  const context = vm.createContext({
    window: win, Path2D, DOMParser: dom.window.DOMParser,
    document: { createElement: tag => {
      assert.equal(tag, 'canvas');
      return createCanvas(1, 1);
    } },
    console: { warn: (...args) => warnings.push(args) },
  });
  vm.runInContext(source, context);
  assert.equal(win.APEX_ROBOT_PRESENTATION.SPR().ready, true, 'the real vector sprite atlas must build');
  const canvas = createCanvas(1000, 1000);
  const rawContext = canvas.getContext('2d');
  const numericGeometry = new Set(['translate', 'scale', 'rotate', 'createRadialGradient']);
  // Native Canvas supplies the real atlas/path/compositing renderer. Match
  // Chromium's strict rejection of non-finite gradient/transform arguments.
  const ctx = new Proxy(rawContext, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      return (...args) => {
        if (numericGeometry.has(key)) assert.ok(args.every(Number.isFinite), `${String(key)} received a non-finite argument`);
        return Reflect.apply(value, target, args);
      };
    },
    set(target, key, value) { return Reflect.set(target, key, value, target); },
  });
  return {
    win, warnings, canvas,
    state: () => win.APEX_ROBOT_PRESENTATION.getRobotState(win.fighters[0]),
    emit(type, payload) { for (const callback of subscriptions) callback({ type, payload }); },
    render() { win.fighters[0].draw(ctx); },
  };
}

test('a zero-delta render frame cannot poison Robot hit flashes or spring positions', (t) => {
  const env = createRobotRenderer(t);
  env.win.update(1 / 60);
  env.win.update(0);
  env.emit('RealizedDamageEvent', { victim: 1, amount: 20, creditedTo: 2 });
  env.render();
  assert.equal(env.warnings.length, 0, 'the full fighter renderer must complete without recovery warnings');
  assert.ok(Number.isFinite(env.state().ax));
  assert.ok(Number.isFinite(env.state().ay));
  assert.ok(env.state().flashes.every(flash => Number.isFinite(flash.x) && Number.isFinite(flash.y)));
});

test('Robot skill and impact rendering remains finite across pause/resume and rejected deltas', (t) => {
  const env = createRobotRenderer(t);
  env.emit('RobotA1Lock', { fighterId: 1 });
  env.emit('RobotA1DashLaunch', { fighterId: 1 });
  for (let frame = 0; frame < 12; frame++) env.win.update(1 / 60);
  env.emit('RobotA1Contact', { fighterId: 1 });
  env.emit('RobotA2Start', { fighterId: 1 });
  for (let frame = 0; frame < 12; frame++) env.win.update(1 / 60);
  const before = env.state().T;
  for (const dt of [0, NaN, Infinity, -1, undefined]) env.win.update(dt);
  assert.equal(env.state().T, before, 'invalid/paused frames do not advance presentation time');
  env.emit('RobotA2Hit', { fighterId: 1, amount: 90, direction: { x: 1, y: 0 } });
  env.render();
  env.emit('RobotA2End', { fighterId: 1 });
  for (let frame = 0; frame < 24; frame++) {
    env.win.update(1 / 60);
    env.render();
  }
  assert.equal(env.warnings.length, 0);
  assert.ok(Number.isFinite(env.state().R.lagX.x));
  assert.ok(Number.isFinite(env.state().R.lagY.x));
  assert.ok(env.canvas.getContext('2d').getImageData(250, 450, 100, 100).data.some(value => value > 0),
    'the real Robot sprite still paints visible pixels');
});

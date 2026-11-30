import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync(new URL('../public/game/arsenal/apexBeyondCombatEngine.js', import.meta.url), 'utf8');

function createBattle() {
  const listeners = new Map();
  const listen = (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]);
  const makeFighter = (id, x) => ({
    id, x, y: 500, hp: 1000, maxHp: 1000, dir: { x: 1, y: 0 }, statuses: {},
    hardCC() { return false; },
    setDir(x, y) { this.dir = { x, y }; },
    // The canonical Fighter interface deliberately has no addStatus alias.
    applyStatus(name, timer, data = {}) { this.statuses[name] = { timer, ...data }; },
    hasStatus(name) { return this.statuses[name]?.timer > 0; },
    takeDamage(amount) { this.hp -= amount; },
  });
  const win = {
    gameState: 'ARSENAL', GAME_SIZE: 1000,
    APEX_ARSENAL: { state: { active: true, battleMode: 'BOT' }, avCue() {} },
    APEX_COMBAT_HUD: { onRealizedDamage() {} },
    fighters: [makeFighter(1, 220), makeFighter(2, 780)],
    addEventListener: listen, dispatchEvent() {},
  };
  const doc = {
    addEventListener: (type, fn) => listen(`document:${type}`, fn),
    body: { classList: { contains: () => false } },
  };
  const context = vm.createContext({
    window: win, document: doc, performance, CustomEvent: class {},
    setInterval: () => 0, setTimeout: () => 0, clearInterval() {}, console,
  });
  vm.runInContext(source, context);
  const api = win.APEX_BEYOND_COMBAT;
  api.resetMatch();
  return {
    win, api, context,
    emit(type, event) { for (const fn of listeners.get(type) || []) fn(event); },
  };
}

test('Impulse applies real knockback and spends a charge only once', () => {
  const { win, api } = createBattle();
  assert.equal(api.triggerImpulse(0, 520, 900), true);
  const push = win.fighters[0].statuses.push;
  assert.equal(push.timer, 0.25);
  assert.equal(push.strength, 740);
  assert.equal(push.x, 0.6);
  assert.equal(push.y, 0.8);
  assert.equal(api.getState().sides[0].impulseCharge, 0);
  assert.equal(api.triggerImpulse(0), false);
});

test('Direct Impulse commands cannot consume charge during pause or results', () => {
  const { win, api } = createBattle();
  win.__apexBattlePaused = true;
  assert.equal(api.triggerImpulse(0), false);
  win.__apexBattlePaused = false;
  win.APEX_GOLD = { isResultOpen: () => true };
  assert.equal(api.triggerImpulse(0), false);
  assert.equal(api.getState().sides[0].impulseCharge, 1);
});

for (const defendingSide of [0, 1]) {
  test(`P${defendingSide + 1} body deflect knocks back and stuns the opponent`, () => {
    const { win, api } = createBattle();
    api.getState().sides[defendingSide].deflectWindow = 0.18;
    api.onFighterContact(...win.fighters);
    const victim = win.fighters[1 - defendingSide];
    assert.equal(victim.statuses.push.strength, 880);
    assert.equal(victim.statuses.stun.timer, 0.25);
    assert.equal(Math.sign(victim.statuses.push.x), defendingSide === 0 ? 1 : -1);
    assert.equal(api.getState().sides[defendingSide].deflects, 1);
  });
}

test('Weapon clash applies opposing pushes through the Fighter status authority', () => {
  const { win, api } = createBattle();
  win.APEX_ARSENAL.weaponApi = { getHolder: () => ({ def: { category: 'melee' } }) };
  api.onFighterContact(...win.fighters);
  assert.equal(win.fighters[0].statuses.push.x, -1);
  assert.equal(win.fighters[1].statuses.push.x, 1);
  assert.equal(win.fighters[0].statuses.push.strength, 520);
});

test('A real high-speed knockback wall slam applies its stun once', () => {
  const { win, api } = createBattle();
  const victim = win.fighters[1];
  victim.__hrFrameMotion = { engineForceVx: 740 };
  const side = api.getState().sides[1];
  side.lastHitBy = win.fighters[0];
  side.lastHitAt = 0;
  api.onWallImpact(victim, 'right');
  assert.equal(victim.statuses.stun.timer, 0.22);
  assert.equal(victim.hp, 978);
  api.onWallImpact(victim, 'right');
  assert.equal(victim.hp, 978);
});

test('Canvas tap aim inverts the displayed camera pan, zoom, kick and shake', () => {
  const { win, emit } = createBattle();
  win.__apexCameraView = { focusX: 540, focusY: 470, zoom: 1.2, shakeX: 12, shakeY: -8 };
  // A world target of (600, 700) appears at screen-canvas (584, 768).
  emit('document:pointerdown', {
    pointerType: 'touch', clientX: 100 + 584 * 0.8, clientY: 50 + 768 * 0.6,
    target: { id: 'game-canvas', getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 600 }) },
  });
  const direction = win.fighters[0].dir;
  const magnitude = Math.hypot(380, 200);
  assert.ok(Math.abs(direction.x - 380 / magnitude) < 1e-10);
  assert.ok(Math.abs(direction.y - 200 / magnitude) < 1e-10);
});

test('Typing and a previous match cannot leave held keys steering Impulse', () => {
  const { win, api, emit } = createBattle();
  const key = (target) => ({ code: 'KeyW', target, preventDefault() {} });
  emit('keydown', key({ tagName: 'INPUT' }));
  assert.equal(api.triggerImpulse(0), true);
  assert.ok(win.fighters[0].dir.x > 0);
  assert.equal(win.fighters[0].dir.y, 0);
  api.resetMatch();
  emit('keydown', key({ tagName: 'DIV' }));
  api.resetMatch();
  api.triggerImpulse(0);
  assert.ok(win.fighters[0].dir.x > 0);
  assert.equal(win.fighters[0].dir.y, 0);
});

test('Impulse force moves the canonical Fighter and expires through its status update', () => {
  const { win, api, context } = createBattle();
  const engineSource = fs.readFileSync(new URL('../public/apexEngine.js', import.meta.url), 'utf8');
  const start = engineSource.indexOf('var Fighter = class Fighter {');
  const end = engineSource.indexOf('\nfunction abilityDt', start);
  assert.ok(start >= 0 && end > start);
  Object.assign(context, {
    DEFAULT_MATCH_HP: 1000, GAME_SIZE: 1000, gameState: 'ARSENAL',
    sawWallRage: { timer: 0 }, updateMirrorStolen() {},
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
    norm: (x, y) => { const magnitude = Math.hypot(x, y) || 1; return { x: x / magnitude, y: y / magnitude }; },
  });
  vm.runInContext(engineSource.slice(start, end), context);
  const type = { name: 'ROBOT', color: '#fff', speed: 450, startDx: 1, startDy: 0 };
  const fighter = new context.Fighter(1, 220, 500, type);
  win.fighters = [fighter, new context.Fighter(2, 780, 500, type)];
  api.resetMatch();
  assert.equal(api.triggerImpulse(0, 500, 500), true);
  assert.equal(fighter.statuses.push.max, 0.25);
  fighter.update(1 / 60, win.fighters[1]);
  assert.ok(fighter.x > 220 + fighter.baseSpeed / 60);
  assert.ok(fighter.__hrFrameMotion.engineForceVx > 0);
  assert.equal(fighter.__hrFrameMotion.engineForceVy, 0);
  for (let frame = 0; frame < 16; frame++) fighter.update(1 / 60, win.fighters[1]);
  assert.equal(fighter.hasStatus('push'), false);
  assert.equal(fighter.__hrFrameMotion.engineForceVx, 0);
  assert.ok(Number.isFinite(fighter.x) && Number.isFinite(fighter.y));
});

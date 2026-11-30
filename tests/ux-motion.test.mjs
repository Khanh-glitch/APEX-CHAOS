import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

const shell = await readFile(new URL('../public/gold/shell.html', import.meta.url), 'utf8');
// These tests execute the authored shell controllers. CSS is covered by the
// browser check; parsing its large compiled HUD sheet adds no behavioral value.
const markup = shell.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

function mountShell({ osReduced = false, savedReduced } = {}) {
  const dom = new JSDOM(markup, { url: 'https://example.test/gold/shell.html', runScripts: 'outside-only',
    pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const { window } = dom;
  let nextFrame = 0;
  const frames = new Map();
  window.requestAnimationFrame = (callback) => { frames.set(++nextFrame, callback); return nextFrame; };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  window.matchMedia = () => ({ matches: osReduced });
  window.APEX_GOLD = {};
  if (typeof savedReduced === 'boolean') window.__apexReducedMotion = savedReduced;
  const main = [...window.document.scripts].find((script) => !script.src && !script.id);
  window.eval(main.textContent);
  const flush = () => {
    const batch = [...frames.values()]; frames.clear();
    for (const callback of batch) callback(window.performance.now());
  };
  flush(); flush(); // The authored two-frame Home-ready handshake.
  return { dom, window, frames, flush, stage: window.document.getElementById('stage') };
}

test('live reduced motion immediately cancels parallax and can be reversed', () => {
  const { dom, window, frames, flush, stage } = mountShell();
  const move = () => stage.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 900, clientY: 600 }));
  move(); flush();
  assert.notEqual(stage.style.getPropertyValue('--mx'), '0');
  assert.ok(frames.size > 0);
  window.APEX_GOLD_SET_MOTION(false);
  assert.equal(stage.classList.contains('motion-off'), true);
  assert.equal(stage.classList.contains('parallax-off'), true);
  assert.equal(stage.style.getPropertyValue('--mx'), '0');
  assert.equal(stage.style.getPropertyValue('--my'), '0');
  assert.equal(frames.size, 0);
  move();
  assert.equal(frames.size, 0);
  window.document.getElementById('freeBattle').focus();
  assert.equal(stage.classList.contains('intent-battle'), false);
  window.APEX_GOLD_SET_MOTION(true);
  assert.equal(stage.classList.contains('motion-off'), false);
  assert.equal(stage.classList.contains('parallax-off'), false);
  move();
  assert.ok(frames.size > 0);
  dom.window.close();
});

test('saved motion preference wins at boot and OS reduction is the default', () => {
  for (const options of [{ savedReduced: true }, { osReduced: true }]) {
    const { dom, stage, frames, window } = mountShell(options);
    assert.equal(stage.classList.contains('motion-off'), true);
    assert.equal(stage.classList.contains('parallax-off'), true);
    stage.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 900 }));
    assert.equal(frames.size, 0);
    dom.window.close();
  }
  const { dom, stage, frames, window } = mountShell({ osReduced: true, savedReduced: false });
  assert.equal(stage.classList.contains('motion-off'), false);
  stage.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 900 }));
  assert.ok(frames.size > 0);
  dom.window.close();
});

test('fighter sparks stop scheduling frames under Reduced Motion', async () => {
  const { dom, window, frames, stage } = mountShell({ savedReduced: true });
  let clears = 0;
  window.ResizeObserver = class { observe() {} disconnect() {} };
  window.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, clearRect() { clears++; } });
  window.eval(window.document.getElementById('floating-sparks-fighter-script').textContent);
  stage.classList.add('screen-fighter');
  await Promise.resolve();
  assert.equal(frames.size, 0);
  window.APEX_GOLD_SET_MOTION(true);
  await Promise.resolve();
  assert.ok(frames.size > 0);
  window.APEX_GOLD_SET_MOTION(false);
  await Promise.resolve();
  assert.equal(frames.size, 0);
  assert.ok(clears > 0);
  dom.window.close();
});

test('sealed boot lets focused START receive native Enter and Space activation', () => {
  const { dom, window } = mountShell();
  window.APEX_SCENE_TRANSITION = { active: () => true };
  const start = window.document.createElement('button');
  start.id = 'apex-boot-start';
  start.textContent = 'Start';
  window.document.body.appendChild(start);
  start.focus();
  for (const [key, code] of [['Enter', 'Enter'], [' ', 'Space']]) {
    const event = new window.KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true });
    start.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false, `${code} must retain native button activation`);
  }
  const blocked = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  window.document.getElementById('freeBattle').dispatchEvent(blocked);
  assert.equal(blocked.defaultPrevented, true, 'the sealed door must still block background commands');
  dom.window.close();
});

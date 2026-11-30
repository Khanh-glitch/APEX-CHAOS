import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/ui/AaaVisualPolishController.jsx', import.meta.url), 'utf8');
// This controller contains no JSX. Resolve its one package import for Node's
// data-module loader and execute the actual mounted event handlers below.
const moduleSource = source.replace("from 'react'", `from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
const { default: PolishController } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);

test('pause controls keep their own semantic cues while generic menu controls retain press audio', async () => {
  const dom = new JSDOM(`<body><div id="root"></div>
    <button class="apex-battle-pause-btn">Pause</button>
    <button class="apex-bp-act"><strong>Resume</strong></button>
    <div class="apex-bp-seg"><button>Graphics</button></div>
    <button class="fa3-equip">Equip</button></body>`, { pretendToBeVisual: true });
  const globals = ['window', 'document', 'MutationObserver', 'IS_REACT_ACT_ENVIRONMENT'];
  const prior = new Map(globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, { window: dom.window, document: dom.window.document,
    MutationObserver: dom.window.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true });
  const cues = [];
  dom.window.apexUiSfx = { play: (key) => cues.push(key) };
  const root = createRoot(dom.window.document.getElementById('root'));
  try {
    await act(async () => root.render(React.createElement(PolishController)));
    const down = (selector) => dom.window.document.querySelector(selector)
      .dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true }));
    down('.apex-battle-pause-btn');
    down('.apex-bp-act strong');
    down('.apex-bp-seg button');
    assert.deepEqual(cues, []);
    down('.fa3-equip');
    assert.deepEqual(cues, ['ui.button.press']);
    await act(async () => root.unmount());
    down('.fa3-equip');
    assert.deepEqual(cues, ['ui.button.press']);
  } finally {
    dom.window.close();
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

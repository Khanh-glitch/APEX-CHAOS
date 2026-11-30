import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { containDialogFocus } from '../src/ui/dialogFocus.js';

test('pause modal contains both Tab directions and refuses background focus', () => {
  const dom = new JSDOM(`<body><main><button id="outside">Cast</button><section>
    <aside id="prior" inert="existing"></aside><div id="dialog" tabindex="-1">
    <button id="first">Resume</button><div hidden><button>Hidden</button></div>
    <button id="last">Language</button></div></section></main><aside id="other"></aside></body>`,
  { pretendToBeVisual: true });
  const { document, KeyboardEvent } = dom.window;
  const get = (id) => document.getElementById(id);
  get('outside').focus();
  const release = containDialogFocus(get('dialog'), { initialFocus: get('first') });
  assert.equal(document.activeElement, get('first'));
  assert.equal(get('outside').hasAttribute('inert'), true);
  assert.equal(get('other').hasAttribute('inert'), true);
  const backwards = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
  get('first').dispatchEvent(backwards);
  assert.equal(backwards.defaultPrevented, true);
  assert.equal(document.activeElement, get('last'));
  const forwards = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  get('last').dispatchEvent(forwards);
  assert.equal(forwards.defaultPrevented, true);
  assert.equal(document.activeElement, get('first'));
  get('outside').focus();
  assert.equal(document.activeElement, get('first'));
  release();
  assert.equal(document.activeElement, get('outside'));
  assert.equal(get('outside').hasAttribute('inert'), false);
  assert.equal(get('other').hasAttribute('inert'), false);
  assert.equal(get('prior').getAttribute('inert'), 'existing');
  dom.window.close();
});

test('pause modal restores a remounted invoker and handles no enabled controls', () => {
  const dom = new JSDOM('<body><button id="trigger">Pause</button><div id="dialog" tabindex="-1"><button disabled>Unavailable</button></div></body>');
  const { document, KeyboardEvent } = dom.window;
  const original = document.getElementById('trigger');
  original.focus();
  let replacement;
  const dialog = document.getElementById('dialog');
  const release = containDialogFocus(dialog, { restoreFocus: () => replacement });
  assert.equal(document.activeElement, dialog);
  const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  dialog.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(document.activeElement, dialog);
  replacement = document.createElement('button');
  replacement.textContent = 'Pause';
  original.replaceWith(replacement);
  release();
  assert.equal(document.activeElement, replacement);
  dom.window.close();
});

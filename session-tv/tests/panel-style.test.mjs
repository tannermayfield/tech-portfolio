// The TV's hardware (knob, Menu/Settings buttons, timer) never shows an outline or ring
// for being pressed, focused or edited: those looked out of place on a real-looking set.
// Keyboard focus is still visible, as a slight brightening instead.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = ['styles.css', 'tv-finish.css', 'tv-3d.css', 'local.css']
  .map(name => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8')).join('\n');
// every rule whose selector names one of the panel's controls
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selector, body]) => ({selector: selector.trim(), body}))
  .filter(({selector}) => /(\.timer|\.knob|\.rbtn)[^,]*:(focus|active)|\.timer\.(editing|expired)/.test(selector));

test('no outline on the knob, buttons or timer when focused or pressed', () => {
  for (const {selector, body} of rules) assert.doesNotMatch(body, /outline\s*:\s*(?!none)[^;]*\d/, selector);
});

test('no red ring around the timer while editing or when time is up', () => {
  for (const {selector, body} of rules.filter(r => /\.timer\.(editing|expired)/.test(r.selector))) {
    assert.doesNotMatch(body, /0 0 0 3px/, selector);
  }
});

test('keyboard focus on the hardware still shows, without an outline', () => {
  const focus = rules.filter(r => /:focus-visible/.test(r.selector) && /brightness/.test(r.body)).map(r => r.selector).join(' ');
  for (const control of ['.knob', '.rbtn', '.timer']) assert.ok(focus.includes(control), control);
});

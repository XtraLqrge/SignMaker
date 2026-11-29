const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const load = () => {
  const context = { window: {}, document: {}, getComputedStyle: () => ({}) };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/DividerCorners.js'), 'utf8'), context);
  return context.window.SignMakerDividerCorners;
};

test('round adjacent corner settings normalize saved and form values', () => {
  const corners = load();
  const divider = { roundCorners: 'true', roundCornerRadius: '9', roundCornerMatchPanel: false, roundCornerSides: 'Sideways' };
  corners.normalize(divider);
  assert.deepEqual({ ...divider }, { roundCorners: true, roundCornerRadius: 5, roundCornerMatchPanel: false, roundCornerSides: 'Both' });

  const sign = {};
  assert.deepEqual({ ...corners.settings(sign, 'subDividerRoundCorner') }, { enabled: false, radius: 0.75, matchPanel: false, sides: 'Both' });
  corners.normalize(sign, 'subDividerRoundCorner');
  assert.equal(sign.subDividerRoundCorners, false);
  assert.equal(sign.subDividerRoundCornerRadius, 0.75);
});

test('rendered dividers carry their rounding as data attributes', () => {
  const corners = load();
  const node = { dataset: {} };
  corners.mark(node, { enabled: true, radius: 1.25, matchPanel: false, sides: 'Start' });
  assert.deepEqual({ ...node.dataset }, { roundCorners: 'Start', roundCornerRadius: '1.25' });
  corners.mark(node, { enabled: true, radius: 1.25, matchPanel: true, sides: 'Both' });
  assert.equal(node.dataset.roundCornerRadius, 'panel');
  corners.mark(node, { enabled: false });
  assert.deepEqual({ ...node.dataset }, {});
});

test('side labels follow the divider orientation', () => {
  const corners = load();
  assert.equal(corners.labelsFor(false).Start, 'Top');
  assert.equal(corners.labelsFor(false).End, 'Bottom');
  assert.equal(corners.labelsFor(true).Start, 'Left');
  assert.equal(corners.labelsFor(true).End, 'Right');
});

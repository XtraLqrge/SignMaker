const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {compactJS,compactCSS,minifyJS,parse,normalize} = require('./build.cjs');
const root=path.resolve(__dirname,'..');
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const parsed=new Map();
function declaration(file,name,functionOnly=false) {
  if(!parsed.has(file))parsed.set(file,{source:read(file),ast:parse(read(file))});
  const {source,ast}=parsed.get(file),stack=[ast];
  while(stack.length){
    const node=stack.pop();
    if(node.type==='VariableDeclarator'&&node.id.name===name&&(!functionOnly||['FunctionExpression','ArrowFunctionExpression'].includes(node.init?.type)))return `let ${source.slice(node.start,node.end)};`;
    if(node.type==='FunctionDeclaration'&&node.id.name===name)return source.slice(node.start,node.end);
    for(const value of Object.values(node))if(value&&typeof value==='object'){
      if(Array.isArray(value))stack.push(...value.filter(x=>x?.type));else if(value.type)stack.push(value);
    }
  }
  throw Error('Missing declaration '+name);
}
const context=extras=>vm.createContext({console,URL,Promise,setTimeout,clearTimeout,queueMicrotask,...extras});

test('the ZIP launcher opens its bundled editor on local, LAN, and preview URLs', () => {
  const script = read('index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  const cases = [
    ['file:///tmp/SignMaker-v2.19/index.html', 'file:///tmp/SignMaker-v2.19/public/index.html'],
    ['http://localhost:8765/SignMaker-v2.19/', 'http://localhost:8765/SignMaker-v2.19/public/index.html'],
    ['http://192.168.1.8:8765/SignMaker-v2.19/', 'http://192.168.1.8:8765/SignMaker-v2.19/public/index.html'],
    ['https://preview.example.test/workspace/SignMaker-v2.19/index.html', 'https://preview.example.test/workspace/SignMaker-v2.19/public/index.html'],
    ['https://xtralqrge.github.io/SignMaker/', 'https://hwysignmaker.com/'],
  ];
  for (const [source, target] of cases) {
    const suffix = '?mode=preview#example';
    const location = new URL(source + suffix);
    const link = {href: new URL('./public/index.html', location).href};
    let redirected;
    location.replace = href => { redirected = href; };
    vm.runInContext(script, context({
      window: {location},
      document: {getElementById: () => link},
    }));
    assert.equal(redirected, target + suffix);
    assert.equal(link.href, redirected);
  }
});

test('first-run Help links to the guide in the editor tab and appears only once', () => {
  const { Event, parse: parseDOM } = require('./fixtures/mobile-dom.cjs');
  const html = read('scripts/index.source.html');
  const start = html.indexOf('<dialog id="welcomeToSignMaker"');
  const markup = html.slice(start, html.indexOf('</dialog>', start) + '</dialog>'.length);
  const source = declaration('public/js/form.js', 'showWelcomeHelp') + 'showWelcomeHelp();';

  for (const action of ['welcomeHelpLink', 'closeWelcome']) {
    const stored = new Map();
    function loadEditor() {
      const tree = parseDOM(markup);
      const byId = id => tree.querySelector('#' + id);
      const dialog = byId('welcomeToSignMaker');
      dialog.showModal = () => { dialog.open = true; };
      dialog.close = () => { dialog.open = false; };
      vm.runInContext(source, context({
        document: {getElementById: byId},
        getStoredItem: key => stored.get(key),
        setStoredItem: (key, value) => stored.set(key, value),
      }));
      return {byId, dialog};
    }

    const {byId, dialog} = loadEditor();
    assert.equal(dialog.open, true);
    const link = byId('welcomeHelpLink');
    assert.equal(link.getAttribute('href'), 'help.html');
    assert.equal(link.getAttribute('target'), null);
    assert.ok(fs.existsSync(path.join(root, 'public', link.getAttribute('href'))));
    const click = new Event('click', {cancelable: true});
    byId(action).dispatchEvent(click);
    assert.ok(!click.defaultPrevented);
    assert.equal(dialog.open, false);
    assert.equal(stored.get('closedWelcome'), 'true');
    assert.ok(!loadEditor().dialog.open);
  }
});

test('the exit tab editor labels each top control and the LEFT marker', () => {
  const { parse: parseDOM } = require('./fixtures/mobile-dom.cjs');
  const tree = parseDOM(read('scripts/index.source.html'));
  const fields = tree.querySelector('#exitTabMainSettingsGrid').children.slice(0, 4);
  assert.deepEqual(fields.map(field => field.querySelector('label').textContent), [
    'Text', 'Type', 'Alignment', 'Position',
  ]);
  assert.deepEqual(fields.map(field => field.querySelector('label').getAttribute('for')), [
    'exitNumber', 'exitVariant', 'exitTabPosition', 'exitTabWidth',
  ]);
  assert.equal(tree.querySelector('#showLeftLabel').textContent, 'LEFT Marker');
});

test('menus preserve native keys, history, and clipboard shortcuts in Subpanels', () => {
  const form = 'public/js/form.js';
  const bar = {dataset: {currentMenu: ''}};
  const overlay = {style: {display: ''}};
  const closedContext = {getClientRects: () => []};
  let popup = null;
  let allowShortcuts = true;
  let contextMenus = [closedContext];
  const calls = [];
  const shortcutActions = [
    ['2', 'settingsControlPanelMenu'],
    ['r', 'settingsControlNewRow'],
    ['r-alt', 'settingsControlDeleteRow'],
    ['z', 'settingsControlUndoEdit'],
    ['z-shift', 'settingsControlRedoEdit'],
    ['c', 'settingsControlCopyElements', 'subPanelConfig'],
    ['x', 'settingsControlCutElements', 'subPanelConfig'],
    ['v', 'settingsControlPasteElements', 'subPanelConfig'],
    ['v-shift', 'settingsControlPasteElementsAfter', 'subPanelConfig'],
  ].map(([key, fieldId, menuId]) => ({key, fieldId, menuId, run: () => calls.push(key)}));
  const c = context({
    document: {
      getElementById: id => id === 'sMConfigBar' ? bar : overlay,
      querySelector: () => popup,
      querySelectorAll: () => contextMenus,
    },
    sMConfigBar: bar,
    shortcutActions,
    shortcutFieldMatchesEvent: (fieldId, event) => shortcutActions.some(action => action.fieldId === fieldId && action.key === event.key),
    isShortcutActionAllowedByMode: () => allowShortcuts,
  });
  const names = ['isNativeKeyboardTarget', 'hasOpenContextMenu', 'isAppMenuOpen', 'isUndoRedoShortcutField', 'editorKeydown'];
  vm.runInContext(names.map(name => declaration(form, name)).join('\n') + 'this.editorKeydown = editorKeydown;', c);

  const press = (key, originalTarget) => {
    const event = {
      key,
      target: {},
      composedPath: () => originalTarget ? [originalTarget, event.target] : [event.target],
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
    };
    c.editorKeydown(event);
    return event.defaultPrevented;
  };

  for (const menu of ['panelSelector', 'panelStyleConfig', 'postStyleConfig', 'exitTabConfig', 'subPanelConfig', 'guideArrowConfig', 'templates', 'appSettingsConfig', 'mobileMore']) {
    bar.dataset.currentMenu = menu;
    assert.equal(press('2'), false, menu);
    assert.equal(press('r'), false, menu);
    assert.equal(press('r-alt'), false, menu);
    if (menu !== 'subPanelConfig') assert.equal(press('c'), false, menu);
  }
  bar.dataset.currentMenu = 'subPanelConfig';
  for (const key of ['c', 'x', 'v', 'v-shift']) assert.equal(press(key), true);
  allowShortcuts = false;
  assert.equal(press('v'), false);
  allowShortcuts = true;
  overlay.style.display = 'flex';
  assert.equal(press('v'), false);
  overlay.style.display = '';
  popup = {};
  assert.equal(press('v'), false);
  popup = null;
  contextMenus = [{getClientRects: () => [{}]}];
  assert.equal(press('v'), false);
  contextMenus = [closedContext];
  assert.equal(press('c', {isContentEditable: true}), false);
  assert.equal(press('z'), true);
  assert.equal(press('z-shift'), true);
  bar.dataset.currentMenu = '';
  assert.equal(press('v'), false);
  overlay.style.display = 'flex';
  assert.equal(press('2'), false);
  overlay.style.display = '';
  popup = {};
  assert.equal(press('r'), false);
  popup = null;
  contextMenus = [{getClientRects: () => [{}]}];
  assert.equal(press('r-alt'), false);
  contextMenus = [closedContext];
  const shadowInput = {matches: selector => selector.includes('input:not')};
  assert.equal(press('2', shadowInput), false);
  assert.equal(press('z', shadowInput), false);
  assert.equal(press('2'), true);
  assert.equal(press('r'), true);
  assert.deepEqual(calls, ['c', 'x', 'v', 'v-shift', 'z', 'z-shift', '2', 'r']);
});

test('Post Style provides one reset per row and hides controls for other support types', () => {
  const { parse: parseDOM } = require('./fixtures/mobile-dom.cjs');
  const { cascade } = require('./fixtures/css-cascade.cjs');
  const tree = parseDOM(read('scripts/index.source.html'));
  const modal = tree.querySelector('#postStyleModal');
  const style = cascade(read('public/css/dropdown-layout.css'));
  const rows = modal.querySelectorAll('.generalSettingRow');
  assert.equal(rows.length, 11);
  assert.equal(modal.querySelector("#postHeight").getAttribute("value"), "30");
  assert.equal(modal.querySelector("#postHeightValue").getAttribute("value"), "30");
  for (const row of rows) {
    const label = row.querySelector('label');
    const reset = row.children.at(-1);
    assert.equal(reset.dataset.resetPost, label.getAttribute('for'));
    assert.match(reset.getAttribute('aria-label'), /^Reset /);
  }
  for (const selector of ['.postTrussSetting', '.postMonotubeSetting']) {
    const row = modal.querySelector(selector);
    assert.equal(style(row, 'display'), 'none');
    row.removeAttribute('hidden');
    row.hidden = false;
    assert.equal(style(row, 'display'), 'grid');
  }
});

test('FDOT and Tampa geometry uses the post settings and shares the standard mounting line', () => {
  const { Node } = require('./fixtures/mobile-dom.cjs');
  const container = new Node('div');
  const panels = new Node('div');
  panels.id = 'panelContainer';
  container.append(panels);
  container.offsetWidth = 800;
  container.offsetHeight = 600;
  container.getBoundingClientRect = () => ({left: 0, width: 800});
  panels.offsetLeft = 110;
  panels.offsetWidth = 580;
  function Post() {}
  Post.prototype.polePositions = [];
  const window = {};
  const colors = { '--post-color-mid': '#bfbfbf', '--post-color-light': '#f0f0f0', '--post-color-dark': '#808080' };
  const c = context({
    window, Post, cancelAnimationFrame() {},
    document: {
      documentElement: {},
      createElement(tag) {
        if (tag === 'canvas') return {getContext: () => ({fillStyle: '#000000'})};
        return new Node(tag);
      },
    },
    getComputedStyle: () => ({fontSize: '20px', getPropertyValue: key => colors[key] || '7.5rem'}),
  });
  container.insertBefore = layer => panels.before(layer);
  vm.runInContext(read('public/js/FDOTSupports.js'), c);
  const api = window.SignMakerFDOTSupports;
  const post = {thickness: 1, polePosition: 'FDOTSpan'};
  const render = () => {
    api.prepare(post, container, panels);
    api.render(post, container, panels);
    return decodeURIComponent(container.querySelector('.fdotSupport').getAttribute('src').split(',')[1]);
  };
  const normal = render();
  assert.equal(container.style.height, undefined);
  assert.equal(container.style.padding, undefined);
  assert.equal(container.dataset.supportPosition, 'Overhead');
  assert.match(normal, /height="600" viewBox="0 0 40 30"/);
  const bays = svg => Number(svg.match(/data-panels="(\d+)"/)[1]);
  assert.match(normal, /data-depth="4\.35"/);
  post.trussDepth = '7.1';
  post.trussPanelLength = '2';
  const adjusted = render();
  assert.match(adjusted, /data-depth="7\.1"/);
  assert.ok(bays(adjusted) > bays(normal));
  assert.equal(bays(adjusted) % 2, 0);
  // Span webs meet the back chord at mid-panel (700-041 Section B-B); cantilever
  // webs meet it at panel points (700-040). Gussets reach (F + H)/2 + 10".
  assert.match(normal, /data-back-nodes="mid-panel"/);
  assert.match(normal, /data-reach="1\.813"/);
  post.polePosition = 'FDOTCantileverRight';
  assert.match(render(), /data-back-nodes="panel-points"/);
  post.polePosition = 'FDOTSpan';
  post.trussDepth = 7.5;
  assert.match(render(), /data-reach="2\.147"/);
  // A 55 ft span needs two mill lengths of chord pipe, so one splice (sheet 5).
  assert.match(render(), /data-splices="0"/);
  container.offsetWidth = 1200;
  post.trussDepth = 4.35;
  post.trussPanelLength = 4;
  assert.match(render(), /data-panels="14"[^>]*data-splices="1"/);
  container.offsetWidth = 800;
  post.polePosition = 'TampaMonotubeSpanCurved';
  assert.match(render(), /data-radius="3"/);
  post.monotubeRadius = 7;
  assert.match(render(), /data-radius="7"/);
  post.polePosition = 'TampaMonotubeSpanMitered';
  assert.match(render(), /data-radius="0"/);
  assert.equal(api.trussSettings({trussDepth: null}).depth, 4.35);
  colors['--post-panel-center'] = '20rem';
  for (const kind of ['FDOTMultiColumnTwo', 'FDOTMultiColumnThree']) {
    post.polePosition = kind;
    assert.match(render(), /y="18\.7".*?height="10\.4"/);
    const layer = container.querySelector('.fdotSupport');
    assert.equal(Number(layer.dataset.fdotArtworkTopRatio) * container.offsetHeight, 374);
  }
  post.polePosition = 'FDOTSpan';
  render();
  assert.equal(container.querySelector('.fdotSupport').dataset.fdotArtworkTopRatio, undefined);
  post.polePosition = 'Overhead';
  api.prepare(post, container, panels);
  assert.equal(container.style.paddingInline, '');
  assert.equal(container.dataset.supportPosition, undefined);
  assert.equal(container.querySelector('.fdotSupport'), null);
});

test('TxDOT presets join the FDOT catalog and draw from their standard sheets', () => {
  const { Node } = require('./fixtures/mobile-dom.cjs');
  const container = new Node('div');
  const panels = new Node('div');
  container.append(panels);
  container.offsetWidth = 1200;
  container.offsetHeight = 600;
  container.getBoundingClientRect = () => ({left: 0, top: 0, width: 1200});
  panels.offsetLeft = 200;
  panels.offsetWidth = 800;
  container.insertBefore = layer => panels.before(layer);
  const window = {};
  const colors = { '--post-color-mid': '#bfbfbf', '--post-color-light': '#f0f0f0', '--post-color-dark': '#808080', '--post-panel-center': '7.5rem' };
  const c = context({
    window, cancelAnimationFrame() {},
    document: {
      documentElement: {},
      createElement(tag) {
        if (tag === 'canvas') return {getContext: () => ({fillStyle: '#000000'})};
        return new Node(tag);
      },
    },
    getComputedStyle: () => ({fontSize: '20px', getPropertyValue: key => colors[key] || ''}),
  });
  vm.runInContext(read('public/js/Post.js'), c);
  vm.runInContext(read('public/js/FDOTSupports.js'), c);
  vm.runInContext(read('public/js/TxDOTSupports.js'), c);
  const api = window.SignMakerFDOTSupports;
  const Post = vm.runInContext('Post', c);
  const ids = api.catalog.map(({id}) => id);
  // The FDOT mast arm presets are gone; saved signs open on the matching standard post.
  assert.equal(ids.some(id => /FDOTStreet(Mast|Bracket)/.test(id)), false);
  assert.equal(new Post('FDOTStreetMastLeft').polePosition, 'Left');
  assert.equal(new Post('FDOTStreetBracketRight').polePosition, 'Right');
  const txdot = api.catalog.filter(({id}) => id.startsWith('TxDOT'));
  assert.equal(txdot.length, 35);
  assert.ok(txdot.every(({id}) => Post.prototype.polePositions.includes(id)));
  assert.deepEqual([...new Set(txdot.map(({group}) => group))], ['TxDOT', 'TxDOT Houston', 'TxDOT San Antonio']);
  assert.equal(new Post('TxDOTHouOSBWS').polePosition, 'TxDOTHouOSBWS');
  assert.ok(api.forPosition('Center').some(({id}) => id === 'TxDOTHouBTOSSHS'));
  // Truss presets carry the sheet depth and 5'-0" panels, and show the truss settings.
  assert.deepEqual({...api.trussSettings({polePosition: 'TxDOTOSB'})}, {depth: 4.5, panelLength: 5});
  assert.equal(api.trussSettings({polePosition: 'TxDOTSatOSBMission'}).depth, 5.5);
  assert.equal(api.trussSettings({polePosition: 'FDOTSpan'}).depth, 4.35);
  assert.equal(api.trussSettings({polePosition: 'TxDOTOSB', trussDepth: 6}).depth, 6);
  assert.ok(api.usesTrussSettings(api.get('TxDOTCOSSLeft')));
  assert.equal(api.usesTrussSettings(api.get('TxDOTMonotubeSpan')), false);
  const post = {thickness: 1};
  const render = id => {
    post.polePosition = id;
    api.prepare(post, container, panels);
    api.render(post, container, panels);
    return decodeURIComponent(container.querySelector('.fdotSupport').getAttribute('src').split(',')[1]);
  };
  // 55.2 ft between towers: five 5'-0" panels from each end and two 2.6 ft
  // panels at midspan (OSB-Z1: "Vary panel(s) 2'-6" to 5'-0"").
  const bridge = render('TxDOTOSB');
  assert.equal(container.dataset.supportPosition, 'Overhead');
  assert.match(bridge, /data-txdot-part="truss" data-panels="12"/);
  assert.match(bridge, /translate\(27\.4 5\.25\) rotate\(59\.982\)/);
  assert.match(bridge, /data-depth="4\.5"/);
  assert.match(render('TxDOTSatOSBHillCountry'), /data-depth="5\.5"/);
  // Monotubes use the sheet bend radius: 11'-0" (MS / MC) and 12'-0" (MDM).
  assert.match(render('TxDOTMonotubeSpan'), /data-txdot-part="monotube" data-radius="11"/);
  assert.equal(container.style.paddingInline, '12rem 12rem');
  assert.match(render('TxDOTMonotubeDMSRight'), /data-radius="12"/);
  assert.equal(container.style.paddingInline, '1rem 12rem');
  for (const {id} of txdot) assert.doesNotThrow(() => render(id), id);
});

test('Illinois presets (IDOT and the Tollway) register and draw from their standard sheets', () => {
  const { Node } = require('./fixtures/mobile-dom.cjs');
  const container = new Node('div');
  const panels = new Node('div');
  container.append(panels);
  container.offsetWidth = 1200;
  container.offsetHeight = 600;
  container.getBoundingClientRect = () => ({left: 0, top: 0, width: 1200});
  panels.offsetLeft = 200;
  panels.offsetWidth = 800;
  container.insertBefore = layer => panels.before(layer);
  const window = {};
  const colors = { '--post-color-mid': '#bfbfbf', '--post-color-light': '#f0f0f0', '--post-color-dark': '#808080', '--post-panel-center': '7.5rem' };
  const c = context({
    window, cancelAnimationFrame() {},
    document: { documentElement: {}, createElement: tag => tag === 'canvas' ? {getContext: () => ({fillStyle: '#000000'})} : new Node(tag) },
    getComputedStyle: () => ({fontSize: '20px', getPropertyValue: key => colors[key] || ''}),
  });
  vm.runInContext(read('public/js/Post.js'), c);
  vm.runInContext(read('public/js/FDOTSupports.js'), c);
  vm.runInContext(read('public/js/IllinoisSupports.js'), c);
  const api = window.SignMakerFDOTSupports;
  const Post = vm.runInContext('Post', c);
  const presets = api.catalog.filter(({group}) => group === 'IDOT' || group === 'Illinois Tollway');
  assert.equal(presets.length, 15);
  assert.ok(presets.every(({id}) => Post.prototype.polePositions.includes(id)));
  assert.ok(api.forPosition('Center').some(({id}) => id === 'TollwayButterfly'));
  // Sheet depths: IDOT Type I-A 4'-6", OSC Type II 66", Tollway F4/F14/F17 7'-0".
  assert.equal(api.trussSettings({polePosition: 'IDOTSpanAluminum'}).depth, 4.5);
  assert.equal(api.trussSettings({polePosition: 'IDOTCantileverSteelLeft'}).depth, 5.5);
  assert.equal(api.trussSettings({polePosition: 'TollwaySpanSteel'}).depth, 7);
  assert.equal(api.trussSettings({polePosition: 'TollwaySpanAluminum'}).panelLength, 12);
  assert.equal(api.usesTrussSettings(api.get('TollwayMonotubeMainline')), false);
  const post = {thickness: 1};
  const render = id => {
    post.polePosition = id;
    api.prepare(post, container, panels);
    api.render(post, container, panels);
    return decodeURIComponent(container.querySelector('.fdotSupport').getAttribute('src').split(',')[1]);
  };
  assert.match(render('IDOTSpanAluminum'), /data-illinois-part="truss" data-depth="4\.5"/);
  assert.match(render('TollwaySpanAluminum'), /data-illinois-part="tri-chord" data-depth="6"/);
  assert.match(render('IDOTMonotubeDual'), /data-arms="2"/);
  assert.match(render('IDOTMonotube'), /data-arms="1"/);
  // Mainline frames use HSS 18 (1.5 ft); AET ramp frames use HSS 12.75.
  assert.match(render('TollwayMonotubeMainline'), /data-member="1\.5"/);
  assert.match(render('TollwayMonotubeRamp'), /data-member="1\.063"/);
  for (const {id} of presets) assert.doesNotThrow(() => render(id), id);
});

test('rural post bounds exclude the empty SVG area and retain whichever artwork starts higher', () => {
  const makeNode = (top, bottom, dataset = {}) => ({
    dataset,
    getBoundingClientRect: () => ({left: 20, right: 220, top, bottom, width: 200, height: bottom - top}),
    closest: () => null,
    classList: {contains: () => false},
  });
  // At half scale the column starts 187 pixels inside the SVG viewport.
  const support = makeNode(0, 300, {fdotArtworkTopRatio: String(374 / 600)});
  let face = makeNode(170, 220);
  const post = {querySelectorAll: () => [support, face]};
  const c = context({fixedPanelFaceSelector: '.fixed', isElementVisibleForExport: () => true});
  vm.runInContext(declaration('public/js/main.js', 'getElementAndDescendantBounds') +
    'this.bounds = getElementAndDescendantBounds;', c);

  const signFirst = c.bounds(post, {includeSelf: false});
  assert.equal(signFirst.top, 170);
  assert.equal(signFirst.bottom, 300);
  face = makeNode(205, 230);
  assert.equal(c.bounds(post, {includeSelf: false}).top, 187);
});

test('rural posts keep their placement while the phone hides them and align when the full post is laid out', () => {
  let singlePanel = true;
  const rect = (left, top, width, height) => ({
    left, top, width, height, right: left + width, bottom: top + height,
  });
  const face = {getBoundingClientRect: () => rect(60, singlePanel ? 30 : 180, 100, 50)};
  const group = {
    classList: {contains: () => false},
    querySelector: () => face,
    querySelectorAll: () => [face],
  };
  const supports = Array.from({length: 2}, () => ({
    get offsetWidth() { return singlePanel ? 0 : 20; },
    style: {top: '200px'},
  }));
  const container = {
    classList: {contains: name => name === 'polePositionRural'},
    querySelector: () => ({firstElementChild: group}),
    querySelectorAll: () => supports,
    offsetWidth: 200, offsetHeight: 600,
    getBoundingClientRect: () => rect(50, 50, 100, 300),
  };
  const c = context({
    post: {showPost: false},
    Post: {defaultHeight: 30, normalizeHeight: () => 30},
    document: {documentElement: {}},
    getComputedStyle: () => ({fontSize: '20px'}),
  });
  vm.runInContext(declaration('public/js/main.js', 'updateRuralPostLayout') +
    'this.update = updateRuralPostLayout;', c);
  c.update(container);
  assert.deepEqual(supports.map(support => support.style), [{top:'200px'}, {top:'200px'}]);
  singlePanel = false;
  c.update(container);
  assert.deepEqual(supports.map(support => support.style), [
    {left:'30px', top:'260px', height:'220px', visibility:'visible'},
    {left:'190px', top:'260px', height:'220px', visibility:'visible'},
  ]);
});

test('undoing a preview scale does not add an export pixel to an integer dimension',()=>{
  const c=context({});
  vm.runInContext(declaration('public/js/main.js','roundExportExtent')+'this.round=roundExportExtent;',c);
  assert.equal(c.round(219.48837280273438 / (402.39532470703125 / 605)),330);
  assert.equal(c.round(330.125),331);
});

test('export keeps the live offset and width of a centered or right-aligned guide arrow row', () => {
  const c = context({
    window: { getComputedStyle: () => ({
      borderLeftWidth: '2px', paddingLeft: '3px',
      borderRightWidth: '2px', paddingRight: '3px',
    }) },
    isElementVisibleForExport: () => true,
  });
  vm.runInContext(declaration('public/js/main.js', 'freezeExportGuideArrowAlignment') +
    'this.freeze = freezeExportGuideArrowAlignment;', c);

  const parentElement = {getBoundingClientRect: () => ({left: 10, right: 110})};
  const rows = [45, 75].map(left => ({
    parentElement,
    getBoundingClientRect: () => ({width: 30, left, right: left + 30}),
  }));
  const copies = rows.map(() => ({style: {}}));
  c.freeze({querySelectorAll: () => rows}, {querySelectorAll: () => copies}, 0.5);
  assert.deepEqual(copies.map(copy => copy.style), [
    {boxSizing: 'border-box', width: '60px', marginLeft: '65px', marginRight: '65px'},
    {boxSizing: 'border-box', width: '60px', marginLeft: '125px', marginRight: '5px'},
  ]);
});

test('entire-post image trimming keeps faint pixels, interior gaps and full width', () => {
  const width = 10000;
  const height = 30;
  const reads = [];
  const painted = new Set([7, 13, 21]);
  const source = { width, height, getContext: () => ({
    getImageData: (_x, start, readWidth, count) => {
      reads.push([start, count]);
      const data = new Uint8ClampedArray(readWidth * count * 4);
      for (let offset = 0; offset < count; offset++) {
        if (painted.has(start + offset)) data[(offset + 1) * readWidth * 4 - 1] = 1;
      }
      return {data};
    },
  }) };
  let cropArgs;
  const cropped = {getContext: () => ({drawImage: (...args) => { cropArgs = args; }})};
  const c = context({document: {createElement: () => cropped}});
  vm.runInContext(declaration('public/js/main.js', 'trimTransparentExportRows') +
    'this.trim = trimTransparentExportRows;', c);
  assert.equal(c.trim(source), cropped);
  assert.deepEqual(cropArgs, [source, 0, 7, width, 15, 0, 0, width, 15]);
  assert.equal(cropped.width, width);
  assert.equal(cropped.height, 15);
  assert.ok(reads.every(([, count]) => count <= 6));
  painted.clear();
  assert.equal(c.trim(source), source);
});

test('wrapped tab drop targets are chosen from the row under the pointer', () => {
  const c = context({});
  vm.runInContext(declaration('public/js/form.js', 'getTabDropPosition') +
    'this.getDrop = getTabDropPosition;', c);
  const tabs = [[0, 0], [40, 0], [0, 20], [40, 20]].map(([left, top]) => ({
    getBoundingClientRect: () => ({left, top, right: left + 35, bottom: top + 18, width: 35}),
  }));
  const drop = c.getDrop(tabs, 69, 31);
  assert.equal(drop.index, 3);
  assert.equal(drop.after, true);
  assert.equal(c.getDrop(tabs, 14, 29).tab, tabs[2]);
  assert.equal(c.getDrop(tabs, 42, 9).after, false);
});

test('stacked tabs reorder panels across the main panel and preserve the selected panel', () => {
  const main = {name: 'main'};
  const top = {name: 'top', stackedWithPrevious: true, stackedPanelPlacement: 'above'};
  const bottom = {name: 'bottom', stackedWithPrevious: true};
  const next = {name: 'next'};
  const post = {panels: [main, top, bottom, next]};
  let changes = 0;
  const c = context({
    post, clamp: (value, min, max) => Math.min(Math.max(value, min), max),
    runWithUndo: action => { changes++; action(); },
    redraw: () => {}, formHandler: {updateForm: () => {}},
  });
  const functions = ['isStackedPanelBottom', 'getStackedPanelTopIndex', 'getStackedPanelGroupIndices',
    'isStackedPanelAboveMain', 'getStackedPanelVerticalOrder', 'moveStackedPanel'];
  vm.runInContext('let currentlySelectedPanelIndex = 1;' +
    functions.map(name => declaration('public/js/main.js', name)).join('\n') +
    'this.move = moveStackedPanel; this.order = getStackedPanelVerticalOrder; ' +
    'this.selected = () => currentlySelectedPanelIndex;', c);
  c.move(0, 3);
  c.move(1, 1);
  assert.equal(changes, 0);
  c.move(1, 3);
  assert.deepEqual(post.panels, [main, bottom, top, next]);
  assert.equal(c.selected(), 2);
  assert.equal(top.stackedPanelPlacement, 'below');
  c.move(2, 0);
  assert.deepEqual(post.panels, [main, top, bottom, next]);
  assert.deepEqual(Array.from(c.order()), [1, 0, 2]);
  assert.equal(c.selected(), 1);
  assert.equal(top.stackedPanelPlacement, 'above');
  assert.equal(changes, 2);
});

test('missing panel spacing uses one while saved zero and custom spacing survive',()=>{
  for(const [file,name] of [['public/js/main.js','normalizeDefaultPanelSpacingValue'],['public/js/form.js','normalizePanelSpacingPreference']]){
    const c=context({DEFAULT_PANEL_SPACING:1});
    vm.runInContext(declaration(file,name)+`;this.normalize=${name};`,c);
    for(const value of [null,undefined,'','bad',-1])assert.equal(c.normalize(value),1);
    for(const value of [0,'0'])assert.equal(c.normalize(value),0);
    assert.equal(c.normalize('2.75'),2.75);assert.equal(c.normalize(12),8);
  }
});
test('new posts use Right and one rem spacing while chosen positions stay intact',()=>{
  const c=context({});vm.runInContext(read('public/js/Post.js')+';this.PostClass=Post;',c);
  assert.equal(new c.PostClass().polePosition,'Right');
  assert.equal(new c.PostClass('invalid').polePosition,'Right');
  assert.equal(new c.PostClass().panelSpacing,1);
  for(const position of ['Left','Right','Overhead','Rural','Center'])assert.equal(new c.PostClass(position).polePosition,position);
});

test('new panels never create top or bottom content from the previous editor selection',()=>{
  for(const selected of [-2,-1]){
    const c=context({document:{baseURI:'https://example.test/',currentScript:{src:'https://example.test/js/Control.js'},addEventListener(){},getElementById(){return null;},querySelectorAll(){return[];},documentElement:{style:{getPropertyValue(){return '';}}}},window:{localStorage:{getItem(){return null;}},addEventListener(){}},Image:class{},requestAnimationFrame:()=>0});
    for(const file of ['lib','Shield','Sign','ExitTab','Panel','VmsPanel','Post','Arrows','Control','SubPanels'])vm.runInContext(read('public/js/'+file+'.js'),c);
    vm.runInContext(`const post=new Post();post.newPanel();let currentlySelectedPanelIndex=0,currentlySelectedSubPanelIndex=${selected},currentlySelectedExitTabIndex=0,currentlySelectedNestedExitTabIndex=-1,currentlySelectedRowIndex=0,currentlySelectedBlockIndex=0,currentlySelectedAPLArrowIndex=0;
      const GLOBAL_TOP_SUBPANEL_INDEX=-2,GLOBAL_BOTTOM_SUBPANEL_INDEX=-1,fileInfo={panel:0};
      const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),runWithUndo=fn=>fn(),getDownloadPanelSelection=()=>{},getCurrentPanel=()=>post.panels[currentlySelectedPanelIndex],getNewPanelInsertionIndex=()=>currentlySelectedPanelIndex+1,redraw=()=>{},schedulePostViewportLayoutUpdate=()=>{},formHandler={updateForm(){}};`,c);
    for(const name of ['getGlobalBlockPositionFromIndex','getGlobalBlockKey','createDefaultGlobalBlockElement','createDefaultGlobalBlockElements','normalizeGlobalBlockElements','ensureGlobalBlockElements','getRootSubPanel','normalizeSelectionForCurrentPost','clearPanelGlobalBlockElements','createFreshPanelFromDefaults','resetSelectionForPanelChange','newPanel'])vm.runInContext(declaration('public/js/main.js',name,name==='newPanel'),c);
    vm.runInContext(`const getCurrentSubPanel=()=>getRootSubPanel();post.panels[0].sign.globalTopBlockElements=createDefaultGlobalBlockElements();post.panels[0].sign.globalBottomBlockElements=createDefaultGlobalBlockElements();newPanel();`,c);
    const result=JSON.parse(vm.runInContext(`JSON.stringify({count:post.panels.length,selected:currentlySelectedSubPanelIndex,top:!!post.panels[1].sign.globalTopBlockElements,bottom:!!post.panels[1].sign.globalBottomBlockElements,originalTop:post.panels[0].sign.globalTopBlockElements.rows.length,originalBottom:post.panels[0].sign.globalBottomBlockElements.rows.length})`,c));
    assert.deepEqual(result,{count:2,selected:0,top:false,bottom:false,originalTop:1,originalBottom:1});
    vm.runInContext(`currentlySelectedSubPanelIndex=${selected};getRootSubPanel();`,c);
    assert.equal(vm.runInContext('Boolean(post.panels[1].sign.globalTopBlockElements || post.panels[1].sign.globalBottomBlockElements)',c),false,'Reading a stale selection creates no global content');
    vm.runInContext(`currentlySelectedPanelIndex=0;currentlySelectedSubPanelIndex=${selected};normalizeSelectionForCurrentPost();`,c);
    assert.equal(vm.runInContext('currentlySelectedSubPanelIndex',c),selected,'Existing top/bottom content remains editable');
  }
});
test('post thickness clamps to the control range and keeps saved precision inside it',()=>{
  const c=context({});vm.runInContext(read('public/js/Post.js')+';this.PostClass=Post;',c);
  const post=new c.PostClass();
  for(const [value,expected] of [[-1,0],['0',0],['0.1',0.1],[2.25,2.25],[2.5,2.5],[3,2.5],['bad',1]]) {
    assert.equal(post.normalizeThickness(value),expected);
  }
});
test('built-in presets use current defaults while saved custom templates keep their post settings',()=>{
  const c=context({getTemplateVariant:()=>null,DEFAULT_TEMPLATE_DEFINITIONS:[{id:'default-old',build(){}}],
    createDefaultTemplateData:()=>'{"polePosition":"Right","panelSpacing":1}',normalizeTemplateSnapshot:value=>value});
  vm.runInContext(declaration('public/js/main.js','getTemplateSnapshot')+';this.snapshot=getTemplateSnapshot;',c);
  const old={id:'default-old',data:'{"polePosition":"Left","panelSpacing":0}'};
  assert.equal(c.snapshot(old).polePosition,'Right');assert.equal(c.snapshot(old).panelSpacing,1);
  const custom=c.snapshot({...old,id:'saved-custom'});assert.equal(custom.polePosition,'Left');assert.equal(custom.panelSpacing,0);
});
test('vertical panel offsets normalize old signs and clamp to the movement range',()=>{
  const c=context({});vm.runInContext(read('public/js/Panel.js')+';this.PanelClass=Panel;',c);
  for(const [input,expected] of [[undefined,0],[null,0],['bad',0],[Infinity,0],[-100,-6],[100,6],['2.25',2.25]])assert.equal(c.PanelClass.normalizeVerticalOffset(input),expected);
});
test('vertical snapping finds panel tops, bottoms, centers and adjoining edges',()=>{
  const c=context({window:{}});vm.runInContext(read('public/js/PanelDrag.js'),c);
  const snap=c.window.SignMakerPanelDrag.snapOffset;
  const rect={left:0,right:100,top:100,bottom:140},peer={rect:{left:120,right:220,top:150,bottom:210}};
  const options={startOffset:0,rect,peers:[peer],units:20};
  for(const [offset,expected] of [[2.45,2.5],[3.45,3.5],[3.02,3],[0.55,0.5],[5.55,5.5]]){
    const result=snap({...options,offset});assert.equal(result.offset,expected);assert.ok(result.snap);
  }
  assert.equal(snap({...options,offset:2.45,disabled:true}).offset,2.45);
  assert.equal(snap({...options,offset:2.45,peers:[{rect:{...peer.rect,left:1000,right:1100}}]}).snap,null);
  assert.equal(snap({...options,offset:2.45,peers:[]}).offset,2.45);
});
test('vertical snapping accounts for viewport scaling and rejects unreachable anchors',()=>{
  const c=context({window:{}});vm.runInContext(read('public/js/PanelDrag.js'),c);
  const snap=c.window.SignMakerPanelDrag.snapOffset;
  const rect={left:0,right:50,top:50,bottom:70};
  const peer={rect:{left:60,right:110,top:75,bottom:105}};
  assert.equal(snap({offset:2.45,startOffset:0,rect,peers:[peer],units:10}).offset,2.5);
  const result=snap({offset:100,startOffset:0,rect,peers:[{rect:{...peer.rect,top:500,bottom:520}}],units:10});
  assert.equal(result.offset,6);assert.equal(result.snap,null);
  assert.equal(snap({offset:-100,startOffset:0,rect,peers:[],units:10}).offset,-6);
});
test('vertical snapping lets an aligned panel leave its start and reach the travel limit',()=>{
  const c=context({window:{}});vm.runInContext(read('public/js/PanelDrag.js'),c);
  const snap=c.window.SignMakerPanelDrag.snapOffset;
  const rect={left:0,right:50,top:50,bottom:90};
  const aligned={rect:{...rect,left:60,right:110}};
  const options={startOffset:0,rect,units:20};
  const shortDrag=snap({...options,offset:0.35,peers:[aligned]});
  assert.equal(shortDrag.offset,0.35);
  assert.equal(shortDrag.snap,null);
  const nearLimit={rect:{...aligned.rect,top:165,bottom:205}};
  assert.equal(snap({...options,offset:6,peers:[nearLimit]}).offset,5.75);
  assert.equal(snap({...options,offset:7,peers:[nearLimit]}).offset,6);
});
test('horizontal panel reordering crosses each slot at one third of the distance',()=>{
  const c=context({window:{}});vm.runInContext(read('public/js/PanelDrag.js'),c);
  const drop=c.window.SignMakerPanelDrag.dropPosition;
  const peers=[{index:1,endIndex:3,rect:{left:100,right:200}},{index:4,endIndex:6,rect:{left:210,right:390}}];
  assert.equal(drop(peers,79,0,45),null);
  assert.equal(drop(peers,80,0,45).index,4,'Move past the first stack');
  assert.equal(drop(peers,199,0,45).index,4,'Keep the first slot until the next threshold');
  assert.equal(drop(peers,200,0,45).index,7,'Move past the second stack');
  assert.equal(drop(peers,411,7,465),null);
  assert.equal(drop(peers,410,7,465).index,4,'Move left past the nearest stack');
  assert.equal(drop(peers,250,7,465).index,1,'Move left past both stacks');
  assert.equal(drop([],140,0,45),null);
});
class Classes {
  constructor(...values){this.values=new Set(values);}
  contains(value){return this.values.has(value);}
  add(...values){values.forEach(value=>this.values.add(value));}
  remove(...values){values.forEach(value=>this.values.delete(value));}
  toggle(value,force){force=force??!this.contains(value);force?this.add(value):this.remove(value);return force;}
}
class Element {
  constructor(classes='',tag='DIV'){
    this.classList=new Classes(...classes.split(' ').filter(Boolean));this.tagName=tag;this.nodeType=1;
    this.children=[];this.parentElement=null;this.isConnected=true;this.hidden=false;this.dataset={};
    this.properties=new Map();this.writes=0;
    this.style={display:'',getPropertyValue:key=>this.properties.get(key)?.value||'',getPropertyPriority:key=>this.properties.get(key)?.priority||'',setProperty:(key,value,priority)=>{this.writes++;this.properties.set(key,{value,priority});}};
    this.scrollTop=0;this.scrollWidth=320;this.scrollHeight=900;this.offsetWidth=200;
    this.rect={left:100,right:200,top:100,bottom:130,width:100,height:30};this.events=[];
  }
  set className(value){this.classList=new Classes(...value.split(' ').filter(Boolean));}
  get className(){return [...this.classList.values].join(' ');}
  set innerHTML(value){assert.equal(value,'');this.children=[];}
  get childElementCount(){return this.children.length;}
  replaceWith(node){const parent=this.parentElement;if(parent){parent.children[parent.children.indexOf(this)]=node;node.parentElement=parent;this.parentElement=null;}}
  appendChild(node){node.parentElement?.children.splice(node.parentElement.children.indexOf(node),1);this.children.push(node);node.parentElement=this;return node;}
  append(...nodes){nodes.forEach(node=>this.appendChild(node));}
  remove(){this.parentElement?.children.splice(this.parentElement.children.indexOf(this),1);this.isConnected=false;}
  matches(selector){return selector.split(',').some(s=>s.startsWith('.')?this.classList.contains(s.slice(1)):this.tagName===s.toUpperCase());}
  closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
  contains(target){for(let node=target;node;node=node.parentElement)if(node===this)return true;return false;}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  getBoundingClientRect(){return this.rect;}
  setAttribute(key,value){this[key]=value;}
  addEventListener(...args){this.events.push(args);}
  animate(frames,options){this.animation={frames,options,cancel(){this.cancelled=true;}};return this.animation;}
}
test('panel gestures commit their preview and mark only actual horizontal reorders',()=>{
  const view=new EventTarget(),doc=new EventTarget();
  const frames=new Map(),commits=[];
  let nextFrame=0,savedOffset=0;
  Object.assign(view,{
    getComputedStyle:()=>({fontSize:'20px'}),
    requestAnimationFrame:fn=>{frames.set(++nextFrame,fn);return nextFrame;},
    cancelAnimationFrame:id=>frames.delete(id),
    setTimeout:fn=>fn(),
    removeEventListener(type,listener,capture){
      EventTarget.prototype.removeEventListener.call(this,type,listener,{capture:!!capture});
    },
  });
  Object.assign(doc,{
    defaultView:view,documentElement:new Element(),body:new Element(),
    createElement:tag=>new Element('',tag.toUpperCase()),
  });
  const group=new Element(),panel=new Element('panel'),peer=new Element('panel');
  group.append(panel,peer);
  const guideArrows=new Element('guideArrows'),exitTab=new Element('exitTab');
  panel.append(guideArrows,exitTab);
  panel.querySelector=()=>({getBoundingClientRect:()=>panel.rect});
  peer.querySelector=()=>({getBoundingClientRect:()=>peer.rect});
  exitTab.getBoundingClientRect=()=>{throw new Error('Exit tabs must not be measured for panel alignment');};
  panel.ownerDocument=doc;
  panel.removeEventListener=(type,listener)=>{
    panel.events=panel.events.filter(([event,callback])=>event!==type||callback!==listener);
  };
  panel.offsetWidth=100;
  peer.dataset.panelIndex='1';
  peer.rect={...panel.rect,left:220,right:320};
  const c=context({window:{}});vm.runInContext(read('public/js/PanelDrag.js'),c);
  c.window.SignMakerPanelDrag.bind(panel,panel,{
    index:0,getOffset:()=>savedOffset,getEndIndex:index=>index,
    onCommit:(offset,index)=>{savedOffset=offset;commits.push([offset,index]);},
  });
  const down=panel.events.find(([type])=>type==='pointerdown')[1];
  const pointer=(type,x,y,altKey=false)=>Object.assign(new Event(type,{cancelable:true}),{
    pointerId:1,button:0,clientX:x,clientY:y,altKey,
  });
  const move=(x,y)=>{
    view.dispatchEvent(pointer('pointermove',x,y));
    assert.equal(frames.size,1);
    for(const [id,fn] of frames){frames.delete(id);fn();}
  };
  const hasMarker=()=>peer.classList.contains('dropBefore')||peer.classList.contains('dropAfter');
  down({...pointer('pointerdown',198,115),target:panel});
  move(200,122);
  assert.equal(panel.style.top,'0.35rem');
  assert.equal(hasMarker(),false);
  move(345,130);
  assert.equal(panel.style.top,'0.75rem');
  assert.equal(hasMarker(),false);
  view.dispatchEvent(pointer('pointerup',345,130));
  assert.deepEqual(commits.pop(),[0.75,0]);

  down({...pointer('pointerdown',105,115),target:guideArrows});
  move(144,117);
  assert.equal(hasMarker(),false);
  move(145,117);
  assert.equal(peer.classList.contains('dropAfter'),true);
  assert.equal(panel.style.top,'0.75rem');
  view.dispatchEvent(pointer('pointerup',145,117));
  assert.equal(hasMarker(),false);
  assert.deepEqual(commits.pop(),[0.75,2]);

  peer.rect={...peer.rect,top:150,bottom:180};
  down({...pointer('pointerdown',150,115),target:exitTab});
  move(150,160);
  assert.equal(doc.body.querySelector('.panelDragSnapGuide').style.display,'block');
  assert.equal(panel.style.top,'3.25rem');
  view.dispatchEvent(pointer('pointermove',150,115));
  view.dispatchEvent(pointer('pointerup',150,115));
  assert.deepEqual(commits.pop(),[3.25,0],'Release keeps the visible snap even with a newer unpainted sample');
  assert.equal(doc.body.querySelector('.panelDragSnapGuide'),null);

  down({...pointer('pointerdown',150,115),target:panel});
  move(150,160);
  assert.equal(panel.style.top,'5.75rem');
  view.dispatchEvent(pointer('pointerup',150,160,true));
  assert.deepEqual(commits.pop(),[5.5,0],'Alt at release uses the unsnapped position');

  down({...pointer('pointerdown',150,115),target:panel});
  view.dispatchEvent(pointer('pointermove',150,106));
  view.dispatchEvent(pointer('pointerup',150,115));
  assert.deepEqual(commits.pop(),[5.05,0],'Without a guide, release uses the last move');
});
function dropdownFixture(file, count=0){
  const body=new Element(),html=new Element(),triggers=[],wrappers=[],carets=[],observed=[];
  let scans=0;
  for(let n=0;n<count;n++){
    const wrapper=new Element('symbolPicker'),trigger=new Element('nativeSelectTrigger'),caret=new Element('symbolPickerCaret','SVG');
    wrapper.appendChild(trigger);trigger.appendChild(caret);body.appendChild(wrapper);
    trigger.querySelectorAll=selector=>selector.includes('Caret')?[caret]:[];
    wrappers.push(wrapper);triggers.push(trigger);carets.push(caret);
  }
  const document={body,documentElement:html,addEventListener(){},querySelectorAll(selector){scans++;if(selector==='.colorPicker,.smColorPicker'||selector==='.fontPicker')return[];if(selector.includes('nativeSelectTrigger'))return triggers;return[];}};
  const window={innerWidth:900,innerHeight:600,localStorage:{getItem(){return null;},setItem(){}}};
  const c=context({window,document,getComputedStyle:()=>({fontSize:'20px',getPropertyValue(){return '0.5';}}),MutationObserver:class{constructor(cb){this.cb=cb;}observe(target,options){observed.push({observer:this,target,options});}disconnect(){this.disconnected=true;}}});
  vm.runInContext(read(file),c);
  return{api:window.SignMakerDropdowns,body,html,observed,triggers,wrappers,carets,get scans(){return scans;},get writes(){return [...wrappers,...triggers,...carets].reduce((sum,n)=>sum+n.writes,0);}};
}

test('compaction preserves ASI, regular expressions, template literals and directives',()=>{
  for(const source of ['"use strict";\nfunction f(){return\n /a+/.test("a")}','let a=1\n++a; const value=` space ${ a /* comment */+2 } end`;', 'let a = 2 / 2; let b=/[/*]/g; // comment\n[a,b].map(x=>x);','function f(){return /* newline\n */ {ok:true}}']){
    assert.equal(normalize(parse(compactJS(source))),normalize(parse(source)));
  }
});
test('minification preserves global model names and representative behavior',()=>{
  const source='class SampleElement { constructor(x=4){this.x=x;} value(){return this.x*2;} } const api={name:SampleElement.name,value:new SampleElement().value(),optional:x=>x?.v??3};';
  for(const code of [source,minifyJS(source)]){
    const c=context({});vm.runInContext(code+';this.result=[api.name,api.value,api.optional(null),api.optional({v:7})];',c);
    assert.equal(JSON.stringify(c.result),'["SampleElement",8,3,7]');
  }
});
test('editor resources load once on demand, preserving script execution order',async()=>{
  const added=[];
  const c=context({window:{localStorage:{getItem(){return null;}}},document:{
    currentScript:{dataset:{editorScripts:'["js/a.js","js/b.js"]',editorCss:'css/editor.css'}},
    createElement:tag=>({tag}),head:{appendChild:element=>added.push(element)}
  }});
  vm.runInContext(read('public/js/Startup.js'),c);
  assert.equal(added.length,0,'Fresh visits do not start the editor early');
  const first=c.window.SignMakerBoot.loadEditor(),second=c.window.SignMakerBoot.loadEditor();
  assert.equal(first,second);assert.equal(added.length,3);
  assert.equal(added[0].href,'css/editor.css');
  assert.deepEqual(added.slice(1).map(element=>[element.src,element.async]),[['js/a.js',false],['js/b.js',false]]);
  added.forEach(element=>element.onload());await first;
});
test('returning visits fetch their editor alongside the rendering scripts',async()=>{
  const added=[];
  const c=context({window:{localStorage:{getItem:key=>key==='signMaker.autosave.v1'?'saved':null}},document:{
    currentScript:{dataset:{editorScripts:'["js/editor.js"]'}},createElement:()=>({}),head:{appendChild:element=>added.push(element)}
  }});
  vm.runInContext(read('public/js/Startup.js'),c);assert.equal(added.length,1);
  added[0].onload();await c.window.SignMakerBoot.loadEditor();
});
test('the first-run support can load before the rest of the editor and is fetched once', async () => {
  const added = [];
  const startup = context({ window: { localStorage: { getItem: () => null } }, document: {
    currentScript: { dataset: { editorScripts: '["js/FDOTSupports.123.js","js/editor.js"]' } },
    createElement: () => ({}), head: { appendChild: element => added.push(element) }
  } });
  vm.runInContext(read('public/js/Startup.js'), startup);
  const engine = startup.window.SignMakerBoot.loadPostSupports();
  assert.deepEqual(added.map(element => element.src), ['js/FDOTSupports.123.js']);
  added[0].onload();
  await engine;
  const editor = startup.window.SignMakerBoot.loadEditor();
  assert.deepEqual(added.map(element => element.src), ['js/FDOTSupports.123.js', 'js/editor.js']);
  added[1].onload();
  await editor;
});
test('critical CSS and deferred editor assets are complete and independently cached',()=>{
  const manifest=JSON.parse(read('build-manifest.json')),html=read('public/index.html');
  // The icon font now travels inside CSS for Safari file:// support; allow
  // its compressed bytes plus base64 overhead while retaining the CSS budget.
  assert.ok(manifest.criticalCSS.gzipBytes<40000+manifest.uiIconFont.bytes*1.1);
  assert.ok(manifest.startupJS.gzipBytes<170000);
  for(const source of manifest.deferredEditor){
    assert.ok(fs.existsSync(path.join(root,'public',source)));
    assert.ok(!html.includes('src="'+source+'"'),'Editor must be loaded by the startup coordinator');
  }
  const {criticalCSS}=require('./critical-css.cjs');
  assert.match(criticalCSS(['css/sign-foundation.css','css/form.css'],readFile=>read('public/'+readFile)),/\.bE-textElement/);
  assert.ok(read('public/'+manifest.deferredStyles).includes('.shieldPicker'));
});
test('SEO output allows crawling and uses the same production URL in the canonical tag and sitemap', () => {
  const html = read('public/index.html');
  const production = 'https://hwysignmaker.com/';
  assert.match(html, /<meta name="robots" content="index, follow, max-image-preview:large">/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.ok(html.includes(`<link rel="canonical" href="${production}">`));
  const bannerPath = 'img/other-symbols/Banner.png';
  const bannerUrl = new URL(bannerPath, production).href;
  assert.ok(read('README.md').includes(`![SignMaker Preview Thumbnail](public/${bannerPath})`));
  assert.ok(html.includes(`<meta property="og:image" content="${bannerUrl}">`));
  const pageMetadata = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(pageMetadata.url, production);
  assert.equal(pageMetadata.primaryImageOfPage, bannerUrl);
  const banner = fs.readFileSync(path.join(root, 'public', bannerPath));
  assert.equal(banner.subarray(12, 16).toString(), 'IHDR');
  assert.ok(html.includes(`<meta property="og:image:width" content="${banner.readUInt32BE(16)}">`));
  assert.ok(html.includes(`<meta property="og:image:height" content="${banner.readUInt32BE(20)}">`));
  assert.deepEqual(read('public/robots.txt').trim().split(/\r?\n/).filter(Boolean), [
    'User-agent: *',
    'Allow: /',
    `Sitemap: ${production}sitemap.xml`,
  ]);
  assert.deepEqual([...read('public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]), [
    production, `${production}help`, `${production}about`, `${production}guide-images`,
  ]);
  assert.match(html, /<h1>SignMaker<\/h1>/);
  assert.ok(read('public/help.html').includes(`<link rel="canonical" href="${production}help">`));
  assert.ok(read('public/about.html').includes(`<link rel="canonical" href="${production}about">`));
  assert.match(html, /<a class="settingsAboutLink" href="about\.html">About SignMaker<\/a>/);
  assert.match(read('public/help.html'), /<a href="about\.html">About<\/a>/);
  assert.doesNotMatch(read('public/_headers'), /x-robots-tag/i);
  assert.ok(!read('wrangler.dev.jsonc').includes('"previews"'));
});
test('guide illustrations have public URLs on a single search landing page', () => {
  const { parse: parseDOM } = require('./fixtures/mobile-dom.cjs');
  const production = 'https://hwysignmaker.com/';
  const guide = read('public/help.html');
  const gallery = read('public/guide-images.html');
  const sitemap = read('public/sitemap.xml');
  const guideImages = new Set(parseDOM(guide).querySelectorAll('img').map(image => image.getAttribute('src')));
  const galleryImages = parseDOM(gallery).querySelectorAll('figure img');
  const galleryEntry = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)]
    .find(entry => entry[1].includes(`<loc>${production}guide-images</loc>`))[1];

  assert.ok(gallery.includes(`<link rel="canonical" href="${production}guide-images">`));
  assert.match(guide, /<a href="guide-images\.html">/);
  assert.ok(sitemap.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
  assert.deepEqual(new Set(galleryImages.map(image => image.getAttribute('src'))), guideImages);
  for (const image of galleryImages) {
    const src = image.getAttribute('src');
    assert.ok(src && image.getAttribute('alt')?.trim());
    assert.ok(fs.statSync(path.join(root, 'public', src)).isFile(), src);
    assert.ok(galleryEntry.includes(`<image:loc>${new URL(src, production).href}</image:loc>`), src);
  }
});
test('production HTML references existing, content-addressed assets',()=>{
  const html=read('public/index.html'),manifest=JSON.parse(read('build-manifest.json'));
  for(const match of html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?[^"]*)?"/g)){
    assert.ok(fs.existsSync(path.join(root,'public',match[1])),match[1]);
    assert.match(match[1],/\.[a-f0-9]{16}\.(js|css)$/);
  }
  assert.equal(manifest.localStylesheetCount,1);
  assert.ok(!html.includes('src="js/HtmlToImage'));
  for(const asset of manifest.assets.filter(asset=>asset.source)){
    let source=asset.source==='js/DiagrammaticRoadEngine.js'?require('./build-diagrammatics.cjs')(root):read('public/'+asset.source);
    if(asset.source==='js/main.js')source=source.replace('js/HtmlToImage.js',manifest.assets.find(a=>a.source==='js/HtmlToImage.js').output);
    if(asset.source==='js/main.js')source=source.replace('js/ExportAssets.js',manifest.assets.find(a=>a.source==='js/ExportAssets.js').output);
    if(asset.source==='js/main.js')source=source.replace('js/VectorExport.js',manifest.assets.find(a=>a.source==='js/VectorExport.js').output);
    if(asset.source==='js/main.js')source=source.replace('js/vendor/webp/encoder.js',manifest.assets.find(a=>a.source==='js/vendor/webp/encoder.js').output);
    if(asset.source==='js/VectorExport.js')source=source.replace('js/VectorFontIndex.js',manifest.assets.find(a=>a.source==='js/VectorFontIndex.js').output);
    if(asset.source==='js/main.js')source=source.replace('js/PresetTemplates.js',manifest.assets.find(a=>a.source==='js/PresetTemplates.js').output);
    if(asset.source==='js/Control.js')source=source.replace('IconFallbacks.js?v=773d7c4b80c1',path.basename(manifest.assets.find(a=>a.source==='js/IconFallbacks.js').output));
    if(asset.source==='js/Shield.js')source=source.replace('"ShieldFallbacks.js"',JSON.stringify(path.basename(manifest.assets.find(a=>a.source==='js/ShieldFallbacks.js').output)));
    if(asset.source==='js/ExportAssets.js'){
      const output=read('public/'+asset.output);
      assert.ok(!output.includes('EXPORT_ASSET_INDEX')&&!output.includes('EXPORT_FONT_FACES'));
      const hash=require('node:crypto').createHash('sha256').update(output).digest('hex').slice(0,16);
      assert.ok(asset.output.includes(hash),'Export asset index must be content-addressed');
    }else assert.equal(read('public/'+asset.output), minifyJS(source), asset.source+' is stale; run npm run build');
    assert.ok(read('public/_headers').includes('/'+asset.output+'\n  Cache-Control: public, max-age=31536000, immutable'));
  }
});

test('CSS compaction preserves declarations, cascade order and custom-property tokens',()=>{
  const tree=require('./vendor/css-tree.cjs');
  const normalizeCSS=source=>JSON.stringify(tree.toPlainObject(tree.parse(source)));
  for(const source of ['/* comment */ :root { --gap: calc(100% - 2px); --label: "a b"; } .a .b { width: var(--gap); }',
    '@layer appearance { .a { color: red !important; color: rgb(1, 2, 3) !important; } } @media (width < 500px) { .b {display:flex} }',
    '@font-face { font-family: "Font Name"; src: url("../fonts/Font Name.woff2"); } .a::before { content: "A\\00003c B" }',
    '.a /deep/ .b { color: red } @keyframes turn { from {transform:rotate(0deg)} to {transform:rotate(180deg)} }']){
    assert.equal(normalizeCSS(compactCSS(source)),normalizeCSS(source));
  }
  const asset=JSON.parse(read('build-manifest.json')).assets.find(asset=>asset.sources);
  const source=asset.sources.map(file=>read('public/'+file)).join('\n');
  const coverage=JSON.parse(read('scripts/ui-icon-coverage.json'));
  // Font payload equality is checked below; normalize its intentional URL
  // substitution here to keep checking every other declaration and its order.
  const output=read('public/'+asset.output).replace(/data:font\/woff2;base64,[A-Za-z0-9+/=]+/g,'../fonts/ui/'+coverage.file);
  assert.equal(normalizeCSS(output),normalizeCSS(source));
  assert.ok(asset.optimized.bytes<asset.original.bytes*0.9);
});

test('font hints run inline without another blocking request and cover only used fonts',async()=>{
  const html=read('public/index.html');
  assert.ok(!html.includes('src="js/FontLoader'));
  const inline=html.match(/<script data-font-loader>([\s\S]*?)<\/script>/)[1];
  assert.equal(normalize(parse(inline)),normalize(parse(read('public/js/FontLoader.js'))));
  const preloads=[],loads=[];
  const c=context({window:{},localStorage:{getItem(){return null;}},document:{baseURI:'https://signmaker.test/',createElement:()=>({}),head:{appendChild:node=>preloads.push(node.href)},fonts:{load:name=>{loads.push(name);return Promise.resolve([]);}}}});
  vm.runInContext(read('public/js/FontLoader.js'),c);
  assert.equal(preloads.length,1);assert.match(preloads[0],/SeriesEM\.woff2$/);
  await c.window.SignMakerFonts.preparePost({panels:[{sign:{fontFamily:'Series D',guideArrow:'None',exitTextFont:'Series E'},exitTabs:[{variant:'Default',number:'',fontFamily:'Series EEM'}]}],exitTabProfiles:{unused:{fontFamily:'Series C',bannerFontFamily:'Series F'}}});
  assert.equal(loads.length,1);assert.match(loads[0],/"Series D"/);
  await c.window.SignMakerFonts.preparePost({panels:[{sign:{guideArrow:'Exit Only',exitTextFont:'Series E'},exitTabs:[{variant:'Default',number:'42',fontFamily:'Series EEM'}]}]});
  assert.equal(loads.length,3);assert.match(loads[1],/"Series E"/);assert.match(loads[2],/"Series EEM"/);
});

test('image preparation ignores unused exit profiles and handles real nested icons',async()=>{
  const sources=[];
  const c=context({IconElement:{prototype:{icons:{AIRPORT:{src:'airport.svg'},ACTIVE:{src:'active.svg'}}}},prepareTightImageSource:source=>{sources.push(source);return Promise.resolve();}});
  vm.runInContext(declaration('public/js/Control.js','prepareIconImagesForPost')+'this.prepare=prepareIconImagesForPost;',c);
  await c.prepare({panels:[{sign:{exitTabs:[{variant:'Default',icon:'AIRPORT'}]}}],exitTabProfiles:{unused:{variant:'Icon',icon:'AIRPORT'}}});
  assert.deepEqual(sources,[]);
  const icon={icon:'ACTIVE'},post={panels:[{sign:{rows:[{elements:[icon,{blockElements:{rows:[{elements:[icon]}]}}]}],exitTabs:[{variant:'Icon',icon:'AIRPORT'}]}}]};
  post.circular=post;await c.prepare(post);assert.deepEqual(sources,['active.svg','airport.svg']);
});

test('asset value inputs keep their value without creating invalid option children',()=>{
  const c=context({document:{createElement:tag=>new Element('',tag.toUpperCase()),createTextNode:text=>({textContent:text})}});
  vm.runInContext(read('public/js/lib.js')+'this.options=lib;',c);
  const hidden=new Element('','INPUT');hidden.value='AIRPORT';
  for(let n=0;n<321;n++)c.options.appendOption(hidden,String(n));
  assert.equal(hidden.childElementCount,0);assert.equal(hidden.value,'AIRPORT');
  const select=new Element('','SELECT');c.options.appendOption(select,'Blue',{selected:true,text:'Blue sign'});
  assert.equal(select.childElementCount,1);assert.equal(select.children[0].value,'Blue');assert.equal(select.children[0].selected,true);
});

test('shield backup artwork loads only on demand, deduplicates requests and retains exact SVG bytes',async()=>{
  const crypto=require('node:crypto'),scripts=[];
  const document={baseURI:'https://signmaker.test/',currentScript:{src:'https://signmaker.test/js/Shield.js'},createElement:()=>({remove(){}}),head:{appendChild:node=>scripts.push(node)}};
  const c=context({window:{},document});vm.runInContext(read('public/js/lib.js'),c);vm.runInContext(read('public/js/Shield.js'),c);
  assert.equal(scripts.length,0);assert.equal(Object.keys(c.window.SIGNMAKER_ASSET_FALLBACKS).length,0);
  const first=c.window.loadSignMakerAssetFallbacks(),second=c.window.loadSignMakerAssetFallbacks();assert.equal(first,second);assert.equal(scripts.length,1);
  vm.runInContext(read('public/js/ShieldFallbacks.js'),c);scripts[0].onload();await first;
  for(const record of JSON.parse(read('scripts/shield-artwork.json'))){
    const bytes=fs.readFileSync(path.join(root,'public',record.path));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),record.sha256);
    const fallback=c.window.getSignMakerAssetFallback('https://signmaker.test/'+encodeURI(record.path));
    assert.ok(Buffer.from(fallback.split(',')[1],'base64').equals(bytes));
  }
  const assetPath=JSON.parse(read('scripts/shield-artwork.json'))[0].path;
  const image={src:assetPath,dataset:{},getAttribute(){return this.src;}};
  c.window.applySignMakerAssetFallback(image,assetPath);const pending=image.onerror();image.src='new-choice.svg';await pending;
  assert.equal(image.src,'new-choice.svg','An older failed request must not replace a newer selection');
});

test('startup yielding allows a browser turn with a scheduler and timer fallback',async()=>{
  let scheduled=0;const c=context({window:{scheduler:{yield(){scheduled++;return Promise.resolve();}}},document:{}});
  vm.runInContext(read('public/js/EditorRuntime.js'),c);await c.window.SignMakerEditorRuntime.yieldToMain();assert.equal(scheduled,1);
  delete c.window.scheduler;let completed=false;
  const pending=c.window.SignMakerEditorRuntime.yieldToMain().then(()=>completed=true);
  await Promise.resolve();assert.equal(completed,false);await pending;assert.equal(completed,true);
});

test('hashed UI fonts have a separate cache rule within Cloudflare header limits',()=>{
  const headers=read('public/_headers'),patterns=headers.split('\n').filter(line=>line.startsWith('/'));
  assert.ok(patterns.length<=100);assert.ok(!patterns.includes('/fonts/*'));
  assert.ok(headers.includes('/fonts/:font\n  Cache-Control: public, max-age=86400'));
  assert.ok(headers.includes('/fonts/ui/*\n  Cache-Control: public, max-age=31536000, immutable'));
});
test('picker appearance adds no startup scans, inline writes or closed-menu observers',()=>{
  const before=dropdownFixture('scripts/fixtures/dropdown-before.js',100),after=dropdownFixture('public/js/DropdownTheme.js',100);
  before.api.init();after.api.init();
  for(let n=0;n<20;n++){before.api.refresh();after.api.refresh();}
  assert.ok(before.writes>1000);assert.ok(before.scans>100);
  assert.equal(after.writes,0);assert.equal(after.scans,0);assert.equal(after.observed.length,0);
  console.log(JSON.stringify({benchmark:'100 pickers, initialization plus 20 refreshes',before:{documentQueries:before.scans,inlineWrites:before.writes},after:{documentQueries:after.scans,inlineWrites:after.writes}}));
});
test('menus are scaled before animation, fit the viewport, scroll and release observers',()=>{
  const f=dropdownFixture('public/js/DropdownTheme.js'),owner=new Element('symbolPicker open'),trigger=new Element(),menu=new Element('symbolPickerMenu');
  f.body.appendChild(owner);owner.appendChild(trigger);
  const result=f.api.positionMenu(menu,trigger,{minWidth:9,maxWidth:24});
  assert.equal(result.scale,0.5);assert.equal(menu.style.getPropertyValue('transform'),'scale(0.5)');
  assert.ok(result.top>=0&&result.top+result.height<=600);assert.ok(result.width<=884);
  assert.equal(menu.style.getPropertyValue('overflow-y'),'auto');assert.ok(menu.animation);
  assert.equal(menu.inert,false);assert.equal(menu['aria-hidden'],'false');
  f.api.setAnimationsEnabled(false);assert.ok(menu.animation.cancelled);
  owner.classList.remove('open');f.observed.find(record=>record.target===owner).observer.cb();
  assert.equal(menu.inert,true);assert.equal(menu.style.getPropertyValue('visibility'),'hidden');
  assert.ok(f.observed.every(record=>record.observer.disconnected));
  owner.classList.add('open');f.api.positionMenu(menu,trigger);assert.equal(menu.inert,false);
  f.api.closeMenu(menu);assert.equal(menu.inert,true);
});

test('mobile dropdowns stay between the sticky sheet header and bottom toolbar',()=>{
  const f=dropdownFixture('public/js/DropdownTheme.js'),owner=new Element('symbolPicker open'),trigger=new Element(),menu=new Element('symbolPickerMenu');
  const sheet=new Element(),header=new Element(),toolbar=new Element();
  sheet.rect={left:0,right:393,top:240,bottom:782,width:393,height:542};header.rect={...sheet.rect,bottom:288,height:48};toolbar.rect={top:782,bottom:852};
  sheet.querySelector=()=>header;f.html.hasAttribute=name=>name==='data-mobile-ui';
  f.body.appendChild(sheet);sheet.appendChild(owner);owner.appendChild(trigger);
  const closest=trigger.closest.bind(trigger);trigger.closest=query=>query==='#mobileEditor'?sheet:closest(query);
  trigger.rect={left:20,right:340,top:600,bottom:644,width:320,height:44};trigger.offsetWidth=320;
  f.html.getBoundingClientRect=()=>({});
  // The fixture's document uses these concrete viewport and sheet measurements.
  const documentGet=()=>toolbar;
  const originalFile=read('public/js/DropdownTheme.js');
  const c=context({document:{body:f.body,documentElement:f.html,addEventListener(){},getElementById:documentGet},window:{innerWidth:393,innerHeight:852,localStorage:{getItem(){return null;}}},getComputedStyle:()=>({fontSize:'20px',getPropertyValue(){return '1';}}),MutationObserver:class{observe(){}disconnect(){}}});
  vm.runInContext(originalFile,c);const api=c.window.SignMakerDropdowns;
  const result=api.positionMenu(menu,trigger,{minWidth:9,maxWidth:24});
  assert.ok(result.top>=288&&result.top+result.height<=782);assert.ok(result.left>=8&&result.left+result.width<=385);assert.equal(menu.inert,false);
  trigger.rect={...trigger.rect,top:262,bottom:306};api.positionMenu(menu,trigger);
  assert.equal(menu.inert,true,'A partly obscured trigger cannot paint an open menu over the header');
});
test('closed editors defer construction and build once when their pane opens',()=>{
  const modal=new Element('sMModal appSettingsConfig'),pane=new Element('tabHidden'),field=new Element('', 'SELECT');
  modal.appendChild(pane);pane.appendChild(field);
  const bar={dataset:{currentMenu:''}},document={getElementById:()=>bar};
  const c=context({window:{},document});vm.runInContext(read('public/js/EditorRuntime.js'),c);
  const api=c.window.SignMakerEditorRuntime;let built=0;
  assert.equal(api.defer(field,'font',()=>built++),true);
  api.defer(field,'native',()=>{throw Error('A generic picker replaced a font picker');});
  bar.dataset.currentMenu='appSettingsConfig';api.ensure();assert.equal(built,0);
  pane.classList.remove('tabHidden');api.ensure();api.ensure();assert.equal(built,1);
  assert.equal(api.pendingCount(),0);
  field.classList.add('assetHiddenSetting');api.defer(field,'font',()=>built++);api.ensure();assert.equal(built,1);field.classList.remove('assetHiddenSetting');api.ensure();assert.equal(built,2);
  const dialog=new Element('','DIALOG'),source=new Element();dialog.appendChild(source);dialog.open=false;
  api.defer(source,'native',()=>built++);api.ensure();assert.equal(built,2);dialog.open=true;api.ensure();assert.equal(built,3);
  const removed=new Element();removed.isConnected=false;api.defer(removed,'native',()=>built++);api.ensure();assert.equal(api.pendingCount(),0);
});
test('shield catalog builds on opening, renders expanded branches and preserves selection',()=>{
  const body=new Element(),mount=new Element('','SELECT');body.appendChild(mount);
  const tree=[{id:'us',label:'United States',children:[{id:'branch',label:'Region',children:[{id:'a',value:'A',label:'First'},{id:'b',value:'B',label:'Second'}]},{id:'collapsed',label:'Closed region',children:[{id:'c',value:'C',label:'Third'}]}]}];
  let icons=0,changes=[];
  const document={createElement:tag=>new Element('',tag.toUpperCase()),body,querySelectorAll:()=>[],getElementById:()=>null,addEventListener(){}};
  const window={addEventListener(){},SignMakerDropdowns:{prepareMenu(){},positionMenu(){},refresh(){}}};
  const c=context({document,window,requestAnimationFrame(){},SHIELD_PICKER_TREE:tree,SHIELD_PICKER_CUSTOM_MAKER_VALUE:'custom',SHIELD_DROPDOWN_PLACEHOLDER_ICON:'placeholder',activeShieldPickerApis:new Set(),buildShieldPickerIconSrc:()=>'',setShieldPickerButtonIcon:()=>icons++,getStoredItem:()=>null,setStoredItem(){},STORAGE_KEYS:{shieldPickerScrollTop:'scroll'}});
  const names=['findFirstSelectableShieldEntry','findShieldPickerEntryByValue','buildShieldPickerTriggerLabel','updateShieldPickerTreeState','createShieldPickerRow','renderShieldPickerTree','createShieldPicker'];
  vm.runInContext(names.map(name=>declaration('public/js/form.js',name)).join('\n')+'this.create=createShieldPicker;',c);
  const picker=c.create({mount,value:'A',rootNodes:tree,onChange:value=>changes.push(value)});
  const root=picker.element,trigger=root.children[0],popover=root.children[1],catalog=popover.children[0];
  assert.equal(catalog.children.length,0,'closed catalogs must be empty');
  picker.setValue('A');assert.equal(icons,1,'unchanged values must not recreate previews');
  const click=node=>node.events.find(([type])=>type==='click')[1]({preventDefault(){},stopPropagation(){}});
  click(trigger);assert.equal(catalog.querySelectorAll('.shieldPickerItem').length,5);
  assert.equal(catalog.querySelectorAll('.shieldPickerItem').some(node=>node.dataset.nodeValue==='C'),false);
  click(catalog.querySelectorAll('.shieldPickerItem').find(node=>node.dataset.nodeId==='collapsed'));
  assert.equal(picker.getValue(),'C');assert.equal(changes.at(-1),'C');
  assert.equal(catalog.querySelectorAll('.shieldPickerItem').some(node=>node.dataset.nodeValue==='C'&&node.classList.contains('selected')),true);
  click(catalog.querySelectorAll('.shieldPickerItem').find(node=>node.dataset.nodeId==='collapsed'));
  assert.equal(catalog.querySelectorAll('.shieldPickerItem').some(node=>node.dataset.nodeValue==='C'),false);
  click(trigger);picker.setValue('B');assert.equal(picker.getValue(),'B');
  click(trigger);assert.equal(catalog.querySelectorAll('.shieldPickerItem').some(node=>node.dataset.nodeValue==='B'&&node.classList.contains('selected')),true);
});
test('the right toolbar clears site navigation and scrolls at the selected scale when needed', () => {
  const root = { clientHeight: 810 };
  let zoom = 1;
  const navigationBounds = { bottom: 44 };
  const properties = new Map();
  const toolbar = {
    scrollHeight: 740,
    dataset: { position: 'right' },
    classList: { contains: () => false },
    style: {
      getPropertyValue: name => properties.get(name) || '',
      setProperty: (name, value) => properties.set(name, value),
    },
  };
  const c = context({
    document: {
      documentElement: root,
      querySelector: () => ({ getBoundingClientRect: () => navigationBounds }),
      getElementById: () => toolbar,
    },
    getComputedStyle: () => ({ fontSize: '20px', getPropertyValue: () => String(zoom) }),
  });
  vm.runInContext(declaration('public/js/main.js', 'fitToolbarBelowSiteNavigation') +
    ';this.fit = fitToolbarBelowSiteNavigation;', c);

  c.fit();
  assert.equal(properties.get('--sm-toolbar-top'), '424px');
  assert.equal(toolbar.style.getPropertyValue('--sm-right-toolbar-max-height'), '');
  assert.equal(toolbar.style.getPropertyValue('--sm-right-toolbar-overflow'), '');

  zoom = 1.5;
  root.clientHeight = 520;
  c.fit();
  assert.equal(properties.get('--sm-toolbar-top'), '282px');
  assert.equal(properties.get('--sm-right-toolbar-max-height'), '304px');
  assert.equal(properties.get('--sm-right-toolbar-overflow'), 'hidden auto');

  zoom = 1;
  root.clientHeight = 1500;
  c.fit();
  assert.equal(properties.get('--sm-right-toolbar-max-height'), '');
  assert.equal(properties.get('--sm-right-toolbar-overflow'), '');
  assert.equal(properties.get('--sm-toolbar-top'), '');

  toolbar.dataset.position = 'top';
  c.fit();
  assert.equal(properties.get('--sm-toolbar-top'), '');

  toolbar.dataset.position = 'bottom';
  c.fit();
  assert.equal(properties.get('--sm-toolbar-top'), '');
});
test('desktop Subpanels shrinks around short editors and scrolls when the viewport is full', () => {
  const css = read('public/css/form.css');
  const shell = css.match(/html:not\(\[data-mobile-ui\]\) \.sMModal\.subPanelConfig \{([^}]+)\}/)[1];
  const body = css.match(/html:not\(\[data-mobile-ui\]\) \.sMModal\.subPanelConfig > \.sMModalContent \{([^}]+)\}/)[1];
  assert.match(shell, /flex-direction: column/);
  assert.match(css, /--sm-editor-viewport-height: calc\(100dvh - var\(--sm-site-nav-height\)\)/);
  assert.match(shell, /max-height: calc\(\(var\(--sm-editor-viewport-height\)/);
  assert.match(body, /height: auto/);
  assert.match(body, /min-height: 0/);
  assert.match(body, /max-height: none/);
  assert.match(body, /overflow-y: auto/);
});
test('layout scheduling coalesces events and unchanged transforms cause no writes',()=>{
  const jobs=[],observed=[];let writes=0,transform='';
  const rect = {left:350, top:160, right:650, bottom:560};
  let customCamera = false;
  const canvasRect = {left:0, top:40, right:1000, bottom:800};
  const visual = {scale:1, width:1000, height:800, offsetLeft:0, offsetTop:0, addEventListener(){}};
  const post = {
    parentElement: {
      getBoundingClientRect: () => canvasRect,
      hasAttribute: name => name === 'data-diagrammatic-camera' && customCamera,
    },
    getBoundingClientRect: () => rect,
    addEventListener() {},
    style: {get transform(){return transform},set transform(value){writes++;transform=value;}},
  };
  const c = context({
    window: {visualViewport:visual, requestAnimationFrame: fn=>{jobs.push(fn);return jobs.length;},addEventListener(){}},
    document: {getElementById:()=>post,documentElement:{clientWidth:1000,clientHeight:800,dataset:{}},body:{},querySelector:()=>null,querySelectorAll:()=>[]},
    VmsPanel: {refreshPreviews(){}}, MutationObserver: class{observe(target,options){observed.push({target,options});}}, ResizeObserver: class{observe(){}},
    getMainVisualScale:()=>1, getVisibleSideMenuElements:()=>[], getPostPreviewBounds:()=>rect,
    getComputedStyle:()=>({transform:'none',transformOrigin:'150px 150px'}), DOMMatrixReadOnly: class {a=1;d=1;e=0;f=0;},
    clamp:(value,min,max)=>Math.max(min,Math.min(value,max)),SIDE_MENU_VIEWPORT_GAP:24, postViewportLayoutFrame:null,postViewportLayoutObserver:null,
  });
  vm.runInContext(['fitPostPreview','updatePostViewportLayout','fitToolbarBelowSiteNavigation','schedulePostViewportLayoutUpdate','bindPostViewportLayoutWatcher'].map(name=>declaration('public/js/main.js',name)).join('\n')+'\nthis.check={updatePostViewportLayout,schedulePostViewportLayoutUpdate,bindPostViewportLayoutWatcher};',c);
  for(let n=0;n<100;n++)c.check.schedulePostViewportLayoutUpdate();assert.equal(jobs.length,1);jobs.shift()();
  c.check.updatePostViewportLayout();assert.equal(writes,1);
  Object.assign(visual, {scale:3, width:1000/3, height:800/3, offsetLeft:100, offsetTop:200});
  c.check.schedulePostViewportLayoutUpdate();jobs.shift()();
  assert.equal(writes,1,'pinching and panning leave the fitted post transform alone');
  Object.assign(visual, {scale:1, width:1000, height:800, offsetLeft:0, offsetTop:0});
  customCamera = true;
  canvasRect.left = 500;
  c.check.schedulePostViewportLayoutUpdate();jobs.shift()();
  assert.equal(writes,1,'ordinary fitting leaves the active diagrammatic camera alone');
  customCamera = false;
  c.check.schedulePostViewportLayoutUpdate();jobs.shift()();
  assert.equal(writes,2,'ordinary fitting resumes when the camera is reset');
  c.check.bindPostViewportLayoutWatcher();assert.ok(observed.length);assert.ok(observed.every(record=>!record.options.subtree));
});
test('selection flash follows post movement and stops tracking after replacement or expiry', () => {
  const frames = new Map();
  const overlays = new Set();
  let nextFrame = 0;
  let frameTime = 0;
  let rect = { left: 180, top: 90, width: 120, height: 60 };
  const post = { disableFlash: false };
  let target = { isConnected: true, getBoundingClientRect: () => rect };
  const c = context({
    post,
    performance: { now: () => frameTime },
    document: {
      createElement: () => ({ style: {}, remove() { overlays.delete(this); } }),
      body: { appendChild: overlay => overlays.add(overlay) },
    },
    window: { getComputedStyle: () => ({ borderRadius: '4px' }) },
    requestAnimationFrame: callback => {
      frames.set(++nextFrame, callback);
      return nextFrame;
    },
    cancelAnimationFrame: id => frames.delete(id),
  });
  vm.runInContext(
    'let stopSelectionFlash;' + declaration('public/js/main.js', 'flashElementAfterPostTransform') +
      'this.flash = flashElementAfterPostTransform;',
    c
  );
  const paint = time => {
    frameTime = time;
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(time);
    }
  };

  c.flash(() => target);
  paint(0);
  const [overlay] = overlays;
  assert.equal(overlay.style.left, '180px');
  rect = { left: 116, top: 102, width: 90, height: 45 };
  paint(140);
  assert.equal(overlay.style.left, '116px');
  assert.equal(overlay.style.top, '102px');
  assert.equal(overlay.style.width, '90px');
  assert.equal(overlay.style.height, '45px');

  target.isConnected = false;
  target = { isConnected: true, getBoundingClientRect: () => ({ ...rect, left: 100 }) };
  paint(280);
  assert.equal(overlay.style.left, '100px');

  c.flash(() => target);
  assert.equal(overlays.size, 0);
  assert.equal(frames.size, 1);
  paint(300);
  assert.equal(overlays.size, 1);
  paint(800);
  assert.equal(overlays.size, 0);
  assert.equal(frames.size, 0);

  post.disableFlash = true;
  c.flash(() => target);
  assert.equal(frames.size, 0);
});
test('type picker text measurements are cached and invalidate when fonts change',()=>{
  let probes=0,measurements=0,fontSize='16px';
  const body=new Element(),wrapper=new Element(),trigger=new Element(),label=new Element();
  const document={body,fonts:{status:'loaded'},createElement(){probes++;const node=new Element();node.getBoundingClientRect=()=>{measurements++;return{width:node.textContent.length*parseFloat(node.style.fontSize)/2};};return node;}};
  const window={getComputedStyle:element=>element===label?{fontFamily:'Inter',fontSize,fontWeight:'400',fontStyle:'normal',letterSpacing:'normal',lineHeight:'normal'}:{paddingLeft:'4',paddingRight:'4',borderLeftWidth:'1',borderRightWidth:'1',columnGap:'3'}};
  const c=context({document,window,getSubpanelBlockTypeEntries:()=>[{label:'Text'},{label:'Action Message'},{label:'Shield'}]});
  vm.runInContext('let blockTypeLabelWidths=new Map();'+declaration('public/js/form.js','syncSubpanelStandaloneBlockTypePickerWidth')+'this.measure=syncSubpanelStandaloneBlockTypePickerWidth;',c);
  for(let n=0;n<20;n++)c.measure(wrapper,trigger,label);
  assert.equal(probes,1);assert.equal(measurements,3);const width=wrapper.style.getPropertyValue('--block-type-trigger-width');
  fontSize='20px';c.measure(wrapper,trigger,label);assert.equal(probes,2);assert.notEqual(wrapper.style.getPropertyValue('--block-type-trigger-width'),width);
  document.fonts.status='loading';c.measure(wrapper,trigger,label);c.measure(wrapper,trigger,label);assert.equal(probes,4);
});
test('CSS backgrounds and the JavaScript palette use the same dark Purple', () => {
  const c = context();
  vm.runInContext(read('public/js/lib.js'), c);
  const palettePurple = vm.runInContext('lib.colors.Purple.toLowerCase()', c);
  assert.equal(palettePurple, '#4b0082');
  const manifest = JSON.parse(read('build-manifest.json'));
  for (const css of [read('public/css/page.css'), read('public/' + manifest.deferredStyles)]) {
    assert.equal(css.match(/--purple:\s*([^;}]+)/)[1].trim().toLowerCase(), palettePurple);
  }
});
test('palette alias cache preserves named, RGB, hex and custom color behavior',()=>{
  const c=context({lib:{colors:{Green:'rgb(0, 95, 77)',Red:'rgb(255, 0, 0)',Blue:'#00437b'}}});
  const names=['normalizeCustomColorHexInput','clampCustomColorChannel','clampCustomColorAlpha','rgbToCustomColorHex','normalizeCustomCssColorValue','getDefaultColorNameForCustomPickerValue'];
  vm.runInContext('let defaultColorLookupSource=null,defaultColorLookup=new Map();'+names.map(name=>declaration('public/js/form.js',name)).join('\n')+'this.lookup=getDefaultColorNameForCustomPickerValue;',c);
  for(const [value,expected] of [['red','Red'],['#FF0000','Red'],['rgb(255,0,0)','Red'],['rgba(255,0,0,1)','Red'],['rgba(255,0,0,0.5)',''],['#00437B','Blue'],['custom',''],['Green','Green']])assert.equal(c.lookup(value),expected);
  c.lib.colors={Orange:'#FF5904'};assert.equal(c.lookup('Red'),'');assert.equal(c.lookup('rgb(255,89,4)'),'Orange');
});
test('export dependency loads once, retries after failure, and accepts an existing library',async()=>{
  const scripts=[],window={},document={baseURI:'https://example.test/',createElement:()=>({remove(){}}),head:{appendChild:script=>scripts.push(script)}};
  const c=context({window,document});vm.runInContext('let imageExportLibraryPromise=null;'+declaration('public/js/main.js','loadImageExportLibrary')+'this.load=loadImageExportLibrary;',c);
  const a=c.load(),b=c.load();assert.equal(a,b);assert.equal(scripts.length,1);
  const rejected=assert.rejects(a,/Unable to load/);scripts[0].onerror();await rejected;
  const retried=c.load();assert.equal(scripts.length,2);window.htmlToImage={toPng(){}};scripts[1].onload();
  assert.equal(await retried,window.htmlToImage);assert.equal(await c.load(),window.htmlToImage);assert.equal(scripts.length,2);
});
test('control cloning retains nested groups, shield style and header/footer placement',()=>{
  const document={baseURI:'https://example.test/',currentScript:{src:'https://example.test/js/Control.js'},addEventListener(){},getElementById(){return null;},querySelectorAll(){return[];},documentElement:{style:{getPropertyValue(){return'';}}}};
  const window={localStorage:{getItem(){return null;}},addEventListener(){}};
  const c=context({document,window,Image:class{},requestAnimationFrame:()=>0});
  for(const file of ['lib','Shield','Sign','ExitTab','Panel','VmsPanel','Post','Arrows','Control','SubPanels'])vm.runInContext(read('public/js/'+file+'.js'),c,{filename:file+'.js'});
  const outcome=vm.runInContext(`(()=>{
    const inner=new Control({rows:[[new ShieldElement({shieldBase:'I',routeNumber:'29',numberStyle:'legacy'})]],blockProperties:[new Block()]});
    const control=new Control({rows:[[new ActionMessageElement({textContent:'HEADER'})],[new GroupedBlockElement({label:'Nested',blockElements:inner})],[new ActionMessageElement({textContent:'FOOTER'})]],blockProperties:[new Block({edgePlacement:'header'}),new Block(),new Block({edgePlacement:'footer'})]});
    const restored=Control.fromData(JSON.parse(JSON.stringify(control)));restored.duplicateRow(1);
    restored.rows[2][0].blockElements.rows[0][0].routeNumber='100';
    return JSON.stringify({placements:restored.getRowEdgePlacements(),originalNumber:restored.rows[1][0].blockElements.rows[0][0].routeNumber,cloneNumber:restored.rows[2][0].blockElements.rows[0][0].routeNumber,legacy:restored.rows[1][0].blockElements.rows[0][0].numberStyle,group:restored.rows[1][0] instanceof GroupedBlockElement});
  })()`,c);
  assert.deepEqual(JSON.parse(outcome),{placements:['header','','','footer'],originalNumber:'29',cloneNumber:'100',legacy:'legacy',group:true});
});
test('asset compression preserves PNG raster bytes and ancillary chunks',()=>{
  const {chunks,recompressPNG}=require('./optimize-assets.cjs'),zlib=require('node:zlib');
  const sample=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZXsAAAAASUVORK5CYII=','base64');
  const compressed=recompressPNG(sample),before=chunks(sample),after=chunks(compressed);
  const raster=parts=>zlib.inflateSync(Buffer.concat(parts.filter(part=>part.type==='IDAT').map(part=>part.data)));
  assert.ok(raster(before).equals(raster(after)));
  assert.deepEqual(after.filter(part=>part.type!=='IDAT').map(part=>part.raw),before.filter(part=>part.type!=='IDAT').map(part=>part.raw));
  assert.ok(compressed.length<=sample.length);assert.ok(recompressPNG(compressed).equals(compressed));
});

test('UI fonts load locally and every interface icon has a verified glyph',()=>{
  const crypto=require('node:crypto'),manifest=JSON.parse(read('scripts/ui-fonts.json')),coverage=JSON.parse(read('scripts/ui-icon-coverage.json'));
  const html=read('public/index.html');
  assert.match(html,/^<!DOCTYPE html>/i);
  assert.equal(/<(?:link|script)\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)/.test(html),false);
  const icons=fs.readFileSync(path.join(root,'public/fonts/ui',coverage.file));
  assert.equal(crypto.createHash('sha256').update(icons).digest('hex'),coverage.sha256);
  assert.ok(icons.length<25000);
  // Both startup and deferred CSS must work without file:// font requests.
  const buildManifest=JSON.parse(read('build-manifest.json'));
  for(const asset of buildManifest.assets.filter(asset=>asset.output.endsWith('.css'))){
    const bundle=read('public/'+asset.output);
    const embedded=bundle.match(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/);
    assert.ok(embedded,'Embedded icon font: '+asset.output);
    assert.deepEqual(Buffer.from(embedded[1],'base64'),icons);
    assert.equal(bundle.includes('../fonts/ui/'+coverage.file),false);
  }
  assert.equal(html.includes('href="fonts/ui/'+coverage.file+'"'),false);
  const required=require('./ui-icons.cjs').collect(root,read('scripts/index.source.html'));
  for(const icon of [...required,...manifest.iconNames])assert.ok(coverage.verifiedIconNames.includes(icon),icon);
  for(const [file,record]of Object.entries(manifest.files)){
    const bytes=fs.readFileSync(path.join(root,'public/fonts/ui',file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),record.sha256,file);
  }
  const css=read('public/css/ui-fonts.css');
  assert.equal(/url\(https?:/.test(css),false);
  assert.match(css,/font-family: 'Inter'/);assert.match(css,/font-family: 'Overpass'/);assert.match(css,/font-display: swap/);
});

test('settings positioning handles closed and unknown menus without invalid selectors',()=>{
  const bar={dataset:{currentMenu:''}},holder={classList:new Classes(),style:{removeProperty(){}}};
  const document={getElementById:id=>id==='sMConfigBar'?bar:null,querySelector:selector=>{
    if(selector.endsWith('.')||selector.includes('undefined'))throw Error('Invalid selector '+selector);
    return selector==='.modals'?holder:null;
  }};
  const c=context({document,window:{}});
  vm.runInContext(['panelStylePopoverIsOpen','clearPanelStylePopoverPosition','positionPanelStylePopover'].map(name=>declaration('public/js/form.js',name)).join('\n')+'this.position=positionPanelStylePopover;',c);
  for(const menu of ['',undefined,'guideArrowConfig','subPanelConfig','templates','panelStyleConfig','appSettingsConfig']){
    bar.dataset.currentMenu=menu;assert.doesNotThrow(()=>c.position(),String(menu));
  }
});

test('opening the phone editor hydrates its dropdowns after its containers become visible',()=>{
  let editorHidden=true,hydrated=0;
  const modal=new Element('subPanelConfig');modal.style.display='';
  const pickerButton=new Element();
  const c=context({sMConfigBar:{dataset:{currentMenu:'subPanelConfig'}},
    document:{querySelector:()=>null,querySelectorAll:selector=>selector==='.sMModal'?[modal]:selector.includes(':has')?[pickerButton]:[]},
    window:{SignMakerMobile:{active:true,prepareEditor:()=>{editorHidden=false;}},SignMakerEditorRuntime:{ensure:()=>{
      assert.equal(editorHidden,false);assert.equal(modal.style.display,'block');hydrated++;
    }}},panelStylePopoverIsOpen:()=>false,scheduleSubpanelModalHeightSync(){},clearPanelStylePopoverPosition(){}});
  vm.runInContext(declaration('public/js/form.js','reDisplay')+';this.open=reDisplay;',c);
  c.open();assert.equal(hydrated,1);
});

test('live padding preview keeps the browser number draft while updating its slider',()=>{
  let draft = '1', writes = 0;
  const input = {
    type: 'number',
    get value() { return draft; },
    set value(value) { draft = value; writes++; },
  };
  const slider = {value: '0.30'};
  const document = {activeElement: input, getElementById: id => id === 'paddingTop' ? input : slider};
  const c = context({
    document,
    mergeLiveInputActive: true,
    liveEditingField: input,
    formatPanelPaddingDisplayValue: value => value.toFixed(2),
    getPanelPaddingSliderValue: value => value,
  });
  vm.runInContext(['isEditingNumber', 'syncNumberField', 'setPanelPaddingControlValue']
    .map(name => declaration('public/js/form.js', name)).join('\n') +
    ';this.syncPadding=setPanelPaddingControlValue;', c);
  c.syncPadding('Top', 1);
  assert.equal(writes, 0, 'The browser can still be holding a trailing decimal point');
  assert.equal(slider.value, '1.00');
  draft = '1.5';
  c.syncPadding('Top', 1.5);
  assert.equal(writes, 0);
  assert.equal(slider.value, '1.50');
  c.mergeLiveInputActive = false;
  c.syncPadding('Top', 1.5);
  assert.equal(writes, 0, 'A queued redraw must also protect the focused number draft');
  document.activeElement = null;
  c.syncPadding('Top', 1.5);
  assert.equal(input.value, '1.50');
  assert.equal(writes, 1);
});

test('phone preview fits narrow, landscape, and tall signs without scaling up artwork',()=>{
  const c=context({});vm.runInContext(declaration('public/js/MobileUI.js','previewMetrics')+'this.fit=previewMetrics;',c);
  for(const viewport of [320,390,768])for(const [width,height] of [[900,240],[400,1200],[120,70]]){
    const fitted=c.fit(width,height,viewport-24,300);
    assert.ok(fitted.scale>0&&fitted.scale<=1);
    assert.ok(width*fitted.scale<=viewport-24+0.001);
    assert.ok(height*fitted.scale<=300+0.001);
    assert.ok(fitted.height>=height*fitted.scale+39);
  }
  assert.equal(c.fit(0,0,0,0).height,180);
});

test('phone export restores its isolated preview even if creating an export fails',()=>{
  let active=true,exporting=false,schedules=0;
  const canvas={style:{opacity:'0.8'},classList:new Classes('mobileCanvas')};
  const post={style:{transform:'translateX(100px)'}};
  const c=context({canvas,document:{getElementById:()=>post},schedule:()=>schedules++});
  vm.runInContext('let active=true,exporting=false;'+declaration('public/js/MobileUI.js','withFullLayout')+'this.run=withFullLayout;',c);
  const capture=()=>{
    assert.equal(canvas.classList.contains('mobileCanvas'),false);
    assert.equal(post.style.transform,'none');
    return 'complete document';
  };
  assert.equal(c.run(capture),'complete document');
  assert.equal(canvas.classList.contains('mobileCanvas'),true);
  assert.equal(canvas.style.opacity,'0.8');
  assert.equal(post.style.transform,'translateX(100px)');
  assert.throws(()=>c.run(()=>{throw Error('capture failed');}),/capture failed/);
  assert.equal(canvas.classList.contains('mobileCanvas'),true);
  assert.equal(post.style.transform,'translateX(100px)');
  assert.equal(schedules,2);
});

test('PNG export uses the alpha-preserving vector path on iPad even with the desktop editor', () => {
  const c = context({window: {}});
  vm.runInContext(declaration('public/js/main.js', 'shouldUseVectorPNG') + 'this.useVector=shouldUseVectorPNG;', c);
  for (const [navigator, active, expected] of [
    [{userAgent: 'Mozilla/5.0 (iPad)', maxTouchPoints: 5}, false, true],
    [{userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', maxTouchPoints: 5}, false, true],
    [{userAgent: 'Mozilla/5.0 (iPhone)', maxTouchPoints: 5}, false, true],
    [{userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', maxTouchPoints: 0}, false, false],
    [{userAgent: 'Android Mobile'}, true, true],
    [{userAgent: 'Android Tablet'}, false, false],
  ]) {
    c.window.navigator = navigator;
    c.window.SignMakerMobile = {active};
    assert.equal(c.useVector(), expected);
  }
});

test('vector artwork uses SVG source dimensions when WebKit reports the displayed image size', () => {
  const attributes = new Map([['width', '1080'], ['height', '1080']]);
  const art = {setAttribute: (name, value) => attributes.set(name, String(value)), hasAttribute: name => attributes.has(name)};
  const viewports = [];
  const c = context({
    uid: () => 'shield',
    embeddedArtwork: () => ({container: {}, svg: art}),
    create: (tag, attrs) => {
      viewports.push({tag, attrs});
      return {append() {}};
    },
  });
  const source = 'public/js/VectorExport.js';
  vm.runInContext(declaration(source, 'placement') +
    declaration(source, 'paintAsset') + 'this.paint = paintAsset;', c);
  c.paint({}, {width: 1080, height: 1080}, {x: 20, y: 30, width: 54, height: 54}, 'contain', 54, 54);
  assert.equal(viewports[0].tag, 'svg');
  assert.equal(viewports[0].attrs.viewBox, '0 0 1080 1080');
  assert.equal(viewports[0].attrs.width, 54);
  assert.equal(attributes.get('viewBox'), '0 0 1080 1080');
});

test('vector text can recover the first letter from its inline span when WebKit gives an empty range', () => {
  const empty = {x: 0, y: 0, width: 0, height: 0};
  const firstLetter = {x: 20, y: 30, width: 28, height: 38};
  let bounds = empty;
  const c = context({
    range: {setStart() {}, setEnd() {}, getBoundingClientRect: () => bounds},
    relative: rect => rect,
  });
  vm.runInContext(declaration('public/js/VectorExport.js', 'measureGlyphRect') +
    'this.measure = measureGlyphRect;', c);
  const node = {length: 1, parentElement: {
    matches: selector => selector.includes('.exportBannerFirstLetter'),
    getBoundingClientRect: () => firstLetter,
  }};
  assert.equal(c.measure(node, 0, 1), firstLetter);
  assert.equal(c.measure({...node, length: 3}, 0, 1), empty);
  assert.equal(c.measure({length: 1, parentElement: {matches: () => false}}, 0, 1), empty);
  bounds = {x: 21, y: 31, width: 27, height: 37};
  assert.equal(c.measure(node, 0, 1), bounds);
});

test('matching guide-arrow faces export one fill and border across a fractional seam', () => {
  const makeFace = (y, height, top, bottom, radii) => ({
    getBoundingClientRect: () => ({x: 0, y, width: 250, height}),
    style: {
      display: 'block', visibility: 'visible', opacity: '1', clipPath: 'none',
      backgroundClip: 'border-box', backgroundImage: 'none', backgroundColor: '#005f4d',
      borderTopWidth: top, borderBottomWidth: bottom, borderLeftWidth: '3.6px', borderRightWidth: '3.6px',
      borderTopColor: '#fff', borderBottomColor: '#fff', borderLeftColor: '#fff', borderRightColor: '#fff',
      radii,
    },
  });
  const face = makeFace(0, 153.828125, '3.6px', '0px', [[12,12], [12,12], [0,0], [0,0]]);
  const band = makeFace(147.828125, 54, '0px', '3.6px', [[0,0], [0,0], [12,12], [12,12]]);
  const container = {
    matches: selector => selector === '.signContainer.hasBottomGuideArrows',
    querySelector: selector => selector === ':scope > .sign' ? face : band,
  };
  const surfaces = new Set(), fills = [], borders = [];
  const c = context({
    joinedGuideFaces: surfaces, transforms: new Map(), getComputedStyle: node => node.style,
    number: value => parseFloat(value) || 0, painted: () => true, relative: rect => rect,
    box: (x,y,width,height) => ({x,y,width,height}), radiiFor: (_, style) => style.radii,
    paintBox: (_, rect) => fills.push(rect), paintBorder: (_, rect, style, widths) => borders.push([rect, ...widths]),
  });
  vm.runInContext(declaration('public/js/VectorExport.js', 'paintJoinedGuideBand') +
    'this.paint = paintJoinedGuideBand;', c);
  c.paint({}, container);
  assert.equal(fills.length, 1);
  assert.equal(fills[0].height, 201.828125);
  assert.deepEqual(borders[0], [fills[0], 3.6, 3.6, 3.6, 3.6]);
  assert.deepEqual([...surfaces], [face, band]);
  band.style.backgroundColor = '#fccf34';
  c.paint({}, container);
  band.style.backgroundColor = face.style.backgroundColor;
  band.style.borderTopWidth = '3.6px';
  c.paint({}, container);
  assert.equal(fills.length, 1, 'A color change or an intentional divider keeps its own paint');
});

test('legacy post exports bound each support beam independently of the panel background', () => {
  const properties = {
    '--postThickness': '1.25rem',
    '--post-arm-gradient': 'linear-gradient(180deg, silver, gray)',
    '--postGradient': 'linear-gradient(90deg, silver, gray)',
    '--post-upright-height': 'calc(30rem - 6rem)',
    '--post-arm-upper': '7.425rem',
    '--post-arm-lower': '9.975rem',
  };
  const style = {backgroundImage: 'linear-gradient(silver, gray)',
    getPropertyValue: name => properties[name]};
  const element = () => ({
    style: {}, children: [],
    append(child) { this.children.push(child); },
  });
  const c = context({document: {createElement: element}, window: {getComputedStyle: () => style}});
  vm.runInContext(declaration('public/js/main.js', 'appendLegacyPostExportSupports') + 'this.append=appendLegacyPostExportSupports;', c);
  const panels = {
    getBoundingClientRect: () => ({left: 80, top: 90, width: 160, height: 128}),
    style: {},
  };
  const bounds = {left: 60, top: 70};
  const makeClone = position => {
    const clonePanels = element();
    return {
      panels: clonePanels,
      classList: {contains: name => name === 'polePosition' + position},
      matches: selector => selector.split(', ').includes('.polePosition' + position),
      querySelector: () => clonePanels,
    };
  };

  for (const position of ['Right', 'Left', 'Overhead']) {
    const wrapper = element(), clone = makeClone(position);
    c.append(wrapper, panels, clone, bounds, 0.5);
    assert.equal(clone.panels.style.background, 'none');
    const [layer] = wrapper.children;
    assert.equal(layer.style.left, '40px');
    assert.equal(layer.style.width, '320px');
    assert.equal(layer.style.height, '256px');
    assert.deepEqual(layer.children.map(beam => beam.style.height), ['1.25rem', '1.25rem']);
    assert.deepEqual(layer.children.map(beam => beam.style.top), [
      'calc(7.425rem - 1.25rem / 2)', 'calc(9.975rem - 1.25rem / 2)',
    ]);
    assert.ok(layer.children.every(beam => beam.style.backgroundImage === properties['--post-arm-gradient']));
  }
  assert.equal(panels.style.background, undefined);

  const centered = element();
  c.append(centered, panels, makeClone('Center'), bounds, 1);
  const [upright] = centered.children[0].children;
  assert.equal(upright.style.width, '1.25rem');
  assert.equal(upright.style.left, 'calc(50% - 1.25rem / 2)');
  assert.equal(upright.style.height, 'calc(30rem - 6rem)');
  const ignored = element();
  c.append(ignored, panels, makeClone('Rural'), bounds, 1);
  style.backgroundImage = 'none';
  c.append(ignored, panels, makeClone('Overhead'), bounds, 1);
  assert.equal(ignored.children.length, 0);
});

test('phone export selects the current stacked group without discarding other document panels',()=>{
  const document={getElementById:()=>({checked:true})};
  const fileInfo={panel:-1,selectedPanelIndices:[]};
  const groups=[{topIndex:0,indices:[0,1]},{topIndex:2,indices:[2]}];
  const c=context({document,fileInfo,getExportablePanelGroups:()=>groups});
  vm.runInContext('let currentlySelectedPanelIndex=1;'+['getMobileExportPanelIndex','prepareMobilePanelExport'].map(name=>declaration('public/js/main.js',name)).join('\n')+'this.prepare=prepareMobilePanelExport;',c);
  c.prepare();assert.equal(fileInfo.panel,0);assert.deepEqual([...fileInfo.selectedPanelIndices],[0]);
  vm.runInContext('currentlySelectedPanelIndex=2',c);c.prepare();
  assert.equal(fileInfo.panel,2);assert.equal(groups.length,2);assert.deepEqual(groups[0].indices,[0,1]);
});

test('mobile workspace starts without a desktop init call, follows emulated devices, and restores the desktop form',()=>{
  const manifest=JSON.parse(read('build-manifest.json'));
  const productionMobile=manifest.assets.find(asset=>asset.source==='js/MobileUI.js').output;
  for(const source of [read('public/js/MobileUI.js'),read('public/'+productionMobile)]){
  class Node extends Element {
    constructor(tag='div',id='',classes=''){
      super(classes,tag.toUpperCase());this.id=id;this.attributes=new Map();this.clientWidth=390;this.offsetHeight=220;
      this.style.removeProperty=key=>{delete this.style[key];this.properties.delete(key);};
    }
    setAttribute(key,value){this.attributes.set(key,String(value));}
    hasAttribute(key){return this.attributes.has(key);}
    removeAttribute(key){this.attributes.delete(key);}
    toggleAttribute(key,value){value?this.setAttribute(key,''):this.removeAttribute(key);}
    matches(selector){
      return selector.split(',').some(part=>{
        const chain=part.trim().split(/\s+/);let node=this;
        const simple=(node,s)=>{
          let valid=true;
          s=s.replace(/:not\(([^)]+)\)/g,(_,neg)=>{if(simple(node,neg))valid=false;return '';});
          s=s.replace(/\[([^=\]]+)(?:=["']?([^"'\]]*)["']?)?\]/g,(_,key,value)=>{
            const dataKey=key.replace(/^data-/,'').replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());
            const actual=key.startsWith('data-')?node.dataset[dataKey]:node.attributes.get(key)??(node[key]===true?'':undefined);
            if(actual===undefined||(value!==undefined&&actual!==value))valid=false;return '';
          });
          const tag=s.match(/^[a-z]+/i)?.[0];if(tag&&node.tagName!==tag.toUpperCase())return false;
          for(const match of s.matchAll(/([.#])([\w-]+)/g))if(match[1]==='#'?node.id!==match[2]:!node.classList.contains(match[2]))return false;
          return valid;
        };
        if(!simple(node,chain.pop()))return false;
        while(chain.length){const wanted=chain.pop();do{node=node.parentElement;}while(node&&!simple(node,wanted));if(!node)return false;}
        return true;
      });
    }
    before(node){const parent=this.parentElement;node.removeFromParent();parent.children.splice(parent.children.indexOf(this),0,node);node.parentElement=parent;}
    after(node){const parent=this.parentElement;node.removeFromParent();parent.children.splice(parent.children.indexOf(this)+1,0,node);node.parentElement=parent;}
    removeFromParent(){if(this.parentElement)this.parentElement.children.splice(this.parentElement.children.indexOf(this),1);}
    insertBefore(node,reference){if(reference)reference.before(node);else this.append(node);return node;}
    prepend(node){if(this.children.length)this.children[0].before(node);else this.append(node);}
    click(){
      const event={target:this,preventDefault(){},stopImmediatePropagation(){this.stopped=true;}};
      for(const capture of [true,false])for(const [type,handler,options]of this.events){
        if(type==='click'&&!!options===capture&&!event.stopped)handler(event);
      }
    }
    focus(){document.activeElement=this;}
    scrollIntoView(){}
  }
  const root=new Node('html'),body=new Node('body'),canvas=new Node('main'),form=new Node('form'),modals=new Node('div','','modals');
  const bar=new Node('nav','sMConfigBar'),post=new Node('div','postContainer'),panels=new Node('div','panelContainer');
  root.append(body);body.append(canvas,form);canvas.append(post);post.append(panels);form.append(modals,bar);
  const downloadDialog=new Node('dialog','downloadContent'),downloadContents=new Node('div','downloadContents');
  const downloadActions=new Node('div','','downloadActionButtons'),downloadPreview=new Node('div','downloadPreview');
  downloadDialog.append(downloadContents,downloadPreview);downloadContents.append(downloadActions);body.append(downloadDialog);
  const pickerButton=new Node('div','','sMConfigOption'),picker=new Node('div','panelSelect'),hitbox=new Node('div','panelSelector');
  bar.append(pickerButton);pickerButton.append(hitbox,new Node('span','currentlySelectedPanel'),picker);
  bar.dataset.currentMenu='';
  const routes=['panelStyleConfig','postStyleConfig','exitTabConfig','subPanelConfig','guideArrowConfig','templates','appSettingsConfig'];
  for(const id of [...routes,'copySign','export','importJSON','nightMode','hideConfig']){
    const node=new Node('button',id,'sMConfigOption');node.append(new Node('span','','material-symbols-outlined'),new Node('span'));bar.append(node);
  }
  const history=new Node('div','','historyBar');bar.append(history);
  for(const id of ['undoButton','redoButton','clearAllButton'])history.append(new Node('button',id));
  const document={forms:{signMaker:form},documentElement:root,body,activeElement:null,fonts:{ready:Promise.resolve()},
    createElement:tag=>new Node(tag),createComment:()=>new Node('comment'),getElementById:id=>root.querySelector('#'+id),
    querySelector:selector=>root.querySelector(selector),querySelectorAll:selector=>root.querySelectorAll(selector),addEventListener(){}};
  let index=0,resize;const models=[{text:'A'},{text:'B'}];
  const draw=()=>{panels.children=[];for(let i=0;i<models.length;i++){const node=new Node('div','panel'+i,'panel');node.dataset.panelIndex=String(i);panels.append(node);}};
  draw();
  const application={exposeToFormHandler:{vars:{get currentlySelectedPanelIndex(){return index;}}},getPost:()=>({panels:models}),
    getPostPreviewBounds:(container,panel)=> (panel || container).getBoundingClientRect(),
    changeEditingPanel:value=>{index=value;draw();},newPanel:()=>{models.push({text:'C'});index=models.length-1;draw();}};
  root.clientWidth=1200;
  const media={matches:false,addEventListener:(_,handler)=>resize=handler},frames=[],events=new Map(),observers=[];
  let mobileGestures;
  const window={SignMakerMobileGestures:{install:options=>{mobileGestures=options;return {cancel(){}};}},matchMedia:()=>media,innerWidth:1200,innerHeight:800,location:{search:''},requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},
    visualViewport:{width:1200,scale:1,addEventListener:(name,handler)=>events.set('visual-'+name,handler)},
    addEventListener:(name,handler)=>events.set(name,handler),dispatchEvent(){},scrollTo(){}};
  const c=context({document,window,app:application,URLSearchParams,Event,
    MutationObserver:class{constructor(callback){this.callback=callback;observers.push(this);}observe(target){this.target=target;}disconnect(){this.disconnected=true;}},
    ResizeObserver:class{observe(){}unobserve(){}}});
  for(const id of [...routes,'panelSelector'])document.getElementById(id).addEventListener('click',()=>{
    bar.dataset.currentMenu=bar.dataset.currentMenu===id?'':id;
  });
  vm.runInContext(source,c);const api=window.SignMakerMobile;
  const flush=()=>{api.schedule();for(let n=0;frames.length&&n<20;n++)frames.shift()();assert.equal(frames.length,0);};
  assert.equal(api.active,null);assert.equal(document.getElementById('mobileWorkspace'),null,'Wait for editor readiness before moving its controls');
  root.dataset.appReady='true';observers.find(observer=>observer.target===root).callback();
  flush();assert.equal(api.active,false);assert.equal(canvas.parentElement,body);assert.equal(modals.parentElement,form);
  assert.equal(document.getElementById('export').parentElement,bar);
  assert.equal(downloadPreview.parentElement,downloadDialog);
  window.navigator={maxTouchPoints:5,userAgent:'iPad'};window.screen={width:820,height:1180};
  root.clientWidth=820;window.innerWidth=820;media.matches=true;
  Object.assign(window.visualViewport,{width:820,scale:1});
  events.get('resize')();flush();
  assert.equal(api.active,true,'A portrait iPad uses the mobile workspace');
  assert.equal(canvas.parentElement.id,'mobileWorkspace');
  window.navigator.userAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)';
  window.screen={width:1180,height:820};
  root.clientWidth=400;window.innerWidth=400;
  Object.assign(window.visualViewport,{width:200,scale:2});
  events.get('visual-resize')();flush();
  assert.equal(api.active,true,'iPadOS split view keeps the mobile workspace with a desktop user agent');
  assert.equal(canvas.parentElement.id,'mobileWorkspace');
  window.navigator={maxTouchPoints:0,userAgent:'Desktop'};media.matches=false;
  Object.assign(window.visualViewport,{width:1200,scale:1});
  root.clientWidth=393;window.innerWidth=393;events.get('resize')();flush();
  assert.equal(api.active,false,'Desktop zoom and narrow windows never activate the phone workspace');
  assert.equal(document.getElementById('mobileWorkspace').hidden,true,'Desktop hides the mobile workspace');
  assert.equal(canvas.parentElement,body);
  assert.equal(modals.parentElement,form);
  assert.equal(document.getElementById('export').parentElement,bar);
  root.clientWidth=393;window.innerWidth=393;window.navigator={maxTouchPoints:5,userAgent:'iPhone'};window.screen={width:393};events.get('resize')();flush();
  assert.equal(media.matches,false,'Device emulation can resize before a media-query change event');
  assert.equal(canvas.parentElement.id,'mobileWorkspace');assert.equal(modals.closest('form'),form);
  assert.equal(document.getElementById('panelSelect').closest('form'),form);
  assert.equal(downloadPreview.parentElement,downloadContents);
  assert.ok(downloadContents.children.indexOf(downloadPreview)<downloadContents.children.indexOf(downloadActions),'The mobile export preview comes before the action buttons');
  assert.equal(document.getElementById('panel0').inert,false);assert.equal(document.getElementById('panel1').inert,true);
  const fittedWidth=post.style.getPropertyValue('--mobile-post-width');
  canvas.clientWidth=250;
  Object.assign(window.visualViewport,{width:150,scale:2.6});
  events.get('visual-resize')();flush();
  assert.equal(post.style.getPropertyValue('--mobile-post-width'),fittedWidth,'pinching preserves the phone preview fit');
  canvas.clientWidth=390;
  Object.assign(window.visualViewport,{width:393,scale:1});
  for(const menu of ['subPanelConfig','exitTabConfig','guideArrowConfig','panelStyleConfig']){
    document.getElementById(menu).click();flush();
    assert.equal(document.getElementById('mobileEditor').hidden,false);assert.ok(document.getElementById('mobileEditorTitle').textContent);
  }
  document.getElementById('mobileMore').click();flush();assert.equal(bar.dataset.currentMenu,'mobileMore');assert.equal(modals.hidden,true);
  document.getElementById('panelSelector').click();flush();assert.equal(bar.dataset.currentMenu,'panelSelector');assert.equal(modals.hidden,false);
  const navigation=document.querySelector('.mobilePanelNavigation');navigation.children[2].click();flush();
  assert.equal(index,1);assert.equal(document.getElementById('panel0').inert,true);assert.equal(document.getElementById('panel1').inert,false);
  assert.equal(document.getElementById('mobileEditor').hidden,true);assert.deepEqual(models,[{text:'A'},{text:'B'}]);
  document.getElementById('panelSelector').click();flush();
  const wholePostToggle=document.getElementById('mobileShowWholePost');
  wholePostToggle.checked=true;wholePostToggle.events.find(([type])=>type==='change')[1]();flush();
  assert.equal(api.showingWholePost,true);assert.equal(canvas.classList.contains('mobileWholePost'),true);
  assert.equal(document.getElementById('panel0').inert,false);assert.equal(document.getElementById('panel1').inert,false);
  assert.equal(document.getElementById('mobileEditor').hidden,true);
  mobileGestures.selectPanel(0);flush();
  assert.equal(api.showingWholePost,false);assert.equal(index,0);assert.equal(document.getElementById('panel1').inert,true);
  root.clientWidth=1200;window.innerWidth=1200;window.navigator={maxTouchPoints:0,userAgent:'Desktop'};events.get('resize')();flush();
  assert.equal(canvas.parentElement,body);assert.equal(modals.parentElement,form);assert.equal(document.getElementById('export').parentElement,bar);
  assert.equal(downloadPreview.parentElement,downloadDialog,'The desktop export preview returns beside its controls');
  for(const node of panels.children)assert.equal(node.inert,false);
  }
});

test('panel reorder destinations preserve stack membership and the selected panel identity',()=>{
  const post={panels:[{id:'A'},{id:'A2',stackedWithPrevious:true},{id:'B'},{id:'C'}]};
  let renders=0,updates=0;
  const c=context({post,clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),runWithUndo:callback=>callback(),
    formHandler:{updateForm:()=>updates++},redraw:()=>renders++,getStackedPanelGroupIndices:index=>{
      while(index>0&&post.panels[index].stackedWithPrevious)index--;
      const group=[index];while(index+1<post.panels.length&&post.panels[index+1].stackedWithPrevious)group.push(++index);
      return group;
    }});
  vm.runInContext('let currentlySelectedPanelIndex=1;'+declaration('public/js/main.js','movePanel')+
    ';this.move=movePanel;this.selected=()=>currentlySelectedPanelIndex;',c);
  c.move(1,4);assert.deepEqual(post.panels.map(p=>p.id),['B','C','A','A2']);assert.equal(c.selected(),3);
  c.move(2,0);assert.deepEqual(post.panels.map(p=>p.id),['A','A2','B','C']);assert.equal(c.selected(),1);
  assert.equal(post.panels[1].stackedWithPrevious,true);assert.equal(post.panels[0].stackedWithPrevious,false);
  c.move(0,1);assert.equal(renders,2);assert.equal(updates,2);
});

test('iPads and phones use the mobile workspace while other tablets stay desktop', () => {
  const cases = [
    {width:393,expected:false}, {width:900,expected:false}, {width:1200,expected:false},
    {width:980,visual:393,expected:false}, {width:400,visual:200,matched:true,expected:false},
    {width:393,screen:[393,852],ua:'iPhone',touch:5,coarse:true,expected:true},
    {width:852,screen:[852,393],ua:'iPhone',touch:5,coarse:true,matched:true,expected:true},
    {width:393,screen:[393,852],ua:'Macintosh',touch:5,coarse:true,matched:true,expected:true},
    {width:412,screen:[412,915],ua:'Android Mobile',mobileHint:true,touch:5,coarse:true,expected:true},
    {width:412,screen:[412,915],ua:'Android Mobile',touch:5,coarse:true,expected:true},
    {width:980,visual:393,ua:'iPhone',expected:true},
    {width:980,screen:[393,852],touch:5,coarse:true,expected:true},
    {width:820,screen:[820,1180],ua:'iPad',touch:5,coarse:true,matched:true,expected:true},
    {width:820,screen:[820,1180],ua:'Macintosh',touch:5,coarse:true,matched:true,expected:true},
    {width:400,screen:[1180,820],ua:'Macintosh',touch:5,coarse:true,matched:true,expected:true},
    {width:1366,screen:[1366,1024],ua:'Macintosh',touch:5,coarse:false,expected:true},
    {width:1366,screen:[1366,1024],ua:'Macintosh',touch:0,coarse:false,expected:false},
    {width:540,screen:[540,960],ua:'Android',mobileHint:false,touch:5,coarse:true,expected:false},
    {width:540,screen:[540,960],ua:'Android',touch:5,coarse:true,expected:false},
    {width:540,screen:[540,960],ua:'Android Tablet',mobileHint:true,touch:5,coarse:true,expected:false},
    {width:800,screen:[1280,800],ua:'Android Mobile',mobileHint:true,touch:5,coarse:true,matched:true,expected:false},
    {width:820,screen:[1024,820],touch:5,coarse:true,matched:true,expected:false},
    {width:600,screen:[1920,1080],touch:5,coarse:false,expected:false},
    {width:1200,forced:true,expected:true},
  ];
  for (const input of cases) {
    const [screenWidth, screenHeight] = input.screen || [];
    const c = context({
      URLSearchParams, media: {matches: !!input.matched},
      document: {documentElement: {clientWidth: input.width}},
      window: {
        matchMedia: () => ({matches: !!input.coarse}),
        innerWidth: input.width,
        visualViewport: {width: input.visual},
        navigator: {
          maxTouchPoints: input.touch || 0,
          platform: input.platform,
          userAgent: input.ua || 'Desktop',
          userAgentData: {mobile: input.mobileHint},
        },
        screen: {width: screenWidth, height: screenHeight},
        location: {search: input.forced ? '?mobile=1' : ''},
      },
    });
    vm.runInContext(declaration('public/js/MobileUI.js','hasIPadIdentity') +
      declaration('public/js/MobileUI.js','hasDesktopAppleTouch') +
      declaration('public/js/MobileUI.js','wantsMobileWorkspace') + 'this.wants=wantsMobileWorkspace;', c);
    assert.equal(c.wants(), input.expected, JSON.stringify(input));
  }
});

test('only iPads download lossless WebP with alpha, including when Safari requests the desktop site', async () => {
  const main = 'public/js/main.js';
  const downloads = [];
  const window = { SignMakerMobile: {} };
  const c = context({
    atob, Blob, Uint8ClampedArray, window,
    document: {currentScript: {src: 'file:///signmaker/public/js/vendor/webp/encoder.js'}},
    downloadBlob: (...args) => downloads.push(args),
    loadWebPEncoder: async () => window.SignMakerWebPEncoder,
    encodePNG: async () => new Blob([], {type: 'image/png'}),
  });
  vm.runInContext(read('public/js/vendor/webp/encoder.js'), c);
  vm.runInContext(declaration('public/js/MobileUI.js', 'hasIPadIdentity') +
    declaration('public/js/MobileUI.js', 'hasDesktopAppleTouch') +
    declaration('public/js/MobileUI.js', 'isIPad') +
    declaration(main, 'rasterDownloadFormat') +
    declaration(main, 'downloadRasterImage') +
    'window.SignMakerMobile.isIPad = isIPad; this.download = downloadRasterImage;', c);
  const image = {
    width: 2, height: 1,
    getContext: () => ({
      getImageData: () => ({width: 2, height: 1, data: new Uint8ClampedArray([0, 0, 0, 0, 0, 90, 62, 255])}),
    }),
  };
  for (const [userAgent, maxTouchPoints, width, webp, platform] of [
    ['iPad', 5, 820, true],
    ['Macintosh', 5, 820, true],
    ['Desktop', 5, 820, true, 'MacIntel'],
    ['Desktop', 0, 820, true, 'iPad'],
    ['Macintosh', 0, 1440, false],
    ['Macintosh', 5, 393, false],
    ['iPhone', 5, 393, false],
    ['Android Tablet', 5, 800, false],
  ]) {
    window.navigator = {userAgent, maxTouchPoints, platform};
    window.screen = {width, height: 1080};
    await c.download(image, 'SignMaker test');
    const [blob, extension, name] = downloads.at(-1);
    assert.equal(name, 'SignMaker test');
    assert.equal(extension, webp ? '.webp' : '.png');
    assert.equal(blob.type, webp ? 'image/webp' : 'image/png');
    if (webp) {
      const bytes = Buffer.from(await blob.arrayBuffer());
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8L');
      // VP8L header carries the width, height and alpha channel flag.
      assert.equal(bytes.readUInt32LE(21), 1 | (1 << 28));
    }
  }
});

test('fresh panels default to Sharp in both desktop and mobile workspaces',()=>{
  const signStub=class { newSubPanel() {} };
  for (const mobile of [false,true]) {
    const window={location:{search:mobile?'?mobile=1':''},SignMakerMobile:{active:mobile}};
    const c=context({window,URLSearchParams,document:{},lib:{colors:{}},Sign:signStub,ExitTab:class {}});
    for(const script of ['Panel','Post'])vm.runInContext(read('public/js/'+script+'.js'),c);
    const post=vm.runInContext('const post = new Post(); post.newPanel(); post;',c);
    assert.equal(post.panels[0].corner,'Sharp');
  }
});

test('deferred galleries can initialize before a dialog opens and stay initialized',()=>{
  const dialog=new Element('','DIALOG'),gallery=new Element();dialog.open=false;dialog.appendChild(gallery);
  const c=context({window:{},document:{getElementById:()=>null}});vm.runInContext(read('public/js/EditorRuntime.js'),c);
  const api=c.window.SignMakerEditorRuntime;let built=0;
  assert.equal(api.defer(gallery,'gallery',()=>built++),true);api.ensure();assert.equal(built,0);
  api.ensureElement(gallery);api.ensureElement(gallery);assert.equal(built,1);
  dialog.open=true;api.ensure();assert.equal(built,1);
});

test('legacy shield gallery creates no preview images during closed-dialog startup',()=>{
  const holder=new Element(),dialog=new Element('','DIALOG');dialog.open=false;dialog.appendChild(holder);let images=0;
  const document={createElement:tag=>{if(tag==='img')images++;return new Element('',tag.toUpperCase());},getElementById:()=>null};
  const c=context({document,window:{},presetShieldList:holder,Shield:{prototype:{shieldDirectory:{Region:{type:'category',I:{type:'shield',name:'Interstate',variants:['2 Digit']},US:{type:'shield',name:'US Route',variants:['2 Digit']}}},getDirectoryFromShield:(name,variant)=>name+'/'+variant}}});
  vm.runInContext(read('public/js/EditorRuntime.js'),c);
  vm.runInContext(['createShieldRow','createShieldCategory','createFromDir','populateLegacyShieldGallery'].map(name=>declaration('public/js/form.js',name)).join('\n')+'this.populate=populateLegacyShieldGallery;',c);
  c.window.SignMakerEditorRuntime.defer(holder,'gallery',c.populate);assert.equal(images,0);
  c.window.SignMakerEditorRuntime.ensureElement(holder);assert.equal(images,2);
  const rows=holder.querySelectorAll('.shieldCategoryType');assert.equal(rows.length,2);assert.equal(rows[0].dataset.name,'I');
  for(const image of holder.querySelectorAll('IMG')){assert.equal(image.loading,'lazy');assert.equal(image.decoding,'async');}
  c.populate();assert.equal(images,2);
});

test('arrow previews defer construction and list rows persist across selection changes',()=>{
  const modal=new Element('sMModal guideArrowConfig'),mount=new Element('','SELECT');modal.appendChild(mount);
  const bar={dataset:{currentMenu:''}},events=[];let images=0,selected='';
  const document={createElement:tag=>new Element('',tag.toUpperCase()),getElementById:()=>bar,addEventListener:(...args)=>events.push(args)};
  const window={addEventListener(){},SignMakerDropdowns:{prepareMenu(){},positionMenu(){}}};
  const c=context({document,window,AbortController,createArrowPreviewNode:()=>{images++;return new Element('','IMG');},ARROW_PICKER_ITEMS:[]});
  vm.runInContext(read('public/js/EditorRuntime.js'),c);
  vm.runInContext(['findArrowPickerEntryByValue','createFlatArrowPicker'].map(name=>declaration('public/js/form.js',name)).join('\n')+'this.create=createFlatArrowPicker;',c);
  const picker=c.create({mount,value:'A',items:[{value:'A',label:'First'},{value:'B',label:'Second'}],onChange:value=>selected=value});
  assert.equal(images,0);
  bar.dataset.currentMenu='guideArrowConfig';window.SignMakerEditorRuntime.ensure();assert.equal(images,1);
  const trigger=picker.element.children[0],popover=picker.element.children[1],list=popover.children[0];
  const click=node=>node.events.find(([type])=>type==='click')[1]({preventDefault(){},stopPropagation(){}});
  assert.equal(list.childElementCount,0);click(trigger);assert.equal(list.childElementCount,2);assert.equal(images,3);
  const first=list.children[0];click(list.children[1]);assert.equal(selected,'B');assert.equal(picker.getValue(),'B');assert.equal(list.children[0],first);assert.equal(images,4);
  click(trigger);assert.equal(list.children[0],first);assert.equal(images,4);
  events.find(([type])=>type==='click')[1]({target:new Element()});assert.equal(picker.element.classList.contains('open'),false);
  picker.destroy();assert.equal(picker.element.isConnected,false);assert.equal(popover.isConnected,false);
});

test('color classification caches label discovery without hiding label text changes',()=>{
  let discoveries=0;const label={isConnected:true,htmlFor:'choice',textContent:'Color'};
  const select={tagName:'SELECT',id:'choice',name:'',className:'',dataset:{},classList:new Classes(),getAttribute(){return null;},get labels(){discoveries++;return[label];}};
  const c=context({document:{},CSS:{escape:x=>x}});
  vm.runInContext('let colorSelectLabels=new WeakMap();'+['getColorSelectLabelText','isColorSelectElement'].map(name=>declaration('public/js/form.js',name)).join('\n')+'this.classify=isColorSelectElement;',c);
  for(let n=0;n<20;n++)assert.equal(c.classify(select),true);assert.equal(discoveries,1);
  label.textContent='Alignment';assert.equal(c.classify(select),false);assert.equal(discoveries,1);
  select.id='backgroundColor';assert.equal(c.classify(select),true);assert.equal(discoveries,1);
  select.classList.add('fontPickerNativeSelect');assert.equal(c.classify(select),false);
});

test('hidden icon previews do not request or crop their default artwork',()=>{
  const modal=new Element('sMModal subPanelConfig'),image=new Element('','IMG');modal.appendChild(image);
  const bar={dataset:{currentMenu:''}},label={};let prepared=0;
  const document={getElementById:id=>({sMConfigBar:bar,sdIcon_previewImage:image,sdIcon_selectedLabel:label}[id])};
  const c=context({document,window:{},getSdIconDefinition:()=>({key:'A',definition:{label:'Airport',src:'airport.svg'}}),setPreparedIconImageSource:()=>prepared++});
  vm.runInContext(read('public/js/EditorRuntime.js'),c);vm.runInContext(declaration('public/js/form.js','updateSdIconPreview')+'this.update=updateSdIconPreview;',c);
  c.update();assert.equal(prepared,0);bar.dataset.currentMenu='subPanelConfig';c.window.SignMakerEditorRuntime.ensure();assert.equal(prepared,1);assert.equal(label.textContent,'Current: Airport');
});

test('closed shield triggers defer their artwork until their editor is active',()=>{
  const modal=new Element('sMModal subPanelConfig'),image=new Element('shieldPickerTriggerIcon','IMG');modal.appendChild(image);
  const bar={dataset:{currentMenu:''}};let requests=0,source='';
  Object.defineProperty(image,'src',{get:()=>source,set:value=>{source=value;requests++;}});
  const c=context({document:{getElementById:()=>bar},window:{},SHIELD_DROPDOWN_PLACEHOLDER_ICON:'placeholder'});
  vm.runInContext(read('public/js/EditorRuntime.js'),c);
  vm.runInContext(declaration('public/js/form.js','setShieldPickerButtonIcon')+'this.setIcon=setShieldPickerButtonIcon;',c);
  c.setIcon(image,'shield.svg');assert.equal(requests,0);
  bar.dataset.currentMenu='subPanelConfig';c.window.SignMakerEditorRuntime.ensure();assert.equal(source,'shield.svg');assert.equal(requests,1);
});

test('UI scale percentages match the rendered scale',()=>{
  const c=context({});
  vm.runInContext(`const INTERFACE_UI_SCALE_MIN=50,INTERFACE_UI_SCALE_MAX=150,INTERFACE_UI_SCALE_STEP=10,INTERFACE_UI_SCALE_DEFAULT=100;`+
    ['normalizeInterfaceUIScale','getActualInterfaceUIScale'].map(name=>declaration('public/js/form.js',name)).join('\n')+'this.scale=getActualInterfaceUIScale;',c);
  for(const [input,expected] of [[50,0.5],[100,1],[150,1.5],[null,1],['bad',1]])assert.equal(c.scale(input),expected);
});

test('panel constructor accepts corner names and Clear All retains the selected corner',()=>{
  const c=context({lib:{colors:{Green:'#008000'}},window:{localStorage:{setItem(){}}},
    runWithUndo:fn=>fn(),getDefaultPanelSpacing:()=>1,DEFAULT_POST_POSITION:'Left',
    formHandler:{updateForm(){}},redraw(){},saveAppState(){},redoStack:[]});
  vm.runInContext(read('public/js/Panel.js')+`
    class Post { constructor(){this.panels=[];} newPanel(){this.panels.push(new Panel({}));} }
    let post,currentlySelectedPanelIndex,clearedWorkspaceSignature;
  `+['singlePanelWorkspaceSignature','clearAll'].map(name=>declaration('public/js/main.js',name)).join('\n')+`
    this.check=corner=>{
      const constructed=new Panel({},'Green',[],corner).corner;
      post={panels:[{corner:corner==='Round'?'Sharp':'Round'},{corner}],showPost:false};
      currentlySelectedPanelIndex=1;
      clearAll();
      return {constructed,corner:post.panels[0].corner,count:post.panels.length,showPost:post.showPost};
    };
    this.invalid=()=>new Panel({},'Green',[],'0').corner;
  `,c);
  for(const corner of ['Sharp','Round']){
    const result=c.check(corner);
    assert.equal(result.constructed,corner);assert.equal(result.corner,corner);
    assert.equal(result.count,1);assert.equal(result.showPost,false);
  }
  assert.equal(c.invalid(),'Sharp');
});

test('widening a holder leaves individual widths alone and excludes side-arrow padding', () => {
  const sign = new Element('sign');
  const holder = new Element('signHolder');
  const column = new Element('subPanelDisplay');
  sign.append(holder); holder.append(column);
  holder.clientWidth = 300;
  sign.clientWidth = 370;
  const c = context({
    signElmt: sign, signHolderElmt: holder, exitTabAnchorsReady: false,
    requestAnimationFrame() {}, document: {},
    getComputedStyle: () => ({ paddingLeft: '70px', paddingRight: '0px' }),
  });
  vm.runInContext(declaration('public/js/main.js', 'syncWidenedSubpanelFill') +
    'this.sync = syncWidenedSubpanelFill;', c);
  c.sync();
  assert.equal(holder.classList.contains('forceWidenedSubpanels'), false);
  sign.clientWidth = 430;
  c.sync();
  assert.equal(holder.classList.contains('forceWidenedSubpanels'), true);
  c.sync();
  assert.equal(column.style.width, undefined);
  assert.equal(column.style.minWidth, undefined);
});

test('standard arrow reserves follow the current intrinsic columns without feeding back a previous width', () => {
  const sign = new Element('sign');
  const holder = new Element('signHolder forceWidenedSubpanels');
  const left = new Element('subPanelDisplay');
  const right = new Element('subPanelDisplay');
  const divider = new Element('subDivider');
  sign.append(holder); holder.append(left, divider, right);
  const reserved = () => holder.classList.contains('hasStandardGuideArrowWidthReserve');
  const reserveWidth = () => holder.style.getPropertyValue('--standardGuideArrowMinWidth');
  let leftWidth = 60;
  Object.defineProperty(left, 'offsetWidth', { get: () => reserved() ? 250 : leftWidth });
  right.offsetWidth = 80;
  divider.offsetWidth = 0;
  Object.defineProperty(holder, 'clientWidth', { get: () => reserved() ? parseFloat(reserveWidth()) : 170 });
  const arrows = { offsetWidth: 240, scrollWidth: 240, querySelectorAll: () => [] };
  const band = { clientWidth: 170, scrollWidth: 170 };
  holder.style.removeProperty = name => holder.properties.delete(name);
  const c = context({
    signElmt: sign, signHolderElmt: holder, arrowContElmt: arrows, guideArrowsElmt: band,
    warningDiamond: false, arrowMode: 'standard', guideArrow: 'Standard Arrow',
    panel: { sign: { guideArrowLanes: 2 } }, watchingStandardGuideArrowWidth: false,
    requestAnimationFrame() {}, document: {},
    getComputedStyle: element => ({ display: element === divider ? 'none' : 'flex', columnGap: '10px' }),
  });
  vm.runInContext(declaration('public/js/main.js', 'syncStandardGuideArrowSubpanelWidth') +
    'this.sync = syncStandardGuideArrowSubpanelWidth;', c);
  c.sync();
  assert.equal(reserveWidth(), '240px');
  arrows.offsetWidth = arrows.scrollWidth = 200;
  c.sync();
  assert.equal(reserveWidth(), '200px', 'a smaller arrow does not inherit the previous reserve');
  leftWidth = 125;
  c.sync();
  assert.equal(reserved(), false, 'late content metrics and the gap can consume the entire reserve');
});

test('horizontal row padding only commits the side that was edited', () => {
  const left = { id: 'sdBlock_leftPaddingVal', value: '' };
  const right = { id: 'sdBlock_rightPaddingVal', value: '0' };
  const slider = { id: 'sdBlock_rightPadding', value: '1.7' };
  const controls = new Map([left, right, slider].map(input => [input.id, input]));
  const row = { leftPadding: 1.25, rightPadding: 2.8 };
  const c = context({ document: { getElementById: id => controls.get(id) } });
  vm.runInContext(['rowSidePaddingField', 'readRowSidePadding']
    .map(name => declaration('public/js/form.js', name)).join('\n') + 'this.commit = readRowSidePadding;', c);
  c.commit(row, { id: 'sdCtrlText_textContent', value: 'Control' }, false);
  assert.deepEqual(row, { leftPadding: 1.25, rightPadding: 2.8 });
  c.commit(row, left, false);
  assert.equal(left.value, 1.25, 'an empty number field restores its last committed value');
  c.commit(row, slider, true);
  assert.equal(right.value, 1.7);
  assert.deepEqual(row, { leftPadding: 1.25, rightPadding: 1.7 });
  left.value = '0';
  c.commit(row, left, false);
  assert.deepEqual(row, { leftPadding: 0, rightPadding: 1.7 }, 'an explicit reset still works');
});

test('the exit-only band reserves the same number of layout pixels at different preview scales', () => {
  let scale = 1;
  const box = (width, children = []) => {
    const element = new Element();
    element.offsetWidth = element.scrollWidth = width;
    element.children = children;
    element.style.removeProperty = name => element.properties.delete(name);
    element.getBoundingClientRect = () => ({ width: width * scale });
    return element;
  };
  const sign = box(100);
  const holder = box(96);
  const band = box(120);
  const arrowContainer = box(116);
  const colored = box(116);
  const sequence = box(116, [box(80), box(55)]);
  colored.querySelector = () => sequence;
  arrowContainer.querySelector = selector => selector === '.modernExitColoredLane' ? colored : null;
  const c = context({
    signElmt: sign, signHolderElmt: holder, signCont: box(100),
    guideArrowsElmt: band, arrowContElmt: arrowContainer,
    variant: 'boxed', splitPlainArrowDragging: false, spacing: 0,
    requestAnimationFrame() {}, document: {}, syncWidenedSubpanelFill() {},
    getComputedStyle: () => ({ columnGap: '10px', paddingLeft: '6px', paddingRight: '6px' }),
  });
  vm.runInContext(declaration('public/js/main.js', 'syncExitOnlyPanelWidth') +
    'this.sync = syncExitOnlyPanelWidth;', c);
  for (scale of [0.5, 0.8, 1, 1.5, 0.8]) {
    c.sync();
    assert.equal(colored.dataset.intrinsicWidth, '157');
    assert.equal(holder.style.getPropertyValue('--standardGuideArrowMinWidth'), '169px');
    assert.equal(sign.style.minWidth, '169px');
  }
});

function borderPaintFixture({scale=1,radius=15,borderColor='rgb(255, 255, 255)',split=false,panelData=null,grouped=false,inspect=null,beforePaint=null}={}) {
  const classes={add(){},remove(){},toggle(){},contains:()=>true};
  const style=()=>({setProperty(key,value){this[key]=value;},removeProperty(key){delete this[key];}});
  const box={left:15*scale,top:25*scale,width:406.375*scale,height:312.28125*scale};
  box.right=box.left+box.width;box.bottom=box.top+box.height;
  const panel={classList:classes};
  const container={classList:classes,style:style(),removeAttribute(){},querySelectorAll:()=>[],querySelector:()=>null};
  const master={querySelectorAll:()=>rows};
  const count=panelData?panelData.sign.subPanels[0].blockElements.rows.length:split?2:1;
  const makeRow=(index,color,border)=>{
    const names=new Set(['blockElementRow','fullBleed']);
    return {dataset:{fullBleedBackgroundColor:color,fullBleedBorderColor:border},style:style(),
      classList:{add:name=>names.add(name),remove:name=>names.delete(name),contains:name=>names.has(name),
        toggle(name,enabled){if(enabled)names.add(name);else names.delete(name);}},
      getBoundingClientRect:()=>count>1?{...box,top:box.top+index*box.height/count,
        bottom:box.top+(index+1)*box.height/count,height:box.height/count}:box,querySelectorAll:()=>[],
      closest:selector=>selector==='.blockElementMaster'?master:selector==='.bE-groupedBlockElement'&&grouped?{}:null};
  };
  const colors={Green:'rgb(0, 95, 77)',Yellow:'rgb(252, 207, 52)',Brown:'rgb(98, 51, 30)'};
  const rows=panelData?panelData.sign.subPanels[0].blockElements.blockProperties.map((row,index)=>
    makeRow(index,colors[row.backgroundColor],row.backgroundColor==='Yellow'?'rgb(0, 0, 0)':'rgb(255, 255, 255)')):
    [makeRow(0,'rgb(98, 51, 30)',borderColor)];
  if(!panelData&&split)rows.push(makeRow(1,'rgb(252, 207, 52)','rgb(0, 0, 0)'));
  const sign={isConnected:true,style:style(),classList:classes,getBoundingClientRect:()=>box,
    querySelectorAll:selector=>selector.includes('.blockElementRow[data-')?rows.filter(row=>row.dataset.fullBleedBackgroundColor||row.dataset.fullBleedBorderColor):
      selector==='.fullBleedBackgroundPainted'?rows.filter(row=>row.classList.contains('fullBleedBackgroundPainted')):[],
    querySelector:()=>null,closest:selector=>selector==='.signContainer'?container:selector==='.panel'?panel:null};
  const computed={width:'406.375px',height:'312.28125px',boxSizing:'border-box',backgroundColor:'rgb(0, 95, 77)',
    color:'rgb(255, 255, 255)',getPropertyValue:key=>key==='--panelBorderColor'?'rgb(255, 255, 255)':'0px',
    ...Object.fromEntries(['Top','Right','Bottom','Left'].map(edge=>['border'+edge+'Width','4px'])),
    ...Object.fromEntries(['TopLeft','TopRight','BottomRight','BottomLeft'].map(corner=>['border'+corner+'Radius',radius+'px']))};
  const document={documentElement:{},body:{appendChild(){}},createElement:()=>({style:{},remove(){}})};
  const color=value=>value==='white'?'rgb(255, 255, 255)':value==='black'?'rgb(0, 0, 0)':value;
  const getComputedStyle=element=>element===sign?computed:rows.includes(element)?{getPropertyValue:()=> '0px'}:
    {fontSize:'20px',color:color(element.style?.color||'rgb(255, 255, 255)')};
  const c=context({document,window:{getComputedStyle},lib:{colors:{White:'rgb(255, 255, 255)',Black:'rgb(0, 0, 0)'}},
    PanelBorders:{recordFills(){}}});
  vm.runInContext(declaration('public/js/main.js','applyPanelBorderGradient')+';this.paint=applyPanelBorderGradient;',c);
  beforePaint?.(rows);
  c.paint(sign);
  inspect?.({rows,sign,paint:c.paint});
  return sign.style;
}

test('the reported full-tab sign has one background owner after colored row paint completes',()=>{
  const data=JSON.parse(read('scripts/fixtures/attached-full-tab-colored-rows.json'));
  const panel=data.post.panels[0];
  assert.equal(panel.exitTabs[0].width,'Full');
  assert.equal(panel.exitTabs[0].fullBorder,false);
  assert.equal(panel.outerBorder,true);
  assert.deepEqual(panel.sign.subPanels[0].blockElements.blockProperties.map(row=>row.backgroundColor),['Yellow','Brown']);
  for(const scale of [0.35,0.5,1,1.75]) {
    borderPaintFixture({scale,radius:0,panelData:panel,
      beforePaint:rows=>assert.ok(rows.every(row=>!row.classList.contains('fullBleedBackgroundPainted')),'Rows provide their initial loading background'),
      inspect:({rows,sign,paint})=>{
        assert.ok(rows.every(row=>row.classList.contains('fullBleedBackgroundPainted')),'Resolved fills must not be painted again above the sign border');
        assert.match(sign.style.backgroundImage,/252, 207, 52/,'The sign owns the yellow row fill');
        assert.match(sign.style.backgroundImage,/98, 51, 30/,'The sign owns the brown row fill');
        assert.equal(sign.style.borderColor,'transparent','The sign still paints the black and white border segments');
        rows.forEach(row=>{delete row.dataset.fullBleedBackgroundColor;delete row.dataset.fullBleedBorderColor;});
        paint(sign);
        assert.ok(rows.every(row=>!row.classList.contains('fullBleedBackgroundPainted')),'Clearing the resolved sign paint restores row ownership');
      }});
    assert.match(read('public/css/signs.css'),/\.sign \.blockElementRow\.fullBleed\.fullBleedBackgroundPainted\s*\{\s*background-color:\s*transparent\s*!important;/);
  }
  borderPaintFixture({grouped:true,inspect:({rows})=>{
    assert.ok(rows.every(row=>!row.classList.contains('fullBleedBackgroundPainted')),'Nested groups retain their own local row paint');
  }});
});

test('colored rows retain a native uniform border for attached and separated tab corner shapes',()=>{
  for(const scale of [0.35,0.5,1,1.75])for(const radius of [0,15.375,25]) {
    const white=borderPaintFixture({scale,radius,borderColor:'rgba(255, 255, 255, 1)'});
    assert.notEqual(white.borderColor,'transparent','Coloring a brown row must not replace its uniform white CSS border');
    assert.doesNotMatch(white.backgroundImage,/data:image\/svg/);
    assert.match(white.backgroundImage,/98, 51, 30/,'Row colors still paint to the sign edge');
    const black=borderPaintFixture({scale,radius,borderColor:'rgb(0, 0, 0)'});
    assert.equal(black.borderColor,'rgb(0, 0, 0)','A uniform contrasting border remains native too');
    assert.doesNotMatch(black.backgroundImage,/data:image\/svg/);
  }
});

test('segmented border colors draw a smooth shared ring and only clip rectangular color regions',()=>{
  for(const scale of [0.35,0.5,1,1.75])for(const radius of [0,15.375,25]) {
    const style=borderPaintFixture({scale,radius,split:true});
    assert.equal(style.borderColor,'transparent');
    const svg=decodeURIComponent(style.backgroundImage.match(/data:image\/svg\+xml,([^"]+)/)[1]);
    assert.match(svg,/viewBox="0 0 406\.375 312\.281"/);
    assert.match(svg,/<path id="dynamicBorderRingPath"[^>]+fill-rule="evenodd"/);
    assert.doesNotMatch(svg,/<clipPath[^>]*>\s*<path/,'The curved ring must be painted rather than used as a clipping mask');
    assert.match(svg,/<clipPath[^>]*><rect[^>]+shape-rendering="crispEdges"/);
    assert.match(svg,/<use href="#dynamicBorderRingPath"[^>]+shape-rendering="geometricPrecision"/);
    assert.match(svg,/fill="rgb\(0, 0, 0\)"/);
    assert.match(svg,/fill="rgb\(255, 255, 255\)"/);
  }
});

test('full-bleed painting preserves fractional sign dimensions',()=>{
  for(const boxSizing of ['border-box','content-box']){
    const computed={width:'406px',height:'312.28125px',boxSizing,paddingTop:'6px',paddingBottom:'6px',borderTopWidth:'4px',borderBottomWidth:'4px'};
    const c=context({computed,signElmt:{offsetWidth:406,offsetHeight:312}});
    vm.runInContext(declaration('public/js/main.js','layoutSize')+'this.size=layoutSize;',c);
    assert.equal(c.size('height',['Top','Bottom']),boxSizing==='border-box'?312.28125:332.28125);
    assert.equal(c.size('width',['Left','Right']),406);
  }
});

test('file export packs return original font and image bytes without fetch',async()=>{
  const {pathToFileURL,fileURLToPath}=require('node:url');
  const manifest=JSON.parse(read('build-manifest.json'));
  const loader=manifest.assets.find(asset=>asset.source==='js/ExportAssets.js');
  const base=pathToFileURL(path.join(root,'public/index.html')).href;
  const loads=[];
  const document={baseURI:base,currentScript:{src:new URL(loader.output,base).href},createElement:()=>({remove(){}}),head:{appendChild(script){
    loads.push(script.src);
    vm.runInContext(fs.readFileSync(fileURLToPath(script.src),'utf8'),c);
    script.onload();
  }}};
  const c=context({document,window:{},atob,Blob,Response,DecompressionStream,Uint8Array});
  vm.runInContext(read('public/'+loader.output),c);
  const api=c.window.SignMakerExportAssets;
  assert.ok(api.fontFaces.some(face=>face.family==='Series EM'&&face.cssText.includes('Roadgeek2014SeriesEM.woff2')));
  for(const file of ['fonts/Roadgeek2014SeriesEM.woff2','img/icons/AIRPORT.svg','img/shields/Canada/QC/QC-2Digit.svg']){
    const data=await api.read(new URL(file,base).href);
    assert.deepEqual(Buffer.from(data.split(',')[1],'base64'),fs.readFileSync(path.join(root,'public',file)));
  }
  const count=loads.length;await api.read(new URL('img/icons/AIRPORT.svg',base).href);
  assert.equal(loads.length,count,'A second export reuses the loaded pack');
  await assert.rejects(api.read(new URL('../outside.svg',base).href),/outside this project/);
  await assert.rejects(api.read(new URL('img/missing.svg',base).href),/Missing bundled/);
  assert.ok(!read('public/index.html').includes('export-assets/'),'Asset packs are not loaded at startup');
});

test('portable JSON retains editable data and reads legacy snapshots', () => {
  const codec = require('../public/js/SignDocument.js');
  const post = {panelSpacing: 0, futureSetting: 'retained', panels: [{sign: {subPanels: [{blockElements: {rows: [[{_elementType:'DividerElement', dividerWidth:1, fullBleed:true}]], blockProperties:[{paddingTop:0}]}}]}}]};
  assert.deepEqual(codec.decode(codec.encode(post)).post, post);
  assert.deepEqual(codec.decode(JSON.stringify(post)).post, post);
  assert.deepEqual(codec.decode(JSON.stringify({post})).post, post);
  assert.deepEqual(codec.decode(JSON.stringify({panel:post.panels[0]})).post.panels, post.panels);
  assert.deepEqual(codec.decode(JSON.stringify(post.panels[0])).post.panels, post.panels);
  assert.equal(codec.decode(codec.encode(post)).panelsOnly, false);
  assert.equal(codec.decode(codec.encode(post, [], 'panels')).panelsOnly, true);
  assert.equal(codec.decode(codec.encode({...post, showPost:true})).panelsOnly, true);
  assert.equal(codec.decode(JSON.stringify(post)).panelsOnly, true);
  assert.equal(codec.decode(JSON.stringify({panel:post.panels[0]})).panelsOnly, true);
});

test('sign imports append with undo history and preserve a cleared workspace exception', () => {
  const codec = require('../public/js/SignDocument.js');
  const c = context({
    SignMakerSignDocument: codec,
    Control: {prototype:{blockToClassElems:{}}},
    formHandler: {},
    reconstructPostFromSnapshot: structuredClone,
    flushPendingLivePreview() {},
    flushPendingHistoryRestore() {},
    updateUndoButtons() {},
    scheduleAppStateSave() {},
  });
  const names = ['singlePanelWorkspaceSignature', 'isClearedWorkspace', 'beginUndoableChange',
    'endUndoableChange', 'pushUndoSnapshot', 'importSignJSON'];
  vm.runInContext(`
    let post, clearedWorkspaceSignature, currentHistorySnapshot, pendingBeforeSnapshot = null;
    let undoStack = [], redoStack = [], activeTemplateEditor = false, isApplyingHistory = false;
    const HISTORY_LIMIT = 100;
    const serializeAppState = () => JSON.stringify({post});
    const setPost = value => { post = value; };
    const restoreAppState = value => { post = JSON.parse(value).post; };
    ${names.map(name=>declaration('public/js/main.js',name)).join('\n')}
    this.start = (value, cleared) => {
      post = value;
      clearedWorkspaceSignature = cleared ? singlePanelWorkspaceSignature() : null;
      undoStack = ['older'];
      redoStack = ['future'];
    };
    this.importJSON = importSignJSON;
    this.state = () => ({post, undoStack, redoStack});
  `, c);
  const panel = {sign:{text:'Current'}};
  const original = {showPost:false, panelSpacing:2, panels:[panel]};
  const added = {sign:{text:'Imported'}, stackedWithPrevious:true, stackedPanelPlacement:'above'};
  const stacked = {sign:{text:'Stacked'}, stackedWithPrevious:true};
  const incoming = {showPost:true, panelSpacing:8, panels:[added, stacked]};

  c.start(structuredClone(original), false);
  c.importJSON(codec.encode(incoming));
  const appended = c.state();
  assert.equal(appended.post.panelSpacing, 2);
  assert.equal(appended.post.showPost, false);
  assert.deepEqual(appended.post.panels, [panel, {sign:added.sign, stackedWithPrevious:false}, stacked]);
  assert.equal(appended.undoStack[0], 'older');
  assert.deepEqual(JSON.parse(appended.undoStack[1]).post, original);
  assert.equal(appended.redoStack[0], 'future');

  c.start(structuredClone(original), true);
  c.importJSON(codec.encode(incoming));
  assert.deepEqual(c.state().post, incoming);
  assert.equal(c.state().redoStack[0], 'future');

  const replacement = {showPost:false, panelSpacing:5, panels:[{sign:{text:'Whole post'}}]};
  c.start(structuredClone(original), false);
  c.importJSON(codec.encode(replacement));
  assert.deepEqual(c.state().post, replacement);
  assert.equal(c.state().redoStack[0], 'future');
});

test('Copy JSON requests a file attachment and saves a JSON file when native file copying is unavailable', async () => {
  const codec=require('../public/js/SignDocument.js');
  const {Blob,File}=require('node:buffer');
  const buttons=Object.fromEntries(['downloadPNG','downloadSVG','downloadJSON','copyPNG','copySVG','copyJSON'].map(id=>[id,{disabled:false}]));
  const status={textContent:''},copied=[],downloads=[],flashes=[];
  let selected=true,mode='supported';
  class ClipboardItem {
    static supports(type){return mode==='unsupported'?type==='web application/json':type==='application/json';}
    constructor(data,options){this.data=data;this.presentationStyle=mode==='ignored-style'?'unspecified':options.presentationStyle;}
  }
  const c=context({SignMakerSignDocument:codec,Blob,File,ClipboardItem,
    document:{getElementById:id=>id==='signJSONStatus'?status:buttons[id]},
    navigator:{clipboard:{write:async items=>{
      assert.ok(Object.values(buttons).every(button=>button.disabled));
      if(mode==='denied')throw Error('Clipboard denied');
      assert.equal(items.length,1);
      assert.equal(items[0].presentationStyle,'attachment');
      const file=items[0].data['application/json'];
      assert.ok(file instanceof File);
      assert.equal(file.name,'copiedSign.json');
      assert.equal(file.type,'application/json');
      copied.push(file);
    },writeText:()=>assert.fail('Copy JSON must never write plain text')}},
    downloadBlob:(blob,ending)=>{
      if(mode==='download-failed')throw Error('Download blocked');
      assert.equal(ending,'.json');
      assert.equal(blob.type,'application/json');
      downloads.push(blob);
    },
    syncDownloadSelection:()=>{Object.values(buttons).forEach(button=>button.disabled=!selected);return selected;},
    getSelectedExportPanelIndexSet:()=>new Set([1]),
    getExportablePanelGroups:()=>[{topIndex:0,indices:[0]},{topIndex:1,indices:[1,2]}],
    flushPendingLivePreview:()=>{},
    serializePostWithElementTypes:()=>JSON.stringify({panels:[{sign:{text:'Excluded'}},{sign:{text:'Selected',__undoType:'Sign'}},{sign:{text:'Stacked'}}]}),
    formHandler:{exportSignAssets:()=>[]},
    flashDownloadActionButton:(...args)=>flashes.push(args),
  });
  for(const name of ['serializeSignJSON','copyJSONFileToClipboard','setDownloadButtonsDisabled','copyJSONSign'])vm.runInContext(declaration('public/js/main.js',name),c);
  vm.runInContext('this.copy=copyJSONSign;',c);
  assert.equal(await c.copy(),true,status.textContent);
  const expectedJSON=await copied[0].text();
  assert.deepEqual(codec.decode(expectedJSON).post.panels,[{sign:{text:'Selected'}},{sign:{text:'Stacked'}}]);
  assert.ok(Object.values(buttons).every(button=>!button.disabled));
  for(mode of ['unsupported','denied','ignored-style']) {
    assert.equal(await c.copy(),true,status.textContent);
    assert.equal(await downloads.at(-1).text(),expectedJSON,'Download fallback retains the same selected editable signs');
    assert.match(status.textContent,/downloaded instead/);
    assert.ok(Object.values(buttons).every(button=>!button.disabled));
  }
  assert.equal(copied.length,1,'Web-only formats must not be mistaken for native file attachments');
  const write=c.navigator.clipboard.write;
  c.navigator.clipboard.write=undefined;
  assert.equal(await c.copy(),true);
  c.navigator.clipboard.write=write;
  assert.equal(downloads.length,4);
  mode='download-failed';
  ClipboardItem.supports=()=>false;
  assert.equal(await c.copy(),false);
  assert.match(status.textContent,/Download blocked/);
  assert.ok(Object.values(buttons).every(button=>!button.disabled));
  selected=false;
  assert.equal(await c.copy(),false);
  assert.equal(copied.length,1);
  assert.equal(downloads.length,4);
  assert.deepEqual(flashes.map(flash=>flash[1]),['Copied','Saved','Saved','Saved','Saved','Failed']);
});

test('live border paint follows late layout and font changes and releases old observers on redraw', () => {
  const frames=[],timers=[],observers=[],paints=[];
  const events=()=>{
    const listeners=new Map();
    return {addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},
      removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn),
      emit:(name,event)=>listeners.get(name)?.forEach(fn=>fn(event))};
  };
  const fonts=events(),document={...events(),fonts};
  const image={...events(),complete:false};
  const sign={},row={},tab={};
  const root={isConnected:true,height:100,querySelectorAll:selector=>selector==='img'?[image]:[sign,row,tab]};
  const c=context({document,window:{requestAnimationFrame:fn=>frames.push(fn),setTimeout:(fn,time)=>timers.push({fn,time})},
    ResizeObserver:class {
      constructor(callback){this.callback=callback;this.targets=[];observers.push(this);}
      observe(target){this.targets.push(target);}
      disconnect(){this.disconnected=true;}
    },refreshDynamicPanelBorders:target=>paints.push({target,height:target.height})});
  vm.runInContext(declaration('public/js/main.js','panelBorderGradientWatches')+declaration('public/js/main.js','schedulePanelBorderGradientUpdate')+'this.schedule=schedulePanelBorderGradientUpdate;',c);
  const flush=()=>{let count=0;while(frames.length){assert.ok(++count<30);frames.shift()();}};
  c.schedule(root);flush();
  timers.filter(timer=>timer.time<=2500).forEach(timer=>timer.fn());
  root.height=141.375;
  if(!observers[0].disconnected)observers[0].callback();
  flush();
  assert.equal(paints.at(-1).height,141.375,'Measurements remain live after slow fonts/images finish');
  assert.ok(observers[0].targets.includes(tab),'Tab sizing can move the sign without resizing its rows');
  const before=paints.length;
  root.height=157.625;
  fonts.emit('loadingdone');image.emit('load');
  document.emit('transitionend',{target:{id:'postContainer'},propertyName:'transform'});
  flush();
  assert.equal(paints.length,before+1,'Concurrent layout changes share one paint pass');
  assert.equal(paints.at(-1).height,157.625);
  const otherPanel={...root,height:180};
  c.schedule(otherPanel);flush();
  assert.notEqual(observers[0].disconnected,true,'Rendering another panel must retain the first panel watcher');
  root.height=170;otherPanel.height=190;
  const bothStart=paints.length;
  fonts.emit('loadingdone');flush();
  assert.deepEqual(paints.slice(bothStart).map(paint=>paint.height).sort((a,b)=>a-b),[170,190],'Each live panel updates independently');
  root.isConnected=false;
  const replacement={...root,isConnected:true,height:200};
  c.schedule(replacement);flush();
  assert.equal(observers[0].disconnected,true);
  assert.notEqual(observers[1].disconnected,true,'Replacing one panel leaves other panel watchers active');
  const oldCount=paints.filter(paint=>paint.target===root).length;
  observers[0].callback();fonts.emit('loadingdone');flush();
  assert.equal(paints.filter(paint=>paint.target===root).length,oldCount,'A redraw releases callbacks that refer to the old DOM');
  assert.ok(paints.slice(-2).some(paint=>paint.target===replacement));
});

test('portable JSON rejects invalid files and unsupported versions before import', () => {
  const {decode} = require('../public/js/SignDocument.js');
  for (const text of ['not json', 'null', '{}', '{"panels":[]}', '{"panels":[null]}', '{"format":"other","post":{"panels":[{"sign":{}}]}}', '{"schemaVersion":999,"post":{"panels":[{"sign":{}}]}}', '{"__proto__":{},"panels":[{"sign":{}}]}', '{"panels":[{"sign":{"subPanels":[null]}}]}']) assert.throws(() => decode(text));
});

test('SVG metadata embeds the shared versioned document and escapes XML text', () => {
  const codec = require('../public/js/SignDocument.js');
  const json = codec.encode({panels:[{sign:{text:'Québec & <West> </metadata> 🚗', padding:0}}]});
  const metadata = codec.svgMetadata(json);
  assert.match(metadata, /^<metadata id="signmaker-document"/);
  assert.match(metadata, /&amp; &lt;West&gt; &lt;\/metadata&gt;/);
  assert.match(metadata, /"schemaVersion": 1/);
  assert.equal((metadata.match(/<\/metadata>/g) || []).length, 1);
  assert.throws(() => codec.svgMetadata('{"schemaVersion":999}'), /version/);
});

test('panel border settings keep precise widths and initialize the outer rim only once', () => {
  const c = context({lib: {colors: {Green: '#005f4d'}}});
  vm.runInContext(read('public/js/ExitTab.js'), c);
  vm.runInContext(read('public/js/Panel.js') + ';this.PanelClass=Panel;', c);
  const PanelClass = c.PanelClass, panel = new PanelClass({});
  assert.equal(panel.borderThickness, 0.18);
  assert.equal(panel.borderColor, 'Inherit');
  assert.equal(panel.outerBorder, false);
  assert.equal(panel.outerBorderThickness, null);
  PanelClass.setBorderThickness(panel, 0.27);
  assert.equal(panel.borderThickness, 0.27);
  panel.newExitTab();
  assert.equal(panel.exitTabs[0].borderThickness, 0.27);
  assert.equal(PanelClass.getExitTabBorderThickness(panel, {}), 0.27);
  assert.equal(PanelClass.getExitTabBorderThickness(panel, {borderThickness: 0}), 0);
  assert.equal(PanelClass.getExitTabBorderThickness({hideBorder: true}, {}), 0);
  PanelClass.setOuterBorderEnabled(panel, true);
  assert.equal(panel.outerBorderThickness, 0.18);
  panel.outerBorderThickness = 0.13;
  PanelClass.setOuterBorderEnabled(panel, false);
  PanelClass.setBorderThickness(panel, 0.31);
  PanelClass.setOuterBorderEnabled(panel, true);
  assert.equal(PanelClass.getOuterBorderThickness(panel), 0.13);
  assert.equal(PanelClass.getOuterBorderThickness({borderThickness: 0.33}), 0.18);
  assert.equal(PanelClass.getOuterBorderThickness({outerBorderThickness: 0}), 0);
  panel.borderColor = '#b82035';
  const document = require('../public/js/SignDocument.js');
  const restored = document.decode(document.encode({panels: [panel]})).post.panels[0];
  assert.equal(restored.borderColor, '#b82035');
  assert.equal(restored.outerBorderThickness, 0.13);
  assert.equal(restored.outerBorder, true);
  PanelClass.defaultBorderThickness = PanelClass.legacyBorderThickness;
  assert.equal(new PanelClass({}).borderThickness, 0.2);
  assert.equal(PanelClass.getOuterBorderThickness(), 0.2);
});

test('inherited panel borders choose the higher-contrast black or white', () => {
  const colors = {Green:[0,95,77],Yellow:[252,207,52],Black:[0,0,0],White:[255,255,255],Gray:[128,128,128]};
  const c = context({resolveCssColorToRgb: value => {
    const [r,g,b] = colors[value]; return {r,g,b,a:1};
  }});
  vm.runInContext(declaration('public/js/main.js','getExitOnlyContrastColor')+'this.contrast=getExitOnlyContrastColor;',c);
  for (const [color, foreground] of [['Green','white'],['Yellow','black'],['Black','white'],['White','black'],['Gray','black']]) {
    assert.equal(c.contrast(color),`var(--${foreground})`);
  }
});

test('outer face colors extend through exterior edges without moving row transitions', () => {
  const borders = require('../public/js/PanelBorders.js');
  assert.deepEqual(borders.extendFill({left: 0, top: 40, width: 200, height: 60}, 200, 100, 5),
    {left: -5, top: 40, width: 210, height: 65});
  assert.deepEqual(borders.extendFill({left: 20, top: 0, width: 80, height: 40}, 200, 100, 5),
    {left: 20, top: -5, width: 80, height: 45});
  const svg = borders.svgForSurfaces([{x: 0, y: 0, width: 200, height: 100,
    corners: [12,12,0,0], color: '#005f4d', regions: [{color: '#fcce34', rect: {left:0, top:40, width:200, height:60}}]}],
    5, {left:-5, top:-5, width:210, height:110});
  assert.doesNotMatch(svg, /evenodd/,'The material is an expanded face, not a hollow border');
  assert.match(svg, /A17 17/);
  assert.match(svg, /y="40" width="210" height="65" fill="#fcce34"/);
  assert.doesNotMatch(svg, /NaN|undefined|<mask/);
});

test('expanded faces stay inside the enlarged layout at every canvas scale', () => {
  for (const scale of [0.5, 1, 2]) {
    const classes = names => ({contains: name => names.includes(name)});
    const rect = (left, top, width, height) => ({left:left*scale, top:top*scale, right:(left+width)*scale, bottom:(top+height)*scale, width:width*scale, height:height*scale});
    const root = {}, rendered = [];
    const panel = {isConnected:true, classList:classes(['panel','round','hasPanelOuterBorder']),
      style:{getPropertyValue: key => key==='--panelOuterBorderWidth' ? '0.25rem' : '#005f4d'},
      getBoundingClientRect:() => rect(0,0,230,180),
      querySelector:selector => selector === ':scope > .panelOuterFace' ? rendered[0] || null : null,
      querySelectorAll: selector => selector==='.panel' ? [] : surfaces,
      prepend:image => rendered.unshift(image)};
    const face = (box, color, css = {}) => ({classList:classes([]), closest:() => panel,
      parentElement:panel, getBoundingClientRect:() => box, querySelectorAll:() => [],
      computed:{display:'block', visibility:'visible', backgroundColor:color, ...css}});
    const sign = face(rect(15,35,200,100),'rgb(0,95,77)',{borderTopLeftRadius:'12px',borderTopRightRadius:'12px',width:'200px',boxSizing:'border-box'});
    const guide = face(rect(15,135,200,40),'rgb(0,95,77)');
    const lane = face(rect(115,135,100,40),'rgb(252,207,52)');
    guide.querySelectorAll = () => [lane];
    const tab = face(rect(135,5,80,30),'rgb(252,207,52)');
    const surfaces = [sign,guide,tab];
    const document = {documentElement:root, createElementNS:(namespace, tagName) => {
      const attributes = {};
      return {tagName,namespaceURI:namespace,style:{}, setAttribute:(key,value)=>attributes[key]=String(value),
        getAttribute:key=>attributes[key],
        remove(){rendered.splice(rendered.indexOf(this),1);}};
    }};
    const c = context({document, getComputedStyle: element => element===root ? {fontSize:'20px'} :
      element===panel ? {width:'230px',boxSizing:'border-box'} : element.computed});
    vm.runInContext(read('public/js/PanelBorders.js')+';this.api=PanelBorders;',c);
    c.api.recordFills(sign,[{color:'rgb(128,0,128)',rect:{left:0,top:40,width:200,height:60}}]);
    c.api.refreshAll(panel);
    assert.equal(rendered.length,1);
    assert.equal(rendered[0].style.left,'10px');
    assert.equal(rendered[0].style.top,'0px');
    assert.equal(rendered[0].style.width,'210px');
    assert.equal(rendered[0].style.height,'180px');
    const body=c.api.bodyBounds(sign);
    assert.equal(body.left,10*scale);
    assert.equal(body.top,30*scale);
    assert.equal(body.width,210*scale);
    assert.equal(body.height,110*scale);
    assert.equal(rendered[0].tagName,'svg');
    assert.equal(rendered[0].getAttribute('preserveAspectRatio'),'none');
    const svg = rendered[0].innerHTML;
    assert.match(svg,/rgb\(128,0,128\)/);
    assert.match(svg,/rgb\(252,207,52\)/);
    assert.equal((svg.match(/clipPath id=/g)||[]).length,3);
    c.api.refreshAll(panel);
    assert.equal(rendered.length,1);
    assert.equal(rendered[0].innerHTML,svg);
    panel.classList = classes(['panel']);
    c.api.refreshAll(panel);
    assert.equal(rendered.length,0);
  }
});

test('fractional row and Exit Only boundaries keep their layout positions under scaling', () => {
  const classes = names => ({contains: name => names.includes(name)});
  const root = {}, rendered = [], panels = [];
  const scaleX = 1.25, scaleY = 1.1;
  const rect = (left, top, width, height) => ({left:23.25+left*scaleX,top:17.75+top*scaleY,
    right:23.25+(left+width)*scaleX,bottom:17.75+(top+height)*scaleY,width:width*scaleX,height:height*scaleY});
  const document = {documentElement:root,createElementNS:(namespace,tagName)=>{
    const attributes={};
    return {namespaceURI:namespace,tagName,style:{},setAttribute:(key,value)=>attributes[key]=String(value),
      getAttribute:key=>attributes[key],remove(){}};
  }};
  const c=context({document,getComputedStyle:element=>element===root?{fontSize:'20px'}:element.computed});
  vm.runInContext(read('public/js/PanelBorders.js')+';this.api=PanelBorders;',c);
  for (let index=0;index<2;index++) {
    const panel={isConnected:true,classList:classes(['panel','round','hasPanelOuterBorder']),
      computed:{width:'230.375px',height:'180.625px',boxSizing:'border-box'},
      style:{getPropertyValue:key=>key==='--panelOuterBorderWidth'?'0.25rem':'#005f4d'},
      getBoundingClientRect:()=>rect(0,0,230.375,180.625),querySelector:()=>rendered[index]||null,
      querySelectorAll:selector=>selector==='.panel'?[]:[sign,guide],prepend:face=>rendered[index]=face};
    const face=(box,color,css={})=>({classList:classes([]),closest:()=>panel,parentElement:panel,
      getBoundingClientRect:()=>box,querySelectorAll:()=>[],
      computed:{display:'block',visibility:'visible',backgroundColor:color,...css}});
    const sign=face(rect(15.125,35.25,200.125,100.125),'#005f4d',
      {width:'200.125px',height:'100.125px',boxSizing:'border-box'});
    const guide=face(rect(15.125,129.375,200.125,40),'#005f4d');
    const lane=face(rect(15.125,129.375,200.125,40),'#fccf34');
    guide.querySelectorAll=()=>[lane];
    c.api.recordFills(sign,[{color:'#62331e',rect:{left:0,top:40.0625,width:200.125,height:60.0625}}]);
    c.api.refreshAll(panel);
    const output=rendered[index];
    assert.equal(output.getAttribute('viewBox'),'10.125 30.25 210.125 144.125');
    assert.equal(output.getAttribute('preserveAspectRatio'),'none','Fractional paint must fill its exact layout viewport');
    assert.match(output.innerHTML,/y="75.313" width="210.125" height="60.063" fill="#62331e"/);
    assert.match(output.innerHTML,/y="129.375" width="210.125" height="45" fill="#fccf34"/);
    const body=c.api.bodyBounds(sign);
    assert.ok(Math.abs(body.top-rect(10.125,30.25,210.125,110.125).top)<1e-8);
    panels.push(panel);
  }
  const ids=rendered.map(face=>face.innerHTML.match(/clipPath id="([^"]+)"/)[1]);
  assert.notEqual(ids[0],ids[1],'Adjacent panels must keep independent clipping geometry');
});

test('connected guide and Exit Only faces extend exposed edges without painting into their shared seam', () => {
  const borders=require('../public/js/PanelBorders.js');
  const main={x:0,y:30,width:200,height:100,corners:[12,12,0,0],color:'#005f4d',regions:[]};
  // The modern band overlaps the bottom of the sign by its existing margin.
  const band={x:0,y:124,width:200,height:40,corners:[0,0,12,12],color:'#fccf34',regions:[]};
  const tab={x:120,y:0,width:80,height:30,corners:[6,6,0,0],color:'#005f4d',regions:[]};
  const surfaces=[main,band,tab];
  assert.deepEqual(borders.exposedEdges(main,surfaces,5),{left:5,top:5,right:5,bottom:0});
  assert.deepEqual(borders.exposedEdges(band,surfaces,5),{left:5,top:0,right:5,bottom:5});
  assert.deepEqual(borders.exposedEdges(tab,surfaces,5),{left:5,top:5,right:5,bottom:0});
  const expanded=borders.extendFill({left:0,top:0,width:200,height:40},200,40,5,borders.exposedEdges(band,surfaces,5));
  assert.deepEqual(expanded,{left:-5,top:0,width:210,height:45});
  const svg=borders.svgForSurfaces(surfaces,5,{left:-5,top:-5,width:210,height:174});
  assert.match(svg,/<path d="M-5 124/,'Yellow material starts at the band, not above its seam');
  assert.doesNotMatch(svg,/M-5 119/);
  const fullTab={...tab,x:0,width:200};
  assert.equal(borders.exposedEdges(main,[main,fullTab],5).top,0,'A full-width attached tab shares the entire top edge');
});

test('sharp panels extend a square material sheet while round panels extend their corner radius', () => {
  const borders=require('../public/js/PanelBorders.js');
  const face={x:5,y:5,width:200,height:100,corners:[12,12,12,12],color:'#005f4d',regions:[]};
  const bounds={left:0,top:0,width:210,height:110};
  const sharp=borders.svgForSurfaces([{...face,roundOuter:false}],5,bounds);
  const round=borders.svgForSurfaces([{...face,roundOuter:true}],5,bounds);
  assert.match(sharp,/M0 0H210A0 0/);
  assert.match(round,/M17 0H193A17 17/);
  const css=read('public/css/signs.css');
  assert.match(css,/\.panel\.hasPanelOuterBorder\s*\{[^}]*padding:\s*var\(--panelOuterBorderWidth/,'Outer material reserves real layout space');
});

test('full-width attached tabs stop at the panel seam instead of extending side borders into it', () => {
  const c=context({window:{getComputedStyle:()=>({paddingBottom:'2px'})}});
  vm.runInContext(declaration('public/js/main.js','applyExitTabAttachedOverlap')+'this.apply=applyExitTabAttachedOverlap;',c);
  for(const width of ['Full','full',' Full '])for(const border of [0,0.1,0.2,0.4])for(const scale of [0.5,1,4]) {
    const element={style:{}};
    c.apply(element,{width,fullBorder:false},border);
    const extraPadding=element.style.paddingBottom?Number(element.style.paddingBottom.match(/\+ ([\d.]+)rem/)[1])*20:0;
    const margin=(parseFloat(element.style.marginBottom)||0)*20;
    const tabBottom=(70.25+extraPadding)*scale;
    const panelTop=tabBottom+margin*scale;
    assert.equal(tabBottom,panelTop,'The tab side border must end exactly where the panel starts');
  }
  for(const width of ['Edge','Narrow','Wide','APL Edge','Out']) {
    const element={style:{}};
    c.apply(element,{width,fullBorder:false},0.2);
    assert.equal(element.style.marginBottom,'-0.62rem','Narrow attached tabs keep their existing overlap');
    assert.equal(element.style.paddingBottom,'calc(2px + 0.62rem)');
  }
  for(const width of ['Full','Edge']) {
    const style={marginBottom:'calc(5px + 0.4rem)',paddingBottom:'2px'};
    const element={style:{...style}};
    c.apply(element,{width,fullBorder:true},0.2);
    assert.deepEqual(element.style,style,'Bottom-bordered tabs retain their separate normal and outer clearance');
  }
  const transparent={style:{}};
  c.apply(transparent,{width:'Edge',fullBorder:false},0.2,true);
  assert.deepEqual(transparent.style,{});
});

test('bottom-bordered exit tabs reserve both exterior material widths while preserving normal gaps', () => {
  const c=context({lib:{colors:{Green:'#005f4d'}}});
  vm.runInContext(read('public/js/Panel.js')+';this.PanelClass=Panel;',c);
  const PanelClass=c.PanelClass, borders=require('../public/js/PanelBorders.js');
  for(const thickness of [0.01,0.1,0.2,0.4]) {
    const panel={outerBorder:true,outerBorderThickness:thickness};
    const extra=PanelClass.getExitTabOuterClearance(panel,{bottomBorder:'4px'});
    assert.equal(extra,thickness*2);
    for(const normalGap of [0,0.25]) {
      const rem=20,material=thickness*rem;
      const tab={x:100,y:0,width:100,height:30};
      const main={x:0,y:30+(normalGap+extra)*rem,width:200,height:100};
      assert.equal(borders.exposedEdges(tab,[tab,main],material).bottom,material,'Tab retains its lower outer material');
      assert.equal(borders.exposedEdges(main,[tab,main],material).top,material,'Panel retains its upper outer material');
      const tabBottom=tab.y+tab.height+material;
      const panelTop=main.y-material;
      assert.ok(Math.abs(panelTop-tabBottom-normalGap*rem)<1e-8,'Existing spacing is retained outside both faces');
    }
  }
  assert.equal(PanelClass.getExitTabOuterClearance({outerBorder:false},{bottomBorder:4}),0);
  assert.equal(PanelClass.getExitTabOuterClearance({outerBorder:true,outerBorderThickness:0},{bottomBorder:4}),0);
  assert.equal(PanelClass.getExitTabOuterClearance({outerBorder:true,outerBorderThickness:0.3},{bottomBorder:0}),0);
  assert.equal(PanelClass.getExitTabOuterClearance({outerBorder:true,outerBorderThickness:0.3},{bottomBorder:4,embedded:true}),0);
  assert.equal(PanelClass.getExitTabOuterClearance({outerBorder:true,borderThickness:0.31},{bottomBorder:4}),0.36);
});

function interfaceScaleFixture(state, {failLocalRead=false, failLocalWrite=false, failCookieWrite=false}={}) {
  const values = new Map();
  const document = {documentElement:{style:{setProperty:(key,value)=>values.set(key,value)}}};
  Object.defineProperty(document,'cookie',{
    get:()=>state.cookie || '',
    set:value=>{if(failCookieWrite)throw Error('Cookies unavailable');state.cookie=value.split(';')[0];}
  });
  const window = {location:{protocol:'https:'},localStorage:{
    getItem:key=>{if(failLocalRead)throw Error('Storage unavailable');return state.local.get(key) ?? null;},
    setItem:(key,value)=>{if(failLocalWrite)throw Error('Storage full');state.local.set(key,value);}
  }};
  const source=read('scripts/index.source.html').match(/<script data-interface-scale>([\s\S]*?)<\/script>/)[1];
  const c=context({document,window});vm.runInContext(source,c);
  return {api:window.SignMakerInterfaceScale,values,window};
}

test('UI scale restores before editor scripts and survives a fresh build without overwriting saved choices', () => {
  const key='signMaker.interfaceUiScale';
  const state={local:new Map([[key,'60']]),cookie:''};
  let visit=interfaceScaleFixture(state);
  assert.equal(visit.values.get('--sm-app-zoom'),'0.6');
  assert.equal(visit.api.getScale(),60);
  visit.api.setScale(80);
  assert.equal(state.local.get(key),'80');
  visit=interfaceScaleFixture(state);
  assert.equal(visit.api.getScale(),80);
  assert.equal(visit.values.get('--sm-app-zoom'),'0.8');
  const fresh={local:new Map(),cookie:''};
  assert.equal(interfaceScaleFixture(fresh).api.getScale(),100);
  assert.equal(fresh.local.size,0,'The default must not overwrite a missing preference');
  const html=read('public/index.html');
  assert.ok(html.indexOf('data-interface-scale')<html.search(/<link[^>]+href="css\//),'Restore scale before loading sign/editor styles');
});

test('UI scale keeps the newest successful preference when either local storage or cookies cannot be written', () => {
  const key='signMaker.interfaceUiScale';
  for (const blocked of [{failLocalWrite:true},{failCookieWrite:true}]) {
    const state={local:new Map([[key,'60']]),cookie:''};
    interfaceScaleFixture(state);
    const visit=interfaceScaleFixture(state,blocked);
    visit.api.setScale(90);
    assert.equal(visit.api.getScale(),90);
    assert.equal(interfaceScaleFixture(state).api.getScale(),90,'Reload must prefer the newer backup');
  }
  const state={local:new Map([[key,'70']]),cookie:''};
  interfaceScaleFixture(state);
  assert.equal(interfaceScaleFixture(state,{failLocalRead:true,failLocalWrite:true}).api.getScale(),70);
  const unavailable=interfaceScaleFixture({local:new Map(),cookie:''},{failLocalRead:true,failLocalWrite:true,failCookieWrite:true});
  unavailable.api.setScale(50);
  const c=context({window:unavailable.window,normalizeInterfaceUIScale:value=>value,getStoredItem:()=>100,STORAGE_KEYS:{interfaceUiScale:key}});
  vm.runInContext(declaration('public/js/form.js','getStoredInterfaceUIScale')+'this.getScale=getStoredInterfaceUIScale;',c);
  assert.equal(c.getScale(),50,'Settings sync must retain the current choice even if all persistence fails');
});

test('open settings stay eight pixels from the final toolbar bounds during UI scale changes', () => {
  for (const position of ['right','top','bottom']) {
    let zoom=1, previousZoom=1, animating=false, stored=100, frameId=0;
    const frames=new Map(), styleValues=new Map();
    const style=()=>({setProperty:(key,value)=>styleValues.set(key,value),getPropertyValue:key=>styleValues.get(key)||''});
    const root={dataset:{configPosition:position},style:{setProperty:(key,value)=>{
      previousZoom=zoom;zoom=Number(value);animating=!root.dataset.interfaceScaleChanging;
    }}};
    const barBounds=()=>{
      const scale=animating?previousZoom:zoom;
      const width=(position==='right'?240:800)*scale,height=(position==='right'?700:80)*scale;
      const left=position==='right'?2400-20-width:(2400-width)/2;
      const top=position==='right'?(1800-height)/2:position==='top'?20:1800-height-20;
      return {left,top,width,height,right:left+width,bottom:top+height};
    };
    const bar={dataset:{position,currentMenu:'appSettingsConfig'},getBoundingClientRect:barBounds};
    const holder={classList:{add(){}},style:style()};
    const modal={style:style(),querySelector:()=>({getBoundingClientRect:()=>({height:32*zoom})}),
      getBoundingClientRect:()=>({width:400*zoom,height:800*zoom})};
    const trigger={getBoundingClientRect:()=>({...barBounds(),left:barBounds().left+100*zoom})};
    const document={documentElement:root,
      getElementById:id=>id==='sMConfigBar'?bar:id==='appSettingsConfig'?trigger:null,
      querySelector:selector=>selector==='.modals'?holder:selector==='.sMModal.appSettingsConfig'?modal:null};
    const window={innerWidth:2400,innerHeight:1800,
      requestAnimationFrame:callback=>{frames.set(++frameId,callback);return frameId;},
      cancelAnimationFrame:id=>frames.delete(id),
      SignMakerInterfaceScale:{setScale:value=>stored=value}};
    const c=context({document,window,getComputedStyle:()=>({fontSize:'20px',getPropertyValue:()=>String(zoom)}),
      INTERFACE_UI_SCALE_MIN:50,INTERFACE_UI_SCALE_MAX:150,INTERFACE_UI_SCALE_STEP:10,INTERFACE_UI_SCALE_DEFAULT:100,
      panelSelectorPopoverIsOpen:()=>false,schedulePanelSelectorPopoverPosition(){}});
    const names=['normalizeInterfaceUIScale','getActualInterfaceUIScale','updateInterfaceUIScaleDisplay',
      'panelStylePopoverIsOpen','positionPanelStylePopover','schedulePanelStylePopoverPosition','applyInterfaceUIScale'];
    vm.runInContext('let panelStylePopoverFrame=0,interfaceScalePositionFrame=0;'+names.map(name=>declaration('public/js/form.js',name)).join('\n')+'this.apply=applyInterfaceUIScale;',c);
    const check=()=>{
      const bounds=barBounds(),left=parseFloat(styleValues.get('left')),top=parseFloat(styleValues.get('top'));
      if(position==='right') {
        assert.equal(bounds.left-left-400*zoom,8);
        assert.equal(top,bounds.top);
      } else if(position==='top') assert.equal(top-bounds.bottom,8);
      else assert.equal(bounds.top-top-800*zoom,8);
    };
    for(const scale of [50,150,70,100]) {
      c.apply(scale,{persist:true});
      assert.equal(stored,scale);
      check();
      for(let pass=0;frames.size&&pass<5;pass++) {
        const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback());
      }
      check();
      assert.equal(root.dataset.interfaceScaleChanging,undefined);
    }
  }
});

test('UI Scale updates the percentage while dragging and commits only on change', () => {
  const { Event, parse: parseDOM } = require('./fixtures/mobile-dom.cjs');
  const tree = parseDOM(read('scripts/index.source.html').split('<body>')[1].split('</body>')[0]);
  const byId = id => tree.querySelector('#' + id);
  const committedScales = [];
  let scale = 100;
  const c = context({
    window: {SignMakerDropdowns: {getAnimationsEnabled: () => true}},
    document: {getElementById: byId, documentElement: tree},
    MutationObserver: class { observe() {} },
  });
  vm.runInContext(read('public/js/Settings22.js'), c);
  c.window.SignMakerSettings22.init({
    getTheme: () => 'dark',
    getScale: () => scale,
    getShrinkSignsForPanels: () => true,
    getToolbar: () => 'right',
    getKeybind: () => 'all',
    getRestore: () => 'restore',
    setScale(value) {
      scale = Number(value);
      committedScales.push(scale);
    },
  });

  const slider = byId('appUiScale');
  const label = byId('appUiScaleValue');
  for (const value of ['90', '80']) {
    slider.value = value;
    slider.dispatchEvent(new Event('input'));
    assert.equal(label.textContent, value + '%');
    assert.equal(scale, 100);
  }
  assert.deepEqual(committedScales, []);
  slider.dispatchEvent(new Event('change'));
  assert.equal(label.textContent, '80%');
  assert.deepEqual(committedScales, [80]);
});

test('row sizing sliders keep live values in sync and reset one property per undoable edit',()=>{
  const {Node,Event,parse:parseDOM}=require('./fixtures/mobile-dom.cjs');
  const tree=parseDOM(read('scripts/index.source.html').split('<body>')[1].split('</body>')[0]);
  const byId=id=>tree.querySelector('#'+id),calls=[];let starts=0,ends=0;
  const c=context({document:{getElementById:byId,querySelectorAll:selector=>tree.querySelectorAll(selector)},exposed:{beginUndoableChange(){starts++;},endUndoableChange(){ends++;}},readForm:options=>calls.push({target:options.target.id,deferred:options.deferHistoryEnd,top:byId('sdBlock_topPaddingVal').value,bottom:byId('sdBlock_bottomPaddingVal').value,width:byId('sdBlock_width').value})});
  vm.runInContext(declaration('public/js/MobileUI.js','syncDeviceInputs')+';syncDeviceInputs(true);',c);
  vm.runInContext(declaration('public/js/form.js','bindBlockSizingControls'),c);vm.runInContext('bindBlockSizingControls();bindBlockSizingControls();',c);
  const fire=(id,type)=>byId(id).dispatchEvent(new Event(type,{bubbles:true}));
  byId('sdBlock_topPadding').value='-1.5';fire('sdBlock_topPadding','input');assert.equal(byId('sdBlock_topPaddingVal').value,'-1.5');assert.equal(calls.at(-1).deferred,true);
  byId('sdBlock_bottomPaddingVal').value='7.5';fire('sdBlock_bottomPaddingVal','input');assert.equal(byId('sdBlock_bottomPadding').value,7.5);
  byId('sdBlock_widthSlider').value='12.25';fire('sdBlock_widthSlider','input');assert.equal(byId('sdBlock_width').value,'12.25');
  const before=calls.length;fire('sdBlock_topPaddingReset','click');assert.equal(calls.length,before+1);assert.equal(calls.at(-1).top,'0');assert.equal(calls.at(-1).bottom,'7.5');assert.equal(calls.at(-1).width,'12.25');
  fire('sdBlock_bottomPaddingReset','click');fire('sdBlock_widthReset','click');assert.equal(calls.at(-1).width,'0');assert.equal(byId('sdBlock_widthSlider').value,'0');assert.deepEqual([starts,ends],[3,3]);
});

test('subpanel tabs use only numbers on mobile and retain desktop captions',()=>{
  const c=context({window:{SignMakerMobile:{active:true}},document:{createElement:tag=>new Element('',tag.toUpperCase())},exposed:{vars:{currentlySelectedSubPanelIndex:1}},handleSubPanelTabDragStart(){},handleSubPanelTabDragEnd(){}});
  vm.runInContext(declaration('public/js/form.js','createSubPanelTab'),c);
  c.args={id:'sub_edit2',label:'Subpanel 2',subPanelIndex:1,deleteLabel:'Delete Subpanel 2'};
  const mobile=vm.runInContext('createSubPanelTab(args)',c);assert.equal(mobile.children[0].textContent,'2');assert.equal(mobile.children[0].dataset.desktopLabel,'Subpanel 2');
  c.window.SignMakerMobile.active=false;assert.equal(vm.runInContext('createSubPanelTab(args)',c).children[0].textContent,'Subpanel 2');
});

test('element selection refreshes its own editor without rebuilding the sign preview',()=>{
  let refreshes=0,redraws=0;const requests=[];
  const c=context({getCurrentSubPanel:()=>({blockElements:{rows:[[{},{}],[{}]]}}),
    clamp:(n,min,max)=>Math.max(min,Math.min(max,n)),currentlySelectedRowIndex:0,currentlySelectedBlockIndex:0,
    formHandler:{updateForm:options=>{refreshes++;requests.push(options);}},redraw:()=>redraws++,flashElementAfterPostTransform(){}});
  vm.runInContext(declaration('public/js/main.js','setSelectedRowAndBlock')+';this.select=setSelectedRowAndBlock;',c);
  for(let i=0;i<200;i++)c.select(i%2,i%2);
  assert.equal(redraws,0);assert.equal(refreshes,200);assert.ok(requests.every(options=>options.elementOnly===true));
  c.select(99,99);assert.equal(c.currentlySelectedRowIndex,1);assert.equal(c.currentlySelectedBlockIndex,0);
});

test('element-only form refresh bypasses inactive menus and retains deferred refresh scope',()=>{
  let selected=0,global=0;
  const c=context({mergeLiveInputActive:false,mergePendingFormRefresh:false,mergePendingFormOptions:null,
    isEditingNumber:()=>false,
    exposed:{getCurrentBlockElem:()=>({})},syncSelectedBlockEditor:()=>selected++,syncPostReference:()=>{global++;throw Error('full refresh');}});
  vm.runInContext(declaration('public/js/form.js','updateForm')+';this.update=updateForm;',c);
  for(let i=0;i<200;i++)c.update({elementOnly:true});assert.equal(selected,200);assert.equal(global,0);
  c.mergeLiveInputActive=true;c.update({elementOnly:true});assert.equal(c.mergePendingFormOptions.elementOnly,true);
  c.mergeLiveInputActive=false;c.update(c.mergePendingFormOptions);assert.equal(selected,201);assert.equal(c.mergePendingFormRefresh,false);
  c.mergeLiveInputActive=true;c.update({elementOnly:true});c.update({});c.update({elementOnly:true});
  assert.equal(c.mergePendingFormOptions.elementOnly,undefined,'A full refresh request wins when scopes are combined');
});

test('element label controls survive value and selection changes but rebuild for structural edits',()=>{
  let clipboard=false;const c=context({subpanelListCache:null,exposed:{hasSubpanelClipboard:()=>clipboard}});
  for(const name of ['rememberSubpanelList','canReuseSubpanelList'])vm.runInContext(declaration('public/js/form.js',name)+`;this.${name}=${name};`,c);
  const control={},list={},a={textContent:'A'},b={textContent:'B'},rows=[[a,b]];
  c.rememberSubpanelList(control,rows,list);assert.equal(c.canReuseSubpanelList(control,rows,list),true);
  for(let i=0;i<200;i++){a.textContent='Edited '+i;a.fontSize=i;assert.equal(c.canReuseSubpanelList(control,rows,list),true);}
  rows[0].reverse();assert.equal(c.canReuseSubpanelList(control,rows,list),false);rows[0].reverse();
  a.label='Renamed';assert.equal(c.canReuseSubpanelList(control,rows,list),false);delete a.label;
  clipboard=true;assert.equal(c.canReuseSubpanelList(control,rows,list),false);clipboard=false;
  rows.push([{}]);assert.equal(c.canReuseSubpanelList(control,rows,list),false);
});

test('warm font-label synchronization performs no option text mutations',()=>{
  const c=context({getUiFontDisplayName:value=>value});vm.runInContext(declaration('public/js/form.js','syncFontSelectOptionLabels')+';this.sync=syncFontSelectOptionLabels;',c);
  let writes=0;const options=Array.from({length:200},(_,i)=>{let text='Font '+i;return {value:text,get textContent(){return text;},set textContent(value){writes++;text=value;}};});
  for(let i=0;i<200;i++)c.sync({options});assert.equal(writes,0,'Repeated selection must not trigger thousands of option mutations');
  options[3].value='Renamed';c.sync({options});assert.equal(writes,1);assert.equal(options[3].textContent,'Renamed');
});

test('font and color synchronization updates active pickers and leaves hidden editors alone',()=>{
  const calls={font:0,color:0,hidden:0};
  const font={active:true,_fontPickerApi:{sync:()=>calls.font++}},color={active:true,_colorPickerApi:{sync:()=>calls.color++}},hidden={active:false,_fontPickerApi:{sync:()=>calls.hidden++},_colorPickerApi:{sync:()=>calls.hidden++}};
  const c=context({document:{querySelectorAll:selector=>selector.includes('fontPicker')?[font,hidden]:[color,hidden]},
    window:{SignMakerEditorRuntime:{isActive:element=>element.active}},cleanupOrphanedColorPickerPanels(){}});
  for(const name of ['syncAllFontPickers','syncAllColorPickers'])vm.runInContext(declaration('public/js/form.js',name)+`;this.${name}=${name};`,c);
  for(let i=0;i<200;i++){c.syncAllFontPickers();c.syncAllColorPickers();}
  assert.deepEqual(calls,{font:200,color:200,hidden:0});
});

test('retained panel groups skip their element renderer while the edited group rebuilds',()=>{
  const c=context({});vm.runInContext(declaration('public/js/main.js','retainedPanelRootAt')+';this.root=retainedPanelRootAt;',c);
  const single={},stack={};const roots=new Map([['0',single],['3,2,4',stack]]);
  assert.equal(c.root(roots,0).node,single);assert.equal(c.root(roots,2).node,stack);assert.equal(c.root(roots,2).lastIndex,4);
  assert.equal(c.root(roots,1),null);assert.equal(c.root(roots,3),null);
  const source=read('public/js/main.js'),start=source.indexOf('const retained = retainedPanelRootAt(panelsToKeep, index);'),end=source.indexOf('const panelElmt = document.createElement("div");',start);
  assert.ok(start>0&&end>start);assert.match(source.slice(start,end),/index = retained\.lastIndex;\s*continue;/);
});

test('the selected-element refresh preserves row nodes and writes only the selected element form',()=>{
  const {Node,parse:parseDOM,Event}=require('./fixtures/mobile-dom.cjs');
  const tree=parseDOM(read('scripts/index.source.html')),byId=id=>tree.querySelector('#'+id);
  for(const select of tree.querySelectorAll('select'))Object.defineProperty(select,'options',{get:()=>select.children.filter(node=>node.tagName==='OPTION')});
  const a={textContent:'Alpha',fontFamily:'Series EM',fontSize:100,backgroundColor:'Inherit',textColor:'Match BG',spacing:0,letterSpacing:0,alignment:'Center',lineHeight:100};
  const b={...a,textContent:'Beta',fontFamily:'Series 5'};const rows=[[a,b]],control={rows,blockProperties:[{topPadding:0,bottomPadding:0,width:0,backgroundColor:'Inherit',borderColor:'Match BG'}]};
  const vars={currentlySelectedRowIndex:0,currentlySelectedBlockIndex:0};let reads=0;const propertySync=[];
  const document={getElementById:byId,querySelector:s=>tree.querySelector(s),querySelectorAll:s=>tree.querySelectorAll(s),createElement:tag=>new Node(tag)};
  const c=context({document,Event,window:{SignMakerBlockProperties:{sync:(element,prefix)=>propertySync.push({element,prefix})}},exposed:{vars,getCurrentSubPanel:()=>({blockElements:control}),getCurrentBlockElem:()=>rows[vars.currentlySelectedRowIndex][vars.currentlySelectedBlockIndex],hasSubpanelClipboard:()=>false},
    Control:{prototype:{blockToClassElems:{getElem:()=> 'ControlTextElement'},blockInternalElements:{ControlTextElement:'sdCtrlText'},blockElements:{ControlTextElement:'Control Text'}}},
    Block:class{},GroupedBlockElement:class{},subpanelListCache:null,subpanelClipboardSelection:{selectedBlocks:new Set()},
    closeSubpanelBlockTypePicker(){},ensureSubpanelClipboardSelectionForRows(){},rowIsFullySelectedForSubpanelClipboard:()=>false,
    getSubpanelBlockSelectionKey:(r,b)=>r+':'+b,isSubpanelClipboardSelectionAllowed:()=>false,createInlineSubpanelBlockTypePicker:()=>new Node('div'),
    normalizeTextBlockEditorValues(){},normalizeUiFontValue:value=>value,bindBlockMarginStepperCommit(){},isUsableLiveInput:()=>true,
    readForm:()=>{reads++;rows[vars.currentlySelectedRowIndex][vars.currentlySelectedBlockIndex].textContent=byId('sdCtrlText_textContent').value;},
    lib:{appendOption:(select,value,settings={})=>{const option=new Node('option');option.value=value;option.textContent=settings.text||value;select.append(option);}}});
  for(const name of ['handleBlockDragStart','handleBlockDragEnd','handleRowDragStart','handleRowDragEnd','handleRowDragEnter','handleRowDragOver','handleRowDragLeave','handleRowDrop','handleRowListDragOver','handleRowListDrop','handleRowListDragLeave'])c[name]=()=>{};
  for(const name of ['canReuseSubpanelList','rememberSubpanelList','syncSubpanelListSelection','updateSelectedBlockEditor'])vm.runInContext(declaration('public/js/form.js',name)+`;this.${name}=${name};`,c);
  c.updateSelectedBlockEditor();const list=byId('sMSPTextList'),row=list.querySelector('.sMControlRow'),blocks=row.querySelectorAll('.textEditorBlock');
  assert.equal(byId('sdCtrlText_textContent').value,'Alpha');
  byId('sdAdvisory_textContent').value='Untouched';
  for(let i=0;i<100;i++){vars.currentlySelectedBlockIndex=i%2;c.updateSelectedBlockEditor();}
  assert.equal(list.querySelector('.sMControlRow'),row);assert.equal(row.querySelectorAll('.textEditorBlock')[0],blocks[0]);
  assert.equal(byId('sdCtrlText_textContent').value,'Beta');assert.equal(byId('sdCtrlText_fontFamily').value,'Series 5');assert.equal(byId('sdAdvisory_textContent').value,'Untouched');
  assert.equal(blocks[0].classList.contains('selected'),false);assert.equal(blocks[1].classList.contains('selected'),true);
  byId('sdCtrlText_textContent').value='Edited Beta';byId('sdCtrlText_textContent').dispatchEvent(new Event('input'));
  assert.equal(reads,1);assert.equal(a.textContent,'Alpha');assert.equal(b.textContent,'Edited Beta');
  assert.equal(propertySync.at(-1).element,b);assert.equal(propertySync.at(-1).prefix,'sdCtrlText');
});

test('mobile live inputs share one animation-frame render while desktop keeps its immediate flush',()=>{
  const source=read('public/js/main.js'),start=source.indexOf('  document.addEventListener("input", event => {',source.indexOf('  let livePreviewInputPending'));
  const registration=source.slice(start,source.indexOf('  }, true);',start)+'  }, true);'.length);
  for(const mobile of [true,false]){
    let input,draws=0,id=0;const frames=new Map(),listeners=new Set();
    const c=context({livePreviewInputPending:false,livePreviewRedrawOptions:null,livePreviewRenderFrame:null,livePreviewInputCleanup:null,
      redraw:()=>draws++,requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:frame=>frames.delete(frame),
      document:{addEventListener:(_,fn)=>input=fn},window:{SignMakerMobile:{active:mobile},addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn)}});
    vm.runInContext(declaration('public/js/main.js','flushPendingLivePreview')+registration,c);
    const event={target:{matches:()=>true}};input(event);c.livePreviewRedrawOptions={};for(const fn of [...listeners])fn(event);
    if(mobile){
      assert.equal(draws,0);assert.equal(frames.size,1);
      for(let i=0;i<10;i++)input({target:{matches:()=>true}});assert.equal(frames.size,1);
      for(const fn of [...frames.values()])fn();assert.equal(draws,1);assert.equal(frames.size,0);assert.equal(listeners.size,0);
    }else{assert.equal(draws,1);assert.equal(frames.size,0);}
  }
});

test('adding a subpanel redraws the changed panel once without a second animation-frame rebuild',()=>{
  let updates=0,undos=0;const draws=[],frames=[];
  const sign={subPanels:[{}],newSubPanel(){this.subPanels.push({});}};
  const c=context({runWithUndo:fn=>{undos++;return fn();},getCurrentPanel:()=>({sign}),currentlySelectedPanelIndex:2,
    currentlySelectedSubPanelIndex:0,currentlySelectedRowIndex:3,currentlySelectedBlockIndex:2,currentlySelectedAPLArrowIndex:1,
    normalizeSelectionForCurrentPost(){},formHandler:{blockHighwayOnlyFeature:()=>false,updateForm(){updates++;}},redraw:options=>draws.push(options),requestAnimationFrame:fn=>frames.push(fn)});
  vm.runInContext(declaration('public/js/main.js','addSubPanel')+';this.add=addSubPanel;',c);c.add();
  assert.equal(sign.subPanels.length,2);assert.equal(c.currentlySelectedSubPanelIndex,1);
  assert.equal(c.currentlySelectedRowIndex,0);assert.equal(c.currentlySelectedBlockIndex,0);
  assert.equal(updates,1);assert.equal(undos,1);assert.equal(draws.length,1);assert.equal(frames.length,0);
  assert.equal(draws[0].preserveOtherPanels,true);assert.equal(draws[0].changedPanelIndex,2);
});

test('trackpad zoom bypasses desktop horizontal-wheel handlers without changing phone scrolling',()=>{
  const source=read('public/js/form.js'),start=source.indexOf('      scrollableElement.addEventListener("wheel", (event) => {');
  const code=source.slice(start,source.indexOf('\n      });',start)+'\n      });'.length);
  let listener;const moves=[];const c=context({window:{SignMakerMobile:{active:false}},scrollCooldown:false,
    scrollableElement:{addEventListener:(_,fn)=>listener=fn,scrollBy:options=>moves.push(options)}});
  vm.runInContext(code,c);
  const fire=options=>{const event={deltaY:60,preventDefault(){this.prevented=true;},...options};listener(event);return event;};
  assert.equal(fire({ctrlKey:true}).prevented,undefined);assert.equal(fire({metaKey:true}).prevented,undefined);assert.equal(moves.length,0);
  assert.equal(fire({}).prevented,true);assert.equal(moves.length,1);
  c.window.SignMakerMobile.active=true;assert.equal(fire({ctrlKey:true}).prevented,true);assert.equal(moves.length,2);
});

test('row range bounds and precision match the desktop baseline while mobile retains its current values',()=>{
  const {parse:parseDOM}=require('./fixtures/mobile-dom.cjs'),tree=parseDOM(read('scripts/index.source.html'));
  const document={getElementById:id=>tree.querySelector('#'+id),querySelectorAll:selector=>tree.querySelectorAll(selector)};
  const c=context({document});vm.runInContext(declaration('public/js/MobileUI.js','syncDeviceInputs')+';this.sync=syncDeviceInputs;',c);
  for(const side of ['top','bottom']){
    const slider=document.getElementById('sdBlock_'+side+'Padding');assert.equal(slider.min,'0');assert.equal(slider.max,'3');assert.equal(slider.step,'.01');
    document.getElementById(slider.id+'Val').value='-2.5';
  }
  c.sync(true);
  for(const side of ['top','bottom']){const slider=document.getElementById('sdBlock_'+side+'Padding');assert.equal(slider.min,'-5');assert.equal(slider.max,'10');assert.equal(slider.step,'0.1');assert.equal(slider.value,'-2.5');}
  c.sync(false);
  for(const side of ['top','bottom']){const slider=document.getElementById('sdBlock_'+side+'Padding');assert.equal(slider.min,'0');assert.equal(slider.max,'3');assert.equal(slider.step,'.01');}
});

test('the post fits horizontal overhangs and tall supports at any preview scale', () => {
  const c = context({clamp:(value,min,max)=>Math.max(min,Math.min(value,max))});
  vm.runInContext(declaration('public/js/main.js','fitPostPreview')+'this.fit=fitPostPreview;',c);
  const viewport = {left:120, top:75, right:900, bottom:610};
  const menu = {...viewport, right:640};
  const zoom = 0.8;
  const originX = 530, originY = 150;
  const normal = {rect:{left:-120,top:-80}, zoom, originX, originY, matrix:{a:1,d:1,e:0,f:0}};
  const bigPost = {left:-185, top:-125, right:855, bottom:1315};
  const project = (bounds, current, next) => {
    const {matrix, rect} = current;
    const pivotX = rect.left + matrix.a * originX * zoom;
    const pivotY = rect.top + matrix.d * originY * zoom;
    const x = value => pivotX + (next.x - matrix.e) * zoom + (value - pivotX) * next.scale / matrix.a;
    const y = value => pivotY + (next.y - matrix.f) * zoom + (value - pivotY) * next.scale / matrix.d;
    return {left:x(bounds.left), top:y(bounds.top), right:x(bounds.right), bottom:y(bounds.bottom)};
  };
  const fits = (inner, outer) => {
    assert.ok(inner.left >= outer.left - 0.01 && inner.top >= outer.top - 0.01);
    assert.ok(inner.right <= outer.right + 0.01 && inner.bottom <= outer.bottom + 0.01);
  };
  const first = c.fit(bigPost, viewport, menu, normal, true);
  const firstRect = project(bigPost, normal, first);
  fits(firstRect, menu);
  assert.ok(first.scale < 0.42, 'a tall post must shrink below the old floor');
  const resized = {matrix:{a:first.scale,d:first.scale,e:first.x,f:first.y}, zoom, originX, originY,
    rect:{left:normal.rect.left + ((1-first.scale)*originX + first.x)*zoom,
      top:normal.rect.top + ((1-first.scale)*originY + first.y)*zoom}};
  const remaining = {...firstRect, right:firstRect.right-90, bottom:firstRect.bottom-110};
  const next = c.fit(remaining, viewport, menu, resized, true);
  fits(project(remaining,resized,next),menu);
  assert.ok(next.scale > first.scale, 'removing a panel frees up preview space');
  const narrowMenu = {...viewport, right:390};
  const preferred = c.fit(bigPost, viewport, narrowMenu, normal, true);
  const disabled = c.fit(bigPost, viewport, narrowMenu, normal, false);
  assert.ok(disabled.scale > preferred.scale);
  fits(project(bigPost,normal,disabled),viewport);
  fits(project(bigPost,normal,c.fit(bigPost,viewport,viewport,normal,true)),viewport);
});

test('Old 0.2 rem borders applies to every new panel, tab, divider and table without changing existing or custom widths', () => {
  const panelSource = read('public/js/Panel.js') + ';this.PanelClass=Panel;';
  const load = saved => {
    const c = context({lib: {colors: {Green: '#005f4d'}}});
    c.window = {localStorage: {getItem: key => key === 'signMaker.oldBorderWidth' ? saved : null}};
    vm.runInContext(read('public/js/ExitTab.js'), c);
    vm.runInContext(panelSource, c);
    vm.runInContext('let current; const getCurrentPanel = () => current;' +
      declaration('public/js/main.js', 'getNewDividerThickness') + declaration('public/js/main.js', 'getNewControlElemOptions') +
      'this.options = (panel, type) => { current = panel; return getNewControlElemOptions(type); };', c);
    return c;
  };
  for (const [saved, setting, width] of [[null, null, 0.18], ['false', false, 0.18], ['true', true, 0.2]]) {
    const c = load(saved), PanelClass = c.PanelClass, panel = new PanelClass({});
    assert.equal(PanelClass.readOldBorderWidthSetting(), setting);
    panel.newExitTab();
    PanelClass.setOuterBorderEnabled(panel, true);
    assert.deepEqual([panel.borderThickness, panel.outerBorderThickness, panel.exitTabs[0].borderThickness], [width, width, width]);
    assert.equal(c.options(panel, 'DividerElement').dividerHeight, width);
    assert.equal(c.options(panel, 'TableElement').dividerThickness, width);
    // A panel already using the standard width follows the setting for additions only.
    const existing = Object.assign(new PanelClass({}), {borderThickness: 0.18});
    existing.newExitTab();
    assert.equal(existing.exitTabs[0].borderThickness, width);
    assert.equal(c.options(existing, 'DividerElement').dividerHeight, width);
    assert.equal(existing.borderThickness, 0.18);
    // Custom widths are matched, and a hidden border still gets a visible divider.
    const custom = Object.assign(new PanelClass({}), {borderThickness: 0.3});
    custom.newExitTab();
    assert.equal(custom.exitTabs[0].borderThickness, 0.3);
    assert.equal(c.options(custom, 'TableElement').dividerThickness, 0.3);
    assert.equal(c.options({borderThickness: 0}, 'DividerElement').dividerHeight, width);
    const template = {panels: [{borderThickness: 0.18, outerBorderThickness: null, exitTabs: [{borderThickness: '0.2', nestedExitTabs: [{borderThickness: 0.35}]}],
      sign: {subPanels: [{blockElements: {rows: [[{dividerHeight: 0.2}, {dividerThickness: 0.18}]]}}]}}, {borderThickness: 0}]};
    PanelClass.applyDefaultLineWidths(template);
    assert.deepEqual(template, {panels: [{borderThickness: width, outerBorderThickness: null, exitTabs: [{borderThickness: width, nestedExitTabs: [{borderThickness: 0.35}]}],
      sign: {subPanels: [{blockElements: {rows: [[{dividerHeight: width}, {dividerThickness: width}]]}}]}}, {borderThickness: 0}]});
  }
});

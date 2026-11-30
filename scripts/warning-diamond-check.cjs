/* Exercise the warning-panel checkbox and real file:// exports in WebKit. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {webkit} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
 const browser = await webkit.launch(process.env.WEBKIT_EXECUTABLE ? {executablePath:process.env.WEBKIT_EXECUTABLE} : {});
 try {
  const page = await browser.newPage({viewport:{width:1400,height:1000}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve('public/index.html')).href);
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true');
  await page.evaluate(() => {
   document.getElementById('closeWelcome')?.click();
   const doc = JSON.parse(app.serializeSignJSON());
   const panel = doc.post.panels[0];
   Object.assign(panel, {color:'Green', borderColor:'White', corner:'Sharp', outerBorder:false});
   panel.sign.padding = '3rem 4rem';
   panel.sign.subPanels[0].blockElements.rows[0][0].textContent = 'WARNING\\nSIGN';
   app.importSignJSON(JSON.stringify(doc));
  });
  const content = page.locator('#panel0 .bE-textElement').first();
  const fontSize = await content.evaluate(node => getComputedStyle(node).fontSize);
  await page.locator('#panelStyleConfig').click();
  await page.locator('label[for="panelWarningDiamond"]').click();
  await page.waitForSelector('.warningDiamondFace');
  assert.deepEqual(await page.evaluate(() => {
    const {warningDiamond, color, borderColor, corner, outerBorder} = app.getPost().panels[0];
    return {warningDiamond, color, borderColor, corner, outerBorder};
  }), {warningDiamond:true, color:'Yellow', borderColor:'Black', corner:'Round', outerBorder:true});
  assert.equal(await page.locator('.warningDiamondFace').isVisible(), true, 'Rounded warning face must not inherit hidden wrapper visibility');
  const geometry = await page.locator('.warningDiamondFace').evaluate(face => {
   const group = face.querySelector('g');
   const sign = face.parentElement.querySelector('.sign');
   const layers = Array.from(group.children);
   const [outer, border, inside] = layers.map(rect => rect.width.baseVal.value);
   return {square:face.viewBox.baseVal.width === face.viewBox.baseVal.height,
     rotated:group.getAttribute('transform') === 'rotate(45)',
     upright:getComputedStyle(sign).transform === 'none',
     rim:outer > border && border > inside,
     round:layers.every(layer => layer.rx.baseVal.value > 0)};
  });
  assert.deepEqual(geometry, {square:true,rotated:true,upright:true,rim:true,round:true});
  assert.equal(await content.evaluate(node => getComputedStyle(node).fontSize), fontSize);
  assert.equal(await content.evaluate(node => getComputedStyle(node.closest('.sign')).overflow), 'visible');
  await page.locator('#exitTabConfig').click();
  assert.match(await page.locator('#shortcutActionNotice').textContent(), /only supported for highway signs/);
  for (const corner of ['Sharp', 'Round']) {
   await page.evaluate(corner => {const doc=JSON.parse(app.serializeSignJSON());doc.post.panels[0].corner=corner;app.importSignJSON(JSON.stringify(doc));}, corner);
   assert.equal(await page.locator('.warningDiamondFace').isVisible(), true, `${corner} face must be visible`);
   assert.equal(await page.locator('.panel.warningDiamond > .panelOuterFace').count(), 0);
   assert.equal(await page.locator('.warningDiamondFace rect').first().evaluate(rect => rect.rx.baseVal.value > 0), corner === 'Round');
  }
  await page.evaluate(() => app.importSignJSON(app.serializeSignJSON()));
  assert.equal(await page.locator('#panelWarningDiamond').isChecked(), true);
  await page.locator('label[for="panelWarningDiamond"]').click();
  assert.equal(await page.locator('.warningDiamondFace').count(), 0);
  await page.evaluate(() => app.undo());
  await page.waitForSelector('.warningDiamondFace');
  await page.evaluate(() => {
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items => {
    const blob = await items[0].getType('image/png');
    window.warningPNG = await new Promise(resolve => {const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob);});
   }}});
  });
  await page.locator('#copySign').click();
  await page.waitForFunction(() => window.warningPNG, null, {timeout:90000});
  const dimensions = await page.evaluate(async () => {
    const image = new Image();
    image.src = window.warningPNG;
    await image.decode();
    const width = image.naturalWidth, height = image.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    const centerX = (width - 1) / 2, centerY = (height - 1) / 2;
    // Sample within the face to exclude the black border from the ink bounds.
    const innerExtent = Math.min(width, height) * 0.41;
    let textTop = height, textBottom = 0;
    for (let y = 0; y < height; y++) {
      const reach = innerExtent - Math.abs(y - centerY);
      for (let x = Math.ceil(centerX - reach); x <= centerX + reach; x++) {
        const i = (y * width + x) * 4;
        if (pixels[i + 3] >= 240 && pixels[i] < 45 && pixels[i + 1] < 45 && pixels[i + 2] < 45) {
          textTop = Math.min(textTop, y);
          textBottom = Math.max(textBottom, y);
        }
      }
    }
    return {width, height, textTop, textBottom, centerY};
  });
  assert.ok(Math.abs(dimensions.width - dimensions.height) <= 4, 'Diamond export must include all four tips');
  assert.ok(dimensions.textTop < dimensions.textBottom);
  assert.ok(Math.abs((dimensions.textTop + dimensions.textBottom) / 2 - dimensions.centerY) <= dimensions.height * 0.015,
    'Unequal text lines stay visually centered in the PNG');
  const png = await page.evaluate(() => window.warningPNG);
  fs.writeFileSync('/tmp/signmaker-warning-export.png', Buffer.from(png.split(',')[1],'base64'));
  await page.locator('#guideArrowConfig').click();
  await page.locator('[data-tab="sMDiagrammatics"]').click();
  await page.getByRole('button', {name:'Y split', exact:true}).click();
  const artwork = await page.locator('.diagrammaticDrawing').evaluate(image => {
    const source = new DOMParser().parseFromString(decodeURIComponent(image.src.split(',')[1]), 'image/svg+xml');
    const fills = [...source.querySelectorAll('.roadPavement path:not([fill="none"])')].map(path => path.getAttribute('fill'));
    const lines = source.querySelectorAll('.roadMarkings, .diagrammaticVisibleLaneLines, .diagrammaticLaneLines, .diagrammaticJointLines').length;
    return {fills, lines};
  });
  assert.ok(artwork.fills.length > 1 && artwork.fills.every(fill => fill === '#000'));
  assert.equal(artwork.lines, 0);
  assert.equal(await page.evaluate(() => app.getPost().panels[0].sign.diagrammatic.roadGraph.roads.some(road => road.lanes > 1)), true);
  assert.deepEqual(errors, []);
  console.log('Passed: checkbox label, square rotated face, upright content, JSON round trip, disable, undo, and PNG export.');
 } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});

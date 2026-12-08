/* Optional Playwright check against a local server serving public/. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const url = process.argv[2] || "http://localhost:8765";
const snapshot = {
  post: {
    polePosition: "Right",
    showPost: false,
    panels: [{
      isVms: true,
      exitTabs: [
        { variant: "Full Left", width: "Edge", position: "Left", number: "", fontSize: 39 },
        { variant: "Full Left", width: "Edge", position: "Right", number: "", fontSize: 18 },
      ],
      sign: {
        padding: "0.3rem 1rem 0.3rem 0.5rem",
        subPanels: [{
          blockElements: {
            rows: [[
              { _elementType: "TollLogoElement", logo: "SunPassNew", logoHeight: 6 },
              { _elementType: "ControlTextElement", textContent: "ONLY", fontSize: 65 },
            ], [
              { _elementType: "ControlTextElement", textContent: "ENTRANCE", fontSize: 65 },
            ]],
            blockProperties: [{ backgroundColor: "Purple", backgroundFullWidth: true }, {}],
          },
        }],
      },
    }],
  },
};

async function layout(page) {
  return page.locator("#panelContainer .signContainer").evaluate(face => {
    const sign = face.querySelector(".sign");
    const content = sign.querySelector(".signContentContainer");
    const css = getComputedStyle(content);
    const signRect = sign.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    return {
      width: face.offsetWidth,
      padding: [css.paddingLeft, css.paddingRight],
      fits: contentRect.left >= signRect.left - 1 && contentRect.right <= signRect.right + 1,
    };
  });
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE });
  try {
    const page = await browser.newPage({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
    });
    await page.addInitScript(saved => {
      const key = "signMaker.autosave.v1";
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(saved));
    }, snapshot);
    let release;
    let pendingLogo = new Promise(resolve => { release = resolve; });
    await page.route("**/SUNPASS-2.svg", async route => {
      await pendingLogo;
      await route.continue();
    });
    const waitForPreview = () => page.waitForFunction(() => {
      const face = document.querySelector("#panelContainer .signContainer");
      const bitmap = document.querySelector("#panelContainer .vmsPanelImage");
      return bitmap?.complete && parseFloat(bitmap.style.width) === face?.offsetWidth;
    });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
    const initial = await layout(page);
    release();
    await waitForPreview();
    const restored = await layout(page);
    assert.ok(restored.width > initial.width, "The panel grows when the logo finishes loading");
    assert.deepEqual(restored.padding, ["10px", "20px"]);
    assert.ok(restored.fits, "The restored face includes both side paddings");

    pendingLogo = new Promise(resolve => { release = resolve; });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
    release();
    await waitForPreview();
    assert.deepEqual(await layout(page), restored);
    await page.evaluate(() => app.exposeToFormHandler.redraw());
    await waitForPreview();
    assert.deepEqual(await layout(page), restored);
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

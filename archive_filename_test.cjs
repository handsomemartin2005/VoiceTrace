// Run with Node, Playwright and a local Chromium browser. Only the built-in demo is used.
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === "win32" ? "msedge" : undefined),
    args: ["--mute-audio"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    const open = async () => {
      await page.goto(pathToFileURL(join(__dirname, "index.html")).href + "#archive");
      await page.waitForSelector(".specs");
    };
    const control = key => page.locator('[data-act="' + key + '"]').first();
    await open();
    const files = [];
    async function save() {
      await page.waitForSelector(".digest [data-act=detail]");
      const [download] = await Promise.all([page.waitForEvent("download"), control("export").click()]);
      const file = download.suggestedFilename();
      const lines = require("node:fs").readFileSync(await download.path(), "utf8").split("\n");
      const track = await page.locator(".albumtop h1").textContent();
      assert.equal(lines[0], track);
      const range = await page.locator(".times").textContent();
      assert.equal(lines[1], range);
      assert.ok(!file.includes(track));
      assert.ok(!/[<>:"/\\|?*]/.test(file));
      assert.ok(file.includes(range.replaceAll(":", "-").replace(" – ", "_")), file);
      files.push(file);
    }
    await control("studio").click();
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await save();
    await control("home").click();
    await control("nextDisc").click();
    await control("studio").click();
    await save();
    const chart = await page.locator(".chart").boundingBox();
    const end = chart.x + 62 + (chart.width - 62) * 0.75;
    await page.mouse.move(end, chart.y + 100);
    await page.mouse.down();
    await page.mouse.move(end - 40, chart.y + 100, { steps: 4 });
    await page.mouse.up();
    await save();
    console.log(files);
    assert.ok(files[0].includes("001") && files[1].includes("002"));
    assert.equal(new Set(files).size, 3);
    assert.deepEqual(errors, []);
    console.log("PASS #161");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });

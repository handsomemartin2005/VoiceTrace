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
    await control("studio").click();
    await page.waitForSelector(".digest [data-act=detail]");
    const times = () => page.locator(".times").textContent();
    const start = page.getByRole("slider", { name: "选区起点" });
    const end = page.getByRole("slider", { name: "选区终点" });
    assert.equal(await start.count(), 1);
    await page.locator(".chart").focus();
    await page.keyboard.press("Tab");
    const active = el => el.evaluate(b => b === document.activeElement);
    assert.ok(await active(start));
    await page.keyboard.press("ArrowRight");
    assert.equal(await times(), "00:15.01 – 00:20.00");
    assert.match(await start.getAttribute("aria-valuetext"), /15\.01/);
    await page.keyboard.press("Tab");
    assert.ok(await active(end));
    await page.keyboard.press("ArrowDown");
    assert.equal(await times(), "00:15.01 – 00:19.99");
    await page.waitForSelector(".digest [data-act=detail]");
    await control("detail").click();
    assert.match(await page.locator("dialog[open]").innerText(), /00:15\.01 – 00:19\.99/);
    await page.keyboard.press("Escape");
    await end.press("Home");
    await end.press("ArrowLeft");
    assert.equal(await times(), "00:15.01 – 00:15.02");
    assert.equal(await start.getAttribute("aria-valuemax"), "15.01");
    assert.equal(await end.getAttribute("aria-valuemin"), "15.02");
    assert.equal(await end.getAttribute("aria-valuenow"), "15.02");
    assert.match(await start.getAttribute("aria-keyshortcuts"), /Home End/);
    await start.press("Home");
    await end.press("End");
    assert.equal(await times(), "00:00.00 – 00:40.00");
    assert.equal(await end.getAttribute("aria-valuemax"), "40.00");
    assert.equal(await start.getAttribute("aria-valuemin"), "0.00");
    await page.locator(".chart").press("ArrowRight");
    assert.equal(await times(), "00:05.00 – 00:10.00");
    await page.waitForSelector(".digest [data-act=detail]");
    await page.evaluate(() => {
      window.regions = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(data, ...rest) {
        if (data.recheck) {
          regions.push([data.first, data.x.length]);
          // The next key must retire even a partially completed check.
          this.dispatchEvent(new MessageEvent("message", { data: { p: .47 } }));
        }
        return post.call(this, data, ...rest);
      };
    });
    const repeat = (edge, key, undo = false) => edge.evaluate((button, [key, undo]) => {
      button.focus();
      regions.length = 0;
      for (let i = 0; i < 30; i++) {
        button.dispatchEvent(new KeyboardEvent("keydown", { key, repeat: i > 0, bubbles: true, cancelable: true }));
      }
      const result = [regions.length, button.getAttribute("aria-valuenow"),
        document.querySelector(".analysis-wait [role=progressbar]")?.getAttribute("aria-valuenow")];
      if (undo) document.querySelector("[data-act=undoSelection]").click();
      return result;
    }, [key, undo]);
    const jobs = () => page.evaluate(() => regions);
    assert.deepEqual(await repeat(start, "ArrowRight"), [1, "5.30", null]);
    assert.ok(await active(start));
    assert.equal(await times(), "00:05.30 – 00:10.00");
    await page.waitForSelector(".digest [data-act=detail]");
    assert.deepEqual(await jobs(), [[80160, 79840], [84800, 75200]]);
    assert.deepEqual(await repeat(end, "ArrowLeft", true), [1, "9.70", null]);
    await page.waitForSelector(".digest [data-act=detail]");
    assert.equal(await times(), "00:05.30 – 00:09.71");
    await page.waitForTimeout(200); // No delayed job from the undone key burst.
    assert.deepEqual(await jobs(), [[84800, 75040], [84800, 70560]]);
    assert.deepEqual(errors, []);
    console.log("PASS #155");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });

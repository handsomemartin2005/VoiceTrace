// Run with Node, Playwright and a local Chromium channel. No microphone or file access.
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
    const url = pathToFileURL(join(__dirname, "index.html")).href;
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(url + "#cover");
    const home = page.locator("#cover");
    const upload = home.getByRole("button", { name: "导入我的录音" });
    const demo = home.getByRole("button", { name: /5 秒示范/ });
    await upload.waitFor();
    assert.equal(await upload.evaluate(el => el === document.activeElement), true);
    for (const [width, height] of [[1366,768], [390,844], [320,568], [844,390], [768,1024]]) {
      await page.setViewportSize({ width, height });
      const fits = await home.evaluate(el => {
        const actions = el.querySelectorAll("button, a");
        return el.scrollWidth <= el.clientWidth + 1 && [...actions].every(button => {
          const box = button.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth + 1 && box.height >= 40 &&
            (innerHeight < 480 || box.bottom <= innerHeight + 1);
        });
      });
      assert(fits, "Home controls at " + width);
    }
    await upload.press("Enter");
    await page.locator("#kind").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#popup").waitFor({ state: "hidden" });
    assert(await home.isVisible());
    await demo.click();
    // The full exercise can also be installed independently of the landing page.
    if (await home.isVisible()) {
      await page.locator("#popup[open]").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("#popup").waitFor({ state: "hidden" });
    } else {
      await page.locator(".chart").waitFor();
      assert.equal(new URL(page.url()).hash, "#studio");
      await page.goBack();
    }
    await home.getByRole("button", { name: "音轨库" }).click();
    await page.locator("#trackQuery").waitFor();
    await page.goBack();
    await upload.click();
    // Silent PCM tests the weak-evidence path and carries no personal media.
    const pcm = Buffer.alloc(44 + 32000 * 2);
    pcm.write("RIFF"); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write("WAVEfmt ", 8);
    pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
    pcm.writeUInt32LE(16000, 24); pcm.writeUInt32LE(32000, 28);
    pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
    pcm.write("data", 36); pcm.writeUInt32LE(pcm.length - 44, 40);
    await page.locator("#choose").setInputFiles({ name: "silence.wav", mimeType: "audio/wav", buffer: pcm });
    await page.locator(".feedback-page").waitFor();
    assert.equal(new URL(page.url()).hash, "#feedback");
    assert.equal(await home.count(), 0);
    assert(!page.url().includes("silence"));
    await page.goBack();
    await home.waitFor();
    assert(!((await home.innerText()).includes("silence.wav")));
    await page.locator("#enterArchive").click();
    await page.locator(".specs").waitFor();
    assert.equal(await page.locator(".identity h1").innerText(), "silence.wav");
    assert.deepEqual(errors, []);
    console.log("PASS #214 home, keyboard, demo, library, local import and back");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

// Offline end-to-end recording test. No microphone or uploaded material.
// Run node archive_quick_record_test.cjs with Playwright and a Chromium browser.
"use strict";
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === "win32" ? "msedge" : undefined),
    args: ["--mute-audio", "--use-fake-device-for-media-stream"],
    chromiumSandbox: process.platform === "win32",
  });
  try {
    const page = await browser.newPage({ viewport: {width: 320, height: 640}, reducedMotion: "reduce" });
    const errors = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push("network request"); return r.abort(); });
    await page.addInitScript(() => {
      // Replace only the device boundary. Use the browser's real MediaRecorder
      // and a silent stream, then let the app decode and analyze the file.
      const mic = window.testMic = { mode: "deny", calls: 0, tracks: [] };
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
        async getUserMedia({ audio }) {
          mic.calls++;
          if (!audio || mic.mode === "deny") throw new DOMException("", "NotAllowedError");
          if (mic.mode === "late") await new Promise(resolve => { mic.grant = resolve; });
          const ctx = mic.ctx ??= new AudioContext();
          await ctx.resume();
          const dest = ctx.createMediaStreamDestination();
          const silent = ctx.createConstantSource();
          silent.offset.value = 0;
          silent.connect(dest);
          silent.start();
          const track = dest.stream.getAudioTracks()[0];
          mic.tracks.push(track);
          return dest.stream;
        }
      }});
    });
    await page.goto(pathToFileURL(join(__dirname, "index.html")).href + "#archive");
    const popup = page.locator("#popup[open]");
    const click = name => popup.getByRole("button", { name, exact: true }).click();
    const open = () => page.locator("header [data-act=import]").click();
    const begin = async () => { await open(); await click("录一段清唱"); };
    const finish = popup.getByRole("button", { name: "结束并分析" });
    const mode = v => page.evaluate(value => { testMic.mode = value; }, v);
    const idle = () => page.waitForFunction(() => testMic.tracks.every(t => t.readyState === "ended"));
    const fits = () => popup.evaluate(d => d.scrollWidth <= d.clientWidth + 1 &&
      [...d.querySelectorAll("button")].every(b => b.scrollWidth <= b.clientWidth + 1));
    const original = await page.locator(".identity h1").innerText();

    await open();
    assert.equal(await page.evaluate(() => testMic.calls), 0);
    await page.locator("#kind").selectOption("mix");
    await click("录一段清唱");
    await popup.getByText(/允许.*麦克风/).waitFor();
    assert(await fits());
    await mode("late");
    await click("重新录音");
    await page.waitForFunction(() => !!testMic.grant);
    await click("取消");
    await mode("ok");
    await begin();
    await finish.waitFor();
    assert(await fits());
    await page.evaluate(() => testMic.grant());
    await page.waitForFunction(() => testMic.tracks.length === 2 && testMic.tracks[1].readyState === "ended");
    assert.equal(await page.evaluate(() => testMic.tracks[0].readyState), "live");
    await page.keyboard.press("Escape");
    await idle();
    assert.equal(await page.locator(".identity h1").innerText(), original);

    await begin();
    await finish.waitFor();
    await page.evaluate(() => testMic.tracks.at(-1).dispatchEvent(new Event("ended")));
    await popup.getByText(/中断/).waitFor();
    await idle();
    await click("导入已有录音");
    await page.locator("#kind").waitFor();
    await click("关闭");
    await begin();
    await finish.waitFor();
    await click("取消");
    await idle();
    await begin();
    await finish.waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await idle();
    await popup.waitFor({ state: "hidden" });

    // Backgrounding an unfinished session still cancels capture.
    await begin();
    await finish.waitFor();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await idle();
    await popup.waitFor({ state: "hidden" });

    // Navigating away, even during stop(), still discards the pending take.
    await begin();
    await popup.getByText("00:01", { exact: true }).waitFor();
    await finish.evaluate(button => {
      button.click();
      window.dispatchEvent(new Event("pagehide"));
    });
    await idle();
    await popup.waitFor({ state: "hidden" });
    assert.equal(await page.locator(".identity h1").innerText(), original);

    await page.setViewportSize({width: 1366, height: 768});
    await begin();
    await finish.waitFor();
    await popup.getByText("00:01", { exact: true }).waitFor();
    await finish.click();
    await idle();
    await popup.waitFor({state: "hidden"});
    await page.locator(".specs").waitFor();
    assert.equal(await page.locator(".identity h1").innerText(), "清唱录音 1");
    assert.match(await page.locator("#interval").innerText(), /^00:00/);
    await page.goto("about:blank");
    await page.goto(pathToFileURL(join(__dirname, "index.html")).href + "#feedback");
    await page.evaluate(() => Object.defineProperty(navigator, "mediaDevices", {value: undefined}));
    await begin();
    await popup.getByText(/此页面无法录音/).waitFor();
    await click("关闭");
    await page.reload();
    await mode("ok");
    await begin();
    await finish.waitFor();
    await popup.getByText("00:01", { exact: true }).waitFor();
    // Hide in the same task, before native dataavailable and stop can run.
    const pending = await finish.evaluate(button => {
      button.click();
      const released = testMic.tracks.every(t => t.readyState === "ended");
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      const open = document.querySelector("#popup").open;
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
      return { released, open };
    });
    assert.deepEqual(pending, { released: true, open: true });
    await idle();
    await popup.waitFor({state: "hidden"});
    assert.equal(await page.locator("body").getAttribute("data-screen"), "feedback");
    await page.getByText("清唱录音 1", { exact: true }).first().waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS quick recording: denial, late grants, cancellation, device loss, pagehide, local analysis and feedback.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

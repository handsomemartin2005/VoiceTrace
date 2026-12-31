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
    const page = await browser.newPage({ viewport: {width: 320, height: 568}, reducedMotion: "reduce" });
    const errors = [];
    page.setDefaultTimeout(20000);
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
    const popup = page.locator("#popup[open]");
    const press = name => popup.getByRole("button", {name, exact:true}).press("Enter");
    const choice = popup.locator("#importTarget input:checked");
    const screen = () => page.locator("body").getAttribute("data-screen");
    const set = value => popup.locator("label:has(input[value=" + value + "])").click();
    const picked = () => choice.getAttribute("value");
    const url = pathToFileURL(join(__dirname, "index.html")).href;
    for (const [entry, target] of [["#startImport", "home"], ["header [data-act=import]", "feedback"]]) {
      await page.goto("about:blank");
      await page.goto(url);
      if (target === "feedback") await page.setViewportSize({width:1366, height:768});
      const open = () => page.locator(entry).click();
      await open();
      const original = await picked();
      assert.notEqual(original, target);
      await choice.press(target === "home" ? "ArrowRight" : "ArrowLeft");
      assert.equal(await picked(), target);
      await press("录一段清唱");
      await popup.locator("[role=alert]").waitFor();
      await press("导入已有录音");
      assert.equal(await picked(), target, "device denial must preserve the actual radio choice");
      assert(await popup.evaluate(d => d.scrollWidth <= d.clientWidth + 1));
      await page.keyboard.press("Escape");
      await open();
      assert.equal(await picked(), original, "a cancelled choice belongs only to its dialog");
      await set(target);
      await popup.locator("#kind").selectOption("mix");
      await press("录一段清唱");
      await popup.locator("[role=alert]").waitFor();
      await page.evaluate(() => { testMic.mode = "ok"; });
      await press("重新录音");
      await popup.locator("#quickFinish").waitFor();
      await page.evaluate(() => testMic.tracks.at(-1).dispatchEvent(new Event("ended")));
      await popup.getByText(/输入中断/).waitFor();
      await press("重新录音");
      await popup.locator(".quickCapture time").filter({hasText:/00:0[2-9]/}).waitFor();
      await press("结束并分析");
      await popup.waitFor({state:"hidden"});
      assert.equal(await screen(), target);
      if (target === "feedback") {
        await page.locator(".result-evidence button").waitFor();
        assert.match(await page.locator(".result-source").innerText(), /清唱录音/);
        assert.doesNotMatch(await page.locator(".local-result").innerText(), /对比两遍|这段有伴奏/);
      } else assert.match(await page.locator(".identity h1").innerText(), /清唱录音/);
      assert(await page.evaluate(() => testMic.calls === 4 && testMic.tracks.every(t => t.readyState === "ended")));
    }
    assert.deepEqual(errors, []);
    console.log("PASS file / mic destination, keyboard, denial, device loss, retry, cancellation and real encoding");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

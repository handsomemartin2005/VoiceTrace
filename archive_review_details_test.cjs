// Run with Node, Playwright and Chromium. Feed synthetic findings to the demo page.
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
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    const open = async (empty = false) => {
      // A hash-only navigation would keep the previous Worker wrapper and selection.
      await page.goto("about:blank");
      await page.goto(pathToFileURL(join(__dirname, "index.html")).href + "#archive");
      await page.waitForSelector(".specs");
      await page.evaluate(none => {
        window.Worker = class extends Worker {
          set onmessage(deliver) {
            super.onmessage = event => {
              const out = event.data.out;
              if (out?.guidance && none) {
                out.eligibility = { ...out.eligibility, referenceRanges: [], reason: "没有足够的连续人声" };
                out.guidance.issues = [];
                out.highs = [];
              } else if (out?.guidance) {
                out.guidance.issues = [
                  { kind: "transition", title: "音色突然变亮或变暗", start: 20, end: 20.4,
                    evidence: "谐波相差 11.1 dB，频谱质心变化 -390 Hz。<em>合成</em>",
                    cause: "元音切换也可能如此", advice: "用同一元音", check: "对比两次" },
                  { kind: "accent", title: "电平突然上升", start: 21, end: 21.7, evidence: "电平增加 6 dB" },
                ];
                out.highs = [440, 523].map((hz, i) => ({ hz, start: 20 + i, end: 20.5 + i,
                  mix: { result: "暂不判断", strength: "待核对", color: "未细分", evidence: hz + " Hz" } }));
                out.limitations = ["合成选段说明"];
              }
              deliver(event);
            };
          }
        };
      }, empty);
      const control = key => page.locator('[data-act="' + key + '"]').first();
      await control("next").click();
      await control("studio").click();
      await page.locator(".digest [data-act=detail]").click();
    };
    await open();
    const panel = page.locator("#popup");
    const rows = panel.locator(".reviewItem");
    const first = rows.first(), second = rows.nth(1);
    assert.equal(await rows.count(), 2);
    assert.doesNotMatch(await panel.innerText(), /谐波|电平|dB|Hz|合成选段说明/);
    assert.match(await first.innerText(), /听.*(声|亮|闷)/);
    assert.match(await second.innerText(), /响|重/);
    assert.match(await first.locator("[data-review]").innerText(), /00:20\.00 – 00:20\.40/);
    assert.equal(await panel.locator("[data-high]:visible").count(), 2);

    const summary = first.locator("summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    for (const text of ["音色突然变亮或变暗", "11.1 dB", "<em>合成</em>", "元音切换", "用同一元音", "对比两次"]) {
      assert.ok((await first.innerText()).includes(text), text);
    }
    assert.doesNotMatch(await second.innerText(), /6 dB/);
    await page.keyboard.press("Space");
    assert.doesNotMatch(await first.innerText(), /11.1 dB/);
    const high = panel.locator(".reviewHigh").first();
    await high.locator("summary").click();
    assert.match(await high.innerText(), /力度 待核对 · 音色 未细分/);
    assert.match(await high.innerText(), /440 Hz/);
    assert.doesNotMatch(await panel.innerText(), /523 Hz/);
    await panel.getByText("查看整段的分析说明").click();
    assert.match(await panel.innerText(), /合成选段说明/);
    const feedback = second.locator("select");
    await feedback.selectOption("位置不准");
    await page.keyboard.press("Escape");
    await page.locator(".digest [data-act=detail]").click();
    assert.equal(await feedback.inputValue(), "位置不准");
    assert.equal(await first.locator("select").inputValue(), "");
    await feedback.selectOption("");
    await page.keyboard.press("Escape");
    await page.locator(".digest [data-act=detail]").click();
    assert.equal(await feedback.inputValue(), "");

    await page.setViewportSize({ width: 320, height: 640 });
    await summary.click();
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok(await first.locator("[data-review],select,summary").evaluateAll(nodes =>
      nodes.every(el => el.getBoundingClientRect().height >= 44)));
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1366, height: 768 });
    await open(true);
    assert.equal(await rows.count(), 0);
    assert.match(await panel.innerText(), /没有足够的连续人声/);
    assert.doesNotMatch(await panel.innerText(), /未能分析|没能分析/);
    assert.deepEqual(errors, []);
    console.log("PASS #225");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });

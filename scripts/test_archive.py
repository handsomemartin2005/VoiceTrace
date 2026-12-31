"""Offline UI smoke test. Run python -B scripts/test_archive.py (Playwright, Chrome or VT_CHANNEL=msedge)."""
from io import BytesIO
from math import pi, sin
import os
from pathlib import Path
import re
from struct import pack
import sys
import wave

from playwright.sync_api import expect, sync_playwright


def recording():
    output = BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, 16000, 0, "NONE", ""))
        audio.writeframes(b"".join(
            pack("<h", int(7400 * sin(2 * pi * 440 * i / 16000)))
            for i in range(8 * 16000)
        ))
    return {"name": "fixture.wav", "mimeType": "audio/wav", "buffer": output.getvalue()}


def exercise(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    page.context.route(re.compile(r"^https?://"), lambda route: route.abort())
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((Path(__file__).resolve().parents[1] / "index.html").as_uri())
    expect(page.locator("#cover")).to_have_count(0)
    expect(page.locator("#startRecord")).to_be_visible()

    def click(action):
        page.locator(f'[data-act="{action}"]:visible').first.click()

    expect(page.locator(".specs")).to_be_visible()
    for width in [320, 390, 768, 1024, 1366]:
        page.set_viewport_size({"width": width, "height": 768})
        for selector in ["header nav", ".paper", ".sheet", ".specs", "footer"]:
            assert page.locator(selector).evaluate("e => e.scrollWidth <= e.clientWidth"), (width, selector)

    click("studio")
    expect(page.locator("body")).to_have_attribute("data-studio-mode", "beginner")
    expect(page.locator('a[href="#classic"]')).to_be_hidden()
    page.locator('[data-layout="pro"]').click()
    expect(page.locator("body")).to_have_attribute("data-studio-mode", "pro")
    with page.expect_popup() as classic:
        page.locator('a[href="#classic"]').click()
    old = classic.value
    old.on("pageerror", lambda error: errors.append(str(error)))
    expect(old).to_have_url(re.compile(r"#classic$"))
    assert old.evaluate("window.opener === null")
    expect(old.locator("#meta")).to_contain_text("16 kHz")
    expect(old.locator("#saveProject")).to_be_visible()
    old.locator("#voiceExamples").click()
    expect(old.locator("#filename")).not_to_contain_text("滑音与颤音")
    old.close()
    click("home")

    click("nextDisc")
    expect(page.locator(".identity h1")).to_have_text("蓝色回声")
    click("sing")
    page.locator('[data-line="4"]').click()
    expect(page.locator("body.running")).to_be_visible()
    click("play")
    expect(page.locator("#tracksub")).to_have_text("已暂停")
    click("library")
    page.locator('.library [data-track="2"]').click()
    expect(page.locator(".identity h1")).to_have_text("林间来信")
    click("import")
    expect(page.locator('#importTarget [value="home"]')).to_be_checked()
    page.locator("#choose").set_input_files(recording())
    expect(page.locator(".identity h1")).to_have_text("fixture.wav")
    expect(page.locator(".specs")).to_be_visible()

    box = page.locator(".waveBox").bounding_box()
    for left, right in [(0, .70), (.25, .99), (.51, .85)]:
        page.mouse.move(box["x"] + box["width"] * left, box["y"] + 10)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * right, box["y"] + 10)
        page.mouse.up()
    expect(page.locator(".specs")).to_be_visible()
    interval = page.locator("#interval").inner_text()
    assert interval.startswith("00:04.0") and " – 00:06.8" in interval, interval
    assert "未能分析" not in page.locator("#notes").inner_text()
    click("save")
    click("prev")
    click("marks")
    page.locator("[data-mark]").click()
    expect(page.locator(".ruler .times")).to_have_text(interval)
    click("more")
    page.locator('[data-view="volume"]').click()
    page.locator('[data-view="pitch"]').click()
    click("studioOnce")
    expect(page.locator("body.running")).to_be_visible()
    # Check the restored position after playback, independent of the speed of the host.
    expect(page.locator("body.running")).to_have_count(0, timeout=8000)
    expect(page.locator("#now")).to_have_text("00:04")
    expect(page.locator(".digest .cap").first).to_be_visible()
    with page.expect_download() as download:
        click("export")
    lines = download.value.path().read_text(encoding="utf-8").splitlines()
    assert lines[:2] == ["fixture.wav", interval], lines[:2]
    assert not errors, errors
    page.close()
    print("PASS classic and archive UI, playback, import, selection, bookmark and export", interval)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(
            channel=os.environ.get("VT_CHANNEL") or "chrome",
            chromium_sandbox=sys.platform == "win32",
            args=["--mute-audio", "--disable-background-networking"],
        )
        try:
            exercise(chrome)
        finally:
            chrome.close()

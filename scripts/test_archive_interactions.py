"""Offline V3 interactions. Run with Python Playwright and Chrome or VT_CHANNEL=msedge."""
import os
from pathlib import Path
import re
import sys

from playwright.sync_api import expect, sync_playwright

URL = (Path(__file__).resolve().parents[1] / "index.html").as_uri()


def desktop(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    page.context.route(re.compile(r"^https?://"), lambda route: route.abort())
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(URL + "#cover")
    el = page.locator

    def press(action):
        el(f'[data-act="{action}"]:visible').first.click()

    def wait_screen(screen):
        expect(el("body")).to_have_attribute("data-screen", screen)
        page.wait_for_function("!document.getAnimations().some(a => a instanceof Animation && "
                               "a.effect.getTiming().iterations === 1 && a.playState === 'running')")

    el("#enterArchive").press("Enter")
    expect(el("#cover")).to_have_count(0)
    expect(el(".specs")).to_be_visible()
    page.goto(URL + "#cover")
    expect(el("#cover")).to_be_visible()
    el("#enterArchive").click()
    wait_screen("home")
    cover = el(".case .labelArt")
    initial = cover.get_attribute("src")
    assert initial
    serial = el(".catalog strong")
    for selector, number, name in [(".s1", "002", "BLUE ECHO"), (".s2", "003", "FOREST LETTER")]:
        el(selector).hover()
        expect(serial).to_have_text(re.compile(number + "$"))
        expect(el(".case .discPrint")).to_contain_text(name)
        expect(cover).not_to_have_attribute("src", initial)
        expect(el(".identity h1")).to_have_text("暮色航线")
        expect(el(".current b")).to_have_text("暮色航线")
        page.mouse.move(0, 0)
        expect(serial).to_have_text(re.compile("001$"))
        expect(cover).to_have_attribute("src", initial)
        expect(el(".identity h1")).to_have_text("暮色航线")

    el(".identity").hover()
    page.mouse.wheel(0, 110)
    wait_screen("studio")
    el(".albumtop").hover()
    page.wait_for_timeout(650)  # Start a second wheel gesture after inertial scrolling.
    page.mouse.wheel(0, -110)
    wait_screen("home")
    press("sing")
    wait_screen("sing")
    line = el(".lyrics .lead")
    other = el('.lyrics [data-line="4"]')
    resting = other.evaluate("n => getComputedStyle(n).filter")
    other.hover()
    expect(other).not_to_have_css("filter", resting)
    expect(line).to_have_attribute("data-line", "3")
    for dy, target in [(-80, "4"), (80, "3")]:
        box = line.bounding_box()
        x, y = box["x"] + 80, box["y"] + 16
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y + dy, steps=7)
        page.mouse.up()
        expect(line).to_have_attribute("data-line", target)
        expect(el("body.running")).to_have_count(0)
        wait_screen("sing")
    line.hover()
    page.mouse.wheel(0, 100)
    expect(line).to_have_attribute("data-line", "4")
    press("settings")
    el("#prefMotion").check()
    el("#prefSize").select_option("large")
    el("#prefRate").select_option("1.25")
    press("close")
    expect(el("#rate")).to_have_value("1.25")
    expect(el("body")).to_have_attribute("data-lyric-size", "large")
    press("cover")
    wait_screen("home")
    expect(el("body")).to_have_class(re.compile(r"\bquiet\b"))
    expect(el(".case .labelArt")).to_have_css("animation-name", "none")

    # Seek near the end but let the real Web Audio source finish, including at queue end.
    def finish():
        el("#progress").evaluate("""p => {
            p.value = p.max - 0.35;
            p.dispatchEvent(new Event('input', {bubbles: true}));
        }""")
        page.wait_for_function("document.querySelector('#progress').valueAsNumber < 2")

    press("queue")
    expect(el('.queueList [aria-current="true"]')).to_contain_text("暮色航线")
    el('[data-queue="0"]').click()
    expect(el("body.running")).to_have_count(1)
    finish()
    expect(el(".identity h1")).to_have_text("蓝色回声")
    press("order")
    expect(el(".toast")).to_contain_text("单曲循环")
    finish()
    expect(el(".identity h1")).to_have_text("蓝色回声")
    expect(el("body.running")).to_have_count(1)
    press("order")
    expect(el(".toast")).to_contain_text("随机播放")
    finish()
    expect(el(".identity h1")).not_to_have_text("蓝色回声")
    press("order")
    expect(el(".toast")).to_contain_text("顺序播放")
    press("queue")
    el('[data-queue="2"]').click()
    finish()
    expect(el("body.running")).to_have_count(0)
    assert not errors, errors
    page.close()


def touch(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page.context.route(re.compile(r"^https?://"), lambda route: route.abort())
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(URL + "#sing")
    session = page.context.new_cdp_session(page)
    line = page.locator(".lyrics .lead")

    def swipe(dx, dy):
        box = line.bounding_box()
        x, y = box["x"] + 150, box["y"] + 30
        for i in range(10):
            session.send("Input.dispatchTouchEvent", {
                "type": "touchMove" if i else "touchStart",
                "touchPoints": [{"x": x + i * dx / 9, "y": y + i * dy / 9}],
            })
        session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    expect(line).to_have_attribute("data-line", "3")
    swipe(0, -84)
    expect(line).to_have_attribute("data-line", "4")
    swipe(0, 84)
    expect(line).to_have_attribute("data-line", "3")
    swipe(-86, 0)
    expect(page.locator(".library")).to_be_visible()
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            channel=os.environ.get("VT_CHANNEL") or "chrome",
            chromium_sandbox=sys.platform == "win32",
            args=["--mute-audio", "--disable-background-networking"],
        )
        try:
            desktop(browser)
            touch(browser)
        finally:
            browser.close()
    print("PASS cover, sleeves, scrolling, lyrics, preferences, playlist modes and touch gestures")

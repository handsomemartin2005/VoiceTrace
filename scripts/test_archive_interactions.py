"""Offline V3 interactions. Run with Python Playwright and Chrome."""
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

URL = (Path(__file__).resolve().parents[1] / "index.html").as_uri()


def desktop(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(URL)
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
    press("cover")
    expect(el("#cover")).to_be_visible()
    el("#enterArchive").click()
    wait_screen("home")
    for selector, name in [(".s1", "蓝色回声"), (".s2", "林间来信")]:
        el(selector).hover()
        peek = el(selector + " .peek")
        expect(peek).to_have_css("opacity", "1")
        expect(peek).to_contain_text(name)
        page.mouse.move(0, 0)
        expect(peek).to_have_css("opacity", "0")
        expect(el("h1")).to_have_text("暮色航线")

    el(".identity").hover()
    page.mouse.wheel(0, 110)
    wait_screen("studio")
    page.mouse.move(900, 120)
    page.wait_for_timeout(650)  # Start a second wheel gesture after inertial scrolling.
    page.mouse.wheel(0, -110)
    wait_screen("home")
    press("sing")
    wait_screen("sing")
    line = el(".lyrics .lead")
    other = el('.lyrics [data-line="4"]')
    resting = other.evaluate("n => getComputedStyle(n).color")
    other.hover()
    expect(other).not_to_have_css("color", resting)
    assert line.evaluate("n => getComputedStyle(n).color") != other.evaluate("n => getComputedStyle(n).color")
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
    expect(el(".stamp")).to_have_css("animation-name", "none")
    el("#enterArchive").click()

    # Seek near the end but let the real Web Audio source finish, including at queue end.
    def finish():
        el("#progress").evaluate("""p => {
            p.value = p.max - 0.35;
            p.dispatchEvent(new Event('input', {bubbles: true}));
        }""")
        page.wait_for_function("document.querySelector('#progress').valueAsNumber < 2")

    press("queue")
    expect(el('[aria-current="true"]')).to_contain_text("暮色航线")
    el('[data-queue="0"]').click()
    expect(el("body.running")).to_have_count(1)
    finish()
    expect(el("h1")).to_have_text("蓝色回声")
    press("order")
    expect(el(".toast")).to_contain_text("单曲循环")
    finish()
    expect(el("h1")).to_have_text("蓝色回声")
    expect(el("body.running")).to_have_count(1)
    press("order")
    expect(el(".toast")).to_contain_text("随机播放")
    finish()
    expect(el("h1")).not_to_have_text("蓝色回声")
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

    swipe(0, -84)
    expect(line).to_have_attribute("data-line", "4")
    swipe(0, 84)
    expect(line).to_have_attribute("data-line", "3")
    swipe(-86, 0)
    expect(page.locator(".library")).to_be_visible()
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        try:
            desktop(browser)
            touch(browser)
        finally:
            browser.close()
    print("PASS cover, sleeves, scrolling, lyrics, preferences, playlist modes and touch gestures")

#!/usr/bin/env python3
"""Measure sub-row movement in native frames and test live Pi interaction."""
import json
import struct
import subprocess as sp
import sys
import time
from lab import Lab, ROOT, wait


def check(lab):
    def shot(name):
        lab.shot(name + ".png")
        return lab.home / (name + ".png")

    def ready():
        shot("layout")
        state = lab.probe()
        return state if state["live"] and state["height"] > 100 and state["count"] else None

    def keys(*sequence):
        lab.run("hc", "keys", lab.terminal, *sequence)

    start = wait(ready)
    assert start["follow"] and start["max"] > 100
    assert not lab.status()["overlays"]
    if "--demo" in sys.argv:
        record(lab)
    original = shot("start")
    width = struct.unpack(">I", original.read_bytes()[16:20])[0]
    scale = width / lab.info["width"]
    assert scale in [1, 2], scale
    # Restrict the comparison to text inside the moving region. The title
    # bar and bottom dock must not contribute to the best match.
    w = int(450 * scale)
    h = int((start["height"] - 60) * scale)
    def pixels(path):
        return sp.check_output(["magick", str(path), "-crop", f"{w}x{h}+{int(14*scale)}+{int(60*scale)}",
                                "-depth", "8", "gray:-"])
    pointer = "--pointer" in sys.argv
    center = lab.info["width"] // 2
    # The fixture has a 44-point tab bar. Aim inside the actual editor row,
    # excluding the top border, padding and footer.
    editor_y = 44 + start["height"] + 57

    def seven_points(region, before, position, y):
        if pointer:
            lab.pointer(center, y, 7)
        elif region == "composer":
            assert lab.probe(-7, composer=True)["terminal"] == lab.terminal
        else:
            lab.probe(-7)
        time.sleep(.1)
        state = lab.probe()
        assert state["y"] == position - 7 and not state["follow"], (region, position, state)
        a = pixels(before)
        b = pixels(shot("seven-" + region))
        span = w * (h - int(start["line"] * scale))
        def errors(offset):
            return sum(x != y for x, y in zip(a[:span:11], b[offset*w:offset*w+span:11]))
        matches = [errors(i) for i in range(int(start["line"] * scale))]
        best = matches.index(min(matches))
        assert best == 7 * scale and matches[best] < matches[0] * .1, (region, matches)
        print(f'{region}: {best} captured pixels for 7 points on a {start["line"]} point row', flush=True)
        return state

    shifted = seven_points("chat", original, start["y"], 44 + start["height"] / 2)
    keys(*"draft")
    wait(lambda: "draft" in lab.screen())
    assert lab.probe()["y"] == shifted["y"]
    moved = seven_points("composer", shot("draft"), shifted["y"], editor_y)
    assert "draft" in lab.screen()
    if pointer:
        # A click near the start must still reposition Pi's caret.
        lab.pointer(34, editor_y, "click")
        keys("x")
        wait(lambda: "drxaft" in lab.screen())
        keys("backspace", "end")
        wait(lambda: "draft" in lab.screen())
        for _ in range(4):
            lab.key("shift-enter")
            keys("z")
        wait(lambda: lab.probe()["height"] < start["height"] - 60)
        expanded = lab.probe()
        assert expanded["y"] == moved["y"]
        flick = [2, 5, 9, 8, 6, 4, 3, 2, 1]
        lab.pointer(center, 44 + expanded["height"] + 72, *flick)
        lab.pointer(center, 685, -5, -2)
        time.sleep(.15)
        assert lab.probe()["y"] == moved["y"] - sum(flick) + 7
        assert "draft\nz\nz\nz\nz" in lab.screen()
        shot("expanded")
        keys(*(["backspace"] * 8))
        wait(lambda: lab.probe()["height"] == start["height"])
        print("Caret, multiline draft, flick and footer reversal passed", flush=True)
    keys(*(["backspace"] * 5))
    wait(lambda: "draft" not in lab.screen())
    lab.key("ctrl-end")
    wait(lambda: lab.probe()["follow"])
    lab.key("pageup")
    wait(lambda: lab.probe()["y"] < shifted["y"])
    before = lab.probe()
    shot("page")
    keys(*"stream", "enter")
    wait(lambda: lab.probe()["count"] >= before["count"] + 30)
    time.sleep(.3)
    after = lab.probe()
    assert after["y"] == before["y"] and not after["follow"], after
    lab.key("ctrl-end")
    wait(lambda: lab.probe()["follow"])
    keys(*"stream", "enter")
    wait(lambda: lab.probe()["count"] >= after["count"] + 30)
    time.sleep(.3)
    live = lab.probe()
    assert live["y"] == live["max"] and live["follow"]
    shot("live")
    lab.key("ctrl-shift-f")
    wait(lambda: not lab.probe()["live"])
    shot("search")
    lab.key("escape")
    wait(ready)
    tab = lab.status()["tab"]
    other = json.loads(lab.do("tab.new", name="Shell", folder=str(lab.home),
                              argv=["/bin/zsh", "-fc", "echo Shell; sleep 60"]))
    try:
        wait(lambda: not lab.probe()["live"])
        shot("shell")
        assert "Shell" in lab.run("hc", "read", other["terminal"])
        lab.do("tab.select", id=tab)
        wait(ready)
    finally:
        lab.run("hc", "kill", other["terminal"], check=False)
    keys(*"/glide", "space", *"off", "enter")
    wait(lambda: not lab.probe()["live"])
    keys(*"/glide", "space", *"on", "enter")
    wait(ready)
    assert not lab.status()["overlays"]
    lab.verify()
    print("Draft, paging, live updates, anchoring, follow, search, shell and toggles passed")


def record(lab):
    """Capture the reference screenshots and a short pair of flicks."""
    from demo import record_flicks

    mode = lab.info["mode"]
    # The same position in each appearance shows a prompt, code and output.
    lab.probe(-1014)
    time.sleep(.15)
    lab.shot("example.png")
    screenshot = ROOT / "docs" / f"{mode}.png"
    sp.run(["magick", str(lab.home / "example.png"), "-resize", "1100x>", "-strip",
            str(screenshot)], check=True)
    lab.probe(1014)
    if mode == "dark":
        record_flicks(lab)


if __name__ == "__main__":
    for mode, width in [("dark", 980), ("light", 760)]:
        lab = Lab(create=True)
        try:
            lab.open(mode, width)
            check(lab)
        finally:
            lab.close()

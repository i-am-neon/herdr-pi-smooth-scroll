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
    a = pixels(original)
    shifted = lab.probe(-7)
    assert shifted["y"] == start["y"] - 7 and not shifted["follow"]
    time.sleep(.1)
    b = pixels(shot("seven"))
    span = w * (h - int(start["line"] * scale))
    def errors(offset):
        return sum(x != y for x, y in zip(a[:span:11], b[offset*w:offset*w+span:11]))
    matches = [errors(i) for i in range(int(start["line"] * scale))]
    best = matches.index(min(matches))
    assert best == 7 * scale and matches[best] < matches[0] * .1, matches
    print(f'{best} captured pixels for 7 points on a {start["line"]} point row', flush=True)
    keys(*"draft")
    wait(lambda: "draft" in lab.screen())
    assert lab.probe()["y"] == shifted["y"]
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
    """Replay small signed pixel deltas. Use only native window captures."""
    import math
    mode = lab.info["mode"]
    folder = lab.home / "movie"
    folder.mkdir()
    # The same position in each appearance shows a prompt, code and output.
    lab.probe(-1014)
    time.sleep(.15)
    lab.shot("example.png")
    screenshot = ROOT / ("preview.png" if mode == "dark" else "docs/light.png")
    sp.run(["magick", str(lab.home / "example.png"), "-resize", "1100x>", "-strip",
            str(screenshot)], check=True)
    lab.probe(1014)
    if mode != "dark":
        return
    frames = []
    previous = 0
    for i in range(73):
        distance = round(520 * (1 - math.cos(math.pi * i / 72)))
        state = lab.probe(previous - distance)
        assert abs(state["max"] - state["y"] - distance) < .1, state
        previous = distance
        name = f"step-{i:03}.png"
        lab.shot(str(folder / name))
        frames.append(name)
    lab.probe(previous)
    sequence = [frames[0]] * 12 + frames + [frames[-1]] * 20 + frames[::-1]
    for i, name in enumerate(sequence):
        (folder / f"frame-{i:03}.png").symlink_to(name)
    sp.run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", "30", "-i", "frame-%03d.png",
            "-filter_complex", "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];"
            "[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", str(ROOT / "docs/glide.gif")],
           cwd=folder, check=True)


if __name__ == "__main__":
    for mode, width in [("dark", 980), ("light", 760)]:
        lab = Lab(create=True)
        try:
            lab.open(mode, width)
            check(lab)
        finally:
            lab.close()

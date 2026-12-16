#!/usr/bin/env python3
"""Test both renderers in isolated Herdr windows. Optionally record README assets."""
import subprocess as sp
import sys
import time

from lab import Lab, ROOT, wait


def pixels(path):
    return sp.check_output(["magick", str(path), "-resize", "256x", "-depth", "8", "gray:-"])


def capture(lab, name):
    path = lab.home / name
    lab.shot(name)
    values = pixels(path)
    assert max(values) - min(values) > 75, "Blank capture"
    return values


def check(lab):
    lab.shot("start.png")
    time.sleep(0.4)
    assert "7.5 km mapped" in lab.screen()
    first = lab.frames()[-1]
    assert first["end"] and first["top"] > first["rows"]
    start = capture(lab, "start.png")

    def measure(action, distance):
        before = lab.frames()
        action()
        dest = before[-1]["top"] + distance
        wait(lambda: lab.frames()[-1]["top"] == dest, 3)
        time.sleep(0.18)
        frames = lab.frames()[len(before):]
        assert len(frames) >= 3, frames
        positions = [item["top"] for item in frames]
        assert positions == sorted(set(positions), reverse=distance < 0), positions
        assert positions[-1] == dest
        print(f"{distance:+} rows in {len(frames)} positions, "
              f"{frames[-1]['ms'] - frames[0]['ms']:.0f} ms", flush=True)

    measure(lambda: lab.key("pageup"), 4 - first["rows"])
    assert capture(lab, "page.png") != start
    measure(lambda: lab.wheel(-36), -36)
    measure(lambda: lab.wheel(12), 12)
    top = lab.frames()[-1]["top"]
    assert "Offline demo" in lab.screen()

    lab.key("ctrl-shift-y")
    wait(lambda: lab.status()["overlays"] == ["glide"])
    time.sleep(0.5)
    # A covered window may only lay out on a shot. Probe after layout.
    lab.shot("layout.png")
    time.sleep(0.15)
    reader = capture(lab, "reader.png")
    state = lab.probe()
    assert state["height"] > 0 and state["count"] == first["top"] + first["rows"], state
    row = state["content"] / state["count"]
    assert abs(state["y"] / row - top) <= 0.51, state
    assert not (lab.home / ".pi/glide" / (lab.terminal + ".sock")).exists()

    def navigate(key):
        lab.probe(key)
        image = capture(lab, key + ".png")
        return lab.probe(), image

    down, moved = navigate("down")
    assert abs(down["y"] - state["y"] - row) < 1 and moved != reader, down
    home, beginning = navigate("home")
    assert home["y"] == 0 and beginning != moved
    page, _ = navigate("pagedown")
    assert 0 < page["y"] <= page["height"], page
    end, latest = navigate("end")
    assert abs(end["content"] - end["height"] - end["y"]) < 1 and latest != beginning
    print(f'Reader · {state["count"]} lines, {row:g} px per row, '
          f'opened at {state["y"]/row:.2f} for line {top}', flush=True)
    lab.do("overlay.close")
    wait(lambda: not lab.status()["overlays"])
    assert lab.frames()[-1]["top"] == top
    lab.key("ctrl-end")
    wait(lambda: lab.frames()[-1]["end"])
    assert lab.frames()[-1]["top"] == first["top"]
    assert "7.5 km mapped" in lab.screen()
    lab.verify()


def check_toggle(lab):
    for option in ["off", "on"]:
        lab.run("hc", "keys", lab.terminal, *"/glide", "space", *option, "enter")
        time.sleep(0.4)
        before = lab.frames()
        lab.wheel(-10)
        wait(lambda: lab.frames()[-1]["top"] == before[-1]["top"] - 10, 3)
        time.sleep(0.15)
        count = len(lab.frames()) - len(before)
        assert (count == 1 if option == "off" else count >= 3), (option, count)
        print(f"/glide {option} · 10 rows in {count} position{'s' if count != 1 else ''}")
    lab.verify()


def record(lab):
    # Step the real terminal a row at a time so slow PNG capture never drops
    # positions. Playback is illustrative. The timing test above runs live.
    base = lab.frames()[-1]["top"]
    folder = lab.home / "movie"
    folder.mkdir()
    frames = []
    def add(repeats=1):
        name = f"{len(frames):03}.png"
        lab.shot(str(folder / name))
        frames.extend([name] * repeats)
    add(16)
    for direction in [-1, 1]:
        for _ in range(47):
            base += direction
            lab.wheel(direction)
            wait(lambda: lab.frames()[-1]["top"] == base, 2)
            time.sleep(0.06)
            add()
        if direction < 0:
            frames.extend([frames[-1]] * 12)
            lab.key("ctrl-shift-y")
            wait(lambda: lab.status()["overlays"] == ["glide"])
            time.sleep(0.5)
            lab.shot("layout.png")
            time.sleep(0.2)
            add(28)
            lab.do("overlay.close")
            time.sleep(0.25)
            add(8)
    lab.verify()
    assert lab.frames()[-1]["end"]
    for i, name in enumerate(frames):
        (folder / f"frame-{i:03}.png").symlink_to(name)
    sp.run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", "25", "-i", "frame-%03d.png",
            "-filter_complex", "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];"
            "[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", str(ROOT / "docs/glide.gif")],
           cwd=folder, check=True)


if __name__ == "__main__":
    for mode, width in [("dark", 980), ("light", 760)]:
        lab = Lab(create=True)
        try:
            lab.open(mode, width)
            check(lab)
            if "--demo" in sys.argv:
                sp.run(["magick", str(lab.home / "reader.png"), "-resize", "1100x>", "-strip",
                        str(ROOT / f"docs/{mode}.png")], check=True)
                if mode == "dark":
                    record(lab)
            check_toggle(lab)
        finally:
            lab.close()

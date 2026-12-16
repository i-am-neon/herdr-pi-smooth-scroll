"""Capture native Pi scroll positions and verify the encoded README loop."""
from itertools import accumulate
import json
import math
from pathlib import Path
import shutil
import subprocess as sp

GIF = Path(__file__).resolve().parents[1] / "docs/glide.gif"
FPS = 50  # Each frame is exactly two GIF clock ticks.
TRAVEL = 147  # Seven 21-point rows.


def positions():
    # Accelerate for 120 ms, then let velocity decay for a second. Sample
    # halfway through each frame and round cumulative travel to Retina pixels.
    speeds = [math.sin((i + .5) * math.pi / 12) for i in range(6)]
    speeds += [math.exp(-(i + .5) / 18) for i in range(50)]
    scale = TRAVEL / sum(speeds)
    path = [round(x * scale * 2) / 2 for x in accumulate(speeds, initial=0)]
    path += [TRAVEL] * 3
    # Flick again on the return so both directions end in a glide.
    return path + [TRAVEL - x for x in path]


def record_flicks(lab):
    folder = lab.home / "movie"
    folder.mkdir()
    previous = 0
    for i, offset in enumerate(positions()):
        distance = 234 + offset  # Keep the same user prompt in view throughout.
        frame = folder / f"frame-{i:03}.png"
        if distance == previous:
            frame.symlink_to(f"frame-{i-1:03}.png")
            continue
        state = lab.probe(previous - distance)
        assert abs(state["max"] - state["y"] - distance) < .1, state
        lab.shot(str(frame))
        previous = distance
    lab.probe(previous)
    movie = folder / "glide.gif"
    sp.run(["ffmpeg", "-v", "error", "-framerate", str(FPS), "-i", "frame-%03d.png",
            "-filter_complex", f"scale={lab.info['width']}:-1:flags=lanczos,split[a][b];"
            "[a]palettegen[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
            "-loop", "0", str(movie)], cwd=folder, check=True)
    verify_gif(movie)
    shutil.copyfile(movie, GIF)


def verify_gif(movie):
    """Measure actual GIF timings and the displacement of the blue prompt."""
    details = json.loads(sp.check_output([
        "ffprobe", "-v", "error", "-show_entries", "stream=height:frame=pts_time,duration_time",
        "-of", "json", str(movie)]))
    expected = positions()
    assert len(details["frames"]) == len(expected)
    for i, frame in enumerate(details["frames"]):
        assert float(frame["pts_time"]) == i / FPS and float(frame["duration_time"]) == 1 / FPS, frame

    # The right margin crosses the prompt's blue background but no text.
    # Measure it after palette conversion so a stale capture or skip fails.
    column = sp.check_output(["ffmpeg", "-v", "error", "-i", str(movie),
                              "-vf", "crop=1:ih:iw-50:0", "-fps_mode", "passthrough",
                              "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
    stride = details["streams"][0]["height"] * 3
    assert len(column) == stride * len(expected)
    tops = []
    for start in range(0, len(column), stride):
        pixels = column[start:start + stride]
        blue = [y for y in range(44, 350) if pixels[3*y + 2] - pixels[3*y] > 24]
        assert 61 <= len(blue) <= 65, (len(tops), blue)
        tops.append(blue[0])
    for i, offset in enumerate(expected):
        assert abs(tops[i] - tops[0] - offset) <= 1, (i, tops[i], offset)
    peak = max(abs(a - b) for a, b in zip(tops, tops[1:] + tops[:1]))
    assert peak <= 8 and tops[0] == tops[-1], peak
    print(f"GIF verified at {FPS} fps, {len(tops)/FPS:.2f} s, "
          f"{max(tops)-min(tops)} px travel, {peak} px max step")


if __name__ == "__main__":
    verify_gif(GIF)

#!/usr/bin/env python3
"""Launch and inspect a separate Herdr window with an offline Pi session."""
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
ANCHOR = ROOT / ".lab"


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2) + "\n")


def wait(test, seconds=10):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        result = test()
        if result:
            return result
        time.sleep(0.1)
    raise RuntimeError("Timed out waiting for " + test.__name__)


def session(home):
    records = []
    def record(**kwargs):
        records.append(dict(timestamp="2026-01-01T00:00:00Z", **kwargs))
    record(type="session", version=3, id="2af43c38-65ef-4fe5-b465-bc46d73a7ef6", cwd=str(home))
    def message(role, text, **kwargs):
        record(type="message", id=f"{len(records):08x}",
               parentId=records[-1]["id"] if len(records) > 1 else None,
               message=dict(role=role, content=[dict(type="text", text=text)], timestamp=1767225600000, **kwargs))
    topics = [
        ("Build a route from the observatory to the lake.", "Observatory", "north", "ridge"),
        ("Where does the path cross the tree line?", "Cedar trail", "east", "forest"),
        ("Show the next stretch along the river.", "River bend", "south", "shore"),
        ("Find the last lookout before the descent.", "West bluff", "west", "lookout"),
        ("Add the final approach and check the distance.", "Lake crossing", "east", "landing"),
    ]
    for i, (question, name, bearing, point) in enumerate(topics):
        message("user", question)
        table = "\n".join(f"  {j+1:02}     {(i*12+j+1)*125:>5,} m     {1380-(i*12+j)*7:,} m     {bearing}" for j in range(12))
        text = (f"## {i+1:02}   {name}\n\nFollow the **{point}** for 1.5 km. "
                f"The trail drops 84 m on this section.\n\n"
                f"```ts\nconst segment = route.add({{\n  name: \"{name}\",\n  bearing: \"{bearing}\",\n"
                f"  distance: 1500,\n  elevation: -84,\n}});\n```\n\n"
                f"**Survey points**\n\n```text\n  Point   Distance    Altitude    Heading\n{table}\n```\n\n"
                f"✓ 12 points checked   ·   {(i+1)*1.5:.1f} km mapped")
        message("assistant", text, provider="offline", model="sample", api="glide-fixture",
                usage=dict(input=0, output=0, totalTokens=0, cacheRead=0, cacheWrite=0,
                           cost=dict(input=0, output=0, cacheRead=0, cacheWrite=0, total=0)), stopReason="stop")
    (home / "sample.jsonl").write_text("".join(json.dumps(r) + "\n" for r in records))


class Lab:
    def __init__(self, create=False):
        if create:
            if ANCHOR.exists():
                raise SystemExit("Run tools/lab.py close before starting another fixture")
            ANCHOR.write_text(tempfile.mkdtemp(prefix="glide-", dir="/private/tmp"))
        if not ANCHOR.exists():
            raise SystemExit("Start with tools/lab.py open")
        home = self.home = Path(ANCHOR.read_text())
        if (home.parent != Path("/private/tmp") or not home.name.startswith("glide-")
                or home.is_symlink() or home.stat().st_uid != os.getuid()):
            raise SystemExit("Unexpected preview path")
        self.app = home / "app"
        self.env = {k: os.environ[k] for k in ("PATH", "USER", "LOGNAME", "TMPDIR", "LANG") if k in os.environ}
        self.env.update(HOME=str(home), ZDOTDIR=str(home), SHELL="/bin/zsh", HC_SESSION=home.name,
                        HERDR_APP_HOME=str(self.app), HERDR_APP_NO_UPDATE="1", HERDR_TELEMETRY="0")
        for key in ["CONFIG_HOME", "CACHE_HOME", "STATE_HOME", "DATA_HOME", "RUNTIME_DIR"]:
            (home / key).mkdir(exist_ok=True)
            self.env["XDG_" + key] = str(home / key)
        core = json.loads(self.run("hc", "server", "status"))
        regular = sp.run(["hc", "server", "status"], capture_output=True, text=True)
        if not regular.returncode and json.loads(regular.stdout)["core"]["id"] == core["core"]["id"]:
            raise SystemExit("Core isolation failed")
        self.record = home / "instance.json"
        if create:
            if core["live"] or self.status():
                raise SystemExit("Preview already occupied")
            write(self.record, dict(core=core["core"]["id"]))
        self.info = json.loads(self.record.read_text())
        if self.info["core"] != core["core"]["id"]:
            raise SystemExit("Preview core changed")
        self.terminal = self.info.get("terminal")

    def run(self, *args, check=True):
        result = sp.run(args, env=self.env, cwd=self.home, text=True, capture_output=True, timeout=15)
        if result.returncode:
            if check:
                raise RuntimeError(str(args[:3]) + ": " + (result.stderr or result.stdout))
            return ""
        return result.stdout.strip()

    def status(self):
        return json.loads(self.run("herdr-app", "status", check=False) or "{}")

    def do(self, action, **params):
        return self.run("herdr-app", "do", action, json.dumps(params))

    def instrument(self):
        (self.app / "probe").mkdir(exist_ok=True)
        mod = self.app / "mods/glide"
        (mod / "main.js").rename(mod / "glide.js")
        shutil.copy(ROOT / "tools/probe.js", mod / "main.js")

    def probe(self, key=None, composer=False):
        folder = self.app / "probe"
        req = str(time.monotonic_ns())
        write(folder / "incoming", dict(id=req, key=key, composer=composer))
        (folder / "incoming").replace(folder / "request")
        result = folder / (req + ".json")
        wait(result.exists, 4)
        return json.loads(result.read_text())

    def pointer(self, x, y, *events):
        """Post precise wheel deltas or a click inside this fixture's window."""
        tool = self.home / "pointer"
        if not tool.exists():
            # Prefer the SDK paired with the installed compiler. The newest
            # SDK reported by xcrun can be ahead of the system linker.
            sdk = Path(self.run("xcrun", "--show-sdk-path"))
            paired = sdk.parent / "MacOSX.sdk"
            sp.run(["xcrun", "clang", "-isysroot", paired if paired.exists() else sdk,
                    "-fobjc-arc", "-framework", "AppKit", "-framework", "CoreGraphics",
                    ROOT / "tools/pointer.m", "-o", tool], check=True)
        assert self.status().get("agent") == self.terminal
        sp.run([tool, str(self.info["pid"]), str(round(x)), str(round(y)), *map(str, events)], check=True)

    def open(self, mode, width):
        print("Test home", self.home, flush=True)
        mod = self.app / "mods/glide"
        mod.mkdir(parents=True)
        for file in ("main.js", "mod.json"):
            shutil.copy(ROOT / "mods/glide" / file, mod)

        self.instrument()
        for name, values in {
            "dark": "17191f e7ebf2 20232b a0acbe 9cc6ff 333a48 344967",
            "light": "fafbfe 24283a f0f3f8 56647b 285a9c dae0eb dbeaff",
        }.items():
            bg, fg, surface, muted, accent, border, selected = ["#" + x for x in values.split()]
            colors = dict(foreground=fg, background=bg, surface=surface, chrome=surface, muted=muted,
                          dim=muted, accent=accent, border=border, selected=selected, hover=selected)
            write(self.app / f"themes/{name}.json",
                  dict(background=bg, foreground=fg, selection=selected, cursor=accent, colors=colors,
                       ansi=[surface, "#dc6875", "#45a689", "#cf9456", accent, "#a289dd", "#51a3bb", fg,
                             muted, "#dc6875", "#45a689", "#cf9456", accent, "#a289dd", "#51a3bb", fg]))
            write(self.app / f"layouts/{name}.json", dict(
                id="root", type="column", titlebar="none", traffic_lights=[16, 15], theme=name,
                font_size=15, terminal_padding=[12, 18], background="surface",
                children=[dict(type="block", id="tabs", content=dict(mod="terminals-bar"),
                               window_drag=True, size=dict(px=44)),
                          dict(type="block", id="work", content=dict(tab="active"))]))
        from layout import integrate
        for appearance in ("dark", "light"):
            path = self.app / f"layouts/{appearance}.json"
            layout = json.loads(path.read_text())
            if appearance == "dark":
                # Match personal layouts that already own a pane header.
                layout["children"][1]["content"]["pane"] = dict(lone=True, header=dict(
                    content=dict(mod="terminals-pane"), height=38))
            installed = integrate(layout)
            assert integrate(installed) == installed
            assert integrate(installed, remove=True) == layout
            write(path, installed)
        write(self.app / "shared.json", {"frame.welcomed": "finished", "layout": mode})
        write(self.app / "window.json", dict(state="windowed", bounds=[70, 62, width, 720]))
        write(self.app / "update-notes.json",
              dict(last_run=self.run("herdr-app", "--version").split()[-1], presented=[]))
        write(self.home / "agent/settings.json", dict(theme=mode, quietStartup=True, tuiMode="fullscreen",
                                                       fullscreenWheelScrollLines=1))
        for binary in ["fd", "rg"]:
            source = Path.home() / ".pi/agent/bin" / binary
            if source.is_file() and not shutil.which(binary):
                target = self.home / "agent/bin" / binary
                target.parent.mkdir(exist_ok=True)
                target.symlink_to(source)
        session(self.home)
        self.env["PI_CODING_AGENT_DIR"] = str(self.home / "agent")
        self.run("pi", "install", str(ROOT))
        assert str(ROOT) in self.run("pi", "list")
        with (self.home / "log").open("a") as log:
            proc = sp.Popen(["herdr-app"], env=self.env, cwd=self.home, stdout=log, stderr=log, start_new_session=True)
        self.info.update(pid=proc.pid, mode=mode, width=width)
        write(self.record, self.info)
        wait(self.status)
        argv = ["/bin/zsh", "-fc", 'exec /usr/bin/env -i "HC_TERMINAL_ID=$HC_TERMINAL_ID" "$@"', "fixture",
                *[f"{key}={value}" for key, value in self.env.items()], "TERM=xterm-256color", "COLORTERM=truecolor",
                shutil.which("pi"), "--offline", "--agent-dir", str(self.home / "agent"),
                "--no-tools", "-ns", "-nc", "-np", "--no-mcp", "--no-approve",
                "--model", "offline/sample", "--session", str(self.home / "sample.jsonl"),
                "-e", str(ROOT / "tools/fixture.js")]
        entry = json.loads(self.do("space.new", name="Herdr + Pi Smooth Scroll", tab="Trail survey", folder=str(self.home), argv=argv))
        self.info.update(terminal=entry["terminal"])
        self.terminal = entry["terminal"]
        write(self.record, self.info)
        wait(lambda: "Offline demo" in self.screen())
        time.sleep(0.4)
        self.verify()

    def key(self, key):
        self.do("terminal.send_key", keys=key, terminal=self.terminal)

    def screen(self):
        return self.run("hc", "read", self.terminal)

    def verify(self):
        st = self.status()
        if st.get("errors") or st.get("agent") != self.terminal or st.get("layout") != self.info["mode"]:
            raise RuntimeError(st)
        print(st["layout"], self.terminal, self.info["pid"], self.home)

    def shot(self, name):
        self.run("herdr-app", "shot", str(self.home / name))

    def close(self):
        if self.terminal:
            data = json.loads(self.run("hc", "get", self.terminal, "--json", check=False) or "{}")
            if data.get("state") == "live":
                if str(ROOT / "tools/fixture.js") not in data["argv"]:
                    raise SystemExit("Not a fixture")
                self.run("hc", "kill", self.terminal)
        if json.loads(self.run("hc", "server", "status"))["live"]:
            raise SystemExit("Extra terminal present")
        if self.status():
            self.do("app.quit")
            wait(lambda: not self.status())
        if (self.home / "agent/settings.json").exists() and "packages" in json.loads(
                (self.home / "agent/settings.json").read_text()):
            self.env["PI_CODING_AGENT_DIR"] = str(self.home / "agent")
            self.run("pi", "remove", str(ROOT))
            assert str(ROOT) not in self.run("pi", "list")
        self.run("hc", "server", "stop")
        ANCHOR.unlink()
        print("Closed. Captures retained in", self.home)


if __name__ == "__main__":
    action, *args = sys.argv[1:] or ["status"]
    lab = Lab(action == "open")
    if action == "open":
        lab.open(args[0] if args else "dark", int(args[1]) if len(args) > 1 else 980)
    elif action == "close":
        lab.close()
    elif action == "status":
        print(lab.home, lab.status(), lab.screen())
    elif action == "shot":
        lab.verify()
        lab.shot("shot.png")
    elif action == "wheel":
        lab.verify()
        print(lab.probe(float(args[0])))
    elif action == "probe":
        print(lab.probe())
    elif action == "key":
        lab.verify()
        lab.key(args[0])
    else:
        raise SystemExit("Use open [dark|light] [width], status, key KEY, wheel PIXELS, probe, shot or close")

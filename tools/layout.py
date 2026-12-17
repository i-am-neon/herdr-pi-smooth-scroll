"""Wrap one Herdr tab block without changing its pane or sibling configuration."""
import argparse
import copy
import json
import os
from pathlib import Path
import re
import tempfile


def input_stack():
    # Herdr reuses one pane header per terminal across layout switches.
    # A stack header gets its own slot even when the original tab has one.
    header = dict(position="bottom", height=0, content=dict(mod="glide", props=dict(composer=True)))
    editor = dict(type="block", id="glide-editor", content=dict(tab="active"))
    return dict(type="stack", id="glide-input", active=editor["id"], header=header, children=[editor])


def integrate(layout, remove=False):
    changes = 0
    def visit(node):
        nonlocal changes
        if node.get("id") == "glide-frame":
            body, stack = node["children"]
            original, dock = stack["children"]
            if (body.get("id") != "glide-body" or stack.get("id") != "glide-base"
                    or dock.get("id") != "glide-input"
                    or body["content"].get("mod") != "glide"
                    or body["content"]["props"].get("original") != original.get("id")):
                raise ValueError("Unrecognized glide-frame in layout")
            changes += 1
            if not remove:
                if dock == dict(type="block", id="glide-input", content=dict(tab="active")):
                    stack["children"][1] = input_stack()
                elif dock != input_stack():
                    raise ValueError("The glide-input block has custom settings")
                return node
            for field in ("size", "min", "max", "hidden"):
                if field in node:
                    original[field] = node[field]
            return original
        if not remove and node.get("content", {}).get("tab") == "active":
            changes += 1
            base = {k: node.pop(k) for k in ("size", "min", "max", "hidden") if k in node}
            body = dict(type="block", id="glide-body", min=0, size=dict(px=1),
                        content=dict(mod="glide", props=dict(original=node["id"])))
            modes = dict(type="stack", id="glide-base", active=node["id"], min=0,
                         children=[node, input_stack()])
            return dict(type="column", id="glide-frame", resizable=False, gap=0, **base,
                        children=[body, modes])
        if "children" in node:
            node["children"] = [visit(child) for child in node["children"]]
        return node
    result = visit(copy.deepcopy(layout))
    if changes != 1:
        raise ValueError("Expected one active tab block or one native transcript")
    return result


def replace(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
    os.replace(tmp.name, path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("layout", help="Personal layout name, e.g. personal-terminals")
    parser.add_argument("--remove", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", args.layout) or args.layout in {"main", "terminals", "win98"}:
        parser.error("Choose a personal layout. Clone a built-in layout first.")
    app = Path(os.environ.get("HERDR_APP_HOME", Path.home() / ".config/herdr-app"))
    path = app / "layouts" / (args.layout + ".json")
    original = path.read_bytes()
    updated = integrate(json.loads(original), args.remove)
    backup = Path(tempfile.mkdtemp(prefix="herdr-layout-backup-"))
    (backup / path.name).write_bytes(original)
    print("Backup", backup)
    if not args.remove:
        source = Path(__file__).resolve().parents[1] / "mods/glide"
        mod = app / "mods/glide"
        mod.mkdir(parents=True, exist_ok=True)
        for name in ("main.js", "mod.json"):
            target = mod / name
            if target.exists():
                (backup / name).write_bytes(target.read_bytes())
            replace(target, (source / name).read_bytes())
    if path.read_bytes() != original:
        raise RuntimeError("Layout changed while preparing the update")
    if updated != json.loads(original):
        replace(path, (json.dumps(updated, indent=2, ensure_ascii=False) + "\n").encode())
    print("Updated", path)

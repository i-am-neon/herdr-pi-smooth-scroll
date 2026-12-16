// This provider cannot call a model. The live window uses a generated session.
import { appendFileSync, writeFileSync, existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

export default function fixture(pi) {
  pi.registerProvider("offline", {
    api: "glide-fixture", baseUrl: "http://localhost.invalid", apiKey: "fixture",
    models: [{ id: "sample", name: "Offline", reasoning: false, input: ["text"],
      contextWindow: 8192, maxTokens: 1024, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    streamSimple() { throw new Error("Offline demo"); },
  });
  pi.on("input", () => ({ action: "handled" }));
  pi.on("session_start", (_, ctx) => {
    ctx.ui.setTitle("Herdr + Pi Smooth Scroll");
    ctx.ui.setFooter((tui, theme) => {
      const path = join(process.env.HOME, "frames.jsonl");
      writeFileSync(path, "");
      let previous;
      const input = join(process.env.HOME, "wheel");
      const inject = setInterval(() => {
        if (!existsSync(input)) return;
        const data = JSON.parse(readFileSync(input, "utf8"));
        unlinkSync(input);
        for (let i = 0; i < data.count; ++i) {
          tui.handleViewportInput("\x1b[<" + data.button + ";18;8M");
        }
      }, 10);
      const sample = setInterval(() => {
        const top = tui.viewportTop;
        if (top === previous) return;
        previous = top;
        appendFileSync(path, JSON.stringify({
          ms: performance.now(), top, end: tui.isFollowingOutput,
          rows: tui.getPrimaryScrollView().viewportHeight,
        }) + "\n");
      }, 4);
      return {
        dispose() { clearInterval(sample); clearInterval(inject); },
        invalidate() {},
        render() { return [theme.fg("muted", "  Pi    /    Offline demo")]; },
      };
    });
  });
}

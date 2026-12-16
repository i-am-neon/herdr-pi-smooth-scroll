// Offline Pi provider. Send "stream" to exercise partial document updates.
export default function fixture(pi) {
  pi.registerProvider("offline", {
    api: "glide-fixture", baseUrl: "http://localhost.invalid", apiKey: "fixture",
    models: [{ id: "sample", name: "Offline", reasoning: false, input: ["text"],
      contextWindow: 8192, maxTokens: 1024, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    streamSimple() { throw new Error("Offline demo"); },
  });
  pi.on("input", event => {
    if (event.text === "stream") {
      let i = 0;
      const timer = setInterval(() => {
        pi.sendMessage({ customType: "survey", content: "Waypoint " + (++i) + "   ·   溪流 🏞", display: true });
        if (i >= 6) clearInterval(timer);
      }, 110);
    }
    return { action: "handled" };
  });
  pi.on("session_start", (_, ctx) => {
    ctx.ui.setTitle("Herdr + Pi Smooth Scroll");
    ctx.ui.setFooter((tui, theme) => ({
      invalidate() {},
      render() { return [theme.fg("muted", "  Pi    /    Offline demo")]; },
    }));
  });
}

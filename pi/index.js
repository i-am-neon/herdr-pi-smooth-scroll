import { attach } from "./viewport.js";
import { openReader } from "./reader.js";

export default function glide(pi) {
  if (!process.env.HC_TERMINAL_ID) return;
  let tui, controller;
  function detach() {
    controller?.dispose();
    controller = tui = undefined;
  }
  pi.on("session_start", (_, ctx) => {
    detach();
    if (ctx.mode !== "tui") return;
    // Obtain the live renderer without replacing the editor, header or footer.
    ctx.ui.setWidget("herdr-pi-smooth-scroll", renderer => {
      detach();
      tui = renderer;
      controller = attach(tui);
      return { render: () => [], invalidate() {} };
    });
  });
  pi.on("session_shutdown", detach);

  async function reader(ctx) {
    try {
      await openReader(tui);
    } catch (error) {
      ctx.ui.notify("Smooth Scroll · " + error.message, "warning");
    }
  }
  pi.registerCommand("glide", {
    description: "Open the Herdr reader or set smooth scrolling (on/off)",
    async handler(args, ctx) {
      if (!controller) return ctx.ui.notify("Smooth Scroll needs Pi 1.10 fullscreen mode", "warning");
      const option = args.trim();
      if (!option) return reader(ctx);
      if (!["on", "off"].includes(option)) return ctx.ui.notify("Usage: /glide [on|off]", "warning");
      controller.setEnabled(option === "on");
      ctx.ui.notify("Smooth scrolling " + option, "info");
    },
  });
  pi.registerShortcut("ctrl+shift+y", {
    description: "Read the current transcript in Herdr",
    handler: reader,
  });
}

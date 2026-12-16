import { listen } from "./bridge.js";

export default function smoothScroll(pi) {
  const id = process.env.HC_TERMINAL_ID;
  if (!/^t[a-z0-9]+$/i.test(id ?? "")) return;
  let service, renderer;
  async function stop() {
    const previous = service;
    service = undefined;
    const close = await previous;
    await close?.();
  }
  function start(ctx) {
    if (renderer?.mode === "fullscreen" && !service)
      service = listen(renderer, id).catch(err => ctx.ui.notify("Smooth Scroll · " + err.message, "warning"));
  }
  pi.on("session_start", async (_, ctx) => {
    await stop();
    if (ctx.mode !== "tui") return;
    ctx.ui.setWidget("herdr-pi-smooth-scroll", tui => {
      renderer = tui;
      start(ctx);
      return { render: () => [], invalidate() {} };
    });
  });
  pi.on("session_shutdown", stop);
  pi.registerCommand("glide", {
    description: "Toggle native transcript scrolling with /glide on or /glide off",
    async handler(args, ctx) {
      if (args.trim() === "off") return stop();
      if (args.trim() === "on") return start(ctx);
      ctx.ui.notify("Use /glide on or /glide off. Native scrolling starts automatically in Herdr.", "info");
    },
  });
}

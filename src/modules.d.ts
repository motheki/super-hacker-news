// Infer loopback bindings (ctx.exports) from the actual module exports.
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("./index");
  }
}

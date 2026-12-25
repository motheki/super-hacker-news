import { basename } from "node:path";
import { type Plugin, runnerImport } from "vite";

// Use vinext's client output names, including the media referenced by the
// server-rendered layout. Only the document frame is generated at build time.
export function staticReader(): Plugin {
  const media = new Map<string, string>();
  let entry: string;
  return {
    name: "static-reader",
    apply: "build",
    buildStart() {
      if (this.environment.name === "client") {
        entry = this.emitFile({ type: "chunk", id: "src/client/reader.js" });
      }
    },
    async generateBundle(_options, bundle) {
      if (this.environment.name === "rsc") {
        for (const file of Object.values(bundle)) {
          if (file.type !== "asset") continue;
          for (const name of file.names) media.set(name, file.fileName);
        }
      }
      if (this.environment.name !== "client") return;
      const { module } = await runnerImport<typeof import("./src/views/reader")>(
        "./src/views/reader.ts",
        {
          resolve: { tsconfigPaths: true },
          plugins: [
            {
              name: "reader-media",
              enforce: "pre",
              async resolveId(id, importer) {
                if (id.endsWith(".css?inline"))
                  return this.resolve(id.replace("?inline", "?raw"), importer, { skipSelf: true });
              },
              load(id) {
                if (!id.endsWith("?url")) return;
                const name = basename(id.slice(0, -4));
                const file = media.get(name);
                if (!file) throw new Error("Missing asset " + name + " " + [...media.keys()]);
                return "export default " + JSON.stringify("/" + file);
              },
            },
          ],
        },
      );
      const chunk = bundle[this.getFileName(entry)];
      if (chunk?.type !== "chunk") throw new Error("Missing reader entry");
      this.emitFile({
        type: "asset",
        fileName: "reader-assets.json",
        source: JSON.stringify([chunk.fileName, ...chunk.imports]),
      });
      this.emitFile({
        type: "asset",
        fileName: "reader.html",
        source: module.reader("/" + chunk.fileName, chunk.imports),
      });
    },
  };
}

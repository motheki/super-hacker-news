import { relative, resolve, join, sep } from "node:path";
import { readFile, readdir } from "node:fs/promises";
import { build, type Plugin } from "vite";

// Workers Static Assets uses KV internally. Compile the browser files into the
// Worker instead, so no request needs a KV binding or the asset service.
async function browserFiles() {
  const result = await build({
    configFile: false,
    logLevel: "warn",
    resolve: { alias: { "~": resolve("src") } },
    build: { write: false, assetsInlineLimit: 0, assetsDir: "_next/static" },
  });
  const files: string[] = [];
  function add(name: string, content: string | Uint8Array) {
    const value =
      typeof content === "string"
        ? JSON.stringify(content)
        : `Uint8Array.fromBase64("${Buffer.from(content).toString("base64")}")`;
    files.push(JSON.stringify("/" + name) + ":" + value);
  }
  for (const bundle of Array.isArray(result) ? result : [result]) {
    if (!("output" in bundle)) throw new Error("Expected a browser build");
    for (const file of bundle.output) {
      const content = file.type === "chunk" ? file.code : file.source;
      add(file.fileName, content);
    }
  }
  for (const entry of await readdir("public", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const file = join(entry.parentPath, entry.name);
    add(relative("public", file).split(sep).join("/"), await readFile(file));
  }
  return "export default {" + files.join(",") + "}";
}

export function browserBundle(): Plugin {
  let files: ReturnType<typeof browserFiles> | undefined;
  return {
    name: "browser-bundle",
    resolveId(id) {
      if (id === "virtual:browser-files") return "\0" + id;
    },
    async load(id) {
      if (id !== "\0virtual:browser-files") return;
      if (this.environment.config.command === "serve") return "export default null";
      files ??= browserFiles();
      return files;
    },
  };
}

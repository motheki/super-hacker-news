import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [],
  },
  plugins: [cloudflare()],
  resolve: { tsconfigPaths: true },
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
});

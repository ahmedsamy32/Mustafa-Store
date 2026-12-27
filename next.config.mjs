import { fileURLToPath } from "node:url";

// Keep the Vite/Workers build independent from the Node.js build.
const nodeBindings = fileURLToPath(new URL("./lib/node-bindings.ts", import.meta.url));
export default {
  poweredByHeader: false,
  webpack(config, { webpack }) {
    config.plugins.push(
      new webpack.NormalModuleReplacementPlugin(/^cloudflare:workers$/, nodeBindings)
    );
    return config;
  }
};

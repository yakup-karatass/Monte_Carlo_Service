// Dev server for the browser check. Run from app/ (so Vite resolves from app/node_modules):
//   npx vite --config ../validation/browser/vite.config.mjs
// then open http://localhost:5199/ and wait for #out[data-done].
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const projectRoot = fileURLToPath(new URL("../..", import.meta.url));

export default {
  root: here,
  publicDir: fileURLToPath(new URL("../../app/public", import.meta.url)),
  server: { port: 5199, strictPort: true, fs: { allow: [projectRoot] } },
  worker: { format: "es" },
};

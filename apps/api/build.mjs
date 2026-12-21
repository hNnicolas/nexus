import { build } from "esbuild";

// Les paquets du monorepo sont livrés en TypeScript source et Rapier n'est pas une dépendance directe : on les embarque.
const BUNDLED = /^(@nexus\/|@dimforge\/)/;

await build({
  entryPoints: { server: "src/server.ts", "replay-worker": "src/runs/replay-worker.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  logLevel: "info",
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  plugins: [
    {
      name: "externals",
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) => (BUNDLED.test(args.path) ? undefined : { external: true }));
      },
    },
  ],
});

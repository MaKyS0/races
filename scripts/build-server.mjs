// Bundles the Node server and CLI into dist-server/ (no node_modules needed at runtime).
import { build } from 'esbuild';

await build({
  entryPoints: { node: 'src/server/node.ts', cli: 'src/server/cli.ts' },
  outdir: 'dist-server',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  legalComments: 'none',
  // some dependencies still call require() for Node built-ins
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});

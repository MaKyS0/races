// Bundles the API for Supabase Edge Functions (Deno) into supabase/functions/api/index.js.
// Hono and Zod are bundled; postgres.js is loaded by Deno from npm.
import { build } from 'esbuild';

const POSTGRES = 'npm:postgres@3.4.9';

await build({
  entryPoints: ['src/server/deno.ts'],
  outfile: 'supabase/functions/api/index.js',
  bundle: true,
  platform: 'neutral',
  format: 'esm',
  target: 'es2022',
  mainFields: ['module', 'main'],
  conditions: ['deno', 'worker', 'import', 'default'],
  legalComments: 'none',
  minify: true,
  plugins: [
    {
      name: 'npm-postgres',
      setup(b) {
        b.onResolve({ filter: /^postgres$/ }, () => ({ path: POSTGRES, external: true }));
        // z.locales (40+ languages, ~350 KB) is never used; the English default stays.
        b.onResolve({ filter: /locales\/index\.js$/ }, (args) =>
          args.importer.includes('/zod/') ? { path: 'zod-locales', namespace: 'stub' } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export {};', loader: 'js' }));
        b.onResolve({ filter: /^node:/ }, (args) => {
          throw new Error(`${args.importer} imports ${args.path}: the edge build must use Web APIs only`);
        });
      },
    },
  ],
  logLevel: 'info',
});

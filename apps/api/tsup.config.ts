import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/db/migrate-cli.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // Bundle the shared domain package (it ships TypeScript source); keep real npm deps external.
  noExternal: ['@ttmm/domain'],
});

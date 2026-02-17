import { defineConfig } from 'tsup'

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['cjs', 'esm'],
    dts: true,
    clean: true,
    sourcemap: true,
    treeshake: true,
  },
  {
    entry: { react: 'src/react/index.ts' },
    format: ['cjs', 'esm'],
    dts: true,
    external: ['react', 'shared-state-bridge'],
    sourcemap: true,
    treeshake: true,
  },
  {
    entry: { persist: 'src/persist/index.ts' },
    format: ['cjs', 'esm'],
    dts: true,
    sourcemap: true,
    treeshake: true,
  },
  {
    entry: { sync: 'src/sync/index.ts' },
    format: ['cjs', 'esm'],
    dts: true,
    sourcemap: true,
    treeshake: true,
  },
])

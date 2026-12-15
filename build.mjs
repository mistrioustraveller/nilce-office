// Bundles the app's browser code with esbuild.
import { build, context } from 'esbuild';

const options = {
  entryPoints: { 'sheets.bundle': 'src/sheets/index.js' },
  outdir: 'src/dist',
  bundle: true,
  format: 'iife',
  globalName: 'NilceSheetsApp',
  platform: 'browser',
  target: 'chrome140',
  minify: true,
  sourcemap: false,
  loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"', global: 'window' },
  logLevel: 'info'
};

if (process.argv.includes('--watch')) {
  const ctx = await context(options);
  await ctx.watch();
} else {
  await build(options);
}

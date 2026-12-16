// Bundles the app's browser code with esbuild.
import { build, context } from 'esbuild';

const shared = {
  outdir: 'src/dist',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome140',
  minify: true,
  sourcemap: false,
  loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"', global: 'window' },
  logLevel: 'info'
};

const bundles = [
  { ...shared, entryPoints: { 'sheets.bundle': 'src/sheets/index.js' }, globalName: 'NilceSheetsApp' },
  { ...shared, entryPoints: { 'slides.bundle': 'src/slides/index.js' }, globalName: 'NilceSlidesApp' },
  { ...shared, entryPoints: { 'pdf.bundle': 'src/pdf/index.js' }, globalName: 'NilcePdfApp' },
  { ...shared, entryPoints: { 'docs.bundle': 'src/docs/index.js' }, globalName: 'NilceDocsTools' }
];

if (process.argv.includes('--watch')) {
  for (const o of bundles) await (await context(o)).watch();
} else {
  for (const o of bundles) await build(o);
}

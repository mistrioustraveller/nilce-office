import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { generateImage, clampSize } = require('../ai.js');

test('image sizes keep the shape and stay within the free limit', () => {
  const a = clampSize(1920, 1080, 768);
  assert.ok(a.width <= 768 && a.height <= 768);
  assert.ok(Math.abs(a.width / a.height - 16 / 9) < 0.1);
  assert.deepEqual(clampSize(300, 300, 768), { width: 304, height: 304 });
});

test('local Stable Diffusion server returns a data URL', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64').toString('base64');
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ images: [png], got: JSON.parse(body).prompt })); });
  }).listen(0);
  const port = server.address().port;
  const src = await generateImage({ imageProvider: 'automatic1111', sdUrl: `http://127.0.0.1:${port}` }, 'a cat', 512, 512);
  server.close();
  assert.ok(src.startsWith('data:image/png;base64,'));
});

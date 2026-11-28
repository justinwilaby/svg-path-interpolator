import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../', import.meta.url));
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function resolveRequestPath(url) {
  const pathname = decodeURIComponent(new URL(url, 'http://127.0.0.1').pathname);
  const requested = resolve(root, `.${pathname}`);
  assert.equal(relative(root, requested).startsWith('..'), false, 'Invalid request path');
  return requested;
}

const server = createServer(async (request, response) => {
  try {
    const pathname = resolveRequestPath(request.url ?? '/');
    const file = (await stat(pathname)).isDirectory() ? join(pathname, 'index.html') : pathname;
    response.writeHead(200, {
      'content-type': mimeTypes[extname(file)] ?? 'application/octet-stream',
    });
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise((resolveServer) => server.listen(0, '127.0.0.1', resolveServer));
const address = server.address();
assert.notEqual(address, null);
assert.equal(typeof address, 'object');

let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  const messages = [];
  page.on('pageerror', (error) => pageErrors.push(error));
  page.on('console', (message) => messages.push(message.text()));

  await page.goto(`http://127.0.0.1:${address.port}/examples/index.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(() => document.querySelectorAll('canvas').length === 2);

  assert.deepEqual(pageErrors, []);
  assert.ok(
    messages.some((message) => /^Created \d+ paths$/.test(message)),
    'Example did not sample SVG paths',
  );
  console.log('Browser smoke test loaded the example, WASM parser, and sampled SVG paths.');

  const fixtureUrl = `http://127.0.0.1:${address.port}/examples/animation-fixture`;
  await page.route(fixtureUrl, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `
        <input id="scaleX" type="range" min="-1" max="1" value="0">
        <input id="scaleY" type="range" min="-1" max="1" value="0">
        <input id="pointsPerFrame" type="range" min="1" max="50" value="21">
        <canvas width="1280" height="900"></canvas>
        <canvas width="1280" height="900"></canvas>`,
    }),
  );
  await page.goto(fixtureUrl);

  const drawing = await page.evaluate(async () => {
    const { animatePaths } = await import('./animatePaths/animation.js');
    const canvases = document.querySelectorAll('canvas');
    const scaleX = document.querySelector('#scaleX');
    const scaleY = document.querySelector('#scaleY');
    const batch = document.querySelector('#pointsPerFrame');
    const pixels = (canvas, x, y) =>
      canvases[canvas].getContext('2d').getImageData(x, y, 1, 1).data[3] > 0;
    const layers = () => Array.from(canvases, (canvas) => canvas.style.zIndex);
    const setSlider = (input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    let nextFrame;
    window.requestAnimationFrame = (callback) => {
      nextFrame = callback;
      return 1;
    };

    const points = Array.from({ length: 21 }, (_, i) => [i, i]).flat();
    animatePaths(points, scaleX, scaleY, canvases);
    const oneBatchVisible = pixels(0, 640, 450);
    setSlider(batch, '8');
    const batchChangeKeepsDrawing = pixels(0, 640, 450);
    nextFrame();
    const restartedCycle = [pixels(0, 320, 225), pixels(0, 640, 450)];
    nextFrame();
    const beforeScale = [pixels(0, 320, 225), pixels(1, 640, 450), layers()];
    setSlider(scaleX, '-1');
    const afterScaleX = [pixels(0, 320, 225), pixels(1, 640, 450), layers()];
    nextFrame();
    const scaledXVisible = pixels(0, 480, 225);
    setSlider(scaleY, '-1');
    const previousScaleVisible = pixels(0, 480, 225);
    nextFrame();
    const scaledYVisible = pixels(0, 480, 337);

    return {
      oneBatchVisible,
      batchChangeKeepsDrawing,
      restartedCycle,
      beforeScale,
      afterScaleX,
      scaledXVisible,
      previousScaleVisible,
      scaledYVisible,
    };
  });

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(drawing, {
    oneBatchVisible: true,
    batchChangeKeepsDrawing: true,
    restartedCycle: [true, false],
    beforeScale: [true, true, ['0', '1']],
    afterScaleX: [false, false, ['1', '0']],
    scaledXVisible: true,
    previousScaleVisible: false,
    scaledYVisible: true,
  });
  console.log('Browser smoke test verified canvas drawing, cycle clearing, and scale resets.');
} finally {
  await browser?.close();
  await new Promise((resolveServer) => server.close(resolveServer));
}

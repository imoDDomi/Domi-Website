// Measure WebGL submissions along a repeatable scroll route on the local site.
// The optional probe exists only in Playwright. No visitor metrics are collected.
import { chromium } from '@playwright/test';
import { build } from './build.js';
import { localServer, preview } from './local.js';

await build();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const server = localServer(preview);
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'no-preference',
  });
  await page.route('**/assets/factory-3d*.js', async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const render = 'renderer.render(scene, camera);';
    if (!code.includes(render)) throw new Error('Cannot locate the frame submission.');
    await route.fulfill({
      response,
      body: code.replace(
        render,
        render + '\nwindow.frameSample = [performance.now(), canvasEl.width, renderer.info.render.calls];',
      ),
    });
  });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.waitForSelector('.model.live');
  await page.waitForTimeout(1700);
  const runs = await page.evaluate(async () => {
    async function record(name, duration) {
      if (name !== 'infeed') document.getElementById(name).scrollIntoView({ behavior: 'smooth' });
      window.frameSample = null;
      const start = performance.now(),
        frames = [];
      do {
        await new Promise(requestAnimationFrame);
        // A new backdrop and the live foreground can share the same screen refresh.
        if (window.frameSample) frames.push(window.frameSample);
        window.frameSample = null;
      } while (performance.now() - start < duration);
      return { name, ms: performance.now() - start, frames };
    }
    const results = [await record('infeed', 3900)];
    for (const id of ['projects', 'about', 'skills', 'homelab', 'contact', 'home']) results.push(await record(id, 1700));
    return results;
  });
  const travel = runs.slice(1);
  runs.push({
    name: 'all transitions',
    ms: travel.reduce((t, r) => t + r.ms, 0),
    frames: travel.flatMap((r) => r.frames),
  });
  console.table(
    runs.map(({ name, ms, frames }) => {
      if (!frames.length) throw new Error('No frames submitted during ' + name);
      const intervals = frames
        .slice(1)
        .map((f, i) => f[0] - frames[i][0])
        .sort((a, b) => a - b);
      const average = (i) => Math.round(frames.reduce((sum, f) => sum + f[i], 0) / frames.length);
      return {
        view: name,
        fps: Number(((1000 * frames.length) / ms).toFixed(1)),
        p95ms: Math.round(intervals[Math.floor(0.95 * intervals.length)]),
        bufferWidth: average(1),
        drawCalls: average(2),
      };
    }),
  );
} finally {
  server.close();
  await browser.close();
}

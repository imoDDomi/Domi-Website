// Rebuild the no-WebGL views from the same industrial line. Use neutral labels
// so later edits or removals cannot leave personal content baked into the image.
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { build } from './build.js';
import { localServer, preview } from './local.js';

// Run with --light to rebuild the alternate showroom previews.
const light = process.argv.includes('--light');
const suffix = light ? '-light' : '';
const manifest = await build();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
const server = localServer(preview);
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.route('**/assets/main-3d*.js', (route) => route.abort());
  const frames = [];
  await page.exposeFunction('saveFrame', (data) => {
    frames.push(Buffer.from(data, 'base64'));
    if (frames.length % 30 === 0) console.log('Rendered ' + frames.length + ' preview frames.');
  });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  const factoryUrl = '/' + manifest['assets/factory-3d.js'];
  const data = await page.evaluate(async ({ factoryUrl, light }) => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    await document.fonts.ready;
    const canvas = document.querySelector('#factory-canvas');
    canvas.parentElement.classList.add('live');
    const { createFactory3DScene } = await import(factoryUrl);
    const mobileMq = { matches: false };
    const scene = createFactory3DScene(canvas, {
      poster: true,
      mobileMq,
      projects: [
        { title: 'Project carrier', indexLabel: '02', category: 'PROJECTS', img: './media/editor.svg' },
      ],
      milestones: [{ badge: '03', year: 'Career', title: 'Experience', subtitle: 'Automation' }],
      skills: [{ title: 'Skills', level: 4 }],
    });
    if (!scene) throw new Error('WebGL 2 is required to render the poster.');
    const image = [await scene.posterImage(), await scene.posterImage(2)];
    mobileMq.matches = true;
    // Skip the initial wait, then sample the real motion controller at 25 fps.
    // This short, single-play preview needs no video permissions or WebGL.
    for (let i = 0; i < 120; i++) await window.saveFrame(scene.previewFrame(i ? 0.04 : 0.65));
    for (let stop = 1; stop <= 5; stop++) image.push(await scene.posterImage(2 / 3, stop));
    scene.dispose();
    return image;
  }, { factoryUrl, light });
  // Keep the frame size from the renderer. Resizing the joined strip
  // can flatten the animation into a single image.
  const preview = await sharp(frames, { join: { animated: true } })
    .webp({ loop: 1, delay: frames.map(() => 40), quality: 82, minSize: true, effort: 5 })
    .toBuffer();
  const { pages } = await sharp(preview).metadata();
  if (pages !== frames.length) throw new Error('The infeed preview lost animation frames.');
  await writeFile(new URL('../media/infeed' + suffix + '.webp', import.meta.url), preview);
  const views = ['gantry', 'gantry-4k', 'inspection', 'conveyor', 'gauge', 'homelab', 'line'];
  for (const [i, name] of views.entries()) {
    const url = new URL('../media/' + name + suffix + '.webp', import.meta.url);
    await writeFile(url, Buffer.from(data[i], 'base64'));
  }
  await build();
} finally {
  server.close();
  await browser.close();
}

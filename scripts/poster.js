// Rebuild the no-WebGL still from the same industrial line. Use neutral labels
// so later edits or removals cannot leave personal content baked into the image.
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { build } from './build.js';
import { localServer, preview } from './local.js';

await build();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
const server = localServer(preview);
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  const data = await page.evaluate(async () => {
    await document.fonts.ready;
    const canvas = document.querySelector('#factory-canvas');
    canvas.parentElement.classList.add('live');
    const { createFactory3DScene } = await import('/assets/factory-3d.js');
    const scene = createFactory3DScene(canvas, {
      poster: true,
      projects: [
        { title: 'Project carrier', indexLabel: '02', category: 'PROJECTS', img: './media/editor.svg' },
      ],
      milestones: [{ badge: '03', year: 'Career', title: 'Experience', subtitle: 'Automation' }],
      skills: [{ title: 'Skills', level: 4 }],
    });
    if (!scene) throw new Error('WebGL 2 is required to render the poster.');
    const image = [await scene.posterImage(), await scene.posterImage(2)];
    scene.dispose();
    return image;
  });
  for (const [i, name] of ['gantry.webp', 'gantry-4k.webp'].entries()) {
    await writeFile(new URL('../media/' + name, import.meta.url), Buffer.from(data[i], 'base64'));
  }
  await build();
} finally {
  server.close();
  await browser.close();
}

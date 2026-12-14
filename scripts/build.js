import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readContent, uploadDir, validate } from './content.js';
import { render } from './render.js';

const root = fileURLToPath(new URL('../', import.meta.url));
export const output = join(root, 'dist');
// Explicit shipping list. Never publish source data, the editor, or unused uploads.
const files = [
  'assets/main-3d.css',
  'assets/main-3d.js',
  'assets/factory-3d.js',
  'assets/motion.js',
  'assets/render-quality.js',
  'assets/pbr-3d.js',
  'assets/vendor/three.module.min.js',
  'assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2',
  'assets/manrope-latin-wght-normal-DHIcAJRg.woff2',
  'media/mark.svg',
  'media/editor.svg',
  'media/extension.svg',
  'media/chart.svg',
  'media/bot.svg',
  'media/document.svg',
  'media/gantry.webp',
  'media/gantry-4k.webp',
  'media/infeed.webp',
  'media/inspection.webp',
  'media/conveyor.webp',
  'media/gauge.webp',
  'media/line.webp',
  'media/dominik-graphite.webp',
  'media/social-preview.png',
  'licenses/jetbrains-mono-OFL.txt',
  'licenses/manrope-OFL.txt',
  'licenses/three-MIT.txt',
  'LICENSE',
  'robots.txt',
];

export async function build(input) {
  const data = input ? validate(input) : await readContent();
  const temp = await mkdtemp(join(root, '.build-'));
  const next = join(temp, 'next');
  try {
    for (const folder of ['assets/vendor', 'media', 'licenses'])
      await mkdir(join(next, folder), { recursive: true });
    for (const f of files) await copyFile(join(root, f), join(next, f));
    for (const p of data.projects) {
      if (p.image) await copyFile(new URL(p.image, uploadDir), join(next, 'media', p.image));
    }
    const template = await readFile(join(root, 'content/index.html'), 'utf8');
    await writeFile(join(next, 'index.html'), render(template, data));
    for (const page of ['impressum.html', 'datenschutz.html']) {
      await copyFile(join(root, 'content', page), join(next, page));
    }
    // Docker's Nginx worker can have a different uid from the build user.
    if (process.platform !== 'win32') {
      await chmod(next, 0o755);
      for (const entry of await readdir(next, { recursive: true, withFileTypes: true })) {
        await chmod(join(entry.parentPath, entry.name), entry.isDirectory() ? 0o755 : 0o644);
      }
    }
    const old = join(temp, 'previous');
    try {
      await rename(output, old);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      await rename(next, output);
    } catch (error) {
      await rename(old, output).catch(() => {});
      throw error;
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await build();
  console.log('Built the static site in dist/.');
}

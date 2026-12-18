import { createHash } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readContent, uploadDir, validate } from './content.js';
import { render } from './render.js';
import { logos, usedLogos } from './service-logos.js';

const root = fileURLToPath(new URL('../', import.meta.url));
export const output = join(root, 'dist');
// Explicit shipping list. Never publish source data, the editor, or unused uploads.
const staticFiles = [
  'assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2',
  'assets/manrope-latin-wght-normal-DHIcAJRg.woff2',
  'media/mark.svg',
  'media/editor.svg',
  'media/extension.svg',
  'media/chart.svg',
  'media/bot.svg',
  'media/document.svg',
  ...['gantry', 'gantry-4k', 'infeed', 'inspection', 'conveyor', 'gauge', 'homelab', 'line'].flatMap((view) => [
    'media/' + view + '.webp',
    'media/' + view + '-light.webp',
  ]),
  'media/dominik-graphite.webp',
  'media/social-preview.png',
  'licenses/jetbrains-mono-OFL.txt',
  'licenses/manrope-OFL.txt',
  'licenses/three-MIT.txt',
  'LICENSE',
  'robots.txt',
];

// Leaf-first order so a change in any imported module cascades to every
// dependent file's content hash and breaks stale browser/CDN caches atomically.
const versionedAssets = [
  { path: 'assets/vendor/three.module.min.js', refs: [] },
  { path: 'assets/motion.js', refs: [] },
  { path: 'assets/render-quality.js', refs: [] },
  {
    path: 'assets/homelab-hardware.js',
    refs: [
      ['./vendor/three.module.min.js', 'assets/vendor/three.module.min.js'],
      ['./motion.js', 'assets/motion.js'],
    ],
  },
  {
    path: 'assets/homelab-3d.js',
    refs: [
      ['./homelab-hardware.js', 'assets/homelab-hardware.js'],
      ['./vendor/three.module.min.js', 'assets/vendor/three.module.min.js'],
      ['./motion.js', 'assets/motion.js'],
    ],
  },
  {
    path: 'assets/pbr-3d.js',
    refs: [
      ['./vendor/three.module.min.js', 'assets/vendor/three.module.min.js'],
      ['./motion.js', 'assets/motion.js'],
    ],
  },
  {
    path: 'assets/factory-3d.js',
    refs: [
      ['./vendor/three.module.min.js', 'assets/vendor/three.module.min.js'],
      ['./pbr-3d.js', 'assets/pbr-3d.js'],
      ['./homelab-3d.js', 'assets/homelab-3d.js'],
      ['./motion.js', 'assets/motion.js'],
      ['./render-quality.js', 'assets/render-quality.js'],
    ],
  },
  {
    path: 'assets/main-3d.js',
    refs: [['./factory-3d.js', 'assets/factory-3d.js']],
  },
  { path: 'assets/main-3d.css', refs: [] },
];

function hashedPath(assetPath, content) {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 8);
  const ext = extname(assetPath);
  return `${assetPath.slice(0, -ext.length)}.${hash}${ext}`;
}

function rewriteHtml(html, manifest) {
  return html
    .replaceAll('./assets/main-3d.css', './' + manifest['assets/main-3d.css'])
    .replaceAll('./assets/main-3d.js', './' + manifest['assets/main-3d.js']);
}

export async function build(input) {
  const data = input ? validate(input) : await readContent();
  const temp = await mkdtemp(join(root, '.build-'));
  const next = join(temp, 'next');
  const manifest = {};
  try {
    for (const folder of ['assets/vendor', 'media', 'licenses'])
      await mkdir(join(next, folder), { recursive: true });
    for (const f of staticFiles) await copyFile(join(root, f), join(next, f));
    const ids = usedLogos(data.homelab.services.items);
    if (ids.length) await mkdir(join(next, 'media/services'));
    const notices = new Set();
    for (const id of ids) {
      const path = `media/services/${id}.svg`;
      await copyFile(join(root, path), join(next, path));
      const notice = logos[id].license.file;
      if (notice) notices.add(notice);
    }
    for (const file of notices) await copyFile(join(root, 'licenses', file), join(next, 'licenses', file));
    for (const asset of versionedAssets) {
      let content = await readFile(join(root, asset.path), 'utf8');
      for (const [specifier, dep] of asset.refs) {
        const hashedDep = './' + manifest[dep].slice('assets/'.length);
        content = content.replaceAll(specifier, hashedDep);
      }
      const target = hashedPath(asset.path, content);
      manifest[asset.path] = target;
      await writeFile(join(next, target), content);
    }
    for (const p of data.projects) {
      if (p.image) await copyFile(new URL(p.image, uploadDir), join(next, 'media', p.image));
    }
    const template = await readFile(join(root, 'content/index.html'), 'utf8');
    await writeFile(join(next, 'index.html'), rewriteHtml(render(template, data), manifest));
    for (const page of ['impressum.html', 'datenschutz.html']) {
      const html = await readFile(join(root, 'content', page), 'utf8');
      await writeFile(join(next, page), rewriteHtml(render(html, data), manifest));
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
    return manifest;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await build();
  console.log('Built the static site in dist/.');
}

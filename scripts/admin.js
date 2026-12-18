import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { build } from './build.js';
import { InputError, contentFile, homelabFile, imagePattern, readContent, uploadDir, validate } from './content.js';
import { file, json, listen, preview, send } from './local.js';
import { logos } from './service-logos.js';

const token = randomBytes(32).toString('hex');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const version = (data) => digest(JSON.stringify(data));
let saving = false;

async function body(req, limit) {
  const chunks = [];
  let size = 0;
  if (Number(req.headers['content-length']) > limit) throw new InputError('File too large.');
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new InputError('File too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function upload(req, res) {
  const allowed = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' };
  const expected = allowed[req.headers['content-type']];
  if (!expected) throw new InputError('Choose a PNG, JPEG or WebP file.');
  const input = await body(req, 5 * 1024 * 1024);
  let output;
  try {
    const source = sharp(input, { limitInputPixels: 24000000, failOn: 'warning' });
    const { format, pages } = await source.metadata();
    if (format !== expected || pages > 1) throw new Error();
    // Decode and re-encode. Neither the file name nor EXIF/GPS data is published.
    output = await source
      .autoOrient()
      .resize(1600, 1000, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
  } catch {
    throw new InputError('Use a valid still PNG, JPEG or WebP image up to 24 megapixels.');
  }
  const image = digest(output) + '.webp';
  await mkdir(uploadDir, { recursive: true });
  await writeFile(new URL(image, uploadDir), output);
  json(res, { image });
}

async function save(req, res) {
  if (req.headers['content-type'] !== 'application/json') throw new InputError('Expected JSON.');
  let input;
  try {
    input = JSON.parse((await body(req, 512 * 1024)).toString());
  } catch {
    throw new InputError('Invalid or oversized portfolio data.');
  }
  const data = validate(input);
  if (saving) return send(res, 409, 'Another save is in progress.');
  saving = true;
  const updates = [];
  try {
    const previous = await readContent();
    if (req.headers['if-match'] !== version(previous)) {
      return send(res, 409, 'The portfolio changed in another window. Reload before saving.');
    }
    // Keep hardware changes independent of local CV/project edits. Both files
    // share one revision, validation pass and preview build.
    const { homelab, ...portfolio } = data;
    const { homelab: oldLab, ...oldPortfolio } = previous;
    for (const [file, next, old] of [[contentFile, portfolio, oldPortfolio], [homelabFile, homelab, oldLab]]) {
      if (JSON.stringify(next) === JSON.stringify(old)) continue;
      const temp = new URL(file.href + '.tmp');
      updates.push({ file, temp, old });
      await writeFile(temp, JSON.stringify(next, null, 2) + '\n');
    }
    await build(data);
    try {
      for (const entry of updates) {
        await rename(entry.temp, entry.file);
        entry.written = true;
      }
    } catch (error) {
      for (const { file, temp, old, written } of updates) {
        if (!written) continue;
        await writeFile(temp, JSON.stringify(old, null, 2) + '\n');
        await rename(temp, file);
      }
      await build(previous);
      throw error;
    }
    json(res, { version: version(data) });
  } finally {
    for (const { temp } of updates) await unlink(temp).catch(() => {});
    saving = false;
  }
}

export async function admin(req, res, path) {
  if (path === '/preview/assets/main-3d.css') {
    return file(res, fileURLToPath(new URL('../assets/main-3d.css', import.meta.url)));
  }
  if (path.startsWith('/preview/')) return preview(req, res, path.slice('/preview'.length));
  if (req.method === 'GET') {
    if (path === '/api/content') {
      const data = await readContent();
      const serviceLogos = Object.fromEntries(Object.entries(logos).map(([id, logo]) => [id, logo.name]));
      return json(res, { data, version: version(data), token, serviceLogos });
    }
    const logo = /^\/logos\/([a-z0-9-]+)\.svg$/.exec(path)?.[1];
    if (logo && Object.hasOwn(logos, logo)) {
      return file(res, fileURLToPath(new URL(`../media/services/${logo}.svg`, import.meta.url)));
    }
    if (path.startsWith('/images/') && imagePattern.test(path.slice(8))) {
      return file(res, fileURLToPath(new URL(path.slice(8), uploadDir)));
    }
    const asset = new Map([
      ['/', 'index.html'],
      ['/editor.js', 'editor.js'],
      ['/editor.css', 'editor.css'],
    ]).get(path);
    if (asset) return file(res, fileURLToPath(new URL('../admin/' + asset, import.meta.url)));
  }
  if (req.method === 'POST' && req.headers['x-editor-token'] === token) {
    if (path === '/api/content') return save(req, res);
    if (path === '/api/image') return upload(req, res);
  }
  send(res, 404, 'Not found');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await build();
  listen(admin, 4174);
}

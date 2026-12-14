import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { build } from './build.js';
import { InputError, contentFile, imagePattern, readContent, uploadDir, validate } from './content.js';
import { file, json, listen, preview, send } from './local.js';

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
  const temp = new URL('./portfolio.json.tmp', contentFile);
  try {
    if (req.headers['if-match'] !== version(await readContent())) {
      return send(res, 409, 'The portfolio changed in another window. Reload before saving.');
    }
    await writeFile(temp, JSON.stringify(data, null, 2) + '\n');
    await build(data);
    await rename(temp, contentFile);
    json(res, { version: version(data) });
  } finally {
    saving = false;
    await unlink(temp).catch(() => {});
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
      return json(res, { data, version: version(data), token });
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

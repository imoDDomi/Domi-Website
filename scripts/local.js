import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { InputError } from './content.js';
import { output } from './build.js';

const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};
export function send(res, status, body, type = 'text/plain') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}
export function json(res, body) {
  send(res, 200, JSON.stringify(body), 'application/json');
}
export async function file(res, path) {
  const data = await readFile(path);
  send(res, 200, data, types[extname(path)] || 'text/plain');
}
export async function preview(req, res, path) {
  if (path === '/') path = '/index.html';
  if (!['GET', 'HEAD'].includes(req.method) || !/^\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*$/.test(path)) {
    return send(res, 404, 'Not found');
  }
  await file(res, join(output, path));
}

export function localServer(handler) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    const host = '127.0.0.1:' + req.socket.localPort;
    const origin = 'http://' + host;
    const headers = req.headers;
    if (
      req.socket.remoteAddress !== '127.0.0.1' ||
      headers.host !== host ||
      (headers.origin && headers.origin !== origin) ||
      (headers['sec-fetch-site'] && !['same-origin', 'none'].includes(headers['sec-fetch-site'])) ||
      Object.keys(headers).some((h) => h === 'forwarded' || h.startsWith('x-forwarded-')) ||
      (req.method !== 'GET' && req.method !== 'HEAD' && headers.origin !== origin)
    ) {
      return send(res, 403, 'Local requests only.');
    }
    const url = URL.parse(req.url, origin);
    if (!url || url.origin !== origin || !req.url.startsWith('/') || req.url.startsWith('//')) {
      return send(res, 400, 'Invalid local URL.');
    }
    try {
      await handler(req, res, url.pathname);
    } catch (error) {
      if (error.code === 'ENOENT') return send(res, 404, 'Not found');
      if (error instanceof InputError) return send(res, 400, error.message);
      console.error(error);
      send(res, 500, 'Unable to complete the request. Check the local terminal.');
    }
  });
}
export function listen(handler, port) {
  const server = localServer(handler);
  server.listen(port, '127.0.0.1', () => console.log('Open http://127.0.0.1:' + port + '/'));
}

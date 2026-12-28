import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { localServer, send } from '../scripts/local.js';

test('the local editor boundary rejects forwarded and foreign browser requests', async (t) => {
  const server = localServer((req, res) => send(res, 200, 'ok'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  async function check(headers = {}, method = 'GET', path = '/api/content') {
    const req = request({ host: '127.0.0.1', port, path, headers, method });
    req.end();
    const [res] = await once(req, 'response');
    res.resume();
    return res;
  }
  const res = await check({ 'Sec-Fetch-Site': 'same-origin' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['cross-origin-resource-policy'], 'same-origin');
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  for (const headers of [
    { Host: 'localhost:' + port },
    { Origin: 'https://example.org' },
    { Forwarded: 'for=127.0.0.1' },
    { 'X-Forwarded-For': '127.0.0.1' },
    { 'Sec-Fetch-Site': 'same-site' },
    { 'Sec-Fetch-Site': 'cross-site' },
  ]) {
    assert.equal((await check(headers)).statusCode, 403);
  }
  assert.equal((await check({}, 'POST')).statusCode, 403);
  assert.equal((await check({ Origin: origin }, 'POST')).statusCode, 200);
  assert.equal((await check({}, 'GET', '//example.org/')).statusCode, 400);
});

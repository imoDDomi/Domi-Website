import test from 'node:test';
import assert from 'node:assert/strict';
import { readContent, validate, InputError } from '../scripts/content.js';
import { render } from '../scripts/render.js';

test('private and confidential entries cannot publish repo links', async () => {
  const data = await readContent();
  const entry = data.projects[0];
  for (const visibility of ['private', 'confidential']) {
    Object.assign(entry, { visibility, repo: 'https://example.com/team/project' });
    assert.throws(() => validate(data), InputError);
  }
  delete entry.repo;
  entry.image = '0'.repeat(64) + '.webp';
  entry.alt = 'Internal document';
  assert.throws(() => validate(data), InputError);
});

test('reject invalid levels, paths, credentials and non-HTTPS links', async () => {
  const data = await readContent();
  for (const repo of [
    'http://example.org/repo',
    'javascript:void(0)',
    'https://user@example.com/repo',
    'https://example.org/repo?secret=test',
  ]) {
    data.projects[0].visibility = 'public';
    data.projects[0].repo = repo;
    assert.throws(() => validate(data), InputError);
  }
  data.projects[0].repo = 'https://example.org/repo';
  data.projects[0].image = '../source';
  assert.throws(() => validate(data), InputError);
  delete data.projects[0].image;
  data.skills[0].level = 6;
  assert.throws(() => validate(data), InputError);
});

test('HTML content and accessible labels are escaped, including a one-project site', async () => {
  const data = await readContent();
  data.projects = [data.projects[0]];
  data.projects[0].title = '"<test> & $&';
  const markup = render('{{projects}}{{tabs}}', validate(data));
  assert.doesNotMatch(markup, /<test>/);
  assert.match(markup, /&quot;&lt;test&gt; &amp; \$&amp;/);
});

test('homelab summaries, energy and shared containers are generated from escaped editor fields', async () => {
  const data = await readContent();
  const { unraid, truenas, desktop } = data.homelab;
  unraid.parts = [
    { label: 'Chip <x>', value: 'CPU & memory\nsecond line', overview: true },
    { label: 'Board', value: 'Details only', overview: false },
  ];
  unraid.title = 'Rack <test>';
  unraid.watts = 20;
  truenas.watts = 0;
  desktop.watts = 30;
  desktop.containers = [{ name: 'Host-specific' }];
  data.homelab.containers = [
    { name: 'Sample', purpose: 'Backup', example: true },
    { name: 'Real <item>', purpose: 'A & B', example: false, host: 'local-address' },
  ];
  const markup = () => render('{{homelab}}', validate(data));
  const html = markup();
  assert.match(html, /Rack &lt;test&gt;<\/strong><span>CPU &amp; memory<\/span>/);
  assert.match(html, /Chip &lt;x&gt;<\/dt><dd>CPU &amp; memory<br>second line/);
  assert.match(html, /20 W avg · ≈ 175\.2 kWh\/year/);
  assert.match(html, /0 W avg · ≈ 0\.0 kWh\/year/);
  assert.equal(html.match(/Energy use/g).length, 2);
  assert.equal(html.match(/Software containers/g).length, 1);
  assert.match(html, /Sample<\/strong><small>Example<\/small>/);
  assert.match(html, /Real &lt;item&gt;/);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /Host-specific|local-address|<item>|<test>/);
  data.homelab.containers = [];
  truenas.watts = null;
  assert.doesNotMatch(markup(), /Software containers/);
  assert.match(markup(), /Not measured yet/);
});

test('invalid homelab drafts fail before building', async () => {
  const data = await readContent();
  for (const watts of [-1, '12 W', NaN, Infinity, 10001]) {
    data.homelab.unraid.watts = watts;
    assert.throws(() => validate(data), InputError);
  }
  data.homelab.unraid.watts = null;
  data.homelab.containers = [{ name: 'Demo', purpose: 'test', example: 'false' }];
  assert.throws(() => validate(data), InputError);
  data.homelab.containers = [];
  for (const parts of [[], [null], [{ label: 'CPU', value: ' ', overview: true }]]) {
    data.homelab.desktop.parts = parts;
    assert.throws(() => validate(data), InputError);
  }
});

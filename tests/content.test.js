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

test('one shared service list, camera text and hardware use escaped editor fields', async () => {
  const data = await readContent();
  data.homelab.services.previewSize = 8;
  const { unraid, truenas, desktop } = data.homelab;
  unraid.parts = [
    { label: 'Chip <x>', value: 'CPU & memory\nsecond line' },
    { label: 'Board', value: 'Details only' },
  ];
  unraid.title = 'Rack <test>';
  unraid.caption = 'CPU & "memory"';
  data.homelab.heading = 'My <lab>';
  unraid.watts = 20;
  truenas.watts = 0;
  desktop.watts = 30;
  desktop.services = [{ name: 'Host-specific' }];
  data.homelab.services.items = [
    { name: 'Real <item>', purpose: 'A & B', logo: '', host: 'local-address' },
    { name: 'Jellyfin', purpose: 'Media library', logo: 'jellyfin' },
  ];
  const markup = () => render('{{labHeading}}{{labTabs}}{{homelab}}', validate(data));
  const html = markup();
  assert.match(html, /My <span>&lt;lab&gt;<\/span>/);
  assert.match(html, /data-title="Rack &lt;test&gt;" data-caption="CPU &amp; &quot;memory&quot;"/);
  assert.match(html, /Chip &lt;x&gt;<\/dt><dd>CPU &amp; memory<br>second line/);
  assert.match(html, /20 W avg · ≈ 175\.2 kWh\/year/);
  assert.match(html, /0 W avg · ≈ 0\.0 kWh\/year/);
  assert.equal(html.match(/Energy use/g).length, 2);
  assert.equal(html.match(/data-system="services"/g).length, 1);
  assert.match(html, /value="services" checked/);
  assert.match(html, /class="service-total" aria-hidden="true">2</);
  assert.match(html, /class="line-number" aria-hidden="true">02</);
  assert.deepEqual(validate(data).homelab.services.items[1], { name: 'Jellyfin', purpose: 'Media library' });
  assert.doesNotMatch(html, /<img|service-toggle/);
  assert.match(html, /Real &lt;item&gt;/);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /Host-specific|local-address|<item>|<test>|lab-units|overview/);
  data.homelab.services.items = [];
  truenas.watts = null;
  assert.doesNotMatch(markup(), /Running Services|service-toggle|service-list|service-total/);
  assert.match(markup(), /value="unraid" checked/);
  assert.match(markup(), /Not measured yet/);
});

test('the default preview holds eight services and the count follows the content', async () => {
  const data = await readContent();
  const items = [];
  delete data.homelab.services.previewSize;
  data.homelab.services.items = items;
  const markup = () => render('{{labTabs}}{{homelab}}', validate(data));
  for (let i = 1; i <= 100; i++) {
    items.push({ name: 'App ' + i, purpose: 'For testing' });
    if (i === 8) assert.doesNotMatch(markup(), /service-toggle/);
    if (i === 9) assert.match(markup(), /data-limit="8" hidden>Show all 9 services/);
  }
  assert.match(markup(), /Show all 100 services/);
  assert.match(markup(), /class="line-number" aria-hidden="true">100</);
  items.push({ name: 'Too many', purpose: 'For testing' });
  assert.throws(() => validate(data), /up to 100 services/);
});

test('invalid homelab drafts fail before building', async () => {
  const data = await readContent();
  for (const watts of [-1, '12 W', NaN, Infinity, 10001]) {
    data.homelab.unraid.watts = watts;
    assert.throws(() => validate(data), InputError);
  }
  data.homelab.unraid.watts = null;
  const service = { name: 'Jellyfin', purpose: 'Media' };
  for (const invalid of [{ name: ' ' }, { name: 'x'.repeat(49) }, { purpose: '' }, { purpose: 'x'.repeat(97) }]) {
    data.homelab.services.items = [{ ...service, ...invalid }];
    assert.throws(() => validate(data), InputError);
  }
  data.homelab.services.items = [service, { ...service, name: 'jellyfin ' }];
  assert.throws(() => validate(data), /already listed/);
  data.homelab.services.items = [];
  for (const parts of [[], [null], [{ label: 'CPU', value: ' ' }]]) {
    data.homelab.desktop.parts = parts;
    assert.throws(() => validate(data), InputError);
  }
});

test('profile text stays escaped in both HTML and title attributes', async () => {
  const data = await readContent();
  data.profile.heading = 'Hardware\n<skills>';
  data.profile.tags = 'PLC & CAD';
  data.profile.role = 'Test "role"';
  const markup = render('{{profileHeading}} {{profileTags}} {{profileRole}}', validate(data));
  assert.equal(markup, 'Hardware<br><span>&lt;skills&gt;</span> PLC &amp; CAD Test &quot;role&quot;');
  data.profile.tags = ' '.repeat(5);
  assert.throws(() => validate(data), InputError);
});

test('service preview length is editable within the list limits', async () => {
  const data = await readContent();
  const view = data.homelab.services;
  view.items = [{ name: 'A', purpose: 'Storage' }, { name: 'B', purpose: 'Sync' }];
  view.previewSize = 1;
  assert.match(render('{{homelab}}', validate(data)), /data-limit="1" hidden>Show all 2 services/);
  view.previewSize = 2;
  assert.doesNotMatch(render('{{homelab}}', validate(data)), /service-toggle/);
  for (const invalid of [-1, 0, '5', 1.5, 101, null]) {
    view.previewSize = invalid;
    assert.throws(() => validate(data), InputError);
  }
});

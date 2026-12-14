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

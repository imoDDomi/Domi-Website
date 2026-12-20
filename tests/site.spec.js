import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { readContent } from '../scripts/content.js';
import { slotX } from '../assets/motion.js';

let editor, site, base, local, sandbox, portfolio;
async function serve(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}

// Exercise real uploads and builds only in a disposable copy.
test.beforeAll(async () => {
  portfolio = await readContent();
  sandbox = await mkdtemp(join(process.cwd(), '.build-test-'));
  for (const dir of ['scripts', 'admin', 'content', 'media', 'assets', 'licenses', 'LICENSE', 'robots.txt']) {
    await cp(dir, join(sandbox, dir), { recursive: true });
  }
  const load = (name) => import(pathToFileURL(join(sandbox, 'scripts', name + '.js')));
  const { build } = await load('build');
  const { localServer, preview } = await load('local');
  const { admin } = await load('admin');
  await build();
  editor = localServer(admin);
  site = localServer(preview);
  local = await serve(editor);
  base = await serve(site);
});
test.afterAll(async () => {
  editor?.close();
  site?.close();
  if (sandbox) await rm(sandbox, { recursive: true, force: true });
});

async function audit(page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}

test('local assets, no tracking, navigation, both themes, legal notices and always-on 3D', async ({
  page,
  context,
  browserName,
}) => {
  const external = [],
    errors = [],
    failed = [];
  page.on('request', (req) => {
    if (!req.url().startsWith(base + '/')) external.push(req.url());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400) failed.push(res.url());
  });
  await page.goto(base);
  await expect(page.locator('.scene-mode')).toHaveCount(0);
  if (browserName === 'chromium') {
    await expect(page.locator('.model.live canvas:last-child')).toBeVisible();
    await expect(page.locator('.tour')).toBeVisible();
  }
  await audit(page);
  await page.locator('.theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await audit(page);
  await page.locator('nav a[href="#skills"]').click();
  await expect(page.locator('.skill')).toHaveCount(portfolio.skills.length);
  for (const i of new Set([0, Math.floor(portfolio.skills.length / 2), portfolio.skills.length - 1])) {
    const { title, level } = portfolio.skills[i];
    const button = page.locator('.skill').nth(i);
    await expect(button.locator('strong')).toHaveText(title);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button.locator('.lit')).toHaveCount(level);
    await expect(page.locator('.phase')).toHaveText('Level ' + level + '/5');
  }
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await context.cookies()).toEqual([]);
  for (const name of ['impressum', 'datenschutz']) {
    await page.locator(`footer a[href="./${name}.html"]`).click();
    await expect(page.locator('address')).toContainText('kontakt@polohub.de');
    await audit(page);
    await page.getByText('← Back to portfolio').click();
  }
  expect({ external, errors, failed }).toEqual({ external: [], errors: [], failed: [] });
});

test('project keyboard controls wrap, with private work kept abstract', async ({ page }) => {
  await page.goto(base + '/#projects');
  // Wait for the initial fragment navigation before sending arrow keys.
  await expect(page.locator('html')).toHaveAttribute('data-station', 'projects');
  await expect(page.locator('.project:visible')).toHaveId('project-1');
  const { projects } = portfolio;
  if (projects.length === 1) {
    await expect(page.locator('.pager')).toBeHidden();
    return;
  }
  await page.locator('.tabs button').first().focus();
  for (let i = 1; i <= projects.length; i++) {
    await page.keyboard.press('ArrowRight');
    const card = page.locator('.project:visible');
    const index = i % projects.length;
    const project = projects[index];
    await expect(card).toHaveId('project-' + (index + 1));
    await expect(card.locator('h3')).toHaveText(project.title);
    await expect(page.locator('.tabs button[aria-pressed=true]')).toBeFocused();
    if (project.visibility === 'public') await expect(card.locator('a')).toHaveAttribute('href', project.repo);
    else {
      await expect(card.locator('a')).toHaveCount(0);
      await expect(card.locator('.private')).toHaveText(
        project.visibility === 'confidential' ? 'Confidential work' : 'Private repository',
      );
    }
  }
  await page.keyboard.press('End');
  await expect(page.locator('.project:visible')).toHaveId('project-' + projects.length);
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Previous project' }).click();
  await expect(page.locator('.project:visible')).toHaveId('project-' + projects.length);
});

test('no JavaScript still exposes all content and contact links', async ({ browser }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 720 },
  });
  const page = await context.newPage();
  await page.goto(base);
  await expect(page.locator('.project:visible')).toHaveCount(portfolio.projects.length);
  await expect(page.locator('.skill:visible')).toHaveCount(portfolio.skills.length);
  for (const name of ['unraid', 'truenas', 'desktop', 'services']) {
    await page.locator('.lab-views label:has(input[value="' + name + '"])').click();
    await expect(page.locator('.lab-specs [data-system]:visible')).toHaveAttribute('data-system', name);
  }
  const { homelab } = await readContent();
  await expect(page.locator('.lab-services li:visible')).toHaveCount(homelab.services.items.length);
  await expect(page.locator('.service-toggle')).toBeHidden();
  await expect(page.locator('.lab-footer')).toBeHidden();
  await expect(page.locator('nav')).toBeVisible();
  await expect(page.locator('a[href^="mailto:"]')).toBeVisible();
  await expect(page.locator('.model img')).toBeVisible();
  await context.close();
});

test('mobile menu, touch, swipe and short viewports', async ({ browser, browserName }) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto(base);
  await page.locator('.menu').tap();
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toBeFocused();
  await page.locator('.menu').tap();
  await page.locator('nav a[href="#projects"]').tap();
  await expect(page.locator('nav')).toBeHidden();
  if (browserName === 'chromium') {
    const session = await context.newCDPSession(page);
    for (const [type, x] of [
      ['touchStart', 302],
      ['touchMove', 90],
      ['touchEnd', 0],
    ]) {
      await session.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 615 }] : [] });
    }
    await expect(page.locator('.project:visible')).toHaveId('project-2');
  }
  await page.locator('.menu').tap();
  await page.locator('nav a[href="#skills"]').tap();
  await page.locator('.skill').nth(3).tap();
  await expect(page.locator('.reading')).toContainText(portfolio.skills[3].title);
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [412, 915],
    [768, 1024],
    [844, 390],
    [851, 650],
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    for (const id of ['home', 'projects', 'about', 'skills', 'homelab', 'contact']) {
      const result = await page.evaluate(async (id) => {
        const el = document.getElementById(id);
        el.scrollIntoView({ behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const heading = el.querySelector('h1,h2').getBoundingClientRect();
        const top = document.querySelector('.site-header').getBoundingClientRect().bottom;
        const stage = document.querySelector('.gantry-explainer').getBoundingClientRect();
        const canvas = document.querySelector('.factory-stage').getBoundingClientRect();
        const mobile = innerWidth <= 900;
        return [
          document.documentElement.scrollWidth <= innerWidth,
          heading.top >= top - 1 && heading.top < innerHeight,
          (!mobile || heading.right <= canvas.left + 1 || heading.top >= canvas.bottom - 1) &&
            (stage.width === 0 ||
              heading.left >= stage.right - 1 ||
              heading.right <= stage.left + 1 ||
              heading.top >= stage.bottom - 1 ||
              heading.bottom <= stage.top + 1),
        ];
      }, id);
      expect(result, `${width} × ${height} #${id}`).toEqual([true, true, true]);
    }
  }
  await context.close();
});

test('live WebGL, pause, scroll, interrupted tour and reduced motion stays live', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The software WebGL test targets Chromium.');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(base);
  await expect(page.locator('.model.live canvas:last-child')).toBeVisible();
  await page.locator('.pause').click();
  await expect(page.locator('.phase')).toHaveText('Paused');
  await page.locator('.pause').click();
  await page.locator('.tour').click();
  await expect(page.locator('.stop-tour')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.stop-tour')).toHaveCount(0);
  await expect(page.locator('#projects')).toHaveClass(/pinned/);
  for (const i of [0, 2, 4, 1]) {
    await page.evaluate((i) => {
      const section = document.getElementById('projects');
      const header = document.querySelector('header').offsetHeight;
      scrollTo({
        top: section.offsetTop - header + ((i + 0.5) / 5) * (section.offsetHeight - innerHeight + header),
        behavior: 'instant',
      });
    }, i);
    await expect(page.locator('.project:visible')).toHaveId('project-' + (i + 1));
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.model.live')).toBeVisible();
  await expect(page.locator('.pause')).toBeVisible();
  await expect(page.locator('.tour')).toBeVisible();
  expect(errors).toEqual([]);
});

test('public server excludes editor and data, local editor rejects foreign requests', async ({ request }) => {
  for (const path of [
    '/admin',
    '/admin/index.html',
    '/api/content',
    '/scripts/admin.js',
    '/content/portfolio.json',
    '/content/profile.json',
    '/content/homelab.json',
    '/homelab.json',
    '/profile.json',
    '/.git/config',
    '/package.json',
  ]) {
    expect((await request.get(base + path)).status(), path).toBe(404);
  }
  for (const headers of [
    { origin: 'https://example.com' },
    { 'x-forwarded-host': 'polohub.de' },
    { host: 'example.com' },
  ]) {
    expect((await request.get(local + '/api/content', { headers })).status()).toBe(403);
  }
  const { token, version, data } = await (await request.get(local + '/api/content')).json();
  const headers = { origin: local, 'x-editor-token': token };
  expect(
    (
      await request.post(local + '/api/content', { headers: { ...headers, 'if-match': 'stale' }, data })
    ).status(),
  ).toBe(409);
  expect((await request.post(local + '/api/content', { headers: { origin: local }, data })).ok()).toBe(false);
  expect(
    (
      await request.post(local + '/api/image', {
        headers: { ...headers, 'content-type': 'image/png' },
        data: 'wrong format',
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post(local + '/api/image', {
        headers: { ...headers, 'content-type': 'image/svg+xml' },
        data: '<svg/>',
      })
    ).status(),
  ).toBe(400);
  expect((await (await request.get(local + '/api/content')).json()).version).toBe(version);
});

test('editor persists CV, levels, project, upload and removal in an isolated build', async ({
  page,
  request,
}) => {
  await page.goto(local);
  await expect(page.locator('#entries button')).toHaveCount(portfolio.projects.length);
  await audit(page);
  await page.getByText('Career & education').click();
  await page.getByLabel('Period').fill('2025 — Present');
  await page.locator('[data-section=skills]').click();
  await page.getByLabel('Level out of five').selectOption('2');
  await page.locator('[data-section=projects]').click();
  const confidential = portfolio.projects.findIndex((project) => project.visibility === 'confidential');
  if (confidential !== -1) {
    await page.locator('#entries button').nth(confidential).click();
    await expect(page.locator('input[type=file], input[name=repo]')).toHaveCount(0);
  }
  await page.getByText('+ Add project').click();
  await page.getByLabel('Title').fill('Test <project>');
  await page.getByLabel('Description').fill('Preview with a local image.');
  await page.getByLabel('Technologies or category').fill('Testing');
  await page.getByLabel('Repository URL').fill('https://example.org/team/project');
  const pixels = await sharp({ create: { width: 32, height: 18, channels: 3, background: 'green' } })
    .withMetadata()
    .png()
    .toBuffer();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: pixels });
  await page.getByLabel('Image description').fill('Test thumbnail');
  await page.getByText('Move up').click();
  await page.locator('#save').click();
  await expect(page.locator('#message')).toContainText('Saved locally');
  await page.reload();
  await expect(page.locator('#entries button').nth(portfolio.projects.length - 1)).toHaveText('Test <project>');
  await page.goto(local + '/preview/');
  await expect(page.locator('.period').first()).toHaveText('2025 — Present');
  await expect(page.locator('.skill').first()).toHaveAttribute('data-level', '2');
  await page.locator('.tabs button').nth(portfolio.projects.length - 1).click();
  await expect(page.locator('.project:visible a')).toHaveAttribute(
    'href',
    'https://example.org/team/project',
  );
  const path = await page.getByAltText('Test thumbnail').getAttribute('src');
  const url = new URL(path, base);
  const bytes = await (await request.get(url.href)).body();
  const meta = await sharp(bytes).metadata();
  expect(meta.format).toBe('webp');
  expect(meta.exif).toBeUndefined();
  await page.goto(local);
  await page.getByText('Test <project>').click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByText('Delete').click();
  await page.locator('#save').click();
  await expect(page.locator('#message')).toContainText('Saved locally');
  expect((await request.get(url.href)).status()).toBe(404);
});

test.describe('Running Services on a phone', () => {
  test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

  test('expands in place, keeps the next service in view and collapses back to the lab', async ({ page }) => {
    const { homelab } = await readContent();
    const { items, previewSize } = homelab.services;
    const remote = [];
    page.on('request', (req) => {
      if (!req.url().startsWith(base + '/')) remote.push(req.url());
    });
    await page.goto(base + '/#homelab');
    await expect(page.locator('html')).toHaveAttribute('data-station', 'homelab');
    await expect(page.locator('html')).toHaveAttribute('data-line', /live|failed/);
    await expect(page.locator('.lab-tab-name')).toHaveText(
      ['services', 'unraid', 'truenas', 'desktop'].map((id) => homelab[id].tab),
    );
    await expect(page.locator('.lab-parts:visible')).toHaveCount(0);
    await expect(page.locator('.lab-footer')).toBeHidden();
    await expect(page.locator('.service-total')).toHaveText(String(items.length));
    const list = page.locator('.lab-services');
    const toggle = list.locator('.service-toggle');
    const rows = list.locator('li:visible');
    await expect(list.locator('img')).toHaveCount(0);
    if (items.length <= previewSize) {
      await expect(rows).toHaveCount(items.length);
      await expect(toggle).toHaveCount(0);
      return;
    }
    await expect(toggle).toHaveText(`Show all ${items.length} services`);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(rows).toHaveCount(previewSize);
    await expect(rows.locator('strong')).toHaveText(items.slice(0, previewSize).map((s) => s.name));
    await toggle.tap();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveText('Show fewer services');
    await expect(rows).toHaveCount(items.length);
    await expect(rows.locator('strong')).toHaveText(items.map((s) => s.name));
    await expect(rows.locator('.line-purpose')).toHaveText(items.map((s) => s.purpose));
    await expect(rows.nth(previewSize).locator('.line-number')).toHaveText(String(previewSize + 1).padStart(2, '0'));
    await expect(rows.nth(previewSize)).toBeInViewport({ ratio: 1 });
    const firstNewRow = await rows.nth(previewSize).boundingBox();
    const stage = await page.locator('.gantry-explainer').boundingBox() ?? await page.locator('.site-header').boundingBox();
    const hud = await page.locator('.director-hud').boundingBox();
    expect(firstNewRow.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
    expect(firstNewRow.y + firstNewRow.height).toBeLessThan(hud.y);
    await expect(page.locator('html')).toHaveAttribute('data-station', 'homelab');
    await toggle.tap();
    await expect(rows).toHaveCount(previewSize);
    await expect(rows.first()).toBeInViewport({ ratio: 1 });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('html')).toHaveAttribute('data-station', 'homelab');
    expect(remote).toEqual([]);
  });
});

test('the service list supports keyboard navigation without WebGL', async ({ page }) => {
  await page.route('**/assets/factory-3d*.js', (route) => route.abort());
  await page.goto(base + '/#homelab');
  const toggle = page.locator('.service-toggle');
  const { items, previewSize } = portfolio.homelab.services;
  if (items.length <= previewSize) return expect(toggle).toHaveCount(0);
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#service-list li').nth(previewSize)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

// Each scenario edits the real local UI in our disposable site, then restores its input.
async function withEditorDraft(request, exercise) {
  const endpoint = local + '/api/content';
  const state = async () => (await request.get(endpoint)).json();
  const original = await state();
  try {
    await exercise(original.data);
  } finally {
    const { token, version } = await state();
    const result = await request.post(endpoint, {
      headers: { origin: local, 'x-editor-token': token, 'if-match': version },
      data: original.data,
    });
    expect(result.ok()).toBe(true);
  }
}

test('all three fixed devices support component changes, reordering and removal from a phone', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/assets/factory-3d*.js', (route) => route.abort());
  await withEditorDraft(request, async ({ homelab }) => {
    const devices = [['unraid', 'Unraid'], ['truenas', 'TrueNAS SCALE'], ['desktop', 'Desktop PC']];
    const select = (name) => page.locator('#entries').getByRole('button', { name, exact: true }).click();
    const open = async () => {
      await page.goto(local);
      await page.locator('[data-section=homelab]').click();
      await expect(page.locator('#entries button')).toHaveCount(4);
      await expect(page.locator('#add')).toBeHidden();
      await expect(page.locator('.order')).toBeHidden();
    };
    const save = async () => {
      await page.locator('#save').click();
      await expect(page.locator('#message')).toContainText('Saved locally');
    };
    await open();
    await page.getByLabel('Services shown before expanding').fill('2');
    await expect(page.locator('.preview-divider + .service-row')).toHaveAttribute('aria-label', 'service 3');
    for (const [id, name] of devices) {
      await select(name);
      const n = homelab[id].parts.length;
      await expect(page.locator('.inventory-heading')).toContainText('Components · ' + n);
      await page.getByRole('button', { name: '+ Add component' }).click();
      const last = page.locator('.inventory-row').last();
      await last.getByLabel('Component', { exact: true }).fill('Expansion');
      await last.getByLabel('Specification').fill('Test board');
      await page.getByRole('button', { name: `Move component ${n + 1} up` }).click();
      await page.locator('.inventory-row').nth(n - 1).getByLabel('Specification').fill(name + ' · A & B\nSlot 2');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await save();
    await page.goto(local + '/preview/#homelab');
    await expect(page.locator('.lab-services li:visible')).toHaveCount(2);
    for (const [id, name] of devices) {
      await page.locator(`.lab-views label:has([value="${id}"])`).click();
      const parts = page.locator('.lab-parts:visible');
      const i = homelab[id].parts.length - 1;
      await expect(parts.locator('dt').nth(i)).toHaveText('Expansion');
      await expect(parts.locator('dd').nth(i)).toContainText(name + ' · A & B');
      await expect(parts.locator('dd').nth(i).locator('br')).toHaveCount(1);
    }
    await open();
    page.on('dialog', (dialog) => dialog.accept());
    for (const [id, name] of devices) {
      await select(name);
      const n = homelab[id].parts.length;
      const row = page.locator('.inventory-row').nth(n - 1);
      await expect(row.getByLabel('Specification')).toHaveValue(name + ' · A & B\nSlot 2');
      await page.getByRole('button', { name: `Delete component ${n}`, exact: true }).click();
    }
    await save();
    const { data } = await (await request.get(local + '/api/content')).json();
    for (const [id] of devices) expect(data.homelab[id]).toEqual(homelab[id]);
  });
});

test('profile highlights, new skills and milestones survive editing and a rebuild', async ({ page, request }) => {
  await page.route('**/assets/factory-3d*.js', (route) => route.abort());
  await withEditorDraft(request, async ({ skills, career }) => {
    await page.goto(local);
    await page.locator('[data-section=profile]').click();
    await page.getByLabel('Headline').fill('Hardware\n& software');
    await page.getByLabel('Highlighted skills').fill('PLC · CAD · Test <skill>');
    await page.getByLabel('Job title').fill('Test engineer');
    await audit(page);
    await page.locator('[data-section=skills]').click();
    await page.locator('#add').click();
    await page.getByLabel('Title').fill('Extra skill');
    await page.getByLabel('Level out of five').selectOption('4');
    await page.getByLabel('Description').fill('Practice and testing.');
    await page.locator('#up').click();
    await page.locator('[data-section=career]').click();
    await page.locator('#add').click();
    await page.getByLabel('Title').fill('Extra milestone');
    await page.getByLabel('Organization').fill('Test workshop');
    await page.getByLabel('Period').fill('2026');
    await page.getByLabel('Description').fill('Hands-on experience.');
    await page.locator('#save').click();
    await expect(page.locator('#message')).toContainText('Saved locally');
    await page.goto(local + '/preview/');
    await expect(page).toHaveTitle(/Test engineer/);
    await expect(page.locator('#hero-heading span')).toHaveText('& software');
    await expect(page.locator('.operator-tags')).toHaveText('PLC · CAD · Test <skill>');
    await expect(page.locator('.skill')).toHaveCount(skills.length + 1);
    const added = page.locator('.skill').nth(skills.length - 1);
    await expect(added).toContainText('Extra skill');
    await expect(added).toHaveAttribute('data-level', '4');
    await expect(page.locator('.milestone')).toHaveCount(career.length + 1);
    await expect(page.locator('.milestone').filter({ hasText: 'Extra milestone' })).toContainText('Test workshop');
    await page.goto(local);
    page.on('dialog', (dialog) => dialog.accept());
    for (const [section, title] of [['skills', 'Extra skill'], ['career', 'Extra milestone']]) {
      await page.locator(`[data-section=${section}]`).click();
      await page.getByRole('button', { name: title }).click();
      await page.locator('#delete').click();
    }
    await page.locator('#save').click();
    await expect(page.locator('#message')).toContainText('Saved locally');
    const { data } = await (await request.get(local + '/api/content')).json();
    expect(data.skills).toEqual(skills);
    expect(data.career).toEqual(career);
  });
});

test('editor shows which services are visible before expanding the list', async ({ page }) => {
  const { homelab } = await readContent();
  await page.goto(local);
  await page.locator('[data-section=homelab]').click();
  await page.getByLabel('Services shown before expanding').fill('8');
  const divider = page.getByText('Shown when visitors expand the list');
  await expect(divider).toBeVisible();
  const ninth = page.getByLabel('Service name 9', { exact: true });
  await expect(ninth).toHaveValue(homelab.services.items[8].name);
  await page.getByRole('button', { name: 'Move service 9 up', exact: true }).click();
  await expect(page.getByLabel('Service name 8', { exact: true })).toHaveValue(homelab.services.items[8].name);
  await expect(ninth).toHaveValue(homelab.services.items[7].name);
});

test('homelab editor saves station text, ordered services, components and measured draw', async ({ page, request }) => {
  const endpoint = local + '/api/content';
  const state = async () => (await request.get(endpoint)).json();
  const initial = await state();
  const submit = (data, version) => request.post(endpoint, {
    headers: { origin: local, 'x-editor-token': initial.token, 'if-match': version }, data,
  });
  const original = await readFile(join(sandbox, 'content/portfolio.json'), 'utf8');
  const draft = structuredClone(initial.data);
  draft.homelab.services.previewSize = 8;
  draft.homelab.services.items = [{ name: 'Sample', purpose: 'Storage' }];
  draft.homelab.unraid.parts = [{ label: 'CPU', value: 'Processor' }];
  try {
    expect((await submit(draft, initial.version)).ok()).toBe(true);
    const before = await state();
    const edit = async () => {
      await page.goto(local);
      await page.locator('[data-section=homelab]').click();
    };
    const choose = (name) => page.locator('#entries').getByRole('button', { name }).click();
    const save = async () => {
      await page.locator('#save').click();
      await expect(page.locator('#message')).toContainText('Saved locally');
    };
    await edit();
    await expect(page.locator('#entries button')).toHaveCount(4);
    await expect(page.locator('#add')).toBeHidden();
    await expect(page.locator('.order')).toBeHidden();
    await page.locator('summary').click();
    await page.getByLabel('Heading', { exact: true }).fill('My workshop.');
    await page.getByLabel('Tab label').fill('Self-hosted');
    await choose('Unraid');
    await expect(page.getByRole('button', { name: 'Delete component 1' })).toBeDisabled();
    await audit(page);
    await page.getByText('Tab and camera text').click();
    await page.getByLabel('Camera title').fill('Rack & NAS');
    await page.getByLabel('Camera caption').fill('Card <test> · Processor');
    await page.getByLabel('Average draw (W)').fill('27.5');
    await expect(page.locator('form')).toContainText('240.9 kWh/year');
    await page.getByRole('button', { name: '+ Add component' }).click();
    const last = page.locator('.inventory-row').last();
    await last.getByLabel('Component', { exact: true }).fill('GPU');
    await last.getByLabel('Specification').fill('Card <test>\nSecond line');
    await page.getByRole('button', { name: 'Move component 2 up' }).click();
    await choose('TrueNAS SCALE');
    await page.getByLabel('Average draw (W)').fill('');
    await choose('Desktop PC');
    await expect(page.getByLabel('Average draw (W)')).toHaveCount(0);
    await choose('Running Services');
    await audit(page);
    await page.getByRole('button', { name: '+ Add service' }).click();
    await last.getByLabel('Service name').fill('Uptime Kuma');
    await last.getByLabel('Purpose').fill('Monitoring');
    await page.getByRole('button', { name: 'Move service 2 up' }).click();
    await save();
    expect((await submit(before.data, before.version)).status()).toBe(409);
    expect(await readFile(join(sandbox, 'content/portfolio.json'), 'utf8')).toBe(original);
    await edit();
    await expect(page.getByLabel('Service name').first()).toHaveValue('Uptime Kuma');
    await choose('Unraid');
    await expect(page.getByLabel('Component', { exact: true }).first()).toHaveValue('GPU');
    await expect(page.getByLabel('Average draw (W)')).toHaveValue('27.5');
    await page.route('**/assets/factory-3d*.js', (route) => route.abort());
    await page.goto(local + '/preview/#homelab');
    await expect(page.locator('#homelab-heading')).toHaveText('My workshop.');
    await expect(page.locator('.lab-tab-name').first()).toHaveText('Self-hosted');
    await expect(page.locator('.lab-views [value="unraid"]')).toHaveAttribute('data-caption', 'Card <test> · Processor');
    await expect(page.locator('.lab-services li').first()).toContainText('Uptime Kuma');
    await expect(page.locator('.service-total')).toHaveText('2');
    await expect(page.locator('.lab-services .line-purpose').first()).toHaveText('Monitoring');
    await expect(page.locator('.service-toggle')).toHaveCount(0);
    await expect(page.locator('.lab-services li').last()).toContainText('Sample');
    await page.locator('.lab-views label:has([value=unraid])').click();
    await expect(page.locator('.lab-services')).toBeHidden();
    await expect(page.locator('.lab-parts:visible')).toHaveAccessibleName('Rack & NAS');
    await expect(page.locator('.lab-energy:visible')).toContainText('240.9 kWh/year');
    await page.locator('.lab-views label:has([value=truenas])').click();
    await expect(page.locator('.lab-energy:visible')).toHaveText('Not measured yet');
    await edit();
    page.on('dialog', (dialog) => dialog.accept());
    await choose('Unraid');
    await page.getByRole('button', { name: 'Delete component 1' }).click();
    await choose('Running Services');
    await page.getByRole('button', { name: 'Delete service 1' }).click();
    await page.getByLabel('Service name').fill('Local app');
    await save();
    const { data } = await state();
    expect(data.homelab.services.items).toEqual([{ name: 'Local app', purpose: 'Storage' }]);
    expect((await request.get(base + '/media/services/uptime-kuma.svg')).status()).toBe(404);
    expect((await request.get(base + '/licenses/uptime-kuma-MIT.txt')).status()).toBe(404);
    expect((await request.get(local + '/logos/uptime-kuma.svg')).status()).toBe(404);
    expect(data.homelab.unraid.parts).toEqual(draft.homelab.unraid.parts);
  } finally {
    expect((await submit(initial.data, (await state()).version)).ok()).toBe(true);
  }
});

test('missing 3D module leaves navigation, skill ratings and the still usable', async ({ page }) => {
  await page.route('**/factory-3d*.js', (route) => route.abort());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(base);
  await expect(page.locator('.model img')).toBeVisible();
  await expect(page.locator('.pause')).toBeHidden();
  await page.locator('nav a[href="#skills"]').click();
  await page.locator('.skill').nth(3).click();
  await expect(page.locator('.reading')).toContainText(portfolio.skills[3].title);
  await expect(page.locator('.phase')).toHaveText(`Level ${portfolio.skills[3].level}/5`);
});

// Expose the scene only in the test page, keeping production globals clean.
async function observeScene(page) {
  await page.route('**/assets/main-3d*.js', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\nwindow.readModel = () => machine?.inspect();',
    });
  });
}

test('one continuous line carries loads through CNC, career, skills and homelab', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The software WebGL test targets Chromium.');
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1060, height: 724 });
  await observeScene(page);
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(base);
  await page.waitForSelector('.model.live');
  const start = await page.evaluate(() => {
    window.samples = [];
    const sample = () => {
      const frame = window.readModel();
      if (frame) window.samples.push(frame);
      requestAnimationFrame(sample);
    };
    sample();
    return window.samples[0];
  });
  expect(start.position[0]).toBeLessThan(-15);
  const visit = (id) =>
    page.evaluate((id) => document.getElementById(id).scrollIntoView({ behavior: 'instant' }), id);
  const settle = async (phase, stop) => {
    await page.waitForFunction(
      ([phase, stop]) => {
        const s = window.samples.at(-1);
        return s.phase === phase && Math.abs(s.progress - stop) < 0.001;
      },
      [phase, stop],
      { timeout: 24000 },
    );
    return page.evaluate(() => window.samples.at(-1));
  };
  await visit('projects');
  await page.locator('.tabs button').nth(1).click();
  const project = await settle('Clamped', 1);
  expect(project.x).toBeCloseTo(1.8);
  expect(project.position[0]).toBeCloseTo(5.3, 0);
  await visit('about');
  await page.locator('.milestone').nth(1).focus();
  const career = await settle('Presenting', 2);
  expect(career.held).toBe('career');
  expect(career.selected).toBe(1);
  expect(career.position[0]).toBeGreaterThan(project.position[0]);
  await visit('skills');
  // Exercise an actual transfer even if the first two selected ratings match.
  const { skills, homelab } = await readContent();
  const index = skills.findIndex(({ level }) => level !== skills[0].level);
  expect(index).toBeGreaterThan(0);
  await page.locator('.skill').nth(index).focus();
  const gauge = await settle('Measured', 3);
  expect(gauge.skill).toBe(index);
  expect(gauge.gauge).toBeCloseTo(slotX(skills[index].level));
  expect(gauge.position[0]).toBeGreaterThan(career.position[0]);
  await visit('homelab');
  await expect(page.locator('.lab-services')).toBeVisible();
  await expect(page.locator('.lab-footer')).toBeHidden();
  await page.locator('.lab-views label:has([value=unraid])').click();
  for (const [view, x] of [['unraid', 24], ['truenas', 27], ['desktop', 29]]) {
    const table = page.locator('.lab-specs dl:visible');
    await expect(table).toHaveAttribute('data-system', view);
    await expect(table).toContainText(homelab[view].parts[0].value.split('\n')[0]);
    await expect(page.locator('.lab-footer')).toBeVisible({ visible: view === 'unraid' });
    await expect(page.locator('.drive-cycle')).toBeVisible({ visible: view === 'unraid' });
    await expect(page.locator('.lab-energy:visible')).toHaveCount(view === 'desktop' ? 0 : 1);
    await expect(page.locator('.lab-services')).toBeHidden();
    await expect(page.locator('.reading strong')).toHaveText(homelab[view].title);
    await page.waitForFunction(([view, x]) => {
      const s = window.samples.at(-1);
      return s.system === view && Math.abs(s.position[0] - x) < 1 && s.position[2] < 9;
    }, [view, x]);
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.locator('.lab-services')).toBeVisible();
  await expect(page.locator('.lab-footer')).toBeHidden();
  const lab = await settle('Installed', 4);
  expect(lab.position[0]).toBeGreaterThan(gauge.position[0]);
  await page.locator('.lab-views label:has([value=unraid])').click();
  await expect(page.locator('.drive-cycle')).toBeEnabled();
  await page.waitForFunction(() => window.samples.at(-1).position[2] < 9);
  await page.locator('.drive-cycle').click();
  await expect(page.locator('.lab-views [value=unraid]')).toBeChecked();
  await page.waitForFunction(() => window.samples.at(-1).position[2] > 9);
  await settle('Unloaded', 4);
  await page.waitForFunction(() => window.samples.at(-1).position[2] < 9);
  await expect(page.locator('.lab-views [value=unraid]')).toBeChecked();
  await visit('contact');
  const end = await settle('Online', 5);
  expect(end.position[0]).toBeGreaterThan(gauge.position[0]);
  await visit('home');
  await page.waitForFunction(() => window.samples.at(-1).position[0] < -15);
  const stats = await page.evaluate(() => ({
    collisions: window.samples.flatMap((frame) => frame.collisions).slice(0, 5),
    phases: [...new Set(window.samples.map((frame) => frame.phase))],
    carried: [...new Set(window.samples.map((frame) => frame.held))],
    between: [0, 1, 2, 3, 4].map((i) =>
      window.samples.some((s) => s.progress > i + 0.2 && s.progress < i + 0.8),
    ),
  }));
  expect(stats.collisions).toEqual([]);
  expect(stats.phases).toEqual(
    expect.arrayContaining(['Opening CNC', 'Unloading', 'Transfer', 'Indexing', 'Measuring', 'Opening rack', 'Inserting', 'Closing rack']),
  );
  expect(stats.carried).toEqual(expect.arrayContaining(['project', 'career', 'skill', 'tray']));
  expect(stats.between).toEqual([true, true, true, true, true]);
  expect(errors).toEqual([]);
});

test('high-density non-touch displays keep a sharp hall, skill display and fallback still', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The software WebGL test targets Chromium.');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    reducedMotion: 'no-preference',
    hasTouch: false,
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2 }));
    await page.goto(base);
    const background = page.locator('.hall-backdrop');
    const canvas = page.locator('#factory-canvas');
    await expect(background).toBeVisible({ timeout: 15000 });
    await expect(background).toHaveJSProperty('width', 1170);
    await page.locator('.pause').click();
    await expect(background).toHaveCount(0);
    await expect(canvas).toHaveJSProperty('width', 1170);
    await page.locator('.pause').click();
    await page.evaluate(() => {
      document.getElementById('skills').scrollIntoView({ behavior: 'instant' });
      document.querySelectorAll('.skill')[3].focus({ preventScroll: true });
    });
    await expect(page.locator('.phase')).toHaveText(`Level ${portfolio.skills[3].level}/5`);
    await expect(page.locator('.hud-live-text')).toContainText('Measured', { timeout: 21000 });
    await expect(canvas).toHaveJSProperty('width', 1170);
    await page.locator('.theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.model.live')).toBeVisible();
    await page.evaluate(() => {
      document
        .querySelector('#factory-canvas')
        .getContext('webgl2')
        .getExtension('WEBGL_lose_context')
        .loseContext();
    });
    await expect(background).toHaveCount(0);
    await page.setViewportSize({ width: 1000, height: 670 });
    await page.waitForFunction(() =>
      document.querySelector('.model img').currentSrc.endsWith('/gantry-4k-light.webp'),
    );
    await page.locator('.model img').evaluate((image) => image.decode());
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

const phone = {
  viewport: { width: 440, height: 956 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 3,
};

test('mobile 3D starts, moves real loads and recovers at the selected station', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The software WebGL test targets Chromium.');
  test.setTimeout(90000);
  const context = await browser.newContext({ ...phone, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    const errors = [];
    const stills = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('request', (req) => {
      if (/\/(infeed|inspection|conveyor|gauge|homelab|line)(-light)?\.webp$/.test(req.url())) stills.push(req.url());
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 6 }));
    await observeScene(page);
    await page.goto(base);
    await expect(page.locator('.scene-mode')).toHaveCount(0);
    const live = page.locator('.model.live');
    await expect(live).toHaveClass(/economy/, { timeout: 20000 });
    await page.waitForFunction(() => window.readModel()?.held === 'project');
    const start = await page.evaluate(() => window.readModel());
    await page.waitForFunction(({ x, y }) => {
      const current = window.readModel();
      return Math.abs(x - current.x) + Math.abs(y - current.y) > 0.1;
    }, start);
    expect(stills).toEqual([]);
    await expect(page.locator('.hall-backdrop')).toHaveCount(0);
    const area = await live.boundingBox();
    async function checkFloorClearance() {
      const canvas = await page.locator('#factory-canvas').boundingBox();
      const bottom = canvas.y + canvas.height;
      for (const selector of ['.gantry-explainer', '.director-hud']) {
        const bar = await page.locator(selector).boundingBox();
        expect(bottom <= bar.y + 1 || bar.y + bar.height <= canvas.y + 1, selector).toBe(true);
      }
    }
    await checkFloorClearance();
    await page.locator('.pause').tap();
    await expect(page.locator('#factory-canvas')).toHaveJSProperty('width', 1320);
    await page.locator('.pause').tap();
    await page.locator('.hud-station-btn[href="#skills"]').tap();
    await page.waitForFunction(() => Math.abs(window.readModel().progress - 3) < 0.001);
    const compact = await live.boundingBox();
    expect(compact.y + compact.height).toBeLessThan(area.height - 30);
    await checkFloorClearance();
    await page.locator('.skill').nth(3).tap();
    await expect(page.locator('.reading')).toContainText(portfolio.skills[3].title);
    await page.waitForFunction(
      () => window.readModel().phase === 'Measured' && window.readModel().skill === 3,
    );
    const after = await page.evaluate(() => window.readModel());
    expect(after.position[0]).toBeGreaterThan(start.position[0]);
    expect(after.collisions).toEqual([]);
    await page.evaluate(() => {
      window.loss = document
        .querySelector('#factory-canvas')
        .getContext('webgl2')
        .getExtension('WEBGL_lose_context');
      window.loss.loseContext();
    });
    await expect(page.locator('html')).toHaveAttribute('data-line', 'failed');
    await expect(page.locator('.pause')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-station', 'skills');
    await page.evaluate(() => window.loss.restoreContext());
    await expect(live).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.reading')).toContainText(portfolio.skills[3].title);
    await page.setViewportSize({ width: 956, height: 440 });
    await page.waitForFunction(() => Math.abs(window.readModel().progress - 3) < 0.001);
    await expect(page.locator('.skill').nth(3)).toBeInViewport();
    await expect(page.locator('.reading')).toContainText(portfolio.skills[3].title);
    const landscape = await live.boundingBox();
    const card = await page.locator('#skills h2').boundingBox();
    expect(landscape.x).toBeGreaterThanOrEqual(card.x + card.width);
    expect(landscape.height).toBe(440);
    await checkFloorClearance();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('a phone with a first WebGL paint but no animation frames releases the frozen view', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The software WebGL test targets Chromium.');
  const context = await browser.newContext({ ...phone, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        if (callback.name === 'animate') return 0;
        return request(callback);
      };
    });
    await page.goto(base);
    await expect(page.locator('.model.live')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('html')).toHaveAttribute('data-line', 'failed', { timeout: 12000 });
    await expect(page.locator('.scene-mode')).toHaveCount(0);
    await expect(page.locator('.model')).toHaveCSS('position', 'absolute');
    await expect(page.locator('.pause')).toBeHidden();
  } finally {
    await context.close();
  }
});

test('mobile starts 3D even under reduced motion and falls back to station stills only when WebGL is unavailable', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Mobile viewport emulation requires Chromium or WebKit.');
  const context = await browser.newContext({ ...phone, reducedMotion: 'reduce' });
  try {
    if (browserName === 'chromium') {
      const livePage = await context.newPage();
      await livePage.goto(base);
      await expect(livePage.locator('.scene-mode')).toHaveCount(0);
      await expect(livePage.locator('.model.live')).toBeVisible({ timeout: 15000 });
      await expect(livePage.locator('.tour')).toBeVisible();
      await livePage.close();
    }
    const page = await context.newPage();
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      window.webglAttempts = 0;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        if (type.startsWith('webgl')) {
          window.webglAttempts++;
          return null;
        }
        return original.call(this, type, options);
      };
    });
    await page.goto(base);
    await expect(page.locator('.scene-mode')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-line', 'failed');
    expect(await page.evaluate(() => window.webglAttempts)).toBeGreaterThan(0);
    await expect(page.locator('.pause')).toBeHidden();
    const animation = await page
      .locator('.model')
      .evaluate((el) => getComputedStyle(el, '::after').backgroundImage);
    expect(animation).toContain('/media/infeed.webp');
    for (const suffix of ['', '-light']) {
      const preview = await page.request.get(base + '/media/infeed' + suffix + '.webp');
      const meta = await sharp(await preview.body(), { animated: true }).metadata();
      expect(meta.loop).toBe(1);
      expect(meta.pages).toBeGreaterThan(1);
      expect(meta.delay.reduce((sum, delay) => sum + delay, 0)).toBeLessThan(5000);
    }
    await expect(page.locator('.model')).toHaveCSS('position', 'absolute');
    for (const [section, view] of [
      ['projects', 'inspection'],
      ['about', 'conveyor'],
      ['skills', 'gauge'],
      ['homelab', 'homelab'],
      ['contact', 'line'],
    ]) {
      await page.locator(`.hud-station-btn[href="#${section}"]`).tap();
      await expect(page.locator('html')).toHaveAttribute('data-station', section);
      await expect(page.locator('.model img')).not.toBeInViewport();
      const image = await page
        .locator('#' + section)
        .evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
      expect(image).toContain('/media/' + view + '.webp');
    }
    await page.locator('.theme').tap();
    const images = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.model'), '::after').backgroundImage,
      getComputedStyle(document.querySelector('#skills'), '::before').backgroundImage,
      getComputedStyle(document.querySelector('#homelab'), '::before').backgroundImage,
    ]);
    expect(images[0]).toContain('/media/infeed-light.webp');
    expect(images[1]).toContain('/media/gauge-light.webp');
    expect(images[2]).toContain('/media/homelab-light.webp');
    await page.locator('.theme').tap();
    await expect(page.locator('.model img')).toHaveAttribute('src', './media/gantry.webp');
  } finally {
    await context.close();
  }
});

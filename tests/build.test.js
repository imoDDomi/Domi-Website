import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function isolatedBuild(mutate) {
  const sandbox = await mkdtemp(join(process.cwd(), '.build-unit-'));
  try {
    for (const dir of ['scripts', 'content', 'media', 'assets', 'licenses', 'LICENSE', 'robots.txt']) {
      await cp(dir, join(sandbox, dir), { recursive: true });
    }
    if (mutate) await mutate(sandbox);
    const { build, output } = await import(
      pathToFileURL(join(sandbox, 'scripts', 'build.js')).href + `?t=${Date.now()}-${Math.random()}`
    );
    const manifest = await build();
    return { sandbox, output, manifest };
  } catch (error) {
    await rm(sandbox, { recursive: true, force: true });
    throw error;
  }
}

test('build outputs content-hashed CSS/JS assets and rewrites HTML and ESM references', async () => {
  const { sandbox, output, manifest } = await isolatedBuild();
  try {
    const hashed = /^assets\/(?:vendor\/)?[\w.-]+\.[0-9a-f]{8}\.(?:js|css)$/;
    for (const [source, target] of Object.entries(manifest)) {
      assert.match(target, hashed, `${source} -> ${target}`);
      assert.notEqual(source, target);
      await stat(join(output, target));
      await assert.rejects(() => stat(join(output, source)), { code: 'ENOENT' });
    }

    const indexHtml = await readFile(join(output, 'index.html'), 'utf8');
    assert.ok(indexHtml.includes('./' + manifest['assets/main-3d.css']));
    assert.ok(indexHtml.includes('./' + manifest['assets/main-3d.js']));
    assert.ok(!indexHtml.includes('./assets/main-3d.css'));
    assert.ok(!indexHtml.includes('./assets/main-3d.js'));
    assert.match(indexHtml, /id="homelab"/);
    for (const suffix of ['', '-light']) await stat(join(output, 'media/homelab' + suffix + '.webp'));

    for (const page of ['impressum.html', 'datenschutz.html']) {
      const html = await readFile(join(output, page), 'utf8');
      assert.ok(html.includes('./' + manifest['assets/main-3d.css']), page);
      assert.ok(!html.includes('./assets/main-3d.css'), page);
    }

    const mainJs = await readFile(join(output, manifest['assets/main-3d.js']), 'utf8');
    assert.ok(mainJs.includes('./' + manifest['assets/factory-3d.js'].slice('assets/'.length)));
    assert.ok(!mainJs.includes("'./factory-3d.js'"));

    const factoryJs = await readFile(join(output, manifest['assets/factory-3d.js']), 'utf8');
    for (const dep of [
      'assets/vendor/three.module.min.js',
      'assets/pbr-3d.js',
      'assets/homelab-3d.js',
      'assets/motion.js',
      'assets/render-quality.js',
    ]) {
      assert.ok(factoryJs.includes('./' + manifest[dep].slice('assets/'.length)), dep);
    }
    assert.ok(!factoryJs.includes("'./pbr-3d.js'"));
    assert.ok(!factoryJs.includes("'./motion.js'"));
    const lab = await readFile(join(output, manifest['assets/homelab-3d.js']), 'utf8');
    assert.ok(lab.includes('./' + manifest['assets/homelab-hardware.js'].slice('assets/'.length)));
    assert.ok(!lab.includes("'./homelab-hardware.js'"));
    for (const id of ['unraid', 'truenas', 'desktop']) {
      assert.ok(indexHtml.includes(`class="lab-parts" data-system="${id}"`));
    }
    assert.equal(indexHtml.match(/class="lab-energy"/g).length, 2);
    await assert.rejects(() => stat(join(output, 'content', 'homelab.json')), { code: 'ENOENT' });
    assert.ok(!factoryJs.includes("'./render-quality.js'"));
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

test('build ships only selected service logos and their matching credits and licenses', async () => {
  const { sandbox, output } = await isolatedBuild(async (root) => {
    const path = join(root, 'content/homelab.json');
    const lab = JSON.parse(await readFile(path));
    lab.services.items = [
      { name: 'Syncthing', purpose: 'Sync', logo: 'syncthing' },
      { name: 'Kimai', purpose: 'Time', logo: 'kimai' },
      { name: 'Tailscale', purpose: 'Private access', logo: 'tailscale' },
      { name: 'WireGuard', purpose: 'VPN', logo: 'wireguard' },
    ];
    await writeFile(path, JSON.stringify(lab));
  });
  try {
    const credits = await readFile(join(output, 'impressum.html'), 'utf8');
    assert.match(credits, /Syncthing logo/);
    assert.match(credits, /Kimai logo/);
    assert.match(credits, /CC BY-SA 4.0/);
    assert.match(credits, /Tailscale is a registered trademark of Tailscale Inc\./);
    assert.match(credits, /WireGuard is a registered trademark of Jason A\. Donenfeld/);
    assert.match(credits, /href="\.\/licenses\/tailscale-BSD-3-Clause.txt"/);
    assert.match(credits, /href="\.\/licenses\/wireguard-MIT.txt"/);
    assert.doesNotMatch(credits, /Firefox|Stonkarr|Jellyfin|Uptime Kuma|{{serviceCredits}}/);
    for (const path of [
      'media/services/syncthing.svg', 'media/services/kimai.svg', 'licenses/MPL-2.0.txt',
      'media/services/tailscale.svg', 'licenses/tailscale-BSD-3-Clause.txt',
      'media/services/wireguard.svg', 'licenses/wireguard-MIT.txt',
    ]) {
      assert.deepEqual(await readFile(join(output, path)), await readFile(join(sandbox, path)));
    }
    for (const path of [
      'media/services/stonkarr.svg', 'licenses/stonkarr-MIT.txt',
      'media/services/uptime-kuma.svg', 'licenses/uptime-kuma-MIT.txt',
    ]) {
      await assert.rejects(() => stat(join(output, path)), { code: 'ENOENT' });
    }
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

test('editing a leaf module cascades hashes through factory-3d.js, main-3d.js and index.html', async () => {
  const first = await isolatedBuild();
  const second = await isolatedBuild(async (sandbox) => {
    const motionPath = join(sandbox, 'assets', 'motion.js');
    const source = await readFile(motionPath, 'utf8');
    await writeFile(motionPath, source + '\n// cache-busting check\n');
  });
  try {
    assert.notEqual(first.manifest['assets/motion.js'], second.manifest['assets/motion.js']);
    assert.notEqual(first.manifest['assets/pbr-3d.js'], second.manifest['assets/pbr-3d.js']);
    assert.notEqual(first.manifest['assets/factory-3d.js'], second.manifest['assets/factory-3d.js']);
    assert.notEqual(first.manifest['assets/main-3d.js'], second.manifest['assets/main-3d.js']);
    assert.equal(first.manifest['assets/main-3d.css'], second.manifest['assets/main-3d.css']);
  } finally {
    await rm(first.sandbox, { recursive: true, force: true });
    await rm(second.sandbox, { recursive: true, force: true });
  }
});

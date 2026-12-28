# Edit and deploy

## Local workflow

Use Node.js 22.14 or newer and run `npm ci` once. The server commands below run in the foreground. Stop them with Ctrl+C.

1. Run `npm run admin` on your workstation and open [127.0.0.1:4174](http://127.0.0.1:4174/). Use this numeric address because the editor checks the exact host.
2. Select Projects, Career & education or Skills. Add, reorder, edit or remove entries. Keep at least one entry per section. The CV groups work experience before education. Order entries within each group.
3. For public projects enter an HTTPS repository link. A private entry publishes its description without a link. A confidential entry also excludes uploads. Keep even the title, category and description generic. Use the built-in illustration or choose a still JPEG, PNG or WebP up to 5 MiB and 24 megapixels. Write useful alternative text.
4. Open **Homelab → Running Services**. Edit **Station text** and maintain one list across both NAS systems. Enter each service name and a short description of how you use it. Use the arrows to choose the first eight entries. Visitors can expand the list to see the rest. An empty list hides the tab. Omit internal names, addresses, ports and credentials.
5. Each view has its own tab label, camera title and caption. In **Unraid**, **TrueNAS SCALE** and **Desktop PC**, add, reorder or remove components. Keep at least one per machine. For each NAS, enter the average draw in watts or leave it blank if unknown. The estimate assumes 24/7 operation for 365 days. Changes to the text leave the 3D models intact.
6. **Save & build** validates all sections, updates the changed files in `content/portfolio.json` and `content/homelab.json`, and refreshes `dist/`. **Preview saved site** opens the local result. Check it before deploying. Save changes to the source files in Git as appropriate.

Uploads are re-encoded as WebP without embedded metadata. Uploading creates a file in `content/uploads/` before you save. Only referenced images are copied into a fresh build. Review unused files locally before committing. Keep a backup of the JSON and the images you use. Restore previous source files and rebuild to roll back.

The editor listens only on IPv4 loopback, checks host and origin and uses a per-process request token for writes. Any user who can access that local service can edit the site. Use it on a trusted computer. Never forward port 4174, add it to a reverse proxy or publish the checkout. The editor needs no access to the NAS.

## Automatic publication

The [publish workflow](../.github/workflows/deploy.yml) runs on pushes to `master`. A GitHub-hosted job checks the branch tip, audits the npm lockfile, runs the unit tests and builds the site without installing packages. It uploads only `dist/` for seven days. The production job requires the original repository, the owner's account, a protected `master` and the artifact ID from that build. Pull requests and manual dispatches have no deployment trigger.

The NAS job has no GitHub token permissions. It downloads that run's artifact to a fresh temporary directory, fails on a digest mismatch and checks the file types and paths in both trees before syncing to `/deploy`. It never checks out the source or runs the site's scripts. The sync removes stale website files. Keep backups and server configuration outside this directory. When adding a public file type, update both the workflow and [Nginx allowlist](../deploy/portfolio.inc).

**Treat the runner as a separate security boundary.** [GitHub advises against self-hosted runners for public repositories](https://docs.github.com/en/actions/reference/security/secure-use#hardening-for-self-hosted-runners). The registration applies to the repository. A different workflow could target the same runner without using the production environment or the checks above. Only approve external workflow runs after reviewing the exact changes and all scripts they would execute. Never approve a fork job that targets the NAS. Before adding other writers, move deployment to a private, isolated controller or a NAS-side artifact fetcher.

### Unraid checklist

- Use a dedicated, updated Linux x64 runner with Bash, GNU find and rsync installed in the image. Keep the runner process unprivileged. Disable privileged mode, host networking, host PID access and published ports. Never expose the [Docker socket or API](https://docs.docker.com/engine/security/#docker-daemon-attack-surface), a personal access token, SSH keys, other shares or Unraid configuration to jobs.
- Map only the site's dedicated directory to `/deploy` with write access. Give Nginx a [read-only mount](https://docs.docker.com/engine/storage/bind-mounts/#use-a-read-only-bind-mount) of the same files. Keep runner state and its work directory isolated from other workloads. Prefer a fresh disposable runner or a dedicated VM. Retire the old work directory when rebuilding the runner.
- Block access from the runner to the host management interface, LAN services, other containers and private VPN networks. Enforce this outside the job with firewall rules. Permit required DNS and [outgoing GitHub traffic](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#accessible-domains-by-function), including artifact storage. A Docker bridge by itself does not enforce this policy.
- In GitHub, keep `master` protected from deletion and force pushes, restrict the `production` environment to the branch `master` and require approval for every outside contributor's fork workflows. Keep the owner account protected by two-factor authentication. See the [security policy](../SECURITY.md).
- Install changes to the Nginx configuration separately as described below. A push only updates website files. After an interrupted upload, check the volume before retrying. Re-run all jobs only for the current branch tip. For rollback, revert the change in Git and push the resulting new commit.

## Nginx on Unraid

1. Run `npm run build` after source changes. The output is intended for the root of `https://polohub.de/`. A build replaces the generated `dist/` directory.
2. Back up the current site and Nginx configuration. Copy **only the contents of `dist/`** to an empty release directory on Unraid. Include the license files. Avoid merging with the old site, which can leave outdated personal material publicly accessible.
3. For a dedicated linuxserver/nginx container, mount the release directory read-only at `/portfolio`. Copy [portfolio.inc](../deploy/portfolio.inc) to `/config/nginx/portfolio.inc`. Use [linuxserver.conf](../deploy/linuxserver.conf) as the dedicated site's `/config/nginx/site-confs/default.conf`, preserving custom domain, listener and TLS settings. If the server hosts multiple sites, adapt only the portfolio server block. Avoid duplicate default servers. The stock site config can return the homepage for missing URLs. The sample returns 404 and serves static files only.
4. For the official Nginx image instead, mount the release read-only at `/usr/share/nginx/html`, [nginx.conf](../deploy/nginx.conf) at `/etc/nginx/conf.d/default.conf`, and the same [portfolio.inc](../deploy/portfolio.inc) at `/etc/nginx/portfolio.inc`. Verify actual paths, log and header settings using `nginx -T` inside the container. Run `nginx -t` before reloading. A bind mount of a directory replaced on the host can point at the old directory until the container is recreated.
5. Forward only the static web server through the reverse proxy. Restrict direct access to the origin and use HTTPS throughout with valid certificates. Redirect HTTP to HTTPS at the public edge. Disable directory listing. Check the [privacy checklist](PRIVACY.md).
6. `npm run build` outputs content-hashed CSS and JavaScript filenames, and [portfolio.inc](../deploy/portfolio.inc) marks HTML as `no-cache` (`expires -1`) while allowing long-term caching of hashed `/assets/*` files. Purge any stale Cloudflare cache once after enabling hashed assets or updating `portfolio.inc`. Verify the home page, both legal pages, contact, project links and the absolute LinkedIn preview image. Check that `/admin/`, `/api/content`, `/content/portfolio.json` and `/.git/config` are unavailable. Keep the previous release available for rollback.

## Motion and fallback behavior

Scroll or use the station links to move the camera. On tall desktop screens the project panel stays in place while scrolling through the projects. The numbered controls, arrow keys and swipes also work. Choose a career entry or skill with a pointer, touch or keyboard. The cards update immediately. The gantry finishes its current stroke and sets any load down safely before changing stations. The guided tour waits for the main operations. Use Escape to leave the tour or the pause button to stop the animation.

The renderer targets the display's pixel density up to 8,294,400 pixels (4K UHD). During movement it adjusts resolution to measured frame times and can simplify lighting under sustained load. When the camera stops at the infeed or skill station, slower devices can reuse the sharp background and redraw only the moving parts. Camera travel restores full depth rendering. Once the machine settles, the renderer smooths edges with extra samples where possible and stops requesting frames.

On phones, the live view moves up as you scroll and sits beside the cards in landscape. A single WebGL surface uses simpler lighting and avoids copying frames between canvases. Live 3D starts automatically regardless of the device's Reduce Motion setting.

If WebGL or the scene module fails, phones show individual station images that scroll with the cards along with a short infeed preview on the intro, and desktop keeps the full-page still. All career entries, skill ratings and project details remain available without JavaScript.

## Verification

- `npm test` exercises the content rules, escaping, axis limits, phase ordering, rapid retargeting and adaptive resolution.
- `npx playwright install chromium` and `npm run test:ui` run browser tests. Alternatively set `CHROMIUM_PATH` to an installed Chromium executable. Tests use disposable site copies on ephemeral loopback ports. No production service is contacted.
- `npm run dev` builds and serves the static output at [127.0.0.1:4173](http://127.0.0.1:4173/). Rebuild after changing source files.
- `npm run benchmark` runs the infeed and five camera moves in local Chromium at 1366 × 768. It reports WebGL frames submitted per second, the 95th percentile frame interval in milliseconds, average buffer width and draw calls. Run comparisons on the same machine and browser with other workloads stopped. The benchmark collects no data from visitors.

For an iPhone check, open the deployed page in Brave. Watch the gripper pick up a carrier and the status change from **Positioning** to **Lowering**. Tap **Skills**, choose a different rating and rotate the phone. Check that the selected display reaches its pad, then switch away and return. A viewport emulator cannot verify the device's graphics driver or browser settings.

After changing machine geometry or floor markings, run `npm run poster` and `npm run poster -- --light` with Chromium available. Each command regenerates the wide stills, four station views and short WebP preview for one theme. Rendering can take several minutes on a CPU.

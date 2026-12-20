# Dominik Polo · Industrial software developer

[**polohub.de**](https://polohub.de/) · Kempten, Germany

I write control software for industrial gantries and build tools for automation engineers. Scroll along a 46-metre loading gantry or take the guided tour. The CNC cell exchanges project displays, a roller conveyor presents my career, and the gantry sorts skills onto five numbered pads. At the [homelab station](concepts/homelab/), a six-axis robot loads a drive into a server rack.

- **Interface** — Semantic HTML, responsive CSS and vanilla JavaScript. The pages ship with their content already in the HTML. Manrope and JetBrains Mono are served locally.
- **Motion** — Three.js draws the factory and its carriers. A scroll-driven camera follows the line while a separate controller limits speed and acceleration. Live 3D starts automatically on desktop and mobile, falling back to station stills only if WebGL is unavailable.
- **Publishing** — A local Node.js editor manages the profile, projects, CV, skills and homelab inventory. It builds a static site for Nginx. The public server needs no application runtime or database.

With Node.js 22.14+ run `npm ci`, then `npm run dev` for the [local site](http://127.0.0.1:4173/) or `npm run admin` for the [local editor](http://127.0.0.1:4174/). Run `npm run build` to recreate `dist/`.

[Editing, tests and deployment](docs/DEPLOYMENT.md) · [Privacy checks](docs/PRIVACY.md) · [Asset credits](docs/CREDITS.md)

[MIT](LICENSE) covers the original code. Personal content, images and [third-party assets](docs/CREDITS.md) have separate terms.

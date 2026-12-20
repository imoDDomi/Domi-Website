import { systems } from './content.js';

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text) => text.replace(/[&<>"']/g, (char) => escapeMap[char]);
const number = (i) => String(i + 1).padStart(2, '0');
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14"/></svg>';

// Built-in drawings and uploaded pictures are shared with the 3D carriers.
function project(p, i) {
  const media = p.image ?? p.art + '.svg';
  const link = p.repo
    ? `<a class="project-link" href="${escape(p.repo)}" rel="noopener noreferrer" target="_blank">View repository ${arrow}<span class="sr-only"> for ${escape(p.title)}</span></a>`
    : `<span class="confidential private"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>${p.visibility === 'confidential' ? 'Confidential work' : 'Private repository'}</span>`;
  return `<article class="project-panel project" id="project-${i + 1}">
            <div class="project-media"><img src="./media/${media}" alt="${escape(p.alt ?? '')}" loading="lazy"></div>
            <div class="project-meta-cat">${number(i)} / <span>${escape(p.stack)}</span></div>
            <h3>${escape(p.title)}</h3>
            <p>${escape(p.description)}</p>
            ${link}
          </article>`;
}

function timeline(data) {
  let i = 0;
  return ['Experience', 'Education']
    .map((kind) => {
      const entries = data.filter((c) => c.kind === kind);
      if (!entries.length) return '';
      return `<h3 class="resume-subheading">${kind}</h3>
        <div class="timeline-list">${entries
          .map(
            (c) => `<button class="carrier-item milestone" type="button" disabled data-kind="${kind}">
            <span class="carrier-head"><span class="period">${escape(c.period)}</span><b>${number(i++)}</b></span>
            <strong>${escape(c.title)}</strong>
            <span class="carrier-org">${escape(c.organization)}</span>
            <span class="description">${escape(c.description)}</span>
          </button>`,
          )
          .join('\n          ')}</div>`;
    })
    .join('\n        ');
}

function skill(s) {
  const pips = Array.from({ length: 5 }, (_, i) => (i < s.level ? '<i class="lit"></i>' : '<i></i>')).join(
    '',
  );
  return `<button class="skill-chip skill" type="button" disabled data-level="${s.level}">
          <span class="skill-chip-top"><strong>${escape(s.title)}</strong><small>${s.level} / 5</small></span>
          <span class="skill-pips" aria-hidden="true">${pips}</span>
          <span class="description">${escape(s.description)}</span>
        </button>`;
}

function labTabs(lab) {
  const count = lab.services.items.length;
  const views = count ? ['services', ...systems] : systems;
  return views.map((id, i) => {
    const { tab, title, caption } = lab[id];
    const total = id === 'services' ? `<span class="service-total" aria-hidden="true">${count}</span>` : '';
    return `<label><input class="sr-only" type="radio" name="lab-view" value="${id}"${i === 0 ? ' checked' : ''}
      data-title="${escape(title)}" data-caption="${escape(caption)}">
      <span class="lab-tab-name">${escape(tab)}</span>${total}</label>`;
  }).join('\n');
}

function serviceList({ tab, previewSize, items }) {
  if (!items.length) return '';
  const rows = items.map(({ name, purpose }, i) =>
    `<li><span class="line-number" aria-hidden="true">${number(i)}</span>
      <strong>${escape(name)}</strong><span class="line-purpose">${escape(purpose)}</span></li>`,
  );
  const toggle = items.length > previewSize
    ? `<button type="button" class="service-toggle" aria-controls="service-list" aria-expanded="false"
        data-limit="${previewSize}" hidden>Show all ${items.length} services</button>`
    : '';
  return `<div class="lab-services" data-system="services">
    <ol id="service-list" role="list" aria-label="${escape(tab)}">${rows.join('\n')}</ol>${toggle}
  </div>`;
}

function hardware(lab) {
  const details = [];
  for (const id of systems) {
    const { title, parts, watts } = lab[id];
    const rows = parts.map(({ label, value }) =>
      `<dt>${escape(label)}</dt><dd>${escape(value).replaceAll('\n', '<br>')}</dd>`);
    if (id !== 'desktop') {
      const energy = watts === null ? 'Not measured yet'
        : `${watts} W avg · ≈ ${(watts * 24 * 365 / 1000).toFixed(1)} kWh/year (24/7)`;
      rows.push(`<dt>Energy use</dt><dd class="lab-energy">${energy}</dd>`);
    }
    details.push(`<dl class="lab-parts" data-system="${id}" aria-label="${escape(title)}">${rows.join('\n')}</dl>`);
  }
  return details.join('\n');
}

export function render(template, data) {
  const lab = data.homelab;
  const heading = data.profile.heading.split(/\r?\n/).map(escape);
  heading[heading.length - 1] = `<span>${heading.at(-1)}</span>`;
  const slots = {
    profileHeading: heading.join('<br>'),
    profileIntro: escape(data.profile.intro),
    profileFocus: escape(data.profile.focus),
    profileRole: escape(data.profile.role),
    profileTags: escape(data.profile.tags),
    projects: data.projects.map(project).join('\n          '),
    tabs: data.projects
      .map(
        (p, i) =>
          `<button class="pallet-tab" type="button" aria-label="Project ${number(i)}, ${escape(p.title)}">${number(i)}</button>`,
      )
      .join(''),
    career: timeline(data.career),
    skills: data.skills.map(skill).join('\n        '),
    labLabel: escape(lab.eyebrow),
    labHeading: escape(lab.heading).replace(/\S+$/, '<span>$&</span>'),
    labIntro: escape(lab.intro),
    labTabs: labTabs(lab),
    homelab: serviceList(lab.services) + hardware(lab),
    rackTitle: escape(lab.unraid.title),
  };
  return template.replace(/{{(\w+)}}/g, (_, key) => slots[key]);
}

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

export function render(template, data) {
  const slots = {
    projects: data.projects.map(project).join('\n          '),
    tabs: data.projects
      .map(
        (p, i) =>
          `<button class="pallet-tab" type="button" aria-label="Project ${number(i)}, ${escape(p.title)}">${number(i)}</button>`,
      )
      .join(''),
    career: timeline(data.career),
    skills: data.skills.map(skill).join('\n        '),
  };
  return template.replace(/{{(\w+)}}/g, (_, key) => slots[key]);
}

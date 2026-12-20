import { readFile } from 'node:fs/promises';

export const profileFile = new URL('../content/profile.json', import.meta.url);
export const contentFile = new URL('../content/portfolio.json', import.meta.url);
export const homelabFile = new URL('../content/homelab.json', import.meta.url);
export const uploadDir = new URL('../content/uploads/', import.meta.url);
export const imagePattern = /^[a-f0-9]{64}\.webp$/;
const artwork = ['editor', 'extension', 'chart', 'bot', 'document'];

export class InputError extends Error {}

function field(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new InputError(`Enter a ${name} (up to ${max} characters).`);
  }
  return value.trim();
}

function option(value, name, choices) {
  if (!choices.includes(value)) throw new InputError(`Choose a valid ${name}.`);
  return value;
}

function repository(value) {
  const raw = field(value, 'repository URL', 300);
  if (!URL.canParse(raw)) throw new InputError('Enter an HTTPS repository URL.');
  const url = new URL(raw);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname === '/' ||
    !url.hostname.includes('.')
  ) {
    throw new InputError('Use an HTTPS repository link without credentials, query or fragment.');
  }
  return url.href;
}

function project(item) {
  const visibility = option(item.visibility, 'visibility', ['public', 'private', 'confidential']);
  const data = { stack: field(item.stack, 'technology or category', 64), visibility };
  if (visibility === 'public') data.repo = repository(item.repo);
  else if (item.repo) throw new InputError('Remove repository links from non-public projects.');
  if (item.image) {
    if (visibility === 'confidential')
      throw new InputError('Confidential projects use built-in artwork only.');
    if (typeof item.image !== 'string' || !imagePattern.test(item.image))
      throw new InputError('Invalid image.');
    data.image = item.image;
    data.alt = field(item.alt, 'short image description', 160);
  }
  data.art = option(item.art ?? 'document', 'illustration', artwork);
  return data;
}

const sections = {
  projects: project,
  career: (item) => ({
    kind: option(item.kind, 'career category', ['Experience', 'Education']),
    period: field(item.period, 'period', 40),
    organization: field(item.organization, 'organization', 100),
  }),
  skills: (item) => ({ level: option(item.level, 'skill level', [1, 2, 3, 4, 5]) }),
};

// These keys also identify the three camera stops. The lists within them
// are editable, while software is deliberately independent of the hosts.
export const systems = ['unraid', 'truenas', 'desktop'];

function labView(view, id) {
  return {
    tab: field(view?.tab, `${id} tab label`, 20),
    title: field(view.title, `${id} camera title`, 60),
    caption: field(view.caption, `${id} camera caption`, 160),
  };
}

function services(view) {
  if (!Array.isArray(view?.items) || view.items.length > 100)
    throw new InputError('Keep up to 100 services in the shared list.');
  const seen = new Set();
  const items = view.items.map((item, i) => {
    const name = field(item?.name, `service name at row ${i + 1}`, 48);
    const purpose = field(item.purpose, `service description at row ${i + 1}`, 96);
    if (seen.has(name.toLowerCase())) throw new InputError(`Service at row ${i + 1} is already listed.`);
    seen.add(name.toLowerCase());
    return { name, purpose };
  });
  const previewSize = view.previewSize === undefined ? 8 : view.previewSize;
  if (!Number.isInteger(previewSize) || previewSize < 1 || previewSize > 100)
    throw new InputError('Choose between 1 and 100 services for the initial list.');
  return { ...labView(view, 'services'), previewSize, items };
}

function homelab(input) {
  const lab = {
    eyebrow: field(input?.eyebrow, 'station label', 48),
    heading: field(input.heading, 'homelab heading', 48),
    intro: field(input.intro, 'homelab introduction', 260),
    services: services(input.services),
  };
  for (const id of systems) {
    const system = input?.[id];
    if (!Array.isArray(system?.parts) || !system.parts.length || system.parts.length > 100)
      throw new InputError(`Keep between 1 and 100 components in ${id}.`);
    const data = labView(system, id);
    if (id !== 'desktop') {
      const { watts } = system;
      if (watts !== null && (!Number.isFinite(watts) || watts < 0 || watts > 10000))
        throw new InputError(`Enter an average draw between 0 and 10,000 W for ${id} or leave it blank.`);
      data.watts = watts;
    }
    data.parts = system.parts.map((part, i) => ({
      label: field(part?.label, `${id} component name at row ${i + 1}`, 24),
      value: field(part.value, `${id} specification at row ${i + 1}`, 180),
    }));
    lab[id] = data;
  }
  return lab;
}

// Copy only fields used by the templates. Unknown fields never reach the output.
export function validate(data) {
  const result = {};
  for (const [section, details] of Object.entries(sections)) {
    const list = data?.[section];
    if (!Array.isArray(list) || !list.length || list.length > 100) {
      throw new InputError(`Keep between 1 and 100 entries in ${section}.`);
    }
    result[section] = list.map((item, index) => {
      try {
        return {
          title: field(item?.title, 'title', section === 'skills' ? 45 : 72),
          description: field(item.description, 'description', section === 'skills' ? 160 : 360),
          ...details(item),
        };
      } catch (error) {
        throw new InputError(`${section} #${index + 1} — ${error.message}`);
      }
    });
  }
  const profile = data.profile;
  result.profile = {
    heading: field(profile?.heading, 'profile heading', 72),
    intro: field(profile.intro, 'introduction', 260),
    focus: field(profile.focus, 'additional focus', 180),
    role: field(profile.role, 'profile role', 72),
    tags: field(profile.tags, 'profile skills', 120),
  };
  result.homelab = homelab(data.homelab);
  return result;
}

export async function readContent() {
  const [portfolio, profile, homelab] = await Promise.all(
    [contentFile, profileFile, homelabFile].map(async (file) => JSON.parse(await readFile(file, 'utf8'))),
  );
  return validate({ ...portfolio, profile, homelab });
}

import { readFile } from 'node:fs/promises';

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

function homelab(input) {
  const lab = {};
  for (const id of systems) {
    const system = input?.[id];
    if (!Array.isArray(system?.parts) || !system.parts.length || system.parts.length > 100)
      throw new InputError(`Keep between 1 and 100 components in ${id}.`);
    const data = { title: field(system.title, `${id} title`, 60) };
    if (id !== 'desktop') {
      const { watts } = system;
      if (watts !== null && (!Number.isFinite(watts) || watts < 0 || watts > 10000))
        throw new InputError(`Enter an average draw between 0 and 10,000 W for ${id} or leave it blank.`);
      data.watts = watts;
    }
    data.parts = system.parts.map((part, i) => ({
      label: field(part?.label, `${id} component name at row ${i + 1}`, 24),
      value: field(part.value, `${id} specification at row ${i + 1}`, 180),
      overview: option(part.overview, 'overview setting', [true, false]),
    }));
    lab[id] = data;
  }
  if (!Array.isArray(input.containers) || input.containers.length > 100)
    throw new InputError('Keep up to 100 containers in the shared list.');
  lab.containers = input.containers.map((item, i) => ({
    name: field(item?.name, `container name at row ${i + 1}`, 48),
    purpose: field(item.purpose, `container purpose at row ${i + 1}`, 96),
    example: option(item.example, 'example setting', [true, false]),
  }));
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
  result.homelab = homelab(data.homelab);
  return result;
}

export async function readContent() {
  const [portfolio, lab] = await Promise.all([contentFile, homelabFile].map((file) => readFile(file, 'utf8')));
  return validate({ ...JSON.parse(portfolio), homelab: JSON.parse(lab) });
}

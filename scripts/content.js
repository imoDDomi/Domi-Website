import { readFile } from 'node:fs/promises';

export const contentFile = new URL('../content/portfolio.json', import.meta.url);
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
  return result;
}

export async function readContent() {
  return validate(JSON.parse(await readFile(contentFile, 'utf8')));
}

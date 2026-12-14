const $ = (selector) => document.querySelector(selector);
const form = $('form');
const labels = { projects: 'project', career: 'milestone', skills: 'skill' };
let section = 'projects',
  index = 0,
  dirty = false,
  busy = false;

function message(text, error = false) {
  $('#message').textContent = text;
  $('#message').classList.toggle('error', error);
}
const response = await fetch('/api/content');
if (!response.ok) {
  message('Could not load the portfolio. Check the terminal and reload.', true);
  throw new Error('Editor unavailable');
}
const { data, token, version: initial } = await response.json();
let version = initial;
const entries = () => data[section];
const current = () => entries()[index];

function changed() {
  dirty = true;
  $('#save').disabled = busy;
  message('Unsaved changes. Save to refresh the local preview and dist/ folder.');
}
function lock(value) {
  busy = value;
  $('main .columns').inert = value;
  $('.categories').inert = value;
  $('#save').disabled = value || !dirty;
}
async function post(path, body, type) {
  const result = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': type, 'X-Editor-Token': token, 'If-Match': version },
    body,
  });
  if (!result.ok) throw new Error(await result.text());
  return result.json();
}

function element(tag, text) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}
function field(key, title, options = {}) {
  const label = element('label', title);
  const control = element(options.choices ? 'select' : options.multiline ? 'textarea' : 'input');
  control.name = key;
  if (options.choices) {
    options.choices.forEach((value) => control.append(new Option(value, value)));
  } else {
    if (!options.multiline) control.type = options.type || 'text';
    control.maxLength = options.max || 72;
  }
  control.required = true;
  control.value = current()[key] ?? '';
  control.addEventListener('input', () => {
    current()[key] = key === 'level' ? Number(control.value) : control.value;
    if (key === 'title') $('#entries').children[index].textContent = control.value || 'Untitled';
    changed();
  });
  label.append(control);
  form.append(label);
  return control;
}

function projectFields() {
  const item = current();
  field('stack', 'Technologies or category', { max: 64 });
  const visibility = field('visibility', 'Repository visibility', {
    choices: ['public', 'private', 'confidential'],
  });
  visibility.addEventListener('change', () => {
    if (item.visibility !== 'public') delete item.repo;
    if (item.visibility === 'confidential') {
      delete item.image;
      delete item.alt;
      item.art = 'document';
    }
    render();
  });
  if (item.visibility === 'public') field('repo', 'Repository URL', { type: 'url', max: 300 });
  else
    form.append(
      element(
        'p',
        item.visibility === 'confidential'
          ? 'Only include a general description approved for publication. Never include client names, implementation details or internal files.'
          : 'The title and description are public. No repository link will be published.',
      ),
    );
  if (item.image) {
    const preview = element('img');
    preview.alt = 'Uploaded project preview';
    preview.src = '/images/' + item.image;
    const remove = element('button', 'Remove image');
    remove.type = 'button';
    remove.onclick = () => {
      delete item.image;
      delete item.alt;
      changed();
      render();
    };
    form.append(preview, remove);
    field('alt', 'Image description for screen readers', { max: 160 });
  } else {
    field('art', 'Illustration', { choices: ['editor', 'extension', 'chart', 'bot', 'document'] });
  }
  if (item.visibility === 'confidential') return;
  const label = element('label', 'Upload image (optional)');
  const file = element('input');
  file.type = 'file';
  file.accept = 'image/png,image/webp,image/jpeg';
  label.append(file);
  form.append(
    label,
    element(
      'p',
      'Use your own still image, up to 5 MB and 24 megapixels. Check it for personal details. Uploads stay local until you deploy the site.',
    ),
  );
  file.addEventListener('change', async () => {
    const source = file.files[0];
    if (!source) return;
    if (source.size > 5 * 1024 * 1024) return message('Choose a file up to 5 MB.', true);
    lock(true);
    message('Preparing image…');
    try {
      item.image = (await post('image', source, source.type)).image;
      item.alt = '';
      render();
      changed();
    } catch (error) {
      file.value = '';
      message(error.message, true);
    } finally {
      lock(false);
    }
  });
}

function render() {
  document.querySelectorAll('[data-section]').forEach((button) => {
    button.setAttribute('aria-pressed', String(section === button.dataset.section));
  });
  const list = $('#entries');
  list.replaceChildren();
  entries().forEach((item, i) => {
    const button = element('button', item.title || 'Untitled');
    button.setAttribute('aria-pressed', String(i === index));
    button.onclick = () => {
      index = i;
      render();
      list.children[i].focus({ preventScroll: true });
    };
    list.append(button);
  });
  $('#add').textContent = '+ Add ' + labels[section];
  $('h1').textContent = 'Edit ' + labels[section];
  $('#up').disabled = !index;
  $('#down').disabled = index === entries().length - 1;
  $('#delete').disabled = entries().length === 1;
  form.replaceChildren();
  field('title', 'Title', { max: section === 'skills' ? 45 : 72 });
  if (section === 'career') {
    field('kind', 'Category', { choices: ['Experience', 'Education'] });
    field('organization', 'Organization', { max: 100 });
    field('period', 'Period', { max: 40 });
  }
  if (section === 'skills') field('level', 'Level out of five', { choices: [1, 2, 3, 4, 5] });
  field('description', 'Description', { multiline: true, max: section === 'skills' ? 160 : 360 });
  if (section === 'projects') projectFields();
}

document.querySelectorAll('[data-section]').forEach((button) => {
  button.onclick = () => {
    section = button.dataset.section;
    index = 0;
    render();
  };
});
$('#add').onclick = () => {
  const defaults = {
    career: { kind: 'Experience', period: '', organization: '' },
    projects: { visibility: 'public', art: 'editor', repo: '', stack: '' },
    skills: { level: 1 },
  };
  index = entries().push({ title: '', description: '', ...defaults[section] }) - 1;
  render();
  changed();
  form.elements.title.focus();
};
$('#delete').onclick = () => {
  if (!confirm('Remove this ' + labels[section] + ' from your draft?')) return;
  entries().splice(index, 1);
  index = Math.max(0, index - 1);
  changed();
  render();
};
function move(delta) {
  const [item] = entries().splice(index, 1);
  index += delta;
  entries().splice(index, 0, item);
  changed();
  render();
}
$('#up').onclick = () => move(-1);
$('#down').onclick = () => move(1);

async function save() {
  if (busy || !dirty || !form.reportValidity()) return;
  lock(true);
  message('Building site…');
  try {
    version = (await post('content', JSON.stringify(data), 'application/json')).version;
    dirty = false;
    message('Saved locally. Preview the site, then deploy the contents of dist/ to Nginx.');
  } catch (error) {
    message(error.message, true);
  } finally {
    lock(false);
  }
}
$('#save').onclick = save;
form.addEventListener('submit', (event) => {
  event.preventDefault();
  save();
});
window.addEventListener('beforeunload', (event) => {
  if (dirty || busy) {
    event.preventDefault();
    event.returnValue = true;
  }
});
render();
message('Edit the portfolio on this computer. Saving does not publish to polohub.de.');

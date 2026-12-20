const $ = (selector) => document.querySelector(selector);
const form = $('form');
const labels = { projects: 'project', career: 'milestone', skills: 'skill' };
const labViews = [
  { id: 'services', title: 'Running Services' },
  { id: 'unraid', title: 'Unraid' },
  { id: 'truenas', title: 'TrueNAS SCALE' },
  { id: 'desktop', title: 'Desktop PC' },
];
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
const entries = () => section === 'homelab' ? labViews : data[section];
const current = () => section === 'profile' ? data.profile : entries()[index];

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
  const item = options.item ?? current();
  const label = element('label', title);
  const control = element(options.choices ? 'select' : options.multiline ? 'textarea' : 'input');
  control.name = options.name ?? key;
  if (options.choices) {
    options.choices.forEach((value) => control.append(new Option(value, value)));
  } else {
    if (!options.multiline) control.type = options.type || 'text';
    control.maxLength = options.max || 72;
  }
  control.required = !options.optional;
  control.value = item[key] ?? '';
  control.addEventListener('input', () => {
    if (control.type === 'number') item[key] = control.value === '' ? null : control.valueAsNumber;
    else item[key] = key === 'level' ? Number(control.value) : control.value;
    if (key === 'title' && section !== 'homelab')
      $('#entries').children[index].textContent = control.value || 'Untitled';
    changed();
  });
  label.append(control);
  (options.parent ?? form).append(label);
  return control;
}

function profileFields() {
  $('h1').textContent = 'Edit profile';
  field('heading', 'Headline (last line highlighted)', { multiline: true, max: 72 });
  field('intro', 'Introduction after your name', { multiline: true, max: 260 });
  field('focus', 'Additional focus', { multiline: true, max: 180 });
  field('role', 'Job title on profile and browser tab', { max: 72 });
  field('tags', 'Highlighted skills on profile', { max: 120 });
}

function labFields() {
  const { id, title } = current();
  const software = id === 'services';
  const lab = data.homelab;
  const system = lab[id];
  const rows = software ? system.items : system.parts;
  const kind = software ? 'service' : 'component';
  $('h1').textContent = software ? title : title + ' hardware';

  const text = element('details');
  text.append(element('summary', software ? 'Station text' : 'Tab and camera text'));
  if (software) {
    field('eyebrow', 'Station label', { item: lab, parent: text, max: 48 });
    field('heading', 'Heading', { item: lab, parent: text, max: 48 });
    field('intro', 'Introduction', { item: lab, parent: text, multiline: true, max: 260 });
  }
  const heading = element('div');
  heading.className = 'lab-heading';
  text.append(heading);
  field('tab', 'Tab label', { item: system, parent: heading, max: 20 });
  field('title', 'Camera title', { item: system, parent: heading, max: 60 });
  field('caption', 'Camera caption', { item: system, parent: text, max: 160, multiline: true });
  form.append(text);
  if (software) {
    const limit = field('previewSize', 'Services shown before expanding', { item: system, type: 'number' });
    limit.min = '1';
    limit.max = '100';
    limit.addEventListener('input', () => {
      form.querySelector('.preview-divider')?.remove();
      if (limit.validity.valid) markPreviewEnd();
    });
    form.append(element('p', 'Use the arrows to reorder services. List each service once. Keep hostnames, ports and credentials private. An empty list hides this tab.'));
  } else if (id !== 'desktop') {
    const watts = field('watts', 'Average draw (W)', {
      item: system, type: 'number', optional: true,
    });
    watts.min = '0';
    watts.max = '10000';
    watts.step = 'any';
    watts.placeholder = 'Not measured';
    const estimate = element('p');
    const update = () => {
      estimate.textContent = watts.value && watts.validity.valid
        ? `Estimated energy use at 24/7 operation is ${(watts.valueAsNumber * 24 * 365 / 1000).toFixed(1)} kWh/year.`
        : 'Enter the average measured at the wall or leave blank if unknown.';
    };
    watts.addEventListener('input', update);
    update();
    form.append(estimate);
  }

  function markPreviewEnd() {
    const row = form.querySelectorAll('.service-row')[system.previewSize];
    if (!row) return;
    const divider = element('strong', 'Shown when visitors expand the list');
    divider.className = 'preview-divider';
    row.before(divider);
  }

  function refresh(position) {
    changed();
    render();
    const target = form.querySelectorAll('.inventory-row')[position]?.querySelector('input, select') ?? $('#add-row');
    target.focus();
  }
  const toolbar = element('div');
  toolbar.className = 'inventory-heading';
  toolbar.append(element('strong', (software ? 'Services' : 'Components') + ' · ' + rows.length));
  const add = element('button', '+ Add ' + kind);
  add.id = 'add-row';
  add.type = 'button';
  add.disabled = rows.length >= 100;
  add.onclick = () => {
    rows.push(software ? { name: '', purpose: '' } : { label: '', value: '' });
    refresh(rows.length - 1);
  };
  toolbar.append(add);
  form.append(toolbar);

  rows.forEach((item, i) => {
    const row = element('div');
    row.className = 'inventory-row';
    const name = kind + ' ' + (i + 1);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', name);
    if (software) {
      row.classList.add('service-row');
      field('name', 'Service name ' + (i + 1), { item, parent: row, name: 'name-' + i, max: 48 });
      field('purpose', 'Purpose', { item, parent: row, name: 'detail-' + i, max: 96 });
    } else {
      field('label', 'Component', { item, parent: row, name: 'name-' + i, max: 24 });
      field('value', 'Specification', { item, parent: row, name: 'detail-' + i, max: 180, multiline: true });
    }
    const actions = element('div');
    actions.className = 'inventory-actions';
    function action(symbol, text, disabled, callback) {
      const button = element('button', symbol);
      button.type = 'button';
      button.disabled = disabled;
      button.title = text;
      button.setAttribute('aria-label', text);
      button.onclick = callback;
      actions.append(button);
    }
    function swap(other) {
      [rows[i], rows[other]] = [rows[other], rows[i]];
      refresh(other);
    }
    action('↑', 'Move ' + name + ' up', !i, () => swap(i - 1));
    action('↓', 'Move ' + name + ' down', i === rows.length - 1, () => swap(i + 1));
    action('×', 'Delete ' + name, !software && rows.length === 1, () => {
      if (!confirm('Remove this ' + kind + ' from your draft?')) return;
      rows.splice(i, 1);
      refresh(Math.min(i, rows.length - 1));
    });
    row.append(actions);
    form.append(row);
  });
  if (software) markPreviewEnd();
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
  form.replaceChildren();
  $('aside').hidden = section === 'profile';
  $('.order').hidden = section === 'profile' || section === 'homelab';
  if (section === 'profile') return profileFields();
  entries().forEach((item, i) => {
    const button = element('button', item.title || 'Untitled');
    button.setAttribute('aria-pressed', String(i === index));
    button.onclick = () => {
      index = i;
      render();
      list.children[i].focus({ preventScroll: true });
      const panel = $('#edit');
      const top = panel.getBoundingClientRect().top;
      if (top < $('#message').getBoundingClientRect().bottom || top > innerHeight / 2)
        panel.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    list.append(button);
  });
  $('#add').hidden = section === 'homelab';
  if (section === 'homelab') return labFields();
  $('#add').textContent = '+ Add ' + labels[section];
  $('#add').disabled = entries().length >= 100;
  $('h1').textContent = 'Edit ' + labels[section];
  $('#up').disabled = !index;
  $('#down').disabled = index === entries().length - 1;
  $('#delete').disabled = entries().length === 1;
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
  if (busy || !dirty) return;
  const invalid = form.querySelector('details:has(:invalid)');
  if (invalid) invalid.open = true;
  if (!form.reportValidity()) return;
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

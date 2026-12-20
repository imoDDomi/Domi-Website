const $ = (selector) => document.querySelector(selector);
const all = (selector) => Array.from(document.querySelectorAll(selector));
const root = document.documentElement;
const mobile = matchMedia(
  '(max-width: 900px), (max-width: 1024px) and (max-height: 550px) and (pointer: coarse)',
);
const theme = $('.theme');
const header = $('.site-header');
const nav = $('#navigation');
const menu = $('.menu');
const tour = $('.tour');
const pause = $('.pause');
const explainer = $('.gantry-explainer');
const hud = $('.hud-live-text');
const navLinks = all('nav a,.hud-station-btn');
const canvas = $('.model canvas');
const reading = $('.reading strong');
const phase = $('.phase');
const sections = all('main > section');
const projects = all('.project');
const milestones = all('.milestone');
const skills = all('.skill');
const driveCycle = $('.drive-cycle');
const systems = all('.lab-views input');
const systemNotes = Object.fromEntries(systems.map((input) => [input.value, input.dataset]));
let loadDrive = true;
const tabs = all('.tabs button');
const dock = $('.projects-dock');
const progress = $('.progress');
const status = $('#status');
const count = projects.length;
const number = (i) => String(i + 1).padStart(2, '0');
let active = -1,
  project = 0,
  skill = 0,
  milestone = 0;
let machine,
  paused = false,
  previousScene = '',
  camera = 0;
let run = 0,
  tourTimer,
  frame,
  lastZone = 0;
let layout = [];

root.classList.add('js');
explainer.hidden = false;
theme.hidden = menu.hidden = false;

// Only fetch the alternate wide image if the renderer actually failed.
function syncFallbackImage() {
  const img = $('.model img');
  const suffix = root.dataset.theme === 'light' ? '-light' : '';
  const src = './media/gantry' + suffix + '.webp';
  if (img.getAttribute('src') === src) return;
  img.srcset = src + ' 1920w, ./media/gantry-4k' + suffix + '.webp 3840w';
  img.src = src;
}

theme.addEventListener('click', () => {
  const light = root.dataset.theme !== 'light';
  root.dataset.theme = light ? 'light' : 'dark';
  theme.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  machine?.theme(light);
  if (root.dataset.line === 'failed') syncFallbackImage();
});

function closeMenu() {
  nav.classList.remove('is-open');
  menu.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-label', 'Open menu');
}
menu.addEventListener('click', () => {
  if (nav.classList.contains('is-open')) return closeMenu();
  nav.classList.add('is-open');
  menu.setAttribute('aria-expanded', 'true');
  menu.setAttribute('aria-label', 'Close menu');
  nav.querySelector('a').focus({ preventScroll: true });
});
document.addEventListener('click', (event) => {
  if (!menu.contains(event.target)) closeMenu();
});
document.addEventListener('focusin', (event) => {
  if (!header.contains(event.target)) closeMenu();
});
mobile.addEventListener('change', closeMenu);

// Use only text and local images from the generated HTML. This keeps edits,
// the accessible page and the displays on the line in sync without an API.
const labels = {
  projects: projects.map((p, i) => ({
    indexLabel: 'PROJECT ' + number(i),
    category: p.querySelector('.project-meta-cat span').textContent.toUpperCase(),
    title: p.querySelector('h3').textContent,
    img: p.querySelector('img').src,
  })),
  milestones: milestones.map((m, i) => ({
    badge: m.dataset.kind.toUpperCase() + ' ' + number(i),
    year: m.querySelector('.period').textContent,
    title: m.querySelector('strong').textContent,
    subtitle: m.querySelector('.carrier-org').textContent,
  })),
  skills: skills.map((s) => ({
    title: s.querySelector('strong').textContent,
    level: Number(s.dataset.level),
  })),
};
const names = [
  'Live 3D Automation Line',
  'Automated Pick & Place',
  'Career & Education',
  'Skill Measurement',
  null, // Homelab views supply their own title and caption.
  'Full Line Overview',
];
const descriptions = [
  'A glimpse of what I build in real life — overhead gantries that move parts between machines.',
  'Choose a project to see the gantry exchange carriers between the CNC cell, inspection table and buffer.',
  'The rollers line up the selected milestone for the gripper to lift.',
  'The gantry places the display on a scale from 1 to 5 to show my self-rating.',
  null,
  'One overhead rail connects every station, from the loading table to the homelab.',
];
let operation = 'Positioning',
  operationStation = 'home';

function updateTelemetry() {
  const name = labels.projects[project].title;
  const texts = [
    'Linear gantry at the infeed station',
    name,
    labels.milestones[milestone].title,
    labels.skills[skill].title,
    'Homelab',
    'Full production line',
  ];
  const station = sections[active].id;
  const system = selectedSystem();
  const hardware = system === 'desktop' || system === 'truenas';
  const label = active === 3 ? 'Level ' + labels.skills[skill].level + '/5'
    : hardware ? 'Hardware'
    : machine ? operation : 'Overview';
  phase.textContent = paused ? 'Paused' : label;
  const action = operationStation !== station ? 'Changing station' : operation;
  const ready = operationStation === 'homelab' && operation === (loadDrive ? 'Installed' : 'Unloaded');
  driveCycle.disabled = paused || !ready;
  driveCycle.textContent = ready
    ? (loadDrive ? 'Unload drive' : 'Load drive')
    : (loadDrive ? 'Loading…' : 'Unloading…');
  hud.textContent = paused ? 'Animation paused' : hardware ? systemNotes[system].title
    : machine ? action + ' · ' + texts[active] : texts[active];
  const settled = machine && operationStation === 'projects' && operation === 'Clamped' && !paused;
  $('.dock-status').textContent =
    'Project ' + number(project) + ' of ' + String(count).padStart(2, '0') + (settled ? ' · Clamped' : '');
  dock.classList.toggle('is-exchanging', !!machine && active === 1 && !paused && !settled);
}

function selectedSystem() {
  return active === 4 ? systems.find((input) => input.checked).value : 'overview';
}
function updateScene({ force = false, followDrive = false } = {}) {
  const system = selectedSystem();
  const key = [active, project, skill, milestone, paused, loadDrive, system].join('/');
  if (!force && previousScene === key) return;
  previousScene = key;
  const station = sections[active].id;
  const item = labels.skills[skill];
  root.dataset.station = station;
  explainer.classList.toggle('is-left', active === 1);
  const note = systemNotes[system];
  reading.textContent = active === 3 ? item.title : note?.title ?? names[active];
  $('.explainer-desc').textContent =
    active === 3 ? skills[skill].querySelector('.description').textContent : note?.caption ?? descriptions[active];
  explainer.hidden = !machine && active !== 3;
  machine?.select({ station, project, milestone, skill, level: item.level, loadDrive, system, followDrive });
  updateTelemetry();
}
function togglePause(value) {
  paused = value;
  machine?.pause(value);
  pause.title = value ? 'Resume animation' : 'Pause animation';
  pause.setAttribute('aria-label', value ? 'Resume animation' : 'Pause animation');
  pause.querySelector('path').setAttribute('d', value ? 'M6 4v16l13-8Z' : 'M8 5v14m8-14v14');
  updateScene();
}
pause.addEventListener('click', () => togglePause(!paused));

let revision = 0;
root.dataset.line = 'loading';

function showMode(state) {
  const live = state === 'live';
  const keepStation = mobile.matches && active > 0;
  const offset = keepStation ? scrollY - layout[active].top : 0;
  root.dataset.line = state;
  if (state === 'failed') syncFallbackImage();
  $('.model').classList.toggle('live', live);
  all('.live-instruction').forEach((el) => (el.hidden = !live));
  pause.hidden = !live;
  driveCycle.hidden = !live;
  tour.hidden = !live;
  // Moving between inline images and one shared live view changes the
  // height of every previous section. Keep the same card under the reader.
  if (keepStation) scrollTo({ top: sections[active].offsetTop + offset, behavior: 'instant' });
  measure();
}

function fallback(state = 'failed') {
  revision++;
  stopTour();
  machine?.dispose();
  machine = null;
  showMode(state);
  if (state === 'failed') status.textContent = 'Live 3D is unavailable. Showing station previews.';
  if (paused) togglePause(false);
  updateScene({ force: true });
}
async function mountScene() {
  if (machine) return showMode('live');
  showMode('loading');
  const mounted = ++revision;
  function failed(error) {
    if (mounted !== revision) return;
    console.warn('The 3D line is unavailable.', error);
    fallback('failed');
  }
  try {
    const { createFactory3DScene } = await import('./factory-3d.js');
    if (mounted !== revision) return;
    machine = createFactory3DScene(canvas, {
      ...labels,
      mobileMq: mobile,
      onFailure: failed,
      onTelemetry(text, station) {
        operation = text;
        operationStation = station;
        updateTelemetry();
      },
    });

    if (!machine) return fallback('failed');
    showMode('live');
    updateScene({ force: true });
  } catch (error) {
    failed(error);
  }
}
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  fallback('failed');
});
canvas.addEventListener('webglcontextrestored', () => {
  if (root.dataset.line === 'failed') mountScene();
});

// A card can already be in reach during a camera transition. A tap brings
// its machine fully into view, without scrolling a long list back to the top.
function focusStation(index) {
  if (!machine || (!mobile.matches && index !== 4) || run) return;
  const { top, span } = layout[index];
  const y = Math.max(top, Math.min(scrollY, top + span));
  if (Math.abs(scrollY - y) > 1) scrollTo({ top: y, behavior: 'smooth' });
}

function chooseProject(index, manual = false) {
  project = (index + count) % count;
  const focusInside = projects.some((p) => p.contains(document.activeElement));
  projects.forEach((p, i) => {
    p.hidden = i !== project;
  });
  tabs.forEach((t, i) => {
    t.setAttribute('aria-pressed', String(i === project));
    t.tabIndex = i === project ? 0 : -1;
  });
  const tab = tabs[project],
    row = tab.parentElement;
  row.scrollLeft = tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  if (focusInside) tab.focus({ preventScroll: true });
  if (manual) {
    stopTour();
    focusStation(1);
    status.textContent = `Project ${project + 1} of ${count}. ${projects[project].querySelector('h3').textContent}`;
    if (sections[1].classList.contains('pinned')) {
      const { top, span } = layout[1];
      lastZone = project;
      scrollTo({ top: top + ((project + 0.5) / count) * span, behavior: 'instant' });
    }
  }
  if (active >= 0) updateScene();
}
$('.lab-views').addEventListener('change', () => {
  stopTour();
  measureScroll();
  focusStation(4);
});

// Keep the full list readable when scripts are unavailable.
const serviceToggle = $('.service-toggle');
if (serviceToggle) {
  const extra = all('#service-list li').slice(Number(serviceToggle.dataset.limit));
  const showAll = serviceToggle.textContent;
  const section = $('#homelab');

  function displayServices(expanded) {
    for (const row of extra) row.hidden = !expanded;
    serviceToggle.setAttribute('aria-expanded', String(expanded));
    serviceToggle.textContent = expanded ? 'Show fewer services' : showAll;
  }

  displayServices(false);
  serviceToggle.hidden = false;
  serviceToggle.addEventListener('click', (event) => {
    stopTour();
    const expand = serviceToggle.getAttribute('aria-expanded') !== 'true';
    displayServices(expand);
    const top = section.offsetTop;
    if (expand) {
      // Reveal the next row below the fixed stage, keeping the camera at the lab.
      const gap = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const delta = Math.max(0, extra[0].getBoundingClientRect().top - gap);
      const limit = top + Math.max(0, section.offsetHeight - innerHeight);
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      scrollTo({ top: Math.max(scrollY, Math.min(scrollY + delta, limit)), behavior });
      if (event.detail === 0) {
        extra[0].tabIndex = -1;
        extra[0].focus({ preventScroll: true });
      }
    } else {
      scrollTo({ top, behavior: 'instant' });
    }
    measureScroll();
  });
}

driveCycle.addEventListener('click', () => {
  stopTour();
  loadDrive = !loadDrive;
  focusStation(4);
  updateScene({ followDrive: true });
});
$('.pager').hidden = count === 1;
$('.prev').addEventListener('click', () => chooseProject(project - 1, true));
$('.next').addEventListener('click', () => chooseProject(project + 1, true));
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => chooseProject(i, true));
  tab.addEventListener('keydown', (event) => {
    const key = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: count - 1 }[event.key];
    if (key === undefined) return;
    event.preventDefault();
    chooseProject(key, true);
    tabs[project].focus({ preventScroll: true });
  });
});
let touch;
dock.addEventListener(
  'touchstart',
  (event) => {
    touch = event.touches.length === 1 && !event.target.closest('.pager') ? event.touches[0] : null;
  },
  { passive: true },
);
dock.addEventListener(
  'touchend',
  (event) => {
    if (!touch || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > 46 && Math.abs(dx) > 1.5 * Math.abs(dy)) chooseProject(project - Math.sign(dx), true);
    touch = null;
  },
  { passive: true },
);

function chooseSkill(index) {
  skill = index;
  skills.forEach((s, i) => s.setAttribute('aria-pressed', String(i === index)));
  if (active >= 0) updateScene();
}
skills.forEach((button, i) => {
  button.disabled = false;
  button.addEventListener('click', () => {
    chooseSkill(i);
    focusStation(3);
  });
  button.addEventListener('focus', () => chooseSkill(i));
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse' && !run) chooseSkill(i);
  });
});
function chooseCareer(index) {
  milestone = index;
  milestones.forEach((entry, i) => entry.setAttribute('aria-pressed', String(i === index)));
  if (active >= 0) updateScene();
}
milestones.forEach((entry, i) => {
  entry.disabled = false;
  entry.addEventListener('focus', () => chooseCareer(i));
  entry.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse' && !run) chooseCareer(i);
  });
  entry.addEventListener('click', () => {
    chooseCareer(i);
    focusStation(2);
  });
});

function measure(rotate = false) {
  const section = sections[1];
  section.classList.remove('pinned');
  section.style.minHeight = '';
  const list = $('.project-list');
  list.style.minHeight = '';
  projects.forEach((p) => (p.hidden = false));
  const height = Math.max(...projects.map((p) => p.offsetHeight));
  projects.forEach((p, i) => (p.hidden = project !== i));
  const style = getComputedStyle(list);
  list.style.minHeight = height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + 'px';
  const pinned = !mobile.matches && count > 1 && dock.offsetHeight + 182 <= innerHeight;
  if (pinned) {
    section.classList.add('pinned');
    section.style.minHeight = innerHeight + Math.min(count, 12) * Math.min(365, innerHeight * 0.42) + 'px';
  }
  // A home navigation may already have reset scrollY before the pending
  // resize event. In that case the old station must not pull the page back.
  if (rotate && active > 0 && scrollY > 0) {
    sections[active].scrollIntoView({ behavior: 'instant' });
    const selected = active === 3 ? skills[skill] : active === 2 ? milestones[milestone] : null;
    selected?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  measureScroll();
}

function measureScroll() {
  layout = sections.map((s) => ({
    top: s.offsetTop,
    span: Math.max(0, s.offsetHeight - innerHeight),
    pinned: s.classList.contains('pinned'),
  }));
  syncScroll();
}

function syncScroll() {
  frame = 0;
  const max = Math.max(1, root.scrollHeight - innerHeight);
  const y = Math.max(0, Math.min(scrollY, max));
  let next = 0;
  camera = 0;
  // Hold a camera stop for the entire height of its panel, then blend to
  // the next stop in the interval shared between two visible sections.
  for (let i = 1; i < layout.length; i++) {
    const start = layout[i - 1].top + layout[i - 1].span;
    const end = Math.min(layout[i].top, max);
    if (y >= start) camera = i - 1 + Math.max(0, Math.min(1, (y - start) / Math.max(1, end - start)));
    if (y >= start + 0.52 * (end - start)) next = i;
  }
  if (active !== next) {
    active = next;
    for (const a of navLinks) {
      const current = a.hash === '#' + sections[active].id;
      a.classList.toggle('is-active', current);
      if (current) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
  }
  if (active === 1 && layout[1].pinned && !run) {
    const zone = Math.max(0, Math.min(count - 1, Math.floor((count * (y - layout[1].top)) / layout[1].span)));
    if (zone !== lastZone) {
      lastZone = zone;
      chooseProject(zone);
    }
  }
  if ((active === 2 || active === 3) && !run && Math.abs(camera - active) < 0.35) {
    const entries = active === 2 ? milestones : skills;
    const current = entries[active === 2 ? milestone : skill];
    const top = parseFloat(getComputedStyle(root).scrollPaddingTop);
    const bottom = innerHeight - 65;
    const bounds = current.getBoundingClientRect();
    if (document.activeElement !== current && (bounds.bottom < top + 8 || bounds.top > bottom - 8)) {
      const index = entries.findIndex((entry) => {
        const box = entry.getBoundingClientRect();
        return box.top >= top && box.top < bottom;
      });
      if (index >= 0) (active === 2 ? chooseCareer : chooseSkill)(index);
    }
  }
  progress.style.transform = 'scaleX(' + y / max + ')';
  updateScene();
  machine?.setProgress(camera);
}

function tourControl(running) {
  tour.classList.toggle('stop-tour', running);
  tour.classList.toggle('is-active', running);
  tour.setAttribute('aria-pressed', String(running));
  tour.title = running ? 'Stop guided tour' : 'Start guided tour';
  tour.setAttribute('aria-label', tour.title);
  tour.querySelector('.tour-label').textContent = running ? 'Stop Tour' : 'Guided Tour';
  tour.querySelector('.tour-icon').textContent = running ? '■' : '▷';
}

function stopTour() {
  if (!run) return;
  clearTimeout(tourTimer);
  run = 0;
  tourControl(false);
}
function startTour() {
  if (!machine) return;
  togglePause(false);
  tourControl(true);
  const go = (i) => sections[i].scrollIntoView();
  const steps = [
    [() => go(0), 4500],
    [
      () => {
        chooseProject(0);
        go(1);
      },
      3200,
    ],
    ...(count > 1 ? [[() => chooseProject(1), 4500, 'Clamped']] : []),
    [
      () => {
        chooseCareer(0);
        go(2);
      },
      3600,
      'Presenting',
    ],
    ...(milestones.length > 1
      ? [
          [
            () => {
              chooseCareer(1);
              milestones[1].scrollIntoView({ block: 'center' });
            },
            3600,
            'Presenting',
          ],
        ]
      : []),
    [
      () => {
        chooseSkill(0);
        go(3);
      },
      2800,
      'Measured',
    ],
    ...(skills.length > 1
      ? [
          [
            () => {
              const i = skills.findIndex((s) => s.dataset.level !== skills[0].dataset.level);
              chooseSkill(Math.max(1, i));
              skills[skill].scrollIntoView({ block: 'center' });
            },
            3200,
            'Measured',
          ],
        ]
      : []),
    [
      () => {
        loadDrive = true;
        systems[0].checked = true;
        measureScroll();
        go(4);
        updateScene();
      },
      4200,
      'Installed',
    ],
    [() => go(5), 4400],
    [stopTour, 0],
  ];
  function step() {
    const [action, time, wait] = steps[run++];
    action();
    if (!run) return;
    const start = performance.now();
    // The rack cycle includes the gantry handoff and two door movements.
    const timeout = wait === 'Installed' ? 28000 : 18000;
    function check() {
      if (wait && operation !== wait && performance.now() - start < timeout) tourTimer = setTimeout(check, 200);
      else tourTimer = setTimeout(step, wait ? 1250 : 0);
    }
    tourTimer = setTimeout(check, time);
  }
  step();
}
tour.addEventListener('click', () => (run ? stopTour() : startTour()));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('is-open')) {
    closeMenu();
    menu.focus();
  }
  if (['Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key))
    stopTour();
});
document.addEventListener(
  'pointerdown',
  (event) => {
    if (!event.target.closest('.tour,.stop-tour')) stopTour();
  },
  { passive: true },
);
window.addEventListener('wheel', stopTour, { passive: true });
window.addEventListener('pagehide', stopTour);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopTour();
});
window.addEventListener(
  'scroll',
  () => {
    if (!frame) frame = requestAnimationFrame(syncScroll);
  },
  { passive: true },
);
// iOS changes innerHeight as the browser bars slide. The cards use svh,
// so only a new width or orientation needs to remeasure hidden projects.
const landscape = matchMedia('(orientation: landscape)');
let viewWidth = innerWidth,
  wasLandscape = landscape.matches;
window.addEventListener('resize', () => {
  if (mobile.matches && viewWidth === innerWidth) return measureScroll();
  const rotate =
    mobile.matches && matchMedia('(pointer: coarse)').matches && landscape.matches !== wasLandscape;
  viewWidth = innerWidth;
  wasLandscape = landscape.matches;
  measure(rotate);
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) measure();
});
chooseProject(0);
chooseCareer(0);
chooseSkill(0);
measure();
// A slow or blocked font must not keep the phone on the initial poster.
const startImmediately = mobile.matches || matchMedia('(pointer: coarse) and (hover: none)').matches;
if (startImmediately) mountScene();
document.fonts.ready.then(() => {
  measure();
  if (!startImmediately) mountScene();
});

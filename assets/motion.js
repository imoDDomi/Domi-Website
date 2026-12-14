// One overhead carriage serves the whole line. Coordinates in metres, time in
// seconds. Y is height in Three.js, the machine's vertical axis.
export const beds = {
  infeed: -12.6,
  cnc: -5.6,
  inspection: 1.8,
  buffer: 5.3,
  career: 10.2,
  skills: 16.25,
};
export const travel = 4.69;
export const pitch = 1.46;
export const slotX = (level) => beds.skills + (level - 3) * 0.78;
export const smooth = (t) => t ** 3 * (10 + t * (6 * t - 15));
export const limits = {
  x: [10, 30],
  y: [5, 23],
  belt: [3.8, 15],
  hatch: [3, 16],
  open: [1.5, 18],
  scan: [3, 10],
  clamp: [1, 15],
  stops: [1, 15],
};
// Peak derivatives of the normalised quintic are 1.875 and 10 / sqrt(3).
// Valve positions are normalised, so convert their strokes to metres first.
const stroke = { open: 0.12, hatch: 1.32, clamp: 0.12, stops: 0.12 };
export function duration(axis, delta) {
  const d = Math.abs(delta) * (stroke[axis] ?? 1);
  const [v, a] = limits[axis];
  return Math.max((1.875 * d) / v, Math.sqrt((5.774 * d) / a));
}

function carrier(x, kind, index) {
  const career = kind === 'career';
  const seat = career ? 1.44 : 1.6;
  return { kind, index, x, y: seat, seat, offset: career ? 0.75 : 0.91 };
}

export function createMotion(projectCount, careerCount, firstLevel) {
  const { infeed, cnc, inspection, buffer, career } = beds;
  const intro = carrier(infeed, 'project', 0);
  const pallets = [carrier(inspection, 'project', 0), carrier(cnc, 'project', 1 % projectCount)];
  const records = [-1, 0, 1].map((slot, i) =>
    carrier(career + slot * pitch, 'career', ((i + 2) % 3) % careerCount),
  );
  const gauge = carrier(slotX(firstLevel), 'skill', 0);
  const state = {
    x: infeed,
    y: travel,
    open: 1,
    hatch: 0,
    clamp: 1,
    stops: 1,
    belt: 0,
    scan: 0,
    intro,
    pallets,
    records,
    gauge,
    held: null,
    phase: 'Positioning',
    station: 'home',
  };
  let target = { station: 'home', project: 0, milestone: 0, skill: 0, level: firstLevel };
  let program, move;
  let scanRequested = false;

  // A move always reaches its stop before the next instruction runs. Different
  // actuators can share one clock (e.g. opening the roof during empty travel).
  function* drive(phase, values, minTime = 0) {
    const axes = Object.keys(values);
    const start = axes.map((k) => state[k]);
    const seconds = Math.max(minTime, ...axes.map((k, i) => duration(k, values[k] - start[i])));
    if (!seconds) return;
    state.phase = phase;
    yield { axes, start, values, seconds, elapsed: 0 };
  }
  function* approach(x, phase = 'Positioning') {
    yield* drive(phase, { x, hatch: Number(x === cnc) });
  }
  function* grip(load) {
    yield* drive('Lowering', { y: load.seat + load.offset });
    yield* drive('Gripping', { open: 0 });
    state.held = load;
  }
  function* lift() {
    yield* drive('Lifting', { y: travel });
  }
  function* release() {
    const load = state.held;
    yield* drive('Placing', { y: load.seat + load.offset });
    state.held = null;
    load.y = load.seat;
    yield* drive('Releasing', { open: 1 });
    yield* drive('Retracting', { y: travel });
  }
  function* demonstrate() {
    yield* drive('Positioning', {}, 0.65);
    if (target.station !== 'home') return;
    yield* grip(intro);
    yield* lift();
    if (target.station === 'home') {
      yield* approach(-9.4, 'Transfer');
      yield* approach(infeed, 'Returning');
    }
    yield* release();
  }
  // Alternate which buffer is vacant. Both physical pallets stay in the
  // scene between exchanges, including when a visitor leaves mid-cycle.
  function* projects() {
    const outgoing = pallets.find((p) => p.x === inspection);
    if (outgoing && outgoing.index !== target.project) {
      const incoming = pallets.find((p) => p !== outgoing);
      incoming.index = target.project;
      const vacant = incoming.x === cnc ? buffer : cnc;
      yield* drive('Unclamping', { clamp: 0 });
      yield* grip(outgoing);
      yield* lift();
      yield* approach(vacant, 'Unloading');
      yield* release();
      // Leave both pallets seated when the visitor skips to another station.
      if (target.station !== 'projects') return;
    }
    if (!pallets.some((p) => p.x === inspection)) {
      const incoming = pallets.find((p) => p.index === target.project) ?? pallets.find((p) => p.x === cnc);
      incoming.index = target.project;
      yield* approach(incoming.x, incoming.x === cnc ? 'Opening CNC' : 'Positioning');
      if (target.station !== 'projects') return;
      yield* grip(incoming);
      yield* lift();
      yield* approach(inspection, 'Transfer');
      // These are programmable display panels. Coalesce fast scroll selections.
      incoming.index = target.project;
      yield* release();
      yield* drive('Clamping', { clamp: 1 });
    }
    scanRequested = false;
    yield* drive('Inspecting', { scan: 1 }, 0.85);
    state.scan = 0;
  }
  function* presentCareer() {
    const i = (target.milestone + 1) % 3;
    const load = records[i];
    load.index = target.milestone;
    const shift = (1 - i) * pitch;
    if (shift !== state.belt) {
      yield* drive('Unlocking', { stops: 0 });
      yield* drive('Indexing', { belt: shift });
      yield* drive('Locking', { stops: 1 });
    }
    if (target.station !== 'about' || target.milestone !== load.index) return;
    yield* grip(load);
    yield* drive('Lifting', { y: 3.41 });
  }
  function* placeSkill() {
    yield* grip(gauge);
    yield* lift();
    // Take the newest request at the end of the stroke, never teleport a load.
    do {
      gauge.index = target.skill;
      yield* approach(slotX(target.level), 'Measuring');
    } while (target.station === 'skills' && state.x !== slotX(target.level));
    yield* release();
  }

  function* schedule() {
    if (state.held) {
      if (target.station === 'about' && state.held.index === target.milestone) {
        state.phase = 'Presenting';
        return;
      }
      yield* release();
      return;
    }
    const here = target.station;
    state.station = here;
    const x = { home: infeed, projects: inspection, about: career, skills: gauge.x, contact: 6 }[here];
    if (state.x !== x || state.hatch) {
      yield* approach(x);
      return;
    }
    if (here === 'home') yield* demonstrate();
    else if (here === 'projects') {
      if (scanRequested || !pallets.some((p) => p.x === inspection && p.index === target.project))
        yield* projects();
      else state.phase = 'Clamped';
    } else if (here === 'about') yield* presentCareer();
    else if (here === 'skills') {
      if (gauge.x !== slotX(target.level)) yield* placeSkill();
      else {
        gauge.index = target.skill;
        state.phase = 'Measured';
      }
    } else state.phase = 'Online';
  }

  function updateLoads() {
    for (let i = 0; i < records.length; i++) {
      if (records[i] !== state.held) records[i].x = career + (i - 1) * pitch + state.belt;
    }
    if (state.held) {
      state.held.x = state.x;
      state.held.y = state.y - state.held.offset;
    }
  }

  return {
    state,
    select(request) {
      if (
        request.station === 'projects' &&
        (request.station !== target.station || request.project !== target.project)
      )
        scanRequested = true;
      target = request;
      if (gauge.x === slotX(request.level)) gauge.index = request.skill;
    },
    advance(dt) {
      // Carry unused frame time across phase boundaries, even during a slow frame.
      while (dt > 0) {
        if (!move) {
          const idle = !program;
          program ??= schedule();
          move = program.next().value;
          if (!move) {
            program = null;
            if (idle) break;
            continue;
          }
        }
        const { axes, start, values, seconds } = move;
        const step = Math.min(dt, seconds - move.elapsed);
        move.elapsed += step;
        dt -= step;
        const done = move.elapsed >= seconds;
        const f = smooth(move.elapsed / seconds);
        for (let i = 0; i < axes.length; i++) {
          const key = axes[i];
          state[key] = done ? values[key] : start[i] + (values[key] - start[i]) * f;
        }
        updateLoads();
        if (done) move = null;
      }
      return state;
    },
  };
}

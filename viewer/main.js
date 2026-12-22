// Page logic: loading, playback, camera, tags, guided story, timeline and hardware inspector.
import * as THREE from 'three';
import { OrbitControls } from './vendor/jsm/controls/OrbitControls.js';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from './vendor/jsm/environments/RoomEnvironment.js';
import { buildSite, COLOR, House, SPACING } from './greenhouse.js';
import { gatewayBoard, sensorNode, serverRack } from './hardware.js';
import { STEPS, verdict } from './tour.js';
import { DECIDED, FATE, GEN, LEAVE, linkDown, LOST, Replay, UNSEEN } from './replay.js';

const $ = id => document.getElementById(id);
const ARCHS = [
  { key: 'cloud', name: 'Cloud-only' },
  { key: 'edge', name: 'Edge-only' },
  { key: 'hybrid', name: 'Hybrid' },
];
const NORMAL = '20 ms delay, no loss, 1 Mbps. Everything keeps up.';
const SCENARIOS = {
  S1: ['10 sensors', () => `10 sensors, ${NORMAL}`],
  S2: ['50 sensors', () => `50 sensors, ${NORMAL}`],
  S3: ['100 sensors', () => `100 sensors, ${NORMAL}`],
  S4: ['Long delay', () => '100 sensors, 200 ms delay. Only the cloud decision becomes slower.'],
  S5: ['Messages lost', () => '100 sensors, 5% loss. Lost messages fall from the link: Cloud-only never sees them.'],
  S6: ['Very slow internet', () => '100 sensors, 64 kbps. Cloud-only needs twice the link capacity, so its queue keeps growing.'],
  S7: ['Internet cut', t => t < 20 ? '100 sensors. The internet will be cut at 20 s.'
    : t < 50 ? 'Internet is down. Cloud-only is blind; the other two still raise alarms.'
      : 'Internet is back. Stored messages go out, oldest first.'],
};
const params = new URLSearchParams(location.search);
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 3D scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;   // redrawn only when something moved
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false;   // count all passes of a frame together
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14262d);
scene.fog = new THREE.Fog(0x14262d, 90, 210);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
scene.add(new THREE.HemisphereLight(0x9cc8dc, 0x26352a, 0.9));
const sun = new THREE.DirectionalLight(0xffe0b0, 2.2);
sun.position.set(-40, 50, 35);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 50, bottom: -50, far: 160 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(sun);
buildSite(scene);
const houseX = i => (i - 1) * SPACING;
const houses = ARCHS.map((a, i) => new House(scene, a, houseX(i)));

const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, maxPolarAngle: 1.5, minDistance: 5, maxDistance: 150 });
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.9));
composer.addPass(new OutputPass());

let touring = false;   // true while the guided story runs
let dirty = true;   // nothing is drawn while the replay is paused and nothing changes
let pixelRatio = Math.min(devicePixelRatio, 2);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(innerWidth, innerHeight);
  dirty = true;
}
addEventListener('resize', resize);
controls.addEventListener('change', () => { dirty = true; });

// Lower the resolution step by step on computers that cannot keep up.
let slowFrames = 0;
function adaptResolution(ms) {
  slowFrames = ms > 26 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
  if (slowFrames > 45 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio * 0.75); slowFrames = 0; resize(); }
}

// ---------- camera ----------
let flight = null, focused = null;
function view(i, jump = calmMotion) {
  focused = i;
  labelled = i === null ? [] : ['gateway', 'cloud', 'link'];
  // Narrow windows need more distance to keep the three greenhouses in view.
  const k = Math.max(1, 1.75 / camera.aspect), x = i === null ? 0 : houseX(i);
  flight = i === null
    ? { position: new THREE.Vector3(0, 43 * k, 86 * k), target: new THREE.Vector3(0, 5, -3) }
    : { position: new THREE.Vector3(x + 16, 23, 55), target: new THREE.Vector3(x + 1, touring ? 0 : 3, -2) };
  tags.forEach((p, j) => p.button.setAttribute('aria-pressed', i === j));
  if (jump) { camera.position.copy(flight.position); controls.target.copy(flight.target); flight = null; }
  dirty = true;
}
controls.addEventListener('start', () => { flight = null; });

// ---------- tags and labels ----------
const duration = s => s < 0.01 ? `${(s * 1000).toFixed(1)} ms` : s < 1 ? `${Math.round(s * 1000)} ms` : `${s.toFixed(1)} s`;
const kilobytes = bytes => `${Math.round(bytes / 1000)} kB`;
const put = (el, text, bad = false) => { if (el.textContent !== text) el.textContent = text; el.classList.toggle('bad', bad); };
// One tag floats above each greenhouse and says in words how it is doing.
const tags = ARCHS.map((a, i) => {
  const button = document.createElement('button');
  button.className = 'tag';
  button.innerHTML = `<b>${a.name}</b><span></span><small></small>`;
  button.onclick = () => { if (!touring) view(button.getAttribute('aria-pressed') === 'true' ? null : i); };
  $('tags').append(button);
  return { button, status: button.querySelector('span'), detail: button.querySelector('small') };
});
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function showStats(i, s) {
  const { status, detail } = tags[i];
  put(status, s.unseen ? `${plural(s.unseen, 'zone')} in trouble, nobody knows`
    : s.raised ? `${plural(s.raised, 'alarm')} raised, vents open` : 'All zones are fine', s.unseen > 0);
  status.classList.toggle('raised', !s.unseen && s.raised > 0);
  const waits = ARCHS[i].key === 'cloud' && s.waiting > 0;
  put(detail, s.latency !== null ? `Reacts in ${duration(s.latency)}`
    : t > data.duration && !waits ? 'Sensors have stopped' : `No decision for ${Math.round(s.silent ?? 0)} s`,
    s.latency === null ? t <= data.duration || waits : s.latency > 1);
}

// Name labels on the parts of one greenhouse.
const LABELS = {
  sensor: { at: h => h.sensorPos[h.sensorPos.length - 10], text: () => ['Sensor', 'one per zone'] },
  zone: { at: h => h.sensorPos[h.replay.zoneStates(t).findIndex(Boolean)], text: () => ['Zone in trouble', 'noticed, so the vents open'] },
  gateway: { at: h => h.gatewayPos, below: true, text: a => ['Gateway', { cloud: 'only passes messages on', edge: 'DECIDES HERE', hybrid: 'DECIDES HERE' }[a]] },
  cloud: { at: h => h.cloudPos, text: a => ['Server', { cloud: 'DECIDES HERE', edge: 'not used', hybrid: 'keeps the important data' }[a]] },
  link: { at: h => h.curve.getPoint(0.3), text: () => ['Internet', ''] },
};
const labels = Object.fromEntries(Object.keys(LABELS).map(key => {
  const el = document.createElement('div');
  el.className = 'label';
  $('tags').append(el);
  return [key, el];
}));
let labelled = [];   // which labels are shown, for the greenhouse in focus

const spot = new THREE.Vector3();
function place(el, house, position, visible) {
  if (visible && position) house.group.localToWorld(spot.copy(position)).project(camera);
  const shown = !!(visible && position && spot.z < 1 && Math.abs(spot.x) < 1.05);
  el.style.visibility = shown ? 'visible' : 'hidden';
  if (!shown) return;
  const x = (spot.x + 1) / 2 * innerWidth, half = el.offsetWidth / 2 + 8;
  el.style.left = `${Math.max(half, Math.min(innerWidth - half, x))}px`;
  el.style.top = `${Math.max(touring ? 100 : 160, (1 - spot.y) / 2 * innerHeight)}px`;
}
const TAG_AT = new THREE.Vector3(0, 11.5, -36), TAG_IN_FOCUS = new THREE.Vector3(-15, 10, -8);
function placeLabels() {
  const single = focused === null ? houses[0] : houses[focused];
  tags.forEach(({ button }, i) => place(button, houses[i], focused === null ? TAG_AT : TAG_IN_FOCUS,
    houses[i].group.visible && (!touring || STEPS[step].tags) && (focused === null || focused === i)));
  for (const [key, el] of Object.entries(labels)) {
    const { at, text, below } = LABELS[key];
    const on = labelled.includes(key) && single.group.visible;
    if (on) {
      const [name, role] = text(single.arch.key), html = `<b>${name}</b>${role && `<span>${role}</span>`}`;
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
      el.classList.toggle('decides', role === 'DECIDES HERE');
      el.classList.toggle('below', !!below);
    }
    place(el, single, on ? at(single) : null, on);
  }
}

// ---------- timeline and results ----------
const lanes = ARCHS.map(a => {
  const lane = document.createElement('div');
  lane.className = 'lane';
  $('lanes').append(lane);
  return { lane, name: a.name };
});
const percent = s => `${100 * s / data.end}%`;

function buildTimeline() {
  $('time').max = data.end;
  const cut = data.scenario.outage_s;
  $('outage').hidden = !cut;
  if (cut) Object.assign($('outage').style, { left: percent(cut[0]), width: percent(cut[1] - cut[0]) });
  lanes.forEach(({ lane, name }, i) => {
    lane.innerHTML = `<label>${name}</label>` + houses[i].replay.unseenPeriods()
      .map(([a, b]) => `<i style="left:${percent(a)};width:${percent(b - a)}"></i>`).join('');
    lane.title = 'Red: at least one alarm nobody had seen yet';
  });
}

function buildResults() {
  const s = houses.map(h => h.replay.summary());
  const row = (name, text, bad = () => false) =>
    `<tr><th>${name}</th>${s.map(x => `<td${bad(x) ? ' class="bad"' : ''}>${text(x)}</td>`).join('')}</tr>`;
  $('results').querySelector('table').innerHTML = `<caption>${data.id}, ${SCENARIOS[data.id][0].toLowerCase()}: result after ${data.duration} s</caption>
    <thead><tr><th></th>${ARCHS.map(a => `<th>${a.name}</th>`).join('')}</tr></thead><tbody>`
    + row('Alarms raised while it still mattered', x => `${x.inTime} of ${x.incidents}`, x => x.inTime < x.incidents)
    + row('Longest wait for an alarm', x => (x.longestWait === null ? '' : duration(x.longestWait)) + (x.never ? ` (${x.never} never raised)` : ''), x => x.never > 0 || x.longestWait === null || x.longestWait > 1)
    + row('Measurements decided', x => `${x.delivered.toFixed(1)}%`, x => x.delivered < 100)
    + row('Sent to the cloud', x => kilobytes(x.sent)) + '</tbody>';
}
$('show-results').onclick = () => { $('results').hidden = !$('results').hidden; };
$('results-close').onclick = () => { $('results').hidden = true; };

// ---------- hardware inspector ----------
const partRenderer = new THREE.WebGLRenderer({ canvas: $('part'), antialias: true, alpha: true });
partRenderer.toneMapping = THREE.ACESFilmicToneMapping;
partRenderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const partScene = new THREE.Scene();
partScene.environment = new THREE.PMREMGenerator(partRenderer).fromScene(new RoomEnvironment(), 0.04).texture;
partScene.environmentIntensity = 0.55;
const partLight = new THREE.DirectionalLight(0xffffff, 1.3);
partLight.position.set(4, 8, 6);
partScene.add(partLight);
const partCamera = new THREE.PerspectiveCamera(32, 292 / 210, 0.1, 100);
const partControls = new OrbitControls(partCamera, $('part'));
Object.assign(partControls, { autoRotate: !calmMotion, autoRotateSpeed: 1.5, enablePan: false });
const PARTS = {
  sensor: { model: sensorNode(), camera: [5, 8, 13], name: 'ESP32 with DHT22' },
  gateway: { model: gatewayBoard(), camera: [4, 9, 11], name: 'Raspberry Pi gateway' },
  cloud: { model: serverRack(), camera: [9, 5, 22], name: 'Cloud server' },
};
const ROLES = {
  sensor: () => 'Measures temperature, humidity and light once per second, and publishes them over MQTT.',
  gateway: arch => ({ cloud: 'Only relays messages. It takes no decision.', edge: 'Checks every measurement and decides here.', hybrid: 'Decides here, then forwards alarms and real changes.' })[arch],
  cloud: arch => ({ cloud: 'Checks every measurement and decides here.', edge: 'Not used in this mode.', hybrid: 'Stores what the gateway forwards.' })[arch],
};
const deviceName = i => `d${String(i + 1).padStart(3, '0')}`;
let selected = null;

function inspect(pick) {
  if (selected) partScene.remove(PARTS[selected.kind].model);
  selected = pick;
  $('inspector').hidden = !pick;
  dirty = true;
  if (!pick) return;
  const part = PARTS[pick.kind], arch = pick.house.arch;
  partScene.add(part.model);
  partCamera.position.set(...part.camera);
  partControls.target.set(0, pick.kind === 'sensor' ? 0.8 : 0, 0);
  $('part-name').textContent = pick.kind === 'sensor' ? `Sensor ${deviceName(pick.device)}: ${part.name}` : `${part.name}, ${arch.name}`;
  $('part-role').textContent = ROLES[pick.kind](arch.key);
  const { width, height } = $('part').getBoundingClientRect();
  partRenderer.setSize(width, height, false);
}

function sensorDetails(run, device) {
  const reading = sensors[device].findLast(s => run.message(device, s[1])?.[GEN] <= t);
  if (!reading) return { rows: [] };
  const [, seq, temperature, humidity, light] = reading, message = run.message(device, seq);
  const state = run.zoneStates(t)[device];
  const { color, emissive } = PARTS.sensor.model.userData.led.material;
  color.copy(state === UNSEEN ? COLOR.hot : COLOR.known); emissive.copy(color);
  const fate = message[DECIDED] !== null && message[DECIDED] <= t ? `decided in ${duration(message[DECIDED] - message[GEN])}`
    : message[FATE] === LOST && message[LEAVE] <= t ? 'lost on the link' : 'waiting for a decision';
  return {
    rows: [['Temperature', `${temperature.toFixed(1)} °C`], ['Humidity', `${humidity.toFixed(1)} %`], ['Light', `${light.toFixed(0)} lux`],
      ['Zone', ['normal', 'alarm, not seen yet', 'alarm raised'][state]], ['Last message', fate]],
    json: `iot/devices/${deviceName(device)}/telemetry\n${JSON.stringify({ message_id: `${deviceName(device)}-${String(seq).padStart(5, '0')}`, temperature, humidity, light })}`,
  };
}

function showDetails(stats) {
  const { kind, house, device } = selected;
  const { rows, json = '' } = kind === 'sensor' ? sensorDetails(house.replay, device)
    : kind === 'gateway' ? { rows: [['Received', stats.received], ['Waiting to be sent', stats.waiting],
      ['Link', house.arch.key === 'edge' ? 'not used' : linkDown(data.scenario, t) ? 'down' : 'up']] }
      : { rows: [['Messages stored', stats.stored]] };
  $('part-data').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('part-json').textContent = json;
}

const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
function pickAt(x, y) {
  pointer.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
  ray.setFromCamera(pointer, camera);
  const visible = houses.filter(h => h.group.visible);
  const hit = ray.intersectObjects(visible.flatMap(h => [h.nodes, h.board, ...h.racks]), true)[0];
  if (hit) {
    let o = hit.object;
    while (!o.userData.pick) o = o.parent;
    return { ...o.userData.pick, device: hit.instanceId };
  }
  // Sensors are small on screen: accept a click within 14 pixels of one.
  let best = null, distance = 14;
  const v = new THREE.Vector3();
  for (const house of visible) house.sensorPos.forEach((p, device) => {
    house.group.localToWorld(v.copy(p)).project(camera);
    const d = Math.hypot((v.x + 1) / 2 * innerWidth - x, (1 - v.y) / 2 * innerHeight - y);
    if (d < distance) { distance = d; best = { kind: 'sensor', house, device }; }
  });
  return best;
}
let pressed = null;
const scenePointer = renderer.domElement;
scenePointer.addEventListener('pointerdown', e => { pressed = [e.clientX, e.clientY]; });
scenePointer.addEventListener('pointerup', e => {
  if (!data || touring || !pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 5) return;
  const pick = pickAt(e.clientX, e.clientY);
  if (pick) inspect(pick);
});
scenePointer.addEventListener('pointermove', e => {
  if (data && !touring && !e.buttons) scenePointer.style.cursor = pickAt(e.clientX, e.clientY) ? 'pointer' : 'grab';
});
$('close').onclick = () => inspect(null);

// ---------- playback ----------
let data = null, sensors = [], t = 0, playing = false, request = 0;
const cache = {};

async function load(id, at = 0) {
  const mine = ++request;   // a slower, older request must not replace a newer one
  if (!cache[id]) put($('caption'), `Loading ${id}`);
  try {
    if (!cache[id]) {
      const response = await fetch(`data/${id}.json`);
      if (!response.ok) throw new Error();
      cache[id] = await response.json();
    }
  } catch {
    if (mine === request) put($('caption'), `No data for ${id}. Run this scenario for the three architectures, then restart view.py.`, true);
    $('tour-text').textContent = `No data for ${id}. Run this scenario for the three architectures, then restart view.py.`;
    return false;
  }
  if (mine !== request) return false;
  data = cache[id];
  sensors = Array.from({ length: data.scenario.devices }, () => []);
  for (const s of data.sensors) sensors[s[0]].push(s);
  for (const s of sensors) s.sort((a, b) => a[1] - b[1]);
  inspect(null);
  houses.forEach((h, i) => h.load(new Replay(data, ARCHS[i].key)));
  renderer.shadowMap.needsUpdate = true;
  document.querySelectorAll('#scenarios button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  buildTimeline();
  buildResults();
  seek(at);
  return true;
}

for (const [id, [name]] of Object.entries(SCENARIOS)) {
  const b = document.createElement('button');
  b.dataset.id = id;
  b.innerHTML = `${id}<small>${name}</small>`;
  b.onclick = () => load(id).then(ok => { if (ok) setPlaying(true); });
  $('scenarios').append(b);
}

function setPlaying(value) { playing = value; $('play').textContent = playing ? 'Pause' : 'Play'; }
function seek(to) {
  t = Math.max(0, Math.min(data.end, to));
  if (t < data.end) $('results').hidden = true;
  dirty = true;
}
function toggle() { if (!playing && t >= data.end) seek(0); setPlaying(!playing); }
$('play').onclick = toggle;
$('time').oninput = e => seek(+e.target.value);
$('lanes').onpointerdown = e => {
  const box = $('lanes').getBoundingClientRect();
  const go = ev => seek((ev.clientX - box.left) / box.width * data.end);
  go(e);
  $('lanes').setPointerCapture(e.pointerId);
  $('lanes').onpointermove = go;
  $('lanes').onpointerup = $('lanes').onpointercancel = () => { $('lanes').onpointermove = null; };
};
$('overview').onclick = () => { inspect(null); view(null); };
addEventListener('keydown', e => {
  if (touring && data && !(e.key === ' ' && e.target.matches('button')) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(step + 1); }
    else if (e.key === 'ArrowLeft') go(step - 1);
    else if (e.key === 'Escape') explore();
    return;
  }
  if (!data || touring || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input, select')) return;
  if (e.code === 'Space' && !e.target.matches('button')) { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowLeft') seek(t - 2);
  else if (e.key === 'ArrowRight') seek(t + 2);
  else if ('123'.includes(e.key)) view(+e.key - 1);
  else if (e.key === '0') view(null);
  else if (e.key === 'Escape') { inspect(null); $('results').hidden = true; }
});

// ---------- guided story ----------
let step = 0;
function finishStep() {
  const { after } = STEPS[step];
  if (after) $('tour-text').textContent = after(houses.map(h => h.replay.stats(t)), houses.map(h => h.replay.summary()));
  $('tour-next').classList.add('ready');
}
async function go(to) {
  if (to < 0) return;
  if (to >= STEPS.length) return explore();
  step = to;
  const s = STEPS[step];
  setPlaying(false);
  if (data?.id !== s.run && !await load(s.run, s.from)) return;
  if (step !== to || !touring) return;   // the reader moved on while loading
  seek(s.from);
  houses.forEach((h, i) => { h.group.visible = s.show.includes(i); h.remote.visible = !s.siteOnly; });
  renderer.shadowMap.needsUpdate = true;
  view(s.focus);
  labelled = s.labels ?? [];
  $('tour-count').textContent = `${step + 1} of ${STEPS.length}`;
  $('tour-title').textContent = s.title;
  $('tour-text').textContent = s.text;
  $('tour-extra').innerHTML = s.verdict ? verdict(houses.map(h => h.replay.summary())) : '';
  $('tour').classList.toggle('last', !!s.verdict);
  $('tour-back').disabled = step === 0;
  $('tour-next').textContent = step === STEPS.length - 1 ? 'Explore freely' : 'Next';
  $('tour-next').classList.remove('ready');
  document.body.classList.toggle('compare', s.show.length === 3);
  setPlaying(s.to > s.from);
}
function setTouring(value) { touring = value; document.body.classList.toggle('touring', value); $('tour').hidden = !value; }
function startTour() { inspect(null); $('results').hidden = true; setTouring(true); go(0); }
async function explore(id = 'S7', at = 0) {
  setTouring(false);
  houses.forEach(h => { h.group.visible = h.remote.visible = true; });
  renderer.shadowMap.needsUpdate = true;
  view(null);
  const loaded = await load(id, at);
  setPlaying(loaded);
  return loaded;
}
$('tour-next').onclick = () => go(step + 1);
$('tour-back').onclick = () => go(step - 1);
$('tour-skip').onclick = () => explore();
$('start-tour').onclick = startTour;

let last = performance.now(), hudAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = now - last, dt = Math.min(0.1, elapsed / 1000);
  last = now;
  if (!data) return;
  if (playing) {
    const stop = touring ? STEPS[step].to : data.end;
    t = Math.min(stop, t + dt * (touring ? STEPS[step].speed : +$('speed').value));
    if (t >= stop) { setPlaying(false); if (touring) finishStep(); else $('results').hidden = false; }
    dirty = true;
  }
  if (flight) {
    const k = 1 - Math.exp(-dt * 5);
    camera.position.lerp(flight.position, k);
    controls.target.lerp(flight.target, k);
    if (camera.position.distanceTo(flight.position) < 0.05) flight = null;
    dirty = true;
  }
  controls.update();   // sets dirty through its change event
  if (selected) { partControls.update(); partRenderer.render(partScene, partCamera); }
  if (!dirty) return;
  dirty = false;

  const stats = houses.map(h => h.replay.stats(t));
  const moved = houses.map((h, i) => h.draw(t, stats[i], dt, calmMotion)).some(Boolean);
  if (moved) { renderer.shadowMap.needsUpdate = true; dirty = true; }   // vents still turning
  renderer.info.reset();
  composer.render();
  if (playing) adaptResolution(elapsed);
  placeLabels();

  $('time').value = t;
  $('head').style.left = percent(t);
  if (playing && now - hudAt < 100) return;   // numbers that change 60 times per second are unreadable
  hudAt = now;
  stats.forEach((s, i) => showStats(i, s));
  $('clock').textContent = `${t.toFixed(1)} s`;
  put($('caption'), SCENARIOS[data.id][1](t));
  if (selected) showDetails(stats[houses.indexOf(selected.house)]);
}

// The story is the default. Links such as ?scenario=S7&t=40&paused&focus=0&part=gateway open an exact
// view, and ?step=7 a step of the story: both are useful for slides.
resize();
if (SCENARIOS[params.get('scenario')]) {
  const loaded = await explore(params.get('scenario'), +params.get('t') || 0);
  const focus = params.has('focus') ? Math.min(2, Math.max(0, +params.get('focus') || 0)) : null;
  view(focus, true);
  setPlaying(loaded && !params.has('paused'));
  if (loaded && PARTS[params.get('part')])
    inspect({ kind: params.get('part'), house: houses[focus ?? 0], device: Math.min(sensors.length, Math.max(1, +params.get('device') || 1)) - 1 });
} else {
  setTouring(true);
  view(0, true);
  await go(Math.min(STEPS.length, Math.max(1, +params.get('step') || 1)) - 1);
}
window.viewerInfo = () => ({ ...renderer.info.render, pixelRatio });   // for checks in the console
requestAnimationFrame(frame);

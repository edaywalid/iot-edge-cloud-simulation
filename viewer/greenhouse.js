// 3D side of the viewer: the site and the three greenhouses.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';
import { bake, gatewayBoard, RACK_LEDS, serverRack } from './hardware.js';
import { countUpTo, DEV, FATE, linkDown, LOST } from './replay.js';

const LAN_TIME = 0.6, LINK_TIME = 1.0;   // drawn travel times in seconds, long enough to be seen
export const COLOR = {
  hot: new THREE.Color(0xff2a1c), known: new THREE.Color(0x1fb4ea), calm: new THREE.Color(0x24482f),
  message: new THREE.Color(0xffb545), alarm: new THREE.Color(0xff3020), lost: new THREE.Color(0x9aa5a8), linkUp: new THREE.Color(0x5fb7d4), linkDown: new THREE.Color(0xff3b2e),
};
const std = (color, rough = 0.8, metal = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const W = 24, D = 22, WALL = 4, RIDGE = 7.4;   // greenhouse size
export const SPACING = 32;
const frameMat = std(0xdfe7e5, 0.4, 0.5);
const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ea, transparent: true, opacity: 0.09, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
const potMat = std(0x5a4232, 0.9);

function beam(parent, a, b, r = 0.07) {
  const from = new THREE.Vector3(...a), q = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(r * 2, r * 2, from.distanceTo(q)), frameMat);
  m.position.copy(from).lerp(q, 0.5);
  m.lookAt(q);
  m.castShadow = true;
  parent.add(m);
}

const leafGeometry = (() => {
  const leaves = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.SphereGeometry(0.3, 6, 4);
    g.scale(0.45, 0.16, 1.25);
    g.translate(0, 0, 0.33);
    g.rotateX(-0.35 - (i % 3) * 0.3);
    g.rotateY(i * 2.4);
    g.translate(0, 0.12 + i * 0.07, 0);
    leaves.push(g);
  }
  return mergeGeometries(leaves);
})();

const LED_ON = new THREE.Color(0x4dff88), LED_OFF = new THREE.Color(0x0c2214);
// Scratch objects, reused so that drawing creates no garbage.
const m = new THREE.Matrix4(), c = new THREE.Color(), p = new THREE.Vector3();

export class House {
  constructor(scene, arch, x) {
    this.arch = arch;
    this.group = new THREE.Group();
    this.group.position.x = x;
    scene.add(this.group);
    this.buildShell();
    this.buildGateway();
    this.buildCloud();
    this.buildLink();
    this.zones = null;
    const dots = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), dots, 900);
    this.dots.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(900 * 3), 3);
    this.dots.frustumCulled = false;
    this.group.add(this.dots);
  }

  buildShell() {
    const g = new THREE.Group(), w = W / 2, d = D / 2;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), std(0x4a4f4b, 0.95));
    floor.receiveShadow = true;
    g.add(floor);
    for (let i = 0; i <= 5; i++) {
      const z = -d + i * D / 5;
      beam(g, [-w, 0, z], [-w, WALL, z]); beam(g, [w, 0, z], [w, WALL, z]);
      beam(g, [-w, WALL, z], [0, RIDGE, z]); beam(g, [w, WALL, z], [0, RIDGE, z]);
    }
    for (const x of [-w, w]) { beam(g, [x, WALL, -d], [x, WALL, d], 0.1); beam(g, [x, 0.1, -d], [x, 0.1, d], 0.1); }
    beam(g, [0, RIDGE, -d], [0, RIDGE, d], 0.12);
    for (const z of [-d, d]) { beam(g, [-w, WALL, z], [w, WALL, z]); beam(g, [-w, 0.1, z], [w, 0.1, z], 0.1); }
    const pane = (width, height, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), glassMat);
      m.position.set(x, y, z); m.rotation.y = ry; g.add(m);
    };
    pane(D, WALL, -w, WALL / 2, 0, Math.PI / 2); pane(D, WALL, w, WALL / 2, 0, Math.PI / 2);
    pane(W, WALL, 0, WALL / 2, -d); pane(W, WALL, 0, WALL / 2, d);
    // Roof: ten hinged vents, one per bay and side. They open when an alarm is raised below them.
    this.vents = [];
    const slope = Math.hypot(w, RIDGE - WALL), angle = Math.atan2(RIDGE - WALL, w);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const roof = new THREE.Group();
      roof.position.set(0, RIDGE, -d + (i + 0.5) * D / 5);
      roof.rotation.z = -side * angle;
      const hinge = new THREE.Group();
      const top = new THREE.Mesh(new THREE.BoxGeometry(slope * 0.5, 0.05, D / 5 - 0.3), glassMat.clone());
      top.position.x = side * slope * 0.25;
      hinge.add(top);
      for (const [bw, bd, bx, bz] of [[slope * 0.5, 0.1, 0.25, -1], [slope * 0.5, 0.1, 0.25, 1], [0.1, D / 5 - 0.3, 0.5, 0]]) {
        const rim = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.1, bd), frameMat);
        rim.position.set(side * slope * bx, 0, bz * (D / 10 - 0.2));
        hinge.add(rim);
      }
      const fixed = new THREE.Mesh(new THREE.BoxGeometry(slope * 0.5, 0.03, D / 5), glassMat);
      fixed.position.x = side * slope * 0.75;
      roof.add(hinge, fixed);
      bake(hinge);
      this.group.add(roof);
      this.vents.push({ hinge, side, glass: top.material, open: 0 });
    }
    const glow = new THREE.PointLight(0xffd9a0, 45, 30, 1.6);
    glow.position.set(0, 5.4, 0);
    this.group.add(glow, bake(g));
  }

  buildGateway() {
    const g = new THREE.Group();
    this.gatewayPos = new THREE.Vector3(6.5, 2.3, D / 2 + 3.4);
    const table = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 3.4), std(0x8a7358, 0.8));
    table.position.copy(this.gatewayPos).y = 1.7;
    table.castShadow = table.receiveShadow = true;
    g.add(table);
    for (const [x, z] of [[-2.2, -1.4], [2.2, -1.4], [-2.2, 1.4], [2.2, 1.4]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.7, 0.2), std(0x6a563f));
      leg.position.set(this.gatewayPos.x + x, 0.85, this.gatewayPos.z + z);
      g.add(leg);
    }
    this.board = gatewayBoard();
    this.board.scale.setScalar(0.5);
    this.board.position.copy(this.gatewayPos).y = 1.95;
    this.board.userData.pick = { kind: 'gateway', house: this };
    this.group.add(this.board);
    // Radio mast
    this.mast = new THREE.Vector3(W / 2 + 0.8, 9.4, D / 2 + 3.4);
    beam(g, [this.mast.x, 0, this.mast.z], [this.mast.x, this.mast.y, this.mast.z], 0.12);
    for (let i = 0; i < 3; i++) {   // three sector antennas around the mast
      const a = i * Math.PI * 2 / 3 + 0.5;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2, 0.2), std(0xdde3e2, 0.6));
      panel.position.set(this.mast.x + Math.sin(a) * 0.5, this.mast.y - 1, this.mast.z + Math.cos(a) * 0.5);
      panel.rotation.y = a;
      panel.castShadow = true;
      g.add(panel);
    }
    // Waiting messages: one crate is ten messages.
    this.crates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), std(0xd59646, 0.7), 700);
    for (let i = 0; i < 700; i++) {
      const layer = Math.floor(i / 60), k = i % 60;
      m.makeTranslation(-9.6 + (k % 15) * 0.6, 0.3 + layer * 0.58, D / 2 + 2.2 + Math.floor(k / 15) * 0.6);
      this.crates.setMatrixAt(i, m);
    }
    this.crates.castShadow = true;
    this.crates.count = 0;
    this.crates.frustumCulled = false;
    this.group.add(this.crates, bake(g));
  }

  buildCloud() {
    this.remote = new THREE.Group();   // server and internet link: hidden until the story introduces them
    this.group.add(this.remote);
    const base = new THREE.Vector3(0, 0, -36);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(15, 1.2, 8), std(0x59666b, 0.9));
    slab.position.copy(base).y = 0.6;
    slab.receiveShadow = slab.castShadow = true;
    this.remote.add(slab);
    this.racks = [];
    this.rackLeds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial(), 4 * RACK_LEDS.length);
    this.rackLeds.frustumCulled = false;
    this.remote.add(this.rackLeds);
    for (let i = 0; i < 4; i++) {
      const rack = serverRack(false);
      rack.scale.setScalar(0.55);
      rack.position.set(base.x - 5.2 + i * 3.45, 4.4, base.z);
      rack.userData.pick = { kind: 'cloud', house: this };
      this.remote.add(rack);
      this.racks.push(rack);
      RACK_LEDS.forEach(([x, y, z], j) => this.rackLeds.setMatrixAt(i * RACK_LEDS.length + j,
        m.makeTranslation(rack.position.x + x * 0.55, rack.position.y + y * 0.55, rack.position.z + z * 0.55)));
    }
    this.cloudPos = new THREE.Vector3(0, 8, -35);
  }

  buildLink() {
    const mid = this.mast.clone().lerp(this.cloudPos, 0.5);
    mid.y = 15;
    this.curve = new THREE.QuadraticBezierCurve3(this.mast, mid, this.cloudPos);
    this.linkMat = new THREE.MeshBasicMaterial({ color: COLOR.linkUp, transparent: true, opacity: 0.5, depthWrite: false });
    this.link = new THREE.Mesh(new THREE.BufferGeometry(), this.linkMat);
    this.remote.add(this.link);
  }

  load(replay) {
    this.replay = replay;
    this.link.geometry.dispose();
    this.link.geometry = new THREE.TubeGeometry(this.curve, 60, replay.scenario.bandwidth_bps < 200000 ? 0.05 : 0.17, 8);
    this.buildZones(replay.devices);
  }

  buildZones(n) {
    if (this.zones) { this.group.remove(this.zones); this.zones.children.forEach(o => { o.dispose(); if (o.geometry !== leafGeometry) o.geometry.dispose(); if (o.material !== potMat) o.material.dispose(); }); }
    this.zones = new THREE.Group();
    this.group.add(this.zones);
    const cols = n === 10 ? 5 : 10, lines = Math.ceil(n / cols);
    const sx = (W - 2) / cols, sz = (D - 2) / lines;
    this.sensorPos = [];
    for (let i = 0; i < n; i++) this.sensorPos.push(new THREE.Vector3(
      -W / 2 + 1 + (i % cols + 0.5) * sx, 1.9, -D / 2 + 1 + (Math.floor(i / cols) + 0.5) * sz));
    const q = new THREE.Quaternion(), s = new THREE.Vector3();
    const add = (geometry, material, count, place) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      for (let i = 0; i < count; i++) { place(i); mesh.setMatrixAt(i, m); }
      this.zones.add(mesh);
      return mesh;
    };
    this.tiles = add(new THREE.BoxGeometry(sx - 0.25, 0.3, sz - 0.25), std(0xffffff, 0.9), n,
      i => m.makeTranslation(this.sensorPos[i].x, 0.2, this.sensorPos[i].z));
    this.tiles.receiveShadow = true;
    // Bright copy of the tile, only for zones with an incident, so they glow.
    this.glow = add(new THREE.BoxGeometry(sx - 0.1, 0.12, sz - 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), n, () => m.makeScale(0, 0, 0));
    // Column of light above an incident, visible from far away.
    this.beams = add(new THREE.BoxGeometry(sx - 0.2, 1, sz - 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false }), n, () => m.makeScale(0, 0, 0));
    this.beams.renderOrder = 2;
    const perZone = Math.max(4, Math.round(400 / n));
    const side = Math.ceil(Math.sqrt(perZone * sx / sz)), depth = Math.ceil(perZone / side);
    const total = n * side * depth;
    let seed = 7;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const spots = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < side * depth; k++) spots.push([
      this.sensorPos[i].x + ((k % side + 0.5) / side - 0.5) * (sx - 0.4),
      this.sensorPos[i].z + ((Math.floor(k / side) + 0.5) / depth - 0.5) * (sz - 0.4)]);
    const plants = add(leafGeometry, std(0xffffff, 0.75), total, i => m.compose(
      p.set(spots[i][0], 0.45, spots[i][1]), q.setFromEuler(new THREE.Euler(0, rand() * 6.3, 0)), s.setScalar(0.85 + rand() * 0.5)));
    this.plantColors = Array.from({ length: total }, () => new THREE.Color().setHSL(0.27 + rand() * 0.08, 0.55, 0.17 + rand() * 0.1));
    this.plantColors.forEach((color, i) => plants.setColorAt(i, color));
    plants.castShadow = true;
    this.plants = plants;
    this.plantsPerZone = side * depth;
    this.lastStates = new Uint8Array(n);
    add(new THREE.CylinderGeometry(0.17, 0.13, 0.22, 8), potMat, total, i => m.makeTranslation(spots[i][0], 0.44, spots[i][1]));
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 6), std(0xb8c0be, 0.4, 0.7), n, i => m.makeTranslation(this.sensorPos[i].x, 0.95, this.sensorPos[i].z));
    this.nodes = add(new THREE.BoxGeometry(0.5, 0.34, 0.2), std(0xf2f4f2, 0.5), n, i => m.makeTranslation(this.sensorPos[i].x, 1.9, this.sensorPos[i].z));
    this.nodes.castShadow = true;
    this.nodes.userData.pick = { kind: 'sensor', house: this };
    this.lights = add(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), n, i => m.makeTranslation(this.sensorPos[i].x, 2.16, this.sensorPos[i].z));
  }

  // Draw the state at time t. Returns true if something that casts a shadow moved.
  draw(t, stats, dt, calmMotion) {
    const run = this.replay, states = run.zoneStates(t);
    let moved = false;
    const pulse = calmMotion ? 0.8 : 0.65 + 0.35 * Math.sin(t * 6);
    const cols = this.sensorPos.length === 10 ? 5 : 10;
    const wanted = new Array(10).fill(0);
    states.forEach((state, i) => {
      const pos = this.sensorPos[i];
      this.tiles.setColorAt(i, state === 1 ? COLOR.hot : state === 2 ? COLOR.known : COLOR.calm);
      if (state) m.makeTranslation(pos.x, 0.33, pos.z); else m.makeScale(0, 0, 0);
      this.glow.setMatrixAt(i, m);
      if (state) m.makeScale(1, 3.4, 1).setPosition(pos.x, 2, pos.z); else m.makeScale(0, 0, 0);
      this.beams.setMatrixAt(i, m);
      this.beams.setColorAt(i, state === 1 ? c.copy(COLOR.hot).multiplyScalar(0.7 + 0.6 * pulse) : COLOR.known);
      if (state !== this.lastStates[i]) {
        this.lastStates[i] = state;
        for (let j = i * this.plantsPerZone; j < (i + 1) * this.plantsPerZone; j++) {
          c.copy(this.plantColors[j]);
          if (state) c.lerp(state === 1 ? COLOR.hot : COLOR.known, 0.6);
          this.plants.setColorAt(j, c);
        }
        this.plants.instanceColor.needsUpdate = true;
      }
      this.glow.setColorAt(i, state === 1 ? c.copy(COLOR.hot).multiplyScalar(1.5 * pulse) : c.copy(COLOR.known));
      this.lights.setColorAt(i, state === 1 ? c.copy(COLOR.hot).multiplyScalar(2) : state === 2 ? c.copy(COLOR.known).multiplyScalar(1.5) : c.setRGB(0.25, 0.9, 0.4));
      if (state === 2) wanted[(i % cols < cols / 2 ? 0 : 5) + Math.min(4, Math.floor((pos.z + D / 2) / (D / 5)))] = 1;
    });
    this.glow.instanceMatrix.needsUpdate = this.beams.instanceMatrix.needsUpdate = true;
    for (const mesh of [this.tiles, this.glow, this.beams, this.lights]) mesh.instanceColor.needsUpdate = true;
    this.vents.forEach((v, i) => {
      if (v.open === wanted[i]) return;
      moved = true;
      v.open += (wanted[i] - v.open) * Math.min(1, dt * 4);
      if (Math.abs(wanted[i] - v.open) < 0.005) v.open = wanted[i];
      v.hinge.rotation.z = v.side * v.open * 0.75;
      v.glass.opacity = 0.09 + v.open * 0.3;
      v.glass.color.lerpColors(glassMat.color, COLOR.known, v.open);
    });

    const crates = Math.min(700, Math.floor(stats.waiting / 10));
    moved ||= crates !== this.crates.count;
    this.crates.count = crates;

    let k = 0;
    const dot = (pos, color, size = 1) => {
      if (k >= 900) return;
      this.dots.setMatrixAt(k, m.makeScale(size, size, size).setPosition(pos.x, pos.y, pos.z));
      this.dots.setColorAt(k++, color);
    };
    for (let i = countUpTo(run.genTimes, t) - 1; i >= 0 && run.genTimes[i] > t - LAN_TIME; i--) {
      const f = (t - run.genTimes[i]) / LAN_TIME;
      p.copy(this.sensorPos[run.byGen[i][DEV]]).lerp(this.gatewayPos, f);
      p.y += Math.sin(f * Math.PI) * 1.4;
      const alarm = run.alarms.has(run.byGen[i]);
      dot(p, alarm ? COLOR.alarm : COLOR.message, alarm ? 1.9 : 1);
    }
    // A dot leaves for the cloud when its message really left, plus the drawn time to the gateway.
    const linkTime = Math.max(LINK_TIME, run.scenario.delay_ms / 1000 * 8);
    const shown = t - LAN_TIME;
    for (let i = this.remote.visible ? countUpTo(run.leaveTimes, shown) - 1 : -1; i >= 0 && run.leaveTimes[i] > shown - linkTime * 1.6; i--) {
      const lost = run.byLeave[i][FATE] === LOST;
      const f = (shown - run.leaveTimes[i]) / linkTime;
      if (lost && f > 0.5) {
        this.curve.getPoint(0.5, p);
        p.y -= (f - 0.5) ** 2 * 16;
        dot(p, COLOR.lost);
      } else if (f <= 1) {
        const alarm = run.alarms.has(run.byLeave[i]);
        dot(this.curve.getPoint(f, p), alarm ? COLOR.alarm : COLOR.message, alarm ? 1.9 : 1);
      }
    }
    this.dots.count = k;
    this.dots.instanceMatrix.needsUpdate = true;
    this.dots.instanceColor.needsUpdate = true;

    const down = linkDown(run.scenario, t);
    this.linkMat.color.copy(down ? COLOR.linkDown : COLOR.linkUp);
    this.linkMat.opacity = this.arch.key === 'edge' ? 0.08 : down ? 0.25 + 0.2 * pulse : 0.45;
    const active = countUpTo(run.arriveTimes, t) > countUpTo(run.arriveTimes, t - 0.5);
    for (let i = 0; i < this.rackLeds.count; i++) {
      const on = active ? Math.sin(t * (7 + i % 5) + i * 1.7) > -0.2 : i % 3 === 0;
      this.rackLeds.setColorAt(i, on ? LED_ON : LED_OFF);
    }
    this.rackLeds.instanceColor.needsUpdate = true;
    this.board.userData.led.visible = Math.sin(t * 20) > -0.3;
    return moved;
  }
}

export function buildSite(scene) {
  const groundMesh = new THREE.Mesh(new THREE.CircleGeometry(230, 64), std(0x2b4136, 1));
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.06;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  
  // ---------- static models ----------
  const path = new THREE.Mesh(new THREE.PlaneGeometry(104, 9), std(0x6b665a, 1));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, -0.03, 15.5);
  path.receiveShadow = true;
  scene.add(path);
  // Trees around the site, for scale.
  {
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.4, 7, 7), std(0x23402f, 1), 130);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 130; i++) {
      const a = i * 2.39996, r = 82 + (i * 37 % 70), s = 0.8 + (i * 13 % 10) / 12;
      m.makeScale(s, s, s).setPosition(Math.cos(a) * r, 3.4 * s, Math.sin(a) * r * 0.9 - 14);
      crown.setMatrixAt(i, m);
    }
    scene.add(crown);
  }
}

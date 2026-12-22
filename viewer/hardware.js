// Detailed hardware models, built from primitives. Units are about 1 = 1 cm for the boards.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';

const mat = (color, rough = 0.6, metal = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const M = {
  black: mat(0x15181a, 0.5), metal: mat(0xc9ced1, 0.3, 0.9), gold: mat(0xd9a93a, 0.35, 0.9),
  greenPcb: mat(0x0f6b3a, 0.5), blackPcb: mat(0x1c2126, 0.5), white: mat(0xe9ecea, 0.7),
  blue: mat(0x2467b3, 0.5), dark: mat(0x2a3238, 0.6, 0.4), bread: mat(0xe6e2d8, 0.8),
};

function box(parent, w, h, d, x, y, z, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Merge all fixed meshes that share a material: hundreds of draw calls become a few.
export function bake(group) {
  group.updateMatrixWorld(true);
  const toLocal = group.matrixWorld.clone().invert(), sets = new Map();
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic) return;
    const key = o.material.uuid + o.castShadow;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(o);
  });
  for (const meshes of sets.values()) {
    const parts = meshes.map(o => o.geometry.clone().applyMatrix4(toLocal.clone().multiply(o.matrixWorld)));
    const merged = new THREE.Mesh(mergeGeometries(parts), meshes[0].material);
    merged.castShadow = meshes[0].castShadow;
    merged.receiveShadow = meshes[0].receiveShadow;
    meshes.forEach(o => { o.removeFromParent(); o.geometry.dispose(); });
    parts.forEach(g => g.dispose());
    group.add(merged);
  }
  return group;
}

function print(parent, text, w, h, x, y, z, color = '#dfe6e6') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d');
  const lines = text.split('\n');
  const size = Math.min(c.height / lines.length * 0.72, 1.6 * 512 / Math.max(...lines.map(l => l.length)));
  g.fillStyle = color; g.font = `600 ${size}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, 256, c.height * (i + 0.5) / lines.length));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z);
  parent.add(m);
}

export function led(parent, color, x, y, z, r = 0.09) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2 }));
  m.position.set(x, y, z);
  m.userData.dynamic = true;
  parent.add(m);
  return m;
}

function wire(parent, color, a, b) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b);
  const mid = p.clone().lerp(q, 0.5); mid.y += 1.1;
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p, mid, q), 20, 0.05, 6), mat(color, 0.5));
  m.castShadow = true;
  parent.add(m);
}

// ESP32 development board, DHT22 temperature/humidity sensor and light sensor on a breadboard.
export function sensorNode() {
  const g = new THREE.Group();
  box(g, 9.4, 0.7, 5, 0, 0, 0, M.bread);
  const hole = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.02, 0.09), M.black, 32 * 12);
  const mx = new THREE.Matrix4();
  for (let i = 0; i < 32 * 12; i++) hole.setMatrixAt(i, mx.makeTranslation(-4.3 + (i % 32) * 0.277, 0.36, -2.1 + Math.floor(i / 32) * 0.38));
  g.add(hole);
  const esp = new THREE.Group(); esp.position.set(-1.8, 0.95, 0); g.add(esp);
  box(esp, 5.2, 0.16, 2.7, 0, 0, 0, M.blackPcb);
  box(esp, 1.75, 0.3, 1.6, -1.1, 0.23, 0, M.metal);
  print(esp, 'ESP32\nWROOM-32', 1.5, 1.1, -1.1, 0.39, 0, '#3b4347');
  box(esp, 0.55, 0.05, 1.6, -2.3, 0.1, 0, M.black);
  for (let i = 0; i < 5; i++) box(esp, 0.05, 0.03, 1.3, -2.5 + i * 0.1, 0.14, 0, M.gold);
  box(esp, 0.75, 0.32, 0.8, 2.35, 0.22, 0, M.metal);
  box(esp, 0.6, 0.18, 0.6, 0.75, 0.17, 0.1, M.black);
  for (const z of [-0.75, 0.75]) { box(esp, 0.35, 0.2, 0.35, 1.6, 0.18, z, M.metal); box(esp, 0.16, 0.1, 0.16, 1.6, 0.32, z, M.black); }
  for (const z of [-1.22, 1.22]) for (let i = 0; i < 19; i++) {
    box(esp, 0.1, 0.55, 0.1, -2.35 + i * 0.26, -0.3, z, M.gold);
    box(esp, 0.14, 0.05, 0.14, -2.35 + i * 0.26, 0.1, z, M.gold);
  }
  led(esp, 0xff3b30, 1.15, 0.16, -0.7, 0.07);
  const dht = new THREE.Group(); dht.position.set(2.6, 2.2, -0.6); g.add(dht);
  box(dht, 1.55, 2.5, 0.75, 0, 0, 0, M.white);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) box(dht, 0.24, 0.16, 0.04, -0.48 + c * 0.32, 0.8 - r * 0.28, 0.38, M.black);
  for (let i = 0; i < 4; i++) box(dht, 0.07, 0.8, 0.05, -0.38 + i * 0.254, -1.6, 0, M.metal);
  const ldr = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 20), mat(0xc4532d, 0.5));
  ldr.position.set(4, 1.1, 1.1); g.add(ldr);
  box(g, 0.04, 0.7, 0.04, 3.9, 0.7, 1.1, M.metal); box(g, 0.04, 0.7, 0.04, 4.1, 0.7, 1.1, M.metal);
  wire(g, 0xd23b30, [-0.5, 0.4, 1.8], [2.3, 0.4, 0.6]);
  wire(g, 0x222222, [0.2, 0.4, 1.8], [3, 0.4, 0.6]);
  wire(g, 0xe8b92e, [-0.8, 0.4, -1.75], [2.5, 0.4, -1.5]);
  wire(g, 0x2f9e58, [0.6, 0.4, 1.9], [3.9, 0.4, 1.5]);
  g.userData.led = led(g, 0x39c6f4, 1.35, 0.55, 1.95, 0.17);
  return bake(g);
}

// Raspberry Pi 4 style gateway.
export function gatewayBoard() {
  const g = new THREE.Group();
  box(g, 8.5, 0.16, 5.6, 0, 0, 0, M.greenPcb);
  box(g, 1.5, 0.24, 1.5, -1, 0.2, 0.2, M.metal);
  for (let i = 0; i < 6; i++) box(g, 1.4, 0.45, 0.09, -1, 0.5, -0.4 + i * 0.24, M.dark);
  box(g, 1.2, 0.16, 1.5, 0.9, 0.16, 0.2, M.black);
  print(g, 'LPDDR4\n4 GB', 1, 0.7, 0.9, 0.25, 0.2);
  box(g, 1.2, 0.2, 1.1, -3.1, 0.18, -0.9, M.metal);
  box(g, 5.1, 0.24, 0.5, -1.2, 0.2, -2.45, M.black);
  for (let i = 0; i < 20; i++) for (const z of [-2.57, -2.33]) box(g, 0.07, 0.55, 0.07, -3.6 + i * 0.254, 0.5, z, M.gold);
  for (const [z, inner] of [[-0.35, M.blue], [1.45, M.black]]) {
    box(g, 1.75, 1.6, 1.35, 3.65, 0.88, z, M.metal);
    for (const y of [0.5, 1.2]) { box(g, 0.06, 0.5, 1.1, 4.52, y, z, M.black); box(g, 0.08, 0.14, 0.9, 4.53, y, z, inner); }
  }
  box(g, 2.1, 1.35, 1.6, 3.5, 0.75, -2.05, M.metal); box(g, 0.06, 0.8, 1.1, 4.55, 0.75, -2.05, M.black);
  box(g, 0.9, 0.32, 0.7, -3.1, 0.24, 2.55, M.metal);
  for (const x of [-1.6, -0.2]) box(g, 0.7, 0.32, 0.75, x, 0.24, 2.5, M.metal);
  print(g, 'EDGE GATEWAY', 2.4, 0.4, 1.7, 0.09, 1.6);
  led(g, 0xff3b30, -4, 0.14, 1.6, 0.09);
  g.userData.led = led(g, 0x4dff88, -4, 0.14, 1.95, 0.11);
  return bake(g);
}

// Positions of the 30 status LEDs of a rack.
export const RACK_LEDS = Array.from({ length: 30 }, (_, i) => [1.7 + (i % 3) * 0.35, 4.7 - Math.floor(i / 3) * 1.04, 2.7]);

// 19 inch server rack.
export function serverRack(withLeds = true) {
  const g = new THREE.Group();
  box(g, 6, 11, 5, 0, 0, 0, M.black);
  box(g, 6.2, 0.25, 5.2, 0, 5.6, 0, M.dark); box(g, 6.2, 0.25, 5.2, 0, -5.6, 0, M.dark);
  for (let u = 0; u < 10; u++) {
    const y = 4.7 - u * 1.04;
    box(g, 5.4, 0.9, 0.2, 0, y, 2.55, M.dark);
    for (let i = 0; i < 6; i++) box(g, 0.5, 0.62, 0.08, -2.2 + i * 0.6, y, 2.68, M.black);
    for (let i = 0; i < 6; i++) box(g, 0.07, 0.45, 0.06, -2.02 + i * 0.6, y, 2.74, M.metal);
  }
  g.userData.leds = withLeds ? RACK_LEDS.map(([x, y, z]) => led(g, 0x4dff88, x, y, z, 0.08)) : [];
  return bake(g);
}

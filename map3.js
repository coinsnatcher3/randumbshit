import * as THREE from 'three';
import { createMango } from './mango.js';

// Map 3: a long run through buildings, ending in a tiny arena.
// The course heads toward -z. "d" is how far along it you are.
export function createMap3({
  scene,
  camera,
  controls,
  renderer,
  surfaces,
  solids,
  pads,
  onWin,
  onRestart,
  onMangoCreated,
  onShooterSpots,
  offset = new THREE.Vector3()
}) {
  const GROUND = 0.6;
  const HALF = 8;          // the street is 16 wide
  const SIDE = 9;          // depth of the buildings along the sides

  // Fixed seed, so the "random" buildings are the same every run
  let seed = 1337;
  const random = (min, max) => {
    seed = (seed * 16807) % 2147483647;
    return min + (seed / 2147483647) * (max - min);
  };

  function textured(file, color) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
    new THREE.TextureLoader().load(
      file,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        mat.map = tex;
        mat.color.setHex(0xffffff);
        mat.needsUpdate = true;
      },
      undefined,
      () => console.error(`Failed to load ${file}`)
    );
    return mat;
  }

  const stone = textured('arena.png', 0x8c96a5);
  const grass = textured('grass.png', 0x4c8c3a);
  const carpet = textured('carpet.png', 0x8a6f5a);
  const tire = textured('tires.png', 0x222222);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x553300 });

  // Box whose texture repeats every `tile` units instead of stretching
  function boxGeometry(w, h, d, tile = 4) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = faces[Math.floor(i / 4)];
      uv.setXY(i, uv.getX(i) * u / tile, uv.getY(i) * v / tile);
    }
    return geometry;
  }

  // x1..x2 across, d1..d2 along the course, y1..y2 above the ground
  function bounds(x1, x2, d1, d2, y1, y2) {
    return {
      minX: offset.x + x1, maxX: offset.x + x2,
      minZ: offset.z - d2, maxZ: offset.z - d1,
      minY: offset.y + GROUND + y1, maxY: offset.y + GROUND + y2
    };
  }

  function mesh(b, mat) {
    const m = new THREE.Mesh(
      boxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ), mat);
    m.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    scene.add(m);
  }

  const inside = (b) => (x, z) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;

  // Something you bump into
  function wall(x1, x2, d1, d2, y1, y2, mat = stone) {
    const b = bounds(x1, x2, d1, d2, y1, y2);
    mesh(b, mat);
    solids.push({ ...b, bouncy: false });
  }

  // Something you can also stand on
  function platform(x1, x2, d1, d2, height, mat = stone) {
    wall(x1, x2, d1, d2, -0.8, height, mat);
    const b = bounds(x1, x2, d1, d2, -0.8, height);
    surfaces.push({ top: () => b.maxY, contains: inside(b), checkpoint: null });
  }

  function ramp(d1, d2, h1, h2) {
    const run = d2 - d1;
    const angle = Math.atan2(h2 - h1, run);
    const length = Math.hypot(run, h2 - h1);
    const m = new THREE.Mesh(boxGeometry(HALF * 2, 0.6, length, 5), carpet);
    m.position.set(offset.x,
      offset.y + GROUND + (h1 + h2) / 2 - 0.3 / Math.cos(angle),
      offset.z - (d1 + d2) / 2);
    m.rotation.x = angle;
    scene.add(m);

    const b = bounds(-HALF, HALF, d1, d2, 0, 0);
    surfaces.push({
      ramp: true,
      top: (px, pz) => offset.y + GROUND +
        THREE.MathUtils.lerp(h1, h2, THREE.MathUtils.clamp((offset.z - pz - d1) / run, 0, 1)),
      contains: inside(b)
    });
  }

  function tirePad(d1, d2, launchVelocity) {
    const b = bounds(-HALF, HALF, d1, d2, 0, 0.3);
    mesh(b, tire);
    surfaces.push({ top: () => b.maxY, contains: inside(b), checkpoint: null, launchVelocity });
  }

  // Wall across the street with one doorway
  function doorWall(d, height) {
    const doorX = random(-4, 4);
    wall(-HALF, doorX - 3, d, d + 1.5, 0, height);
    wall(doorX + 3, HALF, d, d + 1.5, 0, height);
    wall(doorX - 3, doorX + 3, d, d + 1.5, 6.5, height); // above the door
  }

  // A building you run through, with blocks to dodge inside
  function hall(d, length) {
    const height = random(10, 14);
    doorWall(d, height);
    doorWall(d + length - 1.5, height);
    wall(-HALF, HALF, d, d + length, height, height + 0.8); // roof
    let left = random(0, 1) > 0.5;
    for (let at = d + 14; at < d + length - 12; at += 14) {
      const reach = random(6, 9);
      if (left) wall(-HALF, -HALF + reach, at, at + 2, 0, 8);
      else wall(HALF - reach, HALF, at, at + 2, 0, 8);
      left = !left;
    }
    return d + length;
  }

  // Ramp up, cross the upper floor, ramp down
  function upstairs(d) {
    const height = 5;
    ramp(d, d + 18, 0, height);
    platform(-HALF, HALF, d + 18, d + 48, height);
    ramp(d + 48, d + 66, height, 0);
    for (const at of [d + 20, d + 33, d + 45]) { // arches overhead
      wall(-HALF, HALF, at, at + 1, height + 7, height + 9);
    }
    pads.push({ x: offset.x, z: offset.z - (d + 33), w: HALF * 2, d: 30,
      top: offset.y + GROUND + height });
    return d + 66;
  }

  // Launch off the tires onto a building that blocks the whole street
  function tireJump(d) {
    tirePad(d, d + 7, 24);
    platform(-HALF, HALF, d + 18, d + 38, 7);
    return d + 38;
  }

  // Roof to roof. Miss a gap and the tires throw you back up.
  function rooftops(d) {
    const height = 6;
    ramp(d, d + 18, 0, height);
    let at = d + 18;
    for (let i = 0; i < 3; i++) {
      const length = random(14, 18);
      platform(-HALF, HALF, at, at + length, height);
      at += length;
      if (i < 2) {
        const gap = random(7, 10);
        tirePad(at, at + gap, 22);
        at += gap;
      }
    }
    return at;
  }

  // Places where a shooter stands and where the cleaner can appear
  const shooterSpots = [];
  function addPad(at, height) {
    pads.push({ x: offset.x, z: offset.z - at, w: 10, d: 8,
      top: offset.y + GROUND + height });
  }
  function addShooter(at, height, x = 0) {
    shooterSpots.push({ x: offset.x + x, y: offset.y + GROUND + height, z: offset.z - at });
  }

  // ---------- The course ----------

  let d = 30;
  addPad(16, 0);
  addShooter(d + 21, 0, -3);
  d = hall(d, 46) + 14;
  d = upstairs(d) + 14;
  addShooter(d + 28, 7, 3);
  d = tireJump(d) + 18;
  addPad(d + 7, 0);
  addShooter(d + 35, 0, 3);
  d = hall(d, 60) + 14;
  d = rooftops(d) + 20;
  addPad(d - 10, 0);
  addShooter(d + 40, 5, -3);
  d = upstairs(d) + 12;
  d = tireJump(d) + 18;
  addPad(d + 7, 0);
  addShooter(d + 35, 0, -3);
  addShooter(d + 63, 0, 3);
  d = hall(d, 74) + 16;

  // ---------- Tiny arena ----------

  const arenaStart = d;
  const arenaEnd = d + 26;
  const arenaMiddle = d + 13;
  doorWall(arenaStart, 10);
  // End wall, with a doorway behind the mango that leads to map 4
  wall(-HALF, -3, arenaEnd, arenaEnd + 2, 0, 16);
  wall(3, HALF, arenaEnd, arenaEnd + 2, 0, 16);
  wall(-3, 3, arenaEnd, arenaEnd + 2, 6, 16);

  const ring = new THREE.Mesh(new THREE.RingGeometry(4, 4.8, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(offset.x, offset.y + GROUND + 0.03, offset.z - arenaMiddle);
  scene.add(ring);

  for (const x of [-6, 6]) {
    for (const at of [arenaStart + 6, arenaEnd - 4]) wall(x - 0.7, x + 0.7, at, at + 1.4, 0, 5);
  }

  // ---------- Ground and side buildings ----------

  const ground = bounds(-HALF - SIDE, HALF + SIDE, -4, arenaEnd + 4, -1.2, 0);
  mesh(ground, grass);
  surfaces.push({ top: () => ground.maxY, contains: inside(ground), checkpoint: null });

  for (const side of [-1, 1]) {
    let at = -4;
    while (at < arenaEnd + 4) {
      const next = Math.min(at + random(10, 22), arenaEnd + 4);
      const near = side * HALF;
      const far = side * (HALF + SIDE);
      wall(Math.min(near, far), Math.max(near, far), at, next, 0, random(16, 30));
      at = next;
    }
  }
  // (no wall behind the start: the walkway from map 2 arrives there)

  // ---------- Mango ----------

  const mango = createMango({
    scene,
    camera,
    controls,
    position: new THREE.Vector3(offset.x, offset.y + GROUND + 2.4, offset.z - arenaMiddle),
    onWin,
    onRestart
  });
  onMangoCreated?.(mango);
  onShooterSpots?.(shooterSpots);

  return { exitZ: offset.z - arenaEnd };
}
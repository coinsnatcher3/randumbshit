import * as THREE from 'three';
import { createMango } from './mango.js';

// Map 4: a long indoor gauntlet with lava pits, tire jumps and smashable glass.
// The course heads toward -z. "d" is how far along it you are.
export function createMap4({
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
  onLava,
  onCheckpoint,
  enemies = [],
  getEnemyTexture,
  offset = new THREE.Vector3()
}) {
  const GROUND = 10;
  const HALF = 12;     // rooms are 24 wide
  const CEILING = 14;
  const LAVA = -5;     // lava surface, below the floor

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
  const floorMat = textured('carpet.png', 0x8a6f5a);
  const tire = textured('tires.png', 0x222222);
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x555a66, roughness: 1 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff2cc });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x7dff7a, emissive: 0x1a5518 });

  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff3d08, fog: false, toneMapped: false });
  const lavaDim = new THREE.Color(0xe82a00);
  const lavaBright = new THREE.Color(0xff6a14);
  const hazeMat = new THREE.MeshBasicMaterial({
    color: 0xff5a10, transparent: true, opacity: 0.22, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false
  });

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
    return m;
  }

  const inside = (b) => (x, z) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;

  function wall(x1, x2, d1, d2, y1, y2, mat = stone) {
    const b = bounds(x1, x2, d1, d2, y1, y2);
    mesh(b, mat);
    solids.push({ ...b, bouncy: false });
  }

  function platform(x1, x2, d1, d2, height = 0, mat = floorMat) {
    const b = bounds(x1, x2, d1, d2, height - 1.2, height);
    mesh(b, mat);
    solids.push({ ...b, bouncy: false });
    surfaces.push({ top: () => b.maxY, contains: inside(b), checkpoint: null });
  }

  function ramp(d1, d2, h1, h2, half) {
    const run = d2 - d1;
    const angle = Math.atan2(h2 - h1, run);
    const m = new THREE.Mesh(boxGeometry(half * 2, 0.6, Math.hypot(run, h2 - h1), 5), floorMat);
    m.position.set(offset.x,
      offset.y + GROUND + (h1 + h2) / 2 - 0.3 / Math.cos(angle),
      offset.z - (d1 + d2) / 2);
    m.rotation.x = angle;
    scene.add(m);

    const b = bounds(-half, half, d1, d2, 0, 0);
    surfaces.push({
      ramp: true,
      top: (px, pz) => offset.y + GROUND +
        THREE.MathUtils.lerp(h1, h2, THREE.MathUtils.clamp((offset.z - pz - d1) / run, 0, 1)),
      contains: inside(b)
    });
  }

  // Side walls, ceiling and a glowing strip for one stretch of the building
  function shell(d1, d2, half, height = 0) {
    const top = height + CEILING;
    wall(-half - 1, -half, d1, d2, -7, top);
    wall(half, half + 1, d1, d2, -7, top);
    mesh(bounds(-half - 1, half + 1, d1, d2, top, top + 0.8), ceilingMat);
    for (let at = d1 + 8; at < d2 - 4; at += 20) {
      mesh(bounds(-2, 2, at, at + 3, top - 0.15, top), glowMat);
    }
  }

  // ---------- Smashable glass ----------
  const glassPanels = [];
  const shards = [];
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xaee7ff, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1
  });
  const shardMat = new THREE.MeshBasicMaterial({
    color: 0xd4f6ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false
  });
  const shardGeometry = new THREE.BufferGeometry(); // one jagged triangle
  shardGeometry.setAttribute('position', new THREE.Float32BufferAttribute(
    [-0.5, -0.5, 0, 0.6, -0.3, 0, -0.2, 0.6, 0], 3));
  const shatterSound = new Audio('shatter.mp3');
  shatterSound.preload = 'auto';
  const dummy = new THREE.Object3D();

  function glass(x1, x2, d, height = 0, tall = 6) {
    const b = bounds(x1, x2, d, d + 0.6, height, height + tall);
    const m = mesh(b, glassMat);
    const solid = { ...b, bouncy: false, glass: true };
    solids.push(solid);
    glassPanels.push({ b, m, solid, broken: false });
  }

  // The whole pane breaks into pieces that fly away from you
  function smash(panel) {
    panel.broken = true;
    scene.remove(panel.m);
    solids.splice(solids.indexOf(panel.solid), 1);

    const sound = shatterSound.cloneNode(); // so panes can overlap
    sound.play().catch((err) => console.warn('Could not play shatter.mp3', err));

    const { b } = panel;
    const cols = Math.ceil((b.maxX - b.minX) / 0.7);
    const rows = Math.ceil((b.maxY - b.minY) / 0.7);
    const cellX = (b.maxX - b.minX) / cols;
    const cellY = (b.maxY - b.minY) / rows;
    const z = (b.minZ + b.maxZ) / 2;
    const away = Math.sign(z - controls.object.position.z) || -1;

    // All pieces of one pane are drawn together, which keeps the FPS up
    const group = new THREE.InstancedMesh(shardGeometry, shardMat, cols * rows * 2);
    group.frustumCulled = false;
    const pieces = [];
    for (let i = 0; i < group.count; i++) {
      const cell = Math.floor(i / 2);
      pieces.push({
        pos: new THREE.Vector3(
          b.minX + (cell % cols + Math.random()) * cellX,
          b.minY + (Math.floor(cell / cols) + Math.random()) * cellY, z),
        vel: new THREE.Vector3((Math.random() - 0.5) * 7, Math.random() * 6 - 1,
          away * (6 + Math.random() * 14)),
        rot: new THREE.Euler(0, 0, Math.random() * 6),
        spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
          .multiplyScalar(16),
        size: 0.25 + Math.random() * 0.55
      });
    }
    const burst = { group, pieces, floor: b.minY + 0.03, life: 2.5 };
    updateBurst(burst, 0);
    scene.add(group);
    shards.push(burst);
  }

  function updateBurst(burst, dt) {
    burst.life -= dt;
    const fade = THREE.MathUtils.clamp(burst.life / 0.6, 0, 1); // shrink at the end
    burst.pieces.forEach((s, i) => {
      s.vel.y -= 22 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y <= burst.floor) {
        // lands and lies flat
        s.pos.y = burst.floor;
        s.vel.set(0, 0, 0);
        s.spin.set(0, 0, 0);
        s.rot.x = -Math.PI / 2;
        s.rot.y = 0;
      }
      s.rot.x += s.spin.x * dt;
      s.rot.y += s.spin.y * dt;
      s.rot.z += s.spin.z * dt;
      dummy.position.copy(s.pos);
      dummy.rotation.copy(s.rot);
      dummy.scale.setScalar(s.size * fade);
      dummy.updateMatrix();
      burst.group.setMatrixAt(i, dummy.matrix);
    });
    burst.group.instanceMatrix.needsUpdate = true;
  }

  // Full-width wall with a doorway, optionally filled with glass
  function doorway(d, height = 0, glazed = true) {
    wall(-HALF, -4, d, d + 1, height, height + CEILING);
    wall(4, HALF, d, d + 1, height, height + CEILING);
    wall(-4, 4, d, d + 1, height + 6, height + CEILING);
    if (glazed) glass(-4, 4, d + 0.2, height);
  }

  // ---------- Lava and tires ----------
  const stones = [];  // the safe spots across the lava, in order

  // Lava under the whole map. Two layers: the lava and a soft glow above it.
  const lavaBox = bounds(-HALF - 1, HALF + 1, -6, 770, LAVA - 1.5, LAVA);
  const lavaFloor = mesh(lavaBox, lavaMat);
  const haze = mesh(bounds(-HALF, HALF, -6, 770, LAVA + 0.5, LAVA + 0.6), hazeMat);
  const lavaRest = lavaFloor.position.y;
  const hazeRest = haze.position.y;
  // Lava is "ground" so chasers skim over it. Touching it kills you.
  surfaces.push({ top: () => lavaBox.maxY, contains: inside(lavaBox), checkpoint: null });

  function tirePad(x, at, launchVelocity = 18) {
    const b = bounds(x - 3.5, x + 3.5, at - 3.5, at + 3.5, -0.8, 0);
    mesh(b, tire);
    surfaces.push({ top: () => b.maxY, contains: inside(b), checkpoint: null, launchVelocity });
    stones.push({ x: offset.x + x, z: offset.z - at, tire: true });
  }

  function island(x, at, size = 8) {
    platform(x - size / 2, x + size / 2, at - size / 2, at + size / 2, 0, stone);
    mesh(bounds(x - 1.5, x + 1.5, at - 1.5, at + 1.5, LAVA - 1, -1.2), stone); // leg
    stones.push({ x: offset.x + x, z: offset.z - at, tire: false, half: size / 2 });
  }

  // ---------- Enemies ----------
  const shooterSpots = [];
  const groups = [];   // chasers appear as you reach their part of the map
  const spawned = [];
  let armed = false;

  function addShooter(at, height = 0, x = 0) {
    shooterSpots.push({ x: offset.x + x, y: offset.y + GROUND + height, z: offset.z - at });
  }

  const chasers = (trigger, ...spots) => groups.push({ trigger, spots, done: false });

  function addChaser([x, d, height = 0]) {
    const mat = new THREE.SpriteMaterial({
      map: getEnemyTexture(), transparent: true, alphaTest: 0.05, depthWrite: true
    });
    const enemy = new THREE.Sprite(mat);
    enemy.scale.set(1.8, 2.2, 1);
    enemy.position.set(offset.x + x, offset.y + GROUND + height + 1.1, offset.z - d);
    enemy.userData.speed = 20 + Math.random() * 4;
    enemy.userData.phase = Math.random() * 6;
    enemy.userData.verticalVelocity = 0;
    enemy.userData.jumpTimer = 0.4 + Math.random() * 2;
    scene.add(enemy);
    enemies.push(enemy);
    spawned.push(enemy);
  }

  // Glassmites (enemy3.js) wait in these spots
  const miteSpots = [];
  function addMite(x, at, halfWidth, height = 0) {
    miteSpots.push({ x: offset.x + x, y: offset.y + GROUND + height, z: offset.z - at,
      centerX: offset.x, halfWidth });
  }

  // Places you come back to after dying
  const checkpoints = [];
  const checkpoint = (at, height = 0) => checkpoints.push({ at, height });

  function addCleanerPad(at, height = 0, w = 16, depth = 20) {
    pads.push({ x: offset.x, z: offset.z - at, w, d: depth, top: offset.y + GROUND + height });
  }

  // ---------- The course ----------

  // 1. Entry hall (d -6 to 60)
  shell(-6, 60, HALF);
  platform(-HALF, HALF, -6, 60);
  wall(-6, -3, 20, 23, 0, 3);
  wall(3, 6, 34, 37, 0, 3);
  addCleanerPad(30);
  chasers(8, [-7, 45], [7, 45], [0, 52]);
  addShooter(54, 0, -7);
  doorway(60);

  // 2. Glass corridor (d 61 to 140)
  shell(61, 140, 5);
  platform(-5, 5, 60, 140);
  for (const at of [78, 98, 118]) glass(-5, 5, at);
  chasers(70, [0, 108], [-2, 130]);
  addShooter(116, 0, 2);
  doorway(140, 0, false);

  // 3. First lava pit (d 141 to 260)
  checkpoint(133);
  shell(141, 260, HALF);
  platform(-HALF, HALF, 140, 152);
  tirePad(0, 162); // the only tire jump
  island(-4, 178);
  island(3, 193);
  island(0, 207, 10);
  island(-4, 222);
  island(3, 236);
  platform(-HALF, HALF, 248, 260);
  stones.push({ x: offset.x, z: offset.z - 254, tire: false, half: 6 });
  addShooter(207, 0, 3);
  doorway(260);

  // 4. Arena (d 261 to 340)
  checkpoint(254);
  shell(261, 340, HALF);
  platform(-HALF, HALF, 260, 340);
  for (const [x, at] of [[-7, 278], [5, 290], [-2, 305], [6, 320]]) wall(x, x + 3, at, at + 3, 0, 3.5);
  addCleanerPad(300);
  chasers(268, [-8, 310], [8, 310], [-4, 325], [4, 325], [0, 334]);
  addShooter(318, 0, -8);
  addShooter(332, 0, 7);
  doorway(340);

  // 5. Zigzag corridor (d 341 to 430)
  checkpoint(334);
  shell(341, 430, 8);
  platform(-8, 8, 340, 430);
  wall(-8, 2, 358, 360, 0, CEILING);
  wall(-2, 8, 380, 382, 0, CEILING);
  wall(-8, 2, 402, 404, 0, CEILING);
  glass(2, 8, 359);
  glass(-8, -2, 381);
  glass(2, 8, 403);
  chasers(346, [5, 372], [-5, 394], [5, 420]);
  addShooter(398, 0, -4);
  doorway(430, 0, false);

  // 6. Big lava pit (d 431 to 580)
  checkpoint(425);
  shell(431, 580, HALF);
  platform(-HALF, HALF, 430, 442);
  stones.push({ x: offset.x, z: offset.z - 436, tire: false, half: 6 });
  island(-5, 453);
  island(4, 467);
  island(-3, 481);
  island(5, 496, 9);
  island(-4, 511);
  island(2, 527);
  island(-4, 542);
  island(3, 556);
  platform(-HALF, HALF, 568, 580);
  stones.push({ x: offset.x, z: offset.z - 574, tire: false, half: 6 });
  chasers(490, [-6, 572], [6, 572]);
  addShooter(496, 0, 8);
  addShooter(625, 5, -4);
  doorway(580);

  // 7. Ramp and last glass hallway (d 581 to 690)
  checkpoint(574);
  shell(581, 610, 6, 0);
  ramp(581, 610, 0, 5, 6);
  platform(-6, 6, 580, 581);
  shell(610, 690, 6, 5);
  platform(-6, 6, 610, 690, 5);
  wall(-7, 7, 609.5, 610, CEILING, CEILING + 5.8); // closes the step in the ceiling
  for (const at of [625, 645, 665]) glass(-6, 6, at, 5);
  chasers(596, [0, 655, 5], [-3, 678, 5], [3, 678, 5]);
  addShooter(655, 5, 3);
  doorway(690, 5);

  // 8. Final arena (d 691 to 770)
  checkpoint(682, 5);
  shell(691, 770, HALF, 5);
  platform(-HALF, HALF, 690, 770, 5);
  wall(-HALF, HALF, 769, 770, 5, 5 + CEILING);
  for (const [x, at] of [[-8, 708], [6, 708], [-2, 722], [-9, 750], [7, 750]]) wall(x, x + 2, at, at + 2, 5, 8);
  addCleanerPad(730, 5);
  chasers(697, [-8, 735, 5], [8, 735, 5], [-4, 760, 5], [4, 760, 5], [0, 764, 5]);
  addShooter(715, 5, -9);
  addShooter(715, 5, 9);
  addShooter(755, 5, 0);

  addMite(2, 90, 5);
  addMite(-2, 110, 5);
  addMite(-8, 295, HALF);
  addMite(8, 312, HALF);
  addMite(4, 370, 8);
  addMite(-4, 392, 8);
  addMite(2, 637, 6, 5);
  addMite(-2, 658, 6, 5);
  addMite(-7, 720, HALF, 5);
  addMite(7, 748, HALF, 5);

  const arenaMiddle = 740;
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 4, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(offset.x, offset.y + GROUND + 5.03, offset.z - arenaMiddle);
  scene.add(ring);

  // ---------- Mango ----------
  const mango = createMango({
    scene,
    camera,
    controls,
    position: new THREE.Vector3(offset.x, offset.y + GROUND + 7.4, offset.z - arenaMiddle),
    onWin,
    onRestart
  });
  onMangoCreated?.(mango);
  onShooterSpots?.(shooterSpots);

  // One lamp that moves along with you
  const lamp = new THREE.PointLight(0xfff2cc, 40, 70);
  scene.add(lamp);

  // ---------- Update loop ----------
  let reached = 0; // furthest checkpoint so far
  let last = performance.now();
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    const p = controls.object.position;
    const along = offset.z - p.z;
    const feetY = p.y - 1.7;
    const here = Math.abs(p.x - offset.x) <= HALF && along > -6 && along < 770;
    lamp.position.set(offset.x, offset.y + GROUND + 10, offset.z - THREE.MathUtils.clamp(along + 8, 0, 760));
    // lava bobs up and down and pulses
    const bob = Math.sin(now / 600) * 0.3;
    lavaFloor.position.y = lavaRest + bob;
    haze.position.y = hazeRest + bob * 1.6;
    lavaMat.color.lerpColors(lavaDim, lavaBright, 0.5 + 0.5 * Math.sin(now / 450));
    hazeMat.opacity = 0.18 + 0.08 * Math.sin(now / 450);

    if (here) {
      // checkpoints (only while standing at floor height)
      checkpoints.forEach((c, i) => {
        if (i < reached || along < c.at || along > c.at + 14) return;
        if (Math.abs(feetY - (offset.y + GROUND + c.height)) > 1) return;
        reached = i + 1;
        onCheckpoint?.(offset.x, offset.y + GROUND + c.height, offset.z - c.at);
      });

      if (feetY < offset.y + GROUND + LAVA + 0.5) onLava?.();

      for (const panel of glassPanels) {
        if (panel.broken) continue;
        const b = panel.b;
        const r = 0.7;
        if (p.x > b.minX - r && p.x < b.maxX + r && p.z > b.minZ - r && p.z < b.maxZ + r &&
            p.y + 0.2 > b.minY && feetY < b.maxY) smash(panel);
      }

      if (armed) {
        for (const group of groups) {
          if (group.done || along < group.trigger) continue;
          group.done = true;
          group.spots.forEach(addChaser);
        }
      }
    }

    for (let i = shards.length - 1; i >= 0; i--) {
      updateBurst(shards[i], dt);
      if (shards[i].life <= 0) {
        scene.remove(shards[i].group);
        shards[i].group.dispose();
        shards.splice(i, 1);
      }
    }

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  return {
    stones,
    miteSpots,
    // Called once enemies are allowed to appear
    spawnEnemies() {
      armed = true;
      const from = offset.z - controls.object.position.z;
      for (const group of groups) group.done = group.trigger < from - 20;
    },
    // Puts the glass back and stops new chasers (after dying or leaving)
    reset() {
      armed = false;
      spawned.length = 0;
      for (const panel of glassPanels) {
        if (!panel.broken) continue;
        panel.broken = false;
        scene.add(panel.m);
        solids.push(panel.solid);
      }
    },
    // Forget checkpoints, for a fresh run
    restart() { reached = 0; }
  };
}
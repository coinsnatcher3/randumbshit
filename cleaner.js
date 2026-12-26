// Cleaner power-up: spawns on platforms, click to equip, click again to throw.
// Explodes on the ground, a wall or an enemy. Exploding near you launches you upward.
import * as THREE from 'three';

const SPAWN_EVERY = 6;      // seconds between spawn rolls
const SPAWN_CHANCE = 0.5;   // chance each roll
const PICKUP_RANGE = 25;
const PICKUP_AIM = Math.cos(THREE.MathUtils.degToRad(25));
const THROW_AIM = Math.cos(THREE.MathUtils.degToRad(15));
const THROW_SPEED = 75;
const THROW_GRAVITY = 30;   // the bottle drops as it flies
const MAX_FLIGHT = 4;       // seconds, in case it never hits anything
const CLUMP_RADIUS = 7;     // enemies this close to the hit count as the clump
const LAUNCH_RADIUS = 10;   // how close the explosion has to be to launch you
const LAUNCH_FORCE = 42;    // base upward velocity when standing on the explosion
const PURPLE = 0xa020f0;
const TURN_TIME = 0.7;      // seconds for a hit enemy to turn purple
const VANISH_TIME = 0.5;    // then seconds to disappear

// Shown only if cleaner.png is missing
function fallbackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a020f0';
  ctx.fillRect(68, 90, 120, 156);
  ctx.fillStyle = '#ddd';
  ctx.fillRect(104, 50, 48, 40);
  ctx.fillRect(84, 20, 100, 32);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('CLEANER', 128, 175);
  return new THREE.CanvasTexture(canvas);
}

export function createCleaner({ scene, camera, controls, enemies, pads, velocity, surfaces = [], solids = [] }) {
  const material = new THREE.SpriteMaterial({ map: fallbackTexture(), transparent: true, alphaTest: 0.05 });
  const heldMaterial = new THREE.SpriteMaterial({ map: material.map, transparent: true, depthTest: false });

  new THREE.TextureLoader().load('cleaner.png', (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    material.map = heldMaterial.map = texture;
    material.needsUpdate = heldMaterial.needsUpdate = true;
  }, undefined, () => console.warn('cleaner.png not found; using fallback.'));

  // The bottle in your hand is attached to the camera
  scene.add(camera);
  const held = new THREE.Sprite(heldMaterial);
  held.position.set(0.6, -0.4, -1);
  held.scale.set(0.75, 0.75, 1);
  held.renderOrder = 999;
  held.visible = false;
  camera.add(held);

  const hint = document.createElement('div');
  hint.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:10;' +
    'padding:6px 12px;font:14px Arial,sans-serif;color:#fff;background:rgba(90,0,150,.75);' +
    'pointer-events:none;display:none;white-space:nowrap';
  hint.textContent = 'Cleaner equipped: click to throw  ·  aim at feet to launch';
  document.body.appendChild(hint);

  const pickups = [];
  const throws = [];
  const splashes = [];
  const dying = [];
  let timer = 0;
  let clock = 0;

  function spawnPickup() {
    const free = pads.filter((pad) => !pickups.some((p) => p.userData.pad === pad));
    if (!free.length) return;
    const pad = free[Math.floor(Math.random() * free.length)];
    const pickup = new THREE.Sprite(material);
    pickup.scale.set(3.2, 3.2, 1);
    pickup.position.set(
      pad.x + (Math.random() - 0.5) * pad.w * 0.5,
      pad.top + 1.8,
      pad.z + (Math.random() - 0.5) * pad.d * 0.5
    );
    pickup.userData = { pad, baseY: pickup.position.y };
    scene.add(pickup);
    pickups.push(pickup);
  }
  spawnPickup(); // one is waiting from the start

  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const toTarget = new THREE.Vector3();

  // The object closest to the crosshair, within range and angle
  function aimedAt(list, minDot, range) {
    camera.getWorldPosition(eye);
    camera.getWorldDirection(look);
    let best = null;
    let bestDot = minDot;
    for (const object of list) {
      toTarget.subVectors(object.position, eye);
      const distance = toTarget.length();
      if (distance > range) continue;
      const dot = toTarget.divideScalar(distance).dot(look);
      if (dot >= bestDot) {
        best = object;
        bestDot = dot;
      }
    }
    return best;
  }

  function equip(on) {
    held.visible = on;
    hint.style.display = on ? 'block' : 'none';
  }

  // Did the bottle hit something while moving from "from" to "to"?
  function impact(from, to) {
    for (const enemy of enemies) {
      if (Math.abs(to.x - enemy.position.x) < 1.2 && Math.abs(to.z - enemy.position.z) < 1.2 &&
          Math.abs(to.y - enemy.position.y) < 1.4) return to.clone();
    }
    for (const surface of surfaces) {
      if (!surface.contains(to.x, to.z)) continue;
      const top = surface.top(to.x, to.z);
      if (from.y >= top && to.y <= top) return new THREE.Vector3(to.x, top + 0.1, to.z);
    }
    for (const box of solids) {
      if (to.x > box.minX && to.x < box.maxX && to.y > box.minY && to.y < box.maxY &&
          to.z > box.minZ && to.z < box.maxZ) return from.clone(); // just short of the wall
    }
    return null;
  }

  document.addEventListener('mousedown', (e) => {
    if (!controls.isLocked || e.button !== 0 || document.body.classList.contains('frozen')) return;

    if (!held.visible) {
      const pickup = aimedAt(pickups, PICKUP_AIM, PICKUP_RANGE);
      if (!pickup) return;
      scene.remove(pickup);
      pickups.splice(pickups.indexOf(pickup), 1);
      equip(true);
      return;
    }

    // Always throw – no longer requires an enemy under the crosshair
    const bottle = new THREE.Sprite(material);
    bottle.scale.set(2.3, 2.3, 1);
    camera.getWorldPosition(bottle.position);
    bottle.position.y -= 0.3;
    scene.add(bottle);

    camera.getWorldDirection(look);

    // Home in on an enemy if one is aimed well, otherwise just throw forward
    const target = aimedAt(enemies, THROW_AIM, 80);
    throws.push({
      bottle,
      target: target || null,
      speed: look.clone().multiplyScalar(THROW_SPEED),
      age: 0
    });

    equip(false);
    document.dispatchEvent(new Event('cleaner-throw'));
  });

  // Hit enemies stop where they are, turn purple, then fade away
  function melt(enemy) {
    const amount = { value: 0 };
    enemy.material.onBeforeCompile = (shader) => {
      shader.uniforms.purpleAmount = amount;
      shader.uniforms.purple = { value: new THREE.Color(PURPLE) };
      shader.fragmentShader = 'uniform float purpleAmount;\nuniform vec3 purple;\n' +
        shader.fragmentShader.replace('#include <opaque_fragment>',
          'outgoingLight = mix(outgoingLight, purple, purpleAmount);\n#include <opaque_fragment>');
    };
    enemy.material.alphaTest = 0;
    enemy.material.depthWrite = false;
    enemy.material.needsUpdate = true;
    dying.push({ enemy, amount, age: 0 });
  }

  function splash(point) {
    document.dispatchEvent(new Event('cleaner-hit'));
    const count = 140;
    const positions = new Float32Array(count * 3);
    const speeds = [];
    for (let i = 0; i < count; i++) {
      point.toArray(positions, i * 3);
      speeds.push(new THREE.Vector3().randomDirection().multiplyScalar(4 + Math.random() * 12));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const drops = new THREE.Points(geometry,
      new THREE.PointsMaterial({ color: PURPLE, size: 0.45, transparent: true, fog: false }));
    drops.frustumCulled = false;

    const burst = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10),
      new THREE.MeshBasicMaterial({ color: PURPLE, transparent: true, depthWrite: false, fog: false }));
    burst.position.copy(point);

    scene.add(drops, burst);
    splashes.push({ drops, burst, speeds, age: 0 });

    // Kill half of the clump (rounded up), nearest to the splash first
    const clump = enemies
      .filter((enemy) => enemy.position.distanceTo(point) <= CLUMP_RADIUS)
      .sort((a, b) => a.position.distanceTo(point) - b.position.distanceTo(point));
    for (const enemy of clump.slice(0, Math.ceil(clump.length / 2))) {
      enemies.splice(enemies.indexOf(enemy), 1); // harmless from this moment
      melt(enemy);
    }

    // Launch the player if close enough (rocket-jump)
    if (velocity) {
      camera.getWorldPosition(eye);
      const dist = eye.distanceTo(point);
      if (dist < LAUNCH_RADIUS) {
        const falloff = 1 - dist / LAUNCH_RADIUS;
        const boost = LAUNCH_FORCE * falloff * falloff; // stronger when closer
        velocity.y = Math.max(velocity.y, boost);
        // Optional: also push slightly away from the explosion
        // toTarget.subVectors(eye, point).normalize();
        // velocity.x += toTarget.x * boost * 0.35;
        // velocity.z += toTarget.z * boost * 0.35;
      }
    }
  }

  return {
    reset() { equip(false); }, // you drop it when you die
    update(dt) {
      clock += dt;
      timer += dt;
      if (timer >= SPAWN_EVERY) {
        timer = 0;
        if (!pickups.length && !held.visible && !throws.length && Math.random() < SPAWN_CHANCE) spawnPickup();
      }
      // The bottle sways in your hand
      held.position.y = -0.4 + Math.sin(clock * 2.5) * 0.025;
      heldMaterial.rotation = Math.sin(clock * 1.7) * 0.08;

      for (const pickup of pickups) {
        pickup.position.y = pickup.userData.baseY + Math.sin(clock * 3) * 0.15;
      }

      for (let i = throws.length - 1; i >= 0; i--) {
        const shot = throws[i];
        shot.age += dt;
        shot.bottle.material.rotation += dt * 12;

        if (shot.target && enemies.includes(shot.target)) {
          toTarget.subVectors(shot.target.position, shot.bottle.position);
          shot.speed.copy(toTarget.normalize()).multiplyScalar(THROW_SPEED);
        } else {
          shot.speed.y -= THROW_GRAVITY * dt;
        }

        // move in small steps so it can't skip through floors or walls
        const steps = Math.max(1, Math.ceil(shot.speed.length() * dt / 0.4));
        let hit = null;
        for (let n = 0; n < steps && !hit; n++) {
          const from = shot.bottle.position.clone();
          shot.bottle.position.addScaledVector(shot.speed, dt / steps);
          hit = impact(from, shot.bottle.position);
        }

        if (hit || shot.age > MAX_FLIGHT) {
          scene.remove(shot.bottle);
          throws.splice(i, 1);
          if (hit) splash(hit); // no hit means it flew off into nowhere
          material.rotation = 0;
        }
      }

      for (let i = dying.length - 1; i >= 0; i--) {
        const d = dying[i];
        d.age += dt;
        d.amount.value = Math.min(d.age / TURN_TIME, 1);
        d.enemy.material.opacity = 1 - THREE.MathUtils.clamp((d.age - TURN_TIME) / VANISH_TIME, 0, 1);
        if (d.age >= TURN_TIME + VANISH_TIME) {
          scene.remove(d.enemy);
          d.enemy.material.dispose();
          dying.splice(i, 1);
        }
      }

      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i];
        s.age += dt;
        const position = s.drops.geometry.attributes.position;
        s.speeds.forEach((v, j) => {
          v.y -= 20 * dt;
          position.setXYZ(j, position.getX(j) + v.x * dt, position.getY(j) + v.y * dt, position.getZ(j) + v.z * dt);
        });
        position.needsUpdate = true;
        const fade = Math.max(1 - s.age / 0.9, 0);
        s.drops.material.opacity = fade;
        s.burst.material.opacity = fade * 0.55;
        s.burst.scale.setScalar(1 + Math.min(s.age / 0.25, 1) * (CLUMP_RADIUS * 0.6));
        if (fade === 0) {
          scene.remove(s.drops, s.burst);
          for (const mesh of [s.drops, s.burst]) {
            mesh.geometry.dispose();
            mesh.material.dispose();
          }
          splashes.splice(i, 1);
        }
      }
    }
  };
}
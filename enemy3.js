import * as THREE from 'three';

// Glassmites: they crawl around and stab you with a spiky arm if you get close.
const NOTICE = 14;       // how close before one crawls after you
const LEASH = 10;        // how far one strays from its spot
const REACH = 4.5;       // length of the arm
const WINDUP = 0.4;      // warning before the stab (your chance to dodge)
const STAB = 0.12;
const PULL_BACK = 0.35;
const REST = 0.8;
const DAMAGE = 20;

function fallbackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7fe8ff';
  ctx.fillRect(20, 90, 216, 110);
  ctx.fillStyle = '#000';
  ctx.font = 'bold 32px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('enemy3.png', 128, 155);
  return new THREE.CanvasTexture(canvas);
}

export function createGlassmites({ scene, enemies, damage }) {
  let texture = fallbackTexture();
  const mites = [];

  new THREE.TextureLoader().load('enemy3.png', (loaded) => {
    loaded.colorSpace = THREE.SRGBColorSpace;
    texture = loaded;
    for (const mite of mites) {
      mite.sprite.material.map = loaded;
      mite.sprite.material.needsUpdate = true;
    }
  }, undefined, () => console.warn('enemy3.png not found; using fallback.'));

  const armMat = new THREE.MeshStandardMaterial({
    color: 0xbfefff, emissive: 0x1f6f88, roughness: 0.15, metalness: 0.4, flatShading: true
  });
  const shaftGeometry = new THREE.CylinderGeometry(0.07, 0.13, 1, 5);
  const spikeGeometry = new THREE.ConeGeometry(0.09, 0.45, 4);
  const tipGeometry = new THREE.ConeGeometry(0.2, 0.8, 5);

  // The arm points along +z and is 1 long, so it can be stretched
  function makeArm() {
    const arm = new THREE.Group();
    const shaft = new THREE.Mesh(shaftGeometry, armMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.5;
    arm.add(shaft);
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(spikeGeometry, armMat);
      const side = i % 2 ? 1 : -1;
      spike.position.set(side * 0.18, 0, 0.2 + i * 0.18);
      spike.rotation.z = -side * Math.PI / 2;
      spike.scale.y = 0.8;
      arm.add(spike);
    }
    const tip = new THREE.Mesh(tipGeometry, armMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 1;
    arm.add(tip);
    arm.visible = false;
    return arm;
  }

  // spot: { x, y, z, halfWidth, centerX }
  function add(spot) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture, transparent: true, alphaTest: 0.05
    }));
    sprite.scale.set(2.2, 1.6, 1);
    sprite.position.set(spot.x, spot.y + 0.8, spot.z);
    sprite.userData.mite = true; // moved here, not by the normal enemy code
    const arm = makeArm();
    scene.add(sprite, arm);
    enemies.push(sprite); // so the cleaner can kill it
    mites.push({
      sprite, arm, spot,
      goal: new THREE.Vector3(spot.x, 0, spot.z),
      aim: new THREE.Vector3(),
      state: 'crawl', time: 0, clock: Math.random() * 10, hit: false
    });
  }

  const toPlayer = new THREE.Vector3();
  const chest = new THREE.Vector3();

  function crawl(mite, dt, player, near) {
    const { sprite, spot, goal } = mite;
    if (near) {
      goal.set(player.x, 0, player.z);
    } else if (Math.hypot(goal.x - sprite.position.x, goal.z - sprite.position.z) < 0.5) {
      goal.set(spot.x + (Math.random() - 0.5) * 8, 0, spot.z + (Math.random() - 0.5) * 8);
    }
    // stay near home and inside the room
    goal.x = THREE.MathUtils.clamp(goal.x,
      Math.max(spot.x - LEASH, spot.centerX - spot.halfWidth + 1.2),
      Math.min(spot.x + LEASH, spot.centerX + spot.halfWidth - 1.2));
    goal.z = THREE.MathUtils.clamp(goal.z, spot.z - LEASH, spot.z + LEASH);

    const dx = goal.x - sprite.position.x;
    const dz = goal.z - sprite.position.z;
    const distance = Math.hypot(dx, dz);
    const step = Math.min((near ? 7 : 2.5) * dt, distance);
    if (distance > 0.01) {
      sprite.position.x += (dx / distance) * step;
      sprite.position.z += (dz / distance) * step;
    }
  }

  return {
    set(spots = []) { spots.forEach(add); },

    reset() {
      for (const mite of mites) {
        scene.remove(mite.sprite, mite.arm);
        const i = enemies.indexOf(mite.sprite);
        if (i !== -1) enemies.splice(i, 1);
      }
      mites.length = 0;
    },

    update(dt, player, feetY) {
      for (let i = mites.length - 1; i >= 0; i--) {
        const mite = mites[i];
        const { sprite, arm, spot } = mite;
        if (!enemies.includes(sprite)) { // the cleaner got it
          scene.remove(arm);
          mites.splice(i, 1);
          continue;
        }

        mite.clock += dt;
        mite.time += dt;
        const distance = Math.hypot(player.x - sprite.position.x, player.z - sprite.position.z);
        const sameFloor = Math.abs(feetY - spot.y) < 3.5;

        // scuttle wobble
        sprite.material.rotation = Math.sin(mite.clock * 14) * 0.12;
        sprite.position.y = spot.y + 0.8 + Math.abs(Math.sin(mite.clock * 14)) * 0.12;

        chest.set(player.x, feetY + 1, player.z);
        toPlayer.subVectors(chest, sprite.position);

        if (mite.state === 'crawl') {
          arm.visible = false;
          crawl(mite, dt, player, sameFloor && distance < NOTICE);
          if (sameFloor && distance < REACH) { mite.state = 'windup'; mite.time = 0; }
          continue;
        }

        let length = 1;
        if (mite.state === 'windup') {
          // arm comes out short and shakes: get out of the way
          mite.aim.copy(chest);
          length = 1 + Math.sin(mite.clock * 60) * 0.15;
          if (mite.time >= WINDUP) { mite.state = 'stab'; mite.time = 0; mite.hit = false; }
        } else if (mite.state === 'stab') {
          length = THREE.MathUtils.lerp(1, REACH, Math.min(mite.time / STAB, 1));
          if (mite.time >= STAB) { mite.state = 'pull'; mite.time = 0; }
        } else if (mite.state === 'pull') {
          length = THREE.MathUtils.lerp(REACH, 0.5, Math.min(mite.time / PULL_BACK, 1));
          if (mite.time >= PULL_BACK) { mite.state = 'rest'; mite.time = 0; }
        } else { // rest
          arm.visible = false;
          if (mite.time >= REST) { mite.state = 'crawl'; mite.time = 0; }
          continue;
        }

        arm.visible = true;
        arm.position.copy(sprite.position);
        arm.lookAt(mite.aim);
        arm.scale.set(1, 1, length);

        // does the stab touch you?
        if (mite.state === 'stab' && !mite.hit) {
          const reach = toPlayer.length();
          const facing = toPlayer.dot(mite.aim.clone().sub(sprite.position).normalize()) / (reach || 1);
          if (reach <= length + 0.6 && (facing > 0.85 || reach < 1.2)) {
            mite.hit = true;
            damage(DAMAGE, 500);
          }
        }
      }
    }
  };
}
import * as THREE from 'three';

const SIGHT = 34;          // shorter range, so you can run past before they notice you
const WANDER = 1.8;
const WALK_SPEED = 2.5;
const SHOT_SPEED = 42;     // slower bottles, easier to dodge
const RELOAD = 1;        // more time between shots
const BLAST_RADIUS = 2.6;  // tighter splash
const BLAST_DAMAGE = 15;   // less punishing per hit

function makePlaceholderTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#6d1e73';
  context.fillRect(0, 0, 256, 256);
  context.fillStyle = '#ffffff';
  context.font = 'bold 32px Arial';
  context.textAlign = 'center';
  context.fillText('enemy2', 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createShooters({ scene, enemies, solids, surfaces, damage }) {
  const shooters = [];
  const shots = [];
  const blasts = [];
  const lastPlayer = new THREE.Vector3();
  const playerVelocity = new THREE.Vector3();

  const placeholder = makePlaceholderTexture();
  placeholder.colorSpace = THREE.SRGBColorSpace;
  let enemyTexture = null;

  const baseMaterial = new THREE.SpriteMaterial({
    map: placeholder,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false
  });

  new THREE.TextureLoader().load(
    './enemy2.png',
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      enemyTexture = texture;
      for (const shooter of shooters) {
        shooter.sprite.material.map = texture;
        shooter.sprite.material.needsUpdate = true;
      }
      baseMaterial.map = texture;
      baseMaterial.needsUpdate = true;
      console.log('[enemy2] enemy2.png loaded');
    },
    undefined,
    () => console.error('[enemy2] Could not load ./enemy2.png')
  );

  const part = (top, bottom, height, y, color) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(top, bottom, height, 12),
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.position.y = y;
    return mesh;
  };

  const bottle = new THREE.Group();
  bottle.add(
    part(0.28, 0.28, 0.75, -0.15, 0x2b1208),
    part(0.29, 0.29, 0.3, -0.12, 0xd31818),
    part(0.1, 0.28, 0.3, 0.375, 0x2b1208),
    part(0.1, 0.1, 0.18, 0.615, 0x2b1208),
    part(0.13, 0.13, 0.1, 0.755, 0xd31818)
  );
  const blastGeometry = new THREE.SphereGeometry(1, 16, 12);

  const insideSolid = (p) => solids.some((solid) =>
    p.x > solid.minX && p.x < solid.maxX &&
    p.z > solid.minZ && p.z < solid.maxZ &&
    p.y > solid.minY && p.y < solid.maxY
  );

  const hitsFloor = (p) => surfaces.some((surface) => {
    if (!surface.contains(p.x, p.z)) return false;
    const top = surface.top(p.x, p.z);
    return p.y <= top && p.y > top - 1.2;
  });

  const probe = new THREE.Vector3();
  function clearPath(a, b) {
    const steps = Math.ceil(a.distanceTo(b) / 0.3);
    for (let i = 1; i < steps; i++) {
      probe.lerpVectors(a, b, i / steps);
      if (insideSolid(probe) || hitsFloor(probe)) return false;
    }
    return true;
  }

  function prepareShooter(shooter) {
    const sprite = shooter.sprite;
    if (!sprite.material) {
      const material = baseMaterial.clone();
      material.map = enemyTexture || placeholder;
      sprite.material = material;
    } else {
      sprite.material.map = enemyTexture || placeholder;
      sprite.material.needsUpdate = true;
    }
  }

  function reset() {
    for (const shot of shots) scene.remove(shot.mesh);
    for (const blast of blasts) {
      scene.remove(blast.mesh);
      blast.mesh.material.dispose();
    }
    shots.length = 0;
    blasts.length = 0;

    for (let i = 0; i < shooters.length; i++) {
      const shooter = shooters[i];
      shooter.reload = 3 + (i % 3) * 0.4;
      shooter.target = null;
      shooter.wait = Math.random();
      shooter.sprite.visible = true;
      shooter.sprite.position.set(shooter.home.x, shooter.home.y + 1.45, shooter.home.z);
      prepareShooter(shooter);
      scene.add(shooter.sprite);
      if (!enemies.includes(shooter.sprite)) enemies.push(shooter.sprite);
    }
  }

  function set(spots) {
    for (const shooter of shooters) {
      scene.remove(shooter.sprite);
      const index = enemies.indexOf(shooter.sprite);
      if (index !== -1) enemies.splice(index, 1);
    }
    shooters.length = 0;

    for (const home of spots) {
      const material = baseMaterial.clone();
      material.map = enemyTexture || placeholder;
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(2.8, 3.2, 1);
      sprite.position.set(home.x, home.y + 1.45, home.z);
      sprite.userData.shooter = true;
      sprite.renderOrder = 2;

      shooters.push({
        sprite,
        home: new THREE.Vector3(home.x, home.y, home.z),
        target: null,
        wait: Math.random(),
        reload: 0
      });
      console.log('[enemy2] shooter spot', {
        home,
        insideSolidAtSpot: insideSolid(new THREE.Vector3(home.x, home.y, home.z))
      });
    }
    reset();
  }

  function explode(position, player, feetY) {
    const mesh = new THREE.Mesh(blastGeometry, new THREE.MeshBasicMaterial({
      color: 0x7a3b12,
      transparent: true,
      depthWrite: false
    }));
    mesh.position.copy(position);
    scene.add(mesh);
    blasts.push({ mesh, age: 0 });

    const distance = Math.hypot(
      position.x - player.x,
      position.y - (feetY + 1),
      position.z - player.z
    );
    const chest = new THREE.Vector3(player.x, feetY + 1, player.z);
    if (distance < BLAST_RADIUS && clearPath(position, chest)) damage(BLAST_DAMAGE, 700);
  }

  function walk(shooter, dt) {
    const p = shooter.sprite.position;
    if (!shooter.target) {
      shooter.wait -= dt;
      if (shooter.wait > 0) return;
      shooter.target = {
        x: shooter.home.x + (Math.random() - 0.5) * WANDER * 2,
        z: shooter.home.z + (Math.random() - 0.5) * WANDER * 2
      };
    }

    const dx = shooter.target.x - p.x;
    const dz = shooter.target.z - p.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.001) {
      shooter.target = null;
      shooter.wait = 0.5 + Math.random() * 1.5;
      return;
    }

    const step = WALK_SPEED * dt;
    const next = new THREE.Vector3(
      p.x + dx / distance * step,
      p.y,
      p.z + dz / distance * step
    );
    if (distance <= step || insideSolid(next)) {
      shooter.target = null;
      shooter.wait = 0.5 + Math.random() * 1.5;
    } else {
      p.copy(next);
    }
  }

  function update(dt, player, feetY) {
    if (dt <= 0) return;
    playerVelocity.subVectors(player, lastPlayer).divideScalar(dt);
    if (playerVelocity.length() > 80) playerVelocity.set(0, 0, 0);
    lastPlayer.copy(player);

    for (const shooter of shooters) {
      const sprite = shooter.sprite;
      if (!sprite.parent || !sprite.visible || !enemies.includes(sprite)) continue;

      prepareShooter(shooter);
      walk(shooter, dt);
      shooter.reload -= dt;

      const from = sprite.position;
      const distance = from.distanceTo(player);
      if (shooter.reload > 0 || distance > SIGHT) continue;
      if (!clearPath(from, player)) continue;
      shooter.reload = RELOAD;

      // Only lead a little, and add a small spread so running past is forgiving
      const lead = 0.25 * distance / SHOT_SPEED;
      const aim = new THREE.Vector3(
        player.x + playerVelocity.x * lead + (Math.random() - 0.5) * 1.4,
        feetY + 0.8 + (Math.random() - 0.5) * 0.5,
        player.z + playerVelocity.z * lead + (Math.random() - 0.5) * 1.4
      );
      const mesh = bottle.clone();
      mesh.position.copy(from);
      scene.add(mesh);
      shots.push({
        mesh,
        velocity: aim.sub(from).normalize().multiplyScalar(SHOT_SPEED),
        age: 0
      });
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      const p = shot.mesh.position;
      const before = p.clone();
      p.addScaledVector(shot.velocity, dt);
      shot.mesh.rotation.x += 12 * dt;
      shot.age += dt;
      const nearYou = Math.hypot(
        p.x - player.x,
        p.y - (feetY + 1),
        p.z - player.z
      ) < 1.3;

      if (nearYou || shot.age > 3 || insideSolid(p) || hitsFloor(p)) {
        explode(nearYou || shot.age > 3 ? p : before, player, feetY);
        scene.remove(shot.mesh);
        shots.splice(i, 1);
      }
    }

    for (let i = blasts.length - 1; i >= 0; i--) {
      const blast = blasts[i];
      blast.age += dt;
      const t = blast.age / 0.35;
      blast.mesh.scale.setScalar(Math.max(0.1, t * BLAST_RADIUS));
      blast.mesh.material.opacity = Math.max(0, 0.8 * (1 - t));
      if (t >= 1) {
        scene.remove(blast.mesh);
        blast.mesh.material.dispose();
        blasts.splice(i, 1);
      }
    }
  }

  return { set, reset, update };
}
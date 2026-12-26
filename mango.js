
import * as THREE from 'three';

const REACH = 20;
const AIM = Math.cos(THREE.MathUtils.degToRad(20));
const END_TIME = 3;
const SQUISH_TIME = 0.35;

export function createMango({ scene, camera, controls, position, onWin, onRestart }) {
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  const points = geometry.attributes.position;
  const colors = [];
  const red = new THREE.Color(0xe8381b);
  const orange = new THREE.Color(0xff9a00);
  const yellow = new THREE.Color(0xffd21f);
  const color = new THREE.Color();

  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const y = points.getY(i);
    const blend = THREE.MathUtils.clamp((x + y) * 0.55 + 0.5, 0, 1);

    if (blend < 0.5) color.lerpColors(yellow, orange, blend * 2);
    else color.lerpColors(orange, red, (blend - 0.5) * 2);

    colors.push(color.r, color.g, color.b);
    points.setXYZ(i, x * 0.9 + y * y * 0.18, y * 1.18, points.getZ(i) * 0.78);
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const mango = new THREE.Group();

  const fruit = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })
  );

  const outline = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, fog: false })
  );

  outline.scale.setScalar(1.18);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.1, 0.4, 8),
    new THREE.MeshBasicMaterial({ color: 0x5b3a12, fog: false })
  );

  stem.position.set(0.18, 1.3, 0);

  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 16, 10),
    new THREE.MeshBasicMaterial({ color: 0x2fa84f, fog: false })
  );

  leaf.scale.set(1.3, 0.12, 0.6);
  leaf.position.set(0.6, 1.38, 0);
  leaf.rotation.z = 0.35;

  mango.add(outline, fruit, stem, leaf);
  mango.position.copy(position);
  scene.add(mango);

  const particles = [];
  const juiceGeometry = new THREE.SphereGeometry(0.16, 8, 6);

  const juiceColors = [0xffd21f, 0xff9a00, 0xff6a00, 0xfff0a0].map(
    (c) => new THREE.MeshBasicMaterial({ color: c, fog: false })
  );

  const juiceOutline = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    fog: false
  });

  let state = 'waiting';
  let timer = 0;
  let clock = 0;

  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const toMango = new THREE.Vector3();

  document.addEventListener('mousedown', (e) => {
    if (state !== 'waiting' || !controls.isLocked || e.button !== 0) return;
    if (document.body.classList.contains('frozen')) return;

    camera.getWorldPosition(eye);
    camera.getWorldDirection(look);
    toMango.subVectors(mango.position, eye);

    const distance = toMango.length();

    if (distance > REACH || toMango.divideScalar(distance).dot(look) < AIM) return;

    state = 'squish';
    timer = 0;
    document.dispatchEvent(new CustomEvent('mango-click'));
    onWin();
  });

  function burst() {
    mango.visible = false;

    for (let i = 0; i < 24; i++) {
      const drop = new THREE.Mesh(juiceGeometry, juiceColors[i % juiceColors.length]);
      drop.position.copy(mango.position);

      const edge = new THREE.Mesh(juiceGeometry, juiceOutline);
      edge.scale.setScalar(1.5);
      drop.add(edge);

      const speed = new THREE.Vector3()
        .randomDirection()
        .multiplyScalar(2 + Math.random() * 4);

      speed.y += 3;
      drop.scale.setScalar(0.4 + Math.random() * 0.8);

      scene.add(drop);
      particles.push({ drop, speed, size: drop.scale.x, age: 0 });
    }
  }

  function reset() {
    for (const p of particles) scene.remove(p.drop);

    particles.length = 0;
    mango.visible = true;
    mango.scale.setScalar(1);
    state = 'waiting';
  }

  return {
    update(dt) {
      clock += dt;
      timer += dt;

      if (state === 'waiting') {
  mango.position.y = position.y + Math.sin(clock * 2) * 0.35;
}

      if (state === 'waiting') {
        mango.rotation.y += dt * 1.2;
      }

      if (state === 'squish') {
        const t = Math.min(timer / SQUISH_TIME, 1);
        const ease = t * t * (3 - 2 * t);

        const squish = 0.55 * ease;

        mango.scale.set(
          1 + squish * 0.8,
          1 - squish,
          1 + squish * 0.8
        );

        mango.position.y = position.y - squish * 0.45;

        if (t >= 1) {
          state = 'burst';
          timer = 0;
          burst();
        }
      }

      for (const p of particles) {
        p.age += dt;
        p.speed.y -= 18 * dt;
        p.drop.position.addScaledVector(p.speed, dt);
        p.drop.scale.setScalar(p.size * Math.max(1 - p.age / 2.5, 0));
      }

      if (state === 'burst' && timer >= END_TIME) {
        reset();
        onRestart();
      }
    }
  };
}
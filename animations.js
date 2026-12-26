// Extra animations. All cheap: they only move, resize or rotate things that already exist.
export function createAnimations({ scene, camera, renderer, enemies, picture }) {
  const canvas = renderer.domElement;
  const crosshair = document.getElementById('crosshair');

  // Things in the world that gently move
  const center = scene.children.find((o) => o.geometry?.type === 'CylinderGeometry' && o.geometry.parameters.radialSegments === 8);
  const signs = scene.children.filter((o) => o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters.width === 8);
  const resting = new Map([...signs, center, picture].filter(Boolean).map((o) => [o, o.position.y]));

  // Screen shake when the cleaner splashes
  document.addEventListener('cleaner-hit', () => {
    const frames = [];
    for (let i = 0; i < 9; i++) {
      const power = 14 * (1 - i / 9);
      const x = (Math.random() - 0.5) * power * 2;
      const y = (Math.random() - 0.5) * power * 2;
      frames.push({ transform: `translate(${x}px, ${y}px) scale(1.04)` });
    }
    frames.push({ transform: 'none' });
    canvas.animate(frames, 400);
  });

  // A punch forward and a spinning crosshair when you throw
  document.addEventListener('cleaner-throw', () => {
    canvas.animate([{ transform: 'none' }, { transform: 'scale(1.05) rotate(-0.8deg)' }, { transform: 'none' }],
      { duration: 220, easing: 'ease-out' });
    crosshair.animate([{ transform: 'scale(1)' }, { transform: 'scale(3)', opacity: 0.3 }, { transform: 'scale(1)' }], 300);
  });

  // Shift boxes bounce when pressed
  document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const box = { ShiftLeft: 'lshiftIndicator', ShiftRight: 'rshiftIndicator' }[e.code];
    if (box) {
      document.getElementById(box).animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], 180);
    }
  });

  // Overshoots a little, then settles at 1
  const pop = (t) => (t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);

  const born = new WeakMap(); // when each enemy or bottle first showed up
  let grabbedAt = -1;
  let time = 0;

  return {
    update(dt) {
      time += dt;

      for (const enemy of enemies) {
        if (enemy.userData.shooter) continue;
        if (!born.has(enemy)) born.set(enemy, time);
        const size = Math.max(pop((time - born.get(enemy)) / 0.4), 0.01); // pop into existence
        const step = Math.abs(Math.sin(time * 10 + enemy.userData.phase));
        const squash = 1 + (step - 0.5) * 0.14;
        enemy.scale.set(1.8 * size / squash, 2.2 * size * squash, 1);
        enemy.center.y = 0.5 - step * 0.12; // hop while running (looks only)
      }

      // Bottle on the platform pops in and pulses
      const pickup = scene.children.find((o) => o.isSprite && o.userData.pad);
      if (pickup) {
        if (!born.has(pickup)) born.set(pickup, time);
        const size = 3.2 * Math.max(pop((time - born.get(pickup)) / 0.5), 0.01) * (1 + Math.sin(time * 5) * 0.07);
        pickup.scale.set(size, size, 1);
      }

      // Bottle in your hand pops up when you grab it
      const held = camera.children.find((o) => o.isSprite);
      if (held?.visible) {
        if (grabbedAt < 0) grabbedAt = time;
        const t = (time - grabbedAt) / 0.3;
        held.scale.setScalar(0.75 * Math.max(pop(t), 0.01));
        held.position.y -= Math.max(1 - t, 0) * 0.5;
      } else {
        grabbedAt = -1;
      }

      // Floating signs, cat picture and spinning centre stone
      let i = 0;
      for (const [object, y] of resting) {
        object.position.y = y + Math.sin(time * 1.6 + i++) * (object === center ? 0.08 : 0.15);
      }
      if (center) center.rotation.y += dt * 1.5;
    }
  };
}
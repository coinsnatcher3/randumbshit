import * as THREE from 'three';
import { createMango } from './mango.js';

export function createMap2({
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
  offset = new THREE.Vector3()
}) {
  const baseY = 0.6;

  // Stepped square arena
  const outerHalf = 34;
  const floorRadii = [18, 22, 26, 30, 34];
  const floorHeights = [0, 7, 14, 21, 28];
  const mangoFloor = floorHeights[floorHeights.length - 1];
  const wallHeight = 32;      // tall outer walls
  const wallThickness = 1.4;
  const rampWidth = 7;

  const material = (color, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const wallMat = material(0x8c96a5);
  const floorMat = material(0x6b7280);
  const terraceMat = material(0x56657a);
  const rampMat = material(0x2b8cbe, { side: THREE.DoubleSide });

  new THREE.TextureLoader().load(
    'grass.png',
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(2, 3);
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      rampMat.map = texture;
      rampMat.color.setHex(0xffffff);
      rampMat.needsUpdate = true;
    },
    undefined,
    (error) => console.error('Failed to load grass.png', error)
  );

  new THREE.TextureLoader().load('arena.png', (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    for (const [mat, x, y] of [[wallMat, 8, 3], [floorMat, 8, 8], [terraceMat, 6, 1]]) {
      const copy = texture.clone();
      copy.needsUpdate = true;
      copy.repeat.set(x, y);
      mat.map = copy;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    }
  });

  // Every side is built the same way, just turned.
  const sides = [
    (a, r) => [a, -r],  // front
    (a, r) => [r, a],   // right
    (a, r) => [-a, r],  // back
    (a, r) => [-r, -a]  // left
  ];

  function block(side, a1, a2, r1, r2, y1, y2) {
    const [xa, za] = sides[side](a1, r1);
    const [xb, zb] = sides[side](a2, r2);
    return {
      minX: offset.x + Math.min(xa, xb), maxX: offset.x + Math.max(xa, xb),
      minZ: offset.z + Math.min(za, zb), maxZ: offset.z + Math.max(za, zb),
      minY: offset.y + baseY + y1, maxY: offset.y + baseY + y2
    };
  }

  const inside = (b, x, z) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;

  function addMesh(b, mat) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ),
      mat
    );
    mesh.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  function addBlock(b, mat) {
    addMesh(b, mat);
    solids.push({ ...b, bouncy: false });
    surfaces.push({
      top: () => b.maxY,
      contains: (px, pz) => inside(b, px, pz),
      checkpoint: null
    });
  }

  function addPad(b) {
    pads.push({
      x: (b.minX + b.maxX) / 2,
      z: (b.minZ + b.maxZ) / 2,
      w: b.maxX - b.minX,
      d: b.maxZ - b.minZ,
      top: b.maxY
    });
  }

  // Central square arena floor
  addBlock(block(0, -18, 18, -18, 18, -0.8, 0), floorMat);
  addPad(block(0, -9, 9, -9, 9, -0.8, 0));

  // Slanted ramps connect each stepped floor on every side.
  function addRamp(side, low, high, lowHeight, highHeight) {
    const rampLength = high - low;
    const point = (a, r, y) => {
      const [x, z] = sides[side](a, r);
      return [offset.x + x, offset.y + baseY + y, offset.z + z];
    };
    const half = rampWidth / 2;
    const a = point(-half, low, lowHeight);
    const b = point(half, low, lowHeight);
    const c = point(-half, high, lowHeight);
    const d = point(half, high, lowHeight);
    const e = point(-half, high, highHeight);
    const f = point(half, high, highHeight);

    const positions = [
      a, b, f, a, f, e, // slope
      a, e, c,          // one side
      b, d, f           // other side
    ].flat();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

    const rampPointUv = (point) => {
      const x = point[0] - offset.x;
      const z = point[2] - offset.z;
      const localA = [x, z, -x, -z][side];
      const radial = [-z, x, z, -x][side];
      return [
        THREE.MathUtils.clamp((localA + half) / rampWidth, 0, 1),
        THREE.MathUtils.clamp((radial - low) / rampLength, 0, 1)
      ];
    };
    const rampPositions = [a, b, f, a, f, e, a, e, c, b, d, f];
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(
      rampPositions.map(rampPointUv).flat(),
      2
    ));
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(geometry, rampMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const area = block(side, -half, half, low, high, lowHeight, highHeight);
    surfaces.push({
      ramp: true,
      top: (px, pz) => {
        const x = px - offset.x;
        const z = pz - offset.z;
        const r = [-z, x, z, -x][side];
        const t = THREE.MathUtils.clamp((r - low) / rampLength, 0, 1);
        return offset.y + baseY + THREE.MathUtils.lerp(lowHeight, highHeight, t);
      },
      contains: (px, pz) => inside(area, px, pz)
    });
  }

  // Concentric ring floors. Ramp corridors are left open instead of being
  // covered by overlapping blocks.
  for (let i = 1; i < floorRadii.length; i++) {
    const low = floorRadii[i - 1];
    const high = floorRadii[i];
    const height = floorHeights[i];
    const left = -high;
    const right = high;
    const rampLeft = -rampWidth / 2;
    const rampRight = rampWidth / 2;
    const segments = [
      [left, rampLeft, -high, -low],
      [rampRight, right, -high, -low],
      [left, rampLeft, low, high],
      [rampRight, right, low, high],
      [low, high, left, rampLeft],
      [low, high, rampRight, right],
      [left, -low, left, rampLeft],
      [left, -low, rampRight, right],
      [low, high, low, high],
      [-high, -low, low, high],
      [low, high, -high, -low],
      [-high, -low, -high, -low]
    ];
    for (const [minX, maxX, minZ, maxZ] of segments) {
      addBlock({
        minX: offset.x + minX,
        maxX: offset.x + maxX,
        minZ: offset.z + minZ,
        maxZ: offset.z + maxZ,
        minY: offset.y + baseY + height - 0.8,
        maxY: offset.y + baseY + height
      }, terraceMat);
    }
  }

  for (let side = 0; side < 4; side++) {
    for (let i = 1; i < floorRadii.length; i++) {
      addRamp(side,
        floorRadii[i - 1],
        floorRadii[i],
        floorHeights[i - 1],
        floorHeights[i]);
    }
  }

  // Outer walls. The back one has the way in (ground floor) and the front one
  // has the way out (top floor, just behind the mango).
  const doorX = 10;   // local x of both doorways
  const doorHalf = 4;
  const edge = outerHalf + wallThickness;

  function outerWall(side, a1, a2, y1, y2) {
    const wall = block(side, a1, a2, outerHalf, edge, y1, y2);
    addMesh(wall, wallMat);
    solids.push({ ...wall, bouncy: false });
  }

  for (let side = 0; side < 4; side++) {
    if (side === 1 || side === 3) {
      outerWall(side, -edge, edge, -0.8, wallHeight);
      continue;
    }
    const door = side === 0 ? doorX : -doorX; // the back side is mirrored
    outerWall(side, -edge, door - doorHalf, -0.8, wallHeight);
    outerWall(side, door + doorHalf, edge, -0.8, wallHeight);
    if (side === 2) outerWall(side, door - doorHalf, door + doorHalf, 6, wallHeight);
    else outerWall(side, door - doorHalf, door + doorHalf, -0.8, mangoFloor - 0.8);
  }

  // Mango on the top floor, straight ahead of spawn
  const mangoX = 10;
  const mangoZ = -(floorRadii[floorRadii.length - 2] + floorRadii[floorRadii.length - 1]) / 2;

  const goalRing = new THREE.Mesh(
    new THREE.RingGeometry(3, 4, 48),
    material(0xffd166, { emissive: 0x553300, side: THREE.DoubleSide })
  );
  goalRing.rotation.x = -Math.PI / 2;
  goalRing.position.set(offset.x + mangoX, offset.y + baseY + mangoFloor + 0.03, offset.z + mangoZ);
  scene.add(goalRing);

  const mango = createMango({
    scene,
    camera,
    controls,
    position: new THREE.Vector3(offset.x + mangoX, offset.y + baseY + mangoFloor + 2.3, offset.z + mangoZ),
    onWin,
    onRestart
  });
  onMangoCreated?.(mango);
}
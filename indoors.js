import * as THREE from 'three';

// Walls and ceilings that put maps 1 to 3 inside a building.
// (Map 4 builds its own.) Sizes are corner to corner: x1, x2, y1, y2, z1, z2.
export function createIndoors({ scene, solids }) {
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8c96a5, roughness: 0.9 });
  new THREE.TextureLoader().load('arena.png', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    wallMat.map = tex;
    wallMat.color.setHex(0xffffff);
    wallMat.needsUpdate = true;
  });
  const ceilingMat = new THREE.MeshBasicMaterial({ color: 0x3b404b });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x14161b });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff2cc });

  function box(x1, x2, y1, y2, z1, z2, mat = wallMat, solid = false) {
    const w = x2 - x1, h = y2 - y1, d = z2 - z1;
    const geometry = new THREE.BoxGeometry(w, h, d);
    // repeat the picture every 6 units instead of stretching it
    const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = faces[Math.floor(i / 4)];
      uv.setXY(i, uv.getX(i) * u / 6, uv.getY(i) * v / 6);
    }
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    scene.add(mesh);
    if (solid) solids.push({ minX: x1, maxX: x2, minY: y1, maxY: y2, minZ: z1, maxZ: z2, bouncy: false });
  }

  function ceiling(x1, x2, y, z1, z2) {
    box(x1, x2, y, y + 0.8, z1, z2, ceilingMat);
    const middle = (x1 + x2) / 2;
    for (let z = z1 + 4; z < z2 - 4; z += 18) {
      box(middle - 2, middle + 2, y - 0.15, y, z, z + 3, glowMat);
    }
  }

  // A wall across x with a doorway in it
  function doorWall(x1, x2, y1, y2, z1, z2, doorHalf, doorBottom, doorTop) {
    box(x1, -doorHalf, y1, y2, z1, z2, wallMat, true);
    box(doorHalf, x2, y1, y2, z1, z2, wallMat, true);
    box(-doorHalf, doorHalf, doorTop, y2, z1, z2, wallMat, true);
    if (doorBottom > y1) box(-doorHalf, doorHalf, y1, doorBottom, z1, z2);
  }

  // Closed-in walkway between two maps
  function tunnel(zNear, zFar, floor, half, height) {
    box(-half - 0.8, -half, floor - 1, floor + height, zFar, zNear, wallMat, true);
    box(half, half + 0.8, floor - 1, floor + height, zFar, zNear, wallMat, true);
    box(-half - 0.8, half + 0.8, floor + height, floor + height + 0.6, zFar, zNear, ceilingMat);
  }

  return {
    // The first arena and the tutorial course
    map1({ endY, endZ }) {
      const low = 14, high = 34, side = 19, bottom = -18;

      // arena
      box(-15.8, -15, 9.6, low, -15, 15);          // on top of the button wall
      // so thrown bottles hit the button wall too
      solids.push({ minX: -15.8, maxX: -15, minY: -0.6, maxY: 9.6, minZ: -15, maxZ: 15, bouncy: false });
      box(15, 15.8, -0.6, low, -15, 15, wallMat, true);
      for (const s of [-1, 1]) {
        box(Math.min(7 * s, 15.8 * s), Math.max(7 * s, 15.8 * s), -0.6, low, 15, 15.8, wallMat, true);
      }
      box(-7, 7, 8.4, low, 15, 15.8);              // above the starting room
      ceiling(-15.8, 15.8, low, -15, 15.8);

      // course: a taller hall
      box(-side - 0.8, -side, bottom, high, endZ - 10, -15, wallMat, true);
      box(side, side + 0.8, bottom, high, endZ - 10, -15, wallMat, true);
      box(-side, -15, bottom, high, -15.8, -15, wallMat, true);
      box(15, side, bottom, high, -15.8, -15, wallMat, true);
      box(-15, 15, low, high, -15.8, -15);         // above the way out of the arena
      box(-side, side, bottom - 1, bottom, endZ - 10, -15.8, darkMat);
      ceiling(-side - 0.8, side + 0.8, high, endZ - 10, -15);
      doorWall(-side, side, bottom, high, endZ - 10, endZ - 9, 4, endY - 0.8, endY + 6);
    },

    // Map 2 already has outer walls: add the roof, the pit floor and the way in
    map2({ offset, fromZ }) {
      const edge = 35.4;
      const floor = offset.y + 0.6;
      const x1 = offset.x - edge, x2 = offset.x + edge;
      const z1 = offset.z - edge, z2 = offset.z + edge;
      const top = floor + 36;

      for (const [a, b] of [[x1, x1 + 1.4], [x2 - 1.4, x2]]) {
        box(a, b, floor + 32, top, z1, z2);
        box(a, b, floor - 18, floor - 0.8, z1, z2);
      }
      for (const [a, b] of [[z1, z1 + 1.4], [z2 - 1.4, z2]]) {
        box(x1, x2, floor - 18, floor - 0.8, a, b);
      }
      box(x1, x2, floor + 32, top, z2 - 1.4, z2);
      box(x1, -4, floor + 32, top, z1, z1 + 1.4);  // gap left for the way out
      box(4, x2, floor + 32, top, z1, z1 + 1.4);
      box(-4, 4, floor + 34, top, z1, z1 + 1.4);
      box(x1, x2, floor - 19, floor - 18, z1, z2, darkMat);
      ceiling(x1, x2, top, z1, z2);

      tunnel(fromZ, z2, floor, 4, 6);
    },

    // The street in map 3
    map3({ offset, exitZ, fromZ }) {
      const floor = offset.y + 0.6;
      const side = 17, height = 20;
      const front = offset.z + 5, back = exitZ - 5;

      box(-side - 0.8, -side, floor - 1.2, floor + height, back, front, wallMat, true);
      box(side, side + 0.8, floor - 1.2, floor + height, back, front, wallMat, true);
      doorWall(-side, side, floor - 1.2, floor + height, front - 1, front, 4, floor, floor + 6);
      doorWall(-side, side, floor - 1.2, floor + height, back, back + 1, 3, floor, floor + 6);
      ceiling(-side - 0.8, side + 0.8, floor + height, back, front);

      tunnel(fromZ, front, floor, 4, 6);
    },

    // The walkway into map 4, and the wall around its entrance
    map4Entrance({ startZ, fromZ, floor }) {
      tunnel(fromZ, startZ, floor, 3, 6);
      doorWall(-13, 13, floor - 7, floor + 14, startZ - 1, startZ, 3, floor, floor + 6);
    }
  };
}
import * as THREE from 'three';

export const WATER_LEVEL = 0;
export const ISLAND_MAX_RADIUS = 56;

// Key landmarks (x, z) used for flattening pads and routing warm ochre dirt paths
export const LANDMARKS = {
  spawn: { x: 0, z: 10 },
  lighthouse: { x: -24, z: -21 },
  windmill: { x: 24, z: -17 },
  cottage: { x: -21, z: 9 },
  arch: { x: 31, z: 11 },
  pierStart: { x: -2, z: 30 },
  pierEnd: { x: -2, z: 45 },
  beachGoal: { x: 13, z: 29 },
  beachBall: { x: 7.5, z: 25.5 },
  conch: { x: 36, z: 15.5 },
} as const;

// Path polylines connecting landmarks for subtle terrain flattening and dirt-path coloring
const PATH_SEGMENTS: Array<[number, number, number, number]> = [
  // Central hub (0, 6) to Beach Pier
  [0, 6, -1, 18],
  [-1, 18, -2, 29],
  // Central hub to Cottage
  [0, 6, -11, 8],
  [-11, 8, -17, 10],
  // Central hub up to Lighthouse Bluff
  [0, 6, -8, -4],
  [-8, -4, -15, -13],
  [-15, -13, -21, -18],
  // Central hub up to Windmill Hill
  [0, 6, 11, -3],
  [11, -3, 21, -13],
  // Central hub to Stone Arch Overlook
  [0, 6, 15, 9],
  [15, 9, 28, 11],
  // Beach walk from Pier to Beach Ball area
  [-1, 24, 9, 27],
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const c1 = wx * vx + wz * vz;
  if (c1 <= 0) return Math.hypot(px - ax, pz - az);
  const c2 = vx * vx + vz * vz;
  if (c2 <= c1) return Math.hypot(px - bx, pz - bz);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), pz - (az + b * vz));
}

export function getDistanceToPath(x: number, z: number): number {
  let minD = 999;
  for (let i = 0; i < PATH_SEGMENTS.length; i++) {
    const s = PATH_SEGMENTS[i];
    const d = distToSegment(x, z, s[0], s[1], s[2], s[3]);
    if (d < minD) minD = d;
  }
  return minD;
}

function gaussian(x: number, z: number, cx: number, cz: number, radius: number, height: number): number {
  const dx = x - cx;
  const dz = z - cz;
  return height * Math.exp(-(dx * dx + dz * dz) / (2 * radius * radius));
}

/**
 * Deterministic smooth coastal island heightfield.
 * Guarantees buildings, trees, grass, secrets, and player sit flush with the ground.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Organic island outline warping
  const angle = Math.atan2(z, x);
  const warp =
    Math.sin(angle * 2.0 + 0.5) * 4.5 +
    Math.cos(angle * 3.0 - 0.8) * 3.2 +
    Math.sin(angle * 5.0 + 1.4) * 1.6;

  // Elongate slightly wider east-west, create a gentle harbor cove indentation in the south
  const coveIndent = Math.exp(-Math.pow((x - 1.5) / 14, 2)) * smoothstep(8, 34, z) * 10.5;
  const effRadius = Math.hypot(x * 0.92, z * 1.0) + warp * 0.55 + coveIndent;

  // Base island elevation profile: drops smoothly beneath sea level around radius ~42
  const islandMask = 1.0 - smoothstep(22, 46, effRadius);
  let h = -2.6 + islandMask * 4.9;

  // Gentle rolling meadow hills
  const hills =
    Math.sin(x * 0.075 + 0.4) * Math.cos(z * 0.08 - 0.3) * 1.15 +
    Math.sin((x + z) * 0.055) * 0.75 +
    Math.cos(x * 0.14 - z * 0.11) * 0.32;
  h += hills * smoothstep(0.15, 0.75, islandMask);

  // Sculpted landmark hills
  // 1. Lighthouse bluff (NW)
  h += gaussian(x, z, LANDMARKS.lighthouse.x, LANDMARKS.lighthouse.z, 10.5, 5.2);
  // 2. Windmill hilltop (NE)
  h += gaussian(x, z, LANDMARKS.windmill.x, LANDMARKS.windmill.z, 11.5, 4.4);
  // 3. Eastern cliff overlook near stone arch
  h += gaussian(x, z, LANDMARKS.arch.x, LANDMARKS.arch.z, 7.5, 2.2);
  // 4. Gently slope down to golden sandy harbor cove on south side
  const beachFlatten = gaussian(x, z, 4, 28, 13, 1.0);
  h = THREE.MathUtils.lerp(h, Math.max(-0.8, 1.25 - (z - 22) * 0.13), beachFlatten * 0.78);

  // Flatten building pads so structures sit perfectly level
  const lighthousePad = 1.0 - smoothstep(3.8, 7.2, Math.hypot(x - LANDMARKS.lighthouse.x, z - LANDMARKS.lighthouse.z));
  h = THREE.MathUtils.lerp(h, 7.1, lighthousePad * 0.92);

  const windmillPad = 1.0 - smoothstep(4.2, 7.8, Math.hypot(x - LANDMARKS.windmill.x, z - LANDMARKS.windmill.z));
  h = THREE.MathUtils.lerp(h, 6.2, windmillPad * 0.92);

  const cottagePad = 1.0 - smoothstep(4.5, 8.0, Math.hypot(x - LANDMARKS.cottage.x, z - LANDMARKS.cottage.z));
  h = THREE.MathUtils.lerp(h, 2.75, cottagePad * 0.92);

  const archPad = 1.0 - smoothstep(2.6, 5.5, Math.hypot(x - LANDMARKS.arch.x, z - LANDMARKS.arch.z));
  h = THREE.MathUtils.lerp(h, 3.6, archPad * 0.85);

  // Small tidepool shelf on the eastern shore for the Conch secret
  const conchShelf = 1.0 - smoothstep(2.0, 4.5, Math.hypot(x - LANDMARKS.conch.x, z - LANDMARKS.conch.z));
  h = THREE.MathUtils.lerp(h, 0.35, conchShelf * 0.9);

  // Gentle seabed floor limit
  return Math.max(-3.2, h);
}

/**
 * Pier deck surface check so the player can walk smoothly out onto the wooden harbor pier!
 */
export function getWalkableHeight(x: number, z: number): { y: number; surface: 'water' | 'sand' | 'path' | 'grass' | 'wood' | 'rock' } {
  const terrainY = getTerrainHeight(x, z);

  // Check if standing on the wooden pier (-4.05 <= x <= 0.05, 28.5 <= z <= 45.6)
  if (x >= -3.95 && x <= -0.05 && z >= 28.0 && z <= 45.8) {
    const pierDeckY = 1.18;
    // Ramp smoothly from beach sand at z=28..30.2 up to pierDeckY
    if (z < 30.2) {
      const t = smoothstep(28.0, 30.2, z);
      const rampY = THREE.MathUtils.lerp(terrainY, pierDeckY, t);
      if (rampY >= terrainY - 0.15) {
        return { y: Math.max(terrainY, rampY), surface: 'wood' };
      }
    } else if (pierDeckY >= terrainY - 0.1) {
      return { y: pierDeckY, surface: 'wood' };
    }
  }

  if (terrainY < WATER_LEVEL - 0.05) {
    return { y: terrainY, surface: 'water' };
  }

  const slope = getTerrainSlope(x, z);
  const pathD = getDistanceToPath(x, z);

  if (terrainY < 1.15) {
    return { y: terrainY, surface: 'sand' };
  }
  if (pathD < 1.65) {
    return { y: terrainY, surface: 'path' };
  }
  if (slope > 0.44) {
    return { y: terrainY, surface: 'rock' };
  }
  return { y: terrainY, surface: 'grass' };
}

export function getTerrainSlope(x: number, z: number): number {
  const eps = 0.4;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  return Math.hypot(dx, dz);
}

export function getTerrainNormal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const eps = 0.4;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

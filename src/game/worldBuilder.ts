import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import {
  getDistanceToPath,
  getTerrainHeight,
  getTerrainSlope,
  LANDMARKS,
  WATER_LEVEL,
} from './terrain';
import { CircleCollider } from './types';

export interface WorldHandles {
  colliders: CircleCollider[];
  skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
  lighthouseBeam: THREE.Group;
  lighthouseBeaconLight: THREE.PointLight;
  harborBellPivot: THREE.Group;
  windmillHub: THREE.Group;
  windmillBrakeLever: THREE.Group;
  rowboat: THREE.Group;
  clotheslineItems: THREE.Mesh[];
  clouds: Array<{ group: THREE.Group; speed: number; baseY: number; phase: number }>;
  seagulls: Array<{
    group: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    centerX: number;
    centerZ: number;
    radiusX: number;
    radiusZ: number;
    altitude: number;
    speed: number;
    phase: number;
  }>;
  butterflies: Array<{
    group: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    home: THREE.Vector3;
    phase: number;
  }>;
  chimneyOrigin: THREE.Vector3;
  fireflies: THREE.Points;
  fireflyMaterial: THREE.PointsMaterial;
  pierLanternLight: THREE.PointLight;
  disposables: Array<{ dispose: () => void }>;
}

// Deterministic pseudo-random generator for reproducible scenic placement
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildCoastalWorld(scene: THREE.Scene, mats: MaterialLibrary): WorldHandles {
  const colliders: CircleCollider[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const rand = mulberry32(20260815);

  // =========================================================================
  // 1. GRADIENT SKY DOME WITH SUN DISC
  // =========================================================================
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x5da4de) },
    uHorizonColor: { value: new THREE.Color(0xf6dfc2) },
    uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d2) },
  };

  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));

          // Warm atmospheric glow near the sun
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 10.0) * 0.34;
          col += uSunColor * smoothstep(0.9965, 0.9992, sunDot) * 1.15;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const skyMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(240, 32, 20)), skyMat);
  scene.add(skyMesh);

  // =========================================================================
  // 2. SUNLIT VERTEX-COLORED ISLAND TERRAIN
  // =========================================================================
  const terrainSize = 128;
  const terrainSegs = 148;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const cSeabed = new THREE.Color(0xc9b48a);
  const cWetSand = new THREE.Color(0xdfca9d);
  const cDrySand = new THREE.Color(0xefe0ba);
  const cPath = new THREE.Color(0xdec59b);
  const cGrassLow = new THREE.Color(0x88b85a);
  const cGrassHigh = new THREE.Color(0xa6c767);
  const cCliff = new THREE.Color(0xbdb4a2);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const slope = getTerrainSlope(x, z);
    const pathD = getDistanceToPath(x, z);
    const micro = Math.sin(x * 0.28) * Math.cos(z * 0.25) * 0.5 + 0.5;

    if (y < -0.35) {
      tmpColor.copy(cSeabed);
    } else if (y < 0.25) {
      const t = (y + 0.35) / 0.6;
      tmpColor.copy(cSeabed).lerp(cWetSand, t);
    } else if (y < 1.15) {
      const t = (y - 0.25) / 0.9;
      tmpColor.copy(cWetSand).lerp(cDrySand, t);
    } else {
      const grassBlend = THREE.MathUtils.clamp((y - 1.15) / 5.5, 0, 1);
      tmpColor.copy(cGrassLow).lerp(cGrassHigh, grassBlend * 0.75 + micro * 0.25);

      // Blend shoreline sand smoothly up into grass
      if (y < 1.85) {
        const sT = (y - 1.15) / 0.7;
        tmpColor.lerp(cDrySand, 1 - sT);
      }

      // Warm ochre sandy walking paths
      if (pathD < 2.2) {
        const pT = 1 - THREE.MathUtils.smoothstep(pathD, 0.9, 2.2);
        tmpColor.lerp(cPath, pT * 0.85);
      }

      // Sun-bleached limestone on steep bluff faces
      if (slope > 0.34) {
        const rT = THREE.MathUtils.smoothstep(slope, 0.34, 0.62);
        tmpColor.lerp(cCliff, rT);
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // =========================================================================
  // 3. STYLIZED ANIMATED MEDITERRANEAN OCEAN & DISTANT ARCHIPELAGO ISLETS
  // =========================================================================
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(380, 380, 92, 92));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMesh = new THREE.Mesh(oceanGeo, mats.ocean);
  oceanMesh.position.y = WATER_LEVEL;
  oceanMesh.receiveShadow = true;
  scene.add(oceanMesh);

  // Distant atmospheric islands around the horizon (natural open-sea perimeter)
  const distantIslands = [
    { x: -118, z: -92, rx: 24, ry: 14, rz: 19 },
    { x: 112, z: -105, rx: 32, ry: 18, rz: 22 },
    { x: 130, z: 62, rx: 22, ry: 11, rz: 16 },
    { x: -125, z: 78, rx: 26, ry: 12, rz: 20 },
    { x: 18, z: 138, rx: 35, ry: 13, rz: 18 },
  ];
  const distantMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8ea99a,
      roughness: 0.95,
      metalness: 0.0,
    })
  );
  distantIslands.forEach((isl) => {
    const g = new THREE.Group();
    const mainMound = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1, 1, 9)), distantMat);
    mainMound.scale.set(isl.rx, isl.ry, isl.rz);
    mainMound.position.y = isl.ry * 0.42 - 1.2;
    const subMound = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1, 1, 8)), distantMat);
    subMound.scale.set(isl.rx * 0.65, isl.ry * 0.65, isl.rz * 0.72);
    subMound.position.set(isl.rx * 0.45, isl.ry * 0.24 - 1.2, isl.rz * 0.2);
    g.add(mainMound, subMound);
    g.position.set(isl.x, 0, isl.z);
    scene.add(g);
  });

  // =========================================================================
  // 4. DRIFTING MULTI-PUFF CUMULUS CLOUDS
  // =========================================================================
  const cloudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffcf5,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 1));
  const clouds: WorldHandles['clouds'] = [];

  for (let i = 0; i < 14; i++) {
    const cg = new THREE.Group();
    const puffCount = 4 + (i % 3);
    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      const sx = 3.2 + rand() * 3.8;
      const sy = 1.6 + rand() * 1.6;
      const sz = 2.6 + rand() * 3.0;
      puff.scale.set(sx, sy, sz);
      puff.position.set((p - puffCount / 2) * 3.1, (rand() - 0.3) * 1.1, (rand() - 0.5) * 2.2);
      cg.add(puff);
    }
    const angle = (i / 14) * Math.PI * 2 + rand() * 0.3;
    const dist = 62 + rand() * 88;
    const baseY = 30 + rand() * 16;
    cg.position.set(Math.cos(angle) * dist, baseY, Math.sin(angle) * dist);
    cg.rotation.y = rand() * Math.PI;
    scene.add(cg);
    clouds.push({ group: cg, speed: 0.65 + rand() * 0.55, baseY, phase: rand() * 10 });
  }

  // =========================================================================
  // 5. COMPOSITE LANDMARK A — COASTAL LIGHTHOUSE & HARBOR BELL (NW BLUFF)
  // =========================================================================
  const lhX = LANDMARKS.lighthouse.x;
  const lhZ = LANDMARKS.lighthouse.z;
  const lhY = getTerrainHeight(lhX, lhZ);
  const lighthouse = new THREE.Group();
  lighthouse.position.set(lhX, lhY, lhZ);

  // Stone plinth foundation
  const lhBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.3, 3.85, 1.8, 12)), mats.stoneWarm);
  lhBase.position.y = 0.7;
  lhBase.castShadow = true;
  lhBase.receiveShadow = true;
  lighthouse.add(lhBase);

  // Tapered white stucco tower
  const lhTower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.75, 2.75, 11.2, 16)), mats.stuccoWhite);
  lhTower.position.y = 7.0;
  lhTower.castShadow = true;
  lhTower.receiveShadow = true;
  lighthouse.add(lhTower);

  // Signature coastal red stripes
  const stripeLow = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.38, 2.57, 2.0, 16)), mats.lighthouseRed);
  stripeLow.position.y = 4.6;
  stripeLow.castShadow = true;
  lighthouse.add(stripeLow);

  const stripeHigh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.96, 2.15, 2.0, 16)), mats.lighthouseRed);
  stripeHigh.position.y = 9.2;
  stripeHigh.castShadow = true;
  lighthouse.add(stripeHigh);

  // Gallery cornice & balcony deck
  const balcony = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.55, 2.05, 0.55, 16)), mats.stoneWarm);
  balcony.position.y = 12.7;
  balcony.castShadow = true;
  lighthouse.add(balcony);

  // Balcony dark iron railing ring + posts
  const railRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.42, 0.06, 8, 24)), mats.ironDark);
  railRing.rotation.x = Math.PI / 2;
  railRing.position.y = 13.75;
  lighthouse.add(railRing);

  const postGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.85, 6));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const post = new THREE.Mesh(postGeo, mats.ironDark);
    post.position.set(Math.cos(a) * 2.42, 13.35, Math.sin(a) * 2.42);
    lighthouse.add(post);
  }

  // Lantern chamber & glowing brass beacon
  const lanternGlass = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.55, 1.55, 1.9, 12)),
    mats.lanternGlow
  );
  lanternGlass.position.y = 13.9;
  lighthouse.add(lanternGlass);

  // Rotating Volumetric Light Beam Cone
  const lighthouseBeam = new THREE.Group();
  lighthouseBeam.position.y = 13.95;
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const beamConeGeo = trackGeo(new THREE.ConeGeometry(4.2, 24, 16, 1, true));
  beamConeGeo.translate(0, -12, 0);
  beamConeGeo.rotateZ(-Math.PI / 2);

  const beam1 = new THREE.Mesh(beamConeGeo, beamMat);
  const beam2 = new THREE.Mesh(beamConeGeo, beamMat);
  beam2.rotation.y = Math.PI;
  lighthouseBeam.add(beam1, beam2);
  lighthouse.add(lighthouseBeam);

  const lighthouseBeaconLight = new THREE.PointLight(0xffcf70, 2.2, 34, 1.6);
  lighthouseBeaconLight.position.set(0, 14.0, 0);
  lighthouse.add(lighthouseBeaconLight);

  // Copper Patina Cupola Dome + Brass Spire
  const dome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(1.68, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    mats.copperPatina
  );
  dome.position.y = 14.8;
  dome.castShadow = true;
  lighthouse.add(dome);

  const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.14, 1.35, 8)), mats.brassPolished);
  spire.position.y = 16.75;
  lighthouse.add(spire);

  // Arched Entrance Frame facing the central path
  const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 2.35, 0.65)), mats.stoneWarm);
  doorFrame.position.set(2.15, 2.2, 1.85);
  doorFrame.rotation.y = Math.PI * 0.28;
  doorFrame.castShadow = true;
  lighthouse.add(doorFrame);

  const doorPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 1.95, 0.72)), mats.shutterBlue);
  doorPanel.position.set(2.15, 2.05, 1.85);
  doorPanel.rotation.y = Math.PI * 0.28;
  lighthouse.add(doorPanel);

  // Bronze Harbor Bell Stand (Interactive Secret #2!)
  const bellStand = new THREE.Group();
  bellStand.position.set(4.1, 0, 3.6);
  bellStand.rotation.y = Math.PI * 0.22;

  const bellPostL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 2.25, 0.18)), mats.woodDark);
  bellPostL.position.set(-0.62, 1.12, 0);
  bellPostL.castShadow = true;
  const bellPostR = bellPostL.clone();
  bellPostR.position.x = 0.62;
  const bellBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 0.18, 0.24)), mats.woodDark);
  bellBeam.position.set(0, 2.22, 0);
  bellBeam.castShadow = true;
  bellStand.add(bellPostL, bellPostR, bellBeam);

  const harborBellPivot = new THREE.Group();
  harborBellPivot.position.set(0, 2.1, 0);
  const bellProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.16, -0.04),
    new THREE.Vector2(0.22, -0.25),
    new THREE.Vector2(0.36, -0.52),
    new THREE.Vector2(0.41, -0.6),
    new THREE.Vector2(0.32, -0.6),
  ];
  const bellMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(bellProfile, 18)), mats.brassPolished);
  bellMesh.castShadow = true;
  const clapper = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 8, 8)), mats.ironDark);
  clapper.position.y = -0.62;
  harborBellPivot.add(bellMesh, clapper);
  bellStand.add(harborBellPivot);
  lighthouse.add(bellStand);

  scene.add(lighthouse);
  colliders.push({ x: lhX, z: lhZ, radius: 3.7, label: 'lighthouse' });

  // =========================================================================
  // 6. COMPOSITE LANDMARK B — MEDITERRANEAN STONE WINDMILL (NE HILL)
  // =========================================================================
  const wmX = LANDMARKS.windmill.x;
  const wmZ = LANDMARKS.windmill.z;
  const wmY = getTerrainHeight(wmX, wmZ);
  const windmill = new THREE.Group();
  windmill.position.set(wmX, wmY, wmZ);
  windmill.rotation.y = -0.55; // Face sails toward the central meadow & cove

  const wmBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.2, 3.65, 1.4, 14)), mats.stoneWarm);
  wmBase.position.y = 0.5;
  wmBase.castShadow = true;
  wmBase.receiveShadow = true;
  windmill.add(wmBase);

  const wmBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.25, 3.15, 7.6, 14)), mats.stuccoCream);
  wmBody.position.y = 4.9;
  wmBody.castShadow = true;
  wmBody.receiveShadow = true;
  windmill.add(wmBody);

  // Conical terracotta roof
  const wmRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.85, 3.1, 14)), mats.terracotta);
  wmRoof.position.y = 10.15;
  wmRoof.castShadow = true;
  windmill.add(wmRoof);

  const wmRoofRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.45, 2.45, 0.32, 14)), mats.woodDark);
  wmRoofRing.position.y = 8.6;
  windmill.add(wmRoofRing);

  // Wooden door + window
  const wmDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 2.2, 0.45)), mats.woodDark);
  wmDoor.position.set(0, 1.9, 3.05);
  wmDoor.castShadow = true;
  windmill.add(wmDoor);

  const wmWindow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 1.0, 0.35)), mats.shutterBlue);
  wmWindow.position.set(1.9, 5.2, 1.9);
  wmWindow.rotation.y = Math.PI / 4;
  windmill.add(wmWindow);

  // Rotating 4-Sail Hub
  const windmillHub = new THREE.Group();
  windmillHub.position.set(0, 7.5, 2.55);

  const hubCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.52, 0.85, 12)), mats.woodDark);
  hubCap.rotation.x = Math.PI / 2;
  hubCap.castShadow = true;
  windmillHub.add(hubCap);

  const sparGeo = trackGeo(new THREE.BoxGeometry(0.18, 5.6, 0.14));
  const sailGeo = trackGeo(new THREE.PlaneGeometry(1.35, 4.35));
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Group();
    blade.rotation.z = (i * Math.PI) / 2;

    const spar = new THREE.Mesh(sparGeo, mats.woodDark);
    spar.position.y = 2.8;
    spar.castShadow = true;
    blade.add(spar);

    const canvas = new THREE.Mesh(sailGeo, mats.sailCanvas);
    canvas.position.set(0.74, 3.25, 0.04);
    canvas.rotation.y = 0.14;
    canvas.castShadow = true;
    blade.add(canvas);

    windmillHub.add(blade);
  }
  windmill.add(windmillHub);

  // Wooden Brake Lever Stand (Interactive Secret #3!)
  const leverPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 1.35, 0.32)), mats.stoneWarm);
  leverPost.position.set(-2.35, 0.65, 3.25);
  leverPost.castShadow = true;
  windmill.add(leverPost);

  const windmillBrakeLever = new THREE.Group();
  windmillBrakeLever.position.set(-2.35, 1.25, 3.25);
  const leverStick = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 1.05, 8)), mats.woodDark);
  leverStick.position.y = 0.45;
  leverStick.rotation.x = 0.45;
  const leverKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 10, 10)), mats.lighthouseRed);
  leverKnob.position.set(0, 0.9, 0.42);
  windmillBrakeLever.add(leverStick, leverKnob);
  windmill.add(windmillBrakeLever);

  scene.add(windmill);
  colliders.push({ x: wmX, z: wmZ, radius: 3.5, label: 'windmill' });

  // =========================================================================
  // 7. COMPOSITE LANDMARK C — WHITEWASHED COASTAL COTTAGE & CLOTHESLINE (WEST)
  // =========================================================================
  const cotX = LANDMARKS.cottage.x;
  const cotZ = LANDMARKS.cottage.z;
  const cotY = getTerrainHeight(cotX, cotZ);
  const cottage = new THREE.Group();
  cottage.position.set(cotX, cotY, cotZ);
  cottage.rotation.y = 0.38;

  const cotBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 3.6, 5.2)), mats.stuccoWhite);
  cotBody.position.y = 1.8;
  cotBody.castShadow = true;
  cotBody.receiveShadow = true;
  cottage.add(cotBody);

  // Gabled terracotta roof (ExtrudeGeometry prism)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-3.95, 0);
  roofShape.lineTo(0, 2.25);
  roofShape.lineTo(3.95, 0);
  roofShape.closePath();
  const roofGeo = trackGeo(
    new THREE.ExtrudeGeometry(roofShape, {
      depth: 5.9,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.1,
      bevelSegments: 2,
    })
  );
  roofGeo.translate(0, 0, -2.95);
  const cotRoof = new THREE.Mesh(roofGeo, mats.terracotta);
  cotRoof.position.y = 3.55;
  cotRoof.castShadow = true;
  cotRoof.receiveShadow = true;
  cottage.add(cotRoof);

  // Chimney
  const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.82, 2.2, 0.82)), mats.stuccoCream);
  chimney.position.set(1.8, 5.3, -1.1);
  chimney.castShadow = true;
  cottage.add(chimney);

  const chimneyCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 0.2, 1.05)), mats.terracotta);
  chimneyCap.position.set(1.8, 6.45, -1.1);
  cottage.add(chimneyCap);

  // Front blue door & shuttered windows
  const cotDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 2.25, 0.2)), mats.shutterBlue);
  cotDoor.position.set(0, 1.12, 2.62);
  cottage.add(cotDoor);

  const winFrameGeo = trackGeo(new THREE.BoxGeometry(1.3, 1.15, 0.22));
  const winGlassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffc66e, emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.15 })
  );
  [-2.05, 2.05].forEach((wx) => {
    const win = new THREE.Mesh(winFrameGeo, mats.shutterBlue);
    win.position.set(wx, 2.05, 2.6);
    const pane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.86, 0.26)), winGlassMat);
    pane.position.set(wx, 2.05, 2.6);
    cottage.add(win, pane);
  });

  // Wooden Porch Pergola Beams
  for (let p = -2.8; p <= 2.8; p += 2.8) {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 2.8, 8)), mats.woodDark);
    col.position.set(p, 1.4, 4.15);
    col.castShadow = true;
    cottage.add(col);
  }
  const pergolaTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.3, 0.16, 1.85)), mats.woodPier);
  pergolaTop.position.set(0, 2.85, 3.45);
  pergolaTop.castShadow = true;
  cottage.add(pergolaTop);

  // Fluttering Summer Clothesline next to the cottage
  const clotheslineItems: THREE.Mesh[] = [];
  const linePole1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.08, 2.5, 6)), mats.woodDark);
  linePole1.position.set(4.8, 1.25, 1.2);
  const linePole2 = linePole1.clone();
  linePole2.position.set(8.6, 1.25, -0.4);
  cottage.add(linePole1, linePole2);

  const laundryColors = [0xf7f2e8, 0xe87b65, 0x6ca2c9, 0xf2cb5c];
  laundryColors.forEach((hex, idx) => {
    const t = (idx + 0.8) / 4.6;
    const cloth = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.68, 0.82)),
      trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, side: THREE.DoubleSide }))
    );
    cloth.position.set(
      THREE.MathUtils.lerp(4.8, 8.6, t),
      1.95 - Math.sin(t * Math.PI) * 0.18,
      THREE.MathUtils.lerp(1.2, -0.4, t)
    );
    cloth.rotation.y = 0.4;
    cloth.castShadow = true;
    cottage.add(cloth);
    clotheslineItems.push(cloth);
  });

  scene.add(cottage);
  colliders.push({ x: cotX, z: cotZ, radius: 4.1, label: 'cottage' });

  // World-space chimney origin for cozy smoke puffs
  const chimneyOrigin = new THREE.Vector3(1.8, 6.65, -1.1);
  cottage.updateMatrixWorld(true);
  chimneyOrigin.applyMatrix4(cottage.matrixWorld);

  // =========================================================================
  // 8. COMPOSITE LANDMARK D — HARBOR TIMBER PIER, ROWBOAT & BEACH UMBRELLAS
  // =========================================================================
  const pierGroup = new THREE.Group();
  const pierDeckY = 1.18;
  const pierX = -2.0;

  // Main timber planks from z=29.5 to z=45.6
  const plankGeo = trackGeo(new THREE.BoxGeometry(3.85, 0.14, 0.56));
  for (let z = 29.8; z <= 45.6; z += 0.64) {
    const plank = new THREE.Mesh(plankGeo, mats.woodPier);
    plank.position.set(pierX, pierDeckY - 0.07, z);
    plank.receiveShadow = true;
    plank.castShadow = true;
    pierGroup.add(plank);
  }
  // Gently sloped wooden ramp onto the pier from z=28.0..29.8
  const rampMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.85, 0.16, 2.2)), mats.woodPier);
  const sandStartY = getTerrainHeight(pierX, 28.0);
  rampMesh.position.set(pierX, (sandStartY + pierDeckY) * 0.5 - 0.04, 28.9);
  rampMesh.rotation.x = Math.atan2(sandStartY - pierDeckY, 2.0);
  rampMesh.receiveShadow = true;
  pierGroup.add(rampMesh);

  // Support pilings + bollards
  const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 4.4, 8));
  for (let z = 30.8; z <= 45.2; z += 3.6) {
    [-1.75, 1.75].forEach((dx) => {
      const piling = new THREE.Mesh(pilingGeo, mats.woodDark);
      piling.position.set(pierX + dx, pierDeckY - 1.7, z);
      piling.castShadow = true;
      pierGroup.add(piling);
    });
  }

  // Harbor Lantern Post at the end of the pier
  const lanternPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 3.1, 8)), mats.ironDark);
  lanternPole.position.set(pierX + 1.55, pierDeckY + 1.5, 44.6);
  lanternPole.castShadow = true;
  pierGroup.add(lanternPole);

  const lanternHead = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.44, 8)), mats.lanternGlow);
  lanternHead.position.set(pierX + 1.55, pierDeckY + 3.15, 44.6);
  pierGroup.add(lanternHead);

  const lanternRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.36, 0.26, 8)), mats.copperPatina);
  lanternRoof.position.set(pierX + 1.55, pierDeckY + 3.48, 44.6);
  pierGroup.add(lanternRoof);

  const pierLanternLight = new THREE.PointLight(0xffcf77, 1.6, 18, 1.8);
  pierLanternLight.position.set(pierX + 1.55, pierDeckY + 3.1, 44.6);
  pierGroup.add(pierLanternLight);

  scene.add(pierGroup);

  // Composite Painted Rowboat bobbing beside the pier
  const rowboat = new THREE.Group();
  rowboat.position.set(pierX - 3.6, WATER_LEVEL + 0.08, 40.5);
  rowboat.rotation.y = 0.28;

  const hullOuter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.85, 0.55, 3.2, 10, 1, false, 0, Math.PI)), mats.boatPaint);
  hullOuter.rotation.x = Math.PI / 2;
  hullOuter.rotation.z = Math.PI;
  hullOuter.scale.set(1.0, 1.0, 0.65);
  hullOuter.position.y = 0.28;
  hullOuter.castShadow = true;
  rowboat.add(hullOuter);

  const hullTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 0.1, 3.15)), mats.stuccoWhite);
  hullTrim.position.y = 0.32;
  rowboat.add(hullTrim);

  const seat1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.08, 0.38)), mats.woodPier);
  seat1.position.set(0, 0.26, -0.45);
  const seat2 = seat1.clone();
  seat2.position.z = 0.55;
  rowboat.add(seat1, seat2);

  // Wooden oar resting inside
  const oar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6)), mats.woodDark);
  oar.rotation.x = Math.PI / 2;
  oar.rotation.z = 0.18;
  oar.position.set(0.28, 0.36, 0.1);
  rowboat.add(oar);
  scene.add(rowboat);

  // Two Colorful Beach Umbrellas on the Golden Sand
  const umbrellaSpots = [
    { x: -8.5, z: 26.2, colA: 0xe25c4a, colB: 0xf9f3e6 },
    { x: 19.2, z: 24.5, colA: 0x3b8bb3, colB: 0xf9f3e6 },
  ];
  umbrellaSpots.forEach((u) => {
    const ug = new THREE.Group();
    const y = getTerrainHeight(u.x, u.z);
    ug.position.set(u.x, y, u.z);
    ug.rotation.z = 0.12;

    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 2.5, 8)), mats.woodPier);
    pole.position.y = 1.25;
    pole.castShadow = true;
    ug.add(pole);

    const canopyA = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.65, 0.65, 8)),
      trackMat(new THREE.MeshStandardMaterial({ color: u.colA, roughness: 0.82 }))
    );
    canopyA.position.y = 2.45;
    canopyA.castShadow = true;
    ug.add(canopyA);

    const finial = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 8, 8)), mats.brassPolished);
    finial.position.y = 2.82;
    ug.add(finial);

    // Woven beach towel beside umbrella
    const towel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.35, 0.04, 2.1)),
      trackMat(new THREE.MeshStandardMaterial({ color: u.colB, roughness: 0.95 }))
    );
    towel.position.set(1.2, 0.03, 0.3);
    towel.rotation.y = 0.3;
    towel.receiveShadow = true;
    ug.add(towel);

    scene.add(ug);
  });

  // Driftwood Goalposts on the South-East Beach (for Secret #1!)
  const goalX = LANDMARKS.beachGoal.x;
  const goalZ = LANDMARKS.beachGoal.z;
  const goalY = getTerrainHeight(goalX, goalZ);
  const goalGroup = new THREE.Group();
  goalGroup.position.set(goalX, goalY, goalZ);
  goalGroup.rotation.y = -0.35;

  const gPostGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 2.45, 8));
  const gLeft = new THREE.Mesh(gPostGeo, mats.woodPier);
  gLeft.position.set(-1.95, 1.15, 0);
  gLeft.rotation.z = 0.05;
  gLeft.castShadow = true;

  const gRight = new THREE.Mesh(gPostGeo, mats.woodPier);
  gRight.position.set(1.95, 1.15, 0);
  gRight.rotation.z = -0.05;
  gRight.castShadow = true;

  const gBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 4.3, 8)), mats.woodPier);
  gBar.rotation.z = Math.PI / 2;
  gBar.position.set(0, 2.28, 0);
  gBar.castShadow = true;

  // Cheerful coastal pennant triangles along the crossbar
  const flagColors = [0xe25c4a, 0xf2c14e, 0x3b8bb3, 0xf8f3e6, 0x6ba368];
  flagColors.forEach((hex, idx) => {
    const flag = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.18, 0.38, 3)),
      trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8 }))
    );
    flag.rotation.x = Math.PI;
    flag.position.set(-1.35 + idx * 0.68, 2.02, 0);
    goalGroup.add(flag);
  });

  goalGroup.add(gLeft, gRight, gBar);
  scene.add(goalGroup);

  // =========================================================================
  // 9. COMPOSITE LANDMARK E — ANCIENT COASTAL STONE ARCH (EAST OVERLOOK)
  // =========================================================================
  const archX = LANDMARKS.arch.x;
  const archZ = LANDMARKS.arch.z;
  const archY = getTerrainHeight(archX, archZ);
  const archGroup = new THREE.Group();
  archGroup.position.set(archX, archY, archZ);
  archGroup.rotation.y = 0.45;

  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.95, 3.6, 0.95));
  const pLeft = new THREE.Mesh(pillarGeo, mats.stoneWarm);
  pLeft.position.set(-1.65, 1.7, 0);
  pLeft.castShadow = true;
  const pRight = new THREE.Mesh(pillarGeo, mats.stoneWarm);
  pRight.position.set(1.65, 1.7, 0);
  pRight.castShadow = true;

  const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8, 0.72, 1.15)), mats.stoneMoss);
  lintel.position.set(0, 3.72, 0);
  lintel.castShadow = true;

  const capStone = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.1, 0.38, 0.95)), mats.stoneWarm);
  capStone.position.set(0, 4.25, 0);
  capStone.castShadow = true;

  // Scenic wooden overlook bench beside the arch
  const benchSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.14, 0.65)), mats.woodPier);
  benchSeat.position.set(0, 0.62, 2.5);
  benchSeat.castShadow = true;
  const benchLegL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.58, 0.56)), mats.stoneWarm);
  benchLegL.position.set(-0.78, 0.3, 2.5);
  const benchLegR = benchLegL.clone();
  benchLegR.position.x = 0.78;

  archGroup.add(pLeft, pRight, lintel, capStone, benchSeat, benchLegL, benchLegR);
  scene.add(archGroup);
  colliders.push({ x: archX - 1.4, z: archZ + 0.6, radius: 0.7 });
  colliders.push({ x: archX + 1.4, z: archZ - 0.6, radius: 0.7 });

  // =========================================================================
  // 10. COMPOSITE MEDITERRANEAN TREES (UMBRELLA PINES + CYPRESSES) & BOULDERS
  // =========================================================================
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.32, 3.2, 7));
  const crownGeo = trackGeo(new THREE.IcosahedronGeometry(1.4, 1));
  const cypressGeo = trackGeo(new THREE.ConeGeometry(0.95, 4.2, 8));
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));

  const isClearForProp = (x: number, z: number, minPad: number): boolean => {
    const y = getTerrainHeight(x, z);
    if (y < 1.55 || getTerrainSlope(x, z) > 0.42) return false;
    if (getDistanceToPath(x, z) < 2.8) return false;
    const checks = [
      { ...LANDMARKS.spawn, r: 5.5 },
      { ...LANDMARKS.lighthouse, r: 7.5 },
      { ...LANDMARKS.windmill, r: 7.8 },
      { ...LANDMARKS.cottage, r: 8.8 },
      { ...LANDMARKS.arch, r: 6.0 },
      { ...LANDMARKS.beachGoal, r: 7.5 },
    ];
    for (const c of checks) {
      if (Math.hypot(x - c.x, z - c.z) < c.r + minPad) return false;
    }
    return true;
  };

  // Place 34 composite coastal trees
  let placedTrees = 0;
  let attempts = 0;
  while (placedTrees < 34 && attempts < 550) {
    attempts++;
    const x = (rand() - 0.5) * 76;
    const z = (rand() - 0.5) * 72 - 4;
    if (!isClearForProp(x, z, 0.6)) continue;

    // Keep reasonable spacing between trees
    let tooClose = false;
    for (const col of colliders) {
      if (Math.hypot(x - col.x, z - col.z) < 4.2) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const y = getTerrainHeight(x, z);
    const tree = new THREE.Group();
    tree.position.set(x, y - 0.12, z);
    const scale = 0.82 + rand() * 0.45;
    tree.scale.setScalar(scale);
    tree.rotation.y = rand() * Math.PI * 2;

    const isCypress = rand() < 0.42;
    if (isCypress) {
      // Multi-tier Italian/Mediterranean Cypress (4 parts)
      const trunk = new THREE.Mesh(trunkGeo, mats.trunkBark);
      trunk.scale.set(0.75, 0.55, 0.75);
      trunk.position.y = 0.85;
      trunk.castShadow = true;
      tree.add(trunk);

      const lower = new THREE.Mesh(cypressGeo, mats.foliageCypress);
      lower.position.y = 3.1;
      lower.scale.set(1.05, 1.0, 1.05);
      lower.castShadow = true;
      const mid = new THREE.Mesh(cypressGeo, mats.foliageOlive);
      mid.position.y = 4.6;
      mid.scale.set(0.78, 0.85, 0.78);
      mid.castShadow = true;
      const top = new THREE.Mesh(cypressGeo, mats.foliageCypress);
      top.position.y = 5.9;
      top.scale.set(0.45, 0.65, 0.45);
      tree.add(lower, mid, top);
    } else {
      // Sun-drenched Coastal Umbrella Pine / Olive Tree (5 parts)
      const trunk = new THREE.Mesh(trunkGeo, mats.trunkBark);
      trunk.position.y = 1.55;
      trunk.rotation.z = (rand() - 0.5) * 0.14;
      trunk.castShadow = true;
      tree.add(trunk);

      const branch = new THREE.Mesh(trunkGeo, mats.trunkBark);
      branch.scale.set(0.5, 0.48, 0.5);
      branch.position.set(0.45, 2.5, 0.1);
      branch.rotation.z = -0.58;
      tree.add(branch);

      const puffOffsets = [
        { px: 0, py: 3.45, pz: 0, sx: 1.55, sy: 0.78, sz: 1.45, m: mats.foliageOlive },
        { px: 0.95, py: 3.1, pz: 0.45, sx: 1.05, sy: 0.65, sz: 1.0, m: mats.foliageBright },
        { px: -0.85, py: 3.15, pz: -0.35, sx: 1.12, sy: 0.68, sz: 1.05, m: mats.foliageCypress },
      ];
      for (const po of puffOffsets) {
        const c = new THREE.Mesh(crownGeo, po.m);
        c.position.set(po.px, po.py, po.pz);
        c.scale.set(po.sx, po.sy, po.sz);
        c.castShadow = true;
        c.receiveShadow = true;
        tree.add(c);
      }
    }

    scene.add(tree);
    colliders.push({ x, z, radius: 0.62 * scale });
    placedTrees++;
  }

  // Coastal Rock Clusters along shorelines & bluffs
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.18;
    const radius = 33 + rand() * 8;
    const rx = Math.cos(angle) * radius;
    const rz = Math.sin(angle) * radius;
    // Keep south beach swimming cove open
    if (rz > 22 && Math.abs(rx) < 22) continue;

    const ry = getTerrainHeight(rx, rz);
    const cluster = new THREE.Group();
    cluster.position.set(rx, Math.max(-0.4, ry - 0.25), rz);

    for (let k = 0; k < 3; k++) {
      const rock = new THREE.Mesh(rockGeo, k === 0 ? mats.stoneWarm : mats.stoneMoss);
      const s = (1.15 - k * 0.28) * (0.85 + rand() * 0.65);
      rock.scale.set(s * 1.25, s * 0.85, s);
      rock.position.set((k - 1) * 0.95, s * 0.35, (rand() - 0.5) * 0.9);
      rock.rotation.set(rand() * 2, rand() * 2, rand() * 2);
      rock.castShadow = true;
      rock.receiveShadow = true;
      cluster.add(rock);
    }
    scene.add(cluster);
  }

  // =========================================================================
  // 11. INSTANCED SWAYING GRASS & WILDFLOWERS (WITH PER-INSTANCE COLOR/SCALE)
  // =========================================================================
  // Build a crisp 3-blade crossed grass tuft geometry
  const bladeShape = new THREE.BufferGeometry();
  const bladeVerts: number[] = [];
  const bladeNorms: number[] = [];
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI;
    const dx = Math.cos(a) * 0.14;
    const dz = Math.sin(a) * 0.14;
    const ox = Math.sin(a) * 0.08 * (b - 1);
    const oz = -Math.cos(a) * 0.08 * (b - 1);
    const h = 0.52 + b * 0.09;
    bladeVerts.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox, h, oz);
    bladeNorms.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  bladeShape.setAttribute('position', new THREE.Float32BufferAttribute(bladeVerts, 3));
  bladeShape.setAttribute('normal', new THREE.Float32BufferAttribute(bladeNorms, 3));
  disposables.push(bladeShape);

  const grassCount = 1750;
  const grassMesh = new THREE.InstancedMesh(bladeShape, mats.grassBlade, grassCount);
  grassMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const grassPalette = [
    new THREE.Color(0x7fb452),
    new THREE.Color(0x95c25c),
    new THREE.Color(0x6da649),
    new THREE.Color(0xb2cc63),
  ];

  let gIdx = 0;
  let gTry = 0;
  while (gIdx < grassCount && gTry < grassCount * 6) {
    gTry++;
    const x = (rand() - 0.5) * 84;
    const z = (rand() - 0.5) * 78 - 3;
    const y = getTerrainHeight(x, z);
    if (y < 1.5 || getTerrainSlope(x, z) > 0.4) continue;
    if (getDistanceToPath(x, z) < 1.75) continue;
    if (Math.hypot(x - cotX, z - cotZ) < 5.2) continue;
    if (Math.hypot(x - lhX, z - lhZ) < 4.3) continue;
    if (Math.hypot(x - wmX, z - wmZ) < 4.5) continue;

    dummy.position.set(x, y - 0.03, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    const sc = 0.85 + rand() * 0.42;
    dummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gIdx, dummy.matrix);
    grassMesh.setColorAt(gIdx, grassPalette[gIdx % grassPalette.length]);
    gIdx++;
  }
  grassMesh.count = gIdx;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  scene.add(grassMesh);

  // Wildflower Blooms (Poppies, Daisies, Buttercups, Lavender)
  const flowerGeo = trackGeo(new THREE.DodecahedronGeometry(0.11, 0));
  const flowerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }));
  const flowerCount = 360;
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const flowerColors = [
    new THREE.Color(0xf46049), // poppy red
    new THREE.Color(0xfff5dc), // summer daisy
    new THREE.Color(0xf6ca4c), // buttercup gold
    new THREE.Color(0xa68ad4), // coastal lavender
  ];

  let fIdx = 0;
  let fTry = 0;
  while (fIdx < flowerCount && fTry < flowerCount * 7) {
    fTry++;
    const x = (rand() - 0.5) * 74;
    const z = (rand() - 0.5) * 68 - 2;
    const y = getTerrainHeight(x, z);
    if (y < 1.65 || getTerrainSlope(x, z) > 0.36) continue;
    if (getDistanceToPath(x, z) < 1.9) continue;
    if (Math.hypot(x - cotX, z - cotZ) < 5.5) continue;

    dummy.position.set(x, y + 0.34, z);
    dummy.rotation.set(rand(), rand(), rand());
    const sc = 0.75 + rand() * 0.55;
    dummy.scale.set(sc, sc * 0.75, sc);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(fIdx, dummy.matrix);
    flowerMesh.setColorAt(fIdx, flowerColors[fIdx % flowerColors.length]);
    fIdx++;
  }
  flowerMesh.count = fIdx;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.computeBoundingSphere();
  scene.add(flowerMesh);

  // =========================================================================
  // 12. FLOCK OF GLIDING SEAGULLS & MEADOW BUTTERFLIES
  // =========================================================================
  const gullBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfbf9f2, roughness: 0.7 }));
  const gullTipMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4249, roughness: 0.7 }));
  const gullBodyGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.58, 6));
  gullBodyGeo.rotateX(Math.PI / 2);
  const gullWingGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.035, 0.22));
  gullWingGeo.translate(0.34, 0, 0);

  const seagulls: WorldHandles['seagulls'] = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(gullBodyGeo, gullBodyMat);
    g.add(body);

    const rightWing = new THREE.Mesh(gullWingGeo, gullBodyMat);
    rightWing.position.set(0.05, 0.02, 0);
    const tipR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.04, 0.16)), gullTipMat);
    tipR.position.set(0.64, 0, 0);
    rightWing.add(tipR);

    const leftWing = new THREE.Mesh(gullWingGeo, gullBodyMat);
    leftWing.scale.x = -1;
    leftWing.position.set(-0.05, 0.02, 0);
    const tipL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.04, 0.16)), gullTipMat);
    tipL.position.set(0.64, 0, 0);
    leftWing.add(tipL);

    g.add(leftWing, rightWing);
    scene.add(g);

    seagulls.push({
      group: g,
      leftWing,
      rightWing,
      centerX: i < 3 ? lhX + 4 : 4,
      centerZ: i < 3 ? lhZ + 5 : 16,
      radiusX: 16 + rand() * 14,
      radiusZ: 14 + rand() * 14,
      altitude: 14 + rand() * 9,
      speed: 0.22 + rand() * 0.14,
      phase: (i / 7) * Math.PI * 2,
    });
  }

  // Meadow Butterflies
  const butterflies: WorldHandles['butterflies'] = [];
  const bfWingGeo = trackGeo(new THREE.PlaneGeometry(0.14, 0.18));
  bfWingGeo.translate(0.07, 0, 0);
  const bfPalette = [0xffcf54, 0xf27d65, 0x89cff0, 0xfaf0d7];

  for (let i = 0; i < 10; i++) {
    const bg = new THREE.Group();
    const bm = trackMat(
      new THREE.MeshBasicMaterial({ color: bfPalette[i % bfPalette.length], side: THREE.DoubleSide })
    );
    const lw = new THREE.Mesh(bfWingGeo, bm);
    lw.scale.x = -1;
    const rw = new THREE.Mesh(bfWingGeo, bm);
    bg.add(lw, rw);

    const bx = (rand() - 0.5) * 32;
    const bz = (rand() - 0.5) * 24 + 4;
    const by = Math.max(1.8, getTerrainHeight(bx, bz)) + 1.1;
    bg.position.set(bx, by, bz);
    scene.add(bg);

    butterflies.push({
      group: bg,
      leftWing: lw,
      rightWing: rw,
      home: new THREE.Vector3(bx, by, bz),
      phase: rand() * Math.PI * 2,
    });
  }

  // =========================================================================
  // 13. WARM GOLDEN SUN-MOTES / SUNSET FIREFLIES
  // =========================================================================
  const moteCount = 120;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const mx = (rand() - 0.5) * 70;
    const mz = (rand() - 0.5) * 66;
    const my = Math.max(0.8, getTerrainHeight(mx, mz)) + 0.7 + rand() * 4.5;
    motePositions[i * 3] = mx;
    motePositions[i * 3 + 1] = my;
    motePositions[i * 3 + 2] = mz;
  }
  const fireflyGeo = trackGeo(new THREE.BufferGeometry());
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const fireflyMaterial = trackMat(
    new THREE.PointsMaterial({
      color: 0xffe99d,
      map: mats.particleTexture,
      size: 0.42,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const fireflies = new THREE.Points(fireflyGeo, fireflyMaterial);
  scene.add(fireflies);

  return {
    colliders,
    skyUniforms,
    lighthouseBeam,
    lighthouseBeaconLight,
    harborBellPivot,
    windmillHub,
    windmillBrakeLever,
    rowboat,
    clotheslineItems,
    clouds,
    seagulls,
    butterflies,
    chimneyOrigin,
    fireflies,
    fireflyMaterial,
    pierLanternLight,
    disposables,
  };
}

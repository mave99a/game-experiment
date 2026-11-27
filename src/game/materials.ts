import * as THREE from 'three';

export interface MaterialLibrary {
  stuccoWhite: THREE.MeshStandardMaterial;
  stuccoCream: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  woodPier: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  stoneWarm: THREE.MeshStandardMaterial;
  stoneMoss: THREE.MeshStandardMaterial;
  copperPatina: THREE.MeshStandardMaterial;
  brassPolished: THREE.MeshStandardMaterial;
  ironDark: THREE.MeshStandardMaterial;
  shutterBlue: THREE.MeshStandardMaterial;
  lighthouseRed: THREE.MeshStandardMaterial;
  sailCanvas: THREE.MeshStandardMaterial;
  boatPaint: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  foliageOlive: THREE.MeshStandardMaterial;
  foliageCypress: THREE.MeshStandardMaterial;
  foliageBright: THREE.MeshStandardMaterial;
  trunkBark: THREE.MeshStandardMaterial;
  grassBlade: THREE.MeshStandardMaterial;
  ocean: THREE.MeshStandardMaterial;
  contactShadowTexture: THREE.CanvasTexture;
  particleTexture: THREE.CanvasTexture;
  beachBallTexture: THREE.CanvasTexture;
  oceanUniforms: {
    uTime: { value: number };
    uShallowColor: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uFoamColor: { value: THREE.Color };
  };
  grassUniforms: {
    uTime: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
  };
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createPlasterTexture(baseHex: string, tintHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle sunlit Mediterranean plaster grain
  for (let i = 0; i < 1600; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 2 + (i % 7);
    ctx.fillStyle = i % 2 === 0 ? tintHex : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWoodPlankTexture(baseHex: string, grainHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Planks + subtle weathered grain
  const plankCount = 6;
  const plankH = 256 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    ctx.fillStyle = p % 2 === 0 ? 'rgba(255,248,235,0.05)' : 'rgba(60,40,20,0.05)';
    ctx.fillRect(0, y0, 256, plankH);

    // Grain streaks
    ctx.strokeStyle = grainHex;
    ctx.lineWidth = 1;
    for (let g = 0; g < 9; g++) {
      const gy = y0 + 4 + (g * (plankH - 8)) / 8;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(85, gy + Math.sin(p + g) * 2.5, 170, gy - Math.cos(p + g) * 2.5, 256, gy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(42, 29, 18, 0.35)';
    ctx.fillRect(0, y0 + plankH - 2, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createStoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#c8bfb0';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rowH = 256 / rows;
  const palette = ['#ddd4c5', '#cfc5b4', '#dfd8ca', '#c5baa7', '#d8cfbf'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 26;
    let x = -offset;
    let idx = r * 5;
    while (x < 256) {
      const w = 36 + ((idx * 17) % 28);
      ctx.fillStyle = palette[idx % palette.length];
      ctx.fillRect(x + 2, r * rowH + 2, w - 4, rowH - 4);
      x += w;
      idx++;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(38, 34, 24, 0.52)');
  grad.addColorStop(0.55, 'rgba(38, 34, 24, 0.22)');
  grad.addColorStop(1, 'rgba(38, 34, 24, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParticleTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(64, 64);
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.45, 'rgba(255, 252, 240, 0.72)');
  grad.addColorStop(1, 'rgba(255, 252, 240, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBeachBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  const stripes = ['#f8f5ec', '#e55c4a', '#f8f5ec', '#2f8fb8', '#f8f5ec', '#f2be42'];
  const stripeW = 256 / stripes.length;
  stripes.forEach((col, idx) => {
    ctx.fillStyle = col;
    ctx.fillRect(idx * stripeW, 0, stripeW + 1, 128);
  });
  // White pole caps
  ctx.fillStyle = '#f8f5ec';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 114, 256, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const plasterWhiteTex = trackTex(createPlasterTexture('#f6efe2', 'rgba(196,174,142,0.12)', maxAniso));
  plasterWhiteTex.repeat.set(2, 2);
  const plasterCreamTex = trackTex(createPlasterTexture('#efe2c8', 'rgba(176,148,112,0.14)', maxAniso));
  plasterCreamTex.repeat.set(2, 2);
  const woodPierTex = trackTex(createWoodPlankTexture('#b6895b', 'rgba(92,62,36,0.22)', maxAniso));
  woodPierTex.repeat.set(2, 4);
  const stoneTex = trackTex(createStoneTexture(maxAniso));
  stoneTex.repeat.set(2, 2);

  const contactShadowTexture = trackTex(createContactShadowTexture());
  const particleTexture = trackTex(createParticleTexture());
  const beachBallTexture = trackTex(createBeachBallTexture(maxAniso));

  const stuccoWhite = trackMat(
    new THREE.MeshStandardMaterial({
      map: plasterWhiteTex,
      roughness: 0.9,
      metalness: 0.0,
    })
  );

  const stuccoCream = trackMat(
    new THREE.MeshStandardMaterial({
      map: plasterCreamTex,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const terracotta = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc96444,
      roughness: 0.78,
      metalness: 0.02,
    })
  );

  const woodPier = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodPierTex,
      roughness: 0.85,
      metalness: 0.0,
    })
  );

  const woodDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f4d32,
      roughness: 0.84,
      metalness: 0.02,
    })
  );

  const stoneWarm = trackMat(
    new THREE.MeshStandardMaterial({
      map: stoneTex,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const stoneMoss = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa08c,
      roughness: 0.94,
      metalness: 0.0,
    })
  );

  const copperPatina = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4f8e7d,
      roughness: 0.42,
      metalness: 0.65,
    })
  );

  const brassPolished = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdfb152,
      roughness: 0.24,
      metalness: 0.88,
    })
  );

  const ironDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e353b,
      roughness: 0.45,
      metalness: 0.72,
    })
  );

  const shutterBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b7ea6,
      roughness: 0.68,
      metalness: 0.04,
    })
  );

  const lighthouseRed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd44f3d,
      roughness: 0.62,
      metalness: 0.04,
    })
  );

  const sailCanvas = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7f1e3,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );

  const boatPaint = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe36b54,
      roughness: 0.46,
      metalness: 0.08,
    })
  );

  const lanternGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5cf,
      emissive: 0xffc663,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  const foliageOlive = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x628b48,
      roughness: 0.86,
      metalness: 0.0,
    })
  );

  const foliageCypress = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x426f43,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const foliageBright = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7da94f,
      roughness: 0.82,
      metalness: 0.0,
    })
  );

  const trunkBark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x76553b,
      roughness: 0.94,
      metalness: 0.0,
    })
  );

  // Wind-swaying grass blade material extending MeshStandardMaterial via onBeforeCompile
  const grassUniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3(0, 0, 10) },
  };

  const grassBlade = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );

  grassBlade.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = grassUniforms.uTime;
    shader.uniforms.uPlayerPos = grassUniforms.uPlayerPos;

    shader.vertexShader =
      `uniform float uTime;\nuniform vec3 uPlayerPos;\n` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec4 instWorld = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        instWorld = instanceMatrix * vec4(transformed, 1.0);
      #else
        instWorld = vec4(transformed, 1.0);
      #endif
      float heightFactor = clamp(position.y * 1.4, 0.0, 1.0);
      float sway = sin(uTime * 1.9 + instWorld.x * 0.25 + instWorld.z * 0.18) * 0.14
                 + cos(uTime * 1.15 + instWorld.z * 0.32) * 0.06;
      transformed.x += sway * heightFactor * heightFactor;
      transformed.z += sway * 0.45 * heightFactor * heightFactor;

      // Gently part grass blades as the player walks through
      vec2 toBlade = instWorld.xz - uPlayerPos.xz;
      float distP = length(toBlade);
      float push = smoothstep(1.35, 0.15, distP) * heightFactor;
      if (distP > 0.001) {
        vec2 dir = toBlade / distP;
        transformed.x += dir.x * push * 0.35;
        transformed.z += dir.y * push * 0.35;
        transformed.y -= push * 0.12;
      }
      `
    );
  };

  // Stylized sunlit Mediterranean Ocean PBR material with animated ripples & coastal foam
  const oceanUniforms = {
    uTime: { value: 0 },
    uShallowColor: { value: new THREE.Color(0x52c7c3) },
    uDeepColor: { value: new THREE.Color(0x1f7ca8) },
    uFoamColor: { value: new THREE.Color(0xf6fbfa) },
  };

  const ocean = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3ba8bd,
      roughness: 0.18,
      metalness: 0.12,
      transparent: true,
      opacity: 0.9,
    })
  );

  ocean.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.uniforms.uShallowColor = oceanUniforms.uShallowColor;
    shader.uniforms.uDeepColor = oceanUniforms.uDeepColor;
    shader.uniforms.uFoamColor = oceanUniforms.uFoamColor;

    shader.vertexShader =
      `uniform float uTime;\nvarying vec3 vWorldPos;\nvarying float vWaveH;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
      float w1 = sin(wp0.x * 0.18 + uTime * 1.35) * cos(wp0.z * 0.16 + uTime * 1.05) * 0.14;
      float w2 = sin((wp0.x - wp0.z) * 0.31 - uTime * 1.7) * 0.06;
      transformed.y += w1 + w2;
      vWaveH = w1 + w2;
      vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `
    );

    shader.fragmentShader =
      `uniform float uTime;\nuniform vec3 uShallowColor;\nuniform vec3 uDeepColor;\nuniform vec3 uFoamColor;\nvarying vec3 vWorldPos;\nvarying float vWaveH;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float rDist = length(vWorldPos.xz);
      float depthBlend = smoothstep(32.0, 82.0, rDist);
      vec3 waterCol = mix(uShallowColor, uDeepColor, depthBlend);

      // Subtle animated caustic shimmer lines
      float caustic = sin(vWorldPos.x * 0.65 + uTime * 1.4) * sin(vWorldPos.z * 0.62 - uTime * 1.15);
      waterCol += vec3(0.05, 0.08, 0.07) * smoothstep(0.45, 0.95, caustic);

      // Gentle sun-dappled wave crest highlights
      float crest = smoothstep(0.11, 0.19, vWaveH);
      waterCol = mix(waterCol, uFoamColor, crest * 0.32);

      diffuseColor.rgb = waterCol;
      `
    );
  };

  return {
    stuccoWhite,
    stuccoCream,
    terracotta,
    woodPier,
    woodDark,
    stoneWarm,
    stoneMoss,
    copperPatina,
    brassPolished,
    ironDark,
    shutterBlue,
    lighthouseRed,
    sailCanvas,
    boatPaint,
    lanternGlow,
    foliageOlive,
    foliageCypress,
    foliageBright,
    trunkBark,
    grassBlade,
    ocean,
    contactShadowTexture,
    particleTexture,
    beachBallTexture,
    oceanUniforms,
    grassUniforms,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

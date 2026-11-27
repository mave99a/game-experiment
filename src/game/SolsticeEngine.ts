import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CoastalAudioEngine } from './audio';
import { createExplorerRig, ExplorerRig, HERO_PALETTE } from './character';
import { IslandInteractions } from './interactions';
import { createMaterialLibrary, MaterialLibrary } from './materials';
import { getTerrainHeight, getWalkableHeight, LANDMARKS, WATER_LEVEL } from './terrain';
import { NearbyPrompt, SecretId, TimePreset } from './types';
import { buildCoastalWorld, WorldHandles } from './worldBuilder';

export interface EngineCallbacks {
  onSecretDiscovered: (id: SecretId) => void;
  onNearbyPromptChange: (prompt: NearbyPrompt | null) => void;
  onSwimmingChange: (swimming: boolean) => void;
  onWebglError: (msg: string | null) => void;
}

interface LightingConfig {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunDir: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  shallowWater: THREE.Color;
  deepWater: THREE.Color;
  lanternIntensity: number;
  fireflyOpacity: number;
  exposure: number;
}

const LIGHTING_PRESETS: Record<TimePreset, LightingConfig> = {
  noon: {
    skyTop: new THREE.Color(0x3a8fd6),
    skyHorizon: new THREE.Color(0xd7eef8),
    fogColor: new THREE.Color(0xd7eef8),
    fogDensity: 0.0042,
    sunColor: new THREE.Color(0xfffaf0),
    sunIntensity: 2.35,
    sunDir: new THREE.Vector3(0.32, 0.88, -0.35).normalize(),
    hemiSky: new THREE.Color(0x9bd2f5),
    hemiGround: new THREE.Color(0x9b8e6b),
    hemiIntensity: 1.05,
    shallowWater: new THREE.Color(0x47d2cc),
    deepWater: new THREE.Color(0x1874a6),
    lanternIntensity: 0.4,
    fireflyOpacity: 0.15,
    exposure: 1.06,
  },
  afternoon: {
    skyTop: new THREE.Color(0x569bd6),
    skyHorizon: new THREE.Color(0xf6dfc2),
    fogColor: new THREE.Color(0xf2dcc0),
    fogDensity: 0.0046,
    sunColor: new THREE.Color(0xffe7ba),
    sunIntensity: 2.45,
    sunDir: new THREE.Vector3(0.58, 0.46, -0.67).normalize(),
    hemiSky: new THREE.Color(0x95c8ea),
    hemiGround: new THREE.Color(0xa6895e),
    hemiIntensity: 1.0,
    shallowWater: new THREE.Color(0x52c7c3),
    deepWater: new THREE.Color(0x1f7ca8),
    lanternIntensity: 1.5,
    fireflyOpacity: 0.48,
    exposure: 1.1,
  },
  sunset: {
    skyTop: new THREE.Color(0x4a558c),
    skyHorizon: new THREE.Color(0xf2a57a),
    fogColor: new THREE.Color(0xeba682),
    fogDensity: 0.0052,
    sunColor: new THREE.Color(0xffaa6e),
    sunIntensity: 2.15,
    sunDir: new THREE.Vector3(0.76, 0.19, -0.62).normalize(),
    hemiSky: new THREE.Color(0x9186b8),
    hemiGround: new THREE.Color(0x825e4a),
    hemiIntensity: 0.92,
    shallowWater: new THREE.Color(0x5ea3a8),
    deepWater: new THREE.Color(0x284d78),
    lanternIntensity: 3.4,
    fireflyOpacity: 0.95,
    exposure: 1.04,
  },
};

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SolsticeEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private mats!: MaterialLibrary;
  private world!: WorldHandles;
  private interactions!: IslandInteractions;
  private audio = new CoastalAudioEngine();
  private playerRig!: ExplorerRig;

  // Lights & fog
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fog!: THREE.FogExp2;
  private activePreset: TimePreset = 'afternoon';

  // Player kinematics
  private playerPos = new THREE.Vector3(LANDMARKS.spawn.x, getTerrainHeight(LANDMARKS.spawn.x, LANDMARKS.spawn.z), LANDMARKS.spawn.z);
  private playerVel = new THREE.Vector3();
  private playerFacing = Math.PI; // Facing south toward the sunlit cove on spawn
  private isGrounded = true;
  private isSwimming = false;
  private coyoteTimer = 0;
  private jumpStretch = 0;
  private footstepTimer = 0;
  private currentSurface: 'water' | 'sand' | 'path' | 'grass' | 'wood' | 'rock' = 'grass';

  // Camera state
  private started = false;
  private cameraMode: 'follow' | 'scenic' = 'follow';
  private camYaw = 0.25;
  private camPitch = 0.36;
  private camDist = 9.8;
  private currentCamPos = new THREE.Vector3(16, 12, 34);
  private currentLookAt = new THREE.Vector3(0, 3.2, 6);
  private isPointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Input state
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private lastPromptKey = '';

  // Loop & timing
  private frameId = 0;
  private lastTimeMs = 0;
  private elapsed = 0;
  private disposed = false;

  // Module-scope scratch math objects (Zero GC in loop)
  private readonly _moveDir = new THREE.Vector3();
  private readonly _forward = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _targetCamPos = new THREE.Vector3();
  private readonly _targetLookAt = new THREE.Vector3();
  private readonly _dustPos = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.init();
  }

  private init(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    this.container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    const initial = LIGHTING_PRESETS.afternoon;
    this.fog = new THREE.FogExp2(initial.fogColor.getHex(), initial.fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = initial.fogColor.clone();

    // Mandatory RoomEnvironment IBL on every device so brass, copper, and water gleam authentically
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.25, 420);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);

    // Warm directional sunlight + cool sky/warm earth HemisphereLight fill
    this.hemiLight = new THREE.HemisphereLight(
      initial.hemiSky.getHex(),
      initial.hemiGround.getHex(),
      initial.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initial.sunColor.getHex(), initial.sunIntensity);
    this.sunLight.position.copy(initial.sunDir).multiplyScalar(65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Build Materials, World, Character & Interactive Secrets
    this.mats = createMaterialLibrary(this.renderer);
    this.world = buildCoastalWorld(this.scene, this.mats);

    this.playerRig = createExplorerRig(HERO_PALETTE, this.mats.contactShadowTexture);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerFacing;
    this.scene.add(this.playerRig.root);

    this.interactions = new IslandInteractions(
      this.scene,
      this.world,
      this.mats,
      this.audio,
      (id) => this.callbacks.onSecretDiscovered(id)
    );

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });

    this.lastTimeMs = performance.now();
    this.tick();
  }

  // =========================================================================
  // PUBLIC CONTROLS API (CALLED FROM REACT HUD)
  // =========================================================================

  public startExploring(): void {
    this.started = true;
    this.audio.start();
  }

  public setTimePreset(preset: TimePreset): void {
    this.activePreset = preset;
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public setCameraMode(mode: 'follow' | 'scenic'): void {
    this.cameraMode = mode;
  }

  public resetCamera(): void {
    this.cameraMode = 'follow';
    this.camYaw = this.playerFacing + Math.PI;
    this.camPitch = 0.36;
    this.camDist = 9.8;
  }

  public setVirtualInput(x: number, z: number): void {
    this.virtualMoveX = x;
    this.virtualMoveZ = z;
  }

  public triggerJump(): void {
    if (!this.started) return;
    if (this.isGrounded || this.coyoteTimer > 0) {
      this.playerVel.y = 7.4;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpStretch = 0.24;
      this.audio.playJump();
      this.interactions.spawnDustPuff(this.playerPos);
    }
  }

  public triggerInteract(): void {
    if (!this.started) return;
    this.interactions.triggerInteraction(this.playerPos);
  }

  // =========================================================================
  // INPUT HANDLERS
  // =========================================================================

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    this.lastTimeMs = performance.now();
    this.tick();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.add(code);

    if (code === 'Space' && this.started) {
      e.preventDefault();
      this.triggerJump();
    } else if ((code === 'KeyE' || code === 'Enter') && this.started) {
      this.triggerInteract();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.isPointerDown = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isPointerDown) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, 0.14, 1.05);
  };

  private handlePointerUp = (): void => {
    this.isPointerDown = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.006, 5.2, 18.5);
  };

  // =========================================================================
  // MAIN SIMULATION & RENDER LOOP (SOFTWARE-WEBGL PACED)
  // =========================================================================

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsed += dt;

    this.updateLighting(dt);
    this.updateWorldAnimations(dt);
    this.updatePlayer(dt);
    this.interactions.update(dt, this.elapsed, this.playerPos, this.playerVel);
    this.updateCamera(dt);

    // Update shaders & ambience
    this.mats.oceanUniforms.uTime.value = this.elapsed;
    this.mats.grassUniforms.uTime.value = this.elapsed;
    this.mats.grassUniforms.uPlayerPos.value.copy(this.playerPos);

    const distToShore = Math.abs(Math.hypot(this.playerPos.x, this.playerPos.z) - 34);
    this.audio.updateAmbience(dt, distToShore);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateLighting(dt: number): void {
    const target = LIGHTING_PRESETS[this.activePreset];
    const k = 1 - Math.exp(-2.8 * dt);

    this.world.skyUniforms.uTopColor.value.lerp(target.skyTop, k);
    this.world.skyUniforms.uHorizonColor.value.lerp(target.skyHorizon, k);
    this.world.skyUniforms.uSunDir.value.lerp(target.sunDir, k).normalize();
    this.world.skyUniforms.uSunColor.value.lerp(target.sunColor, k);

    this.fog.color.lerp(target.fogColor, k);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, target.fogDensity, k);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    this.sunLight.color.lerp(target.sunColor, k);
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, target.sunIntensity, k);
    this.hemiLight.color.lerp(target.hemiSky, k);
    this.hemiLight.groundColor.lerp(target.hemiGround, k);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, target.hemiIntensity, k);

    this.mats.oceanUniforms.uShallowColor.value.lerp(target.shallowWater, k);
    this.mats.oceanUniforms.uDeepColor.value.lerp(target.deepWater, k);

    this.world.lighthouseBeaconLight.intensity = THREE.MathUtils.lerp(
      this.world.lighthouseBeaconLight.intensity,
      target.lanternIntensity * 1.4,
      k
    );
    this.world.pierLanternLight.intensity = THREE.MathUtils.lerp(
      this.world.pierLanternLight.intensity,
      target.lanternIntensity,
      k
    );
    this.world.fireflyMaterial.opacity = THREE.MathUtils.lerp(
      this.world.fireflyMaterial.opacity,
      target.fireflyOpacity,
      k
    );
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      target.exposure,
      k
    );

    // Keep tight directional shadow frustum centered on the player for crisp shadows everywhere
    this.sunLight.target.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
    this.sunLight.position
      .copy(this.world.skyUniforms.uSunDir.value)
      .multiplyScalar(62)
      .add(this.sunLight.target.position);
  }

  private updateWorldAnimations(dt: number): void {
    const t = this.elapsed;

    // Rotating lighthouse beacon beam
    this.world.lighthouseBeam.rotation.y += dt * 0.55;

    // Bobbing harbor rowboat
    this.world.rowboat.position.y = WATER_LEVEL + 0.08 + Math.sin(t * 1.65) * 0.09;
    this.world.rowboat.rotation.z = Math.sin(t * 1.35 + 0.5) * 0.065;
    this.world.rowboat.rotation.x = Math.cos(t * 1.1) * 0.04;

    // Fluttering summer laundry
    this.world.clotheslineItems.forEach((cloth, i) => {
      cloth.rotation.x = Math.sin(t * 2.8 + i * 0.9) * 0.24;
    });

    // Drifting clouds
    for (const c of this.world.clouds) {
      c.group.position.x += c.speed * dt;
      c.group.position.y = c.baseY + Math.sin(t * 0.35 + c.phase) * 0.45;
      if (c.group.position.x > 145) c.group.position.x = -145;
    }

    // Gliding coastal seagulls
    for (const g of this.world.seagulls) {
      const a = t * g.speed + g.phase;
      const nx = g.centerX + Math.cos(a) * g.radiusX;
      const nz = g.centerZ + Math.sin(a * 1.0) * g.radiusZ;
      const ny = g.altitude + Math.sin(t * 0.8 + g.phase) * 1.25;

      const dx = nx - g.group.position.x;
      const dz = nz - g.group.position.z;
      g.group.position.set(nx, ny, nz);
      g.group.rotation.y = Math.atan2(dx, dz);

      const flap = Math.sin(t * 5.2 + g.phase) * 0.38;
      g.rightWing.rotation.z = flap;
      g.leftWing.rotation.z = -flap;
    }

    // Fluttering butterflies
    for (const b of this.world.butterflies) {
      const bt = t * 1.3 + b.phase;
      b.group.position.set(
        b.home.x + Math.sin(bt) * 2.2,
        b.home.y + Math.sin(bt * 2.3) * 0.45,
        b.home.z + Math.cos(bt * 0.85) * 2.2
      );
      b.group.rotation.y = bt + Math.PI * 0.5;
      const wingFlap = Math.sin(t * 18 + b.phase) * 0.85;
      b.rightWing.rotation.y = wingFlap;
      b.leftWing.rotation.y = -wingFlap;
    }

    // Drifting golden pollen / fireflies
    this.world.fireflies.position.y = Math.sin(t * 0.65) * 0.38;
    this.world.fireflies.rotation.y = t * 0.015;
  }

  private updatePlayer(dt: number): void {
    let inputX = this.virtualMoveX;
    let inputZ = this.virtualMoveZ;

    if (this.started) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
    }

    const inputLen = Math.hypot(inputX, inputZ);
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Camera-relative planar movement direction
    this._forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)).normalize();
    this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();
    this._moveDir.set(0, 0, 0);

    if (inputLen > 0.05) {
      const nx = inputX / Math.max(1, inputLen);
      const nz = inputZ / Math.max(1, inputLen);
      this._moveDir.addScaledVector(this._forward, nz).addScaledVector(this._right, nx).normalize();
    }

    const maxSpeed = this.isSwimming ? 4.2 : sprinting ? 8.8 : 5.6;
    const accel = this.isGrounded ? 14 : 6;
    const targetVx = this._moveDir.x * maxSpeed * Math.min(1, inputLen);
    const targetVz = this._moveDir.z * maxSpeed * Math.min(1, inputLen);

    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, targetVx, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, targetVz, accel, dt);

    // Apply gravity & vertical integration
    if (!this.isSwimming) {
      this.playerVel.y -= 20.5 * dt;
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;
    this.playerPos.y += this.playerVel.y * dt;

    // Resolve horizontal collisions against landmarks & trees
    const playerR = 0.45;
    for (const col of this.world.colliders) {
      const dx = this.playerPos.x - col.x;
      const dz = this.playerPos.z - col.z;
      const dist = Math.hypot(dx, dz);
      const minD = col.radius + playerR;
      if (dist < minD && dist > 0.0001) {
        const push = minD - dist;
        this.playerPos.x += (dx / dist) * push;
        this.playerPos.z += (dz / dist) * push;
      }
    }

    // Soft open-ocean boundary so player can swim freely around the cove but not vanish to infinity
    const radialDist = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (radialDist > 58) {
      const scale = 58 / radialDist;
      this.playerPos.x *= scale;
      this.playerPos.z *= scale;
    }

    // Ground & Swimming Surface Resolution
    const walkable = getWalkableHeight(this.playerPos.x, this.playerPos.z);
    this.currentSurface = walkable.surface;

    const swimLevel = WATER_LEVEL - 0.42;
    const wasSwimming = this.isSwimming;
    const shouldSwim = walkable.y < WATER_LEVEL - 0.38 && this.playerPos.y <= WATER_LEVEL - 0.1;

    if (shouldSwim) {
      this.isSwimming = true;
      this.isGrounded = false;
      this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, 0, 10, dt);
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, swimLevel, 8, dt);
      if (!wasSwimming) {
        this.audio.playSplash();
        this.callbacks.onSwimmingChange(true);
      }
    } else {
      if (wasSwimming) {
        this.isSwimming = false;
        this.callbacks.onSwimmingChange(false);
      }
      if (this.playerPos.y <= walkable.y) {
        if (!this.isGrounded && this.playerVel.y < -3.5) {
          this.jumpStretch = -0.22;
          this.interactions.spawnDustPuff(this.playerPos);
          this.audio.playFootstep(this.currentSurface);
        }
        this.playerPos.y = walkable.y;
        this.playerVel.y = 0;
        this.isGrounded = true;
        this.coyoteTimer = 0.12;
      } else {
        this.isGrounded = false;
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
    }

    // Smooth facing orientation toward movement direction
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (horizSpeed > 0.35) {
      const targetAngle = Math.atan2(this.playerVel.x, this.playerVel.z);
      let diff = ((targetAngle - this.playerFacing + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacing += diff * (1 - Math.exp(-11 * dt));
    }

    // Relax squash-and-stretch spring
    this.jumpStretch = THREE.MathUtils.damp(this.jumpStretch, 0, 11, dt);

    // Subtle footsteps & sprint dust puffs
    if ((this.isGrounded || this.isSwimming) && horizSpeed > 1.1) {
      this.footstepTimer -= dt * (sprinting ? 1.45 : 1.0);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.isSwimming ? 0.52 : 0.36;
        this.audio.playFootstep(this.isSwimming ? 'water' : this.currentSurface);
        if (sprinting && !this.isSwimming) {
          this._dustPos.copy(this.playerPos);
          this.interactions.spawnDustPuff(
            this._dustPos,
            this.currentSurface === 'sand' ? 0xf2e3c2 : 0xe3d6ba
          );
        }
      }
    }

    // Update 3D character rig
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerFacing;
    this.playerRig.updateAnimation({
      dt,
      time: this.elapsed,
      speedRatio: Math.min(1.25, horizSpeed / 5.6),
      isGrounded: this.isGrounded,
      isSwimming: this.isSwimming,
      jumpStretch: this.jumpStretch,
      groundClearance: Math.max(0, this.playerPos.y - walkable.y),
    });

    // Subtle dynamic FOV widening when sprinting
    const targetFov = sprinting && horizSpeed > 5.0 ? 55 : 50;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    // Notify HUD only when nearby prompt changes
    if (this.started) {
      const prompt = this.interactions.getNearbyPrompt(this.playerPos);
      const key = prompt ? `${prompt.id}:${prompt.actionLabel}:${prompt.discovered}` : '';
      if (key !== this.lastPromptKey) {
        this.lastPromptKey = key;
        this.callbacks.onNearbyPromptChange(prompt);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (!this.started) {
      // Dreamy cinematic title screen orbit framing the island, lighthouse, windmill, and cove
      const a = this.elapsed * 0.11 + 0.55;
      this._targetCamPos.set(Math.sin(a) * 44, 17.5 + Math.sin(this.elapsed * 0.25) * 1.5, Math.cos(a) * 44 + 4);
      this._targetLookAt.set(-2, 4.5, 2);
      this.currentCamPos.lerp(this._targetCamPos, 1 - Math.exp(-3.5 * dt));
      this.currentLookAt.lerp(this._targetLookAt, 1 - Math.exp(-3.5 * dt));
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    if (this.cameraMode === 'scenic') {
      this.camYaw += dt * 0.18;
    }

    const dist = this.cameraMode === 'scenic' ? 14.5 : this.camDist;
    const pitch = this.cameraMode === 'scenic' ? 0.42 : this.camPitch;
    const horizDist = Math.cos(pitch) * dist;
    const vertOffset = Math.sin(pitch) * dist + 1.85;

    this._targetCamPos.set(
      this.playerPos.x + Math.sin(this.camYaw) * horizDist,
      this.playerPos.y + vertOffset,
      this.playerPos.z + Math.cos(this.camYaw) * horizDist
    );

    // Ensure camera never clips beneath terrain or water surface
    const minCamY = Math.max(WATER_LEVEL + 1.1, getTerrainHeight(this._targetCamPos.x, this._targetCamPos.z) + 1.15);
    if (this._targetCamPos.y < minCamY) {
      this._targetCamPos.y = minCamY;
    }

    this._targetLookAt.set(this.playerPos.x, this.playerPos.y + 1.35, this.playerPos.z);

    const smoothK = 1 - Math.exp(-7.5 * dt);
    this.currentCamPos.lerp(this._targetCamPos, smoothK);
    this.currentLookAt.lerp(this._targetLookAt, smoothK);

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);

    if (this.renderer?.domElement) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('wheel', this.handleWheel);
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      canvas.remove();
    }

    this.interactions?.dispose();
    this.world?.disposables.forEach((d) => d.dispose());
    this.mats?.dispose();
    this.audio.dispose();
    this.scene?.environment?.dispose();
    this.renderer?.dispose();
  }
}

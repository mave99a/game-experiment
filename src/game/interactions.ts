import * as THREE from 'three';
import { CoastalAudioEngine } from './audio';
import { createExplorerRig, ExplorerPalette, ExplorerRig } from './character';
import { MaterialLibrary } from './materials';
import { getTerrainHeight, LANDMARKS, WATER_LEVEL } from './terrain';
import { NearbyPrompt, SecretId } from './types';
import { WorldHandles } from './worldBuilder';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
}

interface WandererNPC {
  rig: ExplorerRig;
  waypoints: Array<[number, number]>;
  currentTargetIdx: number;
  waitTimer: number;
  speed: number;
  facingAngle: number;
}

/**
 * Manages the 5 hidden island secrets, bouncy beach ball physics, folded paper boat voyage,
 * celebratory particles, chimney smoke, and 3 friendly island wanderers.
 */
export class IslandInteractions {
  public readonly discovered = new Set<SecretId>();

  // Secret 1: Bouncy vintage beach ball
  private beachBall: THREE.Mesh;
  private ballPos = new THREE.Vector3();
  private ballVel = new THREE.Vector3();
  private ballRadius = 0.58;
  private ballBounces = 0;

  // Secret 2: Harbor bell swing state
  private bellSwingAmp = 0;
  private bellSwingPhase = 0;

  // Secret 3: Windmill speed state
  private windmillTargetSpeed = 0.35;
  private windmillCurrentSpeed = 0.35;
  private brakeReleased = false;
  private dandelionTimer = 0;

  // Secret 4: Singing conch shell by the east tidepool
  private conchGroup: THREE.Group;
  private conchRing: THREE.Mesh;
  private conchAwakened = false;

  // Secret 5: Origami paper boat at the pier end
  private paperBoat: THREE.Group;
  private paperBoatLaunched = false;
  private paperBoatTime = 0;

  // Ambient chimney smoke + celebratory confetti/sparkle particles
  private particles: Particle[] = [];
  private particleGeo: THREE.SphereGeometry;
  private smokeTimer = 0;

  // Friendly island wanderers
  private wanderers: WandererNPC[] = [];

  private scene: THREE.Scene;
  private world: WorldHandles;
  private audio: CoastalAudioEngine;
  private onDiscover: (id: SecretId) => void;

  // Scratch vectors (zero GC in loop)
  private readonly _tmpA = new THREE.Vector3();
  private readonly _tmpB = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    world: WorldHandles,
    mats: MaterialLibrary,
    audio: CoastalAudioEngine,
    onDiscover: (id: SecretId) => void
  ) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.onDiscover = onDiscover;

    this.particleGeo = new THREE.SphereGeometry(0.16, 6, 6);

    // 1. Create Bouncy Striped Beach Ball on the South Beach
    const ballMat = new THREE.MeshStandardMaterial({
      map: mats.beachBallTexture,
      roughness: 0.32,
      metalness: 0.05,
    });
    this.beachBall = new THREE.Mesh(new THREE.SphereGeometry(this.ballRadius, 20, 16), ballMat);
    this.beachBall.castShadow = true;
    this.beachBall.receiveShadow = true;
    const bY = getTerrainHeight(LANDMARKS.beachBall.x, LANDMARKS.beachBall.z);
    this.ballPos.set(LANDMARKS.beachBall.x, bY + this.ballRadius, LANDMARKS.beachBall.z);
    this.beachBall.position.copy(this.ballPos);
    scene.add(this.beachBall);

    // 2. Create Pearlescent Singing Conch Shell at the East Tidepool
    this.conchGroup = new THREE.Group();
    const cX = LANDMARKS.conch.x;
    const cZ = LANDMARKS.conch.z;
    const cY = getTerrainHeight(cX, cZ);
    this.conchGroup.position.set(cX, cY + 0.16, cZ);

    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xf7dcd1,
      emissive: 0xffb38a,
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.18,
    });
    const spiral1 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 10), shellMat);
    spiral1.rotation.z = Math.PI * 0.42;
    spiral1.castShadow = true;
    const spiral2 = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), shellMat);
    spiral2.position.set(-0.18, 0.05, 0);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 14), mats.brassPolished);
    lip.position.set(-0.22, 0.06, 0.14);
    this.conchGroup.add(spiral1, spiral2, lip);
    scene.add(this.conchGroup);

    // Glowing water ripple ring around conch
    this.conchRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfff3cf,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.conchRing.rotation.x = -Math.PI / 2;
    this.conchRing.position.set(cX, cY + 0.06, cZ);
    scene.add(this.conchRing);

    // 3. Create Origami Paper Boat waiting at the end of the Timber Pier
    this.paperBoat = new THREE.Group();
    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xfffbf2,
      roughness: 0.78,
      metalness: 0.0,
    });
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.25, 0.22, 4), paperMat);
    hull.rotation.y = Math.PI / 4;
    hull.scale.set(0.65, 1, 1.45);
    hull.castShadow = true;
    const sail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.48, 3), paperMat);
    sail.position.y = 0.28;
    sail.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.56), mats.lighthouseRed);
    stripe.position.y = 0.12;
    this.paperBoat.add(hull, sail, stripe);
    this.paperBoat.position.set(LANDMARKS.pierEnd.x - 0.6, 1.28, LANDMARKS.pierEnd.z - 0.4);
    this.paperBoat.rotation.y = 0.4;
    scene.add(this.paperBoat);

    // 4. Spawn 3 Cozy Island Wanderers (Autonomous friendly explorers)
    const palettes: ExplorerPalette[] = [
      {
        shirtPrimary: 0xf4cf65,
        shirtStripe: 0xe69f38,
        shorts: 0x52738c,
        hatColor: 0xf0dc9c,
        hatRibbon: 0x3b76a8,
        backpack: 0xc96444,
        skin: 0xe2ae86,
        hair: 0x2c221e,
      },
      {
        shirtPrimary: 0xe68473,
        shirtStripe: 0xf7efe4,
        shorts: 0x768c65,
        hatColor: 0xebd089,
        hatRibbon: 0x518061,
        backpack: 0xd9a74e,
        skin: 0xf6cba8,
        hair: 0x6b4428,
      },
      {
        shirtPrimary: 0x79a8c9,
        shirtStripe: 0xf7f3ea,
        shorts: 0xc2935d,
        hatColor: 0xe9cb7c,
        hatRibbon: 0xd45a46,
        backpack: 0x4b6e8a,
        skin: 0xc98c63,
        hair: 0x241c18,
      },
    ];

    const routes: Array<Array<[number, number]>> = [
      [
        [-8, 6],
        [-14, 12],
        [-5, 22],
        [4, 18],
        [0, 6],
      ],
      [
        [8, 4],
        [17, 10],
        [24, 8],
        [15, -2],
        [6, -5],
      ],
      [
        [-6, -4],
        [-14, -12],
        [-4, -14],
        [6, -8],
      ],
    ];

    palettes.forEach((pal, idx) => {
      const rig = createExplorerRig(pal, mats.contactShadowTexture);
      const start = routes[idx][0];
      rig.root.position.set(start[0], getTerrainHeight(start[0], start[1]), start[1]);
      scene.add(rig.root);
      this.wanderers.push({
        rig,
        waypoints: routes[idx],
        currentTargetIdx: 1,
        waitTimer: idx * 1.4,
        speed: 2.25 + idx * 0.25,
        facingAngle: 0,
      });
    });
  }

  private unlock(id: SecretId, burstPos: THREE.Vector3): void {
    const isNew = !this.discovered.has(id);
    if (isNew) {
      this.discovered.add(id);
      this.audio.playSecretDiscovery();
      this.spawnCelebrationBurst(burstPos, 28);
      this.onDiscover(id);
    } else {
      this.spawnCelebrationBurst(burstPos, 10);
    }
  }

  public spawnDustPuff(pos: THREE.Vector3, colorHex = 0xefe3c8): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 0.35,
      pos.y + 0.14,
      pos.z + (Math.random() - 0.5) * 0.35
    );
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.8 + Math.random() * 0.7, (Math.random() - 0.5) * 0.9),
      life: 0,
      maxLife: 0.55 + Math.random() * 0.3,
      gravity: -0.6,
      baseScale: 0.7 + Math.random() * 0.5,
    });
  }

  private spawnCelebrationBurst(origin: THREE.Vector3, count: number): void {
    const colors = [0xffe066, 0xf26b54, 0x62c3d9, 0xfff8e7, 0x89c973];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 3.4 + Math.random() * 4.0, Math.sin(angle) * spd),
        life: 0,
        maxLife: 1.1 + Math.random() * 0.75,
        gravity: 6.2,
        baseScale: 0.55 + Math.random() * 0.55,
      });
    }
  }

  /**
   * Check whether the player is near an interactive secret trigger.
   */
  public getNearbyPrompt(playerPos: THREE.Vector3): NearbyPrompt | null {
    // Lighthouse harbor bell
    const bellX = LANDMARKS.lighthouse.x + 4.1;
    const bellZ = LANDMARKS.lighthouse.z + 3.6;
    if (Math.hypot(playerPos.x - bellX, playerPos.z - bellZ) < 3.4) {
      return {
        id: 'lighthouse-bell',
        actionLabel: 'Ring harbor bell',
        discovered: this.discovered.has('lighthouse-bell'),
      };
    }

    // Windmill brake lever
    const leverX = LANDMARKS.windmill.x - 3.6;
    const leverZ = LANDMARKS.windmill.z + 1.8;
    if (Math.hypot(playerPos.x - leverX, playerPos.z - leverZ) < 4.0) {
      return {
        id: 'windmill-breeze',
        actionLabel: this.brakeReleased ? 'Spin windmill faster' : 'Release windmill brake',
        discovered: this.discovered.has('windmill-breeze'),
      };
    }

    // Singing conch shell at east tidepool
    if (Math.hypot(playerPos.x - LANDMARKS.conch.x, playerPos.z - LANDMARKS.conch.z) < 3.2) {
      return {
        id: 'conch-shell',
        actionLabel: 'Listen to the conch shell',
        discovered: this.discovered.has('conch-shell'),
      };
    }

    // Paper boat launch at end of timber pier
    if (Math.hypot(playerPos.x - LANDMARKS.pierEnd.x, playerPos.z - LANDMARKS.pierEnd.z) < 3.6) {
      return {
        id: 'paper-boat',
        actionLabel: this.paperBoatLaunched ? 'Launch another paper boat' : 'Launch paper boat',
        discovered: this.discovered.has('paper-boat'),
      };
    }

    return null;
  }

  /**
   * Trigger the nearby interactive secret when player presses E or clicks the prompt.
   */
  public triggerInteraction(playerPos: THREE.Vector3): boolean {
    const nearby = this.getNearbyPrompt(playerPos);
    if (!nearby) return false;

    if (nearby.id === 'lighthouse-bell') {
      this.bellSwingAmp = 0.72;
      this.audio.playHarborBell();
      this._tmpA.set(LANDMARKS.lighthouse.x + 4.1, getTerrainHeight(LANDMARKS.lighthouse.x, LANDMARKS.lighthouse.z) + 2.2, LANDMARKS.lighthouse.z + 3.6);
      this.unlock('lighthouse-bell', this._tmpA);
      return true;
    }

    if (nearby.id === 'windmill-breeze') {
      this.brakeReleased = true;
      this.windmillTargetSpeed = 1.85;
      this.dandelionTimer = 3.2;
      this._tmpA.set(LANDMARKS.windmill.x, getTerrainHeight(LANDMARKS.windmill.x, LANDMARKS.windmill.z) + 4.5, LANDMARKS.windmill.z);
      this.unlock('windmill-breeze', this._tmpA);
      return true;
    }

    if (nearby.id === 'conch-shell') {
      this.conchAwakened = true;
      this.audio.playConchChord();
      this._tmpA.copy(this.conchGroup.position).add(new THREE.Vector3(0, 0.5, 0));
      this.unlock('conch-shell', this._tmpA);
      return true;
    }

    if (nearby.id === 'paper-boat') {
      this.paperBoatLaunched = true;
      this.paperBoatTime = 0;
      this.paperBoat.position.set(LANDMARKS.pierEnd.x, WATER_LEVEL + 0.08, LANDMARKS.pierEnd.z + 1.2);
      this.paperBoat.rotation.y = 0;
      this.audio.playSplash();
      this._tmpA.set(LANDMARKS.pierEnd.x, 1.35, LANDMARKS.pierEnd.z + 0.6);
      this.unlock('paper-boat', this._tmpA);
      return true;
    }

    return false;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, playerVel: THREE.Vector3): void {
    // 1. Update Bouncy Beach Ball Physics (Secret #1)
    const dx = this.ballPos.x - playerPos.x;
    const dz = this.ballPos.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < this.ballRadius + 0.65 && Math.abs(this.ballPos.y - (playerPos.y + 0.7)) < 1.2) {
      const nx = dist > 0.001 ? dx / dist : 0;
      const nz = dist > 0.001 ? dz / dist : 1;
      const kickPower = Math.max(5.2, Math.hypot(playerVel.x, playerVel.z) * 1.45 + 3.2);
      this.ballVel.x = nx * kickPower;
      this.ballVel.z = nz * kickPower;
      this.ballVel.y = Math.max(this.ballVel.y, 3.8);
      this.ballBounces++;
      this.audio.playBallKick();
    }

    this.ballVel.y -= 14.5 * dt;
    this.ballPos.addScaledVector(this.ballVel, dt);

    const floorY = Math.max(WATER_LEVEL - 0.15, getTerrainHeight(this.ballPos.x, this.ballPos.z));
    if (this.ballPos.y < floorY + this.ballRadius) {
      this.ballPos.y = floorY + this.ballRadius;
      if (this.ballVel.y < -1.2) {
        this.ballVel.y = -this.ballVel.y * 0.58;
      } else {
        this.ballVel.y = 0;
      }
      const friction = Math.exp(-2.4 * dt);
      this.ballVel.x *= friction;
      this.ballVel.z *= friction;
    }

    // Keep beach ball from rolling far out to sea
    if (Math.hypot(this.ballPos.x, this.ballPos.z) > 44) {
      this.ballVel.x *= -0.7;
      this.ballVel.z *= -0.7;
    }

    this.beachBall.position.copy(this.ballPos);
    this.beachBall.rotation.x += this.ballVel.z * dt * 1.2;
    this.beachBall.rotation.z -= this.ballVel.x * dt * 1.2;

    // Check if ball enters the driftwood goalposts OR is joyfully volleyed 4 times
    const distGoal = Math.hypot(this.ballPos.x - LANDMARKS.beachGoal.x, this.ballPos.z - LANDMARKS.beachGoal.z);
    if (!this.discovered.has('beach-ball') && (distGoal < 2.45 || this.ballBounces >= 4)) {
      this.unlock('beach-ball', this.ballPos);
    }

    // 2. Harbor Bell Swing Decay
    if (this.bellSwingAmp > 0.005) {
      this.bellSwingPhase += dt * 7.5;
      this.bellSwingAmp *= Math.exp(-1.1 * dt);
      this.world.harborBellPivot.rotation.z = Math.sin(this.bellSwingPhase) * this.bellSwingAmp;
    } else {
      this.world.harborBellPivot.rotation.z = Math.sin(elapsed * 1.2) * 0.03;
    }

    // 3. Windmill Sails & Brake Lever
    this.windmillCurrentSpeed = THREE.MathUtils.damp(this.windmillCurrentSpeed, this.windmillTargetSpeed, 2.2, dt);
    this.world.windmillHub.rotation.z -= this.windmillCurrentSpeed * dt;
    const leverAngle = this.brakeReleased ? -0.65 : 0;
    this.world.windmillBrakeLever.rotation.x = THREE.MathUtils.damp(
      this.world.windmillBrakeLever.rotation.x,
      leverAngle,
      6,
      dt
    );

    if (this.dandelionTimer > 0) {
      this.dandelionTimer -= dt;
      if (Math.random() < dt * 14) {
        this._tmpB.set(
          LANDMARKS.windmill.x + (Math.random() - 0.5) * 4,
          getTerrainHeight(LANDMARKS.windmill.x, LANDMARKS.windmill.z) + 6 + Math.random() * 3,
          LANDMARKS.windmill.z + (Math.random() - 0.5) * 4
        );
        this.spawnDustPuff(this._tmpB, 0xfff8cf);
      }
    }

    // 4. Conch Shell Shimmer & Ripple
    this.conchGroup.rotation.y = elapsed * (this.conchAwakened ? 1.4 : 0.45);
    this.conchGroup.position.y =
      getTerrainHeight(LANDMARKS.conch.x, LANDMARKS.conch.z) +
      0.18 +
      Math.sin(elapsed * (this.conchAwakened ? 3.2 : 1.6)) * 0.07;

    const ringPulse = (elapsed * (this.conchAwakened ? 0.9 : 0.45)) % 1;
    this.conchRing.scale.setScalar(0.85 + ringPulse * 1.35);
    (this.conchRing.material as THREE.MeshBasicMaterial).opacity = (1 - ringPulse) * 0.6;

    // 5. Paper Boat Voyage
    if (this.paperBoatLaunched) {
      this.paperBoatTime += dt;
      const sailDist = this.paperBoatTime * 2.15;
      this.paperBoat.position.z = LANDMARKS.pierEnd.z + 1.2 + sailDist;
      this.paperBoat.position.x = LANDMARKS.pierEnd.x + Math.sin(this.paperBoatTime * 0.9) * 1.1;
      this.paperBoat.position.y = WATER_LEVEL + 0.08 + Math.sin(elapsed * 2.4) * 0.07;
      this.paperBoat.rotation.z = Math.sin(elapsed * 2.1) * 0.14;

      if (sailDist > 52) {
        // Gently loop a fresh paper boat back onto the pier
        this.paperBoatLaunched = false;
        this.paperBoat.position.set(LANDMARKS.pierEnd.x - 0.6, 1.28, LANDMARKS.pierEnd.z - 0.4);
        this.paperBoat.rotation.set(0, 0.4, 0);
      }
    }

    // 6. Cottage Chimney Smoke Puffs
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.65;
      const smokeMat = new THREE.MeshBasicMaterial({
        color: 0xf8f3eb,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const sm = new THREE.Mesh(this.particleGeo, smokeMat);
      sm.position.copy(this.world.chimneyOrigin);
      this.scene.add(sm);
      this.particles.push({
        mesh: sm,
        vel: new THREE.Vector3(0.45 + Math.random() * 0.25, 1.15, 0.2),
        life: 0,
        maxLife: 2.8,
        gravity: -0.15,
        baseScale: 0.85,
      });
    }

    // 7. Update Active Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - t) * 0.82);
      const sc = p.baseScale * (p.gravity < 0 ? 1 + t * 2.1 : 1 - t * 0.55);
      p.mesh.scale.setScalar(Math.max(0.05, sc));
    }

    // 8. Update Autonomous Friendly Island Wanderers
    for (const npc of this.wanderers) {
      const pos = npc.rig.root.position;
      const distPlayer = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);

      if (distPlayer < 4.0) {
        // Pause politely, turn toward player, and wave hello!
        const targetAngle = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
        npc.facingAngle = lerpAngle(npc.facingAngle, targetAngle, 1 - Math.exp(-6 * dt));
        npc.rig.root.rotation.y = npc.facingAngle;
        npc.rig.updateAnimation({
          dt,
          time: elapsed,
          speedRatio: 0,
          isGrounded: true,
          isSwimming: false,
          isWaving: true,
          jumpStretch: 0,
          groundClearance: 0,
        });
        continue;
      }

      if (npc.waitTimer > 0) {
        npc.waitTimer -= dt;
        npc.rig.updateAnimation({
          dt,
          time: elapsed,
          speedRatio: 0,
          isGrounded: true,
          isSwimming: false,
          jumpStretch: 0,
          groundClearance: 0,
        });
        continue;
      }

      const wp = npc.waypoints[npc.currentTargetIdx];
      const wdx = wp[0] - pos.x;
      const wdz = wp[1] - pos.z;
      const wDist = Math.hypot(wdx, wdz);

      if (wDist < 0.75) {
        npc.currentTargetIdx = (npc.currentTargetIdx + 1) % npc.waypoints.length;
        npc.waitTimer = 1.6 + Math.random() * 2.2;
      } else {
        const vx = (wdx / wDist) * npc.speed;
        const vz = (wdz / wDist) * npc.speed;
        pos.x += vx * dt;
        pos.z += vz * dt;
        pos.y = getTerrainHeight(pos.x, pos.z);

        const targetAngle = Math.atan2(vx, vz);
        npc.facingAngle = lerpAngle(npc.facingAngle, targetAngle, 1 - Math.exp(-6 * dt));
        npc.rig.root.rotation.y = npc.facingAngle;
        npc.rig.updateAnimation({
          dt,
          time: elapsed,
          speedRatio: 0.65,
          isGrounded: true,
          isSwimming: false,
          jumpStretch: 0,
          groundClearance: 0,
        });
      }
    }
  }

  public dispose(): void {
    this.particles.forEach((p) => {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    });
    this.particles = [];
    this.particleGeo.dispose();
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

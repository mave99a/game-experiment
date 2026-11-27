import * as THREE from 'three';

export interface ExplorerPalette {
  shirtPrimary: number;
  shirtStripe: number;
  shorts: number;
  hatColor: number;
  hatRibbon: number;
  backpack: number;
  skin: number;
  hair: number;
}

export interface ExplorerRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  contactShadow: THREE.Mesh;
  updateAnimation: (params: {
    dt: number;
    time: number;
    speedRatio: number;
    isGrounded: boolean;
    isSwimming: boolean;
    isWaving?: boolean;
    jumpStretch: number;
    groundClearance: number;
  }) => void;
}

export const HERO_PALETTE: ExplorerPalette = {
  shirtPrimary: 0xf7f2e8,
  shirtStripe: 0x3b76a8,
  shorts: 0xd49a56,
  hatColor: 0xe8c97a,
  hatRibbon: 0xd65143,
  backpack: 0x5c8b5e,
  skin: 0xf3c39b,
  hair: 0x4b3526,
};

/**
 * Builds a composite 12-part stylized coastal summer explorer pivoted at bottom-center (y = 0).
 */
export function createExplorerRig(
  palette: ExplorerPalette,
  contactShadowTexture: THREE.Texture
): ExplorerRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.72, metalness: 0.0 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: palette.shirtPrimary, roughness: 0.88, metalness: 0.0 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: palette.shirtStripe, roughness: 0.86, metalness: 0.0 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: palette.shorts, roughness: 0.9, metalness: 0.0 });
  const hatMat = new THREE.MeshStandardMaterial({ color: palette.hatColor, roughness: 0.92, metalness: 0.0 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: palette.hatRibbon, roughness: 0.55, metalness: 0.05 });
  const packMat = new THREE.MeshStandardMaterial({ color: palette.backpack, roughness: 0.85, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.82, metalness: 0.0 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: 0.25, metalness: 0.1 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xea8b78, roughness: 0.78, metalness: 0.0 });
  const sandalMat = new THREE.MeshStandardMaterial({ color: 0x6b452a, roughness: 0.85, metalness: 0.0 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: 0xdfb152, roughness: 0.28, metalness: 0.82 });

  // 1. Torso & Striped Summer Tee
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.52, 12), shirtMat);
  torso.position.y = 0.84;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  const stripe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.268, 0.085, 12), stripeMat);
  stripe1.position.y = 0.92;
  stripe1.castShadow = true;
  bodyPivot.add(stripe1);

  const stripe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.282, 0.085, 12), stripeMat);
  stripe2.position.y = 0.74;
  stripe2.castShadow = true;
  bodyPivot.add(stripe2);

  // 2. Shorts pelvis
  const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.25, 0.24, 12), shortsMat);
  shorts.position.y = 0.52;
  shorts.castShadow = true;
  bodyPivot.add(shorts);

  // 3. Little Canvas Backpack + Brass Buckle + Rolled Summer Blanket
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.18), packMat);
  backpack.position.set(0, 0.85, -0.27);
  backpack.castShadow = true;
  bodyPivot.add(backpack);

  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.2), packMat);
  packFlap.position.set(0, 1.0, -0.27);
  packFlap.castShadow = true;
  bodyPivot.add(packFlap);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), buckleMat);
  buckle.position.set(0, 0.91, -0.37);
  bodyPivot.add(buckle);

  const blanketRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.36, 10), ribbonMat);
  blanketRoll.rotation.z = Math.PI / 2;
  blanketRoll.position.set(0, 1.08, -0.27);
  blanketRoll.castShadow = true;
  bodyPivot.add(blanketRoll);

  // 4. Head + Hair + Face + Wide-brimmed Straw Sunhat (LatheGeometry)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.15, 0);
  bodyPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 14), skinMat);
  head.position.y = 0.21;
  head.castShadow = true;
  headGroup.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.254, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hairCap.position.set(0, 0.23, -0.02);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Eyes & Rosy Summer Cheeks
  const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.085, 0.22, 0.215);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.085, 0.22, 0.215);
  headGroup.add(leftEye, rightEye);

  const blushGeo = new THREE.SphereGeometry(0.036, 8, 8);
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.scale.set(1.2, 0.65, 0.45);
  leftBlush.position.set(-0.135, 0.165, 0.195);
  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  rightBlush.scale.set(1.2, 0.65, 0.45);
  rightBlush.position.set(0.135, 0.165, 0.195);
  headGroup.add(leftBlush, rightBlush);

  // Woven Straw Sunhat via LatheGeometry
  const hatProfile = [
    new THREE.Vector2(0.0, 0.22),
    new THREE.Vector2(0.16, 0.21),
    new THREE.Vector2(0.23, 0.15),
    new THREE.Vector2(0.26, 0.05),
    new THREE.Vector2(0.46, 0.02),
    new THREE.Vector2(0.51, -0.015),
    new THREE.Vector2(0.48, -0.035),
    new THREE.Vector2(0.25, 0.02),
  ];
  const hatMesh = new THREE.Mesh(new THREE.LatheGeometry(hatProfile, 22), hatMat);
  hatMesh.position.set(0, 0.33, -0.02);
  hatMesh.rotation.x = -0.1;
  hatMesh.castShadow = true;
  hatMesh.receiveShadow = true;
  headGroup.add(hatMesh);

  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.268, 0.055, 20), ribbonMat);
  ribbon.position.set(0, 0.39, -0.025);
  ribbon.rotation.x = -0.1;
  headGroup.add(ribbon);

  // 5. Articulated Arms (Sleeves + Forearms + Hands)
  const buildArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.3, 1.03, 0);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.17, 10), shirtMat);
    sleeve.position.y = -0.08;
    sleeve.castShadow = true;
    arm.add(sleeve);

    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.29, 10), skinMat);
    limb.position.y = -0.26;
    limb.castShadow = true;
    arm.add(limb);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), skinMat);
    hand.position.y = -0.42;
    arm.add(hand);

    return arm;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyPivot.add(leftArm, rightArm);

  // 6. Articulated Legs (Shorts Cuff + Legs + Sandals)
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.45, 0);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.102, 0.14, 10), shortsMat);
    cuff.position.y = -0.07;
    cuff.castShadow = true;
    leg.add(cuff);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.27, 10), skinMat);
    shin.position.y = -0.26;
    shin.castShadow = true;
    leg.add(shin);

    const sandal = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.2), sandalMat);
    sandal.position.set(0, -0.42, 0.035);
    sandal.castShadow = true;
    leg.add(sandal);

    return leg;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  // 7. Ground Contact Shadow Disc
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({
      map: contactShadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  let walkPhase = Math.random() * Math.PI * 2;

  const updateAnimation: ExplorerRig['updateAnimation'] = ({
    dt,
    time,
    speedRatio,
    isGrounded,
    isSwimming,
    isWaving = false,
    jumpStretch,
    groundClearance,
  }) => {
    if (isSwimming) {
      walkPhase += dt * (4.5 + speedRatio * 5.0);
      bodyPivot.position.y = -0.35 + Math.sin(time * 3.2) * 0.06;
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0.35 * speedRatio + 0.12, 8, dt);
      leftArm.rotation.x = -0.85 + Math.sin(walkPhase) * 0.55;
      rightArm.rotation.x = -0.85 - Math.sin(walkPhase) * 0.55;
      leftArm.rotation.z = 0.35;
      rightArm.rotation.z = -0.35;
      leftLeg.rotation.x = Math.sin(walkPhase * 1.4) * 0.45;
      rightLeg.rotation.x = -Math.sin(walkPhase * 1.4) * 0.45;
      contactShadow.visible = false;
      bodyPivot.scale.set(1, 1, 1);
      return;
    }

    contactShadow.visible = true;
    const shadowScale = THREE.MathUtils.clamp(1.0 - groundClearance * 0.18, 0.42, 1.0);
    contactShadow.scale.setScalar(shadowScale);
    contactShadow.position.y = Math.max(0.03, 0.03 - groundClearance);

    // Squash & stretch smoothly during jump/landing
    const sy = 1 + jumpStretch;
    const sxz = 1 / Math.sqrt(Math.max(0.5, sy));
    bodyPivot.scale.set(sxz, sy, sxz);

    if (!isGrounded) {
      // Mid-air joyful tuck
      leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.55, 10, dt);
      rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.38, 10, dt);
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.75, 10, dt);
      rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.75, 10, dt);
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.45, 10, dt);
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.45, 10, dt);
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, 0.04, 10, dt);
      return;
    }

    if (speedRatio > 0.05) {
      walkPhase += dt * (7.5 + speedRatio * 5.8);
      const stride = Math.min(1, speedRatio);
      const swing = Math.sin(walkPhase) * 0.78 * stride;
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      leftArm.rotation.x = -swing * 0.85;
      rightArm.rotation.x = swing * 0.85;
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.12, 10, dt);
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.12, 10, dt);

      // Jaunty vertical bounce + slight forward lean
      bodyPivot.position.y = Math.abs(Math.sin(walkPhase)) * 0.095 * stride;
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0.085 * stride, 10, dt);
      bodyPivot.rotation.z = Math.cos(walkPhase) * 0.045 * stride;
      headGroup.rotation.z = -Math.cos(walkPhase) * 0.055 * stride;
    } else {
      // Peaceful breathing idle
      const breath = Math.sin(time * 2.1);
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, breath * 0.015, 8, dt);
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0, 8, dt);
      bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, 0, 8, dt);
      leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 10, dt);
      rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 10, dt);
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, 0, 10, dt);
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.09 + breath * 0.03, 8, dt);

      if (isWaving) {
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -2.55, 10, dt);
        rightArm.rotation.z = -0.35 + Math.sin(time * 10.5) * 0.28;
      } else {
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, 0, 10, dt);
        rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.09 - breath * 0.03, 8, dt);
      }

      headGroup.rotation.y = Math.sin(time * 0.65) * 0.14;
      headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, 0, 8, dt);
    }
  };

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    contactShadow,
    updateAnimation,
  };
}

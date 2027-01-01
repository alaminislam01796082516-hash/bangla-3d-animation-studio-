import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { ArticulatedCharacter, createCharacter } from './characters';

export interface SeatAnchor {
  index: number;
  position: THREE.Vector3; // local inside chassisGroup
}

export interface BusRig {
  root: THREE.Group; // Positioned at road plane (y = ground center, oriented along +Z)
  chassisGroup: THREE.Group; // Bounces, pitches, rolls on suspension
  wheelMeshes: THREE.Group[]; // [FL, FR, RL, RR]
  wheelSteerPivots: THREE.Group[]; // [FL, FR]
  steeringWheelGroup: THREE.Group;
  driver: ArticulatedCharacter;
  helper: ArticulatedCharacter;
  doorPivot: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  contactShadow: THREE.Mesh;
  speedNeedle: THREE.Mesh;
  rpmNeedle: THREE.Mesh;
  seatAnchors: SeatAnchor[];
  exhaustWorldOrigin: THREE.Object3D;
  doorOuterAnchorLocal: THREE.Vector3;
  doorStepLocal: THREE.Vector3;
  doorInsideAnchorLocal: THREE.Vector3;
  aisleEntryLocal: THREE.Vector3;
  cockpitEyeLocal: THREE.Vector3;
  setDoorOpenRatio: (ratio: number) => void;
  setSteeringVisual: (steerNormalized: number) => void;
  setLights: (headlightsOn: boolean, braking: boolean, nightBlend: number) => void;
}

/**
 * Vintage 1990s rural Bangladeshi bus "ইতিহাস পরিবহন".
 * Right-hand drive (driver at +X? Wait: bus faces +Z, right side when looking forward is -X!).
 * Let's keep coordinates crystal clear:
 *   Forward: +Z
 *   Up:      +Y
 *   Left:    +X (passenger folding door & left-hand traffic kerbside!)
 *   Right:   -X (driver seat & steering wheel — authentic Bangladesh RHD!)
 */
export function createItihashBus(textures: ProceduralTextureSet): BusRig {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const busLen = 10.2; // z: -5.1 .. +5.1
  const busWidth = 2.48; // x: -1.24 .. +1.24
  const floorY = 0.88; // cabin floor height above ground
  const roofY = 3.16;

  // Materials with realistic roughness/metalness contrast
  const sideBodyMat = new THREE.MeshStandardMaterial({
    map: textures.busSideMap,
    bumpMap: textures.busSideBump,
    bumpScale: 0.035,
    roughnessMap: textures.busSideRough,
    roughness: 0.86,
    metalness: 0.28,
  });

  const frontBodyMat = new THREE.MeshStandardMaterial({
    map: textures.busFrontMap,
    bumpMap: textures.rustMetalBump,
    bumpScale: 0.025,
    roughness: 0.78,
    metalness: 0.26,
  });

  const rearBodyMat = new THREE.MeshStandardMaterial({
    map: textures.busRearMap,
    bumpMap: textures.rustMetalBump,
    bumpScale: 0.025,
    roughness: 0.82,
    metalness: 0.24,
  });

  const rustMat = new THREE.MeshStandardMaterial({
    map: textures.rustMetalMap,
    bumpMap: textures.rustMetalBump,
    bumpScale: 0.04,
    roughnessMap: textures.rustMetalRough,
    roughness: 0.92,
    metalness: 0.42,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#252624',
    roughness: 0.68,
    metalness: 0.68,
  });

  const trimChromeMat = new THREE.MeshStandardMaterial({
    color: '#8f8b80',
    roughness: 0.42,
    metalness: 0.82,
  });

  const greenBodyMat = new THREE.MeshStandardMaterial({
    color: '#2a523f',
    roughness: 0.78,
    metalness: 0.22,
  });

  const interiorWallMat = new THREE.MeshStandardMaterial({
    color: '#6b6759',
    roughness: 0.9,
    metalness: 0.1,
  });

  const floorWoodMat = new THREE.MeshStandardMaterial({
    color: '#3c342b',
    roughness: 0.94,
    metalness: 0.05,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    map: textures.seatWovenMap,
    bumpMap: textures.seatWovenBump,
    bumpScale: 0.025,
    roughness: 0.82,
    metalness: 0.05,
  });

  // Cracked front windshield (layered transparent glass with scratches/fracture)
  const windshieldMat = new THREE.MeshPhysicalMaterial({
    map: textures.windshieldCrackMap,
    bumpMap: textures.windshieldCrackBump,
    bumpScale: 0.045,
    color: '#d8e4df',
    transparent: true,
    opacity: 0.84,
    roughness: 0.18,
    metalness: 0.05,
    clearcoat: 0.8,
    clearcoatRoughness: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const sideGlassMat = new THREE.MeshStandardMaterial({
    color: '#9db3ad',
    transparent: true,
    opacity: 0.28,
    roughness: 0.22,
    metalness: 0.15,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 1. CONTACT SHADOW (prevents floating appearance on kacha road)
  const shadowGeo = new THREE.PlaneGeometry(3.8, 12.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  // 2. UNDERCARRIAGE CHASSIS FRAME, AXLES & EXHAUST
  const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 9.6), rustMat);
  frameLeft.position.set(0.55, 0.66, 0);
  chassisGroup.add(frameLeft);

  const frameRight = frameLeft.clone();
  frameRight.position.x = -0.55;
  chassisGroup.add(frameRight);

  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(busWidth - 0.08, 0.16, busLen - 0.1), floorWoodMat);
  floorDeck.position.set(0, floorY, 0);
  floorDeck.receiveShadow = true;
  chassisGroup.add(floorDeck);

  // Front & rear axle housings
  for (const az of [3.05, -2.75]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.1, 10), darkMetalMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 0.5, az);
    chassisGroup.add(axle);

    const diff = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), rustMat);
    diff.position.set(0, 0.5, az);
    chassisGroup.add(diff);
  }

  // Fuel tank hanging under right side
  const fuelTank = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.42, 1.15), rustMat);
  fuelTank.position.set(-0.92, 0.6, 0.35);
  chassisGroup.add(fuelTank);

  // Exhaust pipe at rear left
  const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.2, 8), rustMat);
  exhaustPipe.rotation.x = Math.PI / 2;
  exhaustPipe.position.set(0.86, 0.56, -4.85);
  chassisGroup.add(exhaustPipe);

  const exhaustWorldOrigin = new THREE.Object3D();
  exhaustWorldOrigin.position.set(0.86, 0.56, -5.45);
  chassisGroup.add(exhaustWorldOrigin);

  // Mudflaps behind rear wheels
  const flapGeo = new THREE.BoxGeometry(0.46, 0.48, 0.04);
  for (const sx of [-1.02, 1.02]) {
    const flap = new THREE.Mesh(flapGeo, darkMetalMat);
    flap.position.set(sx, 0.42, -3.55);
    chassisGroup.add(flap);
  }

  // 3. LOWER BODY SHELL (with authentic doorway cutout on front-left +X)
  const lowerH = 1.08; // y: 0.96 .. 2.04
  const lowerY = floorY + 0.08 + lowerH / 2;

  // Right side full lower wall (-X, driver side)
  const rightLowerGeo = new THREE.PlaneGeometry(busLen, lowerH);
  rightLowerGeo.rotateY(-Math.PI / 2);
  const rightLowerOuter = new THREE.Mesh(rightLowerGeo, sideBodyMat);
  rightLowerOuter.position.set(-busWidth / 2 - 0.01, lowerY, 0);
  rightLowerOuter.castShadow = true;
  chassisGroup.add(rightLowerOuter);

  const rightLowerInner = new THREE.Mesh(new THREE.BoxGeometry(0.08, lowerH, busLen), interiorWallMat);
  rightLowerInner.position.set(-busWidth / 2 + 0.04, lowerY, 0);
  chassisGroup.add(rightLowerInner);

  // Left side lower wall (+X) — starts behind doorway (z: -5.1 .. +3.25)
  const leftMainLen = 8.35;
  const leftMainCenterZ = -5.1 + leftMainLen / 2;
  const leftLowerOuterGeo = new THREE.PlaneGeometry(leftMainLen, lowerH);
  leftLowerOuterGeo.rotateY(Math.PI / 2);
  const leftLowerOuter = new THREE.Mesh(leftLowerOuterGeo, sideBodyMat);
  leftLowerOuter.position.set(busWidth / 2 + 0.01, lowerY, leftMainCenterZ);
  leftLowerOuter.castShadow = true;
  chassisGroup.add(leftLowerOuter);

  const leftLowerInner = new THREE.Mesh(new THREE.BoxGeometry(0.08, lowerH, leftMainLen), interiorWallMat);
  leftLowerInner.position.set(busWidth / 2 - 0.04, lowerY, leftMainCenterZ);
  chassisGroup.add(leftLowerInner);

  // Short corner panel in front of doorway on left side (+X, z: +4.45 .. +5.1)
  const leftFrontStub = new THREE.Mesh(new THREE.BoxGeometry(0.09, lowerH, 0.65), greenBodyMat);
  leftFrontStub.position.set(busWidth / 2 - 0.04, lowerY, 4.78);
  chassisGroup.add(leftFrontStub);

  // Front skirt lower wall (+Z)
  const frontLower = new THREE.Mesh(new THREE.BoxGeometry(busWidth, lowerH, 0.14), frontBodyMat);
  frontLower.position.set(0, lowerY, busLen / 2 - 0.07);
  frontLower.castShadow = true;
  chassisGroup.add(frontLower);

  // Rear lower wall (-Z)
  const rearLower = new THREE.Mesh(new THREE.BoxGeometry(busWidth, lowerH + 0.95, 0.14), rearBodyMat);
  rearLower.position.set(0, lowerY + 0.47, -busLen / 2 + 0.07);
  rearLower.castShadow = true;
  chassisGroup.add(rearLower);

  // 4. FRONT FACE DETAILS: Grille, Twin Headlights, Bumper, License Plate
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.48, 0.08), darkMetalMat);
  grille.position.set(0, 1.38, busLen / 2 + 0.02);
  chassisGroup.add(grille);
  for (let gy = -0.16; gy <= 0.16; gy += 0.08) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.025, 0.05), trimChromeMat);
    bar.position.set(0, 1.38 + gy, busLen / 2 + 0.055);
    chassisGroup.add(bar);
  }

  const headlightGlassMat = new THREE.MeshStandardMaterial({
    color: '#fff5d4',
    emissive: '#f7d88b',
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.2,
  });
  const headlightHaloMat = new THREE.SpriteMaterial({
    map: textures.glowSpriteMap,
    color: '#ffebb0',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beamConeMat = new THREE.MeshBasicMaterial({
    map: textures.beamConeMap,
    color: '#ffebc0',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const groundPoolMat = new THREE.MeshBasicMaterial({
    map: textures.glowSpriteMap,
    color: '#ffe5a8',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Note: CylinderGeometry(top, bottom) rotated so narrow top (UV.y=1 -> flip via openEnded + rotateX(-PI/2) puts narrow end at -Z? Let's verify:
  // default Cylinder y=-h/2 (bottom, UV.y=0) to y=+h/2 (top, UV.y=1).
  // In canvas gradient, y=0 (top of canvas) = UV.y=1 in WebGL (flipY=true default) = bright lamp!
  // Rotating cylinder by -PI/2 around X moves +Y (UV.y=1, bright) to -Z and -Y (UV.y=0, dark) to +Z.
  // So rotating by +PI/2 around X moves +Y (bright) to +Z, OR keep narrow bright end at lamp (z=busLen/2+0.1) facing +Z:
  // topRadius = 0.18 (at y=+h/2, UV.y=1, bright), bottomRadius = 2.6 (at y=-h/2, UV.y=0, fade to 0).
  // RotateX(-Math.PI/2): +Y -> -Z (near lamp), -Y -> +Z (far ahead)!
  const beamConeGeo = new THREE.CylinderGeometry(0.18, 2.75, 24, 14, 1, true);
  beamConeGeo.translate(0, -12, 0);
  beamConeGeo.rotateX(-Math.PI / 2);

  const headlightBeams: THREE.Object3D[] = [];
  const headlightHalos: THREE.Sprite[] = [];

  for (const hx of [-0.9, 0.9]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.09, 14), rustMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(hx, 1.34, busLen / 2 + 0.03);
    chassisGroup.add(bezel);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 14), headlightGlassMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(hx, 1.34, busLen / 2 + 0.06);
    chassisGroup.add(lens);

    // Warm halo sprite
    const halo = new THREE.Sprite(headlightHaloMat);
    halo.position.set(hx, 1.34, busLen / 2 + 0.22);
    halo.scale.set(1.25, 1.25, 1);
    chassisGroup.add(halo);
    headlightHalos.push(halo);

    // Volumetric forward beam cone (slightly angled downward onto kacha road)
    const beam = new THREE.Mesh(beamConeGeo, beamConeMat);
    beam.position.set(hx, 1.28, busLen / 2 + 0.08);
    beam.rotation.x = 0.085;
    beam.renderOrder = 6;
    beam.visible = false;
    chassisGroup.add(beam);
    headlightBeams.push(beam);

    // Amber turn indicator
    const ind = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.09, 0.05),
      new THREE.MeshStandardMaterial({ color: '#d87b22', emissive: '#b55610', emissiveIntensity: 0.25, roughness: 0.3 })
    );
    ind.position.set(hx * 1.12, 1.56, busLen / 2 + 0.03);
    chassisGroup.add(ind);
  }

  // Soft stretched headlight illumination pool on the road surface ahead
  const poolGeo = new THREE.PlaneGeometry(7.2, 22);
  poolGeo.rotateX(-Math.PI / 2);
  const headlightGroundPool = new THREE.Mesh(poolGeo, groundPoolMat);
  headlightGroundPool.position.set(0, 0.09, busLen / 2 + 12.2);
  headlightGroundPool.renderOrder = 3;
  headlightGroundPool.visible = false;
  root.add(headlightGroundPool);

  // Real SpotLight mounted at front grille to illuminate kacha road, potholes & passengers at night
  const headlightSpot = new THREE.SpotLight('#ffe7b0', 0, 62, 0.48, 0.68, 1.25);
  headlightSpot.position.set(0, 1.55, busLen / 2 + 0.2);
  headlightSpot.target.position.set(0, 0.0, busLen / 2 + 24);
  headlightSpot.castShadow = false;
  chassisGroup.add(headlightSpot);
  chassisGroup.add(headlightSpot.target);

  // Heavy weathered front & rear bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(busWidth + 0.16, 0.26, 0.26), rustMat);
  frontBumper.position.set(0, 0.92, busLen / 2 + 0.11);
  frontBumper.castShadow = true;
  chassisGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(busWidth + 0.14, 0.24, 0.24), rustMat);
  rearBumper.position.set(0, 0.92, -busLen / 2 - 0.1);
  chassisGroup.add(rearBumper);

  // Tail / Brake lights with reactive bright red emissive + subtle additive glow halo
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#a82b24',
    emissive: '#ff2419',
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });
  const brakeGlowMat = new THREE.SpriteMaterial({
    map: textures.glowSpriteMap,
    color: '#ff3024',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const brakeHalos: THREE.Sprite[] = [];
  for (const tx of [-0.95, 0.95]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.06), tailMat);
    tl.position.set(tx, 1.24, -busLen / 2 - 0.02);
    chassisGroup.add(tl);

    const bHalo = new THREE.Sprite(brakeGlowMat);
    bHalo.position.set(tx, 1.24, -busLen / 2 - 0.22);
    bHalo.scale.set(1.35, 0.95, 1);
    chassisGroup.add(bHalo);
    brakeHalos.push(bHalo);
  }

  // License plates (front & rear)
  const plateMat = new THREE.MeshStandardMaterial({ map: textures.licensePlateMap, roughness: 0.65, metalness: 0.3 });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.2), plateMat);
  frontPlate.position.set(0, 0.92, busLen / 2 + 0.25);
  chassisGroup.add(frontPlate);

  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.2), plateMat);
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(0, 0.92, -busLen / 2 - 0.23);
  chassisGroup.add(rearPlate);

  // 5. WINDOW PILLARS, GLASS, CRACKED FRONT WINDSHIELD & HEADER
  const winBottom = 2.04;
  const winTop = 2.98;
  const winH = winTop - winBottom;
  const winMid = (winBottom + winTop) / 2;

  // Front A-pillars & center divider
  for (const px of [-busWidth / 2 + 0.07, 0, busWidth / 2 - 0.07]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(px === 0 ? 0.08 : 0.14, winH + 0.08, 0.14), rustMat);
    pillar.position.set(px, winMid, busLen / 2 - 0.07);
    pillar.castShadow = true;
    chassisGroup.add(pillar);
  }

  // Cracked front windshield (facing +Z, seen from both cockpit and outside)
  const frontWindshield = new THREE.Mesh(new THREE.PlaneGeometry(busWidth - 0.22, winH), windshieldMat);
  frontWindshield.position.set(0, winMid, busLen / 2 - 0.04);
  frontWindshield.renderOrder = 5;
  chassisGroup.add(frontWindshield);

  // Wipers
  const makeWiper = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, winBottom + 0.04, busLen / 2 + 0.03);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.62, 0.02), darkMetalMat);
    arm.position.y = 0.31;
    pivot.add(arm);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.025), darkMetalMat);
    blade.position.y = 0.44;
    pivot.add(blade);
    chassisGroup.add(pivot);
    return pivot;
  };
  const wiperLeft = makeWiper(0.56);
  const wiperRight = makeWiper(-0.56);

  // Side window pillars
  for (let pz = -4.95; pz <= 3.25; pz += 1.36) {
    // Right side pillars (-X)
    const pR = new THREE.Mesh(new THREE.BoxGeometry(0.1, winH, 0.1), greenBodyMat);
    pR.position.set(-busWidth / 2 + 0.05, winMid, pz);
    chassisGroup.add(pR);

    // Left side pillars (+X)
    const pL = pR.clone();
    pL.position.x = busWidth / 2 - 0.05;
    chassisGroup.add(pL);
  }
  // Extra right-side front window pillar
  const pRFront = new THREE.Mesh(new THREE.BoxGeometry(0.1, winH, 0.1), greenBodyMat);
  pRFront.position.set(-busWidth / 2 + 0.05, winMid, 4.4);
  chassisGroup.add(pRFront);

  // Side window glass bands
  const glassRight = new THREE.Mesh(new THREE.PlaneGeometry(busLen - 0.4, winH - 0.08), sideGlassMat);
  glassRight.rotation.y = -Math.PI / 2;
  glassRight.position.set(-busWidth / 2 + 0.04, winMid, 0);
  chassisGroup.add(glassRight);

  const glassLeft = new THREE.Mesh(new THREE.PlaneGeometry(leftMainLen - 0.1, winH - 0.08), sideGlassMat);
  glassLeft.rotation.y = Math.PI / 2;
  glassLeft.position.set(busWidth / 2 - 0.04, winMid, leftMainCenterZ);
  chassisGroup.add(glassLeft);

  // Side upper header bands
  const rightHeader = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, busLen), greenBodyMat);
  rightHeader.position.set(-busWidth / 2 + 0.06, 3.06, 0);
  chassisGroup.add(rightHeader);

  const leftHeader = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, busLen), greenBodyMat);
  leftHeader.position.set(busWidth / 2 - 0.06, 3.06, 0);
  chassisGroup.add(leftHeader);

  // Front header + Destination signboard ("ঢাকা → দিনাজপুর")
  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(busWidth, 0.28, 0.16), greenBodyMat);
  frontHeader.position.set(0, 3.08, busLen / 2 - 0.08);
  chassisGroup.add(frontHeader);

  const destSignMat = new THREE.MeshStandardMaterial({
    map: textures.destinationBoardMap,
    roughness: 0.65,
    emissive: '#f5d285',
    emissiveMap: textures.destinationBoardMap,
    emissiveIntensity: 0.18,
  });
  const destSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.72, 0.28),
    destSignMat
  );
  destSign.position.set(0, 3.1, busLen / 2 + 0.02);
  chassisGroup.add(destSign);

  // Rear window frame
  const rearWinGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.7), sideGlassMat);
  rearWinGlass.rotation.y = Math.PI;
  rearWinGlass.position.set(0, 2.52, -busLen / 2 - 0.01);
  chassisGroup.add(rearWinGlass);

  // 6. ROOF, ROOF LUGGAGE RACK, SPARE TIRE, BURLAP SACKS & REAR LADDER
  const roofMain = new THREE.Mesh(new THREE.BoxGeometry(busWidth + 0.06, 0.18, busLen + 0.04), rustMat);
  roofMain.position.set(0, roofY + 0.04, 0);
  roofMain.castShadow = true;
  roofMain.receiveShadow = true;
  chassisGroup.add(roofMain);

  const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(busWidth - 0.34, 0.12, busLen - 0.32), greenBodyMat);
  roofCrown.position.set(0, roofY + 0.14, 0);
  chassisGroup.add(roofCrown);

  // Luggage rack rails
  const rackY = roofY + 0.38;
  for (const sx of [-0.98, 0.98]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 6.8, 6), rustMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(sx, rackY, -1.0);
    chassisGroup.add(rail);
  }
  for (const sz of [-4.4, 2.4]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 6), rustMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, rackY, sz);
    chassisGroup.add(bar);
  }

  // Tied burlap sacks & vintage trunk on roof
  const sackMat = new THREE.MeshStandardMaterial({ color: '#9c8057', roughness: 0.96 });
  const sack1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 1.35), sackMat);
  sack1.position.set(-0.35, roofY + 0.36, -1.8);
  sack1.castShadow = true;
  chassisGroup.add(sack1);

  const sack2 = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.34, 1.1), new THREE.MeshStandardMaterial({ color: '#8a6943', roughness: 0.95 }));
  sack2.position.set(0.42, roofY + 0.34, -0.4);
  sack2.rotation.y = 0.14;
  chassisGroup.add(sack2);

  const blueTarpBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.44, 1.48),
    new THREE.MeshStandardMaterial({ color: '#335d82', roughness: 0.78 })
  );
  blueTarpBox.position.set(0.08, roofY + 0.4, -3.2);
  chassisGroup.add(blueTarpBox);

  // Rear iron ladder to roof
  for (const lx of [0.68, 0.98]) {
    const sideRail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.35, 6), rustMat);
    sideRail.position.set(lx, 2.1, -busLen / 2 - 0.12);
    chassisGroup.add(sideRail);
  }
  for (let ly = 1.15; ly <= 3.1; ly += 0.34) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 6), rustMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0.83, ly, -busLen / 2 - 0.12);
    chassisGroup.add(rung);
  }

  // Side rear-view mirrors on bent steel arms
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 6), darkMetalMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(side * (busWidth / 2 + 0.2), 2.52, busLen / 2 - 0.24);
    chassisGroup.add(arm);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.18), darkMetalMat);
    mirror.position.set(side * (busWidth / 2 + 0.4), 2.38, busLen / 2 - 0.24);
    chassisGroup.add(mirror);
  }

  // 7. ARTICULATED FOLDING PASSENGER DOOR (+X front left, z: 3.25 .. 4.45)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(busWidth / 2 - 0.02, floorY, 4.42);
  chassisGroup.add(doorPivot);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.02, 1.12), rustMat);
  doorPanel.position.set(0, 1.01, -0.56);
  doorPivot.add(doorPanel);

  const doorWin = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.78), sideGlassMat);
  doorWin.rotation.y = Math.PI / 2;
  doorWin.position.set(0.04, 1.44, -0.56);
  doorPivot.add(doorWin);

  // Brass doorway grab pole for helper
  const grabPole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.98, 8), trimChromeMat);
  grabPole.position.set(busWidth / 2 - 0.22, floorY + 0.99, 3.38);
  chassisGroup.add(grabPole);

  // Door step
  const doorStep = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 1.15), rustMat);
  doorStep.position.set(busWidth / 2 - 0.1, floorY - 0.28, 3.85);
  chassisGroup.add(doorStep);

  // 8. 4 WHEELS WITH GROOVED TREAD TIRES & RUSTED STEEL RIMS
  const wheelTireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTreadMap,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.055,
    roughness: 0.92,
    metalness: 0.04,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: '#2b2824',
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#6b4f3a',
    roughness: 0.65,
    metalness: 0.58,
  });

  const wheelRadius = 0.52;
  const wheelWidth = 0.34;
  const wheelSpecs: Array<[number, number, boolean]> = [
    [1.12, 3.05, true],   // FL
    [-1.12, 3.05, true],  // FR
    [1.12, -2.75, false], // RL
    [-1.12, -2.75, false],// RR
  ];

  const wheelMeshes: THREE.Group[] = [];
  const wheelSteerPivots: THREE.Group[] = [];

  for (const [wx, wz, isFront] of wheelSpecs) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wheelRadius, wz);
    root.add(steerPivot);
    if (isFront) wheelSteerPivots.push(steerPivot);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    // Grooved cylinder tire
    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24, 1, true);
    tireGeo.rotateZ(Math.PI / 2);
    const tireTread = new THREE.Mesh(tireGeo, wheelTireMat);
    tireTread.castShadow = true;
    spinGroup.add(tireTread);

    // Tire sidewalls
    const wallGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth - 0.02, 24);
    wallGeo.rotateZ(Math.PI / 2);
    const wall = new THREE.Mesh(wallGeo, sidewallMat);
    spinGroup.add(wall);

    // Rusted steel wheel rim & lug bolts
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, wheelWidth + 0.03, 14), rimMat);
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, wheelWidth + 0.11, 10), darkMetalMat);
    hub.rotation.z = Math.PI / 2;
    spinGroup.add(hub);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, wheelWidth + 0.06, 6), trimChromeMat);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(0, Math.sin(a) * 0.19, Math.cos(a) * 0.19);
      spinGroup.add(lug);
    }

    wheelMeshes.push(spinGroup);
  }

  // 9. INTERIOR COCKPIT: RHD Dashboard, Analog Gauges, Steering Wheel, Engine Hump
  const dash = new THREE.Mesh(new THREE.BoxGeometry(busWidth - 0.2, 0.62, 0.56), darkMetalMat);
  dash.position.set(0, floorY + 0.72, busLen / 2 - 0.42);
  chassisGroup.add(dash);

  const engineHump = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 1.38), rustMat);
  engineHump.position.set(0.05, floorY + 0.26, 4.1);
  chassisGroup.add(engineHump);

  // Dashboard instrument cluster (right side = -X)
  const gaugePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.18),
    new THREE.MeshBasicMaterial({ map: textures.dashboardGaugeMap })
  );
  gaugePlane.rotation.y = Math.PI;
  gaugePlane.rotation.x = -0.35;
  gaugePlane.position.set(-0.62, floorY + 1.01, busLen / 2 - 0.68);
  chassisGroup.add(gaugePlane);

  const needleMat = new THREE.MeshBasicMaterial({ color: '#ff5238' });
  const speedNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.068, 0.01), needleMat);
  speedNeedle.position.set(-0.48, floorY + 1.01, busLen / 2 - 0.695);
  chassisGroup.add(speedNeedle);

  const rpmNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.068, 0.01), needleMat);
  rpmNeedle.position.set(-0.62, floorY + 1.01, busLen / 2 - 0.695);
  chassisGroup.add(rpmNeedle);

  // Gear shifter lever
  const gearStick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.72, 6), darkMetalMat);
  gearStick.position.set(-0.22, floorY + 0.45, 4.15);
  gearStick.rotation.z = -0.15;
  chassisGroup.add(gearStick);
  const gearKnob = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), new THREE.MeshStandardMaterial({ color: '#8b2f24', roughness: 0.4 }));
  gearKnob.position.set(-0.17, floorY + 0.8, 4.15);
  chassisGroup.add(gearKnob);

  // RHD Steering Column & Wheel (-X = right side when facing +Z)
  const steeringCol = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.78, 8), darkMetalMat);
  steeringCol.position.set(-0.68, floorY + 0.84, 4.34);
  steeringCol.rotation.x = 0.62;
  chassisGroup.add(steeringCol);

  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(-0.68, floorY + 1.12, 4.02);
  steeringWheelGroup.rotation.x = 0.62;
  chassisGroup.add(steeringWheelGroup);

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.026, 8, 22), darkMetalMat);
  steeringWheelGroup.add(wheelRim);

  const hornHub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 12), rustMat);
  hornHub.rotation.x = Math.PI / 2;
  steeringWheelGroup.add(hornHub);

  for (const angle of [0, Math.PI, -Math.PI / 2]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.02), darkMetalMat);
    spoke.rotation.z = angle;
    spoke.position.set(Math.sin(angle) * 0.11, -Math.cos(angle) * 0.11, 0);
    steeringWheelGroup.add(spoke);
  }

  // Hanging marigold garland / amulet charm on upper windshield center
  const charmMat = new THREE.MeshStandardMaterial({ color: '#e59a28', roughness: 0.85 });
  const charm = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12), charmMat);
  charm.position.set(-0.18, 2.74, busLen / 2 - 0.18);
  chassisGroup.add(charm);

  // Overhead interior grab rails
  for (const rx of [-0.45, 0.45]) {
    const overheadRail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 8.2, 6), trimChromeMat);
    overheadRail.rotation.x = Math.PI / 2;
    overheadRail.position.set(rx, floorY + 1.98, -0.5);
    chassisGroup.add(overheadRail);
  }

  // Minimal warm interior dome lantern bulb + subtle cabin PointLight for night readability
  const cabinBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffdf9e',
    emissive: '#ffaa44',
    emissiveIntensity: 0.1,
    roughness: 0.3,
  });
  for (const bz of [3.55, 0.5, -2.5]) {
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.16), cabinBulbMat);
    bulb.position.set(0, floorY + 2.22, bz);
    chassisGroup.add(bulb);
  }
  const cabinLight = new THREE.PointLight('#ffb966', 0, 9.5, 1.4);
  cabinLight.position.set(0, floorY + 1.95, 2.2);
  chassisGroup.add(cabinLight);

  // 10. 35 PASSENGER SEATS (2+2 rows + rear bench)
  const seatAnchors: SeatAnchor[] = [];
  const rowZPositions = [2.6, 1.72, 0.84, -0.04, -0.92, -1.8, -2.68, -3.56]; // 8 rows × 4 = 32 seats
  const seatXPositions = [-0.88, -0.44, 0.44, 0.88];

  const makeSeat = (x: number, z: number, width = 0.4) => {
    const g = new THREE.Group();
    g.position.set(x, floorY + 0.08, z);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, 0.42), seatMat);
    cushion.position.y = 0.42;
    g.add(cushion);

    const back = new THREE.Mesh(new THREE.BoxGeometry(width, 0.56, 0.08), seatMat);
    back.position.set(0, 0.72, -0.19);
    back.rotation.x = -0.1;
    g.add(back);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.4, 0.06), darkMetalMat);
    leg.position.set(0, 0.2, 0);
    g.add(leg);

    chassisGroup.add(g);
    seatAnchors.push({
      index: seatAnchors.length,
      position: new THREE.Vector3(x, floorY + 0.08, z),
    });
  };

  for (const rz of rowZPositions) {
    for (const sx of seatXPositions) {
      makeSeat(sx, rz, 0.41);
    }
  }
  // 3 extra seats on back bench (total 35 capacity!)
  for (const bx of [-0.72, 0, 0.72]) {
    makeSeat(bx, -4.46, 0.46);
  }

  // Driver seat (-X = right side, facing +Z)
  const driverSeatBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), seatMat);
  driverSeatBase.position.set(-0.68, floorY + 0.3, 3.48);
  chassisGroup.add(driverSeatBase);
  const driverSeatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.09), seatMat);
  driverSeatBack.position.set(-0.68, floorY + 0.78, 3.24);
  chassisGroup.add(driverSeatBack);

  // 11. ANIMATED DRIVER (hands grip & rotate in sync with steering wheel!)
  const driver = createCharacter({
    seed: 101,
    lungiMaps: textures.lungiMaps,
    isDriver: true,
  });
  driver.group.position.set(-0.68, floorY + 0.14, 3.46);
  driver.poseSit();
  chassisGroup.add(driver.group);

  // 12. ANIMATED HELPER (standing beside doorway behind threshold so passengers never clip him)
  const helper = createCharacter({
    seed: 202,
    lungiMaps: textures.lungiMaps,
    isHelper: true,
    lungiIndex: 1,
  });
  helper.group.position.set(0.84, floorY + 0.06, 3.40);
  helper.group.rotation.y = Math.PI * 0.42; // angled toward open doorway
  helper.poseStand();
  chassisGroup.add(helper.group);

  // Visual helpers for door & steering-hand sync
  const setDoorOpenRatio = (ratio: number) => {
    const r = Math.max(0, Math.min(1, ratio));
    doorPivot.rotation.y = r * (Math.PI * 0.58);
  };

  const setSteeringVisual = (steerNormalized: number) => {
    // Steer -1 = left (+rotation around wheel axis), +1 = right
    const wheelRot = steerNormalized * 1.65;
    steeringWheelGroup.rotation.z = -wheelRot;

    // Front wheels turn realistically
    for (const pivot of wheelSteerPivots) {
      pivot.rotation.y = -steerNormalized * 0.44;
    }

    // Sync driver hands & shoulders smoothly to steering wheel rotation!
    const armShift = Math.sin(wheelRot) * 0.28;
    const armLift = (1 - Math.cos(wheelRot)) * 0.12;
    driver.leftArmPivot.rotation.set(-0.92 + armShift * 0.65, 0.15, 0.18 + armLift * 0.4);
    driver.rightArmPivot.rotation.set(-0.92 - armShift * 0.65, -0.15, -0.18 - armLift * 0.4);
    driver.leftForearmPivot.rotation.set(-0.42 - Math.abs(armShift) * 0.25, 0, -wheelRot * 0.14);
    driver.rightForearmPivot.rotation.set(-0.42 - Math.abs(armShift) * 0.25, 0, -wheelRot * 0.14);
    driver.head.rotation.y = -steerNormalized * 0.22;
  };

  const setLights = (headlightsOn: boolean, braking: boolean, nightBlend: number) => {
    const n = THREE.MathUtils.clamp(nightBlend, 0, 1);

    // Front headlights, halos, volumetric beam cones & real SpotLight
    headlightGlassMat.emissiveIntensity = headlightsOn ? 2.6 + n * 1.4 : 0.25;
    headlightHaloMat.opacity = headlightsOn ? 0.32 + n * 0.55 : 0;
    beamConeMat.opacity = headlightsOn ? 0.08 + n * 0.22 : 0;
    groundPoolMat.opacity = headlightsOn ? 0.07 + n * 0.28 : 0;
    headlightSpot.intensity = headlightsOn ? (6.5 + n * 28.0) : 0;

    for (const h of headlightHalos) h.visible = headlightsOn;
    for (const b of headlightBeams) b.visible = headlightsOn;
    headlightGroundPool.visible = headlightsOn;

    // Bright red brake lights + subtle red glow whenever braking or stopped
    if (braking) {
      tailMat.emissiveIntensity = 3.2 + n * 1.2;
      brakeGlowMat.opacity = 0.42 + n * 0.48;
      for (const s of brakeHalos) {
        s.visible = true;
        s.scale.set(1.55, 1.15, 1);
      }
    } else if (headlightsOn) {
      tailMat.emissiveIntensity = 0.95 + n * 0.65;
      brakeGlowMat.opacity = 0.14 + n * 0.24;
      for (const s of brakeHalos) {
        s.visible = true;
        s.scale.set(0.95, 0.72, 1);
      }
    } else {
      tailMat.emissiveIntensity = 0.15;
      brakeGlowMat.opacity = 0;
      for (const s of brakeHalos) s.visible = false;
    }

    // Minimal warm interior lantern light + glowing destination board at night
    cabinLight.intensity = n * 4.8;
    cabinBulbMat.emissiveIntensity = 0.12 + n * 1.85;
    destSignMat.emissiveIntensity = 0.16 + n * 0.95;
  };

  setSteeringVisual(0);
  setLights(false, true, 0);

  return {
    root,
    chassisGroup,
    wheelMeshes,
    wheelSteerPivots,
    steeringWheelGroup,
    driver,
    helper,
    doorPivot,
    wiperLeft,
    wiperRight,
    contactShadow,
    speedNeedle,
    rpmNeedle,
    seatAnchors,
    exhaustWorldOrigin,
    doorOuterAnchorLocal: new THREE.Vector3(busWidth / 2 + 0.72, 0.0, 3.92),
    doorStepLocal: new THREE.Vector3(busWidth / 2 + 0.04, floorY - 0.22, 3.92),
    doorInsideAnchorLocal: new THREE.Vector3(0.76, floorY + 0.08, 3.92),
    aisleEntryLocal: new THREE.Vector3(0.0, floorY + 0.08, 3.10),
    cockpitEyeLocal: new THREE.Vector3(-0.68, floorY + 1.38, 3.68),
    setDoorOpenRatio,
    setSteeringVisual,
    setLights,
  };
}

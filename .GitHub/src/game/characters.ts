import * as THREE from 'three';

export type FaceExpression = 'neutral' | 'urgent' | 'shocked';

export interface ArticulatedCharacter {
  group: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  lungiSkirt: THREE.Mesh;
  cupMesh?: THREE.Mesh;
  poseWalk: (phase: number, amplitude?: number) => void;
  poseSit: () => void;
  poseStand: () => void;
  setExpression: (expr: FaceExpression) => void;
}

const SKIN_TONES = ['#7e5238', '#8c5d40', '#6d442d', '#986a4c', '#744931'];
const SHIRT_COLORS = [
  '#cfd4ce', '#6c8799', '#9c6e4b', '#5d7c5f', '#a65d4f',
  '#7b6d8a', '#b8a06d', '#4f6270', '#8d867a', '#b37a57',
];
const CHILD_SHIRTS = ['#c95142', '#3a78a8', '#d69e36', '#4c8f59', '#d46b3b'];

function makeLimbMat(color: string, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.0 });
}

// Shared cached face textures & lightweight geometries (reused across all 100+ humans for smooth mobile FPS!)
const _faceTexCache = new Map<string, THREE.CanvasTexture>();
let _sharedFaceShellGeo: THREE.SphereGeometry | null = null;
let _sharedNoseGeo: THREE.CylinderGeometry | null = null;

function getSharedFaceShellGeo(): THREE.SphereGeometry {
  if (!_sharedFaceShellGeo) {
    // Curved front patch wrapping cleanly over +Z face of skull (phi = PI/2 is +Z in Three.js SphereGeometry)
    _sharedFaceShellGeo = new THREE.SphereGeometry(
      0.1215,
      10,
      8,
      Math.PI * 0.5 - 0.84,
      1.68,
      Math.PI * 0.28,
      Math.PI * 0.46
    );
    _sharedFaceShellGeo.scale(0.95, 1.08, 0.98);
  }
  return _sharedFaceShellGeo;
}

function getSharedNoseGeo(): THREE.CylinderGeometry {
  if (!_sharedNoseGeo) {
    // Subtle sculpted 3D nose ridge
    _sharedNoseGeo = new THREE.CylinderGeometry(0.0085, 0.017, 0.042, 6);
  }
  return _sharedNoseGeo;
}

function getFaceTexture(
  expression: FaceExpression,
  hasMustache: boolean,
  isElder: boolean,
  isChild: boolean
): THREE.CanvasTexture {
  const key = `${expression}_${hasMustache ? 1 : 0}_${isElder ? 1 : 0}_${isChild ? 1 : 0}`;
  const cached = _faceTexCache.get(key);
  if (cached) return cached;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const browColor = isElder ? '#dad6cd' : '#1b1410';
  const eyeLeftX = 43;
  const eyeRightX = 85;
  const eyeY = isChild ? 50 : 48;
  const eyeRx = isChild ? 10.5 : 9.2;
  const eyeRy = expression === 'shocked' ? (isChild ? 9.2 : 8.2) : expression === 'urgent' ? 5.6 : isChild ? 7.6 : 6.4;

  // Subtle warm cheek tint (especially natural on children & elders)
  ctx.fillStyle = isChild ? 'rgba(220, 96, 84, 0.16)' : 'rgba(130, 62, 42, 0.09)';
  ctx.beginPath();
  ctx.ellipse(30, 74, 13, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(98, 74, 13, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle nose-bridge shading line (pairs seamlessly with 3D nose mesh!)
  ctx.fillStyle = 'rgba(28, 16, 10, 0.22)';
  ctx.beginPath();
  ctx.ellipse(64, 71, 8.5, 4.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows (expression-driven tilt & height!)
  ctx.strokeStyle = browColor;
  ctx.lineWidth = isChild ? 3.8 : 4.8;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const cx = side === -1 ? eyeLeftX : eyeRightX;
    ctx.beginPath();
    if (expression === 'urgent') {
      // Furrowed angry/impatient brows angled inward downward
      ctx.moveTo(cx - side * 12, eyeY - 12);
      ctx.quadraticCurveTo(cx, eyeY - 16, cx + side * 11, eyeY - 21);
    } else if (expression === 'shocked') {
      // Raised arched startled brows
      ctx.moveTo(cx - 12, eyeY - 21);
      ctx.quadraticCurveTo(cx, eyeY - 29, cx + 12, eyeY - 21);
    } else {
      // Calm natural brows
      ctx.moveTo(cx - 12, eyeY - 15);
      ctx.quadraticCurveTo(cx, eyeY - 19, cx + 12, eyeY - 14);
    }
    ctx.stroke();
  }

  // Eyes: crisp sclera, dark-brown iris, black pupil, specular catchlight
  for (const cx of [eyeLeftX, eyeRightX]) {
    // Upper lash shadow rim
    ctx.fillStyle = 'rgba(20, 13, 10, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, eyeY - 1, eyeRx + 1.5, eyeRy + 1.6, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Sclera (white of eye)
    ctx.fillStyle = '#f5f2eb';
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iris
    const irisR = expression === 'shocked' ? 4.0 : isChild ? 5.2 : 4.6;
    ctx.fillStyle = '#3b2416';
    ctx.beginPath();
    ctx.arc(cx, eyeY + 0.3, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    const pupilR = expression === 'shocked' ? 2.1 : 2.6;
    ctx.fillStyle = '#120c09';
    ctx.beginPath();
    ctx.arc(cx, eyeY + 0.3, pupilR, 0, Math.PI * 2);
    ctx.fill();

    // Specular catchlight dot (makes close-ups look alive!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(cx - 1.6, eyeY - 1.5, 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Thin dark outline around upper lid
    ctx.strokeStyle = '#1d1410';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, eyeRx, eyeRy, 0, Math.PI * 1.04, Math.PI * 1.96);
    ctx.stroke();
  }

  // Optional Bengali-style mustache (adults only)
  if (hasMustache && !isChild) {
    ctx.fillStyle = browColor;
    ctx.beginPath();
    ctx.moveTo(64, 80);
    ctx.quadraticCurveTo(50, 77, 42, 87);
    ctx.quadraticCurveTo(52, 84, 64, 85);
    ctx.quadraticCurveTo(76, 84, 86, 87);
    ctx.quadraticCurveTo(78, 77, 64, 80);
    ctx.closePath();
    ctx.fill();
  }

  // Dynamic mouth expression
  const mouthY = hasMustache && !isChild ? 97 : 94;
  if (expression === 'urgent') {
    // Tense shouting / impatient mouth
    ctx.fillStyle = '#381512';
    ctx.beginPath();
    ctx.ellipse(64, mouthY + 2, 13, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle upper tooth line
    ctx.fillStyle = '#efe8da';
    ctx.fillRect(54, mouthY - 3.2, 20, 3.2);
    ctx.strokeStyle = '#6e2e24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(64, mouthY + 2, 13, 6.8, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (expression === 'shocked') {
    // Startled open "O" gasp mouth on hard bumps/impacts!
    ctx.fillStyle = '#361310';
    ctx.beginPath();
    ctx.ellipse(64, mouthY + 2, 8.8, 10.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#733228';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(64, mouthY + 2, 8.8, 10.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Calm natural closed mouth / subtle warm curve
    ctx.strokeStyle = 'rgba(72, 28, 22, 0.9)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(51, mouthY);
    ctx.quadraticCurveTo(64, mouthY + (isChild ? 6.5 : 4.2), 77, mouthY);
    ctx.stroke();
    // Subtle lower lip shadow
    ctx.strokeStyle = 'rgba(130, 56, 42, 0.35)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(56, mouthY + 4.5);
    ctx.quadraticCurveTo(64, mouthY + 6.5, 72, mouthY + 4.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _faceTexCache.set(key, tex);
  return tex;
}

/**
 * Multi-part articulated rural Bangladeshi character.
 * Bottom-center pivot sits cleanly at y = 0 (sandal soles on ground).
 */
export function createCharacter(options: {
  seed: number;
  lungiMaps: THREE.CanvasTexture[];
  isDriver?: boolean;
  isHelper?: boolean;
  isElder?: boolean;
  isTeaMaker?: boolean;
  isChild?: boolean;
  shirtColor?: string;
  lungiIndex?: number;
  hasCup?: boolean;
}): ArticulatedCharacter {
  const {
    seed,
    lungiMaps,
    isDriver = false,
    isHelper = false,
    isElder = false,
    isTeaMaker = false,
    isChild = false,
    hasCup = false,
  } = options;

  const s = Math.abs(Math.floor(seed * 9301 + 49297)) % 233280;
  const r = (offset: number) => ((s + offset * 7919) % 1000) / 1000;

  const scale = isChild ? 0.66 + r(1) * 0.08 : 0.95 + r(1) * 0.09;
  const skinColor = SKIN_TONES[Math.floor(r(2) * SKIN_TONES.length)];
  const shirtHex =
    options.shirtColor ??
    (isDriver
      ? '#4e6f8c'
      : isHelper
        ? '#9d4d3a'
        : isTeaMaker
          ? '#d6ccb4'
          : isChild
            ? CHILD_SHIRTS[Math.floor(r(3) * CHILD_SHIRTS.length)]
            : SHIRT_COLORS[Math.floor(r(3) * SHIRT_COLORS.length)]);
  const lungiTex = lungiMaps[(options.lungiIndex ?? Math.floor(r(4) * lungiMaps.length)) % lungiMaps.length];

  const skinMat = makeLimbMat(skinColor, 0.78);
  const shirtMat = makeLimbMat(shirtHex, 0.9);
  const lungiMat = new THREE.MeshStandardMaterial({
    map: lungiTex,
    roughness: 0.92,
    metalness: 0.0,
  });
  const hairMat = makeLimbMat(isElder ? '#d2d0c8' : '#1b1714', 0.88);
  const sandalMat = makeLimbMat('#35291e', 0.92);

  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.88; // hip height
  group.add(body);

  // Torso (slightly tapered vintage shirt / panjabi)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.21), shirtMat);
  torso.position.y = 0.26;
  torso.castShadow = true;
  body.add(torso);

  // Shirt collar detail
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.06, 8), shirtMat);
  collar.position.y = 0.52;
  body.add(collar);

  // Gamcha (traditional towel) draped over shoulder for driver/helper/tea maker
  if (isDriver || isHelper || isTeaMaker) {
    const gamchaMat = makeLimbMat(isDriver ? '#b83c2f' : '#c95b2b', 0.94);
    const gamcha = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.23), gamchaMat);
    gamcha.position.set(isDriver ? -0.13 : 0.13, 0.34, 0.0);
    body.add(gamcha);
  }

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0);
  body.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.08, 8), skinMat);
  neck.position.y = 0.02;
  head.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), skinMat);
  skull.scale.set(0.95, 1.08, 0.98);
  skull.position.y = 0.145;
  skull.castShadow = true;
  head.add(skull);

  // Hair or traditional white prayer cap (টুপি) for some elders
  const wearTupi = isElder && r(5) > 0.35;
  if (wearTupi) {
    const tupi = new THREE.Mesh(
      new THREE.CylinderGeometry(0.106, 0.112, 0.075, 12),
      makeLimbMat('#e8e4d8', 0.92)
    );
    tupi.position.y = 0.232;
    head.add(tupi);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hair.position.set(0, 0.162, -0.015);
    hair.rotation.x = -0.18; // tilt back slightly so forehead & eyebrows stay cleanly visible
    head.add(hair);
  }

  // Crisp procedural Canvas face overlay (eyebrows, eyes, optional mustache, dynamic mouth expressions)
  const hasMustache = !isChild && (isDriver || isElder ? r(6) > 0.35 : r(6) > 0.52);
  const faceMat = new THREE.MeshStandardMaterial({
    map: getFaceTexture('neutral', hasMustache, isElder, isChild),
    transparent: true,
    depthWrite: false,
    roughness: 0.65,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const faceOverlay = new THREE.Mesh(getSharedFaceShellGeo(), faceMat);
  faceOverlay.position.y = 0.145;
  head.add(faceOverlay);

  // Subtle sculpted 3D nose mesh aligned cleanly between eyes & mouth
  const nose = new THREE.Mesh(getSharedNoseGeo(), skinMat);
  nose.position.set(0, 0.135, 0.117);
  nose.rotation.x = -0.26;
  head.add(nose);

  // Subtle beard for elders (lowered neatly under mouth so lips & mustache stay clearly readable)
  if (isElder) {
    const beard = new THREE.Mesh(
      new THREE.BoxGeometry(0.108, 0.068, 0.055),
      makeLimbMat('#d5d1c7', 0.94)
    );
    beard.position.set(0, 0.058, 0.072);
    head.add(beard);
  }

  let currentExpr: FaceExpression = 'neutral';
  const setExpression = (expr: FaceExpression) => {
    if (currentExpr === expr) return;
    currentExpr = expr;
    faceMat.map = getFaceTexture(expr, hasMustache, isElder, isChild);
    faceMat.needsUpdate = true;
  };

  // Arms
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.225, 0.45, 0);
    body.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.28, 8), shirtMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.032, 0.26, 8), skinMat);
    fore.position.y = -0.13;
    elbow.add(fore);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.position.y = -0.26;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Optional clay tea cup (মাটির কাপ)
  let cupMesh: THREE.Mesh | undefined;
  if (hasCup) {
    cupMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.03, 0.065, 8),
      makeLimbMat('#b46b48', 0.85)
    );
    cupMesh.position.set(0, -0.28, 0.04);
    rightArm.elbow.add(cupMesh);
  }

  // Lungi waist wrap (authentic Bangladeshi rural garment for passengers/elders/tea makers)
  const lungiSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185, 0.235, 0.62, 12),
    isDriver || isChild ? (isChild ? makeLimbMat('#354458', 0.9) : makeLimbMat('#2d333b', 0.9)) : lungiMat
  );
  lungiSkirt.position.y = -0.3;
  lungiSkirt.scale.set(1.0, 1.0, 0.72);
  lungiSkirt.castShadow = true;
  if (!isDriver && !isChild) {
    body.add(lungiSkirt);
  }

  // Legs
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, 0, 0);
    body.add(hip);

    const legMat = isDriver || isChild ? makeLimbMat('#2f3942', 0.9) : lungiMat;
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.42, 8), legMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.042, 0.38, 8),
      isDriver ? makeLimbMat('#2f3942', 0.9) : skinMat
    );
    shin.position.y = -0.61;
    hip.add(shin);

    const sandal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.18), sandalMat);
    sandal.position.set(0, -0.82, 0.045);
    hip.add(sandal);

    return hip;
  };

  const leftLegPivot = makeLeg(-1);
  const rightLegPivot = makeLeg(1);

  group.scale.setScalar(scale);

  const poseStand = () => {
    body.position.y = 0.88;
    body.rotation.set(0, 0, 0);
    leftLegPivot.rotation.set(0, 0, 0);
    rightLegPivot.rotation.set(0, 0, 0);
    leftArm.shoulder.rotation.set(0.04, 0, 0.08);
    rightArm.shoulder.rotation.set(0.04, 0, -0.08);
    leftArm.elbow.rotation.set(-0.18, 0, 0);
    rightArm.elbow.rotation.set(-0.18, 0, 0);
    lungiSkirt.visible = !isDriver && !isChild;
    lungiSkirt.rotation.x = 0;
    lungiSkirt.scale.set(1.0, 1.0, 0.72);
    lungiSkirt.position.set(0, -0.3, 0);
  };

  const poseSit = () => {
    // Seated cleanly at seat cushion height y = 0.45
    body.position.y = 0.47;
    body.rotation.set(0, 0, 0);
    leftLegPivot.rotation.set(-Math.PI * 0.46, 0, 0);
    rightLegPivot.rotation.set(-Math.PI * 0.46, 0, 0);
    leftArm.shoulder.rotation.set(-0.35, 0, 0.14);
    rightArm.shoulder.rotation.set(-0.35, 0, -0.14);
    leftArm.elbow.rotation.set(-0.85, 0, 0);
    rightArm.elbow.rotation.set(-0.85, 0, 0);
    if (!isDriver && !isChild) {
      lungiSkirt.visible = true;
      lungiSkirt.rotation.x = -0.65;
      lungiSkirt.scale.set(1.05, 0.72, 0.9);
      lungiSkirt.position.set(0, -0.14, 0.16);
    }
  };

  const poseWalk = (phase: number, amplitude = 1.0) => {
    const swing = Math.sin(phase) * 0.46 * amplitude;
    const bounce = Math.abs(Math.sin(phase)) * 0.035 * amplitude;
    body.position.y = 0.88 + bounce;
    body.rotation.set(0.04 * amplitude, 0, Math.sin(phase) * 0.025 * amplitude);
    leftLegPivot.rotation.set(swing, 0, 0);
    rightLegPivot.rotation.set(-swing, 0, 0);
    leftArm.shoulder.rotation.set(-swing * 0.75, 0, 0.08);
    rightArm.shoulder.rotation.set(swing * 0.75, 0, -0.08);
    leftArm.elbow.rotation.set(-0.22 - Math.max(0, swing) * 0.3, 0, 0);
    rightArm.elbow.rotation.set(-0.22 - Math.max(0, -swing) * 0.3, 0, 0);
    lungiSkirt.visible = !isDriver && !isChild;
    lungiSkirt.rotation.x = 0;
    lungiSkirt.scale.set(1.02, 0.98, 0.82);
    lungiSkirt.position.set(0, -0.29, 0);
  };

  poseStand();

  return {
    group,
    body,
    head,
    leftArmPivot: leftArm.shoulder,
    rightArmPivot: rightArm.shoulder,
    leftForearmPivot: leftArm.elbow,
    rightForearmPivot: rightArm.elbow,
    leftLegPivot,
    rightLegPivot,
    lungiSkirt,
    cupMesh,
    poseWalk,
    poseSit,
    poseStand,
    setExpression,
  };
}

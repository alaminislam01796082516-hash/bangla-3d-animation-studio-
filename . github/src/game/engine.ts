import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ALIGHTING_LINES,
  ActiveCaption,
  BOARDING_LINES_BY_DEST,
  COLLISION_LINES,
  CameraMode,
  CaptionTone,
  ControlInput,
  GamePhase,
  HAIL_LINES,
  HAIL_MISSED_LINES,
  HELPER_CALL_LINES,
  HudSnapshot,
  MAX_PASSENGERS,
  ROUGH_ROAD_LINES,
  ROUTE_STOPS,
  TOTAL_ROUTE_LENGTH,
  URGING_LINES,
} from './types';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { BusAudioEngine } from './audio';
import { BusRig, createItihashBus } from './busModel';
import { ArticulatedCharacter, FaceExpression, createCharacter } from './characters';
import { RuralWorldManager } from './worldBuilder';
import { ROUTE_DIR, TrafficManager } from './traffic';
import {
  ROAD_HALF_WIDTH,
  groundHeightAt,
  potholeAt,
  propGroundHeightAt,
  roadCenterX,
  roadHeadingAt,
} from './worldMath';

interface PassengerEntity {
  id: number;
  char: ArticulatedCharacter;
  destStopId: number;
  originStopId: number;
  fare: number;
  seatIndex: number;
  state:
    | 'waiting'
    | 'walkingToDoor'
    | 'enteringThreshold'
    | 'walkingToSeat'
    | 'seated'
    | 'walkingOut'
    | 'exitingThreshold'
    | 'departed';
  walkPhase: number;
  targetLocal: THREE.Vector3;
  worldPos: THREE.Vector3;
  timer: number;
  thresholdProgress?: number;
  fareCollected?: boolean;
  isHail?: boolean;
  hailState?: 'idle' | 'waving' | 'missed';
  hailWavePhase?: number;
  hailCalled?: boolean;
}

interface DustParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  baseScale: number;
  active: boolean;
}

interface SmokeParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  baseScale: number;
  growFactor: number;
  maxOpacity: number;
  rotSpeed: number;
  intensity: number;
  isRim: boolean;
  active: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  active: boolean;
}

// Reusable scratch math objects — strictly separated per camera mode (zero cross-mode blending/overlap)
const _v1 = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _titlePos = new THREE.Vector3();
const _titleLook = new THREE.Vector3();
const _cockpitPos = new THREE.Vector3();
const _cockpitDir = new THREE.Vector3();
const _cockpitLook = new THREE.Vector3();
const _chasePos = new THREE.Vector3();
const _chaseLook = new THREE.Vector3();
const _orbitDelta = new THREE.Vector3();

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class GramBanglaBusEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;
  private textures: ProceduralTextureSet;
  private bus: BusRig;
  private world: RuralWorldManager;
  private traffic: TrafficManager;
  private audio: BusAudioEngine;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private starsPoints: THREE.Points;
  private moonMesh: THREE.Mesh;
  private moonHalo: THREE.Sprite;
  private horizonColor = new THREE.Color('#dfd0b3');
  private dayTop = new THREE.Color('#5a90be');
  private dayMid = new THREE.Color('#b8cfd6');
  private dayBot = new THREE.Color('#e6d1ad');
  private nightTop = new THREE.Color('#04091a');
  private nightMid = new THREE.Color('#0e1b38');
  private nightBot = new THREE.Color('#1f3252');
  private dayFog = new THREE.Color('#dfd0b3');
  private nightFog = new THREE.Color('#121e36');
  private dayHemiSky = new THREE.Color('#a9d0ea');
  private nightHemiSky = new THREE.Color('#4a6da8');
  private dayHemiGnd = new THREE.Color('#9c7852');
  private nightHemiGnd = new THREE.Color('#2c251f');
  private daySunCol = new THREE.Color('#fff0cc');
  private nightMoonCol = new THREE.Color('#a6c8ff');
  private dayRimCol = new THREE.Color('#c4dce8');
  private nightRimCol = new THREE.Color('#4f6ca3');
  private nightMode = false;
  private nightBlend = 0;
  private headlightsOn = false;

  // Game & Simulation state
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private busPos = new THREE.Vector3(0, 0, 0);
  private busHeading = 0; // radians, 0 faces +Z
  private busSpeed = 0; // m/s (forward positive)
  private wheelSpinAngle = 0;
  private steerAngle = 0; // smoothed -1..1
  private reverseGear = false;
  private doorOpen = false;
  private doorRatio = 0;

  // Second-order suspension spring state
  private suspY = 0;
  private suspVelY = 0;
  private suspPitch = 0;
  private suspVelPitch = 0;
  private suspRoll = 0;
  private suspVelRoll = 0;
  private camShake = 0;
  private snapChaseNext = true;

  // Cockpit free glance (strictly single active pointerId to prevent two-finger shake)
  private cockpitYaw = 0;
  private cockpitPitch = 0;
  private isDraggingCockpit = false;
  private activeCamPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Passenger, route & patience economy
  private passengers: PassengerEntity[] = [];
  private seatOccupied: boolean[] = new Array(MAX_PASSENGERS).fill(false);
  private nextPassengerId = 1;
  private spawnedStops = new Set<number>();
  private totalFareEarned = 0;
  private totalPassengersCarried = 0;
  private satisfaction = 96;
  private patience = 100;
  private stopIdleTimer = 0;
  private urgeStage: 0 | 1 | 2 | 3 = 0;
  private boardingTimer = 0;
  private bumpCaptionCooldown = 0;
  private collisionCaptionCooldown = 0;
  private hailCaptionCooldown = 0;
  private nextHailZ = 180;
  private helperCallCooldown = 6;
  private elapsedSeconds = 0;
  private hudEmitTimer = 0;
  private caption: ActiveCaption | null = null;
  private captionTimer = 0;
  private captionIdSeq = 1;
  private hasTriggeredStopDoorHint = -1;
  private hitstopTimer = 0;
  private shockExprTimer = 0;
  private helperUrgentTimer = 0;

  // Inputs (continuous held state)
  private keysHeld = new Set<string>();
  private externalInput: ControlInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    reverse: false,
    horn: false,
  };

  // Pooled dust, exhaust & collision spark particles
  private dustPool: DustParticle[] = [];
  private smokePool: SmokeParticle[] = [];
  private sparkPool: SparkParticle[] = [];
  private dustSpawnAccum = 0;
  private exhaustAccum = 0;
  private throttleSmooth = 0;
  private smokeRimCounter = 0;

  // Timing & lifecycle
  private frameId = 0;
  private lastTimeMs = 0;
  private animTime = 0;
  private disposed = false;

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

    // Detect software WebGL strictly for rendering cost (never alters scene content/logic)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';
    this.renderer.domElement.style.webkitUserSelect = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const horizonColor = new THREE.Color('#dfd0b3');
    this.scene.background = horizonColor;
    this.scene.fog = new THREE.FogExp2(horizonColor, 0.0046);

    // Studio/outdoor PMREM environment for metal rust & windshield reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera & detachable Free Inspection OrbitControls (Mode 2: Anywhere around bus & terrain)
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.25, 520);
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = !this.isSoftwareGl;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enablePan = true;
    this.orbitControls.screenSpacePanning = true;
    this.orbitControls.maxPolarAngle = Math.PI * 0.56;
    this.orbitControls.minDistance = 1.65;
    this.orbitControls.maxDistance = 42;
    this.orbitControls.enabled = false;

    // Warm golden morning <-> deep rural indigo night sky dome
    const skyGeo = new THREE.SphereGeometry(420, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: this.dayTop.clone() },
        midColor: { value: this.dayMid.clone() },
        bottomColor: { value: this.dayBot.clone() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos - cameraPosition).y, 0.0, 1.0);
          vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.28, h));
          col = mix(col, topColor, smoothstep(0.24, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Subtle rural night starfield & glowing crescent-like full moon disc
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.18 + Math.random() * 0.82);
      const r = 380;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#dce8ff',
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.starsPoints = new THREE.Points(starGeo, starMat);
    this.starsPoints.visible = false;
    this.scene.add(this.starsPoints);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#eef4ff', fog: false, transparent: true, opacity: 0 })
    );
    this.moonMesh.visible = false;
    this.scene.add(this.moonMesh);

    // Warm/cool 3-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight('#a9d0ea', '#9c7852', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff0cc', 2.05);
    this.sunLight.position.set(40, 62, 24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const sd = 34;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#c4dce8', 0.48);
    this.rimLight.position.set(-30, 22, -40);
    this.scene.add(this.rimLight);

    // Build textures, audio, vintage bus, and streaming world
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.audio = new BusAudioEngine();
    this.bus = createItihashBus(this.textures);
    this.scene.add(this.bus.root);
    this.world = new RuralWorldManager(this.scene, this.textures, maxAniso);
    this.traffic = new TrafficManager(this.scene, this.textures);

    // Soft moon halo sprite using procedural glowSpriteMap
    this.moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.glowSpriteMap,
        color: '#b8d4ff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.moonHalo.scale.set(92, 92, 1);
    this.moonHalo.visible = false;
    this.scene.add(this.moonHalo);

    // Pool dust / exhaust puff sprites
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.dustPuffMap,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.dustPool.push({
        sprite,
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        baseScale: 1,
        active: false,
      });
    }

    // Pool diesel black exhaust smoke sprites (40 dense soot core + 16 soft rim-lit wisps for night readability)
    const MAX_SMOKE_CORE = 40;
    const MAX_SMOKE_RIM = 16;
    for (let i = 0; i < MAX_SMOKE_CORE + MAX_SMOKE_RIM; i++) {
      const isRim = i >= MAX_SMOKE_CORE;
      const mat = new THREE.SpriteMaterial({
        map: isRim ? this.textures.dieselSmokeRimMap : this.textures.dieselSmokeMap,
        color: isRim ? '#2b2e34' : '#0c0d0f',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = isRim ? 3 : 4;
      this.scene.add(sprite);
      this.smokePool.push({
        sprite,
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1.5,
        baseScale: 0.45,
        growFactor: 3.6,
        maxOpacity: 0.72,
        rotSpeed: 0,
        intensity: 1,
        isRim,
        active: false,
      });
    }

    // Pool bright collision spark particles
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.24);
    for (let i = 0; i < 28; i++) {
      const sparkMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#ffd859' : '#ff7b24',
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparkPool.push({
        mesh,
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.4,
        active: false,
      });
    }

    // Initialize bus at Dhaka stand with initial passengers waiting & a few already seated
    this.resetJourney(0, 'title');

    // Warm up shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    document.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.lastTimeMs = performance.now();
    this.emitSnapshot();
    this.startLoop();
  }

  public startGame(startStopIndex = 0) {
    this.audio.unlock();
    this.resetJourney(startStopIndex, 'playing');
    this.showCaption('হেলপার', 'ওস্তাদ, গাড়ি রেডি! দরজা খুলে যাত্রী তুলে রওনা দেন।', 'helper', 4.5);
    this.emitSnapshot();
  }

  public resumeGame() {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.audio.unlock();
      this.emitSnapshot();
    }
  }

  public togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.setHorn(false);
      this.emitSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.emitSnapshot();
    }
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    this.cockpitYaw = 0;
    this.cockpitPitch = 0;
    this.isDraggingCockpit = false;
    this.activeCamPointerId = null;
    this.orbitControls.enabled = mode === 'orbit';

    if (mode === 'orbit') {
      this.bus.driver.head.visible = true;
      this.orbitControls.target.set(this.busPos.x, this.busPos.y + 1.85, this.busPos.z);
      const sideX = Math.cos(this.busHeading);
      const sideZ = -Math.sin(this.busHeading);
      const fwdX = Math.sin(this.busHeading);
      const fwdZ = Math.cos(this.busHeading);
      this.camera.position.set(
        this.busPos.x + sideX * 7.8 + fwdX * 5.2,
        this.busPos.y + 2.8,
        this.busPos.z + sideZ * 7.8 + fwdZ * 5.2
      );
      this.pushOutsideBusBox(this.camera.position, 1.65, 5.45, 3.8);
      const minY = groundHeightAt(this.camera.position.x, this.camera.position.z) + 0.45;
      if (this.camera.position.y < minY) this.camera.position.y = minY;
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
      this.orbitControls.update();
    } else if (mode === 'cockpit') {
      this.bus.driver.head.visible = false;
      this.camera.fov = 70;
      this.camera.updateProjectionMatrix();
      this.applyCockpitCamera(0, 0);
    } else {
      this.bus.driver.head.visible = true;
      this.snapChaseNext = true;
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.applyChaseCamera(0, 0, 0.016, true);
    }
    this.emitSnapshot();
  }

  public cycleCamera() {
    const order: CameraMode[] = ['cockpit', 'chase', 'orbit'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.setCameraMode(next);
  }

  public toggleDoor() {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.doorOpen = !this.doorOpen;
    this.audio.playDoorToggle(this.doorOpen);
    if (this.doorOpen && Math.abs(this.busSpeed) < 1.2) {
      this.audio.playBellChime();
    }
    this.emitSnapshot();
  }

  public toggleReverse() {
    this.reverseGear = !this.reverseGear;
    this.emitSnapshot();
  }

  public toggleMute() {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitSnapshot();
  }

  public toggleNightMode() {
    this.nightMode = !this.nightMode;
    // Auto-on headlights when switching to Night Mode; off when returning to Day Mode
    this.headlightsOn = this.nightMode;
    this.emitSnapshot();
  }

  public toggleHeadlights() {
    this.headlightsOn = !this.headlightsOn;
    this.emitSnapshot();
  }

  public setExternalInput(partial: Partial<ControlInput>) {
    Object.assign(this.externalInput, partial);
    if (partial.horn !== undefined) {
      this.audio.setHorn(partial.horn || this.keysHeld.has('KeyF') || this.keysHeld.has('KeyG'));
    }
  }

  public resetJourney(startStopIndex = 0, targetPhase: GamePhase = 'playing') {
    // Clear existing passenger meshes
    for (const p of this.passengers) {
      p.char.group.parent?.remove(p.char.group);
    }
    this.passengers = [];
    this.seatOccupied.fill(false);
    this.spawnedStops.clear();

    const stop = ROUTE_STOPS[Math.max(0, Math.min(ROUTE_STOPS.length - 2, startStopIndex))];
    const startZ = stop.z;
    const startX = roadCenterX(startZ) + 1.85; // left-hand lane (Bangladesh LHT!)
    this.busPos.set(startX, groundHeightAt(startX, startZ), startZ);
    this.busHeading = roadHeadingAt(startZ);
    this.busSpeed = 0;
    this.steerAngle = 0;
    this.reverseGear = false;
    this.doorOpen = targetPhase === 'playing';
    this.doorRatio = this.doorOpen ? 1 : 0;
    this.suspY = 0;
    this.suspVelY = 0;
    this.suspPitch = 0;
    this.suspVelPitch = 0;
    this.suspRoll = 0;
    this.suspVelRoll = 0;
    this.camShake = 0;
    this.totalFareEarned = 0;
    this.totalPassengersCarried = 0;
    this.satisfaction = 96;
    this.patience = 100;
    this.stopIdleTimer = 0;
    this.urgeStage = 0;
    this.elapsedSeconds = 0;
    this.caption = null;
    this.captionTimer = 0;
    this.hasTriggeredStopDoorHint = -1;
    this.hailCaptionCooldown = 0;
    this.shockExprTimer = 0;
    this.helperUrgentTimer = 0;
    this.throttleSmooth = 0;
    this.exhaustAccum = 0;
    for (const s of this.smokePool) {
      s.active = false;
      s.sprite.visible = false;
    }
    this.nextHailZ = startZ + 165;
    this.phase = targetPhase;

    // Pre-seat 6 initial passengers with varied downstream destinations (NOT all Rangpur)
    const initialCount = 6;
    for (let i = 0; i < initialCount; i++) {
      const seatIdx = i * 3;
      const destId = this.pickDynamicDestination(stop.id);
      const fare = this.computeFare(stop.id, destId);
      const char = createCharacter({
        seed: 1000 + this.nextPassengerId * 29,
        lungiMaps: this.textures.lungiMaps,
      });
      char.poseSit();
      char.group.position.copy(this.bus.seatAnchors[seatIdx].position);
      char.group.position.y += 0.0;
      this.bus.chassisGroup.add(char.group);
      this.seatOccupied[seatIdx] = true;
      this.passengers.push({
        id: this.nextPassengerId++,
        char,
        destStopId: destId,
        originStopId: stop.id,
        fare,
        seatIndex: seatIdx,
        state: 'seated',
        walkPhase: Math.random() * 6,
        targetLocal: new THREE.Vector3(),
        worldPos: new THREE.Vector3(),
        timer: 0,
      });
    }

    // Spawn waiting passengers at the starting stop & upcoming stops
    this.spawnWaitingAtStop(stop.id, 9);
    this.world.update(startZ, 0);
    this.traffic.resetAround(startZ);
    this.collisionCaptionCooldown = 0;
    this.snapChaseNext = true;
    this.syncBusTransform();
    this.emitSnapshot();
  }

  private pickDynamicDestination(originStopId: number): number {
    const valid = ROUTE_STOPS.filter((s) => s.id > originStopId);
    if (valid.length === 0) return ROUTE_STOPS[ROUTE_STOPS.length - 1].id;
    // Distribute realistically across ALL 10 stops (weighted slightly toward major hubs)
    const weights = valid.map((s) => {
      if (s.id === 8) return 1.15; // Rangpur
      if (s.id === 9) return 1.0;  // Dinajpur
      if (s.id === 6) return 1.3;  // Sirajganj
      return 1.2; // Intermediate stops
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < valid.length; i++) {
      r -= weights[i];
      if (r <= 0) return valid[i].id;
    }
    return valid[valid.length - 1].id;
  }

  private computeFare(originId: number, destId: number): number {
    const o = ROUTE_STOPS[originId]?.fareFromStart ?? 0;
    const d = ROUTE_STOPS[destId]?.fareFromStart ?? 400;
    return Math.max(20, d - o);
  }

  private spawnWaitingAtStop(stopId: number, count: number) {
    if (this.spawnedStops.has(stopId)) return;
    this.spawnedStops.add(stopId);
    const stop = ROUTE_STOPS[stopId];
    if (!stop || stopId >= ROUTE_STOPS.length - 1) return;

    const baseX = roadCenterX(stop.z) + ROAD_HALF_WIDTH + 1.45;
    for (let i = 0; i < count; i++) {
      const wz = stop.z - 4.0 + i * 1.15 + (Math.random() - 0.5) * 0.4;
      const wx = baseX + (Math.random() - 0.5) * 0.7;
      const wy = propGroundHeightAt(wx, wz);
      const destId = this.pickDynamicDestination(stopId);
      const fare = this.computeFare(stopId, destId);

      const char = createCharacter({
        seed: stopId * 300 + this.nextPassengerId * 41,
        lungiMaps: this.textures.lungiMaps,
      });
      char.poseStand();
      char.group.position.set(wx, wy, wz);
      char.group.rotation.y = -Math.PI / 2; // facing road
      this.scene.add(char.group);

      this.passengers.push({
        id: this.nextPassengerId++,
        char,
        destStopId: destId,
        originStopId: stopId,
        fare,
        seatIndex: -1,
        state: 'waiting',
        walkPhase: Math.random() * 6.28,
        targetLocal: new THREE.Vector3(),
        worldPos: new THREE.Vector3(wx, wy, wz),
        timer: i * 0.4,
      });
    }
  }

  private showCaption(speakerBn: string, textBn: string, tone: CaptionTone, duration = 4.2) {
    this.caption = {
      id: this.captionIdSeq++,
      speakerBn,
      textBn,
      tone,
    };
    this.captionTimer = duration;
  }

  private getNearestStopIndex(): { index: number; dist: number } {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (const s of ROUTE_STOPS) {
      const d = Math.abs(this.busPos.z - s.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = s.id;
      }
    }
    return { index: bestIdx, dist: bestDist };
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimeMs) / 1000;
      this.lastTimeMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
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

  private stepSimulation(dt: number) {
    this.animTime += dt;

    // Brief hitstop on massive pothole jolt for tactile weight
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      return;
    }

    // Update caption timer
    if (this.captionTimer > 0) {
      this.captionTimer -= dt;
      if (this.captionTimer <= 0) {
        this.caption = null;
      }
    }

    // Smooth door animation
    const targetDoor = this.doorOpen ? 1 : 0;
    this.doorRatio = THREE.MathUtils.damp(this.doorRatio, targetDoor, 7.5, dt);
    this.bus.setDoorOpenRatio(this.doorRatio);

    // Subtle idle wipers
    this.bus.wiperLeft.rotation.z = -0.35 + Math.sin(this.animTime * 0.4) * 0.04;
    this.bus.wiperRight.rotation.z = -0.35 + Math.sin(this.animTime * 0.4) * 0.04;

    // Smoothly blend Day <-> Night lighting, sky dome, fog, stars & moon
    const targetNight = this.nightMode ? 1 : 0;
    this.nightBlend = THREE.MathUtils.damp(this.nightBlend, targetNight, 3.2, dt);
    const n = this.nightBlend;
    this.skyMat.uniforms.topColor.value.lerpColors(this.dayTop, this.nightTop, n);
    this.skyMat.uniforms.midColor.value.lerpColors(this.dayMid, this.nightMid, n);
    this.skyMat.uniforms.bottomColor.value.lerpColors(this.dayBot, this.nightBot, n);
    this.horizonColor.lerpColors(this.dayFog, this.nightFog, n);
    this.scene.background = this.horizonColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.horizonColor);
      this.scene.fog.density = THREE.MathUtils.lerp(0.0046, 0.0056, n);
    }
    this.hemiLight.color.lerpColors(this.dayHemiSky, this.nightHemiSky, n);
    this.hemiLight.groundColor.lerpColors(this.dayHemiGnd, this.nightHemiGnd, n);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.85, 0.44, n);
    this.sunLight.color.lerpColors(this.daySunCol, this.nightMoonCol, n);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.05, 0.78, n);
    this.rimLight.color.lerpColors(this.dayRimCol, this.nightRimCol, n);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.48, 0.34, n);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(1.0, 0.24, n);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 1.16, n);

    // Keep sky dome, stars & moon centered around player bus
    this.skyMesh.position.set(this.busPos.x, 0, this.busPos.z);
    this.starsPoints.position.set(this.busPos.x, 0, this.busPos.z);
    const showNightSky = n > 0.05;
    this.starsPoints.visible = showNightSky;
    (this.starsPoints.material as THREE.PointsMaterial).opacity = Math.max(0, (n - 0.15) * 1.05);
    this.moonMesh.visible = showNightSky;
    this.moonMesh.position.set(this.busPos.x - 110, 148, this.busPos.z + 290);
    (this.moonMesh.material as THREE.MeshBasicMaterial).opacity = n * 0.92;
    this.moonHalo.visible = showNightSky;
    this.moonHalo.position.copy(this.moonMesh.position);
    (this.moonHalo.material as THREE.SpriteMaterial).opacity = n * 0.48;

    // Player bus headlights & reactive brake lights (speed < 0.7 or brake active)
    const brakeActive =
      this.keysHeld.has('KeyS') ||
      this.keysHeld.has('ArrowDown') ||
      this.keysHeld.has('Space') ||
      this.externalInput.brake > 0.05;
    const isBrakingOrStopped = brakeActive || Math.abs(this.busSpeed) < 0.7;
    this.bus.setLights(this.headlightsOn, isBrakingOrStopped, n);

    if (this.phase === 'playing') {
      this.elapsedSeconds += dt;
      this.collisionCaptionCooldown = Math.max(0, this.collisionCaptionCooldown - dt);
      this.hailCaptionCooldown = Math.max(0, this.hailCaptionCooldown - dt);
      this.traffic.update(dt, this.busPos, this.busHeading, this.busSpeed, n);
      this.updateDrivingPhysics(dt);
      this.updateHailPassengers(dt);
      this.updatePassengerFlow(dt);
      this.updatePatienceUrging(dt);
      this.updateParticles(dt);

      // Check Dinajpur terminal completion
      if (this.busPos.z >= TOTAL_ROUTE_LENGTH - 14 && Math.abs(this.busSpeed) < 3.5) {
        this.phase = 'completed';
        this.doorOpen = true;
        this.audio.playBellChime();
        this.showCaption('হেলপার', 'দিনাজপুর কলেজ মোড়ে চলে এসেছি! সবাই নামেন!', 'helper', 6);
        this.emitSnapshot();
      }
    } else if (this.phase === 'title') {
      // Gentle living idle engine on title screen (no heavy black exhaust at idle)
      this.audio.updateEngine(0, 0, false, dt);
      this.updateParticles(dt * 0.6);
    }

    // Spawn upcoming stop passengers as bus approaches within 320m
    for (const s of ROUTE_STOPS) {
      if (s.id < ROUTE_STOPS.length - 1 && Math.abs(this.busPos.z - s.z) < 320 && !this.spawnedStops.has(s.id)) {
        this.spawnWaitingAtStop(s.id, 6 + Math.floor(Math.random() * 6));
      }
    }

    // Animated helper leaning out of doorway when stopped or bobbing gently when moving
    const absKmh = Math.abs(this.busSpeed * 3.6);
    if (absKmh < 3 && this.doorOpen) {
      this.bus.helper.body.rotation.z = Math.sin(this.animTime * 2.2) * 0.08 - 0.14;
      this.bus.helper.rightArmPivot.rotation.set(-0.9 + Math.sin(this.animTime * 4) * 0.28, 0, -0.35);
      this.bus.helper.leftArmPivot.rotation.set(-0.8, 0, 0.2);
    } else {
      this.bus.helper.body.rotation.z = THREE.MathUtils.damp(this.bus.helper.body.rotation.z, 0, 5, dt);
      this.bus.helper.leftArmPivot.rotation.set(-0.85, 0, 0.15);
      this.bus.helper.rightArmPivot.rotation.set(-0.4, 0, -0.2);
    }
    this.updateFaceExpressions(dt, absKmh);

    // Update streaming rural world & actors (+ tea-stall/bus-stand warm lanterns at night)
    this.world.update(this.busPos.z, this.animTime, n);

    // Move sun/moon shadow frustum with bus so shadows remain sharp along entire 28.8 km route
    this.sunLight.position.set(
      this.busPos.x + THREE.MathUtils.lerp(42, -32, n),
      this.busPos.y + THREE.MathUtils.lerp(62, 54, n),
      this.busPos.z + THREE.MathUtils.lerp(24, 52, n)
    );
    this.sunLight.target.position.set(this.busPos.x, this.busPos.y, this.busPos.z + 8);

    this.syncBusTransform();
    this.updateCamera(dt);

    // Emit React HUD snapshot at ~10 Hz (zero per-frame React re-renders)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitSnapshot();
    }
  }

  private updateDrivingPhysics(dt: number) {
    // Combine keyboard held inputs + on-screen touch controls
    const keyGas = this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0;
    const keyBrake = this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') || this.keysHeld.has('Space') ? 1 : 0;
    const keySteerL = this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? -1 : 0;
    const keySteerR = this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0;

    const throttle = Math.max(keyGas, this.externalInput.throttle);
    const brake = Math.max(keyBrake, this.externalInput.brake);
    const rawSteer = keySteerL + keySteerR !== 0 ? keySteerL + keySteerR : this.externalInput.steer;

    // Smooth steering with auto-centering
    const steerTarget = THREE.MathUtils.clamp(rawSteer, -1, 1);
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerTarget, steerTarget !== 0 ? 6.5 : 4.2, dt);

    // Auto-close warning if driving with door open (realistic rural bus often moves slowly, gentle speed cap)
    const dir = this.reverseGear ? -1 : 1;
    const maxSpeed = this.reverseGear ? 7.5 : 22.5; // ~81 km/h top speed on rural kacha road

    // Compute road center offset for shoulder drag & hill barrier
    const cx = roadCenterX(this.busPos.z);
    const distFromCenter = Math.abs(this.busPos.x - cx);
    const onShoulder = distFromCenter > ROAD_HALF_WIDTH + 0.35;

    // Acceleration / brake-reverse / rolling drag
    let accel = 0;
    if (throttle > 0) {
      accel += dir * throttle * 5.8 * (this.reverseGear ? 0.65 : 1.0);
    }
    if (brake > 0) {
      if (this.busSpeed > 0.35) {
        // Braking while moving forward
        accel -= brake * 11.5;
      } else if (this.keysHeld.has('Space') && !this.keysHeld.has('KeyS') && !this.keysHeld.has('ArrowDown')) {
        // Spacebar acts as handbrake
        if (Math.abs(this.busSpeed) > 0.2) accel -= Math.sign(this.busSpeed) * 12.0;
        else this.busSpeed = 0;
      } else {
        // S / ArrowDown / Brake-Reverse pedal smoothly reverses when stopped
        accel -= brake * 3.8;
      }
    } else if (throttle === 0) {
      // Engine braking + rural dirt rolling resistance
      const drag = onShoulder ? 4.2 : 1.85;
      if (Math.abs(this.busSpeed) <= drag * dt) this.busSpeed = 0;
      else accel -= Math.sign(this.busSpeed) * drag;
    }

    if (onShoulder) {
      accel -= Math.sign(this.busSpeed) * Math.abs(this.busSpeed) * 0.14;
    }

    this.busSpeed = THREE.MathUtils.clamp(this.busSpeed + accel * dt, -7.5, maxSpeed);

    // Ackermann-inspired bus turn rate
    const speedFactor = Math.min(1, Math.abs(this.busSpeed) / 4.5);
    const turnDir = this.busSpeed >= 0 ? -1 : 1; // +steer turns right (-heading in Y-up +Z)
    this.busHeading += this.steerAngle * 0.56 * speedFactor * turnDir * dt;

    // Keep bus heading loosely from flipping backward off the corridor
    const roadDir = roadHeadingAt(this.busPos.z);
    const nextX = this.busPos.x + Math.sin(this.busHeading) * this.busSpeed * dt;
    const nextZ = this.busPos.z + Math.cos(this.busHeading) * this.busSpeed * dt;

    // Clamp route start/end & soft hill flank boundary
    const nextCx = roadCenterX(nextZ);
    const clampedX = THREE.MathUtils.clamp(nextX, nextCx - ROAD_HALF_WIDTH - 4.2, nextCx + ROAD_HALF_WIDTH + 4.2);
    const clampedZ = THREE.MathUtils.clamp(nextZ, -20, TOTAL_ROUTE_LENGTH + 25);
    if (Math.abs(clampedX - nextX) > 0.01) {
      this.busHeading = THREE.MathUtils.damp(this.busHeading, roadDir, 4, dt);
      this.busSpeed *= 0.92;
    }
    this.busPos.x = clampedX;
    this.busPos.z = clampedZ;

    // Solid collision resolution against all 25 AI traffic vehicles & roadside structures
    this.resolveCollisions();

    // Sample 4 wheel corners on actual kacha road + potholes!
    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const leftX = Math.cos(this.busHeading);
    const leftZ = -Math.sin(this.busHeading);

    const sampleWheel = (wxLocal: number, wzLocal: number) => {
      const wx = this.busPos.x + leftX * wxLocal + fwdX * wzLocal;
      const wz = this.busPos.z + leftZ * wxLocal + fwdZ * wzLocal;
      return {
        y: groundHeightAt(wx, wz),
        rough: potholeAt(wx, wz).roughness,
      };
    };

    const fl = sampleWheel(1.12, 3.05);
    const fr = sampleWheel(-1.12, 3.05);
    const rl = sampleWheel(1.12, -2.75);
    const rr = sampleWheel(-1.12, -2.75);

    const avgY = (fl.y + fr.y + rl.y + rr.y) * 0.25;
    const targetPitch = Math.atan2(((rl.y + rr.y) - (fl.y + fr.y)) * 0.5, 5.8);
    const targetRoll = Math.atan2(((fr.y + rr.y) - (fl.y + rl.y)) * 0.5, 2.24);

    // Braking dive, acceleration squat & cornering body sway!
    const speedKmh = Math.abs(this.busSpeed * 3.6);
    const dynPitch = accel * -0.0085;
    const dynRoll = this.steerAngle * Math.min(1, speedKmh / 35) * -0.075;

    // Second-order spring-damper chassis suspension
    const k = 42.0;
    const damp = 6.2;
    const maxRough = Math.max(fl.rough, fr.rough, rl.rough, rr.rough);
    const bumpImpulse = maxRough * Math.min(1, speedKmh / 24);

    this.busPos.y = THREE.MathUtils.damp(this.busPos.y, avgY, 18, dt);

    const heaveForce = (avgY - this.busPos.y) * k - this.suspVelY * damp;
    this.suspVelY += heaveForce * dt;
    this.suspY = THREE.MathUtils.clamp(this.suspY + this.suspVelY * dt, -0.22, 0.22);

    const pitchForce = (targetPitch + dynPitch - this.suspPitch) * 28 - this.suspVelPitch * 5.2;
    this.suspVelPitch += pitchForce * dt;
    this.suspPitch = THREE.MathUtils.clamp(this.suspPitch + this.suspVelPitch * dt, -0.14, 0.14);

    const rollForce = (targetRoll + dynRoll - this.suspRoll) * 24 - this.suspVelRoll * 4.8;
    this.suspVelRoll += rollForce * dt;
    this.suspRoll = THREE.MathUtils.clamp(this.suspRoll + this.suspVelRoll * dt, -0.14, 0.14);

    // Trigger pothole jolt, sound, camera shake & passenger Bengali reaction ("আস্তে চালাও!")
    this.bumpCaptionCooldown = Math.max(0, this.bumpCaptionCooldown - dt);
    if (bumpImpulse > 0.34 && this.bumpCaptionCooldown <= 0) {
      this.bumpCaptionCooldown = 7.5 + Math.random() * 5.5;
      this.suspVelY -= 0.95 * bumpImpulse;
      this.suspVelRoll += (Math.random() - 0.5) * 0.65 * bumpImpulse;
      this.camShake = Math.min(1, this.camShake + bumpImpulse * 0.85);
      this.audio.playSuspensionThud(bumpImpulse);
      this.shockExprTimer = Math.max(this.shockExprTimer, 2.4);
      if (bumpImpulse > 0.72) {
        this.hitstopTimer = 0.032; // brief tactile jolt
      }
      const seatedCount = this.passengers.filter((p) => p.state === 'seated').length;
      if (seatedCount > 0 && speedKmh > 18) {
        this.satisfaction = Math.max(15, this.satisfaction - Math.round(bumpImpulse * 3));
        this.showCaption('যাত্রী', pickRandom(ROUGH_ROAD_LINES), 'bump', 3.4);
      }
    }
    this.camShake = THREE.MathUtils.damp(this.camShake, 0, 5.5, dt);

    // Wheel spin & dashboard needles
    this.wheelSpinAngle += (this.busSpeed / 0.52) * dt;
    for (const wm of this.bus.wheelMeshes) {
      wm.rotation.x = this.wheelSpinAngle;
    }
    this.bus.setSteeringVisual(this.steerAngle);
    this.bus.speedNeedle.rotation.z = 1.8 - Math.min(1, speedKmh / 95) * 3.6;
    this.bus.rpmNeedle.rotation.z = 1.6 - Math.min(1, throttle * 0.7 + (speedKmh % 22) / 30) * 3.2;

    // Audio engine update
    const hornKey = this.keysHeld.has('KeyF') || this.keysHeld.has('KeyG');
    this.audio.setHorn(hornKey || this.externalInput.horn);
    this.audio.updateEngine(speedKmh, throttle, true, dt);

    // Kick up dust puffs behind rear wheels (boosted on ruts, potholes & dusty shoulders)
    if (speedKmh > 6) {
      const rutBoost = (maxRough > 0.14 ? 1.55 : 1.0) * (onShoulder ? 1.45 : 1.0);
      this.dustSpawnAccum += dt * (speedKmh / 7.5) * rutBoost;
      while (this.dustSpawnAccum >= 1) {
        this.dustSpawnAccum -= 1;
        this.spawnDustBehindWheel(1.08);
        this.spawnDustBehindWheel(-1.08);
      }
    }
    // Heavy black diesel exhaust smoke on acceleration only (zero at idle/coast unless tapering after rev)
    this.throttleSmooth = THREE.MathUtils.damp(
      this.throttleSmooth,
      throttle,
      throttle > this.throttleSmooth ? 9.5 : 2.1,
      dt
    );
    const engineLoad = speedKmh < 34 ? 1.0 + (1 - speedKmh / 34) * 0.42 : 1.0;
    const smokeIntensity = THREE.MathUtils.clamp(this.throttleSmooth * engineLoad, 0, 1.35);
    if (throttle > 0.02 || this.throttleSmooth > 0.14) {
      this.spawnExhaustPuff(dt, smokeIntensity, throttle > 0.02);
    } else {
      this.exhaustAccum = 0;
    }
  }

  private updatePassengerFlow(dt: number) {
    const absKmh = Math.abs(this.busSpeed * 3.6);
    const { index: stopIdx, dist: stopDist } = this.getNearestStopIndex();
    const atStop = stopDist < 24 && absKmh < 3.5;
    const isDoorOpenEnough = this.doorOpen && this.doorRatio >= 0.78 && absKmh < 3.5;

    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const leftX = Math.cos(this.busHeading);
    const leftZ = -Math.sin(this.busHeading);

    const outerAnchor = this.bus.doorOuterAnchorLocal;   // (1.96, 0.0, 3.92) strictly outside
    const stepAnchor = this.bus.doorStepLocal;           // (1.28, 0.66, 3.92) doorway threshold
    const insideAnchor = this.bus.doorInsideAnchorLocal; // (0.76, 0.96, 3.92) cabin doorway landing
    const aisleEntry = this.bus.aisleEntryLocal;         // (0.0, 0.96, 3.10) central aisle start
    const minSafeOutsideX = outerAnchor.x;

    // World position of fixed outer Door Anchor on "ইতিহাস পরিবহন"
    const doorOuterWorld = _v1.copy(outerAnchor);
    this.bus.chassisGroup.localToWorld(doorOuterWorld);
    doorOuterWorld.y = propGroundHeightAt(doorOuterWorld.x, doorOuterWorld.z);

    // Helper: check if doorway threshold is currently occupied by another boarding/alighting passenger
    const isDoorwayBusy = () =>
      this.passengers.some((o) => o.state === 'enteringThreshold' || o.state === 'exitingThreshold');

    // Friendly reminder if stopped right at a stand with door closed
    if (atStop && !this.doorOpen && this.hasTriggeredStopDoorHint !== stopIdx && stopIdx < ROUTE_STOPS.length - 1) {
      this.hasTriggeredStopDoorHint = stopIdx;
      this.showCaption('হেলপার', 'ওস্তাদ, স্ট্যান্ডে এসে গেছি — দরজা খোলেন (E)!', 'helper', 4.5);
    }

    // Queue stop passengers cleanly outside the Door Anchor whenever stopped at a stand (even if door is closed!)
    if (atStop && stopIdx < ROUTE_STOPS.length - 1) {
      const queuedCount = this.passengers.filter(
        (p) => p.state === 'walkingToDoor' && p.originStopId === stopIdx
      ).length;
      if (queuedCount < 4) {
        const nextWaiter = this.passengers.find(
          (p) => p.state === 'waiting' && p.originStopId === stopIdx
        );
        if (nextWaiter) {
          nextWaiter.state = 'walkingToDoor';
        }
      }
    }

    // Trigger alighting from seat toward the Door Anchor when stopped at destination with open door
    if (atStop && isDoorOpenEnough) {
      this.boardingTimer += dt;
      if (this.boardingTimer >= 0.72) {
        this.boardingTimer = 0;

        // 1. Alight passengers whose destination is THIS stop (seat -> aisle -> door inside anchor)
        const activeOut = this.passengers.filter((p) => p.state === 'walkingOut').length;
        const alighting = this.passengers.find(
          (p) => p.state === 'seated' && p.destStopId === stopIdx
        );
        if (alighting && activeOut < 2) {
          alighting.state = 'walkingOut';
          alighting.targetLocal.copy(insideAnchor);
          if (alighting.seatIndex >= 0) {
            this.seatOccupied[alighting.seatIndex] = false;
            alighting.seatIndex = -1;
          }
          this.showCaption('যাত্রী', pickRandom(ALIGHTING_LINES), 'normal', 3.2);
          this.audio.playBellChime();
        }
      }
    }

    // Track exterior queue order so waiting passengers stand in a tidy line outside the closed/busy door
    let queueSlot = 0;

    for (const p of this.passengers) {
      if (p.state === 'walkingToDoor') {
        // Compute queue position strictly outside the doorway (never inside bus walls/windows/bumper)
        const slot = queueSlot++;
        const targetX = doorOuterWorld.x + leftX * (slot * 0.22) - fwdX * (slot * 0.68);
        const targetZ = doorOuterWorld.z + leftZ * (slot * 0.22) - fwdZ * (slot * 0.68);

        // If player drives away before passenger enters, stop chasing and return to waiting
        if (absKmh > 6.5) {
          p.state = 'waiting';
          if (p.isHail) p.hailState = 'missed';
          if (p.seatIndex >= 0 && !p.fareCollected) {
            this.seatOccupied[p.seatIndex] = false;
            p.seatIndex = -1;
          }
          p.char.poseStand();
          continue;
        }

        // Exterior body-avoidance: push target outward if passenger is beside/inside bus footprint
        const relDx = p.worldPos.x - this.busPos.x;
        const relDz = p.worldPos.z - this.busPos.z;
        const localX = relDx * leftX + relDz * leftZ;
        const localZ = relDx * fwdX + relDz * fwdZ;

        let goalX = targetX;
        let goalZ = targetZ;
        if (localX < minSafeOutsideX - 0.05 && Math.abs(localZ) < 5.65) {
          // Walk straight outward clear of the bus side/front/rear first!
          goalX = this.busPos.x + leftX * (minSafeOutsideX + 0.35) + fwdX * localZ;
          goalZ = this.busPos.z + leftZ * (minSafeOutsideX + 0.35) + fwdZ * localZ;
        }

        const dx = goalX - p.worldPos.x;
        const dz = goalZ - p.worldPos.z;
        const d = Math.hypot(dx, dz);

        if (d > 0.28) {
          p.walkPhase += dt * 7.0;
          p.char.poseWalk(p.walkPhase, 0.88);
          const step = Math.min(d, 2.25 * dt);
          p.worldPos.x += (dx / d) * step;
          p.worldPos.z += (dz / d) * step;
          p.worldPos.y = propGroundHeightAt(p.worldPos.x, p.worldPos.z);
          p.char.group.position.copy(p.worldPos);
          p.char.group.rotation.y = Math.atan2(dx, dz);
        } else {
          // Standing cleanly at the Door Queue facing the doorway
          p.char.poseStand();
          p.worldPos.y = propGroundHeightAt(p.worldPos.x, p.worldPos.z);
          p.char.group.position.copy(p.worldPos);
          p.char.group.rotation.y = Math.atan2(doorOuterWorld.x - p.worldPos.x, doorOuterWorld.z - p.worldPos.z) - 0.0;
          // For slot 0 directly at Door Anchor: face inward toward door
          if (slot === 0) {
            p.char.group.rotation.y = this.busHeading - Math.PI / 2;
          }

          // Strict Door-Only rule: CANNOT enter unless door is open, bus is stopped, doorway free & seat available (<35)
          if (slot === 0 && isDoorOpenEnough && !isDoorwayBusy()) {
            const seatIdx = p.seatIndex >= 0 ? p.seatIndex : this.seatOccupied.findIndex((occ) => !occ);
            if (seatIdx !== -1) {
              if (p.seatIndex < 0) {
                this.seatOccupied[seatIdx] = true;
                p.seatIndex = seatIdx;
              }
              p.char.group.parent?.remove(p.char.group);
              this.bus.chassisGroup.add(p.char.group);
              p.char.group.position.copy(outerAnchor);
              p.targetLocal.copy(this.bus.seatAnchors[p.seatIndex].position);
              p.thresholdProgress = 0;
              p.state = 'enteringThreshold';
              p.char.body.rotation.x = 0;
            }
          }
        }
      } else if (p.state === 'enteringThreshold') {
        // Strictly step through the open doorway threshold along z = 3.92:
        //   t: 0.0 -> 0.5  (doorOuterAnchorLocal -> doorStepLocal)
        //   t: 0.5 -> 1.0  (doorStepLocal -> doorInsideAnchorLocal)
        let t = p.thresholdProgress ?? 0;
        if (!this.doorOpen && t < 0.42) {
          // Door closed before passenger crossed threshold -> step back out and queue!
          t -= dt * 1.4;
          p.walkPhase += dt * 6.0;
          p.char.poseWalk(p.walkPhase, 0.72);
          p.char.group.rotation.y = Math.PI / 2;
          if (t <= 0) {
            p.char.group.parent?.remove(p.char.group);
            this.scene.add(p.char.group);
            p.worldPos.copy(doorOuterWorld);
            p.char.group.position.copy(p.worldPos);
            p.thresholdProgress = 0;
            p.state = 'walkingToDoor';
            continue;
          }
        } else {
          t = Math.min(1, t + dt * 1.15);
          p.walkPhase += dt * 6.4;
          p.char.poseWalk(p.walkPhase, 0.74);
          p.char.group.rotation.y = -Math.PI / 2; // facing inward (-X) through open doorway
        }
        p.thresholdProgress = t;
        if (t <= 0.5) {
          const u = t / 0.5;
          p.char.group.position.lerpVectors(outerAnchor, stepAnchor, u);
        } else {
          const u = (t - 0.5) / 0.5;
          p.char.group.position.lerpVectors(stepAnchor, insideAnchor, u);
        }

        if (t >= 1) {
          // Fully inside doorway landing — credit fare & transition to central aisle -> assigned seat!
          if (!p.fareCollected) {
            p.fareCollected = true;
            this.totalFareEarned += p.fare;
            this.totalPassengersCarried += 1;
            const lines = BOARDING_LINES_BY_DEST[p.destStopId] ?? BOARDING_LINES_BY_DEST[8];
            this.showCaption('যাত্রী', pickRandom(lines), 'normal', 3.4);
          }
          p.state = 'walkingToSeat';
        }
      } else if (p.state === 'walkingToSeat') {
        // Strict clip-proof interior path: doorInsideAnchor -> aisleEntry (0, 0.96, 3.10) -> aisle (0, 0.96, seat.z) -> seat
        p.walkPhase += dt * 6.5;
        p.char.poseWalk(p.walkPhase, 0.72);
        const cur = p.char.group.position;
        const speed = 2.05 * dt;

        if (cur.x > 0.06 && Math.abs(cur.z - aisleEntry.z) > 0.14 && cur.z > aisleEntry.z) {
          // Step cleanly diagonally from doorway landing into open walkway in front of Row 0
          const dx = aisleEntry.x - cur.x;
          const dz = aisleEntry.z - cur.z;
          const dist = Math.hypot(dx, dz);
          const step = Math.min(dist, speed);
          cur.x += (dx / dist) * step;
          cur.z += (dz / dist) * step;
          cur.y = aisleEntry.y;
          p.char.group.rotation.y = Math.atan2(dx, dz);
        } else if (Math.abs(cur.z - p.targetLocal.z) > 0.12 && Math.abs(cur.x) <= 0.12) {
          // Walk straight down central seat aisle (x = 0)
          cur.x = 0;
          const dz = p.targetLocal.z - cur.z;
          cur.z += Math.sign(dz) * Math.min(Math.abs(dz), speed);
          cur.y = aisleEntry.y;
          p.char.group.rotation.y = dz < 0 ? Math.PI : 0;
        } else if (Math.abs(cur.x - p.targetLocal.x) > 0.08 && Math.abs(cur.z - p.targetLocal.z) <= 0.14) {
          // Step sideways from central aisle into assigned seat
          const dx = p.targetLocal.x - cur.x;
          cur.x += Math.sign(dx) * Math.min(Math.abs(dx), speed);
          cur.y = p.targetLocal.y;
          p.char.group.rotation.y = dx >= 0 ? Math.PI / 2 : -Math.PI / 2;
        } else if (Math.abs(cur.z - p.targetLocal.z) > 0.12) {
          // Align onto central aisle first if still off-center
          cur.x += Math.sign(-cur.x) * Math.min(Math.abs(cur.x), speed);
          p.char.group.rotation.y = cur.x > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          cur.copy(p.targetLocal);
          p.char.group.rotation.y = 0;
          p.char.poseSit();
          p.state = 'seated';
        }
      } else if (p.state === 'walkingOut') {
        // Strict clip-proof alighting interior path: seat -> aisle (x=0) -> aisleEntry (0,0.96,3.10) -> doorInsideAnchor
        const cur = p.char.group.position;
        const speed = 2.05 * dt;

        if (cur.z < aisleEntry.z - 0.12 && Math.abs(cur.x) > 0.08) {
          // Step sideways from seat into central aisle
          p.walkPhase += dt * 6.4;
          p.char.poseWalk(p.walkPhase, 0.72);
          cur.x += Math.sign(-cur.x) * Math.min(Math.abs(cur.x), speed);
          p.char.group.rotation.y = cur.x > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else if (cur.z < aisleEntry.z - 0.12) {
          // Walk forward straight down central aisle (x = 0)
          p.walkPhase += dt * 6.6;
          p.char.poseWalk(p.walkPhase, 0.78);
          cur.x = 0;
          cur.z += Math.min(aisleEntry.z - cur.z, speed);
          cur.y = aisleEntry.y;
          p.char.group.rotation.y = 0;
        } else if (Math.hypot(insideAnchor.x - cur.x, insideAnchor.z - cur.z) > 0.1) {
          // Walk across open front entry walkway directly to doorInsideAnchor
          p.walkPhase += dt * 6.4;
          p.char.poseWalk(p.walkPhase, 0.74);
          const dx = insideAnchor.x - cur.x;
          const dz = insideAnchor.z - cur.z;
          const dist = Math.hypot(dx, dz);
          const step = Math.min(dist, speed);
          cur.x += (dx / dist) * step;
          cur.z += (dz / dist) * step;
          cur.y = insideAnchor.y;
          p.char.group.rotation.y = Math.atan2(dx, dz);
        } else {
          // Reached inside Door Anchor! Wait here if door is closed or busy.
          cur.copy(insideAnchor);
          p.char.group.rotation.y = Math.PI / 2;
          if (isDoorOpenEnough && !isDoorwayBusy()) {
            p.thresholdProgress = 0;
            p.state = 'exitingThreshold';
          } else {
            p.char.poseStand();
          }
        }
      } else if (p.state === 'exitingThreshold') {
        // Strictly step outward through open doorway threshold along z = 3.92:
        //   t: 0.0 -> 0.5  (doorInsideAnchorLocal -> doorStepLocal)
        //   t: 0.5 -> 1.0  (doorStepLocal -> doorOuterAnchorLocal)
        let t = p.thresholdProgress ?? 0;
        if (!this.doorOpen && t < 0.38) {
          // Door closed before passenger stepped outside -> hold inside doorway!
          t = Math.max(0, t - dt * 1.4);
          p.thresholdProgress = t;
          if (t === 0) {
            p.state = 'walkingOut';
            p.char.poseStand();
          }
          continue;
        }
        t = Math.min(1, t + dt * 1.15);
        p.thresholdProgress = t;
        p.walkPhase += dt * 6.4;
        p.char.poseWalk(p.walkPhase, 0.74);
        p.char.group.rotation.y = Math.PI / 2; // facing outward (+X) through open doorway

        if (t <= 0.5) {
          const u = t / 0.5;
          p.char.group.position.lerpVectors(insideAnchor, stepAnchor, u);
        } else {
          const u = (t - 0.5) / 0.5;
          p.char.group.position.lerpVectors(stepAnchor, outerAnchor, u);
        }

        if (t >= 1) {
          // Stepped cleanly outside onto road shoulder -> transfer to world space & walk away
          p.char.group.parent?.remove(p.char.group);
          this.scene.add(p.char.group);
          p.worldPos.copy(doorOuterWorld);
          p.char.group.position.copy(p.worldPos);
          p.timer = 0;
          p.state = 'departed';
        }
      } else if (p.state === 'departed') {
        p.timer += dt;
        p.walkPhase += dt * 5.8;
        p.char.poseWalk(p.walkPhase, 0.85);
        // Walk cleanly away from the road (+leftX, +leftZ)
        p.worldPos.x += leftX * 1.35 * dt;
        p.worldPos.z += leftZ * 1.35 * dt;
        p.worldPos.y = propGroundHeightAt(p.worldPos.x, p.worldPos.z);
        p.char.group.position.copy(p.worldPos);
        p.char.group.rotation.y = this.busHeading + Math.PI / 2;
        if (p.timer > 6) {
          p.char.group.parent?.remove(p.char.group);
          p.timer = 99;
        }
      }
    }

    // Prune fully exited passengers and far-behind roadside hailers
    this.passengers = this.passengers.filter((p) => {
      if (p.state === 'departed' && p.timer > 10) return false;
      if (p.isHail && p.state === 'waiting' && this.busPos.z - p.worldPos.z > 90) {
        p.char.group.parent?.remove(p.char.group);
        return false;
      }
      return true;
    });
  }

  private updateHailPassengers(dt: number) {
    // 1. Spawn random roadside flag-down passengers ahead of the bus (avoiding fixed bus stops)
    while (this.nextHailZ < this.busPos.z + 240 && this.nextHailZ < TOTAL_ROUTE_LENGTH - 120) {
      const z = this.nextHailZ;
      this.nextHailZ += 155 + Math.random() * 95;
      const nearStop = ROUTE_STOPS.some((s) => Math.abs(s.z - z) < 50);
      if (nearStop) continue;

      // Determine originStopId as the last passed stop so destinations are always ahead
      let lastStopId = 0;
      for (const s of ROUTE_STOPS) {
        if (s.z <= z) lastStopId = s.id;
      }
      if (lastStopId >= ROUTE_STOPS.length - 1) continue;

      const wx = roadCenterX(z) + ROAD_HALF_WIDTH + 1.15;
      const wy = propGroundHeightAt(wx, z);
      const destId = this.pickDynamicDestination(lastStopId);
      const fare = this.computeFare(lastStopId, destId);

      const char = createCharacter({
        seed: 5000 + this.nextPassengerId * 67,
        lungiMaps: this.textures.lungiMaps,
      });
      char.poseStand();
      char.group.position.set(wx, wy, z);
      char.group.rotation.y = -Math.PI / 2; // facing road to flag down passing buses
      this.scene.add(char.group);

      this.passengers.push({
        id: this.nextPassengerId++,
        char,
        destStopId: destId,
        originStopId: -1, // hail stop passenger (not tied to fixed stand)
        fare,
        seatIndex: -1,
        state: 'waiting',
        walkPhase: 0,
        targetLocal: new THREE.Vector3(),
        worldPos: new THREE.Vector3(wx, wy, z),
        timer: 0,
        isHail: true,
        hailState: 'idle',
        hailWavePhase: Math.random() * Math.PI * 2,
        hailCalled: false,
      });
    }

    // 2. Animate waving, roadside boarding, or missed-bus reactions
    const absKmh = Math.abs(this.busSpeed * 3.6);
    for (const p of this.passengers) {
      if (!p.isHail || p.state !== 'waiting') continue;

      const aheadZ = p.worldPos.z - this.busPos.z;
      const dist = Math.hypot(p.worldPos.x - this.busPos.x, aheadZ);

      if (aheadZ > -14 && aheadZ < 75) {
        // Wave hand enthusiastically toward approaching "ইতিহাস পরিবহন"
        p.hailState = 'waving';
        p.hailWavePhase = (p.hailWavePhase ?? 0) + dt * 9.5;
        p.char.rightArmPivot.rotation.set(-2.55, 0, -0.35 + Math.sin(p.hailWavePhase) * 0.42);
        p.char.body.rotation.x = 0.08;
        p.char.group.rotation.y = Math.atan2(this.busPos.x - p.worldPos.x, this.busPos.z - p.worldPos.z);

        // Shout Bengali hail caption once as bus gets within 55m
        if (!p.hailCalled && aheadZ < 55 && this.hailCaptionCooldown <= 0) {
          p.hailCalled = true;
          this.hailCaptionCooldown = 7.0;
          const destLines = BOARDING_LINES_BY_DEST[p.destStopId];
          const text = Math.random() < 0.55 || !destLines ? pickRandom(HAIL_LINES) : pickRandom(destLines);
          this.showCaption('রাস্তার যাত্রী', text, 'normal', 3.6);
        }

        // If player stops near flag-down passenger: queue outside Door Anchor (strictly enter only once door is open!)
        if (absKmh < 4.5 && dist < 19) {
          const freeSeat = this.seatOccupied.findIndex((occ) => !occ);
          if (freeSeat !== -1) {
            p.state = 'walkingToDoor';
            p.char.body.rotation.x = 0;
            if (!this.doorOpen && this.hailCaptionCooldown <= 0) {
              this.hailCaptionCooldown = 5.0;
              this.showCaption('হেলপার', 'ওস্তাদ, রাস্তার যাত্রী উঠবে — দরজা খোলেন (E)!', 'helper', 3.4);
            }
          }
        }
      } else if (aheadZ <= -14 && p.hailState === 'waving') {
        // Bus sped past! Lower hand & react
        p.hailState = 'missed';
        p.char.poseStand();
        if (this.hailCaptionCooldown <= 0 && absKmh > 12) {
          this.hailCaptionCooldown = 5.5;
          this.showCaption('রাস্তার যাত্রী', pickRandom(HAIL_MISSED_LINES), 'urge1', 3.2);
        }
      } else if (p.hailState === 'missed') {
        p.char.rightArmPivot.rotation.x = THREE.MathUtils.damp(p.char.rightArmPivot.rotation.x, 0, 5, dt);
        p.char.body.rotation.x = THREE.MathUtils.damp(p.char.body.rotation.x, 0, 5, dt);
      }
    }
  }

  /**
   * Timer-based Stop Patience / Urging (তাড়া দেওয়া):
   *   Stage 1 (mild ~10s):   "ভাই, গাড়ি ছাড়বেন কবে?"
   *   Stage 2 (medium ~22s): "ওস্তাদ, আর কতক্ষণ দাঁড়ায়া থাকবেন?"
   *   Stage 3 (strong ~36s): "ভাই, গাড়ি ছাড়েন নইলে অন্য বাসে উঠুম!"
   */
  private updatePatienceUrging(dt: number) {
    const absKmh = Math.abs(this.busSpeed * 3.6);
    const seatedCount = this.passengers.filter((p) => p.state === 'seated').length;
    const activelyBoarding = this.passengers.some(
      (p) =>
        p.state === 'walkingToDoor' ||
        p.state === 'enteringThreshold' ||
        p.state === 'walkingToSeat' ||
        p.state === 'walkingOut' ||
        p.state === 'exitingThreshold'
    );

    if (absKmh < 1.5 && seatedCount > 0 && !activelyBoarding) {
      this.stopIdleTimer += dt;
      this.patience = Math.max(0, 100 - this.stopIdleTimer * 2.25);

      if (this.stopIdleTimer >= 36 && this.urgeStage < 3) {
        this.urgeStage = 3;
        this.satisfaction = Math.max(10, this.satisfaction - 8);
        this.totalFareEarned = Math.max(0, this.totalFareEarned - 15);
        this.showCaption('যাত্রী (বিরক্ত)', pickRandom(URGING_LINES[3]), 'urge3', 5.2);
      } else if (this.stopIdleTimer >= 22 && this.urgeStage < 2) {
        this.urgeStage = 2;
        this.satisfaction = Math.max(15, this.satisfaction - 4);
        this.showCaption('যাত্রী', pickRandom(URGING_LINES[2]), 'urge2', 4.6);
      } else if (this.stopIdleTimer >= 10 && this.urgeStage < 1) {
        this.urgeStage = 1;
        this.showCaption('যাত্রী', pickRandom(URGING_LINES[1]), 'urge1', 4.2);
      }

      // If held past 52s at Stage 3, an impatient passenger actually gets off!
      if (this.stopIdleTimer > 52) {
        const quitter = this.passengers.find((p) => p.state === 'seated');
        if (quitter) {
          quitter.state = 'walkingOut';
          if (quitter.seatIndex >= 0) {
            this.seatOccupied[quitter.seatIndex] = false;
            quitter.seatIndex = -1;
          }
          this.stopIdleTimer = 34;
          this.totalFareEarned = Math.max(0, this.totalFareEarned - quitter.fare);
          this.showCaption('যাত্রী', 'আমি অন্য বাসে গেলাম, ধুর!', 'urge3', 4.2);
        }
      }
    } else if (absKmh >= 4) {
      this.stopIdleTimer = Math.max(0, this.stopIdleTimer - dt * 5);
      this.patience = THREE.MathUtils.damp(this.patience, 100, 1.5, dt);
      if (this.stopIdleTimer < 2) this.urgeStage = 0;

      // Occasional helper calling out route
      this.helperCallCooldown -= dt;
      if (this.helperCallCooldown <= 0 && !this.caption) {
        this.helperCallCooldown = 28 + Math.random() * 20;
        this.helperUrgentTimer = 3.6;
        this.showCaption('হেলপার', pickRandom(HELPER_CALL_LINES), 'helper', 3.8);
      }
    }
  }

  private updateFaceExpressions(dt: number, absKmh: number) {
    if (this.shockExprTimer > 0) this.shockExprTimer = Math.max(0, this.shockExprTimer - dt);
    if (this.helperUrgentTimer > 0) this.helperUrgentTimer = Math.max(0, this.helperUrgentTimer - dt);

    const isShocked = this.shockExprTimer > 0;
    const passengerExpr: FaceExpression = isShocked
      ? 'shocked'
      : this.urgeStage >= 1
        ? 'urgent'
        : 'neutral';
    const driverExpr: FaceExpression = isShocked ? 'shocked' : 'neutral';
    const helperExpr: FaceExpression = isShocked
      ? 'shocked'
      : this.helperUrgentTimer > 0 || this.urgeStage >= 2 || (absKmh < 3 && this.doorOpen)
        ? 'urgent'
        : 'neutral';

    this.bus.driver.setExpression(driverExpr);
    this.bus.helper.setExpression(helperExpr);

    for (const p of this.passengers) {
      if (
        p.state === 'seated' ||
        p.state === 'walkingToSeat' ||
        p.state === 'enteringThreshold' ||
        p.state === 'walkingOut' ||
        p.state === 'exitingThreshold'
      ) {
        p.char.setExpression(passengerExpr);
      } else if (p.isHail && p.hailState === 'waving') {
        p.char.setExpression('urgent');
      } else {
        p.char.setExpression('neutral');
      }
    }
  }

  private spawnDustBehindWheel(sideOffset: number) {
    const p = this.dustPool.find((d) => !d.active);
    if (!p) return;
    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const leftX = Math.cos(this.busHeading);
    const leftZ = -Math.sin(this.busHeading);

    p.active = true;
    p.age = 0;
    p.maxAge = 0.85 + Math.random() * 0.55;
    p.baseScale = 0.9 + Math.random() * 0.8;
    p.sprite.visible = true;
    p.sprite.position.set(
      this.busPos.x + leftX * sideOffset - fwdX * 3.1 + (Math.random() - 0.5) * 0.35,
      this.busPos.y + 0.35,
      this.busPos.z + leftZ * sideOffset - fwdZ * 3.1 + (Math.random() - 0.5) * 0.35
    );
    p.vel.set(
      (Math.random() - 0.5) * 1.4 - fwdX * 0.8,
      0.85 + Math.random() * 0.7,
      (Math.random() - 0.5) * 1.4 - fwdZ * 0.8
    );
  }

  private spawnExhaustPuff(dt: number, intensity: number, isPressingGas: boolean) {
    // Scale emission density strongly with throttle (tapers smoothly after gas release)
    const clamped = THREE.MathUtils.clamp(intensity, 0.08, 1.35);
    const ratePerSec = isPressingGas
      ? 9.0 + clamped * 20.0
      : clamped * 14.0;
    this.exhaustAccum = Math.min(3, this.exhaustAccum + dt * ratePerSec);
    if (this.exhaustAccum < 1) return;

    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const leftX = Math.cos(this.busHeading);
    const leftZ = -Math.sin(this.busHeading);
    this.bus.exhaustWorldOrigin.getWorldPosition(_v1);

    // Precompute day/night soot & subtle rim-lit slate colors
    const n = this.nightBlend;
    while (this.exhaustAccum >= 1) {
      this.exhaustAccum -= 1;
      const wantRim = this.smokeRimCounter++ % 3 === 0;
      const p =
        this.smokePool.find((d) => !d.active && d.isRim === wantRim) ||
        this.smokePool.find((d) => !d.active);
      if (!p) break;

      const power = THREE.MathUtils.clamp(clamped, 0.15, 1.0);
      const hardBoost = clamped > 1.0 ? clamped - 1.0 : 0;
      const ejectSpeed = 2.0 + power * 3.8 + hardBoost * 1.6 + Math.random() * 1.1;
      const sideJitter = (Math.random() - 0.5) * (0.45 + power * 0.95);
      const busCarry = this.busSpeed * 0.16;

      p.active = true;
      p.age = 0;
      p.intensity = power;
      p.maxAge = 1.15 + power * 0.85 + Math.random() * 0.45;
      p.baseScale = (p.isRim ? 0.50 : 0.38) + power * 0.28 + Math.random() * 0.16;
      p.growFactor = (p.isRim ? 3.5 : 2.9) + power * 2.4 + Math.random() * 0.7;
      p.maxOpacity = p.isRim
        ? THREE.MathUtils.lerp(0.24, 0.42, power) * (0.85 + n * 0.55)
        : THREE.MathUtils.lerp(0.46, 0.88, power);
      p.rotSpeed = (Math.random() - 0.5) * 1.45;

      const mat = p.sprite.material as THREE.SpriteMaterial;
      mat.rotation = Math.random() * Math.PI * 2;
      if (p.isRim) {
        // Cool charcoal rim in day -> subtle moonlit slate rim at night for clear silhouette
        mat.color.setRGB(
          THREE.MathUtils.lerp(0.17, 0.32, n),
          THREE.MathUtils.lerp(0.18, 0.37, n),
          THREE.MathUtils.lerp(0.20, 0.45, n)
        );
      } else {
        // Rich vintage diesel soot black
        const shade = Math.random() * 0.04;
        mat.color.setRGB(
          THREE.MathUtils.lerp(0.04 + shade, 0.07 + shade, n),
          THREE.MathUtils.lerp(0.04 + shade, 0.08 + shade, n),
          THREE.MathUtils.lerp(0.05 + shade, 0.11 + shade, n)
        );
      }
      mat.opacity = 0;

      p.sprite.visible = true;
      p.sprite.position.set(
        _v1.x + (Math.random() - 0.5) * 0.08,
        _v1.y + (Math.random() - 0.5) * 0.08,
        _v1.z + (Math.random() - 0.5) * 0.08
      );
      p.sprite.scale.set(p.baseScale, p.baseScale, 1);
      p.vel.set(
        -fwdX * ejectSpeed + leftX * sideJitter + fwdX * busCarry,
        0.35 + power * 0.72 + Math.random() * 0.42,
        -fwdZ * ejectSpeed + leftZ * sideJitter + fwdZ * busCarry
      );
    }
  }

  private spawnImpactEffects(x: number, y: number, z: number, severity: number) {
    // Burst dust puffs at contact point
    const dustCount = severity > 0.45 ? 5 : 3;
    for (let i = 0; i < dustCount; i++) {
      const p = this.dustPool.find((d) => !d.active);
      if (!p) break;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.6 + Math.random() * 0.4;
      p.baseScale = 0.75 + Math.random() * 0.55;
      p.sprite.visible = true;
      p.sprite.position.set(
        x + (Math.random() - 0.5) * 0.6,
        y + 0.2 + Math.random() * 0.6,
        z + (Math.random() - 0.5) * 0.6
      );
      p.vel.set(
        (Math.random() - 0.5) * 4.5,
        1.2 + Math.random() * 1.8,
        (Math.random() - 0.5) * 4.5
      );
    }

    // Burst bright metallic impact sparks
    const sparkCount = Math.min(12, Math.max(5, Math.round(severity * 12)));
    for (let i = 0; i < sparkCount; i++) {
      const s = this.sparkPool.find((sp) => !sp.active);
      if (!s) break;
      s.active = true;
      s.age = 0;
      s.maxAge = 0.24 + Math.random() * 0.22;
      s.mesh.visible = true;
      s.mesh.position.set(x, y + 0.35 + Math.random() * 0.55, z);
      s.vel.set(
        (Math.random() - 0.5) * 8.5,
        2.2 + Math.random() * 4.2,
        (Math.random() - 0.5) * 8.5
      );
    }
  }

  private resolveCollisions() {
    const busHalfW = 1.26;
    const busHalfL = 5.1;
    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const leftX = Math.cos(this.busHeading);
    const leftZ = -Math.sin(this.busHeading);

    // 1. Player bus vs all 25 AI traffic vehicles (no pass-through!)
    for (const v of this.traffic.vehicles) {
      const dx = v.pos.x - this.busPos.x;
      const dz = v.pos.z - this.busPos.z;
      // Quick broadphase reject
      if (Math.abs(dz) > busHalfL + v.halfL + 1.5 || Math.abs(dx) > busHalfL + v.halfL + 1.5) continue;

      // Project vehicle center into bus-local coordinates
      const lx = dx * leftX + dz * leftZ;
      const lz = dx * fwdX + dz * fwdZ;

      const relAng = v.heading - this.busHeading;
      const c = Math.abs(Math.cos(relAng));
      const s = Math.abs(Math.sin(relAng));
      const vHalfX = c * v.halfW + s * v.halfL;
      const vHalfZ = s * v.halfW + c * v.halfL;

      const ox = busHalfW + vHalfX - Math.abs(lx);
      const oz = busHalfL + vHalfZ - Math.abs(lz);

      if (ox > 0 && oz > 0) {
        const contactX = (this.busPos.x + v.pos.x) * 0.5;
        const contactZ = (this.busPos.z + v.pos.z) * 0.5;
        const contactY = Math.max(this.busPos.y, v.pos.y) + 0.8;

        // Separate along minimum penetration axis (heavy bus pushes lighter vehicle more)
        const lighterShare = v.kind === 'bus' ? 0.5 : v.kind === 'microbus' ? 0.65 : 0.82;
        const busShare = 1 - lighterShare;
        if (ox < oz) {
          const sign = lx >= 0 ? 1 : -1;
          const pushX = leftX * sign * ox;
          const pushZ = leftZ * sign * ox;
          this.busPos.x -= pushX * busShare;
          this.busPos.z -= pushZ * busShare;
          v.pos.x += pushX * lighterShare;
          v.pos.z += pushZ * lighterShare;
          this.suspVelRoll -= sign * 0.35;
        } else {
          const sign = lz >= 0 ? 1 : -1;
          const pushX = fwdX * sign * oz;
          const pushZ = fwdZ * sign * oz;
          this.busPos.x -= pushX * busShare;
          this.busPos.z -= pushZ * busShare;
          v.pos.x += pushX * lighterShare;
          v.pos.z += pushZ * lighterShare;
          this.suspVelPitch += sign * 0.28;
        }
        v.pos.y = groundHeightAt(v.pos.x, v.pos.z);
        const maxLat = Math.max(0.5, ROAD_HALF_WIDTH - v.halfW - 0.14);
        const syncedLane = THREE.MathUtils.clamp(v.pos.x - roadCenterX(v.pos.z), -maxLat, maxLat);
        v.laneOffset = syncedLane;
        v.targetLane = syncedLane;
        v.collisionYieldTimer = 0.65;
        v.group.position.copy(v.pos);

        if (v.hitCooldown <= 0) {
          // Skip rear-collision bounce, sparks, audio & reactions if vehicle is queued behind stopped bus
          const isQueuedBehindRear =
            v.dir === ROUTE_DIR &&
            Math.abs(this.busSpeed) < 1.5 &&
            (v.aiState === 'waiting' || v.aiState === 'approach_stop') &&
            lz < -busHalfL + 1.2;

          if (isQueuedBehindRear) {
            v.speed = 0;
            v.hitCooldown = 0.25;
            continue;
          }

          const relSpeed = Math.abs(this.busSpeed - v.speed * v.dir * Math.cos(relAng));
          const severity = THREE.MathUtils.clamp(relSpeed / 14, 0.25, 1.0);
          v.hitCooldown = 0.75;
          v.speed *= 0.25;

          // Rebound & slow player bus
          const impactSign = this.busSpeed >= 0 ? -1 : 1;
          this.busSpeed = Math.abs(this.busSpeed) > 2.2
            ? this.busSpeed * 0.35 + impactSign * (1.2 + severity * 1.4)
            : impactSign * 0.8;
          this.camShake = Math.min(1, this.camShake + 0.45 + severity * 0.55);
          if (severity > 0.55) {
            this.hitstopTimer = 0.035;
          }
          this.audio.playCollisionImpact(severity);
          this.spawnImpactEffects(contactX, contactY, contactZ, severity);
          this.shockExprTimer = Math.max(this.shockExprTimer, 2.8);
          this.satisfaction = Math.max(10, this.satisfaction - Math.round(3 + severity * 5));

          if (this.collisionCaptionCooldown <= 0) {
            this.collisionCaptionCooldown = 2.2;
            this.showCaption('যাত্রী', pickRandom(COLLISION_LINES), 'bump', 3.4);
          }
        }
      }
    }

    // 2. Player bus vs roadside static colliders (bus stands, tea stalls, haat-bazaars)
    const colliders = this.world.getActiveColliders(this.busPos.z, 90);
    const bHalfWorldX = Math.abs(leftX) * busHalfW + Math.abs(fwdX) * busHalfL;
    const bHalfWorldZ = Math.abs(leftZ) * busHalfW + Math.abs(fwdZ) * busHalfL;

    for (const c of colliders) {
      const dx = this.busPos.x - c.x;
      const dz = this.busPos.z - c.z;
      const ox = bHalfWorldX + c.halfW - Math.abs(dx);
      const oz = bHalfWorldZ + c.halfL - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) {
          this.busPos.x += (dx >= 0 ? 1 : -1) * ox;
        } else {
          this.busPos.z += (dz >= 0 ? 1 : -1) * oz;
        }

        const impactSpeed = Math.abs(this.busSpeed);
        if (impactSpeed > 1.2) {
          const severity = THREE.MathUtils.clamp(impactSpeed / 14, 0.25, 1.0);
          this.busSpeed = -Math.sign(this.busSpeed) * Math.min(2.2, impactSpeed * 0.35);
          this.camShake = Math.min(1, this.camShake + 0.4 + severity * 0.5);
          this.audio.playCollisionImpact(severity);
          this.shockExprTimer = Math.max(this.shockExprTimer, 2.6);
          this.spawnImpactEffects(
            (this.busPos.x + c.x) * 0.5,
            this.busPos.y + 1.0,
            (this.busPos.z + c.z) * 0.5,
            severity
          );
          if (this.collisionCaptionCooldown <= 0) {
            this.collisionCaptionCooldown = 2.2;
            this.showCaption('যাত্রী', pickRandom(COLLISION_LINES), 'bump', 3.4);
          }
        } else {
          this.busSpeed *= 0.25;
        }
      }
    }
  }

  private pushOutsideBusBox(pos: THREE.Vector3, marginX: number, marginZ: number, marginY: number) {
    const dx = pos.x - this.busPos.x;
    const dz = pos.z - this.busPos.z;
    const dy = pos.y - this.busPos.y;
    if (dy < -0.25 || dy > marginY) return;

    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const leftX = Math.cos(this.busHeading);
    const leftZ = -Math.sin(this.busHeading);

    const lx = dx * leftX + dz * leftZ;
    const lz = dx * fwdX + dz * fwdZ;

    if (Math.abs(lx) < marginX && Math.abs(lz) < marginZ) {
      const penX = marginX - Math.abs(lx);
      const penZ = marginZ - Math.abs(lz);
      const penY = marginY - dy;

      if (penY <= penX && penY <= penZ) {
        pos.y = this.busPos.y + marginY;
      } else if (penX < penZ) {
        const newLx = (lx >= 0 ? 1 : -1) * marginX;
        pos.x = this.busPos.x + leftX * newLx + fwdX * lz;
        pos.z = this.busPos.z + leftZ * newLx + fwdZ * lz;
      } else {
        const newLz = (lz >= 0 ? 1 : -1) * marginZ;
        pos.x = this.busPos.x + leftX * lx + fwdX * newLz;
        pos.z = this.busPos.z + leftZ * lx + fwdZ * newLz;
      }
    }
  }

  private applyCockpitCamera(shakeX: number, shakeY: number) {
    // Strictly inside cabin: behind cracked windshield (z=5.06) and in front of driver seat back (z=3.24)
    this.bus.driver.head.visible = false;
    _cockpitPos.set(-0.68, 0.88 + 1.44, 3.66);
    this.bus.chassisGroup.localToWorld(_cockpitPos);
    this.camera.position.set(_cockpitPos.x + shakeX * 0.4, _cockpitPos.y + shakeY * 0.5, _cockpitPos.z);

    this.bus.chassisGroup.getWorldQuaternion(_quat);
    _cockpitDir.set(
      Math.sin(this.cockpitYaw) * Math.cos(this.cockpitPitch),
      Math.sin(this.cockpitPitch) - 0.1,
      Math.cos(this.cockpitYaw) * Math.cos(this.cockpitPitch)
    );
    _cockpitDir.applyQuaternion(_quat);
    _cockpitLook.copy(this.camera.position).addScaledVector(_cockpitDir, 10);
    this.camera.lookAt(_cockpitLook);
  }

  private applyChaseCamera(shakeX: number, shakeY: number, dt: number, snap: boolean) {
    this.bus.driver.head.visible = true;
    const fwdX = Math.sin(this.busHeading);
    const fwdZ = Math.cos(this.busHeading);
    const sideX = Math.cos(this.busHeading);
    const sideZ = -Math.sin(this.busHeading);
    const speedRatio = Math.min(1, Math.abs(this.busSpeed) / 22);

    const chaseDist = 11.4 + speedRatio * 2.2;
    const chaseHeight = 4.35 + speedRatio * 0.35;
    _chasePos.set(
      this.busPos.x - fwdX * chaseDist + sideX * this.steerAngle * 1.15 + shakeX,
      this.busPos.y + chaseHeight + shakeY,
      this.busPos.z - fwdZ * chaseDist + sideZ * this.steerAngle * 1.15
    );
    const desiredMinY = groundHeightAt(_chasePos.x, _chasePos.z) + 1.8;
    if (_chasePos.y < desiredMinY) _chasePos.y = desiredMinY;
    this.pushOutsideBusBox(_chasePos, 1.95, 5.75, 3.95);

    if (snap) {
      this.camera.position.copy(_chasePos);
    } else {
      this.camera.position.lerp(_chasePos, 1 - Math.exp(-6.5 * dt));
    }

    // Re-clamp final lens position above terrain & outside bus box
    const finalMinY = groundHeightAt(this.camera.position.x, this.camera.position.z) + 1.8;
    if (this.camera.position.y < finalMinY) this.camera.position.y = finalMinY;
    this.pushOutsideBusBox(this.camera.position, 1.95, 5.75, 3.95);

    _chaseLook.set(
      this.busPos.x + fwdX * 3.8,
      this.busPos.y + 1.85,
      this.busPos.z + fwdZ * 3.8
    );
    this.camera.lookAt(_chaseLook);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 60 + speedRatio * 9, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  private updateParticles(dt: number) {
    for (const p of this.dustPool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.maxAge;
      p.sprite.position.addScaledVector(p.vel, dt);
      const scale = p.baseScale * (1 + t * 2.1);
      p.sprite.scale.set(scale, scale, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = (1 - t) * 0.38;
    }

    const smokeDrag = Math.exp(-1.85 * dt);
    for (const s of this.smokePool) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }
      const t = s.age / s.maxAge;
      // Billowing upward thermal buoyancy + horizontal air drag
      s.vel.y += (1.1 + s.intensity * 1.15) * dt;
      s.vel.x *= smokeDrag;
      s.vel.z *= smokeDrag;
      s.sprite.position.addScaledVector(s.vel, dt);

      const scale = s.baseScale * (1 + Math.pow(t, 0.82) * s.growFactor);
      s.sprite.scale.set(scale, scale, 1);

      const mat = s.sprite.material as THREE.SpriteMaterial;
      mat.rotation += s.rotSpeed * dt;
      // Soft fade-in at pipe tip, dense hold, then smooth billowing fade-out
      if (t < 0.12) {
        mat.opacity = (t / 0.12) * s.maxOpacity;
      } else if (t < 0.34) {
        mat.opacity = s.maxOpacity;
      } else {
        const u = (t - 0.34) / 0.66;
        mat.opacity = Math.pow(1 - u, 1.55) * s.maxOpacity;
      }
    }

    for (const s of this.sparkPool) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = s.age / s.maxAge;
      s.vel.y -= 14.0 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += dt * 14;
      s.mesh.rotation.y += dt * 11;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
    }
  }

  private syncBusTransform() {
    this.bus.root.position.copy(this.busPos);
    this.bus.root.rotation.set(0, this.busHeading, 0);
    this.bus.chassisGroup.position.y = this.suspY;
    this.bus.chassisGroup.rotation.set(this.suspPitch, 0, this.suspRoll);
  }

  private updateCamera(dt: number) {
    // Title screen slow cinematic golden-hour pan around the weathered "ইতিহাস পরিবহন" bus
    if (this.phase === 'title') {
      this.bus.driver.head.visible = true;
      const ang = this.animTime * 0.14 + 0.58;
      const dist = 10.6;
      const tx = this.busPos.x + Math.sin(ang) * dist;
      const tz = this.busPos.z + Math.cos(ang) * dist + 0.8;
      const ty = this.busPos.y + 2.55 + Math.sin(this.animTime * 0.3) * 0.25;
      _titlePos.set(tx, ty, tz);
      _titleLook.set(this.busPos.x + 0.2, this.busPos.y + 1.65, this.busPos.z + 0.4);
      this.camera.position.lerp(_titlePos, 0.08);
      this.camera.lookAt(_titleLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.cameraMode === 'orbit') {
      this.bus.driver.head.visible = true;
      // Gently carry orbit target along when driving while preserving full free inspection
      _orbitDelta.set(
        this.busPos.x - this.orbitControls.target.x,
        0,
        this.busPos.z - this.orbitControls.target.z
      );
      if (Math.abs(this.busSpeed) > 0.2) {
        const follow = Math.min(1, dt * 6);
        this.orbitControls.target.x += _orbitDelta.x * follow;
        this.orbitControls.target.z += _orbitDelta.z * follow;
        this.camera.position.x += _orbitDelta.x * follow;
        this.camera.position.z += _orbitDelta.z * follow;
      }
      this.orbitControls.update();
      // Terrain & bus bounding-box collision clamping so inspection never clips geometry
      this.pushOutsideBusBox(this.camera.position, 1.65, 5.45, 3.8);
      const minY = groundHeightAt(this.camera.position.x, this.camera.position.z) + 0.45;
      if (this.camera.position.y < minY) {
        this.camera.position.y = minY;
      }
      return;
    }

    const shakeX = (Math.random() - 0.5) * 0.14 * this.camShake;
    const shakeY = (Math.random() - 0.5) * 0.16 * this.camShake;

    if (this.cameraMode === 'cockpit') {
      this.applyCockpitCamera(shakeX, shakeY);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 70, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    this.applyChaseCamera(shakeX, shakeY, dt, this.snapChaseNext);
    this.snapChaseNext = false;
  }

  private emitSnapshot() {
    const absKmh = Math.abs(this.busSpeed * 3.6);
    const passengerCount = this.passengers.filter(
      (p) =>
        p.state === 'seated' ||
        p.state === 'walkingToSeat' ||
        p.state === 'walkingOut' ||
        p.state === 'exitingThreshold'
    ).length;

    const { index: nearIdx, dist: nearDist } = this.getNearestStopIndex();
    const nextStop =
      ROUTE_STOPS.find((s) => s.z > this.busPos.z + 20) ??
      ROUTE_STOPS[ROUTE_STOPS.length - 1];
    const currentStop =
      ROUTE_STOPS[nearIdx] ?? ROUTE_STOPS[0];
    const waitingAtStop = this.passengers.filter(
      (p) => p.state === 'waiting' && p.originStopId === nearIdx
    ).length;

    this.onSnapshot({
      phase: this.phase,
      cameraMode: this.cameraMode,
      speedKmh: Math.round(absKmh),
      gear: absKmh < 0.8 ? 'N' : this.reverseGear ? 'R' : 'D',
      reverse: this.reverseGear,
      doorOpen: this.doorOpen,
      hornActive: this.keysHeld.has('KeyF') || this.keysHeld.has('KeyG') || this.externalInput.horn,
      steerAngle: this.steerAngle,
      passengerCount,
      waitingAtStop: nearDist < 40 ? waitingAtStop : 0,
      totalFareEarned: this.totalFareEarned,
      totalPassengersCarried: this.totalPassengersCarried,
      distanceMeters: Math.max(0, Math.round(this.busPos.z)),
      currentStopNameBn: currentStop.nameBn,
      nextStopNameBn: nextStop.nameBn,
      distanceToNextStopMeters: Math.max(0, Math.round(nextStop.z - this.busPos.z)),
      atStopIndex: nearDist < 24 ? nearIdx : null,
      progressRatio: Math.max(0, Math.min(1, this.busPos.z / TOTAL_ROUTE_LENGTH)),
      patience: Math.round(this.patience),
      urgeStage: this.urgeStage,
      satisfaction: Math.round(this.satisfaction),
      muted: this.audio.isMuted(),
      nightMode: this.nightMode,
      headlightsOn: this.headlightsOn,
      caption: this.caption,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
    });
  }

  // Event handlers
  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      this.startGame(0);
      return;
    }
    if (e.repeat) return;

    this.keysHeld.add(e.code);
    if (e.code === 'Digit0' || e.code === 'Numpad0') this.setCameraMode('cockpit');
    if (e.code === 'Digit1' || e.code === 'Numpad1') this.setCameraMode('chase');
    if (e.code === 'Digit2' || e.code === 'Numpad2') this.setCameraMode('orbit');
    if (e.code === 'KeyE') this.toggleDoor();
    if (e.code === 'KeyC') this.cycleCamera();
    if (e.code === 'KeyR' && this.phase === 'playing') this.toggleReverse();
    if (e.code === 'KeyM') this.toggleMute();
    if (e.code === 'KeyN') this.toggleNightMode();
    if (e.code === 'KeyL') this.toggleHeadlights();
    if (e.code === 'Escape' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.togglePause();
    }
    if (e.code === 'KeyF' || e.code === 'KeyG') {
      this.audio.setHorn(true);
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
    if (e.code === 'KeyF' || e.code === 'KeyG') {
      this.audio.setHorn(this.externalInput.horn || this.keysHeld.has('KeyF') || this.keysHeld.has('KeyG'));
    }
  };

  private handleWindowBlur = () => {
    this.keysHeld.clear();
    this.externalInput.throttle = 0;
    this.externalInput.brake = 0;
    this.externalInput.steer = 0;
    this.externalInput.horn = false;
    this.audio.setHorn(false);
  };

  private handleTouchMove = (e: TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button')) return;
    e.preventDefault();
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.cameraMode === 'cockpit' && this.activeCamPointerId === null) {
      this.activeCamPointerId = e.pointerId;
      this.isDraggingCockpit = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCockpit || this.cameraMode !== 'cockpit') return;
    if (e.pointerId !== this.activeCamPointerId) return; // ignore secondary finger to prevent shake
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    // Allow turning left/right and glancing back at helper & seated passengers
    this.cockpitYaw = THREE.MathUtils.clamp(this.cockpitYaw - dx * 0.0045, -2.4, 2.4);
    this.cockpitPitch = THREE.MathUtils.clamp(this.cockpitPitch - dy * 0.0035, -0.5, 0.4);
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.activeCamPointerId) {
      this.isDraggingCockpit = false;
      this.activeCamPointerId = null;
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    document.removeEventListener('touchmove', this.handleTouchMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.orbitControls.dispose();
    this.traffic.dispose();
    if (this.dustPool.length > 0) {
      for (const p of this.dustPool) {
        (p.sprite.material as THREE.Material).dispose();
      }
      this.dustPool = [];
    }
    if (this.smokePool.length > 0) {
      for (const s of this.smokePool) {
        (s.sprite.material as THREE.Material).dispose();
      }
      this.smokePool = [];
    }
    if (this.sparkPool.length > 0) {
      this.sparkPool[0].mesh.geometry.dispose();
      for (const s of this.sparkPool) {
        (s.mesh.material as THREE.Material).dispose();
      }
      this.sparkPool = [];
    }
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.starsPoints.geometry.dispose();
    (this.starsPoints.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();
    (this.moonHalo.material as THREE.Material).dispose();
    this.world.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

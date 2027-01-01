import * as THREE from 'three';
import { ProceduralTextureSet, createSignTexture } from './textures';
import { ArticulatedCharacter, createCharacter } from './characters';
import { ROAD_HALF_WIDTH, groundHeightAt, roadCenterX, roadHeadingAt } from './worldMath';
import { ROUTE_STOPS } from './types';

// Dynamically detect true route forward direction (+1 or -1) from start -> terminal stops
export const ROUTE_DIR: 1 | -1 =
  ROUTE_STOPS[ROUTE_STOPS.length - 1].z >= ROUTE_STOPS[0].z ? 1 : -1;

export type TrafficKind = 'bus' | 'microbus' | 'rickshaw_van' | 'pa_van' | 'bicycle';

export interface TrafficVehicle {
  id: number;
  kind: TrafficKind;
  group: THREE.Group;
  driver: ArticulatedCharacter;
  wheels: THREE.Object3D[];
  laneOffset: number; // +X = left lane (same dir +Z), -X = right lane (oncoming -Z)
  baseLaneOffset: number;
  dir: 1 | -1;
  baseSpeed: number; // m/s
  speed: number;
  pos: THREE.Vector3;
  heading: number;
  halfW: number;
  halfL: number;
  height: number;
  hitCooldown: number;
  pedalPhase: number;
  overtaking: boolean;
  braking: boolean;
  overtakeSide: number;
  aiState: 'cruise' | 'approach_stop' | 'waiting' | 'overtaking' | 'merge';
  waitTimer: number;
  waitDuration: number;
  targetLane: number;
  collisionYieldTimer: number;
  // Lighting & indicator states
  headlightMat: THREE.MeshStandardMaterial;
  headlightHaloMat: THREE.SpriteMaterial;
  beamMat: THREE.MeshBasicMaterial;
  headlightBeams: THREE.Object3D[];
  headlightHalos: THREE.Sprite[];
  tailMat: THREE.MeshStandardMaterial;
  brakeGlowMat: THREE.SpriteMaterial;
  brakeHalos: THREE.Sprite[];
  blinkerLeftMat: THREE.MeshStandardMaterial;
  blinkerRightMat: THREE.MeshStandardMaterial;
  blinkerDir: -1 | 0 | 1; // -1 = -X (right side facing +Z), +1 = +X (left side facing +Z)
  blinkerTimer: number;
  dipFactor: number; // 1 = normal beam, ~0.42 = dipped, ~1.55 = brief polite flash
}

const BUS_LIVERIES = ['#2e5282', '#7a2f2e', '#b57b24', '#26615a', '#964c2d'];
const MICRO_COLORS = ['#d8d9d6', '#b8bec2', '#2c4c6b', '#cbbda1', '#5a6369'];
const VAN_COLORS = ['#2e6e49', '#a63e2e', '#2f5d8f', '#c28a2e', '#6f4a82'];
const BIKE_COLORS = ['#1f2224', '#2b5e43', '#8a2b2b', '#2b4f78', '#52493d'];

/**
 * Creates 25 AI traffic vehicles with VISIBLE seated/mounted drivers on EVERY vehicle:
 *   - 5 other buses
 *   - 5 microbuses
 *   - 5 rickshaw-vans
 *   - 5 pa-van (pedal cargo vans)
 *   - 5 bicycles
 */
export class TrafficManager {
  public vehicles: TrafficVehicle[] = [];
  private scene: THREE.Scene;
  private textures: ProceduralTextureSet;

  private wheelDarkMat: THREE.MeshStandardMaterial;
  private chromeMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial;
  private tintGlassMat: THREE.MeshStandardMaterial;
  private sackMat: THREE.MeshStandardMaterial;
  private rustPatchMat: THREE.MeshStandardMaterial;
  private mudMat: THREE.MeshStandardMaterial;
  private headlightMat: THREE.MeshStandardMaterial;
  private tailLightMat: THREE.MeshStandardMaterial;
  private beamGeoLarge: THREE.CylinderGeometry;
  private beamGeoSmall: THREE.CylinderGeometry;
  private routeBoardTex: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.textures = textures;

    this.wheelDarkMat = new THREE.MeshStandardMaterial({ color: '#222120', roughness: 0.9 });
    this.chromeMat = new THREE.MeshStandardMaterial({ color: '#b4b8b5', roughness: 0.32, metalness: 0.85 });
    this.woodMat = new THREE.MeshStandardMaterial({ color: '#7a5a38', roughness: 0.92 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: '#8ba8a8', roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.48 });
    this.tintGlassMat = new THREE.MeshStandardMaterial({ color: '#253138', roughness: 0.2, metalness: 0.35, transparent: true, opacity: 0.68 });
    this.sackMat = new THREE.MeshStandardMaterial({ color: '#b59a6a', roughness: 0.96 });
    this.rustPatchMat = new THREE.MeshStandardMaterial({ color: '#6e3b23', roughness: 0.96, metalness: 0.18 });
    this.mudMat = new THREE.MeshStandardMaterial({ color: '#5c462e', roughness: 0.98, metalness: 0.04 });
    this.headlightMat = new THREE.MeshStandardMaterial({ color: '#fff2c2', emissive: '#e6c26e', emissiveIntensity: 0.35, roughness: 0.2 });
    this.tailLightMat = new THREE.MeshStandardMaterial({ color: '#b82e24', emissive: '#6e1610', emissiveIntensity: 0.25, roughness: 0.35 });
    // Shared beam cone geometries (narrow bright top UV.y=1 at lamp, wide faded base forward along +Z)
    this.beamGeoLarge = new THREE.CylinderGeometry(0.14, 2.05, 19, 10, 1, true);
    this.beamGeoLarge.translate(0, -9.5, 0);
    this.beamGeoLarge.rotateX(-Math.PI / 2);

    this.beamGeoSmall = new THREE.CylinderGeometry(0.08, 1.05, 8.8, 8, 1, true);
    this.beamGeoSmall.translate(0, -4.4, 0);
    this.beamGeoSmall.rotateX(-Math.PI / 2);

    this.routeBoardTex = createSignTexture(
      'মিরপুর · সাভার · রংপুর',
      'লোকাল সার্ভিস',
      '#1b472d',
      '#f5e4a8',
      '#d9a441',
      4,
      true
    );

    const roster: TrafficKind[] = [
      'bus', 'bus', 'bus', 'bus', 'bus',
      'microbus', 'microbus', 'microbus', 'microbus', 'microbus',
      'rickshaw_van', 'rickshaw_van', 'rickshaw_van', 'rickshaw_van', 'rickshaw_van',
      'pa_van', 'pa_van', 'pa_van', 'pa_van', 'pa_van',
      'bicycle', 'bicycle', 'bicycle', 'bicycle', 'bicycle',
    ];

    roster.forEach((kind, idx) => {
      const v = this.buildVehicle(kind, idx);
      this.vehicles.push(v);
      this.scene.add(v.group);
    });

    this.resetAround(0);
  }

  public resetAround(playerZ: number) {
    this.vehicles.forEach((v, idx) => {
      // Spread vehicles evenly ahead and slightly behind player along route
      const spreadZ = playerZ + 45 + (idx - 3) * 26 + ((idx * 17) % 14);
      const dir: 1 | -1 = idx % 2 === 0 ? -1 : 1; // Bangladesh LHT: oncoming on -X, same-dir on +X
      const baseLane =
        v.kind === 'bicycle' || v.kind === 'pa_van' || v.kind === 'rickshaw_van'
          ? dir * (ROAD_HALF_WIDTH - 1.35)
          : dir * 2.15;

      v.dir = dir;
      v.baseLaneOffset = baseLane;
      v.laneOffset = baseLane;
      v.speed = v.baseSpeed;
      v.hitCooldown = 0;
      v.overtaking = false;
      v.braking = false;
      v.overtakeSide = -dir;
      v.aiState = 'cruise';
      v.waitTimer = 0;
      v.targetLane = baseLane;
      v.collisionYieldTimer = 0;
      const x = roadCenterX(spreadZ) + baseLane;
      v.pos.set(x, groundHeightAt(x, spreadZ), spreadZ);
      v.heading = roadHeadingAt(spreadZ) + (dir === -1 ? Math.PI : 0);
      v.group.position.copy(v.pos);
      v.group.rotation.y = v.heading;
    });
  }

  public update(dt: number, playerPos: THREE.Vector3, playerHeading: number, playerSpeed = 0, nightBlend = 0) {
    // Strictly clamp frame delta time so physics & steering never spike or jitter
    const stepDt = Math.min(Math.max(dt, 0.001), 0.05);
    const n = THREE.MathUtils.clamp(nightBlend, 0, 1);

    const playerHalfW = 1.26;
    const playerHalfL = 5.1;
    const playerLane = playerPos.x - roadCenterX(playerPos.z);
    const playerDirZ = Math.cos(playerHeading) * playerSpeed;
    const playerStopped = Math.abs(playerSpeed) < 1.1;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.hitCooldown > 0) v.hitCooldown = Math.max(0, v.hitCooldown - stepDt);
      if (v.collisionYieldTimer > 0) v.collisionYieldTimer = Math.max(0, v.collisionYieldTimer - stepDt);

      // Recycle vehicle smoothly if too far behind or ahead of player
      const dzFromPlayer = v.pos.z - playerPos.z;
      if (dzFromPlayer < -115) {
        const newZ = playerPos.z + 240 + Math.random() * 180;
        const newX = roadCenterX(newZ) + v.baseLaneOffset;
        v.pos.set(newX, groundHeightAt(newX, newZ), newZ);
        v.laneOffset = v.baseLaneOffset;
        v.targetLane = v.baseLaneOffset;
        v.speed = v.baseSpeed;
        v.aiState = 'cruise';
        v.waitTimer = 0;
        v.overtaking = false;
        v.braking = false;
        v.collisionYieldTimer = 0;
      } else if (dzFromPlayer > 440) {
        const newZ = playerPos.z - 55 - Math.random() * 45;
        const newX = roadCenterX(newZ) + v.baseLaneOffset;
        v.pos.set(newX, groundHeightAt(newX, newZ), newZ);
        v.laneOffset = v.baseLaneOffset;
        v.targetLane = v.baseLaneOffset;
        v.speed = v.baseSpeed;
        v.aiState = 'cruise';
        v.waitTimer = 0;
        v.overtaking = false;
        v.braking = false;
        v.collisionYieldTimer = 0;
      }

      const maxLat = Math.max(0.5, ROAD_HALF_WIDTH - v.halfW - 0.14);
      const vCenterLane = v.pos.x - roadCenterX(v.pos.z);
      let desiredSpeed = v.baseSpeed;
      let desiredLane = v.baseLaneOffset;
      let wantsBrake = false;

      // Helper: check if a candidate passing lane has clearance from oncoming/other vehicles
      const isLaneClear = (candLane: number, minAhead: number, maxAhead: number): boolean => {
        for (let j = 0; j < this.vehicles.length; j++) {
          if (i === j) continue;
          const o = this.vehicles[j];
          const relZ = (o.pos.z - v.pos.z) * v.dir;
          if (relZ < minAhead || relZ > maxAhead) continue;
          const oLane = o.pos.x - roadCenterX(o.pos.z);
          if (Math.abs(oLane - candLane) < v.halfW + o.halfW + 0.75) return false;
        }
        return true;
      };

      // Pick the open adjacent lane/shoulder side around the player bus (always clamped in road bounds)
      const pickPassLaneAroundPlayer = (): number => {
        const rightRoom = playerLane + ROAD_HALF_WIDTH; // space on -X side
        const leftRoom = ROAD_HALF_WIDTH - playerLane;  // space on +X side
        const preferredSign = rightRoom >= leftRoom ? -1 : 1;
        const candidate =
          preferredSign === -1
            ? Math.min(-1.2, playerLane - (playerHalfW + v.halfW + 0.85))
            : Math.max(1.2, playerLane + (playerHalfW + v.halfW + 0.85));
        return THREE.MathUtils.clamp(candidate, -maxLat, maxLat);
      };

      // 1. Rear Traffic Queue State Machine: APPROACH_STOP -> WAITING (>= 6s) -> OVERTAKING -> MERGE
      const aheadPlayerZ = (playerPos.z - v.pos.z) * ROUTE_DIR * v.dir;
      const signedPlayerDist = (playerPos.z - v.pos.z) * ROUTE_DIR;
      const playerGap = signedPlayerDist - (v.halfL + playerHalfL);
      const latPlayer = Math.abs(playerLane - vCenterLane);
      const sameLaneBlocked = latPlayer < v.halfW + playerHalfW + 1.05;
      const SAFE_STOP_GAP = 9.5; // hard minimum bumper-to-bumper rear stop clearance (meters)
      let maxAllowedAlongRoute = Infinity; // hard no-ramming bumper cap along ROUTE_DIR

      v.blinkerDir = 0;
      let targetDip = 1.0;

      if (v.dir === ROUTE_DIR) {
        if (v.aiState === 'overtaking') {
          // Stay committed in overtake lane until clearly past front bumper of player bus
          desiredLane = THREE.MathUtils.clamp(v.targetLane, -maxLat, maxLat);
          desiredSpeed = Math.max(v.baseSpeed * 1.05, playerStopped ? 8.8 : Math.max(0, playerDirZ * ROUTE_DIR) + 3.0);
          v.overtaking = true;
          v.waitTimer = 0;
          // Turn indicator blinker ON toward passing side while overtaking
          v.blinkerDir = v.targetLane >= v.baseLaneOffset ? 1 : -1;

          if (signedPlayerDist < -(playerHalfL + v.halfL + 8.5)) {
            v.aiState = 'merge';
            v.overtaking = false;
            v.targetLane = v.baseLaneOffset;
          }
        } else if (v.aiState === 'merge') {
          desiredLane = v.baseLaneOffset;
          desiredSpeed = v.baseSpeed;
          v.overtaking = false;
          v.waitTimer = 0;
          // Blink back toward home cruising lane while merging
          v.blinkerDir = v.baseLaneOffset >= v.laneOffset ? 1 : -1;
          if (Math.abs(v.laneOffset - v.baseLaneOffset) < 0.08) {
            v.aiState = 'cruise';
            v.blinkerDir = 0;
          }
        } else if (v.aiState === 'waiting') {
          // Hold completely stationary >= 9.5m behind rear bumper while waiting
          v.overtaking = false;
          desiredLane = v.baseLaneOffset;

          if (!sameLaneBlocked || signedPlayerDist <= 0 || playerGap > 24) {
            v.aiState = 'cruise';
            v.waitTimer = 0;
          } else if (!playerStopped) {
            v.aiState = 'approach_stop';
            v.waitTimer = 0;
          } else {
            desiredSpeed = 0;
            v.speed = 0;
            wantsBrake = true;
            maxAllowedAlongRoute = playerPos.z * ROUTE_DIR - (playerHalfL + v.halfL + SAFE_STOP_GAP);
            v.waitTimer += stepDt;

            const passLane = pickPassLaneAroundPlayer();
            const enoughRoom = Math.abs(passLane - playerLane) >= v.halfW + playerHalfW + 0.45;
            const oncomingLookahead = n > 0.3 ? 68 : 56;
            const passClear = enoughRoom && isLaneClear(passLane, -10, oncomingLookahead);

            // Pre-signal blinker in final 1.4s before pulling out (authentic highway courtesy)
            if (passClear && v.waitTimer >= Math.max(4.6, v.waitDuration - 1.4)) {
              v.blinkerDir = passLane >= v.baseLaneOffset ? 1 : -1;
            }

            // ONLY overtake after waitTimer >= 6s AND no oncoming traffic blocks the passing lane
            if (v.waitTimer >= Math.max(6.0, v.waitDuration) && passClear) {
              v.aiState = 'overtaking';
              v.overtaking = true;
              v.overtakeSide = Math.sign(passLane) || -1;
              v.targetLane = passLane;
              v.waitTimer = 0;
              desiredLane = passLane;
              desiredSpeed = Math.max(v.baseSpeed * 1.04, 8.6);
              maxAllowedAlongRoute = Infinity;
              v.blinkerDir = passLane >= v.baseLaneOffset ? 1 : -1;
            }
          }
        } else {
          // 'cruise' or 'approach_stop'
          if (signedPlayerDist > 0 && playerGap < 56 && sameLaneBlocked) {
            maxAllowedAlongRoute = playerPos.z * ROUTE_DIR - (playerHalfL + v.halfL + SAFE_STOP_GAP);
            v.overtaking = false;

            if (playerStopped) {
              // APPROACH_STOP: smoothly decelerate early into hard stop >= 9.5m behind rear bumper
              v.aiState = 'approach_stop';
              if (playerGap <= SAFE_STOP_GAP + 0.4) {
                desiredSpeed = 0;
                v.speed = 0;
                wantsBrake = true;
                v.aiState = 'waiting';
                v.waitTimer = 0;
              } else {
                const ratio = THREE.MathUtils.clamp((playerGap - SAFE_STOP_GAP) / 44, 0, 1);
                desiredSpeed = Math.min(desiredSpeed, Math.sqrt(ratio) * v.baseSpeed * 0.9);
                wantsBrake = desiredSpeed < v.speed - 0.35;
              }
            } else if (v.baseSpeed > playerDirZ * ROUTE_DIR + 1.4 && playerGap < 24) {
              const passLane = pickPassLaneAroundPlayer();
              const enoughRoom = Math.abs(passLane - playerLane) >= v.halfW + playerHalfW + 0.45;
              const oncomingLookahead = n > 0.3 ? 64 : 52;
              if (enoughRoom && isLaneClear(passLane, -10, oncomingLookahead)) {
                v.aiState = 'overtaking';
                v.overtaking = true;
                v.overtakeSide = Math.sign(passLane) || -1;
                v.targetLane = passLane;
                v.waitTimer = 0;
                desiredLane = passLane;
                desiredSpeed = Math.max(v.baseSpeed * 1.06, Math.max(0, playerDirZ * ROUTE_DIR) + 3.0);
                maxAllowedAlongRoute = Infinity;
                v.blinkerDir = passLane >= v.baseLaneOffset ? 1 : -1;
              } else {
                v.aiState = 'approach_stop';
                const ratio = THREE.MathUtils.clamp((playerGap - SAFE_STOP_GAP) / 30, 0, 1);
                const followBase = Math.max(0, playerDirZ * ROUTE_DIR);
                desiredSpeed = Math.min(desiredSpeed, followBase + (v.baseSpeed - followBase) * ratio);
                wantsBrake = desiredSpeed < v.speed - 0.35;
              }
            } else {
              v.aiState = 'approach_stop';
              const ratio = THREE.MathUtils.clamp((playerGap - SAFE_STOP_GAP) / 32, 0, 1);
              const followBase = Math.max(0, playerDirZ * ROUTE_DIR);
              desiredSpeed = Math.min(desiredSpeed, followBase + (v.baseSpeed - followBase) * ratio);
              wantsBrake = desiredSpeed < v.speed - 0.4;
            }
          } else {
            v.aiState = 'cruise';
            v.overtaking = false;
            v.waitTimer = 0;
          }
        }
      } else {
        // Oncoming vehicle (-ROUTE_DIR): smoothly yield toward outer shoulder/edge when passing player bus
        const yieldWindowAhead = n > 0.3 ? 66 : 48;
        if (aheadPlayerZ > -14 && aheadPlayerZ < yieldWindowAhead) {
          const edgeSign = v.baseLaneOffset < 0 ? -1 : 1;
          const extraEdge = n > 0.3 ? 1.55 : 1.25;
          desiredLane = edgeSign * Math.min(maxLat, Math.abs(v.baseLaneOffset) + extraEdge);
          if (latPlayer < v.halfW + playerHalfW + 0.7) {
            desiredSpeed = Math.min(desiredSpeed, v.baseSpeed * (n > 0.3 ? 0.6 : 0.68));
            wantsBrake = desiredSpeed < v.speed - 0.35;
          }
          // Polite rural highway beam dipper feel: brief flash around 40-52m, then dip smoothly while passing
          if (aheadPlayerZ > 40 && aheadPlayerZ < 52 && n > 0.25) {
            targetDip = 1.55;
          } else if (aheadPlayerZ > -2 && aheadPlayerZ <= 34) {
            targetDip = 0.44;
          }
        }
      }

      // 2. Smooth AI-to-AI queue braking (prevents rear vehicles from ramming queued vehicles into the bus!)
      for (let j = 0; j < this.vehicles.length; j++) {
        if (i === j) continue;
        const o = this.vehicles[j];
        if (o.dir !== v.dir) continue;
        const relZ = (o.pos.z - v.pos.z) * v.dir;
        const aiGap = relZ - (v.halfL + o.halfL);
        if (relZ <= 0 || aiGap > 34) continue;
        const oLane = o.pos.x - roadCenterX(o.pos.z);
        if (Math.abs(oLane - vCenterLane) < v.halfW + o.halfW + 0.6) {
          const safeAiGap = 4.2;
          if (v.dir === ROUTE_DIR) {
            maxAllowedAlongRoute = Math.min(
              maxAllowedAlongRoute,
              o.pos.z * ROUTE_DIR - (v.halfL + o.halfL + 3.8)
            );
          }
          if (aiGap <= safeAiGap) {
            desiredSpeed = 0;
            wantsBrake = true;
            if (o.speed < 0.5 && v.speed < 0.6) v.speed = 0;
          } else {
            const r = THREE.MathUtils.clamp((aiGap - safeAiGap) / 26, 0, 1);
            const follow = o.speed + (v.baseSpeed - o.speed) * Math.sqrt(r) * 0.72;
            desiredSpeed = Math.min(desiredSpeed, follow);
            if (desiredSpeed < v.speed - 0.35) wantsBrake = true;
          }
        }
      }

      // Do NOT run opposing hard lane-snapping right after a solid collision impulse!
      if (v.collisionYieldTimer > 0) {
        desiredLane = THREE.MathUtils.clamp(v.pos.x - roadCenterX(v.pos.z), -maxLat, maxLat);
        v.laneOffset = desiredLane;
        v.targetLane = desiredLane;
        desiredSpeed = Math.min(desiredSpeed, v.speed * 0.85);
      } else {
        v.targetLane = THREE.MathUtils.clamp(desiredLane, -maxLat, maxLat);
      }

      v.braking = wantsBrake;

      // Strong crisp braking when approaching a stopped queue; gentle acceleration otherwise
      const brakeRate = desiredSpeed === 0 ? 7.8 : 5.8;
      const speedAlpha = 1 - Math.exp(-(wantsBrake ? brakeRate : v.aiState === 'overtaking' ? 2.6 : 2.1) * stepDt);
      v.speed = THREE.MathUtils.lerp(v.speed, desiredSpeed, speedAlpha);
      if (desiredSpeed === 0 && v.speed < 0.25) v.speed = 0;

      // Smooth lateral lane transition with lerp + deadzone (zero jitter/vibration!)
      const laneDiff = v.targetLane - v.laneOffset;
      if (Math.abs(laneDiff) > 0.04) {
        const laneAlpha = 1 - Math.exp(-(v.aiState === 'overtaking' ? 2.6 : 2.1) * stepDt);
        v.laneOffset = THREE.MathUtils.lerp(v.laneOffset, v.targetLane, laneAlpha);
      } else {
        v.laneOffset = v.targetLane;
      }

      let nextZ = v.pos.z + v.dir * v.speed * stepDt;
      // Mathematical no-ramming bumper cap along true ROUTE_DIR (never crosses >= 9.5m stop line!)
      if (v.dir === ROUTE_DIR && Number.isFinite(maxAllowedAlongRoute)) {
        const along = nextZ * ROUTE_DIR;
        if (along > maxAllowedAlongRoute) {
          nextZ = maxAllowedAlongRoute * ROUTE_DIR;
          v.speed = 0;
          if (v.aiState === 'approach_stop') {
            v.aiState = 'waiting';
            v.waitTimer = 0;
          }
        }
      }

      const nextX = roadCenterX(nextZ) + v.laneOffset;
      const roadH = roadHeadingAt(nextZ);
      const steerYaw =
        Math.abs(laneDiff) > 0.08
          ? THREE.MathUtils.clamp(laneDiff * 0.095 * v.dir, -0.18, 0.18)
          : 0;
      const desiredHeading = roadH + (v.dir === -1 ? Math.PI : 0) - steerYaw;

      // Smooth heading lerp (avoid abrupt angle snapping)
      const hDiff = Math.atan2(Math.sin(desiredHeading - v.heading), Math.cos(desiredHeading - v.heading));
      v.heading += hDiff * (1 - Math.exp(-6.0 * stepDt));

      v.pos.set(nextX, groundHeightAt(nextX, nextZ), nextZ);
      v.group.position.copy(v.pos);
      v.group.rotation.y = v.heading;

      // Spin wheels
      const spinStep = (v.speed / 0.42) * stepDt;
      for (const w of v.wheels) {
        w.rotation.x += spinStep;
      }

      // Pedal animation for rickshaw-van, pa-van, and bicycle riders
      if (v.kind === 'rickshaw_van' || v.kind === 'pa_van' || v.kind === 'bicycle') {
        v.pedalPhase += stepDt * (2.5 + v.speed * 1.4);
        v.driver.leftLegPivot.rotation.x = -0.85 + Math.sin(v.pedalPhase) * 0.45;
        v.driver.rightLegPivot.rotation.x = -0.85 - Math.sin(v.pedalPhase) * 0.45;
        v.driver.body.rotation.x = 0.14 + Math.sin(v.pedalPhase * 2) * 0.03;
      }

      // Update per-vehicle headlights, dip/flash beams, brake lights & overtaking blinkers
      v.dipFactor = THREE.MathUtils.damp(v.dipFactor, targetDip, 6.0, stepDt);
      const lightsOn = n > 0.15;
      const isMotorized = v.kind === 'bus' || v.kind === 'microbus';
      const distToPlayer = Math.abs(v.pos.z - playerPos.z);
      const showBeams = lightsOn && distToPlayer < 175;

      v.headlightMat.emissiveIntensity = lightsOn
        ? (isMotorized ? 2.4 : 1.7) * v.dipFactor * (0.45 + n * 0.7)
        : 0.28;
      v.headlightHaloMat.opacity = showBeams
        ? (isMotorized ? 0.56 : 0.42) * n * Math.min(1.3, v.dipFactor)
        : 0;
      v.beamMat.opacity = showBeams
        ? (isMotorized ? 0.2 : 0.13) * n * Math.min(1.25, v.dipFactor)
        : 0;
      for (const h of v.headlightHalos) h.visible = showBeams;
      for (const b of v.headlightBeams) b.visible = showBeams;

      // Brake lights: bright red rear emissive + glow when braking or stopped (speed < 0.7)
      const isBrakingOrStopped = v.braking || Math.abs(v.speed) < 0.7;
      if (isBrakingOrStopped) {
        v.tailMat.emissiveIntensity = 2.8 + n * 1.4;
        v.brakeGlowMat.opacity = (isMotorized ? 0.42 : 0.34) + n * 0.42;
        for (const s of v.brakeHalos) {
          s.visible = distToPlayer < 150;
          const sc = isMotorized ? 1.25 : 0.78;
          s.scale.set(sc, sc * 0.85, 1);
        }
      } else if (lightsOn) {
        v.tailMat.emissiveIntensity = 0.8 + n * 0.6;
        v.brakeGlowMat.opacity = 0.12 + n * 0.2;
        for (const s of v.brakeHalos) {
          s.visible = distToPlayer < 140;
          const sc = isMotorized ? 0.85 : 0.55;
          s.scale.set(sc, sc * 0.8, 1);
        }
      } else {
        v.tailMat.emissiveIntensity = 0.2;
        v.brakeGlowMat.opacity = 0;
        for (const s of v.brakeHalos) s.visible = false;
      }

      // Turn indicators / blinkers (amber pulse ~3.5 Hz when overtaking/merging/pre-signaling)
      if (v.blinkerDir !== 0) {
        v.blinkerTimer += stepDt;
        const blinkOn = Math.floor(v.blinkerTimer * 3.5) % 2 === 0;
        v.blinkerLeftMat.emissiveIntensity = v.blinkerDir === 1 && blinkOn ? 2.8 + n * 1.2 : 0.15;
        v.blinkerRightMat.emissiveIntensity = v.blinkerDir === -1 && blinkOn ? 2.8 + n * 1.2 : 0.15;
      } else {
        v.blinkerTimer = 0;
        v.blinkerLeftMat.emissiveIntensity = 0.15;
        v.blinkerRightMat.emissiveIntensity = 0.15;
      }
    }
  }

  private buildVehicle(kind: TrafficKind, idx: number): TrafficVehicle {
    const group = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const variant = idx % 5;

    let halfW = 1.1;
    let halfL = 3.8;
    let height = 2.8;
    let baseSpeed = 8.5;

    // Per-vehicle light materials & arrays (allows independent dip/flash beams, brake glow & blinkers!)
    const vHeadlightMat = new THREE.MeshStandardMaterial({ color: '#fff2c2', emissive: '#f5d27d', emissiveIntensity: 0.3, roughness: 0.18 });
    const vHeadlightHaloMat = new THREE.SpriteMaterial({
      map: this.textures.glowSpriteMap,
      color: '#ffe9b0',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const vBeamMat = new THREE.MeshBasicMaterial({
      map: this.textures.beamConeMap,
      color: '#ffe8b2',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const vTailMat = new THREE.MeshStandardMaterial({ color: '#b82e24', emissive: '#ff2418', emissiveIntensity: 0.22, roughness: 0.28 });
    const vBrakeGlowMat = new THREE.SpriteMaterial({
      map: this.textures.glowSpriteMap,
      color: '#ff2e22',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const vBlinkerLeftMat = new THREE.MeshStandardMaterial({ color: '#d87b22', emissive: '#ff961c', emissiveIntensity: 0.15, roughness: 0.28 });
    const vBlinkerRightMat = new THREE.MeshStandardMaterial({ color: '#d87b22', emissive: '#ff961c', emissiveIntensity: 0.15, roughness: 0.28 });
    const headlightBeams: THREE.Object3D[] = [];
    const headlightHalos: THREE.Sprite[] = [];
    const brakeHalos: THREE.Sprite[] = [];

    const addFrontLamp = (lx: number, ly: number, lz: number, large: boolean) => {
      const halo = new THREE.Sprite(vHeadlightHaloMat);
      halo.position.set(lx, ly, lz + 0.18);
      const hs = large ? 1.15 : 0.72;
      halo.scale.set(hs, hs, 1);
      halo.visible = false;
      group.add(halo);
      headlightHalos.push(halo);

      const beam = new THREE.Mesh(large ? this.beamGeoLarge : this.beamGeoSmall, vBeamMat);
      beam.position.set(lx, ly - 0.04, lz + 0.05);
      beam.rotation.x = 0.085;
      beam.renderOrder = 6;
      beam.visible = false;
      group.add(beam);
      headlightBeams.push(beam);
    };

    const addTailGlow = (lx: number, ly: number, lz: number) => {
      const halo = new THREE.Sprite(vBrakeGlowMat);
      halo.position.set(lx, ly, lz - 0.18);
      halo.scale.set(0.9, 0.72, 1);
      halo.visible = false;
      group.add(halo);
      brakeHalos.push(halo);
    };

    const addBlinkers = (hw: number, y: number, zFront: number, zRear: number) => {
      const indGeo = new THREE.BoxGeometry(0.14, 0.09, 0.06);
      for (const zPos of [zFront, zRear]) {
        const indL = new THREE.Mesh(indGeo, vBlinkerLeftMat); // +X = left side facing +Z
        indL.position.set(hw, y, zPos);
        group.add(indL);
        const indR = new THREE.Mesh(indGeo, vBlinkerRightMat); // -X = right side facing +Z
        indR.position.set(-hw, y, zPos);
        group.add(indR);
      }
    };

    const driver = createCharacter({
      seed: 3000 + idx * 53,
      lungiMaps: this.textures.lungiMaps,
    });

    if (kind === 'bus') {
      // 5 distinct Bangladeshi bus silhouettes & liveries (ALL with visible seated drivers!)
      const busSpecs = [
        // 0: Green local bus with roof rack & route board
        { len: 8.8, w: 2.34, lowerH: 1.32, upperH: 1.0, roofY: 2.95, bodyColor: '#25613b', upperColor: '#2d7044', stripeColor: '#e5d4a1', bumperColor: '#2a2c2b', speed: 13.4 },
        // 1: Yellow-blue coach with side stripe & slightly bent bumper
        { len: 9.8, w: 2.42, lowerH: 1.38, upperH: 1.08, roofY: 3.12, bodyColor: '#1f4f85', upperColor: '#e0a928', stripeColor: '#f5e8c4', bumperColor: '#b5bab7', speed: 16.4 },
        // 2: Maroon minibus with small windows & rear ladder
        { len: 6.9, w: 2.18, lowerH: 1.24, upperH: 0.92, roofY: 2.74, bodyColor: '#6e2328', upperColor: '#7a2b30', stripeColor: '#d99a52', bumperColor: '#262423', speed: 14.2 },
        // 3: White-sky city bus with large grille & roof unit
        { len: 9.4, w: 2.38, lowerH: 1.34, upperH: 1.04, roofY: 3.04, bodyColor: '#4fa3cf', upperColor: '#e6eaeb', stripeColor: '#236e99', bumperColor: '#3a4247', speed: 14.8 },
        // 4: Faded grey vintage bus with rust patches & uneven headlights
        { len: 8.3, w: 2.28, lowerH: 1.28, upperH: 0.96, roofY: 2.84, bodyColor: '#737672', upperColor: '#8d9088', stripeColor: '#4f4e48', bumperColor: '#4d463e', speed: 12.2 },
      ];
      const spec = busSpecs[variant] ?? { ...busSpecs[0], bodyColor: BUS_LIVERIES[variant] };
      const bodyMat = new THREE.MeshStandardMaterial({ color: spec.bodyColor, roughness: variant === 4 ? 0.92 : 0.68, metalness: variant === 4 ? 0.14 : 0.28 });
      const upperMat = new THREE.MeshStandardMaterial({ color: spec.upperColor, roughness: variant === 4 ? 0.9 : 0.64, metalness: 0.24 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: spec.stripeColor, roughness: 0.72 });
      const bumperMat = new THREE.MeshStandardMaterial({ color: spec.bumperColor, roughness: variant === 1 ? 0.36 : 0.78, metalness: variant === 1 ? 0.78 : 0.35 });

      const hl = spec.len * 0.5;
      const hw = spec.w * 0.5;

      // Lower chassis body
      const body = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.lowerH, spec.len), bodyMat);
      body.position.y = 0.68 + spec.lowerH * 0.5;
      body.castShadow = true;
      group.add(body);

      // Upper skirt / accent band
      const upperBand = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.02, 0.34, spec.len + 0.02), upperMat);
      upperBand.position.y = 0.68 + spec.lowerH - 0.16;
      group.add(upperBand);

      // Side livery stripe
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(spec.w + 0.04, variant === 1 ? 0.24 : 0.14, spec.len + 0.04),
        stripeMat
      );
      stripe.position.y = variant === 1 ? 1.48 : 1.32;
      group.add(stripe);
      if (variant === 1) {
        // Extra diagonal/angled coach accent stripe on yellow-blue coach
        const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.05, 0.1, spec.len * 0.78), upperMat);
        stripe2.position.set(0, 1.24, -0.35);
        group.add(stripe2);
      }

      // Roof cap
      const roof = new THREE.Mesh(new THREE.BoxGeometry(spec.w, 0.2, spec.len), upperMat);
      roof.position.y = spec.roofY;
      roof.castShadow = true;
      group.add(roof);

      // Rear solid back wall & front dash header
      const winCenterY = spec.roofY - spec.upperH * 0.5 - 0.06;
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.upperH, 0.16), bodyMat);
      backWall.position.set(0, winCenterY, -hl + 0.08);
      group.add(backWall);

      const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(spec.w, 0.2, 0.22), upperMat);
      frontHeader.position.set(0, spec.roofY - 0.14, hl - 0.1);
      group.add(frontHeader);

      // Window pillars (Maroon minibus has closer pillars for smaller windows!)
      const pillarCount = variant === 2 ? 6 : 5;
      for (const px of [-hw + 0.07, hw - 0.07]) {
        for (let pIdx = 0; pIdx < pillarCount; pIdx++) {
          const pz = -hl + 0.25 + (pIdx / (pillarCount - 1)) * (spec.len - 0.45);
          const pilW = variant === 2 ? 0.26 : 0.14;
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.12, spec.upperH + 0.04, pilW), upperMat);
          pil.position.set(px, winCenterY, pz);
          group.add(pil);
        }
      }
      // Small lower sill strip on maroon minibus so windows look visibly shorter
      if (variant === 2) {
        const sill = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.01, 0.24, spec.len - 0.2), bodyMat);
        sill.position.y = winCenterY - spec.upperH * 0.36;
        group.add(sill);
      }

      // Transparent windshield & side glass so seated driver is clearly visible!
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.22, spec.upperH - 0.08), this.glassMat);
      ws.position.set(0, winCenterY, hl - 0.02);
      group.add(ws);

      const sideW = new THREE.Mesh(new THREE.PlaneGeometry(spec.len - 0.45, variant === 2 ? spec.upperH - 0.3 : spec.upperH - 0.14), this.glassMat);
      sideW.rotation.y = Math.PI / 2;
      sideW.position.set(hw - 0.02, variant === 2 ? winCenterY + 0.12 : winCenterY, 0);
      group.add(sideW);
      const sideW2 = sideW.clone();
      sideW2.rotation.y = -Math.PI / 2;
      sideW2.position.x = -hw + 0.02;
      group.add(sideW2);

      // Front bumper (variant 1 = slightly bent/tilted!)
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.12, 0.24, 0.22), bumperMat);
      bumper.position.set(0, 0.62, hl + 0.08);
      if (variant === 1) {
        bumper.rotation.z = 0.055;
        bumper.rotation.y = -0.04;
        bumper.position.y = 0.59;
      }
      group.add(bumper);

      // Variant-specific exterior signature details
      if (variant === 0) {
        // Green local bus: steel roof rack + cargo bundles + front route board
        const rackLen = spec.len * 0.62;
        for (const rx of [-hw + 0.18, hw - 0.18]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, rackLen), this.chromeMat);
          rail.position.set(rx, spec.roofY + 0.22, -0.5);
          group.add(rail);
        }
        for (const rz of [-0.5 - rackLen * 0.5, -0.5 + rackLen * 0.5]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(spec.w - 0.3, 0.06, 0.06), this.chromeMat);
          bar.position.set(0, spec.roofY + 0.32, rz);
          group.add(bar);
        }
        const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 1.35), this.sackMat);
        cargo.position.set(-0.2, spec.roofY + 0.26, -0.8);
        group.add(cargo);

        const board = new THREE.Mesh(
          new THREE.PlaneGeometry(1.75, 0.36),
          new THREE.MeshStandardMaterial({ map: this.routeBoardTex, roughness: 0.72 })
        );
        board.position.set(0, spec.roofY + 0.18, hl + 0.02);
        group.add(board);
      } else if (variant === 2) {
        // Maroon minibus: rear roof access ladder
        for (const lx of [0.52, 0.84]) {
          const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.95, 6), this.chromeMat);
          rail.position.set(lx, 1.85, -hl - 0.09);
          group.add(rail);
        }
        for (let r = 0; r < 6; r++) {
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), this.chromeMat);
          rung.rotation.z = Math.PI / 2;
          rung.position.set(0.68, 1.05 + r * 0.32, -hl - 0.09);
          group.add(rung);
        }
      } else if (variant === 3) {
        // White-sky city bus: large front slatted grille + roof AC unit
        const grilleBg = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.56, 0.08), this.wheelDarkMat);
        grilleBg.position.set(0, 1.06, hl + 0.01);
        group.add(grilleBg);
        for (let s = 0; s < 4; s++) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.04, 0.1), this.chromeMat);
          slat.position.set(0, 0.88 + s * 0.12, hl + 0.02);
          group.add(slat);
        }
        const acUnit = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.38, 2.35), upperMat);
        acUnit.position.set(0, spec.roofY + 0.27, 0.35);
        group.add(acUnit);
        const acVent = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.18, 0.08), this.wheelDarkMat);
        acVent.position.set(0, spec.roofY + 0.27, 1.54);
        group.add(acVent);
      } else if (variant === 4) {
        // Faded grey vintage bus: visible rust patches + roof spare tire + uneven headlights
        for (const [rx, ry, rz, rw, rh, rl] of [
          [hw + 0.01, 0.96, 1.8, 0.04, 0.42, 1.4],
          [-hw - 0.01, 1.04, -1.2, 0.04, 0.5, 1.8],
          [hw + 0.01, 0.88, -2.6, 0.04, 0.35, 1.1],
          [-0.55, 0.92, hl + 0.01, 0.72, 0.34, 0.04],
          [0.4, 1.55, -hl - 0.01, 0.95, 0.38, 0.04],
        ]) {
          const patch = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rl), this.rustPatchMat);
          patch.position.set(rx, ry, rz);
          group.add(patch);
        }
        const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 12), this.wheelDarkMat);
        spare.position.set(0.25, spec.roofY + 0.22, -1.4);
        group.add(spare);
      }

      // Headlights (uneven/crooked on faded grey vintage bus!) + beam cones + brake glow + blinkers
      for (const side of [-1, 1]) {
        const hlMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 10), vHeadlightMat);
        hlMesh.rotation.x = Math.PI / 2;
        const yOff = variant === 4 && side === 1 ? -0.1 : 0;
        const xOff = variant === 4 && side === -1 ? -0.05 : 0;
        const hlX = side * (hw - 0.32) + xOff;
        const hlY = 1.02 + yOff;
        hlMesh.position.set(hlX, hlY, hl + 0.03);
        if (variant === 4 && side === 1) hlMesh.rotation.z = 0.24;
        group.add(hlMesh);
        addFrontLamp(hlX, hlY, hl + 0.06, true);

        const tlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), vTailMat);
        tlMesh.position.set(side * (hw - 0.32), 1.05, -hl - 0.02);
        group.add(tlMesh);
        addTailGlow(side * (hw - 0.32), 1.05, -hl - 0.04);
      }
      addBlinkers(hw - 0.16, 1.28, hl + 0.04, -hl - 0.03);

      // 4 wheels
      const wheelZ = hl * 0.62;
      const wheelR = variant === 2 ? 0.42 : 0.48;
      for (const [wx, wz] of [[-hw + 0.12, wheelZ], [hw - 0.12, wheelZ], [-hw + 0.12, -wheelZ], [hw - 0.12, -wheelZ]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.3, 14), this.wheelDarkMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, wheelR, wz);
        group.add(w);
        wheels.push(w);
      }

      // Seated visible driver (RHD = -X)
      driver.poseSit();
      driver.group.position.set(-hw * 0.5, 1.12, hl - 1.25);
      driver.leftArmPivot.rotation.set(-0.85, 0.15, 0.1);
      driver.rightArmPivot.rotation.set(-0.85, -0.15, -0.1);
      group.add(driver.group);

      halfW = hw + 0.04;
      halfL = hl + 0.08;
      height = spec.roofY + 0.25;
      baseSpeed = spec.speed;
    } else if (kind === 'microbus') {
      // 5 distinct rural Bangladeshi microbus designs (ALL with sliding doors, windshields & visible seated drivers!)
      const microSpecs = [
        // 0: Silver high-roof micro
        { len: 4.85, w: 1.9, lowerH: 0.94, roofY: 2.28, color: '#bfc4c7', trimColor: '#363b40', speed: 16.0 },
        // 1: White family micro with chrome grille
        { len: 4.6, w: 1.88, lowerH: 0.92, roofY: 1.98, color: '#e6e8e5', trimColor: '#4d5257', speed: 16.6 },
        // 2: Navy blue tourist micro with roof carrier
        { len: 4.75, w: 1.9, lowerH: 0.94, roofY: 2.04, color: '#1f3b5c', trimColor: '#c9a44a', speed: 15.6 },
        // 3: Mud-splashed cream micro
        { len: 4.65, w: 1.88, lowerH: 0.92, roofY: 1.98, color: '#d8ccb0', trimColor: '#5c4b37', speed: 14.5 },
        // 4: Dark silver office micro
        { len: 4.7, w: 1.88, lowerH: 0.94, roofY: 2.0, color: '#5c6369', trimColor: '#1f2326', speed: 17.4 },
      ];
      const spec = microSpecs[variant] ?? { ...microSpecs[0], color: MICRO_COLORS[variant] };
      const bodyMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: variant === 3 ? 0.85 : variant === 0 || variant === 4 ? 0.36 : 0.5,
        metalness: variant === 0 || variant === 4 ? 0.62 : 0.25,
      });
      const trimMat = new THREE.MeshStandardMaterial({ color: spec.trimColor, roughness: 0.62, metalness: 0.3 });

      const hl = spec.len * 0.5;
      const hw = spec.w * 0.5;
      const winH = spec.roofY - (0.42 + spec.lowerH) - 0.08;
      const winY = 0.42 + spec.lowerH + winH * 0.5;

      // Lower body
      const lower = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.lowerH, spec.len), bodyMat);
      lower.position.y = 0.42 + spec.lowerH * 0.5;
      lower.castShadow = true;
      group.add(lower);

      // Sloped nose hood & bumper
      const nose = new THREE.Mesh(new THREE.BoxGeometry(spec.w - 0.04, 0.54, 0.72), bodyMat);
      nose.position.set(0, 0.72, hl - 0.32);
      group.add(nose);

      const bumper = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.08, 0.2, 0.18), trimMat);
      bumper.position.set(0, 0.46, hl + 0.04);
      group.add(bumper);

      // Roof cap (variant 0 gets tall rounded high-roof cap!)
      const roofLen = spec.len - 0.65;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(spec.w - 0.06, variant === 0 ? 0.34 : 0.16, roofLen), bodyMat);
      roof.position.set(0, variant === 0 ? spec.roofY - 0.08 : spec.roofY, -0.22);
      roof.castShadow = true;
      group.add(roof);

      // Pillars
      for (const px of [-hw + 0.08, hw - 0.08]) {
        for (const pz of [-hl + 0.18, -0.25, hl - 0.85]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.1, winH + 0.1, 0.12), bodyMat);
          pil.position.set(px, winY, pz);
          group.add(pil);
        }
      }

      // Sliding door rail & seam on left (+X) passenger side
      const slideRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.35), trimMat);
      slideRail.position.set(hw + 0.01, 0.42 + spec.lowerH - 0.06, -0.95);
      group.add(slideRail);
      const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.04, spec.lowerH - 0.08, 0.03), this.wheelDarkMat);
      doorSeam.position.set(hw + 0.01, 0.42 + spec.lowerH * 0.5, -0.1);
      group.add(doorSeam);
      const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.14), this.chromeMat);
      doorHandle.position.set(hw + 0.02, 1.02, -0.28);
      group.add(doorHandle);

      // Front windshield (always clear enough to see seated driver!) + side glass
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.22, winH), this.glassMat);
      ws.position.set(0, winY, hl - 0.68);
      ws.rotation.x = -0.28;
      group.add(ws);

      const rearSideMat = variant === 4 ? this.tintGlassMat : this.glassMat;
      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(roofLen - 0.35, winH - 0.06), rearSideMat);
      sideGlass.rotation.y = Math.PI / 2;
      sideGlass.position.set(hw - 0.02, winY, -0.22);
      group.add(sideGlass);
      const sideGlass2 = sideGlass.clone();
      sideGlass2.rotation.y = -Math.PI / 2;
      sideGlass2.position.x = -hw + 0.02;
      group.add(sideGlass2);

      // Rear back wall
      const back = new THREE.Mesh(new THREE.BoxGeometry(spec.w - 0.06, winH + 0.06, 0.14), bodyMat);
      back.position.set(0, winY, -hl + 0.08);
      group.add(back);

      // Variant-specific microbus signature details
      if (variant === 1) {
        // White family micro: bold chrome front grille
        for (let g = 0; g < 3; g++) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.08), this.chromeMat);
          bar.position.set(0, 0.72 + g * 0.1, hl + 0.05);
          group.add(bar);
        }
      } else if (variant === 2) {
        // Navy blue tourist micro: gold stripe + black metal roof carrier & luggage
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.03, 0.09, spec.len - 0.2), trimMat);
        stripe.position.y = 0.96;
        group.add(stripe);

        const carrier = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 2.35), this.wheelDarkMat);
        carrier.position.set(0, spec.roofY + 0.16, -0.45);
        group.add(carrier);
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.85), this.sackMat);
        bag.position.set(0.1, spec.roofY + 0.34, -0.55);
        group.add(bag);
      } else if (variant === 3) {
        // Mud-splashed cream micro: mud bands along lower panels & wheel arches
        for (const [mx, my, mz, mw, mh, ml] of [
          [hw + 0.01, 0.56, 0, 0.04, 0.28, spec.len - 0.2],
          [-hw - 0.01, 0.56, 0, 0.04, 0.28, spec.len - 0.2],
          [0, 0.58, -hl - 0.01, spec.w - 0.1, 0.32, 0.04],
          [hw + 0.01, 0.78, -1.2, 0.04, 0.24, 1.15],
        ]) {
          const mud = new THREE.Mesh(new THREE.BoxGeometry(mw, mh, ml), this.mudMat);
          mud.position.set(mx, my, mz);
          group.add(mud);
        }
      } else if (variant === 4) {
        // Dark silver office micro: subtle side trim belt
        const belt = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.03, 0.08, spec.len - 0.1), trimMat);
        belt.position.y = 0.86;
        group.add(belt);
      }

      // Headlights, beam cones, brake lights & amber turn indicators
      for (const side of [-1, 1]) {
        const hlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.06), vHeadlightMat);
        hlMesh.position.set(side * (hw - 0.28), 0.82, hl + 0.05);
        group.add(hlMesh);
        addFrontLamp(side * (hw - 0.28), 0.82, hl + 0.06, true);

        const tlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.06), vTailMat);
        tlMesh.position.set(side * (hw - 0.2), 0.82, -hl - 0.02);
        group.add(tlMesh);
        addTailGlow(side * (hw - 0.2), 0.82, -hl - 0.04);
      }
      addBlinkers(hw - 0.12, 0.96, hl + 0.05, -hl - 0.03);

      for (const [wx, wz] of [[-hw + 0.1, hl * 0.6], [hw - 0.1, hl * 0.6], [-hw + 0.1, -hl * 0.62], [hw - 0.1, -hl * 0.62]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12), this.wheelDarkMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.36, wz);
        group.add(w);
        wheels.push(w);
      }

      // Visible seated microbus driver
      driver.poseSit();
      driver.group.position.set(-0.44, 0.68, hl - 1.42);
      driver.leftArmPivot.rotation.set(-0.85, 0.1, 0.1);
      driver.rightArmPivot.rotation.set(-0.85, -0.1, -0.1);
      group.add(driver.group);

      halfW = hw + 0.04;
      halfL = hl + 0.06;
      height = spec.roofY + 0.22;
      baseSpeed = spec.speed;
    } else if (kind === 'rickshaw_van') {
      const frameMat = new THREE.MeshStandardMaterial({ color: VAN_COLORS[variant], roughness: 0.78 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.12, 1.75), this.woodMat);
      deck.position.set(0, 0.66, -0.45);
      deck.castShadow = true;
      group.add(deck);

      // Colorful hood canopy at rear
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.95, 0.85), frameMat);
      hood.position.set(0, 1.18, -0.92);
      group.add(hood);

      const frameBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.45, 6), frameMat);
      frameBar.rotation.x = Math.PI / 2;
      frameBar.position.set(0, 0.62, 0.65);
      group.add(frameBar);

      const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.68, 6), this.chromeMat);
      handleBar.rotation.z = Math.PI / 2;
      handleBar.position.set(0, 1.08, 1.02);
      group.add(handleBar);

      // 3 spoked wheels (2 rear, 1 front)
      for (const [wx, wz] of [[0, 1.12], [-0.66, -0.65], [0.66, -0.65]]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 6, 14), this.wheelDarkMat);
        w.rotation.y = Math.PI / 2;
        w.position.set(wx, 0.36, wz);
        group.add(w);
        wheels.push(w);
      }

      // Seated pedaling rickshaw-van driver in lungi!
      driver.poseSit();
      driver.group.position.set(0, 0.64, 0.48);
      driver.leftArmPivot.rotation.set(-0.78, 0.15, 0.15);
      driver.rightArmPivot.rotation.set(-0.78, -0.15, -0.15);
      group.add(driver.group);

      // Front handlebar lamp + beam + rear red brake lamp on rickshaw-van
      const rvLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.09, 8), vHeadlightMat);
      rvLamp.rotation.x = Math.PI / 2;
      rvLamp.position.set(0, 0.94, 1.12);
      group.add(rvLamp);
      addFrontLamp(0, 0.94, 1.16, false);
      const rvTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), vTailMat);
      rvTail.position.set(0, 0.68, -1.35);
      group.add(rvTail);
      addTailGlow(0, 0.68, -1.37);
      addBlinkers(0.55, 0.72, 0.88, -1.34);

      halfW = 0.72;
      halfL = 1.45;
      height = 1.72;
      baseSpeed = 5.2 + variant * 0.45;
    } else if (kind === 'pa_van') {
      const frameMat = new THREE.MeshStandardMaterial({ color: '#45594c', roughness: 0.85 });
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 1.9), this.woodMat);
      bed.position.set(0, 0.62, -0.5);
      bed.castShadow = true;
      group.add(bed);

      // Jute cargo sacks on wooden pa-van bed
      const sack1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.46, 0.72), this.sackMat);
      sack1.position.set(0, 0.92, -0.82);
      group.add(sack1);
      const sack2 = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.38, 0.65), this.sackMat);
      sack2.position.set(0.08, 1.28, -0.78);
      group.add(sack2);

      const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 6), this.chromeMat);
      handleBar.rotation.z = Math.PI / 2;
      handleBar.position.set(0, 1.05, 1.05);
      group.add(handleBar);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), frameMat);
      stem.position.set(0, 0.72, 1.08);
      group.add(stem);

      for (const [wx, wz] of [[0, 1.15], [-0.7, -0.68], [0.7, -0.68]]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.038, 6, 14), this.wheelDarkMat);
        w.rotation.y = Math.PI / 2;
        w.position.set(wx, 0.34, wz);
        group.add(w);
        wheels.push(w);
      }

      // Visible lungi-wearing pa-van puller/pedaler
      driver.poseSit();
      driver.group.position.set(0, 0.62, 0.5);
      driver.leftArmPivot.rotation.set(-0.78, 0.14, 0.15);
      driver.rightArmPivot.rotation.set(-0.78, -0.14, -0.15);
      group.add(driver.group);

      // Front handlebar lamp + beam + rear red lamp on pa-van
      const pvLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.09, 8), vHeadlightMat);
      pvLamp.rotation.x = Math.PI / 2;
      pvLamp.position.set(0, 0.92, 1.14);
      group.add(pvLamp);
      addFrontLamp(0, 0.92, 1.18, false);
      const pvTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), vTailMat);
      pvTail.position.set(0, 0.64, -1.46);
      group.add(pvTail);
      addTailGlow(0, 0.64, -1.48);

      halfW = 0.76;
      halfL = 1.5;
      height = 1.68;
      baseSpeed = 4.4 + variant * 0.38;
    } else {
      // Classic rural bicycle with visible mounted rider
      const bikeMat = new THREE.MeshStandardMaterial({ color: BIKE_COLORS[variant], roughness: 0.55, metalness: 0.6 });
      const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 6), bikeMat);
      topTube.rotation.x = Math.PI / 2;
      topTube.position.set(0, 0.72, 0);
      group.add(topTube);

      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6), bikeMat);
      fork.position.set(0, 0.68, 0.48);
      fork.rotation.x = -0.2;
      group.add(fork);

      const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.54, 6), this.chromeMat);
      handleBar.rotation.z = Math.PI / 2;
      handleBar.position.set(0, 1.02, 0.42);
      group.add(handleBar);

      for (const wz of [-0.52, 0.56]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.028, 6, 14), this.wheelDarkMat);
        w.rotation.y = Math.PI / 2;
        w.position.set(0, 0.34, wz);
        group.add(w);
        wheels.push(w);
      }

      // Visible mounted cyclist leaning forward
      driver.poseSit();
      driver.group.position.set(0, 0.68, -0.08);
      driver.leftArmPivot.rotation.set(-0.88, 0.12, 0.12);
      driver.rightArmPivot.rotation.set(-0.88, -0.12, -0.12);
      group.add(driver.group);

      // Classic bicycle dynamo front lamp + beam + rear reflector lamp
      const bkLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.08, 8), vHeadlightMat);
      bkLamp.rotation.x = Math.PI / 2;
      bkLamp.position.set(0, 0.92, 0.56);
      group.add(bkLamp);
      addFrontLamp(0, 0.92, 0.6, false);
      const bkTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), vTailMat);
      bkTail.position.set(0, 0.66, -0.82);
      group.add(bkTail);
      addTailGlow(0, 0.66, -0.84);

      halfW = 0.36;
      halfL = 0.92;
      height = 1.72;
      baseSpeed = 6.0 + variant * 0.52;
    }

    return {
      id: idx,
      kind,
      group,
      driver,
      wheels,
      laneOffset: 0,
      baseLaneOffset: 0,
      dir: 1,
      baseSpeed,
      speed: baseSpeed,
      pos: new THREE.Vector3(),
      heading: 0,
      halfW,
      halfL,
      height,
      hitCooldown: 0,
      pedalPhase: idx * 1.4,
      overtaking: false,
      braking: false,
      overtakeSide: -1,
      aiState: 'cruise',
      waitTimer: 0,
      waitDuration: 6.0 + (idx % 3) * 0.6, // strictly >= 6.0s patient grace period
      targetLane: 0,
      collisionYieldTimer: 0,
      headlightMat: vHeadlightMat,
      headlightHaloMat: vHeadlightHaloMat,
      beamMat: vBeamMat,
      headlightBeams,
      headlightHalos,
      tailMat: vTailMat,
      brakeGlowMat: vBrakeGlowMat,
      brakeHalos,
      blinkerLeftMat: vBlinkerLeftMat,
      blinkerRightMat: vBlinkerRightMat,
      blinkerDir: 0,
      blinkerTimer: 0,
      dipFactor: 1.0,
    };
  }

  public dispose() {
    for (const v of this.vehicles) {
      this.scene.remove(v.group);
      v.headlightMat.dispose();
      v.headlightHaloMat.dispose();
      v.beamMat.dispose();
      v.tailMat.dispose();
      v.brakeGlowMat.dispose();
      v.blinkerLeftMat.dispose();
      v.blinkerRightMat.dispose();
    }
    this.vehicles = [];
    this.wheelDarkMat.dispose();
    this.chromeMat.dispose();
    this.woodMat.dispose();
    this.glassMat.dispose();
    this.tintGlassMat.dispose();
    this.sackMat.dispose();
    this.rustPatchMat.dispose();
    this.mudMat.dispose();
    this.headlightMat.dispose();
    this.tailLightMat.dispose();
    this.beamGeoLarge.dispose();
    this.beamGeoSmall.dispose();
    this.routeBoardTex.dispose();
  }
}

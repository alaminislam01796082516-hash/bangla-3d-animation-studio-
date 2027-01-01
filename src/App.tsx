import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  DoorClosed,
  DoorOpen,
  Eye,
  EyeOff,
  Lightbulb,
  Megaphone,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GramBanglaBusEngine } from './game/engine';
import { CameraMode, HudSnapshot, MAX_PASSENGERS, ROUTE_STOPS } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  cameraMode: 'chase',
  speedKmh: 0,
  gear: 'N',
  reverse: false,
  doorOpen: false,
  hornActive: false,
  steerAngle: 0,
  passengerCount: 6,
  waitingAtStop: 9,
  totalFareEarned: 0,
  totalPassengersCarried: 0,
  distanceMeters: 0,
  currentStopNameBn: 'ঢাকা',
  nextStopNameBn: 'মিরপুর',
  distanceToNextStopMeters: 3200,
  atStopIndex: 0,
  progressRatio: 0,
  patience: 100,
  urgeStage: 0,
  satisfaction: 96,
  muted: false,
  nightMode: false,
  headlightsOn: false,
  caption: null,
  elapsedSeconds: 0,
};

function formatDist(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} কি.মি.`;
  return `${Math.round(meters)} মি.`;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GramBanglaBusEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [hideControls, setHideControls] = useState(false);
  const [startStopId, setStartStopId] = useState(0);

  // Per-control active pointerId refs so multi-touch (e.g. turning + gas) never shakes or conflicts
  const btnPointers = useRef<{
    left: number | null;
    right: number | null;
    gas: number | null;
    brake: number | null;
    horn: number | null;
  }>({ left: null, right: null, gas: null, brake: null, horn: null });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new GramBanglaBusEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard shortcuts H / V for Clean Screen Recording Mode (Hide/Show HUD)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if ((e.code === 'KeyH' || e.code === 'KeyV') && hud.phase === 'playing') {
        setHideControls((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase]);

  // Safety reset on window blur
  useEffect(() => {
    const onBlur = () => {
      btnPointers.current = { left: null, right: null, gas: null, brake: null, horn: null };
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  const handleStart = () => {
    setHideControls(false);
    engineRef.current?.startGame(startStopId);
  };

  const setCamera = (mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
  };

  // Captured button press/release helpers for gas, brake, left, right, horn
  const makeHoldHandlers = (
    key: 'left' | 'right' | 'gas' | 'brake' | 'horn',
    onPress: () => void,
    onRelease: () => void
  ) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (btnPointers.current[key] !== null) return;
      btnPointers.current[key] = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic
      }
      onPress();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (btnPointers.current[key] !== e.pointerId) return;
      e.stopPropagation();
      btnPointers.current[key] = null;
      onRelease();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (btnPointers.current[key] !== e.pointerId) return;
      e.stopPropagation();
      btnPointers.current[key] = null;
      onRelease();
    },
  });

  const leftHold = makeHoldHandlers(
    'left',
    () => engineRef.current?.setExternalInput({ steer: -1 }),
    () => {
      engineRef.current?.setExternalInput({ steer: btnPointers.current.right !== null ? 1 : 0 });
    }
  );
  const rightHold = makeHoldHandlers(
    'right',
    () => engineRef.current?.setExternalInput({ steer: 1 }),
    () => {
      engineRef.current?.setExternalInput({ steer: btnPointers.current.left !== null ? -1 : 0 });
    }
  );
  const brakeHold = makeHoldHandlers(
    'brake',
    () => engineRef.current?.setExternalInput({ brake: 1 }),
    () => engineRef.current?.setExternalInput({ brake: 0 })
  );
  const gasHold = makeHoldHandlers(
    'gas',
    () => engineRef.current?.setExternalInput({ throttle: 1 }),
    () => engineRef.current?.setExternalInput({ throttle: 0 })
  );
  const hornHold = makeHoldHandlers(
    'horn',
    () => engineRef.current?.setExternalInput({ horn: true }),
    () => engineRef.current?.setExternalInput({ horn: false })
  );

  const captionBorder =
    hud.caption?.tone === 'urge3'
      ? 'border-[#d65745] bg-[rgba(48,18,16,0.88)]'
      : hud.caption?.tone === 'urge2' || hud.caption?.tone === 'bump'
        ? 'border-[#d49635] bg-[rgba(38,28,16,0.86)]'
        : hud.caption?.tone === 'helper'
          ? 'border-[#4a8f63] bg-[rgba(18,34,24,0.84)]'
          : 'border-[#c4ab7e]/45 bg-[rgba(20,24,18,0.84)]';

  // Hide Controls uses strictly opacity-0 + pointer-events-auto (NEVER display:none or visibility:hidden)
  const hudFadeClass = hideControls ? 'opacity-0' : 'opacity-100';

  return (
    <div className="relative w-screen h-[100dvh] max-w-[100vw] overflow-hidden bg-[#1b2219] touch-none select-none">
      {/* Isolated WebGL canvas mount — stays behind HUD z-index */}
      <div ref={mountRef} className="fixed inset-0 z-0 w-full h-full touch-none" />

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
          <div className="flex flex-col items-start max-w-xl bg-gradient-to-br from-[#161c14]/78 via-[#161c14]/45 to-transparent p-5 md:p-6 rounded-xl pointer-events-auto">
            <div className="flex items-center gap-3 mb-2">
              <svg width="36" height="24" viewBox="0 0 36 24" aria-hidden="true">
                <rect x="2" y="4" width="32" height="15" rx="3" fill="#2f5d47" stroke="#d9b66c" strokeWidth="1.5" />
                <rect x="5" y="7" width="8" height="5" rx="1" fill="#cab990" opacity="0.85" />
                <rect x="15" y="7" width="8" height="5" rx="1" fill="#cab990" opacity="0.85" />
                <rect x="25" y="7" width="6" height="7" rx="1" fill="#8b3a2c" opacity="0.9" />
                <circle cx="9.5" cy="19.5" r="3" fill="#1e1c1a" stroke="#c89e4c" strokeWidth="1.2" />
                <circle cx="26.5" cy="19.5" r="3" fill="#1e1c1a" stroke="#c89e4c" strokeWidth="1.2" />
              </svg>
              <span className="text-xs tracking-wide text-[#e5c989] font-medium">
                ইতিহাস পরিবহন · ঢাকা থেকে দিনাজপুর
              </span>
            </div>

            <h1 className="font-display-bn text-4xl md:text-5xl font-bold text-[#f6efe0] leading-tight tracking-tight">
              বাস সিমুলেটর গ্রাম বাংলা
            </h1>
            <p className="text-sm md:text-base text-[#ddd4be] mt-2 leading-relaxed">
              ভাঙা কাঁচা রাস্তা, লালচে পাহাড়, ২০ ধরনের চায়ের দোকান আর যাত্রীদের তাড়া নিয়ে গ্রাম বাংলার পুরোনো বাস চালান।
            </p>

            {/* Starting Stop Selector */}
            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[#c7beaa] mr-1">যাত্রা শুরু:</span>
              {ROUTE_STOPS.slice(0, -1).map((stop) => (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => setStartStopId(stop.id)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                    startStopId === stop.id
                      ? 'bg-[#b94836] border-[#e08b69] text-[#fff8ee] font-semibold'
                      : 'bg-[#1f261d]/80 border-white/15 text-[#d7cfbc] hover:bg-[#2c3629]'
                  }`}
                >
                  {stop.nameBn}
                </button>
              ))}
            </div>

            {/* Primary Start CTA */}
            <div className="mt-5 flex items-center gap-4">
              <button
                type="button"
                onClick={handleStart}
                className="flex items-center gap-2.5 px-7 py-3 bg-[#c87d2e] hover:bg-[#d98c38] active:scale-[0.98] text-[#141712] font-bold text-base rounded-lg transition-transform transition-colors cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>গাড়ি চালানো শুরু করুন</span>
              </button>
            </div>
          </div>

          <div className="text-xs text-[#e8dfc9]/90 bg-[#151a14]/70 px-4 py-2 rounded-lg self-start">
            W/↑ গ্যাস · S/↓ ব্রেক/রিভার্স · A/D স্টিয়ারিং · E দরজা · F হর্ন · N দিন/রাত · L লাইট · C/0/1/2 ক্যামেরা · H HUD লুকান · Esc পজ
          </div>
        </div>
      )}

      {/* PLAYING HUD — Bounded to 100dvh above canvas; controls stay mounted at opacity:0 + pointer-events:auto */}
      {hud.phase === 'playing' && (
        <div className="fixed inset-0 z-20 h-[100dvh] max-w-[100vw] pointer-events-none flex flex-col justify-between">
          {/* CSS Grid Top Bar (1fr auto, z-index: 10000): Cameras left, Hide button strictly at far top-right corner */}
          <div
            className="fixed grid items-start gap-2 pointer-events-none"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto',
              top: 'max(10px, env(safe-area-inset-top, 0px))',
              left: 'max(10px, env(safe-area-inset-left, 0px))',
              right: 'max(10px, env(safe-area-inset-right, 0px))',
              zIndex: 10000,
            }}
          >
            {/* Left Cell (justify-self: start): Camera Buttons + Utility + Compact Telemetry */}
            <div
              className={`justify-self-start flex flex-col items-start gap-1.5 min-w-0 max-w-full pointer-events-auto transition-opacity duration-200 ${hudFadeClass}`}
              style={{ opacity: hideControls ? 0 : 1 }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center bg-[rgba(20,25,19,0.84)] border border-white/15 rounded-lg p-1 gap-0.5 flex-wrap">
                  <Camera className="w-3.5 h-3.5 text-[#c8bfaa] mx-1 hidden sm:block shrink-0" />
                  {(
                    [
                      ['cockpit', '0 · ককপিট'],
                      ['chase', '1 · চেজ'],
                      ['orbit', '2 · ফ্রি'],
                    ] as Array<[CameraMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setCamera(mode)}
                      className={`px-2 py-1 text-[11px] sm:text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        hud.cameraMode === mode
                          ? 'bg-[#c87d2e] text-[#141712] font-semibold'
                          : 'text-[#ddd4be] hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleNightMode()}
                  title={hud.nightMode ? 'দিনের আলো চালু করুন (N)' : 'রাতের মোড চালু করুন (N)'}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs border rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    hud.nightMode
                      ? 'bg-[#223254] border-[#78a2e6] text-[#e8f0ff]'
                      : 'bg-[rgba(20,25,19,0.84)] border-white/15 text-[#f0d08a] hover:bg-[rgba(40,48,36,0.9)]'
                  }`}
                >
                  {hud.nightMode ? <Moon className="w-3.5 h-3.5 shrink-0" /> : <Sun className="w-3.5 h-3.5 shrink-0" />}
                  <span>{hud.nightMode ? 'রাত' : 'দিন'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleHeadlights()}
                  title={hud.headlightsOn ? 'হেডলাইট বন্ধ (L)' : 'হেডলাইট চালু (L)'}
                  className={`flex items-center gap-1 px-2 py-1.5 text-[11px] sm:text-xs border rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    hud.headlightsOn
                      ? 'bg-[#6e521b] border-[#f2cb6d] text-[#fff6dc]'
                      : 'bg-[rgba(20,25,19,0.84)] border-white/15 text-[#b8b09c] hover:bg-[rgba(40,48,36,0.9)]'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">লাইট</span>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleMute()}
                  title="শব্দ চালু/বন্ধ (M)"
                  className="p-2 bg-[rgba(20,25,19,0.84)] border border-white/15 text-[#e5dcc6] hover:bg-[rgba(40,48,36,0.9)] rounded-lg cursor-pointer shrink-0"
                >
                  {hud.muted ? <VolumeX className="w-4 h-4 text-[#d66d5e]" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  title="পজ (Esc)"
                  className="p-2 bg-[rgba(20,25,19,0.84)] border border-white/15 text-[#e5dcc6] hover:bg-[rgba(40,48,36,0.9)] rounded-lg cursor-pointer shrink-0"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>

              {/* Compact Telemetry Strip tucked cleanly under top-left camera bar */}
              <div className="bg-[rgba(20,25,19,0.8)] border border-[#c8b282]/25 rounded-lg px-3 py-1.5 flex flex-col gap-1 min-w-0 max-w-full sm:max-w-[320px]">
                <div className="flex items-center justify-between gap-3 text-[11px] sm:text-xs text-[#d6cbb2]">
                  <span className="font-semibold text-[#f3ead6] truncate">
                    {hud.atStopIndex !== null ? `স্ট্যান্ড: ${hud.currentStopNameBn}` : `পরবর্তী: ${hud.nextStopNameBn}`}
                  </span>
                  <span className="font-mono-num text-[#e6be6c] whitespace-nowrap shrink-0">
                    {formatDist(hud.distanceToNextStopMeters)}
                  </span>
                </div>

                <div className="w-full h-1 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#d49635] transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${Math.max(0.02, hud.progressRatio)})` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-[#e5dcc6]">
                  <span className="font-mono-num text-xs sm:text-sm font-semibold text-[#fff5df] whitespace-nowrap">
                    {hud.speedKmh} <span className="text-[10px] font-normal text-[#c8bfaa]">কিমি/ঘ</span>
                  </span>
                  <span className="text-white/25">·</span>
                  <span className="font-mono-num font-semibold text-[#f0c26b]">{hud.gear}</span>
                  <span className="text-white/25">·</span>
                  <span className="font-mono-num whitespace-nowrap">
                    যাত্রী {hud.passengerCount}/{MAX_PASSENGERS}
                  </span>
                  <span className="text-white/25">·</span>
                  <span className="font-mono-num text-[#8fd19a] whitespace-nowrap">
                    ৳{hud.totalFareEarned}
                  </span>
                </div>

                {hud.urgeStage > 0 || hud.patience < 95 ? (
                  <div className="flex items-center gap-2 pt-0.5">
                    <span className="text-[10px] sm:text-[11px] text-[#e8c682] whitespace-nowrap">
                      {hud.urgeStage === 3 ? 'অধৈর্য!' : hud.urgeStage === 2 ? 'তাড়া দিচ্ছে' : 'ধৈর্য'}
                    </span>
                    <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-transform duration-200 origin-left ${
                          hud.urgeStage === 3
                            ? 'bg-[#d65745]'
                            : hud.urgeStage === 2
                              ? 'bg-[#e39b36]'
                              : 'bg-[#6eb87d]'
                        }`}
                        style={{ transform: `scaleX(${hud.patience / 100})` }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Right Cell (justify-self: end): Hide/Show Controls Button pinned strictly at far top-right corner */}
            <button
              type="button"
              onClick={() => setHideControls((prev) => !prev)}
              title={hideControls ? 'কন্ট্রোল দেখান (H)' : 'কন্ট্রোল লুকান (H)'}
              className={`justify-self-end pointer-events-auto flex items-center gap-1.5 px-2.5 py-2 text-[11px] sm:text-xs border rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                hideControls
                  ? 'bg-[rgba(18,22,16,0.52)] hover:bg-[rgba(18,22,16,0.86)] border-white/25 text-[#f0e6ce]/90'
                  : 'bg-[rgba(20,25,19,0.84)] hover:bg-[rgba(40,48,36,0.9)] border-white/15 text-[#e5dcc6]'
              }`}
            >
              {hideControls ? <Eye className="w-4 h-4 shrink-0" /> : <EyeOff className="w-4 h-4 shrink-0" />}
              <span>{hideControls ? 'দেখান' : 'লুকান'}</span>
            </button>
          </div>

          {/* Bengali Dialogue Captions — ALWAYS visible, safely above fixed bottom pedal row */}
          {hud.caption && (
            <div
              className={`fixed left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg border text-center max-w-[min(92vw,540px)] pointer-events-none ${captionBorder}`}
              style={{
                bottom: 'max(132px, calc(env(safe-area-inset-bottom, 0px) + clamp(118px, 17vw, 152px)))',
              }}
            >
              <span className="text-[11px] font-semibold text-[#e6bd6b] mr-2">
                {hud.caption.speakerBn}:
              </span>
              <span className="text-sm md:text-base font-medium text-[#faf3e3]">
                “{hud.caption.textBn}”
              </span>
            </div>
          )}

          {/* Fixed Bottom-Left Cluster: Dedicated Left (বামে) & Right (ডানে) Buttons + Door + Horn (no steering wheel HUD) */}
          <div
            className={`fixed z-30 pointer-events-auto flex flex-col gap-2 transition-opacity duration-200 ${hudFadeClass}`}
            style={{
              bottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
              left: 'max(12px, env(safe-area-inset-left, 0px))',
              maxWidth: 'calc(50vw - 14px)',
              opacity: hideControls ? 0 : 1,
            }}
          >
            <div className="flex gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.toggleDoor();
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg border font-semibold cursor-pointer whitespace-nowrap touch-none ${
                  hud.doorOpen
                    ? 'bg-[#2f6e49] border-[#7fc494] text-[#fff8ee]'
                    : 'bg-[rgba(20,25,19,0.84)] border-white/20 text-[#e8dfc9]'
                }`}
                style={{
                  paddingInline: 'clamp(10px, 1.6vw, 16px)',
                  height: 'clamp(38px, 5.2vw, 46px)',
                  fontSize: 'clamp(11px, 1.5vw, 13px)',
                }}
              >
                {hud.doorOpen ? <DoorOpen className="w-4 h-4 shrink-0" /> : <DoorClosed className="w-4 h-4 shrink-0" />}
                <span>{hud.doorOpen ? 'খোলা' : 'দরজা'}</span>
              </button>

              <button
                type="button"
                {...hornHold}
                className={`flex items-center justify-center gap-1.5 rounded-lg border font-semibold cursor-pointer whitespace-nowrap touch-none ${
                  hud.hornActive
                    ? 'bg-[#c87d2e] border-[#f0c774] text-[#141712]'
                    : 'bg-[rgba(20,25,19,0.84)] border-white/20 text-[#f0c774]'
                }`}
                style={{
                  paddingInline: 'clamp(10px, 1.6vw, 16px)',
                  height: 'clamp(38px, 5.2vw, 46px)',
                  fontSize: 'clamp(11px, 1.5vw, 13px)',
                }}
              >
                <Megaphone className="w-4 h-4 shrink-0" />
                <span>হর্ন</span>
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                {...leftHold}
                aria-label="বামে ঘোরান"
                className={`bg-[rgba(20,25,19,0.88)] border rounded-xl font-bold text-[#f4ead4] active:bg-[#c87d2e] active:text-[#141712] cursor-pointer touch-none flex items-center justify-center gap-1 whitespace-nowrap ${
                  hud.steerAngle < -0.15 ? 'border-[#e8b45c] bg-[#c87d2e]/85 text-[#141712]' : 'border-white/25'
                }`}
                style={{
                  width: 'clamp(72px, 12vw, 108px)',
                  height: 'clamp(52px, 8vw, 68px)',
                  fontSize: 'clamp(13px, 1.8vw, 16px)',
                }}
              >
                <span>◀</span>
                <span>বামে</span>
              </button>
              <button
                type="button"
                {...rightHold}
                aria-label="ডানে ঘোরান"
                className={`bg-[rgba(20,25,19,0.88)] border rounded-xl font-bold text-[#f4ead4] active:bg-[#c87d2e] active:text-[#141712] cursor-pointer touch-none flex items-center justify-center gap-1 whitespace-nowrap ${
                  hud.steerAngle > 0.15 ? 'border-[#e8b45c] bg-[#c87d2e]/85 text-[#141712]' : 'border-white/25'
                }`}
                style={{
                  width: 'clamp(72px, 12vw, 108px)',
                  height: 'clamp(52px, 8vw, 68px)',
                  fontSize: 'clamp(13px, 1.8vw, 16px)',
                }}
              >
                <span>ডানে</span>
                <span>▶</span>
              </button>
            </div>
          </div>

          {/* Fixed Bottom-Right Cluster: Reverse Toggle + Brake/Reverse & Gas Pedals (always visible on Desktop & Mobile!) */}
          <div
            className={`fixed z-30 pointer-events-auto flex items-end gap-[clamp(6px,1.2vw,12px)] transition-opacity duration-200 ${hudFadeClass}`}
            style={{
              bottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
              right: 'max(12px, env(safe-area-inset-right, 0px))',
              maxWidth: 'calc(50vw - 14px)',
              opacity: hideControls ? 0 : 1,
            }}
          >
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.toggleReverse();
              }}
              className={`rounded-lg border font-bold cursor-pointer whitespace-nowrap touch-none shrink-0 ${
                hud.reverse
                  ? 'bg-[#a63d2d] border-[#e68773] text-[#fff7f2]'
                  : 'bg-[rgba(20,25,19,0.84)] border-white/20 text-[#d8cfb9]'
              }`}
              style={{
                paddingInline: 'clamp(8px, 1.3vw, 14px)',
                height: 'clamp(38px, 5.2vw, 48px)',
                fontSize: 'clamp(10px, 1.4vw, 13px)',
              }}
            >
              {hud.reverse ? 'R' : 'D'}
              <span className="hidden md:inline">{hud.reverse ? ' · রিভার্স' : ' · সামনে'}</span>
            </button>

            <button
              type="button"
              {...brakeHold}
              aria-label="ব্রেক ও রিভার্স"
              className="shrink-0 rounded-lg bg-[rgba(62,24,20,0.88)] border border-[#d66d58]/70 active:bg-[#b53f2e] flex flex-col items-center justify-end pb-2 font-semibold text-[#ffe8e2] cursor-pointer touch-none"
              style={{
                width: 'clamp(54px, 8vw, 82px)',
                height: 'clamp(72px, 11vw, 106px)',
                fontSize: 'clamp(11px, 1.5vw, 14px)',
              }}
            >
              <div className="w-[58%] h-1 bg-white/35 mb-1.5 rounded-full pointer-events-none" />
              <div className="w-[58%] h-1 bg-white/35 mb-2 rounded-full pointer-events-none" />
              <span className="pointer-events-none leading-none">ব্রেক</span>
            </button>

            <button
              type="button"
              {...gasHold}
              aria-label="গ্যাস"
              className="shrink-0 rounded-lg bg-[rgba(24,52,32,0.88)] border border-[#74b884]/70 active:bg-[#2f7d49] flex flex-col items-center justify-end pb-2 font-semibold text-[#e6ffec] cursor-pointer touch-none"
              style={{
                width: 'clamp(54px, 8vw, 82px)',
                height: 'clamp(86px, 13vw, 124px)',
                fontSize: 'clamp(11px, 1.5vw, 14px)',
              }}
            >
              <div className="w-[54%] h-1 bg-white/35 mb-1.5 rounded-full pointer-events-none" />
              <div className="w-[54%] h-1 bg-white/35 mb-1.5 rounded-full pointer-events-none" />
              <div className="w-[54%] h-1 bg-white/35 mb-2 rounded-full pointer-events-none" />
              <span className="pointer-events-none leading-none">গ্যাস</span>
            </button>
          </div>
        </div>
      )}

      {/* PAUSED / COMPLETED MODAL */}
      {(hud.phase === 'paused' || hud.phase === 'completed') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm bg-[#1f261c] border border-[#c8b282]/35 rounded-xl p-6 text-[#f3ead6]">
            <h2 className="font-display-bn text-2xl font-bold mb-1">
              {hud.phase === 'completed' ? 'যাত্রা সম্পন্ন — দিনাজপুর!' : 'খেলা বিরতি'}
            </h2>
            <p className="text-xs text-[#c7beaa] mb-5">
              ইতিহাস পরিবহন · {hud.currentStopNameBn} ({formatDist(hud.distanceMeters)})
            </p>

            <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm border-y border-white/10 py-4 mb-5">
              <div>
                <div className="text-xs text-[#b8b09c]">মোট ভাড়া আয়</div>
                <div className="font-mono-num text-lg font-semibold text-[#8fd19a]">
                  ৳{hud.totalFareEarned}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#b8b09c]">মোট যাত্রী</div>
                <div className="font-mono-num text-lg font-semibold">
                  {hud.totalPassengersCarried} জন
                </div>
              </div>
              <div>
                <div className="text-xs text-[#b8b09c]">যাত্রী সন্তুষ্টি</div>
                <div className="font-mono-num text-lg font-semibold text-[#e6be6c]">
                  {hud.satisfaction}%
                </div>
              </div>
              <div>
                <div className="text-xs text-[#b8b09c]">সময়</div>
                <div className="font-mono-num text-lg font-semibold">
                  {formatTime(hud.elapsedSeconds)}
                </div>
              </div>
            </div>

            <div className="flex gap-2.5">
              {hud.phase === 'paused' && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.resumeGame()}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-[#c87d2e] hover:bg-[#d98c38] text-[#141712] font-bold text-sm rounded-lg cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>চালিয়ে যান</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.startGame(startStopId)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-[#2e382a] hover:bg-[#3a4635] border border-white/15 text-[#f3ead6] font-semibold text-sm rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>নতুন যাত্রা</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

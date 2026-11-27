import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  RotateCcw,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SolsticeEngine } from './game/SolsticeEngine';
import {
  NearbyPrompt,
  SecretId,
  SecretMeta,
  SECRETS_CATALOG,
  TimePreset,
} from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SolsticeEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [started, setStarted] = useState(false);
  const [discovered, setDiscovered] = useState<SecretId[]>([]);
  const [activeToast, setActiveToast] = useState<SecretMeta | null>(null);
  const [nearbyPrompt, setNearbyPrompt] = useState<NearbyPrompt | null>(null);
  const [timePreset, setTimePreset] = useState<TimePreset>('afternoon');
  const [muted, setMuted] = useState(false);
  const [cameraMode, setCameraMode] = useState<'follow' | 'scenic'>('follow');
  const [isSwimming, setIsSwimming] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [journalOpen, setJournalOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Touch joystick state
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setIsTouchDevice(window.matchMedia('(pointer: coarse)').matches);
  }, []);

  const handleSecretDiscovered = useCallback((id: SecretId) => {
    setDiscovered((prev) => (prev.includes(id) ? prev : [...prev, id]));
    const meta = SECRETS_CATALOG.find((s) => s.id === id) ?? null;
    setActiveToast(meta);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setActiveToast(null);
    }, 5200);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new SolsticeEngine(container, {
      onSecretDiscovered: handleSecretDiscovered,
      onNearbyPromptChange: setNearbyPrompt,
      onSwimmingChange: setIsSwimming,
      onWebglError: setWebglError,
    });
    engineRef.current = engine;

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleSecretDiscovered]);

  // Global keyboard shortcuts for HUD collapse (H) and Journal (J)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!started) return;
      if (e.code === 'KeyH') {
        setDockOpen((v) => !v);
      } else if (e.code === 'KeyJ') {
        setJournalOpen((v) => !v);
      } else if (e.code === 'Escape') {
        setJournalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started]);

  const handleStart = () => {
    setStarted(true);
    engineRef.current?.startExploring();
  };

  const handleTimeChange = (preset: TimePreset) => {
    setTimePreset(preset);
    engineRef.current?.setTimePreset(preset);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const handleToggleCameraMode = () => {
    const next = cameraMode === 'follow' ? 'scenic' : 'follow';
    setCameraMode(next);
    engineRef.current?.setCameraMode(next);
  };

  const handleResetCamera = () => {
    setCameraMode('follow');
    engineRef.current?.resetCamera();
  };

  const handleTouchStartJoy = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoyFromClient(e.clientX, e.clientY);
  };

  const handleTouchMoveJoy = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOriginRef.current) return;
    updateJoyFromClient(e.clientX, e.clientY);
  };

  const handleTouchEndJoy = () => {
    joyOriginRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setVirtualInput(0, 0);
  };

  const updateJoyFromClient = (cx: number, cy: number) => {
    if (!joyOriginRef.current) return;
    const maxR = 38;
    const dx = cx - joyOriginRef.current.x;
    const dy = cy - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setJoyKnob({ x: kx, y: ky });
    engineRef.current?.setVirtualInput(kx / maxR, -ky / maxR);
  };

  const allFound = discovered.length === SECRETS_CATALOG.length;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#e8dcc4]">
      {/* Dedicated isolated WebGL canvas container (never re-rendered by HUD updates) */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Graceful fallback if WebGL is unavailable */}
      {webglError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#f4ebd8] p-6 text-center">
          <div className="max-w-md rounded-xl border border-[#2c251d]/15 bg-[#fbf7ee] p-8 shadow-sm">
            <h1 className="font-display text-2xl font-semibold text-[#241f18]">Solstice Cove</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#5c5142]">{webglError}</p>
          </div>
        </div>
      )}

      {/* Atmospheric Opening Title Overlay */}
      {!started && !webglError && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-between px-6 py-12">
          <div className="mt-6 flex flex-col items-center text-center">
            <p className="text-xs font-medium tracking-[0.22em] text-[#2a241b]/80 uppercase">
              A Coastal Island Walk
            </p>
            <h1
              className="font-display mt-3 text-balance text-5xl font-semibold tracking-tight text-[#1f1a14] sm:text-6xl"
              style={{ textShadow: '0 2px 24px rgba(255, 246, 228, 0.72)' }}
            >
              Solstice Cove
            </h1>
            <p
              className="mt-3 max-w-md text-balance text-sm leading-relaxed text-[#2d261d] sm:text-base"
              style={{ textShadow: '0 1px 16px rgba(255, 246, 228, 0.85)' }}
            >
              Wander sunlit hills, wade into the turquoise bay, and uncover five quiet secrets hidden across the island.
            </p>
          </div>

          <div className="pointer-events-auto mb-6 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={handleStart}
              className="cursor-pointer rounded-xl bg-[#241e18] px-8 py-3.5 text-sm font-semibold text-[#faf4e8] shadow-lg transition-transform duration-150 hover:scale-[1.02] hover:bg-[#352c22] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#241e18]"
            >
              Explore the Island
            </button>
            <p className="text-xs font-medium text-[#2b241b]/85">
              WASD or Arrows to walk · Space to jump · Drag to look · E to interact
            </p>
          </div>
        </div>
      )}

      {/* Minimal In-Game Top-Left Header (Clean unboxed typography, zero pill enclosures) */}
      {started && (
        <header className="pointer-events-none absolute top-5 left-6 z-10 flex flex-col gap-1">
          <div className="flex items-baseline gap-3">
            <span
              className="font-display text-lg font-semibold tracking-tight text-[#1e1913]"
              style={{ textShadow: '0 1px 12px rgba(255, 248, 232, 0.8)' }}
            >
              Solstice Cove
            </span>
            <span className="text-xs text-[#3b3227]/70" aria-hidden="true">
              ·
            </span>
            <span
              className="text-xs font-semibold tabular-nums text-[#2d251c]"
              style={{ textShadow: '0 1px 10px rgba(255, 248, 232, 0.85)' }}
            >
              {discovered.length} / {SECRETS_CATALOG.length} Secrets
            </span>
            {isSwimming && (
              <>
                <span className="text-xs text-[#3b3227]/70" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-medium text-[#1b5f73]">Swimming</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5" aria-label="Secrets progress">
            {SECRETS_CATALOG.map((s) => {
              const found = discovered.includes(s.id);
              return (
                <span
                  key={s.id}
                  title={found ? s.title : 'Undiscovered secret'}
                  className={`block h-1.5 w-5 rounded-xs transition-colors duration-200 ${
                    found ? 'bg-[#d4543d]' : 'bg-[#2a2219]/25'
                  }`}
                />
              );
            })}
          </div>
        </header>
      )}

      {/* Secret Discovery Toast Notification */}
      {started && activeToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-6 left-1/2 z-20 w-[min(420px,90vw)] -translate-x-1/2 rounded-xl border border-[#2c241b]/15 bg-[#fbf5e8]/96 px-5 py-4 text-center shadow-lg"
        >
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#c54d38]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {allFound ? 'All 5 Island Secrets Discovered' : `Secret Discovered · ${activeToast.location}`}
            </span>
          </div>
          <h2 className="font-display mt-1 text-xl font-semibold text-[#201b15]">
            {activeToast.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#52473a]">{activeToast.memoryNote}</p>
        </div>
      )}

      {/* Contextual Interaction Prompt (Only visible when standing beside an interactive secret) */}
      {started && nearbyPrompt && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 z-20 -translate-x-1/2">
          <button
            type="button"
            onClick={() => engineRef.current?.triggerInteract()}
            className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#2c241b]/15 bg-[#fbf5e8]/96 px-4 py-2 text-xs font-semibold text-[#231d16] shadow-md transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
          >
            <kbd className="rounded bg-[#241e18] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#faf4e8]">
              E
            </kbd>
            <span className="whitespace-nowrap">{nearbyPrompt.actionLabel}</span>
          </button>
        </div>
      )}

      {/* Field Notes / Secrets Journal Modal Drawer */}
      {started && journalOpen && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 z-30 w-[min(520px,92vw)] -translate-x-1/2 rounded-xl border border-[#2c241b]/15 bg-[#fbf5e8]/97 p-5 shadow-xl">
          <div className="flex items-center justify-between border-b border-[#2c241b]/10 pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#201b15]">Island Field Notes</h2>
              <p className="text-xs text-[#645848]">
                {allFound
                  ? 'Every summer memory on Solstice Cove has been found.'
                  : `${SECRETS_CATALOG.length - discovered.length} quiet secrets still waiting to be found.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setJournalOpen(false)}
              aria-label="Close field notes"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#4e4336] transition-colors hover:bg-[#2c241b]/8"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <ul className="mt-3 divide-y divide-[#2c241b]/8">
            {SECRETS_CATALOG.map((item, idx) => {
              const found = discovered.includes(item.id);
              return (
                <li key={item.id} className="flex items-start justify-between gap-4 py-2.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs tabular-nums text-[#8a7a66]">0{idx + 1}.</span>
                      <span className={`text-sm font-semibold ${found ? 'text-[#201b15]' : 'text-[#5b5042]'}`}>
                        {found ? item.title : 'Undiscovered Memory'}
                      </span>
                      <span className="text-xs text-[#8a7a66]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-[#706250]">{item.location}</span>
                    </div>
                    <p className="mt-0.5 pl-7 text-xs leading-relaxed text-[#5c5042]">
                      {found ? item.memoryNote : item.hint}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 pt-0.5 text-xs font-semibold ${
                      found ? 'text-[#397a54]' : 'text-[#8f806c]'
                    }`}
                  >
                    {found ? 'Found' : 'Hidden'}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Touch Controls for Mobile / Tablet */}
      {started && isTouchDevice && (
        <>
          <div
            onPointerDown={handleTouchStartJoy}
            onPointerMove={handleTouchMoveJoy}
            onPointerUp={handleTouchEndJoy}
            onPointerCancel={handleTouchEndJoy}
            className="pointer-events-auto absolute bottom-24 left-6 z-20 flex h-24 w-24 touch-none items-center justify-center rounded-full border border-[#2c241b]/20 bg-[#fbf5e8]/80"
          >
            <div
              className="h-10 w-10 rounded-full bg-[#241e18]/85 transition-transform duration-75"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          <div className="pointer-events-auto absolute right-6 bottom-24 z-20 flex gap-3">
            <button
              type="button"
              onClick={() => engineRef.current?.triggerJump()}
              className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border border-[#2c241b]/20 bg-[#fbf5e8]/90 text-xs font-semibold text-[#231d16] shadow-md active:scale-95"
            >
              Jump
            </button>
          </div>
        </>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero backdrop-filter over WebGL, <=15% viewport) */}
      {started && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="pointer-events-auto mb-1.5 flex cursor-pointer items-center gap-1.5 rounded-md border border-[#2c241b]/15 bg-[#fbf5e8]/94 px-3 py-1 text-[11px] font-semibold text-[#3a3026] shadow-xs transition-colors hover:bg-[#fffbf2]"
            title="Toggle controls (H)"
          >
            {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            <span className="whitespace-nowrap">{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
          </button>

          <div
            className={`pointer-events-auto flex max-w-[min(92vw,760px)] flex-wrap items-center justify-center gap-2 rounded-xl border border-[#2c241b]/15 bg-[#fbf5e8]/95 px-3 py-2 shadow-lg transition-all duration-200 ${
              dockOpen ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-16 opacity-0'
            }`}
          >
            {/* Lighting Time-of-Day Segmented Selector */}
            <div className="flex items-center gap-1 rounded-lg bg-[#ede2cc] p-1" role="group" aria-label="Time of day">
              {(
                [
                  { id: 'noon', label: 'Noon', Icon: Sun },
                  { id: 'afternoon', label: 'Afternoon', Icon: Sunrise },
                  { id: 'sunset', label: 'Sunset', Icon: Sunset },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = timePreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleTimeChange(id)}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#241e18] text-[#faf4e8]'
                        : 'text-[#4f4336] hover:bg-[#e3d5ba] hover:text-[#201b15]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="h-5 w-px bg-[#2c241b]/12" aria-hidden="true" />

            {/* Field Notes / Secrets Journal Button */}
            <button
              type="button"
              onClick={() => setJournalOpen((v) => !v)}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                journalOpen
                  ? 'bg-[#d4543d] text-[#fffaf2]'
                  : 'bg-[#ede2cc] text-[#322920] hover:bg-[#e3d5ba]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Field Notes</span>
            </button>

            {/* Scenic Orbit Camera Toggle */}
            <button
              type="button"
              onClick={handleToggleCameraMode}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                cameraMode === 'scenic'
                  ? 'bg-[#241e18] text-[#faf4e8]'
                  : 'bg-[#ede2cc] text-[#322920] hover:bg-[#e3d5ba]'
              }`}
            >
              {cameraMode === 'scenic' ? (
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{cameraMode === 'scenic' ? 'Follow Cam' : 'Scenic Orbit'}</span>
            </button>

            {/* Reset Camera */}
            <button
              type="button"
              onClick={handleResetCamera}
              aria-label="Reset camera"
              title="Reset camera behind explorer"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[#ede2cc] text-[#322920] transition-colors hover:bg-[#e3d5ba]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            {/* Audio Toggle */}
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              title={muted ? 'Unmute coastal audio' : 'Mute coastal audio'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[#ede2cc] text-[#322920] transition-colors hover:bg-[#e3d5ba]"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

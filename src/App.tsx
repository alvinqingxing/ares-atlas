/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Contrast,
  Grid,
  Info,
  Layers,
  Link2,
  List,
  Moon,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Tag,
} from 'lucide-react';
import {
  ERAS,
  getMarsStateForYear,
  MAP_MARKERS,
  MILESTONES,
  POLITICAL_MILESTONE_IDS,
  YEAR_MAX,
  YEAR_MIN,
  type LightingMode,
  type MapMarker,
  type MapViewMode,
  type MarsEra,
  type TimelineMilestone,
} from './mars/data';
import { MarsGlobeEngine, type ProjectedLabel } from './mars/engine';
import { DetailSheet } from './components/DetailSheet';
import { AtlasSheet } from './components/AtlasSheet';
import { StatsSheet } from './components/StatsSheet';
import { AboutSheet } from './components/AboutSheet';
import { EventsModal } from './components/EventsModal';

const WELCOME_STORAGE_KEY = 'ares-atlas-welcome-seen';

const PLAYBACK_SPEEDS = [0.5, 1, 2] as const;
const VIEW_MODES: MapViewMode[] = ['natural', 'elevation', 'temperature', 'water'];
const LIGHTING_MODES: LightingMode[] = ['terminator', 'daylight', 'night'];

const VIEW_MODE_LABELS: Record<MapViewMode, string> = {
  natural: 'Natural',
  elevation: 'Elevation',
  temperature: 'Temp',
  water: 'Water',
};

const LIGHTING_MODE_LABELS: Record<LightingMode, string> = {
  terminator: 'Sun',
  daylight: 'Daylight',
  night: 'Night',
};

interface InitialUrlState {
  year: number;
  focusId: string | null;
  viewMode: MapViewMode;
  lightingMode: LightingMode;
  hasExplicitParams: boolean;
}

function readInitialUrlState(): InitialUrlState {
  try {
    const params = new URLSearchParams(window.location.search);
    const hasExplicitParams =
      params.has('year') || params.has('focus') || params.has('mode') || params.has('light');
    const rawYear = Number(params.get('year'));
    const year =
      Number.isFinite(rawYear) && rawYear >= YEAR_MIN && rawYear <= YEAR_MAX
        ? rawYear
        : 2027;
    const rawMode = params.get('mode') as MapViewMode | null;
    const viewMode = rawMode && VIEW_MODES.includes(rawMode) ? rawMode : 'natural';
    const rawLight = params.get('light') as LightingMode | null;
    const lightingMode =
      rawLight && LIGHTING_MODES.includes(rawLight) ? rawLight : 'terminator';
    const focusId = params.get('focus');
    return { year, focusId, viewMode, lightingMode, hasExplicitParams };
  } catch {
    return {
      year: 2027,
      focusId: null,
      viewMode: 'natural',
      lightingMode: 'terminator',
      hasExplicitParams: false,
    };
  }
}

function shouldShowWelcomeInitially(hasExplicitParams: boolean): boolean {
  if (hasExplicitParams) return false;
  try {
    return window.localStorage.getItem(WELCOME_STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MarsGlobeEngine | null>(null);
  const labelNodesRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const labelsLayerRef = useRef<HTMLDivElement | null>(null);

  const [year, setYear] = useState<number>(initialUrl.year);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeedIdx, setPlaybackSpeedIdx] = useState<number>(1);
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [showOrbits, setShowOrbits] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<MapViewMode>(initialUrl.viewMode);
  const [lightingMode, setLightingMode] = useState<LightingMode>(initialUrl.lightingMode);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(null);
  const [selectedMilestone, setSelectedMilestone] = useState<TimelineMilestone | null>(null);
  const [eventsOpen, setEventsOpen] = useState<boolean>(false);
  const [atlasOpen, setAtlasOpen] = useState<boolean>(false);
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
  const [aboutOpen, setAboutOpen] = useState<boolean>(() =>
    shouldShowWelcomeInitially(initialUrl.hasExplicitParams)
  );
  const [contextLost, setContextLost] = useState<boolean>(false);

  const openEventsModal = useCallback(() => {
    setSelectedMarker(null);
    setSelectedMilestone(null);
    setAtlasOpen(false);
    setStatsOpen(false);
    setEventsOpen(true);
  }, []);

  const dismissAbout = useCallback(() => {
    setAboutOpen(false);
    try {
      window.localStorage.setItem(WELCOME_STORAGE_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  // Only updates when the *set* of visible labels changes (positions update imperatively at 60fps)
  const [visibleLabels, setVisibleLabels] = useState<ProjectedLabel[]>([]);

  const playbackSpeed = PLAYBACK_SPEEDS[playbackSpeedIdx];
  const envState = useMemo(() => getMarsStateForYear(year), [year]);
  const eraMeta = ERAS[envState.era];

  const activeMilestone = useMemo(() => {
    let best = MILESTONES[0];
    for (const m of MILESTONES) {
      if (m.year <= year + 0.5) best = m;
    }
    return best;
  }, [year]);

  const activeMilestoneIdx = useMemo(
    () => MILESTONES.findIndex((m) => m.id === activeMilestone.id),
    [activeMilestone]
  );

  // Compute dynamic hydrologic status (Dry / Coastal / Submerged) for selected settlement
  const selectedHydroStatus = useMemo(() => {
    if (!selectedMarker || selectedMarker.kind !== 'settlement') return null;
    // Dependency on `year` ensures status recalculates as sea level rises
    void year;
    return engineRef.current?.getMarkerHydroStatus(selectedMarker) ?? null;
  }, [selectedMarker, year]);

  // React only re-renders labels when visibility membership changes
  const handleVisibleLabelsChange = useCallback((nextLabels: ProjectedLabel[]) => {
    setVisibleLabels(nextLabels);
  }, []);

  // Imperatively move mounted label DOM nodes at full 60fps (zero React renders)
  const handleLabelsPosition = useCallback((nextLabels: ProjectedLabel[]) => {
    const map = labelNodesRef.current;
    for (let i = 0; i < nextLabels.length; i++) {
      const lbl = nextLabels[i];
      const node = map.get(lbl.id);
      if (node) {
        node.style.transform = `translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
    }
  }, []);

  const handleSelectMarker = useCallback((marker: MapMarker) => {
    setSelectedMilestone(null);
    setSelectedMarker(marker);
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new MarsGlobeEngine({
      container: mountRef.current,
      initialYear: initialUrl.year,
      initialViewMode: initialUrl.viewMode,
      initialLightingMode: initialUrl.lightingMode,
      onSelectMarker: handleSelectMarker,
      onContextLost: setContextLost,
      onVisibleLabelsChange: handleVisibleLabelsChange,
      onLabelsPosition: handleLabelsPosition,
    });
    engineRef.current = engine;

    // Apply deep-linked focus marker or milestone if provided in URL
    if (initialUrl.focusId) {
      const foundMarker = MAP_MARKERS.find((m) => m.id === initialUrl.focusId);
      if (foundMarker) {
        setSelectedMarker(foundMarker);
        engine.focusMarkerById(
          foundMarker.id,
          foundMarker.kind === 'orbital' ? 4.0 : 2.95
        );
      } else {
        const foundMilestone = MILESTONES.find((m) => m.id === initialUrl.focusId);
        if (foundMilestone) {
          setSelectedMilestone(foundMilestone);
          engine.focusLatLon(
            foundMilestone.cameraLat,
            foundMilestone.cameraLon,
            foundMilestone.cameraDist
          );
        }
      }
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialUrl, handleVisibleLabelsChange, handleLabelsPosition, handleSelectMarker]);

  // Keep engine year synced
  useEffect(() => {
    engineRef.current?.setYear(year);
  }, [year]);

  // Keep engine display options synced
  useEffect(() => {
    engineRef.current?.setOptions({
      showLabels,
      showOrbits,
      showGrid,
      autoRotate,
      viewMode,
      lightingMode,
      selectedId: selectedMarker?.id ?? null,
    });
  }, [showLabels, showOrbits, showGrid, autoRotate, viewMode, lightingMode, selectedMarker]);

  // Keep shareable URL synced (debounced slightly so timeline scrubbing stays smooth)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const params = new URLSearchParams();
        const rYear = Math.round(year);
        if (rYear !== 2027) params.set('year', String(rYear));
        if (selectedMarker) params.set('focus', selectedMarker.id);
        else if (selectedMilestone) params.set('focus', selectedMilestone.id);
        if (viewMode !== 'natural') params.set('mode', viewMode);
        if (lightingMode !== 'terminator') params.set('light', lightingMode);
        const qs = params.toString();
        const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
        window.history.replaceState(null, '', nextUrl);
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [year, selectedMarker, selectedMilestone, viewMode, lightingMode]);

  // Smooth timeline playback loop with variable speed
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setYear((prev) => {
        const next = prev + dt * 11 * playbackSpeed;
        if (next >= YEAR_MAX) {
          setIsPlaying(false);
          return YEAR_MAX;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, playbackSpeed]);

  const jumpToMilestone = useCallback((m: TimelineMilestone) => {
    setIsPlaying(false);
    setYear(m.year);
    engineRef.current?.setYear(m.year);
    engineRef.current?.focusLatLon(m.cameraLat, m.cameraLon, m.cameraDist);
  }, []);

  const stepMilestone = useCallback(
    (delta: number) => {
      const nextIdx = Math.max(0, Math.min(MILESTONES.length - 1, activeMilestoneIdx + delta));
      jumpToMilestone(MILESTONES[nextIdx]);
    },
    [activeMilestoneIdx, jumpToMilestone]
  );

  // Refs for stable single-registration keyboard listener (no 60Hz re-attach churn)
  const keyboardStateRef = useRef({
    year,
    modalOpen: false,
    stepMilestone,
  });
  keyboardStateRef.current = {
    year,
    modalOpen: Boolean(
      selectedMarker || selectedMilestone || eventsOpen || atlasOpen || statsOpen || aboutOpen
    ),
    stepMilestone,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (keyboardStateRef.current.modalOpen) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((v) => !v);
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        setEventsOpen(true);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((v) => {
          if (!v && keyboardStateRef.current.year >= YEAR_MAX) {
            setYear(YEAR_MIN);
          }
          return !v;
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        keyboardStateRef.current.stepMilestone(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        keyboardStateRef.current.stepMilestone(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const jumpToEra = useCallback((era: MarsEra) => {
    setIsPlaying(false);
    const targetYear = era === 'red' ? 2057 : era === 'green' ? 2101 : 2212;
    setYear(targetYear);
    engineRef.current?.setYear(targetYear);
    if (era === 'red') {
      engineRef.current?.focusLatLon(6, 247, 4.35);
    } else if (era === 'green') {
      engineRef.current?.focusLatLon(20, 200, 4.65);
    } else {
      engineRef.current?.focusLatLon(16, 310, 3.5);
    }
  }, []);

  const handleFocusFromSheet = useCallback((targetId: string, jumpYear?: number) => {
    if (jumpYear !== undefined) {
      setIsPlaying(false);
      setYear(jumpYear);
      engineRef.current?.setYear(jumpYear);
    }
    engineRef.current?.focusMarkerById(targetId, 2.95);
  }, []);

  const handleCopyShareLink = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set('year', String(Math.round(year)));
      if (selectedMarker) params.set('focus', selectedMarker.id);
      else if (selectedMilestone) params.set('focus', selectedMilestone.id);
      if (viewMode !== 'natural') params.set('mode', viewMode);
      if (lightingMode !== 'terminator') params.set('light', lightingMode);
      const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }, [year, selectedMarker, selectedMilestone, viewMode, lightingMode]);

  const cycleViewMode = useCallback(() => {
    setViewMode((prev) => VIEW_MODES[(VIEW_MODES.indexOf(prev) + 1) % VIEW_MODES.length]);
  }, []);

  const cycleLightingMode = useCallback(() => {
    setLightingMode(
      (prev) => LIGHTING_MODES[(LIGHTING_MODES.indexOf(prev) + 1) % LIGHTING_MODES.length]
    );
  }, []);

  const roundedYear = Math.round(year);
  const eraStyle = { '--era-accent': eraMeta.accent } as React.CSSProperties;

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#05070B] select-none"
      style={eraStyle}
    >
      {/* Isolated Full-Viewport WebGL Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full z-0"
        aria-label="Interactive 3D globe of Mars"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#05070B] px-6 text-center">
          <h1
            className="text-2xl font-semibold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            3D view paused
          </h1>
          <p className="mt-2 text-sm text-[#9CA3AF] max-w-sm">
            The graphics context was interrupted. Reload the page to restore the interactive Mars globe.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 min-h-[44px] px-5 rounded-lg bg-[#F3F4F6] text-[#05070B] text-sm font-medium cursor-pointer"
          >
            Reload Map
          </button>
        </div>
      )}

      {/* Projected Semantic HTML Labels (60fps GPU transform via refs, occluded cleanly) */}
      <div
        ref={labelsLayerRef}
        className="absolute inset-0 z-10 pointer-events-none overflow-hidden"
        aria-hidden={!showLabels}
      >
        {showLabels &&
          visibleLabels.map((lbl) => {
            const isSelected = selectedMarker?.id === lbl.id;
            const dotColor =
              lbl.kind === 'orbital'
                ? '#F4CF76'
                : lbl.kind === 'settlement'
                ? '#F7DCB4'
                : lbl.kind === 'mohole'
                ? '#FF7B33'
                : '#A5BCD1';

            return (
              <button
                key={lbl.id}
                ref={(el) => {
                  if (el) labelNodesRef.current.set(lbl.id, el);
                  else labelNodesRef.current.delete(lbl.id);
                }}
                type="button"
                onClick={() => {
                  const found = MAP_MARKERS.find((m) => m.id === lbl.id);
                  if (found) {
                    setSelectedMilestone(null);
                    setSelectedMarker(found);
                    engineRef.current?.focusMarkerById(
                      found.id,
                      lbl.kind === 'orbital' ? 3.8 : 2.9
                    );
                  }
                }}
                style={{
                  transform: `translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0) translate(-50%, -50%)`,
                  textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 0 8px rgba(0,0,0,0.85)',
                }}
                className={`absolute top-0 left-0 pointer-events-auto flex items-center gap-1.5 px-1.5 py-1 rounded text-[11px] leading-none font-medium tracking-wide cursor-pointer transition-opacity whitespace-nowrap ${
                  isSelected
                    ? 'text-white font-semibold'
                    : lbl.kind === 'geography'
                    ? 'text-[#CBD5E1]/90 hover:text-white'
                    : 'text-[#F3F4F6] hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={
                    lbl.kind === 'orbital'
                      ? 'w-1.5 h-1.5 rotate-45 shrink-0'
                      : 'w-1.5 h-1.5 rounded-full shrink-0'
                  }
                  style={{
                    backgroundColor: isSelected ? '#FFFFFF' : dotColor,
                  }}
                />
                <span>{lbl.name}</span>
              </button>
            );
          })}
      </div>

      {/* Minimal Top Bar */}
      <header className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-3 px-3.5 sm:px-5 h-12 sm:h-14 bg-[#070A10]/80 border-b border-white/10">
        {/* Brand Wordmark & Attribution */}
        <div className="flex items-baseline gap-2.5 shrink-0">
          <h1
            className="text-base sm:text-lg font-semibold tracking-tight text-[#F3F4F6] whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Ares Atlas
          </h1>
          <a
            href="https://alvinlim.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden lg:inline text-[11px] font-mono text-[#9CA3AF]/80 hover:text-white transition-colors whitespace-nowrap"
          >
            by alvinlim.dev
          </a>
        </div>

        {/* Active Year & Era unboxed metadata */}
        <div className="flex items-center gap-1.5 sm:gap-2 text-xs font-mono tabular-nums text-[#9CA3AF] whitespace-nowrap">
          <span className="text-[#F3F4F6] font-medium">{roundedYear}</span>
          <span aria-hidden="true" className="text-white/25 hidden sm:inline">·</span>
          <span className="hidden sm:inline">M-{String(envState.mYear).padStart(2, '0')}</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span style={{ color: eraMeta.accent }}>{eraMeta.title}</span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            aria-label="About Ares Atlas"
            title="About Ares Atlas"
            className="min-h-[40px] px-2 sm:px-3 rounded-lg text-xs font-medium text-[#E5E7EB] hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Info className="w-4 h-4" />
            <span className="hidden sm:inline">About</span>
          </button>
          <button
            type="button"
            onClick={() => setStatsOpen(true)}
            aria-label="Open terraforming statistics"
            className="min-h-[40px] px-2 sm:px-3 rounded-lg text-xs font-medium text-[#E5E7EB] hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4" />
            <span className="hidden sm:inline">Stats</span>
          </button>
          <button
            type="button"
            onClick={openEventsModal}
            aria-label="Browse all timeline events"
            title="Browse all timeline events (E)"
            className="min-h-[40px] px-2 sm:px-3 rounded-lg text-xs font-medium text-[#E5E7EB] hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Events</span>
          </button>
          <button
            type="button"
            onClick={() => setAtlasOpen(true)}
            aria-label="Open atlas index"
            className="min-h-[40px] px-2 sm:px-3 rounded-lg text-xs font-medium text-[#E5E7EB] hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <List className="w-4 h-4" />
            <span className="hidden sm:inline">Index</span>
          </button>
          <button
            type="button"
            onClick={handleCopyShareLink}
            aria-label={copiedLink ? 'Link copied' : 'Copy shareable link to current view'}
            title="Copy link to current year & view"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {copiedLink ? <Check className="w-4 h-4 text-[#5CB874]" /> : <Link2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedMarker(null);
              setSelectedMilestone(null);
              engineRef.current?.resetView();
            }}
            aria-label="Reset camera view"
            title="Reset camera view"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Compact Color Scale Legend (only visible in Data Overlay modes) */}
      {viewMode !== 'natural' && (
        <div
          aria-live="polite"
          className="fixed top-14 sm:top-16 left-3.5 sm:left-5 z-20 pointer-events-none px-3 py-2 rounded-xl bg-[#0B0F17]/88 border border-white/10 shadow-lg space-y-1.5"
        >
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
            {viewMode === 'elevation'
              ? 'MOLA Relief'
              : viewMode === 'temperature'
              ? 'Surface Temp'
              : 'Water & Biosphere'}
          </div>
          {viewMode === 'elevation' && (
            <>
              <div
                className="w-36 h-1.5 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, #121F61 0%, #1F75AD 26%, #3DA875 48%, #DBBD52 66%, #D1572E 84%, #F2EBE6 100%)',
                }}
              />
              <div className="flex justify-between text-[10px] font-mono tabular-nums text-[#CBD5E1]">
                <span>-8 km</span>
                <span>0</span>
                <span>+21 km</span>
              </div>
            </>
          )}
          {viewMode === 'temperature' && (
            <>
              <div
                className="w-36 h-1.5 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, #1C1A5C 0%, #2457AD 32%, #29A8B8 60%, #52C26B 77%, #EBAD3D 90%, #DB422E 100%)',
                }}
              />
              <div className="flex justify-between text-[10px] font-mono tabular-nums text-[#CBD5E1]">
                <span>-85°C</span>
                <span>0°C</span>
                <span>+25°C</span>
              </div>
            </>
          )}
          {viewMode === 'water' && (
            <div className="flex items-center gap-3 text-[10px] font-mono text-[#CBD5E1]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#33BDD6]" />
                Sea
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#29C26B]" />
                Flora
              </span>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 z-30 w-full max-w-[920px] px-2.5 sm:px-4 pb-[max(10px,env(safe-area-inset-bottom))] pointer-events-none flex flex-col items-center">
        {/* Collapse / Expand Toggle Handle */}
        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          aria-expanded={dockExpanded}
          className="pointer-events-auto min-h-[34px] px-3.5 rounded-t-xl bg-[#0B0F17]/92 border border-b-0 border-white/12 text-xs font-medium text-[#D1D5DB] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {dockExpanded ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Timeline</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums" style={{ color: eraMeta.accent }}>
                {roundedYear}
              </span>
              <span className="text-white/30">·</span>
              <span>Show Timeline</span>
            </>
          )}
        </button>

        {/* Main Dock Panel */}
        <div
          className={`pointer-events-auto w-full rounded-2xl bg-[#0B0F17]/92 border border-white/12 shadow-2xl transition-transform duration-200 ease-out overflow-hidden ${
            dockExpanded
              ? 'translate-y-0 opacity-100'
              : 'translate-y-[120%] opacity-0 h-0 border-0 pointer-events-none'
          }`}
        >
          {/* Live Terraforming Statistics Strip */}
          <button
            type="button"
            onClick={() => setStatsOpen(true)}
            aria-label="View full terraforming statistics"
            className="w-full grid grid-cols-3 gap-2.5 sm:gap-4 px-3 sm:px-4 pt-2.5 pb-1.5 border-b border-white/8 text-left hover:bg-white/5 transition-colors cursor-pointer"
          >
            {/* Atmospheric Pressure (bar) */}
            <div className="min-w-0 space-y-1">
              <div className="flex items-baseline justify-between gap-1 text-[10px] sm:text-[11px]">
                <span className="text-[#9CA3AF] truncate">Pressure</span>
                <span className="font-mono tabular-nums text-[#F3F4F6] shrink-0">
                  {envState.pressureBar.toFixed(3)} bar
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-100 ease-out"
                  style={{
                    width: `${Math.min(100, Math.max(1.5, envState.pressureBar * 100))}%`,
                    backgroundColor: eraMeta.accent,
                  }}
                />
              </div>
            </div>

            {/* Average Global Temperature (°C) */}
            <div className="min-w-0 space-y-1">
              <div className="flex items-baseline justify-between gap-1 text-[10px] sm:text-[11px]">
                <span className="text-[#9CA3AF] truncate">Avg temp</span>
                <span className="font-mono tabular-nums text-[#F3F4F6] shrink-0">
                  {envState.meanTempC > 0 ? `+${envState.meanTempC}` : envState.meanTempC}°C
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-100 ease-out"
                  style={{
                    width: `${Math.min(100, Math.max(2, ((envState.meanTempC + 65) / 80) * 100))}%`,
                    background:
                      'linear-gradient(90deg, #5B8BB4 0%, #D98E4E 65%, #C85A32 100%)',
                  }}
                />
              </div>
            </div>

            {/* Surface Water Coverage (%) */}
            <div className="min-w-0 space-y-1">
              <div className="flex items-baseline justify-between gap-1 text-[10px] sm:text-[11px]">
                <span className="text-[#9CA3AF] truncate">Water</span>
                <span className="font-mono tabular-nums text-[#F3F4F6] shrink-0">
                  {envState.waterCoveragePct.toFixed(1)}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-100 ease-out bg-[#3D7EA6]"
                  style={{
                    width: `${Math.min(100, Math.max(0, (envState.waterCoveragePct / 50) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </button>

          {/* Row 1: Milestone readout + playback controls */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 pt-2 pb-1">
            <button
              type="button"
              onClick={() => {
                setSelectedMarker(null);
                setSelectedMilestone(activeMilestone);
              }}
              className="min-w-0 flex-1 text-left rounded-lg py-1 px-1.5 -ml-1.5 hover:bg-white/5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#9CA3AF]">
                <span style={{ color: eraMeta.accent }}>{roundedYear}</span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span>{eraMeta.title}</span>
                <span aria-hidden="true" className="text-white/25 hidden sm:inline">·</span>
                <span className="hidden sm:inline">{envState.population} pop</span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-sm font-medium text-[#F3F4F6] truncate">
                  {activeMilestone.title}
                </span>
                <Info className="w-3.5 h-3.5 text-white/40 group-hover:text-white shrink-0" />
              </div>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={openEventsModal}
                aria-label="Browse all timeline events"
                title="Browse all timeline events (E)"
                className="min-h-[38px] px-2.5 mr-1 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">All events</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setPlaybackSpeedIdx((idx) => (idx + 1) % PLAYBACK_SPEEDS.length)
                }
                aria-label={`Playback speed ${playbackSpeed}x. Click to change.`}
                title="Change playback speed"
                className="min-h-[40px] px-2 rounded-lg text-[11px] font-mono tabular-nums text-[#9CA3AF] hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
              >
                {playbackSpeed}×
              </button>
              <button
                type="button"
                onClick={() => stepMilestone(-1)}
                disabled={activeMilestoneIdx === 0}
                aria-label="Previous milestone"
                className="min-h-[42px] min-w-[38px] flex items-center justify-center rounded-lg text-[#D1D5DB] hover:bg-white/10 disabled:opacity-30 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && year >= YEAR_MAX) setYear(YEAR_MIN);
                  setIsPlaying((v) => !v);
                }}
                aria-label={isPlaying ? 'Pause timeline' : 'Play timeline'}
                className="min-h-[42px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#F3F4F6] text-[#0B0F17] hover:bg-white cursor-pointer transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => stepMilestone(1)}
                disabled={activeMilestoneIdx === MILESTONES.length - 1}
                aria-label="Next milestone"
                className="min-h-[42px] min-w-[38px] flex items-center justify-center rounded-lg text-[#D1D5DB] hover:bg-white/10 disabled:opacity-30 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Scrubber + Interactive Clickable Milestone Dots */}
          <div className="px-3 sm:px-4 pb-1">
            <div className="relative flex items-center">
              <input
                type="range"
                min={YEAR_MIN}
                max={YEAR_MAX}
                step={0.5}
                value={year}
                aria-label="Mars terraforming timeline year"
                onChange={(e) => {
                  setIsPlaying(false);
                  setYear(Number(e.target.value));
                }}
                className="ares-slider relative z-10"
              />
            </div>

            {/* Interactive Milestone Marker Rail */}
            <div className="relative mx-[10px] h-4 -mt-1">
              {MILESTONES.map((m) => {
                const pct = ((m.year - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * 100;
                const isActive = m.id === activeMilestone.id;
                const passed = year >= m.year;
                const isPolitical = POLITICAL_MILESTONE_IDS.has(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => jumpToMilestone(m)}
                    title={`${m.year}: ${m.title}`}
                    aria-label={`Jump to ${m.year}: ${m.title}`}
                    style={{ left: `${pct}%` }}
                    className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-4 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded-full"
                  >
                    <span
                      className={`block transition-all ${
                        isPolitical ? 'rotate-45 rounded-[1px]' : 'rounded-full'
                      } ${
                        isActive
                          ? 'w-2 h-2 bg-white scale-110'
                          : passed
                          ? isPolitical
                            ? 'w-2 h-2 bg-white/80 group-hover:bg-white group-hover:scale-125'
                            : 'w-1.5 h-1.5 bg-white/60 group-hover:bg-white group-hover:scale-125'
                          : isPolitical
                          ? 'w-1.5 h-1.5 bg-white/45 group-hover:bg-white/90 group-hover:scale-125'
                          : 'w-1.5 h-1.5 bg-white/25 group-hover:bg-white/80 group-hover:scale-125'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Key political milestone labels (aligned to true scrubber year positions) */}
            <div className="relative mx-[10px] h-4 text-[10px] font-mono tabular-nums text-[#9CA3AF] mb-1">
              <button
                type="button"
                onClick={() => jumpToMilestone(MILESTONES[0])}
                className={`absolute top-0 left-0 transition-colors cursor-pointer whitespace-nowrap ${
                  activeMilestone.id === 'underhill-founded'
                    ? 'text-white font-medium'
                    : 'hover:text-white'
                }`}
              >
                <span className="sm:hidden">2027</span>
                <span className="hidden sm:inline">2027 Landing</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const m = MILESTONES.find((x) => x.id === 'first-revolution');
                  if (m) jumpToMilestone(m);
                }}
                style={{ left: `${((2061 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * 100}%` }}
                className={`hidden sm:inline-block absolute top-0 -translate-x-1/2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeMilestone.id === 'first-revolution'
                    ? 'text-white font-medium'
                    : 'hover:text-white'
                }`}
              >
                2061 Rev I
              </button>

              <button
                type="button"
                onClick={() => {
                  const m = MILESTONES.find((x) => x.id === 'dorsa-brevia');
                  if (m) jumpToMilestone(m);
                }}
                style={{ left: `${((2107 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * 100}%` }}
                className={`hidden md:inline-block absolute top-0 -translate-x-1/2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeMilestone.id === 'dorsa-brevia'
                    ? 'text-white font-medium'
                    : 'hover:text-white'
                }`}
              >
                <span className="lg:hidden">2107 Charter</span>
                <span className="hidden lg:inline">2107 Dorsa Brevia</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const m = MILESTONES.find((x) => x.id === 'second-revolution');
                  if (m) jumpToMilestone(m);
                }}
                style={{ left: `${((2127 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * 100}%` }}
                className={`absolute top-0 -translate-x-1/2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeMilestone.id === 'second-revolution' ||
                  activeMilestone.id === 'pavonis-congress'
                    ? 'text-white font-medium'
                    : 'hover:text-white'
                }`}
              >
                2127 Rev II
              </button>

              <button
                type="button"
                onClick={() => {
                  const m = MILESTONES.find((x) => x.id === 'blue-mars-reunion');
                  if (m) jumpToMilestone(m);
                }}
                className={`absolute top-0 right-0 transition-colors cursor-pointer whitespace-nowrap ${
                  activeMilestone.id === 'blue-mars-reunion'
                    ? 'text-white font-medium'
                    : 'hover:text-white'
                }`}
              >
                <span className="sm:hidden">2212</span>
                <span className="hidden sm:inline">2212 Rev III</span>
              </button>
            </div>
          </div>

          {/* Row 3: Era Quick-Jump, Map/Lighting Modes & Layer Toggles */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-t border-white/10 overflow-x-auto ares-scroll">
            {/* Era segmented buttons */}
            <div className="flex items-center gap-1 p-0.5 bg-white/5 rounded-lg shrink-0">
              {(['red', 'green', 'blue'] as MarsEra[]).map((eraId) => {
                const em = ERAS[eraId];
                const active = envState.era === eraId;
                return (
                  <button
                    key={eraId}
                    type="button"
                    onClick={() => jumpToEra(eraId)}
                    style={
                      active
                        ? { backgroundColor: em.accent, color: '#05070B' }
                        : undefined
                    }
                    className={`min-h-[34px] px-2.5 sm:px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'font-semibold' : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {eraId === 'red' ? 'Red' : eraId === 'green' ? 'Green' : 'Blue'}
                  </button>
                );
              })}
            </div>

            {/* Map Mode, Lighting & Layer Toggle Buttons */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={cycleViewMode}
                title="Cycle map overlay: Natural, Elevation, Temperature, Water"
                aria-label={`Map view mode: ${VIEW_MODE_LABELS[viewMode]}. Click to switch.`}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode !== 'natural'
                    ? 'bg-white/18 text-white'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{VIEW_MODE_LABELS[viewMode]}</span>
              </button>

              <button
                type="button"
                onClick={cycleLightingMode}
                title="Cycle lighting: Terminator, Daylight, Night Lights"
                aria-label={`Lighting mode: ${LIGHTING_MODE_LABELS[lightingMode]}. Click to switch.`}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  lightingMode !== 'terminator'
                    ? 'bg-white/18 text-white'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
                }`}
              >
                {lightingMode === 'daylight' ? (
                  <Sun className="w-3.5 h-3.5" />
                ) : lightingMode === 'night' ? (
                  <Moon className="w-3.5 h-3.5" />
                ) : (
                  <Contrast className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">{LIGHTING_MODE_LABELS[lightingMode]}</span>
              </button>

              <span aria-hidden="true" className="h-4 w-px bg-white/12 mx-0.5" />

              <button
                type="button"
                aria-pressed={showLabels}
                onClick={() => setShowLabels((v) => !v)}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  showLabels
                    ? 'bg-white/14 text-white'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Labels</span>
              </button>
              <button
                type="button"
                aria-pressed={showOrbits}
                onClick={() => setShowOrbits((v) => !v)}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  showOrbits
                    ? 'bg-white/14 text-white'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
                }`}
              >
                <Orbit className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Orbits</span>
              </button>
              <button
                type="button"
                aria-pressed={showGrid}
                onClick={() => setShowGrid((v) => !v)}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  showGrid
                    ? 'bg-white/14 text-white'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                aria-pressed={autoRotate}
                onClick={() => setAutoRotate((v) => !v)}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  autoRotate
                    ? 'bg-white/14 text-white'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Spin</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Contextual Detail Sheet (marker or milestone) */}
      <DetailSheet
        marker={selectedMarker}
        milestone={selectedMilestone}
        envState={envState}
        hydroStatus={selectedHydroStatus}
        onClose={() => {
          setSelectedMarker(null);
          setSelectedMilestone(null);
        }}
        onFocus={handleFocusFromSheet}
      />

      {/* Full Terraforming Statistics Dashboard Sheet */}
      <StatsSheet
        open={statsOpen}
        envState={envState}
        onClose={() => setStatsOpen(false)}
        onSeekYear={(targetYear) => {
          setIsPlaying(false);
          setYear(targetYear);
        }}
      />

      {/* Welcome / About Project Popup */}
      <AboutSheet
        open={aboutOpen}
        onClose={dismissAbout}
        onJumpEra={jumpToEra}
        onStartTour={() => {
          setSelectedMarker(null);
          setSelectedMilestone(null);
          setYear(YEAR_MIN);
          engineRef.current?.setYear(YEAR_MIN);
          engineRef.current?.resetView();
          setIsPlaying(true);
        }}
      />

      {/* Dedicated Timeline Events Chronicle Modal */}
      <EventsModal
        open={eventsOpen}
        currentYear={year}
        activeMilestoneId={activeMilestone.id}
        onClose={() => setEventsOpen(false)}
        onSelectEvent={(m) => {
          jumpToMilestone(m);
          setSelectedMarker(null);
          setSelectedMilestone(null);
        }}
      />

      {/* Full Atlas Index Drawer */}
      <AtlasSheet
        open={atlasOpen}
        currentYear={year}
        onClose={() => setAtlasOpen(false)}
        onSelectMilestone={(m) => {
          jumpToMilestone(m);
          setSelectedMarker(null);
          setSelectedMilestone(m);
        }}
        onSelectMarker={(m) => {
          const targetYear =
            year < m.appearedYear
              ? m.appearedYear
              : m.endedYear && year > m.endedYear
              ? m.endedYear
              : undefined;
          if (targetYear !== undefined) {
            setIsPlaying(false);
            setYear(targetYear);
            engineRef.current?.setYear(targetYear);
          }
          setSelectedMilestone(null);
          setSelectedMarker(m);
          engineRef.current?.focusMarkerById(m.id, m.kind === 'orbital' ? 4.0 : 2.95);
        }}
      />
    </div>
  );
}

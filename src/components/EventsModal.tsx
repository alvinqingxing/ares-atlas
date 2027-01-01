/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Dedicated Events popup modal built on the native <dialog> element.
 * Lets users browse all 16 Mars trilogy historical events, read full descriptions
 * in place, filter by era or keyword, and jump to any event on the 3D globe.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import {
  ERAS,
  getMarsStateForYear,
  MAP_MARKERS,
  MILESTONES,
  POLITICAL_MILESTONE_IDS,
  type MarsEra,
  type TimelineMilestone,
} from '../mars/data';

export interface EventsModalProps {
  open: boolean;
  currentYear: number;
  activeMilestoneId: string;
  onClose: () => void;
  onSelectEvent: (milestone: TimelineMilestone) => void;
}

type EraFilter = 'all' | MarsEra;

const ERA_ORDER: MarsEra[] = ['red', 'green', 'blue'];

const ERA_COUNTS: Record<EraFilter, number> = {
  all: MILESTONES.length,
  red: MILESTONES.filter((m) => m.era === 'red').length,
  green: MILESTONES.filter((m) => m.era === 'green').length,
  blue: MILESTONES.filter((m) => m.era === 'blue').length,
};

export function EventsModal({
  open,
  currentYear,
  activeMilestoneId,
  onClose,
  onSelectEvent,
}: EventsModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const readerScrollRef = useRef<HTMLDivElement | null>(null);

  const [eraFilter, setEraFilter] = useState<EraFilter>('all');
  const [query, setQuery] = useState<string>('');
  const [inspectedId, setInspectedId] = useState<string>(activeMilestoneId);
  const [mobileExpandedId, setMobileExpandedId] = useState<string | null>(activeMilestoneId);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredMilestones = useMemo(() => {
    return MILESTONES.filter((m) => {
      if (eraFilter !== 'all' && m.era !== eraFilter) return false;
      if (!normalizedQuery) return true;
      const hay = `${m.year} ${m.title} ${m.shortLabel} ${m.summary} ${m.detail} ${m.book}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [eraFilter, normalizedQuery]);

  const groupedMilestones = useMemo(() => {
    return ERA_ORDER.map((era) => ({
      era,
      items: filteredMilestones.filter((m) => m.era === era),
    })).filter((g) => g.items.length > 0);
  }, [filteredMilestones]);

  const inspectedIdx = useMemo(() => {
    if (filteredMilestones.length === 0) return -1;
    const exact = filteredMilestones.findIndex((m) => m.id === inspectedId);
    return exact >= 0 ? exact : 0;
  }, [filteredMilestones, inspectedId]);

  const inspectedMilestone =
    inspectedIdx >= 0 ? filteredMilestones[inspectedIdx] : null;

  const inspectedEnvState = useMemo(
    () => (inspectedMilestone ? getMarsStateForYear(inspectedMilestone.year) : null),
    [inspectedMilestone]
  );

  const inspectedTargetMarker = useMemo(
    () =>
      inspectedMilestone
        ? MAP_MARKERS.find((mk) => mk.id === inspectedMilestone.focusTargetId) ?? null
        : null,
    [inspectedMilestone]
  );

  // Sync native <dialog> top-layer modal open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setEraFilter('all');
      setQuery('');
      setInspectedId(activeMilestoneId);
      setMobileExpandedId(activeMilestoneId);

      if (!dialog.open) {
        dialog.showModal();
      }

      const raf = requestAnimationFrame(() => {
        const activeBtn = itemRefs.current.get(activeMilestoneId);
        if (activeBtn) {
          activeBtn.scrollIntoView({ block: 'nearest' });
          activeBtn.focus({ preventScroll: true });
        }
      });
      return () => cancelAnimationFrame(raf);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, activeMilestoneId]);

  // Reset right-hand reader scroll position when switching inspected event
  useEffect(() => {
    if (readerScrollRef.current) {
      readerScrollRef.current.scrollTop = 0;
    }
  }, [inspectedMilestone?.id]);

  // Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g., Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const handleNativeClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    } else {
      onClose();
    }
  }, [onClose]);

  const selectByIndex = useCallback(
    (nextIndex: number, shouldFocus = false) => {
      if (nextIndex < 0 || nextIndex >= filteredMilestones.length) return;
      const target = filteredMilestones[nextIndex];
      setInspectedId(target.id);
      setMobileExpandedId(target.id);
      const node = itemRefs.current.get(target.id);
      if (node) {
        node.scrollIntoView({ block: 'nearest' });
        if (shouldFocus) node.focus({ preventScroll: true });
      }
    },
    [filteredMilestones]
  );

  const handleListKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (filteredMilestones.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectByIndex(Math.min(filteredMilestones.length - 1, inspectedIdx + 1), true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectByIndex(Math.max(0, inspectedIdx - 1), true);
      } else if (e.key === 'Home') {
        e.preventDefault();
        selectByIndex(0, true);
      } else if (e.key === 'End') {
        e.preventDefault();
        selectByIndex(filteredMilestones.length - 1, true);
      }
    },
    [filteredMilestones.length, inspectedIdx, selectByIndex]
  );

  const handleViewEvent = useCallback(
    (milestone: TimelineMilestone) => {
      onSelectEvent(milestone);
      requestClose();
    },
    [onSelectEvent, requestClose]
  );

  const roundedCurrentYear = Math.round(currentYear);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleNativeClose}
      className="ares-dialog focus:outline-none"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Subtle Red -> Green -> Blue top accent bar */}
      <div
        aria-hidden="true"
        className="h-1 w-full shrink-0"
        style={{
          background:
            'linear-gradient(90deg, #C85A32 0%, #C85A32 28%, #4F8A5B 62%, #3D7EA6 100%)',
        }}
      />

      {/* Mobile drag handle indicator */}
      <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
        <div className="w-10 h-1 rounded-full bg-white/20" />
      </div>

      {/* Modal Header */}
      <div className="flex items-center justify-between gap-4 px-5 pt-3 pb-3 border-b border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="text-[11px] font-mono tabular-nums uppercase tracking-wider text-[#9CA3AF]">
            Chronicle · {MILESTONES.length} Events · 2027–2212
          </div>
          <h1
            id={titleId}
            className="mt-0.5 text-xl sm:text-2xl font-semibold text-[#F3F4F6] tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Timeline Events
          </h1>
        </div>

        <button
          type="button"
          onClick={requestClose}
          aria-label="Close timeline events"
          className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Search & Era Filter Controls */}
      <div className="px-5 py-3 border-b border-white/10 flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0 bg-white/[0.015]">
        <div className="relative flex-1 min-w-0">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // First Escape clears non-empty search text instead of dismissing the modal
              if (e.key === 'Escape' && query.length > 0) {
                e.preventDefault();
                e.stopPropagation();
                setQuery('');
              }
            }}
            placeholder="Filter by event, year, description, or book…"
            aria-label="Filter timeline events"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-white/6 border border-white/10 text-sm text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-white/30"
          />
        </div>

        <div
          role="group"
          aria-label="Filter events by era"
          className="flex items-center gap-1 p-1 bg-white/5 rounded-lg overflow-x-auto ares-scroll shrink-0"
        >
          {(
            [
              ['all', 'All', '#F3F4F6'],
              ['red', 'Red', ERAS.red.accent],
              ['green', 'Green', ERAS.green.accent],
              ['blue', 'Blue', ERAS.blue.accent],
            ] as [EraFilter, string, string][]
          ).map(([id, label, accent]) => {
            const active = eraFilter === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setEraFilter(id)}
                style={
                  active
                    ? { backgroundColor: accent, color: '#05070B' }
                    : undefined
                }
                className={`min-h-[34px] px-2.5 sm:px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  active ? 'font-semibold' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`font-mono tabular-nums text-[10px] ${
                    active ? 'opacity-75' : 'text-[#9CA3AF]/70'
                  }`}
                >
                  {ERA_COUNTS[id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content: Chronological List (Left / Mobile Accordion) + Reader Pane (Desktop Right) */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left Pane: Event List */}
        <div
          onKeyDown={handleListKeyDown}
          className="w-full md:w-[44%] md:border-r md:border-white/10 overflow-y-auto ares-scroll flex-1 md:flex-none"
        >
          {groupedMilestones.length === 0 ? (
            <div className="px-5 py-12 text-center space-y-2">
              <p className="text-sm text-[#9CA3AF]">
                No timeline events match “{query.trim()}”.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setEraFilter('all');
                }}
                className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[#E5E7EB] bg-white/8 hover:bg-white/14 transition-colors cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            groupedMilestones.map(({ era, items }) => {
              const eraMeta = ERAS[era];
              return (
                <section key={era} aria-label={`${eraMeta.title} events`}>
                  <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-5 py-2 bg-[#0B0F17]/95 backdrop-blur-sm border-y border-white/8 first:border-t-0">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: eraMeta.accent }}
                    >
                      {eraMeta.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF]">
                      {eraMeta.range}
                    </span>
                  </div>

                  <div className="divide-y divide-white/6">
                    {items.map((m) => {
                      const isInspected = inspectedMilestone?.id === m.id;
                      const isCurrent = m.id === activeMilestoneId;
                      const isPolitical = POLITICAL_MILESTONE_IDS.has(m.id);
                      const isMobileOpen = mobileExpandedId === m.id;
                      const mobileEnv = isMobileOpen ? getMarsStateForYear(m.year) : null;
                      const mobileMarker = isMobileOpen
                        ? MAP_MARKERS.find((mk) => mk.id === m.focusTargetId) ?? null
                        : null;

                      return (
                        <div
                          key={m.id}
                          className={
                            isInspected ? 'md:bg-white/[0.06]' : 'md:hover:bg-white/[0.03]'
                          }
                        >
                          <button
                            ref={(el) => {
                              if (el) itemRefs.current.set(m.id, el);
                              else itemRefs.current.delete(m.id);
                            }}
                            type="button"
                            aria-current={isInspected ? 'true' : undefined}
                            onClick={() => {
                              setInspectedId(m.id);
                              setMobileExpandedId((prev) => (prev === m.id ? null : m.id));
                            }}
                            className={`w-full px-5 py-3.5 text-left transition-colors cursor-pointer flex items-start gap-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/70 ${
                              isInspected
                                ? 'md:border-l-2'
                                : 'md:border-l-2 md:border-l-transparent'
                            }`}
                            style={
                              isInspected
                                ? { borderLeftColor: eraMeta.accent }
                                : undefined
                            }
                          >
                            {/* Marker Dot / Political Diamond */}
                            <span
                              aria-hidden="true"
                              className={`mt-1.5 shrink-0 ${
                                isPolitical
                                  ? 'w-2 h-2 rotate-45 rounded-[1px]'
                                  : 'w-2 h-2 rounded-full'
                              }`}
                              style={{
                                backgroundColor: isInspected
                                  ? eraMeta.accent
                                  : isPolitical
                                  ? 'rgba(243, 244, 246, 0.7)'
                                  : 'rgba(255, 255, 255, 0.3)',
                              }}
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#9CA3AF]">
                                <span
                                  className="font-medium"
                                  style={{ color: eraMeta.accent }}
                                >
                                  {m.year}
                                </span>
                                {isPolitical && (
                                  <>
                                    <span aria-hidden="true" className="text-white/25">
                                      ·
                                    </span>
                                    <span className="text-[#E5E7EB]/80">Turning point</span>
                                  </>
                                )}
                                {isCurrent && (
                                  <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-sans font-medium bg-white/12 text-white">
                                    Active ({roundedCurrentYear})
                                  </span>
                                )}
                              </div>

                              <div className="mt-0.5 text-sm font-medium text-[#F3F4F6] leading-snug">
                                {m.title}
                              </div>

                              <p className="mt-1 text-xs text-[#9CA3AF] leading-relaxed line-clamp-2">
                                {m.summary}
                              </p>
                            </div>

                            <ChevronDown
                              aria-hidden="true"
                              className={`md:hidden w-4 h-4 text-[#9CA3AF] shrink-0 mt-1 transition-transform ${
                                isMobileOpen ? 'rotate-180 text-white' : ''
                              }`}
                            />
                          </button>

                          {/* Mobile Inline Expanded Description & Action */}
                          {isMobileOpen && mobileEnv && (
                            <div className="md:hidden px-5 pb-4 pt-1 pl-10 space-y-3 bg-white/[0.025] border-t border-white/6">
                              <p className="text-sm text-[#CBD5E1] leading-relaxed">
                                {m.detail}
                              </p>

                              {mobileMarker && (
                                <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                                  <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: eraMeta.accent }} />
                                  <span className="text-[#E5E7EB] font-medium">
                                    {mobileMarker.name}
                                  </span>
                                  <span aria-hidden="true" className="text-white/25">·</span>
                                  <span className="truncate">{mobileMarker.subtitle}</span>
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8 text-xs">
                                <div>
                                  <span className="text-[#9CA3AF] block text-[11px]">Pressure</span>
                                  <span className="font-mono tabular-nums text-[#F3F4F6]">
                                    {mobileEnv.pressureBar.toFixed(3)} bar
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#9CA3AF] block text-[11px]">Avg temp</span>
                                  <span className="font-mono tabular-nums text-[#F3F4F6]">
                                    {mobileEnv.meanTempC > 0
                                      ? `+${mobileEnv.meanTempC}`
                                      : mobileEnv.meanTempC}{' '}
                                    °C
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#9CA3AF] block text-[11px]">Surface water</span>
                                  <span className="font-mono tabular-nums text-[#F3F4F6]">
                                    {mobileEnv.waterCoveragePct.toFixed(1)}%
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#9CA3AF] block text-[11px]">Population</span>
                                  <span className="font-mono tabular-nums text-[#F3F4F6]">
                                    {mobileEnv.population}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleViewEvent(m)}
                                className="w-full min-h-[42px] px-4 rounded-lg text-sm font-semibold text-[#0B0F17] bg-[#F3F4F6] hover:bg-white transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <Crosshair className="w-4 h-4" />
                                <span>{`View on Mars (${m.year})`}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Right Pane: Full Event Reader (Desktop) */}
        <div className="hidden md:flex md:w-[56%] flex-col min-h-0 bg-white/[0.015]">
          {inspectedMilestone && inspectedEnvState ? (
            <>
              <div
                ref={readerScrollRef}
                className="flex-1 overflow-y-auto ares-scroll px-6 py-4 space-y-3.5"
              >
                {/* Event Metadata Row */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[#9CA3AF]">
                  <span
                    className="px-2 py-0.5 rounded-md font-sans font-semibold text-[11px]"
                    style={{
                      backgroundColor: ERAS[inspectedMilestone.era].accentSoft,
                      color: ERAS[inspectedMilestone.era].accent,
                    }}
                  >
                    {inspectedMilestone.book}
                  </span>
                  <span className="text-[#F3F4F6] font-medium">
                    {inspectedMilestone.year}
                  </span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span>M-{String(inspectedEnvState.mYear).padStart(2, '0')}</span>
                  {POLITICAL_MILESTONE_IDS.has(inspectedMilestone.id) && (
                    <>
                      <span aria-hidden="true" className="text-white/25">·</span>
                      <span className="inline-flex items-center gap-1.5 text-[#E5E7EB] font-sans">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rotate-45 bg-[#F3F4F6]"
                        />
                        Political Turning Point
                      </span>
                    </>
                  )}
                </div>

                {/* Title & Descriptions */}
                <div className="space-y-2.5">
                  <h2
                    className="text-2xl font-semibold text-[#F3F4F6] tracking-tight leading-snug"
                    style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
                  >
                    {inspectedMilestone.title}
                  </h2>

                  <p className="text-sm font-medium text-[#E5E7EB] leading-relaxed">
                    {inspectedMilestone.summary}
                  </p>

                  <p className="text-sm text-[#B4BCC8] leading-relaxed pt-1">
                    {inspectedMilestone.detail}
                  </p>
                </div>

                {/* Linked Map Focus Location */}
                {inspectedTargetMarker && (
                  <div className="rounded-xl px-3.5 py-2.5 bg-white/[0.03] border border-white/8 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin
                        className="w-4 h-4 shrink-0"
                        style={{ color: ERAS[inspectedMilestone.era].accent }}
                      />
                      <div className="min-w-0">
                        <span className="text-[#9CA3AF]">Focus site: </span>
                        <span className="text-[#F3F4F6] font-medium">
                          {inspectedTargetMarker.name}
                        </span>
                        <span className="text-[#9CA3AF]">
                          {' '}
                          — {inspectedTargetMarker.subtitle}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Planetary Snapshot at this Event's Year */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                    Mars Conditions in {inspectedMilestone.year}
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="rounded-lg px-3 py-2 bg-white/[0.03] border border-white/6">
                      <div className="text-[11px] text-[#9CA3AF]">Pressure</div>
                      <div className="mt-0.5 text-sm font-mono tabular-nums text-[#F3F4F6]">
                        {inspectedEnvState.pressureBar.toFixed(3)} bar
                      </div>
                    </div>
                    <div className="rounded-lg px-3 py-2 bg-white/[0.03] border border-white/6">
                      <div className="text-[11px] text-[#9CA3AF]">Avg temp</div>
                      <div className="mt-0.5 text-sm font-mono tabular-nums text-[#F3F4F6]">
                        {inspectedEnvState.meanTempC > 0
                          ? `+${inspectedEnvState.meanTempC}`
                          : inspectedEnvState.meanTempC}{' '}
                        °C
                      </div>
                    </div>
                    <div className="rounded-lg px-3 py-2 bg-white/[0.03] border border-white/6">
                      <div className="text-[11px] text-[#9CA3AF]">Surface water</div>
                      <div className="mt-0.5 text-sm font-mono tabular-nums text-[#F3F4F6]">
                        {inspectedEnvState.waterCoveragePct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="rounded-lg px-3 py-2 bg-white/[0.03] border border-white/6">
                      <div className="text-[11px] text-[#9CA3AF]">Population</div>
                      <div className="mt-0.5 text-sm font-mono tabular-nums text-[#F3F4F6]">
                        {inspectedEnvState.population}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Desktop Reader Footer: Prev/Next + Primary View CTA */}
              <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-t border-white/10 bg-white/[0.02] shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectByIndex(inspectedIdx - 1)}
                    disabled={inspectedIdx <= 0}
                    aria-label="Previous event"
                    className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-[#D1D5DB] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Prev</span>
                  </button>
                  <span className="text-xs font-mono tabular-nums text-[#9CA3AF] px-1">
                    {inspectedIdx + 1} / {filteredMilestones.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => selectByIndex(inspectedIdx + 1)}
                    disabled={inspectedIdx >= filteredMilestones.length - 1}
                    aria-label="Next event"
                    className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-[#D1D5DB] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleViewEvent(inspectedMilestone)}
                  className="min-h-[42px] px-4 rounded-lg text-sm font-semibold text-[#0B0F17] bg-[#F3F4F6] hover:bg-white transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-4 h-4" />
                  <span>{`View on Mars (${inspectedMilestone.year})`}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center px-6 text-center text-sm text-[#9CA3AF]">
              Select an event from the list to read its full description.
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}

/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { useMemo, useRef, useState } from 'react';
import { X, ChevronRight, Search } from 'lucide-react';
import {
  ERAS,
  MAP_MARKERS,
  MILESTONES,
  type MapMarker,
  type TimelineMilestone,
} from '../mars/data';
import { useDialogA11y } from './useDialogA11y';

interface AtlasSheetProps {
  open: boolean;
  currentYear: number;
  onClose: () => void;
  onSelectMilestone: (m: TimelineMilestone) => void;
  onSelectMarker: (m: MapMarker) => void;
}

type AtlasTab = 'milestones' | 'settlements' | 'orbitals' | 'geography';

export function AtlasSheet({
  open,
  currentYear,
  onClose,
  onSelectMilestone,
  onSelectMarker,
}: AtlasSheetProps) {
  const [tab, setTab] = useState<AtlasTab>('milestones');
  const [query, setQuery] = useState<string>('');
  const [activeOnly, setActiveOnly] = useState<boolean>(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useDialogA11y(open, onClose, panelRef);

  const normalizedQuery = query.trim().toLowerCase();
  const roundedYear = Math.round(currentYear);

  const matchedMilestones = useMemo(() => {
    if (!normalizedQuery) return MILESTONES;
    return MILESTONES.filter(
      (m) =>
        m.title.toLowerCase().includes(normalizedQuery) ||
        m.summary.toLowerCase().includes(normalizedQuery) ||
        m.book.toLowerCase().includes(normalizedQuery) ||
        String(m.year).includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const matchedMarkers = useMemo(() => {
    return MAP_MARKERS.filter((m) => {
      if (!normalizedQuery) {
        if (tab === 'settlements' && m.kind !== 'settlement') return false;
        if (tab === 'orbitals' && m.kind !== 'orbital') return false;
        if (tab === 'geography' && m.kind !== 'geography' && m.kind !== 'mohole') return false;
        if (tab === 'milestones') return false;
      } else {
        const hay = `${m.name} ${m.subtitle} ${m.description} ${m.book} ${m.appearedYear}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }

      if (activeOnly) {
        const alive =
          currentYear >= m.appearedYear &&
          (m.endedYear === undefined || currentYear <= m.endedYear);
        if (!alive) return false;
      }
      return true;
    });
  }, [tab, normalizedQuery, activeOnly, currentYear]);

  if (!open) return null;

  const isSearching = normalizedQuery.length > 0;

  const renderMarkerStatus = (m: MapMarker) => {
    if (currentYear < m.appearedYear) {
      return <span className="text-[#9CA3AF]">Est. {m.appearedYear}</span>;
    }
    if (m.endedYear !== undefined && currentYear > m.endedYear) {
      return <span className="text-[#D95A4A]">Lost {m.endedYear}</span>;
    }
    return <span className="text-[#5CB874]">Active</span>;
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-5 pointer-events-none"
      role="dialog"
      aria-modal="true"
      aria-label="Mars Atlas Index"
    >
      <button
        type="button"
        aria-label="Close atlas"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/50 pointer-events-auto cursor-default"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-[640px] rounded-t-2xl sm:rounded-2xl bg-[#0B0F17]/96 border border-white/12 shadow-2xl pointer-events-auto max-h-[82vh] flex flex-col focus:outline-none"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="flex items-center justify-between gap-4 px-5 pt-3 pb-3 border-b border-white/10">
          <h2
            className="text-xl font-semibold text-[#F3F4F6] tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Atlas Index
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close atlas"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search + Era Filter Bar */}
        <div className="px-5 pt-3 pb-2.5 border-b border-white/10 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                data-dialog-autofocus
                placeholder="Search cities, milestones, orbitals, years…"
                aria-label="Search Atlas Index"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-white/6 border border-white/10 text-sm text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-white/30"
              />
            </div>

            {(tab !== 'milestones' || isSearching) && (
              <button
                type="button"
                aria-pressed={activeOnly}
                onClick={() => setActiveOnly((v) => !v)}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  activeOnly
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-white/5 border-white/10 text-[#9CA3AF] hover:text-white'
                }`}
              >
                Active in {roundedYear}
              </button>
            )}
          </div>

          {/* Category segmented buttons (hidden while searching across all) */}
          {!isSearching && (
            <div className="overflow-x-auto">
              <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg w-max min-w-full sm:w-auto">
                {(
                  [
                    ['milestones', 'Timeline'],
                    ['settlements', 'Settlements'],
                    ['orbitals', 'Orbitals'],
                    ['geography', 'Geography'],
                  ] as [AtlasTab, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`min-h-[36px] px-3.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap flex-1 sm:flex-none ${
                      tab === id
                        ? 'bg-[#F3F4F6] text-[#0B0F17]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="overflow-y-auto ares-scroll divide-y divide-white/8">
          {(tab === 'milestones' || isSearching) &&
            matchedMilestones.map((m) => {
              const isCurrent = Math.abs(currentYear - m.year) < 4;
              const era = ERAS[m.era];
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onSelectMilestone(m);
                    onClose();
                  }}
                  className="w-full min-h-[60px] px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#9CA3AF]">
                      <span style={{ color: era.accent }}>{m.year}</span>
                      <span aria-hidden="true" className="text-white/25">·</span>
                      <span>{m.book}</span>
                      {isCurrent && (
                        <>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="text-white">Current</span>
                        </>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-[#F3F4F6] truncate">
                      {m.title}
                    </div>
                    <div className="mt-0.5 text-xs text-[#9CA3AF] line-clamp-1">
                      {m.summary}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-white/35 shrink-0" />
                </button>
              );
            })}

          {(tab !== 'milestones' || isSearching) &&
            matchedMarkers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onSelectMarker(m);
                  onClose();
                }}
                className="w-full min-h-[60px] px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-white/5 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#9CA3AF]">
                    <span>{m.subtitle}</span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span>
                      {m.appearedYear}–{m.endedYear ?? '2212'}
                    </span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    {renderMarkerStatus(m)}
                  </div>
                  <div className="mt-0.5 text-sm font-medium text-[#F3F4F6] truncate">
                    {m.name}
                  </div>
                  {m.elevationNote && (
                    <div className="mt-0.5 text-xs text-[#9CA3AF] truncate">
                      {m.elevationNote}
                    </div>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-white/35 shrink-0" />
              </button>
            ))}

          {((isSearching && matchedMilestones.length === 0 && matchedMarkers.length === 0) ||
            (!isSearching && tab !== 'milestones' && matchedMarkers.length === 0)) && (
            <div className="px-5 py-10 text-center text-sm text-[#9CA3AF]">
              No matching entries{activeOnly ? ` active in ${roundedYear}` : ''}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

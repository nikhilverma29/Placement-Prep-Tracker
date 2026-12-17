import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Flame, Trophy } from 'lucide-react';
import { computeDailyScore, PILLAR_META } from '../../shared/prepPillars.js';
import { formatDisplayDate, formatShortDate } from '../lib/date.js';

const SECONDARY_PILLARS = PILLAR_META.filter((p) => p.key !== 'dsa' && p.key !== 'jobs');

function getTileMeta(completedCount) {
  if (completedCount >= 7) {
    return {
      bgClass: 'bg-emerald-500',
      badgeClass: 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300',
      border: 'var(--tile-border-active)',
      ring: 'rgba(16, 185, 129, 0.9)',
      glow: 'rgba(16, 185, 129, 0.45)',
    };
  }
  if (completedCount >= 5) {
    return {
      bgClass: 'bg-emerald-400/85',
      badgeClass: 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300',
      border: 'var(--tile-border-active)',
      ring: 'rgba(52, 211, 153, 0.9)',
      glow: 'rgba(52, 211, 153, 0.4)',
    };
  }
  if (completedCount >= 3) {
    return {
      bgClass: 'bg-indigo-500/85',
      badgeClass: 'bg-indigo-500/18 text-indigo-700 dark:text-indigo-300',
      border: 'var(--tile-border-active)',
      ring: 'rgba(129, 140, 248, 0.9)',
      glow: 'rgba(99, 102, 241, 0.45)',
    };
  }
  if (completedCount >= 1) {
    return {
      bgClass: 'bg-amber-400/85',
      badgeClass: 'bg-amber-500/18 text-amber-800 dark:text-amber-300',
      border: 'var(--tile-border-active)',
      ring: 'rgba(251, 191, 36, 0.92)',
      glow: 'rgba(245, 158, 11, 0.42)',
    };
  }
  return {
    bgClass: 'track-bar',
    badgeClass: 'bg-[var(--bg-soft)] text-[var(--text-muted)]',
    border: 'var(--tile-border-empty)',
    ring: 'var(--tile-ring-empty)',
    glow: 'transparent',
  };
}

function getPillarSummary(log, pillarKey, settings) {
  if (!log) return '';
  switch (pillarKey) {
    case 'dsa':
      return `${log.dsa_count || 0}/${settings.dsaTarget} Qs${log.dsa_notes ? ` · ${log.dsa_notes}` : ''}`;
    case 'jobs':
      return `${log.jobs_count || 0}/${settings.jobsTarget} apps${log.jobs_notes ? ` · ${log.jobs_notes}` : ''}`;
    case 'projects':
      return `${log.projects_minutes ? `${log.projects_minutes}m` : log.projects_done ? 'Done' : 'Pending'}${log.projects_notes ? ` · ${log.projects_notes}` : ''}`;
    case 'aptitude':
      return `${log.aptitude_count ? `${log.aptitude_count} Qs` : log.aptitude_done ? 'Done' : 'Pending'}${log.aptitude_notes ? ` · ${log.aptitude_notes}` : ''}`;
    case 'communication':
      return `${log.communication_minutes ? `${log.communication_minutes}m` : log.communication_done ? 'Done' : 'Pending'}${log.communication_notes ? ` · ${log.communication_notes}` : ''}`;
    case 'core':
      return `${log.core_subjects || (log.core_done ? 'Done' : 'Pending')}${log.core_notes ? ` · ${log.core_notes}` : ''}`;
    case 'systemDesign':
      return `${log.system_design_track || (log.system_design_done ? 'Done' : 'Pending')}${log.system_design_notes ? ` · ${log.system_design_notes}` : ''}`;
    default:
      return '';
  }
}

export default function SquadBoard({ data, selectedDate, onSelectDateAndMember }) {
  const members = data.members || [];
  const settings = data.settings;
  const todayKey = data.today || '';

  const rhythmCardRef = useRef(null);
  const popoverCardRef = useRef(null);
  const activeTileElRef = useRef(null);
  const closeTimerRef = useRef(null);
  const isOpenRef = useRef(false);

  const [popover, setPopover] = useState({
    open: false,
    instant: true,
    x: 0,
    y: 0,
    member: null,
    cell: null,
  });

  const computePosition = useCallback((tileEl) => {
    if (!tileEl) return { x: 0, y: 0 };
    const tileRect = tileEl.getBoundingClientRect();
    const cardRect = rhythmCardRef.current ? rhythmCardRef.current.getBoundingClientRect() : null;
    const popW = popoverCardRef.current?.offsetWidth || 268;
    const popH = popoverCardRef.current?.offsetHeight || 168;
    const pad = 10;

    const desiredX = tileRect.left + tileRect.width / 2 - popW / 2;
    const minX = Math.max(pad, cardRect ? cardRect.left + 8 : pad);
    const maxX = Math.min(
      window.innerWidth - popW - pad,
      cardRect ? cardRect.right - popW - 8 : window.innerWidth - popW - pad
    );
    const x = Math.round(Math.min(Math.max(desiredX, minX), Math.max(minX, maxX)));

    const aboveY = tileRect.top - popH - 10;
    const minTop = 72;
    const belowY = tileRect.bottom + 10;
    const y = Math.round(
      aboveY >= minTop ? aboveY : Math.min(belowY, window.innerHeight - popH - pad)
    );

    return { x, y };
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleTileEnter = useCallback(
    (member, cell, tileEl) => {
      clearCloseTimer();
      activeTileElRef.current = tileEl;
      const wasOpen = isOpenRef.current;
      isOpenRef.current = true;
      const pos = computePosition(tileEl);

      setPopover({
        open: true,
        instant: !wasOpen,
        x: pos.x,
        y: pos.y,
        member,
        cell,
      });
    },
    [clearCloseTimer, computePosition]
  );

  const handleTileLeave = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      isOpenRef.current = false;
      activeTileElRef.current = null;
      setPopover((prev) => ({ ...prev, open: false }));
      closeTimerRef.current = null;
    }, 85);
  }, [clearCloseTimer]);

  // Re-clamp Y/X if dynamic popover size changes after content updates
  useLayoutEffect(() => {
    if (!popover.open || !activeTileElRef.current) return;
    const nextPos = computePosition(activeTileElRef.current);
    if (nextPos.x !== popover.x || nextPos.y !== popover.y) {
      setPopover((prev) => ({ ...prev, x: nextPos.x, y: nextPos.y }));
    }
  }, [popover.open, popover.cell?.date, popover.member?.id, popover.x, popover.y, computePosition]);

  // Keep fixed popover anchored cleanly on scroll/resize & clean up timer on unmount
  useEffect(() => {
    function syncOnViewportChange() {
      if (!isOpenRef.current || !activeTileElRef.current) return;
      const nextPos = computePosition(activeTileElRef.current);
      setPopover((prev) => ({ ...prev, instant: true, x: nextPos.x, y: nextPos.y }));
    }

    window.addEventListener('scroll', syncOnViewportChange, true);
    window.addEventListener('resize', syncOnViewportChange);
    return () => {
      clearCloseTimer();
      window.removeEventListener('scroll', syncOnViewportChange, true);
      window.removeEventListener('resize', syncOnViewportChange);
    };
  }, [clearCloseTimer, computePosition]);

  const ranked = [...members].sort((a, b) => {
    if (b.weekly.completedPillars !== a.weekly.completedPillars) {
      return b.weekly.completedPillars - a.weekly.completedPillars;
    }
    return b.streak - a.streak;
  });

  const activeKey =
    popover.open && popover.member && popover.cell
      ? `${popover.member.id}:${popover.cell.date}`
      : '';

  const activeTileMeta = popover.cell ? getTileMeta(popover.cell.completedCount) : getTileMeta(0);
  const isTodayTile = Boolean(popover.cell && todayKey && popover.cell.date === todayKey);

  const legendSwatches = [0, 1, 3, 5, 7];

  return (
    <div className="space-y-8">
      {/* Header + Unified 3-Friend Overview Strip */}
      <section className="space-y-5">
        <div>
          <h2 className="text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">Squad Board</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)] lg:text-[0.9375rem]">
            {formatDisplayDate(selectedDate)} · Weekly progress &amp; consistency across{' '}
            {members.map((m) => m.name).join(', ')}
          </p>
        </div>

        <div className="tinted-panel grid grid-cols-1 divide-y divide-[var(--hairline)] rounded-3xl md:grid-cols-3 md:divide-x md:divide-y-0">
          {ranked.map((m, idx) => (
            <div key={m.id} className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: m.avatarColor }}
                  />
                  <span className="text-lg font-bold tracking-tight lg:text-xl">{m.name}</span>
                  {idx === 0 && (m.weekly.completedPillars > 0 || m.streak > 0) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Trophy className="h-3.5 w-3.5" /> Leader
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-600 dark:text-amber-400 lg:text-base">
                  <Flame className="h-4 w-4 lg:h-[1.125rem] lg:w-[1.125rem]" />
                  <span className="font-mono-num lg:text-xl lg:font-bold">{m.streak}d</span>
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[0.8125rem] text-[var(--text-secondary)] lg:text-sm">
                <div>
                  <span className="font-mono-num text-base font-bold text-[var(--text-primary)] lg:text-xl">
                    {m.weekly.completedPillars}
                  </span>
                  <span className="font-mono-num text-[var(--text-muted)] lg:text-sm">
                    /{m.weekly.maxPillars}
                  </span>{' '}
                  week
                </div>
                <div>
                  <span className="font-mono-num text-base font-bold text-[var(--text-primary)] lg:text-xl">
                    {m.totals.dsa}
                  </span>{' '}
                  DSA
                </div>
                <div>
                  <span className="font-mono-num text-base font-bold text-[var(--text-primary)] lg:text-xl">
                    {m.totals.jobs}
                  </span>{' '}
                  Jobs
                </div>
                <div>
                  Best{' '}
                  <span className="font-mono-num font-bold text-[var(--text-primary)] lg:text-xl">
                    {m.bestStreak}d
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Borderless Daily Comparison Sheet */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-lg font-bold tracking-tight lg:text-xl">Daily Breakdown</h3>
          <span className="text-[0.8125rem] font-medium text-[var(--text-secondary)] lg:text-sm">
            {formatShortDate(selectedDate)}
          </span>
        </div>

        <div className="soft-panel overflow-hidden rounded-3xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42.5rem] border-collapse text-left text-[0.8125rem]">
              <thead>
                <tr className="hairline-b text-[var(--text-secondary)]">
                  <th className="px-6 py-4 font-semibold lg:text-sm">Pillar</th>
                  {members.map((m) => {
                    const score = computeDailyScore(data.logsByMember?.[m.id], settings);
                    return (
                      <th key={m.id} className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: m.avatarColor }}
                          />
                          <span className="text-sm font-bold text-[var(--text-primary)] lg:text-base">
                            {m.name}
                          </span>
                          <span className="font-mono-num text-xs font-bold text-[var(--text-muted)] lg:text-[0.8125rem]">
                            {score.completedCount}/7
                          </span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="hairline-divide">
                {PILLAR_META.map((pillar) => (
                  <tr
                    key={pillar.key}
                    className="align-top transition hover:bg-[var(--bg-soft)]/50"
                  >
                    <td className="px-6 py-3.5 text-sm font-semibold text-[var(--text-primary)] lg:text-[0.9375rem]">
                      {pillar.label}
                    </td>
                    {members.map((m) => {
                      const log = data.logsByMember?.[m.id];
                      const score = computeDailyScore(log, settings);
                      const done = score.pillarsDone[pillar.key];
                      const detail = getPillarSummary(log, pillar.key, settings);
                      const isPendingLabel = !done && detail === 'Pending';

                      return (
                        <td key={m.id} className="px-4 py-3.5">
                          <div className="flex items-start gap-2.5">
                            <span
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                                done
                                  ? 'bg-emerald-500 text-white'
                                  : 'border-2 border-[var(--hairline-strong)]'
                              }`}
                            >
                              {done && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </span>
                            <span
                              className={`line-clamp-2 lg:text-[0.9375rem] ${
                                done
                                  ? 'font-medium text-[var(--text-primary)] lg:font-semibold'
                                  : isPendingLabel
                                    ? 'text-[var(--text-secondary)] lg:text-[var(--text-muted)]'
                                    : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {detail}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="align-top">
                  <td className="px-6 py-3.5 text-sm font-semibold text-[var(--text-secondary)] lg:text-[0.9375rem]">
                    Daily Reflection
                  </td>
                  {members.map((m) => {
                    const log = data.logsByMember?.[m.id];
                    const reflection = log?.daily_reflection?.trim();
                    return (
                      <td
                        key={m.id}
                        className={`px-4 py-3.5 italic lg:text-[0.9375rem] ${
                          reflection
                            ? 'text-[var(--text-secondary)]'
                            : 'text-[var(--text-secondary)] lg:text-[var(--text-muted)]'
                        }`}
                      >
                        {reflection || '—'}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 30-Day Consistency Rounded-Square Heatmap */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold tracking-tight lg:text-xl">30-Day Rhythm</h3>
            <p className="text-[0.8125rem] text-[var(--text-secondary)] lg:text-sm">
              Click any day box to inspect or edit that date
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] lg:text-[0.8125rem]">
            <span>Less</span>
            {legendSwatches.map((count) => {
              const meta = getTileMeta(count);
              return (
                <span
                  key={count}
                  className={`rhythm-legend-box h-3 w-3 lg:h-3.5 lg:w-3.5 ${meta.bgClass}`}
                  style={{ '--tile-border': meta.border }}
                />
              );
            })}
            <span>7/7</span>
          </div>
        </div>

        <div
          ref={rhythmCardRef}
          onMouseLeave={handleTileLeave}
          className="soft-panel hairline-divide rounded-3xl px-6 py-2"
        >
          {members.map((m) => {
            const cells = data.recentHeatmap?.[m.id] || [];
            return (
              <div
                key={m.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center justify-between gap-4 sm:w-40 sm:shrink-0 lg:w-48">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: m.avatarColor }}
                    />
                    <span className="text-sm font-bold text-[var(--text-primary)] lg:text-base">
                      {m.name}
                    </span>
                  </div>
                  <span className="font-mono-num text-[0.8125rem] font-medium text-[var(--text-secondary)] lg:text-sm">
                    {m.totals.activeDays}d active
                  </span>
                </div>

                <div className="flex flex-1 flex-wrap items-center gap-1.5 sm:justify-end sm:gap-1 lg:gap-1.5">
                  {cells.map((cell) => {
                    const meta = getTileMeta(cell.completedCount);
                    const cellKey = `${m.id}:${cell.date}`;
                    const isToday = Boolean(todayKey && cell.date === todayKey);
                    const ariaLabel = `${m.name}, ${formatShortDate(cell.date)}${
                      isToday ? ' (Today)' : ''
                    }: ${cell.completedCount} of 7 targets, DSA ${cell.dsaCount}, Jobs ${cell.jobsCount}. Click to inspect or edit.`;

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        aria-label={ariaLabel}
                        data-active={activeKey === cellKey ? 'true' : undefined}
                        onMouseEnter={(e) => handleTileEnter(m, cell, e.currentTarget)}
                        onMouseLeave={handleTileLeave}
                        onFocus={(e) => handleTileEnter(m, cell, e.currentTarget)}
                        onBlur={handleTileLeave}
                        onClick={() => onSelectDateAndMember(cell.date, m.id)}
                        className={`rhythm-tile h-3.5 w-3.5 lg:h-4 lg:w-4 ${meta.bgClass}`}
                        style={{
                          '--tile-border': meta.border,
                          '--tile-ring': meta.ring,
                          '--tile-glow': meta.glow,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Single Shared Fluid Hover Activity Card */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            className="rhythm-popover-pos"
            data-open={popover.open ? 'true' : 'false'}
            data-instant={popover.instant ? 'true' : 'false'}
            aria-hidden={!popover.open}
            style={{
              transform: `translate3d(${popover.x}px, ${popover.y}px, 0)`,
            }}
          >
            <div ref={popoverCardRef} className="rhythm-popover-card p-3.5">
              {popover.member && popover.cell && (
                <div className="space-y-3">
                  {/* Top Row: Member + Date on left, Status Badge on right */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: popover.member.avatarColor }}
                        />
                        <span className="truncate">{popover.member.name}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                          {formatShortDate(popover.cell.date)}
                        </span>
                        {isTodayTile && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                            Today
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`font-mono-num shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${activeTileMeta.badgeClass}`}
                    >
                      {popover.cell.completedCount === 0
                        ? popover.cell.hasAnyActivity
                          ? '0/7 · In progress'
                          : '0/7 · No activity'
                        : `${popover.cell.completedCount}/7 targets`}
                    </span>
                  </div>

                  {/* Primary Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md bg-[var(--bg-soft)]/80 px-2.5 py-1.5">
                      <div className="text-[11px] font-medium text-[var(--text-muted)]">DSA</div>
                      <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                        {popover.cell.dsaCount}
                        <span className="text-xs font-medium text-[var(--text-muted)]">
                          /{settings.dsaTarget}
                        </span>
                      </div>
                    </div>
                    <div className="rounded-md bg-[var(--bg-soft)]/80 px-2.5 py-1.5">
                      <div className="text-[11px] font-medium text-[var(--text-muted)]">Jobs</div>
                      <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                        {popover.cell.jobsCount}
                        <span className="text-xs font-medium text-[var(--text-muted)]">
                          /{settings.jobsTarget}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Remaining 5 Pillars Status Chips */}
                  {popover.cell.pillarsDone && (
                    <div className="flex flex-wrap gap-1.5">
                      {SECONDARY_PILLARS.map((pillar) => {
                        const done = Boolean(popover.cell.pillarsDone[pillar.key]);
                        return (
                          <span
                            key={pillar.key}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                              done
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[var(--bg-soft)]/70 text-[var(--text-muted)]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                done ? 'bg-emerald-500' : 'bg-current opacity-40'
                              }`}
                            />
                            {pillar.shortLabel}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Bottom Micro-hint */}
                  <div className="hairline-t pt-2 text-[11px] font-medium text-[var(--text-muted)]">
                    Click to inspect or edit
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

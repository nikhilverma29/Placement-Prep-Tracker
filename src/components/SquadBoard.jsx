import React from 'react';
import { Check, Flame, Trophy } from 'lucide-react';
import { computeDailyScore, PILLAR_META } from '../../shared/prepPillars.js';
import { formatDisplayDate, formatShortDate } from '../lib/date.js';

function getDotStyle(completedCount) {
  if (completedCount >= 7) return 'bg-emerald-500';
  if (completedCount >= 5) return 'bg-emerald-400/85';
  if (completedCount >= 3) return 'bg-indigo-500/85';
  if (completedCount >= 1) return 'bg-amber-400/85';
  return 'track-bar';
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

  const ranked = [...members].sort((a, b) => {
    if (b.weekly.completedPillars !== a.weekly.completedPillars) {
      return b.weekly.completedPillars - a.weekly.completedPillars;
    }
    return b.streak - a.streak;
  });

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

      {/* 30-Day Consistency Dot Strip */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold tracking-tight lg:text-xl">30-Day Rhythm</h3>
            <p className="text-[0.8125rem] text-[var(--text-secondary)] lg:text-sm">
              Click any day dot to inspect or edit that date
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] lg:text-[0.8125rem]">
            <span>Less</span>
            <span className="track-bar h-3 w-3 rounded-full" />
            <span className="h-3 w-3 rounded-full bg-amber-400/85" />
            <span className="h-3 w-3 rounded-full bg-indigo-500/85" />
            <span className="h-3 w-3 rounded-full bg-emerald-400/85" />
            <span className="h-3 w-3 rounded-full bg-emerald-500" />
            <span>7/7</span>
          </div>
        </div>

        <div className="soft-panel hairline-divide rounded-3xl px-6 py-2">
          {members.map((m) => {
            const cells = data.recentHeatmap?.[m.id] || [];
            return (
              <div
                key={m.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center justify-between gap-4 sm:w-48 sm:shrink-0">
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

                <div className="flex flex-1 flex-wrap items-center gap-1.5 sm:justify-end">
                  {cells.map((cell) => (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => onSelectDateAndMember(cell.date, m.id)}
                      title={`${formatShortDate(cell.date)}: ${cell.completedCount}/7 targets · DSA ${cell.dsaCount} · Jobs ${cell.jobsCount}`}
                      className={`h-4 w-4 rounded-full transition hover:scale-125 lg:h-[1.125rem] lg:w-[1.125rem] ${getDotStyle(
                        cell.completedCount
                      )}`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

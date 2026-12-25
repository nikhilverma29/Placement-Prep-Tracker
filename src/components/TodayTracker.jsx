import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  Lock,
  Minus,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  computeDailyScore,
  CORE_SUBJECT_OPTIONS,
  DSA_DIFFICULTIES,
  DSA_PLATFORMS,
  emptyDailyLog,
  JOB_STATUSES,
  SYSTEM_DESIGN_TRACKS,
} from '../../shared/prepPillars.js';
import { formatDisplayDate, shiftDateKey } from '../lib/date.js';

function HabitCheck({ done, accent, disabled = false, onClick }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={done}
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-150 ${
        done
          ? 'scale-105 border-transparent text-white'
          : 'border-[var(--hairline-strong)] bg-[var(--bg-control)] hover:border-[var(--text-secondary)]'
      }`}
      style={done ? { backgroundColor: accent } : undefined}
    >
      {done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
    </button>
  );
}

function DoneBadge({ done }) {
  if (!done) return null;
  return (
    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
      Done
    </span>
  );
}

function getFriendSnippet(log) {
  if (!log) return '';
  const bits = [];
  if (log.projects_done) bits.push('Projects');
  if (log.aptitude_done) bits.push('Aptitude');
  if (log.communication_done) bits.push('Comm');
  if (log.core_done) bits.push(log.core_subjects || 'Core CS');
  if (log.system_design_done) bits.push(log.system_design_track || 'Sys Design');
  return bits.join(' · ');
}

export default function TodayTracker({
  data,
  activeMemberId,
  onSelectMember,
  selectedDate,
  todayKey,
  minEditableDate,
  onChangeDate,
  isUnlocked,
  onRequestUnlock,
  onSaveLogPatch,
  onAddDsaEntry,
  onDeleteDsaEntry,
  onAddJobEntry,
  onDeleteJobEntry,
  onOpenSquad,
  savingState,
}) {
  const members = data.members || [];
  const settings = data.settings;
  const activeMember = members.find((m) => m.id === activeMemberId) || members[0];
  const serverLog =
    (activeMember && data.logsByMember?.[activeMember.id]) ||
    emptyDailyLog(activeMember?.id || '', selectedDate);

  const [draft, setDraft] = useState(serverLog);
  const debounceTimersRef = useRef({});

  useEffect(() => {
    setDraft(serverLog);
  }, [
    activeMember?.id,
    selectedDate,
    serverLog.updated_at,
    serverLog.dsa_count,
    serverLog.jobs_count,
  ]);

  useEffect(() => {
    return () => {
      Object.values(debounceTimersRef.current).forEach(clearTimeout);
    };
  }, []);

  const [showDsaForm, setShowDsaForm] = useState(false);
  const [dsaForm, setDsaForm] = useState({
    title: '',
    platform: 'LeetCode',
    difficulty: 'Medium',
    topic: '',
    url: '',
  });

  const [showJobForm, setShowJobForm] = useState(false);
  const [jobForm, setJobForm] = useState({
    company: '',
    role: '',
    status: 'Applied',
    url: '',
  });

  const backfillExemptId = data.backfillExemptMemberId || 'm1';
  const canBackfill = activeMember?.id === backfillExemptId;
  const effectiveMinDate = minEditableDate || todayKey;
  const isInGraceWindow =
    !isToday && !canBackfill && selectedDate >= effectiveMinDate && selectedDate < todayKey;
  const isPastDateLocked = selectedDate < effectiveMinDate && !canBackfill;
  const isDateLocked = isPastDateLocked || selectedDate > todayKey;

  useEffect(() => {
    Object.values(debounceTimersRef.current).forEach(clearTimeout);
    debounceTimersRef.current = {};
    if (isDateLocked) {
      setShowDsaForm(false);
      setShowJobForm(false);
    }
  }, [activeMember?.id, selectedDate, isDateLocked]);

  const score = useMemo(() => computeDailyScore(draft, settings), [draft, settings]);

  const memberDsaEntries = useMemo(
    () => (data.dsaEntries || []).filter((e) => e.member_id === activeMember?.id),
    [data.dsaEntries, activeMember?.id]
  );

  const memberJobEntries = useMemo(
    () => (data.jobEntries || []).filter((e) => e.member_id === activeMember?.id),
    [data.jobEntries, activeMember?.id]
  );

  const selectedCoreSubjects = useMemo(() => {
    if (!draft.core_subjects) return [];
    return draft.core_subjects
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [draft.core_subjects]);

  function applyImmediatePatch(patch) {
    if (!activeMember || isDateLocked) return;
    if (!isUnlocked) {
      onRequestUnlock(activeMember);
      return;
    }
    setDraft((prev) => ({ ...prev, ...patch }));
    onSaveLogPatch(activeMember.id, selectedDate, patch);
  }

  function applyDebouncedField(field, value) {
    if (!activeMember || isDateLocked) return;
    if (!isUnlocked) {
      onRequestUnlock(activeMember);
      return;
    }
    const targetMemberId = activeMember.id;
    const targetDate = selectedDate;
    setDraft((prev) => ({ ...prev, [field]: value }));

    const timerKey = `${targetMemberId}:${targetDate}:${field}`;
    if (debounceTimersRef.current[timerKey]) {
      clearTimeout(debounceTimersRef.current[timerKey]);
    }
    debounceTimersRef.current[timerKey] = setTimeout(() => {
      onSaveLogPatch(targetMemberId, targetDate, { [field]: value });
      delete debounceTimersRef.current[timerKey];
    }, 550);
  }

  function toggleCoreSubject(subj) {
    if (isDateLocked) return;
    const exists = selectedCoreSubjects.includes(subj);
    const nextList = exists
      ? selectedCoreSubjects.filter((s) => s !== subj)
      : [...selectedCoreSubjects, subj];
    applyImmediatePatch({
      core_subjects: nextList.join(', '),
      ...(nextList.length > 0 && !draft.core_done ? { core_done: 1 } : {}),
    });
  }

  async function submitDsaProblem(e) {
    e.preventDefault();
    if (isDateLocked || !dsaForm.title.trim() || !activeMember) return;
    const ok = await onAddDsaEntry({
      memberId: activeMember.id,
      date: selectedDate,
      ...dsaForm,
    });
    if (ok) {
      setDsaForm({ title: '', platform: 'LeetCode', difficulty: 'Medium', topic: '', url: '' });
      setShowDsaForm(false);
    }
  }

  async function submitJobApplication(e) {
    e.preventDefault();
    if (isDateLocked || !jobForm.company.trim() || !activeMember) return;
    const ok = await onAddJobEntry({
      memberId: activeMember.id,
      date: selectedDate,
      ...jobForm,
    });
    if (ok) {
      setJobForm({ company: '', role: '', status: 'Applied', url: '' });
      setShowJobForm(false);
    }
  }

  const isToday = selectedDate === todayKey;
  const dsaCount = draft.dsa_count || 0;
  const jobsCount = draft.jobs_count || 0;
  const dsaRemaining = Math.max(0, settings.dsaTarget - dsaCount);
  const jobsRemaining = Math.max(0, settings.jobsTarget - jobsCount);
  const jobsPct = Math.min(100, Math.round((jobsCount / settings.jobsTarget) * 100));

  return (
    <div className="space-y-5">
      {/* Mobile/Tablet Quick Switcher */}
      <div className="flex flex-wrap items-center gap-2 lg:hidden">
        {members.map((m) => {
          const mLog = data.logsByMember?.[m.id];
          const mScore = computeDailyScore(mLog, settings);
          const selected = m.id === activeMember?.id;

          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMember(m.id)}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[0.8125rem] font-semibold transition ${
                selected
                  ? 'bg-[var(--text-primary)] text-[var(--bg-app)]'
                  : 'control-chip'
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: m.avatarColor }}
              />
              <span>{m.name}</span>
              <span
                className={`font-mono-num text-xs ${
                  selected ? 'opacity-85' : 'text-[var(--text-muted)]'
                }`}
              >
                {mScore.completedCount}/7
              </span>
              {m.hasPin && <Lock className="h-3.5 w-3.5 opacity-70" />}
            </button>
          );
        })}
      </div>

      {/* Main 12-Column Responsive Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN (8 cols): Active Friend's Daily Prep */}
        <div className="space-y-5 lg:col-span-8">
          {activeMember && (
            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                      {activeMember.name}&apos;s Prep
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Flame className="h-3.5 w-3.5" /> {activeMember.streak}d streak
                    </span>
                    {savingState === 'saving' && (
                      <span className="text-[0.8125rem] font-medium text-[var(--text-muted)]">
                        Saving...
                      </span>
                    )}
                    {savingState === 'saved' && (
                      <span className="text-[0.8125rem] font-semibold text-emerald-700 dark:text-emerald-300">
                        Saved
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                    {formatDisplayDate(selectedDate)}
                    {!isToday &&
                      (isPastDateLocked
                        ? ' · Locked after 5:00 AM IST'
                        : isInGraceWindow
                          ? ' · Grace window (locks at 5:00 AM IST)'
                          : ' · Backfilling past date')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isUnlocked && (
                    <button
                      type="button"
                      onClick={() => onRequestUnlock(activeMember)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-1.5 text-[0.8125rem] font-semibold text-white transition hover:bg-amber-400"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Unlock to edit
                    </button>
                  )}

                  <div className="tinted-panel inline-flex items-center rounded-full p-1">
                    <button
                      type="button"
                      onClick={() => onChangeDate(shiftDateKey(selectedDate, -1))}
                      className="rounded-full p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-control)] hover:text-[var(--text-primary)]"
                      title="Previous day"
                      aria-label="Previous day"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <input
                      type="date"
                      value={selectedDate}
                      max={todayKey}
                      onChange={(e) => e.target.value && onChangeDate(e.target.value)}
                      className="font-mono-num cursor-pointer bg-transparent px-2 text-[0.8125rem] font-semibold text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={selectedDate >= todayKey}
                      onClick={() => onChangeDate(shiftDateKey(selectedDate, 1))}
                      className="rounded-full p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-control)] hover:text-[var(--text-primary)]"
                      title="Next day"
                      aria-label="Next day"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {!isToday && (
                    <button
                      type="button"
                      onClick={() => onChangeDate(todayKey)}
                      className="rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-[0.8125rem] font-semibold text-[var(--bg-app)]"
                    >
                      Today
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[0.8125rem]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Daily targets hit
                  </span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {score.completedCount} / 7{' '}
                    <span className="font-medium text-[var(--text-muted)]">
                      ({score.percentage}%)
                    </span>
                  </span>
                </div>
                <div className="track-bar h-2 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${score.percentage}%`,
                      backgroundColor:
                        score.completedCount === 7 ? '#10b981' : activeMember.avatarColor,
                    }}
                  />
                </div>
              </div>

              {isDateLocked && (
                <div className="tinted-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-amber-500/35 px-4 py-2.5 text-[0.8125rem]">
                  <span className="inline-flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300">
                    <Lock className="h-4 w-4 shrink-0" />
                    Past dates lock at 5:00 AM IST. Viewing {formatDisplayDate(selectedDate)} (read-only).
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeDate(todayKey)}
                    className="rounded-full bg-[var(--text-primary)] px-3 py-1 text-xs font-semibold text-[var(--bg-app)]"
                  >
                    Go to Today
                  </button>
                </div>
              )}
              {isInGraceWindow && (
                <div className="tinted-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-emerald-500/30 px-4 py-2.5 text-[0.8125rem]">
                  <span className="inline-flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300">
                    Late-night grace window open — {formatDisplayDate(selectedDate)} locks at 5:00 AM IST.
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeDate(todayKey)}
                    className="rounded-full bg-[var(--text-primary)] px-3 py-1 text-xs font-semibold text-[var(--bg-app)]"
                  >
                    Go to Today
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Primary Numeric Targets: DSA & Job Apply */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* DSA */}
            <div
              className={`rounded-3xl border p-5 transition ${
                score.pillarsDone.dsa
                  ? 'done-row border-emerald-500/30'
                  : 'tinted-panel'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold tracking-tight">DSA</h3>
                    {score.pillarsDone.dsa ? (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Target hit
                      </span>
                    ) : (
                      <span className="rounded-full bg-[var(--bg-control)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                        {dsaRemaining} left
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[0.8125rem] text-[var(--text-secondary)]">
                    Daily goal: {settings.dsaTarget} questions
                  </p>
                </div>

                <div className="text-right leading-none">
                  <span
                    className={`font-mono-num text-3xl font-extrabold tracking-tight ${
                      score.pillarsDone.dsa
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {dsaCount}
                  </span>
                  <span className="font-mono-num text-base font-semibold text-[var(--text-muted)]">
                    /{settings.dsaTarget}
                  </span>
                </div>
              </div>

              <div className="mt-3.5 flex gap-1.5">
                {Array.from({ length: settings.dsaTarget }, (_, idx) => {
                  const filled = dsaCount >= idx + 1;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isDateLocked}
                      onClick={() =>
                        applyImmediatePatch({
                          dsa_count: filled && dsaCount === idx + 1 ? idx : idx + 1,
                        })
                      }
                      className={`h-2.5 flex-1 rounded-full transition-all duration-200 ${
                        filled
                          ? score.pillarsDone.dsa
                            ? 'bg-emerald-500'
                            : 'bg-indigo-500'
                          : 'track-bar hover:opacity-80'
                      }`}
                      title={`Set DSA count to ${idx + 1}`}
                    />
                  );
                })}
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isDateLocked}
                  onClick={() => applyImmediatePatch({ dsa_count: Math.max(0, dsaCount - 1) })}
                  className="control-chip flex h-9 w-9 items-center justify-center rounded-full"
                  aria-label="Decrease DSA count"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={isDateLocked}
                  onClick={() => applyImmediatePatch({ dsa_count: dsaCount + 1 })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
                >
                  <Plus className="h-4 w-4" /> 1 solved
                </button>
                {!score.pillarsDone.dsa && (
                  <button
                    type="button"
                    disabled={isDateLocked}
                    onClick={() => applyImmediatePatch({ dsa_count: settings.dsaTarget })}
                    className="control-chip h-9 rounded-full px-3.5 text-[0.8125rem] font-semibold"
                  >
                    Hit {settings.dsaTarget}/{settings.dsaTarget}
                  </button>
                )}
                {!isDateLocked && (
                  <button
                    type="button"
                    onClick={() => setShowDsaForm((v) => !v)}
                    className="ml-auto text-[0.8125rem] font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                  >
                    {showDsaForm ? 'Cancel' : '+ Log problem'}
                  </button>
                )}
              </div>

              {showDsaForm && (
                <form
                  onSubmit={submitDsaProblem}
                  className="mt-3.5 space-y-2 border-t border-[var(--hairline)] pt-3"
                >
                  <input
                    type="text"
                    required
                    value={dsaForm.title}
                    onChange={(e) => setDsaForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Problem name (e.g. LRU Cache)"
                    className="clean-input w-full rounded-xl px-3 py-2 text-[0.8125rem]"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={dsaForm.platform}
                      onChange={(e) => setDsaForm((f) => ({ ...f, platform: e.target.value }))}
                      className="clean-input rounded-xl px-2.5 py-2 text-[0.8125rem]"
                    >
                      {DSA_PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <select
                      value={dsaForm.difficulty}
                      onChange={(e) => setDsaForm((f) => ({ ...f, difficulty: e.target.value }))}
                      className="clean-input rounded-xl px-2.5 py-2 text-[0.8125rem]"
                    >
                      {DSA_DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={dsaForm.topic}
                      onChange={(e) => setDsaForm((f) => ({ ...f, topic: e.target.value }))}
                      placeholder="Topic"
                      className="clean-input rounded-xl px-2.5 py-2 text-[0.8125rem]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={dsaForm.url}
                      onChange={(e) => setDsaForm((f) => ({ ...f, url: e.target.value }))}
                      placeholder="Problem link (optional)"
                      className="clean-input flex-1 rounded-xl px-3 py-2 text-[0.8125rem]"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-[0.8125rem] font-semibold text-white hover:bg-indigo-500"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              {memberDsaEntries.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {memberDsaEntries.map((item) => (
                    <span
                      key={item.id}
                      className="control-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs"
                    >
                      <span className="font-semibold text-[var(--text-primary)]">{item.title}</span>
                      <span className="text-[var(--text-muted)]">{item.difficulty}</span>
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-500 hover:opacity-80"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {!isDateLocked && (
                        <button
                          type="button"
                          onClick={() => onDeleteDsaEntry(item.id, activeMember.id)}
                          className="text-[var(--text-muted)] hover:text-rose-500"
                          aria-label="Remove problem"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Job Apply */}
            <div
              className={`rounded-3xl border p-5 transition ${
                score.pillarsDone.jobs
                  ? 'done-row border-emerald-500/30'
                  : 'tinted-panel'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold tracking-tight">Job Apply</h3>
                    {score.pillarsDone.jobs ? (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Min hit
                      </span>
                    ) : (
                      <span className="rounded-full bg-[var(--bg-control)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                        {jobsRemaining} left
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[0.8125rem] text-[var(--text-secondary)]">
                    Daily minimum: {settings.jobsTarget} applications
                  </p>
                </div>

                <div className="text-right leading-none">
                  <span
                    className={`font-mono-num text-3xl font-extrabold tracking-tight ${
                      score.pillarsDone.jobs
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {jobsCount}
                  </span>
                  <span className="font-mono-num text-base font-semibold text-[var(--text-muted)]">
                    /{settings.jobsTarget}
                  </span>
                </div>
              </div>

              <div className="track-bar mt-3.5 h-2.5 w-full overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${jobsPct}%` }}
                />
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isDateLocked}
                  onClick={() => applyImmediatePatch({ jobs_count: Math.max(0, jobsCount - 1) })}
                  className="control-chip flex h-9 w-9 items-center justify-center rounded-full"
                  aria-label="Decrease job applications count"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={isDateLocked}
                  onClick={() => applyImmediatePatch({ jobs_count: jobsCount + 1 })}
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--text-primary)] px-4 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
                >
                  +1
                </button>
                <button
                  type="button"
                  disabled={isDateLocked}
                  onClick={() => applyImmediatePatch({ jobs_count: jobsCount + 5 })}
                  className="control-chip h-9 rounded-full px-3.5 text-[0.8125rem] font-semibold"
                >
                  +5
                </button>
                {!score.pillarsDone.jobs && (
                  <button
                    type="button"
                    disabled={isDateLocked}
                    onClick={() => applyImmediatePatch({ jobs_count: settings.jobsTarget })}
                    className="control-chip h-9 rounded-full px-3.5 text-[0.8125rem] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    Hit {settings.jobsTarget}
                  </button>
                )}
                {!isDateLocked && (
                  <button
                    type="button"
                    onClick={() => setShowJobForm((v) => !v)}
                    className="ml-auto text-[0.8125rem] font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                  >
                    {showJobForm ? 'Cancel' : '+ Log company'}
                  </button>
                )}
              </div>

              {showJobForm && (
                <form
                  onSubmit={submitJobApplication}
                  className="mt-3.5 space-y-2 border-t border-[var(--hairline)] pt-3"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={jobForm.company}
                      onChange={(e) => setJobForm((f) => ({ ...f, company: e.target.value }))}
                      placeholder="Company name"
                      className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
                    />
                    <input
                      type="text"
                      value={jobForm.role}
                      onChange={(e) => setJobForm((f) => ({ ...f, role: e.target.value }))}
                      placeholder="Role (e.g. SDE-1)"
                      className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={jobForm.status}
                      onChange={(e) => setJobForm((f) => ({ ...f, status: e.target.value }))}
                      className="clean-input rounded-xl px-2.5 py-2 text-[0.8125rem]"
                    >
                      {JOB_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <input
                      type="url"
                      value={jobForm.url}
                      onChange={(e) => setJobForm((f) => ({ ...f, url: e.target.value }))}
                      placeholder="Job link (optional)"
                      className="clean-input flex-1 rounded-xl px-3 py-2 text-[0.8125rem]"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-[0.8125rem] font-semibold text-white hover:bg-emerald-500"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              {memberJobEntries.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {memberJobEntries.map((item) => (
                    <span
                      key={item.id}
                      className="control-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs"
                    >
                      <span className="font-semibold text-[var(--text-primary)]">{item.company}</span>
                      {item.role && <span className="text-[var(--text-muted)]">· {item.role}</span>}
                      {!isDateLocked && (
                        <button
                          type="button"
                          onClick={() => onDeleteJobEntry(item.id, activeMember.id)}
                          className="text-[var(--text-muted)] hover:text-rose-500"
                          aria-label="Remove application"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Remaining 5 Daily Pillars Checklist */}
          <div className="soft-panel overflow-hidden rounded-3xl">
            <div className="hairline-divide">
              {/* 3. Projects */}
              <div
                className={`flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6 ${
                  draft.projects_done ? 'done-row' : ''
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <HabitCheck
                    done={Boolean(draft.projects_done)}
                    accent="#d97706"
                    disabled={isDateLocked}
                    onClick={() =>
                      applyImmediatePatch({ projects_done: draft.projects_done ? 0 : 1 })
                    }
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[0.9375rem] font-bold tracking-tight sm:text-base">Projects</h3>
                      <DoneBadge done={Boolean(draft.projects_done)} />
                    </div>
                    <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                      Build features, fix bugs, or polish portfolio repos
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-9 sm:shrink-0 sm:justify-end sm:pl-0">
                  {[30, 60, 120, 180].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      disabled={isDateLocked}
                      onClick={() =>
                        applyImmediatePatch({ projects_minutes: mins, projects_done: 1 })
                      }
                      className={`font-mono-num rounded-full px-3 py-1 text-xs font-semibold transition ${
                        draft.projects_minutes === mins
                          ? 'bg-amber-600 text-white'
                          : 'control-chip'
                      }`}
                    >
                      {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    disabled={isDateLocked}
                    value={draft.projects_minutes || 0}
                    onChange={(e) =>
                      applyImmediatePatch({
                        projects_minutes: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="clean-input font-mono-num w-16 rounded-full px-2.5 py-1 text-center text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    title="Minutes spent"
                  />
                  <span className="w-6 text-xs font-medium text-[var(--text-muted)]">min</span>
                </div>
              </div>

              {/* 4. Logical Reasoning & Aptitude */}
              <div
                className={`flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6 ${
                  draft.aptitude_done ? 'done-row' : ''
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <HabitCheck
                    done={Boolean(draft.aptitude_done)}
                    accent="#db2777"
                    disabled={isDateLocked}
                    onClick={() =>
                      applyImmediatePatch({ aptitude_done: draft.aptitude_done ? 0 : 1 })
                    }
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[0.9375rem] font-bold tracking-tight sm:text-base">
                        Logical Reasoning &amp; Aptitude
                      </h3>
                      <DoneBadge done={Boolean(draft.aptitude_done)} />
                    </div>
                    <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                      Quant, puzzles, probability &amp; reasoning sets
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-9 sm:shrink-0 sm:justify-end sm:pl-0">
                  {[10, 20, 30].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={isDateLocked}
                      onClick={() =>
                        applyImmediatePatch({ aptitude_count: cnt, aptitude_done: 1 })
                      }
                      className={`font-mono-num rounded-full px-3 py-1 text-xs font-semibold transition ${
                        draft.aptitude_count === cnt
                          ? 'bg-pink-600 text-white'
                          : 'control-chip'
                      }`}
                    >
                      {cnt} Qs
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={500}
                    disabled={isDateLocked}
                    value={draft.aptitude_count || 0}
                    onChange={(e) =>
                      applyImmediatePatch({
                        aptitude_count: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="clean-input font-mono-num w-16 rounded-full px-2.5 py-1 text-center text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    title="Aptitude questions solved"
                  />
                  <span className="w-6 text-xs font-medium text-[var(--text-muted)]">Qs</span>
                </div>
              </div>

              {/* 5. Communication */}
              <div
                className={`flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6 ${
                  draft.communication_done ? 'done-row' : ''
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <HabitCheck
                    done={Boolean(draft.communication_done)}
                    accent="#0891b2"
                    disabled={isDateLocked}
                    onClick={() =>
                      applyImmediatePatch({
                        communication_done: draft.communication_done ? 0 : 1,
                      })
                    }
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[0.9375rem] font-bold tracking-tight sm:text-base">
                        Communication
                      </h3>
                      <DoneBadge done={Boolean(draft.communication_done)} />
                    </div>
                    <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                      HR answers, mock interviews &amp; speaking clarity
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-9 sm:shrink-0 sm:justify-end sm:pl-0">
                  {[15, 30, 45, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      disabled={isDateLocked}
                      onClick={() =>
                        applyImmediatePatch({
                          communication_minutes: mins,
                          communication_done: 1,
                        })
                      }
                      className={`font-mono-num rounded-full px-3 py-1 text-xs font-semibold transition ${
                        draft.communication_minutes === mins
                          ? 'bg-cyan-600 text-white'
                          : 'control-chip'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    disabled={isDateLocked}
                    value={draft.communication_minutes || 0}
                    onChange={(e) =>
                      applyImmediatePatch({
                        communication_minutes: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="clean-input font-mono-num w-16 rounded-full px-2.5 py-1 text-center text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    title="Minutes practiced"
                  />
                  <span className="w-6 text-xs font-medium text-[var(--text-muted)]">min</span>
                </div>
              </div>

              {/* 6. Core Subjects */}
              <div
                className={`flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6 ${
                  draft.core_done ? 'done-row' : ''
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <HabitCheck
                    done={Boolean(draft.core_done)}
                    accent="#7c3aed"
                    disabled={isDateLocked}
                    onClick={() => applyImmediatePatch({ core_done: draft.core_done ? 0 : 1 })}
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[0.9375rem] font-bold tracking-tight sm:text-base">
                        Core Subjects
                      </h3>
                      <DoneBadge done={Boolean(draft.core_done)} />
                    </div>
                    <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                      OS, DBMS, Computer Networks, OOPs &amp; SQL
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pl-9 sm:shrink-0 sm:justify-end sm:pl-0">
                  {CORE_SUBJECT_OPTIONS.map((subj) => {
                    const active = selectedCoreSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        disabled={isDateLocked}
                        onClick={() => toggleCoreSubject(subj)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          active ? 'bg-violet-600 text-white' : 'control-chip'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 7. System Design */}
              <div
                className={`flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6 ${
                  draft.system_design_done ? 'done-row' : ''
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <HabitCheck
                    done={Boolean(draft.system_design_done)}
                    accent="#ea580c"
                    disabled={isDateLocked}
                    onClick={() =>
                      applyImmediatePatch({
                        system_design_done: draft.system_design_done ? 0 : 1,
                      })
                    }
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[0.9375rem] font-bold tracking-tight sm:text-base">
                        System Design
                      </h3>
                      <DoneBadge done={Boolean(draft.system_design_done)} />
                    </div>
                    <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                      HLD, LLD, design patterns &amp; case studies
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pl-9 sm:shrink-0 sm:justify-end sm:pl-0">
                  {SYSTEM_DESIGN_TRACKS.map((track) => {
                    const active = draft.system_design_track === track;
                    return (
                      <button
                        key={track}
                        type="button"
                        disabled={isDateLocked}
                        onClick={() =>
                          applyImmediatePatch({
                            system_design_track: active ? '' : track,
                            ...(!active ? { system_design_done: 1 } : {}),
                          })
                        }
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          active ? 'bg-orange-600 text-white' : 'control-chip'
                        }`}
                      >
                        {track}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT RAIL (4 cols): Live Squad Pulse + Daily Reflection */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-4">
          <div className="tinted-panel rounded-3xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold tracking-tight">Squad Today</h3>
                <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                  Click a friend to view or update
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSquad}
                className="inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                Full board <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {members.map((m) => {
                const mLog = data.logsByMember?.[m.id];
                const mScore = computeDailyScore(mLog, settings);
                const selected = m.id === activeMember?.id;
                const snippet = getFriendSnippet(mLog);

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMember(m.id)}
                    className={`block w-full rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-[var(--hairline-strong)] bg-[var(--bg-surface)] shadow-xs'
                        : 'border-transparent hover:border-[var(--hairline)] hover:bg-[var(--bg-surface)]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: m.avatarColor }}
                        />
                        <span className="text-[0.9375rem] font-bold text-[var(--text-primary)]">
                          {m.name}
                        </span>
                        {selected && (
                          <span className="rounded-full bg-[var(--bg-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                            Active
                          </span>
                        )}
                        {m.hasPin && <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
                      </div>

                      <div className="flex items-center gap-2.5 text-sm">
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Flame className="h-3.5 w-3.5" />
                          <span className="font-mono-num font-semibold">{m.streak}</span>
                        </span>
                        <span className="font-mono-num font-bold text-[var(--text-primary)]">
                          {mScore.completedCount}/7
                        </span>
                      </div>
                    </div>

                    <div className="track-bar mt-2.5 h-2 w-full overflow-hidden rounded-full">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${mScore.percentage}%`,
                          backgroundColor: mScore.completedCount === 7 ? '#10b981' : m.avatarColor,
                        }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-[var(--text-secondary)]">
                      <span className="font-mono-num font-medium">
                        DSA {mLog?.dsa_count || 0}/{settings.dsaTarget}
                      </span>
                      <span className="font-mono-num font-medium">
                        Jobs {mLog?.jobs_count || 0}/{settings.jobsTarget}
                      </span>
                      {snippet && <span className="truncate text-[var(--text-muted)]">{snippet}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Single Optional Daily Note */}
          <div className="soft-panel rounded-3xl p-5">
            <h3 className="text-base font-bold tracking-tight">Daily Reflection</h3>
            <p className="mt-0.5 text-[0.8125rem] text-[var(--text-secondary)]">
              Optional daily notes or tomorrow&apos;s focus for {activeMember?.name}
            </p>
            <textarea
              rows={4}
              disabled={isDateLocked}
              value={draft.daily_reflection || ''}
              onChange={(e) => applyDebouncedField('daily_reflection', e.target.value)}
              placeholder={
                isDateLocked
                  ? 'Locked after 5:00 AM IST — no reflection logged'
                  : "Write what clicked today, blockers, or tomorrow's priority..."
              }
              className="clean-input mt-3 w-full resize-none rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { Download, Lock, Mail, Unlock } from 'lucide-react';
import { api, getMemberToken, setMemberToken } from '../lib/api.js';

const AVATAR_COLORS = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#ef4444',
];

function MemberSettingsRow({ member, todayKey, onSaved, onRequestUnlock, notify }) {
  const [name, setName] = useState(member.name);
  const [avatarColor, setAvatarColor] = useState(member.avatarColor);
  const [email, setEmail] = useState(member.email || '');
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);

  const isUnlocked = !member.hasPin || Boolean(getMemberToken(member.id));

  async function saveProfile(extra = {}) {
    if (!isUnlocked) {
      onRequestUnlock(member);
      return false;
    }
    setSaving(true);
    try {
      const res = await api.updateMember(member.id, {
        name,
        avatarColor,
        email,
        today: todayKey,
        ...extra,
      });
      if (extra.pinAction === 'set' && res.token) {
        setMemberToken(member.id, res.token);
      } else if (extra.pinAction === 'remove') {
        setMemberToken(member.id, '');
      }
      setNewPin('');
      notify(`Updated ${res.member.name}`);
      onSaved();
      return true;
    } catch (err) {
      if (err.code === 'PIN_REQUIRED') {
        onRequestUnlock(member);
      } else {
        notify(err.message || 'Failed to update profile', 'error');
      }
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3.5 py-5">
      {/* Header Row: Indicator, Name, PIN Status, Color Swatches */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="h-3.5 w-3.5 shrink-0 rounded-full"
            style={{ backgroundColor: avatarColor }}
          />
          <span className="text-[0.9375rem] font-bold text-[var(--text-primary)]">{member.name}</span>
          {member.hasPin && (
            <span
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isUnlocked
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {isUnlocked ? (
                <>
                  <Unlock className="h-3.5 w-3.5" /> Unlocked
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" /> PIN Locked
                </>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {AVATAR_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setAvatarColor(hex)}
              className={`h-5 w-5 rounded-full transition ${
                avatarColor === hex
                  ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]'
                  : 'opacity-75 hover:opacity-100'
              }`}
              style={{ backgroundColor: hex }}
              aria-label={`Select color ${hex}`}
            />
          ))}
        </div>
      </div>

      {/* Name + Email Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
        <div className="flex min-w-0 items-center gap-2 sm:col-span-5">
          <input
            type="text"
            maxLength={30}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            className="clean-input min-w-0 flex-1 rounded-xl px-3.5 py-2 text-[0.8125rem] font-medium"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => saveProfile()}
            className="shrink-0 whitespace-nowrap rounded-full bg-[var(--text-primary)] px-4 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
          >
            Save
          </button>
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:col-span-7">
          <div className="relative min-w-0 flex-1">
            <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email for daily reminders (e.g. name@gmail.com)"
              className="clean-input w-full rounded-xl py-2 pr-3.5 pl-9 text-[0.8125rem]"
            />
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => saveProfile()}
            className="control-chip shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[0.8125rem] font-semibold"
          >
            Save email
          </button>
        </div>
      </div>

      {/* Compact Inline PIN Row */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={newPin}
          onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder={member.hasPin ? 'Change 4-digit PIN' : 'Optional 4-digit PIN'}
          className="clean-input font-mono-num min-w-0 flex-1 rounded-xl px-3.5 py-2 text-[0.8125rem] sm:max-w-52"
        />
        <button
          type="button"
          disabled={saving || newPin.length !== 4}
          onClick={() => saveProfile({ pinAction: 'set', newPin })}
          className="control-chip shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[0.8125rem] font-semibold"
        >
          {member.hasPin ? 'Update PIN' : 'Set PIN'}
        </button>
        {member.hasPin && (
          <button
            type="button"
            disabled={saving}
            onClick={() => saveProfile({ pinAction: 'remove' })}
            className="shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

export default function SettingsView({
  data,
  todayKey,
  onSaved,
  onRequestUnlock,
  notify,
}) {
  const [teamName, setTeamName] = useState(data.settings.teamName);
  const [dsaTarget, setDsaTarget] = useState(data.settings.dsaTarget);
  const [jobsTarget, setJobsTarget] = useState(data.settings.jobsTarget);
  const [savingTeam, setSavingTeam] = useState(false);

  async function handleSaveTargets(e) {
    e.preventDefault();
    setSavingTeam(true);
    try {
      await api.updateSettings({
        teamName,
        dsaTarget: Number(dsaTarget),
        jobsTarget: Number(jobsTarget),
      });
      notify('Squad settings saved');
      onSaved();
    } catch (err) {
      notify(err.message || 'Failed to save settings', 'error');
    } finally {
      setSavingTeam(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">Settings</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Customize daily targets, friend profiles, email reminders, optional PIN locks, and data backups
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Squad Targets */}
        <section className="space-y-3 lg:col-span-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Daily Targets
          </h3>
          <form
            onSubmit={handleSaveTargets}
            className="soft-panel hairline-divide rounded-3xl px-6 py-2"
          >
            <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
                  Squad Name
                </div>
                <div className="text-[0.8125rem] text-[var(--text-secondary)]">
                  Shown in the top bar
                </div>
              </div>
              <input
                type="text"
                maxLength={40}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                className="clean-input w-full rounded-xl px-3.5 py-2 text-[0.8125rem] font-medium sm:w-44"
              />
            </div>

            <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
                  Daily DSA Goal
                </div>
                <div className="text-[0.8125rem] text-[var(--text-secondary)]">Questions per day</div>
              </div>
              <input
                type="number"
                min={1}
                max={50}
                value={dsaTarget}
                onChange={(e) => setDsaTarget(e.target.value)}
                className="clean-input font-mono-num w-24 rounded-xl px-3 py-2 text-center text-[0.8125rem] font-semibold"
              />
            </div>

            <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
                  Daily Job Apply Minimum
                </div>
                <div className="text-[0.8125rem] text-[var(--text-secondary)]">
                  Applications per day
                </div>
              </div>
              <input
                type="number"
                min={1}
                max={200}
                value={jobsTarget}
                onChange={(e) => setJobsTarget(e.target.value)}
                className="clean-input font-mono-num w-24 rounded-xl px-3 py-2 text-center text-[0.8125rem] font-semibold"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-4">
              <a
                href="/api/export"
                download="prepsquad-backup.json"
                className="inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                <Download className="h-4 w-4" /> Download JSON Backup
              </a>
              <button
                type="submit"
                disabled={savingTeam}
                className="shrink-0 whitespace-nowrap rounded-full bg-[var(--text-primary)] px-5 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
              >
                Save Targets
              </button>
            </div>
          </form>
        </section>

        {/* Friends Profiles */}
        <section className="space-y-3 lg:col-span-7">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Profiles, Reminders &amp; PINs
          </h3>
          <div className="soft-panel hairline-divide rounded-3xl px-6 py-1">
            {(data.members || []).map((member) => (
              <MemberSettingsRow
                key={`${member.id}:${member.name}:${member.avatarColor}:${member.hasPin}:${member.email || ''}`}
                member={member}
                todayKey={todayKey}
                onSaved={onSaved}
                onRequestUnlock={onRequestUnlock}
                notify={notify}
              />
            ))}
          </div>
          <p className="px-2 text-[0.8125rem] text-[var(--text-muted)]">
            Automated reminders always active · 12:30 PM, 5:00 PM, 9:00 PM, 11:30 PM IST · Pauses automatically on 7/7
          </p>
        </section>
      </div>
    </div>
  );
}

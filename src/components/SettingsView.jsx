import React, { useState } from 'react';
import { Download, Lock, Mail, Send, Unlock } from 'lucide-react';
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
  const [remindersEnabled, setRemindersEnabled] = useState(
    member.remindersEnabled !== undefined ? member.remindersEnabled : true
  );
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  const isUnlocked = !member.hasPin || Boolean(getMemberToken(member.id));

  async function saveProfile(extra = {}) {
    if (!isUnlocked) {
      onRequestUnlock(member);
      return false;
    }
    setSaving(true);
    try {
      const nextRemindersEnabled =
        extra.remindersEnabled !== undefined ? extra.remindersEnabled : remindersEnabled;
      const res = await api.updateMember(member.id, {
        name,
        avatarColor,
        email,
        remindersEnabled: nextRemindersEnabled,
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

  async function handleToggleReminders() {
    if (!isUnlocked) {
      onRequestUnlock(member);
      return;
    }
    const nextVal = !remindersEnabled;
    setRemindersEnabled(nextVal);
    const ok = await saveProfile({ remindersEnabled: nextVal });
    if (!ok) {
      setRemindersEnabled(!nextVal);
    }
  }

  async function handleSendTest() {
    if (!isUnlocked) {
      onRequestUnlock(member);
      return;
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      notify('Enter an email address first', 'error');
      return;
    }

    setTestingEmail(true);
    try {
      if (trimmedEmail !== (member.email || '')) {
        const saved = await saveProfile({ email: trimmedEmail });
        if (!saved) return;
      }
      const res = await api.sendTestReminder(member.id);
      notify(`Test email sent to ${res.to}`);
    } catch (err) {
      if (err.code === 'PIN_REQUIRED') {
        onRequestUnlock(member);
      } else {
        notify(err.message || 'Failed to send test email', 'error');
      }
    } finally {
      setTestingEmail(false);
    }
  }

  return (
    <div className="space-y-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="h-3.5 w-3.5 rounded-full"
            style={{ backgroundColor: avatarColor }}
          />
          <span className="text-[0.9375rem] font-bold text-[var(--text-primary)]">{member.name}</span>
          {member.hasPin && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
        <div className="flex gap-2 sm:col-span-6">
          <input
            type="text"
            maxLength={30}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            className="clean-input flex-1 rounded-xl px-3.5 py-2 text-[0.8125rem] font-medium"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => saveProfile()}
            className="rounded-full bg-[var(--text-primary)] px-4 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
          >
            Save
          </button>
        </div>

        <div className="flex items-center gap-2 sm:col-span-6">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder={member.hasPin ? 'Change 4-digit PIN' : 'Optional 4-digit PIN'}
            className="clean-input font-mono-num flex-1 rounded-xl px-3.5 py-2 text-[0.8125rem]"
          />
          <button
            type="button"
            disabled={saving || newPin.length !== 4}
            onClick={() => saveProfile({ pinAction: 'set', newPin })}
            className="control-chip rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold"
          >
            {member.hasPin ? 'Update PIN' : 'Set PIN'}
          </button>
          {member.hasPin && (
            <button
              type="button"
              disabled={saving}
              onClick={() => saveProfile({ pinAction: 'remove' })}
              className="rounded-full px-3 py-2 text-[0.8125rem] font-semibold text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      {/* Email & Automated Daily Reminders */}
      <div className="tinted-panel space-y-3 rounded-2xl p-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveProfile()}
              className="control-chip rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold"
            >
              Save email
            </button>
            <button
              type="button"
              disabled={testingEmail || saving || !email.trim()}
              onClick={handleSendTest}
              className="control-chip inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold text-[var(--text-primary)]"
            >
              <Send className="h-3.5 w-3.5" />
              {testingEmail ? 'Sending...' : 'Send test email'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
              Enable daily reminders
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              12:30 PM, 5:00 PM, 9:00 PM, 11:30 PM IST · Pauses automatically on 7/7
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={remindersEnabled}
            aria-label={`Enable daily reminders for ${member.name}`}
            disabled={saving}
            onClick={handleToggleReminders}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              remindersEnabled ? 'bg-emerald-500' : 'track-bar'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                remindersEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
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
                className="rounded-full bg-[var(--text-primary)] px-5 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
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
                key={`${member.id}:${member.name}:${member.avatarColor}:${member.hasPin}:${member.email || ''}:${member.remindersEnabled}`}
                member={member}
                todayKey={todayKey}
                onSaved={onSaved}
                onRequestUnlock={onRequestUnlock}
                notify={notify}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

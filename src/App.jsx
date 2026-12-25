import React, { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { api, getMemberToken, setMemberToken } from './lib/api.js';
import { getLockWindow, getTodayKey } from './lib/date.js';
import PinModal from './components/PinModal.jsx';
import TodayTracker from './components/TodayTracker.jsx';
import SquadBoard from './components/SquadBoard.jsx';
import LogsWorkspace from './components/LogsWorkspace.jsx';
import SettingsView from './components/SettingsView.jsx';

const ACTIVE_MEMBER_STORAGE = 'prepsquad_active_member_v1';
const THEME_STORAGE = 'prepsquad_theme_v1';

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'squad', label: 'Squad' },
  { id: 'logs', label: 'Projects & Jobs' },
  { id: 'settings', label: 'Settings' },
];

export default function App() {
  const [todayKey, setTodayKey] = useState(() => getTodayKey());
  const [minEditableDate, setMinEditableDate] = useState(() => getLockWindow().minEditableDate);
  const [selectedDate, setSelectedDate] = useState(() => getTodayKey());
  const [tab, setTab] = useState('today');
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem(THEME_STORAGE);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeMemberId, setActiveMemberId] = useState(
    () => localStorage.getItem(ACTIVE_MEMBER_STORAGE) || 'm1'
  );
  const [savingState, setSavingState] = useState('idle');
  const [pinTargetMember, setPinTargetMember] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE, theme);
  }, [theme]);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const syncLockWindow = () => {
      const next = getLockWindow();
      setTodayKey((prev) => (next.todayKey > prev ? next.todayKey : prev));
      setMinEditableDate((prev) => (next.minEditableDate > prev ? next.minEditableDate : prev));
    };
    const timer = setInterval(syncLockWindow, 10_000);
    window.addEventListener('focus', syncLockWindow);
    document.addEventListener('visibilitychange', syncLockWindow);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', syncLockWindow);
      document.removeEventListener('visibilitychange', syncLockWindow);
    };
  }, []);

  const fetchBootstrap = useCallback(
    async (dateToLoad = selectedDate) => {
      try {
        const res = await api.bootstrap(dateToLoad, todayKey);
        setData(res);
        setLoadError('');
        if (res.serverToday && res.serverToday !== todayKey) {
          setTodayKey(res.serverToday);
          if (dateToLoad === todayKey) {
            setSelectedDate(res.serverToday);
          }
        }
        if (res.minEditableDate && res.minEditableDate !== minEditableDate) {
          setMinEditableDate(res.minEditableDate);
        }
        if (res.members?.length && !res.members.some((m) => m.id === activeMemberId)) {
          setActiveMemberId(res.members[0].id);
        }
      } catch (err) {
        setLoadError(err.message || 'Could not reach server');
      } finally {
        setLoading(false);
      }
    },
    [selectedDate, todayKey, minEditableDate, activeMemberId]
  );

  useEffect(() => {
    fetchBootstrap(selectedDate);
  }, [selectedDate, fetchBootstrap]);

  function handleSelectMember(memberId) {
    setActiveMemberId(memberId);
    localStorage.setItem(ACTIVE_MEMBER_STORAGE, memberId);
  }

  function handleAuthError(err, memberId) {
    if (err?.code === 'PIN_REQUIRED') {
      const m = data?.members?.find((x) => x.id === memberId);
      if (m) setPinTargetMember(m);
      return true;
    }
    if ((err?.code === 'PAST_DATE_LOCKED' || err?.code === 'FUTURE_DATE_LOCKED') && err?.data) {
      if (err.data.today) setTodayKey(err.data.today);
      if (err.data.minEditableDate) setMinEditableDate(err.data.minEditableDate);
    }
    return false;
  }

  async function handleVerifyPin(memberId, pin) {
    const res = await api.verifyPin(memberId, pin);
    if (res.token) {
      setMemberToken(memberId, res.token);
    }
    notify('Profile unlocked');
  }

  async function handleSaveLogPatch(memberId, date, patch) {
    setSavingState('saving');
    try {
      const res = await api.saveDailyLog(memberId, date, todayKey, patch);
      setData((prev) => {
        if (!prev) return prev;
        const nextMembers = prev.members.map((m) =>
          m.id === memberId ? { ...m, ...res.stats } : m
        );
        const nextLogs =
          prev.date === date
            ? { ...prev.logsByMember, [memberId]: res.log }
            : prev.logsByMember;
        return {
          ...prev,
          members: nextMembers,
          logsByMember: nextLogs,
        };
      });
      setSavingState('saved');
      fetchBootstrap(selectedDate);
    } catch (err) {
      setSavingState('idle');
      if (!handleAuthError(err, memberId)) {
        notify(err.message || 'Save failed', 'error');
      }
      fetchBootstrap(selectedDate);
    }
  }

  async function handleAddDsaEntry(payload) {
    try {
      await api.addDsaEntry(payload);
      notify('DSA problem logged');
      await fetchBootstrap(selectedDate);
      return true;
    } catch (err) {
      if (!handleAuthError(err, payload.memberId)) {
        notify(err.message || 'Failed to add DSA problem', 'error');
      }
      return false;
    }
  }

  async function handleDeleteDsaEntry(id, memberId) {
    try {
      await api.deleteDsaEntry(id, memberId);
      notify('Problem removed');
      await fetchBootstrap(selectedDate);
    } catch (err) {
      if (!handleAuthError(err, memberId)) {
        notify(err.message || 'Failed to remove problem', 'error');
      }
    }
  }

  async function handleAddJobEntry(payload) {
    try {
      await api.addJobEntry(payload);
      notify('Application logged');
      await fetchBootstrap(selectedDate);
      return true;
    } catch (err) {
      if (!handleAuthError(err, payload.memberId)) {
        notify(err.message || 'Failed to add application', 'error');
      }
      return false;
    }
  }

  async function handleDeleteJobEntry(id, memberId) {
    try {
      await api.deleteJobEntry(id, memberId);
      notify('Application removed');
      await fetchBootstrap(selectedDate);
    } catch (err) {
      if (!handleAuthError(err, memberId)) {
        notify(err.message || 'Failed to remove application', 'error');
      }
    }
  }

  const activeMember = data?.members?.find((m) => m.id === activeMemberId) || data?.members?.[0];
  const isUnlocked = !activeMember?.hasPin || Boolean(getMemberToken(activeMember.id));

  return (
    <div className="min-h-screen pb-10">
      {/* Minimal Glass Navigation */}
      <header className="glass-nav sticky top-0 z-30">
        <div className="mx-auto flex w-full max-w-[92.5rem] items-center justify-between gap-4 px-5 py-3.5 sm:px-8 lg:px-10">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setTab('today')}
              className="flex items-center gap-2.5 text-left"
            >
              <img
                src="/logo.webp"
                alt="PrepSquad logo"
                className="h-7 w-7 rounded-lg bg-white p-0.5 object-contain shadow-xs ring-1 ring-black/10"
              />
              <span className="text-sm font-bold tracking-tight sm:text-base">
                {data?.settings?.teamName || 'PrepSquad'}
              </span>
            </button>

            <nav className="hidden items-center gap-1.5 sm:flex">
              {TABS.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`rounded-full px-4 py-1.5 text-[0.8125rem] font-semibold transition ${
                      active
                        ? 'bg-[var(--text-primary)] text-[var(--bg-app)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-soft)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {data?.members && tab !== 'today' && (
              <div className="tinted-panel hidden items-center rounded-full p-0.5 md:flex">
                {data.members.map((m) => {
                  const selected = m.id === activeMember?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectMember(m.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.8125rem] font-semibold transition ${
                        selected
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: m.avatarColor }}
                      />
                      {m.name}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-soft)] hover:text-[var(--text-primary)]"
              title="Toggle light/dark theme"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <nav className="hairline-t flex items-center gap-1.5 overflow-x-auto px-4 py-2 sm:hidden">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[0.8125rem] font-semibold transition ${
                  active
                    ? 'bg-[var(--text-primary)] text-[var(--bg-app)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Container */}
      <main className="mx-auto w-full max-w-[92.5rem] px-5 pt-5 sm:px-8 sm:pt-6 lg:px-10">
        {loading && (
          <div className="py-16 text-center text-sm text-[var(--text-muted)]">
            Loading tracker...
          </div>
        )}

        {!loading && loadError && (
          <div className="tinted-panel rounded-3xl p-8 text-center">
            <p className="text-sm font-semibold text-rose-500">{loadError}</p>
            <button
              type="button"
              onClick={() => fetchBootstrap(selectedDate)}
              className="mt-4 rounded-full bg-[var(--text-primary)] px-5 py-2 text-xs font-semibold text-[var(--bg-app)]"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && data && tab === 'today' && (
          <TodayTracker
            data={data}
            activeMemberId={activeMember?.id}
            onSelectMember={handleSelectMember}
            selectedDate={selectedDate}
            todayKey={todayKey}
            minEditableDate={minEditableDate}
            onChangeDate={setSelectedDate}
            isUnlocked={isUnlocked}
            onRequestUnlock={(member) => setPinTargetMember(member)}
            onSaveLogPatch={handleSaveLogPatch}
            onAddDsaEntry={handleAddDsaEntry}
            onDeleteDsaEntry={handleDeleteDsaEntry}
            onAddJobEntry={handleAddJobEntry}
            onDeleteJobEntry={handleDeleteJobEntry}
            onOpenSquad={() => setTab('squad')}
            savingState={savingState}
          />
        )}

        {!loading && data && tab === 'squad' && (
          <SquadBoard
            data={data}
            selectedDate={selectedDate}
            onSelectDateAndMember={(dt, memberId) => {
              setSelectedDate(dt);
              handleSelectMember(memberId);
              setTab('today');
            }}
          />
        )}

        {!loading && data && tab === 'logs' && (
          <LogsWorkspace
            data={data}
            activeMemberId={activeMember?.id}
            todayKey={todayKey}
            minEditableDate={minEditableDate}
            onRefreshBootstrap={() => fetchBootstrap(selectedDate)}
            onAuthError={handleAuthError}
            notify={notify}
          />
        )}

        {!loading && data && tab === 'settings' && (
          <SettingsView
            data={data}
            todayKey={todayKey}
            onSaved={() => fetchBootstrap(selectedDate)}
            onRequestUnlock={(member) => setPinTargetMember(member)}
            notify={notify}
          />
        )}
      </main>

      <PinModal
        member={pinTargetMember}
        onClose={() => setPinTargetMember(null)}
        onVerify={handleVerifyPin}
      />

      {toast && (
        <div
          className={`fixed right-5 bottom-5 z-50 rounded-full px-4 py-2 text-xs font-semibold shadow-lg ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-[var(--text-primary)] text-[var(--bg-app)]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

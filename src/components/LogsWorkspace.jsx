import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus, Search, Trash2, X } from 'lucide-react';
import {
  DSA_DIFFICULTIES,
  DSA_PLATFORMS,
  JOB_STATUSES,
  PROJECT_STATUSES,
} from '../../shared/prepPillars.js';
import { api } from '../lib/api.js';
import { formatShortDate } from '../lib/date.js';

export default function LogsWorkspace({
  data,
  activeMemberId,
  todayKey,
  minEditableDate,
  onRefreshBootstrap,
  onAuthError,
  notify,
}) {
  const members = data.members || [];
  const backfillExemptId = data.backfillExemptMemberId || 'm1';
  const canBackfill = activeMemberId === backfillExemptId;
  const effectiveMinDate = minEditableDate || todayKey;
  const memberMap = useMemo(() => {
    const map = {};
    for (const m of members) map[m.id] = m;
    return map;
  }, [members]);

  const [subTab, setSubTab] = useState('projects');
  const [filterMember, setFilterMember] = useState('all');
  const [search, setSearch] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);

  const [projects, setProjects] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [dsaList, setDsaList] = useState([]);
  const [loading, setLoading] = useState(false);

  const [newProject, setNewProject] = useState({
    title: '',
    status: 'In Progress',
    techStack: '',
    repoUrl: '',
    liveUrl: '',
    progress: 25,
    notes: '',
  });

  const [newJob, setNewJob] = useState({
    company: '',
    role: '',
    status: 'Applied',
    date: todayKey,
    url: '',
    notes: '',
  });

  const [newDsa, setNewDsa] = useState({
    title: '',
    platform: 'LeetCode',
    difficulty: 'Medium',
    topic: '',
    date: todayKey,
    url: '',
  });

  async function fetchLists() {
    setLoading(true);
    try {
      const qs = filterMember !== 'all' ? { memberId: filterMember } : {};
      const [projRes, jobRes, dsaRes] = await Promise.all([
        api.listProjects(qs),
        api.listJobs(qs),
        api.listDsa(qs),
      ]);
      setProjects(projRes.projects || []);
      setJobs(jobRes.entries || []);
      setDsaList(dsaRes.entries || []);
    } catch (err) {
      notify(err.message || 'Failed to load logs', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchLists();
  }, [filterMember]);

  useEffect(() => {
    setNewJob((j) => ({ ...j, date: todayKey }));
    setNewDsa((d) => ({ ...d, date: todayKey }));
  }, [todayKey, effectiveMinDate, canBackfill]);

  async function handleCreateProject(e) {
    e.preventDefault();
    if (!newProject.title.trim()) return;
    try {
      await api.addProject({ memberId: activeMemberId, ...newProject });
      setNewProject({
        title: '',
        status: 'In Progress',
        techStack: '',
        repoUrl: '',
        liveUrl: '',
        progress: 25,
        notes: '',
      });
      setComposerOpen(false);
      notify('Project added');
      fetchLists();
    } catch (err) {
      if (!onAuthError(err, activeMemberId)) notify(err.message, 'error');
    }
  }

  async function handleUpdateProject(project, patch) {
    try {
      await api.updateProject(project.id, project.member_id, patch);
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, ...patch } : p))
      );
      notify('Project updated');
    } catch (err) {
      if (!onAuthError(err, project.member_id)) notify(err.message, 'error');
    }
  }

  async function handleDeleteProject(project) {
    try {
      await api.deleteProject(project.id, project.member_id);
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      notify('Project deleted');
    } catch (err) {
      if (!onAuthError(err, project.member_id)) notify(err.message, 'error');
    }
  }

  async function handleCreateJob(e) {
    e.preventDefault();
    if (!newJob.company.trim()) return;
    const effectiveDate = canBackfill
      ? newJob.date
      : newJob.date >= effectiveMinDate && newJob.date <= todayKey
        ? newJob.date
        : todayKey;
    try {
      await api.addJobEntry({ memberId: activeMemberId, ...newJob, date: effectiveDate });
      setNewJob({ company: '', role: '', status: 'Applied', date: todayKey, url: '', notes: '' });
      setComposerOpen(false);
      notify('Application logged');
      fetchLists();
      onRefreshBootstrap();
    } catch (err) {
      if (!onAuthError(err, activeMemberId)) notify(err.message, 'error');
    }
  }

  async function handleUpdateJobStatus(job, status) {
    try {
      await api.updateJobEntry(job.id, job.member_id, { status });
      setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status } : j)));
      notify('Status updated');
    } catch (err) {
      if (!onAuthError(err, job.member_id)) notify(err.message, 'error');
    }
  }

  async function handleDeleteJob(job) {
    try {
      await api.deleteJobEntry(job.id, job.member_id);
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      notify('Application removed');
      onRefreshBootstrap();
    } catch (err) {
      if (!onAuthError(err, job.member_id)) notify(err.message, 'error');
    }
  }

  async function handleCreateDsa(e) {
    e.preventDefault();
    if (!newDsa.title.trim()) return;
    const effectiveDate = canBackfill
      ? newDsa.date
      : newDsa.date >= effectiveMinDate && newDsa.date <= todayKey
        ? newDsa.date
        : todayKey;
    try {
      await api.addDsaEntry({ memberId: activeMemberId, ...newDsa, date: effectiveDate });
      setNewDsa({
        title: '',
        platform: 'LeetCode',
        difficulty: 'Medium',
        topic: '',
        date: todayKey,
        url: '',
      });
      setComposerOpen(false);
      notify('DSA problem logged');
      fetchLists();
      onRefreshBootstrap();
    } catch (err) {
      if (!onAuthError(err, activeMemberId)) notify(err.message, 'error');
    }
  }

  async function handleDeleteDsa(item) {
    try {
      await api.deleteDsaEntry(item.id, item.member_id);
      setDsaList((prev) => prev.filter((d) => d.id !== item.id));
      notify('Problem removed');
      onRefreshBootstrap();
    } catch (err) {
      if (!onAuthError(err, item.member_id)) notify(err.message, 'error');
    }
  }

  const q = search.trim().toLowerCase();
  const filteredProjects = projects.filter(
    (p) =>
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.tech_stack.toLowerCase().includes(q) ||
      p.notes.toLowerCase().includes(q)
  );
  const filteredJobs = jobs.filter(
    (j) =>
      !q ||
      j.company.toLowerCase().includes(q) ||
      j.role.toLowerCase().includes(q) ||
      j.status.toLowerCase().includes(q)
  );
  const filteredDsa = dsaList.filter(
    (d) =>
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.topic.toLowerCase().includes(q) ||
      d.platform.toLowerCase().includes(q)
  );

  const activeName = memberMap[activeMemberId]?.name || 'Active Friend';

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
            Projects &amp; History
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track shared builds, job pipeline statuses, and solved DSA problems
          </p>
        </div>

        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-[var(--text-primary)] px-4 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90 sm:self-auto"
        >
          {composerOpen ? (
            <>
              <X className="h-4 w-4" /> Close
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              {subTab === 'projects'
                ? 'New project'
                : subTab === 'jobs'
                  ? 'Add application'
                  : 'Add DSA problem'}
            </>
          )}
        </button>
      </section>

      {/* Filter Strip */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="tinted-panel inline-flex w-fit items-center rounded-full p-1">
          {[
            { id: 'projects', label: `Projects (${filteredProjects.length})` },
            { id: 'jobs', label: `Jobs (${filteredJobs.length})` },
            { id: 'dsa', label: `DSA (${filteredDsa.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSubTab(item.id);
                setComposerOpen(false);
              }}
              className={`rounded-full px-4 py-1.5 text-[0.8125rem] font-semibold transition ${
                subTab === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter..."
              className="clean-input rounded-full py-1.5 pr-3.5 pl-9 text-[0.8125rem]"
            />
          </div>
          <select
            value={filterMember}
            onChange={(e) => setFilterMember(e.target.value)}
            className="clean-input rounded-full px-3.5 py-1.5 text-[0.8125rem] font-semibold"
          >
            <option value="all">All 3 Friends</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Collapsible Composer Drawer */}
      {composerOpen && subTab === 'projects' && (
        <form onSubmit={handleCreateProject} className="tinted-panel space-y-3 rounded-3xl p-5">
          <div className="text-[0.8125rem] font-bold text-[var(--text-primary)]">
            New project for {activeName}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              required
              value={newProject.title}
              onChange={(e) => setNewProject((p) => ({ ...p, title: e.target.value }))}
              placeholder="Project title"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <input
              type="text"
              value={newProject.techStack}
              onChange={(e) => setNewProject((p) => ({ ...p, techStack: e.target.value }))}
              placeholder="Stack (React, Node, Redis)"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <select
              value={newProject.status}
              onChange={(e) => setNewProject((p) => ({ ...p, status: e.target.value }))}
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="url"
              value={newProject.repoUrl}
              onChange={(e) => setNewProject((p) => ({ ...p, repoUrl: e.target.value }))}
              placeholder="GitHub URL (optional)"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={newProject.notes}
              onChange={(e) => setNewProject((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Next milestone or resume bullet..."
              className="clean-input flex-1 rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <button
              type="submit"
              className="rounded-full bg-[var(--text-primary)] px-5 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)]"
            >
              Save Project
            </button>
          </div>
        </form>
      )}

      {composerOpen && subTab === 'jobs' && (
        <form onSubmit={handleCreateJob} className="tinted-panel space-y-3 rounded-3xl p-5">
          <div className="text-[0.8125rem] font-bold text-[var(--text-primary)]">
            Log application for {activeName}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
            <input
              type="text"
              required
              value={newJob.company}
              onChange={(e) => setNewJob((j) => ({ ...j, company: e.target.value }))}
              placeholder="Company"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <input
              type="text"
              value={newJob.role}
              onChange={(e) => setNewJob((j) => ({ ...j, role: e.target.value }))}
              placeholder="Role"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <input
              type="date"
              min={canBackfill ? undefined : effectiveMinDate}
              max={todayKey}
              disabled={!canBackfill && effectiveMinDate >= todayKey}
              value={
                canBackfill
                  ? newJob.date
                  : newJob.date >= effectiveMinDate && newJob.date <= todayKey
                    ? newJob.date
                    : todayKey
              }
              onChange={(e) => setNewJob((j) => ({ ...j, date: e.target.value }))}
              title={
                canBackfill
                  ? 'Application date'
                  : effectiveMinDate < todayKey
                    ? 'Grace window: yesterday locks at 5:00 AM IST'
                    : 'Past dates are locked after 5:00 AM IST'
              }
              className="clean-input font-mono-num rounded-xl px-3 py-2 text-[0.8125rem] disabled:cursor-not-allowed disabled:opacity-60"
            />
            <select
              value={newJob.status}
              onChange={(e) => setNewJob((j) => ({ ...j, status: e.target.value }))}
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            >
              {JOB_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-full bg-[var(--text-primary)] px-4 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)]"
            >
              Save Job
            </button>
          </div>
        </form>
      )}

      {composerOpen && subTab === 'dsa' && (
        <form onSubmit={handleCreateDsa} className="tinted-panel space-y-3 rounded-3xl p-5">
          <div className="text-[0.8125rem] font-bold text-[var(--text-primary)]">
            Log DSA problem for {activeName}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
            <input
              type="text"
              required
              value={newDsa.title}
              onChange={(e) => setNewDsa((d) => ({ ...d, title: e.target.value }))}
              placeholder="Problem title"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <select
              value={newDsa.platform}
              onChange={(e) => setNewDsa((d) => ({ ...d, platform: e.target.value }))}
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            >
              {DSA_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={newDsa.difficulty}
              onChange={(e) => setNewDsa((d) => ({ ...d, difficulty: e.target.value }))}
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            >
              {DSA_DIFFICULTIES.map((df) => (
                <option key={df} value={df}>
                  {df}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newDsa.topic}
              onChange={(e) => setNewDsa((d) => ({ ...d, topic: e.target.value }))}
              placeholder="Topic"
              className="clean-input rounded-xl px-3 py-2 text-[0.8125rem]"
            />
            <button
              type="submit"
              className="rounded-full bg-[var(--text-primary)] px-4 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)]"
            >
              Save Problem
            </button>
          </div>
        </form>
      )}

      {loading && (
        <div className="py-6 text-center text-sm text-[var(--text-secondary)]">Loading...</div>
      )}

      {/* PROJECTS LIST */}
      {subTab === 'projects' && (
        <div className="soft-panel hairline-divide rounded-3xl px-6 py-2">
          {filteredProjects.map((project) => {
            const owner = memberMap[project.member_id];
            return (
              <div
                key={project.id}
                className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {owner && (
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: owner.avatarColor }}
                      />
                    )}
                    <span className="text-[0.9375rem] font-bold text-[var(--text-primary)]">
                      {project.title}
                    </span>
                    <span className="text-[0.8125rem] font-medium text-[var(--text-secondary)]">
                      {owner?.name}
                      {project.tech_stack ? ` · ${project.tech_stack}` : ''}
                    </span>
                    {project.repo_url && (
                      <a
                        href={project.repo_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Repo <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                  {project.notes && (
                    <p className="text-[0.8125rem] text-[var(--text-secondary)]">{project.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={project.progress}
                      onChange={(e) =>
                        handleUpdateProject(project, { progress: Number(e.target.value) })
                      }
                      className="w-24 accent-indigo-600"
                    />
                    <span className="font-mono-num w-10 text-right text-[0.8125rem] font-bold">
                      {project.progress}%
                    </span>
                  </div>

                  <select
                    value={project.status}
                    onChange={(e) => handleUpdateProject(project, { status: e.target.value })}
                    className="clean-input rounded-full px-3 py-1.5 text-xs font-semibold"
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleDeleteProject(project)}
                    className="rounded-full p-1.5 text-[var(--text-muted)] transition hover:text-rose-500"
                    title="Delete project"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {filteredProjects.length === 0 && (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
              No projects logged yet. Click &ldquo;New project&rdquo; above to add one.
            </div>
          )}
        </div>
      )}

      {/* JOB APPLICATIONS LIST */}
      {subTab === 'jobs' && (
        <div className="soft-panel overflow-hidden rounded-3xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-[0.8125rem]">
              <thead>
                <tr className="hairline-b text-[var(--text-secondary)]">
                  <th className="px-6 py-3.5 font-semibold">Date</th>
                  <th className="px-4 py-3.5 font-semibold">Friend</th>
                  <th className="px-4 py-3.5 font-semibold">Company</th>
                  <th className="px-4 py-3.5 font-semibold">Role</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 text-right font-semibold" />
                </tr>
              </thead>
              <tbody className="hairline-divide">
                {filteredJobs.map((job) => {
                  const owner = memberMap[job.member_id];
                  return (
                    <tr key={job.id} className="transition hover:bg-[var(--bg-soft)]/50">
                      <td className="font-mono-num px-6 py-3.5 text-[var(--text-secondary)]">
                        {formatShortDate(job.log_date)}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[var(--text-primary)]">
                        {owner?.name || job.member_id}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-[var(--text-primary)]">
                        {job.company}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--text-secondary)]">
                        {job.role || '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          value={job.status}
                          onChange={(e) => handleUpdateJobStatus(job, e.target.value)}
                          className="clean-input rounded-full px-3 py-1 text-xs font-semibold"
                        >
                          {JOB_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {!(job.log_date < effectiveMinDate && job.member_id !== backfillExemptId) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteJob(job)}
                            className="rounded-full p-1.5 text-[var(--text-muted)] hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredJobs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-sm text-[var(--text-secondary)]">
                      No itemized applications logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DSA PROBLEMS LIST */}
      {subTab === 'dsa' && (
        <div className="soft-panel overflow-hidden rounded-3xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-[0.8125rem]">
              <thead>
                <tr className="hairline-b text-[var(--text-secondary)]">
                  <th className="px-6 py-3.5 font-semibold">Date</th>
                  <th className="px-4 py-3.5 font-semibold">Friend</th>
                  <th className="px-4 py-3.5 font-semibold">Problem</th>
                  <th className="px-4 py-3.5 font-semibold">Platform</th>
                  <th className="px-4 py-3.5 font-semibold">Difficulty</th>
                  <th className="px-4 py-3.5 font-semibold">Topic</th>
                  <th className="px-6 py-3.5 text-right font-semibold" />
                </tr>
              </thead>
              <tbody className="hairline-divide">
                {filteredDsa.map((item) => {
                  const owner = memberMap[item.member_id];
                  return (
                    <tr key={item.id} className="transition hover:bg-[var(--bg-soft)]/50">
                      <td className="font-mono-num px-6 py-3.5 text-[var(--text-secondary)]">
                        {formatShortDate(item.log_date)}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[var(--text-primary)]">
                        {owner?.name || item.member_id}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-[var(--text-primary)]">
                        {item.url ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            {item.title} <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          item.title
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--text-secondary)]">{item.platform}</td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.difficulty === 'Hard'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : item.difficulty === 'Medium'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {item.difficulty}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[var(--text-secondary)]">
                        {item.topic || '—'}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {!(item.log_date < effectiveMinDate && item.member_id !== backfillExemptId) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDsa(item)}
                            className="rounded-full p-1.5 text-[var(--text-muted)] hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredDsa.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-[var(--text-secondary)]">
                      No itemized DSA problems logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

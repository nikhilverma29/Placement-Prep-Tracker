import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computeDailyScore, DEFAULT_TARGETS } from '../shared/prepPillars.js';
import { createApp } from '../server/app.js';
import { createDatabase } from '../server/db.js';

async function startTestServer(dbPath) {
  const db = await createDatabase(dbPath);
  const app = createApp(db);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    db,
    server,
    baseUrl,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}

test('computeDailyScore handles partial and full 7/7 completion', () => {
  const empty = computeDailyScore({}, DEFAULT_TARGETS);
  assert.equal(empty.completedCount, 0);
  assert.equal(empty.hasAnyActivity, false);

  const partial = computeDailyScore({ dsa_count: 2, jobs_count: 9 }, DEFAULT_TARGETS);
  assert.equal(partial.completedCount, 0);
  assert.equal(partial.pillarsDone.dsa, false);
  assert.equal(partial.pillarsDone.jobs, false);
  assert.equal(partial.hasAnyActivity, true);

  const full = computeDailyScore(
    {
      dsa_count: 3,
      jobs_count: 10,
      projects_done: 1,
      aptitude_done: 1,
      communication_done: 1,
      core_done: 1,
      system_design_done: 1,
    },
    DEFAULT_TARGETS
  );
  assert.equal(full.completedCount, 7);
  assert.equal(full.percentage, 100);
});

test('API persists daily logs, itemized entries, projects, and enforces optional PIN auth', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepsquad-test-'));
  const dbPath = path.join(tmpDir, 'tracker.sqlite');
  let ctx = await startTestServer(dbPath);

  try {
    // 1. Bootstrap returns 3 members & default targets
    const bootRes = await fetch(`${ctx.baseUrl}/api/bootstrap?date=2026-12-16&today=2026-12-16`);
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.members.length, 3);
    assert.equal(boot.settings.dsaTarget, 3);
    assert.equal(boot.settings.jobsTarget, 10);

    // 2. Save daily log for all 7 pillars
    const logRes = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-16?today=2026-12-16`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dsa_count: 3,
        dsa_notes: 'Graphs + DP',
        projects_done: 1,
        projects_minutes: 90,
        jobs_count: 11,
        aptitude_done: 1,
        aptitude_count: 20,
        communication_done: 1,
        communication_minutes: 30,
        core_done: 1,
        core_subjects: 'OS, DBMS',
        system_design_done: 1,
        system_design_track: 'HLD',
      }),
    });
    assert.equal(logRes.status, 200);
    const logPayload = await logRes.json();
    assert.equal(logPayload.log.dsa_count, 3);
    assert.equal(logPayload.log.jobs_count, 11);
    assert.equal(logPayload.stats.streak, 1);
    assert.equal(logPayload.stats.totals.fullGoalDays, 1);

    // 3. Add DSA problem and Job application entries
    const dsaRes = await fetch(`${ctx.baseUrl}/api/dsa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberId: 'm2',
        date: '2026-12-16',
        title: 'Course Schedule',
        platform: 'LeetCode',
        difficulty: 'Medium',
        topic: 'Graphs',
      }),
    });
    assert.equal(dsaRes.status, 201);
    const dsaData = await dsaRes.json();
    assert.equal(dsaData.log.dsa_count, 1);

    const jobRes = await fetch(`${ctx.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberId: 'm2',
        date: '2026-12-16',
        company: 'Acme Cloud',
        role: 'SDE-1',
        status: 'Applied',
      }),
    });
    assert.equal(jobRes.status, 201);
    const jobData = await jobRes.json();
    assert.equal(jobData.log.jobs_count, 1);

    // 4. Add & update a project
    const projRes = await fetch(`${ctx.baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberId: 'm1',
        title: 'Distributed Task Queue',
        techStack: 'Node, Redis',
        progress: 40,
      }),
    });
    assert.equal(projRes.status, 201);
    const projData = await projRes.json();
    assert.equal(projData.project.progress, 40);

    // 5. PIN protection flow for m1
    const pinSetRes = await fetch(`${ctx.baseUrl}/api/members/m1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aarav',
        pinAction: 'set',
        newPin: '4829',
      }),
    });
    assert.equal(pinSetRes.status, 200);
    const pinSetData = await pinSetRes.json();
    assert.equal(pinSetData.member.name, 'Aarav');
    assert.equal(pinSetData.member.hasPin, true);
    assert.ok(pinSetData.token);

    // Without token -> 401
    const unauthLogRes = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-16?today=2026-12-16`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 5 }),
    });
    assert.equal(unauthLogRes.status, 401);

    // Wrong PIN -> 401
    const badPinRes = await fetch(`${ctx.baseUrl}/api/members/m1/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });
    assert.equal(badPinRes.status, 401);

    // Valid PIN -> returns token that authorizes updates
    const goodPinRes = await fetch(`${ctx.baseUrl}/api/members/m1/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '4829' }),
    });
    assert.equal(goodPinRes.status, 200);
    const { token } = await goodPinRes.json();

    const authLogRes = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-16?today=2026-12-16`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-member-token': token,
      },
      body: JSON.stringify({ dsa_count: 4 }),
    });
    assert.equal(authLogRes.status, 200);
    const authLogData = await authLogRes.json();
    assert.equal(authLogData.log.dsa_count, 4);

    // 6. Export never leaks pin_hash or auth_secret
    const exportRes = await fetch(`${ctx.baseUrl}/api/export`);
    assert.equal(exportRes.status, 200);
    const exportText = await exportRes.text();
    assert.equal(exportText.includes('pin_hash'), false);
    assert.equal(exportText.includes('auth_secret'), false);

    // 7. Restart DB from disk and verify persistence
    await ctx.close();
    ctx = await startTestServer(dbPath);
    const afterRestart = await (
      await fetch(`${ctx.baseUrl}/api/bootstrap?date=2026-12-16&today=2026-12-16`)
    ).json();
    const m1 = afterRestart.members.find((m) => m.id === 'm1');
    assert.equal(m1.name, 'Aarav');
    assert.equal(afterRestart.logsByMember.m1.dsa_count, 4);
  } finally {
    await ctx.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

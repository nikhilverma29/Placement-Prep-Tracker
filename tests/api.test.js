import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import initSqlJs from 'sql.js';
import { computeDailyScore, DEFAULT_TARGETS } from '../shared/prepPillars.js';
import { createApp } from '../server/app.js';
import { createDatabase } from '../server/db.js';
import { getZonedDateAndTime, inferReminderSlot } from '../server/reminders.js';

async function startTestServer(dbPath, appOptions = {}) {
  const db = await createDatabase(dbPath);
  const app = createApp(db, appOptions);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    db,
    app,
    server,
    baseUrl,
    close: async () => {
      await app.locals.flushPendingEmails();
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
  const fixedNow = () => new Date('2026-12-16T12:00:00+05:30');
  let ctx = await startTestServer(dbPath, { nowFn: fixedNow });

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
    ctx = await startTestServer(dbPath, { nowFn: fixedNow });
    const afterRestart = await (
      await fetch(`${ctx.baseUrl}/api/bootstrap?date=2026-12-16&today=2026-12-16`)
    ).json();
    const m1 = afterRestart.members.find((m) => m.id === 'm1');
    assert.equal(m1.name, 'Aarav');
    assert.equal(afterRestart.logsByMember.m1.dsa_count, 4);
    const m1HeatmapToday = afterRestart.recentHeatmap.m1.find((c) => c.date === '2026-12-16');
    assert.equal(m1HeatmapToday.completedCount, 7);
    assert.equal(m1HeatmapToday.pillarsDone.dsa, true);
    assert.equal(m1HeatmapToday.pillarsDone.systemDesign, true);
  } finally {
    await ctx.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('createDatabase idempotently migrates legacy members table without losing data', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepsquad-migrate-'));
  const dbPath = path.join(tmpDir, 'legacy.sqlite');

  try {
    const SQL = await initSqlJs();
    const legacyDb = new SQL.Database();
    legacyDb.exec(`
      CREATE TABLE members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        pin_hash TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      INSERT INTO members (id, name, avatar_color, pin_hash, sort_order, created_at)
      VALUES ('m1', 'Nikhil', '#6366f1', NULL, 1, '2026-01-01T00:00:00.000Z');
    `);
    await fs.writeFile(dbPath, Buffer.from(legacyDb.export()));
    legacyDb.close();

    const migrated = await createDatabase(dbPath);
    try {
      const cols = migrated.all('PRAGMA table_info(members)').map((c) => c.name);
      assert.ok(cols.includes('email'));
      assert.ok(cols.includes('reminders_enabled'));
      const m1 = migrated.get("SELECT * FROM members WHERE id = 'm1'");
      assert.equal(m1.name, 'Nikhil');
      assert.equal(m1.email, '');
      assert.equal(m1.reminders_enabled, 1);
      const reminderTable = migrated.get(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reminder_sends'"
      );
      assert.ok(reminderTable);
    } finally {
      await migrated.close();
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Email reminders, 7/7 immediate celebration, deduplication, and privacy isolation', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepsquad-reminders-'));
  const dbPath = path.join(tmpDir, 'tracker.sqlite');
  const sentEmails = [];

  // Fixed instant: 2026-12-17 12:32 IST (07:02 UTC)
  let currentNow = new Date('2026-12-17T07:02:00.000Z');
  const { dateKey: istToday, timeKey: istTime } = getZonedDateAndTime(currentNow, 'Asia/Kolkata');
  assert.equal(istToday, '2026-12-17');
  assert.equal(istTime, '12:32');
  assert.equal(inferReminderSlot(istTime), '12:30');

  const ctx = await startTestServer(dbPath, {
    nowFn: () => currentNow,
    reminderSecret: 'super-secret-cron-key',
    timeZone: 'Asia/Kolkata',
    appUrl: 'https://placement-prep-tracker-production.up.railway.app',
    sendEmail: async (payload) => {
      sentEmails.push(payload);
      return { ok: true };
    },
  });

  try {
    // 1. Validate email format and configure PIN + email + remindersEnabled
    const badEmailRes = await fetch(`${ctx.baseUrl}/api/members/m1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badEmailRes.status, 400);

    const m1Update = await fetch(`${ctx.baseUrl}/api/members/m1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'Nikhil@Example.com',
        remindersEnabled: true,
        pinAction: 'set',
        newPin: '1234',
      }),
    });
    assert.equal(m1Update.status, 200);
    const { token: m1Token, member: m1Member } = await m1Update.json();
    assert.equal(m1Member.email, 'nikhil@example.com');
    assert.equal(m1Member.remindersEnabled, true);

    // m2 has email; attempting to clear saved email to "" returns 400
    await fetch(`${ctx.baseUrl}/api/members/m2`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rohit@example.com' }),
    });
    const clearEmailRes = await fetch(`${ctx.baseUrl}/api/members/m2`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '' }),
    });
    assert.equal(clearEmailRes.status, 400);

    // m3 has no email yet; sending remindersEnabled: false is ignored (stays true)
    const m3DisableAttempt = await fetch(`${ctx.baseUrl}/api/members/m3`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remindersEnabled: false }),
    });
    assert.equal(m3DisableAttempt.status, 200);
    const m3Data = await m3DisableAttempt.json();
    assert.equal(m3Data.member.remindersEnabled, true);

    // 2. Cron run auth checks
    const noSecretRes = await fetch(`${ctx.baseUrl}/api/reminders/run`, { method: 'POST' });
    assert.equal(noSecretRes.status, 401);

    const wrongSecretRes = await fetch(`${ctx.baseUrl}/api/reminders/run`, {
      method: 'POST',
      headers: { 'x-reminder-secret': 'wrong' },
    });
    assert.equal(wrongSecretRes.status, 401);

    // Partial progress for m1 so email shows remaining + done items
    await fetch(`${ctx.baseUrl}/api/logs/m1/${istToday}?today=${istToday}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-member-token': m1Token },
      body: JSON.stringify({ dsa_count: 1, jobs_count: 4, projects_done: 1 }),
    });

    // 3. Run inferred 12:30 slot via Bearer token
    const run1Res = await fetch(`${ctx.baseUrl}/api/reminders/run`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-secret-cron-key' },
    });
    assert.equal(run1Res.status, 200);
    const run1 = await run1Res.json();
    assert.equal(run1.slot, '12:30');
    assert.deepEqual(
      run1.results.map((r) => [r.memberId, r.status, r.reason || r.slot]),
      [
        ['m1', 'sent', '12:30'],
        ['m2', 'sent', '12:30'],
        ['m3', 'skipped', 'no_email'],
      ]
    );

    const m1Midday = sentEmails[0];
    assert.equal(m1Midday.to, 'nikhil@example.com');
    assert.ok(m1Midday.text.includes('DSA: 1/3 solved (2 left)'));
    assert.ok(m1Midday.text.includes('Job Apply: 4/10 sent (6 left)'));
    assert.ok(m1Midday.text.includes('Projects: Done'));
    // Privacy isolation: never mentions other friends
    assert.equal(m1Midday.text.includes('Rohit'), false);
    assert.equal(m1Midday.text.includes('Aman'), false);
    assert.equal(m1Midday.html.includes('Rohit'), false);
    assert.equal(m1Midday.html.includes('Aman'), false);

    // 5. Repeat call for same slot deduplicates
    const run1Dup = await (
      await fetch(`${ctx.baseUrl}/api/reminders/run`, {
        method: 'POST',
        headers: { 'x-reminder-secret': 'super-secret-cron-key' },
      })
    ).json();
    assert.equal(run1Dup.results[0].status, 'skipped');
    assert.equal(run1Dup.results[0].reason, 'already_sent_slot');
    assert.equal(run1Dup.results[1].status, 'skipped');
    assert.equal(run1Dup.results[1].reason, 'already_sent_slot');

    // 6. m1 completes 7/7 -> immediate congrats_7_7 email sent once
    const beforeCongratsCount = sentEmails.length;
    await fetch(`${ctx.baseUrl}/api/logs/m1/${istToday}?today=${istToday}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-member-token': m1Token },
      body: JSON.stringify({
        dsa_count: 3,
        jobs_count: 10,
        projects_done: 1,
        aptitude_done: 1,
        communication_done: 1,
        core_done: 1,
        system_design_done: 1,
      }),
    });
    await ctx.app.locals.flushPendingEmails();
    assert.equal(sentEmails.length, beforeCongratsCount + 1);
    const congratsMail = sentEmails.at(-1);
    assert.equal(congratsMail.to, 'nikhil@example.com');
    assert.ok(congratsMail.subject.includes('7/7'));
    assert.equal(congratsMail.text.includes('Rohit'), false);
    assert.equal(congratsMail.text.includes('Aman'), false);

    // Unchecking and re-checking does NOT re-send congrats_7_7
    await fetch(`${ctx.baseUrl}/api/logs/m1/${istToday}?today=${istToday}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-member-token': m1Token },
      body: JSON.stringify({ system_design_done: 0 }),
    });
    await fetch(`${ctx.baseUrl}/api/logs/m1/${istToday}?today=${istToday}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-member-token': m1Token },
      body: JSON.stringify({ system_design_done: 1 }),
    });
    await ctx.app.locals.flushPendingEmails();
    assert.equal(sentEmails.length, beforeCongratsCount + 1);

    // 7. Later slot (17:00) skips m1 (already_completed_today), sends 17:00 to m2, skips m3 (no_email)
    const run2Res = await fetch(`${ctx.baseUrl}/api/reminders/run?slot=17:00`, {
      method: 'POST',
      headers: { 'x-reminder-secret': 'super-secret-cron-key' },
    });
    assert.equal(run2Res.status, 200);
    const run2 = await run2Res.json();
    assert.deepEqual(
      run2.results.map((r) => [r.memberId, r.status, r.reason || r.slot]),
      [
        ['m1', 'skipped', 'already_completed_today'],
        ['m2', 'sent', '17:00'],
        ['m3', 'skipped', 'no_email'],
      ]
    );
    assert.equal(sentEmails.at(-1).to, 'rohit@example.com');
    assert.ok(sentEmails.at(-1).subject.includes('5 PM'));
    assert.equal(sentEmails.at(-1).text.includes('Nikhil'), false);

    // Once m3 saves an email (even if remindersEnabled: false was sent earlier), m3 receives reminders
    await fetch(`${ctx.baseUrl}/api/members/m3`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aman@example.com', remindersEnabled: false }),
    });
    const run3 = await (
      await fetch(`${ctx.baseUrl}/api/reminders/run?slot=21:00`, {
        method: 'POST',
        headers: { 'x-reminder-secret': 'super-secret-cron-key' },
      })
    ).json();
    assert.deepEqual(
      run3.results.map((r) => [r.memberId, r.status, r.reason || r.slot]),
      [
        ['m1', 'skipped', 'already_completed_today'],
        ['m2', 'sent', '21:00'],
        ['m3', 'sent', '21:00'],
      ]
    );

    // 8. Export never leaks reminder or webhook secrets
    const exportText = await (await fetch(`${ctx.baseUrl}/api/export`)).text();
    assert.equal(exportText.includes('super-secret-cron-key'), false);
    assert.equal(exportText.includes('EMAIL_WEBHOOK_SECRET'), false);

    // 9. Missing REMINDER_SECRET returns 503
    const ctxNoSecret = await startTestServer(dbPath, { reminderSecret: '' });
    try {
      const res503 = await fetch(`${ctxNoSecret.baseUrl}/api/reminders/run`, { method: 'POST' });
      assert.equal(res503.status, 503);
    } finally {
      await ctxNoSecret.close();
    }
  } finally {
    await ctx.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Allows late-night grace edits until 05:00 IST then locks past dates for all members', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepsquad-lock-'));
  const dbPath = path.join(tmpDir, 'tracker.sqlite');
  let currentNow = new Date('2026-12-25T23:59:59+05:30');

  const ctx = await startTestServer(dbPath, {
    nowFn: () => currentNow,
    timeZone: 'Asia/Kolkata',
  });

  try {
    // At 23:59:59 IST on Dec 25, m3 can edit Dec 25 and log DSA/jobs for Dec 25
    const beforeMidnightLog = await fetch(`${ctx.baseUrl}/api/logs/m3/2026-12-25`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 1 }),
    });
    assert.equal(beforeMidnightLog.status, 200);

    const dsaRes = await fetch(`${ctx.baseUrl}/api/dsa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm3', date: '2026-12-25', title: 'Two Sum' }),
    });
    assert.equal(dsaRes.status, 201);
    const dsaData = await dsaRes.json();

    const jobRes = await fetch(`${ctx.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm2', date: '2026-12-25', company: 'Beta Corp' }),
    });
    assert.equal(jobRes.status, 201);
    const jobData = await jobRes.json();

    // Clock crosses midnight to 00:00:00 IST and 04:59:59 IST on Dec 26 (grace window open)
    currentNow = new Date('2026-12-26T00:00:00+05:30');
    const midnightBoot = await (
      await fetch(`${ctx.baseUrl}/api/bootstrap?date=2026-12-25&today=2026-12-25`)
    ).json();
    assert.equal(midnightBoot.serverToday, '2026-12-26');
    assert.equal(midnightBoot.minEditableDate, '2026-12-25');
    assert.equal(midnightBoot.backfillExemptMemberId, undefined);

    currentNow = new Date('2026-12-26T04:59:59+05:30');

    // During grace window (before 05:00 IST), m1, m2, and m3 can still finish editing Dec 25
    const graceLogM1 = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-25`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 1 }),
    });
    assert.equal(graceLogM1.status, 200);

    const graceLog = await fetch(`${ctx.baseUrl}/api/logs/m3/2026-12-25`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 2, projects_done: 1 }),
    });
    assert.equal(graceLog.status, 200);

    const graceDsa = await fetch(`${ctx.baseUrl}/api/dsa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm3', date: '2026-12-25', title: '3Sum' }),
    });
    assert.equal(graceDsa.status, 201);

    const graceJob = await fetch(`${ctx.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm2', date: '2026-12-25', company: 'Gamma Inc' }),
    });
    assert.equal(graceJob.status, 201);

    // Even during grace window, 2 days ago (Dec 24) is locked for everyone (including m1)
    const olderLockedM1 = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-24`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 4 }),
    });
    assert.equal(olderLockedM1.status, 403);

    const olderLockedLog = await fetch(`${ctx.baseUrl}/api/logs/m3/2026-12-24`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 4 }),
    });
    assert.equal(olderLockedLog.status, 403);
    const olderBody = await olderLockedLog.json();
    assert.equal(olderBody.code, 'PAST_DATE_LOCKED');
    assert.equal(olderBody.minEditableDate, '2026-12-25');

    // Clock hits 05:00:00 IST on Dec 26 — grace window closes permanently for Dec 25
    currentNow = new Date('2026-12-26T05:00:00+05:30');

    // Bootstrap reports authoritative serverToday & minEditableDate = 2026-12-26 even if query spoofs today
    const boot = await (
      await fetch(`${ctx.baseUrl}/api/bootstrap?date=2026-12-25&today=2026-12-25`)
    ).json();
    assert.equal(boot.serverToday, '2026-12-26');
    assert.equal(boot.minEditableDate, '2026-12-26');
    assert.equal(boot.backfillExemptMemberId, undefined);

    // m1, m2 & m3 are all blocked on 2026-12-25 (even with spoofed ?today=2026-12-25)
    const blockedLog = await fetch(`${ctx.baseUrl}/api/logs/m3/2026-12-25?today=2026-12-25`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 3, projects_done: 1 }),
    });
    assert.equal(blockedLog.status, 403);
    const blockedBody = await blockedLog.json();
    assert.equal(blockedBody.code, 'PAST_DATE_LOCKED');
    assert.equal(blockedBody.today, '2026-12-26');
    assert.equal(blockedBody.minEditableDate, '2026-12-26');

    const blockedDsa = await fetch(`${ctx.baseUrl}/api/dsa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm3', date: '2026-12-25', title: 'Late Problem' }),
    });
    assert.equal(blockedDsa.status, 403);

    const blockedDeleteDsa = await fetch(`${ctx.baseUrl}/api/dsa/${dsaData.entry.id}`, {
      method: 'DELETE',
    });
    assert.equal(blockedDeleteDsa.status, 403);

    const blockedJob = await fetch(`${ctx.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm2', date: '2026-12-25', company: 'Late Co' }),
    });
    assert.equal(blockedJob.status, 403);

    const blockedDeleteJob = await fetch(`${ctx.baseUrl}/api/jobs/${jobData.entry.id}`, {
      method: 'DELETE',
    });
    assert.equal(blockedDeleteJob.status, 403);

    // Future dates are blocked too
    const futureLog = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-27`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 1 }),
    });
    assert.equal(futureLog.status, 400);

    // m3 CAN log on current IST date (2026-12-26)
    const todayLog = await fetch(`${ctx.baseUrl}/api/logs/m3/2026-12-26`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 2 }),
    });
    assert.equal(todayLog.status, 200);

    // m1 (Nikhil) IS ALSO blocked from editing past dates after 05:00 IST
    const m1PastLog = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-25`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 3, projects_done: 1 }),
    });
    assert.equal(m1PastLog.status, 403);
    const m1PastBody = await m1PastLog.json();
    assert.equal(m1PastBody.code, 'PAST_DATE_LOCKED');

    const m1PastDsa = await fetch(`${ctx.baseUrl}/api/dsa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm1', date: '2026-12-25', title: 'Valid Parentheses' }),
    });
    assert.equal(m1PastDsa.status, 403);

    const m1OlderJob = await fetch(`${ctx.baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'm1', date: '2026-12-22', company: 'Late Co' }),
    });
    assert.equal(m1OlderJob.status, 403);

    // m1 CAN log on current IST date (2026-12-26)
    const m1TodayLog = await fetch(`${ctx.baseUrl}/api/logs/m1/2026-12-26`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsa_count: 3, projects_done: 1 }),
    });
    assert.equal(m1TodayLog.status, 200);
  } finally {
    await ctx.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

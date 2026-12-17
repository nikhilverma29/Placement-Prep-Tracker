import crypto from 'node:crypto';
import express from 'express';
import {
  computeDailyScore,
  DEFAULT_TARGETS,
  DSA_DIFFICULTIES,
  DSA_PLATFORMS,
  emptyDailyLog,
  isValidDateKey,
  JOB_STATUSES,
  PROJECT_STATUSES,
  shiftDateKey,
} from '../shared/prepPillars.js';
import { hashPin, isValidPin, signMemberToken, verifyMemberToken, verifyPin } from './auth.js';
import {
  buildReminderEmail,
  CONGRATS_SLOT,
  getReminderEnv,
  getZonedDateAndTime,
  inferReminderSlot,
  isValidEmailFormat,
  REMINDER_SLOTS,
  sendViaWebhook,
} from './reminders.js';

function clampInt(value, min, max, fallback = 0) {
  const num = Number.parseInt(value, 10);
  if (Number.isNaN(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function cleanText(value, maxLen = 2000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanBoolInt(value) {
  return value === true || value === 1 || value === '1' ? 1 : 0;
}

function localTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function secretsMatch(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createApp(db, options = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => new Date();
  const customSendEmail = typeof options.sendEmail === 'function' ? options.sendEmail : null;
  const pendingDeliveries = new Set();
  app.locals.flushPendingEmails = () => Promise.allSettled(Array.from(pendingDeliveries));

  function getEnvConfig() {
    return getReminderEnv({
      webhookUrl: options.webhookUrl,
      webhookSecret: options.webhookSecret,
      appUrl: options.appUrl,
      timeZone: options.timeZone,
    });
  }

  function getReminderSecret() {
    return options.reminderSecret ?? process.env.REMINDER_SECRET ?? '';
  }

  function isMailerConfigured() {
    return Boolean(customSendEmail || getEnvConfig().webhookUrl);
  }

  async function deliverEmail(emailPayload) {
    if (customSendEmail) {
      return customSendEmail(emailPayload);
    }
    return sendViaWebhook(emailPayload, getEnvConfig());
  }

  function getSettingsMap() {
    const rows = db.all('SELECT key, value FROM settings');
    const map = {};
    for (const row of rows) map[row.key] = row.value;
    return map;
  }

  function getPublicSettings() {
    const map = getSettingsMap();
    return {
      teamName: map.team_name || DEFAULT_TARGETS.teamName,
      dsaTarget: clampInt(map.dsa_target, 1, 50, DEFAULT_TARGETS.dsaTarget),
      jobsTarget: clampInt(map.jobs_target, 1, 200, DEFAULT_TARGETS.jobsTarget),
    };
  }

  function getAuthSecret() {
    const row = db.get("SELECT value FROM settings WHERE key = 'auth_secret'");
    return row?.value || '';
  }

  function computeMemberStats(memberId, targets, todayKey) {
    const logs = db.all('SELECT * FROM daily_logs WHERE member_id = ? ORDER BY log_date ASC', [
      memberId,
    ]);

    const activeDateSet = new Set();
    let totalDsa = 0;
    let totalJobs = 0;
    let fullGoalDays = 0;
    let weeklyCompleted = 0;
    let weeklyDsa = 0;
    let weeklyJobs = 0;

    const weekStart = shiftDateKey(todayKey, -6);

    for (const log of logs) {
      const score = computeDailyScore(log, targets);
      totalDsa += Number(log.dsa_count) || 0;
      totalJobs += Number(log.jobs_count) || 0;
      if (score.completedCount === 7) fullGoalDays += 1;
      if (score.hasAnyActivity && log.log_date <= todayKey) {
        activeDateSet.add(log.log_date);
      }
      if (log.log_date >= weekStart && log.log_date <= todayKey) {
        weeklyCompleted += score.completedCount;
        weeklyDsa += Number(log.dsa_count) || 0;
        weeklyJobs += Number(log.jobs_count) || 0;
      }
    }

    let currentStreak = 0;
    let cursor = activeDateSet.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
    while (activeDateSet.has(cursor)) {
      currentStreak += 1;
      cursor = shiftDateKey(cursor, -1);
    }

    const sortedDates = Array.from(activeDateSet).sort();
    let bestStreak = 0;
    let runLen = 0;
    let prevDate = null;
    for (const dt of sortedDates) {
      if (prevDate && shiftDateKey(prevDate, 1) === dt) {
        runLen += 1;
      } else {
        runLen = 1;
      }
      if (runLen > bestStreak) bestStreak = runLen;
      prevDate = dt;
    }

    return {
      streak: currentStreak,
      bestStreak,
      totals: {
        dsa: totalDsa,
        jobs: totalJobs,
        activeDays: activeDateSet.size,
        fullGoalDays,
      },
      weekly: {
        completedPillars: weeklyCompleted,
        maxPillars: 49,
        dsa: weeklyDsa,
        jobs: weeklyJobs,
      },
    };
  }

  function serializeMembers(targets, todayKey) {
    const rows = db.all('SELECT * FROM members ORDER BY sort_order ASC, created_at ASC');
    return rows.map((m) => ({
      id: m.id,
      name: m.name,
      avatarColor: m.avatar_color,
      hasPin: Boolean(m.pin_hash),
      email: m.email || '',
      remindersEnabled: Boolean(m.reminders_enabled),
      sortOrder: m.sort_order,
      ...computeMemberStats(m.id, targets, todayKey),
    }));
  }

  async function maybeTriggerCongrats(memberId, logDate, savedLog, settings) {
    if (!isMailerConfigured()) return;

    const env = getEnvConfig();
    const { dateKey: reminderToday } = getZonedDateAndTime(nowFn(), env.timeZone);
    if (logDate !== reminderToday) return;

    const member = db.get('SELECT * FROM members WHERE id = ?', [memberId]);
    if (!member || !isValidEmailFormat(member.email) || !member.reminders_enabled) return;

    const score = computeDailyScore(savedLog, settings);
    if (score.completedCount !== 7) return;

    const alreadySent = db.get(
      'SELECT id FROM reminder_sends WHERE member_id = ? AND log_date = ? AND slot = ?',
      [member.id, logDate, CONGRATS_SLOT]
    );
    if (alreadySent) return;

    const sentAt = nowFn().toISOString();
    db.run(
      'INSERT OR IGNORE INTO reminder_sends (member_id, log_date, slot, sent_at) VALUES (?, ?, ?, ?)',
      [member.id, logDate, CONGRATS_SLOT, sentAt]
    );
    await db.persist();

    const stats = computeMemberStats(member.id, settings, logDate);
    const emailContent = buildReminderEmail({
      memberName: member.name,
      streak: stats.streak,
      log: savedLog,
      settings,
      dateKey: logDate,
      slot: CONGRATS_SLOT,
      appUrl: env.appUrl,
    });

    const delivery = deliverEmail({
      to: member.email,
      ...emailContent,
    })
      .catch(async (err) => {
        console.error(`Failed to send 7/7 congrats email to ${member.id}:`, err);
        db.run(
          'DELETE FROM reminder_sends WHERE member_id = ? AND log_date = ? AND slot = ?',
          [member.id, logDate, CONGRATS_SLOT]
        );
        await db.persist();
      })
      .finally(() => {
        pendingDeliveries.delete(delivery);
      });

    pendingDeliveries.add(delivery);
  }

  function requireMemberAuth(req, res, memberId) {
    const member = db.get('SELECT * FROM members WHERE id = ?', [memberId]);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return null;
    }
    if (!member.pin_hash) {
      return member;
    }
    const token = req.get('x-member-token') || '';
    if (!verifyMemberToken(token, member, getAuthSecret())) {
      res.status(401).json({ error: 'PIN verification required for this profile', code: 'PIN_REQUIRED', memberId });
      return null;
    }
    return member;
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/bootstrap', (req, res) => {
    const fallbackToday = localTodayKey();
    const todayKey = isValidDateKey(req.query.today) ? req.query.today : fallbackToday;
    const selectedDate = isValidDateKey(req.query.date) ? req.query.date : todayKey;

    const settings = getPublicSettings();
    const members = serializeMembers(settings, todayKey);

    const dayLogs = db.all('SELECT * FROM daily_logs WHERE log_date = ?', [selectedDate]);
    const logsByMember = {};
    for (const member of members) {
      const found = dayLogs.find((l) => l.member_id === member.id);
      logsByMember[member.id] = found || emptyDailyLog(member.id, selectedDate);
    }

    const dsaEntries = db.all(
      'SELECT * FROM dsa_entries WHERE log_date = ? ORDER BY id DESC',
      [selectedDate]
    );
    const jobEntries = db.all(
      'SELECT * FROM job_entries WHERE log_date = ? ORDER BY id DESC',
      [selectedDate]
    );

    const heatmapStart = shiftDateKey(todayKey, -29);
    const recentRows = db.all(
      'SELECT * FROM daily_logs WHERE log_date >= ? AND log_date <= ?',
      [heatmapStart, todayKey]
    );
    const recentByMemberDate = new Map();
    for (const row of recentRows) {
      recentByMemberDate.set(`${row.member_id}:${row.log_date}`, row);
    }

    const recentHeatmap = {};
    for (const member of members) {
      const series = [];
      for (let offset = -29; offset <= 0; offset += 1) {
        const dt = shiftDateKey(todayKey, offset);
        const log = recentByMemberDate.get(`${member.id}:${dt}`);
        const score = computeDailyScore(log, settings);
        series.push({
          date: dt,
          completedCount: score.completedCount,
          dsaCount: Number(log?.dsa_count) || 0,
          jobsCount: Number(log?.jobs_count) || 0,
          hasAnyActivity: score.hasAnyActivity,
        });
      }
      recentHeatmap[member.id] = series;
    }

    res.json({
      date: selectedDate,
      today: todayKey,
      settings,
      members,
      logsByMember,
      dsaEntries,
      jobEntries,
      recentHeatmap,
    });
  });

  app.post('/api/members/:id/verify-pin', (req, res) => {
    const member = db.get('SELECT * FROM members WHERE id = ?', [req.params.id]);
    if (!member) {
      return res.status(404).json({ error: 'Member not found' });
    }
    if (!member.pin_hash) {
      return res.json({ unlocked: true, token: null });
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!verifyPin(pin, member.pin_hash)) {
      return res.status(401).json({ error: 'Incorrect 4-digit PIN' });
    }
    const token = signMemberToken(member, getAuthSecret());
    return res.json({ unlocked: true, token });
  });

  app.patch('/api/members/:id', async (req, res) => {
    const member = requireMemberAuth(req, res, req.params.id);
    if (!member) return;

    const nextName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? cleanText(req.body.name, 30)
        : member.name;

    const colorInput = req.body?.avatarColor;
    const nextColor =
      typeof colorInput === 'string' && /^#[0-9a-fA-F]{6}$/.test(colorInput)
        ? colorInput
        : member.avatar_color;

    let nextPinHash = member.pin_hash;
    const pinAction = req.body?.pinAction;
    if (pinAction === 'set') {
      const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';
      if (!isValidPin(newPin)) {
        return res.status(400).json({ error: 'PIN must be exactly 4 digits' });
      }
      nextPinHash = hashPin(newPin);
    } else if (pinAction === 'remove') {
      nextPinHash = null;
    }

    let nextEmail = member.email || '';
    if (req.body?.email !== undefined) {
      nextEmail = cleanText(req.body.email, 254).toLowerCase();
      if (nextEmail && !isValidEmailFormat(nextEmail)) {
        return res.status(400).json({ error: 'Please enter a valid email address' });
      }
    }

    const nextRemindersEnabled =
      req.body?.remindersEnabled !== undefined
        ? cleanBoolInt(req.body.remindersEnabled)
        : member.reminders_enabled;

    db.run(
      'UPDATE members SET name = ?, avatar_color = ?, pin_hash = ?, email = ?, reminders_enabled = ? WHERE id = ?',
      [nextName, nextColor, nextPinHash, nextEmail, nextRemindersEnabled, member.id]
    );
    await db.persist();

    const updated = db.get('SELECT * FROM members WHERE id = ?', [member.id]);
    const todayKey = isValidDateKey(req.body?.today) ? req.body.today : localTodayKey();
    const settings = getPublicSettings();
    const token = updated.pin_hash ? signMemberToken(updated, getAuthSecret()) : null;

    res.json({
      member: {
        id: updated.id,
        name: updated.name,
        avatarColor: updated.avatar_color,
        hasPin: Boolean(updated.pin_hash),
        email: updated.email || '',
        remindersEnabled: Boolean(updated.reminders_enabled),
        sortOrder: updated.sort_order,
        ...computeMemberStats(updated.id, settings, todayKey),
      },
      token,
    });
  });

  app.patch('/api/settings', async (req, res) => {
    const current = getPublicSettings();
    const teamName =
      typeof req.body?.teamName === 'string' && req.body.teamName.trim()
        ? cleanText(req.body.teamName, 40)
        : current.teamName;
    const dsaTarget =
      req.body?.dsaTarget !== undefined
        ? clampInt(req.body.dsaTarget, 1, 50, current.dsaTarget)
        : current.dsaTarget;
    const jobsTarget =
      req.body?.jobsTarget !== undefined
        ? clampInt(req.body.jobsTarget, 1, 200, current.jobsTarget)
        : current.jobsTarget;

    const updates = [
      ['team_name', teamName],
      ['dsa_target', String(dsaTarget)],
      ['jobs_target', String(jobsTarget)],
    ];
    for (const [k, v] of updates) {
      db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, v]);
    }
    await db.persist();

    res.json({ settings: getPublicSettings() });
  });

  app.put('/api/logs/:memberId/:date', async (req, res) => {
    const { memberId, date } = req.params;
    if (!isValidDateKey(date)) {
      return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
    }
    const member = requireMemberAuth(req, res, memberId);
    if (!member) return;

    const existing =
      db.get('SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?', [memberId, date]) ||
      emptyDailyLog(memberId, date);

    const body = req.body || {};
    const now = new Date().toISOString();

    const next = {
      dsa_count:
        body.dsa_count !== undefined
          ? clampInt(body.dsa_count, 0, 100, existing.dsa_count)
          : existing.dsa_count,
      dsa_notes: body.dsa_notes !== undefined ? cleanText(body.dsa_notes, 2000) : existing.dsa_notes,
      projects_done:
        body.projects_done !== undefined ? cleanBoolInt(body.projects_done) : existing.projects_done,
      projects_minutes:
        body.projects_minutes !== undefined
          ? clampInt(body.projects_minutes, 0, 1440, existing.projects_minutes)
          : existing.projects_minutes,
      projects_notes:
        body.projects_notes !== undefined
          ? cleanText(body.projects_notes, 2000)
          : existing.projects_notes,
      jobs_count:
        body.jobs_count !== undefined
          ? clampInt(body.jobs_count, 0, 500, existing.jobs_count)
          : existing.jobs_count,
      jobs_notes:
        body.jobs_notes !== undefined ? cleanText(body.jobs_notes, 2000) : existing.jobs_notes,
      aptitude_done:
        body.aptitude_done !== undefined ? cleanBoolInt(body.aptitude_done) : existing.aptitude_done,
      aptitude_count:
        body.aptitude_count !== undefined
          ? clampInt(body.aptitude_count, 0, 500, existing.aptitude_count)
          : existing.aptitude_count,
      aptitude_notes:
        body.aptitude_notes !== undefined
          ? cleanText(body.aptitude_notes, 2000)
          : existing.aptitude_notes,
      communication_done:
        body.communication_done !== undefined
          ? cleanBoolInt(body.communication_done)
          : existing.communication_done,
      communication_minutes:
        body.communication_minutes !== undefined
          ? clampInt(body.communication_minutes, 0, 1440, existing.communication_minutes)
          : existing.communication_minutes,
      communication_notes:
        body.communication_notes !== undefined
          ? cleanText(body.communication_notes, 2000)
          : existing.communication_notes,
      core_done: body.core_done !== undefined ? cleanBoolInt(body.core_done) : existing.core_done,
      core_subjects:
        body.core_subjects !== undefined
          ? cleanText(body.core_subjects, 300)
          : existing.core_subjects,
      core_notes:
        body.core_notes !== undefined ? cleanText(body.core_notes, 2000) : existing.core_notes,
      system_design_done:
        body.system_design_done !== undefined
          ? cleanBoolInt(body.system_design_done)
          : existing.system_design_done,
      system_design_track:
        body.system_design_track !== undefined
          ? cleanText(body.system_design_track, 120)
          : existing.system_design_track,
      system_design_notes:
        body.system_design_notes !== undefined
          ? cleanText(body.system_design_notes, 2000)
          : existing.system_design_notes,
      daily_reflection:
        body.daily_reflection !== undefined
          ? cleanText(body.daily_reflection, 2000)
          : existing.daily_reflection,
    };

    db.run(
      `INSERT INTO daily_logs (
        member_id, log_date,
        dsa_count, dsa_notes,
        projects_done, projects_minutes, projects_notes,
        jobs_count, jobs_notes,
        aptitude_done, aptitude_count, aptitude_notes,
        communication_done, communication_minutes, communication_notes,
        core_done, core_subjects, core_notes,
        system_design_done, system_design_track, system_design_notes,
        daily_reflection, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(member_id, log_date) DO UPDATE SET
        dsa_count = excluded.dsa_count,
        dsa_notes = excluded.dsa_notes,
        projects_done = excluded.projects_done,
        projects_minutes = excluded.projects_minutes,
        projects_notes = excluded.projects_notes,
        jobs_count = excluded.jobs_count,
        jobs_notes = excluded.jobs_notes,
        aptitude_done = excluded.aptitude_done,
        aptitude_count = excluded.aptitude_count,
        aptitude_notes = excluded.aptitude_notes,
        communication_done = excluded.communication_done,
        communication_minutes = excluded.communication_minutes,
        communication_notes = excluded.communication_notes,
        core_done = excluded.core_done,
        core_subjects = excluded.core_subjects,
        core_notes = excluded.core_notes,
        system_design_done = excluded.system_design_done,
        system_design_track = excluded.system_design_track,
        system_design_notes = excluded.system_design_notes,
        daily_reflection = excluded.daily_reflection,
        updated_at = excluded.updated_at`,
      [
        memberId,
        date,
        next.dsa_count,
        next.dsa_notes,
        next.projects_done,
        next.projects_minutes,
        next.projects_notes,
        next.jobs_count,
        next.jobs_notes,
        next.aptitude_done,
        next.aptitude_count,
        next.aptitude_notes,
        next.communication_done,
        next.communication_minutes,
        next.communication_notes,
        next.core_done,
        next.core_subjects,
        next.core_notes,
        next.system_design_done,
        next.system_design_track,
        next.system_design_notes,
        next.daily_reflection,
        now,
      ]
    );
    await db.persist();

    const saved = db.get('SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?', [
      memberId,
      date,
    ]);
    const todayKey = isValidDateKey(req.query.today) ? req.query.today : localTodayKey();
    const settings = getPublicSettings();
    const stats = computeMemberStats(memberId, settings, todayKey);

    await maybeTriggerCongrats(memberId, date, saved, settings);

    res.json({ log: saved, stats });
  });

  app.get('/api/dsa', (req, res) => {
    const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : '';
    const date = isValidDateKey(req.query.date) ? req.query.date : '';
    const limit = clampInt(req.query.limit, 1, 500, 150);

    const conditions = [];
    const params = [];
    if (memberId) {
      conditions.push('member_id = ?');
      params.push(memberId);
    }
    if (date) {
      conditions.push('log_date = ?');
      params.push(date);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);

    const entries = db.all(
      `SELECT * FROM dsa_entries ${where} ORDER BY log_date DESC, id DESC LIMIT ?`,
      params
    );
    res.json({ entries });
  });

  app.post('/api/dsa', async (req, res) => {
    const memberId = cleanText(req.body?.memberId, 40);
    const date = isValidDateKey(req.body?.date) ? req.body.date : localTodayKey();
    const title = cleanText(req.body?.title, 200);
    if (!title) {
      return res.status(400).json({ error: 'Problem title is required' });
    }
    const member = requireMemberAuth(req, res, memberId);
    if (!member) return;

    const platform = DSA_PLATFORMS.includes(req.body?.platform) ? req.body.platform : 'LeetCode';
    const difficulty = DSA_DIFFICULTIES.includes(req.body?.difficulty)
      ? req.body.difficulty
      : 'Medium';
    const topic = cleanText(req.body?.topic, 100);
    const url = cleanText(req.body?.url, 500);
    const now = new Date().toISOString();

    const id = db.run(
      `INSERT INTO dsa_entries (member_id, log_date, title, platform, difficulty, topic, url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [memberId, date, title, platform, difficulty, topic, url, now]
    );

    if (req.body?.syncCount !== false) {
      const countRow = db.get(
        'SELECT COUNT(*) AS count FROM dsa_entries WHERE member_id = ? AND log_date = ?',
        [memberId, date]
      );
      const entryCount = countRow?.count || 0;
      const existingLog = db.get(
        'SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?',
        [memberId, date]
      );
      if (!existingLog) {
        db.run(
          'INSERT INTO daily_logs (member_id, log_date, dsa_count, updated_at) VALUES (?, ?, ?, ?)',
          [memberId, date, entryCount, now]
        );
      } else if (existingLog.dsa_count < entryCount) {
        db.run(
          'UPDATE daily_logs SET dsa_count = ?, updated_at = ? WHERE member_id = ? AND log_date = ?',
          [entryCount, now, memberId, date]
        );
      }
    }

    await db.persist();
    const entry = db.get('SELECT * FROM dsa_entries WHERE id = ?', [id]);
    const log =
      db.get('SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?', [memberId, date]) ||
      emptyDailyLog(memberId, date);

    await maybeTriggerCongrats(memberId, date, log, getPublicSettings());

    res.status(201).json({ entry, log });
  });

  app.delete('/api/dsa/:id', async (req, res) => {
    const id = clampInt(req.params.id, 1, 1_000_000_000, 0);
    const entry = db.get('SELECT * FROM dsa_entries WHERE id = ?', [id]);
    if (!entry) return res.status(404).json({ error: 'Entry not found' });
    const member = requireMemberAuth(req, res, entry.member_id);
    if (!member) return;

    db.run('DELETE FROM dsa_entries WHERE id = ?', [id]);
    await db.persist();
    res.json({ deleted: true, id });
  });

  app.get('/api/jobs', (req, res) => {
    const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : '';
    const date = isValidDateKey(req.query.date) ? req.query.date : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const limit = clampInt(req.query.limit, 1, 500, 200);

    const conditions = [];
    const params = [];
    if (memberId) {
      conditions.push('member_id = ?');
      params.push(memberId);
    }
    if (date) {
      conditions.push('log_date = ?');
      params.push(date);
    }
    if (status && JOB_STATUSES.includes(status)) {
      conditions.push('status = ?');
      params.push(status);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);

    const entries = db.all(
      `SELECT * FROM job_entries ${where} ORDER BY log_date DESC, id DESC LIMIT ?`,
      params
    );
    res.json({ entries });
  });

  app.post('/api/jobs', async (req, res) => {
    const memberId = cleanText(req.body?.memberId, 40);
    const date = isValidDateKey(req.body?.date) ? req.body.date : localTodayKey();
    const company = cleanText(req.body?.company, 150);
    if (!company) {
      return res.status(400).json({ error: 'Company name is required' });
    }
    const member = requireMemberAuth(req, res, memberId);
    if (!member) return;

    const role = cleanText(req.body?.role, 150);
    const status = JOB_STATUSES.includes(req.body?.status) ? req.body.status : 'Applied';
    const url = cleanText(req.body?.url, 500);
    const notes = cleanText(req.body?.notes, 500);
    const now = new Date().toISOString();

    const id = db.run(
      `INSERT INTO job_entries (member_id, log_date, company, role, status, url, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [memberId, date, company, role, status, url, notes, now]
    );

    if (req.body?.syncCount !== false) {
      const countRow = db.get(
        'SELECT COUNT(*) AS count FROM job_entries WHERE member_id = ? AND log_date = ?',
        [memberId, date]
      );
      const entryCount = countRow?.count || 0;
      const existingLog = db.get(
        'SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?',
        [memberId, date]
      );
      if (!existingLog) {
        db.run(
          'INSERT INTO daily_logs (member_id, log_date, jobs_count, updated_at) VALUES (?, ?, ?, ?)',
          [memberId, date, entryCount, now]
        );
      } else if (existingLog.jobs_count < entryCount) {
        db.run(
          'UPDATE daily_logs SET jobs_count = ?, updated_at = ? WHERE member_id = ? AND log_date = ?',
          [entryCount, now, memberId, date]
        );
      }
    }

    await db.persist();
    const entry = db.get('SELECT * FROM job_entries WHERE id = ?', [id]);
    const log =
      db.get('SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?', [memberId, date]) ||
      emptyDailyLog(memberId, date);

    await maybeTriggerCongrats(memberId, date, log, getPublicSettings());

    res.status(201).json({ entry, log });
  });

  app.patch('/api/jobs/:id', async (req, res) => {
    const id = clampInt(req.params.id, 1, 1_000_000_000, 0);
    const entry = db.get('SELECT * FROM job_entries WHERE id = ?', [id]);
    if (!entry) return res.status(404).json({ error: 'Job entry not found' });
    const member = requireMemberAuth(req, res, entry.member_id);
    if (!member) return;

    const status = JOB_STATUSES.includes(req.body?.status) ? req.body.status : entry.status;
    const company =
      typeof req.body?.company === 'string' && req.body.company.trim()
        ? cleanText(req.body.company, 150)
        : entry.company;
    const role = req.body?.role !== undefined ? cleanText(req.body.role, 150) : entry.role;
    const url = req.body?.url !== undefined ? cleanText(req.body.url, 500) : entry.url;
    const notes = req.body?.notes !== undefined ? cleanText(req.body.notes, 500) : entry.notes;

    db.run(
      'UPDATE job_entries SET company = ?, role = ?, status = ?, url = ?, notes = ? WHERE id = ?',
      [company, role, status, url, notes, id]
    );
    await db.persist();
    res.json({ entry: db.get('SELECT * FROM job_entries WHERE id = ?', [id]) });
  });

  app.delete('/api/jobs/:id', async (req, res) => {
    const id = clampInt(req.params.id, 1, 1_000_000_000, 0);
    const entry = db.get('SELECT * FROM job_entries WHERE id = ?', [id]);
    if (!entry) return res.status(404).json({ error: 'Job entry not found' });
    const member = requireMemberAuth(req, res, entry.member_id);
    if (!member) return;

    db.run('DELETE FROM job_entries WHERE id = ?', [id]);
    await db.persist();
    res.json({ deleted: true, id });
  });

  app.get('/api/projects', (req, res) => {
    const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : '';
    const projects = memberId
      ? db.all('SELECT * FROM projects WHERE member_id = ? ORDER BY updated_at DESC, id DESC', [
          memberId,
        ])
      : db.all('SELECT * FROM projects ORDER BY updated_at DESC, id DESC');
    res.json({ projects });
  });

  app.post('/api/projects', async (req, res) => {
    const memberId = cleanText(req.body?.memberId, 40);
    const title = cleanText(req.body?.title, 150);
    if (!title) {
      return res.status(400).json({ error: 'Project title is required' });
    }
    const member = requireMemberAuth(req, res, memberId);
    if (!member) return;

    const status = PROJECT_STATUSES.includes(req.body?.status)
      ? req.body.status
      : 'In Progress';
    const techStack = cleanText(req.body?.techStack, 200);
    const repoUrl = cleanText(req.body?.repoUrl, 500);
    const liveUrl = cleanText(req.body?.liveUrl, 500);
    const progress = clampInt(req.body?.progress, 0, 100, 0);
    const notes = cleanText(req.body?.notes, 1000);
    const now = new Date().toISOString();

    const id = db.run(
      `INSERT INTO projects (member_id, title, status, tech_stack, repo_url, live_url, progress, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [memberId, title, status, techStack, repoUrl, liveUrl, progress, notes, now]
    );
    await db.persist();
    res.status(201).json({ project: db.get('SELECT * FROM projects WHERE id = ?', [id]) });
  });

  app.patch('/api/projects/:id', async (req, res) => {
    const id = clampInt(req.params.id, 1, 1_000_000_000, 0);
    const existing = db.get('SELECT * FROM projects WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    const member = requireMemberAuth(req, res, existing.member_id);
    if (!member) return;

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? cleanText(req.body.title, 150)
        : existing.title;
    const status = PROJECT_STATUSES.includes(req.body?.status) ? req.body.status : existing.status;
    const techStack =
      req.body?.techStack !== undefined ? cleanText(req.body.techStack, 200) : existing.tech_stack;
    const repoUrl =
      req.body?.repoUrl !== undefined ? cleanText(req.body.repoUrl, 500) : existing.repo_url;
    const liveUrl =
      req.body?.liveUrl !== undefined ? cleanText(req.body.liveUrl, 500) : existing.live_url;
    const progress =
      req.body?.progress !== undefined
        ? clampInt(req.body.progress, 0, 100, existing.progress)
        : existing.progress;
    const notes = req.body?.notes !== undefined ? cleanText(req.body.notes, 1000) : existing.notes;
    const now = new Date().toISOString();

    db.run(
      `UPDATE projects SET title = ?, status = ?, tech_stack = ?, repo_url = ?, live_url = ?, progress = ?, notes = ?, updated_at = ? WHERE id = ?`,
      [title, status, techStack, repoUrl, liveUrl, progress, notes, now, id]
    );
    await db.persist();
    res.json({ project: db.get('SELECT * FROM projects WHERE id = ?', [id]) });
  });

  app.delete('/api/projects/:id', async (req, res) => {
    const id = clampInt(req.params.id, 1, 1_000_000_000, 0);
    const existing = db.get('SELECT * FROM projects WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    const member = requireMemberAuth(req, res, existing.member_id);
    if (!member) return;

    db.run('DELETE FROM projects WHERE id = ?', [id]);
    await db.persist();
    res.json({ deleted: true, id });
  });

  app.post('/api/members/:id/test-reminder', async (req, res) => {
    const member = requireMemberAuth(req, res, req.params.id);
    if (!member) return;

    if (!isValidEmailFormat(member.email)) {
      return res.status(400).json({ error: 'Save a valid email address for this profile first' });
    }
    if (!isMailerConfigured()) {
      return res.status(503).json({ error: 'EMAIL_WEBHOOK_URL is not configured on the server' });
    }

    const env = getEnvConfig();
    const { dateKey, timeKey } = getZonedDateAndTime(nowFn(), env.timeZone);
    const settings = getPublicSettings();
    const log =
      db.get('SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?', [member.id, dateKey]) ||
      emptyDailyLog(member.id, dateKey);
    const score = computeDailyScore(log, settings);
    const stats = computeMemberStats(member.id, settings, dateKey);
    const slot = score.completedCount === 7 ? CONGRATS_SLOT : inferReminderSlot(timeKey);

    const emailContent = buildReminderEmail({
      memberName: member.name,
      streak: stats.streak,
      log,
      settings,
      dateKey,
      slot,
      appUrl: env.appUrl,
      isTest: true,
    });

    try {
      await deliverEmail({
        to: member.email,
        ...emailContent,
      });
      return res.json({ sent: true, to: member.email, date: dateKey, slot });
    } catch (err) {
      return res.status(502).json({ error: err.message || 'Failed to send test email' });
    }
  });

  app.post('/api/reminders/run', async (req, res) => {
    const expectedSecret = getReminderSecret();
    if (!expectedSecret) {
      return res.status(503).json({ error: 'REMINDER_SECRET is not configured' });
    }

    const headerSecret = req.get('x-reminder-secret') || '';
    const authHeader = req.get('authorization') || '';
    const bearerSecret = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const providedSecret = headerSecret || bearerSecret;

    if (!secretsMatch(providedSecret, expectedSecret)) {
      return res.status(401).json({ error: 'Invalid reminder secret' });
    }

    if (!isMailerConfigured()) {
      return res.status(503).json({ error: 'EMAIL_WEBHOOK_URL is not configured' });
    }

    const env = getEnvConfig();
    const { dateKey, timeKey } = getZonedDateAndTime(nowFn(), env.timeZone);

    const requestedSlot =
      typeof req.body?.slot === 'string' && req.body.slot.trim()
        ? req.body.slot.trim()
        : typeof req.query?.slot === 'string' && req.query.slot.trim()
          ? req.query.slot.trim()
          : '';

    if (requestedSlot && !REMINDER_SLOTS.includes(requestedSlot)) {
      return res.status(400).json({
        error: `Invalid slot. Expected one of: ${REMINDER_SLOTS.join(', ')}`,
      });
    }

    const slot = requestedSlot || inferReminderSlot(timeKey);
    const settings = getPublicSettings();
    const members = db.all('SELECT * FROM members ORDER BY sort_order ASC, created_at ASC');
    const results = [];

    for (const member of members) {
      if (!isValidEmailFormat(member.email)) {
        results.push({ memberId: member.id, name: member.name, status: 'skipped', reason: 'no_email' });
        continue;
      }
      if (!member.reminders_enabled) {
        results.push({
          memberId: member.id,
          name: member.name,
          status: 'skipped',
          reason: 'reminders_disabled',
        });
        continue;
      }

      const log =
        db.get('SELECT * FROM daily_logs WHERE member_id = ? AND log_date = ?', [
          member.id,
          dateKey,
        ]) || emptyDailyLog(member.id, dateKey);
      const score = computeDailyScore(log, settings);
      const stats = computeMemberStats(member.id, settings, dateKey);

      const sentRows = db.all(
        'SELECT slot FROM reminder_sends WHERE member_id = ? AND log_date = ?',
        [member.id, dateKey]
      );
      const sentSet = new Set(sentRows.map((r) => r.slot));

      if (sentSet.has(CONGRATS_SLOT)) {
        results.push({
          memberId: member.id,
          name: member.name,
          status: 'skipped',
          reason: 'already_completed_today',
        });
        continue;
      }

      if (score.completedCount === 7) {
        const congratsEmail = buildReminderEmail({
          memberName: member.name,
          streak: stats.streak,
          log,
          settings,
          dateKey,
          slot: CONGRATS_SLOT,
          appUrl: env.appUrl,
        });
        try {
          await deliverEmail({ to: member.email, ...congratsEmail });
          db.run(
            'INSERT OR IGNORE INTO reminder_sends (member_id, log_date, slot, sent_at) VALUES (?, ?, ?, ?)',
            [member.id, dateKey, CONGRATS_SLOT, nowFn().toISOString()]
          );
          await db.persist();
          results.push({
            memberId: member.id,
            name: member.name,
            status: 'sent',
            slot: CONGRATS_SLOT,
          });
        } catch (err) {
          results.push({
            memberId: member.id,
            name: member.name,
            status: 'error',
            slot: CONGRATS_SLOT,
            error: err.message,
          });
        }
        continue;
      }

      if (sentSet.has(slot)) {
        results.push({
          memberId: member.id,
          name: member.name,
          status: 'skipped',
          reason: 'already_sent_slot',
        });
        continue;
      }

      const reminderEmail = buildReminderEmail({
        memberName: member.name,
        streak: stats.streak,
        log,
        settings,
        dateKey,
        slot,
        appUrl: env.appUrl,
      });

      try {
        await deliverEmail({ to: member.email, ...reminderEmail });
        db.run(
          'INSERT OR IGNORE INTO reminder_sends (member_id, log_date, slot, sent_at) VALUES (?, ?, ?, ?)',
          [member.id, dateKey, slot, nowFn().toISOString()]
        );
        await db.persist();
        results.push({ memberId: member.id, name: member.name, status: 'sent', slot });
      } catch (err) {
        results.push({
          memberId: member.id,
          name: member.name,
          status: 'error',
          slot,
          error: err.message,
        });
      }
    }

    return res.json({ date: dateKey, slot, results });
  });

  app.get('/api/export', (_req, res) => {
    const settings = getPublicSettings();
    const members = db
      .all(
        'SELECT id, name, avatar_color, email, reminders_enabled, sort_order, created_at FROM members ORDER BY sort_order ASC'
      )
      .map((m) => ({
        id: m.id,
        name: m.name,
        avatarColor: m.avatar_color,
        email: m.email || '',
        remindersEnabled: Boolean(m.reminders_enabled),
        sortOrder: m.sort_order,
        createdAt: m.created_at,
      }));
    const dailyLogs = db.all('SELECT * FROM daily_logs ORDER BY log_date DESC, member_id ASC');
    const dsaEntries = db.all('SELECT * FROM dsa_entries ORDER BY log_date DESC, id DESC');
    const jobEntries = db.all('SELECT * FROM job_entries ORDER BY log_date DESC, id DESC');
    const projects = db.all('SELECT * FROM projects ORDER BY updated_at DESC, id DESC');

    res.setHeader('Content-Disposition', 'attachment; filename="prepsquad-backup.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      settings,
      members,
      dailyLogs,
      dsaEntries,
      jobEntries,
      projects,
    });
  });

  return app;
}

import { computeDailyScore, DEFAULT_TARGETS, emptyDailyLog } from '../shared/prepPillars.js';

export const REMINDER_SLOTS = ['12:30', '17:00', '21:00', '23:30'];
export const CONGRATS_SLOT = 'congrats_7_7';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_APP_URL = 'https://placement-prep-tracker-production.up.railway.app';

const SLOT_MINUTES = {
  '12:30': 12 * 60 + 30,
  '17:00': 17 * 60,
  '21:00': 21 * 60,
  '23:30': 23 * 60 + 30,
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 254 && EMAIL_REGEX.test(value);
}

export function getReminderEnv(overrides = {}) {
  return {
    webhookUrl: (overrides.webhookUrl ?? process.env.EMAIL_WEBHOOK_URL ?? '').trim(),
    webhookSecret: overrides.webhookSecret ?? process.env.EMAIL_WEBHOOK_SECRET ?? '',
    appUrl: (overrides.appUrl ?? process.env.APP_URL ?? DEFAULT_APP_URL).trim() || DEFAULT_APP_URL,
    timeZone: (overrides.timeZone ?? process.env.REMINDER_TIMEZONE ?? DEFAULT_TIMEZONE).trim() || DEFAULT_TIMEZONE,
    senderName: overrides.senderName ?? 'PrepSquad',
  };
}

export function getZonedDateAndTime(now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  const hour = parts.hour === '24' ? '00' : parts.hour;
  const minute = parts.minute;
  const dateKey = `${parts.year}-${parts.month}-${parts.day}`;
  const timeKey = `${hour}:${minute}`;
  const minutesOfDay = Number(hour) * 60 + Number(minute);

  return { dateKey, timeKey, minutesOfDay };
}

export function inferReminderSlot(timeKey) {
  const [hh, mm] = String(timeKey || '12:30').split(':').map(Number);
  const currentMinutes = (Number.isFinite(hh) ? hh : 12) * 60 + (Number.isFinite(mm) ? mm : 30);

  let bestSlot = REMINDER_SLOTS[0];
  let bestDiff = Infinity;
  for (const slot of REMINDER_SLOTS) {
    const diff = Math.abs(currentMinutes - SLOT_MINUTES[slot]);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSlot = slot;
    }
  }
  return bestSlot;
}

export async function sendViaWebhook(payload, config) {
  if (!config?.webhookUrl) {
    const err = new Error('EMAIL_WEBHOOK_URL is not configured');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      signal: controller.signal,
      body: JSON.stringify({
        secret: config.webhookSecret || '',
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        senderName: config.senderName || 'PrepSquad',
      }),
    });

    const raw = await res.text();
    let parsed = null;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok || parsed?.ok !== true) {
      const detail = parsed?.error || raw.slice(0, 180) || `HTTP ${res.status}`;
      throw new Error(`Email webhook failed: ${detail}`);
    }

    return parsed;
  } finally {
    clearTimeout(timeout);
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function summarizeMemberDay(log, settings = DEFAULT_TARGETS) {
  const safeLog = log || emptyDailyLog();
  const dsaTarget = Math.max(1, Number(settings?.dsaTarget) || DEFAULT_TARGETS.dsaTarget);
  const jobsTarget = Math.max(1, Number(settings?.jobsTarget) || DEFAULT_TARGETS.jobsTarget);
  const score = computeDailyScore(safeLog, { dsaTarget, jobsTarget });

  const dsaCount = Number(safeLog.dsa_count) || 0;
  const jobsCount = Number(safeLog.jobs_count) || 0;

  const items = [
    {
      done: score.pillarsDone.dsa,
      doneText: `DSA: ${dsaCount}/${dsaTarget} solved`,
      pendingText: `DSA: ${dsaCount}/${dsaTarget} solved (${dsaTarget - dsaCount} left)`,
    },
    {
      done: score.pillarsDone.jobs,
      doneText: `Job Apply: ${jobsCount}/${jobsTarget} sent`,
      pendingText: `Job Apply: ${jobsCount}/${jobsTarget} sent (${jobsTarget - jobsCount} left)`,
    },
    {
      done: score.pillarsDone.projects,
      doneText: `Projects: Done${safeLog.projects_minutes ? ` (${safeLog.projects_minutes}m)` : ''}`,
      pendingText: 'Projects: Pending',
    },
    {
      done: score.pillarsDone.aptitude,
      doneText: `Logical Reasoning & Aptitude: Done${safeLog.aptitude_count ? ` (${safeLog.aptitude_count} Qs)` : ''}`,
      pendingText: 'Logical Reasoning & Aptitude: Pending',
    },
    {
      done: score.pillarsDone.communication,
      doneText: `Communication: Done${safeLog.communication_minutes ? ` (${safeLog.communication_minutes}m)` : ''}`,
      pendingText: 'Communication: Pending',
    },
    {
      done: score.pillarsDone.core,
      doneText: `Core Subjects: Done${safeLog.core_subjects ? ` (${safeLog.core_subjects})` : ''}`,
      pendingText: 'Core Subjects: Pending',
    },
    {
      done: score.pillarsDone.systemDesign,
      doneText: `System Design: Done${safeLog.system_design_track ? ` (${safeLog.system_design_track})` : ''}`,
      pendingText: 'System Design: Pending',
    },
  ];

  const remainingItems = items.filter((item) => !item.done).map((item) => item.pendingText);
  const doneItems = items.filter((item) => item.done).map((item) => item.doneText);

  return { score, remainingItems, doneItems };
}

function getSlotCopy({ slot, memberName, streak, score, remainingCount }) {
  const streakLine =
    streak > 0
      ? `Current streak: ${streak} day${streak === 1 ? '' : 's'}.`
      : 'Log your first pillar today to start a fresh streak.';

  switch (slot) {
    case CONGRATS_SLOT:
      return {
        badge: '7/7 COMPLETE',
        accent: '#10b981',
        subject: `7/7 crushed today, ${memberName}!`,
        heading: `Awesome job, ${memberName} — 7/7 done!`,
        intro: `You hit every single daily target today (${score.completedCount}/7). ${
          streak > 0
            ? `Your streak is now at ${streak} day${streak === 1 ? '' : 's'}.`
            : 'Great momentum!'
        } Reminders are paused for the rest of today — enjoy the win!`,
        ctaLabel: 'View Your Log',
      };
    case '12:30':
      return {
        badge: '12:30 PM · MIDDAY CHECK-IN',
        accent: '#4f46e5',
        subject: `Midday check-in: ${remainingCount} pillar${remainingCount === 1 ? '' : 's'} left today (${score.completedCount}/7)`,
        heading: `Hey ${memberName}, quick midday nudge`,
        intro: `Half the day is ahead — knocking out 1 or 2 targets right now builds easy momentum for the evening. ${streakLine}`,
        ctaLabel: 'Update Today’s Log',
      };
    case '17:00':
      return {
        badge: '5:00 PM · EVENING PUSH',
        accent: '#0284c7',
        subject: `5 PM push: ${remainingCount} target${remainingCount === 1 ? '' : 's'} left for today`,
        heading: `Evening push, ${memberName}`,
        intro: `You're at ${score.completedCount}/7 right now. Good window to clear the heavier pillars like DSA or Job Apply before tonight. ${streakLine}`,
        ctaLabel: 'Log Evening Progress',
      };
    case '21:00':
      return {
        badge: '9:00 PM · NIGHT WRAP-UP',
        accent: '#d97706',
        subject: `9 PM wrap-up: ${remainingCount} left before calling it a night`,
        heading: `Night wrap-up, ${memberName}`,
        intro: `You have ${remainingCount} pillar${remainingCount === 1 ? '' : 's'} remaining today. Take a focused sprint now to wrap them up before winding down. ${streakLine}`,
        ctaLabel: 'Finish Today’s Prep',
      };
    case '23:30':
    default:
      return {
        badge: '11:30 PM · LAST CALL',
        accent: '#dc2626',
        subject: `Last call (11:30 PM): ${remainingCount} left — 30 mins to midnight`,
        heading: `Final 30 minutes, ${memberName}!`,
        intro:
          streak > 0
            ? `Only 30 minutes left before midnight. Finish what you can and update your tracker now to protect your ${streak}-day streak!`
            : `Only 30 minutes left before midnight! Knock out what you can and log today's progress before the day resets.`,
        ctaLabel: 'Update Before Midnight',
      };
  }
}

export function buildReminderEmail({
  memberName,
  streak = 0,
  log,
  settings = DEFAULT_TARGETS,
  dateKey,
  slot,
  appUrl = DEFAULT_APP_URL,
  isTest = false,
}) {
  const { score, remainingItems, doneItems } = summarizeMemberDay(log, settings);
  const effectiveSlot = slot === CONGRATS_SLOT || score.completedCount === 7 ? CONGRATS_SLOT : slot;
  const copy = getSlotCopy({
    slot: effectiveSlot,
    memberName,
    streak,
    score,
    remainingCount: remainingItems.length,
  });

  const subject = isTest ? `[Test] ${copy.subject}` : copy.subject;

  const textLines = [];
  if (isTest) {
    textLines.push('[TEST EMAIL PREVIEW — Sent from PrepSquad Settings]');
    textLines.push('');
  }
  textLines.push(copy.heading);
  textLines.push(`Date: ${dateKey} · Progress: ${score.completedCount}/7`);
  textLines.push('');
  textLines.push(copy.intro);
  textLines.push('');

  if (remainingItems.length > 0) {
    textLines.push('Remaining today:');
    for (const item of remainingItems) {
      textLines.push(`- ${item}`);
    }
    textLines.push('');
  }

  if (doneItems.length > 0) {
    textLines.push('Completed today:');
    for (const item of doneItems) {
      textLines.push(`+ ${item}`);
    }
    textLines.push('');
  }

  textLines.push(`${copy.ctaLabel}: ${appUrl}`);

  const remainingHtml = remainingItems.length
    ? `
      <div style="margin:20px 0 0;padding:16px 18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#475569;margin-bottom:10px;">
          Remaining today (${remainingItems.length})
        </div>
        <ul style="margin:0;padding-left:18px;color:#0f172a;font-size:14px;line-height:1.7;">
          ${remainingItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const doneHtml = doneItems.length
    ? `
      <div style="margin:14px 0 0;padding:16px 18px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#047857;margin-bottom:10px;">
          Completed today (${doneItems.length})
        </div>
        <ul style="margin:0;padding-left:18px;color:#065f46;font-size:14px;line-height:1.7;">
          ${doneItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const testBanner = isTest
    ? `<div style="margin-bottom:14px;padding:8px 12px;border-radius:8px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:600;">Test preview triggered from Settings — future reminders use your live daily progress.</div>`
    : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px 12px;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e7;border-radius:20px;padding:28px;" cellspacing="0" cellpadding="0">
            <tr>
              <td>
                ${testBanner}
                <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${copy.accent}18;color:${copy.accent};font-size:11px;font-weight:700;letter-spacing:0.06em;">
                  ${escapeHtml(copy.badge)}
                </div>
                <h1 style="margin:14px 0 6px;font-size:22px;line-height:1.3;font-weight:800;color:#111827;">
                  ${escapeHtml(copy.heading)}
                </h1>
                <div style="font-size:13px;font-weight:600;color:#64748b;margin-bottom:14px;">
                  ${escapeHtml(dateKey)} · ${score.completedCount}/7 targets complete
                </div>
                <p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">
                  ${escapeHtml(copy.intro)}
                </p>
                ${remainingHtml}
                ${doneHtml}
                <div style="margin-top:24px;">
                  <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111827;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">
                    ${escapeHtml(copy.ctaLabel)}
                  </a>
                </div>
                <p style="margin:22px 0 0;font-size:12px;color:#94a3b8;">
                  PrepSquad personal reminder · Pauses automatically once you hit 7/7 for the day.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject,
    text: textLines.join('\n'),
    html,
  };
}

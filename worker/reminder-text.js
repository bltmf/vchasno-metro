import { escapeHtml } from './telegram.js';

function formatKyivClock(ms) {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

/** What the lead time counts down to: lobby closing, the walk inside a transfer hub, or the train. */
function anchorLabel(r) {
  if (r.lobbyCloses) return 'до закриття входу';
  if (r.boardStation !== r.fromName) return 'до початку переходу';
  return 'до посадки';
}

function tripDetails(r) {
  const lines = [];
  if (r.lobbyCloses) {
    lines.push(
      `Зайдіть на станцію <b>«${escapeHtml(r.fromName)}»</b> до <b>${formatKyivClock(
        r.anchorAtMs
      )}</b> — потім вхід зачинено.`
    );
  }
  if (r.boardStation !== r.fromName) {
    lines.push(
      `Перейдіть зі станції «${escapeHtml(r.fromName)}» на «${escapeHtml(r.boardStation)}».`
    );
  }
  lines.push(
    `Посадка на платформі <b>«${escapeHtml(r.boardStation)}»</b> о <b>${escapeHtml(r.boardTime)}</b>.`,
    `Маршрут: ${escapeHtml(r.fromName)} → ${escapeHtml(r.toName)} (прибуття о ${escapeHtml(
      r.arriveTime
    )}).`
  );
  return lines.join('\n');
}

export function formatFirstReminder(r) {
  return `⏰ <b>Час збиратися!</b>\nВиходити о <b>${formatKyivClock(r.mainAtMs)}</b>.\n${tripDetails(r)}`;
}

export function formatMainReminder(r) {
  return `🚇 <b>Час виходити!</b> (за ${r.leadMin} хв ${anchorLabel(r)})\n${tripDetails(r)}`;
}

export function formatConfirmation(r) {
  const lines = ['✅ <b>Нагадування встановлено</b>', tripDetails(r)];
  if (r.firstAtMs) {
    lines.push(`• <b>${formatKyivClock(r.firstAtMs)}</b> — час збиратися (+5 хв)`);
  }
  lines.push(
    `• <b>${formatKyivClock(r.mainAtMs)}</b> — час виходити (за ${r.leadMin} хв ${anchorLabel(r)})`
  );
  return lines.join('\n');
}

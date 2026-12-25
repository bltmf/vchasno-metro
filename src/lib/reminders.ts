import { getTg } from './telegram';

const API_URL = (
  (import.meta.env.VITE_REMINDER_API_URL as string | undefined)?.trim() ||
  'https://vchasno-reminders.timofey23092004.workers.dev'
).replace(/\/$/, '');

const STORAGE_KEY = 'vchasno_reminders';

export interface ActiveReminder {
  id: string;
  tripKey: string;
  leadMin: number;
  mainAtMs: number;
  firstAtMs: number | null;
}

export interface ReminderRequest {
  fromName: string;
  toName: string;
  /** Station the first train leaves from; differs from `fromName` when the trip starts with a walk */
  boardStation: string;
  boardTime: string;
  arriveTime: string;
  /** True when the lead time counts down to the 22:00 lobby closing */
  lobbyCloses: boolean;
  leadMin: number;
  firstAtMs: number | null;
  mainAtMs: number;
}

export type ReminderError = 'cannot_message' | 'too_many' | 'in_past' | 'unavailable';

export type CreateReminderResult = { ok: true; id: string } | { ok: false; error: ReminderError };

interface ApiResponse {
  ok?: boolean;
  id?: string;
  error?: string;
}

async function callApi(path: string, body: object): Promise<ApiResponse> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: getTg()?.initData ?? '', ...body }),
    });
    return (await res.json()) as ApiResponse;
  } catch {
    return { ok: false };
  }
}

function requestWriteAccess(): Promise<boolean> {
  return new Promise((resolve) => {
    const tg = getTg();
    if (!tg?.requestWriteAccess) {
      resolve(false);
      return;
    }
    try {
      tg.requestWriteAccess((granted) => resolve(granted));
    } catch {
      resolve(false);
    }
  });
}

/** Schedules a reminder, asking for permission to message the user when the bot has none. */
export async function createReminder(request: ReminderRequest): Promise<CreateReminderResult> {
  let res = await callApi('/api/reminders', request);
  if (res.error === 'cannot_message' && (await requestWriteAccess())) {
    res = await callApi('/api/reminders', request);
  }
  if (res.ok && res.id) return { ok: true, id: res.id };

  const known: ReminderError[] = ['cannot_message', 'too_many', 'in_past'];
  return { ok: false, error: known.find((e) => e === res.error) ?? 'unavailable' };
}

export async function cancelReminder(id: string): Promise<boolean> {
  return (await callApi('/api/reminders/cancel', { id })).ok === true;
}

export function loadReminders(): ActiveReminder[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as ActiveReminder[];
    return saved.filter((r) => r.mainAtMs > Date.now());
  } catch {
    return [];
  }
}

export function saveReminders(reminders: ActiveReminder[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders));
  } catch {
    // Storage may be unavailable in private mode
  }
}

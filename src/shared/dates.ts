import { formatDateCz } from './types';

export const MONTHS_CZ = [
  'Leden',
  'Únor',
  'Březen',
  'Duben',
  'Květen',
  'Červen',
  'Červenec',
  'Srpen',
  'Září',
  'Říjen',
  'Listopad',
  'Prosinec',
] as const;

export const WEEKDAYS_MON_FIRST = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'] as const;
export const WEEKDAYS_SUN_FIRST = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'] as const;
export const WEEKDAYS_LOWER = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'] as const;

export function toIsoDate(year: number, monthIndex: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthIndex, day));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDaysIso(baseIso: string, offset: number): string {
  const [y, m, d] = baseIso.slice(0, 10).split('-').map(Number);
  return toIsoDate(y, m - 1, d + offset);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}/.test(toIso)) return 0;
  const [y1, m1, d1] = fromIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = toIso.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function formatDayWithWeekday(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS_LOWER[dow]} ${formatDateCz(iso)}`;
}

export function buildMonthGrid(year: number, monthIndex: number): (string | null)[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toIsoDate(year, monthIndex, day));
  }
  return cells;
}

export function rangeHasBlockedNight(
  fromIso: string,
  toIso: string,
  blockedSet: ReadonlySet<string>
): boolean {
  if (blockedSet.size === 0 || !fromIso || !toIso || toIso <= fromIso) return false;
  let cur = fromIso;
  let guard = 0;
  while (cur < toIso && guard < 120) {
    if (blockedSet.has(cur)) return true;
    cur = addDaysIso(cur, 1);
    guard++;
  }
  return false;
}

export function formatGuestsCz(count: number): string {
  if (count === 1) return '1 osoba';
  if (count >= 2 && count <= 4) return `${count} osoby`;
  return `${count} osob`;
}

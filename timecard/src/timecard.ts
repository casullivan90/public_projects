/** Pageland Family Pharmacy time card rules. Pure functions, no browser APIs. */

export const DEFAULT_MANAGER = 'Karla';

/** Worked shifts scheduled at 9:00 are entered at 8:45 (15 minutes to open). */
export const WORKED_OPENING = '08:45';
/** Vacation and holiday use the scheduled start. */
export const SCHEDULED_OPENING = '09:00';

/** Unpaid lunch is the whole 1:30–2:00 window. A partial overlap is not deducted. */
export const LUNCH_START = 13 * 60 + 30;
export const LUNCH_END = 14 * 60;
export const LUNCH_MINUTES = 30;

export const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** The pharmacy is closed Sunday, so each pay week is Monday through Saturday. */
export const DAYS_PER_WEEK = DAY_NAMES.length;
export const DAY_COUNT = DAYS_PER_WEEK * 2;
const LEGACY_DAY_COUNT = 14;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export type DayKind = 'worked' | 'vacation' | 'holiday';
export type Step = 1 | 2 | 3 | 4;

export interface DayInput {
  kind: DayKind;
  in1: string | null;
  out1: string | null;
  notes: string;
}

export interface AppState {
  employeeName: string;
  managerName: string;
  weekStarting: string;
  days: DayInput[];
  includeSignatures: boolean;
  step: Step;
}

export interface Segment {
  inValue: string | null;
  outValue: string | null;
  inLabel: string;
  outLabel: string;
}

export interface DayComputation {
  kind: DayKind;
  totalHours: number;
  lunchDeducted: boolean;
  segments: [Segment, Segment];
  invalidReason: string | null;
  noteText: string;
  noteIsRed: boolean;
}

export interface PeriodDay {
  date: string;
  dayName: string;
  week: 1 | 2;
}

export interface ComputedDay extends DayComputation, PeriodDay {}

export interface ComputedCard {
  employeeName: string;
  managerName: string;
  weekStarting: string;
  days: ComputedDay[];
  week1Hours: number;
  week2Hours: number;
  grandHours: number;
  over80: boolean;
  includeSignatures: boolean;
}

export interface TimeChoice {
  value: string;
  label: string;
}

const blankSegment = (): Segment => ({
  inValue: null,
  outValue: null,
  inLabel: '',
  outLabel: '',
});

export function emptyDay(): DayInput {
  return {
    kind: 'worked',
    in1: null,
    out1: null,
    notes: '',
  };
}

export function emptyState(today: Date = new Date()): AppState {
  return {
    employeeName: '',
    managerName: DEFAULT_MANAGER,
    weekStarting: currentPayPeriodStart(today),
    days: Array.from({ length: DAY_COUNT }, () => emptyDay()),
    includeSignatures: true,
    step: 1,
  };
}

export function parseISODate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function formatISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return formatISODate(parseISODate(value)) === value;
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return formatISODate(date);
}

export function mondayOnOrBefore(iso: string): string {
  const date = parseISODate(iso);
  const weekday = date.getDay();
  const back = weekday === 0 ? 6 : weekday - 1;
  date.setDate(date.getDate() - back);
  return formatISODate(date);
}

export function mostRecentMonday(today: Date = new Date()): string {
  return mondayOnOrBefore(formatISODate(today));
}

/** First pay period starts Monday, December 14, 2026, then every 14 days. */
const PAY_PERIOD_ANCHOR_UTC = Date.UTC(2026, 11, 14);
const PAY_PERIOD_DAYS = 14;
const UTC_DAY_MS = 86_400_000;

/**
 * Monday that opens the pay period containing `today`.
 * Uses the local calendar date, then UTC day counts, so a daylight-saving
 * jump cannot move the result by a day.
 */
export function currentPayPeriodStart(today: Date = new Date()): string {
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const deltaDays = Math.round((todayUtc - PAY_PERIOD_ANCHOR_UTC) / UTC_DAY_MS);
  const periodIndex = Math.floor(deltaDays / PAY_PERIOD_DAYS);
  const startUtc = PAY_PERIOD_ANCHOR_UTC + periodIndex * PAY_PERIOD_DAYS * UTC_DAY_MS;
  const start = new Date(startUtc);
  const month = String(start.getUTCMonth() + 1).padStart(2, '0');
  const day = String(start.getUTCDate()).padStart(2, '0');
  return `${start.getUTCFullYear()}-${month}-${day}`;
}

/** Set Week Starting to the current pay period and leave the entered days as they are. */
export function withCurrentPayPeriod(state: AppState, today: Date = new Date()): AppState {
  return { ...state, weekStarting: currentPayPeriodStart(today) };
}

/** Add calendar days with UTC day counts so a daylight-saving change cannot skip a date. */
export function addCalendarDays(iso: string, days: number): string {
  if (!isISODate(iso)) return iso;
  const [year, month, day] = iso.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day) + days * UTC_DAY_MS);
  const nextMonth = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const nextDay = String(shifted.getUTCDate()).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${nextMonth}-${nextDay}`;
}

/** Move the Monday this card starts on by one 14-day pay period. Hours stay on the same weekday. */
export function shiftPayPeriod(state: AppState, direction: -1 | 1): AppState {
  const monday = isISODate(state.weekStarting) ? mondayOnOrBefore(state.weekStarting) : currentPayPeriodStart();
  return { ...state, weekStarting: addCalendarDays(monday, direction * PAY_PERIOD_DAYS) };
}

export function formatMDY(iso: string): string {
  const date = parseISODate(iso);
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

export function formatLong(iso: string): string {
  const date = parseISODate(iso);
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatMonthDay(iso: string): string {
  const date = parseISODate(iso);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function buildPayPeriod(weekStarting: string): PeriodDay[] {
  const monday = mondayOnOrBefore(weekStarting);
  const days: PeriodDay[] = [];
  for (const week of [1, 2] as const) {
    for (let day = 0; day < DAYS_PER_WEEK; day += 1) {
      days.push({
        date: addDays(monday, (week - 1) * 7 + day),
        dayName: DAY_NAMES[day],
        week,
      });
    }
  }
  return days;
}

export function normalizeTime(value: string | null | undefined): string | null {
  if (value == null) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function timeToMinutes(value: string | null | undefined): number | null {
  const time = normalizeTime(value);
  if (!time) return null;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function minutesToValue(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function minutesToLabel(minutes: number): string {
  const hour24 = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatTimeLabel(value: string | null | undefined): string {
  const minutes = timeToMinutes(value);
  return minutes == null ? '' : minutesToLabel(minutes);
}

/** Round half-up to two decimals. The small bias keeps values like 1.005 stable. */
export function roundHours(hours: number): number {
  if (!Number.isFinite(hours)) return 0;
  const sign = hours < 0 ? -1 : 1;
  const hundredths = Math.round(Math.abs(hours) * 100 + 1e-8);
  return (sign * hundredths) / 100;
}

export function formatHours(hours: number): string {
  return roundHours(hours).toFixed(2);
}

export function hoursFromMinutes(minutes: number): number {
  return Math.round((minutes * 100) / 60) / 100;
}

export function isOver80(hours: number): boolean {
  return roundHours(hours) > 80;
}

/** 7:00 AM through 8:00 PM, every 15 minutes. */
export function timeChoices(): TimeChoice[] {
  const choices: TimeChoice[] = [];
  for (let minutes = 7 * 60; minutes <= 20 * 60; minutes += 15) {
    choices.push({ value: minutesToValue(minutes), label: minutesToLabel(minutes) });
  }
  return choices;
}

export function coversFullLunch(start: number, end: number): boolean {
  return start <= LUNCH_START && end >= LUNCH_END;
}

function isDayKind(value: unknown): value is DayKind {
  return value === 'worked' || value === 'vacation' || value === 'holiday';
}

function savedNotes(source: Record<string, unknown>): string {
  if (typeof source.notes === 'string') return source.notes;
  if (source.note === 'sick') return 'Sick';
  if (source.note === 'off') return 'Off';
  if (source.note === 'other' && typeof source.otherText === 'string') return source.otherText;
  return '';
}

export function normalizeDay(input: unknown): DayInput {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const in1 = normalizeTime(typeof source.in1 === 'string' ? source.in1 : null);
  let out1 = normalizeTime(typeof source.out1 === 'string' ? source.out1 : null);
  if (source.manualSplit === true) {
    const out2 = normalizeTime(typeof source.out2 === 'string' ? source.out2 : null);
    if (out2) out1 = out2;
  }
  return {
    kind: isDayKind(source.kind) ? source.kind : 'worked',
    in1,
    out1,
    notes: savedNotes(source),
  };
}

/** Older cards stored Sunday. Those two rows are dropped and do not count. */
function workdaysFromSaved(rawDays: unknown[]): unknown[] {
  if (rawDays.length >= LEGACY_DAY_COUNT) {
    return [...rawDays.slice(0, DAYS_PER_WEEK), ...rawDays.slice(7, 7 + DAYS_PER_WEEK)];
  }
  return rawDays;
}

export function normalizeState(input: unknown, today: Date = new Date()): AppState | null {
  if (!input || typeof input !== 'object') return null;
  const source = input as Partial<AppState>;
  const fresh = emptyState(today);
  const rawDays = workdaysFromSaved(Array.isArray(source.days) ? source.days : []);
  const days = Array.from({ length: DAY_COUNT }, (_, index) => normalizeDay(rawDays[index]));
  const step = source.step;
  const week = typeof source.weekStarting === 'string' && isISODate(source.weekStarting)
    ? mondayOnOrBefore(source.weekStarting)
    : fresh.weekStarting;
  return {
    employeeName: typeof source.employeeName === 'string' ? source.employeeName : '',
    managerName: typeof source.managerName === 'string' ? source.managerName : DEFAULT_MANAGER,
    weekStarting: week,
    days,
    includeSignatures: typeof source.includeSignatures === 'boolean' ? source.includeSignatures : true,
    step: step === 1 || step === 2 || step === 3 || step === 4 ? step : 1,
  };
}

export function rememberName(existing: string[], name: string): string[] {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return existing;
  const rest = existing.filter((item) => item.toLowerCase() !== clean.toLowerCase());
  return [clean, ...rest].slice(0, 8);
}

export function dayHasTime(day: DayInput): boolean {
  const current = normalizeDay(day);
  return current.in1 != null || current.out1 != null;
}

export function dayNeedsClear(day: DayInput): boolean {
  const current = normalizeDay(day);
  return current.kind !== 'worked' || current.in1 != null || current.out1 != null || current.notes.trim() !== '';
}

/**
 * Vacation and holiday do not get the 15-minute opening.
 * 8:45 becomes 9:00 when leaving "Worked", and 9:00 becomes 8:45 when returning.
 */
export function convertOpeningTime(start: string | null, from: DayKind, to: DayKind): string | null {
  const time = normalizeTime(start);
  if (!time) return null;
  const fromLeave = from !== 'worked';
  const toLeave = to !== 'worked';
  if (!fromLeave && toLeave && time === WORKED_OPENING) return SCHEDULED_OPENING;
  if (fromLeave && !toLeave && time === SCHEDULED_OPENING) return WORKED_OPENING;
  return time;
}

export function applyDayKind(input: DayInput, kind: DayKind): DayInput {
  const day = normalizeDay(input);
  if (day.kind === kind) return day;
  return {
    ...day,
    kind,
    in1: convertOpeningTime(day.in1, day.kind, kind),
  };
}

/** Vacation and Holiday toggle. Pressing the one that is already on returns to a worked day. */
export function toggleLeave(input: DayInput, kind: 'vacation' | 'holiday'): DayInput {
  const day = normalizeDay(input);
  return applyDayKind(day, day.kind === kind ? 'worked' : kind);
}

export function noteForPrint(day: DayInput): { text: string; red: boolean } {
  const extra = day.notes.trim();
  if (day.kind === 'vacation') {
    return { text: extra ? `Vacation — ${extra}` : 'Vacation', red: true };
  }
  if (day.kind === 'holiday') {
    return { text: extra ? `Holiday Pay — ${extra}` : 'Holiday Pay', red: false };
  }
  return { text: extra, red: false };
}

function segmentFrom(inMin: number | null, outMin: number | null): Segment {
  return {
    inValue: inMin == null ? null : minutesToValue(inMin),
    outValue: outMin == null ? null : minutesToValue(outMin),
    inLabel: inMin == null ? '' : minutesToLabel(inMin),
    outLabel: outMin == null ? '' : minutesToLabel(outMin),
  };
}

function positiveSegment(inMin: number, outMin: number): Segment {
  if (outMin <= inMin) return blankSegment();
  return segmentFrom(inMin, outMin);
}

export function computeDay(input: DayInput): DayComputation {
  const day = normalizeDay(input);
  const printed = noteForPrint(day);
  const base = {
    kind: day.kind,
    noteText: printed.text,
    noteIsRed: printed.red,
  };

  const start = timeToMinutes(day.in1);
  const end = timeToMinutes(day.out1);
  if (start == null && end == null) {
    return {
      ...base,
      totalHours: 0,
      lunchDeducted: false,
      segments: [blankSegment(), blankSegment()],
      invalidReason: null,
    };
  }
  if (start == null || end == null) {
    return {
      ...base,
      totalHours: 0,
      lunchDeducted: false,
      segments: [segmentFrom(start, end), blankSegment()],
      invalidReason: 'Add both a start and an end.',
    };
  }
  if (end <= start) {
    return {
      ...base,
      totalHours: 0,
      lunchDeducted: false,
      segments: [segmentFrom(start, end), blankSegment()],
      invalidReason: 'The end time has to be later than the start time.',
    };
  }

  const lunch = coversFullLunch(start, end);
  const minutes = end - start - (lunch ? LUNCH_MINUTES : 0);
  const segments: [Segment, Segment] = lunch
    ? [positiveSegment(start, LUNCH_START), positiveSegment(LUNCH_END, end)]
    : [positiveSegment(start, end), blankSegment()];
  return {
    ...base,
    totalHours: hoursFromMinutes(minutes),
    lunchDeducted: lunch,
    segments,
    invalidReason: null,
  };
}

export function computeCard(card: Pick<AppState, 'employeeName' | 'managerName' | 'weekStarting' | 'days' | 'includeSignatures'>): ComputedCard {
  const weekStarting = isISODate(card.weekStarting) ? mondayOnOrBefore(card.weekStarting) : currentPayPeriodStart();
  const period = buildPayPeriod(weekStarting);
  const days = period.map((meta, index) => ({
    ...computeDay(card.days[index] ?? emptyDay()),
    ...meta,
  }));
  const week1Cents = days.slice(0, DAYS_PER_WEEK).reduce((sum, day) => sum + Math.round(day.totalHours * 100), 0);
  const week2Cents = days.slice(DAYS_PER_WEEK).reduce((sum, day) => sum + Math.round(day.totalHours * 100), 0);
  const week1Hours = week1Cents / 100;
  const week2Hours = week2Cents / 100;
  const grandHours = (week1Cents + week2Cents) / 100;
  return {
    employeeName: card.employeeName,
    managerName: card.managerName,
    weekStarting,
    days,
    week1Hours,
    week2Hours,
    grandHours,
    over80: isOver80(grandHours),
    includeSignatures: card.includeSignatures,
  };
}

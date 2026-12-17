import './styles.css';
import {
  addDays,
  computeCard,
  emptyDay,
  emptyState,
  formatLong,
  isISODate,
  mondayOnOrBefore,
  withCurrentPayPeriod,
  normalizeState,
  normalizeTime,
  rememberName,
  shiftPayPeriod,
  toggleLeave,
  type AppState,
  type DayInput,
  type Step,
} from './timecard';
import { renderApp, renderSheet } from './render';

const DRAFT_KEY = 'pfp-timecard-v1';
const NAMES_KEY = 'pfp-recent-names-v1';

const appRoot = document.querySelector<HTMLElement>('#app');
const printRootEl = document.querySelector<HTMLElement>('#print-root');

if (!appRoot || !printRootEl) {
  throw new Error('The time card page is missing its root.');
}

const app: HTMLElement = appRoot;
const printRoot: HTMLElement = printRootEl;

let state: AppState = loadDraft() ?? emptyState();
let recentNames = loadNames();
let resetOpen = false;
let weekNotice = '';
let scrollTopNext = false;

function loadDraft(): AppState | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return normalizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveDraft(): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ version: 1, ...state }));
  } catch {
    // The card still works for this visit if storage is blocked.
  }
}

function loadNames(): string[] {
  try {
    const raw = localStorage.getItem(NAMES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function saveNames(): void {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(recentNames));
  } catch {
    // Recent names are a convenience.
  }
}

function syncTextFields(): void {
  const employee = document.getElementById('employee-name');
  const manager = document.getElementById('manager-name');
  if (employee instanceof HTMLInputElement) state = { ...state, employeeName: employee.value };
  if (manager instanceof HTMLInputElement) state = { ...state, managerName: manager.value };
  const days = state.days.slice();
  let changed = false;
  document.querySelectorAll<HTMLInputElement>('[data-notes]').forEach((field) => {
    const index = Number(field.dataset.day);
    if (!days[index]) return;
    if (days[index].notes !== field.value) {
      days[index] = { ...days[index], notes: field.value };
      changed = true;
    }
  });
  if (changed) state = { ...state, days };
}

function fitPreview(): void {
  const frame = printRoot.querySelector<HTMLElement>('[data-sheet-frame]');
  const sheet = printRoot.querySelector<HTMLElement>('[data-sheet]');
  if (!frame || !sheet || state.step !== 4) return;
  sheet.style.transform = 'none';
  const scale = Math.min(1, frame.clientWidth / sheet.offsetWidth);
  sheet.style.transformOrigin = 'top left';
  sheet.style.transform = scale < 1 ? `scale(${scale})` : 'none';
  frame.style.height = scale < 1 ? `${sheet.offsetHeight * scale}px` : 'auto';
}

function draw(): void {
  const scrollY = scrollTopNext ? 0 : window.scrollY;
  const active = document.activeElement;
  const activeId = active instanceof HTMLElement ? active.id : '';
  let selection: [number, number] | null = null;
  if (active instanceof HTMLInputElement && (active.type === 'text' || active.type === 'search')) {
    selection = [active.selectionStart ?? 0, active.selectionEnd ?? 0];
  }
  const card = computeCard(state);
  app.innerHTML = renderApp(state, card, { recentNames, resetOpen, weekNotice });
  printRoot.innerHTML = renderSheet(state, card);
  printRoot.classList.toggle('is-preview', state.step === 4);
  printRoot.setAttribute('aria-hidden', state.step === 4 ? 'false' : 'true');
  document.body.classList.toggle('on-print-step', state.step === 4);
  if (!scrollTopNext && activeId) {
    const next = document.getElementById(activeId);
    if (next instanceof HTMLElement) {
      next.focus({ preventScroll: true });
      if (selection && next instanceof HTMLInputElement) {
        next.setSelectionRange(selection[0], selection[1]);
      }
    }
  }
  window.scrollTo(0, scrollY);
  scrollTopNext = false;
  saveDraft();
  fitPreview();
}

function rememberCurrentName(): void {
  recentNames = rememberName(recentNames, state.employeeName);
  saveNames();
}

function goTo(step: Step): void {
  syncTextFields();
  if (state.step === 1 || step === 1) rememberCurrentName();
  state = { ...state, step };
  scrollTopNext = true;
  draw();
}

function updateDay(index: number, recipe: (day: DayInput) => DayInput): void {
  if (!state.days[index]) return;
  const days = state.days.slice();
  days[index] = recipe(days[index]);
  state = { ...state, days };
  draw();
}

function onClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const control = target.closest<HTMLElement>('[data-action]');
  if (!control || !app.contains(control)) return;
  syncTextFields();
  const action = control.dataset.action;
  const index = control.dataset.day == null ? null : Number(control.dataset.day);

  if (action === 'goto') {
    const step = Number(control.dataset.step);
    if (step === 1 || step === 2 || step === 3 || step === 4) goTo(step);
    return;
  }
  if (action === 'next') {
    goTo((Math.min(4, state.step + 1) as Step));
    return;
  }
  if (action === 'back') {
    goTo((Math.max(1, state.step - 1) as Step));
    return;
  }
  if (action === 'earlier-week' || action === 'later-week') {
    const monday = mondayOnOrBefore(state.weekStarting);
    weekNotice = '';
    state = { ...state, weekStarting: addDays(monday, action === 'earlier-week' ? -7 : 7) };
    draw();
    return;
  }
  if (action === 'current-period') {
    weekNotice = '';
    state = withCurrentPayPeriod(state);
    draw();
    return;
  }
  if (action === 'prev-period' || action === 'next-period') {
    weekNotice = '';
    state = shiftPayPeriod(state, action === 'prev-period' ? -1 : 1);
    draw();
    return;
  }
  if (action === 'use-name') {
    const name = recentNames[Number(control.dataset.nameIndex)] ?? '';
    state = { ...state, employeeName: name };
    draw();
    document.getElementById('employee-name')?.focus();
    return;
  }
  if (action === 'kind' && index != null) {
    const kind = control.dataset.kind;
    if (kind === 'vacation' || kind === 'holiday') {
      updateDay(index, (day) => toggleLeave(day, kind));
    }
    return;
  }
  if (action === 'clear-day' && index != null) {
    updateDay(index, () => emptyDay());
    return;
  }
  if (action === 'print') {
    draw();
    window.print();
    return;
  }
  if (action === 'reset-ask') {
    resetOpen = true;
    draw();
    return;
  }
  if (action === 'reset-no') {
    resetOpen = false;
    draw();
    return;
  }
  if (action === 'reset-yes') {
    state = emptyState();
    resetOpen = false;
    weekNotice = '';
    scrollTopNext = true;
    draw();
  }
}

function onChange(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !app.contains(target)) return;

  if (target instanceof HTMLInputElement && target.id === 'week-date') {
    if (!isISODate(target.value)) return;
    const monday = mondayOnOrBefore(target.value);
    weekNotice = monday === target.value
      ? ''
      : `Pay weeks start on a Monday, so this was moved to ${formatLong(monday)}.`;
    state = { ...state, weekStarting: monday };
    draw();
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.timeField && target.dataset.day != null) {
    const field = target.dataset.timeField;
    const index = Number(target.dataset.day);
    const value = normalizeTime(target.value);
    updateDay(index, (day) => {
      if (field !== 'in1' && field !== 'out1') return day;
      return { ...day, [field]: value };
    });
  }
}

app.addEventListener('click', onClick);
app.addEventListener('change', onChange);
app.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === 'employee-name') state = { ...state, employeeName: target.value };
  if (target.id === 'manager-name') state = { ...state, managerName: target.value };
  if (target.dataset.notes != null && target.dataset.day != null) {
    const index = Number(target.dataset.day);
    const days = state.days.slice();
    if (!days[index]) return;
    days[index] = { ...days[index], notes: target.value };
    state = { ...state, days };
  }
  saveDraft();
});

window.addEventListener('resize', fitPreview);
window.addEventListener('beforeprint', () => {
  syncTextFields();
  printRoot.innerHTML = renderSheet(state, computeCard(state));
  printRoot.classList.add('is-preview');
});
window.addEventListener('afterprint', () => {
  printRoot.classList.toggle('is-preview', state.step === 4);
  fitPreview();
});

draw();

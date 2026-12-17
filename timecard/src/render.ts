import {
  computeDay,
  dayHasTime,
  dayNeedsClear,
  DAYS_PER_WEEK,
  formatHours,
  formatLong,
  formatMDY,
  formatMonthDay,
  timeChoices,
  type AppState,
  type ComputedCard,
  type ComputedDay,
  type DayInput,
} from './timecard';

const CHOICES = timeChoices();

export interface RenderOptions {
  recentNames: string[];
  resetOpen: boolean;
  weekNotice: string;
}

export function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function timeField(index: number, field: string, label: string, value: string | null): string {
  const selected = value ?? '';
  const known = new Set(CHOICES.map((choice) => choice.value));
  const options = ['<option value="">Choose</option>'];
  if (selected && !known.has(selected)) {
    options.push(`<option value="${esc(selected)}" selected>${esc(selected)}</option>`);
  }
  for (const choice of CHOICES) {
    const on = choice.value === selected ? ' selected' : '';
    options.push(`<option value="${choice.value}"${on}>${choice.label}</option>`);
  }
  const id = `day-${index}-${field}`;
  return `<label class="time" for="${id}">
    <span>${label}</span>
    <select id="${id}" data-day="${index}" data-time-field="${field}">${options.join('')}</select>
  </label>`;
}

function hoursLabel(day: DayInput, computed: ComputedDay | ReturnType<typeof computeDay>): string {
  if (!dayHasTime(day) && computed.totalHours === 0) {
    if (day.kind === 'vacation') return 'Vacation';
    if (day.kind === 'holiday') return 'Holiday';
    return 'Not worked';
  }
  return `${formatHours(computed.totalHours)} hours`;
}

function leaveButton(index: number, kind: 'vacation' | 'holiday', label: string, on: boolean): string {
  return `<button type="button" class="kind ${kind}${on ? ' is-on' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-action="kind" data-day="${index}" data-kind="${kind}" data-testid="day-${index}-kind-${kind}">${label}</button>`;
}

export function renderDay(day: DayInput, computed: ComputedDay | ReturnType<typeof computeDay>, index: number, meta: { date: string; dayName: string }): string {
  const error = computed.invalidReason ? `<p class="day-error">${esc(computed.invalidReason)}</p>` : '';
  const hoursClass = day.kind === 'vacation' && computed.totalHours > 0 ? ' day-hours vacation' : ' day-hours';
  const clear = dayNeedsClear(day)
    ? `<button type="button" class="clear-day" data-action="clear-day" data-day="${index}">Clear day</button>`
    : '';

  return `<article class="day kind-${day.kind}${dayHasTime(day) ? ' has-time' : ''}" id="day-${index}" data-testid="day-${index}">
    <header class="day-head">
      <div>
        <h3>${meta.dayName}</h3>
        <p>${formatMonthDay(meta.date)}</p>
      </div>
      <p class="${hoursClass.trim()}" data-testid="day-${index}-hours">${hoursLabel(day, computed)}</p>
    </header>
    <div class="day-entry">
      ${timeField(index, 'in1', 'Start', day.in1)}
      ${timeField(index, 'out1', 'End', day.out1)}
      <div class="leave" role="group" aria-label="${esc(meta.dayName)} pay type">
        ${leaveButton(index, 'vacation', 'Vacation', day.kind === 'vacation')}
        ${leaveButton(index, 'holiday', 'Holiday', day.kind === 'holiday')}
      </div>
      <label class="note-field" for="day-${index}-notes">
        <span>Notes</span>
        <input id="day-${index}-notes" data-day="${index}" data-notes maxlength="42" value="${esc(day.notes)}" placeholder="Optional" />
      </label>
      ${clear}
    </div>
    ${error}
  </article>`;
}

function stepButton(step: AppState['step'], current: AppState['step'], label: string): string {
  const state = step === current ? ' is-current' : step < current ? ' is-done' : '';
  return `<button type="button" class="step${state}" data-action="goto" data-step="${step}" aria-current="${step === current ? 'step' : 'false'}">${label}</button>`;
}

function banner(card: ComputedCard): string {
  if (!card.over80) return '';
  return `<div class="banner" role="alert">
    <p><strong>These two weeks are over 80 hours (${formatHours(card.grandHours)}).</strong> Please look over each day. You can still print this card.</p>
  </div>`;
}

function renderStep1(state: AppState, options: RenderOptions): string {
  const chips = options.recentNames.length
    ? `<div class="chips" role="group" aria-label="Recent names">
        <p class="field-label">Tap a name you used before</p>
        ${options.recentNames.map((name, index) => `<button type="button" class="chip" data-action="use-name" data-name-index="${index}">${esc(name)}</button>`).join('')}
      </div>`
    : '';
  return `<section class="panel">
    <p class="eyebrow">Step 1 of 4</p>
    <h1>Who is this time card for?</h1>
    <label class="stack" for="employee-name">Employee name
      <input id="employee-name" data-testid="employee-name" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Type the name" value="${esc(state.employeeName)}" />
    </label>
    ${chips}
    <label class="stack" for="manager-name">Manager name
      <input id="manager-name" data-testid="manager-name" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Type the name" value="${esc(state.managerName)}" />
    </label>
    <div class="actions">
      <button type="button" class="primary" data-action="next">Next: Choose the weeks</button>
    </div>
  </section>`;
}

function renderStep2(state: AppState, card: ComputedCard, options: RenderOptions): string {
  const end = card.days[card.days.length - 1]?.date ?? state.weekStarting;
  const week2 = card.days[DAYS_PER_WEEK]?.date ?? state.weekStarting;
  const notice = options.weekNotice ? `<p class="hint notice">${esc(options.weekNotice)}</p>` : '';
  const hasHours = state.days.some((day) => dayHasTime(day));
  const keep = hasHours
    ? '<p class="hint">If you change the week, the hours stay on the same weekday. Wednesday hours stay on Wednesday.</p>'
    : '';
  return `<section class="panel">
    <p class="eyebrow">Step 2 of 4</p>
    <h1>Which two weeks?</h1>
    <p class="lead">A time card covers two weeks, Monday through Saturday. It always starts on a Monday.</p>
    <p class="range" data-testid="pay-period">${formatLong(card.weekStarting)} through ${formatLong(end)}</p>
    <p class="hint">Week 2 starts ${formatLong(week2)}.</p>
    <div class="week-nav">
      <button type="button" class="secondary" data-action="earlier-week">Earlier week</button>
      <button type="button" class="secondary" data-action="later-week">Later week</button>
    </div>
    <label class="stack" for="week-date">Or pick a date. We will move it to that week's Monday.
      <input id="week-date" data-testid="week-date" type="date" value="${esc(card.weekStarting)}" />
    </label>
    <div class="period-nav">
      <button type="button" class="secondary" data-action="prev-period" data-testid="prev-period">&lt; Prev</button>
      <button type="button" class="secondary current-period" data-action="current-period" data-testid="current-period">Current Pay Period</button>
      <button type="button" class="secondary" data-action="next-period" data-testid="next-period">Next &gt;</button>
    </div>
    ${notice}
    ${keep}
    <div class="actions">
      <button type="button" class="secondary" data-action="back">Back</button>
      <button type="button" class="primary" data-action="next">Next: Enter hours</button>
    </div>
  </section>`;
}

function renderStep3(state: AppState, card: ComputedCard): string {
  const week1 = card.days.slice(0, DAYS_PER_WEEK).map((meta, index) => renderDay(state.days[index], meta, index, meta)).join('');
  const week2 = card.days.slice(DAYS_PER_WEEK).map((meta, index) => renderDay(state.days[index + DAYS_PER_WEEK], meta, index + DAYS_PER_WEEK, meta)).join('');
  const who = state.employeeName.trim()
    ? `<p class="who-line">Employee: <strong>${esc(state.employeeName.trim())}</strong></p>`
    : '<p class="who-line">No employee name yet. <button type="button" class="link" data-action="goto" data-step="1">Add the name</button></p>';
  return `<section class="panel days-panel">
    <p class="eyebrow">Step 3 of 4</p>
    <h1>Enter the days worked</h1>
    ${who}
    <p class="range">${formatLong(card.weekStarting)} through ${formatLong(card.days[card.days.length - 1].date)}</p>
    ${banner(card)}
    <div class="rule">
      <p>Pick a start and an end. For a worked day that starts at 9:00, choose 8:45. Vacation and Holiday stay at 9:00. If the shift covers 1:30 to 2:00, 30 minutes comes out.</p>
    </div>
    <div class="jumps">
      <a class="jump" href="#week-1">Week 1</a>
      <a class="jump" href="#week-2">Week 2</a>
    </div>
    <section class="week" id="week-1">
      <header class="week-band">
        <h2>Week 1</h2>
        <p>${formatLong(card.days[0].date)} through ${formatLong(card.days[DAYS_PER_WEEK - 1].date)}</p>
      </header>
      ${week1}
      <p class="week-total" data-testid="week1-total">Total hours this week: <strong>${formatHours(card.week1Hours)}</strong></p>
    </section>
    <section class="week week-split" id="week-2">
      <header class="week-band week-band-next">
        <h2>Week 2</h2>
        <p>${formatLong(card.days[DAYS_PER_WEEK].date)} through ${formatLong(card.days[card.days.length - 1].date)}</p>
      </header>
      ${week2}
      <p class="week-total" data-testid="week2-total">Total hours this week: <strong>${formatHours(card.week2Hours)}</strong></p>
    </section>
    <div class="actions in-flow">
      <button type="button" class="secondary" data-action="back">Back</button>
    </div>
    ${totalBar(card)}
  </section>`;
}

function totalBar(card: ComputedCard): string {
  const next = '<button type="button" class="primary" data-action="next">Check and print</button>';
  if (card.over80) {
    return `<div class="totalbar warn" aria-live="polite">
      <div class="totalbar-alert">
        <svg class="warn-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path fill="currentColor" d="M1 21h22L12 2 1 21z"/>
          <path class="warn-mark" d="M13 18h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
        </svg>
        <p class="totalbar-alert-text" data-testid="grand-total">Over 80 hours: ${formatHours(card.grandHours)} hours entered. Max is 80 per paycheck.</p>
      </div>
      ${next}
    </div>`;
  }
  return `<div class="totalbar" aria-live="polite">
    <div class="totalbar-copy">
      <p class="totalbar-kicker">Two-week total</p>
      <p class="totalbar-num" data-testid="grand-total">${formatHours(card.grandHours)} hours</p>
    </div>
    ${next}
    <p class="totalbar-sub">Week 1: ${formatHours(card.week1Hours)} · Week 2: ${formatHours(card.week2Hours)}</p>
  </div>`;
}

function renderStep4(state: AppState, card: ComputedCard): string {
  const missingName = state.employeeName.trim()
    ? ''
    : '<p class="hint notice">Add the employee name so it shows on the card. You can still print.</p>';
  const invalid = card.days.some((day) => day.invalidReason)
    ? '<p class="hint notice">Some days are missing a time. Those days count as 0 hours.</p>'
    : '';
  return `<section class="panel">
    <p class="eyebrow">Step 4 of 4</p>
    <h1>Check and print</h1>
    <p class="lead">Look over the card, then print it.</p>
    ${banner(card)}
    ${missingName}
    ${invalid}
    <div class="actions">
      <button type="button" class="secondary" data-action="back">Back to the days</button>
      <button type="button" class="primary print-button" data-action="print" data-testid="print-button">Print Time Card</button>
    </div>
    <p class="hint">In the print window, pick Save as PDF (or Microsoft Print to PDF) if you want a file instead of paper.</p>
    <h2 class="preview-title">This is the page that will print</h2>
  </section>`;
}

function resetModal(): string {
  return `<div class="modal-back" role="dialog" aria-modal="true" aria-labelledby="reset-title">
    <div class="modal">
      <h2 id="reset-title">Start a new time card?</h2>
      <p>This clears the employee and the hours. The manager name goes back to Karla. Names you have used stay on this device.</p>
      <div class="actions">
        <button type="button" class="primary" data-action="reset-no">Keep this card</button>
        <button type="button" class="danger" data-action="reset-yes">Yes, start new</button>
      </div>
    </div>
  </div>`;
}

export function renderApp(state: AppState, card: ComputedCard, options: RenderOptions): string {
  let body = '';
  if (state.step === 1) body = renderStep1(state, options);
  else if (state.step === 2) body = renderStep2(state, card, options);
  else if (state.step === 3) body = renderStep3(state, card);
  else body = renderStep4(state, card);

  return `<a class="skip" href="#main">Skip to the time card</a>
    <header class="top">
      <div class="top-main">
        <div class="brand">
          <img class="brand-logo" src="logo.png" alt="Pageland Family Pharmacy" />
        </div>
        <button type="button" class="reset" data-action="reset-ask">Start new card</button>
      </div>
      <nav class="steps" aria-label="Steps">
        ${stepButton(1, state.step, '1. Name')}
        ${stepButton(2, state.step, '2. Weeks')}
        ${stepButton(3, state.step, '3. Days')}
        ${stepButton(4, state.step, '4. Print')}
      </nav>
    </header>
    <main id="main" class="wrap${state.step === 3 ? ` has-total${card.over80 ? ' has-warn' : ''}` : ''}">
      ${body}
      <p class="saved">Saved on this device. A refresh will keep this card.</p>
    </main>
    ${options.resetOpen ? resetModal() : ''}`;
}

function dash(): string {
  return '<span class="dash">—</span>';
}

function timeCell(label: string, className: string): string {
  return `<td class="${className}">${label ? esc(label) : dash()}</td>`;
}

function hoursCell(day: ComputedCard['days'][number]): string {
  if (day.totalHours <= 0) return dash();
  if (day.kind === 'vacation') return `<span class="vacation-hours">${formatHours(day.totalHours)}</span>`;
  return formatHours(day.totalHours);
}

function noteCell(day: ComputedCard['days'][number]): string {
  if (!day.noteText) return '';
  const parts = day.kind === 'worked' ? [day.noteText] : day.noteText.split(' — ');
  const labelClass = day.noteIsRed ? 'note-line note-red' : 'note-line';
  if (parts.length === 1) return `<span class="${labelClass}">${esc(parts[0])}</span>`;
  const extraClass = day.noteIsRed ? 'note-extra note-red' : 'note-extra';
  return `<span class="note-stack"><span class="${labelClass}">${esc(parts[0])}</span><span class="${extraClass}">${esc(parts.slice(1).join(' — '))}</span></span>`;
}

function isBlankRow(day: ComputedCard['days'][number]): boolean {
  const noTimes = day.segments.every((segment) => !segment.inLabel && !segment.outLabel);
  return noTimes && day.totalHours <= 0 && !day.noteText;
}

function shortDate(iso: string): string {
  const full = formatMDY(iso);
  return full.slice(0, full.lastIndexOf('/'));
}

function vacationTimeLine(card: ComputedCard): string {
  const cents = card.days.reduce((sum, day) => (
    day.kind === 'vacation' ? sum + Math.round(day.totalHours * 100) : sum
  ), 0);
  if (cents <= 0) return '';
  return `<p class="vacation-time"><span>Vacation Time: ${formatHours(cents / 100)} hours</span></p>`;
}

function printRows(days: ComputedCard['days']): string {
  return days.map((day) => `<tr${isBlankRow(day) ? ' class="blank"' : ''}>
      <td class="date">${formatMDY(day.date)}</td>
      <td class="day-name">${esc(day.dayName)}</td>
      ${timeCell(day.segments[0].inLabel, 'c sep')}
      ${timeCell(day.segments[0].outLabel, 'c')}
      ${timeCell(day.segments[1].inLabel, 'c sep')}
      ${timeCell(day.segments[1].outLabel, 'c')}
      <td class="hrs">${hoursCell(day)}</td>
      <td class="sep note">${noteCell(day)}</td>
    </tr>`).join('');
}

function weekTable(days: ComputedCard['days'], total: number, week: 1 | 2): string {
  const start = days[0].date;
  const end = days[days.length - 1].date;
  return `<section class="week">
      <div class="week-head">
        <div class="wk"><span class="tag"></span><span class="num">Week ${week}</span><span class="range">${formatMDY(start)} – ${formatMDY(end)}</span></div>
      </div>
      <table>
        <colgroup>
          <col class="c-date" /><col class="c-day" />
          <col class="c-t" /><col class="c-t" /><col class="c-t" /><col class="c-t" />
          <col class="c-hrs" /><col class="c-note" />
        </colgroup>
        <thead>
          <tr class="groups">
            <th colspan="2"></th><th colspan="2">Morning</th><th colspan="2">Afternoon</th><th></th><th></th>
          </tr>
          <tr class="cols">
            <th>Date</th><th>Day</th>
            <th class="c sep">Time In</th><th class="c">Time Out</th>
            <th class="c sep">Time In</th><th class="c">Time Out</th>
            <th class="r hrs">Total Hours</th><th class="sep note">Notes</th>
          </tr>
        </thead>
        <tbody>
          ${printRows(days)}
        </tbody>
        <tfoot>
          <tr><td colspan="6" class="lbl">Total Hours (Week ${week})</td><td class="val">${formatHours(total)}</td><td class="note"></td></tr>
        </tfoot>
      </table>
    </section>`;
}

export function renderSheet(state: AppState, card: ComputedCard): string {
  const week1 = card.days.slice(0, DAYS_PER_WEEK);
  const week2 = card.days.slice(DAYS_PER_WEEK);
  const end = card.days[card.days.length - 1]?.date ?? card.weekStarting;
  const employee = state.employeeName.trim();
  const manager = state.managerName.trim();
  const shown = (value: string) => (value ? esc(value) : '—');
  return `<div class="sheet-frame" data-sheet-frame>
    <article class="sheet" data-sheet data-testid="print-sheet">
      <header class="header">
        <img class="sheet-logo" src="logo.png" alt="Pageland Family Pharmacy" />
        <div class="doc-title">
          <h1>Time Card</h1>
          <div class="period">Pay period · ${formatMDY(card.weekStarting)} – ${formatMDY(end)}</div>
        </div>
      </header>
      <div class="accent-rule"></div>
      <section class="meta">
        <div class="item"><div class="label">Employee Name</div><div class="value">${shown(employee)}</div></div>
        <div class="item"><div class="label">Manager Name</div><div class="value">${shown(manager)}</div></div>
        <div class="item"><div class="label">Week Starting</div><div class="value">${formatMDY(card.weekStarting)}</div></div>
      </section>
      ${weekTable(week1, card.week1Hours, 1)}
      ${weekTable(week2, card.week2Hours, 2)}
      <section class="summary">
        <div class="caption">Pay Period Summary</div>
        ${vacationTimeLine(card)}
        <div class="summary-box">
          <div class="cell">
            <div class="k">Week 1 Total</div>
            <div class="sub">${shortDate(week1[0].date)} – ${shortDate(week1[week1.length - 1].date)}</div>
            <div class="v">${formatHours(card.week1Hours)}<small>hrs</small></div>
          </div>
          <div class="cell">
            <div class="k">Week 2 Total</div>
            <div class="sub">${shortDate(week2[0].date)} – ${shortDate(week2[week2.length - 1].date)}</div>
            <div class="v">${formatHours(card.week2Hours)}<small>hrs</small></div>
          </div>
          <div class="cell total">
            <div class="k">Total Hours</div>
            <div class="sub">Week 1 + Week 2</div>
            <div class="v" data-testid="print-grand">${formatHours(card.grandHours)}<small>hrs</small></div>
          </div>
        </div>
      </section>
    </article>
  </div>`;
}


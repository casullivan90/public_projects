import { describe, expect, it } from 'vitest';
import { applyDayKind, computeCard, computeDay, emptyDay, emptyState, formatHours } from './timecard';
import { renderApp, renderDay, renderSheet } from './render';

const meta = { date: '2026-12-02', dayName: 'Wednesday' };

function shift(start: string, end: string) {
  return { ...emptyDay(), in1: start, out1: end };
}

describe('day entry', () => {
  it('shows only start, end, vacation, holiday, and notes', () => {
    const html = renderDay(emptyDay(), computeDay(emptyDay()), 2, meta);
    expect(html).toContain('Start');
    expect(html).toContain('End');
    expect(html).toContain('Vacation');
    expect(html).toContain('Holiday');
    expect(html).toContain('Notes');
    expect(html).toContain('7:00 AM');
    expect(html).toContain('8:00 PM');
    expect(html).toContain('8:45 AM');
    expect(html).not.toContain('5:00 AM');
    expect(html).not.toContain('10:00 PM');
    expect(html).not.toContain('9–6');
    expect(html).not.toContain('9–5');
    expect(html).not.toContain('10–6');
    expect(html).not.toContain('Sat 9');
    expect(html).not.toContain('Change the lunch');
    expect(html).not.toContain('second shift');
    expect(html).not.toContain('>Worked<');
    expect(html).not.toContain('Clear day');
    expect(html).toContain('aria-pressed="false"');
  });

  it('separates the two entry weeks with a header band and a divider', () => {
    const state = emptyState(new Date(2026, 10, 30));
    state.step = 3;
    state.weekStarting = '2026-11-30';
    const card = computeCard(state);
    const html = renderApp(state, card, { recentNames: [], resetOpen: false, weekNotice: '' });
    expect(html).toContain('class="week-band"');
    expect(html).toContain('class="week week-split"');
    expect(html).toContain('class="week-band week-band-next"');
    expect(html).toContain('>Week 1<');
    expect(html).toContain('>Week 2<');
    expect(html).toContain('Monday, November 30, 2026 through Saturday, December 5, 2026');
    expect(html).toContain('Monday, December 7, 2026 through Saturday, December 12, 2026');
    expect(html).not.toContain('Sunday');
    const sheet = renderSheet(state, card);
    expect(sheet).not.toContain('week-band');
    expect(sheet).not.toContain('Sunday');
    expect(sheet).toContain('Pay period · 11/30/2026 – 12/12/2026');
    expect(sheet).toContain('11/30/2026 – 12/5/2026');
    expect(sheet).toContain('12/7/2026 – 12/12/2026');
  });

  it('offers Current Pay Period on the week screen and leaves it off the print', () => {
    const state = emptyState(new Date(2027, 0, 6));
    state.step = 2;
    state.weekStarting = '2026-11-30';
    const card = computeCard(state);
    const html = renderApp(state, card, { recentNames: [], resetOpen: false, weekNotice: '' });
    expect(html).toContain('data-testid="prev-period"');
    expect(html).toContain('data-testid="current-period"');
    expect(html).toContain('data-testid="next-period"');
    expect(html).toContain('data-action="prev-period"');
    expect(html).toContain('data-action="current-period"');
    expect(html).toContain('data-action="next-period"');
    expect(html).toContain('>&lt; Previous Pay Period<');
    expect(html).toContain('>Current Pay Period<');
    expect(html).toContain('>Next Pay Period &gt;<');
    expect(html).toContain('class="secondary period-shift prev-period"');
    expect(html).toContain('class="secondary current-period"');
    expect(html).toContain('class="secondary period-shift next-period"');
    expect(html).not.toContain('Earlier week');
    expect(html).not.toContain('Later week');
    expect(html).not.toContain('earlier-week');
    expect(html).not.toContain('later-week');
    const controls = html.indexOf('class="period-nav"');
    const dateField = html.indexOf('id="week-date"');
    expect(controls).toBeGreaterThan(-1);
    expect(dateField).toBeGreaterThan(controls);
    const sheet = renderSheet(state, card);
    expect(sheet).not.toContain('Current Pay Period');
    expect(sheet).not.toContain('Previous Pay Period');
    expect(sheet).not.toContain('Next Pay Period');
    expect(sheet).not.toContain('current-period');
    expect(sheet).not.toContain('prev-period');
    expect(sheet).not.toContain('next-period');
    expect(sheet).not.toContain('Earlier week');
    expect(sheet).not.toContain('Later week');
    expect(sheet).toContain('Pay period · 11/30/2026 – 12/12/2026');
  });

  it('marks the selected leave button and offers Clear day once the day has anything', () => {
    const vacation = applyDayKind(shift('08:45', '18:00'), 'vacation');
    const html = renderDay(vacation, computeDay(vacation), 2, meta);
    expect(html).toContain('data-testid="day-2-kind-vacation"');
    expect(html).toContain('class="kind vacation is-on"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Clear day');
    expect(html).toContain('8.50 hours');
    expect(html).toContain('value="09:00" selected');
  });
});

describe('over 80 warning', () => {
  const options = { recentNames: [], resetOpen: false, weekNotice: '' };

  it('turns the sticky total bar into a red alert and keeps it off the printed card', () => {
    const state = emptyState(new Date(2026, 11, 14));
    state.step = 3;
    for (let index = 0; index < 10; index += 1) {
      state.days[index] = shift('08:00', '16:45');
    }
    const card = computeCard(state);
    const hours = formatHours(card.grandHours);
    const html = renderApp(state, card, options);
    expect(card.over80).toBe(true);
    expect(html).toContain('class="wrap has-total has-warn"');
    expect(html).toContain('class="totalbar warn"');
    expect(html).toContain('class="warn-icon"');
    expect(html).toContain(`Over 80 hours: ${hours} hours entered. Max is 80 per paycheck.`);
    const sheet = renderSheet(state, card);
    expect(sheet).not.toContain('Over 80 hours');
    expect(sheet).not.toContain('Max is 80');
    expect(sheet).not.toContain('totalbar');
  });

  it('keeps the normal total bar at exactly 80 hours', () => {
    const state = emptyState(new Date(2026, 11, 14));
    state.step = 3;
    for (let index = 0; index < 10; index += 1) {
      state.days[index] = shift('08:00', '16:30');
    }
    const card = computeCard(state);
    const html = renderApp(state, card, options);
    expect(card.over80).toBe(false);
    expect(html).toContain('class="totalbar"');
    expect(html).not.toContain('totalbar warn');
    expect(html).not.toContain('Over 80 hours');
    expect(html).toContain('Two-week total');
    expect(html).toContain('>80.00 hours<');
  });
});

describe('print sheet', () => {
  it('prints the sample card with the logo and both week totals', () => {
    const state = emptyState(new Date(2026, 10, 30));
    state.employeeName = 'Test Employee';
    state.managerName = 'Test Manager';
    state.weekStarting = '2026-11-30';
    state.days[2] = shift('08:45', '18:00');
    state.days[4] = shift('08:45', '18:00');
    state.days[7] = shift('08:45', '13:30');
    state.days[8] = shift('08:45', '18:00');
    const html = renderSheet(state, computeCard(state));
    expect(html).not.toContain('Sunday');
    expect(html).toContain('Pageland Family Pharmacy');
    expect(html).toContain('Time Card');
    expect(html).toContain('Test Employee');
    expect(html).toContain('Test Manager');
    expect(html).toContain('11/30/2026');
    expect(html).toContain('8:45 AM');
    expect(html).toContain('1:30 PM');
    expect(html).toContain('2:00 PM');
    expect(html).toContain('6:00 PM');
    expect(html).toContain('17.50');
    expect(html).toContain('13.50');
    expect(html).toContain('31.00');
    expect(html).toContain('src="logo.png"');
    expect(html).toContain('alt="Pageland Family Pharmacy"');
    expect(html).not.toContain('Employee Signature');
    expect(html).not.toContain('Manager Signature');
    expect(html).toContain('Pay period · 11/30/2026 – 12/12/2026');
    expect(html).toContain('Morning');
    expect(html).toContain('Afternoon');
    expect(html).toContain('Pay Period Summary');
    expect(html).toContain('Total Hours (Week 1)');
    expect(html).toContain('Total Hours (Week 2)');
    expect(html).toContain('class="blank"');
    expect(html).toContain('class="dash"');
    expect(html).not.toContain('0.00');
    expect(html).not.toContain('Vacation Time');
  });

  it('prints Vacation in red and Holiday Pay on the notes', () => {
    const state = emptyState(new Date(2026, 10, 30));
    state.weekStarting = '2026-11-30';
    state.days[0] = applyDayKind(shift('08:45', '18:00'), 'vacation');
    state.days[1] = { ...applyDayKind(shift('08:45', '17:00'), 'holiday'), notes: 'Christmas' };
    const html = renderSheet(state, computeCard(state));
    expect(html).toContain('<span class="note-line note-red">Vacation</span>');
    expect(html).toContain('<span class="note-line">Holiday Pay</span>');
    expect(html).toContain('<span class="note-extra">Christmas</span>');
    expect(html).not.toContain('Holiday Pay — Christmas');
    expect(html).not.toContain('note-red">Holiday Pay');
    expect(html).toContain('class="day-name"');
    expect(html).not.toContain('class="day"');
    expect(html).toContain('vacation-hours');
    expect(html).toContain('8.50');
    expect(html).toContain('7.50');
    expect(html).toContain('<p class="vacation-time"><span>Vacation Time: 8.50 hours</span></p>');
    expect(html.indexOf('Pay Period Summary')).toBeLessThan(html.indexOf('vacation-time'));
    expect(html.indexOf('vacation-time')).toBeLessThan(html.indexOf('summary-box'));
    expect(html).not.toContain('Employee Signature');
  });

  it('prints one vacation total and leaves it off the entry screen', () => {
    const state = emptyState(new Date(2026, 11, 14));
    state.weekStarting = '2026-12-14';
    state.days[0] = applyDayKind(shift('08:45', '18:00'), 'vacation');
    state.days[2] = applyDayKind(shift('08:45', '17:00'), 'vacation');
    state.days[1] = applyDayKind(shift('08:45', '17:00'), 'holiday');
    const unmarked = emptyState(new Date(2026, 11, 14));
    unmarked.days[0] = { ...emptyDay(), kind: 'vacation' };
    const card = computeCard(state);
    const sheet = renderSheet(state, card);
    const app = renderApp({ ...state, step: 3 }, card, { recentNames: [], resetOpen: false, weekNotice: '' });
    expect(sheet).toContain('<p class="vacation-time"><span>Vacation Time: 16.00 hours</span></p>');
    expect(sheet.indexOf('Pay Period Summary')).toBeLessThan(sheet.indexOf('vacation-time'));
    expect(sheet.indexOf('vacation-time')).toBeLessThan(sheet.indexOf('summary-box'));
    expect(sheet).not.toContain('Vacation Time: 23.50');
    expect(app).not.toContain('vacation-time');
    expect(app).not.toContain('Vacation Time:');
    expect(renderSheet(unmarked, computeCard(unmarked))).not.toContain('Vacation Time');
  });

  it('escapes notes typed by the user', () => {
    const day = { ...emptyDay(), notes: '<script>' };
    const html = renderDay(day, computeDay(day), 0, meta);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });
});

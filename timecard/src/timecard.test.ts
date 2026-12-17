import { describe, expect, it } from 'vitest';
import {
  addDays,
  applyDayKind,
  buildPayPeriod,
  computeCard,
  addCalendarDays,
  computeDay,
  convertOpeningTime,
  dayNeedsClear,
  currentPayPeriodStart,
  emptyDay,
  emptyState,
  formatHours,
  formatMDY,
  formatTimeLabel,
  hoursFromMinutes,
  isOver80,
  mondayOnOrBefore,
  mostRecentMonday,
  normalizeDay,
  normalizeState,
  rememberName,
  shiftPayPeriod,
  withCurrentPayPeriod,
  timeChoices,
  toggleLeave,
  WORKED_OPENING,
  SCHEDULED_OPENING,
  type AppState,
  type DayInput,
  type DayKind,
} from './timecard';

function at(year: number, monthIndex: number, day: number): Date {
  return new Date(year, monthIndex, day);
}

function shift(start: string, end: string, kind: DayKind = 'worked'): DayInput {
  return { ...emptyDay(), kind, in1: start, out1: end };
}

function sampleCard(): AppState {
  const state = emptyState(at(2026, 10, 30));
  state.employeeName = 'Test Employee';
  state.managerName = 'Test Manager';
  state.weekStarting = '2026-11-30';
  state.days[2] = shift('08:45', '18:00');
  state.days[4] = shift('08:45', '18:00');
  state.days[7] = shift('08:45', '13:30');
  state.days[8] = shift('08:45', '18:00');
  return state;
}

describe('lunch rule', () => {
  it('deducts 30 minutes when a shift covers all of 1:30 to 2:00', () => {
    const day = shift('08:45', '18:00');
    const result = computeDay(day);
    expect(result.lunchDeducted).toBe(true);
    expect(result.totalHours).toBe(8.75);
    expect(result.segments[0]).toMatchObject({ inLabel: '8:45 AM', outLabel: '1:30 PM' });
    expect(result.segments[1]).toMatchObject({ inLabel: '2:00 PM', outLabel: '6:00 PM' });
  });

  it('does not deduct when the shift ends at 1:30', () => {
    const result = computeDay(shift('08:45', '13:30'));
    expect(result.lunchDeducted).toBe(false);
    expect(result.totalHours).toBe(4.75);
    expect(result.segments[0]).toMatchObject({ inLabel: '8:45 AM', outLabel: '1:30 PM' });
    expect(result.segments[1].inLabel).toBe('');
    expect(result.segments[1].outLabel).toBe('');
  });

  it('does not deduct a Saturday morning shift', () => {
    const result = computeDay(shift('08:45', '13:00'));
    expect(result.lunchDeducted).toBe(false);
    expect(result.totalHours).toBe(4.25);
    expect(result.segments[0]).toMatchObject({ inLabel: '8:45 AM', outLabel: '1:00 PM' });
  });

  it('does not deduct when the shift only overlaps part of lunch', () => {
    const endsDuringLunch = computeDay(shift('08:45', '13:45'));
    expect(endsDuringLunch.lunchDeducted).toBe(false);
    expect(endsDuringLunch.totalHours).toBe(5);

    const startsDuringLunch = computeDay(shift('13:45', '18:00'));
    expect(startsDuringLunch.lunchDeducted).toBe(false);
    expect(startsDuringLunch.totalHours).toBe(4.25);
  });

  it('does not deduct a shift that starts at 2:00', () => {
    const result = computeDay(shift('14:00', '18:00'));
    expect(result.lunchDeducted).toBe(false);
    expect(result.totalHours).toBe(4);
    expect(result.segments[0]).toMatchObject({ inLabel: '2:00 PM', outLabel: '6:00 PM' });
  });

  it('drops a zero-length half when the shift starts or ends on the lunch boundary', () => {
    const startsAtLunch = computeDay(shift('13:30', '18:00'));
    expect(startsAtLunch.lunchDeducted).toBe(true);
    expect(startsAtLunch.totalHours).toBe(4);
    expect(startsAtLunch.segments[0].inLabel).toBe('');
    expect(startsAtLunch.segments[1]).toMatchObject({ inLabel: '2:00 PM', outLabel: '6:00 PM' });

    const endsAtLunch = computeDay(shift('08:45', '14:00'));
    expect(endsAtLunch.lunchDeducted).toBe(true);
    expect(endsAtLunch.totalHours).toBe(4.75);
    expect(endsAtLunch.segments[0]).toMatchObject({ inLabel: '8:45 AM', outLabel: '1:30 PM' });
    expect(endsAtLunch.segments[1].inLabel).toBe('');
  });

  it('counts a blank day as zero and rejects a backwards shift', () => {
    expect(computeDay(emptyDay()).totalHours).toBe(0);
    expect(computeDay(emptyDay()).invalidReason).toBeNull();

    const backwards = computeDay(shift('18:00', '08:45'));
    expect(backwards.totalHours).toBe(0);
    expect(backwards.invalidReason).toBe('The end time has to be later than the start time.');
  });

  it('folds an older two-shift day into one start and end', () => {
    const folded = normalizeDay({
      manualSplit: true,
      in1: '08:45',
      out1: '12:00',
      in2: '13:00',
      out2: '17:00',
      note: 'sick',
    });
    expect(folded).toEqual({ kind: 'worked', in1: '08:45', out1: '17:00', notes: 'Sick' });
    expect(computeDay(folded).lunchDeducted).toBe(true);
    expect(computeDay(folded).totalHours).toBe(7.75);
  });
});

describe('common shift totals', () => {
  it('counts the usual worked days', () => {
    expect(computeDay(shift('08:45', '18:00')).totalHours).toBe(8.75);
    expect(computeDay(shift('08:45', '17:00')).totalHours).toBe(7.75);
    expect(computeDay(shift('10:00', '18:00')).totalHours).toBe(7.5);
    expect(computeDay(shift('08:45', '13:30')).totalHours).toBe(4.75);
    expect(computeDay(shift('08:45', '13:00')).totalHours).toBe(4.25);
  });

  it('offers times from 7:00 AM to 8:00 PM every 15 minutes', () => {
    const choices = timeChoices();
    expect(choices[0]).toEqual({ value: '07:00', label: '7:00 AM' });
    expect(choices[choices.length - 1]).toEqual({ value: '20:00', label: '8:00 PM' });
    expect(choices.map((choice) => choice.value)).toContain('08:45');
    expect(choices.map((choice) => choice.value)).not.toContain('06:45');
    expect(choices.map((choice) => choice.value)).not.toContain('20:15');
    for (let index = 1; index < choices.length; index += 1) {
      const previous = Number(choices[index - 1].value.slice(0, 2)) * 60 + Number(choices[index - 1].value.slice(3));
      const current = Number(choices[index].value.slice(0, 2)) * 60 + Number(choices[index].value.slice(3));
      expect(current - previous).toBe(15);
    }
  });
});

describe('vacation and holiday pay', () => {
  it.each(['vacation', 'holiday'] as const)('%s uses the scheduled start and still takes lunch', (kind) => {
    const full = applyDayKind(shift('08:45', '18:00'), kind);
    expect(full).toMatchObject({ in1: '09:00', out1: '18:00' });
    expect(computeDay(full).totalHours).toBe(8.5);
    expect(computeDay(full).lunchDeducted).toBe(true);
    expect(computeDay(full).segments[0]).toMatchObject({ inLabel: '9:00 AM', outLabel: '1:30 PM' });
    expect(computeDay(full).segments[1]).toMatchObject({ inLabel: '2:00 PM', outLabel: '6:00 PM' });

    expect(computeDay(applyDayKind(shift('08:45', '17:00'), kind)).totalHours).toBe(7.5);
    expect(computeDay(applyDayKind(shift('08:45', '13:30'), kind)).totalHours).toBe(4.5);
    expect(computeDay(applyDayKind(shift('08:45', '13:00'), kind)).totalHours).toBe(4);
    expect(computeDay(applyDayKind(shift('10:00', '18:00'), kind)).totalHours).toBe(7.5);
  });

  it('does not give a 10:00 start a different total on vacation or holiday', () => {
    const worked = computeDay(shift('10:00', '18:00')).totalHours;
    expect(worked).toBe(7.5);
    expect(computeDay(applyDayKind(shift('10:00', '18:00'), 'vacation')).totalHours).toBe(worked);
    expect(computeDay(applyDayKind(shift('10:00', '18:00'), 'holiday')).totalHours).toBe(worked);
  });

  it('converts an 8:45 start to 9:00 for vacation or holiday, and back to 8:45', () => {
    const worked = shift('08:45', '18:00');
    const vacation = toggleLeave(worked, 'vacation');
    expect(vacation.kind).toBe('vacation');
    expect(vacation.in1).toBe(SCHEDULED_OPENING);
    expect(vacation.out1).toBe('18:00');
    expect(computeDay(vacation).totalHours).toBe(8.5);

    const back = toggleLeave(vacation, 'vacation');
    expect(back.kind).toBe('worked');
    expect(back.in1).toBe(WORKED_OPENING);
    expect(back.out1).toBe('18:00');
    expect(computeDay(back).totalHours).toBe(8.75);

    const holiday = toggleLeave(worked, 'holiday');
    expect(holiday.in1).toBe('09:00');
    expect(computeDay(holiday).totalHours).toBe(8.5);
    expect(toggleLeave(holiday, 'holiday').in1).toBe('08:45');
  });

  it('converts each common worked shift to the matching leave shift and back', () => {
    const cases = [
      ['08:45', '18:00', '09:00', 8.75, 8.5],
      ['08:45', '17:00', '09:00', 7.75, 7.5],
      ['08:45', '13:30', '09:00', 4.75, 4.5],
      ['08:45', '13:00', '09:00', 4.25, 4],
      ['10:00', '18:00', '10:00', 7.5, 7.5],
    ] as const;

    for (const [start, end, leaveStart, workedHours, leaveHours] of cases) {
      const worked = shift(start, end);
      expect(computeDay(worked).totalHours).toBe(workedHours);
      for (const kind of ['vacation', 'holiday'] as const) {
        const leave = applyDayKind(worked, kind);
        expect(leave.in1).toBe(leaveStart);
        expect(leave.out1).toBe(end);
        expect(computeDay(leave).totalHours).toBe(leaveHours);
        const restored = applyDayKind(leave, 'worked');
        expect(restored.in1).toBe(worked.in1);
        expect(restored.out1).toBe(worked.out1);
        expect(computeDay(restored).totalHours).toBe(workedHours);
      }
    }
  });

  it('leaves a custom end time in place and only moves an 8:45 or 9:00 start', () => {
    const custom = applyDayKind(shift('08:45', '16:00'), 'vacation');
    expect(custom.in1).toBe('09:00');
    expect(custom.out1).toBe('16:00');
    expect(computeDay(custom).totalHours).toBe(6.5);
    const back = applyDayKind(custom, 'worked');
    expect(back.in1).toBe('08:45');
    expect(back.out1).toBe('16:00');
    expect(computeDay(back).totalHours).toBe(6.75);
  });

  it('does not move a 10:00 start or a 9:00 start that was already typed', () => {
    const ten = applyDayKind(shift('10:00', '18:00'), 'holiday');
    expect(ten.in1).toBe('10:00');
    expect(applyDayKind(ten, 'worked').in1).toBe('10:00');

    const alreadyNine = applyDayKind(shift('09:00', '13:00'), 'vacation');
    expect(alreadyNine.in1).toBe('09:00');

    const stayEarly = applyDayKind({ ...emptyDay(), kind: 'vacation', in1: '08:45', out1: '13:00' }, 'worked');
    expect(stayEarly.in1).toBe('08:45');
  });

  it('does not change the start when moving between vacation and holiday', () => {
    const vacation = applyDayKind(shift('08:45', '17:00'), 'vacation');
    const holiday = toggleLeave(vacation, 'holiday');
    expect(holiday.kind).toBe('holiday');
    expect(holiday.in1).toBe('09:00');
    expect(holiday.out1).toBe('17:00');
    expect(toggleLeave(holiday, 'vacation').in1).toBe('09:00');
    expect(convertOpeningTime('09:00', 'vacation', 'holiday')).toBe('09:00');
    expect(convertOpeningTime('08:45', 'holiday', 'vacation')).toBe('08:45');
    expect(convertOpeningTime(null, 'worked', 'vacation')).toBeNull();
  });

  it('prints Vacation in red and Holiday Pay for holiday', () => {
    const vacation = computeDay(applyDayKind(shift('08:45', '18:00'), 'vacation'));
    expect(vacation.noteText).toBe('Vacation');
    expect(vacation.noteIsRed).toBe(true);
    expect(vacation.totalHours).toBe(8.5);

    const holiday = computeDay(applyDayKind(shift('08:45', '18:00'), 'holiday'));
    expect(holiday.noteText).toBe('Holiday Pay');
    expect(holiday.noteIsRed).toBe(false);
    expect(holiday.totalHours).toBe(8.5);

    const sick = computeDay({ ...emptyDay(), notes: 'Sick' });
    expect(sick.noteText).toBe('Sick');
    expect(sick.noteIsRed).toBe(false);

    const vacationNote = computeDay({ ...applyDayKind(shift('08:45', '17:00'), 'vacation'), notes: 'Sick' });
    expect(vacationNote.noteText).toBe('Vacation — Sick');
    expect(vacationNote.noteIsRed).toBe(true);

    const holidayNote = computeDay({ ...shift('09:00', '17:00', 'holiday'), notes: 'Christmas' });
    expect(holidayNote.noteText).toBe('Holiday Pay — Christmas');
    expect(holidayNote.noteIsRed).toBe(false);
  });

  it('counts vacation and holiday hours in the weekly total', () => {
    const state = emptyState(at(2026, 10, 30));
    state.weekStarting = '2026-11-30';
    state.days[0] = applyDayKind(shift('08:45', '18:00'), 'vacation');
    state.days[1] = applyDayKind(shift('08:45', '17:00'), 'holiday');
    state.days[7] = applyDayKind(shift('08:45', '13:00'), 'vacation');
    const card = computeCard(state);
    expect(card.days[0].totalHours).toBe(8.5);
    expect(card.days[1].totalHours).toBe(7.5);
    expect(card.week1Hours).toBe(16);
    expect(card.week2Hours).toBe(4);
    expect(card.grandHours).toBe(20);
    expect(card.over80).toBe(false);
  });

  it('clears a day back to an empty worked day', () => {
    const filled = { ...applyDayKind(shift('08:45', '18:00'), 'holiday'), notes: 'Christmas' };
    expect(dayNeedsClear(filled)).toBe(true);
    const cleared = emptyDay();
    expect(cleared).toEqual({ kind: 'worked', in1: null, out1: null, notes: '' });
    expect(dayNeedsClear(cleared)).toBe(false);
    expect(computeDay(cleared).totalHours).toBe(0);
    expect(computeDay(cleared).noteText).toBe('');
  });
});

describe('sample pay period', () => {
  it('matches the sample week of 11/30/2026: 17.50, 13.50, and 31.00', () => {
    const card = computeCard(sampleCard());
    expect(card.weekStarting).toBe('2026-11-30');
    expect(card.days.map((day) => day.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);
    expect(card.days.some((day) => day.dayName === 'Sunday')).toBe(false);
    expect(card.days[2]).toMatchObject({
      dayName: 'Wednesday',
      totalHours: 8.75,
      lunchDeducted: true,
    });
    expect(card.days[2].segments[0]).toMatchObject({ inLabel: '8:45 AM', outLabel: '1:30 PM' });
    expect(card.days[2].segments[1]).toMatchObject({ inLabel: '2:00 PM', outLabel: '6:00 PM' });
    expect(card.days[4].totalHours).toBe(8.75);
    expect(card.days[4].dayName).toBe('Friday');
    expect(card.days[7]).toMatchObject({ dayName: 'Tuesday', totalHours: 4.75, lunchDeducted: false });
    expect(card.days[7].segments[0]).toMatchObject({ inLabel: '8:45 AM', outLabel: '1:30 PM' });
    expect(card.days[8]).toMatchObject({ dayName: 'Wednesday', totalHours: 8.75 });
    expect(card.week1Hours).toBe(17.5);
    expect(card.week2Hours).toBe(13.5);
    expect(card.grandHours).toBe(31);
    expect(card.over80).toBe(false);
    expect(formatHours(card.week1Hours)).toBe('17.50');
    expect(formatHours(card.week2Hours)).toBe('13.50');
    expect(formatHours(card.grandHours)).toBe('31.00');
    expect(formatMDY(card.weekStarting)).toBe('11/30/2026');
    expect(formatMDY(card.days[1].date)).toBe('12/1/2026');
  });

  it('puts Saturday of week 1 and Monday of week 2 on the correct week', () => {
    const state = sampleCard();
    state.days[5] = shift('08:45', '13:00');
    state.days[6] = shift('08:45', '17:00');
    const card = computeCard(state);
    expect(card.days[5]).toMatchObject({ dayName: 'Saturday', week: 1 });
    expect(card.days[6]).toMatchObject({ dayName: 'Monday', week: 2 });
    expect(card.week1Hours).toBe(21.75);
    expect(card.week2Hours).toBe(21.25);
  });
});

describe('80-hour warning', () => {
  it('warns only when the rounded two-week total is over 80', () => {
    expect(isOver80(80)).toBe(false);
    expect(isOver80(80.004)).toBe(false);
    expect(isOver80(80.005)).toBe(true);
    expect(isOver80(80.01)).toBe(true);
    expect(isOver80(31)).toBe(false);
    expect(isOver80(0)).toBe(false);
  });

  it('stays quiet at exactly 80 worked hours and warns at 80.25', () => {
    const state = emptyState(at(2026, 11, 14));
    for (let index = 0; index < 10; index += 1) {
      state.days[index] = shift('08:00', '16:30');
    }
    const even = computeCard(state);
    expect(even.days[0].totalHours).toBe(8);
    expect(even.grandHours).toBe(80);
    expect(even.over80).toBe(false);

    state.days[0] = shift('08:00', '16:45');
    const over = computeCard(state);
    expect(over.days[0].totalHours).toBe(8.25);
    expect(over.grandHours).toBe(80.25);
    expect(over.over80).toBe(true);
  });

  it('counts holiday and vacation hours toward the 80-hour line', () => {
    const state = emptyState(at(2026, 11, 14));
    for (let index = 0; index < 9; index += 1) {
      state.days[index] = applyDayKind(shift('08:45', '18:00'), 'holiday');
    }
    expect(computeCard(state).grandHours).toBe(76.5);
    expect(computeCard(state).over80).toBe(false);

    state.days[9] = applyDayKind(shift('08:45', '18:00'), 'vacation');
    const over = computeCard(state);
    expect(over.grandHours).toBe(85);
    expect(over.over80).toBe(true);
  });
});

describe('current pay period', () => {
  it('steps every 14 days from Monday, December 14, 2026', () => {
    expect(currentPayPeriodStart(at(2026, 11, 14))).toBe('2026-12-14');
    expect(currentPayPeriodStart(at(2026, 11, 20))).toBe('2026-12-14');
    expect(currentPayPeriodStart(at(2026, 11, 27))).toBe('2026-12-14');
    expect(currentPayPeriodStart(at(2026, 11, 28))).toBe('2026-12-28');
    expect(currentPayPeriodStart(at(2027, 0, 10))).toBe('2026-12-28');
    expect(currentPayPeriodStart(at(2027, 0, 11))).toBe('2027-01-11');
    expect(currentPayPeriodStart(at(2026, 11, 13))).toBe('2026-11-30');
    expect(currentPayPeriodStart(at(2026, 10, 30))).toBe('2026-11-30');
    expect(currentPayPeriodStart(at(2026, 11, 1))).toBe('2026-11-30');
  });

  it('uses the local calendar date across daylight-saving transitions', () => {
    expect(currentPayPeriodStart(new Date(2026, 2, 8, 2, 30))).toBe('2026-02-23');
    expect(currentPayPeriodStart(new Date(2026, 2, 9, 12))).toBe('2026-03-09');
    expect(currentPayPeriodStart(new Date(2026, 10, 1, 1, 30))).toBe('2026-10-19');
    expect(currentPayPeriodStart(new Date(2026, 10, 2, 0, 30))).toBe('2026-11-02');
  });

  it('opens a new card on the current pay period and keeps a saved week', () => {
    const fresh = emptyState(at(2027, 0, 6));
    expect(fresh.weekStarting).toBe('2026-12-28');
    expect(fresh.employeeName).toBe('');
    expect(fresh.managerName).toBe('Karla');

    const saved = normalizeState({
      employeeName: 'Test Employee',
      weekStarting: '2026-11-30',
      days: [shift('08:45', '18:00')],
    }, at(2027, 0, 6));
    expect(saved?.weekStarting).toBe('2026-11-30');
    expect(saved?.days[0].in1).toBe('08:45');

    const missingWeek = normalizeState({ employeeName: 'Test Employee' }, at(2027, 0, 6));
    expect(missingWeek?.weekStarting).toBe('2026-12-28');
  });

  it('moves Week Starting to the current pay period and leaves the hours', () => {
    const state = emptyState(at(2027, 0, 6));
    state.weekStarting = '2026-11-30';
    state.days[2] = shift('08:45', '18:00');
    const jumped = withCurrentPayPeriod(state, at(2027, 0, 6));
    expect(jumped.weekStarting).toBe('2026-12-28');
    expect(jumped.days[2].in1).toBe('08:45');
    expect(jumped.days[2].out1).toBe('18:00');
    expect(jumped.employeeName).toBe('');
    expect(jumped.managerName).toBe('Karla');
  });

  it('steps Week Starting by 14 days and updates both weeks', () => {
    const state = emptyState(at(2026, 11, 20));
    state.weekStarting = '2026-12-14';
    state.days[2] = shift('08:45', '18:00');

    const next = shiftPayPeriod(state, 1);
    expect(next.weekStarting).toBe('2026-12-28');
    expect(computeCard(next).days[0].date).toBe('2026-12-28');
    expect(computeCard(next).days[6].date).toBe('2027-01-04');
    expect(next.days[2].in1).toBe('08:45');

    const previous = shiftPayPeriod(state, -1);
    expect(previous.weekStarting).toBe('2026-11-30');
    expect(computeCard(previous).days[0].date).toBe('2026-11-30');
    expect(computeCard(previous).days[6].date).toBe('2026-12-07');
    expect(previous.days[2].out1).toBe('18:00');

    expect(shiftPayPeriod(next, 1).weekStarting).toBe('2027-01-11');
    expect(shiftPayPeriod(previous, -1).weekStarting).toBe('2026-11-16');
    expect(withCurrentPayPeriod(next, at(2026, 11, 20)).weekStarting).toBe('2026-12-14');
  });

  it('moves 14 calendar days across daylight-saving transitions', () => {
    expect(addCalendarDays('2026-03-02', 14)).toBe('2026-03-16');
    expect(addCalendarDays('2026-03-16', -14)).toBe('2026-03-02');
    expect(addCalendarDays('2026-10-19', 14)).toBe('2026-11-02');
    expect(addCalendarDays('2026-11-02', -14)).toBe('2026-10-19');

    const beforeSpring = emptyState(at(2026, 2, 9));
    beforeSpring.weekStarting = '2026-03-02';
    const afterSpring = shiftPayPeriod(beforeSpring, 1);
    expect(afterSpring.weekStarting).toBe('2026-03-16');
    expect(computeCard(afterSpring).days[0].date).toBe('2026-03-16');
    expect(computeCard(afterSpring).days[5].date).toBe('2026-03-21');
    expect(shiftPayPeriod(afterSpring, -1).weekStarting).toBe('2026-03-02');

    const beforeFall = emptyState(at(2026, 10, 2));
    beforeFall.weekStarting = '2026-10-19';
    const afterFall = shiftPayPeriod(beforeFall, 1);
    expect(afterFall.weekStarting).toBe('2026-11-02');
    expect(shiftPayPeriod(afterFall, -1).weekStarting).toBe('2026-10-19');
  });
});

describe('pay period dates', () => {
  it('defaults to the most recent Monday', () => {
    expect(mostRecentMonday(at(2026, 11, 15))).toBe('2026-12-14');
    expect(mostRecentMonday(at(2026, 11, 14))).toBe('2026-12-14');
    expect(mostRecentMonday(at(2026, 11, 13))).toBe('2026-12-07');
    expect(emptyState(at(2026, 11, 15)).employeeName).toBe('');
    expect(emptyState(at(2026, 11, 15)).managerName).toBe('Karla');
    expect(emptyState(at(2026, 11, 15)).days).toHaveLength(12);
    expect(emptyState(at(2026, 11, 15)).days.every((day) => day.kind === 'worked' && day.in1 == null)).toBe(true);
  });

  it('moves any chosen date back to Monday and builds two weeks', () => {
    expect(mondayOnOrBefore('2026-11-30')).toBe('2026-11-30');
    expect(mondayOnOrBefore('2026-12-02')).toBe('2026-11-30');
    expect(mondayOnOrBefore('2026-12-13')).toBe('2026-12-07');
    expect(mondayOnOrBefore('2026-12-14')).toBe('2026-12-14');

    const period = buildPayPeriod('2026-12-02');
    expect(period).toHaveLength(12);
    expect(period[0]).toEqual({ date: '2026-11-30', dayName: 'Monday', week: 1 });
    expect(period[5]).toEqual({ date: '2026-12-05', dayName: 'Saturday', week: 1 });
    expect(period[6]).toEqual({ date: '2026-12-07', dayName: 'Monday', week: 2 });
    expect(period[11]).toEqual({ date: '2026-12-12', dayName: 'Saturday', week: 2 });
    expect(period.some((day) => day.dayName === 'Sunday')).toBe(false);
    expect(addDays('2026-11-30', 14)).toBe('2026-12-14');
  });
});

describe('hours rounding and saved cards', () => {
  it('rounds minute totals to two decimals', () => {
    expect(formatHours(8.5)).toBe('8.50');
    expect(formatHours(7.75)).toBe('7.75');
    expect(formatHours(0)).toBe('0.00');
    expect(formatHours(hoursFromMinutes(20))).toBe('0.33');
    expect(formatHours(hoursFromMinutes(10))).toBe('0.17');
    expect(formatTimeLabel('08:45')).toBe('8:45 AM');
    expect(formatTimeLabel('13:30')).toBe('1:30 PM');
    expect(formatTimeLabel('14:00')).toBe('2:00 PM');
    expect(formatTimeLabel('12:00')).toBe('12:00 PM');
    expect(formatTimeLabel('00:00')).toBe('12:00 AM');
    expect(formatTimeLabel('17:00')).toBe('5:00 PM');
  });

  it('repairs a saved card and keeps recent names', () => {
    const restored = normalizeState({
      employeeName: 'Test Employee',
      weekStarting: '2026-12-02',
      step: 3,
      days: [{ kind: 'holiday', in1: '9:00', out1: '18:00', note: 'other', otherText: 'Christmas' }],
    }, at(2026, 11, 15));
    expect(restored).not.toBeNull();
    expect(restored?.weekStarting).toBe('2026-11-30');
    expect(restored?.employeeName).toBe('Test Employee');
    expect(restored?.managerName).toBe('Karla');
    expect(restored?.days).toHaveLength(12);
    expect(restored?.days[0].kind).toBe('holiday');
    expect(restored?.days[0].in1).toBe('09:00');
    expect(restored?.days[0].notes).toBe('Christmas');
    expect(restored?.days[1].kind).toBe('worked');
    expect(restored?.step).toBe(3);
    expect(computeDay(restored!.days[0]).totalHours).toBe(8.5);
    expect(computeDay(restored!.days[0]).noteText).toBe('Holiday Pay — Christmas');

    const legacy = Array.from({ length: 14 }, () => emptyDay());
    legacy[5] = shift('08:45', '13:00');
    legacy[6] = shift('08:45', '18:00');
    legacy[7] = { ...shift('09:00', '17:00'), kind: 'holiday' };
    legacy[13] = shift('10:00', '14:00');
    const dropped = normalizeState({ weekStarting: '2026-11-30', days: legacy }, at(2026, 11, 15));
    expect(dropped?.days).toHaveLength(12);
    expect(dropped?.days[5]).toMatchObject({ in1: '08:45', out1: '13:00' });
    expect(dropped?.days[6]).toMatchObject({ kind: 'holiday', in1: '09:00', out1: '17:00' });
    const kept = computeCard(dropped!);
    expect(kept.days.some((day) => day.dayName === 'Sunday')).toBe(false);
    expect(kept.days[5].dayName).toBe('Saturday');
    expect(kept.days[6]).toMatchObject({ dayName: 'Monday', week: 2 });
    expect(kept.week1Hours).toBe(4.25);
    expect(kept.week2Hours).toBe(7.5);
    expect(kept.grandHours).toBe(11.75);

    expect(normalizeDay({ note: 'off' }).notes).toBe('Off');
    expect(normalizeState(null)).toBeNull();
    expect(rememberName(['Test Manager', 'Test Employee'], 'test employee')).toEqual([
      'test employee',
      'Test Manager',
    ]);
    expect(rememberName(['A'], '   ')).toEqual(['A']);
  });
});

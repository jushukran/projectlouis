// Checks src/lib/cycle.ts (phase prediction) with concrete dates. Node >= 22.18 runs the .ts file directly
// (type stripping). Usage: node scripts/check-cycle.mjs   Exit code 0 = all good.
import assert from 'node:assert/strict';

import { addDays, markOf, periodsOf, phaseOf, predict } from '../src/lib/cycle.ts';

let n = 0;
function check(what, fn) {
  fn();
  n += 1;
  console.log(`ok   ${what}`);
}

/** Bleeding days: `len` medium-flow days from each start. */
function periods(starts, len = 5) {
  return starts.flatMap((s) => Array.from({ length: len }, (_, i) => ({ day: addDays(s, i), flow: 'medium' })));
}

// Four regular 28-day cycles, 5-day periods: starts Sep 1, Sep 29, Oct 27, Nov 24.
const regular = periods(['2026-09-01', '2026-09-29', '2026-10-27', '2026-11-24']);

check('dates: adding days crosses DST, month and year ends', () => {
  assert.equal(addDays('2026-03-08', 1), '2026-03-09');
  assert.equal(addDays('2026-11-01', 1), '2026-11-02');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

check('no periods logged: defaults, no phase', () => {
  const p = predict([], '2026-12-14');
  assert.equal(p.cycleLength, 28);
  assert.equal(p.periodLength, 5);
  assert.equal(p.phase, null);
  assert.equal(p.nextPeriod, null);
});

check('regular 28-day cycle, day 12: follicular, next period and fertile window', () => {
  const p = predict(regular, '2026-12-05');
  assert.equal(p.cycleLength, 28);
  assert.equal(p.basedOn, 3);
  assert.equal(p.periodLength, 5);
  assert.equal(p.cycleDay, 12);
  assert.equal(p.phase, 'follicular');
  assert.equal(p.nextPeriod, '2026-12-22');
  assert.equal(p.ovulation, '2026-12-07');
  assert.equal(p.fertileStart, '2026-12-02');
  assert.equal(p.fertileEnd, '2026-12-08');
  assert.equal(p.lateBy, 0);
});

check('phases through the cycle: menstrual, ovulatory (13-15), luteal', () => {
  assert.equal(predict(regular, '2026-11-26').phase, 'menstrual');
  assert.equal(predict(regular, '2026-12-06').phase, 'ovulatory');
  assert.equal(predict(regular, '2026-12-07').phase, 'ovulatory');
  assert.equal(predict(regular, '2026-12-08').phase, 'ovulatory');
  assert.equal(predict(regular, '2026-12-09').phase, 'luteal');
  assert.equal(predict(regular, '2026-12-21').phase, 'luteal');
});

check('late period: luteal, expected any day (today), days late counted', () => {
  const p = predict(regular, '2026-12-25');
  assert.equal(p.lateBy, 3);
  assert.equal(p.phase, 'luteal');
  assert.equal(p.nextPeriod, '2026-12-25');
});

check('a period still bleeding past its usual length stays menstrual', () => {
  const p = predict([...regular, { day: '2026-11-29', flow: 'light' }, { day: '2026-11-30', flow: 'light' }], '2026-11-30');
  assert.equal(p.phase, 'menstrual');
  assert.equal(p.periodLength, 5); // the running period doesn't count yet
});

check('cycle length is averaged and clamped to 21-45', () => {
  assert.equal(predict(periods(['2026-01-01', '2026-01-31', '2026-03-01']), '2026-03-05').cycleLength, 30); // 30, 29 → 29.5 → 30
  assert.equal(predict(periods(['2026-01-01', '2026-02-20', '2026-04-11']), '2026-04-15').cycleLength, 45); // 50, 50
  assert.equal(predict(periods(['2026-01-01', '2026-01-19', '2026-02-06'], 3), '2026-02-10').cycleLength, 21); // 18, 18
});

check('a gap over 60 days (missed logs) is ignored', () => {
  const p = predict(periods(['2026-01-01', '2026-01-29', '2026-04-15', '2026-05-13']), '2026-05-20');
  assert.equal(p.cycleLength, 28);
  assert.equal(p.basedOn, 2);
});

check('spotting alone does not start a period; one unlogged day inside a period does not split it', () => {
  const days = [
    { day: '2026-06-01', flow: 'spotting' },
    { day: '2026-06-03', flow: 'heavy' },
    { day: '2026-06-04', flow: 'medium' },
    { day: '2026-06-06', flow: 'light' },
  ];
  assert.deepEqual(periodsOf(days), [{ start: '2026-06-03', end: '2026-06-06' }]);
});

check('period length averages finished periods (4 and 6 days → 5)', () => {
  const days = [...periods(['2026-01-01'], 4), ...periods(['2026-01-29'], 6), ...periods(['2026-02-26'], 1)];
  assert.equal(predict(days, '2026-02-27').periodLength, 5);
});

check('short cycle (21 days, 7-day period): menstrual wins over ovulatory, no follicular days', () => {
  const phases = Array.from({ length: 21 }, (_, i) => phaseOf(i + 1, 21, 7));
  assert.equal(phases.filter((x) => x === 'menstrual').length, 7);
  assert.equal(phases[7], 'ovulatory');
  assert.equal(phases.includes('follicular'), false);
  assert.equal(phases[20], 'luteal');
});

check('calendar marks: logged period, fertile, ovulation, predicted (3 cycles ahead), nothing past that', () => {
  const today = '2026-12-05';
  const p = predict(regular, today);
  const ps = periodsOf(regular);
  const mark = (d) => markOf(d, today, ps, p);
  assert.equal(mark('2026-11-25'), 'period');
  assert.equal(mark('2026-12-03'), 'fertile');
  assert.equal(mark('2026-12-07'), 'ovulation');
  assert.equal(mark('2026-12-15'), null);
  assert.equal(mark('2026-12-22'), 'predicted');
  assert.equal(mark('2026-12-26'), 'predicted');
  assert.equal(mark('2026-12-27'), null);
  assert.equal(mark('2027-01-04'), 'ovulation'); // next cycle: Dec 22 + 13
  assert.equal(mark('2027-01-19'), 'predicted');
  assert.equal(mark('2027-02-16'), 'predicted');
  assert.equal(mark('2027-03-16'), null);
  assert.equal(mark('2026-08-15'), null);
});

check('late: no predicted period on past days', () => {
  const today = '2026-12-25';
  const p = predict(regular, today);
  const mark = (d) => markOf(d, today, periodsOf(regular), p);
  assert.equal(mark('2026-12-23'), null);
  assert.equal(mark('2026-12-25'), null);
  assert.equal(mark('2026-12-26'), 'predicted');
});

console.log(`ALL CYCLE PREDICTION CHECKS PASSED (${n} checks)`);

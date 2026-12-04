import assert from 'node:assert/strict';
import test from 'node:test';
import { statPeriod, statPeriodLabel, statPeriods } from './stat-periods';

test('calendar seasons group December with the following January and February', () => {
  for (const date of ['2025-12-01', '2026-01-31', '2026-02-28']) assert.equal(statPeriod({ ride_date: date }, 'season'), '2025-12');
  for (const [date, key] of [['2026-03-01','2026-03'],['2026-05-31','2026-03'],['2026-06-01','2026-06'],['2026-08-31','2026-06'],['2026-09-01','2026-09'],['2026-11-30','2026-09']]) {
    assert.equal(statPeriod({ ride_date: date }, 'season'), key);
  }
  assert.equal(statPeriodLabel('2025-12','season'), 'Winter 2025–26');
  assert.equal(statPeriodLabel('2026-06','season'), 'Summer 2026');
});
test('monthly and seasonal totals keep years separate and fall back to recorded creation dates', () => {
  const rides = [{ride_date:'2025-12-15'}, {ride_date:'2026-01-03'}, {ride_date:'2026-12-15'}, {created_date:'2027-02-01T01:00:00Z'}];
  assert.equal(rides.filter(r => statPeriod(r,'season') === '2025-12').length, 2);
  assert.equal(rides.filter(r => statPeriod(r,'season') === '2026-12').length, 2);
  assert.equal(statPeriod(rides[0],'month'), '2025-12');
  assert.equal(statPeriod({},'month'), '');
  assert.equal(statPeriod({ride_date:'2026-99-01'},'month'), '');
  const seasons = statPeriods(rides,'season',new Date('2027-02-01T00:00:00Z'));
  assert.equal(seasons[0], '2026-12');
  assert.ok(seasons.includes('2025-12'));
  assert.equal(new Set(seasons).size, seasons.length);
  assert.equal(statPeriods([],'month',new Date('2026-01-01T00:00:00Z'))[1], '2025-12');
});

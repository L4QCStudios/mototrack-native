import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { eventWindowFromForm, formatEventTime } from './event-time';
import { GROUP_INVITE_INPUT_PROPS, groupJoinCommand, normalizeGroupInviteCode } from './group-invites';

test('opaque generated invite codes survive typed, pasted and deep-link client paths', () => {
  let code = '';
  do { code = randomBytes(16).toString('base64url'); } while (!/[a-z]/.test(code) || !/[A-Z]/.test(code));
  const link = new URL('https://example.invalid/group-join');
  link.searchParams.set('code', code);
  for (const input of [code, ` ${code}\n`, [link.searchParams.get('code')!]]) {
    assert.deepEqual(groupJoinCommand(normalizeGroupInviteCode(input)), { kind: 'group.join', code });
  }
  assert.deepEqual(GROUP_INVITE_INPUT_PROPS, { autoCapitalize: 'none', autoCorrect: false, spellCheck: false });
});

test('event creation and display honor the event zone instead of device/viewer zones', () => {
  const before = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    const window = eventWindowFromForm('2027-07-01', '8:30', '13:00', 'Asia/Kathmandu');
    assert.equal(window.starts_at, '2027-07-01T02:45:00.000Z');
    assert.equal(window.ends_at, '2027-07-01T07:15:00.000Z');
    process.env.TZ = 'Europe/Paris';
    const display = formatEventTime(window.starts_at!, window.timezone, 'en-GB');
    assert.match(display, /8:30/);
    assert.doesNotMatch(display, /4:45/);
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
});

test('event offsets use the event date, including summer, winter and midnight', () => {
  assert.equal(eventWindowFromForm('2027-07-01', '09:00', '10:00', 'America/New_York').starts_at, '2027-07-01T13:00:00.000Z');
  assert.equal(eventWindowFromForm('2027-12-01', '09:00', '10:00', 'America/New_York').starts_at, '2027-12-01T14:00:00.000Z');
  assert.equal(eventWindowFromForm('2027-07-01', '00:00', '01:00', 'Pacific/Kiritimati').starts_at, '2027-06-30T10:00:00.000Z');
});

test('event windows reject nonexistent or ambiguous DST times instead of guessing', () => {
  assert.throws(() => eventWindowFromForm('2027-03-14', '02:30', '04:00', 'America/New_York'), /does not exist/);
  assert.throws(() => eventWindowFromForm('2027-11-07', '01:30', '04:00', 'America/New_York'), /occurs twice/);
});

test('event windows validate zones, calendar dates, paired times and ordering', () => {
  assert.throws(() => eventWindowFromForm('2027-02-29', '09:00', '10:00', 'UTC'), /calendar date/);
  assert.throws(() => eventWindowFromForm('2027-07-01', '09:00', '10:00', 'Not/A_Zone'), /IANA/);
  assert.throws(() => eventWindowFromForm('2027-07-01', '09:00', '', 'UTC'), /both/);
  assert.throws(() => eventWindowFromForm('2027-07-01', '09:00', '08:00', 'UTC'), /end after/);
  assert.throws(() => eventWindowFromForm('2027-07-01', '25:00', '26:00', 'UTC'), /24-hour/);
  assert.deepEqual(eventWindowFromForm('2027-07-01', '', '', 'UTC'), { starts_at: null, ends_at: null, timezone: 'UTC' });
});

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const jsx = (type, props) => ({ type, props });
const jsxRuntime = { jsx, jsxs: jsx };
function load(file, ports) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, Date, Intl, Error, require(name) {
    if (name === '@/components/community') return { CommunityScreeningNotice: 'CommunityScreeningNotice' };
    if (name in ports) return ports[name];
    throw new Error('Unexpected event test dependency: ' + name);
  } }, { filename: file });
  return exports;
}
const time = load(path.join(root, 'lib/event-time.ts'), {});
const rideTypes = load(path.join(root, 'lib/types.ts'), {});
const validation = load(path.join(root, 'lib/event-form.ts'), { './event-time': time });
const plain = value => JSON.parse(JSON.stringify(value));
function find(node, predicate) {
  if (!node) return undefined;
  if (Array.isArray(node)) {
    for (const child of node) { const found = find(child, predicate); if (found) return found; }
  } else {
    if (predicate(node)) return node;
    return find(node.props?.children, predicate);
  }
}
function harness(create = async () => ({ id: 'fixture' }), kind = 'EventForm', options = {}) {
  let active = [], cursor = 0, tree, closed = 0, open = true;
  const cells = [], requests = [];
  function cell(initial) {
    const store = active, at = cursor++;
    if (!(at in store)) store[at] = typeof initial === 'function' ? initial() : initial;
    return [store[at], value => { store[at] = typeof value === 'function' ? value(store[at]) : value; }];
  }
  const react = { useState: cell, useRef: value => cell({ current: value })[0], forwardRef: fn => fn };
  const theme = { C: {}, M: {}, s: {}, space: {} };
  const fieldPorts = { react, 'react/jsx-runtime': jsxRuntime, 'react-native': { TextInput: 'TextInput', View: 'View', Text: 'Text' },
    './typography': { Label: 'Label' }, './theme': theme,
    './localization': { useNativeLocalization: () => ({ translate: value => value, normalizeNumberInput: value => value }), useScriptStyle: () => ({}) } };
  const { Field } = load(path.resolve(root, '../mototrack-ui/src/components/native/input.tsx'), fieldPorts);
  const ports = {
    react, 'react/jsx-runtime': jsxRuntime, 'react-native': { View: 'View' }, 'expo-router': { router: {} },
    '@/components/Sheet': { Sheet: 'Sheet', PhotoField: 'PhotoField' },
    '@/components/EventMeetingPointField': { EventMeetingPointField: 'EventAreaField' },
    '@/lib/data': { useRedline: () => options.account?.() ?? ({ uid: 'fixture-user', user: { id: 'fixture-user' }, me: { display_name: 'Fixture' }, myBikes: options.willLock ? [{ id: 'existing' }] : [] }),
      useWrite: () => ({ async create(entity, data) { requests.push({ entity, data: plain(data) }); return create(entity, data); } }),
      errMsg: (error, fallback) => error?.data?.error || fallback },
    '@/lib/geo': {}, '@/lib/event-time': time, '@/lib/event-form': validation,
    '@/lib/types': rideTypes,
    '@/lib/localization/runtime': { numberInput: Number },
    '@workspace/mototrack-ui/components/native/alert': { Message: 'Message' },
    '@workspace/mototrack-ui/components/native/button': { Button: 'Button' },
    '@workspace/mototrack-ui/components/native/chip': { Chip: 'Chip', ChipSelect: 'ChipSelect' },
    '@workspace/mototrack-ui/components/native/haptics': { success() {}, warn() {} },
    '@workspace/mototrack-ui/components/native/input': { Field },
    '@workspace/mototrack-ui/components/native/typography': { Caps: 'Caps', Body: 'Body' },
    '@workspace/mototrack-ui/components/native/theme': theme,
  };
  const forms = load(path.join(root, 'components/forms.tsx'), ports);
  const h = {
    requests, get closed() { return closed; },
    render() { active = cells; cursor = 0; tree = forms[kind]({ open, bike: null, ...options, onClose() { closed++; open = false; } }); return tree; },
    node(id) { return find(tree, n => n.props?.testID === id); },
    field(id) {
      active = []; cursor = 0;
      return find(Field(h.node(id).props, null), n => n.type === 'TextInput');
    },
    edit(id, value, render = true) { h.field(id).props.onChangeText(value); if (render) h.render(); },
    save() { return h.node(kind === 'BikeForm' ? 'bike-save' : 'event-save').props.onPress(); },
    close() { tree.props.onClose(); }, reopen() { open = true; h.render(); },
    message() { return find(tree, n => n.type === 'Message').props.text; },
  };
  h.render(); return h;
}
const valid = h => { h.edit('event-title', 'Sunrise coffee loop'); h.edit('event-date', '2027-06-01');
  find(h.render(), n => n.type === 'EventAreaField').props.onSelect({ label: 'Salt Lake City, US', lat: 40.78, lng: -111.93, timezone: 'America/Denver' }); h.render(); };
test('adding a free extra explicitly warns it will lock and preserves the entered information', async () => {
  const h = harness(async () => ({ id: 'extra', locked: true }), 'BikeForm', { willLock: true });
  assert.match(h.message(), /saved as a locked Garage card/);
  assert.equal(h.node('bike-save').props.label, 'Save locked bike');
  h.edit('bike-nickname', 'Future tourer'); h.edit('bike-make', 'Honda'); h.edit('bike-model', 'Gold Wing');
  await h.save();
  assert.equal(h.closed, 1); assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].entity, 'Motorcycle');
  assert.equal(h.requests[0].data.nickname, 'Future tourer');
  assert.equal(h.requests[0].data.make, 'Honda');
  assert.equal(h.requests[0].data.model, 'Gold Wing');
  assert.equal(h.requests[0].data.is_primary, false);
});
test('real shared Field forwards text and keyboard blur without dropping parent values', async () => {
  const h = harness(); valid(h);
  const title = h.field('event-title'), date = h.field('event-date');
  title.props.onFocus({ nativeEvent: {} }); title.props.onBlur({ nativeEvent: {} });
  date.props.onFocus({ nativeEvent: {} }); date.props.onBlur({ nativeEvent: {} });
  h.render();
  assert.equal(h.field('event-title').props.value, 'Sunrise coffee loop');
  assert.equal(h.field('event-date').props.value, '2027-06-01');
  await h.save();
  assert.equal(h.requests[0].data.event_date, '2027-06-01');
});
for (const [title, date, field, pattern] of [
  ['', '2027-06-01', 'title', /Enter a title/],
  ['Sunrise', '', 'date', /Choose a suggested date/],
  ['Sunrise', '06/01/2027', 'date', /YYYY-MM-DD/],
  ['Sunrise', '2027-02-29', 'date', /does not exist/],
  ['Sunrise', '2027-04-31', 'date', /does not exist/],
  ['Sunrise', '0000-01-01', 'date', /does not exist/],
]) {
  test('field-specific feedback: ' + JSON.stringify({ title, date }), async () => {
    const h = harness(); h.edit('event-title', title); h.edit('event-date', date);
    await h.save(); h.render();
    assert.equal(h.requests.length, 0);
    assert.match(h.node('event-' + field).props.error, pattern);
    assert.match(h.message(), pattern);
    assert.equal(h.node('event-title').props.value, title);
    assert.equal(h.node('event-date').props.value, date);
  });
}
test('final text events are read even by an older Save callback before another render', async () => {
  const h = harness(); valid(h);
  const save = h.node('event-save').props.onPress;
  h.edit('event-title', 'Last edit', false); h.edit('event-date', '2028-02-29', false);
  await save();
  assert.equal(h.requests[0].data.title, 'Last edit');
  assert.equal(h.requests[0].data.event_date, '2028-02-29');
});
test('date suggestions select and submit the exact full calendar date shown', async () => {
  const h = harness(); valid(h); h.edit('event-title', 'Suggested date');
  const chip = find(h.render(), n => n.type === 'Chip' && n.props.testID?.startsWith('event-date-'));
  chip.props.onPress(); h.render();
  assert.equal(h.field('event-date').props.value, chip.props.label);
  await h.save(); assert.equal(h.requests[0].data.event_date, chip.props.label);
});
test('new events require an area and persist its latest coordinates and suggested timezone', async () => {
  const h = harness(); h.edit('event-title', 'Public meeting area'); h.edit('event-date', '2027-06-01');
  await h.save(); h.render(); assert.equal(h.requests.length, 0); assert.match(h.message(), /Confirm a meeting point/);
  find(h.render(), n => n.type === 'EventAreaField').props.onSelect({ label: 'Rome, Italy', lat: 41.9, lng: 12.5, timezone: 'Europe/Rome' });
  await h.save();
  assert.equal(h.requests[0].data.location_lat, 41.9); assert.equal(h.requests[0].data.location_lng, 12.5);
  assert.equal(h.requests[0].data.timezone, 'Europe/Rome'); assert.equal(h.requests[0].data.region, 'Rome, Italy');
});
test('a past date is flagged before Save and never sends a create request', async () => {
  const h = harness(); valid(h); h.edit('event-date', '2001-01-01');
  assert.match(h.node('event-date').props.error, /already passed/);
  await h.save(); assert.equal(h.requests.length, 0);
});
test('picking a replacement meeting point invalidates the previous confirmation', async () => {
  const h = harness(); valid(h);
  find(h.render(), n => n.type === 'EventAreaField').props.onPendingChange();
  await h.save(); h.render();
  assert.equal(h.requests.length, 0); assert.match(h.message(), /Confirm a meeting point/);
});
test('past-date validation follows the meeting timezone across midnight and the date line', () => {
  const now = new Date('2026-11-29T00:30:00Z');
  assert.equal(validation.eventFieldErrors('Ride', '2026-11-28', 'America/Denver', now).date, undefined);
  assert.match(validation.eventFieldErrors('Ride', '2026-11-28', 'UTC', now).date, /already passed/);
  const crossing = new Date('2026-11-29T10:30:00Z');
  assert.equal(validation.eventFieldErrors('Ride', '2026-11-29', 'Pacific/Honolulu', crossing).date, undefined);
  assert.match(validation.eventFieldErrors('Ride', '2026-11-29', 'Pacific/Kiritimati', crossing).date, /already passed/);
});
test('new events default to Leisure in the wrapping category selector', () => {
  const h = harness();
  assert.equal(h.node('event-type-Leisure').props.active, true);
  const parent = find(h.render(), n => n.props?.style?.flexWrap === 'wrap' &&
    find(n, child => child.props?.testID === 'event-type-Leisure'));
  assert.ok(parent, 'Categories must wrap instead of running off a narrow sheet');
});
for (const category of rideTypes.RIDE_TYPES) {
  test('event selection submits its exact category: ' + category, async () => {
    const h = harness(); valid(h);
    h.node('event-type-' + category).props.onPress(); h.render();
    assert.equal(h.node('event-type-' + category).props.active, true);
    await h.save(); assert.equal(h.requests[0].data.ride_type, category);
  });
}
test('cancel preserves an unsaved draft; success clears it before reopening', async () => {
  const h = harness(); valid(h); h.close(); h.reopen();
  assert.equal(h.field('event-title').props.value, 'Sunrise coffee loop');
  await h.save(); h.reopen();
  assert.equal(h.field('event-title').props.value, '');
  assert.equal(h.field('event-date').props.value, '');
  assert.equal(h.message(), undefined);
});
test('a failed create keeps every entered value and allows retry', async () => {
  let fail = true;
  const h = harness(async () => { if (fail) throw { data: { error: 'Fixture connection failed' } }; return { id: 'fixture' }; });
  valid(h); h.edit('event-start', '08:30'); h.edit('event-end', '13:00'); h.edit('event-timezone', 'America/Denver');
  await h.save(); h.render();
  assert.equal(h.closed, 0);
  assert.equal(h.field('event-title').props.value, 'Sunrise coffee loop');
  assert.equal(h.field('event-date').props.value, '2027-06-01');
  assert.equal(h.field('event-start').props.value, '08:30');
  assert.match(h.message(), /connection failed/);
  fail = false; await h.save();
  assert.equal(h.requests.length, 2); assert.equal(h.closed, 1);
});
test('pending save locks edits and close; repeated taps cannot create duplicates', async () => {
  let finish;
  const h = harness(() => new Promise(resolve => { finish = resolve; })); valid(h);
  const save = h.node('event-save').props.onPress;
  const pending = save(); void save(); h.render(); h.close();
  assert.equal(h.closed, 0); assert.equal(h.field('event-title').props.editable, false);
  h.edit('event-title', 'Must not overwrite pending draft');
  assert.equal(h.field('event-title').props.value, 'Sunrise coffee loop');
  assert.equal(h.requests.length, 1);
  finish({ id: 'fixture' }); await pending;
  assert.equal(h.closed, 1);
});
for (const [date, start, end, zone, error] of [
  ['2027-06-01', '08:30', '', 'UTC', /both/],
  ['2027-06-01', '', '', 'Wrong/Zone', /IANA/],
  ['2027-03-14', '02:30', '04:00', 'America/New_York', /does not exist/],
  ['2027-11-07', '01:30', '04:00', 'America/New_York', /occurs twice/],
]) {
  test('optional window is not guessed: ' + [date, start, zone].join(' '), async () => {
    const h = harness(); valid(h); h.edit('event-date', date); h.edit('event-start', start);
    h.edit('event-end', end); h.edit('event-timezone', zone);
    await h.save(); h.render(); assert.equal(h.requests.length, 0); assert.match(h.message(), error);
  });
}
test('valid optional times resolve in the selected event zone', async () => {
  const h = harness(); valid(h); h.edit('event-start', '08:30'); h.edit('event-end', '13:00'); h.edit('event-timezone', 'Asia/Kathmandu');
  await h.save(); assert.equal(h.requests[0].data.starts_at, '2027-06-01T02:45:00.000Z');
});
for (const [zone, now, expected] of [
  ['America/Denver', '2026-11-28T01:30:00Z', '2026-11-27'],
  ['Pacific/Kiritimati', '2026-11-27T13:30:00Z', '2026-11-28'],
  ['America/New_York', '2027-03-14T04:30:00Z', '2027-03-13'],
  ['America/New_York', '2027-11-07T03:30:00Z', '2027-11-06'],
  ['UTC', '2027-12-31T23:30:00Z', '2027-12-31'],
]) {
  test('suggestions use local calendar days across midnight/DST: ' + zone + ' ' + now, () => {
    const dates = time.suggestedEventDates(zone, new Date(now));
    assert.equal(dates[0], expected);
    for (const [i, offset] of [0, 1, 2, 5, 6, 7].entries()) {
      const d = new Date(expected + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + offset);
      assert.equal(dates[i], d.toISOString().slice(0, 10));
    }
  });
}
test('create does not finish until existing collection refresh is requested and completed', async () => {
  const keys = [], api = { getGetCrossedRidersQueryKey: () => ['/crossed/'], getGetRideUsageQueryKey: () => ['/usage'],
    getGetPersonalStatsQueryKey: () => ['/stats'],
    getGetRideSocialQueryKey: () => ['/social'], getListRedlineEntitiesQueryKey: entity => ['/entities', entity],
    getGetRedlineDataQueryKey: () => ['/data'], getGetGarageQueryKey: () => ['/garage'], useCreateRedlineEntity: () => ({ mutateAsync: async () => ({ id: 'fixture' }) }),
    useUpdateRedlineEntity: () => ({}), useDeleteRedlineEntity: () => ({}), useUploadRedlinePhoto: () => ({}) };
  let finishRefresh;
  const refresh = new Promise(resolve => { finishRefresh = resolve; });
  let reportRefresh;
  const requested = new Promise(resolve => { reportRefresh = resolve; });
  const { useWrite } = load(path.join(root, 'lib/data.ts'), {
    react: { useRef: value => ({ current: value }) }, '@clerk/expo': { useAuth: () => ({ userId: 'fixture-owner' }) },
    'expo-router': {}, '@workspace/api-client-react': api,
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries(options) { keys.push(options); reportRefresh(); return refresh; } }) },
  });
  let completed = false;
  const pending = useWrite().create('Event', {}).then(() => { completed = true; });
  await requested;
  assert.equal(completed, false);
  assert.ok(keys.some(k => k.queryKey?.[0] === '/data'));
  finishRefresh(); await pending; assert.equal(completed, true);
});
test('event details and RSVP are sibling targets, never nested interactive buttons', async () => {
  const pushes = [], writes = [];
  const fixture = { id: 'fixture-event', title: 'Fixture event', event_date: '2027-06-01', created_date: '', invite_types: [] };
  const ports = {
    react: { useState: value => [value, () => {}], useRef: value => ({ current: value }), useCallback: fn => fn, useEffect() {} }, 'react/jsx-runtime': jsxRuntime,
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', FlatList: 'FlatList' },
    '@expo/vector-icons': { Feather: 'Feather' }, 'expo-router': { useIsFocused: () => true, useFocusEffect() {}, router: { push: value => pushes.push(value) } },
    '@tanstack/react-query': { useQuery: () => ({}), useQueryClient: () => ({ invalidateQueries: async () => {} }) },
    '@workspace/api-client-react': { useGetMyEvents: () => ({}), useGetNearbyEvents: () => ({}) },
    '@/components/EventAreaField': { EventAreaField: 'EventAreaField' }, '@/lib/event-location': {},
    '@/components/official-event': { EventHostLine: 'EventHostLine', OfficialEventBadge: 'OfficialEventBadge', officialPanelStyle: () => null }, '@/lib/types': rideTypes,
    '@/components/forms': { EventForm: 'EventForm' }, '@/components/ui': { ScreenTop: 'ScreenTop', content: {} },
    '@/components/media': { MediaImage: 'MediaImage' }, '@/components/social': { EventChip: 'EventChip' },
    '@/lib/geo': { eventDate: value => value, isDemo: () => false },
    '@/lib/event-time': time,
    '@/lib/localization/runtime': { trCount: (key, count) => `${count} ${key}` },
    '@/lib/data': { useRedline: () => ({ uid: 'fixture-owner', events: [fixture], rsvps: [] }),
      useWrite: () => ({ create: async (...args) => writes.push(args) }) },
  };
  const families = { button: ['Button'], card: ['Panel'], chip: ['Chip'], 'empty-state': ['EmptyState'], layout: ['PageHeader'],
    loading: ['LoadingBlock'], alert: ['Message'], typography: ['Body', 'Caps', 'Mono', 'Heading'] };
  for (const [family, names] of Object.entries(families)) {
    ports['@workspace/mototrack-ui/components/native/' + family] = Object.fromEntries(names.map(n => [n, n]));
  }
  ports['@workspace/mototrack-ui/components/native/haptics'] = { success() {}, tap() {}, warn() {} };
  ports['@workspace/mototrack-ui/components/native/theme'] = { C: {}, M: {}, T: { h3: {} }, radii: {}, s: {}, space: {} };
  const Events = load(path.join(root, 'app/(tabs)/events.tsx'), ports).default;
  const list = find(Events(), n => n.type === 'FlatList');
  assert.deepEqual(plain(list.props.data), [], 'The old worldwide event list must not be used without a chosen nearby area');
  const card = list.props.renderItem({ item: fixture });
  const link = find(card, n => n.props?.testID === 'event-fixture-event');
  const rsvp = find(card, n => n.props?.testID === 'rsvp-fixture-event');
  assert.equal(card.props.onPress, undefined);
  assert.equal(link.props.accessibilityRole, 'link');
  assert.equal(find(link, n => n === rsvp), undefined);
  link.props.onPress(); assert.equal(pushes[0].params.eventId, fixture.id);
  await rsvp.props.onPress(); assert.equal(writes[0][0], 'EventRsvp');
  assert.equal(pushes.length, 1);
});

// Official MotoTrack publishing: owner-only capability, explicit opt-in, account-bound drafts.
const owner = { uid: 'owner', user: { id: 'owner', can_publish_official_events: true }, me: { display_name: 'Dev Handle' }, myBikes: [] };
const rider = { uid: 'rider', user: { id: 'rider' }, me: { display_name: 'Rider B' }, myBikes: [] };
test('normal accounts never see the publisher choice and never send is_official', async () => {
  const h = harness(undefined, 'EventForm', { account: () => rider }); valid(h);
  assert.equal(h.node('event-publisher'), undefined);
  assert.equal(h.node('event-publisher-official'), undefined);
  await h.save();
  assert.equal('is_official' in h.requests[0].data, false);
  assert.equal(h.requests[0].data.organizer_name, 'Rider B');
});
test('capability holder posts personal by default and official only when opted in', async () => {
  const h = harness(undefined, 'EventForm', { account: () => owner }); valid(h);
  assert.ok(h.node('event-publisher'));
  assert.equal(h.node('event-publisher-personal').props.active, true);
  await h.save();
  assert.equal('is_official' in h.requests[0].data, false);
  assert.equal(h.requests[0].data.organizer_name, 'Dev Handle');
  h.reopen(); valid(h);
  h.node('event-publisher-official').props.onPress(); h.render();
  assert.equal(h.node('event-save').props.label, 'Post official event');
  await h.save();
  assert.equal(h.requests[1].data.is_official, true);
  assert.equal(h.requests[1].data.organizer_name, 'MotoTrack');
  assert.equal(JSON.stringify(h.requests[1].data).includes('Dev Handle'), false);
});
test('an official draft never posts after switching to another account', async () => {
  let who = owner;
  const h = harness(undefined, 'EventForm', { account: () => who }); valid(h);
  h.node('event-publisher-official').props.onPress(); h.render();
  const staleSave = h.node('event-save').props.onPress;
  who = rider; h.render();
  await staleSave();
  assert.equal(h.requests.length, 0);
  h.render();
  assert.equal(h.node('event-publisher'), undefined);
  assert.equal(h.node('event-title').props.value, '');
  valid(h); await h.save();
  assert.equal('is_official' in h.requests[0].data, false);
  assert.equal(h.requests[0].data.organizer_name, 'Rider B');
});
test('revoked capability blocks an official opt-in instead of silently posting', async () => {
  let who = owner;
  const h = harness(undefined, 'EventForm', { account: () => who }); valid(h);
  h.node('event-publisher-official').props.onPress(); h.render();
  who = { ...owner, user: { id: 'owner' } }; h.render();
  await h.save();
  assert.equal(h.requests.length, 0);
  h.render(); assert.match(h.message(), /can no longer publish official/);
  await h.save();
  assert.equal(h.requests.length, 1);
  assert.equal('is_official' in h.requests[0].data, false);
});

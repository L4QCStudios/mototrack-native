const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');

function load(relative, ports, globals = {}) {
  const filename = path.join(root, relative);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Date, Error, AbortSignal, setTimeout, clearTimeout, ...globals,
    require(name) {
      if (name === '@/lib/localization/runtime') return { trCount: (key, n) => `${n} ${n === 1 ? key.replace(/s$/, '') : key}` };
      if (name in ports) return ports[name];
      throw new Error('Unexpected discovery dependency: ' + name);
    },
  }, { filename });
  return exports;
}
function find(node, predicate) {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const child of node) { const found = find(child, predicate); if (found) return found; }
  } else {
    if (predicate(node)) return node;
    return find(node.props?.children, predicate);
  }
}
const utah = { lat: 40.76, lng: -111.89, label: 'Utah phone area', timezone: 'America/Denver' };
const colorado = { lat: 39.74, lng: -104.99, label: 'Colorado phone area', timezone: 'America/Denver' };
const commitment = { id: 'utah-commitment', title: 'Joined Utah ride', region: 'Utah',
  event_date: '2027-04-30', my_rsvp_id: 'saved-rsvp', invite_types: [] };

function screenHarness() {
  const cells = [], pending = [], listeners = new Set(), calls = [], queries = [], writes = [];
  let cursor = 0, dirty = true, tree, owner = 'rider-a', phone = utah, failure = null, waiting = null;
  const equal = (a, b) => !!a && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const cell = () => cells[cursor++] ?? (cells[cursor - 1] = {});
  const react = {
    useState(initial) {
      const slot = cell();
      if (!('value' in slot)) slot.value = typeof initial === 'function' ? initial() : initial;
      return [slot.value, next => {
        const value = typeof next === 'function' ? next(slot.value) : next;
        if (!Object.is(slot.value, value)) { slot.value = value; dirty = true; }
      }];
    },
    useRef(initial) { const slot = cell(); return slot.ref ?? (slot.ref = { current: initial }); },
    useCallback(fn, deps) {
      const slot = cell();
      if (!equal(slot.deps, deps)) { slot.deps = deps; slot.fn = fn; }
      return slot.fn;
    },
    useEffect(fn, deps) {
      const slot = cell();
      if (!equal(slot.deps, deps)) {
        slot.deps = deps;
        pending.push(() => { slot.cleanup?.(); slot.cleanup = fn(); });
      }
    },
  };
  const qc = { invalidateQueries: async () => {} };
  const ports = {
    react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', FlatList: 'FlatList',
      AppState: { addEventListener(_name, fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } } },
    'expo-router': { useIsFocused: () => true,
      useFocusEffect(fn) {
        const slot = cell();
        if (slot.fn !== fn) {
          slot.fn = fn; pending.push(() => { slot.cleanup?.(); slot.cleanup = fn(); });
        }
      }, router: { push() {} } },
    '@expo/vector-icons': { Feather: 'Feather' },
    '@tanstack/react-query': { useQueryClient: () => qc },
    '@workspace/api-client-react': {
      useGetNearbyEvents(params, options) {
        queries.push({ kind: 'nearby', params, options });
        return { data: { items: [], has_more: false }, isLoading: false };
      },
      useGetMyEvents(params, options) {
        queries.push({ kind: 'mine', params, options });
        return { data: { items: owner === 'rider-a' ? [commitment] : [], has_more: false }, isLoading: false };
      },
    },
    '@/lib/event-location': { currentEventArea: async (ask, uid) => {
      calls.push({ ask, uid }); if (waiting) return waiting;
      if (failure) throw failure; return phone;
    } },
    '@/lib/data': { useRedline: () => ({ uid: owner, me: { region: 'Account home in Utah' }, rsvps: [] }),
      useWrite: () => ({ create: (...args) => writes.push(args), remove: (...args) => writes.push(args) }) },
    '@/components/EventAreaField': { EventAreaField: 'EventAreaField' },
    '@/components/forms': { EventForm: 'EventForm' },
    '@/components/ui': { ScreenTop: 'ScreenTop', ErrorState: 'ErrorState', content: {} },
    '@/components/media': { MediaImage: 'MediaImage' }, '@/components/social': { EventChip: 'EventChip' },
    '@/components/official-event': { EventHostLine: 'EventHostLine', OfficialEventBadge: 'OfficialEventBadge', officialPanelStyle: () => null },
    '@/lib/types': { isOfficialEvent: e => e?.is_official === true && e.organizer_id === 'mototrack-official' },
    '@/lib/geo': { eventDate: date => date, isDemo: () => false },
    '@/lib/event-time': { formatEventTime: date => date },
  };
  const families = { button: ['Button'], card: ['Panel'], chip: ['Chip'], 'empty-state': ['EmptyState'],
    layout: ['PageHeader'], loading: ['LoadingBlock'], alert: ['Message'], typography: ['Body', 'Caps', 'Mono', 'Heading'] };
  for (const [family, names] of Object.entries(families))
    ports['@workspace/mototrack-ui/components/native/' + family] = Object.fromEntries(names.map(name => [name, name]));
  ports['@workspace/mototrack-ui/components/native/haptics'] = { success() {}, tap() {}, warn() {} };
  ports['@workspace/mototrack-ui/components/native/theme'] = { C: {}, M: {}, T: { h3: {} }, radii: {}, s: {}, space: {} };
  const Screen = load('app/(tabs)/events.tsx', ports).default;
  return {
    calls, queries, writes,
    setPhone(value) { phone = value; }, setOwner(value) { owner = value; dirty = true; },
    setFailure(value) { failure = value; }, setWaiting(value) { waiting = value; },
    async settle() {
      for (let tick = 0; tick < 12; tick++) {
        let renders = 0;
        while (dirty) {
          assert.ok(++renders < 30, 'effects must settle without a render loop');
          dirty = false; cursor = 0; tree = Screen();
          while (pending.length) pending.shift()();
        }
        await Promise.resolve();
      }
      return tree;
    },
    header() { return find(tree, node => node.type === 'FlatList').props.ListHeaderComponent; },
    list() { return find(tree, node => node.type === 'FlatList'); },
    press(id) { find(this.header(), node => node.props?.testID === id).props.onPress(); },
    async appState(state) { for (const fn of [...listeners]) fn(state); await this.settle(); },
    node(id) { return find(this.header(), node => node.props?.testID === id); },
    latest(kind) { return this.queries.findLast(query => query.kind === kind); },
  };
}

test('travel refreshes phone discovery automatically and retains Utah commitments above Colorado results', async () => {
  const h = screenHarness(); await h.settle();
  assert.equal(h.latest('nearby').params.lat, utah.lat);
  await h.appState('background'); h.setPhone(colorado); await h.appState('active');
  assert.equal(h.latest('nearby').params.lat, colorado.lat);
  assert.equal(h.latest('nearby').params.lng, colorado.lng);
  assert.ok(h.node('committed-event-' + commitment.id));
  assert.equal(h.latest('mine').options.query.enabled, true);
  assert.deepEqual(JSON.parse(JSON.stringify(h.latest('mine').params)), { page: 1 });
  assert.equal(h.writes.length, 0, 'travel must not change RSVPs');
});

test('denied GPS and pending location cannot hide Going / My events', async () => {
  const h = screenHarness(); h.setFailure(new Error('Location permission denied')); await h.settle();
  assert.equal(h.latest('nearby').options.query.enabled, false);
  assert.ok(h.node('committed-event-' + commitment.id));
  h.press('events-commitments-all'); await h.settle();
  assert.equal(h.list().props.data[0].id, commitment.id);
  const count = h.calls.length; await h.appState('background'); await h.appState('active');
  assert.equal(h.calls.length, count, 'the account list must not request GPS');
  const pending = screenHarness(); pending.setWaiting(new Promise(() => {})); await pending.settle();
  assert.ok(pending.node('committed-event-' + commitment.id));
  pending.press('events-mine'); await pending.settle();
  assert.equal(pending.list().props.data[0].id, commitment.id);
});

test('tapping Nearby again refreshes instead of leaving the selected area blank', async () => {
  const h = screenHarness(); await h.settle(); const count = h.calls.length;
  h.setPhone(colorado); h.press('events-nearby'); await h.settle();
  assert.equal(h.calls.length, count + 1);
  assert.equal(h.calls.at(-1).ask, true, 'only the explicit location action asks for permission');
  assert.equal(h.latest('nearby').params.lat, colorado.lat);
  assert.equal(h.latest('nearby').options.query.enabled, true);
});

test('manual browsing can return to the phone and is never inherited by another account', async () => {
  const h = screenHarness(); h.setFailure(new Error('Location permission denied')); await h.settle();
  find(h.header(), node => node.type === 'EventAreaField').props.onSelect(colorado, 'search');
  await h.settle(); assert.ok(h.node('events-follow-phone'));
  h.setFailure(null); h.press('events-follow-phone'); await h.settle();
  assert.equal(h.latest('nearby').params.lat, utah.lat);
  find(h.header(), node => node.props?.label === 'Change area').props.onPress();
  await h.settle();
  find(h.header(), node => node.type === 'EventAreaField').props.onSelect(colorado, 'search');
  await h.settle(); assert.ok(h.node('events-follow-phone'));
  h.setOwner('rider-b'); await h.settle();
  assert.equal(h.latest('nearby').params.lat, utah.lat);
  assert.equal(h.node('events-follow-phone'), undefined);
  assert.equal(h.latest('mine').options.query.queryKey[1], 'rider-b');
  assert.equal(h.node('committed-event-' + commitment.id), undefined);
});

test('an old location lookup cannot overwrite the next account area after it finishes', async () => {
  let finish;
  const h = screenHarness(); h.setWaiting(new Promise(resolve => { finish = resolve; }));
  await h.settle();
  h.setWaiting(null); h.setOwner('rider-b'); h.setPhone(colorado); await h.settle();
  finish(utah); await h.settle();
  assert.equal(h.latest('nearby').params.lat, colorado.lat);
  assert.equal(h.latest('nearby').options.query.queryKey[1], 'rider-b');
});

function locationHarness() {
  let now = Date.now(), phone = utah, granted = true, snapshot = {};
  const requests = [], fixes = [];
  class Clock extends Date { static now() { return now; } }
  const appState = { currentState: 'active' };
  const location = {
    Accuracy: { Balanced: 3 },
    getForegroundPermissionsAsync: async () => ({ granted, canAskAgain: true }),
    requestForegroundPermissionsAsync: async () => ({ granted, canAskAgain: true }),
    getLastKnownPositionAsync: async () => null,
    getCurrentPositionAsync: async options => {
      fixes.push(options); return { timestamp: now, coords: { latitude: phone.lat, longitude: phone.lng } };
    },
  };
  const api = load('lib/event-location.ts', {
    'expo-location': location, 'react-native': { AppState: appState, Platform: { OS: 'ios' } },
    './recording/runtime': { getRecordingSnapshot: () => snapshot },
    '@workspace/api-client-react': { getEventAreas: async point => {
      requests.push(point); return { items: [{ ...point, label: 'Phone area', timezone: 'America/Denver' }] };
    } },
  }, { Date: Clock });
  return { api, requests, fixes, appState,
    travel() { now += 3600000; phone = colorado; },
    deny() { granted = false; },
    record() { snapshot = { owner: 'rider-a', draft: { status: 'recording', lastSample: { ...colorado, t: now } } }; },
  };
}

test('real location helper takes a fresh balanced phone fix after travel, not the account region', async () => {
  const h = locationHarness();
  await h.api.currentEventArea(false, 'rider-a'); h.travel();
  await h.api.currentEventArea(false, 'rider-a');
  assert.equal(h.requests[1].lat, colorado.lat); assert.equal(h.requests[1].lng, colorado.lng);
  assert.equal(h.fixes.length, 2); assert.equal(h.fixes[0].accuracy, 3);
});

test('recording reuses ride GPS; denied/background location never falls back to an account area', async () => {
  const h = locationHarness(); h.record(); await h.api.currentEventArea(false, 'rider-a');
  assert.equal(h.requests[0].lat, colorado.lat); assert.equal(h.fixes.length, 0);
  const denied = locationHarness(); denied.deny();
  await assert.rejects(denied.api.currentEventArea(false, 'rider-a'), /Allow location/);
  assert.equal(denied.requests.length, 0);
  denied.appState.currentState = 'background';
  await assert.rejects(denied.api.currentEventArea(false, 'rider-a'), /Open MotoTrack/);
  assert.equal(denied.fixes.length, 0);
});

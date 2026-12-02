const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const jsx = (type, props) => ({ type, props: props ?? {} });
function component(file, name, globals) {
  const text = fs.readFileSync(path.resolve(__dirname, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
  assert.ok(declaration, `Missing real component ${name}`);
  const output = ts.transpileModule(declaration.getText(source), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, ...globals, require(name) {
    assert.equal(name, 'react/jsx-runtime'); return { jsx, jsxs: jsx, Fragment: 'Fragment' };
  } });
  return exports.default ?? exports[name];
}
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object' || !node.type) return [];
  return [node, ...walk(node.props.children), ...walk(node.props.ListHeaderComponent), ...walk(node.props.actions)];
}
const primitives = Object.fromEntries([
  'View', 'ScrollView', 'Text', 'Pressable', 'FlatList', 'ScreenTop', 'Skeleton', 'ErrorState', 'EmptyState',
  'Button', 'PageHeader', 'EventAreaField', 'EventForm', 'Body', 'Caps', 'Heading', 'Mono', 'EventChip',
  'Panel', 'Message', 'StatBlock', 'RideMap', 'RiderRow', 'EventMeetingMap', 'Feather', 'OfficialEventBadge', 'EventHostLine',
].map(name => [name, name]));
function harness() {
  const state = { uid: null, isLoading: false, events: [], rsvps: [] };
  const navigations = [], queries = [];
  const query = { data: undefined, isLoading: false, isError: false };
  const globals = {
    ...primitives, s: { screen: {}, row: {} }, content: {}, space: {}, radii: {}, C: {},
    T: { h3: { size: 20 } }, M: { mapHeight: 100 },
    canManageEvent: (e, uid) => e.is_official ? e.can_manage === true : !!uid && uid === e.created_by_id,
    isOfficialEvent: e => e?.is_official === true && e.organizer_id === 'mototrack-official',
    useRedline: () => state, useWrite: () => ({}), useQueryClient: () => ({}),
    useState: value => [typeof value === 'function' ? value() : value, () => {}],
    useRef: value => ({ current: value }), useEffect() {}, useFocusEffect() {},
    useCallback: fn => fn, useIsFocused: () => true,
    useLocalSearchParams: () => ({ eventId: 'shared-fixture' }),
    useGetNearbyEvents: (_params, opts) => { queries.push(opts); return query; },
    useGetMyEvents: (_params, opts) => { queries.push(opts); return query; },
    useGetSharedRideEvent: (id, opts) => { assert.equal(id, 'shared-fixture'); queries.push(opts); return query; },
    getGetSharedRideEventQueryKey: id => [`/api/redline/social/events/${id}`],
    router: { push: value => navigations.push(value), navigate: value => navigations.push(value) },
    eventDate: () => 'April 30, 2027', formatEventTime: () => '10:00 AM', inviteLink: () => null,
  };
  return { state, queries, navigations, globals };
}
const event = { id: 'shared-fixture', title: 'Direct-entry fixture', created_by_id: 'fixture-owner',
  event_date: '2027-04-30', timezone: 'America/Denver' };

test('Events has meaningful first-render content for a signed-out rider without a chosen location', () => {
  const h = harness();
  const Events = component('../app/(tabs)/events.tsx', 'Events', h.globals);
  const tree = walk(Events());
  assert.ok(tree.some(n => n.type === 'PageHeader' && n.props.title === "Who's riding out?"));
  assert.ok(tree.some(n => n.type === 'EventAreaField'), 'No GPS must offer area selection, not a blank scene');
  assert.ok(tree.some(n => n.props.testID === 'events-nearby'));
  assert.ok(tree.some(n => n.props.testID === 'plan-ride'));
  assert.ok(h.queries.every(q => !q.query.enabled), 'No account-owned or unlocated query may run');
  assert.deepEqual(h.navigations, [], 'Events must not require a Home visit or a tab press');
});

test('a fresh signed-out event route resolves after bootstrap without mounting Home or fetching private aggregates', async () => {
  const h = harness();
  const EventDetail = component('../app/events/[eventId].tsx', 'EventDetail', h.globals);
  h.state.isLoading = true;
  let tree = walk(EventDetail());
  assert.ok(tree.some(n => n.type === 'Skeleton'));
  assert.ok(!tree.some(n => n.type === 'EmptyState'), 'Do not declare a valid link missing before bootstrap finishes');
  h.state.isLoading = false; h.state.events = [event];
  tree = walk(EventDetail());
  assert.ok(tree.some(n => n.type === 'Heading' && n.props.children === event.title));
  const rsvp = tree.find(n => n.props.testID === 'event-rsvp');
  assert.equal(rsvp.props.label, 'Sign in to RSVP');
  assert.ok(h.queries.every(q => !q.query.enabled), 'Guest entry must not fetch authenticated social aggregates');
  assert.deepEqual(h.navigations, []);
  await rsvp.props.onPress();
  assert.deepEqual(h.navigations, ['/login']);
});

test('an unavailable direct event link has a visible recovery path to Events', () => {
  const h = harness();
  const EventDetail = component('../app/events/[eventId].tsx', 'EventDetail', h.globals);
  const tree = walk(EventDetail());
  const missing = tree.find(n => n.type === 'EmptyState');
  assert.equal(missing.props.title, 'Event not found');
  assert.equal(missing.props.action.props.label, 'All events');
  missing.props.action.props.onPress();
  assert.deepEqual(h.navigations, ['/events']);
});

test('the web document preserves injected bootstrap nodes and attributes for cold nested routes', () => {
  const app = jsx('App', { children: 'direct route' });
  const head = jsx('InjectedHead', {}), body = jsx('InjectedBootstrap', {});
  const Root = component('../app/+html.tsx', 'Root', {
    useServerDocumentContext: () => ({
      htmlAttributes: { 'data-cold-route': '/events/shared-fixture' },
      bodyAttributes: { className: 'injected-body' }, headNodes: [head], bodyNodes: [body],
    }),
    tokens: { color: { dark: {} }, foundation: { component: {} } },
    ScrollViewStyleReset: 'ScrollViewStyleReset', BOOT_PLACEHOLDER_ID: 'boot-fixture',
    bootMarkup: '', bootCss: '',
  });
  const root = Root({ children: app }), nodes = walk(root);
  assert.equal(root.props['data-cold-route'], '/events/shared-fixture');
  assert.equal(nodes.find(n => n.type === 'body').props.className, 'injected-body');
  assert.ok(nodes.includes(head), 'Router head assets must not be dropped');
  assert.ok(nodes.includes(body), 'Router bootstrap scripts must not be dropped');
  assert.ok(nodes.indexOf(app) < nodes.indexOf(body), 'Bootstrap scripts must remain after the app root');
});

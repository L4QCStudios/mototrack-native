const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const find = (node, predicate) => {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const child of node) { const found = find(child, predicate); if (found) return found; }
  } else return predicate(node) ? node : find(node.props?.children, predicate);
};
function load(relative, ports) {
  const filename = path.join(__dirname, relative), exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
  { exports, require(name) { assert.ok(name in ports, name); return ports[name]; } });
  return exports;
}
const fixture = { lat: 45.123456, lng: -110.654321, label: 'Remote meeting point', timezone: 'America/Denver' };
test('area chooser offers city and precise map modes and reports map selections as manual', async () => {
  let open = false, selection;
  const { EventAreaField } = load('EventAreaField.tsx', {
    react: { useState: () => [open, next => { open = next; }] }, 'react/jsx-runtime': jsx,
    'react-native': { View: 'View' },
    '@/lib/mototrack-ui/src/components/native/button': { Button: 'Button' },
    '@/lib/mototrack-ui/src/components/native/theme': { space: {} },
    './EventCityAreaField': { EventCityAreaField: 'City' },
    './EventMeetingPointField': { EventMeetingPointField: 'MapPicker' },
  });
  const render = () => EventAreaField({ value: null, onSelect: async (...args) => { selection = args; } });
  assert.ok(find(render(), n => n.type === 'City'));
  find(render(), n => n.props?.testID === 'event-area-map').props.onPress();
  await find(render(), n => n.type === 'MapPicker').props.onSelect(fixture);
  assert.equal(selection[0], fixture); assert.equal(selection[1], 'map');
  assert.ok(find(render(), n => n.type === 'City'));
});
test('moving an existing event across timezones sends no schedule changes', async () => {
  let editing = false, cursor = 0;
  const writes = [], cells = [];
  const event = { id: 'event', created_by_id: 'host', title: 'Ride', timezone: 'Europe/Rome',
    event_date: '2027-06-01', starts_at: '2027-06-01T07:00:00Z', ends_at: '2027-06-01T09:00:00Z',
    location_lat: 41.9, location_lng: 12.5, region: 'Rome' };
  const ports = {
    '@/components/community': { CommunityScreeningNotice: 'CommunityScreeningNotice' },
    '@/lib/types': { isOfficialEvent: () => false },
    '@/components/official-event': { EventHostLine: 'EventHostLine', OfficialEventBadge: 'OfficialEventBadge',
      canManageEvent: () => true, officialPanelStyle: () => null },
    react: { useState(initial) {
      const at = cursor++; if (!(at in cells)) cells[at] = initial;
      return [cells[at], value => { cells[at] = value; if (at === 0) editing = value; }];
    } }, 'react/jsx-runtime': jsx,
    'react-native': { View: 'View', Text: 'Text', ScrollView: 'ScrollView', Pressable: 'Pressable', Linking: {}, Share: {} },
    '@expo/vector-icons': { Feather: 'Feather' },
    'expo-router': { router: {}, useLocalSearchParams: () => ({ eventId: event.id }) },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
    '@/lib/api-client-react': { getGetSharedRideEventQueryKey: () => ['event'], useGetSharedRideEvent: () => ({ data: { event, members: [] }, refetch: async () => {} }) },
    '@/components/EventMeetingPointField': { EventMeetingPointField: 'Picker' },
    '@/components/event-meeting-map': { EventMeetingMap: 'Map' },
    '@/components/media': { MediaImage: 'MediaImage' }, '@/components/ride-map': { RideMap: 'RideMap' },
    '@/components/social': { EventChip: 'EventChip', RiderRow: 'RiderRow', inviteLink: () => null },
    '@/components/ui': { ErrorState: 'ErrorState', ScreenTop: 'ScreenTop', content: {} },
    '@/lib/data': { useRedline: () => ({ uid: 'host', events: [event], rsvps: [], me: {} }),
      useWrite: () => ({ update: async (...args) => writes.push(args) }) },
    '@/lib/geo': { eventDate: x => x }, '@/lib/event-time': { formatEventTime: x => x },
    '@/lib/localization/runtime': { trCount: (key, count) => `${count} ${key}` },
  };
  for (const [family, names] of Object.entries({ button: ['Button'], alert: ['Message'], card: ['Panel'],
    'empty-state': ['EmptyState'], loading: ['Skeleton'], typography: ['Body', 'Caps', 'Heading', 'Mono', 'StatBlock'] })) {
    ports['@/lib/mototrack-ui/src/components/native/' + family] = Object.fromEntries(names.map(n => [n, n]));
  }
  ports['@/lib/mototrack-ui/src/components/native/theme'] = { C: {}, M: {}, T: { h3: {} }, radii: {}, s: {}, space: {} };
  ports['@/lib/mototrack-ui/src/components/native/haptics'] = { success() {}, warn() {} };
  const Detail = load('../app/events/[eventId].tsx', ports).default;
  const render = () => { cursor = 0; return Detail(); };
  find(render(), n => n.props?.testID === 'edit-event-area').props.onPress();
  const picker = find(render(), n => n.type === 'Picker');
  assert.equal(picker.props.scheduleTimezone, event.timezone);
  await picker.props.onSelect(fixture);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [['Event', 'event', {
    location_lat: fixture.lat, location_lng: fixture.lng, region: fixture.label,
  }]]);
  assert.equal(editing, false);
});

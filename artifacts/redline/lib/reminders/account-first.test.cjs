const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = __dirname;
const jsx = (type, props, key) => ({ type, props, key });
function load(file, ports, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.resolve(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { exports, AbortSignal, setTimeout, clearTimeout, ...globals, require(name) {
    if (name in ports) return ports[name];
    throw new Error('Unexpected account reminder dependency: ' + name);
  } });
  return exports;
}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function harness(options = {}) {
  const env = { owner: 'account-a', enabled: true, access: 'ready', token: 'ExponentPushToken[fixture]', rec: { ready: true, status: 'idle' }, ...options };
  const installation = { installation_id: 'fixture', installation_secret: 'fixture-proof', owner: null, ...options.installation };
  const calls = { get: [], patch: [], tokens: [], access: 0, registrations: [], presence: [], detach: [], order: [] };
  const accounts = new Map([['account-a', env.enabled], ['account-b', false]]);
  const garageAccounts = new Map([['account-a', options.garage ?? false], ['account-b', false]]);
  const eventAccounts = new Map([['account-a', options.events ?? false], ['account-b', false]]);
  let cells = [], cleanups = [], deps = [], effects = [], cursor = 0, dirty = false, serial = Promise.resolve(), tree, scopeKey;
  const states = new Set(), networks = new Set();
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useState(initial) {
      const bucket = cells, i = cursor++;
      if (!(i in bucket)) bucket[i] = typeof initial === 'function' ? initial() : initial;
      return [bucket[i], value => { bucket[i] = typeof value === 'function' ? value(bucket[i]) : value; if (bucket === cells) dirty = true; }];
    },
    useRef(initial) { return this.useState ? this.useState({ current: initial })[0] : react.useState({ current: initial })[0]; },
    useEffect(fn, next) {
      const i = cursor++, prior = deps[i];
      if (!prior || next.some((value, n) => !Object.is(value, prior[n]))) {
        deps[i] = next; effects.push(() => { cleanups[i]?.(); cleanups[i] = fn(); });
      }
    },
  };
  const detach = async value => { calls.detach.push(value.owner); if (env.detach) await env.detach(); value.owner = null; value.pushOwner = null; };
  const settings = (enabled, garage_enabled = garageAccounts.get(env.owner) ?? false, event_enabled = eventAccounts.get(env.owner) ?? false) => ({ enabled, garage_enabled, event_enabled, registered_devices: 8, inactivity_hours: 420, excluded_months: [12, 1, 2], summer_kickoff: '06-01', calendar_timezone: 'UTC' });
  const ports = {
    'expo-localization': { getLocales: () => [{ languageTag: 'en-US' }] },
    './device-timezone': { deviceTimezone: () => env.timezone ?? 'America/Denver' },
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@clerk/expo': { useAuth: () => ({ userId: env.owner }) },
    'expo-router': { router: { push(route) { (calls.routes ??= []).push(['push',route]); }, replace(route) { (calls.routes ??= []).push(['replace',route]); } } },
    'react-native': { Platform: { OS: env.os ?? 'ios' }, AppState: { currentState: 'active', addEventListener: (_, fn) => { states.add(fn); return { remove: () => states.delete(fn) }; } } },
    '@react-native-community/netinfo': { __esModule: true, default: { addEventListener: fn => { networks.add(fn); return () => networks.delete(fn); } } },
    '@/lib/recording/provider': { useRecording: () => env.rec },
    './installation': {
      withInstallation(fn) { const next = serial.catch(() => {}).then(() => fn(installation)); serial = next; return next; },
      persistInstallation: async () => {}, detachInstallation: detach,
    },
    './platform': {
      notificationChannel: 'mototrack-silent-v1',
      notificationAccess: async () => { calls.access++; return env.access; },
      pushToken: async ask => { calls.tokens.push(ask); calls.order.push('token'); return env.push ? env.push(ask) : env.token; },
      listenForReminder: (owner, show, tap, rotated) => { env.rotated = rotated; env.show = show; env.tap = tap; return () => {}; },
    },
    '@workspace/api-client-react': {
      getRideReminders: async request => { const owner = request.headers['X-Reminder-Account']; calls.get.push(owner); return env.get ? env.get(owner) : settings(accounts.get(owner)); },
      updateRideReminders: async (input, request) => {
        const owner = request.headers['X-Reminder-Account']; calls.patch.push({ owner, ...input }); calls.order.push('preference');
        if (env.update) return env.update(input, owner);
        if (input.enabled !== undefined) accounts.set(owner, input.enabled);
        if (input.garage_enabled !== undefined) garageAccounts.set(owner, input.garage_enabled);
        if (input.event_enabled !== undefined) eventAccounts.set(owner, input.event_enabled);
        return settings(accounts.get(owner), garageAccounts.get(owner), eventAccounts.get(owner));
      },
      registerRideReminderInstallation: async (input, request) => {
        assert.equal(request.headers['X-Reminder-Account'], env.owner, 'late old-owner registration must never use the next account');
        calls.registrations.push({ ...input }); if (env.register) await env.register();
      },
      updateRideReminderPresence: async input => { calls.presence.push({ ...input }); },
    },
  };
  // useRef is imported as a plain function, with no receiver.
  react.useRef = initial => react.useState({ current: initial })[0];
  const timers = new Map(); let timerId = 0;
  const lib = load('provider.tsx', ports, options.fakeTimers ? {
    setTimeout: fn => { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout: id => timers.delete(id),
  } : {});
  function render() {
    let attempts = 0;
    do {
      dirty = false; cursor = 0;
      const scope = lib.RideRemindersProvider({ children: 'app' });
      if (scopeKey !== undefined && scope.key !== scopeKey) {
        cleanups.forEach(fn => fn?.()); cells = []; cleanups = []; deps = []; effects = []; cursor = 0;
      }
      scopeKey = scope.key; tree = scope.type(scope.props);
      const pending = effects; effects = []; pending.forEach(fn => fn());
      assert.ok(++attempts < 30, 'no provider render loop');
    } while (dirty);
    return tree.props.value;
  }
  render();
  return { env, calls, accounts, garageAccounts, eventAccounts, installation, settings, context: render, render,
    expireSetup() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
    state(value) { states.forEach(fn => fn(value)); },
    network(value) { networks.forEach(fn => fn({ isConnected: value, isInternetReachable: value })); },
    unmount() { cleanups.forEach(fn => fn?.()); },
    async settle() { for (let i = 0; i < 6; i++) { await new Promise(setImmediate); render(); } },
  };
}
test('event-only consent registers delivery, stays independent and never blocks preference saving in Expo Go', async () => {
  const h = harness({ enabled: false, events: true }); await h.settle();
  assert.equal(h.context().delivery, 'off'); assert.equal(h.context().garageDelivery, 'off');
  assert.equal(h.context().eventDelivery, 'ready'); assert.ok(h.calls.registrations.some(r => r.token === h.env.token));
  assert.equal(h.env.show('event-reminder'), true); assert.equal(h.env.show('ride-reminder'), false);
  h.env.rec.status = 'recording'; h.render(); assert.equal(h.env.show('event-reminder'), false);
  h.env.rec.status = 'idle'; h.render();
  await h.context().toggleEvents(); await h.settle();
  assert.equal(h.eventAccounts.get('account-a'), false); assert.equal(h.context().eventDelivery, 'off');
  assert.equal(h.accounts.get('account-a'), false); assert.equal(h.garageAccounts.get('account-a'), false);
  const unsupported = harness({ enabled: false, access: 'unsupported' }); await unsupported.settle();
  await unsupported.context().toggleEvents(); await unsupported.settle();
  assert.equal(unsupported.eventAccounts.get('account-a'), true);
  assert.equal(unsupported.context().eventDelivery, 'unsupported'); assert.equal(unsupported.calls.tokens.length, 0);
});
test('event taps open the correct event, survive sign-in and reject another account or an unsafe route', async () => {
  const h = harness({ enabled: false, events: true }); await h.settle();
  const data = { kind: 'event-reminder', owner_id: 'account-a', route: '/events/event-a' };
  h.env.tap(data);
  assert.equal(h.calls.routes.at(-1)[1].pathname, '/events/[eventId]');
  assert.equal(h.calls.routes.at(-1)[1].params.eventId, 'event-a');
  const count = h.calls.routes.length;
  h.env.tap({ ...data, owner_id: 'account-b' }); h.env.tap({ ...data, route: '/events/../profile' });
  assert.equal(h.calls.routes.length, count);
  h.env.owner = null; h.render(); h.env.tap(data);
  assert.equal(h.calls.routes.at(-1)[1], '/login');
  h.env.owner = 'account-a'; h.render(); await h.settle();
  assert.equal(h.calls.routes.at(-1)[1].params.eventId, 'event-a');
});
test('Garage consent automatically registers independently, and ride opt-out leaves it active', async () => {
  const h=harness({enabled:false,garage:true});await h.settle();
  assert.equal(h.context().delivery,'off');assert.equal(h.context().garageDelivery,'ready');
  assert.ok(h.calls.registrations.some(r=>r.token===h.env.token));
  assert.equal(h.env.show('garage-service'),true);assert.equal(h.env.show('ride-reminder'),false);
  await h.context().toggle();await h.settle();await h.context().toggle();await h.settle();
  assert.equal(h.context().settings.enabled,false);assert.equal(h.context().settings.garage_enabled,true);
  assert.equal(h.context().garageDelivery,'ready');
  h.env.rec={ready:true,status:'paused'};h.render();await h.settle();
  assert.equal(h.env.show('garage-service'),false);
});
test('Garage opt-in saves without OS support; explicit permission and opt-out preserve ride consent', async () => {
  const h=harness({enabled:true,access:'permission'});await h.settle();
  await h.context().toggleGarage();await h.settle();
  assert.equal(h.context().settings.garage_enabled,true);assert.equal(h.context().settings.enabled,true);
  assert.equal(h.context().garageDelivery,'permission');assert.equal(h.calls.tokens.length,0);
  h.env.push=async ask=>{assert.equal(ask,true);h.env.access='ready';return h.env.token;};
  await h.context().allowNotifications();await h.settle();assert.equal(h.context().garageDelivery,'ready');
  h.env.push=undefined;
  await h.context().toggleGarage();await h.settle();
  assert.equal(h.context().settings.garage_enabled,false);assert.equal(h.context().delivery,'ready');
  const preview=harness({enabled:false,access:'unsupported'});await preview.settle();
  await preview.context().toggleGarage();await preview.settle();
  assert.equal(preview.context().settings.garage_enabled,true);assert.equal(preview.context().garageDelivery,'unsupported');
});
test('Garage taps route only the owning signed-in rider and defer safely across login', async () => {
  const h=harness({enabled:false,garage:true});await h.settle();
  h.env.tap({kind:'garage-service',owner_id:'account-b',route:'/garage'});assert.equal(h.calls.routes,undefined);
  h.env.tap({kind:'garage-service',owner_id:'account-a',route:'/garage'});
  assert.deepEqual(h.calls.routes,[['push','/garage']]);
  for(const nextOwner of ['account-a','account-b']){
    const guest=harness({owner:null});await guest.settle();
    guest.env.tap({kind:'garage-service',owner_id:'account-a',route:'/garage'});
    assert.deepEqual(guest.calls.routes,[['push','/login']]);
    guest.env.owner=nextOwner;guest.render();await guest.settle();
    assert.deepEqual(guest.calls.routes,nextOwner==='account-a'?[['push','/login'],['replace','/garage']]:[['push','/login']]);
  }
});
test('fresh-phone login automatically registers an opted-in account with existing permission', async () => {
  const h = harness(); await h.settle();
  assert.equal(h.context().settings.enabled, true); assert.equal(h.context().delivery, 'ready');
  assert.ok(h.calls.registrations.some(row => row.token === h.env.token));
  assert.equal(h.installation.pushOwner, 'account-a');
  assert.ok(h.calls.tokens.length); assert.ok(h.calls.tokens.every(ask => ask === false));
  assert.equal(h.calls.patch.length, 0);
});
for (const access of ['unsupported', 'unconfigured', 'permission', 'settings']) {
  test(`account preference saves independently of ${access} delivery`, async () => {
    const h = harness({ enabled: false, access }); await h.settle();
    await h.context().toggle(); await h.settle();
    assert.equal(h.accounts.get('account-a'), true);
    assert.equal(h.context().settings.enabled, true); assert.equal(h.context().delivery, access);
    assert.equal(h.context().error, null); assert.equal(h.calls.tokens.length, 0);
    assert.equal(h.calls.patch.length, 1);
  });
}
test('web preview can opt in without token support or a device-pairing step', async () => {
  const h = harness({ os: 'web', enabled: false, access: 'unsupported' }); await h.settle();
  await h.context().toggle(); await h.settle();
  assert.equal(h.accounts.get('account-a'), true); assert.equal(h.context().delivery, 'unsupported');
  assert.equal(h.context().connect, undefined); assert.equal(h.calls.tokens.length, 0);
});
test('save is independent of slow delivery setup; duplicate pending saves do not reverse it', async () => {
  const token = deferred(), saved = deferred();
  const h = harness({ enabled: false, push: () => token.promise }); await h.settle();
  h.env.update = async (input, owner) => { await saved.promise; h.accounts.set(owner, input.enabled); return h.settings(input.enabled); };
  const first = h.context().toggle(); await h.settle();
  assert.equal(h.context().busy, true); await h.context().toggle();
  assert.equal(h.calls.patch.length, 1);
  saved.resolve(); await first; await h.settle();
  assert.equal(h.accounts.get('account-a'), true); assert.equal(h.context().settings.enabled, true);
  assert.equal(h.context().busy, false);
  assert.ok(h.calls.order.indexOf('preference') < h.calls.order.indexOf('token'));
  token.resolve('ExponentPushToken[authorized]'); await h.settle();
  assert.equal(h.context().delivery, 'ready'); assert.equal(h.context().busy, false);
});
test('registration failure never rolls back an acknowledged account choice', async () => {
  const h = harness({ enabled: false }); await h.settle();
  h.env.register = async () => { throw new Error('fixture network failure'); };
  await h.context().toggle(); await h.settle();
  assert.equal(h.accounts.get('account-a'), true); assert.equal(h.context().settings.enabled, true);
  assert.equal(h.context().delivery, 'error'); assert.equal(h.context().error, null);
  h.env.register = undefined; await h.context().refresh(); await h.settle();
  assert.equal(h.context().delivery, 'ready');
});
test('only the explicit permission action asks the OS; denial keeps account consent', async () => {
  const h = harness({ access: 'permission' }); await h.settle();
  assert.equal(h.calls.tokens.length, 0);
  h.env.push = async ask => { assert.equal(ask, true); h.env.access = 'settings'; throw new Error('denied'); };
  await h.context().allowNotifications(); await h.settle();
  assert.deepEqual(h.calls.tokens, [true]); assert.equal(h.context().delivery, 'settings');
  assert.equal(h.accounts.get('account-a'), true); assert.equal(h.calls.patch.length, 0);
});
test('disabled new accounts do not borrow OS permission; existing social delivery is retained', async () => {
  const off = harness({ enabled: false }); await off.settle();
  assert.equal(off.calls.tokens.length, 0); assert.equal(off.context().delivery, 'off');
  const social = harness({ enabled: false, installation: { owner: 'account-a', pushOwner: 'account-a' } }); await social.settle();
  assert.ok(social.calls.registrations.some(row => row.token === social.env.token));
  assert.equal(social.context().delivery, 'off');
});
test('reconnect, foreground and token rotation refresh account consent and delivery without prompting', async () => {
  const h = harness({ enabled: false }); await h.settle();
  h.network(false); h.accounts.set('account-a', true); h.network(true); await h.settle();
  assert.equal(h.context().delivery, 'ready');
  h.state('background'); const count = h.calls.get.length;
  h.network(false); h.network(true); h.env.rotated(); await h.settle(); assert.equal(h.calls.get.length, count);
  h.env.token = 'ExponentPushToken[rotated]'; h.state('active'); await h.settle();
  assert.equal(h.calls.registrations.at(-1).token, h.env.token);
  h.env.rotated(); await h.settle(); assert.ok(h.calls.tokens.every(ask => ask === false));
});
test('preferences load before recording recovery, and rotation uses the recovered recorder readiness', async () => {
  const h = harness({ rec: { ready: false, status: 'idle' } }); await h.settle();
  assert.equal(h.context().settings.enabled, true); assert.equal(h.calls.tokens.length, 0);
  h.env.rec = { ready: true, status: 'idle' }; h.render(); await h.settle();
  h.env.token = 'ExponentPushToken[after-recovery]'; h.env.rotated(); await h.settle();
  assert.equal(h.calls.registrations.at(-1).token, h.env.token);
  assert.ok(h.calls.tokens.every(ask => ask === false));
});
test('stale refresh cannot overwrite a more recent preference save', async () => {
  const h = harness({ enabled: false }); await h.settle();
  const stale = deferred(); h.env.get = () => stale.promise;
  const refreshing = h.context().refresh();
  await h.context().toggle(); await h.settle(); assert.equal(h.context().settings.enabled, true);
  stale.resolve(h.settings(false)); await refreshing; await h.settle();
  assert.equal(h.context().settings.enabled, true);
});
test('failed preference confirmation stays retryable and does not set local success', async () => {
  const h = harness({ enabled: false }); await h.settle();
  h.env.update = async () => { throw new Error('before dispatch'); };
  await h.context().toggle(); await h.settle();
  assert.equal(h.context().settings.enabled, false); assert.match(h.context().error, /Could not confirm/);
  assert.equal(h.context().busy, false);
  h.env.update = undefined; await h.context().toggle(); await h.settle();
  assert.equal(h.context().settings.enabled, true);
});
test('account switch cancels old token setup, revokes ownership and uses the new account consent', async () => {
  const token = deferred(); const h = harness({ push: () => token.promise }); await h.settle();
  h.env.owner = 'account-b'; h.render(); token.resolve('ExponentPushToken[old]');
  await h.settle();
  assert.equal(h.context().settings.enabled, false); assert.equal(h.context().delivery, 'off');
  assert.ok(!h.calls.registrations.some(row => row.token === 'ExponentPushToken[old]'));
  assert.equal(h.installation.owner, 'account-b'); assert.equal(h.accounts.get('account-a'), true);
});
test('explicit sign-out cleanup invalidates pending settings work without changing account consent', async () => {
  const h = harness(); await h.settle();
  const stale = deferred(); h.env.get = () => stale.promise;
  const refreshing = h.context().refresh(); await h.context().detach();
  stale.resolve(h.settings(false)); await refreshing; await h.settle();
  assert.equal(h.installation.owner, null); assert.equal(h.context().delivery, 'off');
  assert.equal(h.context().settings.enabled, true); assert.equal(h.accounts.get('account-a'), true);
});
test('hung token setup has a bounded wait and cannot hold sign-out cleanup forever', async () => {
  const token = deferred(), h = harness({ fakeTimers: true, push: () => token.promise }); await h.settle();
  h.expireSetup(); await h.settle(); assert.equal(h.context().delivery, 'error');
  await h.context().detach(); assert.equal(h.installation.owner, null);
  token.resolve('ExponentPushToken[too-late]'); await h.settle();
  assert.ok(!h.calls.registrations.some(row => row.token === 'ExponentPushToken[too-late]'));
});
test('fresh settings show loading, and late old-account reads never replace the next account', async () => {
  const old = deferred(), h = harness({ get: owner => owner === 'account-a' ? old.promise : Promise.resolve({ enabled: false }) });
  assert.equal(h.context().busy, true); assert.equal(h.context().settings, null);
  h.env.owner = 'account-b'; h.render(); await h.settle();
  old.resolve(h.settings(true)); await h.settle();
  assert.equal(h.context().settings.enabled, false); assert.equal(h.context().busy, false);
});
test('signed-out sessions revoke only their installation without reading another account settings', async () => {
  const h = harness({ owner: null, installation: { owner: 'account-a', pushOwner: 'account-a' } }); await h.settle();
  assert.deepEqual(h.calls.get, []); assert.deepEqual(h.calls.tokens, []);
  assert.equal(h.installation.owner, null); assert.equal(h.accounts.get('account-a'), true);
});
test('foreground refresh applies an opt-out made on another phone without changing account ownership', async () => {
  const h = harness(); await h.settle();
  h.state('background'); h.accounts.set('account-a', false); h.state('active'); await h.settle();
  assert.equal(h.context().settings.enabled, false); assert.equal(h.context().delivery, 'off');
  assert.equal(h.installation.owner, 'account-a');
});

for (const [name, permission, project, environment, expected] of [
  ['granted', { granted: true }, true, 'standalone', 'ready'],
  ['provisional', { granted: false, ios: { status: 3 } }, true, 'standalone', 'ready'],
  ['not asked', { granted: false, canAskAgain: true }, true, 'standalone', 'permission'],
  ['denied', { granted: false, canAskAgain: false }, true, 'standalone', 'settings'],
  ['unconfigured', { granted: true }, false, 'standalone', 'unconfigured'],
  ['Expo Go', { granted: true }, true, 'storeClient', 'unsupported'],
]) {
  test(`real native access check reports ${name} without requesting permission or getting a token`, async () => {
    const policy = load('notification-policy.ts', {});
    const platform = load('platform.native.ts', {
      expo: { isRunningInExpoGo: () => environment === 'storeClient' },
      'expo-device': { isDevice: true },
      'expo-constants': { __esModule: true, default: { executionEnvironment: environment, expoConfig: { extra: { eas: { projectId: project ? 'fixture-project' : undefined } } } } },
      'react-native': { Platform: { OS: 'ios' } }, './notification-policy': policy,
      'expo-notifications': { IosAuthorizationStatus: { PROVISIONAL: 3 }, getPermissionsAsync: async () => permission,
        requestPermissionsAsync: () => assert.fail('No implicit permission prompts'),
        getExpoPushTokenAsync: () => assert.fail('Read-only access check must not fetch tokens') },
    });
    assert.equal(await platform.notificationAccess(), expected);
  });
}

function nodes(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  const children = tree.props?.children;
  return [...(predicate(tree) ? [tree] : []), ...[children].flat(10).flatMap(child => nodes(child, predicate))];
}
function text(tree) {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  if (!tree || typeof tree !== 'object') return '';
  return [tree.props?.label, ...[tree.props?.children].flat(10).map(text)].filter(Boolean).join(' ');
}
function ui(file, env) {
  const primitives = { Button: 'Button', Panel: 'Panel', Caps: 'Caps', Body: 'Body', Message: 'Message', Chip: 'Chip' };
  return load(file, {
    react: { useState: () => [null, () => {}] }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform: { OS: env.os ?? 'ios' }, Linking: { openSettings: async () => {} }, Text: 'Text', View: 'View' },
    'expo-router': { router: {} },
    '@/lib/reminders/provider': { useRideReminders: () => env },
    '@/lib/recording/outbox-provider': { useRideOutbox: () => env },
    ...Object.fromEntries(['alert', 'button', 'card', 'typography', 'chip'].map(name => ['@workspace/mototrack-ui/components/native/' + name, primitives])),
    '@workspace/mototrack-ui/components/native/theme': { space: {}, s: {} },
  });
}
test('Profile copy is account-first and hides timing, phone management and counts', () => {
  const env = { settings: { enabled: true, registered_devices: 999 }, delivery: 'permission' };
  const { RideReminderSettings } = ui('../../components/RideReminderSettings.tsx', env);
  const tree = RideReminderSettings(); const copy = text(tree);
  assert.match(copy, /Opt in to receive occasional ride reminders\. You can turn them off at any time\./);
  assert.doesNotMatch(copy, /252|420|10½|17½|June|December|UTC|999|Connect|Reconnect|registered|device\(s\)/i);
  assert.match(copy, /Allow notifications/); assert.ok(nodes(tree, node => node.props?.testID === 'ride-reminders-toggle').length);
});
test('Profile renders explicit unavailable/configuration/settings/retry/loading states', () => {
  for (const delivery of ['off', 'ready', 'unsupported', 'unconfigured', 'permission', 'settings', 'checking', 'error']) {
    const env = { settings: { enabled: delivery !== 'off' }, delivery };
    const tree = ui('../../components/RideReminderSettings.tsx', env).RideReminderSettings();
    assert.ok(text(tree).length);
    if (delivery === 'settings') assert.match(text(tree), /Open notification settings/);
    if (delivery === 'error') assert.match(text(tree), /Retry notification delivery/);
  }
  assert.match(text(ui('../../components/RideReminderSettings.tsx', {}).RideReminderSettings()), /Load reminder settings/);
});
test('Garage settings have a separate account control and explicit delivery states', () => {
  for(const garageDelivery of ['off','ready','unsupported','unconfigured','permission','settings','checking','error']){
    const env={settings:{enabled:false,garage_enabled:garageDelivery!=='off'},garageDelivery};
    const tree=ui('../../components/GarageReminderSettings.tsx',env).GarageReminderSettings();
    assert.match(text(tree),/service/i);
    assert.ok(nodes(tree,n=>n.props?.testID==='garage-reminders-toggle').length);
    if(garageDelivery==='permission')assert.match(text(tree),/Allow notifications/);
    if(garageDelivery==='settings')assert.match(text(tree),/Open notification settings/);
    if(garageDelivery==='error')assert.match(text(tree),/Retry notification delivery/);
  }
});
test('event settings expose independent consent and all permission, setup and retry states', () => {
  for (const eventDelivery of ['off','ready','unsupported','unconfigured','permission','settings','checking','error']) {
    let toggles = 0;
    const env = { settings: { event_enabled: eventDelivery !== 'off' }, eventDelivery, toggleEvents: () => { toggles++; } };
    const tree = ui('../../components/EventReminderSettings.tsx', env).EventReminderSettings();
    assert.match(text(tree), /7 PM.*phone’s current time zone.*night before/);
    const toggle = nodes(tree, n => n.props?.testID === 'event-reminders-toggle')[0];
    toggle.props.onPress(); assert.equal(toggles, 1);
    if (eventDelivery === 'permission') assert.match(text(tree), /Allow notifications/);
    if (eventDelivery === 'settings') assert.match(text(tree), /Open notification settings/);
    if (eventDelivery === 'error') assert.match(text(tree), /Retry notification delivery/);
  }
  assert.match(text(ui('../../components/EventReminderSettings.tsx', {}).EventReminderSettings()), /Load reminder settings/);
  const web = ui('../../components/EventReminderSettings.tsx', { os: 'web', settings: { event_enabled: true }, eventDelivery: 'unsupported' });
  assert.match(text(web.EventReminderSettings()), /Browser preview cannot receive/);
});
test('sync summaries label only confirmed non-discarded rides as saved to the account', () => {
  const env = { online: false, rows: ['pending','uploading','failed','expired','synced'].map((state, i) => ({
    key: String(i), state, title: state, ...(state === 'synced' ? { remoteId: 'confirmed-ride' } : {}),
  })),
    retry: async () => {} };
  const { RideOutboxStatus } = ui('../../components/ride-outbox.tsx', env);
  const tree = RideOutboxStatus(); const copy = text(tree);
  assert.match(copy, /Waiting to sync to your account/); assert.match(copy, /Syncing to your account/);
  assert.match(copy, /Keep the app and its storage/); assert.match(copy, /Saved on this device/);
  assert.equal(nodes(tree, node => node.props?.label === 'Saved to your account').length, 1);
  env.rows = [{ key: 'discarded', state: 'synced', discarded: true }];
  assert.doesNotMatch(text(RideOutboxStatus()), /Saved to your account/);
});

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
function load(file, ports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, require(name) {
    if (name in ports) return ports[name];
    throw new Error('Unexpected music-policy dependency: ' + name);
  } }, { filename: file });
  return exports;
}
const policy = load(path.join(__dirname, 'notification-policy.ts'));
const serverPolicy = load(path.join(root, '../api-server/src/lib/ride-reminders/push-policy.ts'));
function native({ os = 'android', permitted = true, channel = {}, storeClient = false, expoGo = storeClient, environment, isDevice = true, shown = [] } = {}) {
  const calls = [];
  let handler;
  const n = {
    AndroidImportance: { DEFAULT: 3 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
    async setNotificationChannelAsync(id, options) { calls.push({ channel: id, options }); return channel; },
    async getPermissionsAsync() { return { granted: permitted, canAskAgain: true }; },
    async requestPermissionsAsync(options) { calls.push({ permission: options }); return { granted: true }; },
    async getExpoPushTokenAsync() { calls.push({ token: true }); return { data: 'ExponentPushToken[unit]' }; },
    setNotificationHandler(value) { handler = value; },
    addNotificationResponseReceivedListener() { return { remove() {} }; },
    async getLastNotificationResponseAsync() { return null; },
    addPushTokenListener() {
      if (expoGo || !isDevice) throw Error('Remote push listeners unavailable on this runtime');
      return { remove() {} };
    },
    async getPresentedNotificationsAsync(){
      if (expoGo || !isDevice) throw Error('Push notifications unavailable on this runtime');
      return shown;
    },
    async dismissNotificationAsync(id){calls.push({dismiss:id});},
  };
  const platform = load(path.join(__dirname, 'platform.native.ts'), {
    get 'expo-notifications'() {
      if (expoGo || !isDevice) throw Error('Notification SDK must not even be loaded on unsupported runtimes');
      return n;
    },
    expo: { isRunningInExpoGo: () => expoGo },
    'expo-device': { isDevice },
    'expo-constants': { __esModule: true, default: { executionEnvironment: environment, expoConfig: { extra: { eas: { projectId: 'unit-project' } } } } },
    'react-native': { Platform: { OS: os } }, './notification-policy': policy,
  });
  return { platform, calls, get handler() { return handler; } };
}
test('simulators skip unsupported push listeners and notification cleanup on both native platforms', async () => {
  for (const os of ['android', 'ios']) {
    const h = native({ os, isDevice: false });
    assert.equal(h.platform.nativePushAvailable, false);
    const stop = h.platform.listenForReminder(() => null, () => false, () => {}, () => {});
    assert.equal(h.handler, undefined);
    assert.doesNotThrow(stop);
    await h.platform.clearDisplayedReminders();
    assert.equal(h.calls.length, 0);
  }
});
test('native Expo Go detection wins over missing or misleading legacy environment metadata', async () => {
  for (const environment of [undefined, null, 'standalone', 'bare', 'storeClient']) {
    const h = native({ expoGo: true, environment });
    assert.equal(h.platform.nativePushAvailable, false);
    assert.equal(await h.platform.notificationAccess(), 'unsupported');
    assert.equal(await h.platform.pushToken(false), null);
    await assert.rejects(h.platform.pushToken(true), /installed native build/);
    assert.doesNotThrow(h.platform.listenForReminder(() => null, () => false, () => {}, () => {}) );
    await h.platform.clearDisplayedReminders();
    assert.equal(h.calls.length, 0);
  }
});
test('installed native clients are not misidentified as Expo Go by legacy storeClient metadata', async () => {
  const h = native({ expoGo: false, environment: 'storeClient' });
  assert.equal(h.platform.nativePushAvailable, true);
  assert.equal(await h.platform.notificationAccess(), 'ready');
  assert.equal(await h.platform.pushToken(false), 'ExponentPushToken[unit]');
});
test('foreground alerts stay visible for the correct owner but never request sound', async () => {
  const h = native();
  h.platform.listenForReminder(() => 'owner', () => true, () => {}, () => {});
  for (const kind of ['ride-reminder', 'garage-service', 'event-reminder', 'group', 'follow', 'ride_cheer', 'ride_comment']) {
    for (const owner_id of ['owner', 'other']) {
      const result = await h.handler.handleNotification({ request: { content: { data: { kind, owner_id } } } });
      assert.equal(result.shouldShowBanner, owner_id === 'owner');
      assert.equal(result.shouldShowList, owner_id === 'owner');
      assert.equal(result.shouldPlaySound, false);
      assert.equal(result.shouldSetBadge, false);
    }
  }
});
test('Garage foreground presentation honors independent consent and remains silent; cleanup removes Garage alerts', async()=>{
  const h=native({shown:['ride-reminder','garage-service','group'].map((kind,i)=>({request:{identifier:String(i),content:{data:{kind}}}}))});
  h.platform.listenForReminder(()=>'owner',kind=>kind!=='garage-service',()=>{},()=>{});
  const result=await h.handler.handleNotification({request:{content:{data:{kind:'garage-service',owner_id:'owner'}}}});
  assert.equal(result.shouldShowBanner,false);assert.equal(result.shouldPlaySound,false);
  h.platform.listenForReminder(()=>null,()=>true,()=>{},()=>{});
  const guest=await h.handler.handleNotification({request:{content:{data:{kind:'garage-service',owner_id:null}}}});
  assert.equal(guest.shouldShowBanner,false);
  await h.platform.clearDisplayedReminders();
  assert.deepEqual(h.calls.filter(c=>c.dismiss).map(c=>c.dismiss),['0','1']);
});
test('an existing installation creates the new silent channel before obtaining a token', async () => {
  const h = native();
  assert.equal(await h.platform.pushToken(false), 'ExponentPushToken[unit]');
  assert.equal(h.calls[0].channel, policy.SILENT_PUSH_CHANNEL);
  assert.notEqual(h.calls[0].channel, 'ride-reminders');
  assert.equal(h.calls[0].options.sound, null);
  assert.equal(h.calls[0].options.enableVibrate, false);
  assert.equal(h.calls[1].token, true);
  assert.equal(h.platform.notificationChannel, policy.SILENT_PUSH_CHANNEL);
});
test('a failed channel creation cannot advertise a migrated token', async () => {
  const h = native({ channel: null });
  await assert.rejects(h.platform.pushToken(false), /silent MotoTrack notifications/);
  assert.equal(h.calls.some(c => c.token), false);
});
test('iOS asks for visual alerts without sound; permission denial does not prompt automatically', async () => {
  const h = native({ os: 'ios', permitted: false });
  assert.equal(await h.platform.pushToken(false), null);
  assert.equal(h.calls.length, 0);
  await h.platform.pushToken(true);
  assert.equal(h.calls[0].permission.ios.allowAlert, true);
  assert.equal(h.calls[0].permission.ios.allowSound, false);
  assert.equal(h.platform.notificationChannel, null);
  assert.equal(h.calls.some(c => c.channel), false);
});
test('Expo Go does not claim native push or a successful migration', async () => {
  const h = native({ storeClient: true });
  assert.equal(await h.platform.pushToken(false), null);
  assert.equal(h.calls.length, 0);
  const stop=h.platform.listenForReminder(()=>null,()=>false,()=>{},()=>{});
  assert.equal(h.handler,undefined);
  assert.doesNotThrow(stop);
  await h.platform.clearDisplayedReminders();
});
test('client, server and native default agree on silent channels without abandoning old clients', () => {
  assert.equal(serverPolicy.SILENT_PUSH_CHANNEL, policy.SILENT_PUSH_CHANNEL);
  const notifications = app.plugins.find(p => Array.isArray(p) && p[0] === 'expo-notifications');
  assert.equal(notifications[1].defaultChannel, policy.SILENT_PUSH_CHANNEL);
  for (const device of [
    { platform: 'android', notification_channel: policy.SILENT_PUSH_CHANNEL },
    { platform: 'android', notification_channel: null }, { platform: 'android' }, { platform: 'ios' },
  ]) {
    const options = serverPolicy.silentPushOptions(device);
    assert.equal(options.sound, null);
    assert.equal(options.channelId, device.notification_channel === policy.SILENT_PUSH_CHANNEL ? policy.SILENT_PUSH_CHANNEL : 'ride-reminders');
  }
  const worker = fs.readFileSync(path.join(root, '../api-server/src/lib/social/worker.ts'), 'utf8');
  assert.ok(worker.includes('silentPushOptions(target)'), 'Social alerts must use the same quiet delivery policy');
});
test('photo and QR capture do not opt into microphone or background audio', () => {
  const plugin = name => app.plugins.find(p => Array.isArray(p) && p[0] === name)[1];
  assert.equal(plugin('expo-camera').microphonePermission, false);
  assert.equal(plugin('expo-camera').recordAudioAndroid, false);
  assert.equal(plugin('expo-image-picker').microphonePermission, false);
  assert.ok(app.android.blockedPermissions.includes('android.permission.RECORD_AUDIO'));
  assert.ok(!(app.ios.infoPlist?.UIBackgroundModes ?? []).includes('audio'));
  assert.equal(plugin('expo-location').isIosBackgroundLocationEnabled, true);
  assert.equal(plugin('expo-location').isAndroidBackgroundLocationEnabled, true);
  assert.equal(plugin('expo-location').isAndroidForegroundServiceEnabled, true);
  const crew = fs.readFileSync(path.join(root, 'components/crew.tsx'), 'utf8');
  assert.match(crew, /<CameraView[^>]*mode="picture"[^>]*\bmute\b/);
  assert.match(fs.readFileSync(path.join(root, 'components/Sheet.tsx'), 'utf8'), /mediaTypes: \['images'\]/);
});
test('installed location SDK uses a low-importance service notification and no audio-focus API', () => {
  const sdk = path.dirname(require.resolve('expo-location/package.json'));
  const android = fs.readFileSync(path.join(sdk, 'android/src/main/java/expo/modules/location/services/LocationTaskService.kt'), 'utf8');
  assert.match(android, /NotificationManager\.IMPORTANCE_LOW/);
  assert.doesNotMatch(android, /requestAudioFocus|setSound\(/);
  const runtime = fs.readFileSync(path.join(root, 'lib/recording/runtime.ts'), 'utf8');
  assert.match(runtime, /startLocationUpdatesAsync/);
  assert.match(runtime, /notificationTitle: tr\('MotoTrack is recording your ride'\)/);
  assert.doesNotMatch(runtime, /AVAudioSession|requestAudioFocus|setAudioMode|expo-audio|expo-av/);
});
test('application source has no playback, microphone recording or audio keepalive integration', () => {
  function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory()
    ? files(path.join(dir, e.name)) : /\.[jt]sx?$/.test(e.name) && !e.name.includes('.test.') ? [path.join(dir, e.name)] : []); }
  for (const file of ['app', 'components', 'lib'].flatMap(d => files(path.join(root, d)))) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'),
      /['"](?:expo-audio|expo-av|react-native-track-player|react-native-sound)['"]|requestAudioFocus\s*\(|setAudioModeAsync\s*\(|requestMicrophonePermissionsAsync\s*\(|new\s+(?:Audio|AudioContext)\s*\(/,
      path.relative(root, file));
  }
});

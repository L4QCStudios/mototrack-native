const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient } = require('@tanstack/react-query');

function fixture() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let identity = 'owner', cursor = 0, mutationOptions, mutate = async ({ data }) => ({ id: 'ride', visibility: data.visibility });
  const refs = [], invalidated = [];
  const api = {
    getGetRedlineDataQueryKey: () => ['/api/redline/data'],
    getGetPersonalStatsQueryKey: () => ['/api/redline/stats'],
    getGetGarageQueryKey: () => ['/api/redline/garage'],
    getGetRideUsageQueryKey: () => ['/api/redline/usage'],
    getGetRideSocialQueryKey: () => ['/api/redline/social'],
    getGetCrossedRidersQueryKey: () => ['/api/redline/crossed'],
    getGetRedlineEntityQueryKey: (e, id) => [`/api/redline/entities/${e}/${id}`],
    getListRedlineEntitiesQueryKey: e => [`/api/redline/entities/${e}`],
    useCreateRedlineEntity: () => ({ mutateAsync: async () => ({ id: 'new' }) }),
    useDeleteRedlineEntity: () => ({ mutateAsync: async () => undefined }), useUploadRedlinePhoto: () => ({}),
    useUpdateRedlineEntity: options => { mutationOptions = options; return { mutateAsync: args => mutate(args) }; },
  };
  const ports = {
    '@tanstack/react-query': { useQueryClient: () => qc },
    '@workspace/api-client-react': api,
    '@clerk/expo': { useAuth: () => ({ userId: identity }) },
    react: { useCallback: fn => fn, useMemo: fn => fn(), useRef: value => {
      const i = cursor++; if (!refs[i]) refs[i] = { current: value }; return refs[i];
    } },
    'expo-router': {},
  };
  const invalidate = qc.invalidateQueries.bind(qc);
  qc.invalidateQueries = opts => { invalidated.push(opts); return invalidate(opts); };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname, 'data.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, TypeError, require: n => {
    if (!(n in ports)) throw Error(n); return ports[n];
  } });
  return { qc, invalidated, key: id => exports.viewerEntityKey('Ride', 'ride', id),
    hook: () => { cursor = 0; return exports.useWrite(); },
    switchTo: id => { identity = id; },
    mutationOptions: () => mutationOptions,
    mutation: fn => { mutate = fn; } };
}

test('Crew → Public → Crew replaces the exact mounted viewer cache and invalidates compositions', async () => {
  const f = fixture(), owner = f.key('owner'), other = f.key('other');
  f.qc.setQueryData(owner, { id: 'ride', visibility: 'crew', route_points: ['owner-only'] });
  f.qc.setQueryData(other, { id: 'ride', visibility: 'public', route_points: ['sanitized'] });
  try {
    const write = f.hook();
    await write.update('Ride', 'ride', { visibility: 'public' });
    assert.equal(f.qc.getQueryData(owner).visibility, 'public');
    await write.update('Ride', 'ride', { visibility: 'crew' });
    assert.equal(f.qc.getQueryData(owner).visibility, 'crew');
    assert.deepEqual(f.qc.getQueryData(other).route_points, ['sanitized'], 'Never copy owner payload into other viewer keys');
    assert.ok(f.invalidated.some(x => x.queryKey?.[0] === '/api/redline/entities/Ride/ride'));
    assert.ok(f.invalidated.some(x => x.queryKey?.[0] === '/api/redline/entities/Ride'));
    assert.ok(f.invalidated.some(x => x.queryKey?.[0] === '/api/redline/social'));
    const social = f.invalidated.find(x => x.predicate?.({ queryKey: ['/api/redline/social/groups/group-id'] }));
    assert.ok(social); assert.equal(social.predicate({ queryKey: ['/api/redline/social/events/event-id'] }), true);
  } finally { f.qc.clear(); }
});

test('privacy PATCHes retain the rendered precondition instead of replacing it from a newer cache', async () => {
  const f = fixture(), key = f.key('owner');
  let sent;
  f.qc.setQueryData(key, { id: 'ride', visibility: 'private', visibility_revision: 'newer-cache-revision' });
  f.mutation(async args => {
    sent = args.data;
    throw { status: 409, data: { error: 'Privacy conflict' } };
  });
  try {
    const write = f.hook();
    assert.equal(f.mutationOptions().mutation.retry, false);
    await assert.rejects(() => write.update('Ride', 'ride', {
      visibility: 'public', expected_visibility_revision: 'rendered-screen-revision',
    }));
    assert.equal(sent.expected_visibility_revision, 'rendered-screen-revision');
    assert.equal(f.qc.getQueryData(key).visibility, 'private');
    assert.equal(f.qc.getQueryData(key).visibility_revision, 'newer-cache-revision');
  } finally { f.qc.clear(); }
});
test('late writes cannot resurrect a cleared old-account detail cache after switching accounts', async () => {
  const f = fixture(), key = f.key('owner');
  let finish; f.mutation(() => new Promise(resolve => { finish = resolve; }));
  f.qc.setQueryData(key, { id: 'ride', visibility: 'crew' });
  const pending = f.hook().update('Ride', 'ride', { visibility: 'public' });
  await new Promise(resolve => setImmediate(resolve));
  f.switchTo('other'); f.hook(); f.qc.clear();
  f.qc.setQueryData(f.key('other'), { id: 'ride', visibility: 'crew', route_points: [] });
  finish({ id: 'ride', visibility: 'public', route_points: ['private-owner-data'] });
  await pending;
  assert.equal(f.qc.getQueryData(key), undefined);
  assert.equal(f.qc.getQueryData(f.key('other')).visibility, 'crew');
  assert.deepEqual(f.qc.getQueryData(f.key('other')).route_points, []);
  f.qc.clear();
});
test('failed mutation never labels the old cache with an unconfirmed requested audience', async () => {
  const f = fixture(), key = f.key('owner');
  f.qc.setQueryData(key, { id: 'ride', visibility: 'crew' });
  f.mutation(async () => { throw new TypeError('offline'); });
  await assert.rejects(f.hook().update('Ride', 'ride', { visibility: 'public' }));
  assert.equal(f.qc.getQueryData(key).visibility, 'crew');
  assert.ok(f.invalidated.some(x => x.queryKey?.[0] === '/api/redline/entities/Ride/ride'));
  f.qc.clear();
});
test('a read started before the PATCH cannot overwrite the confirmed audience', async () => {
  const f = fixture(), key = f.key('owner');
  f.qc.setQueryData(key, { id: 'ride', visibility: 'crew' });
  let resolveOld;
  const oldRead = f.qc.fetchQuery({ queryKey: key, staleTime: 0, queryFn: () => new Promise(resolve => { resolveOld = resolve; }) }).catch(() => {});
  await f.hook().update('Ride', 'ride', { visibility: 'public' });
  resolveOld({ id: 'ride', visibility: 'crew' }); await oldRead;
  assert.equal(f.qc.getQueryData(key).visibility, 'public');
  f.qc.clear();
});

test('ride saves, edits and deletes invalidate all account-keyed personal summaries', async () => {
  const f = fixture();
  try {
    const write = f.hook();
    for (const change of [
      () => write.create('Ride', { title: 'New' }),
      () => write.update('Ride', 'ride', { distance_mi: 10 }),
      () => write.remove('Ride', 'ride'),
    ]) {
      f.qc.setQueryData(['/api/redline/stats', 'owner'], { distance_mi: 1 });
      f.invalidated.length = 0;
      await change();
      assert.ok(f.invalidated.some(x => x.queryKey?.[0] === '/api/redline/stats'));
      assert.equal(f.qc.getQueryState(['/api/redline/stats', 'owner']).isInvalidated, true);
    }
  } finally { f.qc.clear(); }
});

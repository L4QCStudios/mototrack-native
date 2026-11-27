import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';
import { revokeInstallation } from './revocation';

function fixture() {
  return { installation_id: '00000000-0000-4000-8000-000000000001', installation_secret: 'a'.repeat(64),
    owner: 'synthetic-rider' as string | null, pushOwner: 'synthetic-rider' as string | null };
}
for (const scenario of ['rejects', 'returns no token'] as const) {
  test(`proof-only cleanup reaches the endpoint and allows sign-out when token getter ${scenario}`, async () => {
    const originalFetch = globalThis.fetch;
    let getterCalls = 0, revoked = false, dismissed = false, signedOut = false;
    const installation = fixture();
    setBaseUrl('https://api.example.invalid');
    setAuthTokenGetter(async () => {
      getterCalls++;
      if (scenario === 'rejects') throw new Error('Expired session cannot obtain a token');
      return null;
    });
    globalThis.fetch = async (input, options) => {
      assert.equal(input, 'https://api.example.invalid/api/redline/reminders/detach');
      assert.equal(options?.method, 'POST');
      assert.equal(new Headers(options?.headers).get('Authorization'), '');
      assert.equal(options?.credentials, 'omit');
      assert.ok(options?.signal && !options.signal.aborted, 'The bounded request keeps its abort signal');
      assert.deepEqual(JSON.parse(options!.body as string), {
        installation_id: installation.installation_id, installation_secret: installation.installation_secret,
      });
      revoked = true;
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      // Same awaited ordering as Profile: finish revocation, then allow Clerk sign-out.
      await revokeInstallation(installation, async () => { dismissed = true; });
      const signOut = async () => { assert.ok(revoked && dismissed); signedOut = true; };
      await signOut();
      assert.equal(getterCalls, 0, 'Revocation must not depend on the auth getter even returning null');
      assert.equal(installation.owner, null);
      assert.equal(installation.pushOwner, null);
      assert.equal(signedOut, true);
    } finally { globalThis.fetch = originalFetch; setAuthTokenGetter(null); setBaseUrl(null); }
  });
}
test('failed revocation preserves ownership and does not proceed to sign-out', async () => {
  const originalFetch = globalThis.fetch;
  const installation = fixture();
  let signedOut = false;
  globalThis.fetch = async () => { throw new Error('Offline'); };
  try {
    await assert.rejects(async () => {
      await revokeInstallation(installation, async () => {});
      signedOut = true;
    }, /Offline/);
    assert.equal(signedOut, false);
    assert.equal(installation.owner, 'synthetic-rider');
    assert.equal(installation.pushOwner, 'synthetic-rider');
  } finally { globalThis.fetch = originalFetch; }
});
test('an already detached installation needs no session or network to finish sign-out cleanup', async () => {
  const originalFetch = globalThis.fetch;
  const installation = { ...fixture(), owner: null };
  let dismissed = false;
  globalThis.fetch = async () => { throw new Error('No request expected'); };
  try {
    await revokeInstallation(installation, async () => { dismissed = true; });
    assert.equal(installation.pushOwner, null);
    assert.equal(dismissed, true);
  } finally { globalThis.fetch = originalFetch; }
});

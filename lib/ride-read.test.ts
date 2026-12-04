import assert from 'node:assert/strict';
import test from 'node:test';
import { rideReadDenied, retryRideRead } from './ride-read';

test('saved-ride access denial overrides cached records without retrying forbidden/not-found reads', () => {
  for (const status of [401, 403, 404]) {
    assert.equal(rideReadDenied({ status }), true);
    assert.equal(retryRideRead(0, { status }), false);
  }
  for (const error of [null, undefined, new TypeError('offline'), { status: 500 }, { status: 503 }]) {
    assert.equal(rideReadDenied(error), false);
    assert.equal(retryRideRead(0, error), true);
    assert.equal(retryRideRead(2, error), false);
  }
});

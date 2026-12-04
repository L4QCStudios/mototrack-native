const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, 'geo.ts'), 'utf8');
const uuid = src.match(/const UUID = '([^']+)';/)[1];
const re = new RegExp('^/api/redline/moderation/content/(' + uuid + ')/photo/(' + uuid + ')$');
const id = '123e4567-e89b-12d3-a456-426614174000';
test('review photo paths: only exact same-origin relative paths are internal', () => {
  assert.ok(re.test(`/api/redline/moderation/content/${id}/photo/${id}`));
  for (const bad of [
    `https://evil.example/api/redline/moderation/content/${id}/photo/${id}`,
    `//evil.example/api/redline/moderation/content/${id}/photo/${id}`,
    `/api/redline/moderation/content/${id}/photo/${id}?x=1`,
    `/api/redline/moderation/content/../photo/${id}`,
    `/api/redline/moderation/content/${id}/photo/not-a-uuid`,
  ]) assert.equal(re.test(bad), false, bad);
});

import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'https://keystonedailyplanner.com';
process.env.CLERK_PUBLISHABLE_KEY ||= 'pk_test_Y2xlcmsuZXhhbXBsZS5jb20k';
process.env.CLERK_SECRET_KEY ||= 'sk_test_example';
const { createApp } = await import('../../src/app.js');

async function withServer(fn) {
  const server = createApp().listen(0);
  try {
    await new Promise((r) => server.once('listening', r));
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

const preflight = (base, origin) =>
  fetch(`${base}/api/me`, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
  });

test('the app origin on our own domain is allowed, and so is the old one', async () => {
  await withServer(async (base) => {
    for (const origin of ['https://app.keystonedailyplanner.com', 'https://localhost', 'https://keystonedailyplanner.com']) {
      const res = await preflight(base, origin);
      assert.equal(res.headers.get('access-control-allow-origin'), origin, origin);
    }
  });
});

test('other origins are still refused', async () => {
  await withServer(async (base) => {
    for (const origin of ['https://evil.example.com', 'https://keystonedailyplanner.com.evil.com', 'https://other.keystonedailyplanner.com']) {
      const res = await preflight(base, origin);
      assert.equal(res.headers.get('access-control-allow-origin'), null, origin);
    }
  });
});

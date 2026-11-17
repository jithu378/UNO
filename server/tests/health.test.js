import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../src/app.js';

function startServer(app) {
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

async function closeServer(server) {
  server.close();
  await once(server, 'close');
}

test('GET /health returns a healthy data envelope', async () => {
  const server = await startServer(createApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    assert.equal(response.status, 200);

    const body = await response.json();
    assert.equal(body.data.status, 'ok');
    assert.equal(body.data.service, 'umo-backend');
    assert.equal(typeof body.data.uptimeSeconds, 'number');
    assert.equal(typeof body.data.timestamp, 'string');
    assert.ok(
      ['connected', 'unavailable', 'not_configured'].includes(body.data.database),
      `unexpected database status: ${body.data.database}`,
    );
    assert.equal(typeof body.meta.requestId, 'string');
    assert.ok(body.meta.requestId.length > 0);
  } finally {
    await closeServer(server);
  }
});

test('GET /api/v1/health mirrors /health', async () => {
  const server = await startServer(createApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/health`);
    assert.equal(response.status, 200);

    const body = await response.json();
    assert.equal(body.data.status, 'ok');
    assert.equal(body.meta.requestId.length > 0, true);
  } finally {
    await closeServer(server);
  }
});

test('Unknown routes return a 404 error envelope', async () => {
  const server = await startServer(createApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/does-not-exist`);
    assert.equal(response.status, 404);

    const body = await response.json();
    assert.equal(body.error.code, 'ROUTE_NOT_FOUND');
    assert.equal(typeof body.error.message, 'string');
    assert.equal(typeof body.meta.requestId, 'string');
  } finally {
    await closeServer(server);
  }
});

test('Invalid JSON bodies are rejected', async () => {
  const server = await startServer(createApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/health`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not-valid-json',
    });
    assert.equal(response.status, 400);

    const body = await response.json();
    assert.equal(body.error.code, 'INVALID_JSON_BODY');
  } finally {
    await closeServer(server);
  }
});

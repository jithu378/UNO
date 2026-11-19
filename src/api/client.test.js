import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  API_BASE_PATH,
  API_ERROR_CODES,
  ApiError,
  apiClient,
  createApiClient,
} from './client.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3';

/**
 * Records every call and delegates the response to a test-supplied handler, so
 * no test ever touches the network.
 */
function createFetchSpy(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init, calls.length - 1);
  };
  return { fetchImpl, calls };
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/**
 * A response whose body stays pending until the request signal aborts. This
 * models a server that has sent headers but has not finished the body yet.
 */
function pendingBodyResponse(signal, { status = 200, headers = {} } = {}) {
  let markBodyStarted;
  const bodyStarted = new Promise(resolve => {
    markBodyStarted = resolve;
  });

  return {
    bodyStarted,
    response: {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers(headers),
      text: () => {
        markBodyStarted();
        return new Promise((_resolve, reject) => {
          if (signal.aborted) {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
            return;
          }
          signal.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          }, { once: true });
        });
      },
    },
  };
}

function successResponse(data, meta = { requestId: 'req-1' }) {
  return jsonResponse({ data, meta });
}

function errorResponse({ status, code, message, details, meta = { requestId: 'req-1' } }) {
  const error = { code, message };
  if (details !== undefined) error.details = details;

  return jsonResponse({ error, meta }, { status });
}

async function captureApiError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  assert.fail('Expected the request to reject with an ApiError.');
}

function lowerCaseHeaderNames(headers) {
  return Object.keys(headers).map(name => name.toLowerCase());
}

test('GET requests the relative /api/v1 path and returns the data envelope', async () => {
  const { fetchImpl, calls } = createFetchSpy(() =>
    successResponse({ playerId: 'UMO-1', displayName: 'Ava' }),
  );
  const client = createApiClient({ fetchImpl });

  const result = await client.get('/players/me');

  assert.deepEqual(result.data, { playerId: 'UMO-1', displayName: 'Ava' });
  assert.equal(result.meta.requestId, 'req-1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${API_BASE_PATH}/players/me`);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.headers.Accept, 'application/json');
  assert.equal(calls[0].init.body, undefined);
  assert.ok(!lowerCaseHeaderNames(calls[0].init.headers).includes('content-type'));
});

test('paths without a leading slash are still relative to /api/v1', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse(null));
  const client = createApiClient({ fetchImpl });

  await client.get('players/me');

  assert.equal(calls[0].url, '/api/v1/players/me');
});

test('absolute and protocol-relative paths are rejected before fetching', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse(null));
  const client = createApiClient({ fetchImpl });

  for (const path of [
    'https://umo-api.onrender.com/api/v1/players',
    'http://localhost:3001/api/v1/players',
    '//attacker.example/api/v1/players',
  ]) {
    await assert.rejects(() => client.get(path), {
      name: 'TypeError',
      message: /relative to \/api\/v1/,
    });
  }

  assert.equal(calls.length, 0);
});

test('missing or blank paths are rejected', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse(null));
  const client = createApiClient({ fetchImpl });

  for (const path of ['', '   ', 42, null, undefined]) {
    await assert.rejects(() => client.get(path), {
      name: 'TypeError',
      message: /non-empty string/,
    });
  }

  assert.equal(calls.length, 0);
});

test('POST serializes a JSON body and sets Content-Type', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse({ playerId: 'UMO-1' }));
  const client = createApiClient({ fetchImpl });

  await client.post('/players', {
    displayName: 'Ava',
    username: 'ava',
    avatarId: AVATAR_ID,
  });

  const { init } = calls[0];
  assert.equal(init.method, 'POST');
  assert.equal(init.body, JSON.stringify({
    displayName: 'Ava',
    username: 'ava',
    avatarId: AVATAR_ID,
  }));
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.equal(init.credentials, 'include');
});

test('POST without a body sends no body and no Content-Type', async () => {
  const { fetchImpl, calls } = createFetchSpy(() =>
    successResponse({ hasAccount: false, createdAt: '2026-01-01T00:00:00.000Z' }),
  );
  const client = createApiClient({ fetchImpl });

  await client.post('/sessions');

  const { init } = calls[0];
  assert.equal(init.method, 'POST');
  assert.equal(init.body, undefined);
  assert.ok(!lowerCaseHeaderNames(init.headers).includes('content-type'));
});

test('PATCH, PUT and DELETE use their HTTP methods', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse({ ok: true }));
  const client = createApiClient({ fetchImpl });

  await client.patch('/players/me', { displayName: 'Ava B' });
  await client.put('/players/me/username', { username: 'ava_b' });
  await client.delete('/players/me');

  assert.deepEqual(calls.map(call => call.init.method), ['PATCH', 'PUT', 'DELETE']);
  assert.deepEqual(calls.map(call => call.url), [
    '/api/v1/players/me',
    '/api/v1/players/me/username',
    '/api/v1/players/me',
  ]);
  assert.equal(calls[0].init.body, JSON.stringify({ displayName: 'Ava B' }));
  assert.equal(calls[1].init.body, JSON.stringify({ username: 'ava_b' }));
  assert.equal(calls[2].init.body, undefined);
});

test('caller headers are preserved, including a custom Content-Type', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse(null));
  const client = createApiClient({ fetchImpl });

  await client.patch('/players/me', { displayName: 'Ava B' }, {
    headers: {
      'content-type': 'application/merge-patch+json',
      'X-Client-Version': '1.0.0',
    },
  });

  const { headers } = calls[0].init;
  const names = lowerCaseHeaderNames(headers);
  assert.equal(headers['content-type'], 'application/merge-patch+json');
  assert.equal(headers['X-Client-Version'], '1.0.0');
  assert.equal(names.filter(name => name === 'content-type').length, 1);
});

test('success responses keep additional meta fields', async () => {
  const { fetchImpl } = createFetchSpy(() =>
    successResponse({ ok: true }, { requestId: 'req-9', pagination: { page: 2 } }),
  );
  const client = createApiClient({ fetchImpl });

  const result = await client.get('/players/me');

  assert.deepEqual(result.meta, { requestId: 'req-9', pagination: { page: 2 } });
});

test('a null data value is still a valid success envelope', async () => {
  const { fetchImpl } = createFetchSpy(() => successResponse(null, { requestId: 'req-null' }));
  const client = createApiClient({ fetchImpl });

  const result = await client.get('/players/me');

  assert.equal(result.data, null);
  assert.equal(result.meta.requestId, 'req-null');
});

test('204 No Content resolves with null data and the response request ID', async () => {
  const { fetchImpl, calls } = createFetchSpy(() =>
    new Response(null, { status: 204, headers: { 'x-request-id': 'req-204' } }),
  );
  const client = createApiClient({ fetchImpl });

  const result = await client.delete('/sessions/current');

  assert.equal(calls[0].init.method, 'DELETE');
  assert.deepEqual(result, { data: null, meta: { requestId: 'req-204' } });
});

test('204 No Content without a request ID header resolves with a null request ID', async () => {
  const { fetchImpl } = createFetchSpy(() => new Response(null, { status: 204 }));
  const client = createApiClient({ fetchImpl });

  const result = await client.delete('/sessions/current');

  assert.deepEqual(result, { data: null, meta: { requestId: null } });
});

test('error envelopes become ApiError with status, code, message, details and request ID', async () => {
  const { fetchImpl } = createFetchSpy(() =>
    errorResponse({
      status: 409,
      code: 'USERNAME_TAKEN',
      message: 'That username is already in use.',
      meta: { requestId: 'req-conflict' },
    }),
  );
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.post('/players', { displayName: 'Ava' }));

  assert.ok(error instanceof ApiError);
  assert.ok(error instanceof Error);
  assert.equal(error.name, 'ApiError');
  assert.equal(error.status, 409);
  assert.equal(error.code, 'USERNAME_TAKEN');
  assert.equal(error.message, 'That username is already in use.');
  assert.equal(error.details, undefined);
  assert.equal(error.requestId, 'req-conflict');
  assert.equal(error.isNetworkError, false);
  assert.equal(error.isTimeout, false);
});

test('field validation details are exposed for per-field UI errors', async () => {
  const fields = {
    displayName: 'Display name must be between 2 and 20 characters.',
    username: 'Username must be between 3 and 16 characters.',
    avatarId: 'Choose a valid avatar.',
  };
  const { fetchImpl } = createFetchSpy(() =>
    errorResponse({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'The request contains invalid fields.',
      details: { fields },
    }),
  );
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.post('/players', {}));

  assert.equal(error.status, 400);
  assert.equal(error.code, 'VALIDATION_ERROR');
  assert.deepEqual(error.details, { fields });
  assert.equal(error.details.fields.displayName, fields.displayName);
});

test('the request ID falls back to the x-request-id header when meta is missing', async () => {
  const { fetchImpl } = createFetchSpy(() =>
    jsonResponse(
      { error: { code: 'SESSION_REQUIRED', message: 'A session is required.' } },
      { status: 401, headers: { 'x-request-id': 'req-header' } },
    ),
  );
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 401);
  assert.equal(error.code, 'SESSION_REQUIRED');
  assert.equal(error.requestId, 'req-header');
});

test('a non-JSON proxy error page becomes a typed HTTP error', async () => {
  const { fetchImpl } = createFetchSpy(() =>
    new Response('<html><body>Bad Gateway</body></html>', {
      status: 502,
      headers: { 'content-type': 'text/html', 'x-request-id': 'req-proxy' },
    }),
  );
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 502);
  assert.equal(error.code, 'HTTP_ERROR');
  assert.match(error.message, /502/);
  assert.equal(error.requestId, 'req-proxy');
});

test('an error envelope without a code uses the generic HTTP error code', async () => {
  const { fetchImpl } = createFetchSpy(() =>
    jsonResponse({ error: { message: 'Something went wrong.' } }, { status: 500 }),
  );
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 500);
  assert.equal(error.code, 'HTTP_ERROR');
  assert.equal(error.message, 'Something went wrong.');
});

test('network failures become a clean NETWORK_ERROR without a response status', async () => {
  const cause = new TypeError('fetch failed');
  const { fetchImpl } = createFetchSpy(() => {
    throw cause;
  });
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 0);
  assert.equal(error.code, 'NETWORK_ERROR');
  assert.equal(error.isNetworkError, true);
  assert.equal(error.cause, cause);
  assert.equal(error.details, undefined);
});

test('the default timeout aborts the request with REQUEST_TIMEOUT', async () => {
  const fetchImpl = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    }, { once: true });
  });
  const client = createApiClient({ fetchImpl, timeoutMs: 10 });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 0);
  assert.equal(error.code, 'REQUEST_TIMEOUT');
  assert.equal(error.isTimeout, true);
  assert.match(error.message, /timed out/);
});

test('a per-request timeout overrides the client default', async () => {
  const fetchImpl = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    }, { once: true });
  });
  const client = createApiClient({ fetchImpl, timeoutMs: 60_000 });

  const error = await captureApiError(client.get('/players/me', { timeoutMs: 10 }));

  assert.equal(error.code, 'REQUEST_TIMEOUT');
  assert.match(error.message, /10 ms/);
});

test('a pre-aborted caller signal rejects without fetching', async () => {
  const { fetchImpl, calls } = createFetchSpy(() => successResponse(null));
  const client = createApiClient({ fetchImpl });
  const controller = new AbortController();
  controller.abort();

  const error = await captureApiError(client.get('/players/me', { signal: controller.signal }));

  assert.equal(error.code, 'REQUEST_ABORTED');
  assert.equal(calls.length, 0);
});

test('aborting an in-flight request rejects with REQUEST_ABORTED', async () => {
  const fetchImpl = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    }, { once: true });
  });
  const client = createApiClient({ fetchImpl, timeoutMs: 60_000 });
  const controller = new AbortController();

  const pending = client.get('/players/me', { signal: controller.signal });
  controller.abort();
  const error = await captureApiError(pending);

  assert.equal(error.code, 'REQUEST_ABORTED');
});

test('aborting while the response body is being read rejects with REQUEST_ABORTED', async () => {
  let bodyStarted;
  const fetchImpl = async (_url, init) => {
    const pending = pendingBodyResponse(init.signal);
    bodyStarted = pending.bodyStarted;
    return pending.response;
  };
  const client = createApiClient({ fetchImpl, timeoutMs: 60_000 });
  const controller = new AbortController();

  const pending = client.get('/players/me', { signal: controller.signal });
  await bodyStarted;
  controller.abort();

  const error = await captureApiError(pending);

  assert.equal(error.status, 0);
  assert.equal(error.code, API_ERROR_CODES.ABORTED);
  assert.equal(error.isTimeout, false);
  assert.match(error.message, /cancelled/);
});

test('an abort that lands before the response body is parsed rejects with REQUEST_ABORTED', async () => {
  const controller = new AbortController();
  const fetchImpl = async () => ({
    status: 200,
    ok: true,
    headers: new Headers({ 'x-request-id': 'req-parse' }),
    text: async () => {
      controller.abort();
      return JSON.stringify({ data: { ok: true }, meta: { requestId: 'req-parse' } });
    },
  });
  const client = createApiClient({ fetchImpl, timeoutMs: 60_000 });

  const error = await captureApiError(client.get('/players/me', { signal: controller.signal }));

  assert.equal(error.status, 0);
  assert.equal(error.code, API_ERROR_CODES.ABORTED);
});

test('a timeout while the response body is being read stays REQUEST_TIMEOUT', async () => {
  const fetchImpl = async (_url, init) => pendingBodyResponse(init.signal).response;
  const client = createApiClient({ fetchImpl, timeoutMs: 10 });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 0);
  assert.equal(error.code, API_ERROR_CODES.TIMEOUT);
  assert.equal(error.isTimeout, true);
  assert.match(error.message, /10 ms/);
});

test('a response body read failure that is not an abort stays INVALID_RESPONSE', async () => {
  const cause = new TypeError('The body stream failed.');
  const response = {
    status: 200,
    ok: true,
    headers: new Headers({ 'x-request-id': 'req-body-error' }),
    text: async () => {
      throw cause;
    },
  };
  const { fetchImpl } = createFetchSpy(() => response);
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 200);
  assert.equal(error.code, API_ERROR_CODES.INVALID_RESPONSE);
  assert.equal(error.requestId, 'req-body-error');
  assert.equal(error.cause, cause);
});

test('the caller abort listener is removed once a request settles', async () => {
  const { fetchImpl } = createFetchSpy(() => successResponse(null));
  const client = createApiClient({ fetchImpl });
  const listeners = new Set();
  const signal = {
    aborted: false,
    reason: undefined,
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };

  await client.get('/players/me', { signal });

  assert.equal(listeners.size, 0);
});

test('invalid success payloads are rejected as INVALID_RESPONSE', async () => {
  for (const body of [
    { ok: true },
    ['not', 'an', 'envelope'],
    { meta: { requestId: 'req-1' } },
  ]) {
    const { fetchImpl } = createFetchSpy(() => jsonResponse(body));
    const client = createApiClient({ fetchImpl });

    const error = await captureApiError(client.get('/players/me'));

    assert.equal(error.status, 200);
    assert.equal(error.code, 'INVALID_RESPONSE');
  }
});

test('an empty 200 response is rejected as INVALID_RESPONSE', async () => {
  const { fetchImpl } = createFetchSpy(() => new Response('', { status: 200 }));
  const client = createApiClient({ fetchImpl });

  const error = await captureApiError(client.get('/players/me'));

  assert.equal(error.status, 200);
  assert.equal(error.code, 'INVALID_RESPONSE');
});

test('the shared client resolves global fetch at call time', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return successResponse({ ok: true }, { requestId: 'req-global' });
  };

  try {
    const result = await apiClient.get('/players/me');

    assert.deepEqual(result.data, { ok: true });
    assert.equal(result.meta.requestId, 'req-global');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/v1/players/me');
    assert.equal(calls[0].init.credentials, 'include');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

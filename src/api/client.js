/**
 * UMO frontend API client.
 *
 * Every request is relative to `/api/v1` and is sent to the current origin, so
 * the browser talks to the Vercel `/api/*` proxy (or the Vite development
 * proxy) and never to a backend host directly. Backend URLs and the proxy
 * secret stay on the server; this module needs no environment variables.
 */

export const API_BASE_PATH = '/api/v1';

/**
 * Local requests resolve quickly, but a sleeping Render instance can take
 * about a minute to wake. Callers may override this per request.
 */
export const DEFAULT_TIMEOUT_MS = 15_000;

export const API_ERROR_CODES = Object.freeze({
  NETWORK: 'NETWORK_ERROR',
  TIMEOUT: 'REQUEST_TIMEOUT',
  ABORTED: 'REQUEST_ABORTED',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  HTTP: 'HTTP_ERROR',
});

/**
 * Normalized failure for every API call.
 *
 * `status` is the HTTP status, or 0 when no response was received. `code` is
 * the backend error code when the server supplied one, otherwise one of
 * `API_ERROR_CODES`.
 */
export class ApiError extends Error {
  constructor({
    status = 0,
    code = API_ERROR_CODES.HTTP,
    message,
    details,
    requestId = null,
    cause,
  } = {}) {
    super(message || 'The request failed.');
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    if (cause !== undefined) this.cause = cause;
  }

  get isNetworkError() {
    return this.code === API_ERROR_CODES.NETWORK;
  }

  get isTimeout() {
    return this.code === API_ERROR_CODES.TIMEOUT;
  }
}

/**
 * Builds the same-origin request path.
 *
 * Absolute URLs are rejected deliberately: allowing them would let a caller
 * bypass the proxy and send the browser straight to a backend host.
 */
function buildApiPath(path) {
  if (typeof path !== 'string' || !path.trim()) {
    throw new TypeError('API request paths must be a non-empty string.');
  }

  const relativePath = path.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(relativePath) || relativePath.startsWith('//')) {
    throw new TypeError('API request paths must be relative to /api/v1, not absolute URLs.');
  }

  return `${API_BASE_PATH}${relativePath.startsWith('/') ? '' : '/'}${relativePath}`;
}

/** Case-insensitive header presence check, so caller headers are never clobbered. */
function hasHeader(headers, name) {
  const target = name.toLowerCase();
  return Object.keys(headers).some(key => key.toLowerCase() === target);
}

function resolveFetch(fetchImpl) {
  const implementation = fetchImpl ?? globalThis.fetch;
  if (typeof implementation !== 'function') {
    throw new ApiError({
      code: API_ERROR_CODES.NETWORK,
      message: 'Network requests are not supported in this environment.',
    });
  }
  return implementation;
}

function readRequestId(payload, headerRequestId) {
  const bodyRequestId = payload?.meta?.requestId;
  if (typeof bodyRequestId === 'string' && bodyRequestId) return bodyRequestId;
  if (typeof headerRequestId === 'string' && headerRequestId) return headerRequestId;
  return null;
}

function createHttpError(response, payload, requestId) {
  const envelope = payload && typeof payload === 'object' && !Array.isArray(payload)
    ? payload.error
    : undefined;

  if (envelope && typeof envelope === 'object' && !Array.isArray(envelope)) {
    return new ApiError({
      status: response.status,
      code: typeof envelope.code === 'string' ? envelope.code : API_ERROR_CODES.HTTP,
      message: typeof envelope.message === 'string'
        ? envelope.message
        : `The request failed (HTTP ${response.status}).`,
      details: envelope.details,
      requestId,
    });
  }

  return new ApiError({
    status: response.status,
    code: API_ERROR_CODES.HTTP,
    message: `The request failed (HTTP ${response.status}).`,
    requestId,
  });
}

/**
 * Creates an API client. `fetchImpl` exists so tests can run without network
 * access; production code uses the global `fetch` resolved at call time.
 */
export function createApiClient({ fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  async function request(method, path, { body, signal, headers, timeoutMs: requestTimeoutMs } = {}) {
    const doFetch = resolveFetch(fetchImpl);
    const url = buildApiPath(path);
    const effectiveTimeout = requestTimeoutMs ?? timeoutMs;

    const requestHeaders = { Accept: 'application/json', ...headers };
    let serializedBody;
    if (body !== undefined && body !== null) {
      serializedBody = JSON.stringify(body);
      if (!hasHeader(requestHeaders, 'content-type')) {
        requestHeaders['Content-Type'] = 'application/json';
      }
    }

    if (signal?.aborted) {
      throw new ApiError({
        code: API_ERROR_CODES.ABORTED,
        message: 'The request was cancelled.',
        cause: signal.reason,
      });
    }

    const controller = new AbortController();
    let abortCause = null;
    let timer;

    const abortFromCaller = () => {
      if (abortCause === null) abortCause = 'caller';
      controller.abort(signal.reason);
    };
    if (signal) signal.addEventListener('abort', abortFromCaller, { once: true });

    if (Number.isFinite(effectiveTimeout) && effectiveTimeout > 0) {
      timer = setTimeout(() => {
        if (abortCause === null) abortCause = 'timeout';
        controller.abort();
      }, effectiveTimeout);
    }

    const getAbortCause = () => abortCause ?? (signal?.aborted ? 'caller' : null);

    const createTimeoutError = cause => new ApiError({
      code: API_ERROR_CODES.TIMEOUT,
      message: `The request timed out after ${effectiveTimeout} ms.`,
      cause,
    });

    const createAbortedError = cause => new ApiError({
      code: API_ERROR_CODES.ABORTED,
      message: 'The request was cancelled.',
      cause,
    });

    const throwIfAborted = () => {
      const cause = getAbortCause();
      if (cause === 'timeout') throw createTimeoutError();
      if (cause === 'caller') throw createAbortedError();
    };

    try {
      let response;
      try {
        const init = {
          method,
          headers: requestHeaders,
          credentials: 'include',
          signal: controller.signal,
        };
        if (serializedBody !== undefined) init.body = serializedBody;

        response = await doFetch(url, init);
      } catch (error) {
        const cause = getAbortCause();
        if (cause === 'timeout') throw createTimeoutError(error);
        if (cause === 'caller') throw createAbortedError(error);
        throw new ApiError({
          code: API_ERROR_CODES.NETWORK,
          message: 'The UMO server could not be reached. Check your connection and try again.',
          cause: error,
        });
      }

      const headerRequestId = response.headers?.get?.('x-request-id') ?? null;

      // 204 responses (logout) carry no body but still echo the request ID.
      if (response.status === 204) {
        return { data: null, meta: { requestId: readRequestId(null, headerRequestId) } };
      }

      let text;
      try {
        text = await response.text();
      } catch (error) {
        const cause = getAbortCause();
        if (cause === 'timeout') throw createTimeoutError(error);
        if (cause === 'caller') throw createAbortedError(error);
        throw new ApiError({
          status: response.status,
          code: API_ERROR_CODES.INVALID_RESPONSE,
          message: 'The server response could not be read.',
          requestId: readRequestId(null, headerRequestId),
          cause: error,
        });
      }

      // An abort can land after the body settles but before parsing begins.
      throwIfAborted();

      let payload;
      let parseFailed = false;
      if (text.trim()) {
        try {
          payload = JSON.parse(text);
        } catch {
          parseFailed = true;
        }
      }

      const requestId = readRequestId(payload, headerRequestId);

      if (!response.ok) {
        // A proxy error page (HTML, empty body) still becomes a typed error.
        throw createHttpError(response, payload, requestId);
      }

      const isEnvelope = payload !== null
        && typeof payload === 'object'
        && !Array.isArray(payload)
        && 'data' in payload;

      if (parseFailed || !isEnvelope) {
        throw new ApiError({
          status: response.status,
          code: API_ERROR_CODES.INVALID_RESPONSE,
          message: 'The server returned an unexpected response.',
          requestId,
        });
      }

      const meta = payload.meta && typeof payload.meta === 'object' && !Array.isArray(payload.meta)
        ? { ...payload.meta, requestId }
        : { requestId };

      return { data: payload.data, meta };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', abortFromCaller);
    }
  }

  return Object.freeze({
    request,
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { ...options, body }),
    patch: (path, body, options) => request('PATCH', path, { ...options, body }),
    put: (path, body, options) => request('PUT', path, { ...options, body }),
    delete: (path, options) => request('DELETE', path, options),
  });
}

/** Shared client for application code. */
export const apiClient = createApiClient();

export default apiClient;

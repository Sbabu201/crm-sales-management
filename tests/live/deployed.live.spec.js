const BASE_URL = (
  process.env.LIVE_BASE_URL || 'https://crm-sales-management-e2u2.onrender.com'
).replace(/\/+$/, '');

const requestHttp = async (path, { method = 'GET', headers = {}, body } = {}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    let json = null;

    if (contentType.includes('application/json') && text) {
      json = JSON.parse(text);
    }

    return { status: res.status, headers: res.headers, text, json };
  } finally {
    clearTimeout(timeout);
  }
};

describe(`Live Deployment Smoke Tests (${BASE_URL})`, () => {
  test('Health check, root endpoint, Swagger UI, OpenAPI spec, and 404 handler respond cleanly', async () => {
    const health = await requestHttp('/health');
    expect(health.status).toBe(200);
    expect(health.json).toBeTruthy();
    expect(health.json.success).toBe(true);
    expect(health.json.data.status).toBe('ok');
    expect(Date.parse(health.json.data.timestamp)).not.toBeNaN();

    const root = await requestHttp('/');
    expect([200, 404]).toContain(root.status);
    expect(root.json).toBeTruthy();
    expect(typeof root.json.success).toBe('boolean');

    const swagger = await requestHttp('/api-docs/');
    expect(swagger.status).toBe(200);
    expect(swagger.headers.get('content-type')).toContain('text/html');
    expect(swagger.text).toContain('Swagger UI');

    const openApi = await requestHttp('/api-docs.json');
    expect(openApi.status).toBe(200);
    expect(openApi.json.openapi).toBe('3.0.3');
    expect(openApi.json.paths).toHaveProperty('/auth/login');
    expect(openApi.json.paths).toHaveProperty('/leads/{id}/convert');
    expect(openApi.json.paths).toHaveProperty('/deals/{id}/stage');
    expect(openApi.json.paths).toHaveProperty('/analytics/dashboard');
    expect(openApi.json.paths).toHaveProperty('/analytics/pipeline');

    const notFound = await requestHttp('/api/v1/non-existent-endpoint-check');
    expect(notFound.status).toBe(404);
    expect(notFound.json.success).toBe(false);
  });

  test('Security headers are present and all protected routes reject unauthenticated requests with 401', async () => {
    const protectedEndpoints = [
      '/api/v1/auth/me',
      '/api/v1/users',
      '/api/v1/users/team',
      '/api/v1/leads',
      '/api/v1/customers',
      '/api/v1/deals',
      '/api/v1/activities',
      '/api/v1/timeline',
      '/api/v1/analytics/dashboard',
      '/api/v1/analytics/pipeline',
      '/api/v1/analytics/team-performance',
      '/api/v1/config',
    ];

    const responses = await Promise.all(protectedEndpoints.map((path) => requestHttp(path)));

    responses.forEach((res, idx) => {
      expect(res.status).toBe(401);
      expect(res.json).toBeTruthy();
      expect(res.json.success).toBe(false);
      if (idx === 0) {
        expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      }
    });
  });

  test('Input validation, privilege escalation guard, and live MongoDB Atlas query check work', async () => {
    const escalated = await requestHttp('/api/v1/auth/register', {
      method: 'POST',
      body: {
        name: 'Smoke Test User',
        email: 'smoke-test-escalation@example.com',
        phone: '+14155550199',
        password: 'Password@123',
        role: 'admin',
      },
    });
    expect(escalated.status).toBe(400);
    expect(escalated.json.success).toBe(false);

    const invalidRegister = await requestHttp('/api/v1/auth/register', {
      method: 'POST',
      body: {
        name: 'A',
        email: 'not-an-email',
        phone: '123',
        password: 'weak',
      },
    });
    expect(invalidRegister.status).toBe(400);
    expect(invalidRegister.json.success).toBe(false);
    expect(Array.isArray(invalidRegister.json.errors)).toBe(true);

    const invalidLogin = await requestHttp('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'bad-email', password: '' },
    });
    expect(invalidLogin.status).toBe(400);

    // Non-existent user verifies live MongoDB Atlas connectivity without writing records
    const dbCheckLogin = await requestHttp('/api/v1/auth/login', {
      method: 'POST',
      body: {
        email: 'live-smoke-nonexistent@crm.local',
        password: 'CheckPassword123',
      },
    });
    expect(dbCheckLogin.status).toBe(401);
    expect(dbCheckLogin.json.success).toBe(false);

    const missingRefresh = await requestHttp('/api/v1/auth/refresh-token', {
      method: 'POST',
      body: {},
    });
    expect(missingRefresh.status).toBe(401);
  });

  const hasLiveCreds = Boolean(process.env.LIVE_TEST_EMAIL && process.env.LIVE_TEST_PASSWORD);
  const authenticatedTest = hasLiveCreds ? test : test.skip;

  authenticatedTest(
    'Authenticated read-only flow works end-to-end when LIVE_TEST_EMAIL and LIVE_TEST_PASSWORD are set',
    async () => {
      const login = await requestHttp('/api/v1/auth/login', {
        method: 'POST',
        body: {
          email: process.env.LIVE_TEST_EMAIL,
          password: process.env.LIVE_TEST_PASSWORD,
        },
      });
      expect(login.status).toBe(200);
      const { accessToken, refreshToken } = login.json.data;
      expect(accessToken).toBeDefined();

      const authHeaders = { Authorization: `Bearer ${accessToken}` };

      const readEndpoints = [
        '/api/v1/auth/me',
        '/api/v1/leads?page=1&limit=5',
        '/api/v1/customers?page=1&limit=5',
        '/api/v1/deals?page=1&limit=5',
        '/api/v1/activities?page=1&limit=5',
        '/api/v1/analytics/dashboard',
        '/api/v1/analytics/pipeline',
        '/api/v1/timeline?page=1&limit=5',
        '/api/v1/config',
      ];

      const results = await Promise.all(
        readEndpoints.map((path) => requestHttp(path, { headers: authHeaders }))
      );

      results.forEach((res) => {
        expect(res.status).toBe(200);
        expect(res.json.success).toBe(true);
      });

      const logout = await requestHttp('/api/v1/auth/logout', {
        method: 'POST',
        headers: authHeaders,
        body: { refreshToken },
      });
      expect(logout.status).toBe(200);

      const afterLogout = await requestHttp('/api/v1/auth/me', { headers: authHeaders });
      expect(afterLogout.status).toBe(401);
    }
  );
});

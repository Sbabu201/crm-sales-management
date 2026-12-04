const request = require('supertest');
const app = require('../src/app');
const { registerUser, loginUser, seedActors } = require('./helpers');

describe('Health, Documentation, Authentication & User Management', () => {
    test('GET /, /health and /api-docs.json return expected payloads; unknown routes return 404', async () => {
      const root = await request(app).get('/');
      expect(root.status).toBe(200);
      expect(root.body.success).toBe(true);
      expect(root.body.data.apiBase).toBe('/api/v1');

      const health = await request(app).get('/health');
      expect(health.status).toBe(200);
      expect(health.body.success).toBe(true);
      expect(health.body.data.status).toBe('ok');

      const docs = await request(app).get('/api-docs.json');
      expect(docs.status).toBe(200);
      expect(docs.body.openapi).toBe('3.0.3');

      const notFound = await request(app).get('/api/v1/non-existent');
      expect(notFound.status).toBe(404);
      expect(notFound.body.success).toBe(false);
    });

    test('Public registration creates sales_executive, hides sensitive fields, and blocks privilege escalation', async () => {
      const escalated = await registerUser({
        email: 'hacker@crm.test',
        role: 'admin',
      });
      expect(escalated.status).toBe(400);
      expect(escalated.body.success).toBe(false);

      const res = await registerUser({
        name: 'Jane Doe',
        email: 'jane@crm.test',
        phone: '+14155550199',
        password: 'Password@123',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('sales_executive');
      expect(res.body.data.user.password).toBeUndefined();
      expect(res.body.data.user.tokenVersion).toBeUndefined();
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();
      expect(res.headers['set-cookie']).toBeDefined();

      // Duplicate registration returns 409
      const dup = await registerUser({ email: 'jane@crm.test' });
      expect(dup.status).toBe(409);
    });

    test('Login, refresh token rotation, reuse detection, profile update, password change & logout revocation', async () => {
      await registerUser({
        name: 'Auth Tester',
        email: 'auth@crm.test',
        password: 'Password@123',
      });

      const loginRes = await loginUser('auth@crm.test', 'Password@123');
      expect(loginRes.status).toBe(200);
      const { accessToken, refreshToken } = loginRes.body.data;

      // Access protected profile
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.email).toBe('auth@crm.test');
      expect(meRes.body.data.password).toBeUndefined();

      // Refresh token rotation
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken });
      expect(refreshRes.status).toBe(200);
      const newAccessToken = refreshRes.body.data.accessToken;
      const newRefreshToken = refreshRes.body.data.refreshToken;
      expect(newRefreshToken).not.toBe(refreshToken);

      // Reusing old revoked refresh token triggers reuse detection and invalidates sessions
      const reuseRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken });
      expect(reuseRes.status).toBe(401);

      // Token issued before reuse detection is now rejected because tokenVersion incremented
      const invalidatedAfterReuse = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${newAccessToken}`);
      expect(invalidatedAfterReuse.status).toBe(401);

      // Login again and test logout blacklisting
      const login2 = await loginUser('auth@crm.test', 'Password@123');
      const token2 = login2.body.data.accessToken;
      const refresh2 = login2.body.data.refreshToken;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token2}`)
        .send({ refreshToken: refresh2 });
      expect(logoutRes.status).toBe(200);

      // Blacklisted access token immediately rejected
      const afterLogout = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token2}`);
      expect(afterLogout.status).toBe(401);

      // Login and change password
      const login3 = await loginUser('auth@crm.test', 'Password@123');
      const token3 = login3.body.data.accessToken;

      const changePwd = await request(app)
        .patch('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${token3}`)
        .send({ currentPassword: 'Password@123', newPassword: 'NewPassword@456' });
      expect(changePwd.status).toBe(200);

      const oldPassLogin = await loginUser('auth@crm.test', 'Password@123');
      expect(oldPassLogin.status).toBe(401);

      const newPassLogin = await loginUser('auth@crm.test', 'NewPassword@456');
      expect(newPassLogin.status).toBe(200);
    });

    test('Admin User Management CRUD, filtering, pagination, deactivation revocation & RBAC', async () => {
      const actors = await seedActors();

      // Non-admin blocked from /users
      const mgrCreate = await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${actors.managerA.token}`)
        .send({
          name: 'Unauthorized',
          email: 'unauth@crm.test',
          phone: '+14155550999',
          password: 'Password@123',
          role: 'sales_executive',
        });
      expect(mgrCreate.status).toBe(403);

      // Manager can list their own team executives via /users/team
      const teamRes = await request(app)
        .get('/api/v1/users/team')
        .set('Authorization', `Bearer ${actors.managerA.token}`);
      expect(teamRes.status).toBe(200);
      expect(teamRes.body.data).toHaveLength(2);

      // Admin creates a new executive
      const created = await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${actors.admin.token}`)
        .send({
          name: 'Temp Executive',
          email: 'temp.exec@crm.test',
          phone: '+14155550777',
          password: 'Password@123',
          role: 'sales_executive',
          manager: actors.managerA.user._id.toString(),
        });
      expect(created.status).toBe(201);
      const tempId = created.body.data._id;

      // Search + filter + pagination
      const listRes = await request(app)
        .get('/api/v1/users?role=sales_executive&search=Alpha&page=1&limit=1&sortBy=name&sortOrder=asc')
        .set('Authorization', `Bearer ${actors.admin.token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);
      expect(listRes.body.meta.pagination.totalRecords).toBe(2);
      expect(listRes.body.meta.pagination.totalPages).toBe(2);

      // Deactivate execA1 and confirm active token stops working & login blocked
      const deactRes = await request(app)
        .patch(`/api/v1/users/${actors.execA1.user._id}/status`)
        .set('Authorization', `Bearer ${actors.admin.token}`)
        .send({ isActive: false });
      expect(deactRes.status).toBe(200);
      expect(deactRes.body.data.isActive).toBe(false);

      const execTokenRejected = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${actors.execA1.token}`);
      expect(execTokenRejected.status).toBe(401);

      const inactiveLogin = await loginUser(actors.execA1.user.email);
      expect(inactiveLogin.status).toBe(403);

      // Admin cannot deactivate self
      const selfDeact = await request(app)
        .patch(`/api/v1/users/${actors.admin.user._id}/status`)
        .set('Authorization', `Bearer ${actors.admin.token}`)
        .send({ isActive: false });
      expect(selfDeact.status).toBe(400);

      // Admin cannot delete manager who still has direct reports
      const delMgr = await request(app)
        .delete(`/api/v1/users/${actors.managerA.user._id}`)
        .set('Authorization', `Bearer ${actors.admin.token}`);
      expect(delMgr.status).toBe(409);

      // Admin can delete unused temp executive
      const delTemp = await request(app)
        .delete(`/api/v1/users/${tempId}`)
        .set('Authorization', `Bearer ${actors.admin.token}`);
      expect(delTemp.status).toBe(200);

      // Invalid ObjectId returns 400
      const badId = await request(app)
        .get('/api/v1/users/invalid-id-123')
        .set('Authorization', `Bearer ${actors.admin.token}`);
      expect(badId.status).toBe(400);
    });
  });

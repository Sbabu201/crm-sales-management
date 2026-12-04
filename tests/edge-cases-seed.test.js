const request = require('supertest');
const app = require('../src/app');
const { seedDatabase } = require('../src/seed/seed');
const { seedActors, loginUser } = require('./helpers');

describe('Edge Cases, Timeline Feed, Deal Assignment, Swagger UI & Seed Script', () => {
  test('Swagger UI serves HTML and seedDatabase populates demo records idempotently', async () => {
    const swaggerPage = await request(app).get('/api-docs/');
    expect(swaggerPage.status).toBe(200);
    expect(swaggerPage.text).toContain('Swagger UI');

    const firstSeed = await seedDatabase();
    expect(firstSeed.skipped).toBe(false);

    const secondSeed = await seedDatabase();
    expect(secondSeed.skipped).toBe(true);

    // Seeded admin can log in
    const adminLogin = await loginUser(firstSeed.adminEmail, 'Admin@123456');
    expect(adminLogin.status).toBe(200);

    const dash = await request(app)
      .get('/api/v1/analytics/dashboard')
      .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data.totalLeads).toBe(3);
    expect(dash.body.data.totalCustomers).toBe(1);
    expect(dash.body.data.totalDeals).toBe(1);
    expect(dash.body.data.overdueActivities).toBe(1);
  });

  test('Cookie-based refresh token, customer update/delete, deal assignment, activity update/delete & timeline feed RBAC', async () => {
    const actors = await seedActors();
    const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    // Cookie-based refresh token flow
    const loginRes = await loginUser(actors.execA1.user.email);
    const cookies = loginRes.headers['set-cookie'];
    expect(cookies).toBeDefined();

    const cookieRefresh = await request(app)
      .post('/api/v1/auth/refresh-token')
      .set('Cookie', cookies)
      .send({});
    expect(cookieRefresh.status).toBe(200);
    expect(cookieRefresh.body.data.accessToken).toBeDefined();

    // Create and update customer without deals, then delete cleanly
    const tempCust = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({
        name: 'Temp Customer',
        email: 'temp@cust.io',
        phone: '+14155550801',
        assignedTo: actors.execA1.user._id.toString(),
      });
    expect(tempCust.status).toBe(201);
    const custId = tempCust.body.data._id;

    const patchCust = await request(app)
      .patch(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ status: 'Inactive', notes: 'Paused onboarding' });
    expect(patchCust.status).toBe(200);
    expect(patchCust.body.data.status).toBe('Inactive');

    const custTimeline = await request(app)
      .get(`/api/v1/customers/${custId}/timeline`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(custTimeline.status).toBe(200);
    expect(custTimeline.body.data.map((e) => e.action)).toContain('CUSTOMER_UPDATED');

    // Delete customer with no deals succeeds for ManagerA
    const delCust = await request(app)
      .delete(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    expect(delCust.status).toBe(200);

    // Create second customer + deal and test deal assignment within team
    const cust2 = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Assign Test Customer',
        email: 'assign@cust.io',
        phone: '+14155550802',
      });
    const cust2Id = cust2.body.data._id;

    const dealRes = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Reassignable Deal',
        customer: cust2Id,
        dealValue: 30000,
        expectedClosingDate: futureDate,
      });
    const dealId = dealRes.body.data._id;

    // Exec cannot reassign deal
    const execReassign = await request(app)
      .patch(`/api/v1/deals/${dealId}/assign`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ assignedTo: actors.execA2.user._id.toString() });
    expect(execReassign.status).toBe(403);

    // ManagerA reassigns deal from ExecA1 to ExecA2
    const mgrReassign = await request(app)
      .patch(`/api/v1/deals/${dealId}/assign`)
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({ assignedTo: actors.execA2.user._id.toString() });
    expect(mgrReassign.status).toBe(200);
    expect(mgrReassign.body.data.assignedTo._id).toBe(actors.execA2.user._id.toString());

    // Activity update and delete
    const actRes = await request(app)
      .post('/api/v1/activities')
      .set('Authorization', `Bearer ${actors.execA2.token}`)
      .send({
        type: 'Meeting',
        title: 'Initial Kickoff',
        dueDate: futureDate,
        relatedTo: { entityType: 'Deal', entityId: dealId },
      });
    const actId = actRes.body.data._id;

    const updAct = await request(app)
      .patch(`/api/v1/activities/${actId}`)
      .set('Authorization', `Bearer ${actors.execA2.token}`)
      .send({ title: 'Updated Kickoff Meeting' });
    expect(updAct.status).toBe(200);
    expect(updAct.body.data.title).toBe('Updated Kickoff Meeting');

    const delAct = await request(app)
      .delete(`/api/v1/activities/${actId}`)
      .set('Authorization', `Bearer ${actors.execA2.token}`);
    expect(delAct.status).toBe(200);

    // Global timeline feed scoped by role
    const feedExecB = await request(app)
      .get('/api/v1/timeline')
      .set('Authorization', `Bearer ${actors.execB1.token}`);
    expect(feedExecB.status).toBe(200);
    expect(feedExecB.body.data).toHaveLength(0);

    const feedAdmin = await request(app)
      .get('/api/v1/timeline')
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(feedAdmin.status).toBe(200);
    expect(feedAdmin.body.data.length).toBeGreaterThanOrEqual(4);

    // NoSQL operator injection attempt in query string is sanitized safely
    const noSqlInjection = await request(app)
      .get('/api/v1/leads?status[$ne]=New')
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(noSqlInjection.status).toBe(400);
  });
});

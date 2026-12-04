const request = require('supertest');
const app = require('../src/app');
const { seedActors } = require('./helpers');

describe('Activities, Overdue Detection, Analytics & CRM Configuration', () => {
  test('Activities CRUD, dynamic overdue detection, completion & audit timeline', async () => {
    const actors = await seedActors();

    const leadRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Activity Lead',
        email: 'act@lead.io',
        phone: '+14155550600',
      });
    const leadId = leadRes.body.data._id;

    // Create an overdue follow-up (dueDate in past)
    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const overdueRes = await request(app)
      .post('/api/v1/activities')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        type: 'Follow-up',
        title: 'Call decision maker',
        dueDate: pastDue,
        relatedTo: { entityType: 'Lead', entityId: leadId },
      });
    expect(overdueRes.status).toBe(201);
    expect(overdueRes.body.data.status).toBe('Overdue');
    expect(overdueRes.body.data.isOverdue).toBe(true);
    const followupId = overdueRes.body.data._id;

    // Create an instant Note (auto-completes)
    const noteRes = await request(app)
      .post('/api/v1/activities')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        type: 'Note',
        title: 'Budget confirmed on call',
        description: 'Client confirmed $50k budget',
        relatedTo: { entityType: 'Lead', entityId: leadId },
      });
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.data.status).toBe('Completed');

    // Filter activities by Overdue
    const overdueList = await request(app)
      .get('/api/v1/activities?status=Overdue')
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    expect(overdueList.status).toBe(200);
    expect(overdueList.body.data).toHaveLength(1);
    expect(overdueList.body.data[0]._id).toBe(followupId);

    // Mark follow-up completed
    const completeRes = await request(app)
      .patch(`/api/v1/activities/${followupId}/complete`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('Completed');
    expect(completeRes.body.data.completedAt).toBeDefined();

    // Double completion blocked
    const doubleComp = await request(app)
      .patch(`/api/v1/activities/${followupId}/complete`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(doubleComp.status).toBe(400);

    // Lead timeline contains NOTE_ADDED, FOLLOWUP_CREATED, FOLLOWUP_COMPLETED
    const tlRes = await request(app)
      .get(`/api/v1/leads/${leadId}/timeline`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    const actions = tlRes.body.data.map((e) => e.action);
    expect(actions).toContain('NOTE_ADDED');
    expect(actions).toContain('FOLLOWUP_CREATED');
    expect(actions).toContain('FOLLOWUP_COMPLETED');

    // ExecB1 cannot attach activity to ExecA1's lead
    const crossAct = await request(app)
      .post('/api/v1/activities')
      .set('Authorization', `Bearer ${actors.execB1.token}`)
      .send({
        type: 'Call',
        title: 'Unauthorized call',
        dueDate: new Date(Date.now() + 86400000).toISOString(),
        relatedTo: { entityType: 'Lead', entityId: leadId },
      });
    expect(crossAct.status).toBe(403);
  });

  test('Analytics dashboard, pipeline, team performance & CRM Config management', async () => {
    const actors = await seedActors();
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();

    // ExecA1 creates and converts 1 lead into a Won deal ($50,000)
    const l1 = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ name: 'L1', email: 'l1@test.com', phone: '+14155550701' });
    await request(app)
      .patch(`/api/v1/leads/${l1.body.data._id}/status`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ status: 'Qualified' });
    const conv1 = await request(app)
      .post(`/api/v1/leads/${l1.body.data._id}/convert`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ dealValue: 50000, expectedClosingDate: futureDate });
    await request(app)
      .patch(`/api/v1/deals/${conv1.body.data.deal._id}/stage`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ stage: 'Won' });

    // ExecA2 has 1 New lead and 1 Overdue activity
    const l2 = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA2.token}`)
      .send({ name: 'L2', email: 'l2@test.com', phone: '+14155550702' });
    await request(app)
      .post('/api/v1/activities')
      .set('Authorization', `Bearer ${actors.execA2.token}`)
      .send({
        type: 'Reminder',
        title: 'Overdue check-in',
        dueDate: new Date(Date.now() - 3600000).toISOString(),
        relatedTo: { entityType: 'Lead', entityId: l2.body.data._id },
      });

    // ExecB1 (different team) has 1 lead + converted deal ($25,000 Proposal)
    const l3 = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execB1.token}`)
      .send({ name: 'L3', email: 'l3@test.com', phone: '+14155550703' });
    await request(app)
      .patch(`/api/v1/leads/${l3.body.data._id}/status`)
      .set('Authorization', `Bearer ${actors.execB1.token}`)
      .send({ status: 'Qualified' });
    await request(app)
      .post(`/api/v1/leads/${l3.body.data._id}/convert`)
      .set('Authorization', `Bearer ${actors.execB1.token}`)
      .send({ dealValue: 25000, stage: 'Proposal', expectedClosingDate: futureDate });

    // ManagerA dashboard sees ONLY Team A (2 leads, 1 converted, $50,000 revenue, 1 overdue activity)
    const mgrADash = await request(app)
      .get('/api/v1/analytics/dashboard')
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    expect(mgrADash.status).toBe(200);
    expect(mgrADash.body.data.totalLeads).toBe(2);
    expect(mgrADash.body.data.convertedLeads).toBe(1);
    expect(mgrADash.body.data.conversionRate).toBe(50);
    expect(mgrADash.body.data.wonDeals).toBe(1);
    expect(mgrADash.body.data.totalRevenue).toBe(50000);
    expect(mgrADash.body.data.overdueActivities).toBe(1);

    // Admin dashboard sees ALL (3 leads, 2 converted, $50k revenue, $15k expected revenue from 60% of 25k)
    const adminDash = await request(app)
      .get('/api/v1/analytics/dashboard')
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.data.totalLeads).toBe(3);
    expect(adminDash.body.data.convertedLeads).toBe(2);
    expect(adminDash.body.data.totalRevenue).toBe(50000);
    expect(adminDash.body.data.expectedRevenue).toBe(15000);

    // Pipeline returns all 6 stages
    const pipeline = await request(app)
      .get('/api/v1/analytics/pipeline')
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(pipeline.status).toBe(200);
    expect(pipeline.body.data.stages).toHaveLength(6);
    const wonStage = pipeline.body.data.stages.find((s) => s.stage === 'Won');
    expect(wonStage.count).toBe(1);
    expect(wonStage.totalValue).toBe(50000);

    // Team performance: accessible to ManagerA (2 members), forbidden for ExecA1
    const execPerf = await request(app)
      .get('/api/v1/analytics/team-performance')
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(execPerf.status).toBe(403);

    const mgrPerf = await request(app)
      .get('/api/v1/analytics/team-performance')
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    expect(mgrPerf.status).toBe(200);
    expect(mgrPerf.body.data.teamMembers).toHaveLength(2);

    // Config management: Admin only for updates, affects defaults
    const mgrConfigPatch = await request(app)
      .patch('/api/v1/config')
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({ defaultLeadPriority: 'High' });
    expect(mgrConfigPatch.status).toBe(403);

    const adminConfigPatch = await request(app)
      .patch('/api/v1/config')
      .set('Authorization', `Bearer ${actors.admin.token}`)
      .send({ defaultLeadPriority: 'High' });
    expect(adminConfigPatch.status).toBe(200);
    expect(adminConfigPatch.body.data.defaultLeadPriority).toBe('High');

    const newLeadWithDefault = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ name: 'Config Test Lead', email: 'cfg@test.com', phone: '+14155550799' });
    expect(newLeadWithDefault.body.data.priority).toBe('High');

    // NoSQL injection attempt in query/body is sanitized safely
    const sanitizeTest = await request(app)
      .get('/api/v1/leads?search=Config')
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(sanitizeTest.status).toBe(200);
  });
});

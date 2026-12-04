const request = require('supertest');
const app = require('../src/app');
const { seedActors } = require('./helpers');

describe('Customer Management, Deal Pipeline & Business Rules', () => {
  test('Customer CRUD, deal linkage, RBAC, and deletion guard', async () => {
    const actors = await seedActors();
    const futureDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();

    const custRes = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Delta Systems',
        email: 'ops@deltasys.com',
        phone: '+14155550400',
        company: 'Delta Systems Inc',
        address: { city: 'New York', country: 'USA' },
      });
    expect(custRes.status).toBe(201);
    const customerId = custRes.body.data._id;

    // Duplicate email rejected
    const dupCust = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Delta Copy',
        email: 'ops@deltasys.com',
        phone: '+14155550401',
      });
    expect(dupCust.status).toBe(409);

    // ExecB1 cannot view ExecA1's customer
    const forbidCust = await request(app)
      .get(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${actors.execB1.token}`);
    expect(forbidCust.status).toBe(403);

    // Create a deal for this customer
    const dealRes = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Delta Annual Renewal',
        customer: customerId,
        dealValue: 40000,
        probability: 50,
        expectedClosingDate: futureDate,
        stage: 'Proposal',
      });
    expect(dealRes.status).toBe(201);
    expect(dealRes.body.data.expectedRevenue).toBe(20000);

    // Get customer by ID includes associated deals
    const custDetail = await request(app)
      .get(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(custDetail.status).toBe(200);
    expect(custDetail.body.data.deals).toHaveLength(1);
    expect(custDetail.body.data.deals[0].dealName).toBe('Delta Annual Renewal');

    // Cannot delete customer with active deals
    const delWithDeal = await request(app)
      .delete(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(delWithDeal.status).toBe(409);
  });

  test('Deal business rules: validation, server expectedRevenue, Won/Lost rules, closed-stage lock & filters', async () => {
    const actors = await seedActors();
    const futureDate = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();
    const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();

    const custRes = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Omega Corp',
        email: 'ceo@omegacorp.com',
        phone: '+14155550500',
      });
    const customerId = custRes.body.data._id;

    // Deal value <= 0 rejected
    const zeroValue = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Invalid Zero Deal',
        customer: customerId,
        dealValue: 0,
        expectedClosingDate: futureDate,
      });
    expect(zeroValue.status).toBe(400);

    // Past closing date rejected
    const pastClosing = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Past Closing Deal',
        customer: customerId,
        dealValue: 10000,
        expectedClosingDate: pastDate,
      });
    expect(pastClosing.status).toBe(400);

    // Probability > 100 rejected
    const badProb = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Bad Prob Deal',
        customer: customerId,
        dealValue: 10000,
        probability: 120,
        expectedClosingDate: futureDate,
      });
    expect(badProb.status).toBe(400);

    // Create valid Deal 1 (client tries sending fake expectedRevenue - backend overrides!)
    const deal1Res = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Omega Enterprise Deal',
        customer: customerId,
        dealValue: 100000,
        probability: 40,
        expectedRevenue: 999999999,
        expectedClosingDate: futureDate,
        stage: 'Discovery',
      });
    expect(deal1Res.status).toBe(201);
    expect(deal1Res.body.data.expectedRevenue).toBe(40000);
    const deal1Id = deal1Res.body.data._id;

    // Create valid Deal 2 for Lost scenario
    const deal2Res = await request(app)
      .post('/api/v1/deals')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Omega Addon Deal',
        customer: customerId,
        dealValue: 20000,
        expectedClosingDate: futureDate,
        stage: 'Negotiation',
      });
    const deal2Id = deal2Res.body.data._id;

    // Marking Lost without lostReason fails
    const lostNoReason = await request(app)
      .patch(`/api/v1/deals/${deal2Id}/stage`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ stage: 'Lost' });
    expect(lostNoReason.status).toBe(400);

    // Marking Lost with valid reason succeeds and forces probability=0, expectedRevenue=0
    const lostValid = await request(app)
      .patch(`/api/v1/deals/${deal2Id}/stage`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ stage: 'Lost', lostReason: 'Budget frozen until next fiscal year' });
    expect(lostValid.status).toBe(200);
    expect(lostValid.body.data.probability).toBe(0);
    expect(lostValid.body.data.expectedRevenue).toBe(0);

    // Closed Lost deal cannot move back to active stage
    const reopenBlocked = await request(app)
      .patch(`/api/v1/deals/${deal2Id}/stage`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ stage: 'Proposal' });
    expect(reopenBlocked.status).toBe(400);

    // Close Deal 1 as Won
    const wonRes = await request(app)
      .patch(`/api/v1/deals/${deal1Id}/stage`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ stage: 'Won', wonNotes: 'Annual contract signed' });
    expect(wonRes.status).toBe(200);
    expect(wonRes.body.data.probability).toBe(100);
    expect(wonRes.body.data.expectedRevenue).toBe(100000);
    expect(wonRes.body.data.actualClosingDate).toBeDefined();

    // Closed Won deal cannot be edited or deleted
    const editWon = await request(app)
      .patch(`/api/v1/deals/${deal1Id}`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ dealValue: 50000 });
    expect(editWon.status).toBe(400);

    const deleteWon = await request(app)
      .delete(`/api/v1/deals/${deal1Id}`)
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(deleteWon.status).toBe(409);

    // Deal filters: minAmount/maxAmount + stage
    const filterDeals = await request(app)
      .get('/api/v1/deals?minAmount=50000&status=won')
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    expect(filterDeals.status).toBe(200);
    expect(filterDeals.body.data).toHaveLength(1);
    expect(filterDeals.body.data[0]._id).toBe(deal1Id);

    // Deal timeline logs DEAL_CREATED, DEAL_STAGE_CHANGED, DEAL_WON
    const dealTimeline = await request(app)
      .get(`/api/v1/deals/${deal1Id}/timeline`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(dealTimeline.status).toBe(200);
    const actions = dealTimeline.body.data.map((e) => e.action);
    expect(actions).toContain('DEAL_CREATED');
    expect(actions).toContain('DEAL_STAGE_CHANGED');
    expect(actions).toContain('DEAL_WON');
  });
});

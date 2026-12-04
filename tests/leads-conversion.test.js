const request = require('supertest');
const app = require('../src/app');
const { Lead, Customer, Deal, User } = require('../src/models');
const { seedActors } = require('./helpers');

describe('Lead Management, Assignment, RBAC & Transactional Conversion', () => {
  test('Lead CRUD, multi-filter search, pagination, date range, and status/priority audit timeline', async () => {
    const actors = await seedActors();

    // ExecA1 creates a lead (auto-assigned to ExecA1)
    const createRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Acme Buyer',
        email: 'buyer@acme.io',
        phone: '+14155550200',
        company: 'Acme Corp',
        source: 'Website',
        priority: 'Medium',
        description: 'Inbound enterprise inquiry',
      });
    expect(createRes.status).toBe(201);
    const leadId = createRes.body.data._id;
    expect(createRes.body.data.assignedTo._id).toBe(actors.execA1.user._id.toString());

    // ExecA1 cannot assign lead to another executive
    const execAssignBlocked = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Forbidden Assign',
        email: 'forbid@acme.io',
        phone: '+14155550201',
        assignedTo: actors.execA2.user._id.toString(),
      });
    expect(execAssignBlocked.status).toBe(403);

    // ExecA2 cannot access ExecA1's lead
    const otherExecGet = await request(app)
      .get(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${actors.execA2.token}`);
    expect(otherExecGet.status).toBe(403);

    // ManagerB (different team) cannot access ExecA1's lead
    const otherMgrGet = await request(app)
      .get(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${actors.managerB.token}`);
    expect(otherMgrGet.status).toBe(403);

    // Update priority & status
    const prioRes = await request(app)
      .patch(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ priority: 'High' });
    expect(prioRes.status).toBe(200);

    // Direct transition to Converted via /status is blocked
    const directConvBlocked = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ status: 'Converted' });
    expect(directConvBlocked.status).toBe(400);

    const statusRes = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ status: 'Qualified' });
    expect(statusRes.status).toBe(200);

    // Multi-filter search with date range
    const today = new Date().toISOString().slice(0, 10);
    const searchRes = await request(app)
      .get(`/api/v1/leads?status=Qualified,New&priority=High&source=Website&search=Acme&startDate=${today}&endDate=${today}&page=1&limit=5`)
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.meta.pagination.totalRecords).toBe(1);

    // Timeline reflects creation, assignment, priority change, status change
    const tlRes = await request(app)
      .get(`/api/v1/leads/${leadId}/timeline`)
      .set('Authorization', `Bearer ${actors.execA1.token}`);
    expect(tlRes.status).toBe(200);
    const actions = tlRes.body.data.map((e) => e.action);
    expect(actions).toContain('LEAD_CREATED');
    expect(actions).toContain('LEAD_ASSIGNED');
    expect(actions).toContain('LEAD_PRIORITY_CHANGED');
    expect(actions).toContain('LEAD_STATUS_CHANGED');
  });

  test('Lead assignment & reassignment rules (team isolation and inactive user rejection)', async () => {
    const actors = await seedActors();

    // Admin creates unassigned lead
    const leadRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.admin.token}`)
      .send({
        name: 'Inbound Lead',
        email: 'inbound@target.com',
        phone: '+14155550210',
        source: 'Referral',
      });
    const leadId = leadRes.body.data._id;

    // Sales Executive cannot call /assign
    const execAssign = await request(app)
      .patch(`/api/v1/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ assignedTo: actors.execA1.user._id.toString() });
    expect(execAssign.status).toBe(403);

    // ManagerA cannot assign to ExecB1 (outside ManagerA's team)
    const crossTeamAssign = await request(app)
      .patch(`/api/v1/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({ assignedTo: actors.execB1.user._id.toString() });
    expect(crossTeamAssign.status).toBe(403);

    // Deactivate ExecA2 -> cannot be assigned
    await User.findByIdAndUpdate(actors.execA2.user._id, { isActive: false });
    const inactiveAssign = await request(app)
      .patch(`/api/v1/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({ assignedTo: actors.execA2.user._id.toString() });
    expect(inactiveAssign.status).toBe(400);

    // Reactivate ExecA2, assign to ExecA1 then reassign to ExecA2
    await User.findByIdAndUpdate(actors.execA2.user._id, { isActive: true });

    const assign1 = await request(app)
      .patch(`/api/v1/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({ assignedTo: actors.execA1.user._id.toString() });
    expect(assign1.status).toBe(200);

    const assign2 = await request(app)
      .patch(`/api/v1/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${actors.managerA.token}`)
      .send({ assignedTo: actors.execA2.user._id.toString() });
    expect(assign2.status).toBe(200);
    expect(assign2.body.data.assignedTo._id).toBe(actors.execA2.user._id.toString());

    // ManagerB cannot reassign a lead belonging to ManagerA's team
    const mgrBReassign = await request(app)
      .patch(`/api/v1/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${actors.managerB.token}`)
      .send({ assignedTo: actors.execB1.user._id.toString() });
    expect(mgrBReassign.status).toBe(403);

    const tlRes = await request(app)
      .get(`/api/v1/leads/${leadId}/timeline`)
      .set('Authorization', `Bearer ${actors.managerA.token}`);
    const actions = tlRes.body.data.map((e) => e.action);
    expect(actions).toContain('LEAD_ASSIGNED');
    expect(actions).toContain('LEAD_REASSIGNED');
  });

  test('Lead conversion transaction creates Lead -> Customer -> Deal atomically, blocks double conversion & rolls back on failure', async () => {
    const actors = await seedActors();
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();

    const leadRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        name: 'Cloud Corp Lead',
        email: 'cto@cloudcorp.io',
        phone: '+14155550300',
        company: 'Cloud Corp',
        source: 'Website',
      });
    const leadId = leadRes.body.data._id;

    // Cannot convert New lead
    const newConvert = await request(app)
      .post(`/api/v1/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealValue: 50000,
        expectedClosingDate: futureDate,
      });
    expect(newConvert.status).toBe(400);

    // Qualify lead
    await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({ status: 'Qualified' });

    // Simulate failure mid-transaction (invalid deal creation after customer creation) to prove rollback
    const dealCreateSpy = jest
      .spyOn(Deal, 'create')
      .mockRejectedValueOnce(new Error('Simulated DB error during deal creation'));

    const failedConv = await request(app)
      .post(`/api/v1/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealValue: 50000,
        expectedClosingDate: futureDate,
      });
    expect(failedConv.status).toBe(500);

    dealCreateSpy.mockRestore();

    // Verify full transaction rollback: NO customer created and lead still Qualified!
    const customerAfterRollback = await Customer.findOne({ email: 'cto@cloudcorp.io' });
    const leadAfterRollback = await Lead.findById(leadId);
    expect(customerAfterRollback).toBeNull();
    expect(leadAfterRollback.status).toBe('Qualified');

    // Successful conversion
    const convRes = await request(app)
      .post(`/api/v1/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealName: 'Cloud Corp Annual Contract',
        dealValue: 60000,
        expectedClosingDate: futureDate,
        address: { city: 'Austin', state: 'TX', country: 'USA' },
      });

    expect(convRes.status).toBe(201);
    const { lead, customer, deal } = convRes.body.data;
    expect(lead.status).toBe('Converted');
    expect(lead.convertedCustomer).toBe(customer._id);
    expect(lead.convertedDeal).toBe(deal._id);
    expect(customer.originalLead).toBe(lead._id);
    expect(deal.customer).toBe(customer._id);
    expect(deal.lead).toBe(lead._id);
    expect(deal.expectedRevenue).toBe(12000); // 60000 * 20% default Qualification probability

    // Double conversion blocked
    const secondConv = await request(app)
      .post(`/api/v1/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${actors.execA1.token}`)
      .send({
        dealValue: 10000,
        expectedClosingDate: futureDate,
      });
    expect(secondConv.status).toBe(409);

    // Converted lead cannot be deleted
    const deleteConvLead = await request(app)
      .delete(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${actors.admin.token}`);
    expect(deleteConvLead.status).toBe(409);
  });
});

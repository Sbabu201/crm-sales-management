const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const {
  User,
  Lead,
  Customer,
  Deal,
  Activity,
  Timeline,
  CrmConfig,
} = require('../models');
const { ROLES } = require('../config/constants');
const logger = require('../utils/logger');

const seedDatabase = async () => {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0) {
    logger.info('Database already contains users. Skipping seed to preserve existing data.');
    return { skipped: true };
  }

  await CrmConfig.create({ key: 'default' });

    const admin = await User.create({
      name: env.seedAdminName,
      email: env.seedAdminEmail,
      phone: env.seedAdminPhone,
      password: env.seedAdminPassword,
      role: ROLES.ADMIN,
      team: 'Leadership',
      isActive: true,
    });

    const managerAlpha = await User.create({
      name: 'Maya Lin',
      email: 'maya.manager@crm.local',
      phone: '+14155550101',
      password: 'Password@123',
      role: ROLES.SALES_MANAGER,
      team: 'Enterprise',
      isActive: true,
    });

    const managerBeta = await User.create({
      name: 'Marcus Vance',
      email: 'marcus.manager@crm.local',
      phone: '+14155550102',
      password: 'Password@123',
      role: ROLES.SALES_MANAGER,
      team: 'SMB',
      isActive: true,
    });

    const exec1 = await User.create({
      name: 'Elena Rostova',
      email: 'elena.exec@crm.local',
      phone: '+14155550103',
      password: 'Password@123',
      role: ROLES.SALES_EXECUTIVE,
      manager: managerAlpha._id,
      team: 'Enterprise',
      isActive: true,
    });

    const exec2 = await User.create({
      name: 'Devon Brooks',
      email: 'devon.exec@crm.local',
      phone: '+14155550104',
      password: 'Password@123',
      role: ROLES.SALES_EXECUTIVE,
      manager: managerBeta._id,
      team: 'SMB',
      isActive: true,
    });

    const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const pastDueDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const upcomingDueDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

    const newLead = await Lead.create({
      name: 'Sophia Patel',
      email: 'sophia@vertexcloud.io',
      phone: '+14155550201',
      company: 'Vertex Cloud',
      source: 'Website',
      status: 'New',
      priority: 'High',
      assignedTo: exec1._id,
      assignedBy: managerAlpha._id,
      assignedAt: new Date(),
      description: 'Requested enterprise security and SSO demo.',
      createdBy: admin._id,
    });

    const qualifiedLead = await Lead.create({
      name: 'Liam OConnor',
      email: 'liam@harborlabs.com',
      phone: '+14155550202',
      company: 'Harbor Labs',
      source: 'Referral',
      status: 'Qualified',
      priority: 'High',
      assignedTo: exec1._id,
      assignedBy: managerAlpha._id,
      assignedAt: new Date(),
      description: 'Budget approved for Q1 rollout.',
      createdBy: exec1._id,
    });

    const convertedLead = await Lead.create({
      name: 'Hannah Kim',
      email: 'hannah@auroradata.ai',
      phone: '+14155550203',
      company: 'Aurora Data AI',
      source: 'Social Media',
      status: 'Converted',
      priority: 'Medium',
      assignedTo: exec2._id,
      assignedBy: managerBeta._id,
      assignedAt: new Date(),
      convertedAt: new Date(),
      createdBy: managerBeta._id,
    });

    const customer = await Customer.create({
      name: 'Hannah Kim',
      email: 'hannah@auroradata.ai',
      phone: '+14155550203',
      company: 'Aurora Data AI',
      address: {
        street: '500 Howard St',
        city: 'San Francisco',
        state: 'CA',
        country: 'USA',
        postalCode: '94105',
      },
      originalLead: convertedLead._id,
      assignedTo: exec2._id,
      status: 'Active',
      createdBy: exec2._id,
    });

    const deal = await Deal.create({
      dealName: 'Aurora Data AI - Annual CRM Suite',
      lead: convertedLead._id,
      customer: customer._id,
      assignedTo: exec2._id,
      dealValue: 48000,
      probability: 60,
      expectedClosingDate: futureDate,
      stage: 'Proposal',
      description: 'Annual 120-seat subscription proposal sent.',
      createdBy: exec2._id,
    });

    convertedLead.convertedCustomer = customer._id;
    convertedLead.convertedDeal = deal._id;
    await convertedLead.save();

    await Activity.create([
      {
        type: 'Follow-up',
        title: 'Send Vertex Cloud security questionnaire',
        description: 'Follow up with SOC2 documentation.',
        assignedTo: exec1._id,
        dueDate: upcomingDueDate,
        status: 'Pending',
        relatedTo: { entityType: 'Lead', entityId: newLead._id },
        createdBy: exec1._id,
      },
      {
        type: 'Call',
        title: 'Overdue pricing call with Harbor Labs',
        description: 'Confirm annual seat count.',
        assignedTo: exec1._id,
        dueDate: pastDueDate,
        status: 'Pending',
        relatedTo: { entityType: 'Lead', entityId: qualifiedLead._id },
        createdBy: managerAlpha._id,
      },
      {
        type: 'Demo',
        title: 'Executive platform walkthrough',
        assignedTo: exec2._id,
        dueDate: new Date(),
        status: 'Completed',
        completedAt: new Date(),
        completedBy: exec2._id,
        relatedTo: { entityType: 'Deal', entityId: deal._id },
        createdBy: exec2._id,
      },
    ]);

    await Timeline.create([
      {
        action: 'LEAD_CREATED',
        entityType: 'Lead',
        entityId: newLead._id,
        relatedLead: newLead._id,
        performedBy: admin._id,
        newValue: { status: 'New', priority: 'High' },
        description: 'Seeded lead Sophia Patel created',
      },
      {
        action: 'LEAD_CONVERTED',
        entityType: 'Lead',
        entityId: convertedLead._id,
        relatedLead: convertedLead._id,
        relatedCustomer: customer._id,
        relatedDeal: deal._id,
        performedBy: exec2._id,
        previousValue: 'Qualified',
        newValue: 'Converted',
        description: 'Lead Hannah Kim converted to Customer and Deal',
      },
    ]);

  return { skipped: false, adminEmail: admin.email };
};

const runCli = async () => {
  try {
    await connectDB(env.mongodbUri);
    const result = await seedDatabase();
    if (!result.skipped) {
      console.log('Seed completed successfully!');
      console.log('Demo Credentials:');
      console.log(`  Admin:           ${result.adminEmail} / ${env.seedAdminPassword}`);
      console.log('  Manager (Ent):   maya.manager@crm.local / Password@123');
      console.log('  Manager (SMB):   marcus.manager@crm.local / Password@123');
      console.log('  Exec (Ent):      elena.exec@crm.local / Password@123');
      console.log('  Exec (SMB):      devon.exec@crm.local / Password@123');
    } else {
      console.log('Seed skipped: database already contains users.');
    }
  } catch (err) {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
};

if (require.main === module) {
  runCli();
}

module.exports = { seedDatabase };

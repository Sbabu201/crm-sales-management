const request = require('supertest');
const app = require('../src/app');
const { User } = require('../src/models');
const { ROLES } = require('../src/config/constants');

const registerUser = async (overrides = {}) => {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      name: 'Test Exec',
      email: `exec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}@crm.test`,
      phone: '+14155550111',
      password: 'Password@123',
      ...overrides,
    });
  return res;
};

const loginUser = async (email, password = 'Password@123') => {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password });
  return res;
};

const seedActors = async () => {
  const admin = await User.create({
    name: 'Admin User',
    email: 'admin@crm.test',
    phone: '+14155550100',
    password: 'Password@123',
    role: ROLES.ADMIN,
  });

  const managerA = await User.create({
    name: 'Manager Alpha',
    email: 'manager.a@crm.test',
    phone: '+14155550101',
    password: 'Password@123',
    role: ROLES.SALES_MANAGER,
    team: 'Enterprise',
  });

  const managerB = await User.create({
    name: 'Manager Beta',
    email: 'manager.b@crm.test',
    phone: '+14155550102',
    password: 'Password@123',
    role: ROLES.SALES_MANAGER,
    team: 'SMB',
  });

  const execA1 = await User.create({
    name: 'Exec Alpha One',
    email: 'exec.a1@crm.test',
    phone: '+14155550103',
    password: 'Password@123',
    role: ROLES.SALES_EXECUTIVE,
    manager: managerA._id,
    team: 'Enterprise',
  });

  const execA2 = await User.create({
    name: 'Exec Alpha Two',
    email: 'exec.a2@crm.test',
    phone: '+14155550104',
    password: 'Password@123',
    role: ROLES.SALES_EXECUTIVE,
    manager: managerA._id,
    team: 'Enterprise',
  });

  const execB1 = await User.create({
    name: 'Exec Beta One',
    email: 'exec.b1@crm.test',
    phone: '+14155550105',
    password: 'Password@123',
    role: ROLES.SALES_EXECUTIVE,
    manager: managerB._id,
    team: 'SMB',
  });

  const [adminLogin, mgrALogin, mgrBLogin, execA1Login, execA2Login, execB1Login] =
    await Promise.all([
      loginUser(admin.email),
      loginUser(managerA.email),
      loginUser(managerB.email),
      loginUser(execA1.email),
      loginUser(execA2.email),
      loginUser(execB1.email),
    ]);

  return {
    admin: { user: admin, token: adminLogin.body.data.accessToken },
    managerA: { user: managerA, token: mgrALogin.body.data.accessToken },
    managerB: { user: managerB, token: mgrBLogin.body.data.accessToken },
    execA1: { user: execA1, token: execA1Login.body.data.accessToken },
    execA2: { user: execA2, token: execA2Login.body.data.accessToken },
    execB1: { user: execB1, token: execB1Login.body.data.accessToken },
  };
};

module.exports = {
  registerUser,
  loginUser,
  seedActors,
};

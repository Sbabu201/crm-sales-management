# CRM Sales Management System — RESTful Backend API

A production-grade RESTful backend for managing the complete B2B/B2C sales lifecycle: **Lead Generation → Lead Qualification & Assignment → Transactional Lead Conversion (`Lead → Customer → Deal`) → Deal Pipeline & Stage Governance → Sales Activities & Follow-ups → Audit Timeline → Sales Analytics**.

## Live Deployment

- **Deployed Base URL:** https://crm-sales-management-e2u2.onrender.com
- **API v1 Base URL:** https://crm-sales-management-e2u2.onrender.com/api/v1
- **Health Check:** https://crm-sales-management-e2u2.onrender.com/health
- **Interactive Swagger UI:** https://crm-sales-management-e2u2.onrender.com/api-docs
- **Raw OpenAPI 3.0 Spec:** https://crm-sales-management-e2u2.onrender.com/api-docs.json

> **Note (Render Free Tier):** The deployed instance automatically spins down after 15 minutes of inactivity and wakes up on the first incoming request (~50 seconds cold start). Data is persisted in MongoDB Atlas.

---

## Table of Contents
1. [Project Overview](#project-overview)
2. [Technologies Used](#technologies-used)
3. [Project Architecture](#project-architecture)
4. [Installation & Setup](#installation--setup)
5. [Environment Variables](#environment-variables)
6. [Database Setup (MongoDB Replica Set for Transactions)](#database-setup)
7. [Running the Server & Seeding Demo Data](#running-the-server--seeding-demo-data)
8. [Authentication Mechanism](#authentication-mechanism)
9. [User Roles & Permissions (RBAC)](#user-roles--permissions-rbac)
10. [API Documentation](#api-documentation)
11. [Important Business Rules](#important-business-rules)
12. [Database Design & Indexing Decisions](#database-design--indexing-decisions)
13. [Testing](#testing)
14. [Assumptions Made](#assumptions-made)

---

## Project Overview

This backend enforces strict role-based access control, server-side validation, centralized error handling, audit logging, and MongoDB multi-document ACID transactions across every stage of the sales funnel:

- **Users & Teams**: Admin user lifecycle management, active/inactive status control, and manager-to-executive team hierarchies.
- **Leads**: Full CRUD, multi-filter search, date-range filtering, status transition enforcement, team-scoped assignment, and atomic conversion.
- **Customers**: Linked to originating leads (`originalLead`) and associated deals, protected against deletion when deals exist.
- **Deals**: Six-stage pipeline (`Qualification → Discovery → Proposal → Negotiation → Won / Lost`), server-computed `expectedRevenue`, closed-deal immutability, and mandatory `lostReason`.
- **Activities & Follow-ups**: Calls, emails, meetings, demos, follow-ups, reminders, and notes attached polymorphically to Leads, Customers, Deals, or Users, with dynamic overdue detection.
- **Timeline / Audit History**: Immutable event stream recording creations, status/priority/stage changes, assignments, conversions, notes, and completions.
- **Analytics & Config**: Aggregation-pipeline dashboard KPIs, stage pipeline breakdown, manager team performance reports, and Admin-managed CRM settings.

---

## Technologies Used

- **Runtime & Framework**: Node.js (`>= 18`), Express.js (`4.21+`)
- **Database & ODM**: MongoDB (`7.x`), Mongoose (`8.x`) with multi-document ACID transactions
- **Authentication & Security**: `jsonwebtoken` (JWT Access + Refresh Token rotation), `bcryptjs`, `helmet`, `cors`, `hpp`, `express-rate-limit`, `cookie-parser`, custom NoSQL injection sanitizer
- **Validation**: `zod` (schema validation for params, query, and body)
- **Documentation**: `swagger-ui-express` (OpenAPI 3.0.3), Postman Collection v2.1
- **Testing**: `jest`, `supertest`, `mongodb-memory-server` (`MongoMemoryReplSet`)

---

## Project Architecture

```text
crm-sales-management/
├── src/
│   ├── config/          # Environment validation, DB connection, enums/constants, OpenAPI spec
│   ├── controllers/     # Thin HTTP handlers delegating to services
│   ├── middleware/      # JWT auth, RBAC authorize, Zod validator, rate limiters, sanitizer, error handler
│   ├── models/          # Mongoose schemas, pre-hooks, virtuals, and performance indexes
│   ├── routes/          # Express routers grouped by domain under /api/v1
│   ├── services/        # Business rules, RBAC scoping, transactions, aggregation analytics
│   ├── utils/           # ApiError, ApiResponse, asyncHandler, JWT helpers, pagination/sort/query builder, logger
│   ├── validators/      # Zod request validation schemas
│   ├── seed/            # Idempotent database seed script
│   ├── app.js           # Express application wiring
│   └── server.js        # Server bootstrap & graceful shutdown
├── tests/               # E2E integration tests (MongoMemoryReplSet) & live deployment smoke tests
│   └── live/            # Deployed/remote URL verification suite (deployed.live.spec.js)
├── docs/
│   ├── openapi.json
│   ├── postman_collection.json
│   ├── database-design.md
│   └── sample-requests-responses.md
├── ecosystem.config.js
├── jest.config.js
├── jest.live.config.js
├── .env.example
└── package.json
```

---

## Installation & Setup

```bash
# 1. Navigate to the project folder
cd crm-sales-management

# 2. Install dependencies
npm install

# 3. Copy environment template and configure secrets
cp .env.example .env
```

---

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | `development`, `production`, or `test` | `development` |
| `PORT` | HTTP server port | `5000` |
| `API_PREFIX` | Versioned API base path | `/api/v1` |
| `MONGODB_URI` | MongoDB connection URI (Replica Set recommended for transactions) | `mongodb://127.0.0.1:27017/crm_sales_db?replicaSet=rs0` |
| `JWT_ACCESS_SECRET` | Secret signing key for access tokens (**required in production**) | dev fallback |
| `JWT_REFRESH_SECRET` | Secret signing key for refresh tokens (**required in production**) | dev fallback |
| `JWT_ACCESS_EXPIRES_IN` | Access token TTL | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL | `7d` |
| `BCRYPT_SALT_ROUNDS` | Bcrypt hashing cost factor | `12` (`8` in test) |
| `COOKIE_SECURE` | Send refresh cookie over HTTPS only (`true` in production) | `false` |
| `COOKIE_SAME_SITE` | Cookie `SameSite` policy | `lax` |
| `CORS_ORIGIN` | Allowed CORS origins (`*` or comma-separated list) | `*` |
| `RATE_LIMIT_WINDOW_MS` | General API rate-limit window (ms) | `900000` |
| `RATE_LIMIT_MAX` | Max general requests per window | `200` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | Auth route rate-limit window (ms) | `900000` |
| `AUTH_RATE_LIMIT_MAX` | Max auth attempts per window | `30` |
| `DEFAULT_PAGE_SIZE` | Default pagination page size | `10` |
| `MAX_PAGE_SIZE` | Maximum allowed `limit` query parameter | `100` |

---

## Database Setup

Because lead conversion uses **MongoDB multi-document ACID transactions** (`mongoose.startSession()` + `session.withTransaction()`), MongoDB must run as a **replica set** (or MongoDB Atlas cluster, which is a replica set by default).

### Option A: Cloud MongoDB Atlas (Recommended)
1. Create a cluster in [MongoDB Atlas](https://www.mongodb.com/atlas) (the free M0 tier works and runs as a replica set by default).
2. Allowlist your server's IP address in **Network Access** and create a database user.
3. Set `MONGODB_URI` in `.env` with a database name (e.g., `crm_sales_db`):
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/crm_sales_db?retryWrites=true&w=majority
   ```

### Option B: Self-Hosted MongoDB Replica Set (Local / VPS)
Start a local or server `mongod` instance with `--replSet rs0` and initialize it once in `mongosh`:

```bash
mongod --replSet rs0 --bind_ip 127.0.0.1 --port 27017
mongosh --eval "rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })"
```

---

## Running the Server & Seeding Demo Data

### Local Development
```bash
# Seed sample users, leads, converted customer/deal, activities, and timeline
npm run seed

# Start development server (with nodemon)
npm run dev

# Start directly with Node
npm start
```

### Production Server with PM2 (No Docker Required)
A ready-to-use PM2 configuration is provided in [ecosystem.config.js](ecosystem.config.js) (`NODE_ENV=production`, graceful shutdown, `wait_ready`, and file logging under `logs/`).

```bash
# Install production dependencies & PM2 (once on server)
npm ci --omit=dev
npm install -g pm2

# Configure environment variables (ensure strong JWT secrets & Atlas MONGODB_URI)
cp .env.example .env
# Edit .env with your MongoDB Atlas URI and strong secrets, e.g.:
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Seed initial demo/admin data (idempotent)
npm run seed

# Start API with PM2
npm run pm2:start

# Useful PM2 commands
npm run pm2:status
npm run pm2:logs
npm run pm2:reload
npm run pm2:stop

# Persist PM2 across server reboots
pm2 save
pm2 startup
```

Health checks:
- Local: `GET http://localhost:5001/health` (or `http://localhost:5000/health` depending on `PORT` in `.env`)
- Production (Render): `GET https://crm-sales-management-e2u2.onrender.com/health`

### Seeded Demo Accounts
- **Admin**: `admin@crm.local` / `Admin@123456`
- **Sales Manager (Enterprise)**: `maya.manager@crm.local` / `Password@123`
- **Sales Manager (SMB)**: `marcus.manager@crm.local` / `Password@123`
- **Sales Executive (Enterprise)**: `elena.exec@crm.local` / `Password@123`
- **Sales Executive (SMB)**: `devon.exec@crm.local` / `Password@123`

---

## Authentication Mechanism

1. **Password Hashing**: Passwords are hashed using `bcryptjs` (12 salt rounds in dev/prod) via a Mongoose `pre('save')` hook. `password` and `tokenVersion` have `select: false` and are stripped in `toJSON`.
2. **Dual Token Architecture**:
   - **Access Token (JWT)**: Short-lived (`15m`), passed in `Authorization: Bearer <token>` (or `accessToken` cookie). Contains `sub`, `role`, `tokenVersion`, and a unique `jti`.
   - **Refresh Token (JWT + SHA-256 DB storage)**: Long-lived (`7d`), returned in JSON and also set as an `httpOnly` cookie scoped to `/api/v1/auth`.
3. **Refresh Token Rotation & Reuse Detection**: Every call to `POST /api/v1/auth/refresh-token` rotates the token and revokes the old one. If a previously revoked refresh token is replayed, all sessions for that user are invalidated immediately.
4. **Immediate Revocation on Logout / Deactivation / Password Change**:
   - `POST /api/v1/auth/logout` blacklists the active access token's `jti` in `TokenBlacklist` (TTL-indexed) and revokes the refresh token.
   - Deactivating a user or changing a password increments `tokenVersion` and revokes all active refresh tokens.
5. **Registration Security**: Public `POST /api/v1/auth/register` strictly restricts registration to the `sales_executive` role to prevent privilege escalation. Higher roles are provisioned only by an Admin via `POST /api/v1/users`.

---

## User Roles & Permissions (RBAC)

| Capability | Admin | Sales Manager | Sales Executive |
|---|---|---|---|
| Manage Users (`CRUD`, activate/deactivate) | Yes (all) | Team directory only (`GET /users/team`) | No (`403`) |
| Manage CRM Configuration | Yes | Read only | Read only |
| View Leads, Customers, Deals, Activities | All | Own team + unassigned leads (excluding other managers' private unassigned leads) | Assigned / created only |
| Create Leads, Customers, Deals, Activities | Yes | Yes (within team) | Yes (auto-assigned to self) |
| Assign / Reassign Leads & Deals | Yes (any active Sales Executive) | Yes (within managed team only) | No (`403`) |
| Convert Qualified Leads | Yes | Yes (team / unassigned) | Yes (assigned leads only) |
| Update Deal Stage | Yes | Yes (team deals) | Yes (own assigned deals) |
| Delete Leads / Customers / Deals | Yes (subject to safety rules) | Yes (within team, subject to safety rules) | Activities created by self only |
| Dashboard & Pipeline Analytics | Global | Team-scoped | Personal only |
| Team Performance Report | All executives / by manager | Own team executives | No (`403`) |

---

## API Documentation

- **Interactive Swagger UI**:
  - Live (Render): https://crm-sales-management-e2u2.onrender.com/api-docs
  - Local: `http://localhost:5001/api-docs` (or `http://localhost:5000/api-docs` depending on `PORT`)
- **Raw OpenAPI 3.0 JSON**:
  - Live (Render): https://crm-sales-management-e2u2.onrender.com/api-docs.json
  - Local: `http://localhost:5001/api-docs.json` and [docs/openapi.json](docs/openapi.json)
- **Postman Collection v2.1**: [docs/postman_collection.json](docs/postman_collection.json) (configured with `baseUrl` pointing to the Render deployment and `localBaseUrl` for local development)
- **Database & ER Design**: [docs/database-design.md](docs/database-design.md)
- **Sample Requests & Responses**: [docs/sample-requests-responses.md](docs/sample-requests-responses.md)

### Standardized Response Envelope
Success:
```json
{
  "success": true,
  "message": "Lead fetched successfully",
  "data": {},
  "meta": {
    "pagination": {
      "currentPage": 1,
      "pageSize": 10,
      "totalRecords": 42,
      "totalPages": 5,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
}
```

Error:
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    { "field": "dealValue", "message": "Deal value must be greater than zero", "location": "body" }
  ]
}
```

---

## Important Business Rules

1. **Lead Status Transitions**:
   - Manual updates cannot jump directly to `Converted` (conversion must happen via `POST /api/v1/leads/:id/convert`).
   - `Converted` leads are locked against manual status changes, reassignments, edits, and deletion.
   - `New → Contacted | Qualified | Unqualified | Lost`; `Contacted → Qualified | Unqualified | Lost`; `Qualified → Contacted | Unqualified | Lost`.
2. **Lead Assignment**:
   - Only active users with the `sales_executive` role can be assigned leads.
   - Sales Managers can only reassign leads currently unassigned or within their team, and only to executives whose `manager` equals the requesting manager.
   - All assignments and reassignments log `LEAD_ASSIGNED` / `LEAD_REASSIGNED` in the Timeline.
3. **Atomic Lead Conversion (`Lead → Customer → Deal`)**:
   - Executed inside a **MongoDB ACID transaction** (`session.withTransaction`).
   - Only `Qualified` leads not yet converted are eligible (`400` / `409` otherwise).
   - Creates a `Customer` (`originalLead`), creates a `Deal` (`customer`, `lead`), transitions the `Lead` to `Converted` (`convertedCustomer`, `convertedDeal`, `convertedAt`), and writes 3 audit timeline events atomically. If any validation or duplicate check fails, the entire transaction rolls back cleanly.
4. **Deal Stage & Revenue Governance**:
   - `dealValue` must be strictly `> 0`; `probability` must be `0–100`.
   - `expectedRevenue` is always calculated server-side: `round(dealValue * probability / 100, 2)`.
   - Closed deals (`Won` / `Lost`) cannot move back to active stages (unless Admin explicitly enables `allowAdminReopenClosedDeals` in CRM Config, disabled by default).
   - Moving to `Won` forces `probability = 100`, sets `actualClosingDate`, and logs `DEAL_WON`.
   - Moving to `Lost` requires a `lostReason` (`>= 3` characters), forces `probability = 0`, sets `actualClosingDate`, and logs `DEAL_LOST`.
   - `Won` deals cannot be deleted; Customers with existing deals cannot be deleted; Users with dependent records cannot be hard-deleted.
5. **Dynamic Activity Overdue Detection**:
   - Any non-completed activity whose `dueDate < now` is automatically returned with `status: "Overdue"` and `isOverdue: true`, and `GET /api/v1/activities?status=Overdue` as well as analytics queries evaluate overdue status dynamically against `dueDate`.

---

## Database Design & Indexing Decisions

Detailed ER diagrams, collection schemas, and the complete index table are documented in [docs/database-design.md](docs/database-design.md). Key highlights:
- Compound indexes on `{ assignedTo: 1, status: 1 }`, `{ stage: 1, assignedTo: 1 }`, `{ assignedTo: 1, status: 1, dueDate: 1 }`, and `{ entityType: 1, entityId: 1, createdAt: -1 }` optimize all role-scoped paginated queries and timeline lookups.
- TTL indexes (`expireAfterSeconds: 0`) on `RefreshToken.expiresAt` and `TokenBlacklist.expiresAt` keep auth collections self-cleaning.
- Dashboard KPIs, pipeline charts, and team performance metrics use parallel MongoDB Aggregation Pipelines (`$facet`, `$group`, `$match`) to avoid N+1 queries.

---

## Testing

### 1. Local Integration Test Suite (`MongoMemoryReplSet`)
The local test suite uses **Jest**, **Supertest**, and **`mongodb-memory-server` (`MongoMemoryReplSet`)** so real MongoDB transactions, indexes, RBAC rules, validation, and analytics aggregations are exercised end-to-end without mocks.

```bash
# Run full integration test suite
npm test

# Run with coverage report
npm run test:coverage
```

### 2. Live Deployment Verification Suite (`test:live`)
[tests/live/deployed.live.spec.js](tests/live/deployed.live.spec.js) verifies the live deployed URLs (`/health`, `/api-docs/`, `/api-docs.json`, 404 handling, security headers, 401 RBAC guards across all protected routes, Zod validation, privilege-escalation rejection, and live MongoDB Atlas query connectivity) without mutating production data:

```bash
# Test the live Render deployment (default target)
npm run test:live

# Test against a custom URL (e.g., local or PM2 server)
LIVE_BASE_URL=http://localhost:5001 npm run test:live

# Optional: also run authenticated read-only E2E checks & logout verification
LIVE_TEST_EMAIL=admin@crm.local LIVE_TEST_PASSWORD=Admin@123456 npm run test:live
```

---

## Assumptions Made

1. **Team Hierarchy**: A Sales Manager's team consists of `Sales Executive` users whose `manager` field references that Sales Manager's `_id`. Admins configure this relationship when creating/updating users.
2. **Replica Set Availability**: MongoDB runs as a replica set (via MongoDB Atlas, a self-hosted replica set, or `MongoMemoryReplSet` in tests) to support multi-document transactions during lead conversion.
3. **Public Registration**: Self-registration (`POST /api/v1/auth/register`) creates `sales_executive` accounts only. Initial Admin accounts are provisioned via `npm run seed` (or direct DB provisioning), and Admins create Managers/Admins via `POST /api/v1/users`.
4. **Deployment**: Deployed live on Render at https://crm-sales-management-e2u2.onrender.com (backed by MongoDB Atlas), and also configured with [ecosystem.config.js](ecosystem.config.js) to run directly with Node.js and **PM2** on any Linux VPS without Docker.

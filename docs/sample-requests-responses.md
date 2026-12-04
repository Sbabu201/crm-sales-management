# Sample API Requests & Responses

- **Production Base URL (Render):** `https://crm-sales-management-e2u2.onrender.com/api/v1`
- **Local Base URL:** `http://localhost:5001/api/v1` (or `http://localhost:5000/api/v1`)
- **Swagger UI:** `https://crm-sales-management-e2u2.onrender.com/api-docs`
- **Health Check:** `https://crm-sales-management-e2u2.onrender.com/health`

---

## 1. Authentication

### Login
**Request**
```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "maya.manager@crm.local",
  "password": "Password@123"
}
```

**Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Logged in successfully",
  "data": {
    "user": {
      "_id": "675000000000000000000002",
      "name": "Maya Lin",
      "email": "maya.manager@crm.local",
      "phone": "+14155550101",
      "role": "sales_manager",
      "team": "Enterprise",
      "isActive": true
    },
    "accessToken": "<JWT_ACCESS_TOKEN>",
    "refreshToken": "<JWT_REFRESH_TOKEN>"
  }
}
```

### Unauthorized Error Example
**Response (`401 Unauthorized`)**
```json
{
  "success": false,
  "message": "Authentication token is missing"
}
```

---

## 2. Lead Creation, Assignment & Status Update

### Create Lead
**Request**
```http
POST /api/v1/leads
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json

{
  "name": "Jordan Lee",
  "email": "jordan@northstar.io",
  "phone": "+14155550144",
  "company": "Northstar Systems",
  "source": "Website",
  "priority": "High",
  "description": "Inbound inquiry for 250 licenses"
}
```

**Response (`201 Created`)**
```json
{
  "success": true,
  "message": "Lead created successfully",
  "data": {
    "_id": "675000000000000000000101",
    "name": "Jordan Lee",
    "email": "jordan@northstar.io",
    "phone": "+14155550144",
    "company": "Northstar Systems",
    "source": "Website",
    "status": "New",
    "priority": "High",
    "assignedTo": null,
    "createdAt": "2026-12-02T15:00:00.000Z"
  }
}
```

### Assign Lead (Admin / Sales Manager)
**Request**
```http
PATCH /api/v1/leads/675000000000000000000101/assign
Authorization: Bearer <MANAGER_TOKEN>
Content-Type: application/json

{
  "assignedTo": "675000000000000000000003"
}
```

### Qualify Lead
**Request**
```http
PATCH /api/v1/leads/675000000000000000000101/status
Authorization: Bearer <EXEC_TOKEN>
Content-Type: application/json

{
  "status": "Qualified"
}
```

---

## 3. Transactional Lead Conversion (`Lead -> Customer -> Deal`)

**Request**
```http
POST /api/v1/leads/675000000000000000000101/convert
Authorization: Bearer <EXEC_TOKEN>
Content-Type: application/json

{
  "dealName": "Northstar Enterprise License",
  "dealValue": 75000,
  "expectedClosingDate": "2027-02-15T00:00:00.000Z",
  "address": {
    "city": "Seattle",
    "state": "WA",
    "country": "USA"
  }
}
```

**Response (`201 Created`)**
```json
{
  "success": true,
  "message": "Lead converted to customer and deal successfully",
  "data": {
    "lead": {
      "_id": "675000000000000000000101",
      "status": "Converted",
      "convertedCustomer": "675000000000000000000201",
      "convertedDeal": "675000000000000000000301"
    },
    "customer": {
      "_id": "675000000000000000000201",
      "name": "Jordan Lee",
      "email": "jordan@northstar.io",
      "originalLead": "675000000000000000000101",
      "status": "Active"
    },
    "deal": {
      "_id": "675000000000000000000301",
      "dealName": "Northstar Enterprise License",
      "lead": "675000000000000000000101",
      "customer": "675000000000000000000201",
      "dealValue": 75000,
      "probability": 20,
      "expectedRevenue": 15000,
      "stage": "Qualification"
    }
  }
}
```

---

## 4. Deal Stage Rules

### Invalid Lost Transition (Missing Reason)
**Request**
```http
PATCH /api/v1/deals/675000000000000000000301/stage
Authorization: Bearer <EXEC_TOKEN>
Content-Type: application/json

{
  "stage": "Lost"
}
```

**Response (`400 Bad Request`)**
```json
{
  "success": false,
  "message": "A lostReason (minimum 3 characters) is required when marking a deal as Lost"
}
```

### Close Deal as Won
**Request**
```http
PATCH /api/v1/deals/675000000000000000000301/stage
Authorization: Bearer <EXEC_TOKEN>
Content-Type: application/json

{
  "stage": "Won",
  "wonNotes": "Signed annual MSA"
}
```

---

## 5. Paginated Search & Filtering

**Request**
```http
GET /api/v1/leads?status=New,Qualified&priority=High&search=northstar&page=1&limit=10&sortBy=createdAt&sortOrder=desc
Authorization: Bearer <ADMIN_TOKEN>
```

**Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Leads fetched successfully",
  "data": [],
  "meta": {
    "pagination": {
      "currentPage": 1,
      "pageSize": 10,
      "totalRecords": 0,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    }
  }
}
```

---

## 6. Analytics Pipeline

**Request**
```http
GET /api/v1/analytics/pipeline
Authorization: Bearer <MANAGER_TOKEN>
```

**Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Sales pipeline fetched successfully",
  "data": {
    "stages": [
      { "stage": "Qualification", "count": 2, "totalValue": 90000, "expectedRevenue": 18000 },
      { "stage": "Discovery", "count": 1, "totalValue": 30000, "expectedRevenue": 12000 },
      { "stage": "Proposal", "count": 1, "totalValue": 48000, "expectedRevenue": 28800 },
      { "stage": "Negotiation", "count": 0, "totalValue": 0, "expectedRevenue": 0 },
      { "stage": "Won", "count": 1, "totalValue": 75000, "expectedRevenue": 75000 },
      { "stage": "Lost", "count": 0, "totalValue": 0, "expectedRevenue": 0 }
    ]
  }
}
```

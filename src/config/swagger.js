const {
  ROLE_LIST,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_PRIORITIES,
  CUSTOMER_STATUSES,
  DEAL_STAGES,
  ACTIVITY_TYPES,
  ACTIVITY_STATUSES,
  RELATED_ENTITY_TYPES,
  TIMELINE_ENTITY_TYPES,
} = require('./constants');

const paginationParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
  { name: 'sortBy', in: 'query', schema: { type: 'string' } },
  { name: 'sortOrder', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } },
  { name: 'search', in: 'query', schema: { type: 'string' } },
  { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
  { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
];

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' },
  description: 'MongoDB ObjectId',
};

const stdResponses = {
  200: { description: 'Success', content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } } },
  201: { description: 'Created', content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } } },
  400: { description: 'Validation or business rule error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  401: { description: 'Unauthorized - missing, invalid, expired, or revoked token', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  403: { description: 'Forbidden - insufficient role or resource ownership permissions', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  404: { description: 'Resource not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  409: { description: 'Conflict - duplicate data or invalid state transition', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
};

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'CRM Sales Management System API',
    version: '1.0.0',
    description:
      'RESTful backend API for managing the complete CRM sales lifecycle: Lead Generation, Assignment, Qualification, Transactional Conversion (Lead -> Customer -> Deal), Pipeline & Deal Rules, Sales Activities, Audit Timeline, and Sales Analytics.',
  },
  servers: [
    { url: '/api/v1', description: 'Current Host (API v1 Base Path)' },
    { url: 'https://crm-sales-management-e2u2.onrender.com/api/v1', description: 'Production Deployment (Render)' },
    { url: 'http://localhost:5001/api/v1', description: 'Local Development' },
  ],
  tags: [
    { name: 'Auth', description: 'Registration, login, token rotation, logout, and profile management' },
    { name: 'Users', description: 'Admin user management and Sales Manager team directory' },
    { name: 'Leads', description: 'Lead lifecycle, assignment, status transitions, and transactional conversion' },
    { name: 'Customers', description: 'Customer management and deal/lead linkage' },
    { name: 'Deals', description: 'Sales deals, stage validation rules, and assignments' },
    { name: 'Activities', description: 'Sales calls, meetings, demos, follow-ups, reminders, and notes' },
    { name: 'Timeline', description: 'Audit history feed across entities' },
    { name: 'Analytics', description: 'Dashboard KPIs, sales pipeline breakdown, and team performance' },
    { name: 'Config', description: 'CRM system configuration (Admin editable)' },
  ],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'refreshToken',
      },
    },
    schemas: {
      SuccessResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Operation completed successfully' },
          data: { nullable: true },
          meta: {
            type: 'object',
            nullable: true,
            properties: {
              pagination: {
                type: 'object',
                properties: {
                  currentPage: { type: 'integer' },
                  pageSize: { type: 'integer' },
                  totalRecords: { type: 'integer' },
                  totalPages: { type: 'integer' },
                  hasNextPage: { type: 'boolean' },
                  hasPrevPage: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Validation failed' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string' },
                message: { type: 'string' },
                location: { type: 'string' },
              },
            },
          },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'phone', 'password'],
        properties: {
          name: { type: 'string', example: 'Alex Rivera' },
          email: { type: 'string', format: 'email', example: 'alex.rivera@acme.com' },
          phone: { type: 'string', example: '+14155550199' },
          password: { type: 'string', example: 'SecurePass123' },
          team: { type: 'string', example: 'Enterprise' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'admin@crm.local' },
          password: { type: 'string', example: 'Admin@123456' },
        },
      },
      CreateUserRequest: {
        type: 'object',
        required: ['name', 'email', 'phone', 'password', 'role'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string' },
          password: { type: 'string' },
          role: { type: 'string', enum: ROLE_LIST },
          manager: { type: 'string', nullable: true },
          team: { type: 'string', nullable: true },
          isActive: { type: 'boolean', default: true },
        },
      },
      CreateLeadRequest: {
        type: 'object',
        required: ['name', 'email', 'phone'],
        properties: {
          name: { type: 'string', example: 'Jordan Lee' },
          email: { type: 'string', format: 'email', example: 'jordan@northstar.io' },
          phone: { type: 'string', example: '+14155550144' },
          company: { type: 'string', example: 'Northstar Systems' },
          source: { type: 'string', enum: LEAD_SOURCES },
          status: { type: 'string', enum: LEAD_STATUSES.filter((s) => s !== 'Converted') },
          priority: { type: 'string', enum: LEAD_PRIORITIES },
          assignedTo: { type: 'string', nullable: true },
          description: { type: 'string' },
        },
      },
      ConvertLeadRequest: {
        type: 'object',
        required: ['dealValue', 'expectedClosingDate'],
        properties: {
          customerName: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string' },
          company: { type: 'string' },
          address: {
            type: 'object',
            properties: {
              street: { type: 'string' },
              city: { type: 'string' },
              state: { type: 'string' },
              country: { type: 'string' },
              postalCode: { type: 'string' },
            },
          },
          dealName: { type: 'string', example: 'Northstar Annual Subscription' },
          dealValue: { type: 'number', example: 45000 },
          probability: { type: 'number', minimum: 0, maximum: 100 },
          expectedClosingDate: { type: 'string', format: 'date-time', example: '2026-12-31T00:00:00.000Z' },
          stage: { type: 'string', enum: ['Qualification', 'Discovery', 'Proposal', 'Negotiation'] },
          assignedTo: { type: 'string' },
          description: { type: 'string' },
        },
      },
      CreateCustomerRequest: {
        type: 'object',
        required: ['name', 'email', 'phone'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string' },
          company: { type: 'string' },
          address: {
            type: 'object',
            properties: {
              street: { type: 'string' },
              city: { type: 'string' },
              state: { type: 'string' },
              country: { type: 'string' },
              postalCode: { type: 'string' },
            },
          },
          assignedTo: { type: 'string' },
          status: { type: 'string', enum: CUSTOMER_STATUSES },
          notes: { type: 'string' },
        },
      },
      CreateDealRequest: {
        type: 'object',
        required: ['dealName', 'customer', 'dealValue', 'expectedClosingDate'],
        properties: {
          dealName: { type: 'string' },
          customer: { type: 'string' },
          lead: { type: 'string', nullable: true },
          assignedTo: { type: 'string' },
          dealValue: { type: 'number', example: 25000 },
          probability: { type: 'number', minimum: 0, maximum: 100 },
          expectedClosingDate: { type: 'string', format: 'date-time' },
          stage: { type: 'string', enum: DEAL_STAGES },
          lostReason: { type: 'string' },
          wonNotes: { type: 'string' },
          description: { type: 'string' },
        },
      },
      UpdateDealStageRequest: {
        type: 'object',
        required: ['stage'],
        properties: {
          stage: { type: 'string', enum: DEAL_STAGES },
          lostReason: { type: 'string', description: 'Required when stage is Lost' },
          wonNotes: { type: 'string' },
          probability: { type: 'number', minimum: 0, maximum: 100 },
        },
      },
      CreateActivityRequest: {
        type: 'object',
        required: ['type', 'title', 'relatedTo'],
        properties: {
          type: { type: 'string', enum: ACTIVITY_TYPES },
          title: { type: 'string', example: 'Discovery call with CTO' },
          description: { type: 'string' },
          assignedTo: { type: 'string' },
          dueDate: { type: 'string', format: 'date-time' },
          relatedTo: {
            type: 'object',
            required: ['entityType', 'entityId'],
            properties: {
              entityType: { type: 'string', enum: RELATED_ENTITY_TYPES },
              entityId: { type: 'string' },
            },
          },
        },
      },
    },
  },
  paths: {
    '/auth/register': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Register a new Sales Executive account',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } } } },
        responses: { 201: stdResponses[201], 400: stdResponses[400], 409: stdResponses[409] },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Login and obtain JWT access & refresh tokens',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } } },
        responses: { 200: stdResponses[200], 401: stdResponses[401], 403: stdResponses[403] },
      },
    },
    '/auth/refresh-token': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Rotate refresh token and issue new token pair',
        requestBody: {
          content: {
            'application/json': {
              schema: { type: 'object', properties: { refreshToken: { type: 'string' } } },
            },
          },
        },
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke current access token and refresh token',
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/auth/me': {
      get: { tags: ['Auth'], summary: 'Get authenticated user profile', responses: { 200: stdResponses[200], 401: stdResponses[401] } },
      patch: {
        tags: ['Auth'],
        summary: 'Update current user profile (name/phone)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', properties: { name: { type: 'string' }, phone: { type: 'string' } } },
            },
          },
        },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 401: stdResponses[401] },
      },
    },
    '/auth/change-password': {
      patch: {
        tags: ['Auth'],
        summary: 'Change current user password and invalidate prior tokens',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword'],
                properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string' } },
              },
            },
          },
        },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 401: stdResponses[401] },
      },
    },
    '/users/team': {
      get: {
        tags: ['Users'],
        summary: 'List active Sales Executives in manager team (Admin / Sales Manager)',
        responses: { 200: stdResponses[200], 401: stdResponses[401], 403: stdResponses[403] },
      },
    },
    '/users': {
      post: {
        tags: ['Users'],
        summary: 'Create CRM user (Admin only)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateUserRequest' } } } },
        responses: { 201: stdResponses[201], 400: stdResponses[400], 403: stdResponses[403], 409: stdResponses[409] },
      },
      get: {
        tags: ['Users'],
        summary: 'List users with search, role/status filtering, sorting, and pagination (Admin only)',
        parameters: [
          ...paginationParams,
          { name: 'role', in: 'query', schema: { type: 'string', enum: ROLE_LIST } },
          { name: 'isActive', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'manager', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401], 403: stdResponses[403] },
      },
    },
    '/users/{id}': {
      get: { tags: ['Users'], summary: 'Get user by ID (Admin)', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
      patch: { tags: ['Users'], summary: 'Update user (Admin)', parameters: [idParam], responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] } },
      delete: { tags: ['Users'], summary: 'Delete user if no linked records exist (Admin)', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404], 409: stdResponses[409] } },
    },
    '/users/{id}/status': {
      patch: {
        tags: ['Users'],
        summary: 'Activate or deactivate user (Admin)',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['isActive'], properties: { isActive: { type: 'boolean' } } } } } },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] },
      },
    },
    '/leads': {
      post: {
        tags: ['Leads'],
        summary: 'Create a new lead',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateLeadRequest' } } } },
        responses: { 201: stdResponses[201], 400: stdResponses[400], 403: stdResponses[403] },
      },
      get: {
        tags: ['Leads'],
        summary: 'List leads scoped by role with multi-filter, search, sort, and pagination',
        parameters: [
          ...paginationParams,
          { name: 'status', in: 'query', schema: { type: 'string' }, description: 'Single or comma-separated statuses' },
          { name: 'priority', in: 'query', schema: { type: 'string' } },
          { name: 'source', in: 'query', schema: { type: 'string' } },
          { name: 'assignedTo', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/leads/{id}': {
      get: { tags: ['Leads'], summary: 'Get lead by ID', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
      patch: { tags: ['Leads'], summary: 'Update lead fields', parameters: [idParam], responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] } },
      delete: { tags: ['Leads'], summary: 'Delete unconverted lead (Admin / Manager)', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404], 409: stdResponses[409] } },
    },
    '/leads/{id}/status': {
      patch: {
        tags: ['Leads'],
        summary: 'Update lead qualification status with transition checks',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: LEAD_STATUSES.filter((s) => s !== 'Converted') } } } } } },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] },
      },
    },
    '/leads/{id}/assign': {
      patch: {
        tags: ['Leads'],
        summary: 'Assign or reassign lead to an active Sales Executive (Admin / Manager)',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['assignedTo'], properties: { assignedTo: { type: 'string' } } } } } },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] },
      },
    },
    '/leads/{id}/convert': {
      post: {
        tags: ['Leads'],
        summary: 'Atomically convert a Qualified lead into Customer + Deal using MongoDB transaction',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ConvertLeadRequest' } } } },
        responses: { 201: stdResponses[201], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404], 409: stdResponses[409] },
      },
    },
    '/leads/{id}/timeline': {
      get: { tags: ['Leads'], summary: 'Get audit timeline for a lead', parameters: [idParam, ...paginationParams], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
    },
    '/customers': {
      post: { tags: ['Customers'], summary: 'Create customer', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateCustomerRequest' } } } }, responses: { 201: stdResponses[201], 400: stdResponses[400], 409: stdResponses[409] } },
      get: {
        tags: ['Customers'],
        summary: 'List customers scoped by role',
        parameters: [
          ...paginationParams,
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'assignedTo', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/customers/{id}': {
      get: { tags: ['Customers'], summary: 'Get customer with originalLead and associated deals', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
      patch: { tags: ['Customers'], summary: 'Update customer', parameters: [idParam], responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] } },
      delete: { tags: ['Customers'], summary: 'Delete customer if no linked deals exist (Admin / Manager)', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404], 409: stdResponses[409] } },
    },
    '/customers/{id}/timeline': {
      get: { tags: ['Customers'], summary: 'Get customer audit timeline', parameters: [idParam, ...paginationParams], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
    },
    '/deals': {
      post: { tags: ['Deals'], summary: 'Create deal', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateDealRequest' } } } }, responses: { 201: stdResponses[201], 400: stdResponses[400], 403: stdResponses[403] } },
      get: {
        tags: ['Deals'],
        summary: 'List deals with stage, status, amount range, closing date range, and pagination',
        parameters: [
          ...paginationParams,
          { name: 'stage', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['open', 'won', 'lost'] } },
          { name: 'assignedTo', in: 'query', schema: { type: 'string' } },
          { name: 'customer', in: 'query', schema: { type: 'string' } },
          { name: 'minAmount', in: 'query', schema: { type: 'number' } },
          { name: 'maxAmount', in: 'query', schema: { type: 'number' } },
          { name: 'closingStartDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'closingEndDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/deals/{id}': {
      get: { tags: ['Deals'], summary: 'Get deal by ID', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
      patch: { tags: ['Deals'], summary: 'Update active deal details', parameters: [idParam], responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] } },
      delete: { tags: ['Deals'], summary: 'Delete non-Won deal (Admin / Manager)', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404], 409: stdResponses[409] } },
    },
    '/deals/{id}/stage': {
      patch: {
        tags: ['Deals'],
        summary: 'Transition deal stage with backend validation rules',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateDealStageRequest' } } } },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] },
      },
    },
    '/deals/{id}/assign': {
      patch: {
        tags: ['Deals'],
        summary: 'Assign or reassign deal (Admin / Manager)',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['assignedTo'], properties: { assignedTo: { type: 'string' } } } } } },
        responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] },
      },
    },
    '/deals/{id}/timeline': {
      get: { tags: ['Deals'], summary: 'Get deal audit timeline', parameters: [idParam, ...paginationParams], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
    },
    '/activities': {
      post: { tags: ['Activities'], summary: 'Create activity or note', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateActivityRequest' } } } }, responses: { 201: stdResponses[201], 400: stdResponses[400], 403: stdResponses[403] } },
      get: {
        tags: ['Activities'],
        summary: 'List activities with dynamic Overdue evaluation',
        parameters: [
          ...paginationParams,
          { name: 'type', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ACTIVITY_STATUSES } },
          { name: 'assignedTo', in: 'query', schema: { type: 'string' } },
          { name: 'entityType', in: 'query', schema: { type: 'string', enum: RELATED_ENTITY_TYPES } },
          { name: 'entityId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/activities/{id}': {
      get: { tags: ['Activities'], summary: 'Get activity by ID', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
      patch: { tags: ['Activities'], summary: 'Update pending activity', parameters: [idParam], responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] } },
      delete: { tags: ['Activities'], summary: 'Delete activity', parameters: [idParam], responses: { 200: stdResponses[200], 403: stdResponses[403], 404: stdResponses[404] } },
    },
    '/activities/{id}/complete': {
      patch: { tags: ['Activities'], summary: 'Mark activity as completed', parameters: [idParam], responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403], 404: stdResponses[404] } },
    },
    '/timeline': {
      get: {
        tags: ['Timeline'],
        summary: 'Query audit timeline feed scoped by user role',
        parameters: [
          ...paginationParams,
          { name: 'entityType', in: 'query', schema: { type: 'string', enum: TIMELINE_ENTITY_TYPES } },
          { name: 'entityId', in: 'query', schema: { type: 'string' } },
          { name: 'action', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/analytics/dashboard': {
      get: {
        tags: ['Analytics'],
        summary: 'Retrieve role-scoped CRM KPIs and dashboard statistics',
        parameters: [
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'userId', in: 'query', schema: { type: 'string' } },
          { name: 'managerId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401], 403: stdResponses[403] },
      },
    },
    '/analytics/pipeline': {
      get: {
        tags: ['Analytics'],
        summary: 'Retrieve deal count, total value, and expected revenue per stage',
        parameters: [
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401] },
      },
    },
    '/analytics/team-performance': {
      get: {
        tags: ['Analytics'],
        summary: 'Retrieve team executive performance metrics (Admin / Sales Manager)',
        parameters: [
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'managerId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: stdResponses[200], 401: stdResponses[401], 403: stdResponses[403] },
      },
    },
    '/config': {
      get: { tags: ['Config'], summary: 'Get active CRM configuration', responses: { 200: stdResponses[200], 401: stdResponses[401] } },
      patch: { tags: ['Config'], summary: 'Update CRM configuration (Admin only)', responses: { 200: stdResponses[200], 400: stdResponses[400], 403: stdResponses[403] } },
    },
  },
};

module.exports = openApiSpec;

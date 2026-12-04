const ROLES = Object.freeze({
  ADMIN: 'admin',
  SALES_MANAGER: 'sales_manager',
  SALES_EXECUTIVE: 'sales_executive',
});

const ROLE_LIST = Object.freeze(Object.values(ROLES));

const LEAD_SOURCES = Object.freeze([
  'Website',
  'Referral',
  'Social Media',
  'Email',
  'Phone',
  'Other',
]);

const LEAD_STATUSES = Object.freeze([
  'New',
  'Contacted',
  'Qualified',
  'Unqualified',
  'Converted',
  'Lost',
]);

const LEAD_PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);

// Converted is terminal and only reachable via the dedicated conversion endpoint.
const LEAD_STATUS_TRANSITIONS = Object.freeze({
  New: ['Contacted', 'Qualified', 'Unqualified', 'Lost'],
  Contacted: ['Qualified', 'Unqualified', 'Lost'],
  Qualified: ['Contacted', 'Unqualified', 'Lost'],
  Unqualified: ['New', 'Contacted', 'Qualified', 'Lost'],
  Lost: ['New', 'Contacted', 'Qualified'],
  Converted: [],
});

const CUSTOMER_STATUSES = Object.freeze(['Active', 'Inactive', 'Churned']);

const DEAL_STAGES = Object.freeze([
  'Qualification',
  'Discovery',
  'Proposal',
  'Negotiation',
  'Won',
  'Lost',
]);

const ACTIVE_DEAL_STAGES = Object.freeze([
  'Qualification',
  'Discovery',
  'Proposal',
  'Negotiation',
]);

const CLOSED_DEAL_STAGES = Object.freeze(['Won', 'Lost']);

const DEFAULT_STAGE_PROBABILITIES = Object.freeze({
  Qualification: 20,
  Discovery: 40,
  Proposal: 60,
  Negotiation: 80,
  Won: 100,
  Lost: 0,
});

const ACTIVITY_TYPES = Object.freeze([
  'Call',
  'Email',
  'Meeting',
  'Demo',
  'Follow-up',
  'Reminder',
  'Note',
]);

const ACTIVITY_STATUSES = Object.freeze(['Pending', 'Completed', 'Overdue']);

const RELATED_ENTITY_TYPES = Object.freeze(['Lead', 'Customer', 'Deal', 'User']);

const TIMELINE_ENTITY_TYPES = Object.freeze([
  'Lead',
  'Customer',
  'Deal',
  'Activity',
  'User',
  'CrmConfig',
]);

const TIMELINE_ACTIONS = Object.freeze([
  'LEAD_CREATED',
  'LEAD_UPDATED',
  'LEAD_ASSIGNED',
  'LEAD_REASSIGNED',
  'LEAD_STATUS_CHANGED',
  'LEAD_PRIORITY_CHANGED',
  'LEAD_CONVERTED',
  'CUSTOMER_CREATED',
  'CUSTOMER_UPDATED',
  'DEAL_CREATED',
  'DEAL_UPDATED',
  'DEAL_STAGE_CHANGED',
  'DEAL_ASSIGNED',
  'DEAL_REASSIGNED',
  'DEAL_WON',
  'DEAL_LOST',
  'NOTE_ADDED',
  'FOLLOWUP_CREATED',
  'FOLLOWUP_COMPLETED',
  'ACTIVITY_CREATED',
  'ACTIVITY_UPDATED',
  'ACTIVITY_COMPLETED',
  'CONFIG_UPDATED',
]);

module.exports = {
  ROLES,
  ROLE_LIST,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_PRIORITIES,
  LEAD_STATUS_TRANSITIONS,
  CUSTOMER_STATUSES,
  DEAL_STAGES,
  ACTIVE_DEAL_STAGES,
  CLOSED_DEAL_STAGES,
  DEFAULT_STAGE_PROBABILITIES,
  ACTIVITY_TYPES,
  ACTIVITY_STATUSES,
  RELATED_ENTITY_TYPES,
  TIMELINE_ENTITY_TYPES,
  TIMELINE_ACTIONS,
};

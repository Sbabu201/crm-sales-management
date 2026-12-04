# MongoDB Database Design & Indexing Strategy

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ User : "manages (manager)"
    User ||--o{ Lead : "assignedTo / createdBy"
    User ||--o{ Customer : "assignedTo / createdBy"
    User ||--o{ Deal : "assignedTo / createdBy"
    User ||--o{ Activity : "assignedTo / createdBy"
    User ||--o{ Timeline : "performedBy"
    User ||--o{ RefreshToken : "owns"

    Lead ||--o| Customer : "convertedCustomer / originalLead"
    Lead ||--o| Deal : "convertedDeal / lead"
    Customer ||--o{ Deal : "customer"

    Lead ||--o{ Activity : "relatedTo (Lead)"
    Customer ||--o{ Activity : "relatedTo (Customer)"
    Deal ||--o{ Activity : "relatedTo (Deal)"

    Lead ||--o{ Timeline : "relatedLead"
    Customer ||--o{ Timeline : "relatedCustomer"
    Deal ||--o{ Timeline : "relatedDeal"
```

## 2. Collections & Schema Decisions

### Reference vs. Embedded Document Strategy
- **Normalized References** (`User`, `Lead`, `Customer`, `Deal`, `Activity`, `Timeline`):
  - Leads, Customers, Deals, Activities, and Timeline records grow independently and require cross-entity querying, role-based filtering, pagination, and MongoDB aggregation pipelines. Storing them in separate collections with indexed `ObjectId` references avoids MongoDB's 16MB document limit and prevents write contention.
- **Embedded Subdocuments**:
  - `Customer.address`: Embedded object (`street`, `city`, `state`, `country`, `postalCode`) because address belongs strictly to a single customer and is always fetched/updated atomically with the customer.
  - `Activity.relatedTo`: Embedded `{ entityType, entityId }` polymorphic `refPath` object enabling one unified activity collection across `Lead`, `Customer`, `Deal`, and `User`.
  - `CrmConfig.stageProbabilities`: Embedded stage-to-probability lookup object fetched cleanly in a single read.

### Collections Overview

1. **`users`**
   - Fields: `name`, `email` (unique), `phone`, `password` (`select: false`), `role` (`admin` | `sales_manager` | `sales_executive`), `manager` (ref `User`), `team`, `isActive`, `tokenVersion` (`select: false`), `lastLoginAt`, `createdAt`, `updatedAt`.
2. **`leads`**
   - Fields: `name`, `email`, `phone`, `company`, `source`, `status`, `priority`, `assignedTo` (ref `User`), `assignedBy` (ref `User`), `assignedAt`, `description`, `convertedAt`, `convertedCustomer` (ref `Customer`), `convertedDeal` (ref `Deal`), `createdBy`, `updatedBy`, `createdAt`, `updatedAt`.
3. **`customers`**
   - Fields: `name`, `email` (unique), `phone`, `company`, `address` (embedded), `originalLead` (ref `Lead`), `assignedTo` (ref `User`), `status`, `notes`, `createdBy`, `updatedBy`, `createdAt`, `updatedAt`.
4. **`deals`**
   - Fields: `dealName`, `lead` (ref `Lead`), `customer` (ref `Customer`), `assignedTo` (ref `User`), `dealValue`, `probability`, `expectedRevenue` (server-computed), `expectedClosingDate`, `actualClosingDate`, `stage`, `lostReason`, `wonNotes`, `description`, `createdBy`, `updatedBy`, `createdAt`, `updatedAt`.
5. **`activities`**
   - Fields: `type`, `title`, `description`, `assignedTo` (ref `User`), `dueDate`, `status` (`Pending` | `Completed` | `Overdue` computed dynamically on read when `dueDate < now` and not completed), `relatedTo` (`entityType`, `entityId`), `createdBy`, `completedAt`, `completedBy`, `createdAt`, `updatedAt`.
6. **`timelines`**
   - Immutable audit log with `action`, `entityType`, `entityId`, optional cross-references (`relatedLead`, `relatedCustomer`, `relatedDeal`), `performedBy`, `previousValue`, `newValue`, `description`, `metadata`, `createdAt`.
7. **`refreshtokens`** & **`tokenblacklists`**
   - Store hashed refresh tokens for rotation/reuse detection and revoked access-token `jti`s. Both include MongoDB TTL indexes (`expireAfterSeconds: 0`) on `expiresAt` for automatic cleanup.
8. **`crmconfigs`**
   - Singleton system configuration document (`key: 'default'`) controlling lead sources, default lead priority, stage default probabilities, and deal closure policies.

## 3. Indexing Matrix

| Collection | Indexes | Query / Performance Purpose |
|---|---|---|
| `users` | `email` (unique), `role`, `isActive`, `manager`, `{ role: 1, isActive: 1 }`, `{ manager: 1, isActive: 1 }`, `createdAt` | Fast login lookup, team member discovery, Admin user filters |
| `leads` | `email`, `status`, `source`, `priority`, `assignedTo`, `createdAt`, `{ assignedTo: 1, status: 1 }`, `{ status: 1, createdAt: -1 }`, `{ assignedTo: 1, createdAt: -1 }` | Role-scoped lead lists, multi-filter + date-range queries, dashboard `$facet` |
| `customers` | `email` (unique), `assignedTo`, `originalLead`, `status`, `createdAt`, `{ assignedTo: 1, status: 1 }` | Duplicate email enforcement, lead-to-customer traceability, executive scoping |
| `deals` | `stage`, `assignedTo`, `customer`, `lead`, `expectedClosingDate`, `createdAt`, `{ stage: 1, assignedTo: 1 }`, `{ assignedTo: 1, createdAt: -1 }`, `{ stage: 1, dealValue: 1 }` | Pipeline aggregation, amount/date range queries, customer deal lookup |
| `activities` | `assignedTo`, `status`, `dueDate`, `type`, `createdAt`, `{ assignedTo: 1, status: 1, dueDate: 1 }`, `{ 'relatedTo.entityType': 1, 'relatedTo.entityId': 1 }` | Overdue/pending monitoring, entity activity feeds |
| `timelines` | `{ entityType: 1, entityId: 1, createdAt: -1 }`, `{ relatedLead: 1, createdAt: -1 }`, `{ relatedCustomer: 1, createdAt: -1 }`, `{ relatedDeal: 1, createdAt: -1 }`, `{ performedBy: 1, createdAt: -1 }`, `{ action: 1, createdAt: -1 }` | Reverse-chronological entity audit feeds without in-memory sorting |
| `refreshtokens` | `tokenHash` (unique), `user`, `expiresAt` (TTL `0`) | O(1) refresh token lookup and automatic expiry purge |
| `tokenblacklists` | `jti` (unique), `expiresAt` (TTL `0`) | O(1) logout revocation check and automatic purge |

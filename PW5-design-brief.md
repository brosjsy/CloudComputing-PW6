# Practical Work 5 - Booking SaaS design brief

## Idea

Booking SaaS is a shared service for small organisations such as hair studios and repair shops. It gives each business its own booking list and a way to track work through completion. It replaces scattered paper or messaging records with a common workflow. A customer could pay for a Pro plan to create more bookings per day.

## Workflow and records

A business authenticates with its test bearer token, creates a booking with a service, customer and slot, and reads its own booking list. It can open a booking, advance it through the work stages, and record a customer rating and comment once the work is ready for pickup. The application stores the tenant ID, booking ID, service, customer, slot, creation date, status, timestamped history and review in memory. Data resets on restart; synthetic data is used throughout.

## Shared architecture and isolation

```mermaid
flowchart TD
    A["Tenant A: hair studio"] -->|"A token"| App["Shared booking application"]
    B["Tenant B: repair shop"] -->|"B token"| App
    App --> Store["Shared in-memory storage: records tagged by tenant"]
```

The server verifies each token against its configured test tokens and derives the tenant and plan from the match. It never accepts a client-selected tenant ID for authorization. Every booking is associated with its creating tenant; lists are scoped by that tenant, and reads, status changes and reviews check ownership. Requests for another tenant's booking return 404 without disclosing the record.

## Plans and allowance

| Plan | Customer | Booking creations per UTC day |
| --- | --- | ---: |
| Free | Tenant A | 3 |
| Pro | Tenant B | 10 |

Each successful booking creation consumes one allowance for the current UTC day, regardless of the appointment slot. Before creation, the server counts the tenant's bookings created that day. At the limit it returns HTTP 429 with the plan, limit and current usage, and does not add a booking. The allowance resets when the in-memory application restarts as well as at a new UTC day. Payment processing is outside this prototype.

## Acceptance checks

| Check | Starting conditions | Action | Expected result |
| --- | --- | --- | --- |
| Normal use | Fresh application, both tenants below quota | Each tenant creates, views and advances its own booking, then records a review when ready | Both workflows succeed and each list contains only that tenant's records. |
| Tenant isolation | B has created a booking | A requests and attempts to change B's booking; B reads it again | A receives 404, B can still read the unchanged booking. |
| Plan limit | Fresh application, A is Free and B is Pro | A creates three bookings and attempts a fourth; B creates four | A's fourth returns 429 and its count remains three; B's fourth succeeds. |

## Implementation changes

The implementation uses in-memory storage for a local demonstration and adds a status history and review step to the initial booking workflow. These features remain scoped to the authenticated tenant.

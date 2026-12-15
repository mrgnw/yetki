# ADR-001 · Offline entitlement baseline

**Date** 2026-12-14

## Context

The submission desktop needs to run the existing entitlement resolver with invented data and no network. The adapter initializes a d1dash registry entry tied to an external identity schema and creates a purchase table the resolver never reads.

## Decision

Reuse the existing D1-shaped adapter and Bun SQLite test bridge. Initialize only roles, local subscriptions, and grants. Remove the admin descriptor and unused purchase schema from the submission branch. Keep the original query and resolver behavior for the retained records.

Keeping the admin integration behind an option would retain the external identity contract. Replacing the adapter with a SQLite-specific implementation would duplicate queries or change the library entry point. The existing bridge already exercises the same query path locally.

## Consequences

The sample and test suite run with Bun alone. Consumers of the descriptor and identity options must use an earlier revision. Initialization leaves any legacy tables in existing databases intact.

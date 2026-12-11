# Batch drafts live only on the device

Batch receipt drafts are stored on the device, keyed by Supabase user ID. Submitted jobs persist and
resume after an app close; unsent captures are deleted on the next launch. We did not add a server
draft table.

This was a trade-off between durability and scope. A local draft survives network loss and app
kills, but not reinstall or a second device. Server drafts would fix that, but they would add a new
table, RLS, endpoints, and image upload before confirmation. The blueprint’s “store the local image
URI” pointed to the local model.

## Considered Options

- **Server `receipt_drafts` table.** Durable and multi-device; new schema and API work.
- **`transactions.status = draft`.** Durable, but every total and list query must filter drafts.
- **Local-only drafts.** No schema work; lost on reinstall and not shared across devices.

## Consequences

- The Home card shows drafts only on the device that captured them.
- Sign-out deletes the user’s queue and receipt files.
- Confirm uses `transactions.capture_id` and a unique index so a retry cannot duplicate a
  transaction.
- Web cannot use this model; the batch flow is mobile-only.
- Unsent camera photos are a session, not data; an app close discards them.

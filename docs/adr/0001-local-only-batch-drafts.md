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
- Sign-out deletes the user’s queue and receipt files. Every item is pinned to its owner, and
  in-flight work is cancelled on a user change.
- Confirm uses an atomic `confirm_receipt_transaction` RPC and `transactions.capture_id` so a retry
  cannot duplicate a transaction or leave it without line items.
- Receipt images are not uploaded to Supabase storage until confirm. A discarded draft cannot leave
  an orphaned remote object.
- Web cannot use this model; the batch flow is mobile-only.
- Unsent camera photos are a session, not data; an app close discards them.

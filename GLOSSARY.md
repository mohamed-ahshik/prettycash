# PrettyCash

PrettyCash is a personal finance app for recording expenses and income, scanning receipts with AI, reviewing monthly insights, and scheduling recurring transactions.

## Language

### Ledger

**Transaction**:
A recorded movement of money in the user's ledger, with a **Transaction Type**, a positive **Amount**, and a **Transaction Date**. It may belong to a **Category**, carry **Transaction Items**, and have a **Receipt**.
_Avoid_: entry, record, expense (as a synonym for every transaction)

**Transaction Type**:
Whether a **Transaction** is an expense or income. Direction is explicit; the **Amount** stays positive.
_Avoid_: type (unqualified)

**Amount**:
The positive money magnitude of a **Transaction** or **Transaction Item**. Direction comes from the **Transaction Type**, never from the sign.
_Avoid_: total, value, price (for a transaction amount)

**Transaction Date**:
The calendar date a **Transaction** belongs to, used for month filtering and day grouping.
_Avoid_: date (unqualified), receipt date

**Transaction Name**:
The free-text label shown for a **Transaction**; it may be a merchant, payee, or short description.
_Avoid_: merchant (except in receipt extraction), title, description

**Transaction Item**:
An optional line within a **Transaction**, with a name, quantity, and price. It has no **Category** of its own.
_Avoid_: item (ambiguous with **Recurring Item**), line, line item

**Category**:
A per-user, flat classification for **Transactions** and **Recurring Items**, with a **Category Type**, icon, colour, and description. Categories have no parent or subcategories.
_Avoid_: bucket, tag, label

**Category Type**:
Whether a **Category** is for expenses or income.
_Avoid_: type (unqualified)

**Category Description**:
The user-facing description of a **Category**; it is also the hint sent to **Receipt Analysis**.
_Avoid_: notes, category notes

**Uncategorized**:
The per-user system expense **Category** used as the fallback when an expense **Transaction** has no **Category** or an unknown one. It is a real, editable category with a special marker. For income, “Uncategorized” is only the display fallback, because no real income sentinel exists.
_Avoid_: Other, uncategorised bucket

**Other**:
A synthetic **Insights** display bucket that merges the smallest categories when one **Transaction Type** has more than five categories. It is not a **Category** and cannot be assigned to a **Transaction**.
_Avoid_: category, uncategorized

**Month**:
A calendar month selected for viewing or reporting. It is a view, not a persisted entity.
_Avoid_: period, month/year

**Month Balance**:
Income minus expenses for the selected **Month**.
_Avoid_: Total balance, net (unqualified)

**Transaction Group**:
A computed day section of **Transactions** with a net total. It is not persisted.
_Avoid_: day group, section

**Insights**:
The read-only monthly analysis of **Transactions** and **Categories**.
_Avoid_: analytics (reserved for PostHog events), reports

**Currency**:
The user's display currency label, such as “USD ($)”. Changing it relabels amounts; it does not convert them.
_Avoid_: currency code, money format

### Receipts and AI

**Receipt**:
The image and extracted data attached to a **Transaction**. Today it is not a separate entity; it is represented by the transaction's receipt path and receipt data.
_Avoid_: capture, scan (for the stored attachment)

**Receipt Image**:
The stored image object in the private receipts bucket, named under the owning **User**.
_Avoid_: photo, attachment (unqualified)

**Receipt Path**:
The storage path of a **Receipt Image** on a **Transaction**.
_Avoid_: image URL, file path

**Receipt Data**:
The raw extraction result stored on a **Transaction**. It is not shown to the user.
_Avoid_: receipt metadata, extraction (unqualified)

**Capture**:
One image selected or taken for **Receipt Analysis**. Its capture ID is the storage filename and the retry key.
_Avoid_: receipt (before analysis), photo

**Receipt Analysis**:
The AI flow that turns a **Capture** into a **Receipt Draft**.
_Avoid_: scan (as the domain term), OCR, vision

**Receipt Draft**:
The normalized, editable output of **Receipt Analysis** before it becomes a **Transaction**.
_Avoid_: extracted receipt, analysis result

**Receipt Date**:
The date printed on a receipt, offered as a hint. It is not the **Transaction Date**.
_Avoid_: extracted date

**Analysis Job**:
The backend job that performs **Receipt Analysis**, with pending, processing, completed, failed, or rejected status.
_Avoid_: receipt job, task

**Analysis Attempt**:
One submission of a **Capture** for **Receipt Analysis**, identified by a request ID so retries stay idempotent.
_Avoid_: retry, request (unqualified)

**Analysis Phase**:
Where a **Receipt Analysis** failure occurred: enqueue or poll.
_Avoid_: stage (reserved for the user-visible steps)

**Analysis Stage**:
The user-visible progress steps of **Receipt Analysis**: sending, reading, finishing.
_Avoid_: phase

**Auto-categorize**:
A profile setting that lets **Receipt Analysis** suggest an expense **Category**. It never applies to income receipts.
_Avoid_: auto-categorization, AI category

**Vision Backend**:
The external service that performs **Receipt Analysis** and also serves the backend entitlement check. It is not receipt-only.
_Avoid_: AI backend, vision API (except when naming environment variables)

**Rejected Receipt**:
A **Capture** that the backend determined is not a receipt. The user can rescan or enter manually; analysis retry does not apply.
_Avoid_: invalid receipt, failed scan

**Manual Entry**:
Creating a **Transaction** without **Receipt Analysis**.
_Avoid_: manual transaction, blank form

### Recurring

**Recurring Item**:
A per-user template for a repeated transaction: name, **Transaction Type**, amount, **Category**, day of month, and active flag.
_Avoid_: schedule (for the template), recurring transaction, recurring rule

**Recurring Schedule**:
The day-of-month rule of a **Recurring Item**, such as “day 31”.
_Avoid_: schedule (for the item)

**Day of Month**:
The configured 1–31 day of a **Recurring Schedule**.
_Avoid_: schedule day, due day

**Recurring Occurrence**:
One dated instance of a **Recurring Item**, unique per item and date, with status pending, posted, or skipped.
_Avoid_: instance, occurrence (unqualified)

**Occurrence Date**:
The date a **Recurring Occurrence** belongs to.
_Avoid_: due date (when the computed date is meant)

**Due Date**:
The computed date of a **Recurring Occurrence** in the **User Timezone**. It is normally the **Day of Month**, clamped to the month's last valid day.
_Avoid_: occurrence date

**Ambiguous Due Date**:
A **Due Date** whose configured day does not exist in that month. The fallback is the last valid day, and the user must confirm or skip.
_Avoid_: month-end, last day

**Pending Occurrence**:
A **Recurring Occurrence** awaiting the user's post-or-skip decision, created for an **Ambiguous Due Date**.
_Avoid_: month-end confirmation, unconfirmed occurrence

**Post**:
To create a **Transaction** from a **Recurring Occurrence** and mark it posted.
_Avoid_: add, generate

**Skip**:
To dismiss a **Pending Occurrence** without creating a **Transaction**.
_Avoid_: dismiss, ignore

**Active**:
Whether a **Recurring Item** is processed. An inactive item is paused.
_Avoid_: enabled, disabled (for recurring items)

**Recurring Reminder**:
The push notification and in-app prompt that asks the user to **Post** or **Skip** a **Pending Occurrence**.
_Avoid_: Payment Reminder, payment notification

**Notification Window**:
The local-time threshold of 09:00 on the last local day of the month, after which a **Recurring Reminder** is sent. It is an open-ended threshold, not a bounded window.
_Avoid_: reminder time, send window

**Push Token**:
An Expo device token registered to a **User** for **Recurring Reminders**.
_Avoid_: device token, FCM token, APNs token

**Notifications Enabled**:
The **Profile** preference that controls whether **Recurring Reminders** are delivered. It does not suppress the in-app **Pending Occurrence** confirmation.
_Avoid_: push enabled, notification preference

**User Timezone**:
The single IANA timezone a **User** schedules in. It is set from the device when first needed, can be changed by the user, and does not follow travel. It is used to compute **Due Dates** for every **Recurring Item**. UTC is the fallback when no valid zone is known.
_Avoid_: local timezone, device timezone, travel timezone

**Occurrence Ledger**:
The durable record of **Recurring Occurrences** that prevents the same item and date from being posted twice.
_Avoid_: occurrence table, history

### Account and access

**User**:
The authenticated identity in Supabase and the owner of every **Transaction**, **Category**, **Recurring Item**, and **Push Token**.
_Avoid_: account, customer (for the app user)

**Profile**:
The one-to-one settings and display record for a **User**: name, email copy, **Currency**, theme, notifications, **User Timezone**, and seeded flag.
_Avoid_: account, user

**Account**:
The user-facing umbrella for a **User** plus their **Profile** and data. It is not a separate entity.
_Avoid_: using “account” in domain docs where **User** is meant

**Session**:
A persisted authenticated session for a **User**.
_Avoid_: login, token

**Anonymous Session**:
A Supabase anonymous **User** created only when the login UI is disabled in development. It is not a user-facing guest mode.
_Avoid_: guest, anonymous user

**Sign-in Method**:
A way a **User** authenticates: email magic link, Google, or the reviewer password.
_Avoid_: provider (unless naming an integration), identity (ambiguous with analytics and RevenueCat)

**Magic Link**:
An emailed sign-in link. The app has no numeric one-time-code entry.
_Avoid_: OTP, email code

**Reviewer**:
The Google Play reviewer **User**, identified by the configured reviewer email, who sees a password field instead of a **Magic Link**.
_Avoid_: test account, admin

**Sign Out**:
Ending the **Session** and unregistering the device **Push Token**. It does not delete data or cancel a subscription.
_Avoid_: log out, logout

**Seeded**:
Whether the default **Categories** have been created for a **User**.
_Avoid_: seeded user, onboarding

**Member Since**:
The display string shown on the **Profile**. It is not the **User**'s or **Profile**'s creation date.
_Avoid_: join date, account created

### Billing

**Subscription**:
The recurring Google Play purchase of **PrettyCash Pro**.
_Avoid_: plan, membership, Pro subscription

**PrettyCash Pro**:
The paid tier that unlocks unlimited **Receipt Analysis**. Manual tracking remains free.
_Avoid_: premium, Pro subscription

**Entitlement**:
The access right `prettycash_pro` granted by a **Subscription** or **Trial**. The app derives **Pro** access from it.
_Avoid_: plan, subscription

**Backend Entitlement**:
The server-side `isPro` fallback used while RevenueCat's **CustomerInfo** is unavailable.
_Avoid_: backend subscription, cached Pro

**CustomerInfo**:
RevenueCat's record of a **User**'s entitlements, expiration, and subscription management URL.
_Avoid_: customer, subscriber

**RevenueCat Customer**:
The RevenueCat record keyed by the **User** ID. It is not the app's **User** or **Profile**.
_Avoid_: customer (for the app user)

**Trial**:
The Google Play seven-day free trial that grants **PrettyCash Pro**. It is not an app-managed trial.
_Avoid_: free trial (unqualified), trial period

**Paywall**:
The RevenueCat-hosted purchase screen for **PrettyCash Pro**.
_Avoid_: upgrade screen, plans screen

**Offering**:
A RevenueCat configuration of purchase packages. The app uses the current or default offering.
_Avoid_: plan, package (unless quoting RevenueCat)

**Restore Purchases**:
Re-syncing an existing Google Play **Subscription** to the current **User**.
_Avoid_: restore, recover purchase

**Manage Subscription**:
Opening Google Play's subscription management for the **User**.
_Avoid_: cancel subscription (the app does not cancel it)

**Billing Grace Period**:
Google Play's payment-recovery period during which **PrettyCash Pro** remains active. It is not the **Deletion Grace Period**.
_Avoid_: grace period (unqualified)

**Plan**:
The monthly or annual purchase option for **PrettyCash Pro**.
_Avoid_: package, product (unless quoting RevenueCat or Play)

**Test Store**:
A RevenueCat key that completes purchases without billing. It is not a **Trial**.
_Avoid_: sandbox, test subscription

**Simulation**:
The developer-only override of **PrettyCash Pro** and **Trial** state. It is not a real purchase.
_Avoid_: fake subscription, dev subscription

**Scan Access**:
Whether the **User** may start **Receipt Analysis**. It equals **Pro** today; the authoritative quota is enforced by the backend.
_Avoid_: quota, scan limit

**Subscription Activation Lag**:
The window after Google Play confirms a purchase but before the backend marks the **User** as **PrettyCash Pro**.
_Avoid_: activating subscription, webhook lag

### Account deletion (planned)

These terms describe the account-deletion design and are not implemented yet.

**Deletion Request**:
A **User**'s request to delete their **Account**, starting a **Deletion Grace Period**.
_Avoid_: delete account request, cancellation

**Deletion Grace Period**:
The 30 days after a **Deletion Request** during which the app is locked and the **User** may **Cancel Deletion**.
_Avoid_: grace period (unqualified), cooling-off period

**Pending Deletion**:
The state of a **User** with an active **Deletion Request**.
_Avoid_: pending account, scheduled account

**Cancel Deletion**:
Withdrawing a **Deletion Request** before the **Deletion Grace Period** ends.
_Avoid_: undo delete, restore account

**Delete Now**:
Purging immediately instead of waiting for the **Deletion Grace Period** to end.
_Avoid_: skip grace period

**Purge**:
Permanently deleting the **Receipt Images**, then the **User**, which cascades all owned data.
_Avoid_: hard delete, permanent deletion

**Linked Sign-in Method**:
A **Sign-in Method** attached to a **User**. A **Purge** removes every linked method.
_Avoid_: linked identity, OAuth account

### Analytics

**Analytics Event**:
A PostHog product event. It is not an **Insight**.
_Avoid_: insight, metric

**AI Generation Trace**:
The PostHog event emitted for one **Receipt Analysis**.
_Avoid_: AI log, model trace

**Distinct ID**:
The PostHog identifier, set to the **User** ID. It is a different identity system from **Sign-in Method** and **RevenueCat Customer**.
_Avoid_: user ID, identity

## Retired and avoided names

- `pro` entitlement → **Entitlement** `prettycash_pro`
- `yearly` plan → annual **Plan**
- `prettycash_pro_monthly` / `prettycash_pro_annual` → current RevenueCat product configuration, not domain names
- “Payment Reminder” → **Recurring Reminder**
- “Total balance” → **Month Balance**
- “schedule” as an entity → **Recurring Item**; reserve **Recurring Schedule** for the day rule
- “account” as an entity → **User** (use **Account** only in user-facing copy)
- “customer” as the app user → **User**; reserve **RevenueCat Customer** for billing
- “capture” as an analytics verb → **Analytics Event**; reserve **Capture** for a receipt image
- “Other” as a category → it is an Insights display bucket, not a **Category**

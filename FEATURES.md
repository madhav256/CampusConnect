# CampusConnect Features

**Status:** Current implementation inventory (Milestone 24 Delivered)

This document distinguishes shipped behavior from deferred ideas. A feature is marked implemented only when it exists in the current application source and active Firebase model.

## Implemented

### Authentication and access

- Email/password registration.
- Email/password login.
- Browser-local Firebase Auth persistence.
- Logout.
- Dedicated password recovery form on the login page, with privacy-preserving confirmation, accessible feedback, and Firebase-hosted reset links. Production email-enumeration protection and delivery configuration require separate deployment verification.
- Auth initialization through `onAuthStateChanged`.
- Protected routes through `ProtectedRoute`.
- Public not-found and authenticated not-found navigation.

Email verification enforcement, OAuth providers, and account deletion are not implemented.

### Profiles

- Current-user profile page at `/profile`.
- Editable display name, bio, department, academic year, skills, and social links.
- Public profile page at `/users/:uid`.
- Strict public/private separation: public fields are served from `publicProfiles/{uid}`, while sensitive account fields and email are stored in owner-only `users/{uid}`.
- Initials-based avatar fallback with optional `photoURL` rendering.
- Public profile preview when viewing the current user's own profile.
- Department and academic-year metadata.
- Profile links for GitHub, LinkedIn, portfolio, and website.

There is no active image-upload flow, cover-image upload, or profile-photo management UI.

### Campus feed

- Dashboard at `/dashboard`.
- Text post creation.
- Feed ordered by newest `createdAt`.
- Real-time subscription to newer posts with cursor-based pagination (`startAfter`) for older posts.
- Author-only post deletion, with inline confirmation.
- Empty, loading, and error states.
- Multiline post rendering.

Posts cannot currently be edited, shared, searched, bookmarked, or attached to media.

### Likes

- Like/unlike action on posts.
- Current user's like state subscribed through the individual like document.
- Atomic like document and `likesCount` update through a Firestore transaction.
- Motion feedback animation for the like action.

### Comments

- Expandable comments under a post.
- Real-time comment subscription ordered by creation time.
- Text comment creation.
- Author-only comment deletion.
- Batched comment document and parent `commentsCount` updates.
- Inline comment composer with auto-resizing input.

### Student discovery

- Discover page at `/discover`.
- Search by display name, department, academic year, or skills.
- 300 ms search debounce.
- Queries the `directoryIndex` projection of discoverable students (up to 100 users ordered by `updatedAt`).
- Client-side filtering across fields over discoverable profiles.
- Student result cards with initials/avatar, academic metadata, skills, and profile link.
- Loading, error, short-query, and no-result states.

This is not full-text, fuzzy, or indexed external search.

### Connections

- Public-profile connection CTA.
- Deterministic canonical connection document IDs using lexicographically sorted participant UIDs.
- Send pending request.
- Cancel outgoing request.
- Accept incoming request.
- Decline incoming request.
- Remove an accepted connection.
- Real-time relationship state for a pair.
- Real-time list of the current user's accepted and pending relationships.
- Connection states: `none`, `outgoing_pending`, `incoming_pending`, and `connected`.
- Connections page at `/connections` with accepted, incoming, and outgoing sections.

The product uses the term “connection”; a separate friend-request/friendship model is not active.

### Notifications

- Recipient-scoped notification inbox at `/notifications`.
- Real-time subscription to the newest 30 notifications.
- All/unread filter tabs.
- Unread count in the Navbar and mobile navigation.
- Mark one notification as read.
- Mark all currently loaded notifications as read.
- Dismiss a notification.
- Inline accept/decline actions for incoming connection-request notifications.
- Profile link for the notification actor.
- Event deep-links and durable `referenceTitle` rendering for event notifications even if parent event is deleted.

The active notification types are:

- `connection_request`: connection request received from peer;
- `connection_accepted`: connection request accepted by peer;
- `event_rsvp`: attendee RSVP intent registered on an event created by the current user;
- `event_cancelled`: registered campus event cancelled by community leadership with cancelling leader attribution;
- `event_waitlist_offer`: candidate at head of FIFO waitlist offered a released seat with a live offer expiration window; CTA "View Event" deep-links to `/events/{referenceId}` where the seat claim occurs.

Like, comment, message, and generic social notifications are not implemented.

### Settings and privacy controls

- Settings page at `/settings`.
- Read-only display of the authenticated email address.
- Discoverability toggle for student search, maintained in atomic parity with `directoryIndex/{uid}`.
- Connection-request notification preference (`connectionRequests`).
- Accepted-connection notification preference (`connectionAccepted`).
- Event RSVP notification preference (`eventRsvps`).
- Event cancellation notification preference (`eventCancellations`).
- Event waitlist offer notification preference (`eventWaitlistOffers`).
- Sign out.
- Disabled account-deletion control explaining that backend cascade cleanup is deferred.

The discoverability toggle updates `users/{uid}` and atomically adds or removes the student's projection in `directoryIndex/{uid}`. Email is stored exclusively in `users/{uid}` under owner-only rules (`allow read: if isOwner(userId);`), guaranteeing true field-level data privacy. Direct authenticated public profile reads (`/users/:uid`) remain accessible for campus networking.

### Direct 1-to-1 Private Messaging

- Protected routes at `/messages` (conversation list) and `/messages/:conversationId` (mobile thread view).
- Split-pane desktop view with conversation sidebar and active thread pane.
- Canonical conversation ID matching canonical connection ID (`min_max` sorted UIDs).
- One conversation per accepted connection pair.
- Real-time conversation list limited to the latest 50 conversations, sorted by latest message activity (`updatedAt`).
- Real-time message thread loaded with initial 25 messages, with cursor-based pagination for older messages.
- Preserved scroll position when prepending older message batches.
- Strict 4-key `lastMessage` summary (`id`, `content`, `senderId`, `createdAt`).
- `updatedAt` updates exclusively on message sends; `markConversationAsRead()` modifies caller unread count without mutating `updatedAt`.
- Bidirectional transactional coupling in Firestore Rules preventing metadata or child message forgery.
- Read-only archive mode for disconnected conversations (existing history readable; new message sends blocked).
- Unread message counters per conversation and aggregated badge in desktop Navbar and mobile drawer.
- Direct Message CTAs on connected student Public Profiles and Connections page.

### Multi-Tenancy & Campus Scoping

- Explicit multi-tenant architecture scoped by `campusId`.
- Every primary application entity (posts, connections, notifications, conversations, communities, events, event RSVPs, event capacity coordinators, waitlist slots, waitlist members) enforces campus isolation.
- Cross-tenant queries and writes are strictly rejected at the Firestore security boundary.
- Active campus session resolved from student profile.

### Student Communities

- Communities directory at `/communities`.
- Community detail experience at `/communities/:communityId` featuring Overview, Feed, and Events tabs.
- Membership management with real-time membership state (Join, Leave).
- Community membership authority with explicit roles: `member`, `moderator`, `admin`.
- Community-scoped feed: text post creation, author-only deletion, community-scoped comments and likes.
- Community moderation: admin and moderator capabilities for managing community posts.

### Campus Events

- Events discovery surface at `/events` with Upcoming and Past tabs.
- Category filtering, date sorting, and text query filtering across accessible events.
- Event detail page at `/events/:eventId` showing date, time, location, description, category, and host community.
- Event lifecycle statuses: `published`, `cancelled`.
- Two-tier visibility model: `campus-public` (accessible to all students of the campus) and `community-only` (accessible exclusively to active members of the host community).
- Host community integration: events linked to host community with direct navigation between event detail and community profile.
- Role-based event management for community administrators and moderators (allowlisted detail updates, cancellation with registration closure, republishing, and administrator-only hard delete).

### Event Lifecycle Management (Milestone 22 Delivered)

- **Dedicated Management Toolbar (`EventManagementToolbar`):** Rendered on `/events/:eventId` exclusively for authorized community leaders (admins and moderators) within the matching campus tenant.
- **Adaptive Mutability (`EventEditModal`):**
  - Upcoming events: Allows updating all 9 domain allowlisted fields (`title`, `slug`, `description`, `category`, `location`, `startAt`, `endAt`, `imageURL`, `organizerName`). Strict absence and rejection of unsupported fields (`tags`).
  - Ongoing events: Core identity fields (`title`, `slug`, `category`, `organizerName`, `startAt`) are strictly locked. Allows updating location, description, banner image, and non-shortening end time extensions.
- **Dedicated Cancellation (`EventCancelModal`):** Permitted for upcoming and ongoing events (`now <= endAt`). Immediately closes new registration, displays prominent cancellation banners and badges, preserves attendee RSVP records for voluntary withdrawal, and allows republishing before start time.
- **Dedicated Republishing (`EventRepublishModal`):** Permitted exclusively for cancelled upcoming events (`now < startAt`). Restores event status to `published`, removes cancellation alerts, and reopens attendee registration.
- **Permanent Hard Deletion (`EventDeleteModal`):** Restricted exclusively to community administrators for upcoming events (`now < startAt`). Irreversible action warning and orphan RSVP retention disclosure. Deletes event document from Firestore; orphaned attendee RSVPs surface in the "RSVPs Requiring Attention" section on the Going tab.
- **Completed Event Invariant:** Past events (`now > endAt`) are strictly read-only; management toolbar and mutation actions are omitted from the DOM.
- **Reactive Temporal Boundaries:** Client-side boundary timers trigger automatic state transitions at `startAt` and `endAt` without polling.
- **Persistent Concurrency Locks:** State machine prevents conflicting in-flight operations with zero-flash optimistic transitions.

### Event RSVPs & Participation Discovery

- **RSVP Lifecycle on Event Detail (`/events/:eventId`):**
  - Interactive RSVP toggle button ("Attend Event" / "Cancel RSVP") for upcoming, published, accessible events.
  - Strict temporal eligibility: RSVP creation permitted only when event start time is in the future.
  - Preserved owner cancellation: attending students can cancel their RSVP at any time, including after the event has started, ended, or been cancelled.
  - Derived RSVP display states: `not_going`, `going`, `attended_window_passed`, `event_cancelled`, and `event_unavailable`.
  - Explanatory messaging and disabled states for past events, cancelled events, and non-accessible events.
- **Attendee Headcount & Roster Preview:**
  - Attendee preview card showing real-time attendee count.
  - Avatar preview chips for up to 8 attendees with initials fallback.
  - Overflow badge ("+N more") when attendee count exceeds the preview limit.
- **Participation Discovery on `/events` (Going Tab):**
  - Dedicated "Going" tab displaying all events the authenticated student has RSVP'd to.
  - Client-side resolution pipeline resolving RSVP document IDs against the active event set.
  - Support for active category and date filters within the Going tab.
  - Empty state with clear call-to-action to explore upcoming campus events.
- **Card-Level Going Badges:**
  - "Going" badge rendered on event cards for any event the student has RSVP'd to.
  - Rendered across both main Events tabs (Upcoming, Past, Going) and the host community's Events tab.
  - Read-only visual indication on community cards without exposing redundant RSVP controls.
- **Inaccessible RSVPs & Attention Section:**
  - Dedicated Attention section on the Going tab for orphaned or inaccessible RSVPs (e.g. deleted events or revoked permissions).
  - Explicit "Remove RSVP" action allowing students to clean up orphaned RSVPs.
- **Resilient Error Recovery & Retry Controls:**
  - Independent retry buttons for RSVP query failures and event resolution errors.
  - Context isolation across user authentication and campus changes, preventing stale cached resolutions.

### Event Notifications & Resumable Cancellation Delivery (Milestone 23 Delivered)

- **Event RSVP Notifications:**
  - Automatically notifies event organizers upon attendee RSVP intent creation.
  - Formatted with attendee name and avatar, referenced event title, and direct event deep-link.
  - Suppressed from visible notifications and unread badges when organizer disables `eventRsvps` preference.
- **Resumable Cancellation Notification Fan-Out:**
  - Client-managed fan-out delivering cancellation notices to all confirmed attendees across chunks of 8 (`CHUNK_SIZE = 8`).
  - Durable delivery state tracked in `eventNotificationDeliveries/{eventId}` with compare-and-set versioning (`checkpointVersion`).
  - Real-time progress banner on `/events/:eventId` displaying delivery status, processed attendee counts, and completion confirmations.
  - Interruption recovery allowing community leaders or original event creators to resume incomplete deliveries without duplicate notifications.
  - Multi-administrator resumption preserving the original cancelling leader's actor attribution on all delivered notifications.
  - Cancellation-cycle isolation: republishing supersedes pending cycles; subsequent cancellation creates a fresh, isolated cycle without reusing historical state.
  - Suppressed from visible notifications and unread badges when recipient disables `eventCancellations` preference.
  - Resilient UI rendering: deleted referenced events gracefully display durable `referenceTitle` snapshot.

### Capped Events & FIFO Waitlists (Milestone 24 Delivered)

- **Event Capacity Coordinator (`eventCapacities/{eventId}`):**
  - Atomic tracking of `confirmedCount`, `offeredCount`, `waitlistCount`, `headSequence`, and `nextSequence`.
  - Concurrency-safe direct admissions for events with remaining capacity (`confirmedCount + offeredCount < capacity` and `waitlistCount == 0`).
  - Strict overbooking prevention through transactional compare-and-set validation and optimistic concurrency retries.
- **FIFO Waitlist Queue Engine (`eventWaitlistSlots` & `eventWaitlistMembers`):**
  - Deterministic sequence allocation (`sequenceNumber`) providing strict first-in, first-out ordering.
  - Multi-slot queue log stored in root `eventWaitlistSlots/{eventId}_{sequenceNumber}`.
  - Private student index stored in root `eventWaitlistMembers/{eventId}_{userId}` with tenant-isolated access.
  - Waitlist joining permitted when capacity is reached up to optional `waitlistCapacity`.
- **Waitlist Withdrawal Pathways:**
  - Non-head waiting candidates withdraw via direct client transaction (`useEventWaitlist.withdraw()`), updating slot status to `withdrawn`, decrementing coordinator `waitlistCount`, and deleting the private member record.
  - Head-of-queue candidates withdraw via privileged GCFv2 HTTPS callable `leaveWaitlist`, ensuring queue normalization and automatic promotion of the next waiting candidate.
- **Automated Seat Offer Progression & Expiration Lifecycle:**
  - When confirmed attendees cancel (`cancelRsvpWithPromotion`) or offered candidates decline (`declineWaitlistOffer`), the head candidate is promoted to `offered` status with a configurable offer expiration window (`offerExpiresAt`, default 24h).
  - Seat Claiming (`claimWaitlistOffer`): offered candidates claim seats directly on the event view, transitioning slot to `claimed`, incrementing `confirmedCount`, decrementing `offeredCount`, and creating confirmed `eventRsvps` record.
  - Seat Declining (`declineWaitlistOffer`): offered candidates decline seats, transitioning slot to `declined`, decrementing `offeredCount`, and promoting the next waiting candidate.
  - Offer Expiry Sweeper (`processExpiredOffers`): automated 1-minute scheduled sweeper sweeping expired offers, transitioning slot to `expired`, decrementing `offeredCount`, and promoting successors.
- **Queue Head Normalization Engine (`normalizeQueueHead`):**
  - 4-outcome discriminated union (`normal_waiting`, `terminal_hole`, `out_of_bounds`, `unexpected_status`).
  - Automatic hole-skipping past withdrawn, expired, or declined slots until a valid waiting candidate or end of queue is found.
- **Dedicated UI Components:**
  - `CapacityIndicator`: live occupancy bar, vacancy count, waitlist headcount badge, and uncapped fallback.
  - `SeatClaimBanner`: sticky event banner with live countdown timer, primary Claim action, and secondary Decline action.
  - `WaitlistModal`: interactive modal displaying live queue position, estimated wait, policies, and Leave action.
- **Server Microservices & Cloud Tasks Workers (Option A Local Emulators):**
  - GCFv2 HTTPS callables: `cancelRsvpWithPromotion`, `claimWaitlistOffer`, `declineWaitlistOffer`, `leaveWaitlist`, `promoteWaitlistCandidates`, `fastForwardWaitlistHead`.
  - Primary Cloud Tasks worker: `processWaitlistContinuationTask` handling asynchronous durable continuations (`eventWaitlistContinuations/{eventId}`).
  - Outbox Notification Worker: `deliverWaitlistOfferNotification` triggered by document creation in `eventWaitlistOutbox`.
  - Scheduled sweepers: `processExpiredOffers` (1-min offer expiration) and `processWaitlistContinuations` (1-min continuation recovery).

### Interface and accessibility behavior

- Campus Atelier paper/ink/terracotta visual language.
- Newsreader serif display headings and Inter body text.
- Responsive authenticated navigation with mobile menu.
- Shared Button, Card, Avatar, Input, Textarea, EmptyState, PageContainer, and Section primitives.
- Loading skeleton-style placeholders in major pages.
- Empty and error states for major data views.
- Keyboard-focus styles and semantic labels on key controls.
- Skip-to-main-content link in the Navbar.
- `prefers-reduced-motion` handling in the global stylesheet.
- Motion for the like and expandable-comment interactions.

### Development security audits and automated tests

Settings and Notifications render a development-only `SecurityTestPanel`. The available suites exercise selected Firestore Rule rejection scenarios for:

- notification profile forgery, cross-user reads, immutable-field updates, and orphan writes;
- cross-user settings writes, email/UID tampering, field injection, and invalid setting types.

Automated verification includes:

- **1,032 Vitest unit tests** across 55 files (+ 16 Cloud Functions boundary tests = 1,048 total) covering cutover, services, messaging, communities, events, event RSVPs, event management, event notifications, delivery ledgers, capacity coordinators, waitlist queues, queue head normalization, task dispatchers, seed scripts, hooks, and helper logic;
- **579 Firestore Emulator security rules tests** across 16 suites (including TC-01 through TC-91), covering users, publicProfiles, directoryIndex, discoverability transitions, posts, comments, likes, connections, notifications, conversations, messages, communities, communityMembers, events, eventRsvps, eventNotificationDeliveries, eventCapacities, eventWaitlistSlots, and eventWaitlistMembers (including M23.4.2 point-read isolation);
- **76 Playwright E2E browser tests** across 16 spec files executed against the Firebase Emulator suite, verifying authentication, feed, discovery, connections, messaging, mobile responsiveness, multi-tenancy, notifications, profile, communities, events, event RSVPs, complete event lifecycle management, event notification delivery orchestration, and capped-event waitlist offer flows.

### Recruiter demo and seeding

- Optional one-click demo login from the public login page.
- Demo persona: Alex Rivera.
- Admin SDK seeding script with deterministic peer/post/relationship IDs.
- Merge-only seeding with explicit whitelists and no bulk-deletion routine.
- Seeded feed activity, student profiles, connection states, notifications, communities, events, event RSVPs, capped-event capacity coordinators, and deterministic waitlist slots.

## Not implemented / deferred

The following ideas are intentionally outside the current MVP:

- Post editing, sharing, reposting, search, or bookmarks.
- Image, file, or rich-media uploads.
- Firebase Storage integration.
- Group messaging, read receipts, typing indicators, or presence (minimal 1-to-1 private messaging is implemented).
- Like, comment, or direct message notifications (connection, event RSVP, cancellation, and waitlist offer notifications are implemented).
- Email verification enforcement.
- Password-change UI.
- Account deletion and cascading cleanup.
- Marketplace or internship board.
- Global admin dashboard.
- Dark mode or theme switching.
- External full-text search (e.g. Algolia/Typesense).
- Event ticketing, payment processing, or QR code check-in.
- Verified attendance tracking or check-in verification.
- Organizer removal/management of other students' RSVPs.
- Calendar export/sync (iCal, Google Calendar).
- Production cloud deployment of Cloud Functions/Tasks (Option A operates locally under Spark at ₹0 spend; ADR-025 Cloudflare proposal remains `PROPOSED — PENDING EXPLICIT APPROVAL`).

These are future possibilities, not current routes, collections, or components.

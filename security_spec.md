# Security Specification — AP Agent Cross-Device Sync

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: All synced user data (`users/{userId}`, `memories`, `tasks`, `hunterSearches`) is readable and writable exclusively by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Listing `/users` is forbidden to prevent enumeration.
2. **Master Gate Integrity**: Subcollections (`memories`, `tasks`, `hunterSearches`) require the parent `/users/{userId}` document to exist.
3. **Anti-Update-Gap & Immutability**: Ownership (`uid`, `ownerId`), path-bound IDs (`memoryId`, `taskId`, `searchId`), and `createdAt` cannot be modified after creation. Updates validate the full entity schema and allowlist mutable keys via `affectedKeys().hasOnly(...)`.
4. **Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create/update) must strictly match `request.time`.
5. **Resource Exhaustion Guard**: All IDs match `^[a-zA-Z0-9_\\-]+$` (max 128 chars), and all strings enforce explicit `.size()` caps.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/uid1`.
2. Unverified email token (`email_verified: false`) attempting write to `/users/uid1`.
3. Cross-user access: `uid2` attempting `get` or `list` on `/users/uid1/memories`.
4. Listing `/users` collection to enumerate user profiles.
5. Identity spoofing: `uid1` creating `/users/uid1/tasks/t1` with `ownerId: "uid2"`.
6. Ghost/shadow field injection: adding `isAdmin: true` to `/users/uid1`.
7. Client timestamp spoofing: sending past/future `createdAt` instead of `serverTimestamp()`.
8. Immortal field mutation: changing `createdAt` or `ownerId` during `update`.
9. Path/ID poisoning: document ID containing > 128 chars or spaces (`"bad id!"`).
10. Resource exhaustion: `value` exceeding 4000 characters in `memories`.
11. Orphaned subcollection write: creating `/users/uid1/memories/m1` before parent `/users/uid1` exists.
12. Invalid enum value: creating a task with `category: "InvalidCat"` or `cui: "ABC"`.

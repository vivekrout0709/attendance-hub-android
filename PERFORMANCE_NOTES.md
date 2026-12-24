# Attendance Hub performance cleanup

This branch keeps the existing visual structure, pages, Firebase Auth flow, and attendance collection layout while removing the custom APK installer/updater.

## Firestore index deployment

Before deploying the new app version, deploy the composite indexes from the repository root:

```bash
firebase deploy --only firestore:indexes --project attendance-68042
```

The indexes cover:
- Admin student picker: `users.section ASC, users.name ASC`
- History list: collection group `students`, `uid ASC, lastAttendanceDate DESC`

Firestore also maintains automatic single-field indexes for fields not explicitly defined in the composite index file.

## Existing attendance history

The first time a student opens Attendance History after upgrading, the page performs a one-time legacy backfill:
- Reads existing attendance dates in batches of up to 8 dates in parallel.
- Reads each date's existing `students/{roll}/subjects` subcollection.
- Copies marked subject entries to the existing `attendance/{date}/students/{roll}` parent document using `historyEntries`.
- Writes a migration marker so subsequent opens skip the backfill.

Future attendance transactions update `historyEntries` and `lastAttendanceDate` atomically with the daily attendance and subject summary. Normal history opens use one indexed collection-group query.

## Performance notes

- Today's timetable reads its subject attendance subcollection once, then renders from an in-memory map.
- The weekly view retains seven parallel date reads (a fixed seven-query set, not a per-subject fan-out).
- Timetables, holidays, section lists, and recent history use short-lived local caches with invalidation in the admin flows.
- Attendance UI updates optimistically; failed transactions trigger a reload to restore server state.
- Images use lazy loading and async decoding. The PWA shell cache was bumped and uses network-first refresh for same-origin files.

## Build

GitHub Actions validates the JavaScript modules and builds a signed APK and Android App Bundle using the configured repository signing secrets. The custom in-app APK download/installer has been removed.

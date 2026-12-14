# Attendance Hub

A mobile-first student attendance dashboard backed by Firebase Authentication and Cloud Firestore. The project can be installed as a Progressive Web App (PWA) from a supported browser.

## Admin attendance adjustments

Admins can open the **Individual Attendance Adjustment** panel in `admin.html`, choose a section, student, and subject, then directly edit the student's attended and total class counts. The panel validates whole-number counts, prevents attended classes from exceeding total classes, previews the percentage, and saves to the existing `attendanceSummary/{roll}/subjects/{subject}` document. That means the student's per-subject attendance insights update without changing the Firestore data model.

This adjustment updates the aggregate subject summary only. It does not create or rewrite daily attendance records under `attendance/{date}/students/{roll}/subjects/{subject}`, so historical and weekly class-by-class views remain based on their original daily records. Admin access is checked in the page using `users/{uid}.role === "admin"`; Firestore Security Rules must also restrict reads/writes appropriately on the server side.

## What's updated

- Reworked the dashboard header and weekly attendance screen for phone, tablet, and desktop layouts.
- Weekly attendance shows the timetable for each day alongside the saved Present / Absent status for each class.
- The current day is highlighted and appears first in the current-week view.
- Previous-week navigation, weekly totals, subject/day search, and clear Upcoming / Not marked states.
- PWA manifest, app icons, install prompt, and a service worker for the cached app shell.
- Existing Firebase collections, login flow, attendance marking, and subject summary logic are retained.

## Run locally

Serve this folder through a local web server (for example, VS Code Live Server). Firebase Authentication and Firestore require a valid Firebase configuration and an internet connection.

## Install on Android

1. Deploy the project to an HTTPS origin (GitHub Pages is supported). Keep `manifest.webmanifest` and `sw.js` in the same published folder as `attendance.html`.
2. Open the deployed site in Chrome and sign in.
3. Tap **Install app** in the dashboard header, or choose **Install app / Add to Home screen** from Chrome's menu.

On iPhone/iPad, open the site in Safari, tap **Share**, then choose **Add to Home Screen**.

The service worker caches the app shell; live sign-in and attendance data still need an internet connection because they are stored in Firebase.

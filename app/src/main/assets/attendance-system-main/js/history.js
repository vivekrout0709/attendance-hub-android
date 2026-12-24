import { db } from "./firebase.js";
import { readCache, writeCache } from "./cache.js";
import {
  doc, getDoc, collection, getDocs, orderBy, query, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js";

if (localStorage.getItem("admin") === "true") { location.replace("admin.html"); throw new Error("Admin blocked"); }
const roll = localStorage.getItem("roll");
const uid = localStorage.getItem("uid");
if (!roll || !uid) { location.replace("index.html"); throw new Error("No session"); }

const historyBox = document.getElementById("historyBox");
const historyCount = document.getElementById("historyCount");
const studentName = document.getElementById("studentName");
const sectionLabel = document.getElementById("sectionLabel");
const HISTORY_CACHE_KEY = `history:${roll}`;
const BACKFILL_MARKER = doc(db, "attendanceHistory", roll, "meta", "legacyBackfillV1");

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short", day: "2-digit", month: "short", year: "numeric"
  });
}
function statusClass(value) { return value === "present" ? "history-present" : "history-absent"; }
function esc(value) {
  return String(value ?? "").replace(/[&<>'"]/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[ch]));
}
function historyRecordId(date, subject) {
  return `${date}__${encodeURIComponent(String(subject || "")).replace(/%/g, "_")}`;
}

async function loadProfile() {
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return;
  const data = snap.data();
  if (data.role === "admin") {
    localStorage.setItem("admin", "true");
    location.replace("admin.html");
    return;
  }
  studentName.innerText = `${data.name || "Student"}'s Attendance History`;
  sectionLabel.innerText = data.section ? `SEC: ${String(data.section).toUpperCase()}` : "";
}

/**
 * One-time backfill for old attendance records. It reads one subjects subcollection
 * per calendar date (8 dates in parallel), never one query per subject.
 */
async function backfillLegacyHistoryOnce() {
  const marker = await getDoc(BACKFILL_MARKER);
  if (marker.exists() && marker.data().complete === true) return;

  const datesSnapshot = await getDocs(collection(db, "attendance"));
  const legacyRecords = [];
  const dates = datesSnapshot.docs;

  for (let offset = 0; offset < dates.length; offset += 8) {
    const group = dates.slice(offset, offset + 8);
    const results = await Promise.all(group.map(async dateDoc => {
      const subjects = await getDocs(collection(
        db, "attendance", dateDoc.id, "students", roll, "subjects"
      ));
      return subjects.docs
        .filter(subjectDoc => subjectDoc.data()?.marked === true)
        .map(subjectDoc => ({
          date: dateDoc.id,
          subject: subjectDoc.id,
          status: String(subjectDoc.data()?.status || "absent").toLowerCase(),
          timestamp: subjectDoc.data()?.timestamp || null
        }));
    }));
    results.forEach(records => legacyRecords.push(...records));
  }

  for (let offset = 0; offset < legacyRecords.length; offset += 450) {
    const batch = writeBatch(db);
    legacyRecords.slice(offset, offset + 450).forEach(item => {
      batch.set(doc(
        db, "attendanceHistory", roll, "records", historyRecordId(item.date, item.subject)
      ), {
        roll, date: item.date, subject: item.subject,
        status: item.status, marked: true, timestamp: item.timestamp
      }, { merge: true });
    });
    await batch.commit();
  }

  const markerBatch = writeBatch(db);
  markerBatch.set(BACKFILL_MARKER, {
    complete: true, migratedRecords: legacyRecords.length, completedAt: serverTimestamp()
  }, { merge: true });
  await markerBatch.commit();
}

async function loadHistoryRecords() {
  const cached = readCache(HISTORY_CACHE_KEY, 30000);
  if (cached) return cached;

  await backfillLegacyHistoryOnce();
  const recordsQuery = query(
    collection(db, "attendanceHistory", roll, "records"),
    orderBy("date", "desc")
  );
  const snapshot = await getDocs(recordsQuery);
  const records = snapshot.docs
    .map(item => ({ id: item.id, ...item.data() }))
    .filter(item => item.marked === true);
  records.sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || "")) ||
    (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)
  );
  writeCache(HISTORY_CACHE_KEY, records);
  return records;
}

function render(history) {
  historyCount.innerText = `${history.length} recorded class${history.length === 1 ? "" : "es"}`;
  if (!history.length) {
    historyBox.innerHTML = `<div class="empty"><div class="empty-icon">📭</div><h3>No attendance history</h3><p>Your marked classes will appear here.</p></div>`;
    return;
  }
  historyBox.innerHTML = history.map(item => `
    <div class="history-card">
      <div>
        <div class="history-subject">📚 ${esc(item.subject)}</div>
        <div class="history-date">📅 ${formatDate(item.date)}</div>
      </div>
      <span class="${statusClass(item.status)}">${String(item.status || "absent").toUpperCase()}</span>
    </div>
  `).join("");
}

async function start() {
  try {
    await loadProfile();
    historyBox.innerHTML = `<div class="empty">Loading attendance history...</div>`;
    render(await loadHistoryRecords());
  } catch (error) {
    console.error("Attendance history loading error:", error);
    historyBox.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Unable to load history</h3><p>Please check your Firestore access and try again.</p></div>`;
  }
}
start();

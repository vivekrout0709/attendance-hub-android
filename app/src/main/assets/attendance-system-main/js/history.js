import { db } from "./firebase.js";
import { readCache, writeCache } from "./cache.js";
import {
  doc, getDoc, collection, collectionGroup, getDocs, query, where, orderBy,
  writeBatch, arrayUnion, serverTimestamp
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
// Reserved date key inside the existing attendance/{date}/students/{roll} structure.
// This avoids introducing a new collection or changing existing collection security rules.
const BACKFILL_MARKER = doc(db, "attendance", "0000-00-00", "students", roll);

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short", day: "2-digit", month: "short", year: "numeric"
  });
}
function statusClass(value) { return value === "present" ? "history-present" : "history-absent"; }
function getAttendanceUnits(subject) { return /\\(PR\\)\\s*$/i.test(String(subject || "").trim()) ? 3 : 1; }
function esc(value) {
  return String(value ?? "").replace(/[&<>'"]/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[ch]));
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
 * One-time legacy backfill. It reads one subjects subcollection per date (8 dates in
 * parallel), then stores all marked entries on the existing daily student document.
 * Normal history loads after this use one collection-group query.
 */
async function backfillLegacyHistoryOnce() {
  const marker = await getDoc(BACKFILL_MARKER);
  if (marker.exists() && marker.data().historyIndexVersion === 1) return;

  const datesSnapshot = await getDocs(collection(db, "attendance"));
  const dates = datesSnapshot.docs.filter(dateDoc => dateDoc.id !== "0000-00-00").sort((a, b) => a.id.localeCompare(b.id));

  for (let offset = 0; offset < dates.length; offset += 8) {
    const group = dates.slice(offset, offset + 8);
    const results = await Promise.all(group.map(async dateDoc => {
      const subjects = await getDocs(collection(
        db, "attendance", dateDoc.id, "students", roll, "subjects"
      ));
      const entries = subjects.docs
        .filter(subjectDoc => subjectDoc.data()?.marked === true)
        .map(subjectDoc => ({
          date: dateDoc.id,
          subject: subjectDoc.id,
          status: String(subjectDoc.data()?.status || "absent").toLowerCase()
        }));
      return { date: dateDoc.id, entries };
    }));

    const batch = writeBatch(db);
    let writes = 0;
    results.forEach(result => {
      if (!result.entries.length) return;
      const parentRef = doc(db, "attendance", result.date, "students", roll);
      batch.set(parentRef, {
        uid, roll, historyEntries: arrayUnion(...result.entries), lastAttendanceDate: result.date
      }, { merge: true });
      writes++;
    });
    if (writes) await batch.commit();
  }

  const markerBatch = writeBatch(db);
  markerBatch.set(BACKFILL_MARKER, {
    uid, roll, historyIndexVersion: 1, historyIndexMigratedAt: serverTimestamp()
  }, { merge: true });
  await markerBatch.commit();
}

async function loadHistoryRecords() {
  const cached = readCache(HISTORY_CACHE_KEY, 30000);
  if (cached) return cached;

  await backfillLegacyHistoryOnce();
  const recordsQuery = query(
    collectionGroup(db, "students"),
    where("uid", "==", uid),
    orderBy("lastAttendanceDate", "desc")
  );
  const snapshot = await getDocs(recordsQuery);
  const records = [];

  snapshot.forEach(parentDoc => {
    const data = parentDoc.data() || {};
    if (data.roll !== roll || !Array.isArray(data.historyEntries)) return;
    data.historyEntries.forEach(entry => {
      if (!entry || !entry.date || !entry.subject) return;
      records.push({
        date: String(entry.date),
        subject: String(entry.subject),
        status: String(entry.status || "absent").toLowerCase()
      });
    });
  });

  records.sort((a, b) => b.date.localeCompare(a.date) || a.subject.localeCompare(b.subject));
  writeCache(HISTORY_CACHE_KEY, records);
  return records;
}

function render(history) {
  const classUnits = history.reduce((sum, item) => sum + getAttendanceUnits(item.subject), 0);
  historyCount.innerText = `${classUnits} recorded class${classUnits === 1 ? "" : "es"}`;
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
    historyBox.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Unable to load history</h3><p>Please check your Firestore permissions and try again.</p></div>`;
  }
}
start();

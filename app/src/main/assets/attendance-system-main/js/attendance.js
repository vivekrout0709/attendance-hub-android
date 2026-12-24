import { db, auth } from "./firebase.js";
import { signOut } from "https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  serverTimestamp,
  runTransaction,
  arrayUnion
} from "https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js";
import { readCache, writeCache, clearCache } from "./cache.js";


// =====================================================
// ADMIN PROTECTION
// =====================================================

if (localStorage.getItem("admin") === "true") {
  location.replace("admin.html");
  throw new Error("Admin blocked");
}


// =====================================================
// SESSION
// =====================================================

const roll = localStorage.getItem("roll");
const uid = localStorage.getItem("uid");

if (!roll || !uid) {
  location.replace("index.html");
  throw new Error("No session");
}


// =====================================================
// LOGOUT
// =====================================================

window.logout = async () => {
  localStorage.clear();
  try { await signOut(auth); } catch (error) { console.error("Sign out failed", error); }
  location.replace("index.html");
};


// =====================================================
// DOM ELEMENTS
// =====================================================

const welcomeName = document.getElementById("welcomeName");
const liveDateTime = document.getElementById("liveDateTime");
const sundayMsg = document.getElementById("sundayMsg");
const todayBox = document.getElementById("today");
const summaryBox = document.getElementById("summary");
const sectionLabel = document.getElementById("sectionLabel");


// =====================================================
// BASIC DATA
// =====================================================

let SECTION = localStorage.getItem("section") || "";
const timetableMemoryCache = new Map();
const pendingAttendance = new Set();
let summaryCache = new Map();
let summaryReady = false;
const HOLIDAY_CACHE_KEY = "holidays";
const HISTORY_CACHE_KEY = `history:${roll}`;

async function getTimetableData(section) {
  if (!section) return null;
  if (timetableMemoryCache.has(section)) return timetableMemoryCache.get(section);
  const cacheKey = `studentTimetable:${section}`;
  const cached = readCache(cacheKey, 5 * 60 * 1000);
  if (cached) {
    timetableMemoryCache.set(section, cached);
    return cached;
  }
  const snap = await getDoc(doc(db, "timetables", section));
  const data = snap.exists() ? snap.data() : null;
  const value = { exists: Boolean(data), data };
  timetableMemoryCache.set(section, value);
  writeCache(cacheKey, value);
  return value;
}

async function getHolidayCalendar() {
  const cached = readCache(HOLIDAY_CACHE_KEY, 10 * 60 * 1000);
  if (cached) return cached;
  const snap = await getDocs(collection(db, "holidays"));
  const holidays = snap.docs.map(item => ({ id: item.id, ...item.data() }));
  writeCache(HOLIDAY_CACHE_KEY, holidays);
  return holidays;
}



// Build a stable local YYYY-MM-DD date (locale formatting can vary by browser).
function localDateISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
const today = localDateISO();
const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];


// =====================================================
// HELPERS
// =====================================================

function normalizeSubject(name) {
  return String(name || "")
    .split(" ")[0]
    .trim()
    .toUpperCase();
}

// Practical subjects marked with (PR) carry three attendance units.
// Regular subjects carry one unit.
function getAttendanceUnits(subject) {
  return /\(PR\)\s*$/i.test(String(subject || "").trim()) ? 3 : 1;
}


// Safely display text inside HTML
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


// =====================================================
// LOAD STUDENT PROFILE
// =====================================================

async function loadStudentProfile() {

  const snap = await getDoc(
    doc(db, "users", uid)
  );

  if (!snap.exists()) {

    alert("Student profile not found");

    return false;
  }


  const data = snap.data();


  // Prevent admin from entering student dashboard
  if (data.role === "admin") {

    localStorage.setItem("admin", "true");

    location.replace("admin.html");

    return false;
  }


  // Student name
  if (welcomeName) {

    welcomeName.innerText =
      `Welcome, ${data.name || "Student"} 👋`;
  }


  // Section
  if (data.section) {

    SECTION = String(data.section)
      .trim()
      .toUpperCase();

    localStorage.setItem(
      "section",
      SECTION
    );
  }


  // Display section
  if (sectionLabel) {
    sectionLabel.innerText = SECTION ? `SEC: ${SECTION}` : "SEC: Not set";
  }
  const heroSection = document.getElementById("heroSection");
  if (heroSection) heroSection.textContent = SECTION ? `SECTION · ${SECTION}` : "SECTION · NOT SET";


  // Section missing
  if (!SECTION) {

    alert(
      "Your section is not set. Please contact admin."
    );

    return false;
  }


  return true;
}


// =====================================================
// LIVE CLOCK
// =====================================================

function startClock() {

  const tick = () => {

    if (liveDateTime) {

      liveDateTime.innerText =
        new Date().toLocaleString("en-IN");
    }
  };


  tick();

  setInterval(tick, 1000);
}


// =====================================================
// HOLIDAY CHECK
// =====================================================

async function isHoliday(date = today) {
  const holidays = await getHolidayCalendar();
  return holidays.some(item =>
    item.id === date ||
    (item.type === "range" && item.endDate && item.id <= date && date <= item.endDate)
  );
}


// =====================================================
// SUNDAY MESSAGE
// =====================================================

async function loadSundayMsg() {

  const holiday = await isHoliday();


  if (
    new Date().getDay() === 0 &&
    !holiday &&
    sundayMsg
  ) {

    sundayMsg.style.display = "block";

    sundayMsg.innerText =
      "😄 Sunday have a fun day!";
  }
}


// =====================================================
// MARK ATTENDANCE
// =====================================================

function updateTodayAttendanceCard(subject, status, marked) {
  document.querySelectorAll(".today-class-card[data-subject-key]").forEach(card => {
    if (card.dataset.subjectKey !== subject) return;
    card.dataset.status = marked
      ? (String(status).toLowerCase() === "present" ? "present" : "absent")
      : "not-marked";
    const label = card.querySelector(".attendance-status");
    if (label) label.textContent = `Status: ${marked ? status.toUpperCase() : "NOT MARKED"}`;
    const buttons = card.querySelector(".btn-row");
    if (marked && buttons) buttons.outerHTML = `<div class="marked-note">✓ Attendance marked · ${status.toUpperCase()}</div>`;
  });
}

function updateWeeklyAttendanceCard(subject, status) {
  const todayCard = document.querySelector(`.weekly-day[data-week-date="${today}"]`);
  if (!todayCard) return;
  const target = [...todayCard.querySelectorAll(".weekly-class[data-subject-key]")]
    .find(card => card.dataset.subjectKey === subject);
  if (!target) return;
  const badge = target.querySelector(".class-status");
  const wasUnmarked = badge?.classList.contains("not-marked") || badge?.classList.contains("upcoming");
  if (!wasUnmarked) return;

  target.classList.remove("weekly-class-not-marked", "weekly-class-present", "weekly-class-absent", "weekly-class-upcoming");
  target.classList.add(`weekly-class-${status}`);
  if (badge) {
    badge.className = `class-status ${status}`;
    badge.textContent = status === "present" ? "Present" : "Absent";
  }

  const units = Number(target.dataset.attendanceUnits || 1);
  const counts = { present: 0, absent: 0, pending: 0 };
  todayCard.querySelectorAll(".weekly-class").forEach(row => {
    const rowUnits = Number(row.dataset.attendanceUnits || 1);
    const rowBadge = row.querySelector(".class-status");
    if (rowBadge?.classList.contains("present")) counts.present += rowUnits;
    else if (rowBadge?.classList.contains("absent")) counts.absent += rowUnits;
    else if (rowBadge?.classList.contains("not-marked")) counts.pending += rowUnits;
  });
  const daySummary = todayCard.querySelector(".weekly-day-summary");
  if (daySummary) {
    daySummary.textContent = `${counts.present} present · ${counts.absent} absent${counts.pending ? ` · ${counts.pending} not marked` : ""}`;
  }

  const presentTotal = document.querySelector(".week-stat-present strong");
  const absentTotal = document.querySelector(".week-stat-absent strong");
  const pendingTotal = document.querySelector(".week-stat-not-marked strong");
  if (presentTotal) presentTotal.textContent = String(Number(presentTotal.textContent || 0) + (status === "present" ? units : 0));
  if (absentTotal) absentTotal.textContent = String(Number(absentTotal.textContent || 0) + (status === "absent" ? units : 0));
  if (pendingTotal) pendingTotal.textContent = String(Math.max(0, Number(pendingTotal.textContent || 0) - units));
}

function updateSummaryCardOptimistically(subject, status, units) {
  if (!summaryReady) return;
  const current = summaryCache.get(subject) || { present: 0, total: 0 };
  const present = Number(current.present || 0) + (status === "present" ? units : 0);
  const total = Number(current.total || 0) + units;
  summaryCache.set(subject, { ...current, present, total });

  const card = [...(summaryBox?.querySelectorAll(".summary-card") || [])]
    .find(item => item.dataset.subjectKey === subject);
  if (!card) return;

  const percent = total ? Math.round((present / total) * 100) : 0;
  const colorClass = percent >= 80 ? "green" : percent >= 65 ? "yellow" : "red";
  const presentNext = ((present + units) / (total + units)) * 100;
  const absentNext = (present / (total + units)) * 100;
  const needed = present >= 0.8 * total ? 0 : Math.ceil((0.8 * total - present) / (0.2 * units));

  const badge = card.querySelector(".attendance-badge");
  const count = card.querySelector(".class-count");
  const fill = card.querySelector(".fill");
  const scenarios = card.querySelectorAll(".scenario strong");
  const target = card.querySelector(".target-box strong");
  const percentLabel = card.querySelector(".percent");

  if (badge) { badge.textContent = `${percent}%`; badge.className = `attendance-badge ${colorClass}`; }
  if (count) count.textContent = `${present} / ${total} classes present`;
  if (fill) { fill.className = `fill ${colorClass}`; fill.style.setProperty("--target-width", `${Math.min(percent, 100)}%`); }
  if (scenarios[0]) scenarios[0].textContent = `${presentNext.toFixed(1)}%`;
  if (scenarios[1]) scenarios[1].textContent = `${absentNext.toFixed(1)}%`;
  if (target) target.textContent = needed === 0 ? "Already ≥ 80%" : `Attend next ${needed} class${needed === 1 ? "" : "es"}`;
  if (percentLabel) { percentLabel.dataset.target = String(percent); percentLabel.textContent = `${percent}%`; }
}

window.markAttendance = async (subject, status) => {
  const key = String(subject || "").trim();
  if (!key || !["present", "absent"].includes(status) || pendingAttendance.has(key)) return;

  try {
    if (await isHoliday()) {
      alert("Attendance cannot be marked on a holiday.");
      return;
    }

    pendingAttendance.add(key);
    updateTodayAttendanceCard(key, status, true);
    updateWeeklyAttendanceCard(key, status);
    const units = getAttendanceUnits(key);
    const previousSummary = summaryCache.has(key) ? { ...summaryCache.get(key) } : null;
    updateSummaryCardOptimistically(key, status, units);

    const dailyRef = doc(db, "attendance", today, "students", roll, "subjects", key);
    const studentRef = doc(db, "attendance", today, "students", roll);
    const summaryRef = doc(db, "attendanceSummary", roll, "subjects", key);

    try {
      const result = await runTransaction(db, async transaction => {
        const [dailySnap, summarySnap] = await Promise.all([
          transaction.get(dailyRef),
          transaction.get(summaryRef)
        ]);
        if (dailySnap.exists() && dailySnap.data().marked === true) return { alreadyMarked: true };

        const oldSummary = summarySnap.exists() ? summarySnap.data() : {};
        const present = Number(oldSummary.present || 0) + (status === "present" ? units : 0);
        const total = Number(oldSummary.total || 0) + units;
        const timestamp = serverTimestamp();

        transaction.set(studentRef, { uid, roll, section: SECTION, historyEntries: arrayUnion({ date: today, subject: key, status }), lastAttendanceDate: today }, { merge: true });
        transaction.set(dailyRef, {
          uid, roll, date: today, subject: key, status, marked: true, timestamp
        }, { merge: true });
        transaction.set(summaryRef, { present, total, updatedAt: timestamp }, { merge: true });
        return { alreadyMarked: false };
      });

      if (result.alreadyMarked) {
        if (previousSummary) summaryCache.set(key, previousSummary);
        await Promise.allSettled([loadToday(), loadWeeklyTimetable(), loadSummary()]);
        return;
      }
      clearCache(HISTORY_CACHE_KEY);
      if (!summaryReady || !previousSummary) await loadSummary();
    } catch (error) {
      if (previousSummary) summaryCache.set(key, previousSummary);
      else summaryCache.delete(key);
      await Promise.allSettled([loadToday(), loadWeeklyTimetable(), loadSummary()]);
      throw error;
    }
  } catch (error) {
    console.error("Attendance marking error:", error);
    alert("Unable to save attendance. Please try again.");
  } finally {
    pendingAttendance.delete(key);
  }
};


// =====================================================
// LOAD TODAY'S CLASSES
// =====================================================

let selectedWeekOffset = 0;

function dateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getWeekDates(offset = 0) {
  const anchor = new Date();
  anchor.setHours(12, 0, 0, 0);
  anchor.setDate(anchor.getDate() + offset * 7);
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  return WEEK_DAYS.map((weekday, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { weekday, date, iso: dateISO(date) };
  });
}

function formatWeekDate(date) {
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function updateWeekControls(weekDates) {
  const label = document.getElementById("weekRangeLabel");
  const next = document.getElementById("nextWeekButton");
  if (label && weekDates.length) {
    const first = weekDates[0].date;
    const last = weekDates[weekDates.length - 1].date;
    label.textContent = selectedWeekOffset === 0
      ? `This week · ${formatWeekDate(first)} – ${formatWeekDate(last)}`
      : `${formatWeekDate(first)} – ${formatWeekDate(last)}`;
  }
  if (next) next.disabled = selectedWeekOffset >= 0;
}

window.changeWeek = (direction) => {
  const amount = Number(direction) || 0;
  if (amount > 0 && selectedWeekOffset >= 0) return;
  selectedWeekOffset = amount === 0 ? 0 : selectedWeekOffset + amount;
  if (selectedWeekOffset > 0) selectedWeekOffset = 0;
  loadWeeklyTimetable();
};

function updateWeekStats(stats) {
  const box = document.getElementById("weekStats");
  if (!box) return;
  const items = [
    ["present", stats.present, "Present", "present-dot"],
    ["absent", stats.absent, "Absent", "absent-dot"],
    ["not-marked", stats.notMarked, "Not marked", "pending-dot"],
    ["scheduled", stats.scheduled, "Scheduled", "scheduled-dot"]
  ];
  box.innerHTML = items.map(([key, value, label, dot]) => `
    <div class="week-stat week-stat-${key}">
      <span class="stat-dot ${dot}"></span>
      <div><strong>${value}</strong><small>${label}</small></div>
    </div>
  `).join("");
}

async function loadWeeklyTimetable() {
  const box = document.getElementById("weeklyTimetable");
  const badge = document.getElementById("weeklySectionBadge");
  if (!box) return;
  box.innerHTML = '<div class="card center">Loading weekly attendance…</div>';
  try {
    const section = SECTION || localStorage.getItem("section") || "";
    if (badge) badge.textContent = section ? `SEC: ${section}` : "SECTION NOT SET";
    if (!section) {
      box.innerHTML = '<div class="card center">Your section is missing. Please log out and sign in again.</div>';
      return;
    }

    const weekDates = getWeekDates(selectedWeekOffset);
    updateWeekControls(weekDates);
    const timetableResult = await getTimetableData(section);
    if (!timetableResult?.exists) {
      box.innerHTML = `<div class="card center"><h3>Timetable not found</h3><p>No timetable configured for <b>${esc(section)}</b>.</p></div>`;
      updateWeekStats({ present: 0, absent: 0, notMarked: 0, scheduled: 0 });
      return;
    }

    const timetable = timetableResult.data;
    const todayISO = localDateISO();
    const todayIndex = weekDates.findIndex((entry) => entry.iso === todayISO);
    const displayDates = selectedWeekOffset === 0 && todayIndex >= 0
      ? [...weekDates.slice(todayIndex), ...weekDates.slice(0, todayIndex)]
      : weekDates;
    const attendanceByDate = await Promise.all(weekDates.map(async (entry) => {
      try {
        const attendanceSnap = await getDocs(collection(db, "attendance", entry.iso, "students", roll, "subjects"));
        const statuses = new Map();
        attendanceSnap.forEach((record) => {
          const recordData = record.data() || {};
          const status = String(recordData.status || "").toLowerCase();
          if (recordData.marked === true && ["present", "absent"].includes(status)) {
            statuses.set(normalizeSubject(record.id), status);
          }
        });
        return [entry.iso, statuses];
      } catch (error) {
        console.warn(`Could not read attendance for ${entry.iso}:`, error);
        return [entry.iso, new Map()];
      }
    }));
    const statusLookup = new Map(attendanceByDate);
    const totals = { present: 0, absent: 0, notMarked: 0, scheduled: 0 };

    box.innerHTML = displayDates.map(({ weekday, date, iso }) => {
      const entries = Array.isArray(timetable[weekday]) ? timetable[weekday] : [];
      const statuses = statusLookup.get(iso) || new Map();
      const isToday = iso === todayISO;
      const isFuture = iso > todayISO;
      let dayPresent = 0;
      let dayAbsent = 0;
      let dayUnmarked = 0;

      const classRows = entries.map((item, index) => {
        const subject = String(item?.subject || "").trim();
        if (!subject) return "";
        const time = String(item?.time || "").trim();
        const units = getAttendanceUnits(subject);
        const status = statuses.get(normalizeSubject(subject));
        let statusLabel = "Not marked";
        let statusClass = "not-marked";
        if (status === "present") {
          statusLabel = "Present";
          statusClass = "present";
          dayPresent += units;
          totals.present += units;
        } else if (status === "absent") {
          statusLabel = "Absent";
          statusClass = "absent";
          dayAbsent += units;
          totals.absent += units;
        } else if (isFuture) {
          statusLabel = "Upcoming";
          statusClass = "upcoming";
        } else {
          dayUnmarked += units;
          totals.notMarked += units;
        }
        totals.scheduled += units;
        return `
          <div class="weekly-class weekly-class-${statusClass}" data-subject-key="${esc(normalizeSubject(subject))}" data-attendance-units="${units}">
            <span class="weekly-class-number">${index + 1}</span>
            <div class="weekly-class-copy">
              <strong>${esc(subject)}</strong>
              <small>${time ? `◷ ${esc(time)}` : "Time not set"}</small>
            </div>
            <span class="class-status ${statusClass}">${statusLabel}</span>
          </div>
        `;
      }).join("");

      const countLabel = entries.reduce((sum, item) => sum + (String(item?.subject || "").trim() ? getAttendanceUnits(item.subject) : 0), 0);
      const dayState = countLabel
        ? `${dayPresent} present · ${dayAbsent} absent${dayUnmarked ? ` · ${dayUnmarked} not marked` : ""}`
        : "Free day";
      const emptyMessage = isFuture ? "No classes scheduled" : "No classes scheduled";
      return `
        <article class="weekly-day${isToday ? " is-today" : ""}" data-week-date="${iso}">
          <div class="weekly-day-head">
            <div class="weekly-day-title"><span class="weekly-day-date">${formatWeekDate(date)}</span><h3>${weekday}</h3></div>
            ${isToday ? '<span class="today-pill">TODAY</span>' : `<span class="day-class-count">${countLabel} ${countLabel === 1 ? "class" : "classes"}</span>`}
          </div>
          <div class="weekly-day-summary">${dayState}</div>
          <div class="weekly-classes">${classRows || `<p class="weekly-empty">${emptyMessage}</p>`}</div>
          ${countLabel ? `<div class="day-progress" aria-label="${dayPresent} present, ${dayAbsent} absent, ${dayUnmarked} not marked"><span class="day-progress-present" style="width:${(dayPresent / countLabel) * 100}%"></span><span class="day-progress-absent" style="width:${(dayAbsent / countLabel) * 100}%"></span></div>` : ""}
        </article>
      `;
    }).join("");

    updateWeekStats(totals);
    if (typeof window.filterTimetable === "function") window.filterTimetable();
  } catch (error) {
    console.error("Weekly attendance loading error:", error);
    box.innerHTML = '<div class="card center"><h3>Unable to load weekly attendance</h3><p>Check your connection and refresh the page.</p></div>';
  }
}

async function loadToday() {

  if (!todayBox) {
    return;
  }


  todayBox.innerHTML =
    `<div class="card center">
      Loading today's classes...
    </div>`;


  try {

    // Holiday
    if (await isHoliday()) {

      todayBox.innerHTML =
        `<div class="card center">
          <h2>🎉 Holiday</h2>
          <p>No classes today</p>
        </div>`;

      return;
    }


    // Get timetable
    const timetableResult = await getTimetableData(SECTION);

    // Timetable doesn't exist
    if (!timetableResult?.exists) {

      todayBox.innerHTML =
        `<div class="card center">
          <h3>⚠️ Timetable not found</h3>
          <p>
            No timetable configured for
            <b>${esc(SECTION)}</b>.
          </p>
        </div>`;

      return;
    }


    // Get today's classes
    const timetableData = timetableResult.data;

    const classes =
      Array.isArray(timetableData[day])
        ? timetableData[day]
        : [];


    // No classes
    if (!classes.length) {

      todayBox.innerHTML =
        `<div class="card center">
          <h3>📚 No classes today</h3>
          <p>
            No timetable entries for
            ${esc(day)}.
          </p>
        </div>`;

      return;
    }


    // One Firestore read for all of today's subjects.
    const attendanceSnap = await getDocs(collection(db, "attendance", today, "students", roll, "subjects"));
    const attendanceBySubject = new Map(
      attendanceSnap.docs.map(record => [normalizeSubject(record.id), record.data() || {}])
    );
    const html = [];

    for (const c of classes) {
      const key = normalizeSubject(c.subject);
      if (!key) continue;
      const attendance = attendanceBySubject.get(key);
      const marked = attendance?.marked === true;
      const statusText = marked ? String(attendance.status || "absent").toUpperCase() : "NOT MARKED";

      html.push(`
        <div class="card today-class-card" data-subject-key="${esc(key)}" data-status="${marked ? (String(attendance.status || "absent").toLowerCase() === "present" ? "present" : "absent") : "not-marked"}">
          <h3>${esc(c.subject)}</h3>
          <div class="time">${esc(c.time || "")}</div>
          <b class="attendance-status">Status: ${esc(statusText)}</b>
          ${
            !marked
              ? `<div class="btn-row">
                  <button class="present-btn" onclick="markAttendance('${esc(key)}','present')">Present</button>
                  <button class="absent-btn" onclick="markAttendance('${esc(key)}','absent')">Absent</button>
                </div>`
              : `<div class="marked-note">✓ Attendance marked · ${esc(statusText)}</div>`
          }
        </div>
      `);
    }

    // Display cards
    todayBox.innerHTML =
      html.join("") ||
      `<div class="card center">
        No valid classes configured.
      </div>`;


  } catch (error) {

    console.error(
      "Today's classes error:",
      error
    );


    todayBox.innerHTML =
      `<div class="card center">
        <h3>⚠️ Unable to load classes</h3>
        <p>
          Please refresh the page.
        </p>
      </div>`;


    // Re-throw so main error handler can see it
    throw error;
  }
}


// =====================================================
// LOAD ATTENDANCE SUMMARY
// =====================================================

async function loadSummary() {
  if (!summaryBox) return;
  summaryBox.innerHTML = `<div class="card center">Loading attendance...</div>`;
  try {
    const snap = await getDocs(collection(db, "attendanceSummary", roll, "subjects"));
    summaryCache = new Map(snap.docs.map(item => [item.id, item.data() || {}]));
    summaryReady = true;
    await renderSummaryCards();
  } catch (error) {
    console.error("Attendance summary error:", error);
    summaryBox.innerHTML = `<div class="card center"><h3>⚠️ Unable to load attendance</h3><p>Please refresh the page.</p></div>`;
    throw error;
  }
}

async function renderSummaryCards() {

  if (!summaryBox) {
    return;
  }


  summaryBox.innerHTML =
    `<div class="card center">
      Loading attendance...
    </div>`;


  try {




    // No attendance
    if (summaryCache.size === 0) {

      summaryBox.innerHTML =
        `<div class="card center">
          No attendance data yet
        </div>`;

      return;
    }


    const cards = [];


    // =================================================
    // BUILD SUBJECT SUMMARY CARDS
    // =================================================

    for (const [subject, data] of summaryCache.entries()) {


      const present =
        Number(data.present || 0);


      const total =
        Number(data.total || 0);


      // Current percentage
      const percent =
        total
          ? Math.round(
              (present / total) * 100
            )
          : 0;


      // A practical (PR) session contributes three attendance units.
      const nextClassUnits = getAttendanceUnits(subject);

      // If the next class is present
      const presentNext =
        ((present + nextClassUnits) /
          (total + nextClassUnits)) *
        100;


      // If the next class is absent
      const absentNext =
        (present /
          (total + nextClassUnits)) *
        100;


      // Classes needed to reach 80%
      const needed =
        present >= 0.80 * total
          ? 0
          : Math.ceil(
              (0.80 * total - present) /
              (0.20 * nextClassUnits)
            );


      // Colour
      const colorClass =
        percent >= 80
          ? "green"
          : percent >= 65
            ? "yellow"
            : "red";


      cards.push(`

        <div class="summary-card" data-subject-key="${esc(subject)}">

          <div class="summary-head">

            <h3>
              ${esc(subject)}
            </h3>

            <span
              class="attendance-badge ${colorClass}"
            >
              ${percent}%
            </span>

          </div>


          <p class="class-count">
            ${present} / ${total}
            classes present
          </p>


          <div class="progress">

            <div
              class="fill ${colorClass}"
              style="--target-width:${Math.min(
                percent,
                100
              )}%"
            ></div>

          </div>


          <div class="scenario-grid">

            <div
              class="scenario present-scenario"
            >

              <span>
                Next Class Present
              </span>

              <strong>
                ${presentNext.toFixed(1)}%
              </strong>

            </div>


            <div
              class="scenario absent-scenario"
            >

              <span>
                Next Class Absent
              </span>

              <strong>
                ${absentNext.toFixed(1)}%
              </strong>

            </div>

          </div>


          <div class="target-box">

            <span>
              🎯 To reach 80%
            </span>

            <strong>

              ${
                needed === 0

                  ? "Already ≥ 80%"

                  : `Attend next
                     ${needed}
                     class${
                       needed === 1
                         ? ""
                         : "es"
                     }`
              }

            </strong>

          </div>


          <b
            class="percent"
            data-target="${percent}"
          >
            0%
          </b>

        </div>

      `);
    }


    // Display summary
    summaryBox.innerHTML =
      cards.join("");


    // Animate percentages
    animatePercent();


  } catch (error) {

    console.error(
      "Attendance summary error:",
      error
    );


    summaryBox.innerHTML =
      `<div class="card center">
        <h3>⚠️ Unable to load attendance</h3>
        <p>
          Please refresh the page.
        </p>
      </div>`;


    throw error;
  }
}


// =====================================================
// PERCENTAGE ANIMATION
// =====================================================

function animatePercent() {

  document
    .querySelectorAll(".percent")
    .forEach(el => {

      const target =
        Number(
          el.dataset.target || 0
        );


      let current = 0;


      const step =
        Math.max(
          1,
          Math.floor(target / 25)
        );


      const timer =
        setInterval(() => {

          current += step;


          if (current >= target) {

            current = target;

            clearInterval(timer);
          }


          el.innerText =
            `${current}%`;

        }, 20);

    });
}


// =====================================================
// START APPLICATION
// =====================================================

async function startApp() {

  try {

    // Student profile
    const loaded =
      await loadStudentProfile();


    if (!loaded) {
      return;
    }


    // Clock
    startClock();


    // Sunday message
    await loadSundayMsg();


    // Dashboard
    await Promise.all([
      loadToday(),
      loadWeeklyTimetable(),
      loadSummary()
    ]);


  } catch (error) {

    console.error(
      "Dashboard loading error:",
      error
    );


    alert(
      "Unable to load attendance dashboard. Please refresh."
    );
  }
}


// =====================================================
// START
// =====================================================

startApp();

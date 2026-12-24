/* Student-only presentation helpers. No Firebase imports or data writes. */
(() => {
  const $ = (id) => document.getElementById(id);
  const panels = ["homeTab", "timetableTab", "attendanceTab", "moreTab"];
  const navIds = ["navHome", "navTimetable", "navAttendance", "navMore"];

  window.switchStudentTab = (tab) => {
    const target = panels.includes(tab) ? tab : "homeTab";
    panels.forEach((id) => {
      const panel = $(id);
      if (!panel) return;
      const active = id === target;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
    navIds.forEach((id, index) => {
      const button = $(id);
      if (!button) return;
      const active = panels[index] === target;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    if (target === "timetableTab" && typeof window.filterTimetable === "function") {
      window.filterTimetable();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Preserve the older tab helper for any existing in-page links.
  window.showDashboardTab = (panelId) => {
    window.switchStudentTab(panelId === "weeklyTab" ? "timetableTab" : "homeTab");
  };

  function refreshProfile() {
    const welcome = $("welcomeName");
    const nameText = welcome ? welcome.textContent.trim() : "";
    const cleanName = nameText
      .replace(/^welcome(?:\s+back)?[,]?\s*/i, "")
      .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
      .trim() || "Student";
    const roll = localStorage.getItem("roll") || "—";
    const section = localStorage.getItem("section") || "";
    const sectionText = section ? section.toUpperCase() : "Not set";

    if ($("studentProfileName")) $("studentProfileName").textContent = cleanName;
    if ($("studentProfileRoll")) $("studentProfileRoll").textContent = roll;
    if ($("studentProfileSection")) $("studentProfileSection").textContent = sectionText;
    if ($("studentAvatar")) $("studentAvatar").textContent = cleanName.charAt(0).toUpperCase();
    if ($("profileAvatar")) $("profileAvatar").textContent = cleanName.charAt(0).toUpperCase();
    if ($("studentProfileMeta")) $("studentProfileMeta").textContent = "Student · " + sectionText;
  }

  function refreshOverview() {
    const summary = $("summary");
    if (!summary) return;
    const cards = [...summary.querySelectorAll(".summary-card")];
    let present = 0;
    let total = 0;

    cards.forEach((card) => {
      const countText = card.querySelector(".class-count")?.textContent || "";
      const match = countText.match(/(\d+)\s*\/\s*(\d+)/);
      if (match) {
        present += Number(match[1]);
        total += Number(match[2]);
      }
    });

    const percent = total > 0 ? Math.round((present / total) * 100) : null;
    const ring = $("overallRing");
    const percentLabel = $("overallPercent");
    const detail = $("overallTotal");
    if (ring && percent !== null) ring.style.setProperty("--progress", percent + "%");
    if (percentLabel) percentLabel.textContent = percent === null ? "—" : percent + "%";
    if (detail) detail.textContent = total ? present + " / " + total + " attendance units" : "No attendance recorded yet";

    const attendanceRing = $("attendanceRing");
    const attendancePercent = $("attendancePercent");
    const attendanceUnits = $("attendanceTotalUnits");
    if (attendanceRing && percent !== null) attendanceRing.style.setProperty("--progress", percent + "%");
    if (attendancePercent) attendancePercent.textContent = percent === null ? "—" : percent + "%";
    if (attendanceUnits) attendanceUnits.textContent = total ? present + " / " + total + " attendance units" : "No attendance recorded yet";

    const preview = $("homeSubjectPreview");
    if (!preview) return;
    preview.replaceChildren();
    cards.slice(0, 4).forEach((card) => {
      const subject = card.querySelector(".summary-head h3")?.textContent.trim() || "Subject";
      const percentText = card.querySelector(".attendance-badge")?.textContent.trim() || "—";
      const chip = document.createElement("div");
      chip.className = "hub-subject-chip";
      const title = document.createElement("strong");
      title.textContent = subject;
      const value = document.createElement("span");
      value.textContent = percentText + " attendance";
      chip.append(title, value);
      preview.appendChild(chip);
    });
    if (!cards.length) {
      const empty = document.createElement("p");
      empty.className = "week-footnote";
      empty.textContent = "Your subject insights will appear here after attendance data is available.";
      preview.appendChild(empty);
    }
  }

  function refreshNextClass() {
    const target = $("nextClassPreview");
    const today = $("today");
    if (!target || !today) return;
    const cards = [...today.querySelectorAll(".today-class-card")];
    if (!cards.length) {
      target.innerHTML = '<div class="hub-next-label">Today</div><h2>No classes scheduled</h2><p class="hub-next-time">Enjoy your day.</p>';
      return;
    }
    const next = cards.find((card) => card.querySelector(".btn-row")) || null;
    if (!next) {
      target.innerHTML = '<div class="hub-next-label">Today</div><h2>All sessions marked</h2><p class="hub-next-time">You have completed today’s attendance marking.</p>';
      return;
    }
    const subject = next.querySelector("h3")?.textContent.trim() || "Upcoming class";
    const time = next.querySelector(".time")?.textContent.trim() || "Time not set";
    target.replaceChildren();
    const label = document.createElement("span");
    label.className = "hub-next-label";
    label.textContent = "Up next in your schedule";
    const title = document.createElement("h2");
    title.textContent = subject;
    const timeText = document.createElement("p");
    timeText.className = "hub-next-time";
    timeText.textContent = time;
    const state = document.createElement("p");
    state.className = "hub-next-state";
    state.textContent = "Open Today’s Schedule to mark attendance.";
    target.append(label, title, timeText, state);
  }

  function applySummaryFilter(filter) {
    const summary = $("summary");
    if (!summary) return;
    summary.querySelectorAll(".summary-card").forEach((card) => {
      const text = card.querySelector(".attendance-badge")?.textContent || "0";
      const percent = Number.parseInt(text, 10) || 0;
      const visible =
        filter === "all" ||
        (filter === "below" && percent < 80) ||
        (filter === "target" && percent >= 80);
      card.hidden = !visible;
    });
    document.querySelectorAll("[data-summary-filter]").forEach((button) => {
      button.classList.toggle("active", button.dataset.summaryFilter === filter);
    });
  }

  document.querySelectorAll("[data-summary-filter]").forEach((button) => {
    button.addEventListener("click", () => applySummaryFilter(button.dataset.summaryFilter || "all"));
  });

  const welcome = $("welcomeName");
  if (welcome && typeof MutationObserver !== "undefined") {
    new MutationObserver(refreshProfile).observe(welcome, { childList: true, subtree: true, characterData: true });
  }
  const summary = $("summary");
  if (summary && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => { refreshOverview(); }).observe(summary, { childList: true, subtree: true, characterData: true, attributes: true });
  }
  const today = $("today");
  if (today && typeof MutationObserver !== "undefined") {
    new MutationObserver(refreshNextClass).observe(today, { childList: true, subtree: true, characterData: true });
  }

  refreshProfile();
  refreshOverview();
  refreshNextClass();
  window.switchStudentTab("homeTab");
})();
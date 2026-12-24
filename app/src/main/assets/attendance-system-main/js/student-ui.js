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

  let activeSummaryFilter = "all";

  const avatarSources = {
    male: "assets/images/student-mascot-male.webp",
    female: "assets/images/student-mascot.webp"
  };

  function applyAvatarAppearance(gender) {
    const selected = gender || localStorage.getItem("attendanceHubAvatarGender") || "female";
    const safeGender = selected === "male" ? "male" : "female";
    localStorage.setItem("attendanceHubAvatarGender", safeGender);
    const src = avatarSources[safeGender];
    ["heroMascot", "studentAvatar", "profileAvatar"].forEach((id) => {
      const image = $(id);
      if (image) {
        image.src = src;
        image.dataset.gender = safeGender;
      }
    });
    document.querySelectorAll("[data-avatar-gender]").forEach((button) => {
      const active = button.dataset.avatarGender === safeGender;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  document.querySelectorAll("[data-avatar-gender]").forEach((button) => {
    button.addEventListener("click", () => applyAvatarAppearance(button.dataset.avatarGender));
  });

  function refreshProfile() {
    $("attendanceSubjectSearch")?.addEventListener("input", () => applySummaryFilter(activeSummaryFilter));
  $("attendanceSubjectSort")?.addEventListener("change", () => applySummaryFilter(activeSummaryFilter));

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
    if ($("studentProfileMeta")) $("studentProfileMeta").textContent = "Student · " + sectionText;
    applyAvatarAppearance();
  }

  function refreshOverview() {
    const summary = $("summary");
    if (!summary) return;
    const cards = [...summary.querySelectorAll(".summary-card")];
    let present = 0;
    let total = 0;
    let belowTarget = 0;
    cards.forEach((card) => {
      const countText = card.querySelector(".class-count")?.textContent || "";
      const match = countText.match(/(\\d+)\\s*\\/\\s*(\\d+)/);
      if (match) { present += Number(match[1]); total += Number(match[2]); }
      const percent = Number(card.dataset.percent || card.querySelector(".attendance-badge")?.textContent?.replace("%", "") || 0);
      if (percent < 80) belowTarget += 1;
    });
    const percent = total > 0 ? Math.round((present / total) * 100) : null;
    const ring = $("overallRing");
    const percentLabel = $("overallPercent");
    const detailText = $("overallTotal");
    if (ring && percent !== null) ring.style.setProperty("--progress", percent + "%");
    if (percentLabel) percentLabel.textContent = percent === null ? "—" : percent + "%";
    if (detailText) detailText.textContent = total ? present + " / " + total + " attendance units" : "No attendance recorded yet";
    const attendanceRing = $("attendanceRing");
    const attendancePercent = $("attendancePercent");
    const attendanceUnits = $("attendanceTotalUnits");
    if (attendanceRing && percent !== null) attendanceRing.style.setProperty("--progress", percent + "%");
    if (attendancePercent) attendancePercent.textContent = percent === null ? "—" : percent + "%";
    if (attendanceUnits) attendanceUnits.textContent = total ? present + " / " + total + " attendance units" : "No attendance recorded yet";
    const riskCount = $("attendanceBelowTarget");
    if (riskCount) {
      riskCount.textContent = belowTarget ? belowTarget + " subject" + (belowTarget === 1 ? "" : "s") + " below 80%" : (cards.length ? "All subjects are at or above 80%" : "No subject totals yet");
      riskCount.classList.toggle("is-clear", cards.length > 0 && belowTarget === 0);
    }
    // Mirror existing home summary cards; no extra Firestore reads or alternate calculation.
    const detail = $("summaryDetail");
    if (detail) {
      detail.replaceChildren(...cards.map((card) => card.cloneNode(true)));
      applySummaryFilter(activeSummaryFilter);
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
    state.textContent = "Use the Present or Absent action on each class card below.";
    target.append(label, title, timeText, state);
  }

  function applySummaryFilter(filter) {
    activeSummaryFilter = filter || "all";
    const detail = $("summaryDetail");
    if (!detail) return;
    const search = ($("attendanceSubjectSearch")?.value || "").trim().toLocaleLowerCase();
    const sort = $("attendanceSubjectSort")?.value || "lowest";
    const cards = [...detail.querySelectorAll(".summary-card")];
    cards.sort((a, b) => {
      const ap = Number(a.dataset.percent || 0);
      const bp = Number(b.dataset.percent || 0);
      if (sort === "highest") return bp - ap || a.dataset.subjectKey.localeCompare(b.dataset.subjectKey);
      if (sort === "name") return a.dataset.subjectKey.localeCompare(b.dataset.subjectKey);
      return ap - bp || a.dataset.subjectKey.localeCompare(b.dataset.subjectKey);
    });
    let visibleCount = 0;
    const counts = { all: cards.length, below: 0, target: 0 };
    cards.forEach((card) => {
      const percent = Number(card.dataset.percent || 0);
      if (percent < 80) counts.below += 1; else counts.target += 1;
      const matchesFilter = activeSummaryFilter === "all" || (activeSummaryFilter === "below" && percent < 80) || (activeSummaryFilter === "target" && percent >= 80);
      const matchesSearch = (card.dataset.subjectKey || "").toLocaleLowerCase().includes(search);
      const visible = matchesFilter && matchesSearch;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
      detail.appendChild(card);
    });
    document.querySelectorAll("[data-filter-count]").forEach((count) => { count.textContent = String(counts[count.dataset.filterCount] ?? 0); });
    document.querySelectorAll("[data-summary-filter]").forEach((button) => {
      const active = button.dataset.summaryFilter === activeSummaryFilter;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const empty = $("summaryEmptyState");
    if (empty) empty.hidden = visibleCount > 0;
  }

  document.querySelectorAll("[data-summary-filter]").forEach((button) => {
      button.classList.toggle("active", button.dataset.summaryFilter === activeSummaryFilter);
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

  applyAvatarAppearance();
  refreshProfile();
  refreshOverview();
  window.switchStudentTab("homeTab");
})();
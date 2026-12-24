/* Presentation-only enhancements for Attendance Hub.
   No Firebase reads/writes and no attendance calculations are changed. */
(() => {
  "use strict";

  const body = document.body;
  const byId = (id) => document.getElementById(id);
  const heroMascot = byId("heroMascot");
  const heroSubtitle = document.querySelector(".hero-subtitle");

  // Gender changes only the artwork preference. The sun/moon theme is exclusively
  // controlled by weather-theme.js through theme-day/theme-night.
  function syncCharacterPresentation() {
    const gender = heroMascot && heroMascot.dataset.gender === "male" ? "male" : "female";
    body.dataset.look = gender;
    if (heroSubtitle) {
      heroSubtitle.textContent = gender === "male"
        ? "Keep going! You're doing great ✨"
        : "Keep moving forward! ✨";
    }
  }

  if (heroMascot) {
    syncCharacterPresentation();
    new MutationObserver(syncCharacterPresentation).observe(heroMascot, {
      attributes: true,
      attributeFilter: ["data-gender"]
    });
  }

  // Replace text glyphs with consistent inline SVG icons without external assets.
  const iconPaths = [
    "M3 11l9-8 9 8v10h-6v-6H9v6H3z",
    "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4",
    "M5 21v-8M12 21V4M19 21v-12",
    "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"
  ];
  document.querySelectorAll(".student-nav-icon").forEach((slot, index) => {
    const pathData = iconPaths[index];
    if (!pathData) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathData);
    svg.appendChild(path);
    slot.replaceChildren(svg);
  });

  // Week/day quick filter. Search text keeps every day visible so the existing
  // timetable search remains usable across the full week.
  const grid = byId("weeklyTimetable");
  const search = byId("timetableSearch");
  if (grid && grid.parentNode) {
    const chips = document.createElement("div");
    chips.className = "day-chips";
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Filter timetable by day");
    grid.parentNode.insertBefore(chips, grid);
    let selectedDay = null; // null defaults to today; -1 means the full week.

    function renderDayChips() {
      const cards = Array.from(grid.querySelectorAll(".weekly-day"));
      if (!cards.length) {
        chips.replaceChildren();
        return;
      }
      if (selectedDay === null) {
        selectedDay = cards.findIndex((card) => card.classList.contains("is-today"));
        if (selectedDay < 0) selectedDay = -1;
      }

      const labels = ["Week"].concat(cards.map((card, index) => {
        const heading = card.querySelector("h3");
        return heading ? heading.textContent.trim().slice(0, 3) : "Day " + (index + 1);
      }));

      const buttons = labels.map((label, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        const value = index === 0 ? -1 : index - 1;
        button.className = value === selectedDay ? "on" : "";
        button.setAttribute("aria-pressed", value === selectedDay ? "true" : "false");
        button.addEventListener("click", () => {
          selectedDay = value;
          renderDayChips();
        });
        return button;
      });
      chips.replaceChildren(...buttons);

      const hasSearch = Boolean(search && search.value.trim());
      cards.forEach((card, index) => {
        card.classList.toggle("day-off", !hasSearch && selectedDay >= 0 && index !== selectedDay);
      });
    }

    new MutationObserver(renderDayChips).observe(grid, {
      childList: true,
      subtree: true
    });
    if (search) search.addEventListener("input", renderDayChips);

    const todayJump = document.querySelector(".today-jump");
    if (todayJump) {
      todayJump.addEventListener("click", () => {
        const cards = Array.from(grid.querySelectorAll(".weekly-day"));
        selectedDay = cards.findIndex((card) => card.classList.contains("is-today"));
        if (selectedDay < 0) selectedDay = -1;
        renderDayChips();
      });
    }
    renderDayChips();
  }

  // 80% target helper is a read-only calculation based on the existing
  // summary total already displayed by the app. It never writes attendance.
  const unitsLabel = byId("attendanceTotalUnits");
  const summaryDetails = byId("summaryDetail");
  if (unitsLabel && summaryDetails && summaryDetails.parentNode) {
    const targetCard = document.createElement("div");
    targetCard.className = "target-card";
    const targetTitle = document.createElement("b");
    targetTitle.textContent = "Attendance target: 80%";
    const targetMessage = document.createElement("span");
    targetCard.append(targetTitle, targetMessage);
    summaryDetails.insertAdjacentElement("afterend", targetCard);

    function updateTarget() {
      const match = unitsLabel.textContent.match(/([\d,]+)\s*\/\s*([\d,]+)/);
      if (!match) {
        targetCard.hidden = true;
        return;
      }
      const present = Number(match[1].replace(/,/g, ""));
      const total = Number(match[2].replace(/,/g, ""));
      if (!Number.isFinite(present) || !Number.isFinite(total) || total <= 0) {
        targetCard.hidden = true;
        return;
      }
      targetCard.hidden = false;
      const needed = Math.max(0, Math.ceil(4 * total - 5 * present));
      targetMessage.textContent = needed
        ? "Attend the next " + needed + " units to reach 80%."
        : "You're currently on target.";
    }

    new MutationObserver(updateTarget).observe(unitsLabel, {
      childList: true,
      characterData: true,
      subtree: true
    });
    updateTarget();
  }

  // Detailed subject cards expand on tap; no extra data request is made.
  if (summaryDetails) {
    summaryDetails.addEventListener("click", (event) => {
      const card = event.target.closest(".summary-card");
      if (card) card.classList.toggle("open");
    });
  }
})();
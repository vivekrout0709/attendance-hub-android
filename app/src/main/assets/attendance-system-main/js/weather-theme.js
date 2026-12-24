/* Live local day/night theme and current weather.
   Uses Open-Meteo current conditions; no API key and no device-location permission.
   Default campus city: Bhubaneswar, Odisha. */
(() => {
  "use strict";

  const LOCATION = {
    name: "Bhubaneswar",
    latitude: 20.2961,
    longitude: 85.8245,
    timezone: "Asia/Kolkata"
  };
  const CACHE_KEY = "attendanceHub:weather:v1";
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const REFRESH_MS = 30 * 60 * 1000;
  const WEATHER_CLASSES = [
    "theme-day", "theme-night"
  ];
  const WEATHER_CODES = {
    0: ["Clear sky", "clear", "☀️", "🌙"],
    1: ["Mainly clear", "clear", "🌤️", "🌙"],
    2: ["Partly cloudy", "partly-cloudy", "⛅", "☁️"],
    3: ["Overcast", "cloudy", "☁️", "☁️"],
    45: ["Fog", "fog", "🌫️", "🌫️"],
    48: ["Depositing rime fog", "fog", "🌫️", "🌫️"],
    51: ["Light drizzle", "drizzle", "🌦️", "🌧️"],
    53: ["Drizzle", "drizzle", "🌦️", "🌧️"],
    55: ["Dense drizzle", "drizzle", "🌧️", "🌧️"],
    56: ["Freezing drizzle", "drizzle", "🌧️", "🌧️"],
    57: ["Heavy freezing drizzle", "drizzle", "🌧️", "🌧️"],
    61: ["Light rain", "rain", "🌦️", "🌧️"],
    63: ["Rain", "rain", "🌧️", "🌧️"],
    65: ["Heavy rain", "rain", "🌧️", "🌧️"],
    66: ["Freezing rain", "rain", "🌧️", "🌧️"],
    67: ["Heavy freezing rain", "rain", "🌧️", "🌧️"],
    71: ["Light snow", "snow", "🌨️", "🌨️"],
    73: ["Snow", "snow", "🌨️", "🌨️"],
    75: ["Heavy snow", "snow", "❄️", "❄️"],
    77: ["Snow grains", "snow", "❄️", "❄️"],
    80: ["Rain showers", "rain", "🌦️", "🌧️"],
    81: ["Rain showers", "rain", "🌧️", "🌧️"],
    82: ["Heavy rain showers", "rain", "🌧️", "🌧️"],
    85: ["Snow showers", "snow", "🌨️", "🌨️"],
    86: ["Heavy snow showers", "snow", "❄️", "❄️"],
    95: ["Thunderstorm", "storm", "⛈️", "⛈️"],
    96: ["Thunderstorm with hail", "storm", "⛈️", "⛈️"],
    99: ["Heavy thunderstorm with hail", "storm", "⛈️", "⛈️"]
  };

  const $ = (id) => document.getElementById(id);
  const root = document.body;
  let refreshTimer = null;

  function setTimeTheme(isDay) {
    root.classList.toggle("theme-day", isDay);
    root.classList.toggle("theme-night", !isDay);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isDay ? "#171a3b" : "#090b23");
  }

  function updateWeatherView(weather, isCached) {
    if (!weather || typeof weather !== "object") return;
    const isDay = Number(weather.is_day) === 1;
    const code = Number(weather.weather_code);
    const mapped = WEATHER_CODES[code] || ["Current conditions", "cloudy", "☁️", "☁️"];
    const condition = mapped[0];
    const category = mapped[1];
    const icon = isDay ? mapped[2] : mapped[3];
    const temperature = Number(weather.temperature_2m);
    const tempText = Number.isFinite(temperature) ? Math.round(temperature) + "°C" : "--°C";

    WEATHER_CLASSES.forEach((name) => root.classList.remove(name));
    setTimeTheme(isDay);
    root.dataset.weather = category;
    root.dataset.weatherCode = String(code);

    if ($("hubWeatherIcon")) $("hubWeatherIcon").textContent = icon;
    if ($("hubWeatherTemperature")) $("hubWeatherTemperature").textContent = tempText;
    if ($("hubWeatherCondition")) {
      $("hubWeatherCondition").textContent = condition + (isCached ? " · saved" : "");
    }
    if ($("hubWeatherPlace")) $("hubWeatherPlace").textContent = LOCATION.name;
    const strip = $("hubWeatherStrip");
    if (strip) {
      strip.setAttribute("title",
        condition + " in " + LOCATION.name +
        (Number.isFinite(temperature) ? ", " + tempText : "") +
        (Number.isFinite(Number(weather.relative_humidity_2m)) ? ", humidity " + Math.round(Number(weather.relative_humidity_2m)) + "%" : "") +
        (Number.isFinite(Number(weather.wind_speed_10m)) ? ", wind " + Math.round(Number(weather.wind_speed_10m)) + " km/h" : "")
      );
    }
  }

  function fallbackTheme() {
    const hour = new Date().getHours();
    const isDay = hour >= 6 && hour < 18;
    setTimeTheme(isDay);
    root.dataset.weather = "clear";
    if ($("hubWeatherIcon")) $("hubWeatherIcon").textContent = isDay ? "☀️" : "🌙";
    if ($("hubWeatherTemperature")) $("hubWeatherTemperature").textContent = "--°C";
    if ($("hubWeatherCondition")) $("hubWeatherCondition").textContent = "Weather unavailable";
    if ($("hubWeatherPlace")) $("hubWeatherPlace").textContent = LOCATION.name;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.savedAt || !parsed.current) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function loadWeather() {
    const cached = readCache();
    if (cached && Date.now() - cached.savedAt < CACHE_TTL_MS) {
      updateWeatherView(cached.current, true);
    }

    const params = new URLSearchParams({
      latitude: String(LOCATION.latitude),
      longitude: String(LOCATION.longitude),
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,weather_code,cloud_cover,wind_speed_10m",
      daily: "sunrise,sunset",
      timezone: LOCATION.timezone,
      forecast_days: "1"
    });
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 9000);

    try {
      const response = await fetch("https://api.open-meteo.com/v1/forecast?" + params.toString(), {
        method: "GET",
        signal: controller.signal,
        headers: { "Accept": "application/json" },
        cache: "no-store"
      });
      if (!response.ok) throw new Error("Weather service returned " + response.status);
      const payload = await response.json();
      if (!payload || !payload.current || typeof payload.current.is_day === "undefined") {
        throw new Error("Weather response did not include current conditions");
      }
      const saved = { savedAt: Date.now(), current: payload.current };
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(saved)); } catch (_) {}
      updateWeatherView(payload.current, false);
    } catch (error) {
      if (cached && cached.current) {
        updateWeatherView(cached.current, true);
      } else {
        fallbackTheme();
      }
      console.warn("Attendance Hub weather unavailable; using saved/local theme.", error);
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function scheduleRefresh() {
    if (refreshTimer) window.clearInterval(refreshTimer);
    refreshTimer = window.setInterval(loadWeather, REFRESH_MS);
  }

  fallbackTheme();
  loadWeather();
  scheduleRefresh();

  window.addEventListener("online", loadWeather);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadWeather();
  });

  // Exposed only for diagnostics/manual refresh from the browser console.
  window.refreshAttendanceHubWeather = loadWeather;
})();
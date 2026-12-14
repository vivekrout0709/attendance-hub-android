// The Android package is already installed as a native app.
// Keep the web UI free of duplicate browser-install prompts and service-worker registration.
(() => {
  const installButton = document.getElementById("installAppButton");
  if (installButton) installButton.hidden = true;
})();

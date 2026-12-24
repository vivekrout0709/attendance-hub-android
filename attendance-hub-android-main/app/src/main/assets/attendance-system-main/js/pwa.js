(() => {
  const installButton = document.getElementById("installAppButton");
  let installPrompt = null;
  const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch((error) => {
        console.warn("App offline shell could not be registered:", error);
      });
    });
  }

  if (!installButton) return;
  if (isStandalone()) {
    installButton.hidden = true;
    return;
  }
  installButton.hidden = false;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.textContent = "＋ Install app";
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    installButton.hidden = true;
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) {
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      alert(isIOS
        ? "To install: tap the Share button in Safari, then choose ‘Add to Home Screen’."
        : "To install: open your browser menu and choose ‘Install app’ or ‘Add to Home screen’. If that option is missing, open this site over HTTPS and try again.");
      return;
    }
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
  });
})();

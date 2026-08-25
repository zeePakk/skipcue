(() => {
  "use strict";

  const language = new URLSearchParams(window.location.search).get("lang") === "ru" ? "ru" : "en";
  document.documentElement.lang = language;

  for (const element of document.querySelectorAll("[data-en][data-ru]")) {
    element.textContent = element.dataset[language];
  }
})();

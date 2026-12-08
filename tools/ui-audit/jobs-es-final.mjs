export default [
  { name: "es3-cards", command: "mcq-tracker:open-cards", viewType: "question-tracker-cards", placement: "main", width: 1280, height: 800, theme: "light", expectClass: ".qt-cards" },
  { name: "es3-cards", command: "mcq-tracker:open-cards", viewType: "question-tracker-cards", placement: "main", width: 390, height: 844, theme: "light", expectClass: ".qt-cards" },
  { name: "es3-insights", viewType: "question-tracker-insights", placement: "main", width: 1280, height: 800, theme: "light", wait: 1200, script: "(() => { const p = app.plugins.getPlugin('mcq-tracker'); p.activateInsights(); return true; })()", scriptWait: 1500, expectClass: ".qt-ins" },
  { name: "es3-insights", viewType: "question-tracker-insights", placement: "main", width: 390, height: 844, theme: "light", wait: 1200, script: "(() => { const p = app.plugins.getPlugin('mcq-tracker'); p.activateInsights(); return true; })()", scriptWait: 1500, expectClass: ".qt-ins" },
  { name: "es3-welcome", command: "mcq-tracker:open-welcome", width: 1280, height: 800, theme: "light" },
  { name: "es3-welcome", command: "mcq-tracker:open-welcome", width: 390, height: 844, theme: "light" },
];

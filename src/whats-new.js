"use strict";
/*
 * Bundled release notes and per-device "already seen" state. No network, no vault notes.
 *
 * Written for the person who just updated: each release lists only what is new
 * or what was fixed. Never tests, checks, verification, screenshots, numbers or
 * reasons — the release note in `docs/release-notes/` keeps the evidence for
 * anyone who wants it, and `tests/whats-new.test.js` fails on that vocabulary
 * so the popup cannot drift back into process notes.
 */
const { loadWelcomeState } = require("./welcome");
const { formatLongDate } = require("./date-format");
const { t } = require("./strings");

const WHATS_NEW_STORAGE_KEY = "mcqTrackerWhatsNew";

const RELEASES = [
  {
    version: "1.310.6",
    date: "2026-12-16",
    titleKey: "release-notes_1_310_6_title",
    bulletKeys: ["release-notes_1_310_6_b1", "release-notes_1_310_6_b2", "release-notes_1_310_6_b3"],
  },
  {
    version: "1.310.5",
    date: "2026-12-10",
    titleKey: "release-notes_1_310_5_title",
    bulletKeys: ["release-notes_1_310_5_b1", "release-notes_1_310_5_b2", "release-notes_1_310_5_b3"],
  },
  {
    version: "1.310.4",
    date: "2026-12-09",
    titleKey: "release-notes_1_310_4_title",
    bulletKeys: ["release-notes_1_310_4_b1", "release-notes_1_310_4_b2", "release-notes_1_310_4_b3"],
  },
  {
    version: "1.310.3",
    date: "2026-12-09",
    titleKey: "release-notes_1_310_3_title",
    bulletKeys: ["release-notes_1_310_3_b1", "release-notes_1_310_3_b2", "release-notes_1_310_3_b3"],
  },
  {
    version: "1.310.2",
    date: "2026-12-09",
    titleKey: "release-notes_1_310_2_title",
    bulletKeys: ["release-notes_1_310_2_b1", "release-notes_1_310_2_b2", "release-notes_1_310_2_b3"],
  },
  {
    version: "1.310.1",
    date: "2026-12-08",
    titleKey: "release-notes_1_310_1_title",
    bulletKeys: ["release-notes_1_310_1_b1", "release-notes_1_310_1_b2", "release-notes_1_310_1_b3"],
  },
  {
    version: "1.310.0",
    date: "2026-12-08",
    titleKey: "release-notes_1_310_0_title",
    bulletKeys: ["release-notes_1_310_0_b1", "release-notes_1_310_0_b2", "release-notes_1_310_0_b3"],
  },
  {
    version: "1.309.2",
    date: "2026-12-07",
    titleKey: "release-notes_1_309_2_title",
    bulletKeys: ["release-notes_1_309_2_b1", "release-notes_1_309_2_b2", "release-notes_1_309_2_b3"],
  },
  {
    version: "1.309.1",
    date: "2026-12-06",
    titleKey: "release-notes_1_309_1_title",
    bulletKeys: ["release-notes_1_309_1_b1", "release-notes_1_309_1_b2", "release-notes_1_309_1_b3"],
  },
  {
    version: "1.309.0",
    date: "2026-12-06",
    titleKey: "release-notes_1_309_0_title",
    bulletKeys: ["release-notes_1_309_0_b1", "release-notes_1_309_0_b2", "release-notes_1_309_0_b3", "release-notes_1_309_0_b4", "release-notes_1_309_0_b5"],
  },
  {
    version: "1.308.13",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_13_title",
    bulletKeys: ["release-notes_1_308_13_b1", "release-notes_1_308_13_b2", "release-notes_1_308_13_b3", "release-notes_1_308_13_b4"],
  },
  {
    version: "1.308.12",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_12_title",
    bulletKeys: ["release-notes_1_308_12_b1"],
  },
  {
    version: "1.308.11",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_11_title",
    bulletKeys: ["release-notes_1_308_11_b1", "release-notes_1_308_11_b2", "release-notes_1_308_11_b3"],
  },
  {
    version: "1.308.10",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_10_title",
    bulletKeys: ["release-notes_1_308_10_b1", "release-notes_1_308_10_b2"],
  },
  {
    version: "1.308.8",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_8_title",
    bulletKeys: ["release-notes_1_308_8_b1", "release-notes_1_308_8_b2", "release-notes_1_308_8_b3", "release-notes_1_308_8_b4"],
  },
  {
    version: "1.308.7",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_7_title",
    bulletKeys: ["release-notes_1_308_7_b1", "release-notes_1_308_7_b2", "release-notes_1_308_7_b3"],
  },
  {
    version: "1.308.6",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_6_title",
    bulletKeys: ["release-notes_1_308_6_b1", "release-notes_1_308_6_b2", "release-notes_1_308_6_b3"],
  },
  {
    version: "1.308.5",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_5_title",
    bulletKeys: ["release-notes_1_308_5_b1", "release-notes_1_308_5_b2", "release-notes_1_308_5_b3", "release-notes_1_308_5_b4"],
  },
  {
    version: "1.308.4",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_4_title",
    bulletKeys: ["release-notes_1_308_4_b1", "release-notes_1_308_4_b2", "release-notes_1_308_4_b3", "release-notes_1_308_4_b4"],
  },
  {
    version: "1.308.3",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_3_title",
    bulletKeys: ["release-notes_1_308_3_b1", "release-notes_1_308_3_b2", "release-notes_1_308_3_b3"],
  },
  {
    version: "1.308.2",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_2_title",
    bulletKeys: ["release-notes_1_308_2_b1", "release-notes_1_308_2_b2", "release-notes_1_308_2_b3"],
  },
  {
    version: "1.308.1",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_1_title",
    bulletKeys: ["release-notes_1_308_1_b1", "release-notes_1_308_1_b2", "release-notes_1_308_1_b3"],
  },
  {
    version: "1.308.0",
    date: "2026-12-06",
    titleKey: "release-notes_1_308_0_title",
    bulletKeys: ["release-notes_1_308_0_b1", "release-notes_1_308_0_b2", "release-notes_1_308_0_b3", "release-notes_1_308_0_b4"],
  },
  {
    version: "1.307.45",
    date: "2026-12-04",
    titleKey: "release-notes_1_307_45_title",
    bulletKeys: ["release-notes_1_307_45_b1", "release-notes_1_307_45_b2", "release-notes_1_307_45_b3", "release-notes_1_307_45_b4"],
  },
  {
    version: "1.307.44",
    date: "2026-12-04",
    titleKey: "release-notes_1_307_44_title",
    bulletKeys: ["release-notes_1_307_44_b1"],
  },
  {
    version: "1.307.43",
    date: "2026-12-03",
    titleKey: "release-notes_1_307_43_title",
    bulletKeys: ["release-notes_1_307_43_b1", "release-notes_1_307_43_b2", "release-notes_1_307_43_b3", "release-notes_1_307_43_b4"],
  },
  {
    version: "1.307.41",
    date: "2026-12-03",
    titleKey: "release-notes_1_307_41_title",
    bulletKeys: ["release-notes_1_307_41_b1", "release-notes_1_307_41_b2", "release-notes_1_307_41_b3"],
  },
  {
    version: "1.307.40",
    date: "2026-11-29",
    titleKey: "release-notes_1_307_40_title",
    bulletKeys: ["release-notes_1_307_40_b1", "release-notes_1_307_40_b2", "release-notes_1_307_40_b3"],
  },
  {
    version: "1.307.39",
    date: "2026-11-29",
    titleKey: "release-notes_1_307_39_title",
    bulletKeys: ["release-notes_1_307_39_b1", "release-notes_1_307_39_b2", "release-notes_1_307_39_b3", "release-notes_1_307_39_b4"],
  },
  {
    version: "1.307.38",
    date: "2026-11-29",
    titleKey: "release-notes_1_307_38_title",
    bulletKeys: ["release-notes_1_307_38_b1", "release-notes_1_307_38_b2", "release-notes_1_307_38_b3"],
  },
  {
    version: "1.307.37",
    date: "2026-11-29",
    titleKey: "release-notes_1_307_37_title",
    bulletKeys: ["release-notes_1_307_37_b1", "release-notes_1_307_37_b2", "release-notes_1_307_37_b3"],
  },
  {
    version: "1.307.36",
    date: "2026-11-25",
    titleKey: "release-notes_1_307_36_title",
    bulletKeys: ["release-notes_1_307_36_b1", "release-notes_1_307_36_b2", "release-notes_1_307_36_b3"],
  },
  {
    version: "1.307.35",
    date: "2026-11-24",
    titleKey: "release-notes_1_307_35_title",
    bulletKeys: ["release-notes_1_307_35_b1", "release-notes_1_307_35_b2", "release-notes_1_307_35_b3"],
  },
  {
    version: "1.307.34",
    date: "2026-11-23",
    titleKey: "release-notes_1_307_34_title",
    bulletKeys: ["release-notes_1_307_34_b1", "release-notes_1_307_34_b2", "release-notes_1_307_34_b3"],
  },
  {
    version: "1.307.14",
    date: "2026-11-16",
    titleKey: "release-notes_1_307_14_title",
    bulletKeys: ["release-notes_1_307_14_b1", "release-notes_1_307_14_b2", "release-notes_1_307_14_b3"],
  },
  {
    version: "1.307.13",
    date: "2026-11-16",
    titleKey: "release-notes_1_307_13_title",
    bulletKeys: ["release-notes_1_307_13_b1", "release-notes_1_307_13_b2", "release-notes_1_307_13_b3"],
  },
  {
    version: "1.307.12",
    date: "2026-11-16",
    titleKey: "release-notes_1_307_12_title",
    bulletKeys: ["release-notes_1_307_12_b1", "release-notes_1_307_12_b2", "release-notes_1_307_12_b3", "release-notes_1_307_12_b4"],
  },
  {
    version: "1.307.11",
    date: "2026-11-16",
    titleKey: "release-notes_1_307_11_title",
    bulletKeys: ["release-notes_1_307_11_b1", "release-notes_1_307_11_b2", "release-notes_1_307_11_b3", "release-notes_1_307_11_b4"],
  },
];;

/**
 * One release with its title and bullets in the active language. The keys are
 * the literals in RELEASES above; strings.js throws on a missing one, and
 * tests/whats-new.test.js fails when a release has no Spanish text.
 */
function localizedRelease(release) {
  if (!release) return null;
  return {
    version: release.version,
    title: t(release.titleKey), // i18n-allow-dynamic: titleKey is a literal in RELEASES
    date: formatLongDate(release.date),
    bullets: release.bulletKeys.map((key) => t(key)), // i18n-allow-dynamic: bulletKeys are literals in RELEASES
  };
}

function cleanVersion(value) {
  const text = String(value || "")
    .trim()
    .replace(/^v/i, "");
  return /^\d+\.\d+\.\d+$/.test(text) ? text : "";
}

function normalizeWhatsNewState(value) {
  let src = value;
  if (typeof src === "string") {
    try {
      src = JSON.parse(src);
    } catch (e) {
      src = null;
    }
  }
  if (!src || typeof src !== "object") return { seenVersion: "", seenAt: "" };
  return {
    seenVersion: cleanVersion(src.seenVersion),
    seenAt: typeof src.seenAt === "string" ? src.seenAt : "",
  };
}

function releaseFor(version) {
  const wanted = cleanVersion(version);
  if (!wanted) return null;
  return RELEASES.find((release) => release.version === wanted) || null;
}

function latestRelease() {
  return RELEASES[0] || null;
}

function loadWhatsNewState(app) {
  try {
    const raw = app && app.loadLocalStorage ? app.loadLocalStorage(WHATS_NEW_STORAGE_KEY) : null;
    return normalizeWhatsNewState(raw);
  } catch (e) {
    return normalizeWhatsNewState(null);
  }
}

function saveWhatsNewState(app, state) {
  if (!app || !app.saveLocalStorage) return;
  try {
    app.saveLocalStorage(WHATS_NEW_STORAGE_KEY, normalizeWhatsNewState(state));
  } catch (e) {
    // Storage can be unavailable in a restricted workspace; the popup still works for this run.
  }
}

/**
 * An update shows once. A first install does not: the Start here note owns onboarding.
 * Existing installs already carry a welcome version, which acts as the first baseline.
 */
function whatsNewShouldShow(app, version) {
  const current = cleanVersion(version);
  if (!releaseFor(current)) return false;
  const seen = loadWhatsNewState(app).seenVersion || cleanVersion(loadWelcomeState(app).seenVersion);
  return !!seen && seen !== current;
}

function markWhatsNewSeen(app, version) {
  const current = cleanVersion(version);
  if (!current) return loadWhatsNewState(app);
  const state = { seenVersion: current, seenAt: new Date().toISOString() };
  saveWhatsNewState(app, state);
  return state;
}

module.exports = {
  RELEASES,
  WHATS_NEW_STORAGE_KEY,
  cleanVersion,
  latestRelease,
  localizedRelease,
  loadWhatsNewState,
  markWhatsNewSeen,
  normalizeWhatsNewState,
  releaseFor,
  saveWhatsNewState,
  whatsNewShouldShow,
};

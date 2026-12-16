"use strict";
const { Notice, SecretComponent, Setting } = require("obsidian");
const { localDate, str } = require("./util");
const { DEFAULT_SM2, normalizeSm2 } = require("./sm2");
const { deckSummary, effectiveScheduler, normalizeDeckIntervals } = require("./cards");
const { CARD_GENERATOR_STYLES, normalizeCardGenerator } = require("./card-generator");
const { normalizeAutoAnki } = require("./auto-anki");
const { normalizeText2Anki } = require("./text2anki");
const { renderSettingsTabs } = require("./settings-ui");
const { COUCHDB_PASSWORD_SECRET, normalizeCouchDb } = require("./couchdb-sync");
const { hasSecretStorage, selectPasswordSecret, storeSecretValue } = require("./secret-keys");
const { t, tp } = require("./strings");

const CARDS_TABS = [
  { id: "decks", get label() { return t("cards-settings_0186"); }, icon: "layers" },
  { id: "review", get label() { return t("cards-settings_0187"); }, icon: "repeat" },
  { id: "sync", get label() { return t("cards-settings_0188"); }, icon: "refresh-cw" },
  { id: "about", get label() { return t("cards-settings_0189"); }, icon: "info" },
];

function renderCardsSettings(containerEl, plugin, redisplay, activeTab, setTab) {
  const current = CARDS_TABS.some((field) => field.id === activeTab) ? activeTab : "decks";
  renderSettingsTabs(
    containerEl,
    CARDS_TABS,
    current,
    (id) => (typeof setTab === "function" ? setTab(id) : redisplay()),
    { className: "qt-settings-tabs", tabClass: "qt-settings-tab" }
  );
  const section = containerEl.createDiv({ cls: "qt-settings-section" });
  if (!plugin.cardsEnabled()) {
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("cards-settings_0190"),
    });
  }
  if (current === "review") return renderReview(section, plugin, redisplay);
  if (current === "sync") return renderSync(section, plugin);
  if (current === "about") return renderAbout(section, plugin);
  renderDecks(section, plugin, redisplay);
}

function deckNames(plugin) {
  return plugin.cardDecks().map((d) => d.name);
}

function renderDecks(containerEl, plugin, redisplay) {
  const st = plugin.settings.cards;
  const decks = deckSummary(plugin.getCards(), plugin.settings, localDate());

  new Setting(containerEl).setName(t("cards-settings_0033")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0191"),
  });

  new Setting(containerEl)
    .setName(t("cards-settings_0034"))
    .setDesc(t("cards-settings_0035"))
    .addButton((b) => b.setButtonText(t("cards-settings_0036")).onClick(() => plugin.openCardImport()));

  new Setting(containerEl)
    .setName(t("cards-settings_0037"))
    .setDesc(t("cards-settings_0038"))
    .addButton((b) => b.setButtonText(t("cards-settings_0039")).onClick(() => plugin.openCardExport()));

  new Setting(containerEl)
    .setName(t("cards-settings_0040"))
    .setDesc(t("cards-settings_0041"))
    .addDropdown((d) => {
      const names = [...new Set([...deckNames(plugin), str(st.defaultDeck).trim()].filter(Boolean))];
      d.addOption("", t("cards-settings_0001"));
      for (const name of names) d.addOption(name, name);
      d.setValue(st.defaultDeck || "").onChange(async (v) => {
        st.defaultDeck = v;
        await plugin.save();
        redisplay();
      });
    });

  new Setting(containerEl)
    .setName(t("cards-settings_0042"))
    .setDesc(t("cards-settings_0043"))
    .addText((field) =>
      field.setPlaceholder(t("cards-settings_0044")).setValue(st.newCardFolder).onChange(async (v) => {
        st.newCardFolder = str(v).trim().replace(/^\/+|\/+$/g, "");
        await plugin.save();
      })
    );

  new Setting(containerEl).setName(t("cards-settings_0045")).setHeading();
  const plain = st.plainMarkdown;
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0192"),
  });
  new Setting(containerEl)
    .setName(t("cards-settings_0046"))
    .setDesc(t("cards-settings_0047"))
    .addToggle((field) =>
      field.setValue(plain.enabled === true).onChange(async (v) => {
        plain.enabled = v;
        await plugin.save();
        await plugin.refreshPlainCards({ refresh: true });
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0048"))
    .setDesc(t("cards-settings_0049"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0050"))
        .setValue(plain.folder || "")
        .onChange(async (v) => {
          plain.folder = str(v).trim().replace(/^\/+|\/+$/g, "");
          await plugin.save();
          if (plain.enabled) await plugin.refreshPlainCards({ refresh: true });
        })
    )
    .addButton((b) =>
      b.setButtonText(t("cards-settings_0051")).onClick(async () => {
        const n = await plugin.refreshPlainCards({ refresh: true });
        new Notice(n ? tp("cards-settings_0211", n) : t("cards-settings_0212"));
      })
    );

  if (!decks.length) {
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: t("cards-settings_0193"),
    });
  }

  for (const deck of decks) {
    const configured = (st.decks || []).find((d) => d.name.toLowerCase() === deck.name.toLowerCase());
    const bits = [tp("cards-settings_0213", deck.total), tp("cards-settings_0214", deck.due), tp("cards-settings_0215", deck.fresh)];
    if (deck.course) bits.push(deck.course);
    const s = new Setting(containerEl).setName(deck.name).setDesc(bits.join(" · "));
    s.addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0052"))
        .setValue(deck.folder || "")
        .onChange(async (v) => {
          const cfg = ensureDeck(st, deck.name);
          cfg.folder = str(v).trim().replace(/^\/+|\/+$/g, "");
          await plugin.save();
        })
    );
    s.addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0053"))
        .setValue(deck.course || "")
        .onChange(async (v) => {
          const cfg = ensureDeck(st, deck.name);
          cfg.course = str(v).trim();
          await plugin.save();
        })
    );
    s.addDropdown((d) =>
      d
        .addOption("", t("cards-settings_0002"))
        .addOption("flip", t("cards-settings_0003"))
        .addOption("type", t("cards-settings_0004"))
        .addOption("speak", t("cards-settings_0005"))
        .addOption("auto", t("cards-settings_0006"))
        .setValue((configured && configured.answerMode) || "")
        .onChange(async (v) => {
          const cfg = ensureDeck(st, deck.name);
          cfg.answerMode = v;
          await plugin.save();
        })
    );
    s.addDropdown((d) =>
      d
        .addOption("", t("cards-settings_0007"))
        .addOption("strict", t("cards-settings_0008"))
        .addOption("standard", t("cards-settings_0009"))
        .addOption("lenient", t("cards-settings_0010"))
        .setValue((configured && configured.gradingStrictness) || "")
        .onChange(async (v) => {
          const cfg = ensureDeck(st, deck.name);
          cfg.gradingStrictness = v;
          await plugin.save();
        })
    );
    s.addDropdown((d) =>
      d
        .addOption("", t("cards-settings_0011"))
        .addOption("ladder", t("cards-settings_0012"))
        .addOption("sm2", t("cards-settings_0013"))
        .addOption("fsrs", t("cards-settings_0014"))
        .setValue((configured && configured.scheduler) || "")
        .onChange(async (v) => {
          const cfg = ensureDeck(st, deck.name);
          cfg.scheduler = v;
          await plugin.save();
          redisplay();
        })
    );
    const effective = effectiveScheduler(plugin.settings, deck.name);
    if (effective === "ladder") {
      const timing = new Setting(containerEl)
        .setName(t("cards-settings_0204", { name: deck.name }))
        .setDesc(t("cards-settings_0054"))
        .addText((field) =>
          field
            .setPlaceholder((plugin.settings.intervals || [1, 3, 7, 21, 60]).join(", "))
            .setValue(configured && configured.intervals && configured.intervals.length ? configured.intervals.join(", ") : "")
            .onChange(async (v) => {
              const cfg = ensureDeck(st, deck.name);
              cfg.intervals = normalizeDeckIntervals(v);
              await plugin.save();
            })
        );
      timing.settingEl.addClass("qt-deck-timing");
    } else if (effective === "fsrs") {
      new Setting(containerEl)
        .setName(t("cards-settings_0205", { name: deck.name }))
        .setDesc(t("cards-settings_0055"))
        .addDropdown((d) =>
          d
            .addOption("", t("cards-settings_0015"))
            .addOption("0.85", "85%")
            .addOption("0.9", "90%")
            .addOption("0.95", "95%")
            .setValue(configured && configured.fsrsRetention ? String(configured.fsrsRetention) : "")
            .onChange(async (v) => {
              const cfg = ensureDeck(st, deck.name);
              cfg.fsrsRetention = v === "" ? 0 : Number(v);
              await plugin.save();
            })
        );
    } else if (effective === "sm2") {
      new Setting(containerEl)
        .setName(t("cards-settings_0206", { name: deck.name }))
        .setDesc(t("cards-settings_0056"))
        .addText((field) =>
          field
            .setPlaceholder("2.5, 4, 1.2, 1.3")
            .setValue(sm2TimingText(configured && configured.sm2))
            .onChange(async (v) => {
              const cfg = ensureDeck(st, deck.name);
              cfg.sm2 = parseSm2Timing(v, cfg.sm2);
              await plugin.save();
            })
        );
    }
    if (configured) {
      s.addButton((b) =>
        b
          .setButtonText(t("cards-settings_0057"))
          .setWarning()
          .onClick(async () => {
            st.decks = (st.decks || []).filter((d) => d.name.toLowerCase() !== deck.name.toLowerCase());
            if (st.defaultDeck.toLowerCase() === deck.name.toLowerCase()) st.defaultDeck = "";
            await plugin.save();
            redisplay();
          })
      );
    } else {
      s.addButton((b) =>
        b.setButtonText(t("cards-settings_0058")).onClick(async () => {
          ensureDeck(st, deck.name);
          await plugin.save();
          redisplay();
        })
      );
    }
  }

  new Setting(containerEl).setName(t("cards-settings_0059")).setHeading();
  let name = "";
  let folder = "";
  let course = "";
  new Setting(containerEl)
    .setName(t("cards-settings_0060"))
    .setDesc(t("cards-settings_0061"))
    .addText((field) => field.setPlaceholder(t("cards-settings_0062")).onChange((v) => (name = v)))
    .addText((field) => field.setPlaceholder(t("cards-settings_0063")).onChange((v) => (folder = v)))
    .addText((field) => field.setPlaceholder(t("cards-settings_0064")).onChange((v) => (course = v)))
    .addButton((b) =>
      b.setButtonText(t("cards-settings_0065")).onClick(async () => {
        const n = str(name).trim();
        if (!n) return new Notice(t("cards-settings_0066"));
        const cfg = ensureDeck(st, n);
        if (str(folder).trim()) cfg.folder = str(folder).trim().replace(/^\/+|\/+$/g, "");
        if (str(course).trim()) cfg.course = str(course).trim();
        if (!st.defaultDeck) st.defaultDeck = n;
        await plugin.save();
        redisplay();
      })
    );

  const anki = st.ankiConnect;
  const excalidraw = anki.excalidraw && typeof anki.excalidraw === "object" ? anki.excalidraw : (anki.excalidraw = { enabled: false, folder: "" });
  new Setting(containerEl).setName(t("cards-settings_0067")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0194"),
  });
  new Setting(containerEl)
    .setName(t("cards-settings_0068"))
    .setDesc(t("cards-settings_0069"))
    .addButton((b) => b.setButtonText(t("cards-settings_0070")).onClick(() => plugin.openAnkiWebSearch()));
  new Setting(containerEl)
    .setName(t("cards-settings_0071"))
    .setDesc(t("cards-settings_0072"))
    .addToggle((field) =>
      field.setValue(anki.enabled === true).onChange(async (v) => {
        anki.enabled = v;
        await plugin.save();
        redisplay();
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0073"))
    .setDesc(t("cards-settings_0074"))
    .addText((field) =>
      field.setValue(anki.url || "http://127.0.0.1:8765").onChange(async (v) => {
        anki.url = str(v).trim();
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0075"))
    .setDesc(t("cards-settings_0076"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0077"))
        .setValue(anki.deck || "")
        .onChange(async (v) => {
          anki.deck = str(v).trim();
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0078"))
    .setDesc(t("cards-settings_0079"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0080"))
        .setValue(anki.vaultTags || "")
        .onChange(async (v) => {
          anki.vaultTags = str(v).trim();
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0081"))
    .setDesc(t("cards-settings_0082"))
    .addToggle((field) =>
      field.setValue(anki.backlinks === true).onChange(async (v) => {
        anki.backlinks = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0083"))
    .setDesc(t("cards-settings_0084"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0085"))
        .setValue(anki.excludeTags || "")
        .onChange(async (v) => {
          anki.excludeTags = str(v).trim();
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0086"))
    .setDesc(t("cards-settings_0087"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0088"))
        .setValue(anki.excludeDecks || "")
        .onChange(async (v) => {
          anki.excludeDecks = str(v).trim();
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0089"))
    .setDesc(t("cards-settings_0090"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0091"))
        .setValue(anki.excludeFolders || "")
        .onChange(async (v) => {
          anki.excludeFolders = str(v).trim();
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0092"))
    .setDesc(t("cards-settings_0093"))
    .addText((field) =>
      field
        .setPlaceholder("e.g. %%[^%]*%%")
        .setValue(anki.omitRegex || "")
        .onChange(async (v) => {
          anki.omitRegex = str(v).trim();
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0094"))
    .setDesc(t("cards-settings_0095"))
    .addToggle((field) =>
      field.setValue(excalidraw.enabled === true).onChange(async (v) => {
        excalidraw.enabled = v;
        await plugin.save();
        redisplay();
      })
    );
  if (excalidraw.enabled === true) {
    new Setting(containerEl)
      .setName(t("cards-settings_0096"))
      .setDesc(t("cards-settings_0097"))
      .addText((field) =>
        field
          .setPlaceholder(t("cards-settings_0098"))
          .setValue(excalidraw.folder || "")
          .onChange(async (v) => {
            excalidraw.folder = str(v).trim().replace(/^\/+|\/+$/g, "");
            await plugin.save();
          })
      );
  }
  new Setting(containerEl)
    .setName(t("cards-settings_0099"))
    .setDesc(t("cards-settings_0100"))
    .addToggle((field) =>
      field.setValue(anki.clearMissing === true).onChange(async (v) => {
        anki.clearMissing = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0101"))
    .setDesc(t("cards-settings_0102"))
    .addToggle((field) =>
      field.setValue(anki.deleteMissing === true).onChange(async (v) => {
        anki.deleteMissing = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0103"))
    .setDesc(t("cards-settings_0104"))
    .addToggle((field) =>
      field.setValue(anki.folderDecks === true).onChange(async (v) => {
        anki.folderDecks = v;
        await plugin.save();
      })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0105"))
    .setDesc(t("cards-settings_0106"))
    .addDropdown((d) =>
      d
        .addOption("two-way", t("cards-settings_0016"))
        .addOption("obsidian", t("cards-settings_0017"))
        .setValue(anki.contentAuthority || "two-way")
        .onChange(async (v) => {
          anki.contentAuthority = v === "obsidian" ? "obsidian" : "two-way";
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0107"))
    .setDesc(t("cards-settings_0108"))
    .addDropdown((d) =>
      d
        .addOption("report", t("cards-settings_0018"))
        .addOption("local", t("cards-settings_0019"))
        .addOption("anki", t("cards-settings_0020"))
        .setValue(anki.conflict || "report")
        .onChange(async (v) => {
          anki.conflict = v;
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0109"))
    .setDesc(t("cards-settings_0110"))
    .addButton((b) => b.setButtonText(t("cards-settings_0111")).onClick(() => plugin.openAnkiConnectPush({ sync: true })))
    .addButton((b) => b.setButtonText(t("cards-settings_0112")).onClick(() => plugin.openAnkiConnectPush()))
    .addButton((b) => b.setButtonText(t("cards-settings_0113")).onClick(() => plugin.openAnkiConnectPush({ vaultWide: true })));
}

function sm2TimingText(value) {
  const opts = normalizeSm2(value);
  const defaults = normalizeSm2(DEFAULT_SM2);
  if (JSON.stringify(opts) === JSON.stringify(defaults)) return "";
  return [opts.startingEase, opts.easyInterval, opts.hardMultiplier, opts.easyBonus].join(", ");
}

function parseSm2Timing(text, current) {
  const raw = str(text).trim();
  if (!raw) return normalizeSm2();
  const parts = raw.split(/[,\s]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return normalizeSm2(current);
  return normalizeSm2({
    ...normalizeSm2(current),
    startingEase: parts[0],
    easyInterval: parts[1],
    hardMultiplier: parts[2],
    easyBonus: parts[3],
  });
}

function ensureDeck(st, name) {
  st.decks = Array.isArray(st.decks) ? st.decks : [];
  let cfg = st.decks.find((d) => d.name.toLowerCase() === str(name).trim().toLowerCase());
  if (!cfg) {
    cfg = { name: str(name).trim(), folder: "", course: "", answerMode: "", gradingStrictness: "", scheduler: "", intervals: [], fsrsRetention: 0, sm2: normalizeSm2() };
    st.decks.push(cfg);
  }
  return cfg;
}

function renderSync(containerEl, plugin) {
  const current = normalizeCouchDb(plugin.settings.cards.couchdb);
  new Setting(containerEl).setName(t("cards-settings_0114")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0195"),
  });
  new Setting(containerEl)
    .setName(t("cards-settings_0115"))
    .setDesc(t("cards-settings_0116"))
    .addToggle((field) =>
      field.setValue(current.enabled).onChange(async (v) => {
        plugin.settings.cards.couchdb = { ...normalizeCouchDb(plugin.settings.cards.couchdb), enabled: v };
        await plugin.save();
        containerEl.empty();
        renderSync(containerEl, plugin);
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0117"))
    .setDesc(t("cards-settings_0118"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0119"))
        .setValue(current.url)
        .onChange(async (v) => {
          plugin.settings.cards.couchdb = { ...normalizeCouchDb(plugin.settings.cards.couchdb), url: v };
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0120"))
    .setDesc(t("cards-settings_0121"))
    .addText((field) =>
      field
        .setPlaceholder(t("cards-settings_0122"))
        .setValue(current.database)
        .onChange(async (v) => {
          plugin.settings.cards.couchdb = { ...normalizeCouchDb(plugin.settings.cards.couchdb), database: v };
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0123"))
    .setDesc(t("cards-settings_0124"))
    .addText((field) =>
      field
        .setValue(current.username)
        .onChange(async (v) => {
          plugin.settings.cards.couchdb = { ...normalizeCouchDb(plugin.settings.cards.couchdb), username: v };
          await plugin.save();
        })
    );
  const secretReady = hasSecretStorage(plugin.app);
  const secretPicker = secretReady && typeof SecretComponent === "function";
  if (secretPicker) {
    new Setting(containerEl)
      .setName(t("cards-settings_0125"))
      .setDesc(t("cards-settings_0126")
      )
      .setClass("qt-settings-secret-row")
      .addComponent((el) => {
        const comp = new SecretComponent(plugin.app, el);
        comp.setValue(current.passwordSecret || "").onChange(async (value) => {
          const next = { ...normalizeCouchDb(current) };
          selectPasswordSecret(next, value);
          plugin.settings.cards.couchdb = next;
          await plugin.save();
        });
      });
  } else if (secretReady) {
    const name = current.passwordSecret || COUCHDB_PASSWORD_SECRET;
    new Setting(containerEl)
      .setName(t("cards-settings_0127"))
      .setDesc(t("cards-settings_0128"))
      .setClass("qt-settings-secret-row")
      .addText((field) => {
        field.inputEl.type = "password";
        field.setPlaceholder(t("cards-settings_0129")).onChange(async (v) => {
          if (!String(v).trim()) return;
          if (!storeSecretValue(plugin.app, name, v)) return;
          plugin.settings.cards.couchdb = { ...normalizeCouchDb(current), passwordSecret: name, password: "" };
          field.setValue("");
          await plugin.save();
        });
      });
  } else {
    new Setting(containerEl)
      .setName(t("cards-settings_0130"))
      .setDesc(t("cards-settings_0131")
      )
      .setClass("qt-settings-secret-row")
      .addText((field) => {
        field.inputEl.type = "password";
        field.setValue(current.password || "").onChange(async (v) => {
          plugin.settings.cards.couchdb = { ...normalizeCouchDb(current), password: String(v) };
          await plugin.save();
        });
      });
  }
  const actions = new Setting(containerEl)
    .setName(t("cards-settings_0132"))
    .setDesc(current.lastSync ? t("cards-settings_0207", { sync: current.lastSync }) : t("cards-settings_0208"))
    .addButton((b) => b.setButtonText(t("cards-settings_0133")).onClick(() => plugin.testCouchDbConnection()))
    .addButton((b) => b.setButtonText(t("cards-settings_0134")).setCta().onClick(() => plugin.syncCardsCouchDb()));
  if (current.lastError) actions.setDesc(t("cards-settings_0209", { error: current.lastError }));
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0196"),
  });
}

function renderReview(containerEl, plugin, redisplay) {
  const st = plugin.settings.cards;
  new Setting(containerEl).setName(t("cards-settings_0135")).setHeading();
  new Setting(containerEl)
    .setName(t("cards-settings_0136"))
    .setDesc(t("cards-settings_0137"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "100";
      field.setValue(String(st.reviewLimit)).onChange(async (v) => {
        const n = Math.round(Number(v));
        if (Number.isFinite(n) && n > 0) {
          st.reviewLimit = Math.min(100, n);
          await plugin.save();
        }
      });
    });

  new Setting(containerEl)
    .setName(t("cards-settings_0138"))
    .setDesc(t("cards-settings_0139"))
    .addDropdown((d) =>
      d
        .addOption("due", t("cards-settings_0021"))
        .addOption("all", t("cards-settings_0022"))
        .setValue(st.order)
        .onChange(async (v) => {
          st.order = v === "all" ? "all" : "due";
          await plugin.save();
          plugin.refreshViews();
        })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0140"))
    .setDesc(t("cards-settings_0141"))
    .addDropdown((d) =>
      d
        .addOption("instant", t("cards-settings_0023"))
        .addOption("fade", t("cards-settings_0024"))
        .addOption("flip", t("cards-settings_0025"))
        .setValue(st.revealAnimation || "instant")
        .onChange(async (v) => {
          st.revealAnimation = v === "fade" || v === "flip" ? v : "instant";
          await plugin.save();
          plugin.refreshViews();
        })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0142"))
    .setDesc(t("cards-settings_0143"))
    .addDropdown((d) =>
      d
        .addOption("flip", t("cards-settings_0026"))
        .addOption("type", t("cards-settings_0027"))
        .addOption("speak", t("cards-settings_0028"))
        .addOption("auto", t("cards-settings_0029"))
        .setValue(st.answerMode || "flip")
        .onChange(async (v) => {
          st.answerMode = v === "type" || v === "speak" || v === "auto" ? v : "flip";
          await plugin.save();
          plugin.refreshViews();
        })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0144"))
    .setDesc(t("cards-settings_0145"))
    .addDropdown((d) =>
      d
        .addOption("strict", t("cards-settings_0030"))
        .addOption("standard", t("cards-settings_0031"))
        .addOption("lenient", t("cards-settings_0032"))
        .setValue(st.gradingStrictness || "standard")
        .onChange(async (v) => {
          st.gradingStrictness = v === "strict" || v === "lenient" ? v : "standard";
          await plugin.save();
          plugin.refreshViews();
        })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0146"))
    .setDesc(t("cards-settings_0147"))
    .addToggle((field) =>
      field.setValue(st.aiGrading === true).onChange(async (v) => {
        st.aiGrading = v;
        await plugin.save();
        plugin.refreshViews();
        if (v && !plugin.settings.ai.enabled) new Notice(t("cards-settings_0148"));
      })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0149"))
    .setDesc(t("cards-settings_0150"))
    .addToggle((field) =>
      field.setValue(st.sameDayReviews === true).onChange(async (v) => {
        st.sameDayReviews = v;
        await plugin.save();
        plugin.refreshViews();
      })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0151"))
    .setDesc(t("cards-settings_0152"))
    .addToggle((field) =>
      field.setValue(st.adaptiveFrequency === true).onChange(async (v) => {
        st.adaptiveFrequency = v;
        await plugin.save();
        plugin.refreshViews();
      })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0153"))
    .setDesc(t("cards-settings_0154"))
    .addToggle((field) =>
      field.setValue(st.fileExplorerDue === true).onChange(async (v) => {
        st.fileExplorerDue = v;
        await plugin.save();
        plugin.refreshViews();
      })
    );

  new Setting(containerEl)
    .setName(t("cards-settings_0155"))
    .setDesc(t("cards-settings_0156"))
    .addButton((b) => b.setButtonText(t("cards-settings_0157")).onClick(() => plugin.activateCards()));

  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0197"),
  });

  new Setting(containerEl).setName(t("cards-settings_0158")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0198"),
  });
  const cg = normalizeCardGenerator(plugin.settings.cardGenerator);
  const patchGenerator = async (values) => {
    plugin.settings.cardGenerator = normalizeCardGenerator({ ...normalizeCardGenerator(plugin.settings.cardGenerator), ...values });
    await plugin.save();
  };
  new Setting(containerEl)
    .setName(t("cards-settings_0159"))
    .setDesc(t("cards-settings_0160"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "20";
      field.setValue(String(cg.count)).onChange(async (v) => {
        const n = Math.round(Number(v));
        if (Number.isFinite(n) && n > 0) {
          await patchGenerator({ count: Math.min(20, n) });
        }
      });
    });
  new Setting(containerEl)
    .setName(t("cards-settings_0161"))
    .setDesc(t("cards-settings_0162"))
    .addDropdown((d) => {
      for (const style of CARD_GENERATOR_STYLES) d.addOption(style.id, style.label);
      d.setValue(cg.style).onChange(async (v) => {
        const style = CARD_GENERATOR_STYLES.find((item) => item.id === v) || CARD_GENERATOR_STYLES[0];
        await patchGenerator({ style: style.id, separator: style.separator });
        if (typeof redisplay === "function") redisplay();
      });
    });
  new Setting(containerEl)
    .setName(t("cards-settings_0163"))
    .setDesc(t("cards-settings_0164"))
    .addToggle((field) =>
      field.setValue(cg.hideInPreview === true).onChange(async (v) => {
        await patchGenerator({ hideInPreview: v });
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0165"))
    .addButton((b) => b.setButtonText(t("cards-settings_0166")).onClick(() => plugin.openCardGenerator()));

  new Setting(containerEl).setName(t("cards-settings_0167")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0199"),
  });
  const aa = normalizeAutoAnki(plugin.settings.autoAnki, st.defaultDeck);
  const patchAutoAnki = async (values) => {
    plugin.settings.autoAnki = normalizeAutoAnki({ ...normalizeAutoAnki(plugin.settings.autoAnki, st.defaultDeck), ...values }, st.defaultDeck);
    await plugin.save();
  };
  new Setting(containerEl)
    .setName(t("cards-settings_0168"))
    .setDesc(t("cards-settings_0169"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "20";
      field.setValue(String(aa.count)).onChange(async (v) => {
        const n = Math.round(Number(v));
        if (Number.isFinite(n) && n > 0) await patchAutoAnki({ count: Math.min(20, n) });
      });
    });
  new Setting(containerEl)
    .setName(t("cards-settings_0170"))
    .setDesc(t("cards-settings_0171"))
    .addText((field) =>
      field.setValue(aa.deck).setPlaceholder(st.defaultDeck || "General").onChange(async (v) => {
        await patchAutoAnki({ deck: v });
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0172"))
    .addButton((b) => b.setButtonText(t("cards-settings_0173")).onClick(() => plugin.openAutoAnki()));
  new Setting(containerEl).setName(t("cards-settings_0174")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0200"),
  });
  const t2 = normalizeText2Anki(plugin.settings.text2anki, st.defaultDeck);
  const patchText2Anki = async (values) => {
    plugin.settings.text2anki = normalizeText2Anki({ ...normalizeText2Anki(plugin.settings.text2anki, st.defaultDeck), ...values }, st.defaultDeck);
    await plugin.save();
  };
  new Setting(containerEl)
    .setName(t("cards-settings_0175"))
    .setDesc(t("cards-settings_0176"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "20";
      field.setValue(String(t2.count)).onChange(async (v) => {
        const n = Math.round(Number(v));
        if (Number.isFinite(n) && n > 0) await patchText2Anki({ count: Math.min(20, n) });
      });
    });
  new Setting(containerEl)
    .setName(t("cards-settings_0177"))
    .setDesc(t("cards-settings_0178"))
    .addText((field) =>
      field.setValue(t2.deck).setPlaceholder(st.defaultDeck || "General").onChange(async (v) => {
        await patchText2Anki({ deck: v });
      })
    );
  new Setting(containerEl)
    .setName(t("cards-settings_0179"))
    .setDesc(t("cards-settings_0180"))
    .addTextArea((field) => field.setValue(t2.customPrompt).onChange(async (v) => {
      await patchText2Anki({ customPrompt: v });
    }));
  new Setting(containerEl)
    .setName(t("cards-settings_0181"))
    .addButton((b) => b.setButtonText(t("cards-settings_0182")).onClick(() => plugin.runText2AnkiCommand()));
}

function renderAbout(containerEl, plugin) {
  const version = (plugin.manifest && plugin.manifest.version) || "";
  const card = containerEl.createDiv({ cls: "qt-settings-card" });
  card.createEl("h3", { text: t("cards-settings_0201") });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("cards-settings_0202"),
  });
  card.createEl("pre", {
    cls: "qt-settings-code",
    text: t("cards-settings_0203"),
  });
  new Setting(containerEl)
    .setName(t("cards-settings_0183"))
    .setDesc(version ? t("cards-settings_0210", { version }) : "MCQ Tracker")
    .addButton((b) => b.setButtonText(t("cards-settings_0184")).onClick(() => plugin.activateCards()))
    .addButton((b) => b.setButtonText(t("cards-settings_0185")).onClick(() => plugin.openNewCard()));
}

module.exports = {
  CARDS_TABS,
  renderCardsSettings,
};

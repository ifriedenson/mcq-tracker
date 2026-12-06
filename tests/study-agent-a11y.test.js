"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const a = T.agentView;

async function mountedAgentView() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.ai.enabled = true;
  plugin.settings.ai.backend = "api";
  const dom = makeDom();
  const view = new a.AgentView({ app }, plugin);
  view.contentEl = dom.root;
  await view.onOpen();
  return { dom, view };
}

async function apiPanel(extra) {
  const dom = makeDom();
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.ai.enabled = true;
  plugin.settings.ai.backend = "api";
  const view = { plugin, app, md() {} };
  const panel = new T.ChatPanel(
    view,
    dom.root,
    Object.assign(
      {
        title: "Study agent",
        sourcePath: "",
        getSessionId: () => "",
        setSessionId: () => {},
        getRole: () => "private",
        setRole: () => {},
        buildContext: () => "BASE",
        getApiHistory: () => [],
        saveApiHistory: () => {},
        quick: [],
      },
      extra || {}
    )
  );
  return { panel, dom, plugin };
}

test("study agent: the vault search reports its state and keeps the reader's text", async () => {
  const { view } = await mountedAgentView();
  assert.ok(view.resultsEl, "the results region is drawn");
  assert.equal(view.resultsEl.getAttr("role"), "region");
  assert.equal(view.resultsEl.getAttr("aria-label"), "Vault search results");
  assert.equal(view.resultsEl.getAttr("aria-busy"), "false");
  assert.equal(view.searchInput.getAttr("name"), "vault-search");
  assert.equal(view.searchInput.getAttr("placeholder"), "Search your vault…", "the placeholder uses a real ellipsis");
  assert.equal(view.searchInput.getAttr("autocomplete"), "off");

  const status = view.searchStatusEl;
  assert.ok(status, "a status line exists");
  assert.equal(status.getAttr("role"), "status");
  assert.equal(status.getAttr("aria-live"), "polite");

  view.results = [];
  view.paintResults();
  assert.equal(status.meta.text, "No matching notes.");

  view.searchInput.value = "mitochondria";
  await view.prepareQuestion("what is a cell?");
  assert.equal(view.searchInput.value, "mitochondria", "sending a question does not overwrite the search");
});

test("study agent: conversation tabs are a tablist that marks the open conversation", async () => {
  const { dom, view } = await mountedAgentView();
  view.tabBar = dom.root.createDiv({ cls: "qt-chat-tabbar" });
  view.chatTabs = [
    { id: "a", title: "First", messages: [], panel: null, queue: [], tabOrder: 1 },
    { id: "b", title: "Second", messages: [], panel: null, queue: [], tabOrder: 2 },
  ];
  view.activeTabId = "b";
  view.renderTabBar();
  assert.equal(view.tabBar.getAttr("role"), "tablist");
  assert.equal(view.tabBar.getAttr("aria-label"), "Conversation tabs");
  const tabs = view.tabBar.children
    .map((wrap) => (wrap.children || []).find((child) => child.getAttr && child.getAttr("role") === "tab"))
    .filter(Boolean);
  assert.equal(tabs.length, 2, "each conversation is a tab");
  assert.equal(tabs[0].getAttr("aria-selected"), "false");
  assert.equal(tabs[1].getAttr("aria-selected"), "true", "the open conversation is selected");
});

test("study agent: the archived filter reports its state and the library fields refuse autofill", async () => {
  const { panel } = await apiPanel({ getLibrary: () => [] });
  assert.equal(panel.archivedToggle.getAttr("aria-pressed"), "false");
  panel.archivedToggle.handlers.filter((h) => h.ev === "click").pop().fn({});
  assert.equal(panel.archivedToggle.getAttr("aria-pressed"), "true", "showing archived is announced");
  assert.equal(panel.archivedToggle.meta.text, "Hide archived");

  assert.equal(panel.librarySearch.getAttr("autocomplete"), "off");
  assert.equal(panel.librarySearch.getAttr("name"), "chat-search");
  assert.equal(panel.libraryTitle.getAttr("autocomplete"), "off");
  assert.equal(panel.libraryTitle.getAttr("name"), "chat-title");
});

test("study agent: the composer's send hint is described, not only a tooltip", async () => {
  const { panel, dom } = await apiPanel();
  assert.equal(panel.input.getAttr("aria-describedby"), "qt-agent-input-hint");
  const hint = dom.all.find((el) => el.meta && el.meta.attrs && el.meta.attrs.id === "qt-agent-input-hint");
  assert.ok(hint, "the hint element exists");
  assert.match(hint.meta.text, /Enter to send/);
  assert.match(hint.meta.text, /Shift\+Enter/);
});

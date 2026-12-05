# Real Obsidian UI audit harness

This is the harness used for the UI quality pass. It does not render a mock
HTML page: it attaches to Obsidian 1.15.0 over the Chrome DevTools Protocol,
uses the real plugin stylesheet and real view markup, and measures the rendered
DOM.

## Prerequisites

- Linux with Xvfb and an Obsidian 1.15.x installation.
- A disposable vault with the built plugin copied to
  `.obsidian/plugins/mcq-tracker/` (`main.js`, `manifest.json`, `styles.css`).
- Obsidian launched with `--remote-debugging-port=9222`.
- `node` 18 or newer. The harness uses the built-in `WebSocket` (Node 22+).

The setup used for this pass:

```sh
Xvfb :102 -screen 0 1920x1200x24 &
DISPLAY=:102 obsidian \
  --no-sandbox --disable-gpu --disable-dev-shm-usage \
  --force-device-scale-factor=1 --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.local/obsidian-profile" \
  "$HOME/.local/mcq-vault"
```

`DISPLAY`, `LD_LIBRARY_PATH` and `FONTCONFIG_PATH` must match the Obsidian
build when it is unpacked outside a system package.

## Rebuilding the rig without root

This is how the rig was rebuilt from nothing for the 1.307.45 pass, in a
container with no X server, no GTK stack and no root. Xvfb and Obsidian are
unpacked into a private tree and started inside a user namespace, where only
`mount --bind` is available: overlayfs is refused with `wrong fs type … on
overlay`.

1. Unpack the Obsidian 1.15.x AppImage with `--appimage-extract`; the binary is
   `squashfs-root/obsidian`.
2. Unpack X and GTK. `fetch-deps.mjs` downloads
   `dists/noble/{main,universe}/binary-amd64/Packages.xz` from
   `archive.ubuntu.com`, resolves the seeds — `xvfb`, `xserver-common`,
   `x11-xkb-utils`, `xkb-data`, `fonts-dejavu-core`, `fontconfig`,
   `libgtk-3-0t64`, `libnss3`, `libgbm1`, `libasound2t64` and the X, ATK, Cairo
   and Pango libraries Obsidian loads — and unpacks every deb with `dpkg -x`
   into `root/`. Packages whose files must stay the host's own (`libc6`,
   `libgcc-s1`, `libstdc++6`, `zlib1g`, `libselinux1`, `dpkg`, `base-files`,
   …) are skipped. `dpkg -x` only writes files; nothing is installed or
   registered with the system.
3. Xvfb looks for `xkbcomp` at its compiled-in `/usr/bin/xkbcomp`, and neither
   `-xkbdir` nor `XKB_BINDIR` moves that lookup. Copy `/usr/bin` to `fakebin/`,
   add `root/usr/bin/xkbcomp`, then bind that directory over `/usr/bin` inside
   the namespace before starting `root/usr/bin/Xvfb`:

   ```sh
   unshare -rm bash -c '
     mount --bind /tmp/rig/fakebin /usr/bin || exit 1
     /tmp/rig/root/usr/bin/Xvfb :102 -screen 0 1920x1200x24 \
       -xkbdir /tmp/rig/root/usr/share/X11/xkb -nolisten tcp &'
   ```

4. Point `FONTCONFIG_FILE` at a config naming the unpacked font directory
   (`root/usr/share/fonts`) and a writable `cachedir`; the unpacked tree has no
   usable font cache and the build fails without one.
5. Start Obsidian with `LD_LIBRARY_PATH` naming
   `root/usr/lib/x86_64-linux-gnu`, `DISPLAY=:102`, and `HOME`,
   `XDG_CONFIG_HOME`, `XDG_CACHE_HOME` and `--user-data-dir` inside the rig so
   nothing touches the real profile.
6. Provision the vault: the plugin files in
   `.obsidian/plugins/mcq-tracker/` (`main.js`, `manifest.json`,
   `styles.css`) and `["mcq-tracker"]` in
   `.obsidian/community-plugins.json`, plus `obsidian.json` in the user-data
   directory holding `{"vaults":{"rigvault":{"path":…,"open":true}}}` —
   without it Obsidian opens `app://obsidian.md/starter.html` instead of the
   vault.
7. A fresh profile still starts in Restricted mode, so the plugin-list file is
   not enough: run `app.plugins.setEnable(true)` before
   `enablePlugin("mcq-tracker")`, otherwise `app.plugins.plugins` stays empty
   and no `mcq-tracker:` command id resolves.
8. Run each theme separately. `run.mjs` takes the theme as a filter and a
   `light` run skips every dark job, so dark evidence needs its own
   `node tools/ui-audit/run.mjs <jobs> dark`.

The rig lives under `/tmp` and is not part of the repository or of any
checkpoint, so it does not survive a session restart and has to be rebuilt
from step 1.

## Run

From the repository root:

```sh
node tools/ui-audit/run.mjs tools/ui-audit/jobs.example.json light
```

Each job may set `width` (default 1280), `height` (default 900), `theme`
(`light`/`dark`), `command` (an Obsidian command id) and `focus: false`.

A job that audits a plugin view should pin it, so the run can never measure a
neighbouring Obsidian surface:

```json
{
  "name": "task-list",
  "command": "mcq-tracker:open-task-list",
  "viewType": "question-tracker-task-list",
  "placement": "main",
  "expectClass": ".qt-task-list",
  "states": [
    { "name": "empty", "script": "(() => { /* arrange */ })()" },
    { "name": "typed", "focus": ".qt-task-list-new", "type": "Read chapter 4", "press": "Enter" }
  ],
  "checks": "(() => ({ rows: document.querySelectorAll('.qt-task-list-row').length }))()"
}
```

- `viewType` measures only `.workspace-leaf-content[data-type=…]` (the tab
  header carries the same attribute, which is what the old selector hit),
  focuses that leaf and fails the run when the measured surface is foreign or
  narrower than 200px.
- `placement: "main"` moves the view into the main tab group so a 1280
  measurement is a full-width pane; without it a sidebar view is 0px here.
- `expectClass` asserts plugin DOM on every state.
- `states` run in order; each writes `<name>-<width>-<theme>[-<state>].{png,json}`.
  `focus`, `type` and `press` drive real input (typed text plus Enter/Space).
- `checks` is an expression whose result is stored beside the metrics. The
  task-list job uses it to record `persisted` (what the plugin actually saved),
  `focusState` (active control, outline, size) and `notice` (text, text
  contrast, Undo label contrast and size), so a star, a repeat mode, a saved tag
  or a delete is proven by stored state rather than by the screenshot.

Jobs can also be an `.mjs` module exporting the array, which keeps those
scripts readable: `node tools/ui-audit/run.mjs tools/ui-audit/jobs-task-list.mjs light`.

`CDP_PORT` overrides 9222 for both `run.mjs` and `cdp.mjs` when another process
already serves that port. `jobs-focus-day.json` opens the registered
`question-tracker-focus-day` view directly (the `open-focus-day` command now
opens the merged calendar), drives typing, Enter and Space, and measures the
screen at 1280 and in a forced 320 px right sidebar in both themes.
Screenshots and measurements are written to
`artifacts/ui-quality/runs/<job>/<job>-<width>-<theme>.{png,json}`.

Use `CDP_TITLE` with `cdp.mjs` to inspect a separate target such as Settings or
Graph view:

```sh
CDP_TITLE=Settings node tools/ui-audit/cdp.mjs shot artifacts/settings.png 675 760
```

## What is measured

- Document and view horizontal overflow.
- Elements whose boxes escape the visible view root.
- Text clipped by `overflow: hidden` without an ellipsis.
- Text below 10 px.
- Controls smaller than 44 px at phone widths (and all controls narrower than
  32 px at any width).
- Contrast of every visible text node against its composited background,
  including `color(srgb …)` and alpha backgrounds.
- Sixteen Tab stops with computed outline, offset, ring and the winning focus
  rules.
- A control's wrapping `label` counts as its hit area, so a small native box in
  a large label is measured as the target a person actually hits.

## Limits

- Settings opens in a separate Obsidian window, so it needs the `Settings`
  target and DOM clicks; the main runner cannot see that window.
- Graph view also opens a separate target.
- The heatmap is a `role="grid"` of `gridcell` data points, not buttons. Its
  12 px cells are a deliberate chart density, not a primary action target.
- The Start here note uses Obsidian’s property editor. Those core controls are
  outside the plugin’s settings/UI contract.
- The evidence in `artifacts/ui-quality/runs` is generated and ignored by Git.

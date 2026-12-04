# Building whisper.cpp for local transcription (Linux and macOS)

The local transcription slice ships no binary. Windows has a pinned, hashed
download; Linux and macOS have no official asset in the registry
(`src/whisper-registry.js`), and the installer says so instead of guessing. On
either platform you build the same pinned tag yourself and point the plugin at
it. The Linux commands below are the ones the 1.307.34 verification run used;
the macOS path is the same recipe with Apple's own tools and a CPU count here
spelled `sysctl -n hw.ncpu`.

This page is the repeatable recipe. It is what the 1.307.34 verification run
used, and `tools/whisper-build/build-linux.mjs` is that recipe as one command.

## Prerequisites

### Linux

- `git`, `cmake` and a C++ compiler (`g++` or `clang++`), plus `make`.
  Debian/Ubuntu: `sudo apt-get install -y build-essential cmake git`. Without
  root, `pip3 install --user cmake` (or a virtualenv) is enough.
- About 1 GB of free disk for the source tree and its build output.
- Network access to `github.com` for the clone (the plugin itself downloads
  nothing without your confirmation).

### macOS

- **Xcode command-line tools**, which bring `clang++` and `make`:
  `xcode-select --install`. The full Xcode app is not needed.
- **CMake** — Apple does not ship it, so `brew install cmake` (Homebrew; install
  it from [brew.sh](https://brew.sh) first if `brew` is missing).
- `git` is part of the command-line tools; `git --version` should answer before
  you start.
- About 1 GB of free disk for the source tree and its build output.
- Network access to `github.com` for the clone (the plugin itself downloads
  nothing without your confirmation).

## The script

```sh
node tools/whisper-build/build-linux.mjs
```

It reads the pinned tag straight from `src/whisper-registry.js` (so the recipe
cannot drift from the release the installer describes), refuses to build
anywhere inside the repository, clones `--branch <tag> --depth 1`, configures a
`Release` build, builds only the `whisper-cli` target, and prints the absolute
path to paste into the plugin. Running it again reuses the checkout and the
binary; `--rebuild` forces a fresh build.

The same command works on both platforms: the script asks `os.cpus()` for the
job count itself, so macOS needs no `nproc`, and it prints the macOS
prerequisites and the quarantine section below when it runs on a Mac.

| Option | Meaning |
|---|---|
| `--tag TAG` | build another tag (warns: the registry pins one) |
| `--dir DIR` | scratch folder (default `$TMPDIR/mcq-whisper-build/<tag>`) |
| `--jobs N` | parallel compile jobs (default: CPU count) |
| `--rebuild` | build again even when the binary already exists |
| `--dry-run` | print the commands, write nothing |

## The same recipe by hand

### Linux

```sh
tag=v1.8.6
git clone --depth 1 --branch "$tag" https://github.com/ggml-org/whisper.cpp.git
cmake -S whisper.cpp -B whisper.cpp/build -DCMAKE_BUILD_TYPE=Release
cmake --build whisper.cpp/build --target whisper-cli -j"$(nproc)"
./whisper.cpp/build/bin/whisper-cli --help   # prints usage, exits 0
```

### macOS

```sh
tag=v1.8.6
git clone --depth 1 --branch "$tag" https://github.com/ggml-org/whisper.cpp.git
cmake -S whisper.cpp -B whisper.cpp/build -DCMAKE_BUILD_TYPE=Release
cmake --build whisper.cpp/build --target whisper-cli -j"$(sysctl -n hw.ncpu)"
./whisper.cpp/build/bin/whisper-cli --help   # prints usage, exits 0
```

The only difference is the CPU count: macOS has no `nproc`, so it reports its
cores with `sysctl -n hw.ncpu`. Everything else — the tag, the clone, the
`Release` configure and the single `whisper-cli` target — is identical.

## Where the binary goes

`whisper.cpp/build/bin/whisper-cli` inside the scratch folder — by default
`$TMPDIR/mcq-whisper-build/v1.8.6/whisper.cpp/build/bin/whisper-cli`, which is
outside the vault and outside the repository. Paste that absolute path into
**Settings → Read aloud → Local transcription → program path** (the
`audioTranscription.binaryPath` setting). Model files still come from
**Audio: set up local transcription…**, which downloads one model, hash-checks
it and keeps it in the plugin's own data folder.

On macOS `$TMPDIR` is a per-user folder under `/var/folders/…` that macOS may
clear when it wants space, so a default-path build can disappear between runs.
Pass `--dir ~/mcq-whisper-build` (or any folder you keep) if you want the
binary to stay put; the product path inside it is the same.

## macOS: a downloaded build and quarantine

Building from source on your own Mac stamps nothing, so this section only
applies to a `whisper-cli` that arrived over the network — a release zip, a
build from another machine, a file copied from a download folder.

- macOS marks such a file with the quarantine attribute, and Gatekeeper blocks
  an unsigned program that carries it. See whether yours has it:

  ```sh
  xattr -p com.apple.quarantine /path/to/whisper-cli
  ```

  A result means the attribute is set; `xattr: No such file` (or no output)
  means it is not.
- Clear it for that one file, only if you trust where it came from:

  ```sh
  xattr -d com.apple.quarantine /path/to/whisper-cli
  ```

  Clearing a quarantine flag is a decision about that binary, not a security
  setting you are changing: nothing else on the Mac is affected.
- Right-click → Open does not help a command-line program; the attribute is the
  gate, and `xattr -d` is the way through it.
- The plugin never runs `xattr` and changes no system security setting. It only
  runs the absolute path you paste into the program field, so clearing the flag
  (or not) stays your call.

## The Homebrew alternative (macOS)

If you would rather not build from source, Homebrew packages whisper.cpp:

```sh
brew install whisper-cpp
command -v whisper-cli     # /opt/homebrew/bin/whisper-cli on Apple silicon, /usr/local/bin/whisper-cli on Intel
```

Paste that path into the same program field. Nothing needs clearing afterwards:
Homebrew's own install is not quarantined.

Two things to know before choosing it:

- **It is not the pinned tag.** Homebrew builds whatever version its formula
  carries, while this plugin pins `v1.8.6` (`src/whisper-registry.js`) and its
  argv, progress parsing and JSON reading are written against that release. A
  newer or older `whisper-cli` normally accepts the same flags, but if the
  output changes shape the transcript is where you would notice. The
  source build above is the release the plugin describes.
- **Updates are Homebrew's.** `brew upgrade` replaces the binary under you; the
  path stays the same, so the plugin keeps working, but the version is no
  longer one this page names.

## Nothing is added to the bundle

The binary, the source tree and the build output are never copied into the
repository, never committed and never bundled: `main.js` is built from `src/`
alone, so this recipe changes no shipped byte and no module count. The script
refuses a `--dir` inside the checkout for exactly that reason. `Audio: remove
local transcription files` deletes only the plugin's managed model files and
receipt, so a build you made here survives it. This holds on both platforms:
the Homebrew install lives in Homebrew's prefix, not in the vault or the
repository.

## Verified

The 1.307.34 run on Linux built the pinned tag this way, then transcribed
`samples/jfk.wav` with the registry model through the shipped plugin — the argv,
exit code, timing and note are recorded under
[whisper-plan.md](whisper-plan.md#verified-run-130734).

**macOS is documented, not run here.** No Mac was available for this project, so
the macOS steps come from Apple's and Homebrew's own tools rather than from a
build in this repository. The commands are the Linux ones with one substitution
(`sysctl -n hw.ncpu` for `nproc`) and the script needs no change at all, so the
first real Mac build should behave the same — but it has not happened yet here,
and a report from one is what would close that gap.

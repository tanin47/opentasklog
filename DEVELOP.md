# Developing OpenTasklog

OpenTasklog is an [Electron](https://www.electronjs.org) app built with [Electron Forge](https://www.electronforge.io) and webpack. The UI is written in [Svelte 5](https://svelte.dev) with [Tailwind CSS](https://tailwindcss.com) and [daisyUI](https://daisyui.com). Data is stored in SQLite through Node's built-in `node:sqlite`.

## Prerequisites

- [Node.js](https://nodejs.org) 26 (the version CI uses)
- npm

Install the dependencies:

```sh
npm install
```

## Project layout

| Path | What's in it |
| --- | --- |
| `src/main` | The Electron main process: database, API, idle monitor, PDF export and integrations such as Mercury |
| `src/preload.ts` | The bridge that exposes the main-process API to the renderer |
| `src/renderer` | The Svelte UI |
| `src/shared` | Types and formatting shared by the main process and the renderer |
| `test/specs` | End-to-end tests |
| `test/pageobjects` | Page objects used by the tests |
| `forge.config.ts` | Packaging, signing and installer configuration |

## Running the app

```sh
npm start
```

This starts the app with webpack in watch mode. Changes to the renderer reload the window; type `rs` in the terminal to restart the main process.

By default the app stores its data in Electron's `userData` folder, which is named after `name` in `package.json`:

| OS | Database |
| --- | --- |
| Mac | `~/Library/Application Support/opentasklog/opentasklog.sqlite` |
| Windows | `%APPDATA%\opentasklog\opentasklog.sqlite` |
| Linux | `~/.config/opentasklog/opentasklog.sqlite` |

The Mercury and Google Calendar settings are saved next to it in `integrations.json`. To use a different database, pass `--db`:

```sh
npm start -- -- --db=/path/to/test.sqlite
npm start -- -- --db=:memory:
```

`:memory:` starts with an empty database that's thrown away when the app quits. It also uses fake Mercury and Google Calendar servers, so the tests never reach the real ones.

### Google Calendar

Connecting Google Calendar needs an OAuth client. In the [Google Cloud console](https://console.cloud.google.com), enable the Google Calendar API, set up the OAuth consent screen with the `https://www.googleapis.com/auth/calendar.readonly` scope, and create an OAuth client ID of type **Desktop app**. Put its ID and secret in `.env`:

```sh
GOOGLE_CLIENT_ID=….apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=…
```

Without them, Settings → Calendar says this build can't connect. Google treats a desktop app's secret as public, so it's fine to build it into the app. While the consent screen is in testing mode, only the test users added to it can connect. Publishing it to everyone requires Google's verification of the sensitive calendar scope, which asks for the privacy policy and a demo video of the app using the data.

## Type checking

```sh
npm run typecheck
```

## Running the tests

The tests are end-to-end tests written with [WebdriverIO](https://webdriver.io) and Jasmine. They drive the packaged app in `out/`, each with an in-memory database, so package the app first whenever the code changes:

```sh
npm run package
```

Run a single spec file:

```sh
npx wdio run ./wdio.conf.ts --spec test/specs/tasks.e2e.ts
```

Run a single test by name:

```sh
npx wdio run ./wdio.conf.ts --spec test/specs/tasks.e2e.ts --jasmineOpts.grep "<test name>"
```

Run the whole suite:

```sh
npm run wdio
```

The full suite is slow. CI runs it on Mac, Windows and Linux for every pull request, split into 6 shards, so locally it's usually enough to run the specs related to your change.

Screenshots of failed tests are saved in `.wdio/screenshots`.

On Linux without a display, run the tests under Xvfb:

```sh
xvfb-run -a --server-args="-screen 0 1920x1080x24" npm run wdio
```

## Building installers

```sh
npm run make
```

This builds unsigned installers for the current platform into `out/make`. Signed builds for users come from the release workflows below.

On a Mac with the Developer ID certificate in the keychain, `npm run make:darwin` builds the signed `.dmg` and `.zip` for both Apple silicon (`arm64`) and Intel (`x64`). The Release workflow runs the same script. It notarizes with the `opentasklog-notary` keychain profile, or with `APPLE_EMAIL` and `APPLE_APP_SPECIFIC_PASSWORD` when they're set. Set `NOTARIZE=0` to skip notarizing.

`npm run make:app-store` builds the Mac App Store version into `out/OpenTasklog.pkg`. It's a universal app that runs in the App Sandbox, so its data lives in `~/Library/Containers/tanin.opentasklog/`. It's signed with the `3rd Party Mac Developer Application` and `Installer` certificates and needs the App Store provisioning profile at `assets/embedded.provisionprofile`. The TestFlight workflow runs the same script.

## Releasing

### A new release

1. Bump the version in `package.json` and `package-lock.json`, and merge it into `main`:

   ```sh
   npm version 0.2.0 --no-git-tag-version
   ```

2. Create a GitHub release whose tag is that version with a `v` in front, either on the [releases page](https://github.com/tanin47/opentasklog/releases/new) or with `gh`:

   ```sh
   gh release create v0.2.0 --target main --generate-notes
   ```

   Add `--prerelease` to try a build before users get it as an update.

Creating the release triggers the [Release](.github/workflows/release.yml) workflow automatically. It checks that the tag matches the version in `package.json`, then builds, signs and uploads the installers to the release:

- Mac: signed and notarized `.dmg` and `.zip`
- Windows: signed `Setup.exe`, `.nupkg` and `RELEASES`
- Linux: `.deb` and `.rpm` for x64 and arm64

### TestFlight

Publishing the Mac App Store build to TestFlight doesn't happen on its own. Run the [Publish to TestFlight (Mac)](.github/workflows/publish-mac-testflight.yml) workflow manually on the release's tag: in the Actions tab, choose the workflow, click **Run workflow** and pick the tag under **Use workflow from**, or run:

```sh
gh workflow run publish-mac-testflight.yml --ref v0.2.0
```

The tag must match the version in `package.json`, and `assets/embedded.provisionprofile` must be committed. Each run uploads a new build number, so the same version can be uploaded again.

### Secrets

The workflows need these repository secrets:

| Workflow | Secrets |
| --- | --- |
| Release | `DEVELOPER_ID_CERTIFICATE_P12_BASE64`, `DEVELOPER_ID_CERTIFICATE_PASSWORD`, `APPLE_EMAIL`, `APPLE_APP_SPECIFIC_PASSWORD`, `SSL_COM_USERNAME`, `SSL_COM_PASSWORD`, `SSL_COM_TOTP_SECRET`, `APTABASE_APP_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Publish to TestFlight | `APP_STORE_CERTIFICATES_P12_BASE64`, `APP_STORE_CERTIFICATES_PASSWORD`, `APPLE_EMAIL`, `APPLE_APP_SPECIFIC_PASSWORD`, `APTABASE_APP_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |

`DEVELOPER_ID_CERTIFICATE_P12_BASE64` is a base64-encoded `.p12` with the Developer ID Application certificate and its key. `APP_STORE_CERTIFICATES_P12_BASE64` is a `.p12` with both the 3rd Party Mac Developer Application and Installer certificates and their keys. Each `_PASSWORD` secret is the password of its `.p12`.

## Updates

The direct-download builds for Mac and Windows update themselves through [update.electronjs.org](https://github.com/electron/update.electronjs.org), which serves the assets of this repo's GitHub releases. The app checks for an update at launch and then every hour, downloads it in the background, and asks to restart when it's ready.

- Only the latest published release is offered. Drafts and pre-releases are skipped, so a pre-release is a safe way to try a build before users get it.
- Mac updates use the signed `.zip` in the release, and Windows updates use the `RELEASES` file and `.nupkg`. Keep uploading them.
- Updates are turned off in the Mac App Store build, in Linux builds, when running with `npm start`, and in tests.

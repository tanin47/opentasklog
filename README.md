# OpenTasklog

[![Test (Mac)](https://github.com/tanin47/opentasklog/actions/workflows/test-mac.yml/badge.svg?branch=main)](https://github.com/tanin47/opentasklog/actions/workflows/test-mac.yml)
[![Test (Windows)](https://github.com/tanin47/opentasklog/actions/workflows/test-windows.yml/badge.svg?branch=main)](https://github.com/tanin47/opentasklog/actions/workflows/test-windows.yml)
[![Test (Linux)](https://github.com/tanin47/opentasklog/actions/workflows/test-linux.yml/badge.svg?branch=main)](https://github.com/tanin47/opentasklog/actions/workflows/test-linux.yml)
[![Release](https://img.shields.io/github/v/release/tanin47/opentasklog)](https://github.com/tanin47/opentasklog/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

OpenTasklog is a free, open-source desktop app for consultants and freelancers that combines a to-do list, a time tracker and invoicing. It works offline and runs on Mac, Windows and Linux.

Plan your work as tasks, track time on them, and turn the tracked hours into invoices, all in one place. No more copying hours from a to-do app and a timer into a spreadsheet.

https://github.com/user-attachments/assets/9f55f83d-9e5f-462c-bdae-a5162a00a41b

Your data lives in a local SQLite database on your machine. There's no account to sign up for and no server in between.

To keep a copy in the cloud storage of your choice, such as Dropbox, Google Drive, OneDrive or iCloud Drive, OpenTasklog regularly writes a backup to a folder on your machine that the storage app syncs.

## Features

- **To-do list**: organize work into projects and tasks with start and due dates, priorities, checklists, blockers, attachments and recurring tasks. See what's due in the Today, Tomorrow and Next 7 days views.
- **Time tracking**: start or stop a timer on any task, and review your hours in the Timesheet. The running time shows in the status bar and the app badge.
- **Away detection**: when you step away from your computer with a timer running, OpenTasklog asks what to do with the idle time when you come back.
- **Invoicing**: turn completed tasks into invoices with from, to and PO number fields, reusing values from past invoices. A task can be split across several invoices.
- **PDF invoices**: export invoices as PDFs, with an optional logo.
- **Backups**: back up your data every 30 minutes while you work to a folder you choose, such as one synced by Google Drive, Dropbox, OneDrive or iCloud Drive. The latest 100 copies are kept, and any of them can be restored from Settings.
- **Export and import**: export all your data, including attachments, as a single JSON file, and import it on another computer. Backups use the same JSON format, so you can read them with other tools.
- **Mercury**: send invoices through [Mercury](https://mercury.com) with your own API key. The key is encrypted with your operating system's keychain.

More integrations, such as FreshBooks, QuickBooks Online, Xero, Zoho Invoice and Wave, and syncing through your own cloud storage are planned.

## Screenshots

| | |
|---|---|
| ![Today](marketing/mac/appstore/today.png)<br>See what's due today and how much you've tracked this week. | ![Task view](marketing/mac/appstore/task_view.png)<br>Plan a task with a project, priority, due date, subtasks, notes and attachments. |
| ![Right-click menu](marketing/mac/appstore/quick_right_click.png)<br>Change a task's priority, date or project from the right-click menu. | ![Track time](marketing/mac/appstore/track_time.png)<br>Start a timer on any task. The running time shows in the status bar. |
| ![Timesheet](marketing/mac/appstore/timesheet.png)<br>Review your hours by task and project in the Timesheet. | ![Create an invoice](marketing/mac/appstore/create_invoice.png)<br>Turn tracked time into an invoice, download it as a PDF or send it through Mercury. |
| ![Backup](marketing/mac/appstore/backup.png)<br>Back up your data to a folder synced by Dropbox, Google Drive, OneDrive or iCloud Drive. | ![Themes](marketing/mac/appstore/set_theme.png)<br>Pick from dozens of themes. |

## Install

Download the installer for your system from the [latest GitHub release](https://github.com/tanin47/opentasklog/releases/latest):

- **Mac**: the `.dmg` for your Mac, `arm64` for Apple silicon or `x64` for Intel. Open it and drag OpenTasklog into Applications.
- **Windows**: `OpenTasklog-<version>-Setup.exe` for x64, or `OpenTasklog-<version>-arm64-Setup.exe` for Arm.
- **Linux**: the `.deb` for Debian and Ubuntu, or the `.rpm` for Fedora and RHEL, for `x64` or `arm64`.

On Mac and Windows x64, OpenTasklog updates itself when a new release comes out. On Windows on Arm and Linux, it doesn't update itself: it tells you when a new release is out, and you download and install the new installer, `.deb` or `.rpm` yourself.

## Development

See [DEVELOP.md](DEVELOP.md) for how to run the app locally and run the tests.

## Privacy

Your data stays on your computer. OpenTasklog sends anonymous usage analytics and masked error reports, which never include the content you write. See the [privacy policy](PRIVACY_POLICY.md).

## License

[MIT](LICENSE)

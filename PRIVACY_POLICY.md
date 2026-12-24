# Privacy Policy

Last updated: December 24, 2026

OpenTasklog is a to-do list, time tracker and invoicing app. This policy explains what data the app collects and where it goes.

## Your data stays on your computer

Your projects, tasks, time entries, invoices, attachments and settings are stored in a local database on your computer. OpenTasklog has no account and no server that stores this data. We can't see it.

Your data leaves your computer only when you choose to send it:

- **Backups**: if you choose a backup folder, OpenTasklog writes backups to it. If that folder is synced by a cloud storage service, such as iCloud Drive, Dropbox or Google Drive, the service's own privacy policy applies to the backups.
- **Export**: when you export your data, OpenTasklog saves it to a file you choose.
- **Mercury**: if you connect Mercury and send an invoice through it, OpenTasklog sends the invoice to Mercury with your API key. Mercury's privacy policy applies to that data. Your API key is encrypted with your operating system's keychain and stored on your computer.
- **Google Calendar**: if you connect Google Calendar, OpenTasklog asks Google for read-only access to your calendars. It reads your calendar list and the events from a week ago to 8 weeks ahead in the calendars you choose, and copies each event's title, start and end time and link into the local database as a meeting. It doesn't change anything in your Google Calendar and doesn't send calendar data anywhere else. The access token is encrypted with your operating system's keychain and stored on your computer. Disconnecting revokes it. OpenTasklog's use of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Usage analytics

OpenTasklog sends anonymous usage events to our analytics server, which runs [Aptabase](https://aptabase.com). We use them to learn which features are used and to improve the app.

An event records an action, such as starting the app, creating a task, starting a timer or downloading an invoice PDF. Some events include a count or a duration, such as the number of minutes tracked or the number of tasks added to an invoice. Each event also includes the app version, the operating system and its version, the language setting and a random session ID that changes regularly.

Events never include the content you write, such as task titles, notes, project names, client names, invoice details or attachments. They don't include a user ID or anything else that identifies you. Aptabase uses your IP address to look up your country, but doesn't store the IP address.

## Error reports

When the app crashes or hits an error, OpenTasklog sends an error report to our error tracking server, which runs [GlitchTip](https://glitchtip.com). We use the reports to find and fix bugs.

A report includes the error message, the stack trace, the app version, the operating system and basic device information, such as the CPU architecture and the amount of memory. It also includes a log of recent app activity leading up to the error.

Before a report is sent, OpenTasklog masks the error message and the activity log: every letter becomes `A` or `a` (`U` or `u` for letters outside the English alphabet) and every digit becomes `N`, while symbols and spaces stay. For example, `open '/Users/jane/backup-2026.json'` is sent as `aaaa '/Aaaaa/aaaa/aaaaaa-NNNN.aaaa'`. We can see the shape of the error, but not file names, folder names or anything you wrote.

## Update checks

The version downloaded from GitHub checks for new versions every hour. On Mac and Windows, it asks [update.electronjs.org](https://update.electronjs.org), a service run by the Electron project, with the app version, the operating system and the CPU architecture. On Windows on Arm and Linux, it asks the GitHub API for the latest release. These services see your IP address.

The version from the Mac App Store doesn't check for updates itself. The App Store updates it.

## Third parties

We don't sell your data, share it with advertisers or use it to track you across apps and websites.

## Children

OpenTasklog isn't directed at children under 13, and we don't knowingly collect data from them.

## Changes to this policy

If this policy changes, we'll update it here and change the date at the top.

## Contact

If you have a question about this policy, open an issue at [github.com/tanin47/opentasklog/issues](https://github.com/tanin47/opentasklog/issues).

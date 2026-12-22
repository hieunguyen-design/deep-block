# DeepBlock — ADHD-Friendly Deep Work Time-Blocker

Inspired by Cal Newport's *Deep Work* and **Notion Calendar**, **DeepBlock** helps you give each time block **one clear job**, see time passing visually, get a gentle nudge when time is up, and log what actually happened without guilt.

## Key Features
- **Notion Calendar–Style Google Sync (Events as One)**:
  - **1-Click Google Sign-In** from the top bar or sidebar.
  - **Multi-Calendar Display**: Automatically loads all visible Google Calendars (writable and read-only) with their Google colors and instant show/hide checkboxes.
  - **Zero-Duplicate 1:1 Updates**: Fetching is 100% read-only; creating, editing, moving across calendars, shifting, or deleting a block directly updates that exact Google Calendar event (`POST` with deterministic IDs, `PATCH`, `events.move`, `DELETE`).
- **Active Focus Companion & Zero-Shame Check-Ins**: Drift-proof Web Worker countdown, shrinking visual progress bar, inline **Brain Dump**, and 1-tap `Done`, `Partly`, or `Changed` check-ins.
- **Private by Design**: Runs 100% in your browser — your calendar events stay strictly between your browser and Google Calendar, with zero tracking or backend servers.

## Local Development

```bash
npm install
npm test
npm run dev
```

## Deploying to GitHub Pages for Beta Testers

This repo includes an automated GitHub Pages workflow ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) and a tester feedback form ([.github/ISSUE_TEMPLATE/tester-feedback.yml](.github/ISSUE_TEMPLATE/tester-feedback.yml)).

1. **Enable GitHub Pages**: In your GitHub repo, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
2. **Set `VITE_GOOGLE_CLIENT_ID`**: Go to **Settings → Secrets and variables → Actions → Variables → New repository variable** and add `VITE_GOOGLE_CLIENT_ID` with your Google Cloud Web OAuth Client ID (`...apps.googleusercontent.com`).
3. **Configure Google Cloud OAuth for Beta Testers**:
   - In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials), add `https://<your-github-username>.github.io` (no trailing slash or repo path) under **Authorized JavaScript origins**.
   - In **Google Auth Platform → Audience**, keep publishing status set to **Testing** and add your testers' email addresses (up to 100 users) under **Test users**.

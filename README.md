# Cooldown

Created by [Bedinski](https://github.com/Bedinskii) · [cooldown.bedinski.com](https://cooldown.bedinski.com)

A [Spicetify](https://spicetify.app/) extension for temporarily snoozing tracks and artists on Spotify Desktop. It can also auto-snooze songs you keep skipping in the first few seconds.

![Cooldown](assets/preview.png)

## Installation

Cooldown runs in the Spotify desktop client through Spicetify. It doesn't need Premium.

### 1. Install Spicetify

Windows (PowerShell):

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex
```

macOS / Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/spicetify/cli/main/install.sh | sh
```



### 2. Make sure Marketplace is installed

If you don't see Marketplace in Spotify's top-left corner:

Windows (PowerShell):

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/marketplace/main/resources/install.ps1 | iex
```

macOS / Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/spicetify/marketplace/main/resources/install.sh | sh
```

### 3. Install Cooldown

Open Marketplace, go to Extensions, search for Cooldown, and install it. You should see a moon icon in the playbar once it loads. Marketplace handles updates automatically.

### Manual installation

Download `dist/cooldown.js`, put it in your Spicetify [Extensions folder](https://spicetify.app/docs/customization/extensions#manual-installation) as `cooldown.js`, and run:

```bash
spicetify config extensions cooldown.js
spicetify apply
```

Manual installs don't auto-update.

## Usage

Right-click any track or artist (multi-select works too) and open `Cooldown (Snooze)`. Pick a preset from 1 hour up to 30 days, or pick `Custom…` to enter a duration or an end date. Right-clicking a single item that's already snoozed shows `Un-snooze now`.

In the playbar, left-click the moon icon to open the dashboard. Right-click it to quick-snooze whatever is playing with your default duration (7 days by default). The tooltip shows how many items are currently snoozed.

Auto-Cooldown is on by default. If you skip a track within the first 15 seconds 3 times, it gets snoozed for 7 days and you can undo it from the top of the Snoozed tab. You can tweak all the thresholds or turn Auto-Cooldown off in Settings.

To move your list to another machine or keep a copy, export and import JSON under Backup & Data (merge or replace).

## Troubleshooting

If Cooldown stops showing up after a Spotify update, run these in order:

```bash
spicetify apply
spicetify backup apply
spicetify update
spicetify restore backup apply
```

If playback pauses on its own, you probably hit a run of snoozed tracks. Cooldown pauses after 25 consecutive auto-skips so it doesn't loop forever. Un-snooze some items or raise the limit in Settings.

If an entry shows a short ID instead of a title, Spotify's metadata call failed (usually offline or rate-limited). It fills in the real name and cover art the next time that track plays.

If Auto-Cooldown isn't triggering when you expect it to, check the basics: tracks shorter than `skip threshold + 5s` are ignored, listening past 50% clears the skip streak, streaks expire after 48 hours by default, and Cooldown's own auto-skips never count.

## Reporting a bug

Open an issue with:

- your OS, Spotify version, and Spicetify version
- steps to reproduce
- what you expected vs what happened
- the track or artist URI, if it's specific to one
- any console errors or screenshots

> [!CAUTION]
> Don't post tokens, cookies, auth headers, or other secrets in an issue.

## FAQ

**Does this remove songs from playlists or Liked Songs?**
No. It just skips them during playback until the snooze expires or you un-snooze them.

**What about features and collaborations?**
If "Respect snoozed artists" is on (the default), Cooldown checks all credited artists on the track, not just the main artist.

**Does it affect podcasts or ads?**
No. Only Spotify tracks and local audio files are handled.

**Does it work on mobile?**
No. Spicetify is desktop only.

**Where is my data stored?**
In Spotify's `localStorage` under `cooldown:v1:*` keys. Use Backup & Data in the dashboard to export or import JSON. To uninstall manually, run `spicetify config extensions cooldown.js-` followed by `spicetify apply`.

## Privacy

Cooldown sends a small anonymous check-in once a day so I can see roughly how many people are using it. It only counts active installs and version numbers. It **never** collects your Spotify account, username, email, listening history, or what you snooze. Everything you snooze stays on your device.

You can turn this off anytime in **Settings** by disabling **Send anonymous active-user ping**.

## Development

```bash
npm install
npm run build
npm run watch
```

Source lives in `src/` and bundles to `dist/cooldown.js` with esbuild.

## License

MIT.

Cooldown isn't affiliated with, endorsed by, or sponsored by Spotify AB. Spotify is a trademark of Spotify AB.

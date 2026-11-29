# MyMovie for Samsung TVs

The same app as on the Android TV (same screens, profiles, Continue watching, My List, search,
Georgian / Russian / English), packaged as a Samsung **Tizen** web app. Made for a 2017
**UE55MU6255** (Tizen 3.0); newer Samsung TVs run it too.

| File | What it is |
|---|---|
| `tizen.js` | What the Android app's Java code does: remote control, Back/exit, translations, trailers, and the video player |
| `config.xml` | The app's settings (name, id `MyMovieTV1.MyMovie`, permissions) |
| `icon.png`, `fonts/` | App icon; Noto Sans Georgian (SIL Open Font License), because 2017 TVs sold outside Georgia have no Georgian letters |
| `../tools/samsung/build.js` | Builds `samsung/build/` from `app/src/main/assets/tvui.html` + the files above |
| `../tools/samsung/preview.js` | Shows the build in a PC browser (layout, site pages, player) |

## How it differs from Android

- **The 2017 TV's browser engine is old (about Chrome 47).** The build rewrites the
  screens' newer styling (CSS variables, `gap`, `inset`, grid) into what it understands, and
  stops with an error if anything newer is left.
- **The video player** is the site's own player (Playerjs). Samsung apps can't put a script
  inside it, so the app drives it through the player's message interface (`{api:"play"}`,
  `{api:"seek",set:…}`) and reads its time reports for Continue watching.
  Remote: **OK / Play-Pause** = play/pause, **Left/Right** = 10 s (hold for 60 s),
  **⏪ ⏩** = 60 s, **Back** = close. The player's own menus (audio, subtitles, episodes) can't be reached
  with the remote.
- **Trailers** (YouTube) play, but only Back works on them.
- **Updates** aren't automatic: install the new version from the PC (below).
- **Cloudflare:** if gemovie.tv turns on its "checking your browser" page, this TV's engine
  can't pass it; the app says so. Right now the site doesn't use it.
- If the site moves again, the app follows its redirect by itself.

## Build

```bash
node tools/samsung/build.js
```

To look at it on the PC first: `node tools/samsung/preview.js`, then open http://localhost:8790/
(arrows, Enter, Backspace = Back).

> **MyMovie on a 2017 Samsung can't play movies (since Nov 2026).** gemovie.tv's new player
> (videodb v2) is written in JavaScript the TV's WebKit 538 engine can't run (const, class, async).
> Browsing works; playback needs a newer TV or the Android app. **Kinogo** (below) plays fine.

## Kinogo for Samsung (`samsung/kinogo/`)

The Android Kinogo app's screens with `kinogo-tizen.js` around them. Movies play in the TV's own
video player (AVPlay), so the old browser engine doesn't matter: HLS/MP4 servers play directly;
web-player servers are searched for a plain stream (ok.ru, or a .m3u8/.mp4 in the player page),
the rest are skipped to the next server. Kinogo's 3456x1440 versions are capped (a 2017 set
refuses them). Tested on a UE55MU6225: catalogue, HLS server at 1080p, ok.ru at 1080p.

**Updates without a PC:** the app starts with `boot.html`/`boot.js`, which opens the newest page the TV
has. At start the app checks `samsung/kinogo/dist/version.txt` on GitHub; a newer
`dist/index.html` is downloaded and used from the next start (one that fails to start twice is
set aside). GitHub rebuilds `dist/` on every Kinogo change (`.github/workflows/samsung-kinogo.yml`).
Only changes to `config.xml` (permissions, name) need a new install from a PC.

## Put an app on the TV (once, with the PC on the same network as the TV)

1. **Developer mode on the TV:** open **Apps**, type **1 2 3 4 5** on the remote, switch
   **Developer mode** on, enter the PC's IP address, then restart the TV properly (unplug it
   for 30 s; standby isn't enough). "Developer Mode" then shows on the Apps screen.
2. **Certificate for this TV:** Samsung only installs apps signed for that exact TV. In VS Code
   (Tizen extension) run **Tizen: Create Certificate**: Samsung, TV, a new author certificate,
   sign in with the Samsung account; the TV's ID (DUID) goes into the distributor certificate.
   The standalone Certificate Manager only works when VS Code started it.
3. **Install** (builds, signs, registers the certificate on the TV, installs, starts):

   ```bash
   bash tools/samsung/install.sh kinogo <TV-IP> <certificate profile>
   bash tools/samsung/install.sh mymovie <TV-IP> <certificate profile>
   ```

   2017–2018 TVs (Tizen 4.0 and older) reject every app with `install failed[118]` until the
   certificate's `device-profile.xml` is copied to `/home/owner/share/tmp/sdk_tools/` on the TV
   (Samsung's "Permit to install applications"); the script does that each time.

**Test builds:** add `--debug <pc-ip>:8765` and run `node tools/samsung/debug-server.js` on the PC.
The app then reports errors and player messages to the PC, and runs checks sent with
`curl --data-binary "<javascript>" http://localhost:8765/push` (Samsung's own debugger isn't
available on every TV). The PC's network must allow incoming connections (Windows: Private network).

# Car Tracker

Live at **https://home.esemay.com/car-tracker/** (served from the `car-tracker/` folder of
`shawnaruch.github.io`; keep the two copies in sync when you change the code).

An iPhone web page that logs your GPS position once per second while you drive,
saves it to a Google Sheet, and matches photos to the spot where they were taken.

- `index.html` is the tracker. Big Start/Stop button, live speed and accuracy, upload status.
- `match.html` matches photos to the track and exports CSV or GPX.
- `apps-script/Code.gs` is the small Google script that writes rows into your Sheet.

## Setup (about 5 minutes, one time)

### 1. Google Sheet + script
1. Create a blank Google Sheet (name it "Car Tracker").
2. **Extensions > Apps Script**. Delete what's there and paste in all of `apps-script/Code.gs`.
3. Change `SECRET` near the top to a long random string. Save. (`SHEET_ID` can stay blank when
   the script is opened from the Sheet.)
4. **Deploy > New deployment**. Click the gear and choose **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Click Deploy and allow the permissions. Google will warn that the app is unverified,
   because it's your own script. Click Advanced, then Go to (project name).
6. Copy the **Web app URL** (it ends in `/exec`).

If you edit the script later, use **Deploy > Manage deployments > Edit > New version**.
That keeps the same URL.

### 2. Phone
1. Open the tracker URL in Safari on your iPhone.
2. Open **Settings** on the page, paste the `/exec` URL and your secret, then tap **Send test point**.
   A row with trip `TEST` should show up in the Sheet.
3. Shortcut: open `https://home.esemay.com/car-tracker/#secret=YOUR_SECRET&url=YOUR_EXEC_URL` once
   and both settings are saved. The part after `#` never leaves the phone.
4. Optional: Share > **Add to Home Screen** so it opens like an app.
5. iPhone Settings > Privacy & Security > Location Services > Safari Websites: **While Using** and **Precise Location** on.

## Driving
- Mount the phone, plug it in, open the page, tap **Start**.
- **Keep the page on screen.** iOS stops GPS for websites when the screen locks or
  you switch apps. The page asks iOS to keep the screen awake. If that fails, set
  Settings > Display & Brightness > Auto-Lock to Never for the drive.
- Points are saved on the phone first and uploaded every 15 seconds. If you lose
  signal they wait and upload later. Nothing is dropped unless you clear Safari's data.
- Tap **Stop** at the end. Each Start begins a new `trip` id.

## Sheet columns
| column | meaning |
|---|---|
| `time_utc` / `unix_ms` | when the sample was taken |
| `local_time` | same time in the script's time zone (File > Settings in Apps Script) |
| `lat`, `lon`, `accuracy_m` | position and its radius of uncertainty |
| `speed_mph`, `heading_deg` | from the GPS chip, blank when stopped or unknown |
| `fix_age_ms` | how old the GPS reading was when sampled |
| `repeated_fix` | `yes` when the GPS hadn't produced a new reading that second |
| `trip` | start time of the drive, e.g. `20261203T142201` |

At one row per second, an hour of driving is 3,600 rows. A Sheet tops out around
600,000 rows at this width, so start a new Sheet (or archive the tab) after roughly
150 hours of driving.

## Matching photos
Open `match.html`, pick photos, tap **Load from Google Sheet**, then **Match**.
Each photo's capture time is read from its EXIF data and placed between the two
nearest GPS seconds.

- **Camera clock correction**: use this for a separate camera whose clock is off.
  Take a photo of the phone's clock, compare, and enter the difference in seconds.
- **Time zone**: iPhone photos record their zone. Most dedicated cameras don't, so set it.
- **Download track (GPX)** gives you a standard track file. Lightroom Classic
  (Map > Tracklog), GeoSetter, HoudahGeo and `exiftool -geotag track.gpx DIR`
  can use it to write the GPS position into the photos themselves.

Running the matcher on a computer works best. On iPhone, the photo picker can
change or strip metadata from the files it hands to Safari.

## Privacy
Your Apps Script URL and secret are stored only in your phone's browser, never in
this repo. Anyone who has both can read and write your track, so keep the secret private.

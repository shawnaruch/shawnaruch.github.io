# Car Tracker

Live at **https://home.esemay.com/car-tracker/** (served from the `car-tracker/` folder of
`shawnaruch.github.io`; keep the two copies in sync when you change the code).

An iPhone web page that logs your GPS position once per second while you drive and
saves it as a text file. No accounts, no Google, no server.

- `index.html` is the tracker. Start/Stop, live speed and accuracy, list of saved trips.
- `match.html` matches photos to the track and exports CSV or GPX.

## Where the data goes
1. **On the phone, every second.** Each point is written to the browser's storage on the
   phone (IndexedDB) the moment it's recorded, so a crash or reload loses nothing.
2. **To a text file when you tap Stop.** The trip downloads as `car-trip-YYYYMMDDTHHMMSS.csv`
   to Files › Downloads. Saved trips are also listed on the page with Save CSV, Save GPX and Delete.

**Add it to the Home Screen** (Safari Share › Add to Home Screen). [Likely] Safari can clear
storage for websites you haven't opened in 7 days; Home Screen apps are exempt. The
downloaded CSV files are never cleared either way.

## Driving
- Mount the phone, plug it in, open the page, tap **Start**.
- **Keep the page on screen.** iOS stops GPS for websites when the screen locks or you switch
  apps. The page asks iOS to keep the screen awake; if that fails, set Auto-Lock to Never.
- First time only: allow location. iPhone Settings › Privacy & Security › Location Services ›
  Safari Websites: **While Using**, **Precise Location** on.

## File columns
| column | meaning |
|---|---|
| `time_utc`, `local_time`, `unix_ms` | when the sample was taken |
| `lat`, `lon`, `accuracy_m` | position and its radius of uncertainty |
| `altitude_m`, `alt_accuracy_m` | height above sea level, when the GPS gives it |
| `speed_mph`, `heading_deg` | from the GPS chip, blank when stopped or unknown |
| `fix_age_ms` | how old the GPS reading was when sampled |
| `repeated_fix` | `yes` when the GPS hadn't produced a new reading that second |
| `trip` | start time of the drive in UTC |

An hour of driving is 3,600 rows, about 600 KB.

## Matching photos
Open `match.html`, pick photos, then either **Load trips saved on this phone** or pick one
or more `car-trip-….csv` files, and tap **Match**. Each photo's capture time is read from its
EXIF data and placed between the two nearest GPS seconds.

- **Camera clock correction**: for a separate camera whose clock is off. Photograph the phone's
  clock, compare, and enter the difference in seconds.
- **Time zone**: iPhone photos record their zone. Most dedicated cameras don't, so set it.
- **Download track (GPX)**: Lightroom Classic (Map › Tracklog), GeoSetter, HoudahGeo and
  `exiftool -geotag track.gpx DIR` can write the positions into the photos themselves.

Matching on a computer with the CSV files works best. On iPhone, the photo picker can change
or strip metadata from the files it hands to Safari.

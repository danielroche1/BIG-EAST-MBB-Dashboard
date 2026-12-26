# BIG EAST MBB Dashboard

Independent analytics project by Daniel Roche. Not affiliated with the BIG EAST Conference.

Public GitHub Pages site: https://danielroche1.github.io/BIG-EAST-MBB-Dashboard/

## Operations

A GitHub Actions workflow runs twice daily (14:32 and 19:32 UTC) and on manual dispatch. It validates the code and snapshots, retrieves public feeds, commits data, and deploys a static site artifact. No spreadsheet, private service, credentials, local computer, or ChatGPT is needed. GitHub scheduled runs may be delayed.

| Data | Primary | Recovery |
|---|---|---|
| BIG EAST results / schedules | ESPN team schedules | ESPN scoreboard for known fixtures; retain last verified records on failure |
| AP poll | ESPN | last verified poll; game-day ranks are not overwritten |
| NET, official quadrants, WAB | NCAA national tables | last verified national release; no partial rankings or invented quadrant records |
| KPI, KenPom, BPI, SOR, WAB, Torvik and SOS | Warren Nolan team sheets | retain last verified all-team ratings; NCAA WAB rank when current |
| Conference records | ESPN standings | matched Sports Reference season totals, when available |
| Statistics | TeamRankings Division I and Sports Reference all-game totals | switch only after a complete validated comparison; last verified data otherwise |

The NCAA release date and through-games date are distinct. Monday releases alone enter weekly NET history. A missed Monday is left missing unless the actual dated release is available. Game-level quadrants use current opponent NET and reported location, while résumé records use the official NCAA classification. The UI shows feed dates and discrepancies.

A new season begins November 1; the final prior season snapshot and NET history are retained under data/seasons. During the off-season the final dashboard remains available. If a new-season schedule is unavailable, the old season remains published. NCAA membership changes affecting BIG EAST require a reviewed schedule-ID update; other comparison league counts derive from the national table.

Source files: index.html, scripts/common.mjs, scripts/feeds.mjs and scripts/refresh.mjs. Run `node --test scripts/test.mjs` (Node 22+) for regression tests; `node scripts/refresh.mjs` for a live refresh. Initial data migrated from a verified public-facts snapshot (NET and rankings through Dec 23, 2026; stats through Dec 22). The fixture is for regression tests, never used by the live feed pipeline. Existing Python script is obsolete.

GitHub Pages Settings → Build and deployment → Source must be **GitHub Actions**. The workflow uploads only index.html and public data. Source errors are shown in both workflow logs and the dashboard. Publisher changes may require maintenance; no feed availability is guaranteed.

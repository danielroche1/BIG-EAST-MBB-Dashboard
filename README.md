# BIG EAST MBB Dashboard

Personal, independent men's college basketball analytics dashboard developed by Daniel Roche.

**Migration status:** Site and scheduled pipeline files are committed. First end-to-end live refresh and GitHub Pages publication still need verification. The previous private dashboard remains separate.

## Website
After enabling Pages: https://danielroche1.github.io/BIG-EAST-MBB-Dashboard/

## GitHub Pages setup
1. Go to repository Settings → Pages.
2. In Build and deployment, select Deploy from a branch.
3. Choose main and /(root), then save.
4. Verify publication status and open the website.

## Automated updates
Workflow: .github/workflows/update-dashboard.yml

Runs at 14:32 and 19:32 UTC daily. You can run it now from Actions → Refresh BIG EAST MBB data → Run workflow. The GITHUB_TOKEN requires Contents: write. If pushes fail, inspect Settings → Actions → General → Workflow permissions.

Data outputs: data/current.json and data/seasons/YYYY-YYYY.json. Historical NET snapshots are captured Mondays only. No Excel workbook is required.

## Current coverage
- Six dashboard views, column sorting, team profiles, per-team comparisons.
- ESPN game scores and future schedule retrieval; Warren Nolan NET retrieval.
- Team Statistics remains unavailable until a validated public feed is added.
- KPI, KenPom, BPI, SOR, WAB and Torvik are not yet integrated.
- Full feed backup strategy and automatic rollover tests are still outstanding.
- If no verified data is published, the interface displays a warning instead of fictional figures.

## Data rights
Only publish permitted public data. The project is not affiliated with the BIG EAST Conference. Do not publish any staff judgments, restricted materials, or official logos without authorization.

## Local development
Install requirements: python -m pip install -r requirements.txt
Run: python scripts/refresh.py
Override season if needed by setting SEASON_END_YEAR=2027.

**Independent analytics project by Daniel Roche. Not affiliated with the BIG EAST Conference.**

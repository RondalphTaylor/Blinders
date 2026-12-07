# Blinders

Blinders helps you keep a desktop YouTube visit aligned with a focus objective. The pilot runs in Chrome with the dashboard and API stopped.

## Install the pilot

If you have the built folder, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select **extensionVite/dist** (the folder containing manifest.json). Pin Blinders. Reload any YouTube tabs that were already open when you installed or reloaded the extension.

To build from a checkout, use Node 24 and run these commands from the repository root.

```powershell
cd extensionVite
npm ci
npm test
npm run lint
npm run build
```

After editing, build again, click **Reload** on the extension card and refresh the YouTube tab. To run the offline browser integration test after building, use `npx playwright install chromium --no-shell` and `npm run test:browser` in extensionVite. It launches a temporary profile.

## Try a session

1. Open the popup. Enter **Prepare for my database exam**, keywords **PostgreSQL, database indexes**, and a duration of 5 minutes. Start the session and reopen the popup to see the remaining time.
2. On www.youtube.com, search for a lecture with **PostgreSQL** in its title. Open it. Search and the lecture should remain available.
3. Click a suggested video whose title contains neither keyword. When its metadata loads, Blinders should pause playback and show your objective. Open the popup and check that the total increased once.
4. Select **Continue this once**, then press Play if needed. Navigate to Shorts. The wall should appear again. **Return to YouTube home** should take you to the homepage without another intervention.
5. Open another Short, then **End session** in the popup. The wall should disappear. Another Short should leave the total unchanged. For an expiry check, repeat with a one-minute session and let it finish.

Explicit keywords match whole words or phrases, case-insensitively. If left blank, Blinders uses meaningful words from the objective. Missing or unconfirmed metadata leaves the video available.

During a session, open the desktop YouTube homepage. Blinders covers individual video and Shorts recommendations with readable titles that miss your focus terms. **Reveal** uncovers a recommendation for that homepage visit. Search remains available. Covers disappear when you leave the homepage or the session ends, and they do not add to the popup's watch-page intervention count.

On a desktop watch page, Blinders blurs suggestions in the recommendations list using the same focus terms. **Reveal** clears the blur until you navigate to another video or leave the page. The blur clears when the session ends.

To check the homepage prototype, confirm that Chrome shows Blinders **1.0.2** and that the popup shows an active timer. Use a YouTube profile whose homepage already displays recommendations. If YouTube shows “Try searching to get started,” the feed has no cards to cover.

## Data and permissions

The extension stores the active objective, keywords, a random session ID, an expiry timestamp and a cumulative intervention count in Chrome local storage. Ending or expiring the session removes its record. The counter survives browser restarts. Removing the extension clears its local storage. Page titles and video IDs are processed in the YouTube tab. There are no runtime network calls by the pilot. Site access is restricted to desktop YouTube, with storage for state and alarms for expiry.

## Repository

- **extensionVite** contains the React popup, MV3 worker, classifier and content script. The legacy account worker and guardrail components are outside the pilot bundle.
- **web** contains the optional Next.js account dashboard. Run `npm ci` and `npm run dev` there. Set NEXT_PUBLIC_API_URL to your local API origin.
- **api** contains FastAPI, SQLAlchemy, PostgreSQL models and Alembic. The application entry from api is `uvicorn app.main:api --reload`. The database check is `GET /`. For backend development use Python 3.12, a virtual environment, `pip install -r requirements.txt` and a disposable PostgreSQL database. Configure DATABASE_URL (asyncpg), DATABASE_SYNC_URL (sync driver), JWT_SECRET, JWT_ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET locally. The migration gaps documented in the audit prevent a clean authenticated setup from the current chain.

See the [repository audit and pilot plan](docs/pilot-audit.md) for implementation status, market research and release criteria.

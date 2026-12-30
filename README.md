# Blinders

Blinders helps you keep a desktop YouTube visit aligned with a focus objective. The pilot runs in Chrome with the dashboard and API stopped.

To try Gemini-generated focus rules, follow the [local setup and video checks](docs/youtube-relevance.md).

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
3. Open an unrelated video directly in a new tab after using **Show video** in search. When its metadata loads, Blinders should pause playback and show your objective. Open the popup and check that the total increased once.
4. Select **Continue this once**, then press Play if needed. Navigate to Shorts. The wall should appear again. **Return to YouTube home** should take you to the homepage without another intervention.
5. Open another Short, then **End session** in the popup. The wall should disappear. Another Short should leave the total unchanged. For an expiry check, repeat with a one-minute session and let it finish.

In keyword mode, explicit keywords match whole words or phrases, case-insensitively. Add or remove keyword chips in the popup during a session to update open YouTube tabs and keep the same timer. With no explicit keywords, Blinders uses meaningful words from the objective. Missing or unconfirmed metadata leaves the video available.

Choose **Save preset** after entering an objective, keywords, and duration. Select a saved **Focus preset** to fill the form, then start the session. Changes to the form apply to that session. Use **Update preset** to keep those changes for next time. During a session, **Save as preset** captures the current keywords and the original duration.

During a session, open the desktop YouTube homepage. Blinders covers video and Shorts recommendations with readable titles that miss your focus terms. **Show video** uncovers an individual recommendation for that visit. **Show game** uncovers a YouTube Playable. Search stays usable. On YouTube search pages, Blinders also covers off-topic video results while leaving the search field, channels and playlists accessible. **Show video** reveals a result for the current search. Covers reset when you change searches or end the session, and they do not add to the popup's watch-page intervention count.

The default keyword build blurs watch-page suggestions that miss your focus terms. Opening a revealed recommendation in the same tab gives that visit a one-time exception. The Gemini build scores recommendations locally. Explicit keywords add evidence without guaranteeing visibility once rules arrive. It covers suggestions below 60 points and keeps regular watch-page videos playable when opened. The cards follow YouTube's light or dark theme and clear when the session ends.

After reloading Blinders, check that the version on the Chrome extension card and in the popup header matches the `version` in `extensionVite/public/manifest.json`. For a homepage test, confirm the timer is active and use a YouTube profile that already displays recommendations. If YouTube shows “Try searching to get started,” the feed has no cards to cover.

## Data and permissions

The extension stores the active session, saved presets, and a cumulative intervention count in Chrome local storage. Ending or expiring the session removes its record. Presets and the counter survive browser restarts. Removing the extension clears its local storage. One-time exceptions use a short-lived destination ID in Chrome's in-memory session storage. The optional Gemini build sends the objective and focus terms to the local proxy, caches the generated rules for the browser session, and matches video metadata locally.

## Repository

- **extensionVite** contains the React popup, MV3 worker, classifier and content script. The legacy account worker and guardrail components are outside the pilot bundle.
- **web** contains the optional Next.js account dashboard. Run `npm ci` and `npm run dev` there. Set NEXT_PUBLIC_API_URL to your local API origin.
- **api** contains FastAPI, SQLAlchemy, PostgreSQL models and Alembic. The application entry from api is `uvicorn app.main:api --reload`. The database check is `GET /`. For backend development use Python 3.12, a virtual environment, `pip install -r requirements.txt` and a disposable PostgreSQL database. Configure DATABASE_URL (asyncpg), DATABASE_SYNC_URL (sync driver), JWT_SECRET, JWT_ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET locally. The migration gaps documented in the audit prevent a clean authenticated setup from the current chain.

See the [repository audit and pilot plan](docs/pilot-audit.md) for implementation status, market research and release criteria.

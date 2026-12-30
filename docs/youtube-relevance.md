# Try Gemini filtering in Blinders

The proxy uses Gemini 3.5 Flash-Lite. [Model and pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

## 1. Add your Gemini key

In [Google AI Studio](https://aistudio.google.com/app/apikey), copy your Gemini API key or choose **Create API key**. Add this line to `api/.env`, creating the file if needed.

```dotenv
GEMINI_API_KEY=your_key_here
```

Keep the key in this ignored file. The proxy sends your objective and optional focus terms to Gemini to generate structured rules. Video titles and descriptions are matched locally. [Google's API key guide](https://ai.google.dev/gemini-api/docs/api-key)

To let Gemini look up current or niche terms on the web, add `GEMINI_SEARCH_GROUNDING=1` to `api/.env` and restart the proxy. Search grounding is optional and has its own usage limits and pricing. [Google Search grounding](https://ai.google.dev/gemini-api/docs/google-search#pricing)

## 2. Start the local proxy

In PowerShell, switch to the repository's `api` folder. If the virtual environment already exists and has the dependencies installed, start the proxy directly.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.relevance:api --host 127.0.0.1 --port 8765
```

If you're setting up a fresh checkout and `.venv` is missing, run these commands from `api` before starting the proxy.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install fastapi uvicorn httpx python-dotenv
```

Leave the terminal open. Restart the proxy after changing the key. This local setup requires one Gemini key and runs independently of Postgres, the accounts API, and the YouTube Data API.

## 3. Build and reload the extension

In a second PowerShell terminal at the repository root, run the following. Skip `npm ci` if the extension dependencies are already installed.

```powershell
cd extensionVite
npm ci
$env:VITE_YOUTUBE_RELEVANCE = 'gemini'
npm run build
```

On `chrome://extensions`, reload Blinders or load `extensionVite/dist` as an unpacked extension. Refresh open YouTube tabs.

## Check filtering while scrolling

Start a session with the objective **Fix PostgreSQL replication lag**. When YouTube opens, Blinders requests rules and shares the cached result across tabs. A change to the objective or focus terms can generate new rules. Until Gemini responds, or if the proxy request fails, Blinders uses the local focus terms.

Scroll YouTube Home or the recommendations beside a video. Cards scoring below 60 points have a **Show video** button. Playables have a **Show game** button. Opening a regular watch page lets the video play. Check the proxy terminal while scrolling to confirm that loading more cards generates zero requests.

To check rule generation directly, open the local proxy docs, select **POST /youtube/focus-rules**, and submit this sample using **Try it out**. [Local proxy API docs](http://127.0.0.1:8765/docs)

```json
{"objective":"Fix PostgreSQL replication lag","keywords":""}
```

Expect HTTP 200 with arrays named `core`, `related`, `supporting`, and `exclusions`, plus an `intent` string. HTTP 429 means Gemini reached a rate or quota limit. HTTP 504 means the proxy stopped waiting after 20 seconds.

## How scoring works

The scorer requires core or related evidence. A core title match earns 75 points and a core description match earns 60. Related matches earn 35 or 20, supporting matches earn 15 or 10, and exclusions subtract 70 or 35. A matching intent adds 10 or 5. An explicit keyword adds 10 and counts as related if uncategorized. Two related and two supporting phrases can contribute. Other categories count once. The 0-100 score is a decision rule, not a probability. Use the scorer's returned `matches` for local debugging.

Rules are shared across tabs for up to 12 recent objective and keyword combinations. After a failed request, start a new session to retry the same combination. Older extensions can still call `/youtube/focus-phrases`.

## Offline verification

From `extensionVite`, run `npm test`, `node tests/benchmark.mjs`, and after the Gemini build, `npm run test:browser -- --gemini`. Run `npm run test:browser` after a default build. From `api`, run `.venv\Scripts\python.exe -m pytest test_relevance.py` with pytest installed.

The benchmark uses 200 synthetic cards and hand-written rules for ten objectives, split by objective into development and held-out halves. Flat matching uses the same positive terms. Both halves must preserve at least 43 of 50 useful videos and cover at least 45 of 50 distractions with scoring. These fixtures check the decision logic. Evaluate live model output and real feeds separately before release.

## Search results

Try a specific objective and search for both directly relevant videos and broader topics. Gemini selects core and related phrases for each goal. No topic automatically receives core weight. While rules load or if the proxy fails, the Gemini build looks for two distinct meaningful objective words across title and snippet, or one for a single-word goal. Explicit keywords use whole-phrase matching during fallback.

Blinders checks video titles and available description snippets locally. It does not send the search query to Gemini or insert new recommendations. Try **Show video**, change the query, then end the session to check that covers reset.

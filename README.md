# Clear Air Window

A cricket captain can compare Pune practice grounds and time windows, inspect station evidence and choose a session with explicit uncertainty. The React app starts in a local replay with no AWS account required. The live path uses AWS Amplify Gen 2 in Mumbai.

## Published app

[Open Clear Air Window](https://main.d41me18oxlh9m.amplifyapp.com). The main branch is a manual Amplify Hosting release wired to the Mumbai sandbox. To use a live account, switch off Demo mode and sign in or create an account. Add your grounds, then wait for the next scheduled ingestion before expecting every forecast. The public demo uses a fixed replay clock.

**Share plan** creates a read-only link for teammates. It contains the ground name, date, slot, hourly AQI range, confidence, model contribution, and station names, distances and times. It omits private notes, ground coordinates, identifiers and squad settings. The browser decodes the URL fragment locally. This is a snapshot, not a signed or revocable invitation. Anyone who receives the link can read or alter its contents. Demo and simulation links are labelled.

A new public release incurs AWS usage. After running the tests and building against the correct backend, you can update the existing manual hosting branch from PowerShell with `./scripts/publish.ps1 -AppId d41me18oxlh9m`. This verifies the release files before uploading. Removing this sandbox will also disconnect sign-in and live data on this site. Amplify Hosting and CDK bootstrap resources have separate lifecycles.

## Try the local demo

Use Node 22.13+ or Node 24 and npm. Run these commands from the project root.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. Demo grounds and practice settings stay in this browser. Demo edits do not affect captain accounts. The map uses online OpenStreetMap tiles. The recorded estimates, chart and manual coordinate fields work when tile requests fail. No live air API is required for the demo.

1. Look at the recommendation for **SPPU Main Ground**. Demo time is fixed at **15 December 2026, 6:15 am IST**. Today and Tomorrow refer to this replay.
2. Click any comparison cell to inspect the model share, station distances, ages, raw weights and exclusions. The selected map and chart follow the ground name you choose.
3. Set **Simulate stale station** to **Pune University**. Its report moves from 15 minutes old to 4 hours 15 minutes old, holding the measured value fixed for the experiment. The morning estimate loses confidence and the suggested ground changes. Reset restores the recording.
4. Under **Grounds**, select a point, name it and save. Under **Practice settings**, choose days, slots and intensity. Check the sensitive-player option to shift the guidance down one band.

## Architecture

```mermaid
flowchart LR
  EB[EventBridge every 30 minutes] --> I[Ingestion Lambda]
  I --> C[CPCB via data.gov.in]
  I --> O[OpenAQ v3]
  I --> M[Open-Meteo CAMS]
  I --> D[(DynamoDB)]
  A[Amplify Hosting] --> U[React + Vite]
  U --> Auth[Cognito email sign-in]
  U --> G[Amplify Data and AppSync]
  G -->|Owner CRUD| D
  G -->|getRecommendation| L[Estimation Lambda]
  L -->|Owner check and time queries| D
  F[Recorded fixtures] --> E[Local shared engine] --> U
```

The scheduled Lambda reads the coordinate fields from saved grounds. It fetches providers independently, rejects invalid readings, merges duplicates, checks recent history and saves hourly model values per rounded coordinate. A failed provider is reported in the last run. The recommendation Lambda verifies the Cognito identity against each requested ground before reading shared environmental observations. API credentials stay in the ingestion function. The browser has no DynamoDB credentials for the shared records.

| Store | Key | Retention |
| --- | --- | --- |
| Ground | Amplify ID, Cognito owner | Until removed |
| PracticePreference | Amplify ID, Cognito owner | Until removed |
| Station | stationId, lastReportedAt | Latest known observation |
| Reading | STATION#id + TS#UTC | 7 days |
| Forecast | POINT#lat,lon + HOUR#UTC | 3 days |
| IngestionRun | CITY#pune + RUN#UTC | 14 days |

The extra preferences model keeps recurring settings in a captain's account. Historical tables use CDK inside Amplify so the Lambda roles can have narrowly scoped access and DynamoDB TTL. [TTL deletion is asynchronous](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html). Freshness uses observation time rather than deletion or download time.

## How recommendations work

All tunable model parameters are in [shared/config.ts](shared/config.ts). Internally times are UTC ISO strings. Practice hours align to whole hours in Asia/Kolkata.

- Use valid readings within 25 km and 6 hours. Reject future or negative observations. Zero is valid. Flag identical values across six hours of continuous observations. Combine duplicate names or stations within 200 m, retaining the newer timestamp. Only combine pollutants from matching observation times.
- For each particulate, weight each station by `exp(-distanceKm/5 - ageHours/2)`. The weighted average is S. Station confidence C equals `1 - exp(-2.5 × sum(weights))`. High begins at 0.70 and Medium at 0.40.
- Compare observations at most two hours old with forecasts at those stations and observation hours. Clamp the weighted median ratio to 0.5–2.5. Blend S and the corrected model with respective shares C and 1−C. Future hours use the model with bias and confidence decaying over six hours. When forecasts are missing, only the current hour can use stations alone.
- Apply the supplied Indian particulate breakpoints with rounding and linear interpolation. Use PM10 when PM2.5 is missing and the higher sub-index when both are available. The last open-ended bands are capped at 500 µg/m³ for PM2.5 and 600 µg/m³ for PM10 as configurable assumptions. AQI caps at 500.
- The heuristic half-width is 4 plus 32 times the missing confidence plus the AQI change from one weighted concentration standard deviation. Limit the range to 0–500. These are uncertainty guides, not calibrated probabilities.
- Compare remaining hours of in-progress windows. Use the peak hourly upper bound and weakest confidence for each complete window. Among windows whose intervals intersect the smallest upper bound's interval, prefer higher confidence and show **Too close to call**. Elapsed or incomplete windows do not compete.
- Use the upper AQI bound for the supplied guidance limits 100, 200 and 300. Sensitive squads use 50, 100 and 200. Intensity describes the planned session. It does not change observed air quality.

**AQI (hourly estimate)** adapts the supplied particulate bands to short-term observations. The official index uses 24-hour particulate averages and additional pollutants. This planning aid is not medical advice.

## Source checks

Copy `.env.example` to `.env` only if the file does not exist. Enter your two keys locally. Never prefix a key with `VITE_`. Keep `.env`, generated Amplify outputs and private verification samples out of version control.

```sh
npm run check:sources
npm run plan:live
```

The second command runs the live Pune comparison in your terminal without deploying AWS. It prints each station's timestamp and the current comparison for the seeded grounds. Only the cloud ingestion path has historical readings for flat-line detection.

This checks Pune responses and validates their shapes. If the CPCB city filter is empty, the same resource is queried without the filter to verify the key against a real observation. This produces an explicit coverage warning. Data from other cities never enters a Pune estimate. If a credential cannot be verified, the command fails. Local samples are written under ignored `.tmp/`. Never post sample URLs containing credentials.

- [CPCB / data.gov.in](https://www.data.gov.in/resource/real-time-air-quality-index-various-locations) uses resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69` and `DATA_GOV_IN_API_KEY`. The live public sample in `fixtures/cpcb.json` covers Andhra Pradesh. Its field IDs include `avg_value` and `last_update`. The adapter treats PM averages as µg/m³. The sample does not specify an averaging period or unit. Confirm the feed's measurement semantics before using it for real practice decisions.
- [OpenAQ v3](https://docs.openaq.org/using-the-api/geospatial) uses `OPENAQ_API_KEY` in the X-API-Key header. The search is latitude,longitude and at most 25,000 metres. Parser tests cover the authenticated Pune University response in `fixtures/openaq-pune.json` and the published [locations](https://docs.openaq.org/resources/locations) and [latest](https://docs.openaq.org/resources/latest) examples.
- [CAMS via Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) provides hourly PM2.5 and PM10 without a key for non-commercial use. Model resolution is coarse, about 45 km for the global atmospheric forecast. Several grounds can share a forecast.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the base map.

The demo station file is a normalized subset of [OpenAQ's public archive](https://docs.openaq.org/aws/about). It uses the 6 am IST records from December 15 for [Pune University](https://explore.openaq.org/locations/3409439), [Shivajinagar](https://explore.openaq.org/locations/11613) and [Hadapsar](https://explore.openaq.org/locations/60658). The matching Open-Meteo response is in `fixtures/pune-model.json`, ordered by the three seed grounds then these three stations. A new demo ground uses the nearest recorded model point within 25 km. The live path requests each coordinate. The seeded locations are approximate and distance comparisons refer to the included stations. The replay is illustrative, not a reconstruction of all reports available that day.

## Mumbai sandbox

**These commands provision paid AWS resources.** Set up an AWS profile with appropriate Amplify Gen 2 permissions and use Mumbai. Choose one of the following paths. Recheck the active account before provisioning.

The AWS account and region need [CDK bootstrapping](https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping-env.html) once before deployment. This is a separate account-level change. It creates persistent resources and a privileged CloudFormation execution role. Use an account administrator's approved configuration. If a stored CLI login expires, use `aws login --region ap-south-1` to renew it.

For an initial deployment from the local keys, `npm run sandbox:deploy` first requires both live checks to pass. It supplies each key through standard input to the Amplify secret command, then runs a one-time sandbox deployment. If secrets already exist, retry with `npx ampx sandbox --once` instead of creating new secret versions.

For manual secret entry and a watched sandbox on PowerShell use the following commands.

```powershell
$env:AWS_REGION = 'ap-south-1'
$env:AWS_DEFAULT_REGION = 'ap-south-1'
npm run check:sources
# Continue only when all three checks pass.
npx ampx sandbox secret set DATA_GOV_IN_API_KEY
npx ampx sandbox secret set OPENAQ_API_KEY
npx ampx sandbox
```

Restart the dev server once `amplify_outputs.json` exists. Turn off Demo mode to create and verify a captain account. Add grounds, allow up to one scheduled interval, then check **Planner**. Compare isolation with a second account. A new ground can have incomplete forecasts until the next successful ingest.

For [Amplify Hosting branch deployment](https://docs.amplify.aws/react/deploy-and-host/fullstack-branching/custom-pipelines/), connect the repository in the Mumbai Amplify console, select the branch and an appropriate service role, and configure both [Amplify secrets](https://docs.amplify.aws/react/build-a-backend/functions/environment-variables-and-secrets/) for that branch before building. Use Node 22.13+ and the included `amplify.yml`. The backend runs `ampx pipeline-deploy`, then Vite builds `dist/`. Sandbox secrets and outputs are separate from branch resources.

### Cost and cleanup

A schedule every 30 minutes runs 48 times a day per environment. Each forecast refresh writes up to 56 hourly items per unique point. Additional charges can include DynamoDB reads and writes, Lambda, AppSync, logs, hosting builds, transfer and Cognito. Check [AWS pricing](https://aws.amazon.com/pricing/) and set a budget. Free-tier eligibility varies. Stopping a local watcher leaves its deployed schedule running. Use `npx ampx sandbox delete` when you intend to remove the sandbox and inspect retained resources separately.

## Verification and boundaries

```sh
npm test
npm run build
npm run dev
# In a second terminal, with Chrome installed
npm run test:browser
```

The browser check uses Playwright Core at 1440 and 390 px, with `APP_URL` and `BROWSER_CHANNEL` overrides. It exercises the confidence change, date selection, drill-down, map placement, ground edits, deletion and settings persistence. The AWS SDK is mocked for scheduled ingestion tests. Local success does not establish cloud connectivity.

This is a single-city hackathon configuration. Discovery is capped at 24 particulate locations and the planner accepts up to 12 grounds. At larger scale replace small-table scans with indexed city partitions and coordinate aggregation.

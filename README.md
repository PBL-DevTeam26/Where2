# ExploreXP

## Start MVP v2 fra et nyt clone

Brug Docker med Compose, Node.js 22.13+ og Python 3.14 til serving. Kør trinnene fra repositoryets rod i PowerShell. Lad API, ML og Expo køre i hver sin terminal.

1. **PostgreSQL.** Kør `docker compose -p explorexp up -d --wait db`. Compose opretter et lokalt volume og binder PostgreSQL til `127.0.0.1:55433`. API'et bruger Compose-konfigurationen som standard.
2. **ML.** Kør `cd services/ml`, `python -m venv .venv`, `./.venv/Scripts/python.exe -m pip install -r requirements-serving.txt` og `./.venv/Scripts/python.exe app.py`. Flask indlæser den trænede model fra Git. På `http://127.0.0.1:8101/health` skal `mode` være `mvp_v2` og `ready` være `true`.
3. **API.** Kør `cd services/api`, `npm.cmd ci` og `npm.cmd start`. API'et initialiserer databasen automatisk med katalog v2.3. Den samme bootstrap kan køres separat med `npm.cmd run db:bootstrap`. API'et svarer på `http://127.0.0.1:3101/health`.
4. **Expo.** Kør `cd apps/mobile`, `Copy-Item .env.example .env`, `npm.cmd ci` og `npm.cmd run start -- --web` på samme computer. Brug computerens LAN-adresse i `.env` og `npm.cmd run start` til Expo Go på telefonen. Installation af pakker og visning af baggrundskortet bruger internetadgang.

Åbn **Quiz**, gennemfør de to dele og se fremdrift i **Profil**. **Udforsk** viser ML-rangerede anbefalinger, når svarene giver præferencesignaler. Historiske træningsdata ligger separat fra applikationsdatabasen. [Model og træningsevidens](docs/ml-release-evidence.md)

## API i MVP v2

- `GET /health` og `GET /api/v1/instance`
- `POST /api/v1/demo-users`
- `GET /api/v1/preference-profile` og `PUT /api/v1/preference-profile/quizzes/:id`
- `GET /api/v1/me/progress`, `GET /api/v1/places` og `GET /api/v1/recommendations`

Quiz, profil, steder og anbefalinger bruger `X-Explore-User` med brugerens lokale demo-ID. Brug appen på et betroet netværk. Demoidentiteten giver ingen produktionsautentifikation.

## Historik og tests

De fire M1-quizpakker bevares i databasen som historiske seeds. Pilotens registrering og ratingflow bruges af tests med separate databaser. [ML-baseline](docs/ml-baseline-v1.md) · [Pilot 2](docs/pilot-2-readiness.md) · [MVP-pilot](docs/mvp-phase-d-readiness.md)

Kør `npm.cmd test` fra både `services/api` og `apps/mobile`. Kør `python -m unittest -v test_production_model` fra `services/ml` med serving-afhængighederne installeret for at kontrollere modelpakken og datagrundlaget.

React Native og Expo bruger Express til quiz, profil og anbefalinger. Express læser PostgreSQL med pgvector og kalder Flask til rangering. Kortet viser stedkataloget med baggrundskort fra OpenStreetMap.

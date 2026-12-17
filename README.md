# Where2

Where2 hjælper brugeren med at opdage restauranter og museer i København. Præferencequizzen opbygger en profil, **Profil** viser fremdrift og XP, og **Udforsk** viser personlige anbefalinger på et kort.

Appen kører på web og Android med React Native og Expo. Express gemmer quizsvar og profiler i PostgreSQL og sender præferenceprofilen og relevante steder til Flask. Flask beregner en score pr. sted med den medfølgende model. Express sorterer stederne og sender listen til appen.

Modellen kombinerer StandardScaler og logistisk regression med 122 inputfelter. Træningsgrundlaget består af **30 syntetiske brugerprofiler og 450 stedvurderinger**. [Model og træningsevidens](docs/ml-release-evidence.md)

## Find rundt

| Hvis du vil … | Start her |
|---|---|
| Starte appen | [Installation på Windows](#installation-på-windows) |
| Følge et quizsvar fra skærm til anbefaling | [Dataflow](docs/data-architecture.md) · [Expo](apps/mobile/app/) · [Express](services/api/src/) |
| Se hvordan databasen oprettes | [Migrationer](database/migrations/) · [Katalog og quiz](database/seeds/) |
| Undersøge modellen og dens resultater | [ML-guide](services/ml/README.md) · [Fagligt materiale](#fagligt-materiale) |
| Kontrollere installationen | [Test](#test) |

## Installation på Windows

Brug Git, Docker Desktop med Compose, Node.js og Python 3.14. RC-05 blev verificeret med Node.js 24.20.0, npm 11.8.0, Python 3.14.7, Docker 29.9.3 og Compose v5.7.0. Internetadgang bruges til at hente images og pakker og til at vise kortfliser.

### 1. Klon repositoryet og start PostgreSQL

Start Docker Desktop, og kør følgende i PowerShell. Har du allerede branchen `release/final-polish` lokalt, kan du gå direkte til Docker-kommandoen i projektmappen.

```powershell
git clone --branch release/final-polish https://github.com/PBL-DevTeam26/where2.git
cd where2
docker compose up -d --wait db
docker compose ps
```

[docker-compose.yml](docker-compose.yml) angiver projektnavnet `where2`. Med standardindstillingerne viser `docker compose ps` containeren `where2-db-1` med status `healthy`. Databasen og brugeren hedder begge `where2`. PostgreSQL lytter på `127.0.0.1:55433` på computeren og gemmer data i `where2_where2_pgdata`.

**Har du data fra en tidligere installation?** Et nyt Compose-projekt får sit eget volumen. Gamle profiler flyttes ikke automatisk. Behold det gamle volumen, indtil du har kontrolleret, at de ønskede profiler og svar findes i den nye database.

### 2. Start ML-servicen

Kør kommandoerne i en ny PowerShell-terminal fra repositoryets rod.

```powershell
cd services/ml
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements-serving.txt
./.venv/Scripts/python.exe app.py
```

Åbn [Flasks status](http://127.0.0.1:8101/health). Når modellen er indlæst, viser svaret `ready: true`, `mode: mvp_v2` og `mvp_model_version: explorexp-lr-v2.3-4c76358bc55fc0b8-v1`. Det oprindelige versionsnavn forbinder modellen med dens træningsdata og checksums.

### 3. Start API'et og initialisér databasen

Kør kommandoerne i en ny PowerShell-terminal fra repositoryets rod.

```powershell
cd services/api
npm.cmd ci
npm.cmd start
```

Ved opstart opdaterer Express databaseskemaet og klargør 50 steder og v2-quizzen. Du kan gentage initialiseringen med `npm.cmd run db:bootstrap` fra `services/api`. Den opretter ingen pilotrunder eller pilotbrugere.

Åbn [API’ets status](http://127.0.0.1:3101/health), og kontrollér `status: ok` og `service: where2-api`. API’et bruger som standard den lokale Compose-database og Flask på port 8101. Du behøver ingen `services/api/.env` ved en ny installation. Hvis du har en eksisterende fil, skal du kontrollere `DATABASE_URL` og `ML_URL`, da de tilsidesætter standarderne. [Se API-konfigurationen](services/api/.env.example).

### 4. Start Expo Web eller Expo Go

Kør kommandoerne i en ny PowerShell-terminal fra repositoryets rod.

```powershell
cd apps/mobile
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
```

**Web på samme computer.** Behold `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3101` i `.env`, og start Expo Web.

```powershell
npm.cmd run start -- --web
```

Åbn den webadresse, Metro viser, normalt [http://localhost:8081](http://localhost:8081).

**Fysisk Android.** Brug Expo Go med SDK 58. Forbind telefon og computer til samme betroede Wi-Fi, find computerens IPv4-adresse med `ipconfig`, og stop Metro fra webstarten med Ctrl+C, hvis den kører. Erstat pladsholderen med computerens LAN-IP, og start Expo Go fra terminalen.

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = 'http://<computerens-LAN-IP>:3101'
npm.cmd run start -- --go --lan --port 8081
```

Åbn `http://<computerens-LAN-IP>:3101/health` på telefonen. Når den viser `status: ok`, scan QR-koden fra Metro i Expo Go. Ved timeout skal netværket tillade trafik mellem enheder og adgang til port 3101 og 8081 på computeren.

## Stop og genstart

Stop Expo, Express og Flask med Ctrl+C i hver terminal. Kør `docker compose stop db` fra projektmappen for at stoppe PostgreSQL og bevare data.

Ved næste opstart kan du springe installationen over. Kør hver række i sin egen PowerShell-terminal fra projektmappen.

| Tjeneste | Kommando |
|---|---|
| PostgreSQL | `docker compose up -d --wait db` |
| Flask | `cd services/ml; ./.venv/Scripts/python.exe app.py` |
| Express | `cd services/api; npm.cmd start` |
| Expo Web | `cd apps/mobile; npm.cmd run start -- --web` |

## Test

Kør fra projektets rod efter installationen. Disse kommandoer tester API, mobilapp, modelpakke og featurekodning med de installerede pakker.

```powershell
npm.cmd --prefix services/api test
npm.cmd --prefix apps/mobile test
Push-Location services/ml
./.venv/Scripts/python.exe -B -m unittest tests.test_production_model tests.test_mvp_features -v
Pop-Location
```

Den [fulde Python-testserie](services/ml/README.md#kontrol) kræver også TensorFlow til en historisk modelsammenligning.

### Tidligere verifikation og manuel afprøvning

Tagget `v1.0.0-exam` fastholder den tidligere aflevering med de daværende databasenavne. Brug `release/final-polish` til opsætningen ovenfor.

RC-05 er godkendt for clean install, automatiseret Expo Web og manuel test i Expo Go på en fysisk Android-enhed. Den verificerede applikationsrevision er `6df180a603f530a5fa78d486bd5dd46106ea6c58`. Den automatiserede verifikation omfattede 29 API-tests, 10 mobiltests, 33 Python-tests og fem integrationsforløb. PostgreSQL, Express og Flask blev genstartet med bevarede profiler og quizfremskridt.

Prøv **Quiz** med en ny profil ved 0 XP og level 1. Gem første del, luk appen, og genoptag fra **Profil**. Begge gennemførte dele giver 200 XP og level 2. I **Udforsk** kan du se ML-rangeringen, åbne et sted på kortet og prøve både at afvise og at tillade placering.

## Kendte begrænsninger

- Appen er en lokal demo med enhedsbaserede bruger-ID'er uden produktionsautentifikation. Brug et betroet netværk.
- Kataloget dækker 50 steder i København. Kortfliser afhænger af OpenStreetMap, og visning af steder i nærheden kræver placeringstilladelse.
- Anbefalingerne er evalueret på syntetiske profiler. Ved utilgængelig Flask bruger appen den regelbaserede rangering `preference_match`.
- Npm-auditen i RC-05 havde tre moderate poster knyttet til `minimatch` i Expo-værktøjskæden.

## Fagligt materiale

- [Dataarkitektur](docs/data-architecture.md) og [valg af model og serving](docs/ml-04-model-selection-and-serving.md)
- [Personaoversigt](services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/testpersoner-og-profiler.md)
- [Oprindelige vurderinger](services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/original.json) og [harmoniseret træningsdatasæt](services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/harmonized-v2.3.json)
- [Primær evaluering](docs/ml-03-dataset-and-primary-experiment.md), [evalueringsresultater](services/ml/artifacts/ml-03b/6e22a09c9688ffdb/metrics.json) og [følsomhedsanalyse](docs/ml-03-sensitivity-and-model-analysis.md)
- [Modelmetadata](services/ml/artifacts/production/explorexp-lr-v2.3-4c76358bc55fc0b8-v1/manifest.json) og [dataproveniens](services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/ml-03a.json)

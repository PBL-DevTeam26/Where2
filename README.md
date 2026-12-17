# Where2

Where2 hjælper brugeren med at opdage restauranter og museer i København. Præferencequizzen opbygger en profil, **Profil** viser fremdrift og XP, og **Udforsk** viser personlige anbefalinger på et kort.

Appen bruger React Native med Expo til web og Android. Express håndterer quiz, profiler og anbefalinger med PostgreSQL og pgvector. Flask rangerer stederne med den medfølgende scikit-learn-model, der kombinerer StandardScaler og logistisk regression med en fast 122-felts inputkontrakt. Træningsgrundlaget består af **30 syntetiske brugerprofiler og 450 stedvurderinger**. [Model og træningsevidens](docs/ml-release-evidence.md)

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

Start Docker Desktop. Har du allerede projektet, så åbn PowerShell i projektmappen og kør kun Docker-kommandoen. Klonekommandoen henter den udgivne version før cleanup 2.

```powershell
git clone --branch release/exam-cleanup https://github.com/PBL-DevTeam26/Personal-Brain-Library-PBL.git
cd Personal-Brain-Library-PBL
docker compose -p explorexp up -d --wait db
```

Compose gør PostgreSQL tilgængelig på `127.0.0.1:55433`. Behold projektnavnet `explorexp`, så Docker finder den samme database ved næste start. Ældre navne findes også i gemte profilnøgler, Androids pakke-ID og versionsstyrede ML-filer.

Brug `--branch v1.0.0-exam` i klonekommandoen for at hente den fastlåste afleveringsversion.

### 2. Start ML-servicen

Kør kommandoerne i en ny PowerShell-terminal fra repositoryets rod.

```powershell
cd services/ml
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements-serving.txt
./.venv/Scripts/python.exe app.py
```

Flask indlæser den trænede model fra repositoryet. Kontrollér `ready: true`, `mode: mvp_v2` og modelversion `explorexp-lr-v2.3-4c76358bc55fc0b8-v1`. [ML-health](http://127.0.0.1:8101/health)

### 3. Start API'et og initialisér databasen

Kør kommandoerne i en ny PowerShell-terminal fra repositoryets rod.

```powershell
cd services/api
npm.cmd ci
npm.cmd start
```

Opstarten anvender migrations, klargør katalog v2.3 med 50 steder og gør v2-quizzen tilgængelig. Bootstrap kan gentages med samme resultat og opretter ingen pilotrunder eller pilotbrugere. Kør `npm.cmd run db:bootstrap` fra `services/api` for at initialisere databasen separat. Lokal opstart bruger standarderne for Compose og Flask. [API-health](http://127.0.0.1:3101/health) · [API-konfiguration](services/api/.env.example)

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

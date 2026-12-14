# ML-03E og ML-04

## Modelvalget

ExploreXP anvender Logistic Regression med en StandardScaler, labelstrategi A og de harmoniserede v2.3-features. Konfigurationen fra ML-03B er `C=0.3`, `max_iter=1000`, `random_state=42` og ingen klassevægtning. Resultaterne nedenfor stammer fra den afsluttede brugerbaserede evaluering.

- Logistic Regression havde NDCG@5 på 0,9103, Precision@5 på 0,8600, balanced accuracy på 0,8220, F1 på 0,8068 og ROC-AUC på 0,8902. MLP havde NDCG@5 på 0,9149 og Precision@5 på 0,8311. De deskriptive parrede 95 %-bootstrapintervaller for MLP minus Logistic Regression var [−0,0215; 0,0319] for NDCG@5 og [−0,0689; 0,0044] for Precision@5.
- Logistic Regression havde højere NDCG@5 i forsøgene med labelstrategi B, oprindelige katalogfeatures og klassevægtning. Strategi B forringede ranking for begge modeller. Klassevægtning ændrede ikke Logistic Regressions ranking i forsøget.
- MLP'ens tre faste seeds gav NDCG@5 på 0,9149, 0,8502 og 0,8380. Logistic Regression har én lineær kombination af de standardiserede features, som kan undersøges via koefficienter og grupperet importance. ML-03D dokumenterer detaljerne. [ML-03C og ML-03D](ml-03-sensitivity-and-model-analysis.md)

28 af de 30 profiler er kendte syntetiske personas, og de sidste to har ubekræftet ophav. Evalueringen måler ranking blandt vurderede steder i et kendt katalog. De samme yderfolds blev genbrugt til kandidatsammenligning. Artefaktet er egnet til den aftalte integration, og rapporterede metrics er foreløbig evidens om pilotprofilerne.

## Artefakt og drift

Versionen er `explorexp-lr-v2.3-4c76358bc55fc0b8-v1`. Flask loader som standard `services/ml/artifacts/production/explorexp-lr-v2.3-4c76358bc55fc0b8-v1/`. Mappen indeholder `model.joblib` med scaler og klassifikator samlet samt `manifest.json` med artefaktchecksum, dataset- og matrixchecksums, versioner, inputrækkefølge og encoderkontrakt. Sæt `MVP_MODEL_DIR` til en anden lokal placering for samme kompatible bundle.

Fra `services/ml` med Python-miljøet aktivt kan det valgte artefakt bygges fra den lokale ML-03A-release og ML-03B-konfiguration. Træningen bruger alle 450 observationer og kontrollerer encoderlighed og scorelighed efter serialisering. Modelbygningen kører én fit og genbruger de gemte eksperimentrapporter.

```powershell
python -m pip install -r requirements-serving.txt
python -B production_model.py
python -B app.py
```

Porten er som standard 8101. Flask eksponerer modelversionen på `/health` og accepterer op til 100 steder i en v2-batch på `/predict`. Deployment skal bruge samme biblioteksversioner som bundle-manifestet og placere det betroede artefakt på Flask-værten. Projektets Flask-startkommando og Express-identitet er til den eksisterende lokale projektopsætning.

Start Express med projektets sædvanlige PostgreSQL-konfiguration og `ML_URL` sat til Flask. Express anvender migration 007 ved opstart. Almindelige brugere svarer på den eksisterende v2-quiz via **Præferencequiz til anbefalinger** i mobilappen. Svarene gemmes adskilt fra pilotdata under `/api/v1/preference-profile`. En færdig profil med signaler kan give anbefalinger med det samme uden ratings eller pilottilmelding.

`/api/v1/recommendations` returnerer `trained_model`, `preference_match` eller `mvp_catalog` for MVP-kataloget. En ufuldstændig eller inkompatibel ML-batch udløser fallback for hele listen. Rangering bruger faldende score og fast sted-ID som tie-breaker. Appen viser kilden og rækkefølgen. Ved eksplicit vegetarisk krav indgår kun restauranter med `primary` eller `offered` for `plant_based`. Andre stedtyper påvirkes ikke af kostkravet. Katalogets dokumentation gælder stedets tilbud. Brugeren henvises til den aktuelle menu før besøget.

## Integrationstest

Brug lokal PostgreSQL. Kør fra `services/api` med `MVP_TEST_PYTHON` sat til Python-programmet i modelmiljøet.

```powershell
node test/mvp-serving.integration.js
```

Testen opretter en midlertidig PostgreSQL-database, starter Flask og Express på loopback og opretter nye profiler gennem de almindelige API-ruter. Den kontrollerer forskellig rangering, fravær af pilotdata og feedback, kostfilter før og efter quizafslutning, fallback efter Flask-stop og scorelighed med Python-reglen for alle 50 steder. Den vegetariske profil fik 46 steder med museerne bevaret.

| Ny profil | Første tre anbefalinger fra modellen |
|---|---|
| Interesse for restauranter og italiensk køkken | La Vecchia Signora, Rimini, Il Ponte |
| Interesse for museer og samtidskunst | Nordatlantens Brygge, O–Overgaden, Kunsthal Charlottenborg |

31 ML-tests, 28 API-tests og 10 mobiltests bestod. Expo Web-builden blev testet med den samme isolerede integration. En ny bruger så først katalogvisningen, gennemførte v2-præferencequizzen med vegetarisk krav og fik en personaliseret liste mærket som ML-rangeret. Efter stop af Flask og genindlæsning viste appen den regelbaserede rangering med samme kostfilter. Verifikationen dækkede Expo Web. Native Android- og iOS-enheder indgik ikke i kørslen.

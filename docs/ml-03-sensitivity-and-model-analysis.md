# ML-03C og ML-03D

## ML-03C · Følsomhed

Reference er ML-03B med harmoniseret v2.3, labelstrategi A og ingen klassevægte. Hver variant ændrer én af de tre faktorer. Alle scorer bruger de samme 30 yderfolds og de samme 450 vurderede steder. Strategi B udelader rating 3 fra træning og klassifikation, mens den indgår i ranking. Klassevægtning bruger kun træningsfoldets labelhyppigheder og gælder de fire trænede kandidater. Preference-match bruger den allerede fastlåste formel.

Hver celle viser **NDCG@5 / Precision@5**.

| Kandidat | Reference | Strategi B | Oprindelige features | Klassevægtning |
|---|---:|---:|---:|---:|
| Majority | 0,5630 / 0,4667 | 0,5630 / 0,4667 | 0,5630 / 0,4667 | 0,5630 / 0,4667 |
| Logistic Regression | 0,9103 / 0,8600 | 0,8478 / 0,7600 | 0,9157 / 0,8600 | 0,9103 / 0,8600 |
| Decision Tree | 0,6424 / 0,5826 | 0,5654 / 0,4753 | 0,6446 / 0,5826 | 0,6474 / 0,6148 |
| Keras MLP | 0,9149 / 0,8311 | 0,8215 / 0,7267 | 0,9117 / 0,8244 | 0,9090 / 0,8178 |
| XGBoost | 0,7272 / 0,6887 | 0,6060 / 0,5466 | 0,7424 / 0,7160 | 0,7265 / 0,6867 |
| Preference-match | 0,8215 / 0,7607 | 0,8215 / 0,7607 | 0,8206 / 0,7583 | 0,8215 / 0,7607 |

Strategi B ændrer klasseandel fra 210 af 450 til 210 af 268 positive. Selve klassifikationen er derfor også sammenlignet på de samme 268 rækker. Balanced accuracy falder fra 0,7894 til 0,7473 for Logistic Regression og fra 0,7879 til 0,6801 for MLP. Accuracy og F1 stiger på denne positivt dominerede delmængde. Rapporterne indeholder begge observationsgrundlag, alle klassifikationsmetrics, forvekslingsmatricer og resultater pr. bruger og runde. Klassevægtning løfter træets ranking beskedent. Den giver uændret ranking for Logistic Regression og et lille fald for MLP.

| Scenarie | Logistic runde 2 | Logistic runde 3 | MLP runde 2 | MLP runde 3 |
|---|---:|---:|---:|---:|
| Reference, NDCG@5 | 0,8443 | 0,9433 | 0,8600 | 0,9424 |
| Strategi B | 0,7356 | 0,9039 | 0,7159 | 0,8743 |
| Oprindelige features | 0,8583 | 0,9444 | 0,8609 | 0,9372 |
| Klassevægtning | 0,8443 | 0,9433 | 0,8571 | 0,9349 |

De to runder har forskellige brugere og tildelinger samt henholdsvis 59 af 150 og 151 af 300 positive ratings. Rundesammenligningen kan derfor ikke isolere katalogets bidrag. Katalogeksperimentet holder ratings og folds faste. Kun de 150 rækker fra runde 2 skifter snapshot, og runde 3 kan alligevel ændre score, fordi nogle af runde 2-rækkerne ligger i dens træningsfolds.

## ML-03D · Modelanalyse

### Parrede resultater og seeds

Forskellene er MLP minus Logistic Regression for samme holdt-ude bruger. Intervallerne er percentilintervaller fra 20.000 bootstrap-træk af 30 parrede brugere med tilbagelægning.

| Metric | Middelforskel | Deskriptivt 95 %-interval | MLP højere / lavere / lige |
|---|---:|---:|---:|
| NDCG@5 | +0,0046 | [−0,0215; +0,0319] | 8 / 9 / 13 |
| Precision@5 | −0,0289 | [−0,0689; +0,0044] | 1 / 5 / 24 |

Forskelle på højst `1e-12` regnes som numeriske ligheder i optællingen. Intervallerne beskriver variationen i de gemte brugerresultater. De dækker ikke usikkerhed ved helt ny træning, nye kataloger eller kandidatvalg efter gentagen brug af de samme yderfolds. Overlappende træningssæt gør foldresultaterne afhængige.

| MLP-seed | NDCG@5 | Precision@5 | Bal. accuracy |
|---|---:|---:|---:|
| 42, gemt ML-03B | 0,9149 | 0,8311 | 0,8167 |
| 123 | 0,8502 | 0,8067 | 0,8149 |
| 2026 | 0,8380 | 0,7721 | 0,7542 |

Alle seeds bruger samme data, folds, arkitektur og faste 40 træningstrin. Spændet i gennemsnitlig NDCG@5 er 0,0769. Medianen af brugernes standardafvigelse på tværs af seeds er 0,0483, og U25 har den største på 0,1773. Seed 42 genbruges som den oprindelige reference. De to øvrige seeds måler robusthed uden et nyt seedvalg.

### Indre validering og læringskurver

I den oprindelige diagnostik var U01 valideringsbruger i 29 folds, og U02 i det sidste. I det fold steg validation loss fra sit minimum på 0,800 til 1,101. Diagnostikken kunne derfor overvægte U01. Den nye diagnostik vælger de næste tre brugere cyklisk fra en fast rækkefølge af yderfoldene. Hver bruger er indre valideringsbruger præcis tre gange. I hvert fold tilpasses scaler og MLP på 26 indre træningsbrugere, og loss måles på de tre valideringsbrugere fra yderfoldets træningsgruppe. Diagnostikken ændrer ingen yderfoldsforudsigelser.

Medianen for training loss går fra 0,883 til 0,378, og for validation loss fra 0,854 til 0,491. Validation loss er lavere ved afslutning end ved start i alle 30 folds. I ni folds indtræffer minimum inden sidste trin. Den største efterfølgende stigning er 0,065. Forløbet viser primært læring med tegn på sen overfitting i enkelte folds.

Læringskurverne bruger de samme 12 fast udtrukne testbrugere, fire fra runde 2 og otte fra runde 3. Begge modeller får indlejrede træningsdelmængder på 6, 14 og 29 brugere fra hvert yderfold. Punktet ved 29 genbruger ML-03B.

| Træningsbrugere | Logistic NDCG@5 / P@5 | MLP NDCG@5 / P@5 |
|---:|---:|---:|
| 6 | 0,8001 / 0,7333 | 0,7757 / 0,7417 |
| 14 | 0,9165 / 0,8333 | 0,9061 / 0,8000 |
| 29 | 0,9126 / 0,9000 | 0,9482 / 0,8833 |

Begge modeller vinder tydeligt fra 6 til 14 træningsbrugere i denne analyse. Fra 14 til 29 stiger MLP's NDCG@5, og Logistic Regressions Precision@5 stiger. Hvert punkt bygger på én fast delmængde pr. fold. Små udsving på kurverne kan skyldes sammensætningen af brugerne.

### Features og fejl

De største gennemsnitlige standardiserede Logistic Regression-koefficienter er for primære præferencematches med seafood (+1,080), italiensk køkken (+1,077), moderne kunst (+0,944) og historie (+0,943). Holdt-ude permutation flytter de ni felter for hver katalogfeature samlet inden for samme testbruger og stedtype. Otte gentagelser pr. gruppe bruger samme permutationer til begge modeller. Teststeder og øvrige grupper fastholdes. Metoden måler modelafhængighed og kan påvirkes af korrelerede grupper og kombinationer skabt af permutationen. Kategoriinteresse er fast inden for denne blok og tolkes derfor kun via koefficienterne.

| Største NDCG@5-fald | Logistic Regression | Keras MLP |
|---|---:|---:|
| Moderne kunst | 0,0433 | 0,0467 |
| Italiensk køkken | 0,0347 | 0,0474 |
| Plantebaseret | 0,0429 | 0,0355 |
| Indisk køkken | 0,0336 | 0,0364 |

Hos **U02** blev Rosenborg Slot (rating 3) scoret til 0,962/0,941 af Logistic Regression/MLP, mens Restaurant 1733 (rating 4) fik 0,004/0,097. MLP satte fire museer med rating 3 i top fem, og begge restauranter med rating 5 lå uden for MLP's top fem. Logistic Regression placerede dem i en tie ved femtepladsen. Hos **U23** scorede begge Rosenborg Slot (rating 2) over SMK (rating 5). Hos **U21** var Precision@5 lig 1 for begge modeller, samtidig med at begge gav for lave scores til flere restauranter med rating 4 og placerede Den Hirschsprungske Samling (rating 5) under top fem. Fejlrapporten dækker unionen af modellernes fem lavest rangerede brugere.

Majority scorer hvert af en brugers steder med samme træningsprior. For disse 30 profiler er prioren `(210 − brugerens antal positive) / 435`. Brugere med mange positive testlabels får dermed lavere score på alle deres teststeder. Pooled ROC-AUC inkluderer sammenligninger mellem brugere og bliver 0,3155. ROC-AUC inden for hver bruger er 0,5000, og en fælles konstant score giver 0,5000 pooled. Den lave pooled værdi beskriver effekten af foldpriorerne.

### Anbefaling til ML-03E

Tag **Logistic Regression med strategi A, harmoniseret v2.3 og uden klassevægtning** videre som kandidat. Den ligger tæt på MLP i primær NDCG@5, fører på Precision@5 og balanced accuracy i referenceeksperimentet, og ligger foran på NDCG@5 i alle tre følsomhedsvarianter. Den lineære model er enklere at undersøge, mens MLP's placering er følsom over for initialisering. Valget af katalogversion fastholder det tiltænkte featuregrundlag fra ML-03B.

28 af 30 profiler er kendte syntetiske personas, og de sidste to har ubekræftet ophav. Evalueringen måler ranking blandt 15 allerede vurderede steder for hver ny pilotprofil i et kendt katalog. Genbrug af yderfoldene til at undersøge kandidater og formulere anbefalingen giver ingen uafhængig validering af ML-03E-kandidaten.

## Runbook og rapporter

Rapporterne ligger under `services/ml/artifacts/ml-03cd/explorexp-pilot-v2-4c76358bc55fc0b8/`. Hvert C-scenarie har `config.json`, `metrics.json` og `out-of-fold.json`. Mappen `model-analysis` har separate rapporter og konfigurationer for `descriptive`, `seeds`, `inner`, `learning` og `importance`. Kommandoerne verificerer checksums for de fastlåste data og det genbrugte ML-03B-grundlag.

26 ML-tests bestod. Efter kørslen blev de 30 yderfolds, de 450 scorede rækker pr. kandidat og scenarie, klassifikationsgrundlaget, forvekslingsmatricerne, rapportchecksums, den balancerede indre validering og de indlejrede træningsdelmængder kontrolleret. De upermuterede scores fra importance-kørslen matchede ML-03B inden for `9e-8`.

Kør fra `services/ml` med Python-miljøet fra `requirements-baseline.txt` aktivt.

```powershell
$env:OMP_NUM_THREADS = '1'
$env:TF_NUM_INTRAOP_THREADS = '2'
$env:TF_NUM_INTEROP_THREADS = '1'
foreach ($scenario in 'label-b', 'original-catalog', 'class-weighted') {
    python -B ml03_sensitivity.py $scenario
    if ($LASTEXITCODE -ne 0) { throw "ML-03C failed for $scenario" }
}
foreach ($analysis in 'descriptive', 'seeds', 'inner', 'learning', 'importance') {
    python -B ml03_model_analysis.py $analysis
    if ($LASTEXITCODE -ne 0) { throw "ML-03D failed for $analysis" }
}
```

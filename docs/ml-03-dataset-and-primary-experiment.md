# ML-03A og ML-03B

## Grundlag for forsøget

Den oprindelige eksport ligger i [feedback-ml-03-source.json](../services/ml/data/feedback-ml-03-source.json). En tom MVP-database indeholder ingen pilotbesvarelser. Brug den medfølgende eksport og det fastlåste miljø fra `requirements-baseline.txt` ved gennemgang af forsøget.

Følgende historiske kommandoer fra `services/ml` beskriver, hvordan forsøget blev kørt. De er ikke en del af installationen.

```powershell
$provenance = 'data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/ExploreXP - 30 pilotbesvarelser.json'
$freeze = python -B ml03.py freeze data/feedback-ml-03-source.json --provenance $provenance
python -B ml03.py primary (Split-Path -Parent $freeze)
```

ML-03A bruger den eksisterende versioneringspipeline til at skrive `original.json`, `harmonized-v2.3.json` og `manifest.json`. `ml-03a.json` registrerer desuden proveniens og validering af ML-01. De fastlåste filer, personaoversigten og den aktuelle proveniens er inkluderet som afleveringsevidens. [Træningsgrundlag og model](ml-release-evidence.md)

## Datasætfrysning

30 låste profiler vurderede hver 15 forskellige steder. Datasættet dækker 50 steder og giver 122 inputfelter. Runde 2 bidrog med 150 ratings fra 10 profiler, og runde 3 bidrog med 300 fra 20 profiler. Råtællingerne for rating 1–5 er 2, 56, 182, 173 og 37. Strategi A giver 240 negative og 210 positive labels. Begge varianter bevarer alle 450 observationer uden svartidsfiltrering.

Den private pilotoversigt knytter 28 profiler til kendte syntetiske personas og angiver to med ubekræftet ophav. To beskrevne personas uden indsendte besvarelser indgår ikke som profiler. Oversigtens bedømmelser, katalogversioner og profilsnapshots stemmer med API-eksporten. Runde 2 stemmer felt for felt med den tidligere fastlåste original. Begge ML-01-filers checksums er verificeret.

| Version | SHA-256 for datasætfilen |
| --- | --- |
| `explorexp-pilot-v2-4c76358bc55fc0b8-original` | `bd978568d589b201ae52431faddee0e882a0b88261040b938b8c5eef6cf5d594` |
| `explorexp-pilot-v2-4c76358bc55fc0b8-harmonized-v2.3` | `64b5412dda78cb410cdbeaff6897993b12305793d465b4c096a88337ff822018` |

Versionerne ligger i `services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/`. Kildeeksportens, katalogernes, kontraktens og de to encodede matricers checksums findes i `ml-03a.json`. En uafhængig sammenligning af varianterne fandt ændringer i katalogversion og stedfeatures på de samme 150 rækker fra runde 2. Alle øvrige felter i de 450 par matchede.

## Fast protokol

ML-03B bruger det harmoniserede v2.3-katalog med strategi A, 30 fælles Leave-One-User-Out-folds og ML-02's fem kompakte konfigurationer uden balancerede klassevægte. Konfigurationen med modelparametre, seed, versionsnumre og kodechecksums fastlåses i `config.json` inden evalueringen.

Preference-match genbruger MVP-encoderens fortolkning af `primary_match` og `optional_match` og den eksisterende regelbaselines normalisering med summen af absolutte præferencer. For et steds kategori har hvert anvendeligt feature en præference (p) mellem −2 og 2. Scoren er

```text
S = (2 × sum(p for primary) + sum(max(p, 0) for offered)) / (2 × sum(abs(p)))
    + (kategoriinteresse − 2) / 2
```

Nævneren omfatter alle features for stedets kategori. `absent` og `unknown` bidrager med nul i tælleren. Manglende præference er nul, og hele featureleddet er nul ved nul i nævneren. Kategoriinteressen går fra 0 til 4. Manglende kategoriinteresse giver et nulbidrag. Vægtene er faste. Reglen bruger kun den forudgående profil og stedets features og har ingen klassifikationstærskel.

Ranking beregnes på de faktisk vurderede steder for hver bruger og gennemsnittes over brugere. Precision@5 bruger rating 4–5 som positiv. NDCG@5 bruger ML-02's gain `2^(rating − 1) − 1` med de ordinale ratings. Ved identiske scores beregnes den forventede metric over mulige rækkefølger inden for scoregruppen. Klassifikationsmetrics samles over out-of-fold-rækkerne. En score på præcis 0,5 giver klasse 0. Udefinerede metrics gemmes som `null`, og forvekslingsmatricen følger `[[TN, FP], [FN, TP]]`.

StandardScaler til Logistic Regression og Keras MLP tilpasses yderfoldets træningsrækker. MLP'ens 40 træningstrin er faste. En separat diagnostisk MLP bruger en deterministisk, indre valideringsbruger fra yderfoldets træningsgruppe, og dens scaler tilpasses kun på de indre træningsrækker. XGBoosts logloss-kurve bruger yderfoldets træningssæt. Yderfoldets testbruger bruges til scoring. Folds, de indre valideringsbrugere og loss-kurver er registreret i `metrics.json`.

## Resultater

| Kandidat | NDCG@5 | Precision@5 | Accuracy | Bal. accuracy | Precision | Recall | F1 | ROC-AUC | TN / FP / FN / TP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Majority | 0,5630 | 0,4667 | 0,5333 | 0,5000 | — | 0,0000 | 0,0000 | 0,3155 | 240 / 0 / 210 / 0 |
| Logistic Regression | 0,9103 | 0,8600 | 0,8244 | 0,8220 | 0,8291 | 0,7857 | 0,8068 | 0,8902 | 206 / 34 / 45 / 165 |
| Decision Tree | 0,6424 | 0,5826 | 0,6400 | 0,6271 | 0,6791 | 0,4333 | 0,5291 | 0,6524 | 197 / 43 / 119 / 91 |
| Keras MLP | **0,9149** | 0,8311 | 0,8178 | 0,8167 | 0,8077 | 0,8000 | 0,8038 | 0,8854 | 200 / 40 / 42 / 168 |
| XGBoost | 0,7272 | 0,6887 | 0,7289 | 0,7214 | 0,7619 | 0,6095 | 0,6772 | 0,7705 | 200 / 40 / 82 / 128 |
| Preference-match | 0,8215 | 0,7607 | — | — | — | — | — | — | — |

Majority forudsagde klasse 0 på alle 450 rækker, så klassifikationsprecision er udefineret. Majority's ROC-AUC er 0,5 for hver bruger. Den samlede ROC-AUC på 0,3155 skyldes, at træningsfoldets andel positive labels falder, når en bruger med flere positive ratings holdes ude.

| Kandidat | NDCG@5 runde 2 | NDCG@5 runde 3 | Min.–maks. pr. bruger | Std.afv. pr. bruger |
| --- | ---: | ---: | ---: | ---: |
| Majority | 0,512 | 0,588 | 0,425–0,810 | 0,099 |
| Logistic Regression | 0,844 | 0,943 | 0,475–1,000 | 0,131 |
| Decision Tree | 0,519 | 0,704 | 0,321–1,000 | 0,190 |
| Keras MLP | 0,860 | 0,942 | 0,308–1,000 | 0,138 |
| XGBoost | 0,628 | 0,776 | 0,286–1,000 | 0,189 |
| Preference-match | 0,719 | 0,873 | 0,354–1,000 | 0,165 |

MLP ligger 0,0046 foran Logistic Regression på gennemsnitlig NDCG@5. De to har hver højere NDCG@5 for ni brugere og ligger lige for 12. Logistic Regression har føringen i Precision@5, balanced accuracy og F1 med en enklere, lineær model. Preference-match placerer sig foran begge træbaserede kandidater på begge ranking-mål. Alle fem kandidater med stedafhængige scores har deres laveste NDCG@5 hos U02 i runde 2.

Medianen for MLP's indre training loss faldt fra 0,879 til 0,379, og medianen for validation loss faldt fra 1,025 til 0,504. I fold U01 steg validation loss fra sit minimum på 0,800 ved trin 10 til 1,101 ved trin 40, mens den indre træning fortsatte. Det er et tegn på overfitting i den diagnostiske kørsel. Samme bruger blev brugt til indre validering i 29 af 30 folds, hvilket begrænser, hvor bredt loss-kurverne kan tolkes.

De 30 yderfolds blev verificeret med 29 træningsbrugere og 15 testobservationer pr. fold. Alle indre valideringsbrugere tilhører yderfoldets træningsgrundlag. Gennemgangen fandt ingen fold-lækage i træningen. Alle 15 teststeder i hver fold var repræsenteret i træningsrækker hos andre brugere. Resultaterne gælder derfor nye pilotprofiler på et kendt katalog med overvejende syntetiske besvarelser. Kataloget for runde 2 blev harmoniseret retrospektivt, og forskellene mellem runderne omfatter både brugere og indsamlingsvilkår.

## Rapporter og verifikation

I `services/ml/artifacts/ml-03b/6e22a09c9688ffdb/` indeholder `config.json` den låste konfiguration, `metrics.json` alle seks kandidater samlet, pr. runde og for U01–U30 samt MLP-loss. `out-of-fold.json` indeholder de rå ratings, labels og samtlige 2.700 scores. Kandidater med klassifikation har også en forudsagt klasse pr. rating. Rapporten refererer til konfigurationen og forudsigelserne med SHA-256.

21 ML-tests og 25 API-tests bestod. Dataset-freeze gav samme filer ved gentagelse. Ranking-metrics blev uafhængigt genberegnet for hver bruger og kandidat, forvekslingsmatricerne blev genberegnet fra forudsigelserne, og rapporternes checksums og folddækning blev verificeret. Ingen åbne blockers for ML-03A eller ML-03B.

# Pilotopfølgning og ML-02

## Åbn piloten for de næste 20 deltagere

Genstart API’et på værtsmaskinen fra den opdaterede checkout og brug den eksisterende pilotdatabase. På Windows starter `start-pilot-v2.ps1` API og Expo med pilotflowet åbent. Deltagerne scanner værtens Expo-QR i Expo Go på samme netværk, vælger **Åbn MVP-piloten** og giver samtykke. Brug én ny deltageridentitet pr. testperson. Deltagere med et eksisterende forløb genoptager det med samme identitet.

Den første runde beholder pladser P01–P10 og katalog `mvp-catalog-v2`. Efter de første 10 tilmeldinger optager API’et nye deltagere på P11–P30 i `explorexp-pilot-v2.3-round-3`, der har sit eget låste katalog-snapshot. Grænsen gælder tilmeldinger, så en ufuldstændig deltager beholder sin plads. Målet er 450 numeriske ratings. `Ved ikke` og `Spring over` afslutter den pågældende tildeling uden at give en numerisk rating.

Runde 3 har 15 forskellige steder pr. person med otte restauranter og syv museer. De 300 tildelinger fordeler sig med 6–7 pr. restaurant og 5–6 pr. museum. Samlet giver begge runder 8–10 tildelinger pr. sted. Fordelingen er låst i [tildelingsplanen](../database/seeds/mvp-pilot-v2.3-assignments.json). Den varierer featureprofilerne inden for den enkelte deltager og giver stadig flere visninger til almindelige features end til sjældne køkkener.

## Eksport og versionering

Kør fra `services/api`:

```powershell
npm.cmd run ml:export -- --mvp-v2-all
```

`--mvp-v2` eksporterer fortsat kun den oprindelige runde. Fra `services/ml` med Python-miljøet aktivt:

```powershell
python -B validate_mvp_export.py data/feedback-mvp-pilot-v2-all.json --publish-expanded
```

Kommandoen skriver en ny version under `data/pilot-v2-releases/` med en kontrolsum for kildeeksporten, et lokalt manifest og to filer:

- `original.json` bevarer de stedfeatures, der blev brugt ved hver rating.
- `harmonized-v2.3.json` bruger v2.3-features for alle observationer og beholder indsamlingskataloget i `rating_catalog_version`.

Begge filer bevarer rå ratings, deltagerens låste profil og indsamlingsrunden. Kommandoen kan også bruges under en igangværende indsamling. [De fastlåste ML-01-versioner](ml-01-data-foundation.md) kan fortsat valideres separat.

## Kør ML-02

Installér de fastlåste afhængigheder i `requirements-baseline.txt`. Brug f.eks. den harmoniserede fil efter indsamlingens afslutning:

```powershell
python -B train.py --mvp-v2 --input data/pilot-v2-releases/<version>/harmonized-v2.3.json --strategy A
python -B train.py --mvp-v2 --input data/pilot-v2-releases/<version>/harmonized-v2.3.json --strategy B
```

Erstat `<version>` med mappen fra eksportvalideringen. Brug `original.json` med `--round 2` for at evaluere den første runde med dens historiske snapshots. Rapporter gemmes i `artifacts/ml-02/`. `--weighted` aktiverer klassevægte beregnet på træningsbrugerne i hvert fold. `--ranking-k` har standardværdien 5.

Alle fem modeller bruger samme holdt-ude bruger pr. fold. Logistic Regression og Keras MLP får skalering tilpasset på foldets træningsdata. Keras bruger et fast antal træningstrin og viser, når der er tilstrækkeligt mange træningsbrugere, en separat loss-kurve fra et indre brugerholdout. Konfigurationen bruger faste hyperparametre og en fast tærskel på 0,5. Majority baseline bruger træningsfoldets klassefordeling og indgår uden klassevægtning.

Klassifikationsmetrics samles over out-of-fold-forudsigelser, og ranking-metrics gennemsnittes over holdt-ude brugere. Ranking bruger alle numeriske ratings, også 3 under strategi B. Precision@K regner 4–5 som relevante, og NDCG@K anvender graderet relevans fra 1–5. Scorelighed gennemsnitsberegnes. Udefinerede metrics og folds med utilstrækkeligt træningsgrundlag markeres særskilt. Rapporten indeholder også logistiske koefficienter, træ- og XGBoost-importance samt loss-kurver.

En samlet v2.3-evaluering behandler runde 2 som historiske ratings med efterfølgende ændrede features. Rapporter derfor også resultaterne pr. indsamlingsrunde. Leave-One-User-Out måler generalisering til nye brugere på det kendte stedkatalog.

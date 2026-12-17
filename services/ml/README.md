# Where2 · Machine learning

Start med [installationsguiden](../../README.md#2-start-ml-servicen). Flask indlæser den færdige model fra [artifacts/production](artifacts/production/). Du kan starte appen uden at træne modellen eller importere træningsdata.

## Fra profil til anbefaling

1. Express sender en præferenceprofil og steder til Flask via `POST /predict` i [app.py](app.py).
2. [mvp_features.py](mvp_features.py) kombinerer profilen og hvert sted i en bestemt rækkefølge med 122 felter.
3. [production_model.py](production_model.py) kontrollerer modelpakken og beregner en score med StandardScaler og logistisk regression. Express bruger scorerne til at rangere stederne.
4. Hvis Flask er utilgængelig, bruger [Express](../api/src/mvp-recommendations.js) regelbaseret rangering. [preference_match.py](preference_match.py) bruges til at sammenligne resultaterne med Python.

## Træning og evaluering

De 30 syntetiske profiler gav 450 vurderinger. På de vurderede steder opnåede den valgte model NDCG@5 på 0,9103 og Precision@5 på 0,8600. Resultaterne beskriver dette datasæt. [Læs om modelvalget og begrænsningerne](../../docs/ml-04-model-selection-and-serving.md).

| Formål | Filer |
|---|---|
| Se personaer, rådata og versionshistorik | [Datagrundlag](../../docs/ml-release-evidence.md) · [data](data/) |
| Kontrollere og klargøre data | `validate_mvp_export.py`, `mvp_dataset.py` |
| Følge hovedforsøget | `ml03.py`, `evaluate.py` · [Resultater](artifacts/ml-03b/) |
| Sammenligne modeller og antagelser | `ml03_model_analysis.py`, `ml03_sensitivity.py` · [Analyser](artifacts/ml-03cd/) |
| Undersøge tidligere forsøg | `features.py`, `train.py` · [Baseline](../../docs/ml-baseline-v1.md) |
| Finde eksamensmateriale | `export_exam.py`, `exam_session.py` · [Notebook](../../docs/ml-05-exam-notebook.md) |

## Kontrol

Kør [testkommandoerne](../../README.md#test) fra projektets rod. [Modeltesten](tests/test_production_model.py) kontrollerer bl.a. checksums og sammenligner de 122 felter på alle 450 observationer.

Den fulde testserie omfatter også historiske forsøg med TensorFlow. Brug et separat Python 3.13-miljø. Kør fra `services/ml` i PowerShell med Python 3.13 installeret.

```powershell
py -3.13 -m venv "$env:TEMP\where2-ml-tests"
$python = "$env:TEMP\where2-ml-tests\Scripts\python.exe"
& $python -m pip install -r requirements-serving.txt -r requirements-baseline.txt
& $python -B -m unittest discover -v
```

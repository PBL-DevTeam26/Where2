# Træningsgrundlag og model til Where2

Den afleverede model er `explorexp-lr-v2.3-4c76358bc55fc0b8-v1`. Modelpakken rummer den fitted StandardScaler og Logistic Regression i samme `model.joblib`. Manifestet fastlåser modelhash, katalogversion, runtime-versioner, træningsmatrix og rækkefølgen af de 122 felter. Encoderen bruger den versionerede featurekontrakt. [Modelpakke](../services/ml/artifacts/production/explorexp-lr-v2.3-4c76358bc55fc0b8-v1/) · [Encoder](../services/ml/mvp_features.py) · [Featurekontrakt](../database/seeds/mvp-feature-contract-v2.json)

Alle 30 profiler i træningsgrundlaget er syntetiske, som bekræftet ved godkendelsen af afleveringen. De historiske kilder dokumenterer navngivne personas for 28 profiler og gemte quizsvar for P01 og P02, hvor tilknytningen til en navngiven persona var ubekræftet. To beskrevne personas uden svar indgår kun i personaoversigten. Oversigten er gengivet fra Word som Markdown uden dokumentmetadata. [Personaoversigt](../services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/testpersoner-og-profiler.md) · [Original personaeksport](../services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/ExploreXP%20-%2030%20pilotbesvarelser.json)

| Evidens | Indhold |
|---|---|
| [Oprindelig API-eksport](../services/ml/data/feedback-ml-03-source.json) og [original fastlåst udgave](../services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/original.json) | 450 ratings, 15 pr. profil, med de oprindelige profilsnapshots og katalogversioner. |
| [Harmoniseret v2.3](../services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/harmonized-v2.3.json) og [ML-03A-manifest](../services/ml/data/pilot-v2-releases/explorexp-pilot-v2-4c76358bc55fc0b8/ml-03a.json) | Modellens eksisterende træningsgrundlag, data- og encodingchecksums samt proveniens. |
| [ML-01](../services/ml/data/ml-01/), [ML-02](../services/ml/artifacts/ml-02/), [ML-03B](../services/ml/artifacts/ml-03b/6e22a09c9688ffdb/) og [ML-03C/D](../services/ml/artifacts/ml-03cd/explorexp-pilot-v2-4c76358bc55fc0b8/) | De tidligere frosne udgaver, evalueringskonfigurationer, foldresultater og følsomhedsrapporter. |

Applikationen læser modelpakken ved opstart. Bootstrap klargør katalog og quizindhold og opretter databasen til nye brugere. Træningsdata, personaer og evalueringer importeres aldrig til appens database. Testen i `services/ml/tests/test_production_model.py` validerer proveniens, checksums og lighed mellem serving- og træningsencoder på de 450 eksisterende rækker uden at træne en model.

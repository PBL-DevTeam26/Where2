# ML-01 · Data Foundation

| Datasætversion | Featurekatalog | Brug |
| --- | --- | --- |
| `explorexp-pilot-v2-2026-12-09-v1` | `mvp-catalog-v2` | Primært datasæt med snapshots fra de steder, deltagerne vurderede |
| `explorexp-pilot-v2-2026-12-09-catalog-v2.3-v1` | `mvp-catalog-v2.3-exam-2026-12-09` | Følsomhedsanalyse med reviderede stedfeatures og samme profiler og ratings |

Det [versionerede manifest](../services/ml/ml-01-manifest.json) fastlåser datasætfilerne, katalogmanifesterne, featurekontrakten og de kodede 122-felts inputmatricer med SHA-256. Datasætchecksums gælder de præcise filbytes. Katalog- og kontraktchecksums normaliserer linjeskift til LF. Matrixchecksums beregnes over little-endian float64 i den låste række- og kolonnerækkefølge.

Fra `services/ml` med projektets Python-miljø aktivt:

```powershell
python -B validate_mvp_export.py data/feedback-mvp-pilot-v2-2026-12-09.json --freeze
python -B validate_mvp_export.py data/ml-01/explorexp-pilot-v2-2026-12-09-v1.json --dataset-version explorexp-pilot-v2-2026-12-09-v1
python -B validate_mvp_export.py data/ml-01/explorexp-pilot-v2-2026-12-09-catalog-v2.3-v1.json --dataset-version explorexp-pilot-v2-2026-12-09-catalog-v2.3-v1
```

`--freeze` bruger den oprindelige eksport fra 9. december 2026 og afviser ændrede filbytes. Den byte-identiske kopi og den separate v2.3-fil ligger i `services/ml/data/ml-01/`. Gentagelse accepterer identiske filer og afviser konflikter. [Afleveringens syntetiske træningsdata](ml-release-evidence.md)

Begge versioner har 150 rå ratings fra 10 deltagere på 50 steder. Til binær træning returnerer `binary_training_samples(rows, strategy='A')` de filtrerede input, binære labels, brugergrupper og stedgrupper fra den eksisterende encoder. Til ranking bevares alle 150 ordinale ratings i begge filer.

| Strategi | Negativ | Positiv | Observationer |
| --- | --- | --- | ---: |
| A, primær | 1–3 (91) | 4–5 (59) | 150 |
| B, følsomhedsanalyse | 1–2 (32) | 4–5 (59) | 91 |

## V2.3 og datalækage

Koblingen kontrollerer 50 entydige sted-ID'er samt uændret navn og stedtype. V2.3 ændrer 219 statusser på de 50 steder efter sidste rating. 187 går fra `unknown` til `absent` og 32 til `offered`. Af de ændrede statusser er 145 markeret som ekstrapolerede. Det påvirker både signalet for kendte stedfeatures og matchfelterne.

Auditinputtet er en historisk gennemgang af de samme sted-ID'er. Det indeholder særskilte evidensfelter for 26 steder og bruges som dokumentationsgrundlag. [Historisk katalogaudit](catalog-v2-audit-input.json)

De registrerede belæg for ændringerne henviser til eksterne menuer, stedkoncepter og museumsprogrammer. Gennemgangen af katalog og Git-historik fandt ingen dokumenteret brug af pilotens ratings til klassifikationerne. Materialet afklarer ikke, om piloten påvirkede, hvilke felter der blev gennemgået. Brug det oprindelige katalog til hovedevalueringen og rapportér v2.3 som en efterfølgende følsomhedsanalyse på de samme ratings.

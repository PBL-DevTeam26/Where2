# ML-05 · ExploreXP i Google Colab

[ExploreXP_Exam.ipynb](../ExploreXP_Exam.ipynb) følger et undervisningsforløb med data, forklaring, kode og figurer. Hvert træningseksempel bruger ét brugerfold. Modeltabeller, følsomhed og robusthed bruger de gemte ML-03-resultater. De to live-eksempler indlæser det originale ML-04-artefakt.

## Kør eksamenspakken

1. Åbn `ExploreXP_Exam.ipynb` i Google Colab med Python 3.13 og CPU. Python 3.12 er også understøttet af setup-cellen. [Colabs runtimevejledning](https://research.google.com/colaboratory/runtime-version-faq.html)
2. Upload `services/ml/artifacts/exam/ExploreXP_Exam_Assets.zip` til Colabs filpanel. Behold filnavnet.
3. Vælg **Kør alle**. Setup verificerer ZIP-filens indhold og installerer biblioteksversionerne fra modelmanifestet i et isoleret miljø. Første installation kræver adgang til PyPI. De følgende ML-celler deler det miljø via `%%exam` og kører uden database, API, Flask eller repositoryadgang.

Pakkeeksporten køres fra repositoryets rod med det eksisterende ML-miljø aktivt.

```powershell
python -B services/ml/export_exam.py
```

Eksporten læser de fastlåste data og rapporter, validerer deres checksums og sammenligner de eksporterede featurematricer række for række med de originale matricer. Den kopierer ML-04-artefaktet byte for byte. ZIP-filen ligger i projektets Git-ignorerede artefaktmappe. Notebooken, eksportkoden og dens to setup-filer ligger til versionering i repositoryet.

Eksporten bevarer rating og modelinput og erstatter deltager-ID'er med eksamenskoder. Profilnavne, rå quizsvar, kommentarer og originale bruger- og ratingtidsstempler er udeladt. Datasættet kan stadig indeholde karakteristiske mønstre i præferencer og ratings. Deltagergrundlaget er 28 kendte syntetiske personas og to profiler med ubekræftet ophav.

## Verifikation

Notebooken blev kørt fra start til slut i en frisk Linux-container med Python 3.13 og arbejdsmappe `/content`. Notebooken og ZIP-filen var de eneste projektinput. Alle 14 kodeceller kørte uden fejl, otte figurer blev vist, og begge eksempler indlæste og brugte ML-04-modellen. En ny eksport gav byte-identisk ZIP. Loggen ligger i `services/ml/artifacts/exam/linux-output/verification.json`. En Google-hostet Colab-runtime indgik ikke i testen.

# ExploreXP · Fase D · MVP Pilot Readiness

**28. november 2026 · Klargjort til godkendelse. Deltagelse er lukket.**

Den lokale `explorexp`-database har én låst definition for `mvp-pilot-v1`, runde 1, knyttet til det aktive `mvp-catalog-v1`. Pilot 1’s 75 labels, den eksisterende Pilot 2-definition, sted-snapshots og tidligere databaserækker har samme kontrolsummer som før migrationen. MVP-piloten har 0 deltagere, 0 tildelinger og 0 eksporterbare labels i den faktiske database.

## Quiz og præferenceprofil

Pilot 2’s otte direkte dimensioner genbruges som udgangspunkt. Dansk/nordisk, fransk, levantinsk/tyrkisk og fisk/skaldyr tilføjes, så `mvp-quiz-v1` dækker alle 12 aktive features. Den almindelige quiz og Pilot 2 bevarer deres egne versioner, spørgsmål, svar og profilberegninger.

Alle spørgsmål følger formen *Hvordan påvirker det din interesse for stedet, hvis det har …?*

| Quizpakke | Spørgsmålets dimension og konkret eksempel | Feature | Dokumenteret i kataloget |
| --- | --- | --- | ---: |
| Køkkener | Asiatiske retter, fx japanske eller indiske retter | `cuisine_asian` | 4 |
| Køkkener | Italiensk mad, fx pizza eller pasta | `cuisine_italian` | 4 |
| Køkkener | Dansk eller nordisk mad, fx smørrebrød eller nordiske sæsonråvarer | `cuisine_danish_nordic` | 4 |
| Køkkener | Fransk bistro- eller restaurantmad | `cuisine_french` | 4 |
| Køkkener | Levantinsk eller tyrkisk mad, fx mezze eller kulgrill | `cuisine_levantine_turkish` | 4 |
| Menuvalg | Fisk og skaldyr som hovedfokus | `seafood_focus` | 4 |
| Menuvalg | Mulighed for vegetarisk eller vegansk måltid | `plant_based` | 8 |
| Kunst | Samtidskunst, fx installationer eller nyere værker | `art_modern` | 6 |
| Kunst | Ældre kunst, fx europæisk maleri | `art_classical` | 5 |
| Museumsoplevelser | Historiske begivenheder eller menneskers liv før i tiden | `history` | 11 |
| Museumsoplevelser | Aktiviteter, hvor man selv prøver noget i udstillingen | `interactive` | 9 |
| Museumsoplevelser | Naturvidenskab eller teknologi | `science` | 6 |

**Profilregel.** `prefer` giver +1, `avoid` giver −1, `neutral` giver observeret 0, og `unknown` giver ingen observation. Observationsnøglen er `feature.interest`. Hvis en senere quiz gentager nøglen, tæller den kun én gang. Den sidste gyldige observation i definitionens faste rækkefølge gælder, og et ukendt svar bidrager ikke. Værdien for en feature er gennemsnittet af dens forskellige observerede nøgler. Svarenes leveringsrækkefølge ændrer derfor ikke profilen.

Samtykket og hver indsendt quizpakke gemmes per pseudonym UUID. Efter sidste pakke fryses den beregnede profil med et PostgreSQL-tidspunkt. Et helt ukendt svarforløb fryser `{}` og kan stadig give et gyldigt interesse-label. Interessevurderinger opdaterer aldrig profilen. [Quizdefinition og profilberegning](../services/api/src/mvp-pilot-domain.js)

## Tildeling og simulation

Ved samtykke tildeler Express 15 steder i én transaktion under lås på pilotversionen. Den sammensætter 8 restauranter og 7 museer, kræver 15 forskellige stedvektorer og dækning af alle 12 features som `primary` eller `offered`. Schønnemann og Experimentarium er fælles. Blandt fuldt dækkende udvalg foretrækkes de steder, der hidtil er tildelt færrest gange. En SHA-256-rækkefølge baseret på pilot-, bruger- og sted-ID afgør lighed og visningsrækkefølge. Hverken profil eller labels indgår i udvælgelsen. Efter samtykke får en deltager samme tildeling på tværs af genoptagelse og gentagne requests.

Simulationen bruger `readiness-1` til `readiness-10` og manifestets kilde-ID som deterministisk stednøgle. Alle 50 steder blev vist blandt 150 tildelinger. Ikke-fælles steder blev vist 2–4 gange hver, og deltagerpar delte 2–7 steder. Pr. deltager var der 8/7 steder, 15 vektorer og 12/12 featuredækning. Antallet af eksponeringer pr. feature var 10–31, fordi flere egenskaber kan være dokumenteret på samme sted.

| Testprofil | Steder i visningsrækkefølge |
| --- | --- |
| 01 | Kong Hans Kælder → Nikolaj Kunsthal → Børnemuseet → Wagamama, Tivoli → ENIGMA → Dansk Jødisk Museum → Nationalmuseet, Prinsens Palæ → Sticks’n’Sushi, Istedgade → Kadeau København → Davids Samling → Experimentarium → Mahalle, Nørrebrogade → Amalfi → Krogs Fiskerestaurant → Schønnemann |
| 02 | L’Education Nationale → Rosenborg Slot → Medicinsk Museion → Aamanns 1921 → Kødbyens Fiskebar → Københavns Museum → Rimini → Planetarium → Baka d’ Busk → Den Hirschsprungske Samling → Shahi → Schønnemann → Kunsthal Charlottenborg → Experimentarium → Ankara City |
| 03 | Nordatlantens Brygge → Il Ponte → Frihedsmuseet → Beyti, Nørrebro → Copenhagen Contemporary → Experimentarium → Politimuseet → Ordrupgaard → Hooked, Christianshavn → Restaurant Ark → Bistro Boheme → VILLUM Window Collection → Schønnemann → Restaurant 1733 → Deep, Amagerbrogade |
| 04 | Glyptoteket → Aamanns 1921 → Schønnemann → La Vecchia Signora → Levantin → Sticks’n’Sushi, Istedgade → Rimini → Wagamama, Tivoli → Nyboders Mindestuer → ARKEN Museum for Samtidskunst → SMK, Statens Museum for Kunst → O–Overgaden → Museum of Illusions, København → Les Trois Cochons → Experimentarium |
| 05 | Dansk Jødisk Museum → Planetarium → Les Trois Cochons → Ordrupgaard → Copenhagen Contemporary → Beyti, Nørrebro → Glyptoteket → Børnemuseet → Kadeau København → Mahalle, Nørrebrogade → Restaurant Ark → La Vecchia Signora → Experimentarium → Deep, Amagerbrogade → Schønnemann |
| 06 | Ankara City → Kong Hans Kælder → Schønnemann → Frihedsmuseet → Rosenborg Slot → Davids Samling → ENIGMA → VILLUM Window Collection → Il Ponte → ARKEN Museum for Samtidskunst → Kødbyens Fiskebar → Shahi → Amalfi → Restaurant 1733 → Experimentarium |
| 07 | Restaurant 1733 → Bistro Boheme → Den Hirschsprungske Samling → Københavns Museum → Wagamama, Tivoli → Hooked, Christianshavn → Museum of Illusions, København → Levantin → Nyboders Mindestuer → Schønnemann → Rimini → Experimentarium → Baka d’ Busk → Nikolaj Kunsthal → Kunsthal Charlottenborg |
| 08 | Shahi → Sticks’n’Sushi, Istedgade → Schønnemann → L’Education Nationale → Medicinsk Museion → Aamanns 1921 → ENIGMA → O–Overgaden → Nationalmuseet, Prinsens Palæ → La Vecchia Signora → Politimuseet → Beyti, Nørrebro → SMK, Statens Museum for Kunst → Krogs Fiskerestaurant → Experimentarium |
| 09 | Krogs Fiskerestaurant → Experimentarium → ARKEN Museum for Samtidskunst → Ankara City → Bistro Boheme → Nationalmuseet, Prinsens Palæ → Planetarium → Baka d’ Busk → Davids Samling → Glyptoteket → Schønnemann → Nordatlantens Brygge → Mahalle, Nørrebrogade → Deep, Amagerbrogade → Amalfi |
| 10 | Museum of Illusions, København → Il Ponte → Sticks’n’Sushi, Istedgade → Hooked, Christianshavn → O–Overgaden → Kadeau København → L’Education Nationale → Ordrupgaard → Nyboders Mindestuer → Schønnemann → Nikolaj Kunsthal → VILLUM Window Collection → Levantin → Restaurant Ark → Experimentarium |

## Datasæt og eksport

`005_mvp_pilot.sql` tilføjer tabeller til pilotdefinition, deltagere og tildelinger. Tildelingen har fremmednøgle til det forseglede sted-snapshot. Et `yes` eller `no` kopierer den låste brugerprofil og dens cutoff, mens stedet læses fra den låste katalogversion. PostgreSQL afviser ændring af tildeling, afgivet vurdering, tidligere quizsvar og den færdige profil. `skip` gemmes som fremdrift og kommer ikke med i eksporten.

Fra `services/api` køres `npm.cmd run ml:export -- --mvp`. Den skriver rækker i stabil rækkefølge til `services/ml/data/feedback-mvp-pilot-v1.json`. Fra `services/ml` kan filen valideres med `python -B validate_mvp_export.py data/feedback-mvp-pilot-v1.json` i projektets miljø. Eksporten rekonstruerer hver profil fra de gemte quizsvar og afviser afvigelser. Resultatet bruger den samme encoder som Flask-inference. En deltager og et sted kan holdes ude separat med de returnerede gruppe-ID’er. Ved kombineret holdout skal træningen udelade alle rækker med holdt-ude brugere **eller** steder, og evalueringen bruger rækker med begge holdt-ude. Fordelinger og fælles ankersteder kræver opmærksomhed, når evalueringen sættes op.

Bruger-ID, sted-ID og navn er begrænset til sporbarhed og split. Stedtype, det frosne præferencesnapshot og stedets feature-snapshot giver de 86 modelinput. `profile_as_of` og `rated_at` er UTC med mikrosekunder. Neutral 0 bevarer `user_known=1`. En udeladt præference får `user_known=0`. [Migration](../database/migrations/005_mvp_pilot.sql) · [Eksport og rekonstruktion](../services/api/src/mvp-pilot-data.js) · [Python-validering](../services/ml/validate_mvp_export.py)

Her er to komplette eksempler fra den isolerede kopi med udskiftede testdeltager-ID’er. De dokumenterer formatet og må ikke blandes ind i den faktiske eksport.

```json
[
  {
    "user_id": "00000000-0000-4000-8000-000000000101",
    "place_id": "e2d84735-fe55-41a7-90d4-f8da5dcf38bc",
    "kind": "restaurant",
    "label": true,
    "preferences": {
      "history": 1,
      "science": 0,
      "art_modern": 1,
      "interactive": -1,
      "plant_based": -1,
      "art_classical": -1,
      "cuisine_asian": 1,
      "seafood_focus": 1,
      "cuisine_italian": -1,
      "cuisine_danish_nordic": 0,
      "cuisine_levantine_turkish": 1
    },
    "place_features": {
      "plant_based": "unknown",
      "cuisine_asian": "unknown",
      "seafood_focus": "primary",
      "cuisine_french": "unknown",
      "cuisine_italian": "unknown",
      "cuisine_danish_nordic": "unknown",
      "cuisine_levantine_turkish": "unknown"
    },
    "place_name": "Kødbyens Fiskebar",
    "pilot_version": "mvp-pilot-v1",
    "catalog_version": "mvp-catalog-v1",
    "position": 1,
    "quiz_version": "mvp-quiz-v1",
    "profile_version": "mvp-quiz-profile-v1",
    "contract_version": "mvp-features-v1",
    "encoder_version": "mvp-encoder-v1",
    "round": 1,
    "profile_as_of": "2026-11-27T23:22:31.586832Z",
    "rated_at": "2026-11-27T23:22:31.715164Z"
  },
  {
    "user_id": "00000000-0000-4000-8000-000000000102",
    "place_id": "1dc4154d-ca27-4a9a-a751-e4916f8192c6",
    "kind": "restaurant",
    "label": false,
    "preferences": {},
    "place_features": {
      "plant_based": "unknown",
      "cuisine_asian": "primary",
      "seafood_focus": "unknown",
      "cuisine_french": "unknown",
      "cuisine_italian": "unknown",
      "cuisine_danish_nordic": "unknown",
      "cuisine_levantine_turkish": "unknown"
    },
    "place_name": "Sticks’n’Sushi, Istedgade",
    "pilot_version": "mvp-pilot-v1",
    "catalog_version": "mvp-catalog-v1",
    "position": 3,
    "quiz_version": "mvp-quiz-v1",
    "profile_version": "mvp-quiz-profile-v1",
    "contract_version": "mvp-features-v1",
    "encoder_version": "mvp-encoder-v1",
    "round": 1,
    "profile_as_of": "2026-11-27T23:22:32.711935Z",
    "rated_at": "2026-11-27T23:22:32.992942Z"
  }
]
```

## Test og begrænsninger

- 25 API-tests, 10 mobiltests, 9 Python-tests uden træning og den eksisterende isolerede Pilot 2-integration bestod. Android Expo-bundling med MVP-ruten aktiveret bestod.
- Integrationen oprettede ti testprofiler i databasekopien, som tilsammen fik 150 tildelinger og så alle 50 steder. Den afprøvede gentaget migration og klargøring, afbrudt quiz og vurderingsforløb, parallelle gentagelser, ændringsforsøg, neutral, ukendt, ja, nej, skip og den lukkede pilot.
- Kopiens seks testlabels fra tre testprofiler blev valideret direkte i Python med 86 kolonner. Der var tre positive og tre negative labels. En prøveopdeling gav fire træningsrækker og to evalueringsrækker uden fælles bruger- eller sted-ID. Omdøbning af disse ID’er og stednavn ændrede ingen modelinputs. Den faktiske eksport indeholder nul labels.
- Expo Go på Android API 35 gennemførte samtykke, alle fire quizpakker, profilvisning og 15 steder med adresse og beskrivelse. Efter genstart fortsatte appen ved quiz 2 og senere ved sted 4. Kopidatabasen registrerede ét ja, ét nej og 13 skips fra emulatoren. Slutskærmen blev vist. Ingen fysisk Android-telefon var tilsluttet til testen.
- Kun gemte quizpakker og vurderinger synkroniseres. Ugemte valg på en åben quizside kan mistes ved genstart. Pilotens demoidentitet er et pseudonymt UUID gemt lokalt på enheden. Brug et kontrolleret forsøgsnetværk, og bevar enhedens profil ved genoptagelse.
- Fordelingen måler tildelinger. Deltagere, der stopper undervejs, kan ændre den faktiske eksponering og labelbalance. 10 deltagere giver højst 150 svar, og skips reducerer antallet af træningsrækker.

## Åbning efter godkendelse

1. Kør `npm.cmd run db:migrate` og `npm.cmd run mvp-pilot:prepare:v1` fra `services/api`. Begge kan gentages. Bekræft at den aktive katalogversion er `mvp-catalog-v1`, og at MVP-eksporten er tom før første deltager.
2. Afprøv telefonen mod en isoleret testkopi først. Brug computer og telefon på samme betroede Wi-Fi. Angiv computerens LAN-IP i Expo-konfigurationen, og kontroller `/health` fra telefonen.
3. Efter godkendelse køres disse kommandoer fra `services/api` i en separat PowerShell-terminal.

   ```powershell
   $env:MVP_PILOT_OPEN = '1'
   $env:PILOT2_OPEN = '0'
   npm.cmd start
   ```

4. Kør disse kommandoer fra `apps/mobile` i en anden terminal. Erstat `<computerens-LAN-IP>` med computerens IPv4-adresse på samme netværk som telefonen. Åbn appen i Expo Go, og vælg **Åbn MVP-piloten**.

   ```powershell
   $env:EXPO_PUBLIC_MVP_PILOT = '1'
   $env:EXPO_PUBLIC_PILOT2 = '0'
   $env:EXPO_PUBLIC_API_BASE_URL = 'http://<computerens-LAN-IP>:3101'
   npx.cmd expo start --lan --clear
   ```

5. Opret en separat profil for hver deltager via **Opret profil til næste deltager**. Genoptagelse bruger den samme profil. Efter runden sættes `MVP_PILOT_OPEN=0`, og API’et genstartes før en privat eksport. Brug version, runde og antal validerede labels i indsamlingsloggen.


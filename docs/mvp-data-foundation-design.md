# ExploreXP · MVP Data Foundation

**Fase A · design til godkendelse.** Anbefalingen er én fælles featurekontrakt med otte dimensioner, en separat profil pr. bruger og én fælles model. Kataloget og modellen får hver deres version. Derfor kan et nyt sted publiceres eller en bruger ændre præferencer, mens den samme model fortsat bruges.

## 1. Analyse af den nuværende arkitektur

Udgangspunktet er `codex/explorexp-pilot-2-readiness` ved `b9ccf70` i `PBL-DevTeam26/Personal-Brain-Library-PBL`. Den lokale Git-status var ren ved gennemgangen, og GitHub-branchen pegede på samme commit. Optællingen blev læst fra den faktiske Docker-database `explorexp`. Den arkiverede 75-rækkers eksport matchede Baseline v1-eksporten byte for byte.

| Område | Genbrug | Hvad MVP'en kræver |
|---|---|---|
| Steder og OSM | `places` har UUID, unik kombination af `source` og `source_id`, navn, stedtype, koordinater og rå tags. Import og backfill kan genkøres. | Hovedkataloget har 25 restauranter og 25 museer. 14 restauranter og 3 museer har mindst én feature. Alle 50 mangler `places.description`. Fremtidig import skal kunne bevare kuratering og skelne kandidater fra publicerede steder. |
| Stedfeatures | `features` er det fælles register. `place_features` gemmer kode, vægt og oprindelse. | Vægt `1` siger hverken, om egenskaben er primær eller tilbudt, eller hvilken kilde der dokumenterer det. De 24 låste Pilot 2-steder har beskrivelser og kilde pr. feature. Genbrug de kilder til en ny vurdering af featuretilstanden. |
| Quiz og profil | Fire oprindelige pakker med 20 spørgsmål og 60 svar. API'et beregner gennemsnit af alle tilhørende signaler pr. kode. Pilot 2 har otte direkte spørgsmål. | Det nuværende gennemsnit vægter hvert spørgsmål lige, også ved semantisk gentagelse. Pilot 2 gemmer neutral eller ved ikke som ingen observation og bruger en separat låst pilotprofil. MVP'en skal skelne de to svar og definere recency og aggregering. |
| Vurderinger og eksport | `pilot1_feedback_archive` bevarer 75 vurderinger fra fem deltagere, og der er 100 oprindelige quizsvar. Pilot 2 låser stedet i `pilot_places` og bruger et præferencesnapshot ved rating. Den faktiske Pilot 2-database har nul deltagere og labels. | Genbrug versioner, snapshots og den adskilte survey. Den almindelige feedbackrute kan i dag overskrive en vurdering. Fremtidige eksempler skal kunne afspilles med samme profil, stedfeatures og encoder. |
| ML-pipeline | Baseline v1 har majority, logistisk regression og en lille Keras-MLP. Brugeropdelt evaluering bruger 62 input. Flask-inference har en ældre encoder med 45 input og en separat demo-modelkontrakt. | Indfør én delt encoder for MVP-træning og MVP-inference. Baseline v1 og den låste historiske eksport bevares som sammenligningsgrundlag. |
| React Native og API | Appen genbruger lokal profilidentitet, quiz, kort og feedback. Express ejer dataadgang og har en navngiven fallback, hvis inference mangler. Pilot 2 giver 15 steder i fast rækkefølge og viser fakta. | Knyt kort, anbefaling og feedback til samme stedrevision. Hold pilotens rækkefølge uafhængig af scorer. Almindelig kortfeedback kan afgives efter at brugeren har set en score. Hold den indsamlingskilde særskilt fra den scorefri pilot ved fremtidig evaluering. |

Se [baselinerapporten](ml-baseline-v1.md), [Pilot 2-audit og stedkilder](pilot-2-readiness.md), [OSM-importen](../services/api/scripts/import-osm.js), [ML-encoderen](../services/ml/features.py) og [API-ruterne](../services/api/src/app.js).

Baseline v1 fik 70,7 % accuracy for majority og 69,3 % for begge lærte modeller. Logistisk regression fik 53,0 % balanced accuracy og MLP'en 51,7 %. Kun 26 af 75 vurderinger havde stedfeatures. Brugeropdelingen giver et første signal om nye brugere i det eksisterende katalog. Evaluering af helt nye steder kræver et særskilt split.

## 2. Fælles featurekontrakt

Foreslået ID: `mvp-features-v1`. Rækkefølgen i tabellen er kontraktens faste rækkefølge. En kode er stabil inden for kontrakten. Kombinationen af version og kode identificerer betydningen entydigt på tværs af historiske datasæt.

Hver relevant stedfeature har en tilstand af typen enum:

| Tilstand | Betydning | Evidenskrav |
|---|---|---|
| `primary` | Egenskaben er et tydeligt hovedfokus. Flere hovedfokus kan sameksistere, hvis kilderne underbygger hvert af dem. | Kilden beskriver køkkenets, stedets eller den faste oplevelses identitet. |
| `offered` | Stedet tilbyder en konkret, tilbagevendende mulighed ud over hovedfokus. | Kilden dokumenterer den konkrete menu- eller udstillingsmulighed. |
| `absent` | Kilden giver konkret belæg for, at egenskaben mangler inden for den definerede afgrænsning. | Eksplicit udsagn eller et komplet, aktuelt materiale, som dækker hele den relevante menu eller oplevelse. |
| `unknown` | Evidensen mangler, er ufuldstændig eller er forældet. | Ingen påstand om stedet. I lageret svarer manglende række til ukendt inden for relevant domæne. API og encoder kan udfolde tilstanden eksplicit via kontrakten. |

Domænet afgør, hvilke features vurderingen omfatter. Museumskoder på en restaurant og restaurantkoder på et museum er uden for domænet. De får en fast nulblok i encoderen. Et brugerinput udtrykker retning og styrke for interessen i den samme egenskab som stedet dokumenterer.

| Kode | Domæne og præcis betydning | Evidens for klassificering | Præference og afgrænsning |
|---|---|---|---|
| `cuisine_asian` | Restaurant. Øst-, Sydøst- eller Sydasiatisk køkken. Første dokumenterede værdiliste dækker kinesisk, indisk, japansk, koreansk, thai og vietnamesisk, inklusive dokumenterede regionale varianter. | Primært ved dokumenteret køkkenidentitet. En sushirestaurant kan dokumentere japansk fokus, og en særskilt, varig menusektion kan dokumentere et tilbud. Det generiske OSM-tag `asian` kræver kontrol af køkkenet. | Interesse for denne gruppe køkkener. Listen fastlægger den operationelle afgrænsning for denne version. |
| `cuisine_italian` | Restaurant. Italiensk køkken. | Primært ved køkkenbeskrivelse eller entydigt køkkentag. En dedikeret fast menusektion kan dokumentere et tilbud. | Interesse for italienske retter. En enkelt pastaret er utilstrækkelig til at beskrive et hovedfokus. |
| `plant_based` | Restaurant. Vegetarisk eller vegansk hovedret. | Primært ved officiel vegetarisk eller vegansk køkkenprofil med en menu, der understøtter den. Tilbud ved mindst én dokumenteret vegetarisk eller vegansk hovedret. Kosttag anvendes, hvis taggets betydning og kildedato understøtter niveauet. | Præference for vegetarisk eller vegansk mad. Negativ præference kan påvirke match mod et primært grønt køkken. En ekstra valgmulighed giver ingen direkte negativ interaktion. Koden dokumenterer hverken allergisikkerhed eller, alene, en vegansk menu. |
| `art_modern` | Museum. Samtidskunst som udstillingsemne. | Primært ved museets formål eller tilbagevendende program. Tilbud ved et fast afsnit eller tilbagevendende særskilt program. | Interesse for samtidskunst. Ældre betydninger af koden og en enkelt midlertidig udstilling kan ikke overføres automatisk. |
| `art_classical` | Museum. Europæiske malerier produceret før 1900 som udstillingsemne. | Museets officielle samlingsbeskrivelse angiver periode og maleritype. Omfanget afgør hovedfokus eller tilbud. | Interesse for de angivne malerier. Skulptur, arkitektur og kunst i almindelighed er særskilte emner. |
| `history` | Museum. Udstillinger med historie eller arkæologi som emne. | Samlingsbeskrivelse eller entydigt OSM-emnetag. Et officielt, fast afsnit kan dokumentere et tilbud. | Interesse for historisk formidling. Bygningens alder alene siger intet om udstillingens emne. |
| `interactive` | Museum. Konkrete udstillingsaktiviteter, som gæsten selv kan afprøve. | Officielt besøgs- eller udstillingsmateriale for en fast eller regelmæssigt tilbagevendende aktivitet. Primært ved et gennemgående hands-on-formål. | Interesse for at deltage aktivt. Touchskærme med almindelig information og reklamesprog om engagement er utilstrækkelige. |
| `science` | Museum. Videnskab eller teknologi som udstillingsemne. | Officiel udstillingsbeskrivelse eller entydigt emnetag med dokumenteret omfang. | Interesse for faglig formidling om videnskab eller teknologi. At besøget generelt er lærerigt er utilstrækkeligt. |

OSM er en første kilde. Et tag kan dokumentere en værdi, når det har samme betydning som kontrakten og kan knyttes til det konkrete sted. Ellers bruges en direkte kilde, fx et menukort eller en officiel samlingsside. Oprindelige OSM-vægte, kuraterede Pilot 2-værdier og `origin='llm'` kan hver især pege mod kandidater. En feature kræver selvstændigt belæg for sin tilstand.

### Vurdering af de 15 eksisterende koder

Antal positive registreringer pr. kode. Første tal er fra hovedkatalogets 50 steder, andet tal fra de 24 låste Pilot 2-steder. Tallene bruger den hidtidige betydning og måler dækning, inden tilstande vurderes efter MVP-kontrakten.

| Koder | Registreringer nu | Afgørelse og begrundelse |
|---|---|---|
| `cuisine_asian`, `cuisine_italian`, `plant_based` | 8/6, 4/4, 5/5 | Aktive. Køkkenidentitet og valgmuligheder har konkret brugerrelevans. |
| `history`, `science`, `interactive` | 3/6, 0/3, 0/2 | Aktive. Udstillingsemner og faktiske aktiviteter kan dokumenteres og skelner oplevelser. |
| `art_modern`, `art_classical` | 0/1, 0/1 | Aktive. To forskellige emner med dokumenterbare samlinger. Kandidatfasen skal vise reel bredde, da det nuværende pilotkatalog kun har én repræsentant for hver. |
| `budget_friendly`, `premium` | 0/0 for begge | Historiske. Pris kan måles med tidspunkt, produkttype og fast reference. Oplevet eksklusivitet og kvalitet kræver et andet målegrundlag. |
| `casual`, `quiet`, `social`, `adventurous` | 0/0 for hver | Historiske. Intensitet, stemning og oplevet originalitet afhænger af kontekst og bruger. De oprindelige quizsvar måler ofte personens situation eller selskab. |
| `street_food` | 0/0 | Historisk. Madbod kan klassificeres objektivt, men den nuværende restaurantafgrænsning har ingen dokumenteret dækning. |

De syv historiske koder bliver i taksonomien af hensyn til gamle quizzer og modeller. Deres opførelse som aktive kræver dokumenteret informationsværdi, dækningsanalyse og en ny kontraktversion.

## 3. Individuel præferenceprofil

`mvp-profile-v1` beregner én værdi *u* i `[-1, 1]` og et observeret-flag pr. aktiv kode. Værdien `0` med flag `1` er en kendt neutral præference eller resultatet af signaler, der balancerer hinanden. Værdien `0` med flag `0` er ukendt.

1. **Quizobservationer.** Nyere, versionsstyrede quizdefinitioner angiver `feature_code`, en stabil `observation_key` for det konkrete præferenceaspekt og en værdi `+1`, `0` eller `-1`. *Ingen præference* gemmes som 0. *Ved ikke / spring over* giver ingen observation. Pilot 2's historiske kombinerede neutrale svar beholder sin oprindelige fortolkning.
2. **Gentagelse og tid.** Vælg den seneste gyldige observation pr. kode og nøgle ved tidspunktet T. Omskrivninger og gentagne quizrunder bruger samme nøgle. Foreslået maksimum er tre godkendte, fagligt forskellige nøgler pr. kode i v1. Brug det vægtede gennemsnit *q*, med vægt `2^(-alder i dage / 90)`. Observationer over 365 dage indgår ikke i den aktuelle profil. En ny neutral observation kan derfor afløse et tidligere ja eller nej. Tidspunkt og disse faste regler hører til profilversionen.
3. **Feedback som separat signal.** Et ja eller nej er fortsat et træningslabel om, hvad brugeren synes om stedet. En lille, separat profiljustering kan bruges, når mindst to forskellige steder hver har samme, entydigt dokumenterede primære egenskab. Kræv et verificeret, enkelt hovedfokus for det relevante domæne, og anvend den seneste gyldige vurdering pr. sted. Brug samme tidsvægtning og aldersgrænse for gennemsnittet *r* af ja = +1 og nej = −1. Et dokumenteret tilbud alene giver ingen profiljustering. Resultatet er en forsigtig association, fordi andre forhold kan have påvirket vurderingen.
4. **Kombination.** Med quizgrundlag og tilstrækkelig feedback er `u = 0.75*q + 0.25*r`. Med quizgrundlag alene er `u = q`. Med mindst to egnede feedbacksteder og uden quizgrundlag er `u = 0.25*r`. I øvrige tilfælde er koden ukendt. Gem tællingerne pr. kilde til audit og forklaring. Koefficienten 0,25 er en foreslået begrænsning af feedbackens indflydelse. Afprøv den separat mod quizprofilen, før den aktiveres i anbefalinger.
5. **Rækkefølge og genafspilning.** Lås brugerens ændringer i en transaktion. Gem profilens værdier, observeret-maske, cutoff og regelversion sammen med den aktuelle vurdering, før vurderingen får lov at påvirke fremtidig profil. Brug serverens rækkefølge for hændelser, der har samme tidspunkt. Genforsøg genbruger samme hændelse. En eventuel eksplicit rettelse er en ny revision med reference til originalen og det oprindelige præ-label-snapshot. Tidligere eksporter bevarer det oprindelige label.

Nye quizrunder kan bruge nye versions-ID'er og samme observationsnøgler i de eksisterende quiz- og svartabeller. Profilen kan først beregnes ved læsning fra versionslåste quizsvar og vurderinger. `user_preferences` kan senere bruges som projektion med kontraktversion, cutoff og kildeoptælling, hvis læseprofilering viser et behov. Der kan dermed være én beregningsmetode og flere inputs over tid.

## 4. Modellens input, output og generalisering

Én delt model beregner `f(user_preferences, place_features) -> predicted_interest`. For hver af de otte koder i afsnit 2 anvendes denne blok i nøjagtig rækkefølge:

| Felt | Beregning |
|---|---|
| `u` | Profilværdi. 0 ved ukendt. |
| `user_known` | 1 ved en observeret profilværdi, ellers 0. |
| `place_known` | 1 ved `primary`, `offered` eller `absent`, ellers 0. |
| `primary` | 1 ved `primary`, ellers 0. |
| `primary_match` | `u * primary`. Et fravalg kan her give en negativ interaktion. |
| `optional_match` | `max(u, 0) * is_offered`. Et tilbud kan matche et tilvalg. |

Restauranter og museer har hver sin one-hot kolonne sidst. Det giver **50 input**. Ved `u <= 0` eller ukendt præference har et dokumenteret tilbud samme input som dokumenteret fravær for den pågældende kode. Ukendt stedtilstand bevarer en anden maske. Dermed kan egenskabens dokumentationsgrad påvirke en lært score, og den effekt skal undersøges særskilt. Identifikatorer, navne, adresser, kildedata og katalogposition bruges uden for modellen til visning, gruppering eller sporbarhed.

Genbrug Python-pipelinen og Flask som eksisterende inferencevej. Implementér én ren, versionsmærket encoder i Python, som træningen og Flask importerer. Express sender de samme rå profil- og stedtilstande, som eksporten validerer. Gem kontrakt-ID, encoder-ID, orden, datamanifest og modelversion ved siden af artefaktet. Kræv et eksakt match ved inference. Lad den eksisterende API-fallback levere en navngiven, versionsmærket matchrangering ved manglende eller inkompatibel model. Vælg en varieret standardliste pr. stedtype for en helt tom profil. Sparsomme profiler med kendte værdier og godkendte nye steder kan encodes direkte.

Den første sammenligning bruger en simpel flertals- eller popularitetsreference, en transparent matchformel, logistisk regression og den lille eksisterende MLP-tilgang. Vis output som rangscore eller rækkefølge. En sandsynlighedsprocent kræver en separat kalibreringsanalyse, herunder reliabilitetskurver og Brier-score på holdt-ude grupper. En sigmoid alene er tilstrækkelig til at afgrænse modellens output, mens faktisk kalibrering skal demonstreres empirisk. [scikit-learn om kalibrering](https://scikit-learn.org/stable/modules/calibration.html)

| Fremtidig evaluering | Afgrænsning |
|---|---|
| Ny bruger | Hold hele grupper af brugere ude, fx leave-one-user-out ved få deltagere. En ny brugers testsnapshot bruger kun quizoplysninger. |
| Nyt sted | Hold hele grupper af kanoniske sted-ID'er ude af træning og modelvalg. Saml svært adskillelige dubletter og ens filialer i samme evalueringsgruppe, så stedscorer ikke kan kopieres mellem næsten ens steder. Brug quizprofiler i den primære test af nye steder. |
| Ny bruger og nyt sted | Når data rækker, trænes på rækker, hvor både bruger og sted tilhører træningsgrupperne. Test på krydset af holdt-ude brugere og holdt-ude steder. Rapporter antallet af brugbare vurderinger og klassedækning. |
| Profil med feedback | Evaluer separat og kronologisk. Hvert testeksempel ser kun tidligere hændelser for brugeren. I en test med holdt-ude steder må profilinput heller ikke være påvirket af tidligere feedback fra de steder. Brug quizprofiler eller genafspil tilladte hændelser. |

Rapportér mindst balanced accuracy, precision og recall for begge klasser samt confusion matrix og fordeling pr. fold. Brug eksempelvis NDCG@5 som supplerende rangmål på de steder, som faktisk blev vurderet. Angiv tydeligt antal deltagere med brugbare ranglister, klassefordeling og dækning af nye steder. Skip og manglende vurderinger udelades. Sammenlign modellerne på samme splits, og udfør eventuel tuning og kalibrering inden for træningsfoldet. Hvis foldene mangler begge klasser, markeres målet som utilstrækkeligt belyst. [Grupperet holdout i scikit-learn](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.LeaveOneGroupOut.html)

Genoptræning udløses af en ny, afgrænset eksport af faktiske vurderinger. Hver eksport har et tidspunkt for afgrænsning, kontrolsum og versionsmanifest for profil, encoder, katalog og labels. Selve datasættet og gruppe-ID'er opbevares privat. Reproducer historiske eksporter ved at genbruge deres snapshots og manifest. En gammel tilstand med utilstrækkelig evidens kan fortsat bruges i Baseline v1. Overfør kun et gammelt eksempel til MVP-træning, hvis begge sider af kontrakten kan udledes fra kilder og oplysninger, der var tilgængelige ved målingen.

### Eksempel med én fælles model

To dokumenterede stedprofiler: Et italiensk sted har italiensk som hovedfokus og tilbyder en vegetarisk hovedret. Et asiatisk sted har asiatisk som hovedfokus og dokumenteret fravær af vegetariske hovedretter. Som regneeksempel bruges en fælles lineær matchfunktion med vægt 0,9 på hver af de to primære køkkeninteraktioner og 0,3 på den grønne tilbudsinteraktion. Vægtene er valgt til forklaring af designet.

| Profil | Italiensk sted | Asiatisk sted | Førstevalg |
|---|---:|---:|---|
| A · italiensk +1, asiatisk −1, grønt −1 | +0,9 | −0,9 | Italiensk |
| B · italiensk −1, asiatisk +1, grønt +1 | −0,6 | +0,9 | Asiatisk |

Begge brugere scores med de samme vægte. Hos A har den vegetariske valgmulighed en interaktion på 0. Hos B har den en interaktion på 1 og giver 0,3 i eksemplet.

## 5. Standardiseret stedskema

| Del | Krav og foreslået lager |
|---|---|
| Identitet | Genbrug `places.id`, `source`, `source_id`, `name`, `kind`, `latitude` og `longitude`. UUID genbruges ved ny import af samme sted. Mulige dubletter behandles manuelt før frigivelse, og historiske referencer bevares ved rettelse. |
| Præsentation | Genbrug `places.description`. Tilføj konkret oplevelsesindhold, relevant kilde- eller steds-URL og feltvis evidens. Hold strukturen lille, fx `experience_facts` med tekst, kilde og verificeringsdato. |
| ML | Udvid `place_features` med `contract_version`, `state` og evidens. Nøglen er `(place_id, feature_code, contract_version)`. Eksisterende vægte opbevares under legacy-kontrakten. MVP's enum er dens egen datakilde. Udfold ukendte værdier fra den relevante kontrakt ved API og eksport. |
| Evidens og kvalitet | Featureevidens kræver kildetype (`osm`, `official` eller `vetted_secondary`), URL eller eksternt kilde-ID, verificeringsdato og kort konkret belæg. Ved OSM gemmes relevante tagværdier og en kilde- eller versionsreference. Stedet har status `pending`, `needs_review` eller `ready` samt audit-version og fejlårsager. Kandidater med modstridende kilder går til gennemgang. |
| Medier | Valgfri billedreference med kilde, dokumenteret licens og kreditering. Lad feltet være tomt uden kontrolleret brugsgrundlag. Medier indgår ikke i MVP-encoderen. |
| Låst version | Genbrug `pilot_versions` og `pilot_places` som eksisterende version- og snapshotlager. Gem `mvp-catalog-v1` som en separat katalogtype. Tilføj versionsmetadata og de nødvendige præsentationsfelter til nye snapshots. Eksisterende Pilot 2-rækker og typer beholder deres læsning og betydning. |

`places` og `place_features` er kilden til aktuelle udkast. Et publiceret snapshot samler identitet, præsentation, features, evidens og status, så API, app og fremtidige vurderinger læser den samme revision. Frigiv kataloget atomart med et manifest og en kontrolsum. Den aktive katalogreference kan skiftes til en ny, godkendt version uden at skifte featurekontrakt. Et nyimporteret sted kan derfor blive valideret, publiceret og scoret af den samme model. Låste snapshots bruges stadig til historiske vurderinger og rollback.

## 6. Kvalitetskrav til 50 MVP-steder

Foreslåede frigivelseskrav til godkendelse:

- **Per sted.** Entydig identitet, verificeret stedtype, gyldige koordinater i det aftalte område, neutral beskrivelse med mindst én konkret oplysning om oplevelsen og en direkte kilde. Mindst én aktiv feature skal have en dokumenteret `primary`- eller `offered`-tilstand. Alle kendte værdier og fakta skal have evidens. Brug en foreslået aktualitetsgrænse på 365 dage for ny publicering. Katalogets historiske snapshots forbliver gyldige som dokumentation af den daværende præsentation.
- **Størrelse og dækning.** Præcis 25 restauranter og 25 museer i første frigivelse. Mindst fire steder i det relevante domæne pr. aktiv kode, optalt på `primary` og `offered` samlet og rapporteret separat. Målet er mindst tre primære for hver køkken- og emnekode, hvor koden beskriver selve hovedfokus. `plant_based` og `interactive` må gerne hovedsageligt være tilbud. Ingen enkelt primær kode må dække over 60 % af sin stedtype.
- **Variation.** Mindst fem forskellige kombinationer af positive tilstande pr. stedtype. Mål kombinationer med de positive tilstande, så ufuldstændig dokumentation ikke i sig selv skaber variation. Frasortér dubletter og gennemgå ens filialer. Søg mod flere forskellige steder pr. featurekombination, så en interesse kan vurderes på tværs af steder.
- **Vurderingsdesign i fase D.** Bevar Pilot 2's model med 8 restauranter og 7 museer pr. deltager, en lille fælles referencemængde og en deterministisk varieret rest. Fordel den fælles eksponering over flere steder end de faste referencer, når deltagerantallet tillader det. Vis samme type information for alle steder og hold rækkefølgen adskilt fra ML-score. Mål eksponering pr. sted og type. Lad observerede svar bestemme labelbalancen.

### Automatisk audit ved import og frigivelse

Byg videre på valideringen og rapportformatet i `pilot:audit`. Auditkommandoen tager kontraktversion og katalogrevision som input. Den rapporterer per-sted fejl, andelen klar til publicering, dubletkandidater, antal pr. domæne, featuretilstande, evidensens alder, kombinationer og kildetyper. Parseren validerer type, domæne, enum, URL/reference og dato. En automatisk audit kan finde manglende eller modstridende data. At en kilde faktisk underbygger udsagnet, kræver en faglig kontrol.

Kør audit i læsetilstand efter hver import. Katalogudkastet kan indeholde kandidater til videre gennemgang. Frigivelse af MVP'et fejler ved brud på krav til steddata, identitet, størrelse, dækning eller variation. To importer af samme kildesnapshot skal give samme sted-ID'er, featuretilstande og rapport. En ny version af kataloget skal sammenlignes med sidste frigivelse, så tab af evidens og ændrede værdier bliver synlige. Brug revisionens dato som auditens referencepunkt ved reproduktion. Brug dagens dato, når formålet er at finde forældet evidens.

## 7. Ændringer i eksisterende kode og database

| Område | Foreslået ændring efter godkendelse |
|---|---|
| Data og import | Tilføj én indchecket, maskinlæsbar kontrakt med rækkefølge og validerbare værdier. Lad OSM-importen fortsat bevare rå tags. Knyt dens fortolkede værdier til evidens og kandidatstatus. Gør kuraterede værdier upsert-beskyttede mod kildeopdateringer. |
| PostgreSQL og katalog | Brug additive migrationsskridt og kontraktfiltre i eksisterende reads. Indfør versionsnøglen i `place_features` sammen med kompatible legacy-forespørgsler og konfliktenøgler. Brug det eksisterende snapshotlager til den nye katalogtype. Test både genkørsel, constraints og låste versioners checksums, før aktiv reference skiftes. |
| Quiz og profil | Publicér nye quizversioner oven på nuværende quiz- og svartabeller. Marker semantiske observationsnøgler og eksplicit neutral. Beregn profilen med én versionsmærket funktion. Skriv fremtidige vurderinger med pre-label-snapshot og låst stedreference ved hjælp af det eksisterende pilotflow. |
| Vurdering og eksport | Udvid eksisterende eksportkommando med særskilt valg af MVP-version og manifest. Bevar standardeksporten for Pilot 1 og tilvalget for Pilot 2. Brug låste katalogreferencer for nye pilotvurderinger. Ved fremtidig brug af almindelig kortfeedback til læring skal den rute først gemme tilsvarende profil- og stedrevisioner med eksplicit rettelsespolitik. |
| ML og React Native | Del encoder mellem træning og Flask, og hold Baseline v1 adskilt. Returnér katalogversion, model-/scoringsversion og kildetype fra Express. Lad appen genbruge kort og stedvisning og læse den samme låste præsentation som feedback. Genbrug Pilot 2's scorefri rating- og resume-flow. |

Migrationsstrategien er at sikkerhedskopiere og verificere checksum og rækkeantal for arkivet og Pilot 2 på en kopi. Start med kontraktkolonne med legacy-default, de nye felter og en unik versionsnøgle. Opdatér alle læsere, `ON CONFLICT`-mål og OSM-sletninger til at være kontraktafgrænsede. Tillad MVP-rækker uden legacy-vægt med kontraktspecifikke databaseregler. Behold den gamle unikke nøgle, indtil den kompatible kode er i drift, og fjern den først, når nye rækker kan beskyttes af versionsnøglen. Skift derefter aktiv katalogreference og featureflag. Ved fejl skiftes tilbage til legacy via den kompatible kode, mens nye data bevares til fejlsøgning. Den gamle kode med tofelts-`ON CONFLICT` kræver det tilsvarende gamle skema. En databasegendannelse afprøves separat på en kopi før produktion.

Regressionskontrol skal dække uændret 75-rækkers eksport, de eksisterende låste versioner, importer der kan genkøres, eksplicit ukendt, neutral profil, identiske vektorer i træning og inference samt uændret snapshot efter opdatering af et sted. Den skal også dække et nyt godkendt sted, samme brugers rangering før og efter en præferenceændring og identiske featureblokke for tilbud og kendt fravær ved negativ præference.

## 8. Rækkefølge, risici og godkendelse

1. **A · beslutning.** Godkend de otte dimensioner, fire stedtilstande, og hvad der tæller som en observation. Afgør også, om de foreslåede dækningskrav og recency-grænser passer til eksamensprojektet.
2. **B · kandidater.** Efter godkendelse vurderes 75–100 kandidater med samme kriterier. Evidens og dækning skal være synlig for de endelige 50, før kataloget godkendes. Hvis en dimension mangler bredde, fremlægges et konkret valg om mere kildearbejde eller ændret aktiv kontrakt.
3. **C · teknisk integration.** Efter særskilt kataloggodkendelse implementeres kontraktvalidering, versionsdata og `mvp-catalog-v1`. Verificér migration og rollback på en kopi, før den faktiske database berøres.
4. **D · quizzer og pilot.** Versionér quiz-mapping, tilpas profil og snapshots, og genbrug Pilot 2-flowet. Verificér komplet eksport, readiness og Expo Go før nye deltagere.
5. **Senere modeltræning.** Brug en godkendt eksport og faste gruppesplits. Åbn for en ny model efter en særskilt kvalitetsvurdering. Profilberegningen fortsætter med samme versionsregler mellem nye modeludgivelser.

| Risiko | Hvordan den håndteres |
|---|---|
| Sjældne features og skæve labels | Frigivelseskrav til flere steder pr. feature, varieret eksponering og mål pr. stedtype. Flere nye deltagere er nødvendig evidens, også med et færdigt katalog. |
| Et negativt label skyldes et andet forhold | Begræns læring af profil fra feedback til entydigt hovedfokus og flere steder. Mål effekten af feedbacktilføjelsen separat med tidsordnet evaluering. |
| Forglemmelse eller forkert betydning ved konvertering | Versionsadskil legacy, Pilot 2 og MVP. Brug revideret kildebelæg til MVP-tilstande. En positiv gammel vægt kan være en ekstra mulighed, et hovedfokus eller for grov til at overføre. |
| Modellen lærer stedgenkendelse eller dokumentationsmønstre | Undersøg nyt-sted-split, dubletgrupper og resultater med forskellig dækningsgrad. Test mod realistiske profiler og kontrafaktiske tilbudstilstande. |
| Tab af reproducerbarhed ved ny katalog- eller quizversion | Lås kildesnapshots, profilregler, encodernavn og revisionsreference. Gentag arkivchecksums og sammenlign de samme rækker før og efter migration. |

Ved godkendelse af fase A er næste leverance et kandidatbaseret forslag til 50 navngivne steder med featurematrix og kilder. Ændringer i datagrundlag og kode hører til de efterfølgende faser.

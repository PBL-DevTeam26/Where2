# ExploreXP · Fase B · Kandidat- og featureundersøgelse

**Til godkendelse.** Anbefalingen er **12 aktive features og et udvalg på 25 restauranter og 25 museer**. Alle 50 har mindst ét dokumenteret hovedfokus i den foreslåede kontrakt. De 12 features, udvalget og en række praktiske verifikationer er beslutningsgrundlaget før implementering.

## 1. Datagrundlag og metode

Screeningen omfatter **97 kandidater i Storkøbenhavn**, fordelt på 50 restauranter og 47 museer eller sammenlignelige udstillingssteder. Den startede med de 50 eksisterende OSM-rækker og behandlede de to Hellerup-noder, der peger på samme Sticks’n’Sushi-filial, som én kandidat. Der kom 48 kandidater til via offentlige sted-, samlings- og menusider samt enkelte redaktionelle kilder. Ud af 97 er 50 anbefalet, 22 er reserver med foreløbigt belæg for primær feature, 14 kræver afklaring, og 11 mangler et primært match til kontrakten. Den faktiske database blev kun læst. Både legacy-tabellen og arkivet indeholder fortsat 75 vurderinger.

Hvert positivt featurevalg har et konkret belæg, knyttet til den pågældende rolle. Et offentligt hjemmesidelink på en uafklaret række giver et sted at starte den videre kontrol. Steder med primært udstillings- eller madfokus uden for kontrakten forbliver synlige som kandidater. Afklaringsstatus omfatter også identitet, aktuel adgang og kilder, der mangler detaljer. [Kandidatmatrix med alle 97 rækker og kilder](mvp-phase-b-candidate-matrix.md)

## 2. Endeligt forslag til aktiv kontrakt

De fire godkendte tilstande anvendes uændret. **Primær** beskriver et dokumenteret hovedfokus. **Tilbudt** beskriver en dokumenteret, tilbagevendende mulighed. **Fraværende** kræver belæg fra en eksplicit oplysning eller fuldstændig kilde med passende afgrænsning. **Ukendt** bruges ved manglende eller uafklaret evidens. Kandidatmatricen har ingen dokumenterede fraværstilstande. Alle fire er fortsat del af kontrakten. Koderne nedenfor er i foreslået encoder-rækkefølge.

| Stabil kode | Egenskab | Operationel afgrænsning og evidens |
|---|---|---|
| `cuisine_asian` | Øst-, Sydøst- og Sydasiatisk køkken | Dokumenteret køkkenidentitet eller en særskilt, varig sektion. Afgrænset til de køkkener, der er beskrevet i fase A. Koden udvides ikke på basis af et generisk tag. |
| `cuisine_italian` | Italiensk køkken | Erklæret italiensk køkken eller fast italiensk menusektion. En løs pastaret er utilstrækkelig. |
| `cuisine_danish_nordic` **ny** | Dansk eller nordisk køkken | Erklæret dansk/nordisk køkken eller et vedvarende dansk/nordisk madkoncept som traditionelt smørrebrød. Lokale råvarer alene er utilstrækkelige. |
| `cuisine_french` **ny** | Fransk køkken | Erklæret fransk køkken eller vedvarende fransk menusektion. Tilberedningsteknik alene er utilstrækkelig. |
| `cuisine_levantine_turkish` **ny** | Levantinsk eller tyrkisk køkken | Dokumenteret levantinsk eller tyrkisk køkken. Her er libanesisk, levantinsk og tyrkisk dokumenteret. Et enkelt stykke falafel eller generisk middelhavsret er utilstrækkeligt. |
| `seafood_focus` **ny** | Fisk og skaldyr | Primært når fisk og skaldyr er restaurantens gennemgående madfokus. Tilbud ved særskilt, tilbagevendende sektion med flere fiskeretter. En løs fiskeret tæller ikke. |
| `plant_based` | Vegetarisk eller vegansk måltid | Primært ved konsekvent vegetarisk eller vegansk køkken. Tilbud ved et dokumenteret vegetarisk eller vegansk måltid. Tilbehør alene tæller ikke. |
| `art_modern` | Samtidskunst | Samtidskunst som erklæret udstillingsemne i et vedvarende program eller dokumenteret udstillingsafsnit. |
| `art_classical` | Europæisk maleri før 1900 | Europæiske malerier produceret før 1900. Omfanget af en dokumenteret, tilgængelig samling afgør rollen. |
| `history` | Historie og arkæologi | Historiske eller arkæologiske udstillinger. En historisk bygning tæller kun gennem dens konkrete formidling. |
| `interactive` | Aktiv deltagelse | Selvstændige hands-on-oplevelser. Primær når besøgende typisk deltager som del af kerneoplevelsen. En særskilt tilbagevendende mulighed er tilbud. |
| `science` | Videnskab eller teknologi | Videnskab eller teknologi som klart emne i en fast udstilling eller et vedvarende program. |

Quizzer skal spørge til det samme konkrete aspekt som stedkoden. Fx spørges der til nordisk mad, fransk mad eller fisk og skaldyr som oplevelse. Det fælles restaurantdomæne består af de første syv koder, og museumsdomænet består af de sidste fem. På tværs af domæner udfyldes irrelevante dimensioner med faste nuller. Som i fase A giver et tilbud og dokumenteret fravær samme featureblok ved en negativ, neutral eller ukendt præference. En ukendt stedtilstand bevarer sin egen maske. Med seks felter pr. kode og to stedtypefelter giver forslaget **74 input**.

**Hvorfor fire ekstra restaurantkoder.** På de samme 25 anbefalede restauranter ville kun **10** have en primær feature ved projektion til fase A’s tre restaurantkoder. Fire får deres hovedfokus fra nordisk mad, fire fra fransk mad, fire fra levantinsk/tyrkisk mad, og tre fra fisk og skaldyr. Alle 25 kvalificerer sig med de syv koder. Fisk og skaldyr er en selvstændig præference, som også kan optræde sammen med en køkkenretning. I udvalget ses den fx som hovedfokus hos Krogs og som en dokumenteret mulighed hos Schønnemann. [Krogs menukort](https://krogs.dk/da/menu) · [Schønnemanns afsnit om røget fisk](https://www.restaurantschonnemann.dk/en/menukort/salmon-halibut/)

**Afprøvede alternativer.** Et fast smagemenuforløb er observeret hos fem kandidater. Tre er med i de anbefalede 25. Som ekstra binær dimension ville det øge antallet af forskellige restaurantvektorer fra 11 til 14 i dette udvalg. Det ligger under dækningstærsklen på fire, og en aktivering kræver også et separat quizspørgsmål om serveringsformat. Behold det derfor som dokumenteret præsentationsfaktum og mulig senere dimension. En opdeling af den levantinske/tyrkiske kode ville i den verificerede pulje have to tyrkiske og tre levantinske kandidater. Behold samlekoden med tydelig afgrænsning. Design og arkitektur har konkrete kandidater, blandt andet Designmuseum Danmark og DAC, men dækningen i undersøgelsen begrunder endnu ingen ekstra museumskode. [Kadeau](https://www.kadeau.dk/copenhagen) · [Kong Hans Kælder](https://guide.michelin.com/gb/en/capital-region/copenhagen/restaurant/kong-hans-kaelder) · [Ark](https://www.restaurantark.dk/sample-menu) · [Geranium](https://www.geranium.dk/menu) · [Alchemist](https://alchemist.dk/the-alchemist-experience/) · [Designmuseum Danmark](https://designmuseum.dk/udstilling/) · [DAC](https://dac.dk/en/exhibitions/so-danish)

### MVP-profil og godkendte beslutninger fra fase A

Profilen er quizbaseret i MVP v1. Brug den seneste gyldige observation pr. stabil observationsnøgle og feature, og beregn et uvægtet gennemsnit af de observerede nøgler. Enslydende spørgsmål deler nøgle. Et neutralt svar bidrager med observeret nul. *Ved ikke* giver ingen ny observation. Indhold, semantiske nøgler og beregningsregler versioneres. Det giver en ny personlig rangering, når profilen ændres, mens modelvægtene kan genbruges.

Tidsvægtning, udløb efter 365 dage og 75/25-blandingen står som forskningsforslag. Feedback gemmes til superviseret læring med et profil- og sted-snapshot fra før label. Feedbackbaseret profilopdatering aktiveres først efter en særskilt sammenligning med quizprofilen på kronologisk holdt-ude data.

## 3. Anbefalet udvalg

Geografisk ligger stederne i København og omegn. Der er valgt konkrete filialer, og kataloget rummer både almindelige måltider, fiskekøkkener, plantebaserede restauranter og restauranter med længere serveringsforløb. Museumsgruppen dækker samlinger, kunsthaller, historiske museer, formidling af videnskab og aktivitetsbaserede oplevelser. Af de 50 anbefalede steder er 22 allerede i ExploreXP (11 restauranter og 11 museer). Se matrixen for præsentationstekst og rollebelæg pr. sted.

### 25 restauranter

| Nr. | Sted | Primære features | Supplerende features |
|---:|---|---|---|
| 1 | Amalfi | Italiensk køkken | Vegetarisk eller vegansk måltid |
| 2 | Ankara City | Levantinsk eller tyrkisk køkken | — |
| 3 | Baka d’ Busk | Vegetarisk eller vegansk måltid | — |
| 4 | Beyti, Nørrebro | Levantinsk eller tyrkisk køkken | — |
| 5 | Bistro Boheme | Fransk køkken | — |
| 6 | Deep, Amagerbrogade | Øst-, Sydøst- og Sydasiatisk køkken | Vegetarisk eller vegansk måltid |
| 7 | Hooked, Christianshavn | Fisk og skaldyr | — |
| 8 | Il Ponte | Italiensk køkken | — |
| 9 | Kadeau København | Dansk eller nordisk køkken | — |
| 10 | Kong Hans Kælder | Fransk køkken | — |
| 11 | Krogs Fiskerestaurant | Fisk og skaldyr | — |
| 12 | Kødbyens Fiskebar | Fisk og skaldyr | — |
| 13 | L’Education Nationale | Fransk køkken | — |
| 14 | La Vecchia Signora | Italiensk køkken | Vegetarisk eller vegansk måltid |
| 15 | Les Trois Cochons | Fransk køkken | — |
| 16 | Levantin | Levantinsk eller tyrkisk køkken | — |
| 17 | Mahalle, Nørrebrogade | Levantinsk eller tyrkisk køkken | Vegetarisk eller vegansk måltid |
| 18 | Restaurant 1733 | Dansk eller nordisk køkken | — |
| 19 | Restaurant Ark | Vegetarisk eller vegansk måltid | — |
| 20 | Rimini | Italiensk køkken | — |
| 21 | Schønnemann | Dansk eller nordisk køkken | Fisk og skaldyr |
| 22 | Shahi | Øst-, Sydøst- og Sydasiatisk køkken | Vegetarisk eller vegansk måltid |
| 23 | Sticks’n’Sushi, Istedgade | Øst-, Sydøst- og Sydasiatisk køkken | — |
| 24 | Wagamama, Tivoli | Øst-, Sydøst- og Sydasiatisk køkken | Vegetarisk eller vegansk måltid |
| 25 | Aamanns 1921 | Dansk eller nordisk køkken | — |

### 25 museer og udstillingssteder

| Nr. | Sted | Primære features | Supplerende features |
|---:|---|---|---|
| 1 | ARKEN Museum for Samtidskunst | Samtidskunst | Aktiv deltagelse |
| 2 | Børnemuseet | Aktiv deltagelse | — |
| 3 | Copenhagen Contemporary | Samtidskunst | Aktiv deltagelse |
| 4 | Dansk Jødisk Museum | Historie og arkæologi | — |
| 5 | Davids Samling | Europæisk maleri før 1900 | — |
| 6 | Den Hirschsprungske Samling | Europæisk maleri før 1900 | — |
| 7 | ENIGMA | Historie og arkæologi, Videnskab eller teknologi | Aktiv deltagelse |
| 8 | Experimentarium | Aktiv deltagelse, Videnskab eller teknologi | — |
| 9 | Frihedsmuseet | Historie og arkæologi | Aktiv deltagelse |
| 10 | Glyptoteket | Europæisk maleri før 1900, Historie og arkæologi | — |
| 11 | Kunsthal Charlottenborg | Samtidskunst | — |
| 12 | Københavns Museum | Historie og arkæologi | Videnskab eller teknologi |
| 13 | Medicinsk Museion | Videnskab eller teknologi | Historie og arkæologi |
| 14 | Museum of Illusions, København | Aktiv deltagelse | — |
| 15 | Nationalmuseet, Prinsens Palæ | Historie og arkæologi | Aktiv deltagelse |
| 16 | Nikolaj Kunsthal | Samtidskunst | Aktiv deltagelse |
| 17 | Nordatlantens Brygge | Samtidskunst | — |
| 18 | Nyboders Mindestuer | Historie og arkæologi | — |
| 19 | O–Overgaden | Samtidskunst | — |
| 20 | Ordrupgaard | Europæisk maleri før 1900 | — |
| 21 | Planetarium | Videnskab eller teknologi | — |
| 22 | Politimuseet | Historie og arkæologi | — |
| 23 | Rosenborg Slot | Historie og arkæologi | — |
| 24 | SMK, Statens Museum for Kunst | Europæisk maleri før 1900 | — |
| 25 | VILLUM Window Collection | Historie og arkæologi | Videnskab eller teknologi |

## 4. Dækning, kombinationer og identiske modelinput

| Feature | Kandidater med P/O | Primær i udvalget | Tilbudt i udvalget | Dækning i udvalget |
|---|---:|---:|---:|---:|
| `cuisine_asian` | 7 | 4 | 0 | 4 |
| `cuisine_italian` | 6 | 4 | 0 | 4 |
| `cuisine_danish_nordic` | 6 | 4 | 0 | 4 |
| `cuisine_french` | 5 | 4 | 0 | 4 |
| `cuisine_levantine_turkish` | 5 | 4 | 0 | 4 |
| `seafood_focus` | 5 | 3 | 1 | 4 |
| `plant_based` | 11 | 2 | 6 | 8 |
| `art_modern` | 8 | 6 | 0 | 6 |
| `art_classical` | 5 | 5 | 0 | 5 |
| `history` | 19 | 10 | 1 | 11 |
| `interactive` | 11 | 3 | 6 | 9 |
| `science` | 6 | 4 | 2 | 6 |

**Optagelse og dækning.** 25 af 25 restauranter og 25 af 25 museer har en primær feature. Alle 12 koder har mindst fire positive dokumentationer. Fisk og skaldyr når fire med tre primære steder og ét tilbud. Plantebaseret har to primære og seks tilbudte. Af 300 felter inden for stedets eget domæne er 231 (77 %) ukendte. Den mest udbredte primære feature er historie på 10 af 25 museer. De syv restaurantkoder og de fem museumskoder forekommer hver især primært på flere steder.

**Kombinationer og kollisioner.** Sammenlign modelinput for samme bruger og stedtype, med samme orden og masker som i den foreslåede encoder. Andelen med delt vektor tæller alle steder i grupper på mindst to. Beregningen er kontrolleret for en tom profil, en profil med interesse for alle features og en profil med blandede til- og fravalg. Samme grupper opstår i disse eksempler, fordi P/O kan skelnes via primær- og kendt-masken, og matricen mangler dokumenterede fravær. Positive kombinationer ser bort fra ukendte tilstande som selvstændig variationskilde.

| Stedtype og featuregrundlag | Forskellige primærkombinationer | Forskellige P/O-kombinationer og vektorer | Steder med delt vektor | Største gruppe |
|---|---:|---:|---:|---:|
| Restauranter, fase A’s tre koder på samme 25 | 4 inkl. tom | 7 | 23/25 (92 %) | 14 |
| Restauranter, syv foreslåede koder | 7 | 11 | 22/25 (88 %) | 4 |
| Museer, fem koder | 8 | 12 | 20/25 (80 %) | 4 |
| Samlet med stedtype | 15 | 23 | 42/50 (84 %) | 4 |

Udvidelsen fjerner den store gruppe på 14 restauranter uden et genkendeligt hovedfokus. Den efterlader samtidig betydelig overlap inden for bl.a. franske bistroer, rene historiemuseer og museer med ældre maleri. Gentagne vektorer kan give flere uafhængige observationer af samme præference. En model med kontrakten alene rangerer steder med identiske input lige for samme bruger. Visningen kan håndtere lighed deterministisk med en dokumenteret tie-break uden at sende sted-ID til modellen. Mål, hvor ofte brugerreaktioner varierer inden for samme vektor, før flere egenskaber tilføjes.

### 15 steder pr. deltager

Screeningen afprøvede udvælgelse uden labels, score eller deltagerdata i **100 batches af 10 simulerede sessioner**. Hver session havde otte restauranter, syv museer og seks fælles referencer. Referencerne var Shahi, Il Ponte, Kadeau København, Davids Samling, Copenhagen Contemporary og ENIGMA. Tilfældig restudvælgelse blev sammenlignet med en variant, som prioriterer nye primære dimensioner, derefter de mindst viste steder i samme batch og dernæst nye vektorer. Når det er nødvendigt for at nå mindst syv forskellige restaurantvektorer og fem museumsvektorer, vælges en ny vektor først. Den endelige visningsrækkefølge kan randomiseres separat og gemmes i fase D.

| Stedtype | Udvælgelse | Primære koder pr. session, min/median/maks | Unikke vektorer pr. session, min/median/maks | Batches hvor alle 25 blev vist |
|---|---|---|---|---:|
| Restaurant | Tilfældig rest | 3 / 5 / 7 | 3 / 6 / 8 | 13/100 |
| Restaurant | Dæknings- og eksponeringsstyret | 7 / 7 / 7 | 7 / 7,5 / 8 | 100/100 |
| Museum | Tilfældig rest | 4 / 4 / 5 | 4 / 6 / 7 | 2/100 |
| Museum | Dæknings- og eksponeringsstyret | 5 / 5 / 5 | 5 / 7 / 7 | 100/100 |

Metoden gav alle syv primære restaurantdimensioner og alle fem primære museumsdimensioner i alle 1.000 simulerede sessioner. Resultatet gælder tildelte steder. Deltagere kan springe over, så den faktiske labeldækning skal måles separat. Valg udelukkende efter flest unikke vektorer gav i et forforsøg nul visninger for enkelte steder. Prioritér derfor eksponering på tværs inden for grupper med fælles vektor.

**Reproduktion af simuleringen.** Sortér de anbefalede rækker efter navn med dansk locale for hver stedtype. Start en 32-bit xorshift med seed `0x5e2026` for hver kombination af metode og stedtype. Brug Fisher–Yates med xorshift-skiftene 13, 17, 5 og værdierne `(state >>> 0) / 2^32` til at blande resten én gang pr. session. Nulstil stedernes eksponeringsantal ved starten af hver batch og opdatér efter hver session. Ved lighed i den styrede prioritering bruges den blandede rækkefølge. En vektors signatur er de ordnede domænetilstande og stedtypen.

## 5. Nye steder og resterende mangler

**Prøv kontrakten uden for de 50.** Elippa dokumenterer libanesisk køkken og passer som primær `cuisine_levantine_turkish`. Bistro Verde dokumenterer et plantebaseret hovedfokus, og Gl. Holtegaard dokumenterer samtidskunst. Alle tre ligger uden for den anbefalede liste. De kan repræsenteres med den samme encoder og have ukendte værdier for øvrige egenskaber. En separat modelafprøvning på hidtil usete steder er stadig nødvendig. En korrekt vektor viser, at stedet kan scores. Den viser endnu ikke, hvor præcist en trænet model vil rangere det. [Elippa](https://elidebrands.dk/restaurant/elippa/) · [Bistro Verde](https://www.bistroverdecph.com/about) · [Gl. Holtegaard](https://www.glholtegaard.dk/udstillinger)

**Afklar før kataloget låses.**

- **Lokation og adgang.** For de 28 anbefalede steder uden for den nuværende ExploreXP-database skal et stabilt eksternt ID og præcise koordinater kontrolleres. Bekræft filial, adgang og sæsonprogram for de udvalgte steder. Nyboders Mindestuer har begrænset adgang. Cisternerne er placeret i reserve, fordi operatøren angiver 30. november som sidste åbningsdag i 2026. Nordatlantens Brygge har samme primære feature og indgår i stedet. Ved udskiftning bruges en dokumenteret reserve, og hele dæknings- og eksponeringskontrollen gentages. [Nyboders Mindestuer](https://nybodersmindestuer.dk/mindestuerne/) · [Cisternerne](https://frederiksbergmuseerne.dk/en/cisternerne/)
- **To smalle dækninger.** Fisk og skaldyr afhænger af ét dokumenteret supplerende tilbud for at nå fire. Levantinsk/tyrkisk er lige på minimum i udvalget. Kontrollér menukilder ved publicering, og behold dokumenterede erstatningskandidater. Registrér eventuelle tab af evidens som afvigelser, og beregn dækningen igen ved enhver udskiftning.
- **Omfang og evidens.** Det foreløbige udvalg dækker relevante mønstre, men afbilder fx steak, balkanmad og arkitekturmuseer utilstrækkeligt. Disse steder kan forblive kandidater til en senere kontrakt. De manglende eksplicitte fravær gør det desuden umuligt at vurdere modellens reaktion på reelle forskelle mellem fravær og ukendt med denne matrix alene. Brug den første kontrollerede samling til at måle dette, før klassificeringens omfang udvides.
- **Primær effekt og generalisering.** Der er endnu ingen supervision efter denne kontrakt. Mål særskilt forskellen mellem en transparent matchregel og en trænet model på holdt-ude brugere og steder. Gruppér dubletter og tæt beslægtede filialer. Rapportér kilder, masker og resultater pr. stedtype, så dokumentationsgrad ikke forveksles med brugerpræference.

**Godkendelsespunkt.** Fase B foreslår de 12 koder og de 50 navngivne steder. En godkendelse kan frigive fase C-arbejdet med identitetstjek, migrationsprøve, audit og et låst udkast. Den nuværende leverance er kandidatmatrix og designbeslutning. Database, quizzer, pilotversioner og Baseline v1 er bevaret.

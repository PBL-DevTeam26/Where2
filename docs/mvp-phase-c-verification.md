# ExploreXP · Fase C · verifikation af mvp-catalog-v1

Denne rapport dokumenterer verifikationen før release-forberedelsen. Se den opdaterede katalogfil og [releaseprotokollen](mvp-phase-c-release.md) for de publicerede beskrivelser, adresser og kontrolsummer.

**Til godkendelse · 26. november 2026**

Kataloget omfatter 25 restauranter og 25 museer. Alle 28 nye steder har en verificeret besøgsadresse, et tilhørende kortpunkt og en kilde til filial og aktuel offentlig adgang eller reservation. De øvrige 22 genbruger deres eksisterende OSM-identitet og koordinater. Alle 50 har mindst ét dokumenteret hovedfokus. Det godkendte udvalg kunne bevares uden udskiftninger. [Katalogmanifest med evidens pr. feature](../database/seeds/mvp-catalog-v1.json)

## Identiteter og adgang

- Adressen, den relevante filial og adgangen er kontrolleret via stedets egen besøgs-, kontakt- eller bookingside. For Baka d’ Busk bekræfter VisitCopenhagen Rantzausgade 44, mens bistroens egen side har bordbooking. [Besøgsadresse](https://www.visitcopenhagen.com/copenhagen/planning/baka-d-busk-gdk1134285) · [Bistroens booking](https://bakabistro.dk/)
- Beytis egen side angiver Blågårdsgade 1. Nogle stedlister bruger Nørrebrogade 13, som også optræder som en indgangsadresse i ejendommens BBR-meddelelse. Katalogpunktet bruger operatørens angivne adresse. ENIGMA bruger Øster Allé 3 fra museets egen besøgsvejledning. [Beytis menu og adresse](https://www.beyti.dk/menu) · [Beytis bordreservation](https://www.beyti.dk/menu.php) · [BBR](https://bbr.dk/pls/wwwdata/get_newois_pck.show_bbr_meddelelse_pdf?i_bfe=6022380) · [ENIGMA](https://enigma.dk/en/visit-enigma)
- SMK er hovedmuseet i København. Dets adresse er Sølvgade 48–50, og punktet svarer til nr. 48. Mahalle er Nørrebrogade 51, Hooked er Torvegade 22, og Museum of Illusions er Frederiksberggade 24. [SMK](https://www.smk.dk/en/) · [Mahalle](https://www.mahallecph.dk/) · [Hooked](https://gethooked.dk/en/restaurant/christianshavn/) · [Museum of Illusions](https://moicopenhagen.com/en/contact-us)
- Nationalmuseets Børnenes Museum er under renovering. `interactive=offered` er underbygget af den dokumenterede mulighed for at prøve historiske dragter i Danmarkshistorier 1660–2000. [Nationalmuseets familieguide](https://nationalmuseet.dk/en/page/for-kids)

Koordinaterne er adressepunkter eller eksisterende stedpunkter. Et adressepunkt kan ligge ved en anden indgang til samme bygning. Adgangskontrollen vedrører almindelige besøgende og kan omfatte entré, forudgående reservation eller begrænsede åbningstider. Åbningstider, billetvilkår og særudstillinger kan ændre sig. Kortdata © OpenStreetMap-bidragsydere. [OpenStreetMap-kreditering og licens](https://www.openstreetmap.org/copyright)

## Kontrakt og dækning

De 12 godkendte features og rækkefølgen er fastholdt i `mvp-features-v1`. Tabellen tæller kun de 25 steder i den relevante stedtype pr. kode. `absent` kræver særskilt evidens. Alle 231 udokumenterede kombinationer er `unknown`. [Maskinlæsbar featurekontrakt](../database/seeds/mvp-feature-contract-v1.json)

| Feature | Primary | Offered | Absent | Unknown |
| --- | ---: | ---: | ---: | ---: | ---: |
| `cuisine_asian` | 4 | 0 | 0 | 21 |
| `cuisine_italian` | 4 | 0 | 0 | 21 |
| `cuisine_danish_nordic` | 4 | 0 | 0 | 21 |
| `cuisine_french` | 4 | 0 | 0 | 21 |
| `cuisine_levantine_turkish` | 4 | 0 | 0 | 21 |
| `seafood_focus` | 3 | 1 | 0 | 21 |
| `plant_based` | 2 | 6 | 0 | 17 |
| `art_modern` | 6 | 0 | 0 | 19 |
| `art_classical` | 5 | 0 | 0 | 20 |
| `history` | 10 | 1 | 0 | 14 |
| `interactive` | 3 | 6 | 0 | 16 |
| `science` | 4 | 2 | 0 | 19 |

### Variation og kendte begrænsninger

Kataloget har 11 forskellige restaurantvektorer og 12 museumsvektorer. 42 af 50 steder (84 %) deler en vektor med mindst ét andet sted, og største gruppe har fire steder. For en fast brugerprofil kan en model, der kun ser MVP-input, give samme score til alle steder i en gruppe. Eksempelvis deler tre indiske eller japansk-inspirerede restauranter samme asiatiske og plantebaserede kombination. De franske bistroer deler vektor med Kong Hans Kælders faste menuforløb. Dansk Jødisk Museum og Rosenborg Slot deler historievektor, selv om det ene fortæller om dansk-jødisk kulturhistorie og det andet viser kongehusets genstande. Stedbeskrivelserne i matrixen bevarer de konkrete forskelle.

Et muligt sæt med 15 forskellige vektorer består af 8 restauranter (Aamanns 1921, Schønnemann, La Vecchia Signora, Wagamama, Bistro Boheme, Mahalle, Hooked og Baka d’ Busk) og 7 museer (Experimentarium, SMK, ENIGMA, Dansk Jødisk Museum, Copenhagen Contemporary, Planetarium og Museum of Illusions). Sættet dækker alle 12 features mindst én gang som hovedfokus eller tilbud. Det viser, at en varieret runde er mulig. Tildeling og deltagernes oplevelse af variation skal undersøges, når en ny pilot godkendes.

**Grupper med identiske vektorer**

- Ankara City · Levantin · Beyti, Nørrebro
- Deep, Amagerbrogade · Shahi · Wagamama, Tivoli
- Il Ponte · Rimini
- Krogs Fiskerestaurant · Kødbyens Fiskebar · Hooked, Christianshavn
- La Vecchia Signora · Amalfi
- L’Education Nationale · Les Trois Cochons · Bistro Boheme · Kong Hans Kælder
- Aamanns 1921 · Restaurant 1733 · Kadeau København
- Restaurant Ark · Baka d’ Busk
- Børnemuseet · Museum of Illusions, København
- Dansk Jødisk Museum · Rosenborg Slot · Nyboders Mindestuer · Politimuseet
- Davids Samling · SMK, Statens Museum for Kunst · Den Hirschsprungske Samling · Ordrupgaard
- Nordatlantens Brygge · O–Overgaden · Kunsthal Charlottenborg
- VILLUM Window Collection · Københavns Museum
- Nationalmuseet, Prinsens Palæ · Frihedsmuseet
- Copenhagen Contemporary · Nikolaj Kunsthal · ARKEN Museum for Samtidskunst

## Featurematrix og besøgssteder

P = `primary`, O = `offered`, A = `absent`, ? = `unknown`. † markerer de 28 nye identiteter. Forkortelserne følger kontraktrækkefølgen i dækningstabellen. De 22 genbrugte stedpunkter har besøgsadresse via kildelinket, hvor det gamle stedkort manglede adressefelter. Kildestien for hver P, O eller A ligger under `evidence` på stedet i manifestet.

### Restauranter

| Sted | AS | IT | NO | FR | LT | SF | PB | Besøgssted og konkret oplevelse | Koordinater og kilder |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Amalfi | ? | P | ? | ? | ? | ? | O | Italiensk køkken på Gråbrødretorv. | [55.679433, 12.575349](https://www.openstreetmap.org/node/279472775) · [Besøg](https://restaurant-amalfi.dk/bestil-bord-restaurant-kobenhavn/) |
| Ankara City | ? | ? | ? | ? | P | ? | ? | Tyrkisk køkken ved Krystalgade. | [55.681127, 12.574110](https://www.openstreetmap.org/node/280790034) · [Besøg](https://ankaracity.dk/) |
| Baka d’ Busk † | ? | ? | ? | ? | ? | ? | P | Rantzausgade 44, 2200 København. Plantebaseret bistro med skiftende sæsonretter. | [55.687291, 12.547807](https://www.openstreetmap.org/node/340540330) · [Besøg](https://www.visitcopenhagen.com/copenhagen/planning/baka-d-busk-gdk1134285) |
| Beyti, Nørrebro † | ? | ? | ? | ? | P | ? | ? | Blågårdsgade 1, 2200 København. Tyrkiske kulgrillretter som Adana og shish samt hjemmebagt pitabrød. | [55.687877, 12.560097](https://www.openstreetmap.org/node/340492165) · [Besøg](https://www.beyti.dk/menu) |
| Bistro Boheme † | ? | ? | ? | P | ? | ? | ? | Esplanaden 8, 1263 København. Fransk bistro på Esplanaden. | [55.687338, 12.591448](https://www.openstreetmap.org/node/340503938) · [Besøg](https://bistroboheme.dk/en/contact/) |
| Deep, Amagerbrogade | P | ? | ? | ? | ? | ? | O | Indisk køkken på Amagerbrogade. | [55.666871, 12.597726](https://www.openstreetmap.org/node/280679726) · [Besøg](https://deepamager.kongkok.dk/kontakt) |
| Hooked, Christianshavn † | ? | ? | ? | ? | ? | P | ? | Torvegade 22, 1400 København. Uformelt fiskekøkken med fisk og skaldyr på Christianshavn. | [55.673267, 12.589392](https://www.openstreetmap.org/node/340556303) · [Besøg](https://gethooked.dk/en/restaurant/christianshavn/) |
| Il Ponte | ? | P | ? | ? | ? | ? | ? | Italiensk restaurant i Lavendelstræde. | [55.676581, 12.571889](https://www.openstreetmap.org/node/279472282) · [Besøg](https://www.ilponteitaliano.dk/) |
| Kadeau København † | ? | ? | P | ? | ? | ? | ? | Wildersgade 10B, 1408 København. Bornholmsk forankret sæsonkøkken. | [55.672326, 12.588910](https://www.openstreetmap.org/node/340567177) · [Besøg](https://www.kadeau.dk/copenhagen) |
| Kong Hans Kælder † | ? | ? | ? | P | ? | ? | ? | Vingårdstræde 6, 1070 København. Fransk køkken med serveringer i et fast forløb. | [55.678774, 12.583996](https://www.openstreetmap.org/node/340567729) · [Besøg](https://konghans.dk/contact/) |
| Krogs Fiskerestaurant | ? | ? | ? | ? | ? | P | ? | Fisk og skaldyr ved Gammel Strand. | [55.677741, 12.578554](https://www.openstreetmap.org/node/280679974) · [Besøg](https://krogs.dk/da/kontakt) |
| Kødbyens Fiskebar † | ? | ? | ? | ? | ? | P | ? | Flæsketorvet 100, 1711 København. Sæsonprægede fisk og skaldyr i Kødbyen. | [55.667878, 12.559262](https://www.openstreetmap.org/node/340504998) · [Besøg](https://fiskebaren.dk/en/contact/) |
| L’Education Nationale | ? | ? | ? | P | ? | ? | ? | Fransk bistro i Larsbjørnsstræde. | [55.678228, 12.569743](https://www.openstreetmap.org/node/280466425) · [Besøg](https://www.leducation.dk/) |
| La Vecchia Signora | ? | P | ? | ? | ? | ? | O | Italiensk pizzeria i Grønnegade. | [55.680911, 12.582497](https://www.openstreetmap.org/node/279474458) · [Besøg](https://www.lavecchiasignora.dk/kontakt) |
| Les Trois Cochons † | ? | ? | ? | P | ? | ? | ? | Værnedamsvej 10, 1619 København. Fransk bistro på Værnedamsvej. | [55.673686, 12.550067](https://www.openstreetmap.org/node/340568328) · [Besøg](https://cofoco.dk/en/restaurant/les-trois-cochons) |
| Levantin † | ? | ? | ? | ? | P | ? | ? | Værnedamsvej 2, 1619 København. Levantinsk bistro med delevenlig servering. | [55.672901, 12.550179](https://www.openstreetmap.org/node/340568323) · [Besøg](https://levantin.dk/reservations/) |
| Mahalle, Nørrebrogade † | ? | ? | ? | ? | P | ? | O | Nørrebrogade 51, 2200 København. Libanesisk køkken med mezze og vegetariske valgmuligheder. | [55.689385, 12.556320](https://www.openstreetmap.org/node/340535878) · [Besøg](https://www.mahallecph.dk/) |
| Restaurant 1733 † | ? | ? | P | ? | ? | ? | ? | Nybrogade 14, 1203 København. Dansk frokostrestaurant. | [55.676498, 12.576302](https://www.openstreetmap.org/node/340534835) · [Besøg](https://1733.dk/en/resturant-1733-uk/) |
| Restaurant Ark † | ? | ? | ? | ? | ? | ? | P | Nørre Farimagsgade 63, 1364 København. Plantebaseret restaurant med et fast menuforløb. | [55.685244, 12.568321](https://www.openstreetmap.org/node/340536149) · [Besøg](https://www.restaurantark.dk/) |
| Rimini | ? | P | ? | ? | ? | ? | ? | Italiensk restaurant på Amagerbrogade. | [55.668193, 12.597092](https://www.openstreetmap.org/node/280679787) · [Besøg](https://rimini.dk/) |
| Schønnemann † | ? | ? | P | ? | ? | O | ? | Hauser Plads 16, 1127 København. Dansk smørrebrød med et særskilt udvalg af fisk. | [55.682766, 12.576084](https://www.openstreetmap.org/node/4144449117) · [Besøg](https://www.restaurantschonnemann.dk/en/) |
| Shahi | P | ? | ? | ? | ? | ? | O | Indisk restaurant med vegetariske hovedretter. | [55.678707, 12.572736](https://www.openstreetmap.org/node/280790408) · [Besøg](https://shahirestaurant.dk/) |
| Sticks’n’Sushi, Istedgade | P | ? | ? | ? | ? | ? | ? | Sushi og grillede spyd på Vesterbro. | [55.669711, 12.554713](https://www.openstreetmap.org/node/269264421) · [Besøg](https://www.sticksnsushi.com/dk/da/restaurants/istedgade/) |
| Wagamama, Tivoli | P | ? | ? | ? | ? | ? | O | Japansk-inspireret køkken i Tivoli med veganske valgmuligheder. | [55.672276, 12.569076](https://www.openstreetmap.org/node/279199290) · [Besøg](https://www.wagamama.dk/restauranter/kobenhavn/tivoli) |
| Aamanns 1921 † | ? | ? | P | ? | ? | ? | ? | Niels Hemmingsens Gade 19–21, 1153 København. Dansk smørrebrød og sæsonretter. | [55.680210, 12.575910](https://www.openstreetmap.org/node/340533628) · [Besøg](https://aamanns.dk/en/restaurant/aamanns-1921/) |

### Museer

| Sted | MO | CL | HI | IN | SC | Besøgssted og konkret oplevelse | Koordinater og kilder |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ARKEN Museum for Samtidskunst † | P | ? | ? | O | ? | Skovvej 100, 2635 Ishøj. Samtidskunst i Ishøj med mulighed for selv at arbejde kreativt. | [55.606148, 12.386328](https://www.openstreetmap.org/node/340752347) · [Besøg](https://www.arken.dk/en/information) |
| Børnemuseet | ? | ? | ? | P | ? | Kreative værksteder for børn og familier. | [55.675401, 12.550472](https://www.openstreetmap.org/node/4010329494) · [Besøg](https://boernemuseet.dk/besoeg-os/) |
| Copenhagen Contemporary † | P | ? | ? | O | ? | Refshalevej 173A, 1432 København. Samtidskunst ved Refshaleøen med kreative workshops. | [55.693492, 12.613680](https://www.openstreetmap.org/node/340540662) · [Besøg](https://copenhagencontemporary.org/en/visit) |
| Dansk Jødisk Museum | ? | ? | P | ? | ? | Dansk-jødisk kulturhistorie, herunder flugten i 1943. | [55.674365, 12.582303](https://www.openstreetmap.org/node/738986844) · [Besøg](https://jewmus.dk/) |
| Davids Samling | ? | P | ? | ? | ? | Kunstsamlinger med blandt andet ældre europæiske malerier. | [55.684280, 12.582385](https://www.openstreetmap.org/node/1291394245) · [Besøg](https://www.davidmus.dk/) |
| Den Hirschsprungske Samling † | ? | P | ? | ? | ? | Stockholmsgade 20, 2100 København. Danske malerier fra Guldalderen og andre dele af 1800-tallet. | [55.689956, 12.577423](https://www.openstreetmap.org/node/7188607485) · [Besøg](https://www.hirschsprung.dk/en/plan-your-visit/visitor-information) |
| ENIGMA † | ? | ? | P | O | P | Øster Allé 3, 2100 København. Kommunikationens historie og teknologi med egne aktivitetsområder. | [55.699793, 12.574890](https://www.openstreetmap.org/node/340569126) · [Besøg](https://enigma.dk/en/visit-enigma) |
| Experimentarium | ? | ? | ? | P | P | Naturvidenskabeligt center med forsøg, besøgende selv kan prøve. | [55.726701, 12.580062](https://www.openstreetmap.org/node/4809605098) · [Besøg](https://www.experimentarium.dk/aabningstider-og-priser/) |
| Frihedsmuseet † | ? | ? | P | O | ? | Esplanaden 13, 1263 København. Modstandskamp under besættelsen med deltagelsesaktiviteter. | [55.688193, 12.595873](https://www.openstreetmap.org/node/4327808402) · [Besøg](https://frihedsmuseet.dk/en/practical-information) |
| Glyptoteket † | ? | P | P | ? | ? | Dantes Plads 7, 1556 København. Ældre malerier og arkæologiske antiksamlinger. | [55.672939, 12.572580](https://www.openstreetmap.org/node/340499297) · [Besøg](https://glyptoteket.com/visit/opening-hours) |
| Kunsthal Charlottenborg † | P | ? | ? | ? | ? | Nyhavn 2, 1051 København. Skiftende udstillinger med samtidskunst ved Kongens Nytorv. | [55.680077, 12.588407](https://www.openstreetmap.org/node/340535042) · [Besøg](https://kunsthalcharlottenborg.dk/en/visit/) |
| Københavns Museum † | ? | ? | P | ? | O | Stormgade 18, 1555 København. Byhistorie, arkæologi og Verdensuret. | [55.674265, 12.572614](https://www.openstreetmap.org/node/340550771) · [Besøg](https://cphmuseum.kk.dk/en/visit-us/practical-info) |
| Medicinsk Museion | ? | ? | O | ? | P | Museumsbesøg om kroppen og udviklingen i lægevidenskab. | [55.685958, 12.591896](https://www.openstreetmap.org/node/894315602) · [Besøg](https://www.museion.ku.dk/besoeg/) |
| Museum of Illusions, København † | ? | ? | ? | P | ? | Frederiksberggade 24, 1459 København. Optiske illusioner oplevet gennem aktiv deltagelse. | [55.677159, 12.570636](https://www.openstreetmap.org/node/340505762) · [Besøg](https://moicopenhagen.com/en/contact-us) |
| Nationalmuseet, Prinsens Palæ † | ? | ? | P | O | ? | Ny Vestergade 10, 1471 København. Danmarkshistorie i Prinsens Palæ, hvor besøgende blandt andet kan prøve historiske dragter. | [55.674495, 12.574687](https://www.openstreetmap.org/node/340535427) · [Besøg](https://nationalmuseet.dk/en/page/for-kids) |
| Nikolaj Kunsthal † | P | ? | ? | O | ? | Nikolaj Plads 10, 1067 København. Samtidskunst og et kreativt værksted. | [55.678791, 12.581474](https://www.openstreetmap.org/node/736978110) · [Besøg](https://nikolajkunsthal.kk.dk/en/visit/plan-your-visit?language=en) |
| Nordatlantens Brygge | P | ? | ? | ? | ? | Samtidskunst fra Færøerne, Grønland og Island. | [55.677599, 12.596675](https://www.openstreetmap.org/node/4331285861) · [Besøg](https://www.nordatlantens.dk/da/om-os/kontakt/) |
| Nyboders Mindestuer | ? | ? | P | ? | ? | Lokalhistorisk museumsstue med begrænsede besøgstider. | [55.687371, 12.588053](https://www.openstreetmap.org/node/496564342) · [Besøg](https://nybodersmindestuer.dk/kontakt/) |
| O–Overgaden | P | ? | ? | ? | ? | Samtidskunstudstillinger på Christianshavn. | [55.672468, 12.590195](https://www.openstreetmap.org/node/2473702013) · [Besøg](https://overgaden.org/en/visit-contact) |
| Ordrupgaard † | ? | P | ? | ? | ? | Vilvordevej 110, 2920 Charlottenlund. Franske og danske malerisamlinger fra blandt andet 1800-tallet. | [55.766836, 12.562500](https://www.openstreetmap.org/node/340632398) · [Besøg](https://museumordrupgaard.dk/praktisk-information) |
| Planetarium † | ? | ? | ? | ? | P | Gammel Kongevej 10, 1610 København. Astronomiudstillinger og kuppelfilm. | [55.674495, 12.558358](https://www.openstreetmap.org/node/340507860) · [Besøg](https://www.planetarium.dk/en/information-and-pricing) |
| Politimuseet | ? | ? | P | ? | ? | Politiets historie på Nørrebro. | [55.690031, 12.560847](https://www.openstreetmap.org/node/1517820296) · [Besøg](https://politi.dk/politimuseet/besoeg/praktisk-information) |
| Rosenborg Slot | ? | ? | P | ? | ? | Slot med kongehusets historiske genstande og kronjuveler. | [55.685756, 12.577322](https://www.openstreetmap.org/node/3867388207) · [Besøg](https://denkongeligesamling.dk/rosenborg-slot/planlaeg-dit-besoeg/aabningstider-og-billetpriser/) |
| SMK, Statens Museum for Kunst † | ? | P | ? | ? | ? | Sølvgade 48–50, 1307 København. Nationalgalleri med en betydelig ældre europæisk malerisamling. | [55.688522, 12.578394](https://www.openstreetmap.org/node/7263191896) · [Besøg](https://www.smk.dk/en/) |
| VILLUM Window Collection | ? | ? | P | ? | O | Vinduer og glas set gennem håndværkets og teknologiens udvikling. | [55.741063, 12.480218](https://www.openstreetmap.org/node/4489564921) · [Besøg](https://villumwindowcollection.com/kontakt/) |

## Migration, rollback og historik

1. `004_mvp_catalog.sql` genbruger `pilot_versions` og `pilot_places` og tilføjer en låst stedprojektion samt en separat, tom aktiveringsreference. Forberedelse skriver 50 snapshots i én transaktion. De 28 nye identiteter får egne stedrækker og vises først, når MVP-kataloget er aktivt. En gentagelse af forberedelsen kræver identisk kontrolsum. [Migration](../database/migrations/004_mvp_catalog.sql) · [Katalogkode](../services/api/src/mvp-catalog.js)
2. Klargøringen og auditen køres fra `services/api` med `npm run catalog:validate`, `npm run catalog:prepare` og `npm run catalog:audit`. Databasekommandoerne er afprøvet på en separat kopi. Auditen kontrollerer entydige identiteter, koordinater, 25/25, hovedfokus, dækning, variation, evidens, kontrakt- og katalogkontrolsum samt de aktive PostgreSQL-triggere. URL’er og vurderingsgrundlag fremgår af kilderne ovenfor. Audit foretager ingen online tilgængelighedsmåling.
3. Før commit fjernes en afbrudt klargøring med transaktionsrollback. Efter en aktivering kan den tidligere katalogreference gendannes. I denne øvelse var den tidligere reference `NULL`. Det gendannede det tidligere API-udvalg på kopien og bevarede de låste snapshots. Express kræver desuden `MVP_CATALOG_ENABLED=1` for at læse den nye reference.
4. Pilot 1’s 75 historiske vurderinger og de eksisterende quiz-, præference-, feedback- og katalogsnapshots havde identiske optællinger og kontrolsummer før og efter. Der blev overført 0 historiske eksempler til MVP. Arkivet dokumenterer de daværende inputs, og materialet indeholder ikke de 12 MVP-tilstande og deres evidens på vurderingstidspunktet. Pilot 2’s klargøring blev gentaget med samme 24 steder. [Integrationstest](../services/api/test/mvp-copy.integration.js)

### Encoder og fremtidige steder

Et fremtidigt sted kan kontrolleres med `npm run catalog:validate-place -- <stedfil.json>`. Den fælles Python-encoder bruger 7 felter pr. feature og 2 stedtypefelter, i alt **86 inputkolonner**. Feltet `offered` gør dokumenterede tilbud og dokumenteret fravær forskellige også ved neutral eller ukendt brugerpræference. Denne kolonne er en præcisering af fase A’s encoder og bruger de samme 12 features. Brugerens neutralitet og manglende svar er adskilt via `user_known`. Feltet `optional_match` er fortsat kun positivt, når en positiv præference matcher et tilbud. Navn, sted-ID, adresse og kilder holdes uden for modellen. Alle 50 steder og en ny stedidentitet kunne repræsenteres med samme inputstruktur. [Fælles encoder](../services/ml/mvp_features.py)

## Verifikation før godkendelse

- 21/21 API-tests og 10/10 mobiltests bestod. Android Expo-bundling lykkedes.
- 9/9 Python-tests uden modeltræning bestod. Den eksisterende test, der træner tre modeller på testdata, indgik ikke i kørslen.
- PostgreSQL-kopien bestod gentaget migration, transaktionsrollback, klargøring og replay, checksum-audit, forsøg på at ændre låste snapshots samt API-aktivering og tilbageførsel. En kontrolleret ændring af snapshotdata blev fundet af auditen.
- Katalogets SHA-256 er `b9ab64abf44489f86a82607098e07e7a8f856de4d1d3ee20b190d65fadf8ba06`. Den sorterede Pilot 1-eksports SHA-256 er `21dcf96f9dc2ffd392d59351d381b4b59581b7d8a96504b4f85338ec22c7370d` før og efter.

Den faktiske database `explorexp` har fortsat 50 tidligere stedrækker, 75 arkiverede og 75 oprindelige vurderinger, og ingen række for `mvp-catalog-v1`. Fase C er stoppet til godkendelse før publicering. Datakataloget indeholder ingen deltagervurderinger, og ingen model er trænet.


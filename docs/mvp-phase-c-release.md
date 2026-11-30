# ExploreXP · Fase C-release

**Publiceret lokalt 28. november 2026. Aktiv reference i PostgreSQL er `mvp-catalog-v1`. Tidligere reference var `NULL`.**

## Stedbeskrivelser og adresser

Alle 50 steder har fået to korte, neutrale sætninger med konkrete menu-, samlings- eller aktivitetsoplysninger. Medianen steg fra 46,5 til 125,5 tegn, og de nye tekster er 94–175 tegn. Eksempelvis beskriver Schønnemanns tekst både smørrebrød og kortets udvalg af fisk, mens ENIGMAs tekst beskriver kommunikationshistorien og aktivitetsområderne. Manifestet gemmer kilde-URL og belæg for beskrivelser og adresser pr. sted. Alle 50 har gade, husnummer, postnummer og by i separate felter. Express sender dem i de eksisterende `addr:*`-felter, og kortet bruger katalogets verificerede koordinater. [Katalogmanifest](../database/seeds/mvp-catalog-v1.json)

De 50 identiteter, koordinaterne og alle featureværdier er bevaret. Kataloget har fortsat 25 restauranter, 25 museer, mindst fire dokumenterede dækninger pr. aktiv feature og 23 forskellige stedvektorer. De 12 features og Python-encoderen med 86 inputfelter havde hver især samme filkontrolsum før og efter release-forberedelsen. [Featurekontrakt](../database/seeds/mvp-feature-contract-v1.json) · [Encoder](../services/ml/mvp_features.py)

## OSM-identitet og dubletter

De 28 nye steder beholder deres katalogidentiteter. For 27 af dem er en navngiven OSM-stedidentitet koblet som alias. OSM-adressepunkter dokumenterer koordinaterne og bruges særskilt fra sted-ID’erne. Mahalles filial er verificeret på operatørens bookingside. OSM-søgningen gav intet sikkert Mahalle-stedobjekt for Nørrebrogade 51, hvor andre virksomheder også er registreret. Et senere OSM-objekt for Mahalle kan genkendes på stednavn og adresse eller nærhed. [Mahalle Nørrebro](https://bord2200.mahallecph.dk/) · [Pantellas kontaktoplysninger](https://pantella.dk/kontakt/) · [Kort ved adressen](https://www.openstreetmap.org/#map=19/55.689385/12.556320)

Importen slår først kendte OSM-sted-ID’er op. For nye ID’er bruger den normaliserede navne sammen med adresse eller en afstand på højst 100 meter. Forsøg med samme adresse og forskelligt virksomhedsnavn blev behandlet som forskellige steder. Integrationstesten afprøvede både et kendt ID med ændret navn og et nyt ID med genkendeligt navn. Begge blev sprunget over som aliaser. Auditen fandt ingen eksisterende dubletter i den faktiske database og afviste en dublet indsat i kopi-testen. Et nyt OSM-objekt med både nyt ID og et hidtil ukendt navn kræver et nyt verificeret alias. [Importbeskyttelse](../services/api/src/mvp-identity.js)

## Kontrolsummer

Begge SHA-256-værdier gemmes i den forseglede katalogdefinition. `fileSha256` hasher JSON-filens nøjagtige bytes, inklusive indrykning, linjeskift og afsluttende newline. Git fastholder LF for denne fil. `sha256` hasher den kanoniske UTF-8-serialisering. Steder sorteres efter `source:sourceId`, objektnøgler sorteres rekursivt, øvrige array-rækkefølger bevares, og JavaScripts `JSON.stringify` skriver kompakt JSON. Auditen rekonstruerer den kanoniske struktur fra de låste database-snapshots og sammenligner begge hashværdier med fil og katalogdefinition. Ændret filformatering kan derfor ændre filhashen alene. [Katalogkode](../services/api/src/mvp-catalog.js)

| Beregning | Ved første fase C-verifikation | Ved publicering |
| --- | --- | --- |
| JSON-filens bytes | `3b0cc22303e4c064797195410933189ceda95ff38128d3eeaa2d0341488cba54` | `207fe85a8af42207da17ab8ed4413a97ae3bd0f53e8dd63afa1be0b4bf535d88` |
| Kanonisk indhold og snapshots | `b9ab64abf44489f86a82607098e07e7a8f856de4d1d3ee20b190d65fadf8ba06` | `5f474ed28715318215eddcb091947ed0e1f55d27a670c11fd511e81989cccffe` |

Begge publiceringsværdier blev reproduceret ved validering, ved gentaget klargøring på den friske databasekopi og ved audit af den aktiverede database. En omformateret fil blev afvist på filhashen, og en transaktionel ændring af et snapshot blev fundet på den kanoniske hash.

## Backup, migration og aktivering

- Før migration tog jeg en PostgreSQL-backup i custom-format og gendannede den i en separat database. Kopi og original havde ens rækkeantal og kontrolsummer for de 11 historiske tabeller. Backupfilen er `services/ml/artifacts/explorexp-before-mvp-catalog-v1-20261127-49c64c1a.dump`, som er ignoreret af Git. SHA-256 er `f7c83e3ec91705085e172fb3c23c2d1c14dd07511df919ffb2ae36f4e903a30a`.
- Migration 001–004 bestod på kopien og i `explorexp`. Kataloget lagde 28 nye identiteter til de 50 tidligere stedrækker og forseglede 50 snapshots. De 75 arkiverede vurderinger, 75 oprindelige vurderinger, 24 låste Pilot 2-stedsnapshots og den eksisterende Pilot 2-version havde identiske kontrolsummer efter release. Pilot 1-eksportens SHA-256 var `21dcf96f9dc2ffd392d59351d381b4b59581b7d8a96504b4f85338ec22c7370d` før og efter kopi-testen.
- Efter `READY` i den faktiske database skiftede referencen fra `NULL` til `mvp-catalog-v1`. Express returnerede 50 unikke katalogsteder. Alle 50 matchede manifestets navn, type, koordinater, adresse, beskrivelse, website og features. `/recommendations` returnerede samme 50 med katalogversionen, og `/survey` returnerede en tom liste.
- På kopien blev rollback gennemført og bekræftet via HTTP. Efter live-aktiveringen blev den tidligere reference gendannet i en ucommittet transaktion. Kataloglæseren skiftede tilbage inden for transaktionen, og efter `ROLLBACK` viste Express fortsat `mvp-catalog-v1`. Ved en fremtidig egentlig tilbageførsel kan referencen sættes til den registrerede tidligere værdi `NULL` i en transaktion. De forseglede snapshots bevares.
- 22 API-tests, 10 mobiltests og 9 Python-tests bestod sammen med integrationstesten på databasekopien. Ingen ny modeltræning eller deltagerindsamling indgik.

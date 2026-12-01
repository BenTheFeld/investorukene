# Yrko

Yrko er en norskspråklig nettside for lærlinger og bedrifter. Her kan unge utforske lærebedrifter, filtrere på fylke og utdanningsprogram, lagre favoritter og ta kontakt med arbeidsplasser. Bedrifter kan opprette en profil og presentere arbeidsplassen sin.

## Slik åpner du nettsiden

Åpne `index.html` i en moderne nettleser. Nettsiden bruker HTML, CSS og JavaScript og trenger ingen byggesteg. Du må ha internettforbindelse for å hente offentlige bedriftsdata fra Utdanning.no og eventuelt laste inn Google Fonts. Hvis API-et ikke er tilgjengelig, viser nettsiden en feilmelding i stedet for å finne på bedriftsoppføringer.

## Bedriftsdata fra Utdanning.no

Nettsiden henter godkjente lærebedrifter fra Finn lærebedrift-endepunktet til Utdanning.no:

```text
GET https://api.utdanning.no/finnlarebedrift/bedrift?sporring_type=bedrifter_godkjente&page=1&itemsPerPage=500
```

Kategorien `bedrifter_godkjente` hadde 24 220 godkjente bedrifter 1. desember 2026. De er fordelt på 49 sider med opptil 500 oppføringer per side. Yrko henter én side om gangen og sender søk på bedrift, fylke og fagkoder til API-et.

Filteret **Har ledige læreplasser** legger til `ledig_stilling=true`. Et direkte API-kall ga 43 godkjente bedrifter som hadde meldt inn ledige plasser. Bedrifter med egen profil kan også krysse av for at de har ledige plasser. Godkjenning og ledig plass er to forskjellige ting: En godkjent lærebedrift har ikke nødvendigvis en ledig plass akkurat nå.

Oppføringer fra Utdanning.no merkes **Godkjent lærebedrift**. Bedrifter som lager en profil på Yrko, merkes **Egen profil**. Utlysninger kan utløpe eller endres, så sjekk søknadslenken og detaljene før du søker. API-et har ikke versjonerte utgaver og kan endres. Se [API-dokumentasjonen](https://api.utdanning.no/) og [Finn lærebedrift hos Utdanning.no](https://utdanning.no/finnlarebedrift).

Fylkesfilteret dekker Norges 15 fylker: Oslo, Rogaland, Møre og Romsdal, Nordland, Østfold, Akershus, Buskerud, Innlandet, Vestfold, Telemark, Agder, Vestland, Trøndelag, Troms og Finnmark. Fagfilteret inneholder de 15 utdanningsprogrammene fra prosjektbeskrivelsen. Når siden starter, henter den fagvelgeren fra Utdanning.no og kobler programmene til aktive lærefagkoder. Valgt program sammenlignes med oppføringens `programomradekode6`. Hvis en utlysning mangler fagkode, brukes fagets tittel i sammenligningen. I dagens fagvelger har 10 av de 15 programmene aktive lærefagkoder. For de øvrige vises en forklaring om at det ikke finnes noen koblede koder. Fag-, fylkes- og fritekstfiltrene virker samtidig.

## Begrensninger i prototypen

Yrko er en frontend-demo, ikke en ferdig rekrutteringstjeneste. Kontoer, aktiv økt, favoritter, bedriftsprofiler, samtaler, meldinger og søknadsdetaljer lagres i nettleserens `localStorage`. De deles ikke mellom enheter. Chatten kan prøves ved å opprette både en lærlingkonto og en bedriftskonto/profil i samme nettleser og bytte mellom kontoene. Meldinger sendes ikke til andre enheter, og det finnes ingen varslinger. E-postadresser bekreftes ikke.

Passord lagres ukryptert i nettleseren. Bruk derfor bare testpassord, ikke passord du bruker andre steder. CV-velgeren sjekker at filen er en PDF under 8 MB, men laster den ikke opp. Når søknaden sendes inn, lagres bare filnavn og metadata lokalt. Ikke bruk ekte personopplysninger, passord, CV-er eller kontaktinformasjon i demoen.

## Database og tjenester for en produksjonsløsning

For at kontoer, chat, søknader og bedriftsprofiler skal fungere for faktiske brukere, må Yrko få en sikker server og database. Nettleseren bør ikke kobles direkte til en database med privilegerte nøkler. En produksjonsløsning bør ha:

- E-postbekreftelse og sikker innlogging, for eksempel gjennom en innloggingstjeneste eller passordhashing og økter på serveren.
- En relasjonsdatabase som PostgreSQL med tabeller for `users`, `workplace_profiles`, `favorites`, `conversations`, `messages` og `applications`.
- Privat fillagring for CV-er, med sjekk av filtype og størrelse, virusskanning, tilgangskontroll og tidsbegrensede nedlastingslenker.
- Tilgangsregler slik at lærlinger bare kan endre egne profiler, favoritter og søknader, og bedrifter bare kan endre egne profiler og se søknader som er sendt til dem.
- En serverbasert proxy/cache for Utdanning.no, paginering, logging og en dokumentert kobling mellom programnavn og offisielle lærefagkoder.
- En rutine for å bekrefte at en bedrift eier profilen sin før den merkes som en aktiv bedriftsprofil.

Et mulig teknologioppsett er Supabase med PostgreSQL, Auth, privat Storage og Row Level Security. Et annet alternativ er en Node-server med PostgreSQL og privat fillagring. Den statiske nettsiden kan publiseres som en visuell demo, men funksjoner for flere brukere krever backend.

## Filer

- `index.html` — sidens innhold, filtre, bedriftskort og dialogvinduer.
- `style.css` — responsivt design og mørkt tema.
- `script.js` — API-kall til Utdanning.no, søk, filtrering, favoritter og prototypens lokale funksjoner.

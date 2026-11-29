# Scadenze (John)

Aggiornato 2026-11-02. Nessuna data certa e' ancora registrata: da compilare con l'utente.

- Apple Developer Program: rinnovo annuale, data da leggere in App Store Connect (verificare).
- Accordi e coordinate bancarie/fiscali in App Store Connect: verificare che siano "Attivi".
- Google Play: prova chiusa Android, servono 12 tester (9/12 al 2026-11-01): vincolo di Google per la produzione.
- Venditore/societa' (project_publisher_name): serve un professionista per societa', partita IVA e trasferimento app. Senza data.
- IVA/imposte sui ricavi app: serve un commercialista, nessuna data nota.

## Aggiunte 2026-11-02 (Play Console)
- Prima di caricare l'AAB in closed testing: pagina web /delete-account + Privacy aggiornata (G1, vedi play-console-dichiarazioni.md). Senza data certa: dipende da Claude/titolare.
- Closed test Google: 12 tester per 14 giorni consecutivi (inizio quando il 12o ha aderito). Verificare eta' dei tester: i 13-17 servono del consenso dei genitori.
- Play Console: dichiarazione "commerciante" (DSA) e dati pubblici dello sviluppatore: da decidere con professionista (D1).
- Quando arrivano Health Connect / posizione / dettatura / blocco app su Android: aggiornare Data safety e Privacy PRIMA del rilascio; il blocco app richiede dichiarazione Accessibility/Usage Access (rischio alto).

## Revisione 2026-11-09
- Nessuna scadenza con data certa entro 30 giorni (le date di rinnovo Apple Developer e accordi App Store Connect non sono ancora registrate: leggerle in App Store Connect e scriverle qui).
- G1 (cancellazione account) risolto in codice (70f20d1): la condizione per il caricamento su Play resta la Sicurezza dei dati coerente e la Privacy con dati di salute/Focusy.
- Nuovo, prima del caricamento della 1.4 su Google Play: togliere la domanda "Ti sta piacendo Focused?" prima della valutazione (registro 2026-11-09).
- Prima del rilascio della 1.4 (banner Aurum): paragrafo "Pubblicita' e promozioni" nella Privacy di Focused e segnaposto compilati nella privacy di Aurum.
- Ricevute di spesa (es. Meshy 2026-11-03): conservarle per il commercialista.

## Revisione 2026-11-16
- Nessuna scadenza con data certa entro 30 giorni (rinnovo Apple Developer e stato accordi App Store Connect ancora da leggere e scrivere qui).
- Prima di caricare la 1.4/1.5 su Google Play: committare e includere nella build il nuovo RatePrompt (senza domanda): sblocca il BLOCCATO del 2026-11-09.
- Prima del rilascio della prova di 3 giorni: applicare la migrazione 0017 (serve OK dell'utente) e cambiare il testo di conferma "Sei sicuro?" (registro 2026-11-16).
- Ancora aperti prima del rilascio con banner Aurum: paragrafo "Pubblicita' e promozioni" nella Privacy di Focused, titolare/email nella privacy di Aurum.
- Ricevute da conservare per il commercialista: Meshy (2026-11-03), Tripo AI (2026-11-14). Verificare per entrambe che il piano dia licenza d'uso commerciale dei modelli usati nei video e nell'app.

## Revisione 2026-11-23
- **2 dicembre 2026 (tra 9 giorni)**: fine Black Friday. Controllare in App Store Connect che l'offerta introduttiva 1,99 EUR finisca il 2/12 come l'etichetta nel paywall (plans.js isBlackFriday). Se l'offerta resta attiva dopo, il paywall continua a mostrare 1,99 EUR senza etichetta: non illegale, ma va deciso.
- Prima del rilascio della 1.5: frase nei Termini sul piano gratuito che puo' cambiare; migrazioni 0017-0019 in produzione (serve OK); testo "Sei sicuro?" della prova ancora da decidere.
- Ancora senza data: rinnovo Apple Developer e stato accordi App Store Connect (da leggere e scrivere qui), societa'/venditore, IVA (commercialista).
- Ricevute da conservare: Meshy (2026-11-03), Tripo AI (2026-11-14).

## Revisione 2026-11-30
- **2 dicembre 2026 (tra 2 giorni)**: fine Black Friday. Il paywall toglie l'etichetta dal 3/12 00:00 (plans.js). Controllare in App Store Connect la data di fine dell'offerta introduttiva 1,99 EUR e decidere se chiuderla o tenerla.
- Prima del rilascio della 1.6: riga nella Privacy sulla foto profilo solo sul dispositivo; testi "Sei sicuro?" e "perdere la serie" da rendere neutri (registro 2026-11-30).
- Prima del rilascio della foto del pasto: ZDR su Groq, etichette privacy store (registro 2026-11-28).
- Ancora senza data: rinnovo Apple Developer e stato accordi App Store Connect, societa'/venditore, IVA (commercialista).
- Ricevute da conservare: Meshy (2026-11-03), Tripo AI (2026-11-14), Anthropic (2026-11-25).

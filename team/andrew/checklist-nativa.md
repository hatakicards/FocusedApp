# Checklist test nativi per l utente (Andrew)

Notifiche, blocco app, widget, Screen Time: da provare su iPhone.

## Aggiunte 2026-11-04 (1.3, da provare su iPhone con la build TestFlight)
- Pisolini: dormi/registra un pisolino in Salute, apri Body Fuel: compare nella card Pisolini e non viene sommato due volte al sonno della notte?
- Notifiche nella lingua giusta: imposta l'app in inglese, poi in italiano; la notifica serale arriva nella lingua scelta nell'app (non in quella del telefono)?
- Medaglioni 3D in LifeGame: tocca ogni rank; il modello ruota fluido, non scalda il telefono, si chiude bene?
- Primo avvio da ospite: si vedono tour, "Valuta i tuoi parametri" e popup prova uno sopra l'altro (A-007)?
- Transizioni del benvenuto: c'e' schermo nero tra un passo e l'altro (A-004)? Se no, A-004 si chiude.

## Aggiunte 2026-11-05 (prova gratuita opt-in, 8affe79)
- [ ] iPhone, account senza abbonamenti: il paywall mostra "Prova gratis N giorni" solo se l'offerta introduttiva e' configurata in App Store Connect per premium_monthly; con Apple ID che l'ha gia' usata compare "PREMIUM · Full Access" normale.
- [ ] Il testo sotto il pulsante cita le impostazioni dell'Apple ID (non "dal tuo profilo") e il prezzo vero dello store.
- [ ] Dopo l'acquisto in prova (sandbox): parte l'animazione "Benvenuto a Premium" (lucchetto che si apre, giro guidato su rank, modalita', Atleta/Studente/Professionista, Focusy) e si chiude senza bloccare l'app.
- [ ] Medaglione rank (Pro/Elite): si gira col dito destra/sinistra e su/giu', si ferma a +-90 gradi, nessuna rotazione automatica.

## Aggiunte 2026-11-07 (A-016, freccia Indietro del benvenuto)
- [ ] iPhone (con notch e, se possibile, un modello senza notch tipo SE) e Android: benvenuto nuovo, arriva a "Qual e' il tuo sogno?" e tocca la freccia Indietro in alto a sinistra. Deve tornare a "Scegli la tua lingua" al primo tocco. Se serve toccare piu' in basso o non risponde, A-016 vale anche nell'app nativa.

## Aggiunte 2026-11-08 (modifiche locali NON ancora committate: schermata promemoria nel benvenuto + ReminderNudge)
- [ ] iPhone, benvenuto nuovo: dopo "Qual e' il tuo sogno?" compare una schermata solo per il promemoria della sera, con anteprima della notifica col tuo nome e l'orario (default 21:00) modificabile.
- [ ] "Attiva": parte la richiesta di iOS; se accetti si vede la spunta e si va avanti da soli; se rifiuti si resta li' con il tasto Impostazioni, e tornando dalle Impostazioni con le notifiche accese la schermata se ne accorge.
- [ ] (SUPERATO dal fix Apple 5.1.1(iv), copia di lavoro 11/11) "Non ora" non esiste piu'.
- [ ] Promemoria nel benvenuto: un solo pulsante "Continua" -> compare SUBITO la richiesta di iOS; sia "Consenti" sia "Non consentire" portano avanti (nessun blocco sul passo).
- [ ] Passo altri permessi: "Continua" apre le richieste di iOS una dopo l'altra (posizione, salute...) e poi va alle domande, qualunque sia la risposta; con un permesso negato compare "Impostazioni" e apre davvero le impostazioni dell'app.
- [ ] Freccia Indietro dalla schermata permessi successiva: torna al promemoria (o al sogno se le notifiche sono gia' accese).
- [ ] L'orario scelto qui e' quello mostrato poi nel Profilo ("Nächste Erinnerung"/"Prossimo promemoria") e la notifica arriva a quell'ora.
- [ ] Oggi, con notifiche rifiutate: compare la scheda per riattivarle; la X la nasconde per 3 giorni; spegnendo il promemoria dal Profilo la scheda non ricompare.

## Aggiunte 2026-11-09 (versione 1.4: le modifiche del 2026-11-08 ora sono committate e nella build 1.4)
- [ ] La sezione "Aggiunte 2026-11-08" qui sopra vale per la build 1.4 (iOS e Android versionCode 3): da provare li'.
- [ ] Banner Aurum (barra in basso, account free): toccando una frase Aurum si apre il browser di sistema (Safari / Chrome Custom Tab) su aurum-axv.pages.dev, non una schermata dentro Focused; tornando all'app si e' dove si era.
- [ ] Il banner non compare con Pro/Premium o dopo "rimuovi annunci".

## Aggiunte 2026-11-15 (nuovo RatePrompt, ancora non committato)
- [ ] Con l'app installata da meno di 3 giorni, dai voto 4 o 5 a un'attivita': NON deve comparire nessuna finestra di valutazione.
- [ ] Dopo 3 giorni d'uso, voto 4-5: circa 1,5 s dopo compare (se il sistema lo concede) la finestra di valutazione di App Store / Google Play, senza nessuna domanda "Ti piace Focused?" prima.
- [ ] Voto 1-3: nessuna finestra. Secondo voto 4-5 subito dopo: nessuna nuova richiesta per 60 giorni.
- [ ] Mentre la finestra di sistema e' aperta non deve partire l'annuncio a tutto schermo (account free).
- [ ] Pisolini (Body Fuel): togli un pisolino e subito dopo aggiungine un altro, poi chiudi e riapri l'app: il nuovo pisolino deve esserci ancora (A-039).

## 2026-11-17 (modifiche del 16/11, gia' online)
- [ ] iPhone: Accedi con Google dall'app nativa: il login deve riuscire senza l'errore "Passed nonce and nonce in id_token..." e portarti in Today.
- [ ] Registrazione con email: se la conferma email e' disattivata su Supabase entri subito (niente schermata del codice); se e' attiva compare il codice come prima.
- [ ] Account free con 5+ attivita': all'apertura compare "Novita' nella 1.5"; scegline 4, chiudi e riapri l'app (anche su un altro dispositivo): l'avviso non ricompare e le stesse 4 restano attive.
- [ ] Account free con 4 attivita' e rilevamento attivita' acceso: dopo una camminata rilevata, cosa succede quando dai il voto? (atteso un messaggio, oggi il voto si perde in silenzio: A-042).
- [ ] Account free con 4 attivita': chiedi a Focusy "crea un'attivita' meditazione": deve rispondere che il limite e' raggiunto, senza crearla.
- [ ] iPhone, account Pro/Premium: sessione palestra con schermo bloccato durante il recupero: al ritorno il cronometro deve segnare il tempo vero (non ripartire da 0) e la serie giusta; prova anche ad aprire un'altra app a meta' sessione e tornare.
- [ ] iPhone: esercizio "A tempo" nel runner palestra: il conto alla rovescia finisce da solo e avvisa (suono/vibrazione)?

## Aggiunte 2026-11-20 (modifiche del 19/11 sera)
- [ ] Giro Premium su iPhone (dopo "Guarda il tutorial delle funzioni Premium"): ai passi Atleta 1/4 Food e 3/4 Sonno la scheda si legge tutta e Avanti risponde al primo tocco? (sul web a 375x812 no: A-047)
- [ ] Athlete > Gym: il quadratino "Posizione palestra" accanto ad Avvia sessione apre la mappa, salva, mostra la spunta e "Rimuovi"; con permesso negato compare il messaggio con Impostazioni
- [ ] Study > Orario: con una lezione salvata per oggi arriva il promemoria prima dell'inizio (promesso nel tour Studente 5/5)
- [ ] Athlete > Sleep con Salute attiva: la notte si compila da sola al mattino

## Aggiunte 2026-11-21
- [ ] Primo avvio su iPhone con blocco app attivo: dopo "Il tuo primo Focus Time" > Inizia ora, il giro "Benvenuto in Premium" si apre sopra il timer (sul web si', A-052): le app restano bloccate durante tutto il giro? Termina si raggiunge?
- [ ] Android: dopo il primo Focus Time dal primo avvio, il tasto Indietro fa ripartire una nuova sessione da 10 min (A-024, sul web confermato con la ricarica)

## Aggiunte 2026-11-22
- Le due voci del 2026-11-21 (A-052, A-024) non servono piu': il primo avvio ora ha un solo passo (commit 3244d97).
- [ ] iPhone, menu a tendina nuovo (1.5.1, non ancora in un build): Athlete > Food > Seleziona categoria e Study > Orario > giorno: il foglio scorre col dito, il tocco su una voce la sceglie al primo colpo, il foglio non copre il margine in basso (home indicator)
- [ ] iPhone con blocco app: Focus Time > riquadro "Blocco attivo": Pausa, Riprendi, Termina funzionano; sulla schermata di blocco "Pausa 5 minuti" sblocca per 5 minuti e poi riblocca; una sessione di 10 minuti (sotto i 15) finisce da sola all'ora giusta
- [ ] iPhone con account, piano free: Premium > paywall mostra "BLACK FRIDAY 1,99 EUR il primo mese, poi 6,99" solo se Apple concede l'offerta; dopo l'acquisto di prova in Sandbox (non reale) il prezzo successivo e' quello giusto
- [ ] Xcode/console Safari sull'iPhone: compare il warning "FocusedScreenTime already registered" (A-056) e, se si', il riquadro Blocco attivo risponde lo stesso

## Aggiunte 2026-11-30
- [ ] iPhone 1.6, Athlete > Food > Foto: la prima volta compare il consenso, Consenti apre subito il selettore di iOS (Scatta foto / Libreria), la foto di un piatto restituisce cibi e grammi, "Aggiungi al diario" aggiorna calorie e macro
- [ ] iPhone con app sotto la 1.6: il riquadro Foto NON compare (useCanPickPhoto); dalla 1.6 si'
- [ ] iPhone 1.6, primo avvio: dopo "Una cosa da fare" compare il passo notifiche e la richiesta di iOS parte solo dopo il tocco (regola Apple 5.1.1(iv))
- [ ] iPhone 1.6, Hero card: "Cambia foto profilo" apre il selettore e la foto resta dopo la chiusura dell'app
- [ ] iPhone (A-067, 2026-12-01): Optimize > Programma sessione > doppio tocco veloce su "Programma": controlla che non nasca un secondo programma "Nuovo programma" 09:00-12:00 e, se nasce, che il blocco app parta davvero alle 9 (poi eliminalo)

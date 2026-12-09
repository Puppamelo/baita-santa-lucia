# Baita Santa Lucia – App prenotazioni

App per segnare le prenotazioni sulla piantina dei tavoli, condivisa in tempo reale tra più telefoni
(tu, tua sorella, il cameriere). Un solo codice per tutto: **APK Android** + **web app** (iPhone e computer).

## Cosa fa
- **Elenco di un mese** (da oggi allo stesso giorno del mese prossimo, es. 9 dicembre → 9 gennaio), ognuno con **Pranzo** e **Cena** e il totale dei coperti.
- Tocchi Pranzo o Cena e si apre la **piantina**. Tocchi un tavolo e:
  - scegli l'**assetto** dal menu a tendina (intero, diviso in A/B, unito agli altri tavoli ammessi);
  - aggiungi una o più **prenotazioni** (nome, ospiti, seggioloni, orario, telefono, note): i turni sono illimitati.
- Posti massimi **solo indicativi**: puoi scrivere più o meno ospiti; se sono di più il tavolo diventa arancione.
- Se unisci dei tavoli, le prenotazioni già presenti passano da sole al tavolo unito. Se dividi un tavolo prenotato,
  l'app ti avvisa e ti fa **spostare** la prenotazione.
- **Agenda** con calendario per le prenotazioni più avanti. Per ogni nota c'è il pulsante **"+ Google Calendar"**,
  che la aggiunge al calendario della mail del ristorante. Quando quel giorno entra nel mese visibile,
  la nota compare sull'elenco dei giorni e sopra la piantina.
- **Arrivi**: su ogni prenotazione c'è **✓ Arrivati**. Se è passato l'orario e nessuno l'ha premuto, il tavolo si contorna di **rosso vivo** (e in home compare "⏰ non arrivati"). Il numero di telefono è un pulsante **📞 Chiama**.
- **Utenti**: ognuno ha il suo accesso. Su ogni prenotazione c'è scritto **chi l'ha inserita e chi l'ha modificata**.
- **Storico** (solo admin): ogni inserimento, modifica, cancellazione e cambio di assetto, con chi e quando.

### Unioni e divisioni previste
| Tavoli | Possibilità |
|---|---|
| 5, 6 | interi oppure divisi (5A/5B, 6A/6B); non si uniscono tra loro |
| 3 + Nicchia | 3 intero, 3 diviso (3A/3B), oppure **3 + N** |
| 1A, 1B, 2A, 2B | separati, **1A + 1B**, **1A + 1B + 2A**, **2A + 2B** |
| Camino, Separé | ognuno intero o diviso (A/B), oppure **Camino + Separé** |
| TV 1, TV 2 | ognuno intero o diviso, oppure **TV1 + TV2** |
| Taverna, Sottoscala, 7 | Taverna/Sottoscala intere o divise, **Taverna + Sottoscala**, **Sottoscala + 7**, **Taverna + Sottoscala + 7** |
| Gelati | fisso |

---

## PASSO 1 – Database Supabase (con la mail del ristorante)
1. Vai su **supabase.com** → *Start your project* → accedi con **baitasantalucia@gmail.com** (puoi usare "Continue with Google").
2. **New project** → nome `Baita Santa Lucia`, scegli una password del database (segnala), regione **Central EU (Frankfurt)** → *Create*.
3. Menu a sinistra **SQL Editor** → *New query* → incolla **tutto** il file `sql/01_database.sql` → **Run**. Deve dire *Success*.
4. Menu **Authentication** → **Sign In / Providers** → **Email** → togli la spunta **Confirm email** → *Save*
   (così chi si registra non deve confermare la mail; l'approvazione la fai tu nell'app).
5. Menu **Project Settings** → **API** (o *Data API*): copia **Project URL** e la chiave **anon public**.
6. Apri il file `www/config.js` e incollali tra le virgolette:
   ```js
   SUPABASE_URL: "https://xxxxxxxx.supabase.co",
   SUPABASE_ANON_KEY: "eyJhbGciOi....",
   ```
   Finché sono vuoti l'app gira in **modalità prova** (dati solo sul telefono, utile per provarla).

## PASSO 2 – Compilare l'APK (gratis, su GitHub, niente Android Studio)
1. Su **github.com** crea un repository nuovo (es. `baita-santa-lucia`) e carica tutti i file di questa cartella
   (*Add file → Upload files*, trascina tutto, compresa la cartella `.github`).
2. Il repository deve essere **Public** (o serve un piano a pagamento per la web app).
3. **Settings → Pages → Source: GitHub Actions**.
4. Vai su **Actions**: parte da solo "Compila APK" (5–8 minuti). Quando è verde:
   - l'APK è in **Releases → Ultima versione → BaitaSantaLucia.apk** (apri il link dal telefono e installa;
     Android chiederà di consentire l'installazione da fonti sconosciute);
   - la web app è all'indirizzo `https://TUONOME.github.io/baita-santa-lucia/`.
5. Ogni volta che cambi un file su GitHub, l'APK e la web app si aggiornano da soli.
   L'APK è sempre firmato con la stessa chiave (`firma/`), quindi la nuova versione si installa sopra la vecchia.

## PASSO 3 – Primo accesso e utenti
1. **Il primo che si registra diventa admin**: registrati per primo tu (Nome = "Claudio").
2. Tua sorella e il cameriere installano l'app e premono **Registrati**: restano *in attesa*.
3. Tu apri **Utenti** e premi **Approva**. Con **Rendi admin** fai admin tua sorella.
   Con **Disattiva** blocchi un utente (le sue prenotazioni restano, con il suo nome).

## iPhone
Apri l'indirizzo della web app con **Safari** → tasto **Condividi** → **Aggiungi alla schermata Home**.
Funziona come un'app, con gli stessi dati in tempo reale.

## Note
- Le posizioni e i posti dei tavoli sono in `www/app.js`, in cima (sezioni `T`, `UNIONI`, `GRUPPI`).
  Posti della **Nicchia** (2), **2A + 2B** (4), **Sottoscala + 7** (8) e delle metà A/B (metà arrotondata per eccesso)
  sono stimati: si cambiano lì.
- Il collegamento con Google Calendar ora è con il pulsante su ogni nota dell'agenda. Una sincronizzazione
  automatica in entrambe le direzioni richiede l'autorizzazione Google del ristorante: si può aggiungere dopo.

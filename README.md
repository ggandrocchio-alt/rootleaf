# Rootleaf

Client web installabile di Rootleaf. GitHub Pages serve i file statici dalla radice di `main`.

- La lettura ospite e la cache offline restano nel browser.
- Firebase sincronizza fonti, cartelle, bacheche e link salvati; gli articoli scaricati e le copie offline restano nel browser.
- L’anteprima e l’aggiornamento RSS/Atom usano il servizio HTTPS della versione Rootleaf su ChatGPT Sites. Non gli vengono inviati cookie o token Firebase.
- Questo repository non contiene esportazioni, credenziali server, librerie personali o strumenti di migrazione.

Sync 5: testata a icone, lettura minimale, aggiornamento all’avvio e trascinamento con avanzamento. «Aggiungi feed» accetta anche canali YouTube, handle e link video: il servizio verifica l’Atom pubblico del canale senza inviare dati Firebase.
Sync 6: i feed HTTP importati vengono provati in HTTPS; gli errori transitori del servizio vengono ritentati una volta.

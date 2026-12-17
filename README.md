# Rootleaf

PWA installabile di Rootleaf, pubblicata direttamente da GitHub Pages.

- Firebase sincronizza iscrizioni, cartelle, bacheche e link salvati. Articoli e cache offline restano nel browser.
- GitHub Pages legge RSS/Atom direttamente via HTTPS, senza cookie, senza proxy e senza chiamare ChatGPT Sites. La fonte deve consentire al browser di leggere la risposta (CORS). Usa l’indirizzo finale del feed, non una pagina o un indirizzo che reindirizza.
- GitHub Pages non può eseguire un servizio per recuperare fonti prive di CORS, risolvere handle di YouTube o aggirare restrizioni di rete. Per queste fonti usa l’app Android dove la rete lo consente, oppure un servizio su una piattaforma approvata dall’IT.
- Test: `node --test tests/*.test.mjs`.

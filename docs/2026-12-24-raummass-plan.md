# Raummaß – Bauplan
Spec: 2026-12-24-raummass-design.md. Klassische Skripte (`globalThis.RM`), damit die App auch als Einzeldatei läuft. Tests: `node --test test/`.

1. `js/glm.js` – `crc8`, `frame`, `Parser.push(bytes)->events`, `Laser` (Web Bluetooth). Test gegen Bosch-Beispielbefehle und echte Mitschnitte.
2. `js/geom.js` – `solve(room)->{pts,lens,missing,dev}` (kleinste Quadrate über Wände, Diagonalen, Winkel), `area`, `perimeter`, `podeste`, `suggestDiag`.
3. `js/model.js` – Vorlagen, `clean(project)` für Import, `targets(area)`, `next()`.
4. `js/plan.js` – Zeichenelemente einmal erzeugen; Ausgabe als Canvas, DXF, PDF. `js/view3d.js`.
5. `js/app.js`, `index.html`, `style.css`, `sw.js`, Manifest, `build.mjs` (Einzeldatei).
6. Browser-Test mit simuliertem Laser.

Kritische Fälle: Funkpaket geteilt/doppelt; Fehlmessung und Dauermessung dürfen kein Maß setzen; unmögliche Diagonale meldet Abweichung; fremde/kaputte Projektdatei; Komma-Eingabe „4,25“.

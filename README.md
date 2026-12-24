# Raummaß

Web-App zum Aufmessen von Räumen und Bühnen mit dem Bosch GLM 100-25 C über Bluetooth. Kein Konto, Daten bleiben auf dem Gerät.

**Browser:** Android, Windows, Mac: Chrome oder Edge. iPhone/iPad: App „Bluefy“ (Safari kann kein Bluetooth). Ohne Bluetooth lassen sich alle Maße eintippen.

**Stand Bluetooth:** nach der Bosch-Protokollbeschreibung gebaut und mit simuliertem Laser getestet, am echten GLM 100-25 C noch nicht bestätigt.

- Tests: `node --test test/*.test.mjs` und `node test/browser.cjs`
- Einzeldatei: `node build.mjs` erzeugt `dist/raummass.html`
- Veröffentlichen: Ordner auf eine HTTPS-Adresse legen, zum Beispiel GitHub Pages
- Nach Änderungen die Versionsnummer in `js/glm.js`, `sw.js` und `index.html` (`?v=`) gemeinsam erhöhen, sonst zeigt Bluefy alte Dateien (ein Test prüft das)

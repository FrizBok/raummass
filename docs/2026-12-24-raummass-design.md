# Raummaß – Entwurf

**Warum:** Räume und Bühnen vor Ort mit dem Bosch GLM 100-25 C aufnehmen, ohne Pro-Abo. (Annahme: Plan dient zum Planen und Weitergeben.)

**Ziel:** Deutsche Web-App, ohne Konto, offline nutzbar, auf Handy, Tablet und Laptop.

**Umfang**
- Projekte mit mehreren Räumen und Bühnen, lokal gespeichert; Projektdatei sichern/laden (Wechsel zwischen Geräten).
- Raum: Rechteck, L-Form, freie Form. Wand wählen, messen, automatisch weiter zur nächsten. Schiefe Ecken über Diagonale. Abweichung anzeigen, wenn die Form nicht aufgeht.
- Türen, Fenster, Raumhöhe; Fläche, Umfang, Volumen.
- Bühne: Breite, Tiefe, Höhe, lichte Höhe, Platzierung, Treppen, Podeste 2 x 1 m.
- 2D-Plan mit Maßen, einfache 3D-Ansicht. Export PDF, PNG, DXF.
- Jedes Maß auch per Hand eingebbar.

**Nicht-Ziele:** Konto, Cloud-Abgleich, Statik.

**Ansätze**
1. Web-App (gewählt vom Nutzer: überall nutzbar). iPhone/iPad nur über Bluefy, weil Safari kein Web Bluetooth hat.
2. Native Apps: bestes Bluetooth, aber je Plattform eigener Bau und Store/Installation.

**Risiko:** Protokoll ist für den GLM 100-25 C nicht bestätigt. Daher Verbindungstest mit Rohdaten-Protokoll in der App und Handeingabe als Rückfall.

**Eigene Entscheidungen:** reines HTML/JS ohne Framework; fremden Code ohne Lizenz nicht übernehmen, nur Protokollfakten.

**Erweiterung (nach Bosch-PRO-Funktionsliste):** Objekte im Plan, Foto-Aufmaß, Notizen, eigenes Logo im PDF, gespeicherte und zugeordnete Messwerte mit CSV. Nicht umgesetzt: AR-Scan (im iPhone-Browser nicht möglich), automatischer Geräteabgleich (braucht Server), Logo im DXF.

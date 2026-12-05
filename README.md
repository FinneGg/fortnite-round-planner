# Fortnite Round Planner

Ein lokaler Kartenplaner für Fortnite Battle Royale.

## Start

1. `start.bat` doppelklicken.
2. Die App öffnet sich automatisch unter `http://127.0.0.1:8765`.
3. Aktuelles Kartenbild per Upload oder URL laden.

## Nutzung

- **Team:** Spielernamen und Farben festlegen.
- **Route:** Werkzeugsymbol wählen, Route-Spieler festlegen und auf der Karte Punkte setzen. Doppelklick oder Werkzeugwechsel beendet die aktuelle Route.
- **Spot/Kiste/Tresor:** Entsprechendes Werkzeug wählen und direkt auf der Karte markieren.
- **Auswahl:** Karte mit Ziehen bewegen.
- Mit Mausrad oder den `+/-`-Buttons zoomen.
- Der Plan wird lokal im Browser gespeichert.
- `PNG exportieren` speichert die aktuelle Zeichenfläche als Bild.
- Auf dem Handy: Werkzeuge über die kompakte Werkzeugleiste verwenden, Karte mit Auswahl verschieben und über die Zoom-Buttons vergrößern.
- Marker und Routen lassen sich durch Antippen umbenennen. Das Löschen-Werkzeug entfernt das Objekt direkt an der gewählten Stelle.
- Auf der aktuellen Fortnite-Karte werden feste Kisten-Spots je POI eingeblendet, ohne unrealistische Gesamtzahlen. Diese Marker können weder gelöscht noch umbenannt werden. Beim Laden einer anderen Karte verschwinden sie automatisch.
- Gemeinsame Räume aktualisieren Planänderungen alle 2 Sekunden.

## Gemeinsamer Live-Modus

1. In Firebase ein neues Projekt erstellen.
2. Realtime Database erstellen und eine Region wählen.
3. Für einen einfachen privaten Link die Regeln auf Leseschreibzugriff für das Projekt beschränken oder Firebase Authentication ergänzen.
4. Oben auf `Offline` klicken.
5. Die Realtime-Database URL und eine Raum-ID eingeben.
6. Mit `Link kopieren` den gemeinsamen Raum-Link an das Team senden.

GitHub Pages hostet nur die statische App. Firebase Realtime Database speichert Marker, Spieler und Routen und sendet Änderungen live an alle offenen Tabs.

Für die aktuellste Fortnite-Karte muss das jeweils aktuelle Kartenbild geladen werden.

Die Standardkarte wird im Ordner `assets/map.png` gebunden. GitHub Actions aktualisiert Bild und POI-Daten alle sechs Stunden aus der öffentlichen Fortnite-API.

## Persönliche Maps und Rechte

- Jede Map erhält eine eigene Einladungscode-ID.
- Jeder Browser erhält eine persönliche Player-ID.
- Map-Ersteller verwalten Mitglieder und vergeben Rechte für Marker, Routen, Umbenennen und Löschen.
- Gespeicherte Maps erscheinen in „Meine Maps“ und können dort einzeln gelöscht werden.

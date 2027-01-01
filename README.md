# Thermen

Thermen und Saunen in Österreich und innerhalb von fünf Autostunden ab Wien (Bayern, Ungarn, Slowenien, Tschechien, Slowakei): Saunen und Becken mit Temperaturen, Eintritt mit Sauna, WellCard und NÖ-Card mit Häkchen pro Saison.

App: https://steph770.github.io/Thermen/

## Aufbau
- `daten.js`: alle Thermen mit Quellenlinks, Stand Jänner 2027
- `app.js`, `app.css`, `index.html`: die App ohne Build-Schritt
- `sync.js`: gemeinsamer Stand der Häkchen über Firebase Firestore
- `bilder/`: Außenfotos mit freier Lizenz von Wikimedia Commons, Nachweis bei jedem Foto in der App
- Fotos der Betreiber liegen nicht hier, sie werden direkt von deren Webseiten geladen

Bei jeder Änderung an einer Datei die Versionsnummer `?v=` in `index.html`, `app.js` und `sw.js` gemeinsam erhöhen.

## Firestore-Regel
Zusätzlich zu den vorhandenen Regeln. Der Code steht nur im Einladungslink, nie in diesem Repo.

```
match /thermen/{code}/besuche/{id} {
  allow read, write: if code == "GEHEIMER-CODE";
}
```

## Lizenzen
Leaflet (BSD 2-Clause), Mona Sans (SIL OFL 1.1), Kartendaten von OpenStreetMap-Mitwirkenden (ODbL), Fotos laut Nachweis in der App.

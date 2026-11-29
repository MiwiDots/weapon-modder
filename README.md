# Weapon Modder

Waffen-Build-Rechner für Escape from Tarkov: Waffe wählen, Ziel einstellen (wenig Recoil, viel Ergonomie, wenig Gewicht), Pflichtteile festlegen – das Tool sucht aus allen passenden Attachments den besten Build.

**Testversion (v0.1.0).** Inoffizielles Fan-Tool, nicht mit Battlestate Games verbunden. Daten und Bilder kommen live von [tarkov.dev](https://tarkov.dev).

## Benutzen

- **Im Browser:** <https://miwidots.github.io/weapon-modder/> – nichts installieren, immer die neueste Version.
- **Als Windows-Programm:** `WeaponModder.exe` aus den [Releases](https://github.com/MiwiDots/weapon-modder/releases) laden und starten. Die exe ist nicht signiert; Windows zeigt beim ersten Start „Der Computer wurde durch Windows geschützt“ → „Weitere Informationen“ → „Trotzdem ausführen“. Benötigt die WebView2-Laufzeit (bei Windows 10/11 normalerweise vorhanden).

Beide Varianten brauchen Internet für die Daten. Einstellungen, Favoriten, Blacklist und gespeicherte Builds liegen lokal im jeweiligen Browser bzw. in der exe und werden nicht synchronisiert.

## Was es kann

- Alle Waffen, Modi PvP / PvP Season / PvE
- Regler für Recoil, Ergonomie und Gewicht, dazu feste Grenzen („Ergo mindestens“, „Gewicht höchstens“)
- Pflichtteile: Visier/Scope, Laser/Lampe, Foregrip, Schalldämpfer, Zweibein, Magazin – passende Mounts werden automatisch gesucht
- Konflikte zwischen Teilen werden beachtet
- Verfügbarkeit: nur kaufbare Teile, Level pro Händler, Flohmarkt, Quest-Freischaltungen, Arena-Teile (Ref) ausschließen
- Munition: Recoil, Streuung und Gewicht im vollen Magazin
- Favoriten, Blacklist und gespeicherte Builds
- Tab „Alle Mods“: alle Attachments der Waffe, sortierbar

## Bekannte Einschränkungen

- Recoil- und Ergo-Werte sind die Werte der Waffe ohne Skills und ohne Rüstungs-Abzüge.
- Der Recoil-Aufschlag der Munition und „MOA mit Munition“ sind Näherungen.
- Ergonomie ist im Spiel bei 100 gedeckelt, das Tool rechnet darüber hinaus weiter (Hinweis wird angezeigt).
- Mit festen Grenzen ist der Build gut, aber nicht garantiert der bestmögliche; das Tool zeigt an, wie weit er höchstens vom Optimum entfernt ist.
- Tauschgeschäfte (Barter) zählen nicht als Bezugsquelle, außer Refs Angebote gegen GP-Coins.
- Nur ein Visier pro Build.

## Feedback

Fehler und Wünsche bitte als [Issue](https://github.com/MiwiDots/weapon-modder/issues) melden – am besten mit Waffe, Einstellungen und der Versionsnummer unten im Tool.

## Selbst bauen

Voraussetzungen: Node.js und Go.

```
node build.js
```

erzeugt `dist/WeaponModder.html` (eine Datei, alles enthalten) und `dist/WeaponModder.exe`.

- `index.html` – Oberfläche
- `builder.js` – Optimierer
- `app/main.go` – Fenster-Programm (WebView2) mit eingebetteter Seite

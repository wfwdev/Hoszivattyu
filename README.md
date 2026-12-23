# Hőszivattyú-napló

Telefonra tervezett PWA a hőszivattyú napi adataihoz (Panasonic Aquarea). Vanilla JS, Firebase (Auth + Firestore), offline is működik.
A kinti átlaghőmérséklet és a páratartalom automatikusan jön az Open-Meteóból (Bánd).

## Felépítés

| Fájl | Szerep |
|---|---|
| `index.html`, `css/app.css` | Az app váza és stílusa |
| `js/config.js` | **Firebase-beállítás** és helyszín – ezt kell kitölteni |
| `js/calc.js` | Minden számítás (COP-ok, fokonap, napi különbségek, eltérés, költség, heti összesítés) |
| `js/store-firebase.js` | Belépés, Firestore élő szinkron offline gyorsítótárral |
| `js/store-demo.js` | Demó mód (amíg nincs Firebase-beállítás): adatok a böngészőben |
| `js/weather.js` | Napi kinti átlag / min / max és páratartalom az Open-Meteóból |
| `js/views/*.js` | Nézetek: irányítópult (`home.js`, főoldal), belépés, hét, napi rögzítés, váltás, elemzés (grafikonok, Chart.js), beállítások |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA: telepíthető, offline is indul |
| `firestore.rules` | Adatbázis-jogosultság: csak a saját fiókod |
| `test/calc.test.mjs` | A számítások ellenőrzése a táblázat értékeivel (`node test/calc.test.mjs`) |

## Adatmodell (Firestore)

- `days/{ÉÉÉÉ-HH-NN}` – egy nap: `tIn`, `tOut`, `tOutMin`, `tOutMax`, `hum`, `wxAuto`, `wxFull`, `heatKwh`, `heatOut`, `waterKwh`, `waterOut`, `patronHeat`, `patronWater` (összesített), `starts` (Be/Ki össz), `hours` (üzemóra össz), `note`
- `weeks/{hétfő dátuma}` – `program` (heti beállítás)
- `prices/{érvényesség kezdete}` – `price` (Ft/kWh)
- `changes/{időpont}_{típus}` – beállítás-váltás: `at` ('ÉÉÉÉ-HH-NNTÓÓ:PP'), `type` (`termosztat` | `egyeb` | `program`), `value`, `note`. A `program` értéke `[{t: '08:00', v: 24}, …]`: minden nap ismétlődik a következő programig; üres lista = leállítva

A napi rekordban a `readAt` a számlálók leolvasási ideje (alapból 20:00, a `config.js`-ben állítható). A napi kapcsolásszám
és üzemóra így a két leolvasás közötti időszakra vonatkozik (pl. előző nap 20:00 → aznap 20:00), és az app kiírja,
mennyi volt közben a termosztát időarányos átlaga.

Csak a beírt értékek tárolódnak; minden más (COP, fokonap, napi különbségek, költség) számolt.

## Beüzemelés

### 1. Firebase-projekt
1. [console.firebase.google.com](https://console.firebase.google.com) → új projekt (pl. `hoszivattyu`). Analytics nem kell.
2. **Authentication** → Sign-in method → **Email/Password** bekapcsolása. Users → **Add user**: a saját e-mail-címed és egy jelszó.
3. **Firestore Database** → Create database → helyszín: `eur3 (europe-west)` → *production mode*.
4. Projekt beállításai (fogaskerék) → Általános → Saját alkalmazások → **Web (</>)** → regisztráció. A kapott `firebaseConfig` értékeit másold a `js/config.js`-be.
5. **Firestore → Rules**: másold be a `firestore.rules` tartalmát, az `IDE_JON_A_UID` helyére írd a saját UID-odat (Authentication → Users → User UID), majd **Publish**.

A `config.js`-ben lévő `apiKey` nem titok, nyugodtan lehet nyilvános repóban – az adatokat a szabályok védik.

### 2. GitHub + közzététel
Új repó (pl. `wfwdev/hoszivattyu`), a fájlok feltöltése. Utána a két lehetőség közül az egyik:

- **GitHub Pages** (minden a webes felületen, telefonról is): Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)` → Save. Az app a `https://<felhasználó>.github.io/hoszivattyu/` címen lesz elérhető.
- **Firebase Hosting** (gépről): `npm i -g firebase-tools`, `firebase login`, `firebase use --add`, majd `firebase deploy`. Cím: `https://<projekt>.web.app`.

### 3. Telefonra
Nyisd meg a címet Safariban → Megosztás → **Főképernyőhöz adás** → belépés.

## Frissítés kiadása
Minden kiadásnál a `sw.js` elején növeld a `VERSION` értékét, és írd át a `NOTES` listát. Az app megnyitáskor, előtérbe hozáskor
és óránként keres új verziót; ha talál, megjelenik a „Frissítés” sáv. Verzióemelés nélkül a telefonok a régi fájlokat használják.

## Képletek (a táblázattal egyezően)
- COP = előállítás / fogyasztás (fűtés, víz, összesen külön)
- Fokonap = fűtési fogyasztás / (benti átlag + |kinti átlag|)
- Be/Ki napi, üzemóra napi, patron napi = mai összesített − előző rögzített összesített
- Kapcsolás/óra = Be/Ki napi / üzemóra napi; Perc/kapcsolás = üzemóra össz × 60 / Be/Ki össz
- Eltérés = (perc/kapcsolás − előző napi) / előző napi
- Költség = (fűtés + víz fogyasztás) × az adott napon érvényes áramár
- Hatékonyság % = 100 − (benti + |kinti|) / páratartalom × összes előállítás × kapcsolás/óra − aznapi patron-fűtés

Időjárás-adatok: [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).

## Irányítópult – mihez mér?
A fogyasztást, a COP-ot és a kapcsolás/óra értéket a saját korábbi napokhoz méri: egyenest illeszt a kinti hőmérséklet szerint (`normalFor`),
és akkor jelez, ha a nap egy szórásnál jobban eltér rossz irányba. Legalább 8 nap kell hozzá.

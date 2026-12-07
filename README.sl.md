<p align="center">
  <img src="frontend/public/icon-512.png" width="96" alt="Logotip NOMAD">
</p>

<h1 align="center">NOMAD</h1>

<p align="center"><a href="README.md">English</a> · <b>Slovenščina</b></p>

<h3 align="center">Raziskuj. Odkrivaj. Razumi.</h3>
<p align="center"><i>Potovanje skozi tvoje podatke.</i></p>

<p align="center">
  NOMAD raziskuje neznano, se giblje skozi podatke in odkriva vzorce, skrite pod površjem.
</p>

<p align="center">
  <b>Zasebna aplikacija za osebne finance za NLB in Revolut, ki ti vsako jutro pove, koliko lahko danes varno porabiš.</b><br>
  Teče na tvojem računalniku ali tvojem strežniku. Brez oblaka, brez oglasov, brez ugibanja umetne inteligence: vsaka številka pride iz preproste matematike, ki jo lahko preveriš.
</p>

<p align="center">
  <img alt="Python 3.11+" src="https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white">
  <img alt="Lastno gostovanje" src="https://img.shields.io/badge/gostovanje-samo%20lokalno-FF8A1F">
  <img alt="Slovenščina in angleščina" src="https://img.shields.io/badge/vmesnik-SL%20%7C%20EN-2CE8F5">
  <a href="LICENSE"><img alt="Licenca MIT" src="https://img.shields.io/badge/licenca-MIT-3DFF7A"></a>
</p>

<p align="center">
  <img src="docs/screenshots/sl/overview.png" alt="Pregled NOMAD: varno za porabo danes, ta mesec, zadnjih 30 dni in napoved meseca" width="100%">
</p>

> Vsi posnetki zaslona uporabljajo izmišljene demo podatke iz `scripts/seed_demo.py`. Pravi računi niso prikazani.

---

## Vsebina

- [Kaj zna NOMAD](#kaj-zna-nomad)
- [Na telefonu](#na-telefonu)
- [Kako deluje](#kako-deluje)
- [Hiter začetek: preizkus z demo podatki](#hiter-začetek-preizkus-z-demo-podatki)
- [Uporaba s tvojimi bankami](#uporaba-s-tvojimi-bankami)
- [Načini zagona](#načini-zagona)
- [Nastavitve okolja](#nastavitve-okolja)
- [Zasebnost in varnost](#zasebnost-in-varnost)
- [Matematika za številkami](#matematika-za-številkami)
- [Razvoj](#razvoj)
- [Odpravljanje težav](#odpravljanje-težav)
- [Licenca](#licenca)

---

## Kaj zna NOMAD

NOMAD prebere transakcije z računov **NLB** in **Revolut**, počisti imena trgovcev, vsako plačilo razvrsti v tvoje kategorije in odgovori na vprašanja, ki jih imaš o svojem denarju.

| Zaslon | Na katero vprašanje odgovori |
|---|---|
| **Pregled** | Koliko lahko danes porabim, ne da bi porušil plan? Koliko mesečne meje je še ostalo? Kje se bo mesec končal po tem tempu? |
| **Koledar** | Koliko sem porabil vsak dan in kateri računi še prihajajo ta mesec? |
| **Transakcije** | Kam je šel denar? Iskanje, nova kategorija, shranjeno pravilo, razdeljen račun ali povezan Flik. |
| **Vzorci** | Je ta mesec dražji od običajnega? Kateri dnevi v tednu so najdražji? Kakšne vrste dni imam? |
| **Naročnine** | Kaj plačujem vsak mesec in katera naročnina se je pravkar podražila? |
| **Proračuni** | Koliko mi še ostane od mesečne meje za hrano, dostavo ali stave in ali porabljam hitreje od plana? |
| **Cilji** | Ali bom do junija zbral za potovanje na Japonsko in ali vsi cilji skupaj gredo v to, kar mesečno privarčujem? |
| **Leto v pregledu** | Kakšno je bilo moje leto? Poraba, prihodki in prihranek, glavne kategorije in trgovci, najdražji dan, meseci pod mejo in arkadni rang. |
| **Odstopanja** | Je kaj nenavadnega? Čuden znesek, val nakupov, drag prvi nakup pri novem trgovcu ali kategorija, ki tiho raste. |
| **Simulator** | Če bi na teden porabil €10 manj za dostavo hrane, koliko bi prihranil v enem letu? |
| **Sinhronizacija in pravila** | Sinhronizacija bank, uvoz CSV, izvoz, varnostne kopije, nastavitve in pravila, ki razvrščajo plačila. |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/sl/transactions.png" alt="Transakcije: seznam z iskanjem in kategorijami"><br><sub><b>Transakcije:</b> vsa plačila iz obeh bank na enem seznamu; prenosi med tvojimi računi so prepoznani in ne štejejo v porabo.</sub></td>
    <td width="50%"><img src="docs/screenshots/sl/anomalies.png" alt="Odstopanje, razloženo v preprostem jeziku"><br><sub><b>Odstopanja:</b> vsako pove, zakaj je nenavadno, kaj pomeni za tvoj mesec in kaj lahko narediš.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/sl/calendar.png" alt="Koledar s porabo po dnevih in prihajajočimi računi"><br><sub><b>Koledar:</b> poraba po dnevih glede na dnevni proračun in računi, ki še prihajajo.</sub></td>
    <td width="50%"><img src="docs/screenshots/sl/patterns.png" alt="Ta mesec proti povprečju in poraba po dnevih v tednu"><br><sub><b>Vzorci:</b> ta mesec proti povprečnemu mesecu, poraba po dnevih v tednu in tvoje tipične vrste dni.</sub></td>
  </tr>
</table>

**Za kar poskrbi namesto tebe**

- **Dva jezika.** Slovenščina ali angleščina, preklop z enim dotikom; sledijo tudi razlage, napovedi in jutranji povzetek. Tvoje kategorije in pravila ostanejo, kot so.
- **Lastni prenosi.** Prenos €200 z NLB na Revolut ni poraba. NOMAD poveže obe strani in ju izpusti.
- **Naročnine in podražitve.** Najde jih samodejno iz rednih plačil. Napačno (npr. mesečni dvig gotovine) lahko skriješ, z možnostjo razveljavitve, in jo kadarkoli vrneš.
- **Proračuni po kategorijah.** Mesečna meja za kategorijo s HP-vrstico in oznako, kje bi moral biti danes; predlogi iz zadnjih treh mesecev jo dodajo z enim dotikom. Odstranitev najprej vpraša in jo lahko razveljaviš; jutranji povzetek enkrat pove, ko kategorija preseže mejo.
- **Cilji varčevanja.** Znesek z neobveznim rokom (»Potovanje Japonska, €1.500 do junija«); pologe in dvige vpisuješ sam. Vsak cilj ima vrstico iz blokov, koliko potrebuje na mesec do roka (brez roka: kdaj ga dosežeš ob zadnjem tempu) in ali si na poti. Stran primerja nakazila na Trading 212 v tem mesecu z mesečnim ciljem varčevanja in tako nakazilo z enim dotikom ponudi kot polog. Cilje arhiviraš, nikoli se ne izbrišejo tiho; odstranitev pologa ali izbris arhiviranega cilja najprej vpraša in ju lahko razveljaviš.
- **Leto v pregledu.** Povzetek kot zaslon z rezultatom v arkadni igri: poraba, prihodki in prihranek (z nakazili na Trading 212), 5 glavnih kategorij, najljubši trgovec po denarju in po obiskih, največji nakup, najdražji dan, najdaljši niz dni brez porabe, najdražji dan v tednu, tipična ura, naročnine in podražitve, najboljši in najtežji mesec glede na mejo, ujeti proračuni in doseženi cilji, na koncu pa rang, npr. *VARČNI POPOTNIK*. Na telefonu je vsak podatek svoj celozaslonski diapozitiv, na računalniku mreža kartic. Leto šteje šele od dne, ko imata zgodovino obe banki, in to tudi pove (»Podatki od 16. avg.«); podatka, za katerega je premalo podatkov, ne pokaže.
- **Izvoz.** Katerikoli mesec kot CSV za Excel ali Numbers (slovensko: `;` in decimalna vejica; angleško: `,` in decimalna pika) ali kot poročilo za tiskanje (povzetek, kategorije, proračuni, naročnine, glavni trgovci in vse transakcije), ki ga v oknu za tiskanje shraniš kot PDF. Na strani *Sinhronizacija in pravila* in za prikazani mesec na *Transakcijah*. Številke se ujemajo s Pregledom in Proračuni.
- **Razdeljeni računi.** En račun iz trgovine lahko razdeliš med več kategorij.
- **Vračila prek Flika.** Ko ti prijatelj vrne denar, ga povežeš z originalnim stroškom in šteje le tvoj del.
- **Soglasje banke.** Dostop do banke velja 180 dni. NOMAD odšteva dni in te opozori dva tedna pred iztekom.
- **Dnevna rutina.** Ko teče, NOMAD vsako jutro ob 07:00 sinhronizira obe banki, naredi varnostno kopijo in ti lahko pošlje kratek povzetek na telefon.

## Na telefonu

Na telefonu NOMAD postane prava aplikacija: spodnja vrstica z zavihki, seznam transakcij po dnevih, filtri, spodnji listi in osvežitev s potegom navzdol. Dodaj ga na začetni zaslon iPhona in odpre se čez cel zaslon, s svojo ikono. Postavitev na računalniku ostane popolnoma enaka.

<p align="center">
  <img src="docs/screenshots/sl/phone.png" alt="NOMAD na iPhonu: pregled, seznam transakcij, podrobnosti transakcije in odstopanja" width="100%">
</p>

## Kako deluje

```mermaid
flowchart LR
    NLB[NLB] --> EB
    REV[Revolut] --> EB
    EB[Enable Banking<br/>PSD2 API] -->|dnevna sinhronizacija| RAW[(raw_transactions<br/>točni podatki banke)]
    CSV[Izvozi CSV<br/>starejša zgodovina] --> RAW
    RAW --> CLEAN[Čiščenje imen<br/>tvoja pravila<br/>povezovanje prenosov]
    CLEAN --> TX[(transactions)]
    TX --> AN[Analitika<br/>varno za porabo, naročnine,<br/>odstopanja, napoved]
    AN --> UI[Aplikacija NOMAD<br/>računalnik in telefon]
```

1. **Zbiranje.** Bančni podatki pridejo prek [Enable Banking](https://enablebanking.com), licenciranega ponudnika PSD2, ali iz izvozov CSV za starejšo zgodovino. Vsaka vrstica se shrani točno tako, kot jo je poslala banka.
2. **Čiščenje.** Imena trgovcev se poenotijo in primerjajo s tvojimi pravili (`SPAR LJUBLJANA 123` postane *Spar*, kategorija *Trgovina / Vsakdan*). Prenosi med tvojimi računi se povežejo. Ko spremeniš pravilo, se vsa zgodovina na novo zgradi iz surovih podatkov, ročni popravki pa ostanejo.
3. **Analiza.** Deterministična analitika izračuna, kar vidiš: varno za porabo, naročnine, odstopanja in napovedi.
4. **Prikaz.** En majhen strežniški proces streže tako API kot aplikacijo.

**Narejeno z:** Python, FastAPI, SQLite in NumPy na strežniku; React, TypeScript, Vite in Tailwind v brskalniku. Po želji Docker. Vmesnik je v slovenščini in angleščini: preklopiš s **SL / EN** v stranski vrstici, v listu *Več* na telefonu ali v nastavitvah.

## Hiter začetek: preizkus z demo podatki

NOMAD lahko vidiš v delovanju v približno dveh minutah, brez bančnega računa. Potrebuješ **Python 3.11+** in **Node.js 20+**.

```bash
git clone https://github.com/zanstarasinic/nomad.git
cd nomad
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
(cd frontend && npm install && npm run build)

.venv/bin/python scripts/seed_demo.py          # štirje meseci izmišljene porabe → ./demo/finance.db
DATA_DIR=./demo AUTO_SYNC_ENABLED=false PORT=8010 .venv/bin/python -m api
```

Odpri **http://localhost:8010**. Demo živi v svoji mapi `./demo` in se nikoli ne dotakne tvojih pravih podatkov. Ko končaš, mapo izbriši.

## Uporaba s tvojimi bankami

### 1. Namestitev

```bash
git clone https://github.com/zanstarasinic/nomad.git
cd nomad
cp .env.example .env
./scripts/run_local.sh            # ustvari .venv, namesti vse, zgradi aplikacijo, zažene na http://localhost:8000
```

Raje Docker? `docker compose up -d --build` naredi enako. Ob prvem zagonu NOMAD ustvari `./data/finance.db`.

### 2. Dostop do Enable Banking

1. Ustvari račun na [enablebanking.com](https://enablebanking.com) in ustvari aplikacijo. Za lastne račune zadošča način *Restricted production*.
2. Prenesi **zasebni ključ** aplikacije in ga shrani kot `./data/private.pem`.
3. V `.env` nastavi `EB_APP_ID` in `EB_REDIRECT_URL` (naslov za preusmeritev, ki si ga registriral; produkcijske aplikacije zahtevajo `https`).

### 3. Poveži vsako banko

```bash
.venv/bin/python -m ingestion.enable_banking connect nlb
.venv/bin/python -m ingestion.enable_banking connect revolut
```

Vsak ukaz izpiše povezavo do prijave v banko. Tam odobri dostop. Banka te nato preusmeri na tvoj naslov za preusmeritev. Pri naslovu `https` tam nič ne posluša, kar je v redu: skopiraj celoten naslov iz vrstice brskalnika in ga prilepi v terminal.

### 4. Naloži transakcije

```bash
.venv/bin/python -m ingestion.enable_banking sync
```

Ali pritisni **Sinhroniziraj** v aplikaciji (na telefonu: povleci pregled navzdol). Banke delijo le približno 90 dni zgodovine, zato starejše mesece uvozi iz izvozov CSV: v aplikaciji pod *Sinhronizacija in pravila → Uvoz CSV* ali

```bash
.venv/bin/python -m ingestion.csv_importer pot/do/izpiska.csv revolut    # ali: nlb
```

Dvakratni uvoz istega obdobja je varen: dvojniki med CSV in bančnimi podatki se prepoznajo.

### 5. Prilagodi si

- Nastavi **mesečno mejo porabe**, **cilj varčevanja** in pragove opozoril pod *Sinhronizacija in pravila → Nastavitve*.
- Razvrsti, kar je pristalo v *Ostalo*: rožnata značka na *Transakcijah* jih šteje. Plačilu spremeni kategorijo in tapni *Vedno kategoriziraj »trgovina« kot …*: pravilo se shrani, premaknejo se tudi pretekla plačila te trgovine (prej pokaže, koliko; ročno razvrščena ostanejo), *Razveljavi* pa vse vrne.

## Načini zagona

| Način | Ukaz | Dostopno z |
|---|---|---|
| **Vsakdanje, na tvojem računalniku** | `./scripts/run_local.sh` (po posodobitvi dodaj `--build`) | samo tega računalnika, http://localhost:8000 |
| **Docker, na tvojem računalniku** | `docker compose up -d --build` | samo tega računalnika, http://localhost:8000 |
| **Ves čas na majhnem strežniku** | Docker na evropskem VPS za [Tailscale](https://tailscale.com) | samo tvojih naprav, tudi iPhona |
| **Razvoj** | `.venv/bin/uvicorn api.main:app --reload` in `cd frontend && npm run dev` | http://localhost:5173 s takojšnjim osveževanjem |

Namestitev na strežnik korak za korakom (Hetzner, Tailscale, požarni zid, začetni zaslon iPhona, jutranja obvestila, varnostne kopije in obnova) je v **[deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md)** (v angleščini).

## Nastavitve okolja

Vse se nastavi v `.env` (kopiraj `.env.example`). Vsaka vrednost ima varno privzeto vrednost; večina izpolni le tri vrstice `EB_*`.

| Spremenljivka | Privzeto | Kaj naredi |
|---|---|---|
| `EB_APP_ID` | – | ID tvoje aplikacije Enable Banking |
| `EB_PRIVATE_KEY_PATH` | `./data/private.pem` | Zasebni ključ aplikacije |
| `EB_REDIRECT_URL` | `https://localhost:8080/callback` | Mora se ujemati z naslovom, registriranim pri aplikaciji |
| `DATA_DIR` | `./data` | Baza, ključ in varnostne kopije |
| `BIND_HOST` | `127.0.0.1` | Naslov, na katerem NOMAD posluša. Na strežniku: njegov Tailscale IP |
| `PORT` | `8000` | Vrata |
| `ALLOWED_HOSTS` | – | Dodatna imena gostitelja, npr. ime Tailscale MagicDNS |
| `AUTO_SYNC_ENABLED` | `true` | Dnevna sinhronizacija in varnostna kopija, dokler NOMAD teče |
| `AUTO_SYNC_HOUR` / `AUTO_SYNC_MINUTE` | `7` / `0` | Kdaj teče dnevno opravilo |
| `TZ` | `Europe/Ljubljana` | Časovni pas dnevnega opravila |
| `BACKUP_RETENTION_DAYS` | `14` | Kako dolgo se hranijo dnevne kopije (najnovejša vedno ostane) |
| `NTFY_URL` | – | Neobvezna tema [ntfy](https://ntfy.sh) za jutranji povzetek na telefonu |

Po spremembi `.env` NOMAD znova zaženi.

## Zasebnost in varnost

- **Tvoji podatki ostanejo pri tebi.** Transakcije, stanja in bančni ključ so v `./data` na tvojem računalniku ali strežniku. Edini povezavi navzven sta Enable Banking (za branje računov) in, če nastaviš `NTFY_URL`, strežnik za obvestila.
- **Izvozi vsebujejo prave podatke o denarju.** Datoteke CSV in shranjena poročila PDF ostanejo tam, kamor jih preneseš; NOMAD jih sam nikamor ne zapiše.
- **Nič zasebnega ne gre v repozitorij.** `.env`, `data/`, `*.pem`, `*.db` in datoteke CSV git prezre in se nikoli ne kopirajo v sliko Docker.
- **Brez prijave, zato ne sme biti javen.** NOMAD odgovarja samo na `127.0.0.1` ali na strežniku samo na naslovu Tailscale. Zavrne tudi neznana imena gostitelja in sprejema spremembe le s svojih strani. Na javnem strežniku ga nikoli ne veži na `0.0.0.0`: objavljena vrata Dockerja obidejo `ufw`.
- **Kopije hrani tudi drugje.** Banke delijo le nedavno zgodovino, zato starih transakcij ni mogoče znova prenesti. NOMAD hrani dnevne kopije v `data/backups`; občasno jih skopiraj drugam.
- **Obvestila lahko prebere strežnik ntfy.** Jutranji povzetek vsebuje znesek »varno za porabo« in nova odstopanja. Uporabi dolgo naključno temo ali svoj strežnik ntfy.

## Matematika za številkami

NOMAD nikoli ne ugiba. Vsaka številka je pravilo, ki ga lahko prebereš:

| Številka | Kako se izračuna |
|---|---|
| **Varno za porabo danes** | (stanja − računi, ki še zapadejo ta mesec − cilj varčevanja) ÷ preostali dnevi, vključno z današnjim |
| **Mesečna meja** | Šteje le *spremenljivo* porabo. Naročnine in stalni stroški so načrtovani posebej. |
| **Naročnina** | Vsaj 3 plačila v razmiku meseca ali četrtletja (2 pri letnih), zadnja tri se razlikujejo za manj kot 15 %. Podražitev je plačilo, ki je več kot 1 % nad prejšnjim. |
| **Nenavaden znesek** | Nad običajno mediano trgovca + max(2 × IQR, €15), primerjano samo s tvojimi prejšnjimi nakupi tam |
| **Val nakupov** | Bistveno več nakupov v kategoriji ta teden kot v običajnem tednu |
| **Tiho lezenje stroškov** | Zadnji 4 tedni proti vsem prejšnjim tednom kategorije, enostranski test Mann-Whitney U. Označeno le, če je p < 0,05 **in** vsaj +€25 na mesec. |
| **Napoved meseca** | 2.000 simuliranih preostankov meseca, vsak dan izbran iz tvoje porabe na isti dan v tednu. Pokaže verjetno območje in dan, ko bi prestopil mejo. *Kako je izračunano?* razloži korake. |
| **Arhetipi dni** | Razvrščanje K-Means tvojih dni po porabi, številu nakupov, vikendu in večernih nakupih |

## Razvoj

```bash
.venv/bin/pytest -q                      # testi strežnika: uvoz, povezovanje, razdelitve, analitika, API, pakiranje
cd frontend && npm run build             # preverjanje tipov in produkcijska gradnja
.venv/bin/python scripts/seed_demo.py    # sveža demo baza za preizkus sprememb vmesnika
```

<details>
<summary><b>Zgradba projekta</b></summary>

```
api/main.py                 aplikacija, vmesna programska oprema, usmerjevalniki; v produkciji streže zgrajeno aplikacijo
api/routers/                končne točke /api po področjih (pregled, transakcije, pravila …)
core/config.py              nastavitve iz .env, mapa ./data, dovoljeni gostitelji
core/database.py            shema, kategorije, začetna pravila, privzete nastavitve
core/records.py             branje vrstic bančnega API in CSV, odstranjevanje dvojnikov
core/cleaner.py             imena trgovcev, pravila, povezovanje prenosov, ponovna gradnja
core/adjustments.py         razdeljeni računi in povezave Flik
core/analytics.py           naročnine, odstopanja, varno za porabo, simulator
core/budgets.py             mesečni proračuni po kategorijah, predlogi
core/goals.py               cilji varčevanja: pologi, tempo, privarčevano ta mesec
core/review.py              leto v pregledu: letni podatki in arkadni rang
core/export.py              izvoz CSV in mesečno poročilo za tiskanje
core/datamining.py          napoved meseca, lezenje kategorij, zaporedja, arhetipi dni
core/insights.py            razlage odstopanj v preprostem jeziku
core/i18n.py                slovenščina in angleščina za besedila, ki jih piše strežnik
core/scheduler.py           dnevna sinhronizacija, varnostne kopije, jutranji povzetek
ingestion/enable_banking.py odjemalec Enable Banking: povezava in sinhronizacija
ingestion/csv_importer.py   uvoz CSV iz Revoluta in NLB
frontend/                   aplikacija React + TypeScript + Vite + Tailwind (računalnik in telefon)
scripts/                    run_local.sh, seed_demo.py, generate_icons.py
deploy/DEPLOYMENT.md        zagon lokalno in ves čas na strežniku
docs/screenshots/           slike za README (demo podatki), en/ in sl/
tests/                      testi pytest
```
</details>

Zapiski o oblikovanju so v [DESIGN.md](DESIGN.md), odločitve o izdelku v [PRODUCT.md](PRODUCT.md), pravila za razvijalce pa v [CLAUDE.md](CLAUDE.md) (vse v angleščini).

## Odpravljanje težav

<details>
<summary><b>»NOMAD ni dosegljiv« v brskalniku</b></summary>

Strežnik ne teče. Zaženi ga z `./scripts/run_local.sh` (ali `docker compose up -d`) in osveži stran.
</details>

<details>
<summary><b>Sinhronizacija banke ne uspe</b></summary>

Najpogosteje je poteklo 180-dnevno soglasje. Stranska vrstica (na telefonu: *Več*) kaže preostale dni. Znova se poveži z `python -m ingestion.enable_banking connect nlb` ali `revolut` in ponovno sinhroniziraj.
</details>

<details>
<summary><b>Zaznana je naročnina, ki to ni</b></summary>

V *Pregled → Prihaja* pritisni ikono očesa ob njej in potrdi. Ne šteje več med obveznosti; pretekla plačila ostanejo, kot so. Skrite so naštete pod *Skrite naročnine* (v *Prihaja* in na strani *Naročnine*), kjer jih *Vrni med obveznosti* vrne.
</details>

<details>
<summary><b>Spremembe se po posodobitvi ne pokažejo</b></summary>

Znova zgradi aplikacijo: `./scripts/run_local.sh --build` ali `docker compose up -d --build`. Na iPhonu aplikacijo z začetnega zaslona popolnoma zapri in jo znova odpri.
</details>

## Licenca

[MIT](LICENSE): uporabljaj, spreminjaj in deli prosto. NOMAD je na voljo takšen, kot je, brez jamstva; ni finančni nasvet, za svoje bančne podatke in dostope pa odgovarjaš sam.

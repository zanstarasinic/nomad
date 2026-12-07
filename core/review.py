"""Year in review: one year's recap like an arcade score screen. Reuses the analytics definitions, adds none.

Range = the calendar year, clipped to `common_start_date` (earlier days would miss an account) and to today.
Spending = `analytics.category_totals` (as Overview and budgets), income = `analytics.income_total` (as cash flow),
day/weekday/hour stats = variable spending without P2P (as data mining), month vs limit = variable spending (as the HP bar).
A stat is left out when there is too little data for it. Captions are written here, in the request's language.
"""
import re
from collections import Counter, defaultdict
from datetime import date, timedelta

from core import analytics, budgets, goals
from core.database import P2P, get_setting
from core.datamining import DAYS_EN, DAYS_SL, common_start_date
from core.i18n import cat, eur, lang, num, t

MONTHS_SL = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "avg.", "sept.", "okt.", "nov.", "dec."]
MONTHS_SL_FULL = ["januar", "februar", "marec", "april", "maj", "junij", "julij", "avgust", "september", "oktober", "november", "december"]
MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
MONTHS_EN_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
# Not a shop you "visit": cash, fees, money to friends, income.
NOT_MERCHANT = {P2P, "Gotovina", "Bančni stroški", "Prihodki"}
COFFEE = re.compile(r"KAV|CAF|COFFEE|KAFE|ESPRESSO|STARBUCKS", re.I)
DAYS_PER_MONTH = 30.4375
MIN_CHANGE_EUR = 20


def _d(d: date) -> str:
    return f"{d.day} {MONTHS_EN[d.month - 1]}" if lang() == "en" else f"{d.day}. {MONTHS_SL[d.month - 1]}"


def _month(m: int) -> str:
    return MONTHS_EN_FULL[m - 1] if lang() == "en" else MONTHS_SL_FULL[m - 1]


def _n(n: int, sl: tuple[str, str, str, str], en: tuple[str, str]) -> str:
    """'84 obiskov' / '84 visits' with Slovenian plural forms (1, 2, 3–4, 5+)."""
    if lang() == "en":
        return f"{n} {en[0] if n == 1 else en[1]}"
    m = n % 100
    return f"{n} {sl[0] if m == 1 else sl[1] if m == 2 else sl[2] if m in (3, 4) else sl[3]}"


DAYS = (("dan", "dneva", "dnevi", "dni"), ("day", "days"))
VISITS = (("obisk", "obiska", "obiski", "obiskov"), ("visit", "visits"))
PURCHASES = (("nakup", "nakupa", "nakupi", "nakupov"), ("purchase", "purchases"))


def years(conn) -> list[int]:
    """Years with data since all accounts have history, newest first."""
    start = common_start_date(conn)
    if not start:
        return []
    rows = conn.execute("SELECT DISTINCT substr(timestamp, 1, 4) AS y FROM transactions WHERE substr(timestamp, 1, 10) >= ?", (start.isoformat(),))
    return sorted((int(r["y"]) for r in rows), reverse=True)


def _previous(start: date, end: date, aligned: date):
    """The same days a year earlier, else the equally long span right before; only when every account had data then."""
    try:
        a, b = start.replace(year=start.year - 1), end.replace(year=end.year - 1)
    except ValueError:   # 29 Feb
        a, b = start - timedelta(days=365), end - timedelta(days=365)
    if a >= aligned:
        return a, b, True
    n = (end - start).days + 1
    a, b = start - timedelta(days=n), start - timedelta(days=1)
    return (a, b, False) if a >= aligned else None


def _streak(daily: dict, start: date, end: date):
    best, run, run_from, best_from = 0, 0, start, start
    d = start
    while d <= end:
        if daily.get(d, 0) > 0:
            run = 0
        else:
            if run == 0:
                run_from = d
            run += 1
            if run > best:
                best, best_from = run, run_from
        d += timedelta(days=1)
    return best, best_from


def stat(key, label, value, unit, caption, **extra) -> dict:
    return {"key": key, "label": label, "value": value, "unit": unit, "caption": caption, **extra}


def rank(s: dict) -> dict:
    """First rule that matches wins (the list and order are documented in CLAUDE.md)."""
    rules = [
        ("saver", s["save_rate"] is not None and s["save_rate"] >= 20, ("VARČNI POPOTNIK", "THRIFTY NOMAD"),
         (f"Prihranjenih {num(s['save_rate'] or 0, 0)} % prihodkov.", f"{num(s['save_rate'] or 0, 0)}% of income saved.")),
        ("coffee", bool(s["top_visits"] and COFFEE.search(s["top_visits"])), ("KAVNI MOJSTER", "COFFEE MASTER"),
         (f"Največ obiskov: {s['top_visits']}.", f"Most visits: {s['top_visits']}.")),
        ("limit", s["months"] >= 3 and s["within"] >= s["months"] * 0.75, ("ČUVAJ MEJE", "LIMIT KEEPER"),
         (f"{s['within']} od {s['months']} mesecev pod mejo.", f"{s['within']} of {s['months']} months under the limit.")),
        ("pause", s["streak"] >= 7, ("MOJSTER PREMORA", "PAUSE MASTER"),
         (f"{_n(s['streak'], *DAYS)} zapored brez porabe.", f"{_n(s['streak'], *DAYS)} in a row without spending.")),
        ("gourmet", s["top_cat"] in ("Hrana zunaj", "Dostava"), ("GURMAN", "GOURMET"),
         (f"Največ gre za {cat(s['top_cat'] or '')}.", f"Most goes to {cat(s['top_cat'] or '')}.")),
        ("athlete", s["top_cat"] in ("Šport / Dodatki", "Najem športa"), ("ŠPORTNIK", "ATHLETE"),
         (f"Največ gre za {cat(s['top_cat'] or '')}.", f"Most goes to {cat(s['top_cat'] or '')}.")),
        ("explorer", True, ("RAZISKOVALEC", "EXPLORER"), ("Leto raziskovanja lastnih številk.", "A year of exploring your own numbers.")),
    ]
    key, _, title, why = next(r for r in rules if r[1])
    return {"key": key, "title": t(*title), "why": t(*why)}


def default_year(have: list[int], today: date, aligned: date | None) -> int:
    """This year once it has four weeks of data; before that (early January) last year, the review people expect."""
    if today.year in have:
        fresh = (today - max(date(today.year, 1, 1), aligned or today)).days < 28
        return today.year - 1 if fresh and today.year - 1 in have else today.year
    return have[0] if have else today.year


def year_review(conn, year: int | None = None, today: date | None = None) -> dict:
    today = today or date.today()
    have = years(conn)
    year = year or default_year(have, today, common_start_date(conn))
    out = {"year": year, "years": have, "from": None, "to": None, "days": 0, "months": 0.0, "partial": False,
           "coverage": "", "stats": [], "rank": None, "summary": None}
    aligned = common_start_date(conn)
    start, end = max(date(year, 1, 1), aligned or date.max), min(date(year, 12, 31), today)
    if not aligned or start > end:
        out["coverage"] = t(f"Za leto {year} ni podatkov iz vseh računov.", f"No data from all accounts for {year}.")
        return out
    days = (end - start).days + 1
    months = days / DAYS_PER_MONTH
    partial = start > date(year, 1, 1) or end < date(year, 12, 31)
    out.update({"from": start.isoformat(), "to": end.isoformat(), "days": days, "months": round(months, 1), "partial": partial})
    out["coverage"] = (t(f"Podatki od {_d(start)} do {_d(end)}", f"Data from {_d(start)} to {_d(end)}") if partial
                       else t("Celo leto podatkov", "A full year of data")) + f" · {_n(days, *DAYS)}"

    totals = analytics.category_totals(conn, start, end)
    spent = round(sum(totals.values()), 2)
    if spent <= 0:
        out["coverage"] += t(" · brez porabe", " · no spending")
        return out
    income = round(analytics.income_total(conn, start, end), 2)
    net = round(income - spent, 2)
    saved = round(sum(m["amount"] for m in goals.savings_moves(conn, end, start)), 2)
    rate = round(net / income * 100, 1) if income > 0 else None
    S = []
    S.append(stat("spent", t("Porabljeno", "Spent"), spent, "eur",
                  (t(f"Vsa poraba v {num(months)} mesecih, brez prenosov med svojimi računi.", f"All spending over {num(months)} months, own transfers left out.") if months >= 1
                   else t(f"Vsa poraba v obdobju ({_n(days, *DAYS)}), brez prenosov med svojimi računi.", f"All spending over {_n(days, *DAYS)}, own transfers left out."))))
    if income > 0:
        S.append(stat("income", t("Prihodki", "Income"), income, "eur",
                      t("Vsi prilivi brez prenosov med svojimi računi; povezani Fliki zmanjšajo strošek.", "All money in, own transfers left out; linked Fliks lower the expense instead.")))
        tail = t(f" Od tega {eur(saved, 0)} na Trading 212.", f" {eur(saved, 0)} of it went to Trading 212.") if saved > 0 else ""
        S.append(stat("net", t("Prihranjeno", "Saved") if net >= 0 else t("Primanjkljaj", "Shortfall"), net, "eur",
                      (t(f"{num(rate, 0)} % prihodkov je ostalo.", f"{num(rate, 0)}% of income stayed.") + tail) if net >= 0
                      else t("Porabljeno je bilo več, kot je prišlo; razlika gre iz prihrankov.", "More went out than came in; the gap came from savings."),
                      savings_transfers=saved, rate=rate))
    if months >= 1:
        S.append(stat("per_month", t("Na mesec", "Per month"), round(spent / months, 2), "eur",
                      t("Povprečna poraba na mesec (30,4 dni).", "Average spending per month (30.4 days).")))

    top = sorted(((c, v) for c, v in totals.items() if v > 0), key=lambda x: (-x[1], x[0]))[:5]
    S.append(stat("categories", t("Top kategorije", "Top categories"), round(top[0][1], 2), "eur",
                  t(f"{cat(top[0][0])}: {num(top[0][1] / spent * 100, 0)} % vse porabe.", f"{cat(top[0][0])} leads with {num(top[0][1] / spent * 100, 0)}% of all spending."),
                  name=cat(top[0][0]), items=[{"category": c, "total": round(v, 2), "pct": round(v / spent * 100, 1)} for c, v in top]))
    prev = _previous(start, end, aligned)
    if prev:
        before = analytics.category_totals(conn, prev[0], prev[1])
        c = max(set(totals) | set(before), key=lambda c: (abs(totals[c] - before[c]), c))
        delta = round(totals[c] - before[c], 2)
        if abs(delta) >= MIN_CHANGE_EUR:
            pct = round(delta / before[c] * 100) if before[c] else None
            when = t("kot v enakem obdobju lani", "than the same days last year") if prev[2] else t(f"kot v prejšnjih {days} dneh", f"than the {days} days before")
            S.append(stat("change", t("Največja sprememba", "Biggest change"), delta, "eur",
                          t(f"{cat(c)}: {'več' if delta > 0 else 'manj'} {when}", f"{cat(c)}: {'more' if delta > 0 else 'less'} {when}") + (f" ({'+' if pct > 0 else '−'}{abs(pct)} %)" if pct is not None else "") + ".",
                          name=cat(c), before=round(before[c], 2)))

    out_rows = analytics._outflows(conn, start, end)
    shops = [x for x in out_rows if x["category"] not in NOT_MERCHANT]
    money, visits = defaultdict(float), Counter()
    for x in shops:
        money[x["merchant_clean"]] += x["spend"]; visits[x["merchant_clean"]] += 1
    top_visits = None
    if shops:
        m = min(money, key=lambda k: (-money[k], k))
        S.append(stat("merchant_money", t("Največ denarja", "Most money"), round(money[m], 2), "eur",
                      t(f"Več kot pri katerem koli drugem trgovcu; {_n(visits[m], *VISITS)}.", f"More than at any other merchant; {_n(visits[m], *VISITS)}."), name=m))
        top_visits = min(visits, key=lambda k: (-visits[k], k))
        if visits[top_visits] < 3:   # the coffee rank and the score row need a real habit, like the slide
            top_visits = None
        if top_visits:
            S.append(stat("merchant_visits", t("Najzvestejši", "Most loyal"), visits[top_visits], "count",
                          t(f"{_n(visits[top_visits], *VISITS)}, skupaj {eur(money[top_visits], 0)}.", f"{_n(visits[top_visits], *VISITS)}, {eur(money[top_visits], 0)} in total."),
                          name=top_visits))
        big = max(shops, key=lambda x: (x["spend"], x["timestamp"]))
        S.append(stat("biggest", t("Največji nakup", "Biggest purchase"), round(big["spend"], 2), "eur",
                      f"{_d(big['date'])} · {cat(big['category'])}.", name=big["merchant_clean"]))

    variable = analytics._variable(conn, start, end)
    daily, count = defaultdict(float), Counter()
    for x, c, s in analytics._parts(conn, variable):
        if c != P2P and s > 0:
            daily[x["date"]] += s
    for x in variable:
        if x["category"] != P2P:
            count[x["date"]] += 1
    if daily:
        d = max(daily, key=lambda k: (daily[k], k))
        S.append(stat("day", t("Najdražji dan", "Most expensive day"), round(daily[d], 2), "eur",
                      t(f"{_d(d)} ({DAYS_SL[d.weekday()].lower()}), {_n(count[d], *PURCHASES)}. Brez naročnin.", f"{DAYS_EN[d.weekday()]} {_d(d)}, {_n(count[d], *PURCHASES)}. Bills left out."), date=d.isoformat()))
    streak, streak_from = _streak(daily, start, end)
    if streak >= 2:
        S.append(stat("streak", t("Brez porabe", "No-spend streak"), streak, "days",
                      t(f"Najdaljši niz dni brez nakupov: {_d(streak_from)}–{_d(streak_from + timedelta(days=streak - 1))}; naročnine ga ne prekinejo.",
                        f"Longest run of days without purchases: {_d(streak_from)}–{_d(streak_from + timedelta(days=streak - 1))}. Bills don't break it.")))
    if days >= 28:
        seen = Counter((start + timedelta(days=i)).weekday() for i in range(days))
        by = defaultdict(float)
        for k, v in daily.items():
            by[k.weekday()] += v
        w = max(range(7), key=lambda i: (by[i] / seen[i], -i))
        S.append(stat("weekday", t("Najdražji dan v tednu", "Busiest weekday"), round(by[w] / seen[w], 2), "eur",
                      t("V povprečju toliko na ta dan v tednu.", f"On an average {DAYS_EN[w]}."), name=t(DAYS_SL[w], DAYS_EN[w]), weekday=w))
    hours = Counter(analytics._paid_hour(conn, x) for x in variable if x["has_exact_time"] == 1 and x["category"] != P2P)
    if sum(hours.values()) >= 20:
        h = max(hours, key=lambda k: (hours[k], -k))
        S.append(stat("hour", t("Tipična ura", "Typical hour"), h, "hour",
                      t(f"{num(hours[h] / sum(hours.values()) * 100, 0)} % nakupov z natančnim časom (Revolut) je med {h}.00 in {h + 1}.00.",
                        f"{num(hours[h] / sum(hours.values()) * 100, 0)}% of purchases with an exact time (Revolut) happen between {h}:00 and {h + 1}:00.")))

    subs = analytics.detect_subscriptions(conn, end, include_inactive=True)
    names = {x["merchant_clean"] for x in subs}
    charges = defaultdict(list)
    for x in analytics._outflows(conn, end=end):
        if x["merchant_clean"] in names and x["effective_amount"] < -0.50 and x["category"] != P2P:
            charges[x["merchant_clean"]].append(x)
    paid = {m: sum(x["spend"] for x in cs if x["date"] >= start) for m, cs in charges.items()}
    paid = {m: v for m, v in paid.items() if v > 0}
    rises = [{"merchant": m, "from": round(a["spend"], 2), "to": round(b["spend"], 2), "date": b["timestamp"][:10]}
             for m, cs in sorted(charges.items()) for a, b in zip(cs, cs[1:]) if b["date"] >= start and b["spend"] > a["spend"] * 1.01]
    if paid:
        rise = t(f" Podražitve: {', '.join(dict.fromkeys(r['merchant'] for r in rises))}.", f" Price rises: {', '.join(dict.fromkeys(r['merchant'] for r in rises))}.") if rises else t(" Brez podražitev.", " No price rises.")
        S.append(stat("subscriptions", t("Naročnine", "Subscriptions"), round(sum(paid.values()), 2), "eur",
                      t("Plačano za ", "Paid for ") + _n(len(paid), ("naročnino", "naročnini", "naročnine", "naročnin"), ("subscription", "subscriptions")) + t(" v tem obdobju.", " in this period.") + rise,
                      count=len(paid), rises=rises))

    limit = get_setting(conn, "monthly_variable_target")
    per_month = defaultdict(float)
    for x in variable:
        per_month[x["date"].month] += x["spend"]
    full = [m for m in range(1, 13) if date(year, m, 1) >= start and analytics.month_bounds(f"{year}-{m:02d}")[1] < today and analytics.month_bounds(f"{year}-{m:02d}")[1] <= end]
    within = sum(per_month[m] <= limit for m in full)
    if len(full) >= 2:
        best, worst = min(full, key=lambda m: (per_month[m], m)), max(full, key=lambda m: (per_month[m], -m))
        S.append(stat("best_month", t("Najboljši mesec", "Best month"), round(per_month[best], 2), "eur",
                      t(f"{eur(limit - per_month[best], 0)} pod mejo {eur(limit, 0)}." if per_month[best] <= limit else f"Najnižja spremenljiva poraba, {eur(per_month[best] - limit, 0)} čez mejo {eur(limit, 0)}.",
                        f"{eur(limit - per_month[best], 0)} under the {eur(limit, 0)} limit." if per_month[best] <= limit else f"The lowest variable spending, {eur(per_month[best] - limit, 0)} over the {eur(limit, 0)} limit."), name=_month(best).capitalize()))
        S.append(stat("worst_month", t("Najtežji mesec", "Toughest month"), round(per_month[worst], 2), "eur",
                      t(f"Največja spremenljiva poraba, {eur(per_month[worst] - limit, 0)} čez mejo {eur(limit, 0)}." if per_month[worst] > limit else "Največja spremenljiva poraba, a še pod mejo.",
                        f"The highest variable spending, {eur(per_month[worst] - limit, 0)} over the {eur(limit, 0)} limit." if per_month[worst] > limit else "The highest variable spending, still under the limit."), name=_month(worst).capitalize()))
        S.append(stat("within", t("Meseci pod mejo", "Months under the limit"), within, "count",
                      t(f"{within} od {len(full)} celih mesecev pod mejo {eur(limit, 0)} (spremenljiva poraba).", f"{within} of {len(full)} complete months under the {eur(limit, 0)} limit (variable spending)."), of=len(full)))

    plan = budgets.budgets(conn)
    if plan and full:
        by_month = defaultdict(lambda: defaultdict(float))   # = category_totals per month, from one pass over the year
        for x, c, s in analytics._parts(conn, out_rows):
            by_month[x["date"].month][c] += s
        kept = sum(by_month[m][c] <= v for m in full for c, v in plan.items())
        S.append(stat("budgets", t("Proračuni ujeti", "Budgets kept"), kept, "count",
                      t(f"{kept} od {len(full) * len(plan)} mesečnih proračunov (današnje meje, celi meseci).", f"{kept} of {len(full) * len(plan)} monthly budgets (today's limits, complete months)."), of=len(full) * len(plan)))
    gs, y = goals.load(conn), str(year)
    deposits = round(sum(d["amount"] for g in gs for d in g["deposits"] if d["date"][:4] == y), 2)
    reached = []
    for g in gs:
        run = 0.0
        for d in sorted(g["deposits"], key=lambda d: (d["date"], d["id"])):
            run += d["amount"]
            if run >= g["target"]:
                if d["date"][:4] == y:
                    reached.append(g["name"])
                break
    if deposits or reached:
        S.append(stat("goals", t("Cilji", "Goals"), deposits, "eur",
                      t(f"Vplačano v cilje. Doseženi: {', '.join(reached)}." if reached else "Vplačano v cilje v tem letu.",
                        f"Put into goals. Reached: {', '.join(reached)}." if reached else "Put into goals this year."), count=len(reached)))

    top_cat = top[0][0]
    out["stats"] = S
    out["rank"] = rank({"save_rate": rate, "top_visits": top_visits, "months": len(full), "within": within, "streak": streak, "top_cat": top_cat}) if days >= 28 else None
    out["summary"] = {"spent": spent, "income": income, "net": net, "top_category": cat(top_cat), "top_merchant": top_visits,
                      "purchases": len(shops)}
    return out

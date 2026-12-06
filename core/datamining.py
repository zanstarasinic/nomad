"""Statistical data mining on the owner's spending: forecast, drift, sequences, day types.

Deterministic (fixed seeds), NumPy only. Works on variable outflows (subscriptions excluded),
`effective_amount`, splits expanded to their categories, internal transfers and P2P / Flik left out.

Multi-account history is aligned: NLB history starts later than Revolut's (bank APIs give ~90 days,
Revolut also has a CSV import), so time-series baselines start at `common_start_date`, the latest
first-transaction date across accounts. Days before it would otherwise count as €0 NLB spending.
"""
import calendar
import math
from collections import defaultdict
from datetime import date, datetime, timedelta
from itertools import combinations

import numpy as np

from core.analytics import _paid_at, _parts, _variable, month_bounds
from core.database import P2P, get_setting
from core.i18n import cat as cat_label, eur, num, t as tr

DAYS_SL = ["Ponedeljek", "Torek", "Sreda", "Četrtek", "Petek", "Sobota", "Nedelja"]
DAYS_ON = ["v ponedeljek", "v torek", "v sredo", "v četrtek", "v petek", "v soboto", "v nedeljo"]
DAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
WEEKS_PER_MONTH = 4.333
EVENING_HOUR = 18
BIG_PURCHASE = 35.0


def common_start_date(conn) -> date | None:
    """Latest first-transaction date across accounts that have data."""
    rows = conn.execute("SELECT source, MIN(substr(timestamp, 1, 10)) AS first FROM transactions GROUP BY source").fetchall()
    return max(date.fromisoformat(r["first"]) for r in rows) if rows else None


def _spend_parts(conn, start=None, end=None):
    """(tx, category, spend) for variable outflows, splits expanded, P2P left out."""
    return [(t, c, s) for t, c, s in _parts(conn, _variable(conn, start, end)) if c != P2P and s > 0]


def _daily(conn, start: date, end: date) -> dict[date, float]:
    out = defaultdict(float)
    for t, _, s in _spend_parts(conn, start, end):
        out[t["date"]] += s
    return out


def _span(start: date, end: date):
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


# --- A: Monte Carlo month-end forecast -------------------------------------------------

def run_monte_carlo_burn_rate(conn, month_str: str, n_sims: int = 2000, seed: int = 42, today: date | None = None) -> dict:
    today = today or date.today()
    first, last = month_bounds(month_str)
    target = get_setting(conn, "monthly_variable_target")
    base = {"month": month_str, "days_in_month": last.day, "monthly_variable_target": target}
    if today >= last:   # the month is over: nothing to forecast
        actual = sum(_daily(conn, first, last).values())
        return {**base, "today_day": last.day, "actual_mtd": round(actual, 2), "prob_within_target": 100.0 if actual <= target else 0.0,
                "projected_median_end": round(actual, 2), "projected_p90_end": round(actual, 2), "history_days": 0, "forecast_series": []}

    as_of = today if today >= first else first - timedelta(days=1)
    actual = sum(_daily(conn, first, as_of).values()) if today >= first else 0.0
    common = common_start_date(conn)
    yesterday = today - timedelta(days=1)
    start = max(common or yesterday, today - timedelta(days=180))
    daily = _daily(conn, start, yesterday)
    buckets, dates = defaultdict(list), defaultdict(list)
    for d in _span(start, yesterday):              # zero-spend days are kept on purpose
        buckets[d.weekday()].append(daily.get(d, 0.0))
        dates[d.weekday()].append(d)
    future = _span(as_of + timedelta(days=1), last)
    history_days = max((yesterday - start).days + 1, 0)
    if history_days < 14 or not all(buckets[d.weekday()] for d in future):
        return {**base, "today_day": max((as_of - first).days + 1, 0), "actual_mtd": round(actual, 2), "prob_within_target": None,
                "projected_median_end": None, "projected_p90_end": None, "history_days": history_days, "forecast_series": []}

    rng = np.random.default_rng(seed)
    picks = np.column_stack([rng.integers(len(buckets[d.weekday()]), size=n_sims) for d in future])   # which past day
    draws = np.column_stack([np.array(buckets[d.weekday()])[picks[:, i]] for i, d in enumerate(future)])
    paths = actual + np.cumsum(draws, axis=1)
    q = np.percentile(paths, [10, 25, 50, 75, 90], axis=0)
    series = [{"day": as_of.day if as_of >= first else 0, **{k: round(actual, 2) for k in ("p10", "p25", "p50", "p75", "p90")}}]
    series += [{"day": d.day, "p10": round(float(q[0, i]), 2), "p25": round(float(q[1, i]), 2), "p50": round(float(q[2, i]), 2),
                "p75": round(float(q[3, i]), 2), "p90": round(float(q[4, i]), 2)} for i, d in enumerate(future)]
    end = paths[:, -1]
    return {**base, "today_day": max((as_of - first).days + 1, 0), "actual_mtd": round(actual, 2),
            "prob_within_target": round(float(np.mean(end <= target + 1e-9) * 100), 1),
            "projected_median_end": round(float(np.median(end)), 2), "projected_p90_end": round(float(np.percentile(end, 90)), 2),
            "history_days": history_days, "forecast_series": series,
            "explain": _explain_forecast(buckets, dates, future, picks, draws, end, target, start, yesterday)}


def _explain_forecast(buckets, dates, future, picks, draws, end, target, start, yesterday) -> dict:
    """The pieces behind the forecast, for a plain step-by-step view."""
    weekdays = [{"weekday": wd, "days": len(v), "zero_days": sum(1 for x in v if x == 0), "average": round(float(np.mean(v)), 2) if v else 0.0,
                 "max": round(max(v), 2) if v else 0.0} for wd, v in sorted(buckets.items())]
    sim = int(np.argsort(end)[len(end) // 2])     # one simulated month that ends in the middle
    example = [{"date": d.isoformat(), "from": dates[d.weekday()][int(picks[sim, i])].isoformat(), "amount": round(float(draws[sim, i]), 2)}
               for i, d in enumerate(future)]
    counts, edges = np.histogram(end, bins=24)
    return {"history_from": start.isoformat(), "history_to": yesterday.isoformat(), "weekdays": weekdays,
            "example": example, "example_end": round(float(end[sim]), 2), "sims": int(len(end)),
            "within": int(np.sum(end <= target + 1e-9)),
            "histogram": [{"from": round(float(edges[i]), 2), "to": round(float(edges[i + 1]), 2), "count": int(c)} for i, c in enumerate(counts)]}


# --- B: category drift (Mann-Whitney U) ------------------------------------------------

def _ranks(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=lambda i: values[i])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2 + 1   # midrank for ties
        i = j + 1
    return ranks


def mann_whitney_greater(x: list[float], y: list[float]) -> tuple[float, float]:
    """One-sided Mann-Whitney U: is x stochastically greater than y? Returns (U_x, p).

    Exact permutation p-value over midranks (handles ties) when the number of splits is small,
    otherwise the normal approximation with tie and continuity correction.
    """
    n1, n2 = len(x), len(y)
    if not n1 or not n2:
        return 0.0, 1.0
    ranks = _ranks(list(x) + list(y))
    r1 = sum(ranks[:n1])
    u = r1 - n1 * (n1 + 1) / 2
    n = n1 + n2
    if math.comb(n, n1) <= 200_000:
        hits = total = 0
        for idx in combinations(range(n), n1):
            total += 1
            if sum(ranks[i] for i in idx) >= r1 - 1e-9:
                hits += 1
        return u, hits / total
    counts = defaultdict(int)
    for r in ranks:
        counts[r] += 1
    ties = sum(t ** 3 - t for t in counts.values())
    sigma = math.sqrt(n1 * n2 / 12 * ((n + 1) - ties / (n * (n - 1))))
    if sigma == 0:
        return u, 1.0
    z = (u - n1 * n2 / 2 - 0.5) / sigma
    return u, 0.5 * math.erfc(z / math.sqrt(2))


def detect_category_drift(conn, min_monthly_eur: float | None = None, today: date | None = None) -> list[dict]:
    today = today or date.today()
    if min_monthly_eur is None:
        min_monthly_eur = get_setting(conn, "category_drift_min_eur")
    common = common_start_date(conn)
    if not common:
        return []
    first_monday = common + timedelta(days=(7 - common.weekday()) % 7)
    last_sunday = today - timedelta(days=today.weekday() + 1)
    weeks = []
    w = first_monday
    while w + timedelta(days=6) <= last_sunday:
        weeks.append(w)
        w += timedelta(weeks=1)
    if len(weeks) < 8:   # 4 recent + at least 4 baseline
        return []
    totals = defaultdict(lambda: defaultdict(float))
    for t, c, s in _spend_parts(conn, weeks[0], last_sunday):
        totals[c][t["date"] - timedelta(days=t["date"].weekday())] += s
    recent_w, base_w = weeks[-4:], weeks[:-4]
    out = []
    for cat, by_week in totals.items():
        recent = [by_week.get(w, 0.0) for w in recent_w]
        base = [by_week.get(w, 0.0) for w in base_w]
        recent_m, base_m = float(np.mean(recent)) * WEEKS_PER_MONTH, float(np.mean(base)) * WEEKS_PER_MONTH
        delta = recent_m - base_m
        if delta < min_monthly_eur:
            continue
        _, p = mann_whitney_greater(recent, base)
        if p >= 0.05:
            continue
        pct = round(delta / base_m * 100, 1) if base_m > 0 else None
        out.append({"category": cat, "baseline_monthly_avg": round(base_m, 2), "recent_monthly_avg": round(recent_m, 2),
                    "monthly_delta_eur": round(delta, 2), "pct_increase": pct, "p_value": round(p, 4),
                    "recent_weeks": [round(v, 2) for v in recent], "baseline_weeks": [round(v, 2) for v in base],
                    "recent_from": recent_w[0].isoformat(), "baseline_from": base_w[0].isoformat(),
                    "reason": tr(f"Trend navzgor: +{eur(delta)} / mesec v zadnjih 4 tednih glede na izhodišče ({eur(base_m, 0)} → {eur(recent_m, 0)} na mesec).",
                                f"Trending up: +{eur(delta)} / month over the last 4 weeks compared with the baseline ({eur(base_m, 0)} → {eur(recent_m, 0)} a month).")})
    return sorted(out, key=lambda r: -r["monthly_delta_eur"])


# --- C: sequential patterns ------------------------------------------------------------

def _tag_label(tag: str) -> str:
    kind, value = tag.split(":", 1)
    if kind == "CAT":
        return tr(f"nakupu v kategoriji {cat_label(value)}", f"a purchase in {cat_label(value)}")
    if kind == "DAY":
        i = DAYS_SL.index(value)
        return tr(f"nakupu {DAYS_ON[i]}", f"a purchase on {DAYS_EN[i]}")
    if kind == "TIME":
        return tr(f"večernem nakupu (po {EVENING_HOUR}. uri)", f"an evening purchase (after {EVENING_HOUR}:00)")
    return tr(f"večjem nakupu (nad {eur(BIG_PURCHASE, 0)})", f"a bigger purchase (over {eur(BIG_PURCHASE, 0)})")


def _events(conn, start=None, end=None):
    """One event per variable transaction: when it was paid and its behavioural tags."""
    by_tx = {}
    for t, c, s in _spend_parts(conn, start, end):
        e = by_tx.get(t["id"])
        if not e:
            exact = t["has_exact_time"] == 1
            when = _paid_at(conn, t) if exact else datetime.combine(t["date"], datetime.min.time())
            e = by_tx[t["id"]] = {"id": t["id"], "when": when, "exact": exact, "spend": 0.0, "tags": {f"DAY:{DAYS_SL[when.weekday()]}"}}
            if exact and when.hour >= EVENING_HOUR:
                e["tags"].add("TIME:Večerni nakup")
        e["tags"].add(f"CAT:{c}")
        e["spend"] += s
    events = sorted(by_tx.values(), key=lambda e: (e["when"], e["id"]))
    for e in events:
        if e["spend"] > BIG_PURCHASE:
            e["tags"].add("SIZE:Večji nakup")
    return events


def _follows(a, b) -> bool:
    """b happens after a within the 48-hour window (date-only rows: 1–2 calendar days later)."""
    if a["exact"] and b["exact"]:
        return timedelta(hours=2) <= b["when"] - a["when"] <= timedelta(hours=48)
    return 1 <= (b["when"].date() - a["when"].date()).days <= 2


def mine_sequential_patterns(conn, min_support: int = 5, min_confidence: float = 0.50, min_lift: float = 1.8, top: int = 5) -> list[dict]:
    events = _events(conn)
    if len(events) < 10:
        return []
    # for each event, the set of category tags that follow it within the window
    after = []
    for i, a in enumerate(events):
        nxt = set()
        for b in events[i + 1:]:
            if (b["when"].date() - a["when"].date()).days > 2:
                break
            if _follows(a, b):
                nxt |= {t for t in b["tags"] if t.startswith("CAT:")}
        after.append(nxt)
    n = len(events)
    base_p = defaultdict(int)
    for nxt in after:
        for t in nxt:
            base_p[t] += 1
    antecedents = defaultdict(list)
    for i, e in enumerate(events):
        for t in e["tags"]:
            antecedents[t].append(i)
    rules = []
    for a_tag, idx in antecedents.items():
        hits = defaultdict(int)
        for i in idx:
            for b in after[i]:
                hits[b] += 1
        for b_tag, support in hits.items():
            if b_tag == a_tag or support < min_support:
                continue
            conf = support / len(idx)
            lift = conf / (base_p[b_tag] / n)
            if conf < min_confidence or lift < min_lift:
                continue
            rules.append({"antecedent": a_tag, "consequent": b_tag, "support": support, "antecedent_count": len(idx),
                          "confidence": round(conf, 3), "lift": round(lift, 2),
                          "summary": tr(f"Po {_tag_label(a_tag)} v 48 urah v {conf * 100:.0f} % primerov sledi {cat_label(b_tag[4:])} ({num(lift)}× pogosteje kot običajno).",
                                       f"After {_tag_label(a_tag)}, {cat_label(b_tag[4:])} follows within 48 hours in {conf * 100:.0f}% of cases ({num(lift)}× more often than usual).")})
    rules.sort(key=lambda r: (-r["lift"] * r["confidence"], -r["support"], r["antecedent"], r["consequent"]))
    return rules[:top]


# --- D: day archetypes (K-Means) -------------------------------------------------------

# Weekend is a yes/no flag; at full weight it splits days by weekday alone, so it counts half.
FEATURE_WEIGHTS = np.array([1.0, 1.0, 0.5, 1.0])   # log spend, purchases, weekend, evening purchases
ARCHETYPES = [(("Miren dan", "Quiet day"), "#3DFF7A"), (("Rutinski nabavni dan", "Routine shopping day"), "#2CE8F5"), (("Intenziven / vikend dan", "Busy / weekend day"), "#B98CFF")]


def _kmeans(x: np.ndarray, k: int, seed: int, iters: int = 100) -> np.ndarray:
    """K-Means with k-means++ seeding; fixed seed so the result is reproducible."""
    rng = np.random.default_rng(seed)
    centers = [x[rng.integers(len(x))]]
    for _ in range(1, k):
        d = np.min(((x[:, None, :] - np.array(centers)[None]) ** 2).sum(-1), axis=1)
        centers.append(x[rng.choice(len(x), p=d / d.sum())] if d.sum() > 0 else x[rng.integers(len(x))])
    centers = np.array(centers, dtype=float)
    labels = np.zeros(len(x), dtype=int)
    for i in range(iters):
        new = ((x[:, None, :] - centers[None]) ** 2).sum(-1).argmin(1)
        if i and np.array_equal(new, labels):
            break
        labels = new
        for c in range(k):
            if np.any(labels == c):
                centers[c] = x[labels == c].mean(0)
    return labels


def cluster_behavioral_days(conn, k: int = 3, seed: int = 42, today: date | None = None) -> dict:
    today = today or date.today()
    common = common_start_date(conn)
    empty = {"archetypes": [], "days_total": 0, "current_month_days": 0, "common_start_date": common.isoformat() if common else None}
    if not common or (today - common).days + 1 < k * 5:
        return empty
    days = _span(common, today)
    spend, count, evening = defaultdict(float), defaultdict(int), defaultdict(int)
    for e in _events(conn, common, today):
        d = e["when"].date()
        spend[d] += e["spend"]
        count[d] += 1
        evening[d] += e["exact"] and e["when"].hour >= EVENING_HOUR
    raw = np.array([[spend[d], count[d], 1.0 if d.weekday() >= 5 else 0.0, evening[d]] for d in days], dtype=float)
    feats = np.column_stack([np.log1p(raw[:, 0]), raw[:, 1:]])
    std = feats.std(0)
    z = (feats - feats.mean(0)) / np.where(std > 0, std, 1)
    labels = _kmeans(z * FEATURE_WEIGHTS, k, seed)
    order = sorted(set(labels.tolist()), key=lambda c: raw[labels == c, 0].mean())
    month_start = today.replace(day=1)
    hist = [i for i, d in enumerate(days) if d < month_start]
    cur = [i for i, d in enumerate(days) if d >= month_start]
    out = []
    for rank, c in enumerate(order):
        (sl, en), color = ARCHETYPES[rank] if rank < len(ARCHETYPES) else ((f"Skupina {rank + 1}", f"Group {rank + 1}"), "#F4F1E8")
        name = tr(sl, en)
        members = labels == c
        hist_n = sum(1 for i in hist if members[i])
        share = hist_n / len(hist) if hist else 0.0
        out.append({"label": name, "color": color, "days": int(members.sum()),
                    "avg_spend": round(float(raw[members, 0].mean()), 2), "avg_tx_count": round(float(raw[members, 1].mean()), 2),
                    "weekend_share": round(float(raw[members, 2].mean()), 2),
                    "historical_monthly_avg_days": round(share * 30.44, 1),
                    "expected_so_far": round(share * len(cur), 1),
                    "current_month_days": sum(1 for i in cur if members[i])})
    return {"archetypes": out, "days_total": len(days), "current_month_days": len(cur), "common_start_date": common.isoformat()}


def insights(conn, today: date | None = None) -> dict:
    common = common_start_date(conn)
    return {"common_start_date": common.isoformat() if common else None,
            "category_drift_min_eur": get_setting(conn, "category_drift_min_eur"),
            "category_drift": detect_category_drift(conn, today=today),
            "sequential_patterns": mine_sequential_patterns(conn),
            "day_clusters": cluster_behavioral_days(conn, today=today)}

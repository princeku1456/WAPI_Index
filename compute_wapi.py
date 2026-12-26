#!/usr/bin/env python3
"""
WAPI (Workload-Adjusted Performance Index) Data Pipeline
Computes Monthly (Jun–Nov 2026) and Quarterly (Q2 Jun–Aug, Q3 Sep–Nov 2026) WAPI rankings
for both Block/Anchal (537) and District (38) levels.
"""

import csv
import difflib
import json
import math
import statistics
from collections import defaultdict

from datetime import date

TREND_START = "2026-08-31"
WEIGHTS = {"D": 0.35, "T": 0.25, "P": 0.25, "Q": 0.15}

PERIOD_DEFS = [
    {"id": "2026-11", "type": "monthly", "label": "Nov 2026", "start": "2026-10-27", "end": "2026-11-30", "prev": "2026-10"},
    {"id": "2026-10", "type": "monthly", "label": "Oct 2026", "start": "2026-09-30", "end": "2026-10-27", "prev": "2026-09"},
    {"id": "2026-09", "type": "monthly", "label": "Sep 2026", "start": "2026-08-31", "end": "2026-09-30", "prev": "2026-08"},
    {"id": "2026-08", "type": "monthly", "label": "Aug 2026", "start": "2026-07-31", "end": "2026-08-31", "prev": "2026-07"},
    {"id": "2026-07", "type": "monthly", "label": "Jul 2026", "start": "2026-06-30", "end": "2026-07-31", "prev": "2026-06"},
    {"id": "2026-06", "type": "monthly", "label": "Jun 2026", "start": "2026-05-31", "end": "2026-06-30", "prev": None},
    {"id": "Q3-2026", "type": "quarterly", "label": "Sep–Nov 2026 (Qtr)", "start": "2026-08-31", "end": "2026-11-30", "prev": "Q2-2026", "age_start": "2026-10-27"},
    {"id": "Q2-2026", "type": "quarterly", "label": "Jun–Aug 2026 (Qtr)", "start": "2026-05-31", "end": "2026-08-31", "prev": None, "age_start": "2026-07-31"},
]

CANON_DISTRICT = {
    "gopalganj": "Gopalganj",
    "patna": "Patna",
    "saran": "Saran",
}


def canon_dist(name: str) -> str:
    s = name.strip()
    return CANON_DISTRICT.get(s.lower(), s)


def norm_key(s: str) -> str:
    return s.lower().replace("_", "").replace(" ", "").replace("-", "")


def build_circle_matcher(parimarjan_circles_by_dist):
    norm_lookup = {d: {norm_key(c): c for c in cset} for d, cset in parimarjan_circles_by_dist.items()}

    def match(dist: str, anchal: str) -> str:
        n_map = norm_lookup.get(dist, {})
        an = norm_key(anchal)
        if an in n_map:
            return n_map[an]
        if an == "sadar" and norm_key(dist) in n_map:
            return n_map[norm_key(dist)]
        if an.endswith("sadar") and an[:-5] in n_map:
            return n_map[an[:-5]]
        if an.startswith(norm_key(dist)) and an[len(norm_key(dist)):] in n_map:
            return n_map[an[len(norm_key(dist)):]]
        if n_map:
            m = difflib.get_close_matches(an, list(n_map.keys()), n=1, cutoff=0.6)
            if m:
                return n_map[m[0]]
        return anchal.strip()

    return match


def parse_float(val, default=0.0):
    try:
        return float(val) if val not in (None, "") else default
    except ValueError:
        return default


def load_data():
    print("Step 1: Loading May–Nov 2026 snapshots from the 3 portal CSVs...")
    circles_by_dist = defaultdict(set)
    halkas_by_circle = defaultdict(set)

    p_daily = defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
    lp_daily = defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
    m_daily = defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
    dates_set = set()

    with open("parimarjan_circle_halka_wise_202611301234.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            d_date = r["sync_date"]
            if d_date < "2026-05-31":
                continue
            dates_set.add(d_date)
            dist = canon_dist(r["district_name"])
            circ = r["circle_name"].strip()
            if d_date == "2026-11-30":
                circles_by_dist[dist].add(circ)
                halkas_by_circle[(dist, circ)].add(r["halka_name"].strip())
            arr = p_daily[(dist, circ, d_date)]
            disp = parse_float(r["total_case_disposed"])
            arr[0] += parse_float(r["total_applications"])
            arr[1] += disp
            arr[2] += parse_float(r["pending_at_co"])
            arr[3] += parse_float(r["total_pending_cases"])
            arr[4] += parse_float(r["total_case_reverted"])
            arr[5] += disp * (parse_float(r["timely_service_rate"]) / 100.0)

    with open("leftout_parimarjan_circle_halka_wise_202611301235.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            d_date = r["sync_date"]
            if d_date < "2026-05-31":
                continue
            dist = canon_dist(r["district_name"])
            circ = r["circle_name"].strip()
            arr = lp_daily[(dist, circ, d_date)]
            disp = parse_float(r["total_case_disposed"])
            arr[0] += parse_float(r["total_applications"])
            arr[1] += disp
            arr[2] += parse_float(r["pending_at_co"])
            arr[3] += parse_float(r["total_pending_cases"])
            arr[4] += parse_float(r["total_case_reverted"])
            arr[5] += disp * (parse_float(r["timely_service_rate"]) / 100.0)

    matcher = build_circle_matcher(circles_by_dist)
    with open("mutation_district_anchal_wise_202611301213.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            d_date = r["sync_date"]
            if d_date < "2026-05-31":
                continue
            dist = canon_dist(r["district_name"])
            circ = matcher(dist, r["anchal_name"])
            arr = m_daily[(dist, circ, d_date)]
            disp = parse_float(r["application_disposed_in_numbers"])
            p_tot = parse_float(r["total_pending_cases"])
            arr[0] += parse_float(r["application_received_in_numbers"])
            arr[1] += disp
            arr[2] += p_tot
            arr[3] += p_tot
            arr[4] += parse_float(r["mutation_reverted_in_numbers"])
            arr[5] += disp * (parse_float(r["timely_service_rate"]) / 100.0)

    return circles_by_dist, halkas_by_circle, p_daily, lp_daily, m_daily, sorted(dates_set)


def compute_window_flows(daily_map, dist, circ, window_dates, use_co_pend=True):
    pend_idx = 2 if use_co_pend else 3
    first_d, last_d = window_dates[0], window_dates[-1]
    O = daily_map.get((dist, circ, first_d), [0.0] * 6)[pend_idx]
    CP = daily_map.get((dist, circ, last_d), [0.0] * 6)[pend_idx]
    R = X = V = 0.0
    anomaly = False
    prev = daily_map.get((dist, circ, first_d))
    for d in window_dates[1:]:
        curr = daily_map.get((dist, circ, d))
        if curr is None:
            continue
        if prev is not None:
            d_r = curr[0] - prev[0]
            d_x = curr[1] - prev[1]
            d_v = curr[4] - prev[4]
            if d_r < 0 or d_x < 0:
                anomaly = True
            R += max(0.0, d_r)
            X += max(0.0, d_x)
            V += max(0.0, d_v)
        prev = curr

    end_arr = daily_map.get((dist, circ, last_d), [0.0] * 6)
    tsr = max(0.0, min(1.0, (end_arr[5] / end_arr[1]) if end_arr[1] > 0 else 0.0))
    return {"O": O, "CP": CP, "R": R, "X": X, "C": X * tsr, "V": V, "anomaly": anomaly}


def logit(p: float) -> float:
    p = max(1e-6, min(1.0 - 1e-6, p))
    return math.log(p / (1.0 - p))


def inv_logit(z: float) -> float:
    return 1.0 if z > 30 else (0.0 if z < -30 else 1.0 / (1.0 + math.exp(-z)))


def weighted_ols(xs, ys, ws):
    sw = sum(ws)
    if sw <= 0:
        return 0.0, 0.0
    mx = sum(w * x for w, x in zip(ws, xs)) / sw
    my = sum(w * y for w, y in zip(ws, ys)) / sw
    num = sum(w * (x - mx) * (y - my) for w, x, y in zip(ws, xs, ys))
    den = sum(w * (x - mx) ** 2 for w, x in zip(ws, xs))
    b1 = num / den if den > 1e-12 else 0.0
    return my - b1 * mx, b1


def fit_mixed_effects(xs, ys, ws, groups):
    """Weighted random-intercept mixed-effects model with centered group effects."""
    unique_groups = set(groups)
    if len(unique_groups) <= 1:
        b0, b1 = weighted_ols(xs, ys, ws)
        return b0, b1, {g: 0.0 for g in unique_groups}

    # Normalize weights to mean 1.0 so sigma2 and group weights stay on a consistent scale
    sw = sum(ws)
    n_obs = len(ws)
    w_norm = [w * n_obs / sw for w in ws] if sw > 0 else [1.0] * n_obs

    b0, b1 = weighted_ols(xs, ys, w_norm)
    u_map = {g: 0.0 for g in unique_groups}
    for _ in range(12):
        y_adj = [y - u_map[g] for y, g in zip(ys, groups)]
        b0, b1 = weighted_ols(xs, y_adj, w_norm)
        resids = [y - (b0 + b1 * x) for x, y in zip(xs, ys)]
        grp_res = defaultdict(list)
        for r, w, g in zip(resids, w_norm, groups):
            grp_res[g].append((r, w))

        within_ss = 0.0
        grp_means = {}
        grp_wsums = {}
        for g, rw_list in grp_res.items():
            wg = sum(w for _, w in rw_list)
            gm = sum(w * r for r, w in rw_list) / wg if wg > 0 else 0.0
            grp_means[g] = gm
            grp_wsums[g] = wg
            within_ss += sum(w * (r - gm) ** 2 for r, w in rw_list)

        sigma2 = within_ss / max(1, len(resids) - len(unique_groups))
        total_gw = sum(grp_wsums.values())
        gm_all = sum(grp_wsums[g] * grp_means[g] for g in grp_means) / total_gw if total_gw > 0 else 0.0
        between_var = sum((m - gm_all) ** 2 for m in grp_means.values()) / max(1, len(grp_means) - 1)
        mean_wg = total_gw / len(unique_groups) if unique_groups else 1.0
        tau2 = max(1e-6, between_var - sigma2 / max(1e-6, mean_wg))
        for g, gm in grp_means.items():
            wg = grp_wsums[g]
            u_map[g] = (tau2 / (tau2 + sigma2 / max(1e-6, wg))) * gm

        # Center random effects around 0 so fixed intercept b0 remains unbiased
        u_mean = sum(grp_wsums[g] * u_map[g] for g in u_map) / total_gw if total_gw > 0 else 0.0
        for g in u_map:
            u_map[g] -= u_mean

    return b0, b1, u_map


def estimate_tau2(raw_gaps, samp_vars):
    """DerSimonian-Laird style method-of-moments estimator for between-unit variance tau^2."""
    n_units = len(raw_gaps)
    if n_units < 3:
        return 0.05
    ws = [1.0 / max(1e-6, sv) for sv in samp_vars]
    sw = sum(ws)
    sw2 = sum(w * w for w in ws)
    q_stat = sum(w * (r * r) for w, r in zip(ws, raw_gaps))
    denom = sw - (sw2 / sw if sw > 0 else 0.0)
    if denom <= 1e-12:
        return max(1e-4, statistics.variance(raw_gaps) - sum(samp_vars) / n_units)
    tau2 = (q_stat - max(1, n_units - 2)) / denom
    if tau2 <= 1e-4:
        # Unweighted moment fallback if weighted Q is below degrees of freedom
        mean_r2 = sum(r * r for r in raw_gaps) / n_units
        mean_sv = sum(samp_vars) / n_units
        tau2 = mean_r2 - mean_sv
    return max(1e-4, tau2)


def robust_z(values, invert=False):
    if not values:
        return []
    med = statistics.median(values)
    mad = statistics.median([abs(v - med) for v in values])
    scale = 1.4826 * mad
    if scale < 1e-9:
        scale = statistics.stdev(values) if len(values) > 1 else 0.0
    out = []
    for v in values:
        z = 0.0 if scale < 1e-9 else (v - med) / scale
        if invert:
            z = -z
        out.append(max(-3.0, min(3.0, z)))
    return out


def run_wapi_for_level(units, is_block_level=True):
    ranked_pool = [u for u in units if u["W"] >= 30 and u["E"] > 0]
    for u in ranked_pool:
        R_eff, X_eff, CP_eff = max(1.0, u["R"]), max(1.0, u["X"]), max(1.0, u["CP"])
        R_m_eff = max(1.0, u.get("R_monthly", R_eff))
        QV_eff = max(1.0, u["X"] + u["V"])
        u["QV"] = QV_eff
        u["L"] = R_eff / u["E"]
        u["lnL"] = math.log(u["L"])
        u["D_raw"] = (u["X"] / u["W"]) * 100.0
        u["T_raw"] = (u["C"] / X_eff) * 100.0
        u["PB_raw"] = u["CP"] / R_m_eff
        u["PA_raw"] = (u["AG"] / CP_eff) * 100.0 if u["CP"] > 0 else 0.0
        u["Q_raw"] = (u["V"] / QV_eff) * 100.0

        X_bounded = min(u["X"], u["W"])
        C_bounded = min(u["C"], X_eff)
        AG_bounded = min(u["AG"], CP_eff)
        V_bounded = min(u["V"], QV_eff)
        u["pD_c"] = (X_bounded + 0.5) / (u["W"] + 1.0)
        u["pT_c"] = (C_bounded + 0.5) / (X_eff + 1.0)
        u["pPA_c"] = (AG_bounded + 0.5) / (CP_eff + 1.0)
        u["pQ_c"] = (V_bounded + 0.5) / (QV_eff + 1.0)

        u["g_D"] = logit(u["pD_c"])
        u["g_T"] = logit(u["pT_c"])
        u["g_PB"] = math.log(1.0 + u["PB_raw"])
        u["g_PA"] = logit(u["pPA_c"])
        u["g_Q"] = logit(u["pQ_c"])

    indicators = [
        ("D", "g_D", "pD_c", "W", True, False),
        ("T", "g_T", "pT_c", "X", True, False),
        ("PB", "g_PB", None, "R_monthly", False, True),
        ("PA", "g_PA", "pPA_c", "CP", True, True),
        ("Q", "g_Q", "pQ_c", "QV", True, True),
    ]
    xs = [u["lnL"] for u in ranked_pool]
    groups = [u["district"] for u in ranked_pool]
    model_params = {}

    for ind, g_key, p_key, vol_key, is_rate, invert_sign in indicators:
        ys = [u[g_key] for u in ranked_pool]
        vols = [max(1.0, u[vol_key]) for u in ranked_pool]
        if is_rate and p_key:
            ws_raw = [max(1e-6, v * max(1e-6, min(1.0 - 1e-6, u[p_key])) * (1.0 - max(1e-6, min(1.0 - 1e-6, u[p_key])))) for v, u in zip(vols, ranked_pool)]
        else:
            ws_raw = list(vols)
        ws_sorted = sorted(ws_raw)
        p95 = ws_sorted[min(len(ws_sorted) - 1, int(0.95 * len(ws_sorted)))]
        ws = [min(w, p95) for w in ws_raw]

        if is_block_level:
            b0, b1, _ = fit_mixed_effects(xs, ys, ws, groups)
        else:
            b0, b1 = weighted_ols(xs, ys, ws)

        raw_gaps = []
        samp_vars = []
        for u, v in zip(ranked_pool, vols):
            g_hat = b0 + b1 * u["lnL"]
            r_i = u[g_key] - g_hat
            raw_gaps.append(r_i)
            u[f"exp_{ind}"] = inv_logit(g_hat) * 100.0 if is_rate else max(0.0, math.exp(g_hat) - 1.0)
            if is_rate and p_key:
                p_clamped = max(0.02, min(0.98, u[p_key]))
                sv = 1.0 / max(1.0, v * p_clamped * (1.0 - p_clamped))
            else:
                pb = u["PB_raw"]
                cp_eff = max(1.0, u["CP"])
                sv = ((pb / (1.0 + pb)) ** 2) * (1.0 / cp_eff + 1.0 / v)
            samp_vars.append(max(1e-6, sv))

        tau2 = estimate_tau2(raw_gaps, samp_vars)
        shrunk_gaps = []
        for u, sv, r_i in zip(ranked_pool, samp_vars, raw_gaps):
            lam = tau2 / (tau2 + sv)
            u[f"lam_{ind}"] = lam
            shrunk_gaps.append(lam * r_i)

        for u, z_val in zip(ranked_pool, robust_z(shrunk_gaps, invert=invert_sign)):
            u[f"z_{ind}"] = z_val
        mean_sv = sum(samp_vars) / len(samp_vars) if samp_vars else 0.0
        model_params[ind] = {"b0": round(b0, 4), "b1": round(b1, 4), "tau2": round(tau2, 4), "kappa": round(mean_sv / tau2, 2)}

    # PA is a deterministic truncation of PB, so Pendency relies solely on PB
    for u in ranked_pool:
        u["z_P"] = u["z_PB"]

    S_vals = []
    for u in ranked_pool:
        S_i = WEIGHTS["D"] * u["z_D"] + WEIGHTS["T"] * u["z_T"] + WEIGHTS["P"] * u["z_P"] + WEIGHTS["Q"] * u["z_Q"]
        u["S"] = S_i
        S_vals.append(S_i)
    S_mean = sum(S_vals) / len(S_vals)
    S_std = statistics.stdev(S_vals) if len(S_vals) > 1 else 1.0
    if S_std < 1e-9:
        S_std = 1.0

    for u in ranked_pool:
        u["score"] = round(max(0.0, min(100.0, 50.0 + 15.0 * (u["S"] - S_mean) / S_std)), 1)
        flags = []
        if u["z_D"] < -1.5: flags.append("Disposal")
        if u["z_T"] < -1.5: flags.append("Timeliness")
        if u["z_P"] < -1.5: flags.append("Pendency")
        if u["z_Q"] < -1.5: flags.append("Quality")
        u["floor_flags"] = flags
        u["diag_flags"] = flags + ["Data Anomaly"] if u.get("anomaly") else list(flags)

    # First pass: sort by composite score to determine base quartile tiers and apply the Floor Rule
    ranked_pool.sort(key=lambda u: (u["score"], u["z_D"], u["z_T"]), reverse=True)
    n_ranked = len(ranked_pool)
    for idx, u in enumerate(ranked_pool, start=1):
        pct = idx / n_ranked
        base_tier = "A" if pct <= 0.25 else ("B" if pct <= 0.50 else ("C" if pct <= 0.75 else "D"))
        u["tier"] = "B" if (base_tier == "A" and u["floor_flags"]) else base_tier
        u["tier_capped"] = (base_tier == "A" and bool(u["floor_flags"]))

    # Final rank sort: uncapped Tier A units always rank above Floor-Rule-capped Tier B units
    tier_order = {"A": 4, "B": 3, "C": 2, "D": 1}
    ranked_pool.sort(key=lambda u: (tier_order[u["tier"]], u["score"], u["z_D"], u["z_T"]), reverse=True)
    for idx, u in enumerate(ranked_pool, start=1):
        u["rank"] = idx

    by_dist = defaultdict(list)
    for u in ranked_pool:
        by_dist[u["district"]].append(u)
    for d_list in by_dist.values():
        for d_idx, u in enumerate(d_list, start=1):
            u["within_dist_rank"] = d_idx
            u["within_dist_total"] = len(d_list)

    for r_idx, u in enumerate(sorted(ranked_pool, key=lambda u: u["D_raw"], reverse=True), start=1):
        u["raw_disposal_rank"] = r_idx

    Ls = [u["L"] for u in ranked_pool]
    return ranked_pool, model_params, {
        "median_L": round(statistics.median(Ls), 1),
        "S_std": round(S_std, 4),
    }


def serialize_unit(u):
    return {
        "id": u["id"], "name": u["name"], "district": u["district"],
        "rank": u["rank"], "wk_chg": u.get("wk_chg", 0),
        "within_dist_rank": u.get("within_dist_rank", u["rank"]),
        "within_dist_total": u.get("within_dist_total", 1),
        "raw_disposal_rank": u["raw_disposal_rank"],
        "score": u["score"], "tier": u["tier"], "tier_capped": u["tier_capped"],
        "diag_flags": u["diag_flags"], "floor_flags": u["floor_flags"],
        "trend_90": u["trend_90"],
        "E": u["E"], "halkas": u["halkas"], "circles": u.get("circles"),
        "O": u["O"], "R": u["R"], "X": u["X"], "W": u["W"],
        "CP": u["CP"], "AG": u["AG"], "C": u["C"], "V": u["V"],
        "L": round(u["L"], 1),
        "D_raw": round(u["D_raw"], 1), "T_raw": round(u["T_raw"], 1),
        "PB_raw": round(u["PB_raw"], 2), "PA_raw": round(u["PA_raw"], 1), "Q_raw": round(u["Q_raw"], 1),
        "exp_D": round(u["exp_D"], 1), "exp_T": round(u["exp_T"], 1),
        "exp_PB": round(u["exp_PB"], 2), "exp_PA": round(u["exp_PA"], 1), "exp_Q": round(u["exp_Q"], 1),
        "lam_D": round(u["lam_D"], 3), "lam_T": round(u["lam_T"], 3), "lam_Q": round(u["lam_Q"], 3),
        "z_D": round(u["z_D"], 2), "z_T": round(u["z_T"], 2),
        "z_P": round(u["z_P"], 2), "z_Q": round(u["z_Q"], 2),
    }


def compute_period(pdef, circles_by_dist, halkas_by_circle, p_daily, lp_daily, m_daily, all_dates):
    w_dates = [d for d in all_dates if pdef["start"] <= d <= pdef["end"]]
    age_dates = [d for d in all_dates if pdef.get("age_start", pdef["start"]) <= d <= pdef["end"]]
    is_qtr = pdef["type"] == "quarterly"
    age_start_str = pdef.get("age_start", pdef["start"])
    age_days = max(1, (date.fromisoformat(pdef["end"]) - date.fromisoformat(age_start_str)).days)

    def make_unit(dist, circ, use_co_pend=False):
        fp = compute_window_flows(p_daily, dist, circ, w_dates, use_co_pend)
        flp = compute_window_flows(lp_daily, dist, circ, w_dates, use_co_pend)
        fm = compute_window_flows(m_daily, dist, circ, w_dates, use_co_pend)
        O = fp["O"] + flp["O"] + fm["O"]
        CP = fp["CP"] + flp["CP"] + fm["CP"]
        R = fp["R"] + flp["R"] + fm["R"]
        X = fp["X"] + flp["X"] + fm["X"]
        C = fp["C"] + flp["C"] + fm["C"]
        V = fp["V"] + flp["V"] + fm["V"]
        if is_qtr:
            ap = compute_window_flows(p_daily, dist, circ, age_dates, use_co_pend)
            alp = compute_window_flows(lp_daily, dist, circ, age_dates, use_co_pend)
            am = compute_window_flows(m_daily, dist, circ, age_dates, use_co_pend)
            R_age = ap["R"] + alp["R"] + am["R"]
        else:
            R_age = R
        # Normalize receipts to a 30-day monthly rate regardless of window length (27-34 days)
        R_30 = R_age * (30.0 / age_days)
        AG = max(0.0, CP - R_30)
        h_cnt = len(halkas_by_circle[(dist, circ)])
        # 1 Halka Karamchari manages ~3 halkas on average, plus 2 circle-level staff (CO/RO)
        E = max(2, round(h_cnt / 3.0) + 2)
        pend_idx = 2 if use_co_pend else 3
        cp_90_start = (
            p_daily.get((dist, circ, TREND_START), [0.0]*6)[pend_idx]
            + lp_daily.get((dist, circ, TREND_START), [0.0]*6)[pend_idx]
            + m_daily.get((dist, circ, TREND_START), [0.0]*6)[pend_idx]
        )
        delta_90 = CP - cp_90_start
        thresh = max(10.0, 0.05 * max(1.0, R_30))
        t90 = "Improving" if delta_90 < -thresh else ("Worsening" if delta_90 > thresh else "Steady")
        return {
            "id": f"{dist}::{circ}", "name": circ, "district": dist, "halkas": h_cnt,
            "E": E, "O": round(O), "R": round(R), "R_monthly": round(R_30),
            "X": round(X), "W": round(R + O), "CP": round(CP), "AG": round(AG),
            "C": round(C), "V": round(V),
            "anomaly": fp["anomaly"] or flp["anomaly"] or fm["anomaly"],
            "trend_90": t90, "delta_90": round(delta_90),
        }

    # Unify pending scope (total_pending_cases) across both block and district levels
    block_units = [make_unit(d, c, False) for d in sorted(circles_by_dist) for c in sorted(circles_by_dist[d])]
    b_ranked, b_params, b_val = run_wapi_for_level(block_units, is_block_level=True)

    dist_units = []
    for d in sorted(circles_by_dist):
        clist = [make_unit(d, c, False) for c in sorted(circles_by_dist[d])]
        R = sum(x["R"] for x in clist)
        R_30 = sum(x["R_monthly"] for x in clist)
        CP = sum(x["CP"] for x in clist)
        delta_90 = sum(x["delta_90"] for x in clist)
        thresh = max(25.0, 0.05 * max(1.0, R_30))
        t90 = "Improving" if delta_90 < -thresh else ("Worsening" if delta_90 > thresh else "Steady")
        dist_units.append({
            "id": d, "name": d, "district": d, "circles": len(clist),
            "halkas": sum(x["halkas"] for x in clist),
            "E": sum(x["E"] for x in clist) + 12,
            "O": sum(x["O"] for x in clist), "R": R, "R_monthly": R_30,
            "X": sum(x["X"] for x in clist), "W": sum(x["W"] for x in clist),
            "CP": CP, "AG": max(0, CP - R_30),
            "C": sum(x["C"] for x in clist), "V": sum(x["V"] for x in clist),
            "anomaly": any(x["anomaly"] for x in clist), "trend_90": t90,
        })
    d_ranked, d_params, d_val = run_wapi_for_level(dist_units, is_block_level=False)

    return {
        "blocks": {"ranked": b_ranked, "model_params": b_params, "validation": b_val},
        "districts": {"ranked": d_ranked, "model_params": d_params, "validation": d_val},
    }


def main():
    circles_by_dist, halkas_by_circle, p_daily, lp_daily, m_daily, all_dates = load_data()
    raw_periods = {}
    for pdef in PERIOD_DEFS:
        print(f"Computing period {pdef['id']} ({pdef['start']} -> {pdef['end']})...")
        raw_periods[pdef["id"]] = compute_period(pdef, circles_by_dist, halkas_by_circle, p_daily, lp_daily, m_daily, all_dates)

    # Populate period-over-period rank changes
    periods_out = {}
    for pdef in PERIOD_DEFS:
        pid = pdef["id"]
        prev_id = pdef["prev"]
        for lvl in ("blocks", "districts"):
            curr_list = raw_periods[pid][lvl]["ranked"]
            prev_map = {u["id"]: u["rank"] for u in raw_periods[prev_id][lvl]["ranked"]} if prev_id else {}
            for u in curr_list:
                u["wk_chg"] = (prev_map[u["id"]] - u["rank"]) if u["id"] in prev_map else 0
        periods_out[pid] = {
            "meta": pdef,
            "blocks": {
                "ranked": [serialize_unit(u) for u in raw_periods[pid]["blocks"]["ranked"]],
                "model_params": raw_periods[pid]["blocks"]["model_params"],
                "validation": raw_periods[pid]["blocks"]["validation"],
            },
            "districts": {
                "ranked": [serialize_unit(u) for u in raw_periods[pid]["districts"]["ranked"]],
                "model_params": raw_periods[pid]["districts"]["model_params"],
                "validation": raw_periods[pid]["districts"]["validation"],
            },
        }

    out = {
        "period_list": PERIOD_DEFS,
        "default_period": "2026-11",
        "periods": periods_out,
    }
    with open("wapi_data.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    print("Done! Saved multi-period wapi_data.json")


if __name__ == "__main__":
    main()

/* Moteur métier (port fidèle de engine.py, version 0.1.2) : lecture du rapport, répartition équitable, contrôles.
   Fonctions pures, sans stockage. Règles clés :
   - Twin/DBL : jamais déduit du PDF. Étages 2 et 3 = toujours DBL.
   - Toutes les chambres comptent 1 unité ; PC = 3 unités (limite 15 en mode strict), affiché « + PC ».
   - LS (libre sale) = DEP. */
(function (root) {
  "use strict";
  const PyRandom = root.PyRandom || (typeof require !== "undefined" ? require("./pyrandom.js") : null);

  const VERSION = "0.1.2";
  const FLOOR_ROOMS = {
    1: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 114, 115, 116, 117, 118, 119, 120, 122],
    2: [201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 214, 215, 216, 217, 218, 219, 220, 222],
    3: [301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 314, 315, 316, 317, 318, 319, 320, 322],
  };
  const ALL_ROOMS = [].concat(FLOOR_ROOMS[1], FLOOR_ROOMS[2], FLOOR_ROOMS[3]).sort((a, b) => a - b);
  const VALID_ROOMS = new Set(ALL_ROOMS);
  const PC_UNITS = 3;
  const DEFAULT_CAP = 15;
  const floorOf = (n) => Math.floor(Number(n) / 100);

  // ---- petits outils pour reproduire les comportements de Python ----------------------------
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function cmpKey(a, b) {            // comparaison de tuples
    if (!Array.isArray(a)) return cmp(a, b);
    for (let i = 0; i < a.length; i++) { const c = cmp(a[i], b[i]); if (c) return c; }
    return 0;
  }
  // sorted(items, key=fn) : la clé est calculée UNE fois par élément, dans l'ordre (important pour rng.random()).
  function sortedBy(items, keyfn) {
    const keyed = items.map((v) => [keyfn(v), v]);
    keyed.sort((x, y) => cmpKey(x[0], y[0]));      // tri stable
    return keyed.map((x) => x[1]);
  }
  function minBy(items, keyfn) {
    let best, bk, first = true;
    for (const v of items) { const k = keyfn(v); if (first || cmpKey(k, bk) < 0) { best = v; bk = k; first = false; } }
    return best;
  }
  function maxBy(items, keyfn) {
    let best, bk, first = true;
    for (const v of items) { const k = keyfn(v); if (first || cmpKey(k, bk) > 0) { best = v; bk = k; first = false; } }
    return best;
  }
  // round(x, 2) de Python (arrondi exact, égalité parfaite -> pair)
  function round2(x) {
    if (!isFinite(x)) return x;
    const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, x);
    const hi = dv.getUint32(0), lo = dv.getUint32(4);
    const exp = (hi >>> 20) & 0x7ff;
    let tie = false;
    if (exp !== 0 && exp !== 0x7ff) {
      const m = (BigInt(hi & 0xfffff) << 32n | BigInt(lo)) | (1n << 52n);
      const e = exp - 1075;                      // x = m * 2^e
      if (e < 0) {
        const num = m * 200n;                    // x*200 = m*200 / 2^-e
        const den = 1n << BigInt(-e);
        if (num % den === 0n && ((num / den) % 2n === 1n)) tie = true;
      }
    }
    if (tie) {
      let n = Math.floor(x * 100);
      if (n % 2 !== 0) n += 1;
      return n / 100;
    }
    return Number(x.toFixed(2));
  }
  const hget = (h, f, k, d) => { const e = h && h[f]; return e && e[k] !== undefined && e[k] !== null ? e[k] : d; };

  // --------------------------------------------------------------------------
  // Lecture du rapport « Détails du ménage » (le texte est extrait ailleurs : pdf.js)
  // --------------------------------------------------------------------------
  const ROW_RE = /^\s*(\d{3})\s+(\S+)\s+(\S+)\s+(.*?)\b(OCC|VAC)\b\s*(.*)$/;
  const DATE_RE = /(\d{2})-(\d{2})-(\d{2})/;

  function parseReportLines(lines) {
    const entries = [], warnings = [];
    let cur = null, reportDate = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (reportDate === null && line.toLowerCase().includes("ibis")) {
        const m = DATE_RE.exec(line);
        if (m) reportDate = `20${m[3]}-${m[2]}-${m[1]}`;
      }
      const m = ROW_RE.exec(line);
      if (m) {
        cur = { number: parseInt(m[1], 10), type: m[2], status: m[3], fo: m[5], res: m[6].trim(), dep: false, raw: line };
        entries.push(cur);
      } else if (line === "DEP" || line.startsWith("DEP ")) {
        if (cur !== null) cur.dep = true;
      }
    }
    if (!entries.length) warnings.push("Aucune chambre n'a été reconnue dans ce PDF. Vérifiez que c'est bien le rapport « Détails du ménage ».");
    return { entries, reportDate, warnings };
  }

  function classify(e) {
    const res = e.res.toLowerCase();
    if ((res === "due out" || res === "departed") && e.dep) return ["DEP", false, null];
    if (res === "stayover" && !e.dep) return ["REC", false, null];
    if (res === "not reserved" && e.fo === "VAC") return ["DEP", true, null];   // LS : libre sale -> DEP
    return [null, false, `Statut non reconnu : « ${e.res || "?"} » (${e.fo}${e.dep ? ", DEP" : ""})`];
  }

  function parseLines(lines) {
    const { entries, reportDate, warnings } = parseReportLines(lines);
    const rooms = new Map();
    for (const e of entries) {
      const n = e.number;
      const [cat, ls, ambiguous] = classify(e);
      const issues = [];
      if (!VALID_ROOMS.has(n)) issues.push(["inconnue", `Numéro ${n} inconnu : cette chambre n'existe pas dans l'hôtel.`]);
      if (ambiguous) issues.push(["ambigu", ambiguous]);
      if (rooms.has(n)) { rooms.get(n).issues.push(["doublon", `Chambre ${n} présente plusieurs fois dans le fichier.`]); continue; }
      rooms.set(n, { number: n, pdf_type: e.type, pdf_status: (e.res + (e.dep ? " + DEP" : "")).trim(), fo: e.fo, cat, ls, issues });
    }
    return { rooms: [...rooms.values()], report_date: reportDate, warnings };
  }

  // --------------------------------------------------------------------------
  function statsFor(roomsOfFdc, bedOf, catOf, pc) {
    const n = roomsOfFdc.length;
    const tw = roomsOfFdc.filter((r) => bedOf[r] === "TWIN").length;
    const dep = roomsOfFdc.filter((r) => catOf[r] === "DEP").length;
    return { rooms: n, twin: tw, dbl: n - tw, dep, rec: n - dep, pc: !!pc, units: n + (pc ? PC_UNITS : 0),
             floors: [...new Set(roomsOfFdc.map(floorOf))].sort((a, b) => a - b) };
  }

  function computeQuotas(nRooms, fdcIds, pcFdc, history, rng) {
    const k = fdcIds.length;
    const pc = pcFdc !== null && pcFdc !== undefined ? 1 : 0;
    const totalUnits = nRooms + PC_UNITS * pc;
    const base = Math.floor(totalUnits / k), rem = totalUnits % k;
    const order = sortedBy(fdcIds, (f) => [hget(history, f, "extra_bal", 0.0), rng.random()]);
    const extra = new Set(order.slice(0, rem));
    const units = {};
    for (const f of fdcIds) units[f] = base + (extra.has(f) ? 1 : 0);
    const rooms = {};
    for (const f of fdcIds) rooms[f] = units[f] - (f === pcFdc ? PC_UNITS : 0);
    if (pc && rooms[pcFdc] < 0) {
      rooms[pcFdc] = 0;
      const others = fdcIds.filter((f) => f !== pcFdc);
      if (!others.length) return rooms;
      const b2 = Math.floor(nRooms / others.length), r2 = nRooms % others.length;
      const o2 = sortedBy(others, (f) => [hget(history, f, "extra_bal", 0.0), rng.random()]);
      o2.forEach((f, i) => { rooms[f] = b2 + (i < r2 ? 1 : 0); });
    }
    return rooms;
  }

  // --------------------------------------------------------------------------
  const W_DEP = 30.0, W_TWIN = 30.0, W_BREAK = 5.0, W_FLOOR = 6.0, W_HIST = 1.0, W_BIAS = 0.3;
  const W_PREF = 15.0;                 // étage prioritaire choisi à la main : préférence douce (par chambre hors de l'étage choisi)
  let curFP = {};                      // préférences d'étage du tirage en cours {FDC: 1|2|3} (vide = comportement d'origine, identique à Python)

  function suggestPc(fdcIds, history, rng) {
    return sortedBy(fdcIds, (f) => [hget(history, f, "pc_count", 0), hget(history, f, "extra_bal", 0.0), rng.random()])[0];
  }

  function allocate(rooms, fdcIds, opts, history, locked, seed, restarts, attempts) {
    opts = opts || {}; history = history || {}; restarts = restarts === undefined ? 14 : restarts; attempts = attempts === undefined ? 2500 : attempts;
    const lockedIn = {};
    for (const k of Object.keys(locked || {})) lockedIn[parseInt(k, 10)] = locked[k];
    const rng = new PyRandom(seed === undefined ? null : seed);
    const strict = opts.strict === undefined ? true : !!opts.strict;
    const cap = parseInt(opts.cap === undefined ? DEFAULT_CAP : opts.cap, 10);
    const k = fdcIds.length;
    const warnings = [];
    if (k === 0) throw new Error("Aucune femme de chambre présente.");
    const nums = rooms.map((r) => r.number);
    if (new Set(nums).size !== nums.length) throw new Error("Chambre en double dans la liste à répartir.");
    const info = {};
    for (const r of rooms) info[r.number] = r;
    const idset = new Set(fdcIds);
    const lk = {};                       // chambre -> FDC (dans l'ordre d'insertion)
    for (const n of Object.keys(lockedIn)) if (info[n] !== undefined && idset.has(lockedIn[n])) lk[n] = lockedIn[n];
    const isLocked = (n) => lk[n] !== undefined;

    let pcFdc = null;
    if (opts.pc_on) {
      pcFdc = opts.pc_fdc === undefined ? null : opts.pc_fdc;
      if (pcFdc === null || !idset.has(pcFdc)) pcFdc = suggestPc(fdcIds, history, rng);
    }

    let unassigned = [];
    let pool = nums.slice().sort((a, b) => a - b);
    if (strict) {
      const capRooms = {};
      for (const f of fdcIds) capRooms[f] = cap - (f === pcFdc ? PC_UNITS : 0);
      const capacity = fdcIds.reduce((s, f) => s + Math.max(0, capRooms[f]), 0);
      if (pcFdc !== null && capRooms[pcFdc] < 0) warnings.push("Le PC seul dépasse la limite pour cette personne.");
      if (pool.length > capacity) {
        const over = pool.length - capacity;
        const leaveKey = (n) => { const r = info[n]; return [r.ls ? 0 : r.cat === "DEP" ? 1 : 2, -n]; };
        const cand = sortedBy(pool.filter((n) => !isLocked(n)), leaveKey);
        unassigned = cand.slice(0, over).sort((a, b) => a - b);
        const ua = new Set(unassigned);
        pool = pool.filter((n) => !ua.has(n));
        warnings.push(`Mode strict : ${over} chambre(s) ne peuvent pas être attribuées sans dépasser ${cap} unités. ` +
          "Elles sont laissées « non attribuées » (départs/LS en priorité) : à reporter ou à traiter autrement.");
      }
    }
    const nPool = pool.length;
    if (nPool === 0) return { assign: {}, pc_fdc: pcFdc, unassigned, warnings };

    const quotas = computeQuotas(nPool, fdcIds, pcFdc, history, rng);
    const poolSet = new Set(pool);
    const lockCount = {};
    for (const f of fdcIds) lockCount[f] = 0;
    for (const n of Object.keys(lk)) if (poolSet.has(Number(n))) lockCount[lk[n]] += 1;
    for (const f of fdcIds) if (lockCount[f] > quotas[f]) quotas[f] = lockCount[f];
    const sumQ = () => fdcIds.reduce((s, f) => s + quotas[f], 0);
    let diff = sumQ() - nPool;
    while (diff > 0) {
      const cands = fdcIds.filter((f) => quotas[f] > lockCount[f]);
      if (!cands.length) break;
      const f = maxBy(cands, (x) => [quotas[x], rng.random()]);
      quotas[f] -= 1; diff -= 1;
    }
    while (diff < 0) {
      const f = minBy(fdcIds, (x) => [quotas[x], rng.random()]);
      quotas[f] += 1; diff += 1;
    }

    const lockedNum = {};
    for (const n of Object.keys(lk)) lockedNum[n] = lk[n];
    const fp = {};
    for (const key of Object.keys(opts.floor_pref || {})) { const v = Number(opts.floor_pref[key]); if (idset.has(Number(key)) && (v === 1 || v === 2 || v === 3)) fp[Number(key)] = v; }
    let best = null;
    curFP = fp;
    try {
      for (let i = 0; i < restarts; i++) {
        let assign = initial(pool, info, fdcIds, quotas, lockedNum, history, rng);
        assign = improve(assign, pool, info, fdcIds, quotas, lockedNum, history, pcFdc, rng, attempts);
        const c = totalCost(assign, pool, info, fdcIds, quotas, history);
        if (best === null || c < best[0] - 1e-9) best = [c, assign];
      }
    } finally { curFP = {}; }
    const assign = best[1];
    if (strict) {
      for (const f of fdcIds) {
        let u = 0;
        for (const n of Object.keys(assign)) if (assign[n] === f) u++;
        u += f === pcFdc ? PC_UNITS : 0;
        if (u > cap) { warnings.push("Attribution manuelle au-delà de la limite en mode strict."); break; }
      }
    }
    return { assign, pc_fdc: pcFdc, unassigned, warnings, cost: best[0] };
  }

  function initial(pool, info, fdcIds, quotas, locked, history, rng) {
    const assign = {};
    const remaining = Object.assign({}, quotas);
    const poolSet = new Set(pool);
    for (const n of Object.keys(locked)) if (poolSet.has(Number(n))) { assign[n] = locked[n]; remaining[locked[n]] -= 1; }
    const f1 = pool.filter((n) => floorOf(n) === 1 && assign[n] === undefined);
    const f23 = pool.filter((n) => floorOf(n) !== 1 && assign[n] === undefined).sort((a, b) => a - b);
    const totalFree = fdcIds.reduce((s, f) => s + Math.max(0, remaining[f]), 0);
    let share = {};
    if (f1.length) {
      const exact = {};
      for (const f of fdcIds) exact[f] = totalFree ? Math.max(0, remaining[f]) * f1.length / totalFree : 0;
      share = {};
      for (const f of fdcIds) share[f] = Math.trunc(exact[f]);
      let left = f1.length - fdcIds.reduce((s, f) => s + share[f], 0);
      for (const f of sortedBy(fdcIds, (x) => [-(exact[x] - share[x]), rng.random()])) {
        if (left <= 0) break;
        if (share[f] < remaining[f]) { share[f] += 1; left -= 1; }
      }
      while (left > 0) {
        const f = maxBy(fdcIds, (x) => [remaining[x] - share[x], rng.random()]);
        share[f] += 1; left -= 1;
      }
    }
    const twins = f1.filter((n) => info[n].bed === "TWIN");
    const dbls = f1.filter((n) => info[n].bed !== "TWIN");
    rng.shuffle(twins); rng.shuffle(dbls);
    const seq = twins.concat(dbls);
    const fl = fdcIds.slice();
    rng.shuffle(fl);
    let i = 0;
    for (const n of seq) {
      for (let t = 0; t < fl.length + 1; t++) {
        const f = fl[i % fl.length];
        i++;
        if ((share[f] || 0) > 0) { assign[n] = f; share[f] -= 1; remaining[f] -= 1; break; }
      }
    }
    const pref = (f) => {
      const p = curFP[f] !== undefined ? curFP[f] : hget(history, f, "pref_floor", null);
      return (p === 2 ? 0.0 : p === 3 ? 1.0 : 0.5) + rng.random() * 0.45;
    };
    const order = sortedBy(fdcIds, pref);
    let idx = 0;
    for (const f of order) {
      const q = Math.max(0, remaining[f]);
      for (const n of f23.slice(idx, idx + q)) assign[n] = f;
      idx += q;
    }
    for (const n of f23.slice(idx)) {
      const f = maxBy(fdcIds, (x) => [remaining[x], rng.random()]);
      assign[n] = f;
      remaining[f] -= 1;
    }
    return assign;
  }

  function fdcCost(f, mine, info, totals, history, orderIdx) {
    const arr = Array.from(mine);
    const q = arr.length;
    const [N, D, T] = totals;
    let dep = 0, tw = 0;
    for (const n of arr) { if (info[n].cat === "DEP") dep++; if (info[n].bed === "TWIN") tw++; }
    const a = dep - q * D / N, b = tw - q * T / N;
    let c = W_DEP * (a * a) + W_TWIN * (b * b);
    c += W_BIAS * hget(history, f, "dep_bal", 0.0) * dep + W_BIAS * hget(history, f, "twin_bal", 0.0) * tw;
    const mp = curFP[f];
    if (mp !== undefined) { let off = 0; for (const n of arr) if (floorOf(n) !== mp) off++; c += W_PREF * off; }
    const hi = arr.filter((n) => orderIdx[n] !== undefined).map((n) => orderIdx[n]).sort((x, y) => x - y);
    if (hi.length) {
      let runs = 1;
      for (let i = 0; i + 1 < hi.length; i++) if (hi[i + 1] - hi[i] > 1) runs++;
      c += W_BREAK * (runs - 1);
      const fls = new Set();
      for (const n of arr) if (floorOf(n) !== 1) fls.add(floorOf(n));
      if (fls.size > 1) c += W_FLOOR;
      const p = mp !== undefined ? null : hget(history, f, "pref_floor", null);   // choix manuel du jour : remplace la tendance de l'historique
      if (p === 2 || p === 3) {
        let cnt = 0;
        for (const n of arr) { const fo = floorOf(n); if (fo !== 1 && fo !== p) cnt++; }
        c += W_HIST * cnt;
      }
    }
    return c;
  }

  function ctx(pool, info) {
    const N = pool.length;
    let D = 0, T = 0;
    for (const n of pool) { if (info[n].cat === "DEP") D++; if (info[n].bed === "TWIN") T++; }
    const orderIdx = {};
    pool.filter((x) => floorOf(x) !== 1).sort((a, b) => a - b).forEach((n, i) => { orderIdx[n] = i; });
    return [[N, D, T], orderIdx];
  }

  function totalCost(assign, pool, info, fdcIds, quotas, history) {
    const [totals, orderIdx] = ctx(pool, info);
    const groups = {};
    for (const n of Object.keys(assign)) (groups[assign[n]] = groups[assign[n]] || []).push(Number(n));
    let s = 0;
    for (const f of fdcIds) s += fdcCost(f, groups[f] || [], info, totals, history, orderIdx);
    return s;
  }

  function improve(assign, pool, info, fdcIds, quotas, locked, history, pcFdc, rng, attempts) {
    const [totals, orderIdx] = ctx(pool, info);
    const groups = {};
    for (const f of fdcIds) groups[f] = new Set();
    for (const n of Object.keys(assign)) {
      const f = assign[n];
      if (!groups[f]) groups[f] = new Set();
      groups[f].add(Number(n));
    }
    const free = pool.filter((n) => locked[n] === undefined);
    const cache = {};
    for (const f of fdcIds) cache[f] = fdcCost(f, groups[f], info, totals, history, orderIdx);
    if (free.length < 2 || fdcIds.length < 2) return assign;
    for (let t = 0; t < attempts; t++) {
      const [a, b] = rng.sample(free, 2);
      const fa = assign[a], fb = assign[b];
      if (fa === fb) continue;
      const na = new Set(groups[fa]); na.delete(a); na.add(b);
      const nb = new Set(groups[fb]); nb.delete(b); nb.add(a);
      const ca = fdcCost(fa, na, info, totals, history, orderIdx);
      const cb = fdcCost(fb, nb, info, totals, history, orderIdx);
      if (ca + cb <= cache[fa] + cache[fb] + 1e-9) {
        groups[fa] = na; groups[fb] = nb;
        assign[a] = fb; assign[b] = fa;
        cache[fa] = ca; cache[fb] = cb;
      }
    }
    return assign;
  }

  // --------------------------------------------------------------------------
  function reportScenarios(nToday, nDepReportable, fdcToday, pc, fdcTomorrow, estTomorrow, margin, strict, cap) {
    cap = cap === undefined ? DEFAULT_CAP : cap;
    const out = [];
    const ft = Math.max(1, fdcToday), fm = Math.max(1, fdcTomorrow);
    let minR = 0;
    if (strict) {
      const capacity = ft * cap - (pc ? PC_UNITS : 0);
      minR = Math.max(0, nToday - capacity);
    }
    for (let r = 0; r <= nDepReportable; r++) {
      const todayUnits = nToday - r + (pc ? PC_UNITS : 0);
      const tom = estTomorrow + r;
      const row = {
        reported: r, today_rooms: nToday - r,
        today_avg: round2(todayUnits / ft), today_max: Math.ceil(todayUnits / ft),
        tomorrow_rooms: tom, tomorrow_avg: round2(tom / fm),
        tomorrow_avg_margin: round2((tom + margin) / fm), tomorrow_max_margin: Math.ceil((tom + margin) / fm),
        fits_strict_today: (!strict) || Math.ceil(todayUnits / ft) <= cap,
        tomorrow_over_cap: Math.ceil((tom + margin) / fm) > cap,
      };
      row.gap = round2(Math.abs(row.today_avg - row.tomorrow_avg_margin));
      row.peak = Math.max(row.today_avg, row.tomorrow_avg_margin);
      out.push(row);
    }
    const fit = out.filter((x) => x.fits_strict_today);
    const ok = fit.length ? fit : out;
    const rec = ok.length ? minBy(ok, (x) => [x.peak, x.reported]).reported : 0;
    return { scenarios: out, recommended: rec, min_required_strict: minR };
  }

  function suggestReports(candidates, r) {
    const ordered = sortedBy(candidates, (c) => [c.ls ? 0 : 1, -c.number]);
    return ordered.slice(0, r).map((c) => c.number);
  }

  // --------------------------------------------------------------------------
  function validatePlan(dayRooms, beds, plan, excluded, strict, cap, allow23) {
    cap = cap === undefined ? DEFAULT_CAP : cap;
    const errors = [], warns = [];
    const assign = {};
    for (const k of Object.keys(plan.assign)) assign[parseInt(k, 10)] = plan.assign[k];
    const assignKeys = new Set(Object.keys(assign).map(Number));
    const reported = new Set((plan.reported || []).map((x) => parseInt(x, 10)));
    const unassigned = new Set((plan.unassigned || []).map((x) => parseInt(x, 10)));
    const excl = new Set([...excluded].map((x) => parseInt(x, 10)));
    const dr = {};
    for (const r of dayRooms) dr[r.number] = r;
    const snap = {};
    for (const k of Object.keys(plan.beds || {})) snap[parseInt(k, 10)] = plan.beds[k];
    const asc = (s) => [...s].sort((a, b) => a - b);
    const js = (s) => asc(s).join(", ");
    const inter = (a, b) => new Set([...a].filter((x) => b.has(x)));

    for (const n of [...assignKeys, ...reported]) if (!VALID_ROOMS.has(n)) errors.push(`Chambre ${n} : numéro invalide.`);
    const ra = inter(reported, assignKeys);
    if (ra.size) errors.push("Chambre(s) à la fois reportée(s) et attribuée(s) : " + js(ra));
    if (inter(unassigned, assignKeys).size) errors.push("Chambre(s) à la fois non attribuée(s) et attribuée(s).");
    for (const n of asc(inter(assignKeys, excl))) errors.push(`Chambre ${n} exclue mais attribuée.`);
    for (const n of asc(inter(reported, excl))) errors.push(`Chambre ${n} exclue mais reportée.`);
    const expected = new Set(Object.keys(dr).map(Number).filter((n) => !excl.has(n)));
    const accounted = new Set([...assignKeys, ...reported]);
    const missing = new Set([...expected].filter((n) => !accounted.has(n)));
    if (missing.size) errors.push("Chambre(s) oubliée(s) (ni attribuée, ni reportée, ni exclue) : " + js(missing));
    const extra = new Set([...accounted].filter((n) => !expected.has(n)));
    if (extra.size) errors.push("Chambre(s) attribuée(s)/reportée(s) absente(s) de la journée : " + js(extra));
    for (const n of asc(reported)) { const r = dr[n]; if (r && r.cat !== "DEP") errors.push(`Chambre ${n} : une recouche ne peut pas être reportée.`); }
    for (const n of asc(assignKeys)) { const r = dr[n]; if (r && r.cat !== "DEP" && r.cat !== "REC") errors.push(`Chambre ${n} : catégorie non définie (DEP/REC).`); }
    for (const n of asc(accounted)) {
      const b = beds[n];
      if (b !== "DBL" && b !== "TWIN") { errors.push(`Chambre ${n} : configuration Twin/DBL non définie.`); continue; }
      if (!allow23 && floorOf(n) !== 1 && b !== "DBL") errors.push(`Chambre ${n} : les étages 2 et 3 sont toujours DBL.`);
      if (snap[n] !== undefined && snap[n] !== b) errors.push(`Chambre ${n} : la configuration Twin/DBL a changé depuis la génération (${snap[n]} → ${b}). Régénérez.`);
    }
    const pc = plan.pc_fdc === undefined ? null : plan.pc_fdc;
    const per = {};
    for (const n of Object.keys(assign)) (per[assign[n]] = per[assign[n]] || []).push(Number(n));
    for (const f of Object.keys(per)) {
      const units = per[f].length + (Number(f) === pc ? PC_UNITS : 0);
      if (units > cap) {
        const msg = `FDC ${f} : ${units} unités (limite ${cap}).`;
        (strict ? errors : warns).push(msg + (strict ? "" : " Dépassement autorisé en mode flexible."));
      }
    }
    const fids = plan.fdc_ids || [];
    if (pc !== null && fids.length && !fids.includes(pc)) errors.push("La personne qui fait le PC n'est pas présente aujourd'hui.");
    if (unassigned.size) errors.push("Chambre(s) non attribuée(s) à traiter (report ou autre) : " + js(unassigned));
    return [errors, warns];
  }

  const api = { VERSION, FLOOR_ROOMS, ALL_ROOMS, VALID_ROOMS, PC_UNITS, DEFAULT_CAP, floorOf, parseReportLines, classify, parseLines,
    statsFor, computeQuotas, allocate, suggestPc, reportScenarios, suggestReports, validatePlan, round2, W: { W_DEP, W_TWIN, W_BREAK, W_FLOOR, W_HIST, W_BIAS } };
  root.FDCEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

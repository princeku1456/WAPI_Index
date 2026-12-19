let WAPI_DATA = null;
let BIHAR_GEO = null;
let currentLevel = "blocks"; // "blocks" | "districts"
let currentPeriodType = "monthly"; // "monthly" | "quarterly"
let currentPeriodId = "2026-11";
let currentTab = "rankings";
let selectedUnitId = null;
let mapMetric = "tier";

const filterState = {
  search: "",
  district: "",
  tier: "",
  trend: "",
  flaggedOnly: false,
  workloadSearch: "",
  sortKey: "rank",
  sortDir: "asc",
  page: 1,
  pageSize: 25,
};

const TIER_COLORS = {
  A: "#0d8a53",
  B: "#1d63b8",
  C: "#b45309",
  D: "#be123c",
};

async function init() {
  const [wapiRes, geoRes] = await Promise.all([
    fetch("wapi_data.json"),
    fetch("bihar_districts_light.geojson"),
  ]);
  WAPI_DATA = await wapiRes.json();
  BIHAR_GEO = await geoRes.json();
  currentPeriodId = WAPI_DATA.default_period || "2026-11";

  populatePeriodSelect();
  bindEvents();
  renderAll();
}

function populatePeriodSelect() {
  const sel = document.getElementById("period-select");
  const list = WAPI_DATA.period_list.filter((p) => p.type === currentPeriodType);
  sel.innerHTML = list.map((p) => `<option value="${p.id}">${p.label}</option>`).join("");
  if (!list.some((p) => p.id === currentPeriodId)) {
    currentPeriodId = list[0]?.id || WAPI_DATA.default_period;
  }
  sel.value = currentPeriodId;
}

function bindEvents() {
  document.querySelectorAll(".period-type-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".period-type-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentPeriodType = btn.dataset.ptype;
      populatePeriodSelect();
      renderAll();
    });
  });

  document.getElementById("period-select").addEventListener("change", (e) => {
    currentPeriodId = e.target.value;
    renderAll();
  });

  document.querySelectorAll(".level-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".level-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentLevel = btn.dataset.level;
      filterState.district = "";
      filterState.workloadSearch = "";
      document.getElementById("workload-search").value = "";
      selectedUnitId = null;
      renderAll();
    });
  });

  document.querySelectorAll(".flow-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  document.getElementById("map-metric").addEventListener("change", (e) => {
    mapMetric = e.target.value;
    renderBiharMap();
  });

  document.getElementById("search-input").addEventListener("input", (e) => {
    filterState.search = e.target.value.trim().toLowerCase();
    filterState.page = 1;
    renderRankingsTable();
  });

  document.getElementById("filter-district").addEventListener("change", (e) => {
    filterState.district = e.target.value;
    filterState.page = 1;
    renderRankingsTable();
    renderBiharMap();
  });

  document.getElementById("filter-trend").addEventListener("change", (e) => {
    filterState.trend = e.target.value;
    filterState.page = 1;
    renderRankingsTable();
  });

  document.getElementById("filter-flagged").addEventListener("change", (e) => {
    filterState.flaggedOnly = e.target.checked;
    filterState.page = 1;
    renderRankingsTable();
  });

  document.querySelectorAll(".tier-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".tier-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      filterState.tier = pill.dataset.tier;
      filterState.page = 1;
      renderRankingsTable();
    });
  });

  document.querySelectorAll("#rankings-table th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (filterState.sortKey === key) {
        filterState.sortDir = filterState.sortDir === "asc" ? "desc" : "asc";
      } else {
        filterState.sortKey = key;
        filterState.sortDir = key === "rank" || key === "name" ? "asc" : "desc";
      }
      renderRankingsTable();
    });
  });

  document.getElementById("scorecard-select").addEventListener("change", (e) => {
    selectedUnitId = e.target.value;
    document.getElementById("sim-unit-select").value = selectedUnitId;
    renderScorecard();
    renderSimulation();
  });

  document.getElementById("sim-unit-select").addEventListener("change", (e) => {
    selectedUnitId = e.target.value;
    document.getElementById("scorecard-select").value = selectedUnitId;
    renderScorecard();
    renderSimulation();
  });

  document.getElementById("btn-open-sim").addEventListener("click", () => {
    renderSimulation();
    switchTab("simulation");
  });

  document.getElementById("btn-sim-reset").addEventListener("click", () => {
    renderSimulation();
  });

  document.getElementById("workload-search").addEventListener("input", (e) => {
    filterState.workloadSearch = e.target.value.trim().toLowerCase();
    renderWorkloadTab();
  });
}

function switchTab(tabName) {
  currentTab = tabName;
  document.querySelectorAll(".flow-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
}

function getPeriodObj() {
  return WAPI_DATA.periods[currentPeriodId];
}

function getLevelObj() {
  return getPeriodObj()[currentLevel];
}

function renderAll() {
  const pObj = getPeriodObj();
  const pMeta = pObj.meta;
  const typeWord = pMeta.type === "quarterly" ? "Quarterly Window" : "Monthly Window";
  document.getElementById("active-window-label").innerHTML = `${typeWord}: <strong>${pMeta.start} to ${pMeta.end}</strong>`;
  document.getElementById("count-blocks").textContent = pObj.blocks.ranked.length;
  document.getElementById("count-districts").textContent = pObj.districts.ranked.length;

  const levelObj = getLevelObj();
  const units = levelObj.ranked;
  if (!selectedUnitId || !units.some((u) => u.id === selectedUnitId)) {
    selectedUnitId = units[0]?.id || null;
  }

  document.getElementById("kpi-total").textContent = units.length;
  document.getElementById("kpi-total-sub").textContent =
    currentLevel === "blocks" ? "Circles / Anchals (≥ 30 cases)" : "All 38 Bihar Districts";
  document.getElementById("kpi-tier-a").textContent = units.filter((u) => u.tier === "A").length;
  document.getElementById("kpi-flagged").textContent = units.filter((u) => u.floor_flags.length > 0).length;
  document.getElementById("kpi-median-l").textContent = levelObj.validation.median_L;

  const distSel = document.getElementById("filter-district");
  if (currentLevel === "districts") {
    distSel.style.display = "none";
  } else {
    distSel.style.display = "";
    const dists = [...new Set(units.map((u) => u.district))].sort();
    distSel.innerHTML = `<option value="">All Districts (${dists.length})</option>` +
      dists.map((d) => `<option value="${d}">${d}</option>`).join("");
  }

  const optionsHtml = units
    .map((u) => `<option value="${u.id}">#${u.rank} · ${u.name}${currentLevel === "blocks" ? ` (${u.district})` : ""} — ${u.score}</option>`)
    .join("");
  const scSel = document.getElementById("scorecard-select");
  const simSel = document.getElementById("sim-unit-select");
  scSel.innerHTML = optionsHtml;
  simSel.innerHTML = optionsHtml;
  if (selectedUnitId) {
    scSel.value = selectedUnitId;
    simSel.value = selectedUnitId;
  }

  renderBiharMap();
  renderRankingsTable();
  renderScorecard();
  renderSimulation();
  renderWorkloadTab();
}

function scoreToColor(score) {
  if (score >= 60) return "#0d8a53";
  if (score >= 50) return "#2ea06e";
  if (score >= 42) return "#3b82f6";
  if (score >= 34) return "#d97706";
  return "#be123c";
}

function workloadToColor(L, maxL) {
  const ratio = Math.min(1, Math.max(0, L / Math.max(1, maxL)));
  const r = Math.round(219 - ratio * 185);
  const g = Math.round(234 - ratio * 145);
  const b = Math.round(254 - ratio * 65);
  return `rgb(${r},${g},${b})`;
}

function renderBiharMap() {
  if (!BIHAR_GEO || !WAPI_DATA) return;
  const distRanked = getPeriodObj().districts.ranked;
  const distMap = new Map(distRanked.map((d) => [d.name, d]));
  const maxL = Math.max(...distRanked.map((d) => d.L), 1);

  const cosLat = Math.cos((25.6 * Math.PI) / 180);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const scanRing = (ring) => {
    for (const [lon, lat] of ring) {
      const x = lon * cosLat;
      const y = -lat;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  };
  for (const ft of BIHAR_GEO.features) {
    const g = ft.geometry;
    if (g.type === "Polygon") g.coordinates.forEach(scanRing);
    else if (g.type === "MultiPolygon") g.coordinates.forEach((p) => p.forEach(scanRing));
  }

  const W = 380, H = 290, pad = 10;
  const scale = Math.min((W - 2 * pad) / (maxX - minX), (H - 2 * pad) / (maxY - minY));
  const offX = (W - (maxX - minX) * scale) / 2;
  const offY = (H - (maxY - minY) * scale) / 2;

  const ringToPath = (ring) =>
    ring
      .map(([lon, lat], i) => {
        const x = offX + (lon * cosLat - minX) * scale;
        const y = offY + (-lat - minY) * scale;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join("") + "Z";

  const paths = BIHAR_GEO.features
    .map((ft) => {
      const dName = ft.properties.district_clean;
      const dObj = distMap.get(dName);
      let fill = "#cbd5e1";
      if (dObj) {
        if (mapMetric === "tier") fill = TIER_COLORS[dObj.tier] || "#64748b";
        else if (mapMetric === "score") fill = scoreToColor(dObj.score);
        else fill = workloadToColor(dObj.L, maxL);
      }
      const isSelected = filterState.district === dName;
      const g = ft.geometry;
      const dPath =
        g.type === "Polygon"
          ? g.coordinates.map(ringToPath).join(" ")
          : g.coordinates.map((p) => p.map(ringToPath).join(" ")).join(" ");
      const tip = dObj
        ? `${dName} · Rank #${dObj.rank} · Score ${dObj.score} (Tier ${dObj.tier}) · L=${dObj.L}`
        : dName;
      return `<path class="district-shape ${isSelected ? "selected" : ""}" data-district="${dName}" d="${dPath}" fill="${fill}">
        <title>${tip}</title>
      </path>`;
    })
    .join("");

  const container = document.getElementById("bihar-map-container");
  const tooltip = document.getElementById("map-tooltip");
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${paths}</svg>`;

  container.querySelectorAll(".district-shape").forEach((el) => {
    el.addEventListener("mousemove", (e) => {
      const dName = el.dataset.district;
      const dObj = distMap.get(dName);
      if (dObj) {
        tooltip.innerHTML = `<strong>${dName}</strong> · Rank #${dObj.rank}<br/>Score: <strong>${dObj.score.toFixed(1)}</strong> (Tier ${dObj.tier}) · L = ${dObj.L}`;
      } else {
        tooltip.innerHTML = `<strong>${dName}</strong>`;
      }
      tooltip.hidden = false;
      tooltip.style.left = `${e.clientX + 12}px`;
      tooltip.style.top = `${e.clientY + 12}px`;
    });
    el.addEventListener("mouseleave", () => {
      tooltip.hidden = true;
    });
    el.addEventListener("click", () => {
      const dName = el.dataset.district;
      if (currentLevel === "blocks") {
        filterState.district = filterState.district === dName ? "" : dName;
        filterState.page = 1;
        document.getElementById("filter-district").value = filterState.district;
        renderRankingsTable();
        renderBiharMap();
      } else {
        const dObj = distMap.get(dName);
        if (dObj) {
          selectedUnitId = dObj.id;
          document.getElementById("scorecard-select").value = selectedUnitId;
          document.getElementById("sim-unit-select").value = selectedUnitId;
          renderScorecard();
          renderSimulation();
          switchTab("scorecard");
        }
      }
    });
  });

  const sub = document.getElementById("map-sub");
  sub.textContent =
    currentLevel === "blocks"
      ? filterState.district
        ? `Filtered to ${filterState.district} (click again to clear)`
        : "Click a district to filter blocks"
      : "Click a district to open Scorecard";

  const legend = document.getElementById("map-legend");
  if (mapMetric === "tier") {
    legend.innerHTML = `
      <span><i class="dot tier-A-bg"></i> Tier A</span>
      <span><i class="dot tier-B-bg"></i> Tier B</span>
      <span><i class="dot tier-C-bg"></i> Tier C</span>
      <span><i class="dot tier-D-bg"></i> Tier D</span>
    `;
  } else if (mapMetric === "score") {
    legend.innerHTML = `
      <span><i class="dot" style="background:#0d8a53"></i> 60+</span>
      <span><i class="dot" style="background:#2ea06e"></i> 50–60</span>
      <span><i class="dot" style="background:#3b82f6"></i> 42–50</span>
      <span><i class="dot" style="background:#d97706"></i> 34–42</span>
      <span><i class="dot" style="background:#be123c"></i> &lt;34</span>
    `;
  } else {
    legend.innerHTML = `<span>Light blue = lower L &rarr; Deep blue = higher L (max ${maxL.toFixed(1)})</span>`;
  }
}

function fmtZ(z) {
  const sign = z > 0 ? "+" : "";
  const cls = z < -1.5 ? "z-warn" : z >= 0 ? "z-pos" : "z-neg";
  return `<span class="${cls}">${sign}${z.toFixed(2)}</span>`;
}

function fmtChg(chg) {
  if (chg > 0) return `<span class="chg-up">&#9650; +${chg}</span>`;
  if (chg < 0) return `<span class="chg-down">&#9660; ${chg}</span>`;
  return `<span class="chg-flat">–</span>`;
}

function renderRankingsTable() {
  const units = getLevelObj().ranked;
  let filtered = units.filter((u) => {
    if (filterState.search) {
      const hay = `${u.name} ${u.district}`.toLowerCase();
      if (!hay.includes(filterState.search)) return false;
    }
    if (filterState.district && u.district !== filterState.district) return false;
    if (filterState.tier && u.tier !== filterState.tier) return false;
    if (filterState.trend && u.trend_90 !== filterState.trend) return false;
    if (filterState.flaggedOnly && u.floor_flags.length === 0) return false;
    return true;
  });

  const k = filterState.sortKey;
  const dir = filterState.sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    if (k === "name") return a.name.localeCompare(b.name) * dir;
    return ((a[k] ?? 0) - (b[k] ?? 0)) * dir;
  });

  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / filterState.pageSize));
  if (filterState.page > totalPages) filterState.page = totalPages;
  const startIdx = (filterState.page - 1) * filterState.pageSize;
  const pageRows = filtered.slice(startIdx, startIdx + filterState.pageSize);

  const tbody = document.getElementById("rankings-tbody");
  tbody.innerHTML = pageRows
    .map((u) => {
      const flagsHtml = u.diag_flags.length
        ? u.diag_flags
            .map((f) => `<span class="flag-chip ${f === "Data Anomaly" ? "flag-anomaly" : ""}">${f}</span>`)
            .join("")
        : `<span class="chg-flat">–</span>`;
      const unitSub =
        currentLevel === "blocks"
          ? `<div class="hint-text">${u.district} · #${u.within_dist_rank} in district</div>`
          : `<div class="hint-text">${u.circles} circles · ${u.E} staff</div>`;
      const capNote = u.tier_capped ? ` <span title="Capped from Tier A by Floor Rule">*</span>` : "";
      const barCol = TIER_COLORS[u.tier] || "#3b82f6";

      return `<tr data-id="${u.id}">
        <td><strong>#${u.rank}</strong></td>
        <td>${fmtChg(u.wk_chg)}</td>
        <td><strong>${u.name}</strong>${unitSub}</td>
        <td>
          <div class="score-cell">
            <strong>${u.score.toFixed(1)}</strong>
            <div class="score-bar-bg"><div class="score-bar-fill" style="width:${u.score}%;background:${barCol};"></div></div>
          </div>
        </td>
        <td><span class="tier-badge tier-${u.tier}-badge">Tier ${u.tier}${capNote}</span></td>
        <td>${flagsHtml}</td>
        <td><span class="trend-chip trend-${u.trend_90}">${u.trend_90}</span></td>
      </tr>`;
    })
    .join("");

  tbody.querySelectorAll("tr").forEach((tr) => {
    tr.addEventListener("click", () => {
      selectedUnitId = tr.dataset.id;
      document.getElementById("scorecard-select").value = selectedUnitId;
      document.getElementById("sim-unit-select").value = selectedUnitId;
      renderScorecard();
      renderSimulation();
      switchTab("scorecard");
    });
  });

  const endIdx = Math.min(startIdx + pageRows.length, totalFiltered);
  document.getElementById("table-showing").textContent =
    totalFiltered === 0 ? "No matching units" : `Showing ${startIdx + 1}–${endIdx} of ${totalFiltered} units`;

  const pagBar = document.getElementById("table-pagination");
  if (totalPages <= 1) {
    pagBar.innerHTML = `<span class="hint-text">Click any row to view Scorecard</span>`;
  } else {
    pagBar.innerHTML = `
      <button class="page-btn" id="pg-prev" ${filterState.page <= 1 ? "disabled" : ""}>&larr; Prev</button>
      <span class="hint-text">Page ${filterState.page} / ${totalPages}</span>
      <button class="page-btn" id="pg-next" ${filterState.page >= totalPages ? "disabled" : ""}>Next &rarr;</button>
    `;
    document.getElementById("pg-prev")?.addEventListener("click", () => {
      filterState.page = Math.max(1, filterState.page - 1);
      renderRankingsTable();
    });
    document.getElementById("pg-next")?.addEventListener("click", () => {
      filterState.page = Math.min(totalPages, filterState.page + 1);
      renderRankingsTable();
    });
  }
}

function renderScorecard() {
  const levelObj = getLevelObj();
  const u = levelObj.ranked.find((x) => x.id === selectedUnitId) || levelObj.ranked[0];
  if (!u) return;

  const pillars = [
    { key: "D", name: "Disposal", weight: "35%", z: u.z_D, actual: `${u.D_raw}%`, expected: `${u.exp_D}%`, note: `${u.X.toLocaleString()} cleared of ${u.W.toLocaleString()} work on desk` },
    { key: "T", name: "Timeliness", weight: "25%", z: u.z_T, actual: `${u.T_raw}%`, expected: `${u.exp_T}%`, note: `Share of disposed cases served on time` },
    { key: "P", name: "Pendency", weight: "25%", z: u.z_P, actual: `${u.PB_raw} mo (${u.PA_raw}% old)`, expected: `${u.exp_PB} mo (${u.exp_PA}% old)`, note: `${u.CP.toLocaleString()} pending (${u.AG.toLocaleString()} aged > 30d)` },
    { key: "Q", name: "Quality", weight: "15%", z: u.z_Q, actual: `${u.Q_raw}% rework`, expected: `${u.exp_Q}% rework`, note: `${u.V.toLocaleString()} reverted or rejected` },
  ];

  const weakest = [...pillars].sort((a, b) => a.z - b.z)[0];
  const leverText =
    weakest.key === "P"
      ? `Clearing closing pending (${u.CP.toLocaleString()} cases, ${u.AG.toLocaleString()} aged > 30d) lowers Backlog Months and Aged Share, raising Pendency most.`
      : weakest.key === "D"
      ? `Increasing 30-day disposals (currently ${u.D_raw}% vs ${u.exp_D}% expected at L=${u.L}) directly lifts the 35%-weighted Disposal pillar.`
      : weakest.key === "T"
      ? `Serving more disposed cases within statutory timelines (currently ${u.T_raw}% vs ${u.exp_T}% expected) raises Timeliness.`
      : `Reducing reverted/rejected cases (currently ${u.Q_raw}% vs ${u.exp_Q}% expected) clears the Quality rework drag.`;

  const childBlocks =
    currentLevel === "districts"
      ? getPeriodObj().blocks.ranked.filter((b) => b.district === u.name)
      : [];

  const childBlocksCard =
    currentLevel === "districts"
      ? `<div class="card">
          <div class="card-header">
            <h3>Blocks / Anchals in ${u.name} (${childBlocks.length} blocks)</h3>
            <p class="card-sub">Ordered by rank within ${u.name}. Click any block row to inspect its full Block Scorecard.</p>
          </div>
          <div class="table-wrap">
            <table class="data-table" id="district-blocks-table">
              <thead>
                <tr>
                  <th>Dist. Rank</th>
                  <th>State Rank</th>
                  <th>Block / Anchal</th>
                  <th>WAPI Score</th>
                  <th>Tier</th>
                  <th>Workload (L)</th>
                  <th>Disposal (%)</th>
                  <th>Pending (CP)</th>
                  <th>90-Day Trend</th>
                </tr>
              </thead>
              <tbody>
                ${childBlocks
                  .map((b) => {
                    const barCol = TIER_COLORS[b.tier] || "#3b82f6";
                    return `<tr data-block-id="${b.id}">
                      <td><strong>#${b.within_dist_rank}</strong></td>
                      <td>#${b.rank}</td>
                      <td><strong>${b.name}</strong></td>
                      <td>
                        <div class="score-cell">
                          <strong>${b.score.toFixed(1)}</strong>
                          <div class="score-bar-bg"><div class="score-bar-fill" style="width:${b.score}%;background:${barCol};"></div></div>
                        </div>
                      </td>
                      <td><span class="tier-badge tier-${b.tier}-badge">Tier ${b.tier}</span></td>
                      <td>${b.L} <span class="hint-text">(${b.E} staff)</span></td>
                      <td>${b.D_raw}%</td>
                      <td>${b.CP.toLocaleString()}</td>
                      <td><span class="trend-chip trend-${b.trend_90}">${b.trend_90}</span></td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`
      : "";

  document.getElementById("scorecard-content").innerHTML = `
    <div class="card">
      <div class="sc-hero">
        <div class="sc-title">
          <h2>${u.name} <span class="tier-badge tier-${u.tier}-badge">Tier ${u.tier}</span></h2>
          <p>${currentLevel === "blocks" ? `District: <strong>${u.district}</strong> · Within-District Rank: <strong>#${u.within_dist_rank} of ${u.within_dist_total}</strong>` : `All-Bihar District Ranking · ${u.circles} Circles / ${u.halkas} Halkas`}</p>
          <p>Workload: <strong>${u.L} new cases/staff</strong> (${u.R.toLocaleString()} new cases, ${u.E} staff) · Old Raw Disposal Rank: <strong>#${u.raw_disposal_rank}</strong></p>
        </div>
        <div class="sc-score-box">
          <div class="kpi-label">WAPI Composite Score</div>
          <div class="sc-score-big">${u.score.toFixed(1)} <span style="font-size:15px;color:var(--muted);font-weight:500;">/ 100</span></div>
          <div style="margin-top:4px;">Statewide Rank: <strong>#${u.rank}</strong> (${fmtChg(u.wk_chg)} WoW) · 90d Trend: <span class="trend-chip trend-${u.trend_90}">${u.trend_90}</span></div>
        </div>
      </div>

      <div class="sc-lever ${u.floor_flags.length ? "warn" : ""}">
        <strong>What Moves the Score Most:</strong> Weakest area is <strong>${weakest.name}</strong>. ${leverText}
        ${u.floor_flags.length ? `<br/><strong>Alert:</strong> Flagged on <em>${u.floor_flags.join(", ")}</em> — unit is capped at Tier B until resolved.` : ""}
      </div>

      <div class="pillar-cards-grid">
        ${pillars
          .map((p) => {
            const good = p.z >= 0;
            const barPct = Math.max(10, Math.min(100, Math.round(((p.z + 3) / 6) * 100)));
            const barColor = good ? "var(--emerald)" : "var(--rose)";
            return `<div class="pillar-card">
              <div class="pillar-card-head">
                <strong>${p.name} (${p.weight})</strong>
                <span class="pillar-status ${good ? "status-good" : "status-bad"}">${good ? "Above Expected" : "Below Expected"}</span>
              </div>
              <div class="pillar-bar-track"><div class="pillar-bar-fill" style="width:${barPct}%;background:${barColor};"></div></div>
              <div class="pillar-nums">Actual: <strong>${p.actual}</strong> &middot; Expected: <strong>${p.expected}</strong></div>
              <div class="hint-text">${p.note}</div>
            </div>`;
          })
          .join("")}
      </div>
    </div>

    ${childBlocksCard}

    <div class="card">
      <div class="card-header">
        <h3>Monthly &amp; Quarterly Performance History — ${u.name}</h3>
        <p class="card-sub">Case handling volume, disposal rate, WAPI Score, and Rank across all available months and quarters.</p>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Period</th>
              <th>Type</th>
              <th>WAPI Rank</th>
              <th>WAPI Score</th>
              <th>Tier</th>
              <th>New Cases (R)</th>
              <th>Disposed (X)</th>
              <th>Disposal Rate</th>
            </tr>
          </thead>
          <tbody>
            ${WAPI_DATA.period_list
              .map((pm) => {
                const rec = WAPI_DATA.periods[pm.id]?.[currentLevel]?.ranked.find((x) => x.id === u.id);
                if (!rec) return "";
                const isActive = pm.id === currentPeriodId;
                return `<tr style="${isActive ? "background:#f0fdfa;font-weight:600;" : ""}">
                  <td>${pm.label}</td>
                  <td><span class="hint-text" style="text-transform:capitalize;">${pm.type}</span></td>
                  <td>#${rec.rank}</td>
                  <td><strong>${rec.score.toFixed(1)}</strong></td>
                  <td><span class="tier-badge tier-${rec.tier}-badge">Tier ${rec.tier}</span></td>
                  <td>${rec.R.toLocaleString()}</td>
                  <td>${rec.X.toLocaleString()}</td>
                  <td>${rec.D_raw}%</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (currentLevel === "districts") {
    document.querySelectorAll("#district-blocks-table tbody tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const blockId = tr.dataset.blockId;
        currentLevel = "blocks";
        document.querySelectorAll(".level-btn").forEach((b) => b.classList.toggle("active", b.dataset.level === "blocks"));
        selectedUnitId = blockId;
        renderAll();
        switchTab("scorecard");
      });
    });
  }
}

function renderSimulation() {
  const levelObj = getLevelObj();
  const u = levelObj.ranked.find((x) => x.id === selectedUnitId) || levelObj.ranked[0];
  if (!u) return;

  const container = document.getElementById("simulation-content");
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>30-Day Rolling Window Operational Simulator — ${u.name}</h3>
        <p class="card-sub">Adjust 30-day counts below to simulate how staffing, inflows, disposals, timeliness, and rework impact WAPI Score and Tier.</p>
      </div>

      <div class="sim-compare-grid" id="sim-compare-boxes"></div>

      <div class="preset-bar">
        <span class="hint-text"><strong>Quick Scenarios:</strong></span>
        <button class="preset-btn" id="preset-clear-25">Clear 25% More Pending</button>
        <button class="preset-btn" id="preset-timely-90">Hit 90% Timeliness</button>
        <button class="preset-btn" id="preset-add-staff">+2 Additional Staff</button>
      </div>

      <div class="sim-grid">
        <div class="sim-ctrl">
          <label><span>Opening Pending (O)</span><strong id="sim-o-val">${u.O.toLocaleString()}</strong></label>
          <input type="range" id="sim-o" min="0" max="${Math.max(100, Math.round(u.O * 2 + 50))}" value="${u.O}" />
        </div>
        <div class="sim-ctrl">
          <label><span>New Applications (R)</span><strong id="sim-r-val">${u.R.toLocaleString()}</strong></label>
          <input type="range" id="sim-r" min="${Math.max(10, Math.round(u.R * 0.25))}" max="${Math.max(100, Math.round(u.R * 2.5 + 50))}" value="${u.R}" />
        </div>
        <div class="sim-ctrl">
          <label><span>Disposed Cases (X)</span><strong id="sim-x-val">${u.X.toLocaleString()}</strong></label>
          <input type="range" id="sim-x" min="${Math.max(10, Math.round(u.X * 0.25))}" max="${Math.max(u.W * 2, u.X + 100)}" value="${u.X}" />
        </div>
        <div class="sim-ctrl">
          <label><span>Timely Service Rate (%)</span><strong id="sim-t-val">${u.T_raw}%</strong></label>
          <input type="range" id="sim-t" min="20" max="100" step="0.5" value="${u.T_raw}" />
        </div>
        <div class="sim-ctrl">
          <label><span>Reverted / Rejected (V)</span><strong id="sim-v-val">${u.V.toLocaleString()}</strong></label>
          <input type="range" id="sim-v" min="0" max="${Math.max(20, Math.round(u.V * 2 + 20))}" value="${u.V}" />
        </div>
        <div class="sim-ctrl">
          <label><span>In-Position Staff (E)</span><strong id="sim-e-val">${u.E}</strong></label>
          <input type="range" id="sim-e" min="${Math.max(2, Math.round(u.E * 0.5))}" max="${Math.max(10, Math.round(u.E * 2))}" value="${u.E}" />
        </div>
      </div>

      <div class="sim-result" id="sim-result"></div>
    </div>
  `;

  const simIds = ["sim-o", "sim-r", "sim-x", "sim-t", "sim-v", "sim-e"];
  const params = levelObj.model_params;
  const invLogit = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  const cpCorrection = u.CP - Math.max(0, u.O + u.R - u.X);

  const updateSim = () => {
    const O_new = Number(document.getElementById("sim-o").value);
    const R_new = Math.max(1, Number(document.getElementById("sim-r").value));
    const W_new = O_new + R_new;
    const X_new = Math.min(W_new, Number(document.getElementById("sim-x").value));
    const T_pct = Number(document.getElementById("sim-t").value);
    const V_new = Math.min(X_new, Number(document.getElementById("sim-v").value));
    const E_new = Math.max(1, Number(document.getElementById("sim-e").value));

    document.getElementById("sim-o-val").textContent = O_new.toLocaleString();
    document.getElementById("sim-r-val").textContent = R_new.toLocaleString();
    document.getElementById("sim-x-val").textContent = X_new.toLocaleString();
    document.getElementById("sim-t-val").textContent = `${T_pct.toFixed(1)}%`;
    document.getElementById("sim-v-val").textContent = V_new.toLocaleString();
    document.getElementById("sim-e-val").textContent = E_new;

    const L_new = R_new / E_new;
    const lnL_new = Math.log(L_new);
    const CP_new = Math.max(0, W_new - X_new + cpCorrection);
    const AG_new = Math.max(0, CP_new - R_new);

    const D_new = (X_new / Math.max(1, W_new)) * 100;
    const PB_new = CP_new / R_new;
    const PA_new = CP_new > 0 ? (AG_new / CP_new) * 100 : 0;
    const Q_new = (V_new / Math.max(1, X_new)) * 100;

    const expD_new = invLogit(params.D.b0 + params.D.b1 * lnL_new) * 100;
    const expT_new = invLogit(params.T.b0 + params.T.b1 * lnL_new) * 100;
    const expPB_new = Math.max(0, Math.exp(params.PB.b0 + params.PB.b1 * lnL_new) - 1);
    const expPA_new = invLogit(params.PA.b0 + params.PA.b1 * lnL_new) * 100;
    const expQ_new = invLogit(params.Q.b0 + params.Q.b1 * lnL_new) * 100;

    const lamD = W_new / (W_new + params.D.kappa);
    const lamT = X_new / (X_new + params.T.kappa);
    const lamQ = X_new / (X_new + params.Q.kappa);

    const dZ_D = (((D_new - expD_new) - (u.D_raw - u.exp_D)) / 10.0) * lamD;
    const dZ_T = (((T_pct - expT_new) - (u.T_raw - u.exp_T)) / 12.0) * lamT;
    const dZ_P = ((((u.PB_raw - u.exp_PB) - (PB_new - expPB_new)) / 0.6) * 0.5 + (((u.PA_raw - u.exp_PA) - (PA_new - expPA_new)) / 15.0) * 0.5);
    const dZ_Q = (((u.Q_raw - u.exp_Q) - (Q_new - expQ_new)) / 4.0) * lamQ;

    const zD_s = Math.max(-3, Math.min(3, u.z_D + dZ_D));
    const zT_s = Math.max(-3, Math.min(3, u.z_T + dZ_T));
    const zP_s = Math.max(-3, Math.min(3, u.z_P + dZ_P));
    const zQ_s = Math.max(-3, Math.min(3, u.z_Q + dZ_Q));

    const S_orig = 0.35 * u.z_D + 0.25 * u.z_T + 0.25 * u.z_P + 0.15 * u.z_Q;
    const S_sim = 0.35 * zD_s + 0.25 * zT_s + 0.25 * zP_s + 0.15 * zQ_s;
    const s_std = levelObj.validation.S_std || 1.0;
    const score_sim = Math.max(0, Math.min(100, u.score + (15.0 * (S_sim - S_orig)) / s_std));
    const delta = score_sim - u.score;

    const simFlags = [];
    if (zD_s < -1.5) simFlags.push("Disposal");
    if (zT_s < -1.5) simFlags.push("Timeliness");
    if (zP_s < -1.5) simFlags.push("Pendency");
    if (zQ_s < -1.5) simFlags.push("Quality");

    const approxRank = levelObj.ranked.filter((p) => p.id !== u.id && p.score > score_sim).length + 1;
    const pct = approxRank / levelObj.ranked.length;
    let projTier = pct <= 0.25 ? "A" : pct <= 0.5 ? "B" : pct <= 0.75 ? "C" : "D";
    if (projTier === "A" && simFlags.length) projTier = "B";

    document.getElementById("sim-compare-boxes").innerHTML = `
      <div class="sim-box">
        <div class="kpi-label">Actual 30-Day Baseline</div>
        <div style="font-size:24px;font-weight:800;color:var(--navy);margin:4px 0;">${u.score.toFixed(1)} <span class="tier-badge tier-${u.tier}-badge">Tier ${u.tier}</span></div>
        <div class="hint-text">Rank #${u.rank} · L = ${u.L} · W = ${u.W.toLocaleString()} · CP = ${u.CP.toLocaleString()}</div>
      </div>
      <div class="sim-box projected">
        <div class="kpi-label">Simulated 30-Day Outcome</div>
        <div style="font-size:24px;font-weight:800;color:var(--navy);margin:4px 0;">
          ${score_sim.toFixed(1)}
          <span class="tier-badge tier-${projTier}-badge">Tier ${projTier}</span>
          <span style="font-size:15px;color:${delta >= 0 ? "var(--emerald)" : "var(--rose)"};">(${delta >= 0 ? "+" : ""}${delta.toFixed(1)})</span>
        </div>
        <div class="hint-text">Est. Rank ~#${approxRank} · L = ${L_new.toFixed(1)} · W = ${W_new.toLocaleString()} · CP = ${CP_new.toLocaleString()} (${AG_new.toLocaleString()} aged)</div>
      </div>
      <div class="sim-box">
        <div class="kpi-label">Simulated Pillar z-Scores</div>
        <div style="margin-top:6px;display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:13px;">
          <div>Disp (z<sub>D</sub>): ${fmtZ(zD_s)}</div>
          <div>Time (z<sub>T</sub>): ${fmtZ(zT_s)}</div>
          <div>Pend (z<sub>P</sub>): ${fmtZ(zP_s)}</div>
          <div>Qual (z<sub>Q</sub>): ${fmtZ(zQ_s)}</div>
        </div>
      </div>
    `;

    document.getElementById("sim-result").innerHTML = `
      <div>
        <strong>Simulated Raw vs. Expected:</strong>
        Disposal ${D_new.toFixed(1)}% (exp ${expD_new.toFixed(1)}%) ·
        Timeliness ${T_pct.toFixed(1)}% (exp ${expT_new.toFixed(1)}%) ·
        Backlog ${PB_new.toFixed(2)} mo (exp ${expPB_new.toFixed(2)}) ·
        Rework ${Q_new.toFixed(1)}% (exp ${expQ_new.toFixed(1)}%)
      </div>
      <div>
        ${simFlags.length ? `Floor Flags: <strong>${simFlags.join(", ")}</strong>` : "No Floor-Rule Flags"}
      </div>
    `;
  };

  simIds.forEach((id) => document.getElementById(id).addEventListener("input", updateSim));

  document.getElementById("preset-clear-25").addEventListener("click", () => {
    const el = document.getElementById("sim-x");
    const extra = Math.round(u.CP * 0.25);
    el.value = Math.min(Number(el.max), Number(el.value) + extra);
    updateSim();
  });
  document.getElementById("preset-timely-90").addEventListener("click", () => {
    document.getElementById("sim-t").value = 90;
    updateSim();
  });
  document.getElementById("preset-add-staff").addEventListener("click", () => {
    const el = document.getElementById("sim-e");
    el.value = Math.min(Number(el.max), Number(el.value) + 2);
    updateSim();
  });

  updateSim();
}

function renderWorkloadTab() {
  const levelObj = getLevelObj();
  const units = levelObj.ranked; // Already sorted by WAPI Rank (#1, #2, ...)
  const label = currentLevel === "blocks" ? "Block / Anchal" : "District";

  document.getElementById("workload-table-title").textContent =
    `${label} Rank-Ordered Workload & Fairness Comparison (${units.length} units)`;

  const topWorkloadBeat = [...units]
    .filter((u) => u.L >= levelObj.validation.median_L && u.D_raw > u.exp_D)
    .sort((a, b) => (b.D_raw - b.exp_D) - (a.D_raw - a.exp_D))[0] || units[0];

  const biggestGain = [...units]
    .sort((a, b) => (b.raw_disposal_rank - b.rank) - (a.raw_disposal_rank - a.rank))[0] || units[0];

  document.getElementById("workload-kpis").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Typical Workload (Median L)</div>
      <div class="kpi-value">${levelObj.validation.median_L}</div>
      <div class="kpi-sub">New cases per staff in 30 days</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Top Heavy-Workload Outperformer</div>
      <div class="kpi-value text-emerald" style="font-size:20px;">${topWorkloadBeat.name}</div>
      <div class="kpi-sub">L = ${topWorkloadBeat.L} · Cleared ${topWorkloadBeat.D_raw}% vs ${topWorkloadBeat.exp_D}% expected</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Biggest Fairness Gain</div>
      <div class="kpi-value text-blue" style="font-size:20px;">${biggestGain.name}</div>
      <div class="kpi-sub">Moved from Raw #${biggestGain.raw_disposal_rank} &rarr; WAPI #${biggestGain.rank} (+${biggestGain.raw_disposal_rank - biggestGain.rank})</div>
    </div>
  `;

  const q = filterState.workloadSearch;
  const filtered = units.filter((u) => {
    if (!q) return true;
    return `${u.name} ${u.district}`.toLowerCase().includes(q);
  });

  const tbody = document.getElementById("workload-tbody");
  tbody.innerHTML = filtered
    .map((u) => {
      const diff = u.D_raw - u.exp_D;
      const diffStr = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`;
      const diffCls = diff >= 0 ? "chg-up" : "chg-down";
      const shift = u.raw_disposal_rank - u.rank;
      const shiftStr = shift > 0 ? `+${shift}` : shift < 0 ? `${shift}` : "–";
      const shiftCls = shift > 0 ? "chg-up" : shift < 0 ? "chg-down" : "chg-flat";
      const sub = currentLevel === "blocks" ? `<div class="hint-text">${u.district}</div>` : "";

      return `<tr data-id="${u.id}">
        <td><strong>#${u.rank}</strong> <span class="tier-badge tier-${u.tier}-badge">${u.tier}</span></td>
        <td><strong>${u.name}</strong>${sub}</td>
        <td><strong>${u.L}</strong> <span class="hint-text">(${u.E} staff)</span></td>
        <td>${u.D_raw}%</td>
        <td>${u.exp_D}%</td>
        <td><span class="${diffCls}">${diffStr}</span></td>
        <td>#${u.raw_disposal_rank}</td>
        <td><span class="${shiftCls}">${shiftStr}</span></td>
      </tr>`;
    })
    .join("");

  tbody.querySelectorAll("tr").forEach((tr) => {
    tr.addEventListener("click", () => {
      selectedUnitId = tr.dataset.id;
      document.getElementById("scorecard-select").value = selectedUnitId;
      document.getElementById("sim-unit-select").value = selectedUnitId;
      renderScorecard();
      renderSimulation();
      switchTab("scorecard");
    });
  });

  document.getElementById("workload-showing").textContent = `Showing ${filtered.length} of ${units.length} units (ordered by WAPI Rank)`;
}

init();

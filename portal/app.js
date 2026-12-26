let WAPI_DATA = null;
let BIHAR_GEO = null;
let currentLevel = "blocks"; // "blocks" | "districts"
let currentPeriodType = "monthly"; // "monthly" | "quarterly"
let currentPeriodId = "2026-11";
let currentTab = "map";
let selectedUnitId = null;
let mapMetric = "tier";

const filterState = {
  workloadSearch: "",
};

const RANKING_CONFIGS = {
  districts: {
    tabId: "district-rankings",
    searchId: "dist-search-input",
    districtSelectId: null,
    flaggedId: "dist-filter-flagged",
    panelSelector: "#tab-district-rankings",
    tableId: "dist-rankings-table",
    tbodyId: "dist-rankings-tbody",
    showingId: "dist-table-showing",
    pagId: "dist-table-pagination",
    loadMoreId: "dist-btn-load-more",
  },
  blocks: {
    tabId: "block-rankings",
    searchId: "block-search-input",
    districtSelectId: "block-filter-district",
    flaggedId: "block-filter-flagged",
    panelSelector: "#tab-block-rankings",
    tableId: "block-rankings-table",
    tbodyId: "block-rankings-tbody",
    showingId: "block-table-showing",
    pagId: "block-table-pagination",
    loadMoreId: "block-btn-load-more",
  },
};

const rankingsState = {
  districts: { search: "", district: "", tier: "", flaggedOnly: false, sortKey: "rank", sortDir: "asc", visibleCount: 40, totalFiltered: 0 },
  blocks: { search: "", district: "", tier: "", flaggedOnly: false, sortKey: "rank", sortDir: "asc", visibleCount: 40, totalFiltered: 0 },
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

  document.querySelectorAll(".flow-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  document.getElementById("map-metric").addEventListener("change", (e) => {
    mapMetric = e.target.value;
    renderBiharMap();
  });

  bindRankingsEvents("districts");
  bindRankingsEvents("blocks");

  document.getElementById("scorecard-select").addEventListener("change", (e) => {
    selectedUnitId = e.target.value;
    renderScorecard();
  });

  document.getElementById("map-unit-jump").addEventListener("change", (e) => {
    if (!e.target.value) return;
    selectedUnitId = e.target.value;
    document.getElementById("scorecard-select").value = selectedUnitId;
    renderScorecard();
    switchTab("scorecard");
    e.target.value = "";
  });

  document.getElementById("workload-search").addEventListener("input", (e) => {
    filterState.workloadSearch = e.target.value.trim().toLowerCase();
    renderWorkloadTab();
  });

  document.querySelectorAll("#workload-level-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lvl = btn.dataset.level;
      if (currentLevel === lvl) return;
      currentLevel = lvl;
      selectedUnitId = null;
      renderAll();
    });
  });
}

function bindRankingsEvents(level) {
  const cfg = RANKING_CONFIGS[level];
  const st = rankingsState[level];

  document.getElementById(cfg.searchId).addEventListener("input", (e) => {
    st.search = e.target.value.trim().toLowerCase();
    st.visibleCount = 40;
    renderRankingsForLevel(level);
  });

  if (cfg.districtSelectId) {
    document.getElementById(cfg.districtSelectId).addEventListener("change", (e) => {
      st.district = e.target.value;
      st.visibleCount = 40;
      renderRankingsForLevel(level);
      renderBiharMap();
    });
  }

  document.getElementById(cfg.flaggedId).addEventListener("change", (e) => {
    st.flaggedOnly = e.target.checked;
    st.visibleCount = 40;
    renderRankingsForLevel(level);
  });

  document.querySelectorAll(`${cfg.panelSelector} .tier-pill`).forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(`${cfg.panelSelector} .tier-pill`).forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      st.tier = pill.dataset.tier;
      st.visibleCount = 40;
      renderRankingsForLevel(level);
    });
  });

  document.querySelectorAll(`#${cfg.tableId} th.sortable`).forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (st.sortKey === key) {
        st.sortDir = st.sortDir === "asc" ? "desc" : "asc";
      } else {
        st.sortKey = key;
        st.sortDir = key === "rank" || key === "name" ? "asc" : "desc";
      }
      renderRankingsForLevel(level);
    });
  });

  const sentinel = document.getElementById(cfg.pagId);
  if (sentinel && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && currentTab === cfg.tabId && st.visibleCount < st.totalFiltered) {
          st.visibleCount += 40;
          renderRankingsForLevel(level);
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(sentinel);
  }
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

  const levelObj = getLevelObj();
  const units = levelObj.ranked;
  if (!selectedUnitId || !units.some((u) => u.id === selectedUnitId)) {
    selectedUnitId = units[0]?.id || null;
  }

  const blockDistSel = document.getElementById("block-filter-district");
  if (blockDistSel) {
    const blockUnits = pObj.blocks.ranked;
    const dists = [...new Set(blockUnits.map((u) => u.district))].sort();
    const prevDist = rankingsState.blocks.district;
    blockDistSel.innerHTML = `<option value="">All Districts (${dists.length})</option>` +
      dists.map((d) => `<option value="${d}">${d}</option>`).join("");
    if (prevDist && dists.includes(prevDist)) {
      blockDistSel.value = prevDist;
    } else {
      rankingsState.blocks.district = "";
    }
  }

  const optionsHtml = units
    .map((u) => `<option value="${u.id}">#${u.rank} · ${u.name}${currentLevel === "blocks" ? ` (${u.district})` : ""} — ${u.score}</option>`)
    .join("");
  const scSel = document.getElementById("scorecard-select");
  scSel.innerHTML = optionsHtml;
  if (selectedUnitId) {
    scSel.value = selectedUnitId;
  }

  const jumpSel = document.getElementById("map-unit-jump");
  if (jumpSel) {
    jumpSel.innerHTML = `<option value="">Jump to Unit...</option>` + optionsHtml;
  }

  renderBiharMap();
  renderMapSnapshot();
  renderRankingsForLevel("districts");
  renderRankingsForLevel("blocks");
  renderScorecard();
  renderWorkloadTab();
  document.querySelectorAll("#workload-level-switch .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.level === currentLevel);
  });
}

function ratioToGradient(ratio) {
  const t = Math.min(1, Math.max(0, ratio));
  const r = t < 0.5 ? Math.round(191 + (37 - 191) * (t * 2)) : Math.round(37 + (30 - 37) * ((t - 0.5) * 2));
  const g = t < 0.5 ? Math.round(219 + (99 - 219) * (t * 2)) : Math.round(99 + (58 - 99) * ((t - 0.5) * 2));
  const b = t < 0.5 ? Math.round(254 + (235 - 254) * (t * 2)) : Math.round(235 + (138 - 235) * ((t - 0.5) * 2));
  return `rgb(${r},${g},${b})`;
}

function scoreToColor(score, minScore, maxScore) {
  return ratioToGradient((score - minScore) / Math.max(1, maxScore - minScore));
}

function workloadToColor(L, minL, maxL) {
  return ratioToGradient((L - minL) / Math.max(1, maxL - minL));
}

function renderBiharMap() {
  if (!BIHAR_GEO || !WAPI_DATA) return;
  const distRanked = getPeriodObj().districts.ranked;
  const distMap = new Map(distRanked.map((d) => [d.name, d]));
  const scores = distRanked.map((d) => d.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const loads = distRanked.map((d) => d.L);
  const minL = Math.min(...loads);
  const maxL = Math.max(...loads, 1);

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

  const W = 760, H = 580, pad = 20;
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

  const ringCentroid = (ring) => {
    let area = 0, cx = 0, cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [lon1, lat1] = ring[j];
      const [lon2, lat2] = ring[i];
      const x1 = offX + (lon1 * cosLat - minX) * scale;
      const y1 = offY + (-lat1 - minY) * scale;
      const x2 = offX + (lon2 * cosLat - minX) * scale;
      const y2 = offY + (-lat2 - minY) * scale;
      const f = x1 * y2 - x2 * y1;
      area += f;
      cx += (x1 + x2) * f;
      cy += (y1 + y2) * f;
    }
    if (Math.abs(area) < 1e-6) {
      const [lon0, lat0] = ring[0];
      return [offX + (lon0 * cosLat - minX) * scale, offY + (-lat0 - minY) * scale, 0];
    }
    area *= 0.5;
    return [cx / (6 * area), cy / (6 * area), Math.abs(area)];
  };

  const labels = [];
  const paths = BIHAR_GEO.features
    .map((ft) => {
      const dName = ft.properties.district_clean;
      const dObj = distMap.get(dName);
      let fill = "#cbd5e1";
      if (dObj) {
        if (mapMetric === "tier") fill = TIER_COLORS[dObj.tier] || "#64748b";
        else if (mapMetric === "score") fill = scoreToColor(dObj.score, minScore, maxScore);
        else fill = workloadToColor(dObj.L, minL, maxL);
      }
      const isSelected = rankingsState.blocks.district === dName;
      const g = ft.geometry;
      const dPath =
        g.type === "Polygon"
          ? g.coordinates.map(ringToPath).join(" ")
          : g.coordinates.map((p) => p.map(ringToPath).join(" ")).join(" ");

      const outerRings = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]);
      const best = outerRings.map(ringCentroid).sort((a, b) => b[2] - a[2])[0];
      if (best) {
        labels.push(
          `<text class="map-label" x="${best[0].toFixed(1)}" y="${best[1].toFixed(1)}" text-anchor="middle" dominant-baseline="central">${dName}</text>`
        );
      }

      const tip = dObj
        ? `${dName} · Rank #${dObj.rank} · Score ${dObj.score} (Tier ${dObj.tier}) · L=${dObj.L}`
        : dName;
      const ariaLabel = dObj ? `${dName}, Rank ${dObj.rank}, Score ${dObj.score.toFixed(1)}, Tier ${dObj.tier}` : dName;
      return `<path class="district-shape ${isSelected ? "selected" : ""}" data-district="${dName}" d="${dPath}" fill="${fill}" tabindex="0" role="button" aria-label="${ariaLabel}">
        <title>${tip}</title>
      </path>`;
    })
    .join("");

  const container = document.getElementById("bihar-map-container");
  const tooltip = document.getElementById("map-tooltip");
  const touchSummary = document.getElementById("map-touch-summary");
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${paths}<g pointer-events="none">${labels.join("")}</g></svg>`;

  const handleDistrictSelect = (dName) => {
    const dObj = distMap.get(dName);
    if (touchSummary && dObj) {
      touchSummary.innerHTML = `<strong>${dName}</strong> · Rank #${dObj.rank} · Score: <strong>${dObj.score.toFixed(1)}</strong> (Tier ${dObj.tier}) · Workload L = ${dObj.L}`;
      touchSummary.hidden = false;
    }
    if (currentLevel === "blocks") {
      rankingsState.blocks.district = rankingsState.blocks.district === dName ? "" : dName;
      rankingsState.blocks.visibleCount = 40;
      document.getElementById("block-filter-district").value = rankingsState.blocks.district;
      renderRankingsForLevel("blocks");
      renderBiharMap();
      if (rankingsState.blocks.district) switchTab("block-rankings");
    } else if (dObj) {
      selectedUnitId = dObj.id;
      document.getElementById("scorecard-select").value = selectedUnitId;
      renderScorecard();
      switchTab("scorecard");
    }
  };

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
    el.addEventListener("click", () => handleDistrictSelect(el.dataset.district));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleDistrictSelect(el.dataset.district);
      }
    });
  });

  const sub = document.getElementById("map-sub");
  sub.textContent =
    currentLevel === "blocks"
      ? rankingsState.blocks.district
        ? `Showing district averages · Filtered to ${rankingsState.blocks.district}`
        : "Showing district averages · Click any district to view its blocks"
      : "Click any district to open its Scorecard";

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
      <span>Low (${minScore.toFixed(1)})</span>
      <span class="legend-grad"></span>
      <span>High (${maxScore.toFixed(1)})</span>
    `;
  } else {
    legend.innerHTML = `
      <span>Low (${minL.toFixed(1)})</span>
      <span class="legend-grad"></span>
      <span>High (${maxL.toFixed(1)})</span>
    `;
  }
}

function renderMapSnapshot() {
  const container = document.getElementById("map-snapshot");
  if (!container) return;
  const units = getLevelObj().ranked;
  const top5 = units.slice(0, 5);
  const bottom5 = units.slice(-5).reverse();

  const renderRows = (list) =>
    list
      .map(
        (u) => `<button type="button" class="snapshot-row" data-unit-id="${u.id}">
          <span class="snapshot-row-left">
            <span class="snapshot-row-name">#${u.rank} ${u.name}</span>
            <span class="snapshot-row-sub">${currentLevel === "blocks" ? `${u.district} · ` : ""}L = ${u.L} · Disp ${u.D_raw}%</span>
          </span>
          <span class="snapshot-row-right">
            <span>${u.score.toFixed(1)}</span>
            <span class="tier-badge tier-${u.tier}-badge">Tier ${u.tier}</span>
          </span>
        </button>`
      )
      .join("");

  container.innerHTML = `
    <div>
      <div class="snapshot-title">Top 5 Performers</div>
      <div class="snapshot-list">${renderRows(top5)}</div>
    </div>
    <div>
      <div class="snapshot-title">Bottom 5 (Needs Support)</div>
      <div class="snapshot-list">${renderRows(bottom5)}</div>
    </div>
  `;

  container.querySelectorAll(".snapshot-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedUnitId = btn.dataset.unitId;
      document.getElementById("scorecard-select").value = selectedUnitId;
      renderScorecard();
      switchTab("scorecard");
    });
  });
}

function fmtZ(z) {
  const sign = z > 0 ? "+" : "";
  const cls = z < -1.5 ? "z-warn" : z >= 0 ? "z-pos" : "z-neg";
  return `<span class="${cls}">${sign}${z.toFixed(2)}</span>`;
}

function setLevelAndOpenScorecard(level, unitId) {
  selectedUnitId = unitId;
  if (currentLevel !== level) {
    currentLevel = level;
    renderAll();
  }
  selectedUnitId = unitId;
  document.getElementById("scorecard-select").value = selectedUnitId;
  renderScorecard();
  switchTab("scorecard");
}

function renderRankingsForLevel(level) {
  const cfg = RANKING_CONFIGS[level];
  const st = rankingsState[level];
  const units = getPeriodObj()[level].ranked;

  let filtered = units.filter((u) => {
    if (st.search) {
      const hay = `${u.name} ${u.district}`.toLowerCase();
      if (!hay.includes(st.search)) return false;
    }
    if (st.district && u.district !== st.district) return false;
    if (st.tier && u.tier !== st.tier) return false;
    if (st.flaggedOnly && u.floor_flags.length === 0) return false;
    return true;
  });

  const k = st.sortKey;
  const dir = st.sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    if (k === "name") return a.name.localeCompare(b.name) * dir;
    return ((a[k] ?? 0) - (b[k] ?? 0)) * dir;
  });

  st.totalFiltered = filtered.length;
  const pageRows = filtered.slice(0, st.visibleCount);

  const tbody = document.getElementById(cfg.tbodyId);
  tbody.innerHTML = pageRows
    .map((u) => {
      const unitSub =
        level === "blocks"
          ? `<div class="hint-text">${u.district} · #${u.within_dist_rank} in district</div>`
          : `<div class="hint-text">${u.circles} circles · ${u.E} staff</div>`;
      const capNote = u.tier_capped ? ` <span title="Capped from Tier A by Floor Rule">*</span>` : "";
      const barCol = TIER_COLORS[u.tier] || "#3b82f6";

      return `<tr data-id="${u.id}">
        <td><strong>#${u.rank}</strong></td>
        <td><strong>${u.name}</strong>${unitSub}</td>
        <td>
          <div class="score-cell">
            <strong>${u.score.toFixed(1)}</strong>
            <div class="score-bar-bg"><div class="score-bar-fill" style="width:${u.score}%;background:${barCol};"></div></div>
          </div>
        </td>
        <td><span class="tier-badge tier-${u.tier}-badge">Tier ${u.tier}${capNote}</span></td>
      </tr>`;
    })
    .join("");

  tbody.querySelectorAll("tr").forEach((tr) => {
    tr.addEventListener("click", () => setLevelAndOpenScorecard(level, tr.dataset.id));
  });

  const unitLabel = level === "districts" ? "districts" : "blocks";
  document.getElementById(cfg.showingId).textContent =
    st.totalFiltered === 0 ? `No matching ${unitLabel}` : `Showing ${pageRows.length} of ${st.totalFiltered} ${unitLabel}`;

  const pagBar = document.getElementById(cfg.pagId);
  if (pageRows.length >= st.totalFiltered) {
    pagBar.innerHTML = `<span class="hint-text">Click any row to view Scorecard</span>`;
  } else {
    pagBar.innerHTML = `
      <span class="hint-text">Scroll down for more (${st.totalFiltered - pageRows.length} remaining)</span>
      <button class="page-btn" id="${cfg.loadMoreId}">Load More</button>
    `;
    document.getElementById(cfg.loadMoreId)?.addEventListener("click", () => {
      st.visibleCount += 40;
      renderRankingsForLevel(level);
    });
  }
}

function renderScorecard() {
  const levelObj = getLevelObj();
  const u = levelObj.ranked.find((x) => x.id === selectedUnitId) || levelObj.ranked[0];
  if (!u) return;

  const dDiff = +(u.D_raw - u.exp_D).toFixed(1);
  const tDiff = +(u.T_raw - u.exp_T).toFixed(1);
  const pDaysAct = Math.round(u.PB_raw * 30);
  const pDaysExp = Math.round(u.exp_PB * 30);
  const pDiff = pDaysAct - pDaysExp;
  const qDiff = +(u.Q_raw - u.exp_Q).toFixed(1);

  const pillars = [
    { key: "D", name: "Disposal", weight: "35%", z: u.z_D, aboveExpected: u.D_raw >= u.exp_D, actual: `${u.D_raw}%`, expected: `${u.exp_D}%`, diff: `${dDiff >= 0 ? "+" : ""}${dDiff}%`, note: `${u.X.toLocaleString()} cleared of ${u.W.toLocaleString()} work on desk` },
    { key: "T", name: "Timeliness", weight: "25%", z: u.z_T, aboveExpected: u.T_raw >= u.exp_T, actual: `${u.T_raw}%`, expected: `${u.exp_T}%`, diff: `${tDiff >= 0 ? "+" : ""}${tDiff}%`, note: `Share of disposed cases served on time` },
    { key: "P", name: "Pendency", weight: "25%", z: u.z_P, aboveExpected: u.PB_raw <= u.exp_PB, actual: `${pDaysAct} days (${u.PA_raw}% old)`, expected: `${pDaysExp} days (${u.exp_PA}% old)`, diff: `${pDiff >= 0 ? "+" : ""}${pDiff}d`, note: `${u.CP.toLocaleString()} pending (${u.AG.toLocaleString()} aged > 30d)` },
    { key: "Q", name: "Quality", weight: "15%", z: u.z_Q, aboveExpected: u.Q_raw <= u.exp_Q, actual: `${u.Q_raw}% rework`, expected: `${u.exp_Q}% rework`, diff: `${qDiff >= 0 ? "+" : ""}${qDiff}%`, note: `${u.V.toLocaleString()} reverted or rejected` },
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
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`
      : "";

  const rankShift = u.raw_disposal_rank - u.rank;
  const shiftCls = rankShift > 0 ? "chg-up" : rankShift < 0 ? "chg-down" : "chg-flat";
  const shiftLabel = rankShift > 0 ? `&#9650; +${rankShift} ranks` : rankShift < 0 ? `&#9660; ${rankShift} ranks` : "No change";

  document.getElementById("scorecard-content").innerHTML = `
    <div class="card">
      <div class="sc-hero">
        <div class="sc-title-card">
          <h2>${u.name} <span class="tier-badge tier-${u.tier}-badge">Tier ${u.tier}</span></h2>
          <p class="sc-meta-row">${currentLevel === "blocks" ? `District: <strong>${u.district}</strong> · Within-District Rank: <strong>#${u.within_dist_rank} of ${u.within_dist_total}</strong>` : `All-Bihar District Ranking · ${u.circles} Circles / ${u.halkas} Halkas`}</p>
          <p class="sc-meta-row">Workload: <strong>${u.L} new cases/staff</strong> (${u.R.toLocaleString()} new cases, ${u.E} staff)</p>
        </div>
        <div class="sc-score-box">
          <div class="kpi-label">WAPI Composite Score</div>
          <div class="sc-score-big">${u.score.toFixed(1)} <span style="font-size:15px;color:var(--muted);font-weight:500;">/ 100</span></div>
          <div class="sc-rank-compare">
            <div class="sc-rank-item">
              <span class="sc-rank-lbl">Old Method (Raw)</span>
              <strong>#${u.raw_disposal_rank}</strong>
            </div>
            <div class="sc-rank-arrow">&rarr;</div>
            <div class="sc-rank-item">
              <span class="sc-rank-lbl">New Method (WAPI)</span>
              <strong>#${u.rank}</strong>
            </div>
            <span class="sc-rank-shift ${shiftCls}">${shiftLabel}</span>
          </div>
        </div>
      </div>

      <div class="sc-lever">
        <strong>What Moves the Score Most:</strong> Weakest vs. peers is <strong>${weakest.name}</strong>. ${leverText}
      </div>

      <div class="pillar-cards-grid">
        ${pillars
          .map((p) => {
            const good = p.aboveExpected;
            const barPct = Math.max(10, Math.min(100, Math.round(((p.z + 3) / 6) * 100)));
            const barColor = good ? "var(--emerald)" : "var(--rose)";
            const zSign = p.z >= 0 ? "+" : "";
            return `<div class="pillar-card" title="Peer z-score: ${zSign}${p.z.toFixed(2)} (0.00 = statewide median margin)">
              <div class="pillar-card-head">
                <strong>${p.name} (${p.weight})</strong>
                <span class="pillar-status ${good ? "status-good" : "status-bad"}">${good ? "Above Expected" : "Below Expected"}</span>
              </div>
              <div class="pillar-bar-track"><div class="pillar-bar-fill" style="width:${barPct}%;background:${barColor};"></div></div>
              <div class="pillar-nums">Actual: <strong>${p.actual}</strong> &middot; Expected: <strong>${p.expected}</strong> <span class="pillar-diff ${good ? "good" : "bad"}">(${p.diff})</span></div>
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
        <p class="card-sub">Case handling volume, disposal rate, WAPI Score, and Rank across all available months and quarters. Click any row to view that period's scorecard.</p>
      </div>
      <div class="table-wrap">
        <table class="data-table" id="scorecard-history-table">
          <thead>
            <tr>
              <th>Period</th>
              <th>Type</th>
              <th>WAPI Rank</th>
              <th>WAPI Score</th>
              <th>Tier</th>
              <th>New Cases (R)</th>
              <th>Total on Desk (W)</th>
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
                return `<tr data-period-id="${pm.id}" title="Click to view ${pm.label} scorecard" style="cursor:pointer;${isActive ? "background:#f0fdfa;font-weight:600;" : ""}">
                  <td>${pm.label}</td>
                  <td><span class="hint-text" style="text-transform:capitalize;">${pm.type}</span></td>
                  <td>#${rec.rank}</td>
                  <td><strong>${rec.score.toFixed(1)}</strong></td>
                  <td><span class="tier-badge tier-${rec.tier}-badge">Tier ${rec.tier}</span></td>
                  <td>${rec.R.toLocaleString()}</td>
                  <td>${rec.W.toLocaleString()}</td>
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

  document.querySelectorAll("#scorecard-history-table tbody tr").forEach((tr) => {
    tr.addEventListener("click", () => {
      const pid = tr.dataset.periodId;
      if (!pid || pid === currentPeriodId) return;
      currentPeriodId = pid;
      document.getElementById("period-select").value = currentPeriodId;
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  if (currentLevel === "districts") {
    document.querySelectorAll("#district-blocks-table tbody tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const blockId = tr.dataset.blockId;
        currentLevel = "blocks";
        selectedUnitId = blockId;
        renderAll();
        switchTab("scorecard");
      });
    });
  }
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
      renderScorecard();
      switchTab("scorecard");
    });
  });

  document.getElementById("workload-showing").textContent = `Showing ${filtered.length} of ${units.length} units (ordered by WAPI Rank)`;
}

init();

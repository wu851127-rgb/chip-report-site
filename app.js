const state = {
  index: null,
  currentDate: null,
  reportCache: new Map(),
  researchFramework: null,
  deskViewOverrides: null,
  historyMonth: null,
  snapshotTransitionTimer: null,
  loadRevision: 0,
  refreshing: false,
  retailPosition: null,
  marketMaintenance: null,
  failedDate: null,
  dailyChart: null,
};

const els = {
  sidebar: document.querySelector("#sidebar"),
  content: document.querySelector(".content"),
  historyList: document.querySelector("#historyList"),
  historyMonthFilter: document.querySelector("#historyMonthFilter"),
  historyMeta: document.querySelector("#historyMeta"),
  historyLatestButton: document.querySelector("#historyLatestButton"),
  historyToggleButton: document.querySelector("#historyToggleButton"),
  heroTitle: document.querySelector("#heroTitle"),
  heroSubtitle: document.querySelector("#heroSubtitle"),
  statusLatestDate: document.querySelector("#statusLatestDate"),
  statusGeneratedAt: document.querySelector("#statusGeneratedAt"),
  statusToday: document.querySelector("#statusToday"),
  dashboardSections: document.querySelector("#dashboardSections"),
  detailSections: document.querySelector("#detailSections"),
  dashboardSummary: document.querySelector("#dashboardSummary"),
  strategyPanel: document.querySelector("#strategyPanel"),
  strategyFlag: document.querySelector("#strategyFlag"),
  strategyTone: document.querySelector("#strategyTone"),
  strategyDecision: document.querySelector("#strategyDecision"),
  strategyContext: document.querySelector("#strategyContext"),
  strategyDailyChange: document.querySelector("#strategyDailyChange"),
  strategyBody: document.querySelector("#strategyBody"),
  strategyDetails: document.querySelector("#strategyDetails"),
  marketPulse: document.querySelector("#marketPulse"),
  decisionFocus: document.querySelector("#decisionFocus"),
  trendStripPanel: document.querySelector("#trendStripPanel"),
  scPressurePanel: document.querySelector("#scPressurePanel"),
  optionContourPanel: document.querySelector("#optionContourPanel"),
  downloadLink: document.querySelector("#downloadLink"),
  tabs: [...document.querySelectorAll(".tab")],
  views: {
    dashboard: document.querySelector("#dashboardView"),
    detail: document.querySelector("#detailView"),
  },
  refreshButton: document.querySelector("#refreshButton"),
  refreshStatus: document.querySelector("#refreshStatus"),
  retryReportButton: document.querySelector("#retryReportButton"),
  sectionTemplate: document.querySelector("#sectionTemplate"),
  cardTemplate: document.querySelector("#cardTemplate"),
  cardTooltip: document.querySelector("#cardTooltip"),
  trendTooltip: document.querySelector("#trendTooltip"),
};

function countDecimalsFromFormat(numFmt) {
  const match = numFmt?.match(/0\.(0+)/);
  return match ? match[1].length : 0;
}

function studyDifference(current, prior) {
  if (!prior || !Number.isFinite(current.value) || !Number.isFinite(prior.value)) return null;
  const fmt = current.numFmt ?? "";
  if (fmt !== (prior.numFmt ?? "")) return null;
  const points = fmt.includes("%") || /位階|漲跌幅\(%\)/.test(current.label);
  const diff = (current.value - prior.value) * (fmt.includes("%") ? 100 : 1);
  const digits = fmt.split(".")[1]?.replace(/[^0#]/g, "").length ?? 0;
  const rounded = Number(diff.toFixed(digits)) || 0;
  const important = rounded !== 0 && (points ? Math.abs(rounded) >= 5 :
    prior.value === 0 || Math.abs(diff / prior.value) >= 0.1);
  return { important, text: formatSignedNumber(rounded, digits) + (points ? " 個百分點" : "") };
}

function renderValue(value, numFmt = "") {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    const percent = numFmt.includes("%");
    const digits = numFmt.match(/0(?:\.([0#]+))?/);
    const fraction = digits?.[1] ?? "";
    const minimumFractionDigits = digits ? fraction.replaceAll("#", "").length : 0;
    const maximumFractionDigits = digits ? fraction.length : 6;
    const scaled = percent ? value * 100 : value;
    const normalized = Math.abs(scaled) < 0.5 * 10 ** -maximumFractionDigits ? 0 : scaled;
    return `${normalized.toLocaleString("zh-TW", { minimumFractionDigits, maximumFractionDigits })}${percent ? "%" : ""}`;
  }
  return String(value);
}

function numericValue(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number(value.replaceAll(",", ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatTaipeiTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function determineFlowTone(value) {
  const numeric = numericValue(value);
  if (numeric === null) return "neutral";
  if (numeric > 0) return "bull";
  if (numeric < 0) return "bear";
  return "neutral";
}

function determineRiskTone(value, threshold) {
  const numeric = numericValue(value);
  if (numeric === null) return "neutral";
  if (numeric >= threshold) return "risk";
  if (numeric > 0) return "bull";
  if (numeric < 0) return "bear";
  return "neutral";
}

function collectCards(report) {
  const entries = [];
  for (const section of report.dashboard.sections ?? []) {
    for (const card of section.cards ?? []) {
      entries.push({ section: section.title, ...card });
    }
  }
  return entries;
}

function collectAllCards(report) {
  const entries = collectCards(report);
  for (const section of report.detail.sections ?? []) {
    for (const card of section.cards ?? []) {
      entries.push({ section: section.title, ...card });
    }
  }
  return entries;
}

function getCardValue(cards, label) {
  const card = cards.find((item) => item.label === label);
  return card ? numericValue(card.value) : null;
}

function getCardRender(cards, label) {
  const card = cards.find((item) => item.label === label);
  if (!card) return "—";
  return renderValue(card.value, card.numFmt ?? "");
}

function collectCardsFromReport(report) {
  const entries = [];
  for (const section of report?.dashboard?.sections ?? []) {
    for (const card of section.cards ?? []) {
      entries.push({ section: section.title, ...card });
    }
  }
  return entries;
}

function collectAllCardsFromReport(report) {
  const entries = collectCardsFromReport(report);
  for (const section of report?.detail?.sections ?? []) {
    for (const card of section.cards ?? []) {
      entries.push({ section: section.title, ...card });
    }
  }
  return entries;
}

function getReportCardValue(report, label, { detail = false } = {}) {
  const cards = detail ? collectAllCardsFromReport(report) : collectCardsFromReport(report);
  return getCardValue(cards, label);
}

function assessRetailPosition({ longRank, shortRank, longShareRank, shortShareRank }) {
  const high = (value) => value !== null && value !== undefined && value >= 80;
  if (high(longRank) && high(shortRank)) return { label: "雙向口數位階偏高", tone: "risk" };
  if (high(longShareRank)) return { label: "多單占比位階偏高", tone: "risk" };
  if (high(longRank)) return { label: "多單口數位階偏高", tone: "risk" };
  if (high(shortShareRank)) return { label: "空單占比位階偏高", tone: "neutral" };
  if (high(shortRank)) return { label: "空單口數位階偏高", tone: "neutral" };
  const complete = [longRank, shortRank, longShareRank, shortShareRank].every((value) => value !== null && value !== undefined);
  return { label: complete ? "口數與占比位階未達高檔" : "樣本不足", tone: "neutral" };
}

function buildRetailPositionFromHistory(historyReports) {
  const requiredLabels = ["散戶看多", "散戶看空", "微台散戶看多", "微台散戶看空", "微台散戶多空比"];
  // Keep 46 adjacent snapshots for 45 changes; levels still use 45 snapshots.
  const adjacentSamples = historyReports
    .slice(0, 46)
    .map((report) => {
      const values = Object.fromEntries(requiredLabels.map((label) => [label, getReportCardValue(report, label)]));
      return requiredLabels.every((label) => values[label] !== null) ? values : null;
    });
  const samples = adjacentSamples.slice(0, 45).filter(Boolean);
  const current = adjacentSamples[0];
  if (!current) return null;

  const equivalentLong = (values) => values["散戶看多"] + values["微台散戶看多"] / 5;
  const equivalentShort = (values) => values["散戶看空"] + values["微台散戶看空"] / 5;
  const equivalentNet = (values) => equivalentLong(values) - equivalentShort(values);
  const longShare = (values) => {
    const long = values["散戶看多"] * 5 + values["微台散戶看多"];
    const short = values["散戶看空"] * 5 + values["微台散戶看空"];
    return long + short ? long / (long + short) : 0;
  };
  const shortShare = (values) => {
    const long = values["散戶看多"] * 5 + values["微台散戶看多"];
    const short = values["散戶看空"] * 5 + values["微台散戶看空"];
    return long + short ? short / (long + short) : 0;
  };
  const rawLong = (values) => values["散戶看多"] + values["微台散戶看多"];
  const rawShort = (values) => values["散戶看空"] + values["微台散戶看空"];
  const metricDefinitions = [
    ["equivalentLong", "散戶多方位階", equivalentLong, "小台散戶看多 + 微台散戶看多 / 5", "多方擁擠"],
    ["equivalentShort", "散戶空方位階", equivalentShort, "小台散戶看空 + 微台散戶看空 / 5", "空方擁擠"],
    ["equivalentNet", "散戶淨多空位階", equivalentNet, "小台＋微台等值多單 - 小台＋微台等值空單", "淨多偏高"],
    ["longShare", "散戶多單實際占比", longShare, "等值多單 / (等值多單 + 等值空單)", "多方持倉偏高", "share"],
    ["shortShare", "散戶空單實際占比", shortShare, "等值空單 / (等值多單 + 等值空單)", "空方持倉偏高", "share"],
    ["microRatio", "微台多空比位階", (values) => values["微台散戶多空比"], "微台散戶多空比", "微台追價偏熱"],
  ];
  const canRank = samples.length >= 20;
  const metrics = metricDefinitions.map(([key, label, calculate, formula, crowding, type]) => {
    const currentValue = calculate(current);
    const values = samples.map(calculate);
    const below = values.filter((value) => value < currentValue).length;
    const equal = values.filter((value) => value === currentValue).length;
    return {
      key,
      label,
      value: canRank ? Math.round(((below + equal / 2) / values.length) * 1000) / 10 : null,
      current: currentValue,
      formula,
      crowding,
      type,
    };
  });
  const buildVelocityMetric = ({ key, label, equivalent, raw, formula, increased, decreased }) => {
    const speedPairs = adjacentSamples
      .slice(0, -1)
      .map((values, index) => {
        const previous = adjacentSamples[index + 1];
        if (!values || !previous) return null;
        const currentEquivalent = equivalent(values);
        const previousEquivalent = equivalent(previous);
        const currentRaw = raw(values);
        const previousRaw = raw(previous);
        if (previousEquivalent === 0 || previousRaw === 0) return null;
        return {
          equivalentRate: (currentEquivalent - previousEquivalent) / previousEquivalent,
          equivalentDelta: currentEquivalent - previousEquivalent,
          rawRate: (currentRaw - previousRaw) / previousRaw,
          rawDelta: currentRaw - previousRaw,
        };
      });
    const speedSamples = speedPairs.filter(Boolean);
    const currentSpeed = speedPairs[0] ?? null;
    if (!currentSpeed) return null;

    const speedStrength = Math.abs(currentSpeed.equivalentRate);
    const speedStrengthRank = speedSamples.length >= 20
      ? Math.round(
        ((
          speedSamples.filter((sample) => Math.abs(sample.equivalentRate) < speedStrength).length +
          speedSamples.filter((sample) => Math.abs(sample.equivalentRate) === speedStrength).length / 2
        ) / speedSamples.length) * 1000
      ) / 10
      : null;
    const isIncrease = currentSpeed.equivalentRate >= 0;
    return {
      key,
      label,
      value: speedStrengthRank,
      sampleCount: speedSamples.length,
      current: currentSpeed.equivalentRate,
      currentDelta: currentSpeed.equivalentDelta,
      rawRate: currentSpeed.rawRate,
      rawDelta: currentSpeed.rawDelta,
      formula,
      crowding: isIncrease
        ? speedStrengthRank !== null && speedStrengthRank >= 80 ? `${increased}加速` : increased
        : speedStrengthRank !== null && speedStrengthRank >= 80 ? `${decreased}加速` : decreased,
      type: "velocity",
      tone: isIncrease ? "positive" : "negative",
    };
  };
  const longVelocity = buildVelocityMetric({
    key: "equivalentLongVelocity",
    label: "等值多單增減速度",
    equivalent: equivalentLong,
    raw: rawLong,
    formula: "等值多單 = 小台散戶看多 + 微台散戶看多 / 5；速度強度位階取最近45筆相鄰交易日變動率絕對值的中間排名，完整樣本需46筆持倉資料；缺值不跨日補算。",
    increased: "追多",
    decreased: "去槓桿",
  });
  const shortVelocity = buildVelocityMetric({
    key: "equivalentShortVelocity",
    label: "等值空單增減速度",
    equivalent: equivalentShort,
    raw: rawShort,
    formula: "等值空單 = 小台散戶看空 + 微台散戶看空 / 5；速度強度位階取最近45筆相鄰交易日變動率絕對值的中間排名，完整樣本需46筆持倉資料；缺值不跨日補算。",
    increased: "空單加碼",
    decreased: "空單回補",
  });
  [longVelocity, shortVelocity].filter(Boolean).forEach((metric) => metrics.push(metric));
  const history = adjacentSamples.slice(0, 45).flatMap((values, index) => {
    if (!values) return [];
    const previous = adjacentSamples[index + 1];
    const long = equivalentLong(values);
    const short = equivalentShort(values);
    const previousLong = previous ? equivalentLong(previous) : null;
    const previousShort = previous ? equivalentShort(previous) : null;
    return {
      date: historyReports[index]?.date ?? "",
      equivalentLong: long,
      equivalentShort: short,
      longShare: longShare(values),
      shortShare: shortShare(values),
      longVelocity: previousLong ? (long - previousLong) / previousLong : null,
      shortVelocity: previousShort ? (short - previousShort) / previousShort : null,
    };
  });
  const historyMidrank = (values, current, absolute = false) => {
    const normalized = values.map((value) => absolute ? Math.abs(value) : value);
    const target = absolute ? Math.abs(current) : current;
    const below = normalized.filter((value) => value < target).length;
    const equal = normalized.filter((value) => value === target).length;
    return Math.round(((below + equal / 2) / normalized.length) * 1000) / 10;
  };
  const longVelocityHistory = history.map((item) => item.longVelocity).filter((value) => value !== null);
  const shortVelocityHistory = history.map((item) => item.shortVelocity).filter((value) => value !== null);
  history.forEach((item) => {
    item.longShareRank = historyMidrank(history.map((sample) => sample.longShare), item.longShare);
    item.shortShareRank = historyMidrank(history.map((sample) => sample.shortShare), item.shortShare);
    item.longVelocityRank = item.longVelocity === null ? null : historyMidrank(longVelocityHistory, item.longVelocity, true);
    item.shortVelocityRank = item.shortVelocity === null ? null : historyMidrank(shortVelocityHistory, item.shortVelocity, true);
  });
  const longRank = metrics[0].value;
  const shortRank = metrics[1].value;
  const assessment = assessRetailPosition({
    longRank, shortRank,
    longShareRank: metrics.find((metric) => metric.key === "longShare")?.value,
    shortShareRank: metrics.find((metric) => metric.key === "shortShare")?.value,
  });
  return {
    window: 45,
    sampleCount: samples.length,
    minimumSamples: 20,
    basis: "小台＋微台等值口數；微台 5 口換算為 1 口小台等值。",
    rankFormula: "近45日相對位階（同值取中間排名）= (低於本日筆數 + 同值筆數 / 2) / 樣本數 x 100。",
    assessment: assessment.label,
    assessmentTone: assessment.tone,
    metrics,
    history,
  };
}

function scPressureTone(rank) {
  if (rank === null) return "is-muted";
  if (rank >= 90) return "is-extreme";
  if (rank >= 75) return "is-pressure";
  if (rank >= 50) return "is-watch";
  return "is-normal";
}

function scPressureLabel(rank) {
  if (rank === null) return "樣本不足";
  if (rank >= 90) return "極端壓力";
  if (rank >= 75) return "壓力突出";
  if (rank >= 50) return "注意";
  return "正常";
}

function percentChange(current, previous) {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / previous;
}

function formatSignedPercent(value) {
  if (value === null || value === undefined) return "—";
  return `${value >= 0 ? "+" : ""}${renderValue(value, "0.00%")}`;
}

function formatSignedNumber(value, digits = 0) {
  if (value === null || value === undefined) return "—";
  const output = Number(value).toLocaleString("zh-TW", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${value >= 0 ? "+" : ""}${output}`;
}

function buildScPressureSnapshot(historyReports) {
  const pairs = [];
  const maxPairs = Math.min(45, Math.max(0, historyReports.length - 1));
  for (let index = 0; index < maxPairs; index += 1) {
    const report = historyReports[index];
    const previous = historyReports[index + 1];
    const indexChange = getReportCardValue(report, "加權指數漲跌");
    const scQty = getReportCardValue(report, "外資SC口數", { detail: true });
    const previousScQty = getReportCardValue(previous, "外資SC口數", { detail: true });
    const scAmount = getReportCardValue(report, "外資SC金額", { detail: true });
    const previousScAmount = getReportCardValue(previous, "外資SC金額", { detail: true });
    const bcAmount = getReportCardValue(report, "外資BC金額", { detail: true });
    const previousBcAmount = getReportCardValue(previous, "外資BC金額", { detail: true });
    const scQtyRate = percentChange(scQty, previousScQty);
    const scAmountRate = percentChange(scAmount, previousScAmount);
    const bcAmountRate = percentChange(bcAmount, previousBcAmount);
    if ([indexChange, scQtyRate, scAmountRate, bcAmountRate].some((value) => value === null)) continue;
    pairs.push({
      date: report.date,
      indexChange,
      scQty,
      previousScQty,
      scQtyRate,
      scAmountRate,
      bcAmountRate,
      strictPressure: scAmountRate - bcAmountRate,
    });
  }

  const current = pairs[0] ?? null;
  if (!current) return null;
  const upDaySamples = pairs.filter((item) => item.indexChange > 0);
  const ranked = upDaySamples.length >= 20 && current.indexChange > 0;
  const rank = (key) => {
    if (!ranked) return null;
    const values = upDaySamples.map((item) => item[key]);
    const below = values.filter((value) => value < current[key]).length;
    const equal = values.filter((value) => value === current[key]).length;
    return Math.round(((below + equal / 2) / values.length) * 1000) / 10;
  };

  return {
    date: current.date,
    isUpDay: current.indexChange > 0,
    sampleCount: upDaySamples.length,
    window: maxPairs,
    speedRank: rank("scQtyRate"),
    strictRank: rank("strictPressure"),
    scQtyDelta: current.scQty - current.previousScQty,
    scQtyRate: current.scQtyRate,
    scAmountRate: current.scAmountRate,
    bcAmountRate: current.bcAmountRate,
    strictPressure: current.strictPressure,
    strictCondition: current.scAmountRate > 0 && current.bcAmountRate < 0,
  };
}

function buildScPressureMetric({ label, rank, raw, formula, tone }) {
  const item = document.createElement("article");
  item.className = `sc-pressure-metric ${tone}`;
  item.title = formula;

  const head = document.createElement("div");
  head.className = "sc-pressure-metric-head";
  const name = document.createElement("span");
  name.textContent = label;
  const badge = document.createElement("span");
  badge.className = `sc-pressure-badge ${tone}`;
  badge.textContent = scPressureLabel(rank);
  head.append(name, badge);

  const value = document.createElement("strong");
  value.textContent = rank === null ? "未評分" : `${renderValue(rank, "0.0")}%`;
  const rawLine = document.createElement("p");
  rawLine.className = "sc-pressure-raw";
  rawLine.textContent = raw;

  const track = document.createElement("div");
  track.className = "sc-pressure-track";
  const fill = document.createElement("span");
  fill.className = `sc-pressure-fill ${tone}`;
  fill.style.width = `${Math.max(0, Math.min(100, rank ?? 0))}%`;
  track.appendChild(fill);

  item.append(head, value, rawLine, track);
  return item;
}

function buildPanelDisclosure(summaryText, detailText) {
  const disclosure = document.createElement("details");
  disclosure.className = "panel-disclosure";
  const summary = document.createElement("summary");
  summary.textContent = summaryText;
  const detail = document.createElement("p");
  detail.textContent = detailText;
  disclosure.append(summary, detail);
  return disclosure;
}

function renderScPressurePanel(snapshot) {
  const panel = els.scPressurePanel;
  panel.replaceChildren();
  if (!snapshot) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  panel.className = `sc-pressure-panel ${snapshot.isUpDay ? "" : "is-not-scored"}`;
  panel.setAttribute("aria-label", "上漲日 SC 壓力監測");
  panel.dataset.relationGroups = "foreign-call";

  const head = document.createElement("div");
  head.className = "sc-pressure-head";
  const heading = document.createElement("div");
  const title = document.createElement("div");
  title.className = "sc-pressure-title";
  title.textContent = snapshot.isUpDay ? "上漲日 SC 壓力監測" : "SC 壓力｜下跌日改看輪廓";
  const meta = document.createElement("p");
  meta.className = "sc-pressure-meta";
  meta.textContent = snapshot.isUpDay
    ? `透明試算｜近 ${snapshot.window} 筆交易快照中的 ${snapshot.sampleCount} 筆上漲日樣本`
    : "下跌日不以 CALL 賣方壓力百分位評分";
  heading.append(title, meta);
  const status = document.createElement("span");
  const highestRank = Math.max(snapshot.speedRank ?? 0, snapshot.strictRank ?? 0);
  const statusTone = snapshot.isUpDay ? scPressureTone(highestRank) : "is-muted";
  status.className = `sc-pressure-status ${statusTone}`;
  status.textContent = snapshot.isUpDay ? scPressureLabel(highestRank) : "改看 CALL／PUT";
  head.append(heading, status);
  panel.appendChild(head);

  if (!snapshot.isUpDay) {
    const inactive = document.createElement("p");
    inactive.className = "sc-pressure-inactive";
    inactive.textContent = "下跌日：SC 壓力百分位不評分。請優先看下方「選擇權輪廓」的 CALL 壓力是否收斂、BP／SP 口數是否符合嚴格 SP，再交叉比對散戶位階。";
    panel.appendChild(inactive);
  } else {
    const grid = document.createElement("div");
    grid.className = "sc-pressure-grid";
    grid.append(
      buildScPressureMetric({
        label: "SC 增加速度",
        rank: snapshot.speedRank,
        raw: `SC 口數 ${formatSignedNumber(snapshot.scQtyDelta)} 口（${formatSignedPercent(snapshot.scQtyRate)}）`,
        formula: "口數日增幅 =（今日 SC 口數 − 前日 SC 口數）÷ 前日 SC 口數；再以同條件上漲日樣本取中位排名。",
        tone: scPressureTone(snapshot.speedRank),
      }),
      buildScPressureMetric({
        label: "嚴格 SC 壓力",
        rank: snapshot.strictRank,
        raw: `SC ${formatSignedPercent(snapshot.scAmountRate)} ｜ BC ${formatSignedPercent(snapshot.bcAmountRate)} ｜差 ${formatSignedPercent(snapshot.strictPressure).replace("%", " 個百分點")}`,
        formula: "壓力差 = SC 金額日增幅 − BC 金額日增幅；SC 增且 BC 降時，代表 Call 賣方壓力更嚴格。",
        tone: scPressureTone(snapshot.strictRank),
      })
    );
    panel.appendChild(grid);
    panel.appendChild(buildPanelDisclosure(
      "查看 SC 指標口徑",
      "SC 增加速度＝（今日 SC 口數－前日 SC 口數）÷ 前日 SC 口數；嚴格 SC 壓力＝SC 金額日增幅－BC 金額日增幅。兩者皆只在加權指數上漲日，與近45筆快照中的上漲日樣本比較並取中間排名。"
    ));
  }

  const note = document.createElement("p");
  note.className = "sc-pressure-note";
  note.textContent = "色彩只代表 Call 賣方壓力等級，不代表大盤漲跌方向。資料來源：TAIFEX 外資 BC／SC 未平倉口數與金額；百分位為本站透明試算，非期交所官方欄位。";
  if (snapshot.isUpDay) panel.appendChild(note);
}

function midrankFromValues(values, current) {
  if (values.length < 20 || current === null) return null;
  const below = values.filter((value) => value < current).length;
  const equal = values.filter((value) => value === current).length;
  return Math.round(((below + equal / 2) / values.length) * 1000) / 10;
}

function isSettlementReport(report) {
  return collectAllCardsFromReport(report).some((card) => card.alertLabel === "SETTLE DAY");
}

function buildPutInterpretation(report, previousReport) {
  const delta = (label) => {
    const current = getReportCardValue(report, label, { detail: true });
    const previous = getReportCardValue(previousReport, label, { detail: true });
    return current === null || previous === null ? null : current - previous;
  };
  const bpDelta = delta("外資BP口數");
  const spDelta = delta("外資SP口數");
  const priceChange = getReportCardValue(report, "加權指數漲跌");
  const complete = [bpDelta, spDelta, priceChange].every((value) => value !== null);
  const strictSP = complete && priceChange < 0 && bpDelta > 0 && spDelta > bpDelta;
  const settlement = isSettlementReport(report) || isSettlementReport(previousReport);
  const quantities = complete ? `BP ${formatSignedNumber(bpDelta)} 口、SP ${formatSignedNumber(spDelta)} 口。` : "缺少當日或前一交易日 BP／SP 口數或漲跌資料。";
  if (settlement) return {
    label: strictSP ? "嚴格 SP 成立｜跨結算待驗證" : "PUT 結算待確認",
    tone: "neutral", strictSP, bpDelta, spDelta,
    reason: `${quantities}${strictSP ? "下跌日兩者皆增，且 SP 新增較多，嚴格 SP 的口數條件成立。" : ""}跨結算比較可能包含到期消失與換月，不以淨額增減判定防守強弱或方向，承接是否延續仍待確認。`,
  };
  if (!complete) return { label: "PUT 資料不足", tone: "neutral", strictSP: false, bpDelta, spDelta, reason: quantities };
  if (strictSP) return { label: "嚴格 SP 成立", tone: "continuation", strictSP, bpDelta, spDelta, reason: `${quantities}下跌日兩者皆增，且 SP 新增口數大於 BP；屬承接觀察證據，不等於反轉保證。` };
  return {
    label: priceChange >= 0 ? "上漲／平盤日不判 SP" : "嚴格 SP 未成立",
    tone: "neutral", strictSP, bpDelta, spDelta,
    reason: `${quantities}${priceChange >= 0 ? "未符合下跌日條件。" : "未同時符合 BP、SP 皆增加且 SP 增量較大的條件。"}BP－SP 金額上升可能是買方避險需求增加，下降也可能是買方減碼或雙邊縮水，不能直接當成偏多或偏空訊號。`,
  };
}

function buildOptionContourSnapshot(historyReports) {
  const samples = historyReports.slice(0, 45).map((report) => {
    const bc = getReportCardValue(report, "外資BC金額", { detail: true });
    const sc = getReportCardValue(report, "外資SC金額", { detail: true });
    const bp = getReportCardValue(report, "外資BP金額", { detail: true });
    const sp = getReportCardValue(report, "外資SP金額", { detail: true });
    if ([bc, sc, bp, sp].some((value) => value === null)) return null;
    return { bc, sc, bp, sp, callPressure: sc - bc, putDefense: bp - sp };
  });
  const current = samples[0] ?? null;
  const previous = samples[1] ?? null;
  if (!current || !previous) return null;
  const validSamples = samples.filter(Boolean);

  return {
    sampleCount: validSamples.length,
    window: 45,
    callPressure: current.callPressure,
    callChange: current.callPressure - previous.callPressure,
    callRank: midrankFromValues(validSamples.map((item) => item.callPressure), current.callPressure),
    bcAmount: current.bc,
    bcRank: midrankFromValues(validSamples.map((item) => item.bc), current.bc),
    scAmount: current.sc,
    scRank: midrankFromValues(validSamples.map((item) => item.sc), current.sc),
    putDefense: current.putDefense,
    putChange: current.putDefense - previous.putDefense,
    putRank: midrankFromValues(validSamples.map((item) => item.putDefense), current.putDefense),
    putInterpretation: buildPutInterpretation(historyReports[0], historyReports[1]),
  };
}

function buildForeignOptionHeatCell(optionSnapshot, indexChange) {
  if (!optionSnapshot) {
    return buildPulseCell({
      label: "外資選擇權溫度",
      value: "—",
      detail: "等待 BC／SC 未平倉金額資料",
      signal: "資料不足",
      relationGroups: ["foreign-call", "foreign-put"],
    });
  }

  const bcHot = (optionSnapshot.bcRank ?? 0) >= 80;
  const scHot = (optionSnapshot.scRank ?? 0) >= 80;
  const dualHot = bcHot && scHot;
  const callPressureWidening = optionSnapshot.callChange > 0;
  const priceStalled = indexChange !== null && indexChange <= 0;
  const isAlert = dualHot && optionSnapshot.callPressure > 0 && callPressureWidening && priceStalled;
  const signal = isAlert
    ? "警示｜壓力升級"
    : dualHot
      ? optionSnapshot.callPressure > 0 ? "雙高｜待確認" : "雙高｜結構偏強"
      : bcHot || scHot ? "單邊偏熱" : "結構平衡";
  const tone = isAlert ? "risk" : dualHot || bcHot || scHot ? "watch" : "neutral";

  const item = document.createElement("article");
  item.className = `market-pulse-cell option-heat-cell tone-${tone}`;
  item.dataset.relationGroups = "foreign-call foreign-put market-price";
  item.setAttribute("aria-label", `外資選擇權溫度：${signal}。可查看 BC、SC 位階與判讀條件。`);

  const head = document.createElement("div");
  head.className = "market-pulse-cell-head";
  const name = document.createElement("span");
  name.textContent = "外資 CALL（仟元）";
  const tag = document.createElement("span");
  tag.className = "market-pulse-tag";
  tag.textContent = signal;
  head.append(name, tag);

  const primary = document.createElement("strong");
  const {callPressure: net, callChange: delta} = optionSnapshot;
  const prior = net - delta;
  const side = value => value > 0 ? "賣方" : "買方";
  const amount = value => renderValue(Math.abs(value), "#,##0");
  primary.textContent = net ? side(net) + "優勢 " + amount(net) : "買賣平衡";
  const movement = document.createElement("p");
  movement.textContent = !delta ? "較前日持平" : !net ? "前日" + side(prior) + "優勢歸零"
    : net * prior < 0 ? "由" + side(prior) + "轉" + side(net) + "，淨差變動 " + amount(delta)
    : "較前日" + (Math.abs(net) > Math.abs(prior) ? "擴大 " : "縮小 ") + amount(delta);
  const summary = document.createElement("p");
  summary.textContent = `BC ${renderValue(optionSnapshot.bcRank, "0.0")}% 位階｜SC ${renderValue(optionSnapshot.scRank, "0.0")}% 位階`;

  const detail = document.createElement("div");
  detail.className = "option-heat-detail";
  const positions = document.createElement("p");
  positions.textContent = `BC ${renderValue(optionSnapshot.bcAmount, "#,##0")}｜SC ${renderValue(optionSnapshot.scAmount, "#,##0")} 仟元`;
  const formula = document.createElement("p");
  formula.textContent = "溫度以近45筆 BC／SC 金額中間排名衡量；CALL 壓力＝SC－BC，正為賣方占優，負為買方占優。主數字顯示差額絕對值。";
  const reading = document.createElement("p");
  reading.textContent = isAlert
    ? "雙高、SC 偏高與壓力擴大同步發生，且價格未延續，升級為回測風險。"
    : "雙高只表示槓桿集中；需再由壓力增減與價格延續確認，不單獨判定反轉。";
  detail.append(positions, formula, reading);
  item.append(head, primary, movement, summary, detail);
  bindResearchRelationInteraction(item);
  return item;
}

function changeLabel(change, side) {
  if (change === 0) return side === "call" ? "壓力持平" : "淨防禦金額持平";
  if (side === "call") return change > 0 ? "壓力升高" : "壓力收斂";
  return change > 0 ? "淨防禦金額增加" : "淨防禦金額減少";
}

function changeTone(change, side) {
  if (change === 0) return "is-flat";
  if (side === "call") return change > 0 ? "is-call-rising" : "is-call-easing";
  return "is-put-neutral";
}

function buildOptionContourMetric({ side, value, change, rank, formula }) {
  const isCall = side === "call";
  const item = document.createElement("article");
  item.className = `option-contour-metric ${isCall ? "is-call" : "is-put"}`;
  item.dataset.relationGroups = isCall ? "foreign-call" : "foreign-put";
  item.title = formula;

  const head = document.createElement("div");
  head.className = "option-contour-metric-head";
  const label = document.createElement("span");
  label.textContent = isCall ? "CALL 端｜上檔壓力" : "PUT 端｜淨防禦金額";
  const rankTag = document.createElement("span");
  rankTag.className = "option-contour-rank";
  rankTag.textContent = rank === null ? "樣本不足" : `${renderValue(rank, "0.0")}% 位階`;
  head.append(label, rankTag);

  const total = document.createElement("strong");
  total.className = "option-contour-total";
  total.textContent = renderValue(value, "#,##0");
  const unit = document.createElement("span");
  unit.className = "option-contour-unit";
  unit.textContent = "未平倉淨額｜仟元";

  const delta = document.createElement("div");
  const deltaTone = changeTone(change, side);
  delta.className = `option-contour-delta ${deltaTone}`;
  const arrow = document.createElement("span");
  arrow.textContent = change > 0 ? "▲" : change < 0 ? "▼" : "■";
  const deltaText = document.createElement("span");
  deltaText.textContent = `${formatSignedNumber(change)}｜${changeLabel(change, side)}`;
  delta.append(arrow, deltaText);

  const track = document.createElement("div");
  track.className = "option-contour-track";
  const fill = document.createElement("span");
  fill.className = "option-contour-fill";
  fill.style.width = `${Math.max(0, Math.min(100, rank ?? 0))}%`;
  track.appendChild(fill);

  item.append(head, total, unit, delta, track);
  bindResearchRelationInteraction(item);
  return item;
}

function renderOptionContourPanel(snapshot) {
  const panel = els.optionContourPanel;
  panel.replaceChildren();
  if (!snapshot) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  panel.dataset.relationGroups = "foreign-call foreign-put";

  const head = document.createElement("div");
  head.className = "option-contour-head";
  const heading = document.createElement("div");
  const title = document.createElement("div");
  title.className = "option-contour-title";
  title.textContent = "外資選擇權輪廓｜存量 × 加減碼";
  const meta = document.createElement("p");
  meta.className = "option-contour-meta";
  meta.textContent = `近 ${snapshot.window} 筆交易快照 / ${snapshot.sampleCount} 筆樣本 / TAIFEX 外資未平倉金額`;
  heading.append(title, meta);
  const conclusion = document.createElement("span");
  conclusion.className = "option-contour-conclusion";
  conclusion.textContent = `${changeLabel(snapshot.callChange, "call")}｜${snapshot.putInterpretation.label}`;
  head.append(heading, conclusion);
  panel.appendChild(head);

  const grid = document.createElement("div");
  grid.className = "option-contour-grid";
  grid.append(
    buildOptionContourMetric({
      side: "call",
      value: snapshot.callPressure,
      change: snapshot.callChange,
      rank: snapshot.callRank,
      formula: "CALL 端壓力 = SC 金額 − BC 金額；今日增減 = 今日壓力 − 前日壓力。",
    }),
    buildOptionContourMetric({
      side: "put",
      value: snapshot.putDefense,
      change: snapshot.putChange,
      rank: snapshot.putRank,
      formula: "PUT 淨防禦金額 = BP 金額 − SP 金額；今日增減 = 今日淨額 − 前日淨額。金額差不代表 SP 承接訊號，須另核對口數。",
    })
  );
  panel.appendChild(grid);

  const interpretation = document.createElement("p");
  interpretation.className = "option-contour-interpretation";
  interpretation.textContent = `${snapshot.putInterpretation.label}：${snapshot.putInterpretation.reason}`;
  panel.appendChild(interpretation);

  panel.appendChild(buildPanelDisclosure(
    "查看輪廓口徑與色碼",
    "CALL 端壓力＝SC 金額－BC 金額；PUT 淨防禦金額＝BP 金額－SP 金額；今日增減＝今日數值－前日數值。橘紅代表 CALL 壓力增加、青綠代表 CALL 壓力收斂；PUT 金額增減採中性色，不單獨推論方向。嚴格 SP 另以日漲跌與 BP／SP 口數變化判定；結算日及其後一筆比較另列待確認。"
  ));

}

function firstSentence(value, fallback = "—") {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  const match = text.match(/^.*?[。！？]/);
  return match ? match[0] : text;
}

function buildDirectionalOutlook(strategy, reportDate = null) {
  const outlook = strategy.outlook;
  const directions = {
    bullish: { label: "短線偏多", tone: "bull" },
    bearish: { label: "短線偏空", tone: "bear" },
    neutral: { label: "中性觀察", tone: "neutral" },
  };
  const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
  const direction = Object.hasOwn(directions, outlook?.bias) ? directions[outlook.bias] : null;
  const dateMatches = /^\d{4}-\d{2}-\d{2}$/.test(outlook?.asOfDate ?? "")
    && (reportDate === null || outlook.asOfDate === reportDate);
  if (!direction || !dateMatches || ![outlook.qualifier, outlook.horizon, outlook.reason].every(nonempty)) {
    return { assessed: false, bias: "unassessed", label: "方向未評估", tone: "neutral" };
  }
  // Risk level and research archetype are not substitutes for an authored bias.
  const qualifier = outlook.qualifier.trim();
  const prefix = outlook.bias === "neutral" ? /^(?:中性觀察|短線中性)(?:[，,：:｜|\s]+|$)/
    : new RegExp("^" + direction.label + "(?:[，,：:｜|\\s]+|$)");
  return {
    assessed: true,
    bias: outlook.bias,
    ...direction,
    qualifier: qualifier.replace(prefix, "").trim() || outlook.horizon.trim(),
    horizon: outlook.horizon.trim(),
    reason: outlook.reason.trim(),
    reviewType: outlook.reviewType === "retrospective" ? "retrospective" : null,
    reviewedAt: /^\d{4}-\d{2}-\d{2}$/.test(outlook.reviewedAt ?? "") ? outlook.reviewedAt : null,
  };
}

function buildDecisionSummary(strategy, reportDate = null) {
  const blocks = new Map((strategy.blocks ?? []).map((block) => [deskKey(block.label), block]));
  const explicit = strategy.summary ?? {};
  const fromBlock = (label, fallback) => firstSentence(blocks.get(label)?.text, fallback);
  const archetype = explicit.archetype || strategy.flag
    || blocks.get("主命題")?.text?.match(/過熱降檔|整理吸納|跌深低點|低點測試|修復觀察|背離布局|平衡確認|恐慌釋放/)?.[0]
    || "情境待確認";
  return {
    archetype,
    conclusion: explicit.conclusion || fromBlock("主命題", strategy.flag || strategy.toneLabel || "盤勢結構待確認"),
    support: explicit.support || fromBlock("支持證據", "本日未另列支持證據。"),
    conflict: explicit.conflict || fromBlock("反證風險", "本日未另列主要衝突。"),
    pace: explicit.pace || fromBlock("部位節奏", "依結構分段處理。"),
    validation: explicit.validation || fromBlock("驗證重點", "等待下一個驗證條件。"),
    invalidation: explicit.invalidation || blocks.get("失效條件")?.text || "本日未另列明確失效條件；請展開完整判讀與驗證重點。",
    hasInvalidation: Boolean(explicit.invalidation || blocks.get("失效條件")?.text),
    outlook: buildDirectionalOutlook(strategy, reportDate),
  };
}

function buildDailyDeskChange(report, historyReports, strategy, overrides = {}, reportIndex = null) {
  const current = report.date;
  const priorDates = (reportIndex?.reports ?? historyReports)
    .map((item) => item.date).filter((date) => date < current).sort().reverse();
  const previousDate = priorDates[0] ?? null;
  const previous = historyReports.find((item) => item.date === previousDate);
  const outlook = buildDirectionalOutlook(strategy, current);
  const previousOutlook = buildDirectionalOutlook(overrides[previousDate] ?? {}, previousDate);
  const assessment = !previous
    ? "沒有相鄰快照可比較，不推論方向升降級。"
    : !outlook.assessed || !previousOutlook.assessed
      ? "至少一日未另作方向評估；不以數值變化補猜方向。"
      : outlook.bias === previousOutlook.bias
        ? `綜合方向維持${outlook.label}｜${outlook.qualifier}。`
        : `綜合方向由${previousOutlook.label}調整為${outlook.label}｜${outlook.qualifier}。`;
  if (!previous) return {
    available: false, previousDate, facts: [], assessment,
    note: previousDate ? `前一交易日 ${previousDate} 快照未載入，不改用更早日期。` : "首筆快照，尚無前一交易日可比較。",
  };

  const facts = [];
  const difference = (label, detail = false) => {
    const now = getReportCardValue(report, label, { detail });
    const before = getReportCardValue(previous, label, { detail });
    return now === null || before === null ? null : now - before;
  };
  const price = difference("加權指數");
  facts.push(price === null ? "指數資料不足" : `指數 ${formatSignedNumber(price, 2)} 點`);
  const futures = difference("外資(大小台)期貨未平倉");
  facts.push(futures === null ? "期貨資料不足" : `期貨淨額 ${formatSignedNumber(futures)} 口`);
  const bc = difference("外資BC金額", true);
  const sc = difference("外資SC金額", true);
  facts.push(bc === null || sc === null ? "CALL 資料不足" : `CALL 壓力差 ${formatSignedNumber(sc - bc)} 仟元`);
  const share = (item) => {
    const values = ["散戶看多", "散戶看空", "微台散戶看多", "微台散戶看空"]
      .map((label) => getReportCardValue(item, label));
    if (values.some((value) => value === null)) return null;
    const [long, short, microLong, microShort] = values;
    const total = long * 5 + short * 5 + microLong + microShort;
    return total > 0 ? (long * 5 + microLong) / total : null;
  };
  const nowShare = share(report);
  const beforeShare = share(previous);
  facts.push(nowShare === null || beforeShare === null ? "多單占比資料不足"
    : `多單實際占比 ${formatSignedNumber((nowShare - beforeShare) * 100, 2)} 個百分點`);
  const settlement = isSettlementReport(report) || isSettlementReport(previous);
  const put = buildPutInterpretation(report, previous);
  const caveats = [];
  if (settlement) caveats.push("跨結算：部位差可能含到期與換月，不直接代表新增或撤退");
  if (outlook.reviewType === "retrospective" || previousOutlook.reviewType === "retrospective") {
    caveats.push("方向對照含歷史重評，非當時即時預測");
  }
  return {
    available: true, previousDate, facts, assessment,
    note: `${put.label}。${caveats.length ? `${caveats.join("；")}。` : ""}數值差不自動決定多空；下一驗證見部位節奏與完整判讀。`,
  };
}

// Both views use the adjacent indexed session, never the next available cache entry.
function sessionPair(report, history, index) {
  const priorDate = (index?.reports ?? []).map(r => r.date).filter(d => d < report.date).sort().at(-1);
  const previous = history.find(r => r.date === priorDate);
  const cards = [report, previous].map(r => new Map(collectAllCardsFromReport(r).map(c =>
    [c.label, typeof c.value === "string" && !c.value.trim() ? null : numericValue(c.value)])));
  function metric(label) {
    const [now, before] = cards.map(map => map.get(label) ?? null);
    return { now, before, delta: Number.isFinite(now) && Number.isFinite(before) ? now - before : null };
  }
  return { priorDate, previous, metric, settlement: isSettlementReport(report) || isSettlementReport(previous) };
}

function priorChecks(pair, review) {
  const { previous, priorDate, metric, settlement } = pair;
  if (!previous) return { reason: priorDate ? "前一交易日快照未載入，不跨日補比。" : "首筆快照，尚無前一交易日。" };
  if (review?.outlook?.reviewType === "retrospective") return { reason:"前一交易日為歷史重評，不作事前觀點驗證。" };
  if (review?.outlook?.asOfDate && review.outlook.asOfDate !== priorDate) return { reason:"判讀日期不符，略過驗證。" };
  const source = review?.summary?.validation || review?.blocks?.find(b => deskKey(b.label) === "驗證重點")?.text;
  if (!source) return { reason:"前一交易日未留存驗證條件，不以策略試算補寫。" };
  const rows = [];
  const number = value => value.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
  const close = metric("加權指數").now;
  // Use the close only for explicit recovery targets, not vague retests or support.
  const target = source.match(/(?:^|[，、；。]|能否|並)(?:收復|收回|收穩|站回)(\d{1,3}(?:,\d{3})+|\d{4,5})(\.\d{2})?(?=點|[，、；。]|$)(?!點?至)/);
  const recovery = source.match(/(?:^|[，、；。與及看]|能否回收)(\d{2},\d{3}\.\d{2})(?:至(\d{2},\d{3}\.\d{2}))?點?回收/);
  if (recovery) {
    const limits = recovery.slice(1).filter(Boolean).map(v => Number(v.replaceAll(",", ""))).sort((a,b)=>a-b);
    const top = limits.at(-1);
    const inside = close != null && close >= limits[0] && close < top;
    rows.push(["收盤回收 " + limits.map(number).join(" 至 "),close == null ? "缺收盤價" : number(close)+" 點",close == null ? null : inside ? "partial" : close >= top]);
  } else if (target) {
    const level = Number(target[1].replaceAll(",", "") + (target[2] ?? ""));
    if (Number.isFinite(level)) rows.push(["收盤 ≥ " + number(level), close == null ? "缺收盤價" : number(close) + " 點", close == null ? null : close >= level]);
  }
  function check(label, value, met) {
    rows.push([label, value == null ? "缺相鄰口數" : formatSignedNumber(value) + " 口",
      settlement || value == null ? null : met]);
  }
  const bc = metric("外資BC口數").delta, sc = metric("外資SC口數").delta;
  const futures = metric("外資(大小台)期貨未平倉");
  if (/(?:^|[，、；。且及]|搭配)若?(?:外資)?BC(?:口數)?(?:回升|回增|恢復增倉|重新增加|增倉延續)(?=[，、；。且及]|$)/.test(source)) {
    check("外資 BC 口數回升",bc,bc > 0);
  }
  if (/(?:^|[，、；。且及與]|搭配)若?(?:外資)?期貨(?:淨空(?:縮減|收斂|再縮|續縮)|(?:轉|續|恢復|持續|重新)?減空(?:延續)?|回補能否延續)(?=[，、；。且及]|$)/.test(source) && futures.before < 0) {
    check("外資淨空縮減（淨額日差）",futures.delta,futures.delta > 0);
  } else if (/期貨(?:淨空)?是否停止(?:加空|擴張)/.test(source) && futures.before < 0) {
    check("外資淨空未擴大（淨額日差）",futures.delta,futures.delta >= 0);
  }
  if (/(?:^|[，、；。且及])(?:外資)?CALL淨多(?:回升|擴大)(?=[，、；。且及]|$)/.test(source)) {
    const diff = bc == null || sc == null ? null : bc - sc;
    check("CALL 淨多回升（BC − SC）",diff,diff > 0 && metric("外資BC口數").now > metric("外資SC口數").now);
  }
  if (/微台(?:多單|\d)[\d,]*(?:是否|能否)?(?:續降|轉降|再退潮|退潮)/.test(source)) {
    const micro = metric("微台散戶看多").delta;
    check("微台散戶多單減少",micro,micro < 0);
  }
  return { source, rows };
}

function viewText(tag, text, name) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (name) node.className = name;
  return node;
}

function renderPriorReview(report, history) {
  const pair = sessionPair(report, history, state.index);
  const review = state.deskViewOverrides?.[pair.priorDate];
  const { source, reason, rows } = priorChecks(pair, review);
  const panel = document.querySelector("#priorReview");
  panel.replaceChildren(viewText("h3","昨日觀點驗證"), viewText("time",pair.priorDate ? pair.priorDate+" → "+report.date : report.date));
  if (reason) return panel.append(viewText("p",reason));
  panel.append(viewText("blockquote",source));
  for (const [name, value, pass] of rows) {
    const line = document.createElement("div");
    line.append(viewText("span",name),viewText("strong",value),
      pass === "partial" ? viewText("span","部分回收","pending") :
        viewText("span",pass == null ? "待確認" : pass ? "已達成" : "未達成",pass == null ? "pending" : pass ? "met" : "miss"));
    panel.append(line);
  }
  const limit = rows.length ? "僅核對本日收盤與口數日差，不代表多日站穩或整體預測成敗。未列條件請對照原文。" : "未辨識到可直接核對的條件，請依原文判讀。";
  panel.append(viewText("p",(pair.settlement ? "跨結算，部位變化可能含換月，口數不判定。":"")+limit));
}

function renderDeskContext(report, strategy, historyReports) {
  const summary = buildDecisionSummary(strategy, report.date);
  els.strategyContext.replaceChildren();
  for (const [label, value] of [["盤勢主命題", summary.archetype], ["部位節奏", summary.pace]]) {
    const item = document.createElement("div");
    const name = document.createElement("span");
    name.textContent = label;
    const text = document.createElement("p");
    text.textContent = value;
    item.append(name, text);
    els.strategyContext.appendChild(item);
  }
  const change = buildDailyDeskChange(report, historyReports, strategy, state.deskViewOverrides ?? {}, state.index);
  const panel = els.strategyDailyChange;
  panel.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = change.available ? `今日變化｜相較 ${change.previousDate}` : "今日變化｜暫無相鄰快照";
  const assessment = document.createElement("p");
  assessment.className = "desk-change-assessment";
  assessment.textContent = change.assessment;
  panel.append(heading, assessment);
  if (change.facts.length) {
    const facts = document.createElement("p");
    facts.className = "desk-change-facts";
    facts.textContent = change.facts.join("；") + "。";
    panel.appendChild(facts);
  }
  const note = document.createElement("p");
  note.className = "desk-change-note";
  note.textContent = change.note;
  panel.appendChild(note);
}

function buildPulseCell({ label, value, detail, tone = "neutral", signal = "", relationGroups = [] }) {
  const item = document.createElement("article");
  item.className = `market-pulse-cell tone-${tone}`;
  item.dataset.relationGroups = relationGroups.join(" ");
  const head = document.createElement("div");
  head.className = "market-pulse-cell-head";
  const name = document.createElement("span");
  name.textContent = label;
  const tag = document.createElement("span");
  tag.className = "market-pulse-tag";
  tag.textContent = signal || "觀察";
  head.append(name, tag);

  const primary = document.createElement("strong");
  primary.textContent = value;
  const note = document.createElement("p");
  note.textContent = detail;
  item.append(head, primary, note);
  bindResearchRelationInteraction(item);
  return item;
}

function buildSignalBalance(report, strategy, optionSnapshot, retailPosition) {
  const cards = collectCards(report);
  const indexChange = getCardValue(cards, "加權指數漲跌");
  const futures = getCardValue(cards, "外資(大小台)期貨未平倉");
  const futuresDelta = getCardValue(cards, "外資期貨未平倉與前日增減");
  const metrics = new Map((retailPosition?.metrics ?? []).map((metric) => [metric.key, metric]));
  const longShareRank = metrics.get("longShare")?.value;
  const shortShareRank = metrics.get("shortShare")?.value;
  const longVelocity = metrics.get("equivalentLongVelocity");
  const shortVelocity = metrics.get("equivalentShortVelocity");
  const continuation = [];
  const risk = [];
  const add = (list, label, groups) => list.push({ label, groups });

  if (indexChange !== null && indexChange >= 0) add(continuation, "價格守穩", ["market-price"]);
  if (indexChange !== null && indexChange < 0) add(risk, "價格轉弱", ["market-price"]);
  if (futuresDelta !== null && futuresDelta > 0) add(continuation, futures !== null && futures < 0 ? "期貨回補" : "期貨改善", ["foreign-flow"]);
  if (futuresDelta !== null && futuresDelta < 0 && futures !== null && futures < 0) add(risk, "期貨防禦升級", ["foreign-flow"]);
  if (optionSnapshot?.callChange < 0) add(continuation, "CALL 壓力收斂", ["foreign-call"]);
  if (optionSnapshot?.putInterpretation.tone === "continuation") add(continuation, "嚴格 SP 成立", ["foreign-put"]);
  if (optionSnapshot?.callChange > 0) add(risk, "CALL 壓力升高", ["foreign-call"]);

  const longFomo = longVelocity?.current > 0 && ((longVelocity.value ?? 0) >= 75 || (longShareRank ?? 0) >= 75);
  if (longFomo) add(risk, "多單追價升溫", ["retail-long", "retail-net"]);
  if (shortVelocity?.current > 0 && (shortShareRank ?? 0) >= 75 && !longFomo) {
    add(continuation, "空方燃料增加", ["retail-short", "retail-net"]);
  }
  if (strategy.tone === "risk" && strategy.flag === "過熱降檔") {
    add(risk, "過熱需降檔", ["foreign-call", "retail-long"]);
  }

  const panel = document.createElement("section");
  panel.className = "signal-balance";
  panel.setAttribute("aria-label", "結構訊號平衡器");
  const head = document.createElement("div");
  head.className = "signal-balance-head";
  const title = document.createElement("span");
  title.textContent = "STRUCTURE BALANCE";
  const note = document.createElement("p");
  note.textContent = "延續證據與回測風險並列，不是方向分數。";
  head.append(title, note);

  const lanes = document.createElement("div");
  lanes.className = "signal-balance-lanes";
  const buildLane = (label, items, tone, empty) => {
    const lane = document.createElement("div");
    lane.className = `signal-balance-lane is-${tone}`;
    const laneHead = document.createElement("div");
    const laneLabel = document.createElement("span");
    laneLabel.textContent = label;
    const count = document.createElement("strong");
    count.textContent = String(items.length);
    laneHead.append(laneLabel, count);
    const chips = document.createElement("div");
    chips.className = "signal-balance-chips";
    if (items.length === 0) {
      const muted = document.createElement("span");
      muted.className = "signal-balance-empty";
      muted.textContent = empty;
      chips.appendChild(muted);
    } else {
      items.forEach((item) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "signal-balance-chip";
        chip.textContent = item.label;
        chip.dataset.relationGroups = item.groups.join(" ");
        chip.addEventListener("click", () => jumpToResearchEvidence(item.groups));
        bindResearchRelationInteraction(chip);
        chips.appendChild(chip);
      });
    }
    lane.append(laneHead, chips);
    return lane;
  };
  lanes.append(
    buildLane("延續證據", continuation, "continuation", "尚無明確共振"),
    buildLane("回測風險", risk, "risk", "尚無明確升級")
  );
  panel.append(head, lanes);
  if (optionSnapshot && optionSnapshot.putInterpretation.tone === "neutral") {
    const observation = document.createElement("p");
    observation.className = "signal-balance-observation";
    observation.dataset.relationGroups = "foreign-put";
    observation.textContent = `待確認｜${optionSnapshot.putInterpretation.label}。${optionSnapshot.putInterpretation.reason}`;
    panel.appendChild(observation);
    bindResearchRelationInteraction(observation);
  }
  return panel;
}

function buildMarketPulse(report, strategy, optionSnapshot, retailPosition) {
  const cards = collectCards(report);
  const indexLevel = getCardRender(cards, "加權指數");
  const indexChange = getCardValue(cards, "加權指數漲跌");
  const indexMove = getCardRender(cards, "加權指數漲跌");
  const futures = getCardValue(cards, "外資(大小台)期貨未平倉");
  const futuresDelta = getCardValue(cards, "外資期貨未平倉與前日增減");
  const metrics = new Map((retailPosition?.metrics ?? []).map((item) => [item.key, item]));
  const longShare = metrics.get("longShare")?.current;
  const shortShare = metrics.get("shortShare")?.current;

  const panel = els.marketPulse;
  panel.replaceChildren();
  panel.hidden = false;

  const head = document.createElement("div");
  head.className = "market-pulse-head";
  const title = document.createElement("div");
  title.className = "market-pulse-title";
  title.textContent = "Market Pulse";
  const meta = document.createElement("p");
  meta.className = "market-pulse-meta";
  meta.textContent = "先看四項關鍵結構；移入訊號可追蹤同一條研究脈絡。";
  head.append(title, meta);
  panel.appendChild(head);

  const grid = document.createElement("div");
  grid.className = "market-pulse-grid";
  const marketSignal = indexChange === null ? "資料不足" : indexChange > 0 ? "收紅" : indexChange < 0 ? "收黑" : "平盤";
  grid.appendChild(buildPulseCell({
    label: "大盤動能",
    value: indexLevel,
    detail: `當日漲跌 ${indexMove}`,
    tone: determineFlowTone(indexChange),
    signal: marketSignal,
    relationGroups: ["market-price"],
  }));

  const futuresSignal = futuresDelta === null
    ? "資料不足"
    : futuresDelta > 0
      ? futures !== null && futures < 0 ? "空單回補" : "部位增加"
      : futuresDelta < 0
        ? futures !== null && futures < 0 ? "空單加碼" : "部位減碼"
        : "部位持平";
  grid.appendChild(buildPulseCell({
    label: "外資期貨",
    value: futures === null ? "—" : `${renderValue(futures, "#,##0")} 口`,
    detail: `前日增減 ${formatSignedNumber(futuresDelta)} 口`,
    tone: determineFlowTone(futuresDelta),
    signal: futuresSignal,
    relationGroups: ["foreign-flow"],
  }));

  grid.appendChild(buildForeignOptionHeatCell(optionSnapshot, indexChange));

  const retailAssessment = retailPosition?.assessment ?? "資料不足";
  const retailTone = retailPosition?.assessmentTone ?? "neutral";
  grid.appendChild(buildPulseCell({
    label: "散戶實際持倉占比",
    value: longShare === undefined || shortShare === undefined
      ? "—"
      : `多 ${renderValue(longShare, "0.0%")}｜空 ${renderValue(shortShare, "0.0%")}`,
    detail: `多單占比位階 ${renderValue(metrics.get("longShare")?.value, "0.0")}%｜近 45 日相對排名，非實際占比`,
    tone: retailTone,
    signal: retailAssessment,
    relationGroups: ["retail-long", "retail-short", "retail-net", "retail-micro"],
  }));
  panel.appendChild(grid);
  panel.appendChild(buildSignalBalance(report, strategy, optionSnapshot, retailPosition));
}

function buildDecisionFocus(report, strategy) {
  const summary = buildDecisionSummary(strategy, report.date);
  const outlook = summary.outlook;
  renderHeroQuote(report, outlook);
  const panel = els.decisionFocus;
  panel.replaceChildren();
  panel.hidden = false;
  panel.className = `decision-focus tone-${outlook.tone}`;
  panel.dataset.direction = outlook.bias;

  const identity = document.createElement("div");
  identity.className = "decision-focus-identity";
  const kicker = document.createElement("span");
  kicker.textContent = "DECISION FOCUS";
  const date = document.createElement("strong");
  date.textContent = report.date;
  identity.append(kicker, date);

  const thesis = document.createElement("div");
  thesis.className = "decision-focus-item decision-focus-thesis";
  const thesisLabel = document.createElement("span");
  thesisLabel.textContent = "綜合方向";
  const thesisValue = document.createElement("strong");
  thesisValue.className = "decision-direction-label";
  thesisValue.textContent = outlook.assessed ? `${outlook.label}｜${outlook.qualifier}` : outlook.label;
  const horizon = document.createElement("small");
  horizon.className = "decision-direction-horizon";
  horizon.textContent = outlook.assessed ? outlook.horizon : "此歷史日期尚未另作方向評估";
  const reason = document.createElement("p");
  reason.className = "decision-direction-reason";
  reason.textContent = outlook.assessed ? outlook.reason : summary.conclusion;
  thesis.append(thesisLabel, thesisValue, horizon, reason);

  const actionItem = document.createElement("div");
  actionItem.className = "decision-focus-item";
  const actionLabel = document.createElement("span");
  actionLabel.textContent = "部位節奏";
  const actionValue = document.createElement("p");
  actionValue.textContent = summary.pace;
  actionItem.append(actionLabel, actionValue);

  const validationItem = document.createElement("div");
  validationItem.className = "decision-focus-item";
  const validationLabel = document.createElement("span");
  validationLabel.textContent = "下一個驗證";
  const validationValue = document.createElement("p");
  validationValue.textContent = summary.validation;
  validationItem.append(validationLabel, validationValue);

  const openDesk = document.createElement("button");
  openDesk.type = "button";
  openDesk.className = "decision-focus-open";
  openDesk.textContent = "DESK VIEW";
  openDesk.setAttribute("aria-label", "展開完整 Desk View 判讀");
  openDesk.addEventListener("click", () => {
    els.strategyDetails.open = true;
    els.strategyPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  panel.append(identity, thesis, actionItem, validationItem, openDesk);
}

function average(values) {
  if (!values || values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function buildDeskViewBody(parts) {
  return parts
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function stylizeStrategyBody(body, tone) {
  // A direction mentioned in a conditional or negation is not a signal.
  const sentences = escapeHtml(body)
    .split(/(?<=。)/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  if (sentences.length > 0) {
    sentences[0] = `<span class="desk-lead tone-${tone}">${sentences[0]}</span>`;
  }

  return sentences.join("");
}

function deskKey(label) {
  return String(label ?? "").split(/[｜：:|]/, 1)[0].trim();
}

function renderStrategyBlocks(blocks, tone) {
  return blocks
    .filter((block) => block && block.text)
    .map((block, index) => {
      const label = escapeHtml(block.label ?? "");
      const bodyHtml = stylizeStrategyBody(block.text, index === 0 ? tone : "neutral");
      const key = deskKey(block.label);
      const evidenceLinks = deskEvidenceLinks[key] ?? [];
      const relationGroups = strategyBlockRelations[key] ?? evidenceLinks.flatMap((link) => link.groups);
      const relationAttribute = relationGroups.length ? ` data-relation-groups="${relationGroups.join(" ")}"` : "";
      const linksHtml = evidenceLinks.length === 0
        ? ""
        : `
          <div class="strategy-evidence-links" aria-label="${label} 對應資料卡">
            ${evidenceLinks.map((link) => `
              <button class="strategy-evidence-link" type="button" data-relation-groups="${link.groups.join(" ")}">
                <span>DATA</span>${escapeHtml(link.label)}
              </button>
            `).join("")}
          </div>
        `;
      return `
        <section class="strategy-block" tabindex="-1" id="desk-section-${index}"${relationAttribute}>
          <div class="strategy-block-head">${label}</div>
          <div class="strategy-block-body">
            <div class="strategy-bullet"></div>
            <div class="strategy-block-text">${bodyHtml}${linksHtml}</div>
          </div>
        </section>
      `;
    })
    .join("");
}

const deskEvidenceLinks = {
  "散戶": [{label:"散戶位階", groups:["retail-long","retail-short"]}],
  "支持證據": [
    { label: "外資期貨", groups: ["foreign-flow"] },
    { label: "CALL／PUT", groups: ["foreign-call", "foreign-put"] },
    { label: "散戶位階", groups: ["retail-long", "retail-short", "retail-net", "retail-micro"] },
  ],
  "反證風險": [
    { label: "外資期貨", groups: ["foreign-flow"] },
    { label: "CALL 壓力", groups: ["foreign-call"] },
    { label: "散戶部位", groups: ["retail-long", "retail-short", "retail-net"] },
  ],
  "驗證重點": [
    { label: "期貨續航", groups: ["foreign-flow"] },
    { label: "SP／PUT", groups: ["foreign-put"] },
    { label: "散戶降溫", groups: ["retail-long", "retail-short", "retail-net", "retail-micro"] },
  ],
};

const strategyBlockRelations = {
  "歷史定位": ["market-price", "foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short", "retail-net"],
  "支持證據": ["foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short", "retail-net", "retail-micro"],
  "反證風險": ["foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short", "retail-net"],
  "部位節奏": ["market-price", "foreign-flow", "foreign-call", "foreign-put", "retail-net"],
  "驗證重點": ["foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short", "retail-net", "retail-micro"],
};

function bindDeskEvidenceLinks() {
  els.strategyBody.querySelectorAll(".strategy-block[data-relation-groups]").forEach(bindResearchRelationInteraction);
  els.strategyBody.querySelectorAll(".strategy-evidence-link").forEach((button) => {
    button.addEventListener("click", () => jumpToResearchEvidence(nodeRelationGroups(button), button));
  });
}

const returnToDesk = document.querySelector("#returnToDesk");
const scrollBehavior = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
const reader = document.querySelector("#researchReader");
const articleContent = document.querySelector(".strategy-details-content");
let readerTrigger;
function openReader(trigger, position = 0) {
  readerTrigger = trigger;
  syncReadingDate();
  hideCardTooltip();
  returnToDesk.hidden = true;
  document.querySelector("#readerDate").textContent = state.currentDate;
  document.querySelector("#readerTitle").textContent = document.querySelector("#heroBias").textContent;
  document.querySelector("#readerQuote").textContent = "加權指數  " + document.querySelector("#heroClose").textContent + "   " + document.querySelector("#heroMove").textContent;
  reader.append(articleContent);
  reader.showModal();
  reader.scrollTop = position;
  updateProgress();
}

function closeReader() {
  reader.close();
  els.strategyDetails.append(articleContent);
  readerTrigger.focus({preventScroll:true});
}

function updateProgress() {
  const max = reader.scrollHeight - reader.clientHeight;
  reader.querySelector("progress").value = max > 0 ? reader.scrollTop / max * 100 : 100;
  const line = reader.querySelector(".reader-tools").getBoundingClientRect().bottom + 36;
  const chapters = [...reader.querySelectorAll(".strategy-block")];
  const index = max > 0 && reader.scrollTop >= max - 1 ? chapters.length - 1
    : Math.max(0, chapters.findLastIndex(section => section.getBoundingClientRect().top <= line));
  reader.querySelectorAll("#deskSections button").forEach((link, i) => {
    if (i === index) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}

let evidenceTimer;
function jumpToResearchEvidence(groups, origin) {
  hideCardTooltip();
  setRelationActivity(groups);
  const activeView = document.querySelector(".view.is-active");
  const candidates = [
    ...(activeView?.querySelectorAll(".card[data-relation-groups], .retail-position-panel[data-relation-groups]") ?? []),
    ...document.querySelectorAll(".option-contour-panel[data-relation-groups], .sc-pressure-panel[data-relation-groups]"),
  ];
  const matches = candidates.filter(node => nodeRelationGroups(node).some(group => groups.includes(group)));
  const specific = groups[0]?.startsWith("retail-") ? ".retail-position-panel" :
    ["foreign-call","foreign-put"].includes(groups[0]) ? ".option-contour-panel" : null;
  const target = (specific && matches.find(node=>node.matches(specific))) || matches[0];
  if (origin && target) {
    const fromReader = reader.open;
    const position = reader.scrollTop;
    if (fromReader) closeReader();
    const offset = origin.getBoundingClientRect().top;
    returnToDesk.hidden = false;
    returnToDesk.onclick = () => {
      returnToDesk.hidden = true;
      if (!origin.isConnected) return;
      if (fromReader) {
        readerTrigger.scrollIntoView({block:"center",behavior:"instant"});
        openReader(readerTrigger, position);
        origin.focus({preventScroll:true});
        return;
      }
      origin.focus({preventScroll:true});
      window.scrollBy({top:origin.getBoundingClientRect().top-offset, behavior:scrollBehavior()});
    };
  }
  window.clearTimeout(evidenceTimer);
  document.querySelectorAll(".relation-jump").forEach(node => node.classList.remove("relation-jump"));
  target?.classList.add("relation-jump");
  target?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  evidenceTimer = window.setTimeout(() => {
    document.querySelectorAll(".relation-jump").forEach((node) => node.classList.remove("relation-jump"));
    clearRelationActivity();
  }, 2200);
}

function mergeStrategyBlocks(baseBlocks, overrideBlocks) {
  if (!Array.isArray(overrideBlocks) || overrideBlocks.length === 0) return baseBlocks;

  const authored = overrideBlocks.filter(block => block?.label && block?.text);
  const keys = new Set(authored.map(block => deskKey(block.label)));
  return authored.concat(baseBlocks.filter(block => !keys.has(deskKey(block.label))));
}

function uniqueStrings(values) {
  return [...new Set((values ?? []).filter((value) => typeof value === "string" && value.trim()))];
}

function compactSentences(values, limit = 2) {
  return uniqueStrings(values)
    .slice(0, limit)
    .map((value) => value.trim().replace(/。?$/, "。"));
}

function deriveResearchTags(context) {
  const tags = new Set([context.lensKey]);
  if (context.lensKey === "bottoming") tags.add("washout");
  if (context.lensKey === "washout") tags.add("bottoming");
  if (context.lensKey === "repair") tags.add("repair");
  if (context.lensKey === "accumulation") {
    tags.add("accumulation");
    tags.add("waiting");
  }
  if (context.lensKey === "divergence") tags.add("divergence");
  if (context.optionOverheatSignal) {
    tags.add("overheat");
    tags.add("no_chase");
  }
  if (context.contrarianBullSignal) tags.add("divergence");
  if (context.strongerBottomSignal || context.panicWashoutSignal) {
    tags.add("bottoming");
    tags.add("washout");
  }
  if (context.isSettlementResetDay || context.bcStallScHoldSignal) tags.add("settlement");
  if (context.whipsawReclaimSignal) tags.add("repair");
  return [...tags];
}

function buildResearchOverlay(framework, context) {
  if (!framework) return null;
  const archetype = framework.archetypes?.[context.lensKey] ?? null;
  const tags = deriveResearchTags(context);
  // Prefer curated notes over automatic drafts, then favor the newest matching research.
  const matchedNotes = (framework.notes ?? [])
    .filter((note) => (note.tags ?? []).some((tag) => tags.includes(tag)))
    .slice()
    .sort((left, right) => {
      const leftAuto = /自動初稿|_auto-note/i.test(`${left.title ?? ""} ${left.source ?? ""}`);
      const rightAuto = /自動初稿|_auto-note/i.test(`${right.title ?? ""} ${right.source ?? ""}`);
      if (leftAuto !== rightAuto) return leftAuto ? 1 : -1;
      return String(right.source ?? "").localeCompare(String(left.source ?? ""), "zh-Hant");
    });
  const noteTitles = matchedNotes.slice(0, 2).map((note) => note.title.replace(/\s*研究筆記$/, ""));
  const noteCorePoints = compactSentences(
    matchedNotes.flatMap((note) => note.corePoints ?? []),
    2
  );
  const noteDeskImpacts = compactSentences(
    matchedNotes.flatMap((note) => note.deskViewImpacts ?? []),
    2
  );
  const noteReminders = compactSentences(
    matchedNotes.flatMap((note) => note.practicalReminders ?? []),
    2
  );
  const principleHints = compactSentences(framework.principles ?? [], 2);

  const frameworkView = archetype
    ? `研究框架把今天先歸在「${archetype.label}」：${compactSentences([archetype.thesis, archetype.positioning], 2).join("")}`
    : "";
  const noteView =
    noteTitles.length > 0 || noteCorePoints.length > 0
      ? `對照研究庫${noteTitles.length > 0 ? `（${noteTitles.join("、")}）` : ""}，這類盤更該抓的是結構節奏，不是只跟著單日紅黑 K 解讀。${noteCorePoints.join("")}`
      : "";
  const evidenceAddon =
    noteDeskImpacts.length > 0
      ? `研究層的直接提醒是：${noteDeskImpacts.join("")}`
      : "";
  const riskAddon =
    noteReminders.length > 0 || principleHints.length > 0
      ? `研究層同步提醒：${compactSentences([...noteReminders, ...principleHints], 2).join("")}`
      : "";
  const validationAddon = compactSentences(
    [archetype?.validationFocus, ...noteDeskImpacts],
    2
  ).join("");

  return {
    frameworkView,
    noteView,
    evidenceAddon,
    riskAddon,
    validationAddon,
  };
}

function buildStrategyView(report, historyReports = [], researchFramework = null) {
  const recentReports = historyReports.length > 0 ? historyReports : [report];
  const prevReport = recentReports[1] ?? null;
  const cards = collectCards(report);
  const allCards = collectAllCards(report);
  const prevCards = prevReport ? collectCards(prevReport) : [];
  const prevAllCards = prevReport ? collectAllCards(prevReport) : [];
  const indexChange = getCardValue(cards, "加權指數漲跌");
  const indexLevel = getCardValue(cards, "加權指數");
  const pcr = getCardValue(cards, "PCR與結算比");
  const foreignSpot = getCardValue(cards, "外資現貨買賣超");
  const foreignFut = getCardValue(cards, "外資(大小台)期貨未平倉");
  const foreignFutDelta = getCardValue(cards, "外資期貨未平倉與前日增減");
  const foreignFutVsSettle = getCardValue(cards, "外資期貨未平倉與結算比");
  const bcSettle = getCardValue(cards, "外資(BC)OP未平倉金額與結算比");
  const bpSettle = getCardValue(cards, "外資(BP)OP未平倉金額與結算比");
  const foreignBuyOiLots = getCardValue(cards, "外資(買)OP未平倉口數");
  const foreignSellOiLots = getCardValue(cards, "外資(賣)OP未平倉口數");
  const foreignBuyOiAmount = getCardValue(cards, "外資(買)OP未平倉金額");
  const foreignSellOiAmount = getCardValue(cards, "外資(賣)OP未平倉金額");
  const foreignCpRatio = getCardValue(cards, "外資買權/賣權比");
  const dealerCpRatio = getCardValue(cards, "自營買方買權/賣權比");
  const foreignScBcDelta = getCardValue(allCards, "外資(SC增幅-BC增幅)金額");
  const foreignScAmount = getCardValue(allCards, "外資SC金額");
  const foreignBcAmount = getCardValue(allCards, "外資BC金額");
  const foreignBcScRatio = getCardValue(allCards, "外資BC/SC增幅比例");
  const foreignBpAmount = getCardValue(allCards, "外資BP金額");
  const foreignSpAmount = getCardValue(allCards, "外資SP金額");
  const foreignBpLots = getCardValue(allCards, "外資BP口數");
  const foreignSpLots = getCardValue(allCards, "外資SP口數");
  const foreignSpBpDelta = getCardValue(allCards, "外資(SP增幅-BP增幅)金額");
  const foreignBpSpRatio = getCardValue(allCards, "外資BP/SP增幅比例");
  const dealerBcSettle = getCardValue(cards, "自營(BC)OP未平倉金額與結算比");
  const dealerBpSettle = getCardValue(cards, "自營(BP)OP未平倉金額與結算比");
  const dealerBuyOiAmount = getCardValue(cards, "自營(買)OP未平倉金額");
  const scPressureSnapshot = buildScPressureSnapshot(recentReports);
  const optionContourSnapshot = buildOptionContourSnapshot(recentReports);
  const dealerSellOiAmount = getCardValue(cards, "自營(賣)OP未平倉金額");
  const dealerScBcDelta = getCardValue(allCards, "自營(SC增幅-BC增幅)金額");
  const dealerBpSpRatio = getCardValue(allCards, "自營BP/SP增幅比例");
  const retailNet = getCardValue(cards, "散戶未平倉");
  const retailMicroNet = getCardValue(cards, "微台散戶未平倉");
  const retailMicroRatio = getCardValue(cards, "微台散戶多空比");
  const retailLongRank = getCardValue(cards, "散戶多方位階(45日)");
  const retailShortRank = getCardValue(cards, "散戶空方位階(45日)");
  const retailLongShareRank = getCardValue(cards, "散戶多單持倉占比位階(45日)");
  const retailShortShareRank = getCardValue(cards, "散戶空單持倉占比位階(45日)");
  const retailNetRank = getCardValue(cards, "散戶淨多空位階(45日)");
  const microRatioRank = getCardValue(cards, "微台多空比位階(45日)");
  const prevRetailNet = getCardValue(prevCards, "散戶未平倉");
  const prevRetailMicroNet = getCardValue(prevCards, "微台散戶未平倉");
  const prevForeignFut = getCardValue(prevCards, "外資(大小台)期貨未平倉");
  const prevForeignBpLots = getCardValue(prevAllCards, "外資BP口數");
  const prevForeignSpLots = getCardValue(prevAllCards, "外資SP口數");
  const isSettlementResetDay = bcSettle === 0;
  const largeBcPosition =
    (bcSettle !== null && bcSettle >= 1_000_000) ||
    (foreignBcAmount !== null && foreignBcAmount >= 1_000_000);
  const dealerHot =
    (dealerBcSettle !== null && dealerBcSettle >= 1_000_000) ||
    (dealerCpRatio !== null && dealerCpRatio >= 8);
  const futuresHedgeExtreme =
    foreignFutVsSettle !== null && Math.abs(foreignFutVsSettle) >= 20_000;
  const retailLongParticipation =
    (retailNet !== null && retailNet > 0) ||
    (retailMicroNet !== null && retailMicroNet > 0) ||
    (retailMicroRatio !== null && retailMicroRatio >= 15) ||
    (retailLongRank !== null && retailLongRank >= 80) ||
    (microRatioRank !== null && microRatioRank >= 80);
  const retailCrowdedLong =
    (retailLongShareRank !== null && retailLongShareRank >= 80) ||
    (retailLongShareRank === null && retailLongRank !== null && retailLongRank >= 80);
  const retailCrowdedShort =
    (retailShortShareRank !== null && retailShortShareRank >= 80) ||
    (retailShortShareRank === null && retailShortRank !== null && retailShortRank >= 80);
  const retailSkepticalShort =
    retailShortShareRank !== null &&
    retailShortShareRank >= 70 &&
    (retailLongShareRank === null || retailLongShareRank < 80);
  const retailFomoLong =
    retailLongShareRank !== null &&
    retailLongShareRank >= 80 &&
    !retailSkepticalShort;
  // A positive retail net alone is not FOMO when the position mix is still short-heavy.
  const retailChasingLong = retailLongParticipation && !retailSkepticalShort;
  const retailLeverageCrowded = retailCrowdedLong && retailCrowdedShort;
  const optionOverheatSignal = largeBcPosition && dealerHot;
  const putDefenseSignal =
    (bpSettle !== null && bpSettle > 0) ||
    (foreignSellOiAmount !== null && foreignSellOiAmount > foreignBuyOiAmount);
  const foreignBpLotDelta =
    foreignBpLots !== null && prevForeignBpLots !== null ? foreignBpLots - prevForeignBpLots : null;
  const foreignSpLotDelta =
    foreignSpLots !== null && prevForeignSpLots !== null ? foreignSpLots - prevForeignSpLots : null;
  // SP is a down-day flow signal: both PUT sides add, but new SP lots exceed new BP lots.
  const foreignSpSignal =
    indexChange !== null &&
    indexChange < 0 &&
    foreignBpLotDelta !== null &&
    foreignSpLotDelta !== null &&
    foreignBpLotDelta > 0 &&
    foreignSpLotDelta > foreignBpLotDelta;
  const dealerShortOverheat =
    (dealerSellOiAmount !== null && dealerSellOiAmount < 0) ||
    (dealerBpSettle !== null && dealerBpSettle > 500000) ||
    (dealerBpSpRatio !== null && dealerBpSpRatio < 1);
  const retailDelta =
    retailNet !== null && prevRetailNet !== null ? retailNet - prevRetailNet : null;
  const retailMicroDelta =
    retailMicroNet !== null && prevRetailMicroNet !== null ? retailMicroNet - prevRetailMicroNet : null;
  const futuresCovering =
    prevForeignFut !== null && foreignFut !== null ? foreignFut - prevForeignFut : foreignFutDelta;
  const foreignCallPressure =
    foreignScAmount !== null && foreignBcAmount !== null ? foreignScAmount - foreignBcAmount : null;
  const foreignPutDefense =
    foreignBpAmount !== null && foreignSpAmount !== null ? foreignBpAmount - foreignSpAmount : null;
  // SC-BC is the CALL pressure change; the source's SP-BP field is the inverse of PUT defence.
  const foreignCallPressureDelta = foreignScBcDelta;
  const foreignPutDefenseDelta = foreignSpBpDelta !== null ? -foreignSpBpDelta : null;
  const sameDirectionFuturesSignal =
    indexChange !== null &&
    foreignFutDelta !== null &&
    ((indexChange > 0 && foreignFutDelta > 0) || (indexChange < 0 && foreignFutDelta < 0));
  const contrarianFuturesSignal =
    indexChange !== null &&
    foreignFutDelta !== null &&
    ((indexChange > 0 && foreignFutDelta < 0) || (indexChange < 0 && foreignFutDelta > 0));
  const priorReports = recentReports.slice(1, 5);
  const rallyReports = priorReports.filter((item) => {
    const change = getReportCardValue(item, "加權指數漲跌");
    return change !== null && change >= 500;
  });
  const priorBcAmounts = priorReports
    .map((item) => getReportCardValue(item, "外資BC金額", { detail: true }))
    .filter((value) => value !== null);
  const priorScAmounts = priorReports
    .map((item) => getReportCardValue(item, "外資SC金額", { detail: true }))
    .filter((value) => value !== null);
  const priorContrarianFuturesCount = recentReports.slice(0, 3).filter((item) => {
    const change = getReportCardValue(item, "加權指數漲跌");
    const delta = getReportCardValue(item, "外資期貨未平倉與前日增減");
    return change !== null && delta !== null && ((change > 0 && delta < 0) || (change < 0 && delta > 0));
  }).length;
  const recentBcPeak = priorBcAmounts.length > 0 ? Math.max(...priorBcAmounts) : null;
  const recentScPeak = priorScAmounts.length > 0 ? Math.max(...priorScAmounts) : null;
  const currentAndRecentReports = recentReports.slice(0, 5);
  const recentIndexLevels = currentAndRecentReports
    .map((item) => getReportCardValue(item, "加權指數"))
    .filter((value) => value !== null);
  const recentLow = recentIndexLevels.length > 0 ? Math.min(...recentIndexLevels) : null;
  const recentHigh = recentIndexLevels.length > 0 ? Math.max(...recentIndexLevels) : null;
  const recentIndexRange =
    recentLow !== null && recentHigh !== null ? recentHigh - recentLow : null;
  const recentAvgIndex = average(recentIndexLevels);
  const trendAboveMeanSignal =
    recentAvgIndex !== null && indexLevel !== null && indexLevel >= recentAvgIndex;
  const priorDownShockSignal =
    prevReport !== null &&
    getReportCardValue(prevReport, "加權指數漲跌") !== null &&
    getReportCardValue(prevReport, "加權指數漲跌") <= -1000;
  const bcStallScHoldSignal =
    foreignBcAmount !== null &&
    foreignScAmount !== null &&
    rallyReports.length >= 2 &&
    recentBcPeak !== null &&
    recentScPeak !== null &&
    foreignBcAmount <= recentBcPeak * 0.9 &&
    foreignScAmount >= recentScPeak * 0.8 &&
    foreignScAmount > foreignBcAmount;
  const boxDigestSignal =
    recentIndexRange !== null &&
    indexLevel !== null &&
    recentIndexRange / Math.max(indexLevel, 1) <= 0.055 &&
    rallyReports.length >= 1;
  const whipsawReclaimSignal =
    priorDownShockSignal &&
    indexChange !== null &&
    indexChange >= 800;
  const sentimentMismatchSignal =
    indexChange !== null &&
    foreignSpot !== null &&
    indexChange > 0 &&
    foreignSpot < 0;
  const optionCompressionSignal =
    foreignBuyOiAmount !== null &&
    foreignBuyOiAmount < 0 &&
    foreignBcAmount !== null &&
    foreignScAmount !== null &&
    foreignScAmount > foreignBcAmount;
  const continuationPrepSignal =
    (bcStallScHoldSignal || optionCompressionSignal || boxDigestSignal) &&
    trendAboveMeanSignal &&
    !retailChasingLong &&
    !putDefenseSignal;
  const consolidationRepairSignal =
    sentimentMismatchSignal &&
    indexChange !== null &&
    Math.abs(indexChange) <= 150 &&
    foreignFutDelta !== null &&
    foreignFutDelta > 0 &&
    foreignScBcDelta !== null &&
    foreignScBcDelta < 0 &&
    foreignBcScRatio !== null &&
    foreignBcScRatio > 1 &&
    !largeBcPosition;
  const panicWashoutSignal =
    retailDelta !== null && retailDelta < 0 && indexChange !== null && indexChange <= 0;
  const weakReboundOnly =
    panicWashoutSignal &&
    retailDelta !== null &&
    Math.abs(retailDelta) < 10000 &&
    !foreignSpSignal &&
    futuresCovering !== null &&
    futuresCovering > 0;
  const strongerBottomSignal =
    panicWashoutSignal &&
    foreignSpSignal &&
    futuresCovering !== null &&
    futuresCovering > 0;
  const consolidationBiasSignal =
    bcStallScHoldSignal || sameDirectionFuturesSignal;
  const lateStageConsolidationSignal =
    consolidationBiasSignal &&
    optionCompressionSignal &&
    !strongerBottomSignal;

  let score = 0;
  if (indexChange !== null) score += indexChange > 0 ? 1 : -1;
  if (foreignSpot !== null) score += foreignSpot > 0 ? 1 : -1;
  if (foreignFutDelta !== null) score += foreignFutDelta > 0 ? 1 : -1;
  if (foreignFutVsSettle !== null) score += foreignFutVsSettle > 0 ? 1 : -1;
  if (foreignCpRatio !== null) score += foreignCpRatio > 1 ? 1 : -1;
  if (dealerCpRatio !== null) score += dealerCpRatio > 1 ? 1 : -1;
  if (largeBcPosition) score += 1;
  if (panicWashoutSignal) score += 1;
  if (dealerShortOverheat) score += 1;
  if (foreignSpSignal) score += 1;
  if (continuationPrepSignal) score += 1;
  if (whipsawReclaimSignal) score += 1;

  const longSignal =
    largeBcPosition &&
    foreignScBcDelta !== null &&
    foreignScBcDelta <= -300000;
  const contrarianBullSignal =
    longSignal &&
    indexChange !== null &&
    indexChange < 0 &&
    foreignSpot !== null &&
    foreignSpot < 0;

  if (longSignal) score += 3;

  let tone = "neutral";
  let toneLabel = "中性";
  if (contrarianBullSignal) {
    tone = "risk";
    toneLabel = "積極偏多";
  } else if (longSignal || score >= 3) {
    tone = "bull";
    toneLabel = "偏多";
  } else if (score <= -3) {
    tone = "bear";
    toneLabel = "偏空";
  } else if (bcSettle !== null && bcSettle >= 1_000_000) {
    tone = "risk";
    toneLabel = "槓桿警示";
  }

  // A consolidation signal keeps a weak day from being labeled as a confirmed trend reversal.
  if (lateStageConsolidationSignal && tone === "bear") {
    toneLabel = "整理偏空";
  }

  let lensKey = "balanced";
  let lensLabel = "平衡確認型";
  if (contrarianBullSignal) {
    lensKey = "divergence";
    lensLabel = "背離布局型";
  } else if (strongerBottomSignal) {
    lensKey = "bottoming";
    lensLabel = "跌深低點型";
  } else if (panicWashoutSignal) {
    lensKey = "washout";
    lensLabel = "恐慌釋放型";
  } else if (consolidationRepairSignal) {
    lensKey = "repair";
    lensLabel = "修復觀察型";
  } else if (whipsawReclaimSignal) {
    lensKey = "repair";
    lensLabel = "修復觀察型";
  } else if (continuationPrepSignal) {
    lensKey = "accumulation";
    lensLabel = "整理吸納型";
  } else if (optionOverheatSignal && futuresHedgeExtreme) {
    lensKey = "overheat";
    lensLabel = "過熱降檔型";
  } else if (bcStallScHoldSignal || sameDirectionFuturesSignal) {
    lensKey = "accumulation";
    lensLabel = "整理吸納型";
  }

  const indexPhrase =
    indexChange === null
      ? "指數方向待補"
      : `指數${indexChange > 0 ? "收高" : "收低"}${getCardRender(cards, "加權指數漲跌")}`;
  const spotPhrase =
    foreignSpot === null
      ? "現貨籌碼待補"
      : `外資現貨${foreignSpot > 0 ? "回補" : "調節"}${getCardRender(cards, "外資現貨買賣超")}`;
  const futPhrase =
    foreignFut === null || foreignFutDelta === null
      ? "期貨留倉待補"
      : `大小台留倉來到 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，日變動 ${getCardRender(cards, "外資期貨未平倉與前日增減")}`;
  const optionPhrase =
    foreignCpRatio === null || dealerCpRatio === null
      ? "選擇權比值待補"
      : `外資淨買權/賣權比 ${getCardRender(cards, "外資買權/賣權比")}，自營買方比 ${getCardRender(cards, "自營買方買權/賣權比")}`;
  const leveragePhrase =
    foreignBcAmount === null
      ? "買權槓桿待補"
      : isSettlementResetDay
        ? `今日為結算日，BC 結算比歸零屬正常重置；改以外資 BC 原始金額 ${renderValue(foreignBcAmount, "#,##0")} 判斷槓桿部位。`
        : largeBcPosition
          ? `外資 BC 部位偏大；${bcSettle !== null ? `BC 結算比 ${getCardRender(cards, "外資(BC)OP未平倉金額與結算比")}，` : ""}BC 原始金額 ${renderValue(foreignBcAmount, "#,##0")} 顯示槓桿仍高。`
          : `外資 BC 原始金額 ${renderValue(foreignBcAmount, "#,##0")}，槓桿尚未失控。`;
  const expertLongPhrase = longSignal
    ? `外資 BC 原始金額 ${renderValue(foreignBcAmount, "#,##0")} 仍屬偏大的買權槓桿部位，同時 SC 金額縮到 ${renderValue(foreignScAmount, "#,##0")}，且 SC 相對 BC 的減碼差達 ${renderValue(foreignScBcDelta, "#,##0")}；這組合視為偏多做多訊號。`
    : "";
  const contrarianPhrase = contrarianBullSignal
    ? "當天指數收跌、外資現貨也同步賣超，但選擇權槓桿端反而維持大買權部位且 SC 顯著下降，屬於逆勢布局訊號，應提高對多方企圖的權重。"
    : "";
  const tapeView =
    indexLevel === null
      ? `${indexPhrase}，盤面主軸仍需搭配現貨與衍生性商品確認。`
      : panicWashoutSignal
        ? `${indexPhrase}，指數收在 ${renderValue(indexLevel, "#,##0.00")}；若急跌後散戶多單反而下降，通常代表市場恐慌正在釋放，這種結構更接近短線相對低點的形成，而不是單純跌勢延伸。${pcr !== null ? `PCR 目前為 ${getCardRender(cards, "PCR與結算比")}。` : ""}`
      : indexChange !== null && foreignSpot !== null && indexChange > 0 && foreignSpot > 0
        ? `${indexPhrase}，指數收在 ${renderValue(indexLevel, "#,##0.00")}；現貨與價格同向偏強，代表盤面不只是被權值硬拉，資金面也有跟進。${pcr !== null ? `PCR 來到 ${getCardRender(cards, "PCR與結算比")}，市場情緒仍偏樂觀。` : ""}`
        : indexChange !== null && foreignSpot !== null && indexChange < 0 && foreignSpot < 0
          ? `${indexPhrase}，指數收在 ${renderValue(indexLevel, "#,##0.00")}；現貨與價格同步走弱，盤面表象偏空，但是否轉成趨勢性回落，仍要看期貨與選擇權有沒有出現一致的防禦配置。${pcr !== null ? `PCR 為 ${getCardRender(cards, "PCR與結算比")}，可作為情緒強弱的輔助對照。` : ""}`
          : `${indexPhrase}，指數收在 ${renderValue(indexLevel, "#,##0.00")}；價格與現貨流向出現背離，代表日內方向不宜只看收盤漲跌，仍需把衍生性商品部位一起放進來讀。${pcr !== null ? `PCR 目前為 ${getCardRender(cards, "PCR與結算比")}。` : ""}`;
  const futuresView =
    foreignFut === null || foreignFutDelta === null || foreignFutVsSettle === null
      ? `${futPhrase}。`
      : sameDirectionFuturesSignal
        ? `期貨端目前 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，與前日相比 ${getCardRender(cards, "外資期貨未平倉與前日增減")}；若這個增減方向與指數漲跌同步，依最新納入的研究框架，較應優先解讀為整理格局延續，而不是單靠收盤方向就判斷趨勢重新發動。`
        : contrarianFuturesSignal || priorContrarianFuturesCount >= 2
          ? `期貨端目前 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，與前日相比 ${getCardRender(cards, "外資期貨未平倉與前日增減")}；若外資期貨在下跌時逆勢增加，且這種逆勢補倉能連續延伸數日，通常代表整理段的短線低點正在靠近，後續再搭配外資 SP 訊號會更有參考價值。`
      : strongerBottomSignal
        ? `期貨端目前 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，與前日相比出現 ${getCardRender(cards, "外資期貨未平倉與前日增減")} 的逆勢回補；若搭配散戶多單下降與外資 SP 訊號同步出現，較接近跌深後的籌碼回穩，而不是單純空單洗價。`
        : weakReboundOnly
          ? `期貨端雖有 ${getCardRender(cards, "外資期貨未平倉與前日增減")} 的逆勢回補，但時間仍偏短，且與結算比仍在 ${getCardRender(cards, "外資期貨未平倉與結算比")}；這種結構較像先反彈、後整理，而不是直接 V 轉翻多。`
      : futuresHedgeExtreme
        ? `期貨端目前來到 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，日變動 ${getCardRender(cards, "外資期貨未平倉與前日增減")}、與結算比 ${getCardRender(cards, "外資期貨未平倉與結算比")}；這已屬明顯偏極端區，較像外資在強勢波段中用期貨做動態避險，後續觀察重點不是空單多寡本身，而是拉回時這些空單會不會開始回補。`
        : foreignFutDelta > 0
          ? `期貨端留倉為 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，較前日增加 ${getCardRender(cards, "外資期貨未平倉與前日增減")}；空單續增雖會壓抑情緒，但若選擇權端沒有同步轉空，仍應優先解讀為避險增量。`
          : `期貨端留倉為 ${getCardRender(cards, "外資(大小台)期貨未平倉")}，日變動 ${getCardRender(cards, "外資期貨未平倉與前日增減")}；若空單不再擴大甚至開始收斂，代表外資對下檔防禦的需求沒有再升級。`;
  const optionsView = bcStallScHoldSignal
    ? `結算後的外資選擇權結構，較接近「BC 沒有跟著強漲有效擴張、SC 卻仍維持高水位」的壓縮型態。這種組合不宜直接解讀為全面翻空，反而更像多頭中的高檔整理或中期整理：上檔空間未必結束，但新一輪推升的速度通常會先放慢。`
    : largeBcPosition
    ? `外資選擇權核心仍在買權槓桿。${isSettlementResetDay ? `結算日使 BC 結算比歸零，但 BC 原始金額仍有 ${renderValue(foreignBcAmount, "#,##0")}，代表部位只是重置、不是退場。` : `BC 結算比 ${getCardRender(cards, "外資(BC)OP未平倉金額與結算比")}，原始 BC 金額 ${renderValue(foreignBcAmount, "#,##0")}；搭配買方比 ${getCardRender(cards, "外資買方買權/賣權比")} 與淨買權/賣權比 ${getCardRender(cards, "外資買權/賣權比")}，外資仍把槓桿押在上檔。`} ${foreignScBcDelta !== null && foreignScBcDelta < 0 ? `SC 減碼差 ${renderValue(foreignScBcDelta, "#,##0")} 顯示賣方買權同步縮手。` : ""} ${foreignBcScRatio !== null ? `BC/SC 增幅比例 ${renderValue(foreignBcScRatio, "0.00%")} 可視為買權主導度的延伸指標。` : ""}`
    : foreignSpSignal
      ? `外資 PUT 端在下跌日出現 SP 承接：BP 新增 ${formatSignedNumber(foreignBpLotDelta)} 口、SP 新增 ${formatSignedNumber(foreignSpLotDelta)} 口，且 SP 增量較大。這代表保護性部位開始轉為承接；若再與散戶多單下降、外資期貨逆勢回補同步，才提高相對低點權重。`
    : putDefenseSignal
      ? `外資買權槓桿沒有再明顯升溫，反而要留意賣權端的防禦配置。BP/SP 金額與增幅顯示保護性部位仍在，較像上方空間保留、下方風險同時控管的結構。`
      : `外資選擇權沒有單邊失衡，買方比 ${getCardRender(cards, "外資買方買權/賣權比")}、淨買權/賣權比 ${getCardRender(cards, "外資買權/賣權比")}，目前偏向保留彈性，而不是直接押單邊行情。`;
  const historyContextView = whipsawReclaimSignal
    ? `以急跌回箱框架來看，這種「前一日急跌、隔日長紅回收」更像跌破後的急洗與回箱，而不是光靠一根大漲就能確認新主升。重點要看的是後面幾天能否站回恐慌日上緣，並讓外資期貨空單停止持續擴張；若只修復價格、不修復期權結構，通常仍屬震盪盤中的反抽。`
    : consolidationRepairSignal
      ? `以整理期框架來看，今天更像箱體內的修復段，而不是趨勢重新發動。盤面重點不在指數僅小幅收紅，而在外資 SC 水位明顯下滑、BC/SC 結構同步改善，代表上方壓力已有鬆動；但現貨賣超與期貨偏空底色仍在，因此現階段較適合定義成「整理中的正向修復」，而非突破確認。`
    : lateStageConsolidationSignal
      ? `以最新納入的整理研究框架來看，這一型更接近「SC 單獨過熱後的中期整理中後段」，而不是單純偏空。也就是說，當 BC 不再擴張、買方選擇權淨額轉弱、期貨增減又與指數同向時，籌碼表面雖然變差，但更合理的解讀是整理已走到壓縮區，市場仍在等最後一次更乾淨的低點確認。`
    : continuationPrepSignal
      ? `以高檔整理消化框架來看，現在更接近趨勢多頭裡的橫盤消化，而不是結構性翻空。歷史上類似 2020 下半年到 2021 初、以及 2021 上半年區間整理的案例，常見特徵都是價格先走時間整理，外資買權不再追價擴張、SC 留在高檔控節奏，等乖離消化後才再找下一段續攻。`
      : boxDigestSignal
        ? `以高檔箱體消化的視角來看，整理不能只看指數漲跌，而要看它是在趨勢上方做時間換空間，還是在跌勢裡被動反彈。若價格仍維持在近期均值之上、外資選擇權沒有全面轉成防禦部位，這種箱體更應先視為多頭中的節奏調整。`
      : `以等待式布局框架來看，重點不是立刻猜方向，而是先把回測幅度、資金配置與加碼條件寫在前面，再觀察盤勢是否照劇本推進。所以 Desk View 不能只用單日強弱判斷方向，而要先把盤勢放進「主升段後整理、急跌後回箱、或高檔過熱延伸」這幾種結構，再看價格與籌碼有沒有同步驗證。`;
  const optionContourView =
    foreignCallPressure === null || foreignPutDefense === null
      ? "CALL / PUT 輪廓資料待補。"
      : `外資選擇權輪廓：CALL 端淨 SC 壓力 ${renderValue(foreignCallPressure, "#,##0")}，${foreignCallPressureDelta === null ? "日增減待補" : `較前日${foreignCallPressureDelta >= 0 ? "增加" : "收斂"} ${renderValue(Math.abs(foreignCallPressureDelta), "#,##0")}`}；PUT 淨防禦金額 ${renderValue(foreignPutDefense, "#,##0")}，${foreignPutDefenseDelta === null ? "日增減待補" : `較前日${foreignPutDefenseDelta >= 0 ? "增加" : "減少"} ${renderValue(Math.abs(foreignPutDefenseDelta), "#,##0")}`}。${optionContourSnapshot?.putInterpretation.reason ?? "PUT 淨額增減不可直接替代口數訊號。"}${indexChange !== null && foreignCallPressureDelta !== null && indexChange > 0 && foreignCallPressureDelta > 0 ? "CALL 壓力與上漲同步擴張，先視為上檔對手盤與整理監測；若後續指數鈍化卻仍續增，才是需要降級的壓力。" : foreignCallPressureDelta !== null && foreignCallPressureDelta < 0 ? "CALL 壓力收斂，有利於降低上檔壓力，但仍需確認不是單日回補。" : "存量與加減碼需同步追蹤，不能只用一側部位直接定義趨勢。"}`;
  const scQualityView =
    !scPressureSnapshot
      ? "SC 壓力品質的歷史比較樣本不足，暫不以速度判斷。"
      : !scPressureSnapshot.isUpDay
        ? `今日為下跌日，依研究規則不將 SC 速度或嚴格 SC 壓力硬套進上漲日百分位；SC 金額 ${formatSignedPercent(scPressureSnapshot.scAmountRate)}、BC 金額 ${formatSignedPercent(scPressureSnapshot.bcAmountRate)}，應改以 CALL 壓力與 BP／SP 口數條件交叉判讀。`
        : `今日為上漲日，SC 口數日增 ${formatSignedPercent(scPressureSnapshot.scQtyRate)}，速度位階 ${scPressureSnapshot.speedRank === null ? "樣本不足" : `${renderValue(scPressureSnapshot.speedRank, "0.0")}%`}；嚴格 SC 壓力位階 ${scPressureSnapshot.strictRank === null ? "樣本不足" : `${renderValue(scPressureSnapshot.strictRank, "0.0")}%`}。${optionContourSnapshot?.callRank !== null && optionContourSnapshot?.callRank !== undefined ? `CALL 壓力存量位階 ${renderValue(optionContourSnapshot.callRank, "0.0")}%` : "CALL 壓力存量位階樣本不足"}；只有速度與壓力同時逼近極端、且 BC 由低檔加速時，才提高過熱降檔權重。`;
  const dealerRetailView = dealerShortOverheat
    ? `自營端賣方部位偏熱，自營(賣)OP 未平倉金額 ${renderValue(dealerSellOiAmount, "#,##0")}、BP/SP 增幅比例 ${dealerBpSpRatio !== null ? renderValue(dealerBpSpRatio, "0.00%") : "待補"}；若同時散戶多單下降，這通常支持先有反彈，但若外資 SP 與期貨回補延續不足，仍要把後續整理視為主情境。`
    : dealerHot
      ? `自營端買方比 ${getCardRender(cards, "自營買方買權/賣權比")}，BC 結算比 ${getCardRender(cards, "自營(BC)OP未平倉金額與結算比")}；券商端也把買權槓桿推高，若再搭配自營 SC/BC 減碼差 ${dealerScBcDelta !== null ? renderValue(dealerScBcDelta, "#,##0") : "待補"}，就容易走成短線過熱。`
    : dealerBuyOiAmount !== null && dealerSellOiAmount !== null
      ? `自營端買方金額 ${renderValue(dealerBuyOiAmount, "#,##0")}、賣方金額 ${renderValue(dealerSellOiAmount, "#,##0")}，買方比 ${getCardRender(cards, "自營買方買權/賣權比")}；目前更像中性偏多的配平，而非過度擴張槓桿。`
      : `自營端買權熱度目前尚未全面失控，可視為次要確認訊號；若後續與外資買權槓桿共振，才需要把短線過熱權重進一步拉高。`;
  const retailAssessment = assessRetailPosition({ longRank: retailLongRank, shortRank: retailShortRank, longShareRank: retailLongShareRank, shortShareRank: retailShortShareRank });
  const retailPositionView = `散戶結構：${retailAssessment.label}。多單口數位階 ${renderValue(retailLongRank, "0.0")}%、多單占比位階 ${renderValue(retailLongShareRank, "0.0")}%；兩者都是近 45 日相對排名，不是實際持倉占比，也不單獨構成方向結論。`;
  const retailView = panicWashoutSignal
    ? `散戶未平倉 ${retailNet !== null ? renderValue(retailNet, "#,##0") : "待補"}，較前日 ${retailDelta !== null ? renderValue(retailDelta, "#,##0") : "待補"}；在大跌背景下反而減少多單，代表恐慌型部位開始鬆動，較容易形成短線相對低點。若這類盤屬於波動更大、時間更長的整理段，研究上更重視「抄底後願意先縮手」這個訊號，而不是只看散戶多單是否衝到歷史高峰。${retailMicroDelta !== null ? `微台未平倉變動 ${renderValue(retailMicroDelta, "#,##0")} 也可同步觀察情緒是否退潮。` : ""} ${retailPositionView}`
    : retailChasingLong
      ? `散戶未平倉 ${retailNet !== null ? renderValue(retailNet, "#,##0") : "待補"}、微台未平倉 ${retailMicroNet !== null ? renderValue(retailMicroNet, "#,##0") : "待補"}，微台多空比 ${retailMicroRatio !== null ? `${renderValue(Number(retailMicroRatio.toFixed(2)))}%` : "待補"}；情緒面已有追多痕跡，依歷史經驗較常出現在行情末段或回測前夕。${retailPositionView}`
      : `散戶未平倉 ${retailNet !== null ? renderValue(retailNet, "#,##0") : "待補"}、微台未平倉 ${retailMicroNet !== null ? renderValue(retailMicroNet, "#,##0") : "待補"}；目前還沒看到全面追價失控，這讓行情若要延續，結構上仍比較健康。${retailPositionView}`;
  const overheatView = optionOverheatSignal
    ? `若再把外資與自營買權槓桿一起看，現在已接近文章所說的「雙紫爆」輪廓；這通常不是單純看多確認，而是提醒短線漲勢可能已進入驚驚漲末段，後續較容易轉為 5% 上下甚至更大的回測整理。`
    : futuresHedgeExtreme
      ? `目前外資期貨與結算比已來到相對極端區，雖然還不能直接視為反轉，但代表風險管理權重應提高，後續要盯的是拉回時外資期貨是否由空翻多。`
      : "";
  const validationView = whipsawReclaimSignal
    ? `接下來的驗證重點不是今天這根長紅本身，而是三件事：第一，外資期貨與前日增減是否不再續空；第二，外資 BC/SC 增幅比例能否持續改善，而不是只剩價格修復；第三，散戶與微台是否重新快速追價。若三者沒有同步轉熱，較適合把它解讀為跌深回箱後的震盪修復。`
    : consolidationRepairSignal
      ? `後續 1-3 天的驗證焦點，不是指數還能再彈多少，而是籌碼修復能否延續。第一，看外資 SC 是否續降而非快速回補；第二，看外資期貨未平倉與前日增減能否持續改善，確認避險需求沒有再升級；第三，看現貨賣超是否同步收斂。若價格反彈而這三項沒有跟上，就仍應把本段視為整理箱中的修復，而不是新攻擊波。`
    : continuationPrepSignal
      ? `接下來要驗證的不是「會不會立刻噴出」，而是整理能否乾淨完成：外資 BC 不失速、自營空方熱度別再升高、散戶不要重新衝高追多。更實務地說，這裡應先把自己的回測容忍區間與分批條件設好，等待市場把價格與籌碼一起送進預期範圍，而不是在反彈日臨時改劇本去追價。若這幾項都維持克制，這種高檔盤整反而比較像為下一段趨勢做準備。`
    : lateStageConsolidationSignal
      ? `接下來的驗證重點要回到三件事：第一，外資 SP 訊號是否真正出現；第二，外資期貨是否在下跌或震盪時逆勢增加多單，且不是只出現一天；第三，散戶抄底部位是否開始降溫。若這三項沒有共振，就先把今天視為整理中後段的壓力測試，而不是低點確認。`
      : strongerBottomSignal
        ? `後續驗證點會放在外資期貨回補能否延續、外資 SP 訊號是否保留，以及散戶縮手是否不是只有一天。只有這三者同時延續，短線低點的可信度才會提高。`
        : `後續驗證點仍放在外資期貨日增減、BC/SC 與 BP/SP 增幅結構、以及散戶多單是否重新追價。也就是說，之後的 Desk View 會更像追蹤「結構有沒有升級」，而不是只重複形容單日漲跌；等待本身也會被寫成一種有條件的操作，而不是空泛觀望。`;
  const conclusionView = strongerBottomSignal
    ? `綜合來看，若跌幅已深、散戶多單明顯縮手、外資期貨開始回補且外資賣方訊號同步出現，較可把盤勢視為短線相對低點區，操作上可提高反彈延續的權重，但仍需用後續籌碼確認是否能從反彈升級為真正轉折。`
    : weakReboundOnly
      ? `綜合來看，這組籌碼較像先反彈、後整理：散戶恐慌有釋放，自營空單也提供短線支撐，但外資 SP 訊號與期貨逆增的延續仍不足，因此不宜太快把反彈直接上綱成 V 轉。`
    : consolidationRepairSignal
      ? `綜合判讀，今天屬於整理盤中的偏多修復，但等級仍停留在「修復確認」，還不是「趨勢確認」。SC 下滑與 BC/SC 改善，說明壓力端已有退讓；然而外資現貨尚未回補、期貨主部位仍偏空、買權淨額也未轉成積極攻擊，因此 Desk View 維持「中性偏多、先回箱再觀察」。實務上可把它視為整理盤裡較有利的喘息區，而非適合直接追價的突破點。`
    : whipsawReclaimSignal && sentimentMismatchSignal
      ? `綜合來看，像 6/30 這種大漲並不屬於最乾淨的多頭再加速，因為現貨沒有同步大幅回補、外資期貨空單也仍在增加。更合理的解讀是急跌後的價格修復已出現，但籌碼端還在重整，所以 Desk View 會把它放在「中性偏多、先回箱再觀察能否續攻」的位置，而不是直接視為新主升確立。`
    : consolidationBiasSignal && !longSignal
      ? `綜合來看，目前更像整理吸納型下的中期整理延續，而不是結構性轉空。尤其當 BC 沒有再擴張、SC 維持高水位、買方選擇權淨額轉弱，且外資期貨增減又與指數同步時，較應把它視為整理中後段的壓力測試。這種盤的重點不是急著猜最低點，而是接受籌碼會先變難看，並等待 SP 與外資期貨逆勢回補是否補上；在那之前，低接可分批，急彈不追價。`
    : contrarianBullSignal
    ? `綜合來看，這不是單純因指數走弱就要看空的盤，而是表面偏弱、內部槓桿卻逆勢偏多的結構，較接近逆勢布局型態，因此 Desk View 會上修為積極偏多；操作上可偏向順多思考，但仍要提防高槓桿帶來的短線震盪。`
    : optionOverheatSignal && futuresHedgeExtreme
      ? `綜合來看，結構上多頭尚未被破壞，但期貨避險幅度、外資買權槓桿與自營熱度同時推到高檔，較像強趨勢末段的過熱延伸。Desk View 會保留多方主軸，但實務上更重視部位調整與風險回收，不建議把超漲段當成新的安全追價區。`
    : longSignal
      ? `綜合來看，外資在買權端仍保留明顯企圖，期貨空單較應解讀為避險節奏而非全面翻空，因此 Desk View 維持偏多；實務上較適合等拉回承接，而不是在情緒最熱時追價。`
      : tone === "bear"
        ? `綜合來看，當前籌碼尚未形成明顯逆勢多方共振，若現貨、期貨與選擇權同步轉弱，Desk View 會先以偏空或保守中性處理；操作上應優先看節奏與風險，而非單靠單一數值下注。`
        : `綜合來看，目前更像多空交錯、需要持續追蹤結算後籌碼延續性的階段，Desk View 先以 ${toneLabel} 定位；後續若外資 BC 槓桿、自營買權熱度與散戶追價同時升溫，則要同步評估超漲後的回測風險。`;

  const researchOverlay = buildResearchOverlay(researchFramework, {
    lensKey,
    optionOverheatSignal,
    contrarianBullSignal,
    strongerBottomSignal,
    panicWashoutSignal,
    isSettlementResetDay,
    bcStallScHoldSignal,
    whipsawReclaimSignal,
  });

  const thesisView =
    lensKey === "divergence"
      ? `今天的主命題不是順著表面強弱追價，而是辨認「表面偏弱、內部槓桿卻逆勢偏多」的背離布局。這種盤的核心不在當日紅黑 K，而在資金是否提前卡位未來修復。`
      : lensKey === "bottoming"
        ? `今天的主命題是檢查短線相對低點是否正在形成，而不是急著把所有反彈都升格成 V 轉。重點在跌幅、籌碼與情緒是否一起走到低點區。`
        : lensKey === "washout"
          ? `今天的主命題是恐慌是否正在被釋放。這類盤不能只看跌幅，而要看散戶是否縮手、外資是否不再擴大防禦，因為低點往往先出現在情緒退潮，而不是新聞轉好之後。`
          : lensKey === "repair"
            ? `今天的主命題是修復觀察。價格雖然快速回收，但現在更重要的是判斷它屬於跌深後回箱，還是真的足以開啟新一輪趨勢。`
            : lensKey === "accumulation"
              ? lateStageConsolidationSignal
                ? `今天的主命題是整理吸納，但位置更偏中期整理的中後段壓縮，不是直接預測今天就是最低點。真正要處理的是：籌碼雖然轉差，但這種轉差究竟是趨勢毀損，還是整理尾聲前的壓力測試。`
                : `今天的主命題是整理吸納，不是預測哪一天直接噴出。真正要處理的是，當中期架構仍偏多時，如何把等待寫成有條件的布局，而不是空泛觀望。`
              : lensKey === "overheat"
                ? `今天的主命題是過熱降檔。方向未必立刻翻空，但籌碼與情緒若都推到高檔，操作重點就會從追價切換成風險回收與節奏控管。`
                  : `今天的主命題是平衡確認。眼前不是沒有訊號，而是訊號尚未集中到足以讓你押單邊，因此更需要把焦點放在結構是否升級，而不是替單日漲跌找理由。`;

  const evidenceView = buildDeskViewBody(
    lensKey === "divergence"
      ? [tapeView, optionsView, optionContourView, futuresView, contrarianPhrase || expertLongPhrase]
      : lensKey === "bottoming"
        ? [retailView, futuresView, optionsView, optionContourView]
        : lensKey === "washout"
          ? [tapeView, retailView, dealerRetailView]
          : lensKey === "repair"
            ? [historyContextView, futuresView, optionsView, optionContourView]
            : lensKey === "accumulation"
              ? [historyContextView, optionsView, optionContourView, scQualityView, retailView]
              : lensKey === "overheat"
                ? [optionsView, optionContourView, overheatView, retailView, dealerRetailView]
                  : [tapeView, futuresView, dealerRetailView, optionsView, optionContourView]
  );

  const riskView =
    lensKey === "divergence"
      ? `這一型最怕的是背離只維持一天。若外資 SC 很快回升、BC 槓桿失速，且期貨空單繼續同步擴大、散戶又開始追價，原本的逆勢布局就會被降級成單日異常。`
      : lensKey === "bottoming"
        ? `這一型最怕把反彈誤認成轉折。若外資期貨回補沒有延續、外資 SP 訊號很快消失，或散戶縮手只出現一天，那就更像先彈再整理，而不是低點確立。`
        : lensKey === "washout"
          ? `這一型最怕情緒雖退、結構卻沒穩。若現貨持續流出、外資防禦部位再升級，而跌幅又還沒走到預估區間，單靠散戶縮手還不足以支撐真正的低點判讀。`
          : lensKey === "repair"
          ? `這一型最怕只有價格修復、沒有籌碼修復。若後續站不回恐慌日上緣，或 BC/SC 結構沒有改善，這根長紅就更可能只是震盪盤中的回抽。`
            : lensKey === "accumulation"
              ? lateStageConsolidationSignal
                ? `這一型最怕的是把短線跌深或反彈，過早當成低點確認。若後續仍看不到外資 SP 訊號、外資期貨也沒有逆勢增多並延續，且散戶抄底熱度不降，那就代表整理尚未完成，原本的吸納判讀也不能升級成跌深低點型。`
                : `這一型最怕整理拖太久後轉成分配。若 BC 續弱、SC 續強，自營與散戶又重新升高追價熱度，那原本的整理吸納就可能轉成高檔震盪甚至出貨。`
              : lensKey === "overheat"
                ? `這一型最怕還用趨勢思維放大槓桿。當外資買權、自營熱度與散戶追價都在高檔時，即便中期方向未壞，短線也很容易用回測把過熱清掉。`
                  : `這一型最怕過早選邊。只要現貨、期貨、選擇權其中兩項開始出現同向共振，原本的平衡格局就會快速失效，屆時判讀要立即切到更明確的主命題。`;

  const executionView =
    lensKey === "divergence"
      ? `部位節奏上，比較適合把等待變成試單與承接條件：可以接受小量順多，但不在情緒回暖的第一根長紅追價；真正加碼要等背離訊號延續，而不是只賭今天特殊。`
      : lensKey === "bottoming"
        ? `部位節奏上，這是可以考慮分批布局的區域，但前提是用確認換倉位，而不是一次押滿。若後續 1-3 天籌碼延續改善，再把反彈看成更高級別的轉折。`
        : lensKey === "washout"
          ? `部位節奏上，先等價格與籌碼一起走進預設劇本，不急著猜最低點。若跌幅、外資防禦收斂與散戶縮手同步到位，承接與加碼才有勝率優勢。`
          : lensKey === "repair"
          ? `部位節奏上，先把它當修復而不是新主升。可以把基本倉位慢慢拿回，但不把單日修復直接上綱成全面進攻；追價在這一型裡通常最吃虧。`
            : lensKey === "accumulation"
              ? lateStageConsolidationSignal
                ? `部位節奏上，這一型更適合保留可承受的核心倉與分批承接空間，而不是因為籌碼難看就全退，也不是看到單日強彈就回頭追價。等待在這裡不是空白，而是明確保留資金，等 SP 與外資期貨逆勢回補這種更高勝率的落底條件出現。`
                : `部位節奏上，重點是先把回測容忍區間與分批條件寫好，再等待市場把價格與籌碼一起送進來。也就是說，等待本身就是操作的一部分，而不是沒有觀點。`
              : lensKey === "overheat"
                ? `部位節奏上，這裡更偏向降槓桿、收回追價衝動、保留好部位等下一次拉回，而不是把高勝率的主升段思維硬套在過熱尾端。`
                  : `部位節奏上，先保留彈性比急著下注更重要。當前更適合把倉位建立在條件觸發後，而不是建立在直覺或單一數值上。`;

  const body = buildDeskViewBody([
    thesisView,
    researchOverlay?.frameworkView,
    historyContextView,
    researchOverlay?.noteView,
    evidenceView,
    researchOverlay?.evidenceAddon,
    riskView,
    researchOverlay?.riskAddon,
    executionView,
    conclusionView,
    validationView,
    researchOverlay?.validationAddon,
  ]);
  const blocks = [
    {
      label: "主命題",
      text: buildDeskViewBody([thesisView, researchOverlay?.frameworkView]),
    },
    {
      label: "歷史定位",
      text: buildDeskViewBody([historyContextView, researchOverlay?.noteView]),
    },
    {
      label: "支持證據",
      text: buildDeskViewBody([evidenceView, researchOverlay?.evidenceAddon]),
    },
    {
      label: "反證風險",
      text: buildDeskViewBody([riskView, researchOverlay?.riskAddon]),
    },
    {
      label: "部位節奏",
      text: buildDeskViewBody([executionView, conclusionView]),
    },
    {
      label: "驗證重點",
      text: buildDeskViewBody([validationView, researchOverlay?.validationAddon]),
    },
  ];
  return {
    tone,
    toneLabel,
    body,
    blocks,
    flag:
      lensKey === "divergence"
        ? "背離布局"
        : lensKey === "bottoming"
          ? "低點測試"
          : lensKey === "washout"
            ? "恐慌釋放"
            : lensKey === "repair"
              ? "修復觀察"
              : lensKey === "accumulation"
                ? "整理吸納"
                : lensKey === "overheat"
                  ? "過熱降檔"
                    : "",
  };
}

function renderStrategy(report, historyReports = []) {
  returnToDesk.hidden = true;
  returnToDesk.onclick = null;
  const calculatedStrategy = buildStrategyView(report, historyReports, state.researchFramework);
  const dateOverride = state.deskViewOverrides?.[report.date];
  // Keep the full calculated framework and replace only the verified date-specific blocks.
  const strategy = dateOverride
    ? {
        ...calculatedStrategy,
        ...dateOverride,
        blocks: mergeStrategyBlocks(calculatedStrategy.blocks, dateOverride.blocks),
      }
    : calculatedStrategy;
  if (reader.open) closeReader();
  document.querySelectorAll(".reader-launch").forEach(button => button.disabled = false);
  els.strategyPanel.hidden = false;
  els.strategyPanel.classList.remove("tone-bull", "tone-bear", "tone-risk", "tone-neutral");
  // Context stays neutral; direction and risk have their own explicitly labeled cards.
  els.strategyFlag.hidden = true;
  els.strategyTone.hidden = true;
  renderDeskContext(report, strategy, historyReports);
  renderPriorReview(report, historyReports);
  const blocks = strategy.blocks ?? [{ label: "Desk View", text: strategy.body }];
  const summary = buildDecisionSummary(strategy, report.date);
  const outlook = summary.outlook;
  const decisionItems = [
    {
      label: "綜合方向",
      value: outlook.assessed ? `${outlook.label}｜${outlook.qualifier}` : summary.conclusion,
      note: outlook.assessed ? `${outlook.reason}${outlook.bias === "neutral" ? " 中性代表證據未選邊，不預測低波動。" : ""}` : "方向未評估；結構定位不等於多空方向。",
      tone: outlook.tone,
      outlook,
      relationGroups: ["market-price", "foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short"],
    },
    {
      label: "最強支持",
      value: summary.support,
      note: outlook.assessed ? "支持綜合方向的主要依據，不是以訊號數量投票。" : "目前支持主命題的主要證據，不等於趨勢保證。",
      tone: "neutral",
      relationGroups: ["foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short"],
    },
    {
      label: "主要風險",
      value: summary.conflict,
      note: "可能使綜合方向失準的反向證據與可比性限制；不是另一個多空方向，也不是部位指令。",
      tone: "risk",
      relationGroups: ["market-price", "foreign-flow", "foreign-call", "foreign-put", "retail-net"],
    },
    {
      label: "失效條件",
      value: summary.invalidation,
      note: summary.hasInvalidation ? "條件發生時撤回或降級原判斷。" : "未提供時明確留白，不從風險段落猜測。",
      tone: summary.hasInvalidation ? "risk" : "neutral",
      relationGroups: ["foreign-flow", "foreign-call", "foreign-put", "retail-long", "retail-short", "retail-net"],
    },
  ];
  els.strategyDecision.replaceChildren();
  for (const item of decisionItems) {
    const node = document.createElement("article");
    node.className = `strategy-decision-item tone-${item.tone}`;
    if (item.outlook) {
      node.classList.add("is-direction-summary");
      node.dataset.direction = item.outlook.bias;
    }
    const label = document.createElement("span");
    label.textContent = item.label;
    const value = document.createElement("strong");
    value.textContent = item.value;
    const note = document.createElement("p");
    note.textContent = item.note;
    const anchor = document.createElement("button");
    anchor.type = "button";
    anchor.className = "strategy-decision-anchor";
    anchor.textContent = "查核資料";
    anchor.setAttribute("aria-label", `${item.label}：查看對應資料`);
    anchor.dataset.relationGroups = item.relationGroups.join(" ");
    anchor.addEventListener("click", () => jumpToResearchEvidence(item.relationGroups, anchor));
    bindResearchRelationInteraction(anchor);
    node.append(label);
    if (item.outlook?.assessed) {
      const horizon = document.createElement("small");
      horizon.className = "decision-direction-horizon";
      horizon.textContent = item.outlook.horizon;
      node.appendChild(horizon);
    }
    node.append(value, note, anchor);
    els.strategyDecision.appendChild(node);
  }
  els.strategyDetails.open = false;
  els.strategyDetails.dataset.relationGroups = Object.values(strategyBlockRelations).flat().filter((group, index, groups) => groups.indexOf(group) === index).join(" ");
  bindResearchRelationInteraction(els.strategyDetails);
  const reviewNotice = outlook.reviewType === "retrospective"
    ? `<p class="strategy-review-notice" role="note">歷史重評${outlook.reviewedAt ? `｜${escapeHtml(outlook.reviewedAt)}` : ""}：以現行框架重讀截至 ${escapeHtml(report.date)} 的資料，非當時已發布的即時預測。上方摘要對應綜合方向，下方保留既有情境研究內文。</p>`
    : "";
  const readable = blocks.filter(block => block?.text);
  const nav = document.querySelector("#deskSections");
  nav.replaceChildren();
  readable.forEach((block, i) => {
    const link = document.createElement("button");
    link.type = "button";
    link.textContent = deskKey(block.label);
    link.onclick = () => {
      const section = document.getElementById("desk-section-" + i);
      section.focus({preventScroll:true});
      section.scrollIntoView({behavior:scrollBehavior(), block:"start"});
    };
    nav.appendChild(link);
  });
  els.strategyBody.innerHTML = reviewNotice + renderStrategyBlocks(readable, strategy.tone);
  bindDeskEvidenceLinks();
  return strategy;
}

function isDirectionalCard(label) {
  return /漲跌|買賣超|增減|變化量|留倉差/.test(label ?? "");
}

function cardSignalLabel(label, value) {
  if (value === null || value === 0) return "持平";
  const positive = value > 0;
  if (/買賣超/.test(label ?? "")) return positive ? "買超" : "賣超";
  if (/漲跌/.test(label ?? "")) return positive ? "上漲" : "下跌";
  return positive ? "增加" : "減少";
}

function isPrimaryDashboardCard(sectionTitle, label) {
  const primaryLabels = {
    "大盤資訊": ["加權指數", "加權指數漲跌"],
    "外資布局": ["外資現貨買賣超", "外資(大小台)期貨未平倉"],
    "自營布局": ["自營(自行)現貨買賣超", "自營(大小台)期貨未平倉"],
  };
  return primaryLabels[sectionTitle]?.includes(label) ?? false;
}

const relationDescriptions = {
  "market-price": "市場基準：以指數、成交與波動資料確認當日價格結構。",
  "market-credit": "信用結構：融資與融券用於觀察槓桿是否擴張或收斂。",
  "position-rollover": "轉倉結構：結算日前後的留倉跳動需先排除換月影響。",
  "foreign-flow": "外資期貨／現貨：需交叉比對部位方向與前日變化，不以單一數字定多空。",
  "foreign-call": "外資 CALL 端：比較 BC、SC 存量與增減，確認上檔壓力是否被消化。",
  "foreign-put": "外資 PUT 端：比較 BP、SP 日增量；SP 訊號以口數增量為主條件。",
  "dealer-flow": "自營期貨／現貨：多為次級確認，宜與外資主導結構一起判讀。",
  "dealer-call": "自營 CALL 端：觀察券商買權槓桿與賣方壓力是否同步放大。",
  "dealer-put": "自營 PUT 端：觀察防守與承接是否改變，不能直接視為方向結論。",
  "retail-long": "散戶多方：多單增加速度與持倉位階需同時看，避免只解讀單一高低點。",
  "retail-short": "散戶空方：空單口數與持倉占比要一起判讀，才可評估軋空燃料。",
  "retail-net": "散戶淨部位：用於觀察散戶是否縮手、追價或轉為擁擠。",
  "retail-micro": "微台結構：以五口微台換算一口小台後，再與小台合併比較。",
};

function cardRelationGroups(label, sectionTitle = "") {
  const text = `${sectionTitle} ${label ?? ""}`;
  const groups = [];
  const add = (group) => {
    if (!groups.includes(group)) groups.push(group);
  };

  if (/加權|PCR/.test(text)) add("market-price");
  if (/融資|融券/.test(text)) add("market-credit");
  if (/結算日|當次月.*留倉|ROLLOVER/.test(text)) add("position-rollover");

  if (/外資/.test(text)) {
    if (/期貨|現貨|買賣超/.test(text)) add("foreign-flow");
    if (/BC|SC|\(買\)OP|買方買權|買權\/賣權比/.test(text)) add("foreign-call");
    if (/BP|SP|\(賣\)OP/.test(text)) add("foreign-put");
  }

  if (/自營/.test(text)) {
    if (/期貨|現貨|買賣超/.test(text)) add("dealer-flow");
    if (/BC|SC|\(買\)OP|買方買權/.test(text)) add("dealer-call");
    if (/BP|SP|\(賣\)OP/.test(text)) add("dealer-put");
  }

  if (/散戶|小台|微台/.test(text)) {
    if (/多單|看多|多方/.test(text)) add("retail-long");
    if (/空單|看空|空方/.test(text)) add("retail-short");
    if (/淨多空|散戶未平倉|留倉差/.test(text)) add("retail-net");
    if (/微台/.test(text)) add("retail-micro");
  }

  return groups;
}

function nodeRelationGroups(node) {
  return (node.dataset.relationGroups ?? "").split(" ").filter(Boolean);
}

const researchRelationPaths = {
  "foreign-flow": ["foreign-flow", "foreign-call", "foreign-put"],
  "foreign-call": ["foreign-call", "foreign-put", "foreign-flow"],
  "foreign-put": ["foreign-put", "foreign-call", "foreign-flow"],
  "retail-long": ["retail-long", "retail-short", "retail-net", "retail-micro"],
  "retail-short": ["retail-short", "retail-long", "retail-net", "retail-micro"],
  "retail-net": ["retail-net", "retail-long", "retail-short", "retail-micro"],
  "retail-micro": ["retail-micro", "retail-long", "retail-short", "retail-net"],
};

function expandedResearchGroups(groups) {
  return [...new Set(groups.flatMap((group) => researchRelationPaths[group] ?? [group]))];
}

function setRelationActivity(groups) {
  const active = new Set(expandedResearchGroups(groups));
  document.querySelectorAll("[data-relation-groups]").forEach((node) => {
    const isRelated = nodeRelationGroups(node).some((group) => active.has(group));
    node.classList.toggle("relation-active", isRelated);
  });
}

function clearRelationActivity() {
  document.querySelectorAll(".relation-active").forEach((node) => node.classList.remove("relation-active"));
}

function bindResearchRelationInteraction(node) {
  const groups = nodeRelationGroups(node);
  if (!groups.length || node.dataset.relationBound === "true") return;
  node.dataset.relationBound = "true";
  node.tabIndex = node.tabIndex >= 0 ? node.tabIndex : 0;
  node.addEventListener("pointerenter", () => setRelationActivity(groups));
  node.addEventListener("pointerleave", clearRelationActivity);
  node.addEventListener("focusin", () => setRelationActivity(groups));
  node.addEventListener("focusout", (event) => {
    if (!node.contains(event.relatedTarget)) clearRelationActivity();
  });
}

function quickRead(card, groups, numeric) {
  if (card.explanation) return card.explanation;
  const summary = relationDescriptions[groups[0]] ?? "欄位之間的關聯以同色群組微亮提示。";
  if (!isDirectionalCard(card.label) || numeric === null) return summary;
  return `當日數值${cardSignalLabel(card.label, numeric)}。${summary}`;
}

function positionCardTooltip(anchor) {
  const tooltip = els.cardTooltip;
  const margin = 14;
  const offset = 14;
  const rect = anchor instanceof Element
    ? anchor.getBoundingClientRect()
    : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const box = tooltip.getBoundingClientRect();
  const preferRight = rect.right + offset + box.width <= window.innerWidth - margin;
  const left = preferRight ? rect.right + offset : rect.left - box.width - offset;
  const top = Math.min(Math.max(margin, rect.top), window.innerHeight - box.height - margin);
  tooltip.style.left = `${Math.max(margin, left)}px`;
  tooltip.style.top = `${top}px`;
}

function showCardTooltip(node, card, groups, anchor = node) {
  const tooltip = els.cardTooltip;
  tooltip.querySelector(".card-tooltip-title").textContent = card.label ?? "欄位說明";
  tooltip.querySelector(".card-tooltip-value").textContent = renderValue(card.value, card.numFmt ?? "");
  tooltip.querySelector(".card-tooltip-note").textContent = card.note ?? "此欄位暫無補充口徑。";
  tooltip.querySelector(".card-tooltip-insight").textContent = quickRead(card, groups, numericValue(card.value));
  tooltip.hidden = false;
  setRelationActivity(groups);
  positionCardTooltip(anchor);
}

function hideCardTooltip() {
  els.cardTooltip.hidden = true;
  document.querySelectorAll(".relation-active").forEach((node) => node.classList.remove("relation-active"));
}

function positionTrendTooltip(anchor) {
  const tooltip = els.trendTooltip;
  const margin = 14;
  const offset = 14;
  const rect = anchor.getBoundingClientRect();
  const box = tooltip.getBoundingClientRect();
  const preferRight = rect.right + offset + box.width <= window.innerWidth - margin;
  const left = preferRight ? rect.right + offset : rect.left - box.width - offset;
  const top = Math.min(Math.max(margin, rect.top), window.innerHeight - box.height - margin);
  tooltip.style.left = `${Math.max(margin, left)}px`;
  tooltip.style.top = `${top}px`;
}

function showTrendTooltip(row, definition, sample) {
  const tooltip = els.trendTooltip;
  const value = sample?.[definition.key];
  tooltip.querySelector(".trend-tooltip-title").textContent = `${definition.label}｜${sample?.date ?? "—"}`;
  tooltip.querySelector(".trend-tooltip-value").textContent = value === null || value === undefined
    ? "數值暫無"
    : `${renderValue(value, definition.numFmt)} ${definition.unit}`;
  tooltip.querySelector(".trend-tooltip-formula").textContent = `計算：${definition.formula}`;
  tooltip.querySelector(".trend-tooltip-reading").textContent = `研究框架：${definition.reading}`;
  tooltip.hidden = false;
  positionTrendTooltip(row);
}

function hideTrendTooltip() {
  els.trendTooltip.hidden = true;
}

function bindCardInteraction(node, card, sectionTitle) {
  const groups = cardRelationGroups(card.label, sectionTitle);
  node.dataset.relationGroups = groups.join(" ");
  node.tabIndex = 0;
  node.setAttribute("role", "button");
  node.setAttribute("aria-label", `${card.label ?? "欄位"}：${renderValue(card.value, card.numFmt ?? "")}。可查看欄位口徑與關聯資料。`);

  node.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch") showCardTooltip(node, card, groups, event);
  });
  node.addEventListener("pointermove", (event) => {
    if (!els.cardTooltip.hidden && event.pointerType !== "touch") positionCardTooltip(event);
  });
  node.addEventListener("pointerleave", () => hideCardTooltip());
  node.addEventListener("focus", () => showCardTooltip(node, card, groups));
  node.addEventListener("blur", () => hideCardTooltip());
  // Click always opens the card detail so focus + click works consistently on touch screens.
  node.addEventListener("click", () => showCardTooltip(node, card, groups));
  node.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    showCardTooltip(node, card, groups);
  });
}

function buildShortTrendPanel(historyReports) {
  // History may arrive newest-first; always render and scrub from oldest to newest.
  const rawSamples = historyReports.slice(0, 5).map((report) => {
    const retailNet = getReportCardValue(report, "小台+微台等值淨多空")
      ?? (() => {
        const small = getReportCardValue(report, "散戶未平倉");
        const micro = getReportCardValue(report, "微台散戶未平倉");
        return small === null || micro === null ? null : small + micro / 5;
      })();
    const callNet = getReportCardValue(report, "外資(買)OP未平倉金額");
    return {
      date: report?.date ?? "",
      index: getReportCardValue(report, "加權指數"),
      futures: getReportCardValue(report, "外資(大小台)期貨未平倉"),
      callPressure: callNet === null ? null : -callNet,
      putDefense: getReportCardValue(report, "外資(賣)OP未平倉金額"),
      retailNet,
    };
  }).filter((sample) => sample.date).sort((left, right) => left.date.localeCompare(right.date));
  if (rawSamples.length < 2) return null;

  const definitions = [
    {
      key: "index", label: "加權指數", unit: "點", numFmt: "#,##0.00", tone: "market",
      relationGroups: ["market-price"],
      formula: "TWSE MI_INDEX 收盤指數；區間差額 = 本視窗末日收盤 - 首日收盤；起訖日期見圖上說明。",
      reading: "價格是結構背景，不是單獨訊號。需與期貨、CALL／PUT 與散戶是否同向或背離一起看。",
    },
    {
      key: "futures", label: "外資期貨", unit: "口", numFmt: "#,##0", tone: "futures",
      relationGroups: ["foreign-flow"],
      formula: "外資 TXF 淨額 + MXF 淨額 / 4 + TMF 淨額 / 20，主表四捨五入顯示大台等值口數；散戶小台＋微台／5 則是小台等值，不可混用。",
      reading: "下跌時若外資期貨逆勢回補且能延續，才提高低點測試權重；若與指數同向變化，優先視為整理訊號。",
    },
    {
      key: "callPressure", label: "CALL 壓力", unit: "仟元", numFmt: "#,##0", tone: "call",
      relationGroups: ["foreign-call"],
      formula: "外資 SC 未平倉金額 - BC 未平倉金額；等於主表「外資(買)OP未平倉金額」的相反數。",
      reading: "壓力連續收斂才表示上檔賣方壓力減輕。下跌日應看這個淨壓力，不將上漲日 SC 百分位硬套入判讀。",
    },
    {
      key: "putDefense", label: "PUT 淨防禦", unit: "仟元", numFmt: "#,##0", tone: "put",
      relationGroups: ["foreign-put"],
      formula: "外資 BP 未平倉金額 - SP 未平倉金額；即主表「外資(賣)OP未平倉金額」。",
      reading: "淨額增減只描述 BP 與 SP 金額差，不直接表示防守轉強或減弱。嚴格 SP 須在下跌日、BP 與 SP 口數皆增加且 SP 增量大於 BP；跨結算另待確認。",
    },
    {
      key: "retailNet", label: "散戶淨部位", unit: "等值口", numFmt: "#,##0.0", tone: "retail",
      relationGroups: ["retail-long", "retail-short", "retail-net", "retail-micro"],
      formula: "(小台散戶看多 - 小台散戶看空) + (微台散戶看多 - 微台散戶看空) / 5。",
      reading: "淨部位需搭配多空持倉占比與增減速度判讀：高多單或速度急升偏 FOMO，高空單而多單未擁擠則是懷疑型結構。",
    },
  ].filter((definition) => rawSamples.filter((sample) => sample[definition.key] !== null).length >= 2);
  if (!definitions.length) return null;

  const panel = document.createElement("section");
  panel.className = "trend-strip-panel";
  panel.setAttribute("aria-label", "短線結構追蹤");
  const head = document.createElement("div");
  head.className = "trend-strip-head";
  const title = document.createElement("div");
  title.innerHTML = "<span>STRUCTURE TRACE</span><strong>短線結構追蹤</strong>";
  const selectedDate = document.createElement("p");
  selectedDate.className = "trend-strip-date";
  head.append(title, selectedDate);
  panel.appendChild(head);

  const legend = document.createElement("p");
  legend.className = "trend-strip-legend";
  legend.textContent = "移入下方日期節點即可切換同日資料；各列以自身數值縮放，請比較方向與背離，不比較線高。";
  panel.appendChild(legend);
  const dateRail = document.createElement("div");
  dateRail.className = "trend-strip-date-rail";
  dateRail.setAttribute("aria-label", `${rawSamples.length} 筆交易日節點`);
  panel.appendChild(dateRail);
  const compareBar = document.createElement("div");
  compareBar.className = "trend-strip-compare-bar";
  const compareCopy = document.createElement("span");
  const clearCompare = document.createElement("button");
  clearCompare.type = "button";
  clearCompare.className = "trend-strip-compare-clear";
  clearCompare.textContent = "解除比較";
  clearCompare.hidden = true;
  compareBar.append(compareCopy, clearCompare);
  panel.appendChild(compareBar);
  const rows = document.createElement("div");
  rows.className = "trend-strip-rows";
  panel.appendChild(rows);

  const refs = [];
  const dateNodes = [];
  let activeIndex = -1;
  let comparisonIndex = null;
  let tooltipRow = null;
  const width = 210;
  const height = 32;
  const padding = 4;
  const formatChange = (value, numFmt) => `${value > 0 ? "+" : ""}${renderValue(value, numFmt)}`;
  const formatComparison = (value, baseline, numFmt) => {
    if (value === null || baseline === null) return "—";
    return formatChange(value - baseline, numFmt);
  };
  const updateComparison = () => {
    const current = rawSamples[activeIndex] ?? rawSamples.at(-1);
    const baseline = comparisonIndex === null ? null : rawSamples[comparisonIndex];
    const isComparing = Boolean(baseline);
    compareBar.classList.toggle("is-active", isComparing);
    compareCopy.textContent = isComparing
      ? `基準 ${baseline.date.slice(5).replace("-", "/")}｜目前 ${current.date.slice(5).replace("-", "/")}｜右側為相對基準差異`
      : `視窗 ${rawSamples[0].date.slice(5)} → ${rawSamples.at(-1).date.slice(5)}｜${rawSamples.length} 筆快照、${rawSamples.length - 1} 個交易間隔；${state.study?.enabled ? "點選日期鎖定聯動" : "點選日期可固定比較基準"}`;
    clearCompare.hidden = !isComparing;
    dateNodes.forEach((node, index) => node.classList.toggle("is-reference", index === comparisonIndex));
    refs.forEach((ref) => {
      const currentValue = current[ref.definition.key];
      const baselineValue = baseline?.[ref.definition.key] ?? null;
      ref.change.classList.toggle("is-compare", isComparing);
      ref.change.textContent = isComparing
        ? `Δ ${formatComparison(currentValue, baselineValue, ref.definition.numFmt)}`
        : ref.defaultChange;
    });
  };
  const updateSelected = (selectedIndex) => {
    const nextIndex = Math.max(0, Math.min(rawSamples.length - 1, selectedIndex));
    if (nextIndex === activeIndex) return false;
    activeIndex = nextIndex;
    const sample = rawSamples[activeIndex] ?? rawSamples.at(-1);
    selectedDate.textContent = `${sample.date}｜${rawSamples.length} 日節點交叉比對`;
    dateNodes.forEach((node, index) => {
      const isSelected = index === activeIndex;
      node.classList.toggle("is-selected", isSelected);
      node.setAttribute("aria-pressed", String(isSelected));
    });
    refs.forEach((ref) => {
      const value = sample[ref.definition.key];
      ref.value.textContent = value === null ? "—" : renderValue(value, ref.definition.numFmt);
      ref.dots.forEach((dot, index) => {
        const isSelected = index === activeIndex;
        dot.classList.toggle("is-selected", isSelected);
        dot.setAttribute("r", isSelected ? "4.8" : "3.2");
      });
      ref.guide.setAttribute("x1", String(ref.xAt(activeIndex)));
      ref.guide.setAttribute("x2", String(ref.xAt(activeIndex)));
    });
    updateComparison();
    return true;
  };
  const revealTrendTooltip = (row, definition) => {
    tooltipRow = row;
    showTrendTooltip(row, definition, rawSamples[activeIndex]);
  };
  rawSamples.forEach((sample, index) => {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "trend-strip-date-node";
    node.dataset.studyDate = sample.date;
    node.setAttribute("aria-label", `切換至 ${sample.date}；點選可固定為比較基準`);
    node.setAttribute("aria-pressed", "false");
    node.innerHTML = `<i aria-hidden="true"></i><span>${sample.date.slice(5).replace("-", "/")}</span>`;
    const selectDate = () => updateSelected(index);
    node.addEventListener("pointerenter", selectDate);
    node.addEventListener("focus", selectDate);
    node.addEventListener("click", () => {
      updateSelected(index);
      if (state.study?.enabled) return;
      comparisonIndex = comparisonIndex === index ? null : index;
      updateComparison();
    });
    dateRail.appendChild(node);
    dateNodes.push(node);
  });

  for (const definition of definitions) {
    const values = rawSamples.map((sample) => sample[definition.key]);
    const numeric = values.filter((value) => value !== null);
    const first = values[0];
    const latest = values.at(-1);
    const delta = first === null || latest === null ? null : latest - first;
    const movementTone = delta === null || delta === 0 ? "is-flat" : definition.tone === "call"
      ? (delta > 0 ? "is-pressure" : "is-relief")
      : definition.tone === "put"
        ? "is-flat"
        : delta > 0 ? "is-up" : delta < 0 ? "is-down" : "is-flat";
    const row = document.createElement("article");
    row.className = `trend-strip-row trend-${definition.tone} ${movementTone}`;
    row.dataset.relationGroups = definition.relationGroups.join(" ");
    row.setAttribute("aria-label", `${definition.label}。移入可查看計算口徑與研究判讀。`);
    const label = document.createElement("div");
    label.className = "trend-strip-label";
    label.textContent = definition.label;
    const value = document.createElement("strong");
    value.className = "trend-strip-value";
    const chart = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chart.setAttribute("class", "trend-strip-chart");
    chart.setAttribute("viewBox", `0 0 ${width} ${height}`);
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", `${definition.label}近五日走勢`);
    let low = Math.min(...numeric);
    let high = Math.max(...numeric);
    if (low === high) {
      const allowance = Math.abs(low || 1) * 0.08;
      low -= allowance;
      high += allowance;
    }
    const xAt = (index) => padding + (index / (rawSamples.length - 1)) * (width - padding * 2);
    const yAt = (item) => height - padding - ((item - low) / (high - low)) * (height - padding * 2);
    const zeroY = low <= 0 && high >= 0 ? yAt(0) : null;
    if (zeroY !== null) {
      const baseline = document.createElementNS(chart.namespaceURI, "line");
      baseline.setAttribute("class", "trend-strip-baseline");
      baseline.setAttribute("x1", "0");
      baseline.setAttribute("x2", String(width));
      baseline.setAttribute("y1", String(zeroY));
      baseline.setAttribute("y2", String(zeroY));
      chart.appendChild(baseline);
    }
    let pathData = "";
    values.forEach((item, index) => {
      if (item === null) return;
      pathData += `${pathData ? " L" : "M"}${xAt(index).toFixed(2)} ${yAt(item).toFixed(2)}`;
    });
    const path = document.createElementNS(chart.namespaceURI, "path");
    path.setAttribute("class", "trend-strip-line");
    path.setAttribute("d", pathData);
    chart.appendChild(path);
    const guide = document.createElementNS(chart.namespaceURI, "line");
    guide.setAttribute("class", "trend-strip-selection-guide");
    guide.setAttribute("x1", String(xAt(rawSamples.length - 1)));
    guide.setAttribute("x2", String(xAt(rawSamples.length - 1)));
    guide.setAttribute("y1", "0");
    guide.setAttribute("y2", String(height));
    chart.appendChild(guide);
    const dots = [];
    values.forEach((item, index) => {
      if (item === null) return;
      const dot = document.createElementNS(chart.namespaceURI, "circle");
      dot.setAttribute("class", "trend-strip-dot");
      dot.setAttribute("cx", String(xAt(index)));
      dot.setAttribute("cy", String(yAt(item)));
      dot.setAttribute("r", "3.2");
      dot.setAttribute("tabindex", "0");
      dot.setAttribute("role", "button");
      dot.dataset.studyDate = rawSamples[index].date;
      dot.setAttribute("aria-label", `${rawSamples[index].date} ${definition.label} ${renderValue(item, definition.numFmt)}`);
      dot.addEventListener("focus", () => {
        updateSelected(index);
        revealTrendTooltip(row, definition);
      });
      dot.addEventListener("pointerenter", () => {
        updateSelected(index);
        revealTrendTooltip(row, definition);
      });
      dot.addEventListener("click", () => {
        updateSelected(index);
        revealTrendTooltip(row, definition);
      });
      chart.appendChild(dot);
      dots[index] = dot;
    });
    const change = document.createElement("span");
    change.className = "trend-strip-change";
    const defaultChange = delta === null ? "區間資料不足" : `區間 Δ ${formatChange(delta, definition.numFmt)}`;
    change.textContent = defaultChange;
    change.title = `${rawSamples[0].date} 至 ${rawSamples.at(-1).date}，末日減首日；不以其他有效日替代缺少的端點。`;
    const unit = document.createElement("small");
    unit.textContent = definition.unit;
    const copy = document.createElement("div");
    copy.className = "trend-strip-value-wrap";
    copy.append(value, unit);
    row.append(label, copy, chart, change);
    row.addEventListener("pointerenter", () => revealTrendTooltip(row, definition));
    row.addEventListener("pointerleave", () => {
      tooltipRow = null;
      hideTrendTooltip();
    });
    row.addEventListener("focusin", () => revealTrendTooltip(row, definition));
    row.addEventListener("focusout", (event) => {
      if (!row.contains(event.relatedTarget)) {
        tooltipRow = null;
        hideTrendTooltip();
      }
    });
    bindResearchRelationInteraction(row);
    rows.appendChild(row);
    refs.push({ definition, value, dots, guide, xAt, change, defaultChange });
  }
  clearCompare.addEventListener("click", () => {
    comparisonIndex = null;
    updateComparison();
  });
  panel.studyAt = date => {
    const at = rawSamples.findIndex(s => s.date === date);
    if (!updateSelected(at < 0 ? rawSamples.length - 1 : at)) updateComparison();
    selectedDate.textContent = date && at < 0 ? "超出五日範圍｜顯示 "+rawSamples.at(-1).date
      : rawSamples[activeIndex].date+"｜"+rawSamples.length+" 日節點交叉比對";
  };
  updateSelected(rawSamples.length - 1);
  return panel;
}

function buildCard(card, sectionTitle = "") {
  const node = els.cardTemplate.content.firstElementChild.cloneNode(true);
  if (card.supplemental === "market-maintenance") node.classList.add("card-maintenance");
  if (card.alert) node.classList.add("card-alert");
  const numeric = numericValue(card.value);
  const directional = isDirectionalCard(card.label);
  if (card.alert) {
    node.classList.add("card-risk");
  } else if (directional && numeric !== null) {
    if (numeric > 0) node.classList.add("card-bull");
    if (numeric < 0) node.classList.add("card-bear");
  }
  if (isPrimaryDashboardCard(sectionTitle, card.label)) node.classList.add("card-primary");
  const badge = node.querySelector(".card-alert-badge");
  const signal = node.querySelector(".card-signal");
  if (card.alertLabel) {
    badge.hidden = false;
    badge.textContent = card.alertLabel;
  }
  if (directional && numeric !== null) {
    signal.hidden = false;
    signal.classList.add(numeric > 0 ? "is-up" : numeric < 0 ? "is-down" : "is-flat");
    signal.textContent = `${numeric > 0 ? "▲" : numeric < 0 ? "▼" : "■"} ${cardSignalLabel(card.label, numeric)}`;
  }
  node.querySelector(".card-label").textContent = card.label ?? "";
  node.querySelector(".card-value").textContent = renderValue(card.value, card.numFmt ?? "");
  const note = node.querySelector(".card-note");
  note.textContent = card.note ?? "";
  if (/^[\d(+-][\d\s,().%+*/-]*[+*/-][\d\s,().%+*/-]*$/.test(note.textContent.trim())) {
    note.textContent = "查看算式";
    note.classList.add("formula-hint");
  }
  node.studyCard = { ...card, section: sectionTitle };
  bindCardInteraction(node, card, sectionTitle);
  return node;
}

function buildMarketMaintenanceCard(date, series, previousDate) {
  const rows = series?.schemaVersion === 1 && Array.isArray(series.observations) ? series.observations : [];
  const find = (day) => {
    if (typeof day !== "string" || day < "2026-08-03" || day > date) return null;
    const matches = rows.filter((row) => row?.date === day);
    const rate = matches[0]?.ratePct;
    return matches.length === 1 && typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null;
  };
  const rate = find(date);
  const previous = find(previousDate);
  const beforePublication = date < "2026-08-03";
  const delta = rate !== null && previous !== null ? Math.round((rate - previous) * 100) / 100 : null;
  const change = delta === null ? "較前日：無官方可比資料"
    : `較前日 ${delta > 0 ? "＋" : delta < 0 ? "−" : ""}${Math.abs(delta).toFixed(2)} 個百分點`;
  const note = rate === null
    ? `${beforePublication ? "官方自 2026/08/03 起提供" : "當日官方數據尚未取得，不以前日替代"}\n快照日期：${date.replaceAll("-", "/")}\n上市＋上櫃｜融資＋融券`
    : `${change}\n資料日期：${date.replaceAll("-", "/")}\n上市＋上櫃｜融資＋融券`;
  return {
    label: "全市場擔保維持率", value: rate === null ? beforePublication ? "未提供" : "待公布" : rate / 100,
    numFmt: "0.00%", note, supplemental: "market-maintenance",
    explanation: "來源：證交所臺股儀表板，全市場。計算為（融資融券擔保品市值＋融券保證金）÷（融資金＋融券標的市值）×100%。日變化為當日減前一交易日，單位是百分點。這是整體市場的擔保緩衝，非個人帳戶維持率；不可套用個別帳戶追繳門檻，也不單獨推論多空或買賣。本欄僅供每日觀察，不納入 Desk View 評分；Excel 保留原報表欄位。",
  };
}

function withMarketMaintenance(sections, date, series, previousDate) {
  return sections.map((section) => {
    if (section.title !== "大盤資訊") return section;
    const cards = (section.cards ?? []).filter((card) => card.label !== "全市場擔保維持率");
    const financing = cards.findIndex((card) => card.label === "融資金額變化量");
    cards.splice(financing < 0 ? cards.length : financing + 1, 0, buildMarketMaintenanceCard(date, series, previousDate));
    return { ...section, cards };
  });
}

function buildRetailPositionPanel(position) {
  if (!position || !Array.isArray(position.metrics)) return null;

  const panel = document.createElement("aside");
  panel.className = "retail-position-panel";
  panel.setAttribute("aria-label", "散戶位階圖");
  panel.dataset.relationGroups = "retail-long retail-short retail-net retail-micro";
  bindResearchRelationInteraction(panel);

  const head = document.createElement("div");
  head.className = "retail-position-head";
  const title = document.createElement("div");
  title.className = "retail-position-title";
  title.textContent = "散戶位階圖";
  const meta = document.createElement("div");
  meta.className = "retail-position-meta";
  meta.textContent = `${position.window ?? 45} 日樣本 / 等值口數 / 結算日排除到期契約`;
  head.append(title, meta);

  const assessment = document.createElement("div");
  const assessmentTone = position.assessmentTone === "risk" ? "is-risk" : "is-neutral";
  assessment.className = `retail-position-assessment ${assessmentTone}`;
  assessment.textContent = position.assessment ?? "樣本不足";
  head.appendChild(assessment);
  panel.appendChild(head);

  const metricMap = new Map(position.metrics.map((metric) => [metric.key, metric]));
  const coreKeys = ["equivalentLongVelocity", "equivalentShortVelocity", "longShare", "shortShare"];
  const grid = document.createElement("div");
  grid.className = "retail-position-grid retail-position-grid-core";
  const meterRefs = new Map();

  const selectedState = (key, sample) => {
    const metric = metricMap.get(key);
    if (!metric) return null;
    if (key === "equivalentLongVelocity" || key === "equivalentShortVelocity") {
      const long = key === "equivalentLongVelocity";
      const speed = long ? sample.longVelocity : sample.shortVelocity;
      const rank = long ? sample.longVelocityRank : sample.shortVelocityRank;
      const increase = speed !== null && speed >= 0;
      return {
        metric,
        primary: speed === null ? "樣本不足" : formatSignedPercent(speed),
        rank,
        caption: speed === null
          ? "沒有足夠前一交易日資料。"
          : `${increase ? (long ? "多單加碼" : "空單加碼") : (long ? "多單去槓桿" : "空單回補")}｜速度強度 ${rank === null ? "樣本不足" : `${renderValue(rank, "0.0")}%`}`,
        tone: increase ? "is-increase" : "is-decrease",
      };
    }
    const long = key === "longShare";
    const share = long ? sample.longShare : sample.shortShare;
    const rank = long ? sample.longShareRank : sample.shortShareRank;
    const equivalent = long ? sample.equivalentLong : sample.equivalentShort;
    return {
      metric,
      primary: renderValue(share, "0.0%"),
      rank,
      caption: `等值留倉 ${renderValue(equivalent, "#,##0.0")} 口｜近45日相對位階 ${rank === null ? "樣本不足" : `${renderValue(rank, "0.0")}%`}`,
      tone: long ? "is-long-share" : "is-short-share",
    };
  };

  const createMeter = (key) => {
    const metric = metricMap.get(key);
    if (!metric) return null;
    const item = document.createElement("article");
    item.className = `retail-meter retail-meter-${key}`;
    const metricHead = document.createElement("div");
    metricHead.className = "retail-meter-head";
    const label = document.createElement("span");
    label.textContent = metric.label ?? "位階";
    const value = document.createElement("strong");
    metricHead.append(label, value);
    item.appendChild(metricHead);

    const track = document.createElement("div");
    track.className = "retail-meter-track";
    const fill = document.createElement("span");
    fill.className = "retail-meter-fill";
    // The selected-date handler applies the actual rank after every hover/click.
    fill.style.width = "0%";
    track.appendChild(fill);
    item.appendChild(track);

    const caption = document.createElement("p");
    item.appendChild(caption);
    meterRefs.set(key, { item, value, fill, caption });
    return item;
  };

  for (const key of coreKeys) {
    const meter = createMeter(key);
    if (meter) grid.appendChild(meter);
  }
  panel.appendChild(grid);

  const history = Array.isArray(position.history) ? position.history.filter((item) => item.date) : [];
  const interactive = document.createElement("div");
  interactive.className = "retail-history";
  const historyHead = document.createElement("div");
  historyHead.className = "retail-history-head";
  const historyLabel = document.createElement("span");
  historyLabel.textContent = "45 日部位軌跡";
  const historyDate = document.createElement("strong");
  const stepper = document.createElement("div");
  stepper.className = "retail-stepper";
  historyDate.setAttribute("aria-live", "polite");
  let selectedIndex = 0;
  const step = (label, symbol, offset) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = symbol;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => updateSelected(selectedIndex + offset));
    return button;
  };
  // History is newest first; the chart runs oldest to newest.
  const older = step("前一交易日", "‹", 1);
  const newer = step("後一交易日", "›", -1);
  stepper.append(older, historyDate, newer);
  historyHead.append(historyLabel, stepper);
  interactive.appendChild(historyHead);

  const historyTrack = document.createElement("div");
  historyTrack.className = "retail-history-track";
  interactive.appendChild(historyTrack);

  const detail = document.createElement("p");
  detail.className = "retail-history-detail";
  interactive.appendChild(detail);

  const inventory = document.createElement("div");
  inventory.className = "retail-position-inventory";
  const inventoryTitle = document.createElement("span");
  inventoryTitle.textContent = "等值留倉明細";
  const inventoryValues = document.createElement("strong");
  inventory.append(inventoryTitle, inventoryValues);
  panel.appendChild(interactive);
  panel.appendChild(inventory);

  const points = new Map();
  const updateSelected = (index) => {
    const sample = history[index];
    if (!sample) return;
    historyDate.textContent = sample.date;
    selectedIndex = index;
    older.disabled = index === history.length - 1;
    newer.disabled = index === 0;
    for (const key of coreKeys) {
      const state = selectedState(key, sample);
      const refs = meterRefs.get(key);
      if (!state || !refs) continue;
      refs.value.textContent = state.primary;
      refs.caption.textContent = state.caption;
      refs.fill.style.width = `${Math.max(0, Math.min(100, state.rank ?? 0))}%`;
      refs.item.classList.toggle("is-increase", state.tone === "is-increase");
      refs.item.classList.toggle("is-decrease", state.tone === "is-decrease");
      refs.item.classList.toggle("is-long-share", state.tone === "is-long-share");
      refs.item.classList.toggle("is-short-share", state.tone === "is-short-share");
    }
    const longAction = sample.longVelocity === null ? "多單資料不足" : sample.longVelocity >= 0 ? "多單加碼" : "多單去槓桿";
    const shortAction = sample.shortVelocity === null ? "空單資料不足" : sample.shortVelocity >= 0 ? "空單加碼" : "空單回補";
    detail.textContent = `${longAction} ${sample.longVelocity === null ? "" : formatSignedPercent(sample.longVelocity)}；${shortAction} ${sample.shortVelocity === null ? "" : formatSignedPercent(sample.shortVelocity)}。水位為多單 ${renderValue(sample.longShare, "0.0%")}／空單 ${renderValue(sample.shortShare, "0.0%")} 。`;
    inventoryValues.textContent = `多 ${renderValue(sample.equivalentLong, "#,##0.0")}｜空 ${renderValue(sample.equivalentShort, "#,##0.0")}｜淨 ${renderValue(sample.equivalentLong - sample.equivalentShort, "#,##0.0")} 口`;
    points.forEach((point, pointIndex) => {
      point.classList.toggle("is-active", pointIndex === index);
      point.tabIndex = pointIndex === index ? 0 : -1;
    });
  };

  history.slice().reverse().forEach((sample, reverseIndex) => {
    const index = history.length - 1 - reverseIndex;
    const point = document.createElement("button");
    point.type = "button";
    point.className = "retail-history-point";
    point.dataset.studyDate = sample.date;
    point.style.setProperty("--point-height", `${Math.round(18 + sample.longShare * 70)}%`);
    point.setAttribute("aria-label", `${sample.date}，多單占比 ${renderValue(sample.longShare, "0.0%")}`);
    point.title = `${sample.date}｜多 ${renderValue(sample.longShare, "0.0%")}｜空 ${renderValue(sample.shortShare, "0.0%")}`;
    point.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") updateSelected(index);
    });
    point.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      points.get(index + (event.key === "ArrowLeft" ? 1 : -1))?.focus();
    });
    point.addEventListener("focus", () => updateSelected(index));
    point.addEventListener("click", () => updateSelected(index));
    historyTrack.appendChild(point);
    points.set(index, point);
  });
  historyTrack.studyAt = date => {
    const i = history.findIndex(s=>s.date===date);
    if (selectedIndex !== Math.max(0,i)) updateSelected(Math.max(0,i));
    historyDate.textContent = date && i<0 ? "視窗外 · "+(history[0]?.date ?? "—") : history[selectedIndex]?.date ?? "—";
  };
  if (history.length) updateSelected(0);
  let touchId = null;
  function scrub(event) {
    if (event.pointerId !== touchId) return;
    const {left, width} = historyTrack.getBoundingClientRect();
    const column = Math.floor((event.clientX - left) * history.length / width);
    const index = Math.max(0, Math.min(history.length - 1, history.length - 1 - column));
    updateSelected(index);
    state.study?.preview(history[index].date);
  }
  historyTrack.addEventListener("pointerdown", event => {
    if (!history.length || !event.isPrimary || event.pointerType === "mouse") return;
    touchId = event.pointerId;
    historyTrack.setPointerCapture(touchId);
    scrub(event);
  });
  historyTrack.addEventListener("pointermove", scrub);
  historyTrack.addEventListener("lostpointercapture", event => {
    if (touchId === event.pointerId) touchId = null;
  });

  const note = document.createElement("p");
  note.className = "retail-position-note";
  note.textContent = `藍色為多單，橘色為空單，正負號表示增減，不代表行情方向。點選或左右滑動柱狀圖，也可用日期兩側的箭頭切換交易日。水位以等值多空持倉占比計算，速度以等值多空單日變動率的絕對強度排名；結算日已排除到期契約。`;
  panel.appendChild(note);
  return panel;
}

function buildMicroPathSnapshot(reports, days = 1) {
  if (![1, 3, 5].includes(days) || !reports[0]) return null;
  const window = reports.slice(0, days + 1);
  const read = (report) => {
    const values = ["微台散戶看多", "微台散戶看空", "散戶看多", "散戶看空"]
      .map((label) => getReportCardValue(report, label));
    return values.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0) ? values : null;
  };
  const values = window.map(read);
  const current = values[0];
  const valid = window.length === days + 1 && values.every(Boolean)
    && window.every((r, i) => i === 0 || r.date < window[i - 1].date);
  const base = valid ? values[days] : null;
  const change = (a, b) => b === null ? null : { delta: a - b, rate: b === 0 ? null : (a - b) / b * 100 };
  const sides = [0, 1].map((i) => {
    const micro = current ? change(current[i], base ? base[i] : null) : null;
    const small = current ? change(current[i + 2], base ? base[i + 2] : null) : null;
    const equivalent = current ? change(current[i + 2] + current[i] / 5, base ? base[i + 2] + base[i] / 5 : null) : null;
    return { current: current?.[i] ?? null, micro, small, equivalent,
      divergent: micro && small ? Math.sign(micro.delta) * Math.sign(small.delta) < 0 : false };
  });
  return { date: reports[0].date, baseDate: valid ? reports[days].date : null, days, sides,
    settlement: window.some(isSettlementReport), valid };
}

function buildMicroPathPanel(reports, review) {
  if (!reports?.length) return null;
  const panel = document.createElement("section");
  panel.className = "micro-path-panel";
  panel.setAttribute("aria-label", "微台籌碼路徑");
  panel.dataset.relationGroups = "retail";
  const make = (tag, text, className = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = className;
    return el;
  };
  const head = make("div", "", "micro-path-head");
  head.appendChild(make("h4", "微台籌碼路徑"));
  const controls = make("div", "", "micro-path-controls");
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "比較窗口");
  head.appendChild(controls);
  panel.appendChild(head);
  const reviewed = review?.outlook?.asOfDate === reports[0].date && review?.summary?.conclusion;
  panel.appendChild(make("p", reviewed ? review.summary.conclusion : "本日尚無已審核階段摘要；下方僅呈現部位變化，不自動判斷多空。", "micro-path-thesis"));
  panel.appendChild(make("p", "階段引用當日 Desk View，綜合價格與期權判讀；非微台單一訊號，也非作者原始百分位。", "micro-path-caption"));
  const content = make("div", "");
  content.setAttribute("aria-live", "polite");
  panel.appendChild(content);
  const fmt = (value, digits = 0) => value === null ? "資料不足" : value.toLocaleString("zh-TW", { maximumFractionDigits: digits });
  const signed = (value, digits = 0) => `${value > 0 ? "+" : ""}${fmt(value, digits)}`;
  const buttons = [];
  const draw = (days) => {
    const snapshot = buildMicroPathSnapshot(reports, days);
    buttons.forEach(({ button, value }) => button.setAttribute("aria-pressed", String(value === days)));
    content.replaceChildren();
    content.appendChild(make("p", snapshot.baseDate ? `${snapshot.baseDate} 收盤 → ${snapshot.date} 收盤｜${days}個交易日累計變化` : `${snapshot.date}｜相鄰資料不足，未跨日補算`, "micro-path-caption"));
    const grid = make("div", "", "micro-path-grid");
    snapshot.sides.forEach((side, i) => {
      const card = make("div", "", "micro-path-card");
      card.appendChild(make("span", i === 0 ? "微台多單" : "微台空單"));
      card.appendChild(make("strong", `${fmt(side.current)} 口`, "micro-path-value"));
      card.appendChild(make("p", side.micro ? `${side.micro.delta > 0 ? "↑" : side.micro.delta < 0 ? "↓" : "→"} ${signed(side.micro.delta)} 口｜${side.micro.rate === null ? "基期為零，變動率不適用" : `${signed(side.micro.rate, 2)}%`}` : "變化資料不足", "micro-path-change"));
      card.appendChild(make("p", side.small ? `小台 ${signed(side.small.delta)} 口｜等值合計 ${signed(side.equivalent.delta, 1)} 口` : "小台／等值變化無法比較", "micro-path-caption"));
      card.appendChild(make("p", side.divergent ? "方向分歧：小台與微台增減相反" : side.micro ? "未見相反增減方向；不代表多空確認" : "無法判斷部位分歧", side.divergent ? "micro-path-warning" : "micro-path-caption"));
      grid.appendChild(card);
    });
    content.appendChild(grid);
    content.appendChild(make("p", snapshot.settlement ? "此區間含結算標記：未拆分到期契約，不將縮量直接視為停損或出清。" : "聚合口數未拆分週到期／轉倉；沒有月結算標記也不代表已排除到期影響。", "micro-path-caption"));
  };
  [1, 3, 5].forEach((value) => {
    const button = make("button", value === 1 ? "單日" : `${value}日`);
    button.type = "button";
    button.addEventListener("click", () => draw(value));
    buttons.push({ button, value });
    controls.appendChild(button);
  });
  const details = make("details", "", "micro-path-details");
  details.appendChild(make("summary", "計算方式與判讀依據"));
  details.appendChild(make("p", "累計增減＝選定日口數－N個交易日前口數；變動率＝累計增減÷基期口數。3／5日需4／6筆連續快照，不是每日百分比相加。等值＝小台＋微台÷5。正負與箭頭只表示部位增減，不是投資方向。"));
  if (reviewed) {
    details.appendChild(make("p", `支持證據：${review.summary.support || "未提供"}`));
    details.appendChild(make("p", `反證風險：${review.summary.conflict || "未提供"}`));
    details.appendChild(make("p", `重新評估條件：${review.summary.invalidation || "未提供"}`));
  }
  panel.appendChild(details);
  draw(1);
  return panel;
}

function buildSection(section) {
  const node = els.sectionTemplate.content.firstElementChild.cloneNode(true);
  node.classList.add(`section-${String(section.title ?? "").replaceAll(/[^a-zA-Z0-9]/g, "") || "data"}`);
  node.querySelector("h3").textContent = section.title ?? "";
  node.querySelector(".section-meta").textContent = `${section.cards?.length ?? 0} 項資料`;
  const grid = node.querySelector(".card-grid");
  const retailPanel = buildRetailPositionPanel(section.retailPosition);
  const microPanel = buildMicroPathPanel(section.microHistory, section.microReview);
  if (microPanel) grid.before(microPanel);
  if (retailPanel) grid.before(retailPanel);
  if (retailPanel || microPanel || section.title?.includes("選擇權")) {
    const fold = document.createElement("button");
    fold.className = "fold-cards";
    const setOpen = open => {
      fold.setAttribute("aria-expanded", String(open));
      fold.textContent = open ? "收合明細" : "展開明細";
    };
    setOpen(true);
    fold.onclick = () => setOpen(fold.getAttribute("aria-expanded") !== "true");
    node.querySelector(".section-head").append(fold);
  }
  for (const card of section.cards ?? []) {
    grid.appendChild(buildCard(card, section.title ?? ""));
  }
  return node;
}

function setOptionLayout(mode) {
  document.querySelector("#detailView").classList.toggle("matrix-mode",mode === "matrix");
  document.querySelector("#matrixNote").hidden = mode !== "matrix";
  for (const button of document.querySelectorAll(".option-display button")) {
    button.setAttribute("aria-pressed", String(button.dataset.layout === mode));
  }
  hideCardTooltip();
}

function renderOptionMatrices(report, history) {
  const { metric, priorDate, previous, settlement } = sessionPair(report,history,state.index);
  const note = document.querySelector("#matrixNote");
  note.textContent = report.date + (previous ? " ｜ 日差相較 " + priorDate : " ｜ 缺前一交易日快照，日差留空")
    + "。日差不隨自訂基準改變；基準比較及增幅比例請切回卡片。"
    + (settlement ? "跨結算，日差可能包含到期與換月。" : "");
  for (const section of document.querySelectorAll("#detailSections .section-block")) {
    const title = section.querySelector("h3").textContent;
    const actor = title.match(/^(外資|自營)選擇權/)?.[1];
    if (!actor) continue;
    section.classList.add("has-matrix");
    const table = document.createElement("table");
    table.className = "option-matrix";
    table.setAttribute("aria-label", actor + "選擇權未平倉 " + report.date);
    const header = table.createTHead().insertRow();
    for (const text of ["部位","未平倉（口）","日差（口）","金額（仟元）","日差（仟元）"]) {
      const th = viewText("th",text);
      th.scope = "col";
      header.append(th);
    }
    const body = table.createTBody();
    for (const [key,name] of [["BC","買進買權"],["SC","賣出買權"],["BP","買進賣權"],["SP","賣出賣權"]]) {
      const row = body.insertRow();
      const th = viewText("th",key);
      th.scope = "row";
      th.append(viewText("small",name));
      row.append(th);
      for (const unit of ["口數","金額"]) {
        const { now, delta } = metric(actor+key+unit);
        const cell = row.insertCell();
        cell.textContent = now == null ? "—" : now.toLocaleString("zh-TW");
        const change = row.insertCell();
        change.textContent = delta === 0 ? "0" : formatSignedNumber(delta);
        change.className = delta > 0 ? "increase" : delta < 0 ? "decrease" : "";
      }
    }
    section.append(table);
  }
}

function renderSections(container, sections) {
  container.replaceChildren();
  for (const section of sections ?? []) {
    container.appendChild(buildSection(section));
  }
}

function dateMonth(date) {
  return String(date ?? "").slice(0, 7);
}

function monthLabel(month) {
  const [year, value] = String(month).split("-");
  return year && value ? `${year} 年 ${value} 月` : month;
}

function buildHistorySignalState(report, previousReport, position = null) {
  if (!report) {
    return [
      { key: "market", tone: "neutral", label: "大盤資料載入中" },
      { key: "futures", tone: "neutral", label: "期貨資料載入中" },
      { key: "options", tone: "neutral", label: "選擇權資料載入中" },
      { key: "retail", tone: "neutral", label: "散戶資料載入中" },
    ];
  }

  const indexChange = getReportCardValue(report, "加權指數漲跌");
  const futuresChange = getReportCardValue(report, "外資期貨未平倉與前日增減");
  const foreignBuy = getReportCardValue(report, "外資(買)OP未平倉金額");
  const foreignSell = getReportCardValue(report, "外資(賣)OP未平倉金額");
  const previousBuy = getReportCardValue(previousReport, "外資(買)OP未平倉金額");
  const previousSell = getReportCardValue(previousReport, "外資(賣)OP未平倉金額");
  const retailAssessment = position ? { label: position.assessment, tone: position.assessmentTone } : assessRetailPosition({
    longRank: getReportCardValue(report, "散戶多方位階(45日)"),
    shortRank: getReportCardValue(report, "散戶空方位階(45日)"),
    longShareRank: getReportCardValue(report, "散戶多單持倉占比位階(45日)"),
    shortShareRank: getReportCardValue(report, "散戶空單持倉占比位階(45日)"),
  });

  const optionStatus = { key: "options", tone: "neutral", label: "選擇權輪廓：等待前日交叉資料" };
  if ([foreignBuy, foreignSell, previousBuy, previousSell].every((value) => value !== null)) {
    const callPressureDelta = (-foreignBuy) - (-previousBuy);
    const put = buildPutInterpretation(report, previousReport);
    optionStatus.tone = callPressureDelta > 0 ? "risk" : callPressureDelta < 0 || put.tone === "continuation" ? "bull" : "neutral";
    optionStatus.label = `選擇權輪廓：${changeLabel(callPressureDelta, "call")}；${put.label}`;
  }

  return [
    {
      key: "market",
      tone: determineFlowTone(indexChange),
      label: indexChange === null ? "大盤資料不足" : `大盤動能：${indexChange >= 0 ? "收紅" : "收黑"}`,
    },
    {
      key: "futures",
      tone: determineFlowTone(futuresChange),
      label: futuresChange === null ? "外資期貨資料不足" : `外資期貨：${futuresChange >= 0 ? "多單增加／空單回補" : "多單減少／空單增加"}`,
    },
    optionStatus,
    {
      key: "retail",
      tone: retailAssessment.tone,
      label: `散戶位階：${retailAssessment.label}`,
    },
  ];
}

function buildHistoryStateRail(report, previousReport, position = null) {
  const rail = document.createElement("span");
  rail.className = "history-state-rail";
  rail.setAttribute("aria-hidden", "true");

  for (const signal of buildHistorySignalState(report, previousReport, position)) {
    const marker = document.createElement("span");
    marker.className = `history-state-marker is-${signal.tone}`;
    marker.dataset.signal = signal.key;
    marker.title = signal.label;
    rail.appendChild(marker);
  }
  return rail;
}

function bpLevel(reports, index) {
  const amount=reports[index]?.timeline?.amount;
  if (!Number.isFinite(amount)) return null;
  const sample=reports.slice(index,index+45).map(r=>r.timeline?.amount).filter(Number.isFinite);
  return midrankFromValues(sample,amount);
}

function timelineEvents(reports, index) {
  const row = reports[index].timeline;
  if (!row) return {};
  const last = reports[index+1]?.timeline;
  const events = {};
  if (row.settlement) events.settle = "月結算";
  if (last && row.change < 0 && [row.bp,last.bp,row.sp,last.sp].every(Number.isFinite)
      && row.bp > last.bp && row.sp-last.sp > row.bp-last.bp) {
    events.sp = row.settlement || last.settlement ? "SP 待驗" : "嚴格 SP";
  }
  const rank = bpLevel(reports,index);
  if (rank >= 80) events.bp = "BP "+rank.toFixed(1)+"%";
  if (row.long >= 90 || row.short >= 90) events.retail = row.long >= 90 ? "多占高" : "空占高";
  return events;
}

const signalRules = {
  sp:["嚴格 SP","下跌日，外資 BP、SP 未平倉口數同增，且 SP 增量大於 BP。未再觸發不代表防守消失。"],
  bp:["BP 高位","外資 BP 金額在近 45 筆的相對位階 ≥ 80%，至少 20 筆。高位不等於反轉。"],
  sc:["SC 壓力","僅上漲日評分。近 45 個日差中，SC 與 BC 金額增幅之差在上漲日的位階 ≥ 75%，至少 20 個有效上漲日。"],
  retail:["散戶多單轉降","本站觀察：前日多單占比位階 ≥ 90%，小台＋微台 ÷ 5 的多單等值口數轉降；續減算同段。非文章原始百分位。"],
  futures:["期貨連續回補","外資期貨淨空連兩日向零收斂，第二日才起算；跨月結算重新累計。上漲日回補不等同逆勢承接。"],
};

function signalSeries(reports, asOf) {
  const sessions = reports.filter(r=>r.date<=asOf).sort((a,b)=>a.date.localeCompare(b.date));
  const series = Object.fromEntries(Object.keys(signalRules).map(k=>[k,[]]));
  const pressures = [];
  const finite = (...xs)=>xs.every(Number.isFinite);
  const quantity = row => finite(row.smallLong,row.microLong) ? row.smallLong + row.microLong/5 : null;
  const descending = sessions.slice().reverse();
  let streak = 0;
  for (const [i,entry] of sessions.entries()) {
    const a = entry.timeline ?? {}, b = sessions[i-1]?.timeline ?? {};
    const adjacent = finite(a.close,b.close,a.change) && Math.abs(a.close-b.close-a.change)<.011;
    const roll = Boolean(a.settlement || b.settlement);
    const rank = bpLevel(descending,sessions.length-1-i);
    const validPut = adjacent && finite(a.sp,b.sp,a.bp,b.bp);
    const sp = a.sp-b.sp, bp = a.bp-b.bp;
    const pressure = adjacent && a.change>0 && finite(a.sc,b.sc,a.scValue,b.scValue,a.bcValue,b.bcValue)
      && b.sc && b.scValue && b.bcValue ? percentChange(a.scValue,b.scValue)-percentChange(a.bcValue,b.bcValue) : null;
    pressures.push(pressure);
    const scRank = midrankFromValues(pressures.slice(-45).filter(Number.isFinite),pressure);
    const qty = quantity(a), priorQty = quantity(b);
    const retailValid = adjacent && finite(qty,priorQty,b.long);
    const reducing = adjacent && finite(a.futures,b.futures) && !roll && a.futures<=0 && a.futures>b.futures;
    streak = reducing ? streak+1 : 0;

    // A missing observation interrupts a run; don't count a left-censored run as a new onset.
    function record(key,active,evidence,unavailable=false) {
      const list = series[key], prev = list.at(-1);
      const length = active ? (prev?.length ?? 0)+1 : 0;
      const start = active && prev?.active === false;
      const label = active == null ? "資料不足" : unavailable ? "不適用" :
        active ? length>1 ? "連續 "+length+" 日" : start ? "本段首日" : "起點待確認" :
        prev?.active ? "未延續" : "未成立";
      list.push({date:entry.date, close:a.close, adjacent, roll, active, length, start, label, evidence});
    }
    record("sp",validPut ? a.change<0 && bp>0 && sp>bp : null,
      validPut ? "BP "+formatSignedNumber(bp)+" 口 · SP "+formatSignedNumber(sp)+" 口" : "");
    record("bp",rank===null ? null : rank>=80,rank===null ? "" : "金額位階 "+rank.toFixed(1)+"%");
    const notUp = finite(a.change) && a.change<=0;
    record("sc",notUp ? false : scRank===null ? null : scRank>=75,
      notUp ? "非上漲日，不評分" : scRank===null ? "" : "嚴格壓力位階 "+scRank.toFixed(1)+"%",notUp);
    record("retail",retailValid ? qty<priorQty && (b.long>=90 || !!series.retail.at(-1)?.active) : null,
      retailValid ? "前日位階 "+b.long.toFixed(1)+"% · 多單 "+formatSignedNumber(qty-priorQty,1)+" 等值口" : "");
    record("futures",!adjacent || !finite(a.futures,b.futures) ? null : streak>=2,
      roll ? "跨結算重新計數" : adjacent && finite(a.futures,b.futures) ? "淨額 "+formatSignedNumber(a.futures-b.futures)+" 口 · 收斂 "+streak+" 日" : "");
  }
  return series;
}

function signalHistory(series) {
  const starts = [];
  series.forEach((row,i)=>{
    if (!row.start) return;
    const returns = [1,3,5].map(days=>{
      const window = series.slice(i+1,i+days+1);
      if (window.length!==days || !window.every(d=>d.adjacent) || !(row.close>0)) return null;
      return (window.at(-1).close/row.close-1)*100;
    });
    let end = i;
    while (series[end+1]?.active) end++;
    const status = end===series.length-1 ? "追蹤中" : series[end+1].active == null ? "資料中斷" : "已結束";
    starts.unshift({...row,returns,duration:end-i+1,status,endDate:series[end].date});
  });
  return starts;
}

let trackedSignal = null;
function renderSignalLab(reports,date) {
  const panel = document.querySelector("#signalLab");
  if (!panel) return;
  const series = signalSeries(reports,date);
  const picks = panel.querySelector(".signal-picks");
  const current = panel.querySelector(".signal-current");
  const history = panel.querySelector(".signal-history");
  panel.hidden = false;
  panel.querySelector("time").textContent = "截至 "+date;
  function choose(key) {
    const rows = series[key], latest = rows.at(-1);
    if (!latest) return;
    const starts = signalHistory(rows);
    for (const button of picks.children) button.setAttribute("aria-pressed",String(button.dataset.key===key));
    const line = viewText("div","","life-line");
    const caption = viewText("p","","life-caption");
    function describe(row) {
      caption.textContent = [row.date,row.label,row.evidence,row.roll?"跨結算":""].filter(Boolean).join(" ｜ ");
    }
    describe(latest);
    for (const row of rows.slice(-12)) {
      const mark = viewText("button",row.date.slice(5).replace("-","/"));
      mark.type = "button";
      mark.dataset.phase = row.active==null ? "missing" : row.start ? "start" : row.active ? "on" : "off";
      mark.setAttribute("aria-label",row.date+" "+row.label);
      mark.onpointerenter = mark.onfocus = mark.onclick = ()=>describe(row);
      line.append(mark);
    }
    line.onpointerleave = ()=>describe(latest);
    line.onfocusout = event=>{ if(!line.contains(event.relatedTarget)) describe(latest); };
    const last = starts[0];
    const summary = last ? "最近一段 "+last.date+(last.duration>1?" 至 "+last.endDate:"")+(last.roll?"（跨結算）":"")+" · "+last.duration+" 日 · "+last.status : "尚無可辨識的起點";
    current.replaceChildren(viewText("p",signalRules[key][1]),line,caption,
      viewText("small",summary+"。點選日期查看當日條件，亮線表示成立，圓點為起點。"));
    history.querySelector("summary").textContent = "歷史驗證 ｜ "+signalRules[key][0]+" · "+starts.filter(s=>!s.roll).length+" 段可追蹤";
    const body = history.querySelector("div");
    body.replaceChildren(viewText("p","自 "+rows[0].date+" 起，連續成立只取首日，計算起點收盤至後 1、3、5 日的平均漲跌。起點或前一交易日為月結算則排除；未滿期或缺資料以「—」表示。"));
    if (!starts.length) return body.append(viewText("p","尚無完整起點，不計算歷史表現。"));
    const stats = viewText("div","","life-stats");
    for (const [j,d] of [1,3,5].entries()) {
      const sample = starts.filter(s=>!s.roll).map(s=>s.returns[j]).filter(Number.isFinite);
      const n = sample.length, up = sample.filter(v=>v>0).length;
      const tile = viewText("div","");
      tile.append(viewText("span","後 "+d+" 日平均"),
        viewText("strong",n ? formatSignedNumber(sample.reduce((a,b)=>a+b,0)/n,2)+"%" : "—"),
        viewText("small",n ? "上漲 "+up+" / "+n+" 段" : "尚無樣本"));
      stats.append(tile);
    }
    const records = document.createElement("table");
    records.setAttribute("aria-label","逐段起點及加權指數漲跌幅");
    const header = records.createTHead().insertRow();
    for (const name of ["起點","後 1 日","後 3 日","後 5 日"]) header.append(viewText("th",name));
    const tbody = records.createTBody();
    for (const row of starts) {
      const tr = tbody.insertRow();
      const dateCell = tr.insertCell();
      dateCell.append(viewText("span",row.date),viewText("small",row.duration+" 日 · "+row.status));
      if (row.roll) {
        const skip = tr.insertCell();
        skip.colSpan = 3;
        skip.textContent = "跨結算 · 不納入";
      } else {
        for (const value of row.returns) tr.insertCell().textContent = value==null ? "—" : formatSignedNumber(value,2)+"%";
      }
    }
    const archive = viewText("div","","life-records");
    archive.append(records);
    body.append(stats,viewText("p","觀察期可能重疊，少量樣本易受單日影響。上漲比例不是策略勝率，也不表示因果。"),archive);
  }
  picks.replaceChildren();
  for (const [key,[name]] of Object.entries(signalRules)) {
    const row = series[key].at(-1);
    const button = viewText("button",name);
    button.type = "button";
    button.dataset.key = key;
    button.append(viewText("span",row?.label ?? "資料不足",row?.active ? "life-active" : ""));
    button.onclick = ()=>{trackedSignal=key;choose(key);};
    picks.append(button);
  }
  choose(trackedSignal ?? Object.keys(series).find(k=>series[k].at(-1)?.active) ?? "sp");
}

function renderHistory(index) {
  const reports = index.reports ?? [];
  const months = [...new Set(reports.map((report) => dateMonth(report.date)).filter(Boolean))];
  const preferredMonth = dateMonth(state.currentDate);
  if (!state.historyMonth || !months.includes(state.historyMonth)) {
    state.historyMonth = preferredMonth || months[0] || null;
  }

  els.historyMonthFilter.replaceChildren();
  for (const month of months) {
    const option = document.createElement("option");
    option.value = month;
    option.textContent = monthLabel(month);
    option.selected = month === state.historyMonth;
    els.historyMonthFilter.appendChild(option);
  }

  const filter = document.querySelector("#eventFilter").value;
  const rules = {
    sp: "下跌日，外資 SP 新增口數 > BP 新增口數 > 0。跨結算標為待驗。",
    bp: "外資 BP 原始金額近 45 日相對位階達 80%，至少 20 筆，同值取中間排名。非紅爆或紫爆。",
    retail: "散戶等值多單或空單持倉占比的近 45 日位階達 90%，不是實際占比。",
    settle: "依每日報表的月結算標記，留意到期與換月。",
  };
  const rule = document.querySelector("#eventRule");
  rule.hidden = !filter;
  rule.textContent = rules[filter] ?? "";
  els.historyMonthFilter.disabled = !!filter;
  const events = new Map(reports.map((item,i)=>[item.date,timelineEvents(reports,i)]));
  const visibleReports = reports.filter(item=>filter ? events.get(item.date)[filter] : dateMonth(item.date)===state.historyMonth);
  els.historyMeta.textContent = (filter ? "跨月事件" : monthLabel(state.historyMonth))+" · "+visibleReports.length+" 筆";
  els.historyList.replaceChildren();
  for (const report of visibleReports) {
    const reportIndex = reports.findIndex((item) => item.date === report.date);
    const snapshot = state.reportCache.get(report.date);
    const previousSnapshot = reportIndex >= 0 ? state.reportCache.get(reports[reportIndex + 1]?.date) : null;
    const position = report.date === state.currentDate ? state.retailPosition : null;
    const signals = buildHistorySignalState(snapshot, previousSnapshot, position);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    if (report.date === state.currentDate) button.classList.add("is-active");
    button.setAttribute("aria-label", `${report.date}｜${signals.map((signal) => signal.label).join("；")}。選擇此日期。`);
    const date = document.createElement("span");
    date.className = "history-date";
    date.textContent = filter ? report.date.slice(2).replaceAll("-","/") : report.date.slice(5).replace("-", "/");
    button.classList.toggle("event-result",!!filter);
    const copy = document.createElement("span");
    copy.className = "history-item-copy";
    copy.textContent = report.date === state.currentDate
      ? "正在檢視"
      : report.date === index.latestDate
        ? "最新快照"
        : "盤後快照";
    const tags = events.get(report.date);
    const labels = Object.values(tags);
    if (labels.length) {
      button.title = report.date+"｜"+labels.join("、");
      button.setAttribute("aria-label",button.getAttribute("aria-label")+labels.join("、"));
      copy.textContent = filter ? tags[filter] : labels[0]+(labels.length>1?" +"+(labels.length-1):"");
      copy.classList.add("event-name");
    }
    if (report.date===state.currentDate) button.setAttribute("aria-current","date");
    button.append(date, buildHistoryStateRail(snapshot, previousSnapshot, position), copy);
    button.addEventListener("click", () => selectReport(report.date));
    els.historyList.appendChild(button);
  }
}

function renderStatus(index) {
  els.statusLatestDate.textContent = index.latestDate ?? "—";
  els.statusGeneratedAt.textContent = formatTaipeiTime(index.generatedAt);

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const ok = index.latestDate === today;
  const waiting = state.priceDate > index.latestDate;
  els.statusToday.textContent = ok ? "今日籌碼已發布" : waiting
    ? (state.priceDate === today && now.toLocaleTimeString("en-GB", {timeZone:"Asia/Taipei"}) < "22:30:00"
      ? "籌碼預計 22:30 開始整理" : "行情已更新，籌碼待發布")
    : "最近一期已發布";
  els.statusToday.classList.toggle("is-good", ok);
  els.statusToday.classList.toggle("is-warn", waiting);
}

async function fetchJson(path, { timeoutMs = 0 } = {}) {
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(`${path}?t=${Date.now()}`, {
      cache: "no-store", ...(controller ? { signal: controller.signal } : {}),
    });
    if (!response.ok) throw new Error(`Failed to fetch ${path}`);
    return await response.json();
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

async function fetchReport(date, cache = state.reportCache) {
  if (cache.has(date)) return cache.get(date);
  const report = await fetchJson(`./data/reports/${date}.json`);
  if (report?.date !== date) throw new Error(`Report date mismatch: ${date}`);
  cache.set(date, report);
  return report;
}

async function loadResearchFramework() {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return null;
  try {
    // This file exists only in the local workspace. Public Pages deliberately
    // receives no source articles, notes, or full research framework.
    return await fetchJson("./.private/research-framework.json");
  } catch (_error) {
    return null;
  }
}

async function loadDeskViewOverrides({ required = false } = {}) {
  try {
    return await fetchJson("./data/reports/desk-view-overrides.json");
  } catch (error) {
    if (required) throw error;
    return {};
  }
}

async function loadHistoryReports(date, limit = 5, { index = state.index, cache = state.reportCache } = {}) {
  const dates = (index?.reports ?? []).map((item) => item.date);
  const start = dates.indexOf(date);
  if (start === -1) return [];
  const slice = dates.slice(start, start + limit);
  return Promise.all(slice.map((itemDate) => fetchReport(itemDate, cache)));
}

async function loadIndex({ refresh = false } = {}) {
  const revision = ++state.loadRevision;
  const cache = refresh ? new Map() : state.reportCache;
  const [framework, overrides, index, maintenance] = await Promise.all([
    loadResearchFramework(),
    loadDeskViewOverrides({ required: refresh }),
    fetchJson("./data/reports/index.json"),
    fetchJson("./data/market-maintenance.json", { timeoutMs: 5000 }).catch(() => null),
  ]);
  if (!index.latestDate || !Array.isArray(index.reports) || !index.reports.some((item) => item.date === index.latestDate)) {
    throw new Error("Report index is incomplete");
  }
  const dateFromQuery = new URLSearchParams(window.location.search).get("date");
  const preferred = refresh
    ? state.currentDate === state.index?.latestDate ? index.latestDate : state.currentDate
    : dateFromQuery;
  const date = index.reports?.some((item) => item.date === preferred) ? preferred : index.latestDate;
  // Stage refreshed history separately; failed or older requests cannot poison
  // the displayed snapshot or the new generation's cache.
  if (date) await loadHistoryReports(date, 46, { index, cache });
  if (revision !== state.loadRevision) return false;
  state.index = index;
  state.researchFramework = framework;
  state.deskViewOverrides = overrides;
  state.marketMaintenance = maintenance;
  state.reportCache = cache;
  if (date) await loadReport(date, refresh && date !== state.currentDate, { revision, index, cache });
  return revision === state.loadRevision;
}

async function loadReport(date, updateQuery = true, { revision = ++state.loadRevision, index = state.index, cache = state.reportCache } = {}) {
  const shouldAnimateSnapshot = state.currentDate !== null && state.currentDate !== date;
  if (shouldAnimateSnapshot) startSnapshotTransition();
  else cancelSnapshotTransition();

  try {
  const report = await fetchReport(date, cache);
  const historyReports = await loadHistoryReports(date, 46, { index, cache });
  if (revision !== state.loadRevision) return;
  const retailPosition = buildRetailPositionFromHistory(historyReports);
  state.retailPosition = retailPosition;
  const previousDate = historyReports.find((item) => item.date < date)?.date;
  const dashboardSections = withMarketMaintenance(report.dashboard.sections ?? [], date, state.marketMaintenance, previousDate).map((section) => {
    if (section.title !== "散戶") return section;
    return { ...section, retailPosition, microHistory: historyReports, microReview: state.deskViewOverrides?.[date] };
  });
  state.exitProof?.();
  state.currentDate = date;
  if (updateQuery) {
    const url = new URL(window.location.href);
    url.searchParams.set("date", date);
    window.history.replaceState({}, "", url);
  }

  renderHeroTitle(report.dashboard.title ?? date);
  els.heroSubtitle.textContent = report.dashboard.subtitle ?? "";
  els.dashboardSummary.textContent = report.dashboard.summary ?? "";
  els.downloadLink.href = report.xlsxHref ?? "#";
  els.downloadLink.textContent = `下載 ${date} Excel`;

  const strategy = renderStrategy(report, historyReports);
  const optionContour = buildOptionContourSnapshot(historyReports);
  buildMarketPulse(report, strategy, optionContour, retailPosition);
  buildDecisionFocus(report, strategy);
  const trendPanel = buildShortTrendPanel(historyReports);
  els.trendStripPanel.replaceChildren();
  els.trendStripPanel.hidden = !trendPanel;
  if (trendPanel) els.trendStripPanel.appendChild(trendPanel);
  renderScPressurePanel(buildScPressureSnapshot(historyReports));
  renderOptionContourPanel(optionContour);
  renderSections(els.dashboardSections, dashboardSections);
  renderSections(els.detailSections, report.detail.sections);
  renderOptionMatrices(report, historyReports);
  renderSignalLab(index.reports, date);
  renderStatus(state.index, state.currentDate);
  state.historyMonth = dateMonth(date);
  renderHistory(state.index);
  state.dailyChart?.sync(index, date);
  state.study?.reset(report, trendPanel);
  state.mountProof?.();
  if (shouldAnimateSnapshot) finishSnapshotTransition();
  } catch (error) {
    if (shouldAnimateSnapshot && revision === state.loadRevision) cancelSnapshotTransition();
    throw error;
  }
}

async function selectReport(date) {
  const revision = state.loadRevision + 1;
  state.failedDate = null;
  els.retryReportButton.hidden = true;
  els.refreshStatus.dataset.state = "loading";
  els.refreshStatus.textContent = `正在切換至 ${date}…`;
  try {
    await loadReport(date);
    if (revision !== state.loadRevision) return false;
    els.refreshStatus.dataset.state = "success";
    els.refreshStatus.textContent = `目前檢視 ${date}。`;
    return true;
  } catch (_error) {
    if (revision !== state.loadRevision) return false;
    state.failedDate = date;
    els.retryReportButton.hidden = false;
    els.refreshStatus.dataset.state = "error";
    els.refreshStatus.textContent = `${date} 載入失敗，保留原畫面；可重試此日期。`;
    return false;
  }
}

function startSnapshotTransition() {
  if (!els.content) return;
  if (state.snapshotTransitionTimer) window.clearTimeout(state.snapshotTransitionTimer);
  els.content.classList.remove("is-snapshot-entering");
  els.content.classList.add("is-snapshot-loading");
  els.content.setAttribute("aria-busy", "true");
  els.sidebar.classList.remove("is-snapshot-entering");
}

function finishSnapshotTransition() {
  if (!els.content) return;
  els.content.classList.remove("is-snapshot-loading", "is-snapshot-entering");
  els.content.setAttribute("aria-busy", "false");
  void els.content.offsetWidth;
  els.content.classList.add("is-snapshot-entering");
  els.sidebar.classList.add("is-snapshot-entering");
  state.snapshotTransitionTimer = window.setTimeout(() => {
    els.content.classList.remove("is-snapshot-entering");
    els.sidebar.classList.remove("is-snapshot-entering");
    state.snapshotTransitionTimer = null;
  }, 300);
}

function cancelSnapshotTransition() {
  if (state.snapshotTransitionTimer) window.clearTimeout(state.snapshotTransitionTimer);
  els.content?.classList.remove("is-snapshot-loading", "is-snapshot-entering");
  els.content?.setAttribute("aria-busy", "false");
  els.sidebar?.classList.remove("is-snapshot-entering");
  state.snapshotTransitionTimer = null;
}

function renderHeroQuote(report, outlook) {
  const close = document.querySelector("#heroClose");
  if (!close) return;
  const move = document.querySelector("#heroMove");
  const value = getReportCardValue(report, "加權指數");
  const change = getReportCardValue(report, "加權指數漲跌");
  const pct = getReportCardValue(report, "加權指數漲跌幅(%)");
  close.textContent = Number.isFinite(value) ? renderValue(value, "#,##0.00") : "—";
  move.textContent = Number.isFinite(change) ? formatSignedNumber(change, 2) +
    (Number.isFinite(pct) ? " (" + formatSignedNumber(pct, 2) + "%)" : "") : "";
  move.dataset.tone = change > 0 ? "bull" : change < 0 ? "bear" : "neutral";
  document.querySelector("#heroBias").textContent = outlook?.assessed
    ? (outlook.reviewType === "retrospective" ? "歷史重評 · " : "") + outlook.label + "｜" + outlook.qualifier
    : outlook.label;
}

function renderHeroTitle(title) {
  const normalizedTitle = String(title ?? "");
  const dateMatch = normalizedTitle.match(/^(.*?)(\d{4}-\d{2}-\d{2})$/);

  if (!dateMatch) {
    els.heroTitle.textContent = normalizedTitle;
    return;
  }

  const titleText = document.createElement("span");
  titleText.className = "hero-title-text";
  titleText.textContent = dateMatch[2] === state.index?.latestDate ? "最新籌碼" : "歷史快照";

  const dateText = document.createElement("span");
  dateText.className = "hero-title-date";
  dateText.textContent = dateMatch[2];

  els.heroTitle.replaceChildren(titleText, document.createTextNode(" "), dateText);
}

function bindTabs() {
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      returnToDesk.hidden = true;
      els.tabs.forEach((item) => item.classList.toggle("is-active", item === tab));
      const next = tab.dataset.tab;
      Object.entries(els.views).forEach(([name, view]) => {
        view.classList.toggle("is-active", name === next);
      });
      els.tabs.forEach((item) => item.setAttribute("aria-selected", String(item === tab)));
    });
  });
}

function setHistoryCollapsed(collapsed) {
  els.sidebar.classList.toggle("is-history-collapsed", collapsed);
  els.historyToggleButton.setAttribute("aria-expanded", String(!collapsed));
  els.historyToggleButton.textContent = collapsed ? "展開" : "收合";
}

async function refreshReports() {
  if (state.refreshing) return;
  state.refreshing = true;
  state.failedDate = null;
  els.retryReportButton.hidden = true;
  els.refreshButton.disabled = true;
  els.refreshButton.textContent = "更新中…";
  els.refreshButton.setAttribute("aria-busy", "true");
  els.refreshStatus.dataset.state = "loading";
  els.refreshStatus.textContent = "重新取得報告、歷史資料與解讀…";
  try {
    const updated = await loadIndex({ refresh: true });
    els.refreshStatus.dataset.state = updated ? "success" : "idle";
    els.refreshStatus.textContent = updated ? "已重新載入，包含同日更正。" : "已切換日期，請再次更新。";
  } catch (_error) {
    els.refreshStatus.dataset.state = "error";
    els.refreshStatus.textContent = "更新失敗，請檢查連線後重試；尚未取得完整新資料。";
  } finally {
    state.refreshing = false;
    els.refreshButton.disabled = false;
    els.refreshButton.textContent = "更新";
    els.refreshButton.setAttribute("aria-busy", "false");
  }
}

let checkingPublication = false;
async function checkPublication() {
  if (document.hidden || checkingPublication || !state.index || !state.currentDate ||
      state.refreshing || els.refreshStatus.dataset.state === "loading") return;
  const revision = state.loadRevision;
  checkingPublication = true;
  try {
    const [next, prices] = await Promise.all([
      fetchJson("./data/reports/index.json", {timeoutMs:5000}).catch(()=>null),
      fetchJson("./data/taiex-preview.json", {timeoutMs:5000}).catch(()=>null),
    ]);
    if (revision !== state.loadRevision || state.refreshing || document.hidden) return;
    if (next?.latestDate > state.index.latestDate) {
      await refreshReports();
    } else if (prices?.rows?.at?.(-1)?.date > (state.priceDate || state.index.latestDate)) {
      state.dailyChart?.appendPrices(prices);
    }
  } finally {
    checkingPublication = false;
  }
}

els.refreshButton.addEventListener("click", refreshReports);
window.setInterval(() => {
  if (!document.hidden && state.index) renderStatus(state.index);
  checkPublication();
}, 60000);
document.addEventListener("visibilitychange", checkPublication);
window.addEventListener("online", checkPublication);
els.retryReportButton.addEventListener("click", () => {
  if (state.failedDate) selectReport(state.failedDate);
});

document.querySelectorAll(".reader-launch").forEach(button => {
  button.onclick = () => {
    readingOrigin = state.currentDate;
    openReader(button);
  };
});
document.querySelector("#readerClose").onclick = closeReader;
reader.oncancel = event => {
  event.preventDefault();
  closeReader();
};
reader.onscroll = updateProgress;
document.querySelector("#readerSize").onclick = event => {
  const current = [...reader.querySelectorAll(".strategy-block")].find(block => block.getBoundingClientRect().bottom > 64);
  const before = current?.getBoundingClientRect().top;
  event.currentTarget.setAttribute("aria-pressed", reader.classList.toggle("large"));
  if (current && before < 64) reader.scrollTop += current.getBoundingClientRect().top - before;
  updateProgress();
};

bindTabs();
els.tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.classList.contains("is-active"))));
els.historyMonthFilter.addEventListener("change", () => {
  state.historyMonth = els.historyMonthFilter.value;
  renderHistory(state.index);
});

els.historyLatestButton.addEventListener("click", () => {
  const latestDate = state.index?.latestDate;
  if (!latestDate) return;
  state.historyMonth = dateMonth(latestDate);
  selectReport(latestDate);
});

els.historyToggleButton.addEventListener("click", () => {
  setHistoryCollapsed(!els.sidebar.classList.contains("is-history-collapsed"));
});

if (window.matchMedia("(max-width: 1024px)").matches) setHistoryCollapsed(true);

function showPriceDate(date, latestQuote = null) {
  state.priceDate=date;
  const price=document.querySelector("#priceDate");
  price.textContent=latestQuote ?? "—";
  price.hidden=!!date;
  const entry=document.querySelector("#priceSnapshot");
  const jump=document.querySelector("#priceJump");
  entry.hidden=jump.hidden=!date;
  if(date) {
    entry.textContent=date.slice(5).replace("-","/")+"　日 K｜籌碼待更新";
    jump.textContent=date+"　查看日 K";
    entry.onclick=jump.onclick=()=>{
      document.querySelector('[data-tab="dashboard"]').click();
      state.dailyChart.openPrice();
    };
  }
  if(state.index) renderStatus(state.index,state.currentDate);
}

function refineFigures() {
  document.querySelectorAll("#heroClose,.card-value,.market-pulse-cell > strong").forEach(el=>{
    const parts=el.textContent.split(/(\.\d+|%|仟元|(?<=\d)\s*(?:口|點|億元|張))/g);
    if(parts.length===1) return;
    el.replaceChildren(...parts.map((text,i)=>{
      if(i%2===0) return text;
      const span=document.createElement("span");
      span.className=text.startsWith(".")?"figure-decimal":"figure-unit";
      span.textContent=text;
      return span;
    }));
  });
}

function setupStudy() {
  const $ = selector => document.querySelector(selector);
  const rail = $("#focusRail"), focus = $("#decisionFocus"), pin = $("#pinFocus");
  const lens = $("#dateLens"), link = $("#linkDates");
  const baseline = $("#baseline"), past = $("#pastDate"), note = $("#compareNote");
  const emphasis = $("#emphasis"), filter = emphasis.querySelector("input");
  let dates = [], report, trend, track, locked, hovered, timer, version = 0, pinned = false;
  let cells = [], expanded = false;
  let comparedDate = null;
  const enabled = () => link.getAttribute("aria-pressed") === "true";

  function expand(value) {
    expanded = value;
    rail.querySelector("section").hidden = !value;
    pin.setAttribute("aria-expanded", String(value));
    pin.textContent = pinned ? "取消固定" : value ? "固定" : "展開";
  }
  function positionRail() {
    const rect = focus.getBoundingClientRect();
    const visible = rect.width && rect.bottom < 8;
    rail.hidden = !visible;
    if (!visible) return;
    rail.style.left = rect.left + "px";
    rail.style.width = rect.width + "px";
  }
  window.addEventListener("scroll", positionRail, {passive:true});
  window.addEventListener("resize", positionRail);
  new ResizeObserver(positionRail).observe(focus);
  pin.onclick = () => { pinned = !pinned; expand(pinned); };
  rail.onpointerenter = e => { if(e.pointerType==="mouse") expand(true); };
  rail.onpointerleave = () => { if(!pinned) expand(false); };
  $("#railDesk").onclick = () => {
    pinned=false;
    expand(false);
    focus.querySelector(".decision-focus-open").click();
  };

  function comparisonCells(source, sections) {
    const items = new Map();
    for (const section of sections) for (const card of section.cards) {
      items.set(section.title + "|" + card.label, card);
    }
    const value = label => getReportCardValue(source, label);
    const long = value("小台+微台等值多單"), short = value("小台+微台等值空單");
    const pulse = [
      ["加權指數",value("加權指數"),"#,##0.00","點"],
      ["期貨淨額",value("外資(大小台)期貨未平倉"),"#,##0","口"],
      ["BC−SC",value("外資(買)OP未平倉金額"),"#,##0","仟元"],
      ["多單占比",Number.isFinite(long)&&Number.isFinite(short)&&long+short>0 ? long/(long+short) : null,"0.0%",""],
    ];
    pulse.forEach(([label,value,numFmt,unit],i)=>items.set("pulse"+i,{label,value,numFmt,unit}));
    return items;
  }
  function values(source) {
    return comparisonCells(source, [
      ...withMarketMaintenance(source.dashboard.sections,source.date,state.marketMaintenance,dates[dates.indexOf(source.date)+1]),
      ...source.detail.sections,
    ]);
  }
  function dim() {
    for(const cell of cells) cell.classList.toggle("study-muted", filter.checked && cell.dataset.major==="false");
  }
  filter.onchange = dim;
  async function compare() {
    const ticket = ++version;
    const mode = baseline.value;
    comparedDate = null;
    updateContext();
    past.hidden = mode !== "custom";
    emphasis.hidden = true;
    note.textContent = "";
    for(const cell of cells) {
      cell.querySelector(".study-diff")?.remove();
      cell.classList.remove("study-muted");
      delete cell.dataset.major;
    }
    if(!mode) return;
    let date = mode==="custom" ? past.value : dates[Number(mode)];
    if(mode==="settle") date = dates.slice(1,46).find(d=>isSettlementReport(state.reportCache.get(d)));
    if(!date) {
      note.textContent = mode==="settle" ? "近期快照無前次結算標記" : "沒有足夠的過往快照";
      return;
    }
    note.textContent = "正在比對 " + date;
    try {
      const base = await fetchReport(date);
      if(ticket!==version) return;
      const prior = values(base), current = values(report);
      const span = dates.slice(0,dates.indexOf(date)+1);
      const settlement = span.some(d=>isSettlementReport(state.reportCache.get(d)));
      const uncertain = span.some(d=>!state.reportCache.has(d));
      const warning = settlement ? "含結算日，部位差可能含到期或換月。" : uncertain ? "部分日期未載入，無法排除換月影響。" : "";
      note.textContent = report.date + " − " + date + " ｜ " + warning + "聚焦門檻：相對基準變動達 10%（零轉非零亦標示），百分比及位階差達 5 個百分點。";
      emphasis.hidden = false;
      comparedDate = date;
      updateContext();
      for(const cell of cells) {
        const card = cell.studyCard;
        const key = card ? card.section+"|"+card.label : cell.dataset.pulse;
        const now = card ?? current.get(key), then = prior.get(key);
        if(!now || ["日期","結算日"].includes(now.label)) continue;
        const result = studyDifference(now,then);
        const line = document.createElement("div");
        line.className = "study-diff";
        const unit = now.unit ? " "+now.unit : "";
        const caption = card ? "" : now.label+" ";
        line.textContent = result ? caption + "基準 " + renderValue(then.value,then.numFmt) + unit + " ｜ Δ " + result.text + unit : "缺少可比資料";
        if(result) cell.dataset.major = String(result.important);
        cell.append(line);
      }
      dim();
    } catch {
      if(ticket===version) note.textContent = "基準資料讀取失敗，請重新選擇日期。";
    }
  }
  baseline.onchange = past.onchange = compare;

  function lensData(source) {
    const value = label => getReportCardValue(source,label,{detail:true});
    const bias = buildDirectionalOutlook(state.deskViewOverrides?.[source.date] ?? {},source.date);
    const fmt = (label,pattern="#,##0") => renderValue(value(label),pattern);
    const index = state.index.reports.findIndex(r=>r.date===source.date);
    const prev = state.reportCache.get(state.index.reports[index+1]?.date);
    const priorSP = getReportCardValue(prev,"外資SP口數",{detail:true});
    const sp = value("外資SP口數");
    const change = Number.isFinite(priorSP) && Number.isFinite(sp) ? "（日差 "+formatSignedNumber(sp-priorSP)+"）" : "";
    return ["加權 "+fmt("加權指數","#,##0.00"), "期貨 "+fmt("外資(大小台)期貨未平倉")+" 口",
      "BP "+fmt("外資BP金額")+" 仟元", "SP "+fmt("外資SP口數")+" 口"+change,
      "散戶多 "+fmt("小台+微台等值多單","#,##0.0")+" 等值口", bias.label].join(" ｜ ");
  }
  function updateContext(date = hovered ?? locked) {
    lens.hidden = !enabled() && !comparedDate;
    $("#stopLens").hidden = !enabled();
    $("#clearStudy").hidden = !comparedDate;
    if(lens.hidden) return;
    const parts = ["報表 " + report.date];
    if(enabled()) parts.push(date ? (date===locked?"鎖定 ":"預覽 ")+date : "聯動中");
    if(comparedDate) parts.push("基準 " + comparedDate);
    const heading = lens.querySelector("strong");
    const key = parts.join("|");
    if (heading.dataset.context !== key) {
      heading.dataset.context = key;
      heading.replaceChildren(...parts.map(text => {
        const item = document.createElement("span");
        item.textContent = text;
        return item;
      }));
    }
    if(!enabled()) lens.querySelector("div").textContent = "";
  }
  function displayCursor(date) {
    clearTimeout(timer);
    updateContext(date);
    trend?.studyAt(date);
    track?.studyAt(date);
    state.dailyChart?.studyAt(date);
    if(!enabled()) return;
    const info = lens.querySelector("div");
    if(!date) {info.textContent="移入 K 線、五日節點或散戶柱查看同日資料，點選鎖定，Esc 退出。";return;}
    if(!state.index.reports.some(entry=>entry.date===date)) {info.textContent="僅有行情，沒有對應籌碼快照";return;}
    const cached = state.reportCache.get(date);
    if(cached) { info.textContent=lensData(cached);return; }
    info.textContent="讀取該日籌碼…";
    timer=setTimeout(async()=>{
      const active=()=>enabled() && (hovered ?? locked)===date;
      try {
        const source = await fetchReport(date);
        if(active()) info.textContent=lensData(source);
      } catch { if(active()) info.textContent="無法讀取該日籌碼"; }
    },150);
  }
  function preview(date) {
    if(!enabled()) return;
    hovered = date;
    displayCursor(date ?? locked);
  }
  function lock(date) {
    if(!enabled()) return false;
    locked = locked===date ? null : date;
    preview(null);
    return true;
  }
  function toggle(value) {
    link.setAttribute("aria-pressed",String(value));
    const help=$(".tx-help");
    if(help) help.textContent=value ? "移動預覽 · 點選鎖定 · Esc 退出聯動" : "移動預覽 · 拖曳平移 · 點選切換報表";
    hovered=locked=null;
    displayCursor(null);
  }
  link.onclick=()=>toggle(!enabled());
  $("#stopLens").onclick=()=>toggle(false);
  $("#clearStudy").onclick=()=>{
    baseline.value="";
    filter.checked=false;
    compare();
  };
  document.addEventListener("keydown",event=>{
    if(event.key!=="Escape" || reader.open) return;
    if(enabled()) toggle(false);
    if(expanded) {pinned=false;expand(false);}
  });
  for(const type of ["pointerover","focusin","click"]) document.addEventListener(type,event=>{
    if(!enabled()) return;
    const node=event.target.closest("[data-study-date]");
    if(!node) return;
    if(type==="click") lock(node.dataset.studyDate);
    else preview(node.dataset.studyDate);
  });
  return { preview, lock, collapseFocus(){pinned=false;expand(false);}, get enabled(){return enabled();}, reset(source, panel) {
    refineFigures();
    report=source;
    trend=panel;
    track=$(".retail-history-track");
    dates=state.index.reports.map(r=>r.date).filter(d=>d<=source.date).sort().reverse();
    $(".study-tools").hidden=false;
    const chosen=past.value;
    past.replaceChildren(...dates.slice(1).map(d=>new Option(d,d)));
    if(dates.includes(chosen) && chosen!==source.date) past.value=chosen;
    else if(baseline.value==="custom") baseline.value="";
    cells=[...document.querySelectorAll(".card")].filter(cell=>cell.studyCard);
    document.querySelectorAll(".market-pulse-cell").forEach((cell,i)=>{cell.dataset.pulse="pulse"+i;cells.push(cell);});
    for(const node of [trend,track]) if(node) {
      node.onpointerleave=()=>preview(null);
      node.onfocusout=e=>{if(!node.contains(e.relatedTarget)) preview(null);};
    }
    toggle(false);
    rail.querySelector("time").textContent=source.date;
    rail.querySelector("strong").textContent=focus.querySelector(".decision-direction-label").textContent;
    const validation = focus.querySelector(".decision-focus-item:last-of-type p")?.textContent;
    const condition = rail.querySelector("small");
    condition.textContent = validation ? "驗證｜"+validation : "";
    condition.title = validation ?? "";
    rail.querySelector("section").replaceChildren(...Array.from(focus.querySelectorAll(".decision-focus-item"),item=>item.cloneNode(true)));
    positionRail();
    compare();
  }};
}

state.study = setupStudy();

const byId = id => document.getElementById(id);
byId("eventFilter").onchange = () => {
  if (!state.index) return;
  renderHistory(state.index);
  els.historyList.scrollTop = 0;
};
els.historyLatestButton.addEventListener("click",()=>{byId("eventFilter").value="";});

let readingBusy = false, readingOrigin;
function syncReadingDate() {
  const origin = byId("readerOrigin");
  origin.hidden = !readingOrigin || readingOrigin === state.currentDate;
  origin.disabled = readingBusy;
  origin.textContent = "回到 " + (readingOrigin ?? "");
  const dates = state.index.reports;
  const i = dates.findIndex(r=>r.date===state.currentDate);
  for(const [id,offset] of [["readOlder",1],["readNewer",-1]]) {
    const button = byId(id);
    const date = dates[i+offset]?.date;
    button.disabled = readingBusy || !date;
    button.title = date ? (offset>0?"前一交易日 ":"後一交易日 ")+date : "沒有相鄰的正式快照";
  }
  const review = state.deskViewOverrides?.[state.currentDate];
  const source = !review ? "當日專文未發布，顯示策略試算" : !review.blocks?.length ? "歷史重評摘要＋策略試算" : "當日判讀";
  byId("readerStatus").textContent = readingBusy ? "切換中…" : source+(i===0 && state.priceDate && state.priceDate>state.currentDate ? " · "+state.priceDate.slice(5)+" 僅行情" : "");
}

async function readAdjacent(offset) {
  if(readingBusy || !reader.open) return;
  const index = state.index.reports.findIndex(r=>r.date===state.currentDate);
  const date = offset === 0 ? readingOrigin : state.index.reports[index+offset]?.date;
  if(!date) return;
  readingBusy=true;
  syncReadingDate();
  const trigger=readerTrigger;
  const ok=await selectReport(date);
  readingBusy=false;
  if(ok) openReader(trigger);
  else if(reader.open) {
    syncReadingDate();
    byId("readerStatus").textContent=date+" 載入失敗，保留原文";
  }
}
byId("readOlder").onclick=()=>readAdjacent(1);
byId("readerOrigin").onclick=()=>readAdjacent(0);
byId("readNewer").onclick=()=>readAdjacent(-1);
reader.addEventListener("keydown", event=>{
  if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if(event.key==="ArrowLeft" || event.key==="ArrowRight") {
    event.preventDefault();
    readAdjacent(event.key==="ArrowLeft"?1:-1);
  }
});
function cancelReadingChange() {
  if(!readingBusy) return;
  state.loadRevision++;
  cancelSnapshotTransition();
  els.refreshStatus.textContent="";
}
reader.addEventListener("cancel",cancelReadingChange);
byId("readerClose").addEventListener("click",cancelReadingChange);

function setupProofGuide() {
  const topic = byId("researchTopic"), bar = byId("topicRail");
  const put = ["外資BP金額","外資BP口數","外資SP口數","外資SP金額"];
  const futures = "外資(大小台)期貨未平倉";
  const paths = {
    bp:[...put,"#optionContourPanel",futures,".retail-position-panel"],
    sp:["加權指數漲跌",...put.slice(1,3),"#optionContourPanel",futures,".retail-position-panel"],
    call:["外資BC金額","外資SC金額","#scPressurePanel","#optionContourPanel",futures,"加權指數漲跌"],
    retail:[".retail-position-panel","散戶看多","散戶看空","微台散戶看多","微台散戶看空",futures,"#optionContourPanel"],
  };
  const panels = {"#optionContourPanel":"CALL／PUT 輪廓","#scPressurePanel":"SC 壓力",".retail-position-panel":"散戶位階",
    ".strategy-decision-item:nth-child(2)":"最強支持",".strategy-decision-item:nth-child(3)":"主要風險",".strategy-decision-item:nth-child(4)":"失效條件"};
  let steps=[], cursor=0, original;
  function selectTab(name) {
    const button=document.querySelector('[data-tab="'+name+'"]');
    if(!button.classList.contains("is-active")) button.click();
  }
  function exit(restore=false) {
    if(!steps.length) return;
    document.body.classList.remove("proof-mode");
    for(const {node} of steps) node.classList.remove("proof-step","proof-current");
    steps=[];
    topic.value="";
    bar.hidden=true;
    if(restore) {
      selectTab(original.tab);
      window.scrollTo({top:original.y,behavior:"instant"});
      original.trigger.focus({preventScroll:true});
    }
  }
  state.exitProof=exit;
  function go(index) {
    if(!steps[index]) return;
    steps[cursor].node.classList.remove("proof-current");
    cursor=index;
    const {node,label}=steps[index];
    selectTab(node.closest("#detailView")?"detail":"dashboard");
    if (node.closest(".has-matrix")) setOptionLayout("cards");
    node.closest(".section-block")?.querySelector('.fold-cards[aria-expanded="false"]')?.click();
    node.classList.add("proof-current");
    const rows=state.index.reports;
    const i=rows.findIndex(r=>r.date===state.currentDate);
    const rank=bpLevel(rows,i);
    const events=timelineEvents(rows,i);
    const heading={
      bp: "BP 位階 "+(rank==null?"樣本不足":rank.toFixed(1)+"%"),
      sp: events.sp ?? (rows[i+1]?.timeline?"嚴格 SP 未成立":"SP 資料不足"),
      call: "CALL 壓力查核",
      retail: "散戶多空查核",
    }[topic.value];
    bar.querySelector("strong").textContent=state.currentDate+" · "+heading+" · "+(index+1)+"/"+steps.length+" ｜ "+label;
    byId("prevProof").disabled=index===0;
    byId("nextProof").disabled=index===steps.length-1;
    hideCardTooltip();
    node.scrollIntoView({block:"center",behavior:scrollBehavior()});
  }
  function start(key,trigger) {
    if(!key) return exit(true);
    if(!state.currentDate) return;
    exit();
    if(state.study.enabled) byId("stopLens").click();
    topic.value=key;
    original={tab:document.querySelector(".tab.is-active").dataset.tab,y:scrollY,trigger};
    const cards=[...document.querySelectorAll(".view .card")];
    for(const field of [...paths[key],...Object.keys(panels).slice(-3)]) {
      const node=panels[field] ? document.querySelector(field) : cards.find(card=>card.studyCard?.label===field);
      if(!node || node.hidden) continue;
      node.classList.add("proof-step");
      steps.push({node,label:panels[field]??field});
    }
    if(!steps.length) return;
    bar.hidden=false;
    document.body.classList.add("proof-mode");
    cursor=0;
    go(0);
    byId("nextProof").focus({preventScroll:true});
  }
  topic.onchange=()=>start(topic.value,topic);
  byId("prevProof").onclick=()=>go(cursor-1);
  byId("nextProof").onclick=()=>go(cursor+1);
  byId("exitProof").onclick=()=>exit(true);
  byId("linkDates").addEventListener("click",()=>exit());
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape" && !document.querySelector("dialog[open]")) exit(true);
  });
  return () => {
    topic.disabled=false;
    for(const [id,key] of [["optionContourPanel","bp"],["scPressurePanel","call"]]) {
      const parent=byId(id);
      if(parent.hidden) continue;
      const button=document.createElement("button");
      button.className="proof-launch";
      button.textContent=key==="bp"?"聚焦 BP 證據":"聚焦 CALL 證據";
      button.onclick=()=>start(key,button);
      parent.append(button);
    }
  };
}
state.mountProof=setupProofGuide();

import("./taiex.js?v=12").then(({ createChart }) => {
  state.dailyChart = createChart(document.querySelector("#taiex"), {
    fetchJson, selectReport, onPriceDate:showPriceDate,
    previewDate: date => state.study.preview(date),
    lockDate: date => state.study.lock(date),
    outlook: date => buildDirectionalOutlook(state.deskViewOverrides?.[date] ?? {}, date),
  });
  if (state.index && state.currentDate) state.dailyChart.sync(state.index, state.currentDate);
}).catch(error => console.warn("日線未載入", error));

const statusToggle = byId("toggleStatus");
statusToggle.onclick = () => {
  const open = statusToggle.getAttribute("aria-expanded") !== "true";
  statusToggle.setAttribute("aria-expanded", String(open));
  statusToggle.textContent = (open ? "收合" : "展開") + "發布資訊與下載";
};

function setupQuickNav() {
  const nav = byId("quickNav");
  const mobile = matchMedia("(max-width: 1024px)");
  const buttons = [...nav.querySelectorAll("button")];
  const targets = buttons.map(button => byId(button.dataset.jump));
  function update() {
    nav.hidden = !mobile.matches || !state.currentDate;
    if (nav.hidden) return;
    const line = Math.min(180, innerHeight * .3);
    const history = !els.sidebar.classList.contains("is-history-collapsed")
      && els.sidebar.getBoundingClientRect().bottom > line;
    let current = history ? "sidebar" : "heroTitle";
    if (!history) {
      for (const section of targets.slice(1,4)) {
        if (section.offsetHeight && section.getBoundingClientRect().top <= line) current = section.id;
      }
      if (byId("detailView").getBoundingClientRect().top <= line && byId("detailView").offsetHeight) current = "dashboardSections";
    }
    buttons.forEach((button,i) => {
      button.disabled = targets[i].hidden;
      if (current === button.dataset.jump) button.setAttribute("aria-current","location");
      else button.removeAttribute("aria-current");
    });
  }
  nav.onclick = event => {
    const id = event.target.dataset.jump;
    if (!id) return;
    hideCardTooltip();
    setHistoryCollapsed(id !== "sidebar");
    if (id !== "sidebar") document.querySelector('[data-tab="dashboard"]').click();
    const pin = byId("pinFocus");
    if (pin.getAttribute("aria-expanded") === "true") state.study.collapseFocus();
    const target = id === "heroTitle" ? document.querySelector(".hero") : byId(id);
    const longJump = Math.abs(target.getBoundingClientRect().top) > innerHeight * 1.5;
    target.scrollIntoView({block:"start",behavior:longJump ? "instant" : scrollBehavior()});
    update();
  };
  window.addEventListener("scroll",update,{passive:true});
  window.addEventListener("resize",update);
  const observer = new ResizeObserver(update);
  for (const node of [...targets,byId("detailView")]) observer.observe(node);
  new ResizeObserver(([entry])=>{
    document.documentElement.style.setProperty("--lens-height",entry.target.offsetHeight+"px");
  }).observe(byId("dateLens"));
}
setupQuickNav();
for (const button of document.querySelectorAll(".option-display button")) {
  button.onclick = () => setOptionLayout(button.dataset.layout);
}

loadIndex().catch((error) => {
  els.heroTitle.textContent = "資料載入失敗";
  els.heroSubtitle.textContent = error.message;
  els.heroSubtitle.closest("details").open = true;
});

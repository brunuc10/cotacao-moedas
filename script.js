/* ============================================================
   Cotação de Moedas — integração com API REST (AwesomeAPI)
   Técnicas demonstradas:
   - fetch + async/await consumindo API externa
   - tratamento de erro HTTP, timeout (AbortController) e retry
   - normalização dos dados (a API devolve números como string)
   - cache em memória + atualização automática periódica
   - conversão cruzada entre moedas via BRL
   - gráfico de linha em Canvas com dados históricos da API
   ============================================================ */
"use strict";

/* ---------- Configuração da integração ---------- */
const API_BASE = "https://economia.awesomeapi.com.br/json";
const CURRENCIES = [
  { code: "USD", name: "Dólar Americano", flag: "🇺🇸" },
  { code: "EUR", name: "Euro", flag: "🇪🇺" },
  { code: "GBP", name: "Libra Esterlina", flag: "🇬🇧" },
  { code: "BTC", name: "Bitcoin", flag: "₿" },
  { code: "ARS", name: "Peso Argentino", flag: "🇦🇷" },
  { code: "JPY", name: "Iene Japonês", flag: "🇯🇵" },
  { code: "CAD", name: "Dólar Canadense", flag: "🇨🇦" },
  { code: "AUD", name: "Dólar Australiano", flag: "🇦🇺" },
];
const REFRESH_MS = 60_000; // a API pública tem cache de 1 minuto

/* ---------- Estado ---------- */
const state = {
  quotes: {},        // { USD: { bid, ask, high, low, pctChange, ... } }
  history: [],       // série histórica da moeda do gráfico
  chartCurrency: "USD",
  lastUpdate: null,
};

/* ---------- Utilidades ---------- */
const $ = (s) => document.querySelector(s);
const brl = (v, digits = 2) =>
  v.toLocaleString("pt-BR", {
    style: "currency", currency: "BRL",
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
const num = (v, digits = 4) =>
  v.toLocaleString("pt-BR", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });

/* ---------- Camada de integração com a API ----------
   Toda a comunicação com o sistema externo fica isolada aqui:
   se a API mudar, só este bloco precisa ser alterado.        */
async function apiGet(path, { timeout = 8000, retries = 2 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`API respondeu HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        // espera crescente entre tentativas (backoff)
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

/** Busca a cotação atual de todas as moedas em UMA requisição. */
async function fetchQuotes() {
  const pairs = CURRENCIES.map((c) => `${c.code}-BRL`).join(",");
  const data = await apiGet(`/last/${pairs}`);
  // A API devolve { USDBRL: { bid: "5.43", ... }, EURBRL: {...} }
  // com números como string — normalizamos para número aqui.
  for (const { code } of CURRENCIES) {
    const raw = data[`${code}BRL`];
    if (!raw) continue;
    state.quotes[code] = {
      bid: parseFloat(raw.bid),
      ask: parseFloat(raw.ask),
      high: parseFloat(raw.high),
      low: parseFloat(raw.low),
      pctChange: parseFloat(raw.pctChange),
      createDate: raw.create_date,
    };
  }
  state.lastUpdate = new Date();
}

/** Busca o fechamento dos últimos 30 dias de uma moeda. */
async function fetchHistory(code) {
  const data = await apiGet(`/daily/${code}-BRL/30`);
  state.history = data
    .map((day) => ({
      date: new Date(Number(day.timestamp) * 1000),
      bid: parseFloat(day.bid),
    }))
    .filter((day) => Number.isFinite(day.bid))
    .reverse(); // API devolve do mais recente para o mais antigo
}

/* ---------- Renderização ---------- */
function changeBadge(pct) {
  const up = pct >= 0;
  return `<span class="change ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${num(Math.abs(pct), 2)}%</span>`;
}

function renderCards() {
  $("#quote-cards").innerHTML = CURRENCIES.filter((c) => state.quotes[c.code])
    .map((c) => {
      const q = state.quotes[c.code];
      return `
      <article class="card" data-currency="${c.code}" title="Ver histórico de ${c.code}">
        <p class="pair"><span>${c.flag} ${c.code}/BRL</span>${changeBadge(q.pctChange)}</p>
        <p class="price">${brl(q.bid, c.code === "BTC" ? 0 : 4)}</p>
        <p class="name">${c.name}</p>
      </article>`;
    })
    .join("");
  $("#updated-at").textContent = state.lastUpdate
    ? `Última atualização: ${state.lastUpdate.toLocaleTimeString("pt-BR")} · atualiza sozinho a cada minuto`
    : "";
}

function renderTable() {
  $("#quote-table").innerHTML = CURRENCIES.filter((c) => state.quotes[c.code])
    .map((c) => {
      const q = state.quotes[c.code];
      const digits = c.code === "BTC" ? 0 : 4;
      return `<tr>
        <td>${c.flag} <strong>${c.code}</strong> · ${c.name}</td>
        <td>${brl(q.bid, digits)}</td>
        <td>${brl(q.ask, digits)}</td>
        <td>${brl(q.high, digits)}</td>
        <td>${brl(q.low, digits)}</td>
        <td>${changeBadge(q.pctChange)}</td>
      </tr>`;
    })
    .join("");
}

/* Conversão cruzada: tudo passa pelo BRL.
   Ex.: 100 USD -> BRL (x bid USD) -> EUR (/ bid EUR) */
function rateInBrl(code) {
  return code === "BRL" ? 1 : state.quotes[code]?.bid;
}

function renderConversion() {
  const amount = parseFloat($("#amount").value) || 0;
  const from = $("#from-currency").value;
  const to = $("#to-currency").value;
  const fromRate = rateInBrl(from);
  const toRate = rateInBrl(to);
  if (!fromRate || !toRate) {
    $("#conversion-result").textContent = "—";
    return;
  }
  const converted = (amount * fromRate) / toRate;
  $("#conversion-result").textContent =
    converted.toLocaleString("pt-BR", {
      style: "currency", currency: to === "BTC" ? "BRL" : to,
      maximumFractionDigits: to === "BTC" ? 8 : 2,
    }) + (to === "BTC" ? " BTC" : "");
  $("#rate-info").textContent =
    `1 ${from} = ${num(fromRate / toRate, 6)} ${to} · cotação de compra da API`;
}

/* ---------- Gráfico histórico (Canvas) ---------- */
function drawChart() {
  const canvas = $("#history-chart");
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = Number(canvas.getAttribute("height"));
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);

  const points = state.history;
  if (points.length < 2) {
    $("#chart-info").textContent = "Histórico indisponível no momento.";
    return;
  }
  const values = points.map((p) => p.bid);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = { top: 16, bottom: 28, left: 8, right: 8 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const x = (i) => pad.left + (i / (points.length - 1)) * plotW;
  const y = (v) => pad.top + (1 - (v - min) / (max - min || 1)) * plotH;

  // área sob a linha
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(x(i), y(p.bid)) : ctx.moveTo(x(i), y(p.bid))));
  ctx.lineTo(x(points.length - 1), pad.top + plotH);
  ctx.lineTo(x(0), pad.top + plotH);
  ctx.closePath();
  const gradient = ctx.createLinearGradient(0, pad.top, 0, height);
  gradient.addColorStop(0, "rgba(56,189,248,.45)");
  gradient.addColorStop(1, "rgba(56,189,248,0)");
  ctx.fillStyle = gradient;
  ctx.fill();

  // linha
  const rising = values.at(-1) >= values[0];
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(x(i), y(p.bid)) : ctx.moveTo(x(i), y(p.bid))));
  ctx.strokeStyle = rising ? "#22c55e" : "#f87171";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // datas inicial/final
  ctx.fillStyle = "#93a4c4";
  ctx.font = "12px system-ui";
  ctx.textAlign = "left";
  ctx.fillText(points[0].date.toLocaleDateString("pt-BR"), pad.left, height - 8);
  ctx.textAlign = "right";
  ctx.fillText(points.at(-1).date.toLocaleDateString("pt-BR"), width - pad.right, height - 8);

  const variation = ((values.at(-1) / values[0]) - 1) * 100;
  $("#chart-info").textContent =
    `Últimos ${points.length} dias · mínima ${brl(min, 4)} · máxima ${brl(max, 4)} · ` +
    `variação no período ${variation >= 0 ? "+" : ""}${num(variation, 2)}%`;
}

/* ---------- Fluxo principal ---------- */
function setStatus(text, online) {
  const el = $("#api-status");
  el.textContent = text;
  el.className = `status ${online === null ? "" : online ? "online" : "offline"}`;
}

async function loadAll() {
  const button = $("#refresh");
  button.disabled = true;
  $("#error-alert").hidden = true;
  try {
    await fetchQuotes();
    setStatus("● API conectada", true);
    renderCards();
    renderTable();
    renderConversion();
    await fetchHistory(state.chartCurrency);
    drawChart();
  } catch (error) {
    console.error("Falha ao integrar com a API:", error);
    setStatus("● API indisponível", false);
    const alert = $("#error-alert");
    alert.textContent =
      "Não foi possível buscar as cotações agora. Verifique sua conexão e clique em Atualizar.";
    alert.hidden = false;
  } finally {
    button.disabled = false;
  }
}

async function loadHistory(code) {
  state.chartCurrency = code;
  $("#chart-pair").textContent = `${code}/BRL`;
  $("#chart-currency").value = code;
  try {
    await fetchHistory(code);
    drawChart();
  } catch {
    $("#chart-info").textContent = "Não foi possível carregar o histórico.";
  }
}

/* ---------- Inicialização e eventos ---------- */
function fillSelects() {
  const options = [
    { code: "BRL", name: "Real Brasileiro", flag: "🇧🇷" },
    ...CURRENCIES,
  ]
    .map((c) => `<option value="${c.code}">${c.flag} ${c.code} — ${c.name}</option>`)
    .join("");
  $("#from-currency").innerHTML = options;
  $("#to-currency").innerHTML = options;
  $("#from-currency").value = "USD";
  $("#to-currency").value = "BRL";
  $("#chart-currency").innerHTML = CURRENCIES.map(
    (c) => `<option value="${c.code}">${c.flag} ${c.code}</option>`
  ).join("");
}

fillSelects();
loadAll();
setInterval(loadAll, REFRESH_MS); // atualização automática

$("#refresh").addEventListener("click", loadAll);
["amount", "from-currency", "to-currency"].forEach((id) =>
  document.getElementById(id).addEventListener("input", renderConversion)
);
$("#swap").addEventListener("click", () => {
  const from = $("#from-currency");
  const to = $("#to-currency");
  [from.value, to.value] = [to.value, from.value];
  renderConversion();
});
$("#chart-currency").addEventListener("change", (e) => loadHistory(e.target.value));
$("#quote-cards").addEventListener("click", (e) => {
  const card = e.target.closest("[data-currency]");
  if (card) loadHistory(card.dataset.currency);
});
window.addEventListener("resize", drawChart);

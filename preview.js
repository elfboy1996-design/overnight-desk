/* Grok Bot Desk — PREVIEW restyle. Reads the same encrypted published
   state as the production app (pubcrypt / #d=). The secret is never displayed.
   ?example=1 loads labeled example data only. This file does not register a service worker. */
(function () {
  "use strict";
  const KEY = "desk_data_path";
  const POLL_S = 60, PUBLISH_MIN = 8;
  const BOTS = [
    { id: "scanner", name: "Scanner" }, { id: "analyst", name: "Analyst" },
    { id: "brain", name: "Brain" }, { id: "executor", name: "Executor" },
    { id: "risk", name: "Risk" }
  ];
  const LAYERS = ["Mint authority", "Freeze authority", "Dev wallet", "Top 10", "Liquidity", "Pool age", "Bundles", "Delegations"];
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EXAMPLE = /(?:^|[?&])example=1(?:&|$)/.test(location.search);

  const S = { state: null, activity: [], chart: [], orders: [], decisions: {}, coins: {},
              lastOk: null, error: null, retryAt: 0, loaded: false,
              ctl: { live: null, draft: null, dirty: false, msg: "", err: "", saving: false },
              seenClose: null, lastPnl: null, pnlHigh: null, gear5Until: 0, demoGear5: false };

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => [...(el || document).querySelectorAll(sel)];

  function dataPath() {
    if (EXAMPLE) return "";
    const m = String(location.hash || "").match(/(?:^#|&)d=([A-Za-z0-9_-]{20,128})/);
    if (m) {
      try { localStorage.setItem(KEY, m[1]); } catch (e) {}
      const r = String(location.hash).match(/(?:&)r=([a-z]+(?:\/[A-Za-z0-9]+)?)/);
      history.replaceState(null, "", location.pathname + location.search + (r ? "#/" + r[1] : ""));
      return m[1];
    }
    try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; }
  }
  const DP = dataPath();
  (function applyGoParam() {
    const m = String(location.search || "").match(/(?:^|[?&])go=([a-z]+)(?:&|$)/);
    if (m && !/#\//.test(location.hash || "")) {
      history.replaceState(null, "", location.pathname + location.search + "#/" + m[1]);
    }
  })();

  function dataBase() {
    let p = location.pathname || "/";
    p = p.replace(/preview\.html$/i, "");
    p = p.replace(/preview\/(?:index\.html)?$/i, "");
    p = p.replace(/\/preview\/?$/i, "/");
    if (!p.endsWith("/")) {
      const last = p.split("/").pop() || "";
      if (last.includes(".")) p = p.slice(0, p.length - last.length);
      else p += "/";
    }
    if (!p.endsWith("/")) p += "/";
    return p;
  }

  const enc = new TextEncoder();
  const SALT = enc.encode("overnight-desk/v1");
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const CRYPTO = (async () => {
    if (EXAMPLE || !DP || !(window.crypto && crypto.subtle)) throw new Error("no data link");
    const ikm = await crypto.subtle.importKey("raw", enc.encode(DP), "HKDF", false, ["deriveBits"]);
    const bits = (info, n) => crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: SALT, info: enc.encode(info) }, ikm, n * 8);
    const folder = hex(await bits("folder", 16));
    const nameKey = await crypto.subtle.importKey("raw", await bits("names", 32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const aesKey = await crypto.subtle.importKey("raw", await bits("aes-256-gcm", 32), "AES-GCM", false, ["decrypt"]);
    return { folder, nameKey, aesKey };
  })();
  CRYPTO.catch(() => {});
  const fileName = async (c, name) => hex(await crypto.subtle.sign("HMAC", c.nameKey, enc.encode(name))).slice(0, 32) + ".bin";
  async function getJSON(name) {
    const c = await CRYPTO;
    const url = new URL(dataBase() + "d/" + c.folder + "/" + (await fileName(c, name)), location.origin).toString() + "?t=" + Date.now();
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    const body = new Uint8Array(await r.arrayBuffer());
    let env;
    try {
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: body.slice(0, 12), additionalData: SALT }, c.aesKey, body.slice(12));
      env = JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { throw new Error("cannot decrypt the desk data (open the newest app link)"); }
    if (!env || env.p !== name) throw new Error("wrong data file");
    return env.v;
  }

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (v) => (v == null || !isFinite(v) ? "—" : (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const signedMoney = (v) => (v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const usdShort = (v) => {
    if (v == null || !isFinite(v)) return "—";
    const a = Math.abs(v), s = v < 0 ? "-$" : "$";
    if (a >= 1e9) return s + (a / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return s + (a / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return s + (a / 1e3).toFixed(1) + "K";
    return money(v);
  };
  const pct = (v, d = 2) => (v == null || !isFinite(v) ? null : (v >= 0 ? "+" : "") + v.toFixed(d) + "%");
  const tms = (iso) => (iso == null ? NaN : typeof iso === "number" ? (iso > 1e12 ? iso : iso * 1000) : Date.parse(iso));
  const hm = (iso) => { const t = tms(iso); return isFinite(t) ? new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—"; };
  const hms = (iso) => { const t = tms(iso); return isFinite(t) ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "—"; };
  const ago = (iso) => {
    const t = tms(iso); if (!isFinite(t)) return "—";
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago"; return Math.floor(s / 86400) + "d ago";
  };
  const hbAge = (sec) => {
    if (sec == null || !isFinite(sec)) return "—";
    if (sec < 60) return Math.round(sec) + "s";
    if (sec < 3600) return Math.floor(sec / 60) + "m";
    return Math.floor(sec / 3600) + "h";
  };
  function beatAge(st, bot) {
    const raw = st && st.bots && st.bots[bot] ? Number(st.bots[bot].heartbeat) : null;
    if (raw == null || !isFinite(raw)) return null;
    const pub = tms(st.updated_at);
    const extra = isFinite(pub) ? Math.max(0, (Date.now() - pub) / 1000) : 0;
    return raw + extra;
  }
  const shortMint = (m) => (m ? m.slice(0, 4) + "…" + m.slice(-4) : "");
  const coinName = (r) => (r && (r.symbol || (r.coin && r.coin.symbol))) || (r && r.title) || shortMint(r && r.mint) || "—";

  function parseUsd(s) {
    const m = String(s || "").match(/([+\-−])?\$\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)/);
    if (!m) return null;
    const n = Number(m[2].replace(/,/g, ""));
    return (m[1] === "-" || m[1] === "−") ? -n : n;
  }

  // ---------- example fixture (used only with ?example=1; clearly labeled in the UI) ----------
  function exampleData() {
    const nightStart = "2026-11-30T22:00:00-04:00";
    const start = 36;
    const eq = 40.18;
    const chart = [
      { ts: "2026-11-30T22:00:00-04:00", value: 36 },
      { ts: "2026-12-01T01:16:20-04:00", value: 31.68 },
      { ts: "2026-12-01T01:29:02-04:00", value: 36.16 },
      { ts: "2026-12-01T01:36:03-04:00", value: 42.83 },
      { ts: "2026-12-01T02:58:16-04:00", value: 40.41 },
      { ts: "2026-12-01T03:02:48-04:00", value: 41.97 },
      { ts: "2026-12-01T05:05:07-04:00", value: 36.93 },
      { ts: "2026-12-01T05:22:40-04:00", value: 40.18 },
      { ts: "2026-12-01T06:30:00-04:00", value: 40.18 }
    ];
    const activity = [
      { ts: "2026-12-01T05:22:40-04:00", kind: "stopped", mint: "DVDmint00000000000000000000000000000001", bot: "risk", title: "Stopped DVD", subtitle: "Risk · stop", value: "-$1.80 · -35.6%", symbol: "DVD" },
      { ts: "2026-12-01T05:05:07-04:00", kind: "bought", mint: "DVDmint00000000000000000000000000000001", bot: "executor", title: "Bought DVD", subtitle: "Executor · 05:05", value: "$5.04 · 12.0% of cash", symbol: "DVD" },
      { ts: "2026-12-01T03:02:48-04:00", kind: "stopped", mint: "PIGOmint0000000000000000000000000000001", bot: "risk", title: "Stopped PIGOGO", subtitle: "Risk · stop", value: "-$0.85 · -35.3%", symbol: "PIGOGO" },
      { ts: "2026-12-01T02:58:16-04:00", kind: "bought", mint: "PIGOmint0000000000000000000000000000001", bot: "executor", title: "Bought PIGOGO", subtitle: "Executor · 02:58", value: "$2.42 · 6.0% of cash", symbol: "PIGOGO" },
      { ts: "2026-12-01T01:36:03-04:00", kind: "sold", mint: "FOLDmint0000000000000000000000000000001", bot: "executor", title: "Sold FOLD", subtitle: "Executor · trail 30%", value: "+$6.83 · +158.1%", symbol: "FOLD" },
      { ts: "2026-12-01T01:29:02-04:00", kind: "sold", mint: "FOLDmint0000000000000000000000000000001", bot: "executor", title: "Sold FOLD", subtitle: "Executor · take profit 50%", value: "+$4.48", symbol: "FOLD" },
      { ts: "2026-12-01T01:16:20-04:00", kind: "bought", mint: "FOLDmint0000000000000000000000000000001", bot: "executor", title: "Bought FOLD", subtitle: "Executor · 01:16", value: "$4.32 · 12.0% of cash", symbol: "FOLD" },
      { ts: "2026-11-30T23:34:24-04:00", kind: "rejected", mint: "SHTmint00000000000000000000000000000001", bot: "analyst", title: "Rejected SHT", subtitle: "Analyst · layer 7 Bundles: insiders hold 5%", value: "Skipped", symbol: "SHT" }
    ];
    const st = {
      mode: "PAPER", balance: eq, cash: 40.18, free_cash: 40.18, start_cash: start,
      today_pct: 11.61, multiplier: 1.1161, night: "2026-11-30", night_started_at: nightStart,
      updated_at: "2026-12-01T06:30:25-04:00", positions: [], click_plan: "A",
      fomo_handle: "Grockykiller", profile_url: "https://fomo.family/@Grockykiller",
      signup_url: "https://fomo.family", telegram: { connected: true, bot: "@Grokillerbot" },
      settings: {}, controls: { api_url: "", values: { "controls.size_mode": "auto", "controls.pause_buys": false, "controls.go_big": false, "controls.go_big_pct": 15, "controls.size_usd": 0, "controls.size_pct": 0, "controls.max_open_positions": 0, "controls.max_loss_usd": 0, "brain.max_trades_night": 30, "risk.night_loss_stop_pct": 30 }, bounds: { min_ticket_usd: 2, max_position_pct: 25, max_ticket_usd: 50 }, cash: 40.18, equity: 40.18, free_cash: 40.18 },
      bots: { scanner: { heartbeat: 4.2 }, analyst: { heartbeat: 4.1 }, brain: { heartbeat: 3.8 }, executor: { heartbeat: 3.8 }, risk: { heartbeat: 3.9 } },
      cards: {
        scanner: { pools: 6, feed: [
          { mint: "FOLDmint0000000000000000000000000000001", symbol: "FOLD", verdict: "pass", reason: "traded", h1_change_pct: 158.1, ts: "2026-12-01T01:16:20-04:00" },
          { mint: "PIGOmint0000000000000000000000000000001", symbol: "PIGOGO", verdict: "pass", reason: "traded", h1_change_pct: -35.3, ts: "2026-12-01T02:58:16-04:00" },
          { mint: "DVDmint00000000000000000000000000000001", symbol: "DVD", verdict: "pass", reason: "traded", h1_change_pct: -35.6, ts: "2026-12-01T05:05:07-04:00" }
        ] },
        analyst: { taken_apart: 8, last: { mint: "DVDmint00000000000000000000000000000001", symbol: "DVD", score: 78, pass: true, reason: "passed layers" },
          strip: [ { n: 1, pass: 1 }, { n: 2, pass: 1 }, { n: 3, pass: 1 }, { n: 4, pass: 1 }, { n: 5, pass: 1 }, { n: 6, pass: 1 }, { n: 7, pass: 1 }, { n: 8, pass: 1 } ],
          min_score: 60, social: "off" },
        brain: { last: { mint: "DVDmint00000000000000000000000000000001", symbol: "DVD", size_usd: 5.04, pct_of_cash: 12, skipped: 0, reason: "full size" }, full_size_score: 80 },
        executor: { trades: 3, waiting: 0, dip_pct: 12, last: { mint: "DVDmint00000000000000000000000000000001", side: "sell", status: "done", reason: "stop", usd: 3.24 } },
        risk: { open: 0, stop_pct: 25, trail_pct: 30 }
      }
    };
    const coins = {
      "DVDmint00000000000000000000000000000001": {
        mint: "DVDmint00000000000000000000000000000001", symbol: "DVD", market_cap: 92000, liquidity_usd: 28000,
        candles: [{ ts: "2026-12-01T05:22:00-04:00", volume_m5: 4100 }],
        position: { closed_at: "2026-12-01T05:22:40-04:00", pnl_usd: -1.795, symbol: "DVD" },
        layers: st.cards.analyst.strip
      }
    };
    const risk = [
      { symbol: "FOLD", mint: "FOLDmint0000000000000000000000000000001", pnl_usd: 6.83, closed_at: "2026-12-01T01:36:03-04:00", size_usd: 4.32 },
      { symbol: "PIGOGO", mint: "PIGOmint0000000000000000000000000000001", pnl_usd: -0.85, closed_at: "2026-12-01T03:02:48-04:00", size_usd: 2.42 },
      { symbol: "DVD", mint: "DVDmint00000000000000000000000000000001", pnl_usd: -1.80, closed_at: "2026-12-01T05:22:40-04:00", size_usd: 5.04 }
    ];
    return { state: st, activity, chart, orders: [], decisions: { scanner: st.cards.scanner.feed, analyst: [], brain: [], executor: [], risk }, coins };
  }

  async function load() {
    if (EXAMPLE) {
      const ex = exampleData();
      S.state = ex.state; S.activity = ex.activity; S.chart = ex.chart; S.orders = ex.orders;
      S.decisions = ex.decisions; S.coins = ex.coins; S.lastOk = Date.now(); S.error = null; S.loaded = true;
      if (!S.ctl.dirty) S.ctl.live = ex.state.controls;
      maybeToast();
      render();
      return;
    }
    if (!DP) { render(); return; }
    try {
      const st = await getJSON("state.json");
      const [act, ch, ord] = await Promise.all([
        getJSON("activity.json").catch(() => null), getJSON("chart.json").catch(() => null), getJSON("orders.json").catch(() => null)]);
      const dec = {};
      await Promise.all(BOTS.map((b) => getJSON("bots/" + b.id + "/decisions.json").then((d) => (dec[b.id] = d.rows || [])).catch(() => (dec[b.id] = S.decisions[b.id] || []))));
      S.state = st; S.activity = (act && act.rows) || S.activity; S.chart = (ch && ch.points) || S.chart;
      S.orders = (ord && ord.rows) || S.orders; S.decisions = dec; S.lastOk = Date.now(); S.error = null; S.loaded = true;
      if (!S.ctl.dirty) S.ctl.live = st.controls || S.ctl.live;
      refreshControlsLive();
      const last = (st.cards && st.cards.analyst && st.cards.analyst.last && st.cards.analyst.last.mint) || (st.cards && st.cards.brain && st.cards.brain.last && st.cards.brain.last.mint);
      if (last && !S.coins[last]) loadCoin(last);
      maybeToast();
    } catch (e) {
      S.error = e; S.retryAt = Date.now() + POLL_S * 1000; S.loaded = S.loaded || false;
    }
    render();
  }
  async function loadCoin(mint) {
    if (EXAMPLE) return;
    try { S.coins[mint] = await getJSON("coin/" + mint + ".json"); }
    catch (e) { S.coins[mint] = { error: true }; }
    render();
  }

  function route() {
    const h = location.hash.replace(/^#\/?/, "");
    const [v, arg] = h.split("/");
    return { view: ["home", "bots", "activity", "controls", "account", "coin", "audit", "search"].includes(v) ? v : "home", arg };
  }
  const go = (path) => { location.hash = "#/" + path; };
  window.addEventListener("hashchange", () => { window.scrollTo(0, 0); render(); });

  function banner() {
    const el = $("#banner");
    if (EXAMPLE) { el.hidden = true; return; }
    const st = S.state;
    const last = st ? hm(st.updated_at) : "—";
    if (!DP) { el.hidden = true; return; }
    if (S.error) {
      const n = Math.max(0, Math.round((S.retryAt - Date.now()) / 1000));
      el.className = "banner error"; el.hidden = false;
      el.textContent = "Desk offline · retrying in " + n + "s · last update " + last;
      return;
    }
    if (st && Date.now() - tms(st.updated_at) > (PUBLISH_MIN * 2 + 2) * 60e3) {
      el.className = "banner stale"; el.hidden = false;
      el.textContent = "No new data since " + last + " (" + ago(st.updated_at) + "). The desk isn't publishing right now.";
      return;
    }
    el.hidden = true;
  }

  function header() {
    const st = S.state || {};
    const mode = (st.mode || "").toUpperCase();
    const live = mode === "LIVE";
    const paper = mode === "PAPER";
    $("#top").innerHTML = `
      <div class="hdr">
        <div class="brand">
          <img class="mascot" src="preview-assets/mascot-strawhat-256.png" alt="">
          <div>
            <div class="brand-name">GROK BOT</div>
            <div class="brand-sub">// OVERNIGHT DESK · SOLANA · FOMO <span class="preview-tag">· PREVIEW</span></div>
          </div>
        </div>
        <div class="hdr-right">
          <img class="jr" src="preview-assets/jolly-roger.svg" alt="">
          ${mode ? `<div class="mode-pill ${live ? "live" : paper ? "paper" : ""}"><span class="dot"></span>${esc(mode)}</div>` : ""}
        </div>
      </div>`;
  }

  function tickerHTML() {
    const rows = [];
    const seen = new Set();
    const add = (sym, chg) => {
      if (!sym || seen.has(sym)) return;
      if (chg == null || !isFinite(chg)) return;
      seen.add(sym);
      rows.push({ sym, chg });
    };
    ((S.decisions.scanner) || []).forEach((r) => add(r.symbol || coinName(r), r.h1_change_pct != null ? Number(r.h1_change_pct) : (r.scan && r.scan.h1_change_pct)));
    (((S.state || {}).cards || {}).scanner || {}).feed && S.state.cards.scanner.feed.forEach((r) => add(r.symbol || coinName(r), r.h1_change_pct));
    (S.activity || []).forEach((a) => {
      const chg = String(a.value || "").match(/([+\-−]\d+(?:\.\d+)?)%/);
      if (chg) add(a.symbol || coinName(a), Number(chg[1].replace("−", "-")));
    });
    const el = $("#ticker");
    if (!rows.length) { el.hidden = true; el.innerHTML = ""; return; }
    const bits = rows.map((r) => `<span>$${esc(r.sym)} <span class="${r.chg >= 0 ? "up" : "dn"}">${esc(pct(r.chg))}</span></span>`).join("");
    el.hidden = false;
    el.innerHTML = `<div class="ticker-track">${bits}${bits}</div>`;
  }

  function tradeStats() {
    const closed = [];
    ((S.decisions.risk) || []).forEach((p) => {
      if (p && p.closed_at && p.pnl_usd != null && isFinite(Number(p.pnl_usd))) {
        closed.push({ symbol: p.symbol || coinName(p), pnl: Number(p.pnl_usd), ts: p.closed_at });
      }
    });
    if (!closed.length) {
      (S.activity || []).filter((a) => a.kind === "sold" || a.kind === "stopped").forEach((a) => {
        const pnl = parseUsd(a.value);
        if (pnl != null) closed.push({ symbol: a.symbol || coinName(a), pnl, ts: a.ts });
      });
    }
    // prefer unique symbols last close
    const by = new Map();
    closed.forEach((c) => by.set(c.symbol + String(c.ts), c));
    const list = [...by.values()];
    const best = list.length ? list.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null;
    const worst = list.length ? list.reduce((a, b) => (b.pnl < a.pnl ? b : a)) : null;
    const wins = list.filter((c) => c.pnl > 0).length;
    const rate = list.length ? Math.round(wins / list.length * 100) : null;
    const trades = (S.state && S.state.cards && S.state.cards.executor && S.state.cards.executor.trades != null)
      ? S.state.cards.executor.trades
      : (S.activity || []).filter((a) => a.kind === "bought").length;
    const lastClose = list.length ? list.slice().sort((a, b) => tms(b.ts) - tms(a.ts))[0] : null;
    return { best, worst, rate, trades, lastClose, nClosed: list.length };
  }

  function pnlSinceLabel(st) {
    const t = tms(st.night_started_at);
    if (!isFinite(t)) return "PNL · SINCE 22:00";
    const d = new Date(t);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return "PNL · SINCE " + hh + ":" + mm;
  }

  function countUp(el, value, prefixUp) {
    const text = signedMoney(value);
    const cls = value > 0 ? "up" : value < 0 ? "dn" : "flat";
    el.className = "pnl " + cls;
    const paint = (v, label) => {
      el.className = "pnl " + (v > 0 ? "up" : v < 0 ? "dn" : "flat");
      el.innerHTML = (v < 0 ? '<span class="loss-ico" aria-hidden="true">▼</span> ' : "") + label;
    };
    if (reduced() || S.lastPnl == null || S.lastPnl === value) {
      paint(value, text);
      S.lastPnl = value;
      return;
    }
    const from = S.lastPnl;
    S.lastPnl = value;
    const t0 = performance.now(), dur = 700;
    function step(t) {
      const k = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      const cur = from + (value - from) * eased;
      paint(cur, signedMoney(cur));
      if (k < 1) requestAnimationFrame(step);
      else paint(value, text);
    }
    requestAnimationFrame(step);
  }

  function drawChart(canvas, points, start) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 360, h = canvas.clientHeight || 148;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pad = { l: 2, r: 2, t: 8, b: 8 };
    // faint grid
    ctx.strokeStyle = "rgba(160,110,70,0.35)"; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const y = pad.t + (h - pad.t - pad.b) * i / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    }
    if (!points || points.length < 2) return;
    const vals = points.map((p) => Number(p.value)).filter((v) => isFinite(v));
    if (!vals.length) return;
    if (start != null && isFinite(start)) vals.push(start);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (lo === hi) { lo -= 1; hi += 1; }
    const xs = points.map((p) => tms(p.ts)).filter(isFinite);
    const t0 = Math.min(...xs), t1 = Math.max(...xs) || t0 + 1;
    const xAt = (ts) => pad.l + (w - pad.l - pad.r) * ((tms(ts) - t0) / (t1 - t0 || 1));
    const yAt = (v) => pad.t + (h - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
    const last = Number(points[points.length - 1].value);
    const up = start == null ? last >= points[0].value : last >= start;
    const col = up ? "#1B7A45" : "#8A1024";
    ctx.beginPath();
    points.forEach((p, i) => {
      const x = xAt(p.ts), y = yAt(Number(p.value));
      if (i === 0) ctx.moveTo(x, y);
      else {
        const px = xAt(points[i - 1].ts), py = yAt(Number(points[i - 1].value));
        ctx.lineTo(x, py); ctx.lineTo(x, y); // step
      }
    });
    const lastX = xAt(points[points.length - 1].ts), lastY = yAt(last);
    ctx.lineTo(lastX, lastY);
    ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
    // fill
    ctx.lineTo(lastX, h - pad.b);
    ctx.lineTo(xAt(points[0].ts), h - pad.b);
    ctx.closePath();
    const grd = ctx.createLinearGradient(0, pad.t, 0, h);
    grd.addColorStop(0, up ? "rgba(27,122,69,0.28)" : "rgba(138,16,36,0.22)");
    grd.addColorStop(1, "rgba(27,122,69,0)");
    ctx.fillStyle = grd; ctx.fill();
  }

  function drawSpark(canvas, points) {
    if (!canvas || !points || points.length < 2) { if (canvas) { const c = canvas.getContext("2d"); c && c.clearRect(0, 0, canvas.width, canvas.height); } return; }
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 200, h = canvas.clientHeight || 40;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vals = points.map((p) => Number(p.value));
    let lo = Math.min(...vals), hi = Math.max(...vals); if (lo === hi) { lo -= 1; hi += 1; }
    ctx.beginPath();
    vals.forEach((v, i) => {
      const x = (w - 2) * i / (vals.length - 1) + 1;
      const y = 3 + (h - 6) * (1 - (v - lo) / (hi - lo));
      if (i === 0) ctx.moveTo(x, y); else {
        const px = (w - 2) * (i - 1) / (vals.length - 1) + 1;
        const py = 3 + (h - 6) * (1 - (vals[i - 1] - lo) / (hi - lo));
        ctx.lineTo(x, py); ctx.lineTo(x, y);
      }
    });
    ctx.strokeStyle = "#C41E3A"; ctx.lineWidth = 1.4; ctx.stroke();
  }

  function home() {
    const st = S.state;
    if (!st) return `<div class="sk" style="height:420px"></div>`;
    const pnl = (st.balance != null && st.start_cash != null) ? (Number(st.balance) - Number(st.start_cash)) : (st.today_pct != null && st.start_cash != null ? Number(st.start_cash) * Number(st.today_pct) / 100 : null);
    const stats = tradeStats();
    const openN = (st.positions || []).length;
    const mid = middleCard(st);
    const log = logCard();
    const ctlLink = ctlPaused()
      ? `<button class="ctl-banner pause home-ctl" data-go="controls">New buys are paused tonight · tap to resume</button>`
      : `<button class="row link-row home-ctl" data-go="controls"><div class="mid"><div class="t">Controls</div><div class="s">Trade size, nightly limits, pause buys</div></div><div class="v">›</div></button>`;
    const lossMark = (v) => (v < 0 ? `<span class="loss-ico" aria-hidden="true">▼</span> ` : "");
    const bestV = stats.best ? `<div class="v ${stats.best.pnl >= 0 ? "up" : "dn"}">${lossMark(stats.best.pnl)}${esc(stats.best.symbol)} ${signedMoney(stats.best.pnl)}</div>` : `<div class="v">—</div>`;
    const worstV = stats.worst ? `<div class="v ${stats.worst.pnl >= 0 ? "up" : "dn"}">${lossMark(stats.worst.pnl)}${esc(stats.worst.symbol)} ${signedMoney(stats.worst.pnl)}</div>` : `<div class="v">—</div>`;
    const rateV = stats.nClosed ? `<div class="v">${stats.rate}%</div>` : `<div class="v">—</div>`;
    const poster = stats.best ? `<article class="wanted">
        <img class="wanted-seal" src="preview-assets/jolly-roger.svg" alt="">
        <div class="wanted-k">WANTED</div>
        <div class="wanted-name">$${esc(stats.best.symbol)}</div>
        <div class="wanted-dead">BEST TRADE</div>
        <div class="wanted-bounty ${stats.best.pnl >= 0 ? "up" : "dn"}">${lossMark(stats.best.pnl)}${esc(signedMoney(stats.best.pnl))}</div>
        <div class="wanted-sub">BOUNTY · CLOSED P&amp;L</div>
      </article>` : "";
    const statsBlock = poster
      ? `<div class="stats4">
          <div class="stat"><div class="k">Worst</div>${worstV}</div>
          <div class="stat"><div class="k">Win rate</div>${rateV}</div>
          <div class="stat"><div class="k">Trades</div><div class="v">${stats.trades != null ? esc(String(stats.trades)) : "—"}</div></div>
        </div>`
      : `<div class="stats4">
          <div class="stat"><div class="k">Best trade</div>${bestV}</div>
          <div class="stat"><div class="k">Worst</div>${worstV}</div>
          <div class="stat"><div class="k">Win rate</div>${rateV}</div>
          <div class="stat"><div class="k">Trades</div><div class="v">${stats.trades != null ? esc(String(stats.trades)) : "—"}</div></div>
        </div>`;
    return `
      ${ctlLink}
      ${poster}
      <div class="card equity-card">
        <div class="card-h"><span>Equity</span><span>${st.updated_at ? ago(st.updated_at) : ""}</span></div>
        <div class="equity" id="equity">${money(st.balance)}</div>
        <div class="pnl-label">${esc(pnlSinceLabel(st))}</div>
        <div class="pnl flat" id="pnl">${pnl == null ? "—" : signedMoney(pnl)}</div>
        <div class="mini">
          ${st.cash != null ? `<div><div class="k">CASH</div><div class="v">${money(st.cash)}</div></div>` : ""}
          ${st.free_cash != null ? `<div><div class="k">FREE</div><div class="v">${money(st.free_cash)}</div></div>` : ""}
          <div><div class="k">OPEN</div><div class="v">${openN}</div></div>
        </div>
        <div class="mult-row">
          <div class="mult-box"><div class="k">MULT</div><div class="v">${st.multiplier != null ? Number(st.multiplier).toFixed(2) + "×" : "—"}</div></div>
          <canvas class="spark" id="spark" width="200" height="40"></canvas>
        </div>
        ${statsBlock}
        <div class="chart-wrap">
          <canvas id="eqchart"></canvas>
          ${(S.chart || []).length < 2 ? `<div class="chart-empty">${S.chart && S.chart.length ? "Not enough points yet" : "Waiting for equity points"}</div>` : ""}
        </div>
      </div>
      ${mid}
      ${log}`;
  }

  function middleCard(st) {
    const cards = st.cards || {};
    const lastA = (cards.analyst && cards.analyst.last) || null;
    const lastB = (cards.brain && cards.brain.last) || null;
    const mint = (lastA && lastA.mint) || (lastB && lastB.mint);
    const hb = hbAge(beatAge(st, "brain"));
    const mode = st.mode || "—";
    const head = `<div class="term-h">desk@phone:~/brain · <b>${esc(mode)}</b> · ${esc(hb)} ago</div>`;
    if (!mint) {
      return `<div class="card">${head}<div class="idle">No analyzed coin in this published run yet</div></div>`;
    }
    const coin = S.coins[mint] || {};
    const symbol = lastA && lastA.symbol || lastB && lastB.symbol || coin.symbol || coinName(lastA || lastB || coin);
    const initial = (symbol || "?").replace(/^\$/, "").slice(0, 1).toUpperCase();
    const pos = coin.position || ((st.positions || []).find((p) => p.mint === mint));
    let stamp = "", stampCls = "";
    if (pos && pos.closed_at) { stamp = "CLOSED"; stampCls = "closed"; }
    else if (lastA && lastA.pass === false) { stamp = "REJECTED"; stampCls = "no"; }
    else if (lastA && (lastA.pass === true || lastA.pass === 1)) { stamp = "ACCEPTED"; stampCls = "ok"; }
    else if (lastB && lastB.skipped) { stamp = "REJECTED"; stampCls = "no"; }
    const layers = (cards.analyst && cards.analyst.strip && cards.analyst.strip.length ? cards.analyst.strip : coin.layers) || [];
    const checks = layers.map((l) => {
      const name = LAYERS[(Number(l.n) || 1) - 1] || ("Layer " + l.n);
      const ok = l.pass === true || l.pass === 1 || l.pass === "1";
      const mark = ok ? "✓" : "✗";
      return `<div class="check ${ok ? "ok" : "no"}"><span>${esc(name)}${l.value ? " · " + esc(l.value) : ""}</span><span class="mark">${mark}</span></div>`;
    }).join("");
    const vol = (coin.candles && coin.candles.length) ? coin.candles[coin.candles.length - 1].volume_m5 : null;
    const metaBits = [];
    if (coin.market_cap != null) metaBits.push(`<div class="kv"><span class="k">MKT CAP</span><span class="v">${usdShort(coin.market_cap)}</span></div>`);
    if (vol != null) metaBits.push(`<div class="kv"><span class="k">VOL 5M</span><span class="v">${usdShort(vol)}</span></div>`);
    if (coin.liquidity_usd != null) metaBits.push(`<div class="kv"><span class="k">LIQ</span><span class="v">${usdShort(coin.liquidity_usd)}</span></div>`);
    if (lastB && lastB.size_usd != null && !lastB.skipped) metaBits.push(`<div class="kv"><span class="k">SIZE</span><span class="v">${money(lastB.size_usd)}${lastB.pct_of_cash != null ? " · " + lastB.pct_of_cash + "%" : ""}</span></div>`);
    return `<div class="card">${head}
      <div class="brain-grid">
        <div class="radar">
          <div class="rings"></div><div class="sweep"></div>
          <div class="core">${esc(initial)}</div>
          ${stamp ? `<div class="stamp ${stampCls}">${stamp}</div>` : ""}
        </div>
        <div class="coin-meta">
          <div class="sym">${esc(symbol)}</div>
          <div class="rows">${metaBits.join("") || ""}</div>
          <div class="checks">${checks}</div>
        </div>
      </div>
    </div>`;
  }

  function logCard() {
    const rows = (S.activity || []).slice().sort((a, b) => tms(a.ts) - tms(b.ts));
    if (!rows.length) {
      return `<div class="card log"><div class="card-h"><span>Log</span></div><div class="log-empty">No events in this published run yet</div></div>`;
    }
    const body = rows.map((a) => {
      const bot = (a.bot || "").toLowerCase();
      const kind = (a.kind || "").toLowerCase();
      const side = /bought|buy/.test(kind + (a.title || "")) ? "buy" : /sold|sell/.test(kind + (a.title || "")) ? "sell" : "";
      const details = [a.title, a.subtitle, a.value].filter(Boolean).join(" · ");
      return `<tr class="bot-${esc(bot)} ${side ? side : ""} kind-${esc(kind)}">
        <td>${esc(hms(a.ts))}</td>
        <td>${esc((a.bot || "—").toUpperCase())}</td>
        <td>${esc((a.symbol || coinName(a)).replace(/^\$/, ""))}</td>
        <td>${esc(details)}</td>
      </tr>`;
    }).join("");
    return `<div class="card log"><div class="card-h"><span>Log</span><span>${rows.length}</span></div>
      <div class="log-scroll" id="logscroll">
        <table class="log-table">
          <thead><tr><th>TIME</th><th>BOT</th><th>COIN</th><th>DETAILS</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </div>`;
  }

  function tapeBar() {
    const el = $("#tape");
    const stats = tradeStats();
    const last = stats.lastClose;
    if (!last) {
      // still show the bar if we have any state, with a waiting note
      if (!S.state) { el.hidden = true; document.body.classList.remove("has-tape"); return; }
      el.hidden = false; document.body.classList.add("has-tape");
      el.innerHTML = `<span class="prompt">&gt;_ Trade tape</span><span class="last">no close this run</span>`;
      return;
    }
    el.hidden = false; document.body.classList.add("has-tape");
    const cls = last.pnl >= 0 ? "up" : "dn";
    el.innerHTML = `<span class="prompt">&gt;_ Trade tape</span><span class="last ${cls}">$${esc(last.symbol)} ${signedMoney(last.pnl)} closed</span>`;
  }

  function armGear5() {
    S.gear5Until = Date.now() + 5200;
  }
  function applyGear5() {
    const on = Date.now() < (S.gear5Until || 0);
    document.body.classList.toggle("gear5", on);
    const card = document.querySelector(".equity-card");
    if (card) {
      card.classList.toggle("gear5", on);
      let b = card.querySelector(".g5-badge-inline");
      if (on && !b) {
        b = document.createElement("img");
        b.className = "g5-badge-inline";
        b.src = "preview-assets/gear5-badge-256.png";
        b.alt = "";
        card.appendChild(b);
      }
      if (!on && b) b.remove();
    }
  }
  function showCloseToast(last, gear5) {
    const el = $("#toast");
    if (!el || !last) return;
    const useG5 = !!(gear5 && last.pnl > 0);
    if (useG5) armGear5();
    el.hidden = false;
    el.className = "toast" + (useG5 ? " gear5" : last.pnl < 0 ? " dn" : "");
    const mark = last.pnl < 0 ? '<span class="loss-ico" aria-hidden="true">▼</span> ' : "";
    el.innerHTML = (useG5 ? `<img class="g5-badge" src="preview-assets/gear5-badge-256.png" alt=""><div class="g5-tag">GEAR 5</div>` : "") +
      `<div class="h">${mark}$${esc(last.symbol)} ${signedMoney(last.pnl)}</div>closed · in-app preview only, not a Telegram push`;
    setTimeout(() => { el.hidden = true; }, 4800);
    applyGear5();
    if (S._g5timer) clearTimeout(S._g5timer);
    S._g5timer = setTimeout(applyGear5, 5300);
  }
  function maybeToast() {
    const stats = tradeStats();
    const last = stats.lastClose;
    if (EXAMPLE && !S.demoGear5) {
      S.demoGear5 = true;
      if (last) S.seenClose = last.symbol + String(last.ts);
      const win = (stats.best && stats.best.pnl > 0) ? stats.best : (last && last.pnl > 0 ? last : null);
      if (win) showCloseToast(win, true);
      return;
    }
    if (!last) return;
    const id = last.symbol + String(last.ts);
    if (S.seenClose == null) { S.seenClose = id; return; }
    if (S.seenClose === id) return;
    S.seenClose = id;
    showCloseToast(last, last.pnl > 0);
  }
  function notePnlHigh(pnl) {
    if (pnl == null || !isFinite(pnl)) return;
    if (S.pnlHigh == null) { S.pnlHigh = pnl; return; }
    if (pnl > S.pnlHigh + 1e-9) { S.pnlHigh = pnl; armGear5(); }
    else S.pnlHigh = Math.max(S.pnlHigh, pnl);
  }

  function botsView() {
    const st = S.state;
    if (!st) return `<div class="sk" style="height:240px"></div>`;
    const rows = BOTS.map((b) => {
      const hb = beatAge(st, b.id);
      return `<div class="row bot-row"><div class="mid"><div class="t">${esc(b.name)}</div><div class="s">heartbeat</div></div><div class="hb">${esc(hbAge(hb))} ago</div></div>`;
    }).join("");
    return `<div class="section-h"><h2>Bots</h2></div><div class="note">Ages come from the last published state.</div><div class="list">${rows}</div>`;
  }

  function activityView() {
    const rows = (S.activity || []).slice().sort((a, b) => tms(b.ts) - tms(a.ts));
    if (!rows.length) return `<div class="section-h"><h2>Activity</h2></div><div class="empty">No activity in this published run yet</div>`;
    return `<div class="section-h"><h2>Activity</h2></div><div class="list">${rows.map((a) =>
      `<button class="row link-row" ${a.mint ? `data-go="coin/${esc(a.mint)}"` : ""}><div class="mid"><div class="t">${esc(a.title || a.kind)}</div><div class="s">${esc([hm(a.ts), a.subtitle, a.value].filter(Boolean).join(" · "))}</div></div></button>`
    ).join("")}</div>`;
  }

  function ctlPaused() {
    const v = ctlMerged();
    return !!(v["controls.pause_buys"]);
  }
  function ctlSnap() { return S.ctl.live || (S.state && S.state.controls) || {}; }
  function ctlMerged() {
    const snap = ctlSnap();
    const base = Object.assign({
      "controls.size_mode": "auto", "controls.size_usd": 0, "controls.size_pct": 0,
      "controls.max_open_positions": 0, "controls.max_loss_usd": 0, "controls.pause_buys": false,
      "controls.go_big": false, "controls.go_big_pct": 15,
      "brain.max_trades_night": 30, "risk.night_loss_stop_pct": 30
    }, snap.values || {});
    return Object.assign({}, base, S.ctl.draft || {});
  }
  function ctlApiUrl() {
    const u = (ctlSnap().api_url || (S.state && S.state.controls && S.state.controls.api_url) || "").replace(/\/$/, "");
    return u;
  }
  async function sha256hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", enc.encode(text || ""));
    return hex(buf);
  }
  async function deskSign(method, path, bodyStr) {
    if (!DP) throw new Error("no data link");
    const ts = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey("raw", enc.encode(DP), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const msg = ts + "\n" + method.toUpperCase() + "\n" + path + "\n" + (await sha256hex(bodyStr || ""));
    const sig = hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
    return { ts, sig };
  }
  async function controlsFetch(method, bodyObj) {
    const url = ctlApiUrl();
    if (!url) throw new Error("no-api");
    const path = "/api/controls";
    const bodyStr = bodyObj ? JSON.stringify(bodyObj) : "";
    const { ts, sig } = await deskSign(method, path, bodyStr);
    const r = await fetch(url + path, {
      method, cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Desk-Ts": ts, "X-Desk-Sig": sig },
      body: method === "POST" ? bodyStr : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.ok === false) throw new Error(data.error || ("HTTP " + r.status));
    return data;
  }
  async function refreshControlsLive() {
    if (EXAMPLE || !ctlApiUrl() || !DP) return;
    try {
      const data = await controlsFetch("GET");
      if (data && data.controls && !S.ctl.dirty) {
        S.ctl.live = data.controls;
        if (route().view === "controls") render();
      }
    } catch (e) { /* published snapshot is enough until they save */ }
  }
  function ctlReadForm() {
    const g = (id) => { const el = document.getElementById(id); return el ? el.value : ""; };
    const v = ctlMerged();
    const modeBtn = document.querySelector("[data-ctl-mode].on");
    const mode = (modeBtn && modeBtn.dataset.ctlMode) || v["controls.size_mode"];
    const num = (id, fallback) => { const n = Number(g(id)); return isFinite(n) ? n : fallback; };
    const on = (id) => { const el = document.getElementById(id); return !!(el && el.classList.contains("on")); };
    return {
      "controls.size_mode": mode || v["controls.size_mode"],
      "controls.size_usd": num("ctl-size-usd", Number(v["controls.size_usd"]) || 0),
      "controls.size_pct": num("ctl-size-pct", Number(v["controls.size_pct"]) || 0),
      "controls.max_open_positions": Math.round(num("ctl-max-open", Number(v["controls.max_open_positions"]) || 0)),
      "controls.max_loss_usd": num("ctl-max-loss", Number(v["controls.max_loss_usd"]) || 0),
      "controls.go_big": on("ctl-gobig"),
      "controls.go_big_pct": num("ctl-gobig-pct", Number(v["controls.go_big_pct"]) || 0),
      "brain.max_trades_night": Math.round(num("ctl-max-trades", Number(v["brain.max_trades_night"]) || 0)),
      "risk.night_loss_stop_pct": num("ctl-loss-pct", Number(v["risk.night_loss_stop_pct"]) || 0)
    };
  }
  async function ctlSave(changes, immediate) {
    S.ctl.err = ""; S.ctl.msg = ""; S.ctl.saving = true;
    if (route().view === "controls" && immediate) render();
    try {
      const data = await controlsFetch("POST", changes);
      S.ctl.live = data.controls || S.ctl.live;
      S.ctl.draft = null; S.ctl.dirty = false;
      S.ctl.msg = data.summary || "Controls saved. They apply to the next buy.";
      if (S.state && data.controls) S.state.controls = data.controls;
    } catch (e) {
      if (String(e.message || e) === "no-api") {
        S.ctl.err = "The desk API URL is not set yet, so this phone cannot save. In Telegram: pause buys / resume buys, or set size mode to fixed.";
      } else {
        S.ctl.err = String(e.message || e);
      }
    }
    S.ctl.saving = false;
    if (route().view === "controls") render();
  }
  function controlsView() {
    const st = S.state;
    if (!st && !EXAMPLE) return `<div class="sk" style="height:300px;margin-top:10px"></div>`;
    const v = ctlMerged();
    const snap = ctlSnap();
    const b = snap.bounds || {};
    const lo = (b.min_ticket_usd != null) ? b.min_ticket_usd : 2;
    const mp = (b.max_position_pct != null) ? b.max_position_pct : 25;
    const ticket = (b.max_ticket_usd != null) ? b.max_ticket_usd : 50;
    const cash = snap.cash != null ? snap.cash : (st && st.cash);
    const eq = snap.equity != null ? snap.equity : (st && st.balance);
    const capUsd = (eq != null && isFinite(eq)) ? eq * mp / 100 : null;
    const mode = v["controls.size_mode"] || "auto";
    const paused = !!v["controls.pause_buys"];
    const gobig = !!v["controls.go_big"];
    const api = ctlApiUrl();
    const msg = S.ctl.msg ? `<div class="ctl-banner ok">${esc(S.ctl.msg)}</div>` : "";
    const err = S.ctl.err ? `<div class="ctl-banner err">${esc(S.ctl.err)}</div>` : "";
    const needApi = !api && !EXAMPLE ? `<div class="ctl-banner warn">Saving from this phone needs the desk API URL. Until then, Telegram still works.</div>` : "";
    const last = snap.last_change && snap.last_change.ts ? `<div class="ctl-note">Last change ${hm(snap.last_change.ts)}</div>` : "";
    return `<div class="section-h"><h2>Controls</h2></div>
      <div class="note">These apply to the next buy, never mid-order. Open positions keep their stops. LIVE is not switched from here — only by typing LIVE in the Grok Bot chat.</div>
      ${needApi}${msg}${err}
      <div class="list" style="margin-top:12px">
        <div class="row"><div class="mid"><div class="t">${paused ? "New buys paused tonight" : "New buys are on"}</div><div class="s">Does not sell anything that is already open</div></div>
          <button type="button" id="ctl-pause" class="switch ${paused ? "on" : ""}" data-ctl-pause aria-pressed="${paused}" aria-label="Pause new buys tonight"></button></div>
      </div>
      <div class="group-h">Trade size</div>
      <div class="seg" id="ctl-form-mode">
        <button type="button" data-ctl-mode="auto" class="${mode === "auto" ? "on" : ""}">Auto</button>
        <button type="button" data-ctl-mode="fixed" class="${mode === "fixed" ? "on" : ""}">Fixed $</button>
        <button type="button" data-ctl-mode="percent" class="${mode === "percent" ? "on" : ""}">% of cash</button>
      </div>
      <div class="note" style="margin:8px 4px 0">${mode === "auto" ? "Brain sizes each trade as usual (risk formula, then caps)." : mode === "fixed" ? "Every next buy uses this dollar amount, after caps." : "Every next buy uses this share of free cash, after caps."}</div>
      <div class="list" id="ctl-form" style="margin-top:10px">
        <div class="ctl-field" ${mode === "fixed" ? "" : "hidden"}>
          <label>Amount<span class="hint">Never under ${money(lo)}, never over ${mp}% of the account${capUsd != null ? " (" + money(capUsd) + " now)" : ""} or the ${money(ticket)} ticket cap</span></label>
          <input id="ctl-size-usd" type="number" inputmode="decimal" min="${lo}" step="0.01" value="${esc(v["controls.size_usd"] || lo)}" aria-label="Fixed dollar size">
          <span class="ctl-suffix">$</span>
        </div>
        <div class="ctl-field" ${mode === "percent" ? "" : "hidden"}>
          <label>Percent of free cash<span class="hint">Capped at ${mp}% · free cash ${money(snap.free_cash != null ? snap.free_cash : (st && st.free_cash))}</span></label>
          <input id="ctl-size-pct" type="number" inputmode="decimal" min="0" max="${mp}" step="0.1" value="${esc(v["controls.size_pct"] || 0)}" aria-label="Percent of cash">
          <span class="ctl-suffix">%</span>
        </div>
        ${mode === "auto" ? `<div class="set"><div class="set-d">Cash ${money(cash)} · max position ${mp}%${capUsd != null ? " = " + money(capUsd) : ""} · ticket cap ${money(ticket)} · FOMO minimum ${money(lo)}</div></div>` : ""}
      </div>
      <div class="group-h">Tonight</div>
      <div class="list">
        <div class="ctl-field"><label>Max trades<span class="hint">Stop new buys after this many fills tonight</span></label>
          <input id="ctl-max-trades" type="number" inputmode="numeric" min="0" max="500" step="1" value="${esc(v["brain.max_trades_night"])}" aria-label="Max trades tonight"></div>
        <div class="ctl-field"><label>Max loss in dollars<span class="hint">0 = off. The ${v["risk.night_loss_stop_pct"]}% night-loss stop still applies.</span></label>
          <input id="ctl-max-loss" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(v["controls.max_loss_usd"])}" aria-label="Max loss in dollars">
          <span class="ctl-suffix">$</span></div>
        <div class="ctl-field"><label>Max loss percent<span class="hint">Stop new buys when the account is down this much tonight</span></label>
          <input id="ctl-loss-pct" type="number" inputmode="decimal" min="1" max="100" step="1" value="${esc(v["risk.night_loss_stop_pct"])}" aria-label="Max loss percent">
          <span class="ctl-suffix">%</span></div>
        <div class="ctl-field"><label>Max open positions<span class="hint">0 = no extra cap. Pending buys count toward the limit.</span></label>
          <input id="ctl-max-open" type="number" inputmode="numeric" min="0" max="30" step="1" value="${esc(v["controls.max_open_positions"])}" aria-label="Max open positions"></div>
      </div>
      <div class="group-h">Go big · optional, off by default</div>
      <div class="list wrap">
        <div class="row"><div class="mid"><div class="t">Allow a larger slice</div><div class="s">A capped share of the account may take a larger next buy. Hard caps still apply.</div></div>
          <button type="button" id="ctl-gobig" class="switch ${gobig ? "on" : ""}" data-ctl-gobig aria-pressed="${gobig}" aria-label="Go big"></button></div>
        <div class="ctl-field" ${gobig ? "" : "hidden"}>
          <label>Go-big slice<span class="hint">Percent of the account, capped at ${mp}%</span></label>
          <input id="ctl-gobig-pct" type="number" inputmode="decimal" min="0" max="${mp}" step="0.1" value="${esc(v["controls.go_big_pct"])}" aria-label="Go-big percent">
          <span class="ctl-suffix">%</span>
        </div>
      </div>
      <button type="button" class="btn primary wide ctl-save" data-ctl-save ${S.ctl.saving ? "disabled" : ""}>${S.ctl.saving ? "Saving…" : "Save controls"}</button>
      ${last}
      <div class="ctl-note">A change never resizes an order already on the way, and never touches Withdraw, Deposit, the session, or LIVE.</div>`;
  }

  const GROUPS = ["scanner", "analyst", "social", "brain", "executor", "risk", "desk"];
  const fmtNum = (v) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))) : v === true ? "on" : v === false ? "off" : String(v ?? "—"));
  function account() {
    const st = S.state;
    if (!st) return `<div class="sk" style="height:300px"></div>`;
    const set = st.settings || {};
    const groups = GROUPS.map((g) => {
      const keys = Object.keys(set).filter((k) => k.startsWith(g + "."));
      if (!keys.length) return "";
      return `<div class="group-h">${g[0].toUpperCase() + g.slice(1)}${g === "social" ? " · off in this build" : ""}</div><div class="list">${keys.map((k) => {
        const s = set[k], name = k.split(".")[1].replace(/_/g, " ");
        const numeric = (s.kind === "float" || s.kind === "int") && s.lo != null;
        const changed = s.default != null && String(s.value) !== String(s.default) && Number(s.value) !== Number(s.default);
        const meta = [numeric ? `${fmtNum(s.lo)} to ${fmtNum(s.hi)}` : "", changed ? `default ${esc(s.default)}` : "", s.locked ? "Grok Bot chat only" : ""].filter(Boolean).join(" · ");
        return `<div class="set"><div class="k"><span>${esc(name)}</span><b>${esc(fmtNum(s.value))}</b></div>
          ${s.desc ? `<div class="set-d">${esc(s.desc)}</div>` : ""}
          ${numeric ? `<input type="range" min="${s.lo}" max="${s.hi}" step="${s.kind === "int" ? 1 : "any"}" value="${esc(s.value)}" disabled aria-label="${esc(name)}">` : ""}
          ${meta ? `<div class="set-m">${meta}</div>` : ""}</div>`;
      }).join("")}</div>`;
    }).join("");
    const tgOff = st.telegram && typeof st.telegram === "object" && st.telegram.connected === false;
    return `<div class="section-h"><h2>Account</h2></div>
      <div class="note">LIVE needs a full PAPER night, Step 15, and you typing LIVE in chat. Not a button on this phone.</div>
      <div class="group-h">Controls</div>
      <div class="list"><button class="row link-row" data-go="controls"><div class="mid"><div class="t">Trade size and nightly limits</div><div class="s">${ctlPaused() ? "New buys are paused tonight" : "Set size, max trades, max loss, pause buys"}</div></div><div class="v">›</div></button></div>
      <div class="group-h">Cash</div>
      <div class="list"><div class="row"><div class="mid"><div class="t">${money(st.cash)}</div><div class="s">${esc(st.mode || "")} · free ${money(st.free_cash)} · started at ${money(st.start_cash)}</div></div></div></div>
      <div class="group-h">FOMO</div>
      <div class="list">
        ${st.profile_url ? `<a class="row link-row" href="${esc(st.profile_url)}" target="_blank" rel="noopener noreferrer"><div class="mid"><div class="t">Your FOMO profile</div><div class="s">@${esc(st.fomo_handle || "")}</div></div><div class="v">↗</div></a>` : ""}
        ${st.signup_url ? `<button class="row link-row" data-invite><div class="mid"><div class="t">Invite a friend</div><div class="s" id="invite-s">Share your FOMO invite link</div></div><div class="v">⤴</div></button>` : ""}
      </div>
      <div class="group-h">Pushes</div>
      <div class="list wrap">
        ${tgOff
          ? `<div class="row"><div class="mid"><div class="t">Telegram</div><div class="s">Not connected right now. Pushes come through Telegram, not this preview toast.</div></div><span class="pill grey">off</span></div>`
          : `<a class="row link-row" href="https://t.me/Grokillerbot" target="_blank" rel="noopener noreferrer"><div class="mid"><div class="t">Telegram</div><div class="s">${esc((st.telegram && st.telegram.bot) || "@Grokillerbot")} · real trade alerts stay here, not in the in-app toast</div></div><span class="pill green">on</span></a>`}
      </div>
      ${groups}
      <div class="note" style="margin:18px 4px">Last update ${hm(st.updated_at)} · ${esc(st.night || "")}</div>`;
  }

  function knownCoins() {
    const m = new Map();
    const add = (r) => { if (r && r.mint && !m.has(r.mint)) m.set(r.mint, { mint: r.mint, symbol: r.symbol || null, title: r.title || "" }); };
    S.activity.forEach(add); Object.values(S.decisions).forEach((rows) => (rows || []).forEach(add)); ((S.state || {}).positions || []).forEach(add);
    return [...m.values()];
  }
  function search() {
    return `<button class="back" data-back>‹ Back</button><input class="search-in" id="q" placeholder="Name, symbol or mint" autocomplete="off" autocapitalize="off" spellcheck="false"><div class="list" id="results"></div>`;
  }
  function searchResults(q) {
    q = (q || "").trim().toLowerCase();
    const res = knownCoins().filter((c) => !q || c.mint.toLowerCase().includes(q) || (c.symbol || "").toLowerCase().includes(q) || (c.title || "").toLowerCase().includes(q));
    const box = $("#results"); if (!box) return;
    box.innerHTML = res.slice(0, 40).map((c) => `<button class="row" data-go="coin/${esc(c.mint)}"><div class="mid"><div class="t">${esc(c.symbol || shortMint(c.mint))}</div><div class="s">${esc(c.mint)}</div></div></button>`).join("")
      || `<div class="empty">${q ? "No coin tonight matches" : "No coins tonight yet"}</div>`;
  }
  function coinView(mint) {
    if (!mint) return `<button class="back" data-back>‹ Back</button><div class="empty">No coin</div>`;
    if (!S.coins[mint] && !EXAMPLE) loadCoin(mint);
    const c = S.coins[mint];
    if (!c) return `<button class="back" data-back>‹ Back</button><div class="sk" style="height:200px"></div>`;
    if (c.error) return `<button class="back" data-back>‹ Back</button><div class="empty">No published coin file for this mint in this run.</div>`;
    return `<button class="back" data-back>‹ Back</button>
      <div class="card"><div class="sym" style="font-size:22px;font-weight:700">${esc(c.symbol || shortMint(mint))}</div>
      ${c.market_cap != null ? `<div class="kv"><span class="k">MKT CAP</span><span class="v">${usdShort(c.market_cap)}</span></div>` : ""}
      ${c.liquidity_usd != null ? `<div class="kv"><span class="k">LIQ</span><span class="v">${usdShort(c.liquidity_usd)}</span></div>` : ""}
      ${c.link ? `<a class="btn" href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">Open on FOMO</a>` : ""}
      </div>`;
  }

  function render() {
    const r = route();
    $$(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === r.view));
    $("#tabbar").hidden = ["coin", "audit", "search"].includes(r.view);
    $("#example-banner").hidden = !EXAMPLE;
    header();
    tickerHTML();
    if (!EXAMPLE && !DP) {
      $("#banner").hidden = true;
      $("#view").innerHTML = `<div class="onboard"><h1>Grok Bot Desk</h1><p>Open your usual private app link, then change the path from the current page to preview.html (keep the same #d= fragment). If you have already opened the usual app on this phone, just open preview.html — the saved link is reused and is never shown.</p></div>`;
      $("#tape").hidden = true; document.body.classList.remove("has-tape");
      return;
    }
    banner();
    const v = $("#view");
    const keepScroll = window.scrollY;
    if (r.view === "home") v.innerHTML = home();
    else if (r.view === "bots") v.innerHTML = botsView();
    else if (r.view === "activity") v.innerHTML = activityView();
    else if (r.view === "controls") {
      if (!(S.ctl.dirty && v.querySelector && v.querySelector("#ctl-form"))) v.innerHTML = controlsView();
    }
    else if (r.view === "account") v.innerHTML = account();
    else if (r.view === "coin") v.innerHTML = coinView(r.arg);
    else if (r.view === "search") { if (!$("#q")) { v.innerHTML = search(); searchResults(""); const q = $("#q"); if (q) q.addEventListener("input", (e) => searchResults(e.target.value)); } return; }
    window.scrollTo(0, keepScroll);
    if (r.view === "home" && S.state) {
      const pnl = (S.state.balance != null && S.state.start_cash != null) ? (Number(S.state.balance) - Number(S.state.start_cash)) : null;
      notePnlHigh(pnl);
      const el = $("#pnl");
      if (el && pnl != null) countUp(el, pnl);
      drawChart($("#eqchart"), S.chart || [], S.state.start_cash);
      drawSpark($("#spark"), S.chart || []);
      const log = $("#logscroll");
      if (log) log.scrollTop = log.scrollHeight;
    }
    tapeBar();
    applyGear5();
  }

  document.addEventListener("input", (e) => {
    if (!e.target.closest("#ctl-form, .ctl-field, #ctl-form-mode")) return;
    S.ctl.dirty = true;
    S.ctl.draft = ctlReadForm();
  });
  document.addEventListener("click", async (e) => {
    const pauseBtn = e.target.closest("[data-ctl-pause]");
    if (pauseBtn) {
      const next = !pauseBtn.classList.contains("on");
      await ctlSave({ "controls.pause_buys": next }, true);
      return;
    }
    const gobigBtn = e.target.closest("[data-ctl-gobig]");
    if (gobigBtn) {
      gobigBtn.classList.toggle("on");
      S.ctl.dirty = true;
      S.ctl.draft = ctlReadForm();
      const field = gobigBtn.closest(".list") && gobigBtn.closest(".list").querySelector(".ctl-field");
      if (field) field.hidden = !gobigBtn.classList.contains("on");
      return;
    }
    const modeBtn = e.target.closest("[data-ctl-mode]");
    if (modeBtn) {
      $$("[data-ctl-mode]").forEach((b) => b.classList.toggle("on", b === modeBtn));
      S.ctl.dirty = true;
      S.ctl.draft = Object.assign(ctlReadForm(), { "controls.size_mode": modeBtn.dataset.ctlMode });
      if (route().view === "controls") { const v = $("#view"); if (v) v.innerHTML = controlsView(); }
      return;
    }
    if (e.target.closest("[data-ctl-save]")) { await ctlSave(ctlReadForm(), true); return; }
    const t = e.target.closest("[data-go],[data-tab],[data-back],[data-invite]");
    if (!t) return;
    if (t.dataset.tab) return go(t.dataset.tab);
    if (t.dataset.go) return go(t.dataset.go);
    if (t.dataset.back != null) return history.length > 1 ? history.back() : go("home");
    if (t.dataset.invite != null) {
      const url = (S.state || {}).signup_url;
      if (!url) return;
      try { if (navigator.share) { await navigator.share({ title: "FOMO", url }); return; } } catch (err) { if (err && err.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); const s = $("#invite-s"); if (s) s.textContent = "Link copied"; } catch (err) { const s = $("#invite-s"); if (s) s.textContent = url; }
    }
  });
  window.addEventListener("resize", () => { if (route().view === "home") render(); });
  setInterval(() => { if (S.error) banner(); }, 1000);
  if (!EXAMPLE) setInterval(load, POLL_S * 1000);
  document.addEventListener("visibilitychange", () => { if (!EXAMPLE && document.visibilityState === "visible") load(); });

  function showSplash() {
    const el = $("#splash");
    if (!el) return;
    if (reduced()) { el.hidden = true; return; }
    el.hidden = false;
    setTimeout(() => {
      el.classList.add("hide");
      setTimeout(() => { el.hidden = true; }, 500);
    }, 1400);
  }
  showSplash();
  render();
  load();
})();

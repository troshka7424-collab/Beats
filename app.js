// Beats Automation. The app holds no music data: it reads everything from the owner's private repo with the owner's own key,
// which stays on this device.
"use strict";
const OWNER = "troshka7424-collab", REPO = "Beats-App", API = `https://api.github.com/repos/${OWNER}/${REPO}`, MAX = 6;
const NEW_KEY = `https://github.com/settings/personal-access-tokens/new?name=Beats&description=Beats+Automation&target_name=${OWNER}&expires_in=366&contents=read&actions=write`;
const TILES = ["#9be5c0", "#a9c1ff", "#ff9db0", "#ffdf7e"], GLOW = ["rgba(90,190,140,.34)", "rgba(110,145,240,.36)", "rgba(240,110,135,.34)", "rgba(225,180,60,.36)"];
const root = document.getElementById("app");

const mem = {                                                   // light things only; never breaks the app if the browser says no
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
let S = mem.get("shown", { eps: [], styles: [], next: "" });    // what was shown last time, until the new answer is in
let key = mem.get("key"), picked = null, run = null, progress = null, timer = 0, wrong = "", busyTap = false;
const covers = new Map();

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "css") Object.assign(e.style, v); else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
}

class Bad extends Error { constructor(status, text) { super(text); this.status = status; } }
async function ask(path, opt = {}) {
  let r;
  try {
    r = await fetch(API + path, { cache: "no-store", ...opt, headers: { Accept: opt.accept || "application/vnd.github+json", Authorization: `Bearer ${key}`, ...(opt.body ? { "Content-Type": "application/json" } : {}) } });
  } catch { throw new Bad(0, "No internet"); }
  if (r.status === 401) { key = null; mem.del("key"); wrong = "That key doesn't work any more. Put in a new one."; draw(); }
  if (!r.ok) throw new Bad(r.status, `GitHub said no (${r.status})`);
  return r;
}
const raw = (path, ref) => ask(`/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${ref}`, { accept: "application/vnd.github.raw+json" });

const letter = ep => ep.trim().split(" ").pop();
async function load() {
  const [st, look, prompts] = await Promise.all([raw("state/eps.json", "main").then(r => r.json()), raw("styles.json", "main").then(r => r.json()), raw("prompts.json", "main").then(r => r.json())]);
  const last = new Map(); for (const e of st.eps) last.set(e.ep, e);
  const from = letter(st.next_project).charCodeAt(0), age = e => (letter(e.ep).charCodeAt(0) - from + 25) % 26;      // the letters count back, so the next one up is the newest
  const eps = [...last.values()].sort((a, b) => age(a) - age(b)).map(e => ({ ep: e.ep, tag: e.release_tag || null, card: e.card || null, cover: !!e.cover_photo, tracks: Array.isArray(e.tracks) ? e.tracks.map(t => t.title) : [] }));
  const styles = prompts.map(p => { const l = look.find(x => x.name === p.name) || {}; return { name: p.name, short: l.short || p.name, color: l.color || "#d5dbe8", group: l.group || (/drill/i.test(p.name) ? "Drill" : /rap|trap/i.test(p.name) ? "Rap and trap" : /afro|amapiano|dancehall/i.test(p.name) ? "Afro" : "More"), core: p.role === "core", at: look.indexOf(l) < 0 ? 99 : look.indexOf(l) }; }).sort((a, b) => a.at - b.at);
  S = { eps, styles, next: st.next_project }; mem.set("shown", S);
}

// ---- the run on GitHub
const running = () => (run && run.status !== "completed") || starting();
const starting = () => { const a = mem.get("asked"); return !!a && Date.now() - a.at < 180000 && !(run && run.id > a.after); };
async function look() {
  const r = await (await ask("/actions/workflows/make-ep.yml/runs?per_page=1&event=workflow_dispatch")).json(); run = r.workflow_runs[0] || null;
  progress = null;
  if (run) { try { const p = await (await raw("progress.json", "app")).json(); if (String(p.run) === String(run.id)) progress = p; } catch (e) { if (e.status !== 404) throw e; } }
}
async function watch() {
  clearTimeout(timer); if (!key) return;
  const was = running();
  try {
    await look();
    if (was && !running() && run?.conclusion === "success") {
      await load(); mem.del("asked");
      if (page().name === "create" && progress?.ep && !progress.test) return location.replace("#/project/" + letter(progress.ep)), again();
    }
    wrong = "";
  } catch (e) { if (key) wrong = e.message; }
  draw(); again();
}
const again = () => { clearTimeout(timer); timer = setTimeout(() => document.hidden ? again() : watch(), running() ? 6000 : 60000); };
async function make(styles) {
  if (busyTap || running()) return; busyTap = true; wrong = ""; draw();
  try {
    await look(); if (running()) return;                         // started on another device
    await ask("/actions/workflows/make-ep.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main", inputs: { styles: styles.join("|"), test: "false" } }) });
    mem.set("asked", { at: Date.now(), styles, after: run?.id || 0 }); picked = null;
  } catch (e) { wrong = e.status === 403 ? "This key can't start an EP. Make a new one with the link." : e.message; if (e.status === 403) { key = null; mem.del("key"); } }
  finally { busyTap = false; draw(); again(); }
}

// ---- screens
const page = () => { const [, a, b] = location.hash.split("/"); return { name: a === "create" || a === "project" ? a : "home", id: b && decodeURIComponent(b) }; };
const logo = () => h("img", { src: "logo.svg", alt: "CVK Instrumentals", width: 387, height: 226 });
const top_ = t => h("header", { class: "top" }, h("h1", {}, t), logo());
const say = () => wrong && h("p", { class: "say bad", role: "alert" }, wrong);
const colour = l => TILES[(l.charCodeAt(0) - 87 + 26 * 4) % 4], glow = l => GLOW[(l.charCodeAt(0) - 87 + 26 * 4) % 4];

function coverOf(e, cls) {
  if (!e.cover) return null;
  const img = h("img", { class: cls, alt: `${e.ep} cover` });
  if (!covers.has(e.ep)) covers.set(e.ep, raw(`covers/${e.ep}.jpg`, "app").then(r => r.blob()).then(b => URL.createObjectURL(b)).catch(() => { covers.delete(e.ep); return null; }));
  covers.get(e.ep).then(u => u ? img.src = u : img.remove()); return img;
}
function home() {
  const [n, ...rest] = S.eps, go = e => e.tracks.length ? "#/project/" + letter(e.ep) : null;
  const tile = e => h(go(e) ? "a" : "div", { class: "tile" + (go(e) ? " tap" : ""), href: go(e), css: { background: colour(letter(e.ep)), boxShadow: `0 10px 22px ${glow(letter(e.ep))}` } }, e.ep, h("i", { "aria-hidden": "true" }, letter(e.ep)));
  return [h("header", { class: "big" }, logo(), h("h1", {}, "Beats Automation")), say(),
    h("div", { class: "home" }, n && h("a", { class: "latest tap", href: "#/project/" + letter(n.ep), css: n.card ? { background: n.card, boxShadow: `0 16px 30px ${n.card}57` } : {} }, h("span", {}, n.ep), coverOf(n) || h("i", { "aria-hidden": "true" }, letter(n.ep))),
      h("div", { class: "tiles" }, rest.map(tile)))];
}
function create() {
  if (running()) return making();
  const mine = progress ? !progress.test : run && run.id > (mem.get("asked")?.after ?? Infinity);
  if (run && run.conclusion !== "success" && mine && mem.get("seen") !== run.id) return stopped();
  picked ??= S.styles.filter(s => s.core).map(s => s.name);
  const at = n => S.styles.find(s => s.name === n), names = [...new Set(["Afro", "Rap and trap", "Drill", ...S.styles.map(s => s.group)])];
  const tap = s => { if (picked.includes(s.name)) picked = picked.filter(x => x !== s.name); else if (picked.length < MAX) picked = [...picked, s.name]; else return; draw(s.name); };
  return [top_(S.next), h("div", { class: "bars", "aria-hidden": "true" }, Array.from({ length: MAX }, (_, i) => h("span", { css: picked[i] ? { background: at(picked[i]).color } : {} }))),
    h("div", { class: "groups" }, names.map(g => { const of = S.styles.filter(s => s.group === g); return of.length && h("section", { class: "group" }, h("h2", {}, g), h("div", { class: "picks" }, of.map(s => { const on = picked.includes(s.name); return h("button", { type: "button", class: "pick tap", "aria-pressed": String(on), "data-k": s.name, onclick: () => tap(s), css: on ? { background: s.color, boxShadow: `0 8px 18px ${s.color}` } : {} }, s.short); }))); })),
    say(), h("button", { type: "button", class: "go tap", "data-k": "go", disabled: busyTap || !S.styles.length, onclick: () => make(picked) }, "Make EP")];
}
function rows(beats) {
  return h("div", { class: "beats" }, beats.map(b => { const s = S.styles.find(x => x.name === b.style) || { short: b.style, color: "#d5dbe8" };
    return h("div", { class: "beat" }, h("div", { class: "fill", "aria-hidden": "true", css: { background: s.color, width: (b.part || 0) + "%" } }), h("div", {}, h("b", {}, s.short), h("small", {}, b.state))); }));
}
function making() {
  const beats = progress?.beats || (mem.get("asked")?.styles || []).map(s => ({ style: s, state: "Waiting", part: 0 }));
  return [top_("Making it"), rows(beats), say(), h("p", { class: "say" }, "You can close the app. It keeps going.")];
}
function stopped() {
  const beats = progress?.beats || (mem.get("asked")?.styles || []).map(s => ({ style: s, state: "Waiting", part: 0 }));
  return [top_("It stopped"), beats.length ? rows(beats) : null, h("p", { class: "say bad" }, progress?.why || "Something went wrong on GitHub."), say(),
    h("button", { type: "button", class: "go tap", disabled: busyTap, onclick: () => make(beats.map(b => b.style)) }, "Try again"),
    h("a", { class: "link", href: "#/create", onclick: () => { mem.set("seen", run.id); draw(); } }, "Choose styles again")];
}
function project(id) {
  const e = S.eps.find(x => letter(x.ep) === id); if (!e) return home();
  const pic = coverOf(e, "cover"), get = h("a", { class: "go tap", hidden: true }, "Download");
  if (e.tag) ask(`/releases/tags/${encodeURIComponent(e.tag)}`).then(r => r.json()).then(r => { const a = r.assets?.[0]; if (a && a.browser_download_url.startsWith(`https://github.com/${OWNER}/`)) { get.href = a.browser_download_url; get.target = "_blank"; get.rel = "noopener"; get.hidden = false; } }).catch(() => {});
  return [top_(e.ep), h("div", { class: "project" + (pic ? "" : " plain") }, pic, h("ul", { class: "list" }, e.tracks.map(t => h("li", {}, t)))), say(), get];
}
function gate() {
  const box = h("input", { class: "key", type: "password", name: "key", placeholder: "Your key", "aria-label": "Your key", autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const open = async () => {
    const k = box.value.trim(); if (!k) return box.focus();
    key = k; wrong = "";
    try { await ask(""); await load(); mem.set("key", k); await watch(); }
    catch (e) { if (key) { key = null; wrong = e.status === 404 ? "This key can't see Beats-App. Pick that repo when you make the key." : e.message; } else wrong = "That key doesn't work. Copy it again."; draw(); }
  };
  box.addEventListener("keydown", e => e.key === "Enter" && open());
  return [h("header", { class: "big" }, logo(), h("h1", {}, "Beats Automation")), box, say(), h("button", { type: "button", class: "go tap", onclick: open }, "Open"), h("a", { class: "link", href: NEW_KEY, target: "_blank", rel: "noopener" }, "Get your key")];
}

let drawn = "";
function draw(focus) {
  if (!key) { if (!root.querySelector(".key") || wrong) root.replaceChildren(h("main", { class: "page gate" }, h("div", { class: "stack" }, gate()))); drawn = ""; return; }
  const p = page(), body = p.name === "create" ? create() : p.name === "project" ? project(p.id) : home();
  const now = JSON.stringify([p, S, picked, run?.id, run?.status, run?.conclusion, progress, wrong, busyTap, starting(), mem.get("seen")]);
  if (now === drawn) return; const same = drawn && JSON.stringify(JSON.parse(drawn)[0]) === JSON.stringify(p); drawn = now;
  const tab = (t, to, on) => h("a", { href: to, "aria-current": on ? "page" : null }, t);
  const old = [...root.querySelectorAll(".fill")].map(x => x.style.width);
  root.replaceChildren(h("main", { class: "page" }, h("div", { class: "stack" }, body)), h("nav", { "aria-label": "Main" }, tab("Home", "#/", p.name !== "create"), tab("Create", "#/create", p.name === "create")));
  root.querySelectorAll(".fill").forEach((x, i) => { if (old[i] != null && old[i] !== x.style.width) { const w = x.style.width; x.style.width = old[i]; x.offsetWidth; x.style.width = w; } });
  if (typeof focus === "string") root.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  if (!same) scrollTo(0, 0);
}
addEventListener("hashchange", () => { wrong = ""; draw(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && key) watch(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
draw();
if (key) load().catch(e => { if (key) wrong = e.message; }).finally(watch);

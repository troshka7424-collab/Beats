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
for (const k of ["shown", "shown3", "shown4", "shown5", "shown6"]) mem.del(k);          // older copies on this device, some with amounts in them
let S = mem.get("shown7", { eps: [], singles: [], styles: [], songs: [], money: [], next: "" });    // what was shown last time, until the new answer is in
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

const isEp = n => /^Project [A-Z]$/.test(n), mark = n => isEp(n) ? letter(n) : n.trim()[0].toUpperCase();
const letter = ep => ep.trim().split(" ").pop();
async function load() {
  const file = (p, ref) => raw(p, ref).then(r => r.json());
  const none = d => e => { if (e.status === 404) return d; throw e; };
  const [st, look, prompts, sales, yt] = await Promise.all([file("state/eps.json", "main"), file("styles.json", "main"), file("prompts.json", "main"), file("state/sales.json", "main").catch(none({ songs: [] })), file("youtube.json", "app").catch(none({ at: 0, eps: [] }))]);
  const all = new Map(), out = new Map(yt.eps.map(e => [e.ep, e])), same = t => t.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  for (const e of yt.eps) all.set(e.ep, { ep: e.ep, tracks: [] });                                   // every EP on the channel
  for (const e of st.eps) if (Array.isArray(e.tracks)) all.set(e.ep, e);                             // and every EP made here
  const from = letter(st.next_project).charCodeAt(0), age = e => (letter(e.ep).charCodeAt(0) - from + 25) % 26;      // the letters count back, so the next one up is the newest
  const eps = [...all.values()].sort((a, b) => age(a) - age(b)).map(e => { const y = out.get(e.ep); return { ep: e.ep, tag: e.release_tag || null, card: e.card || null, cover: !!e.cover_photo, url: y?.url || null, views: y ? y.views : null,
    tracks: e.tracks.map((t, i) => { const v = y?.songs.find(x => same(x.title) === same(t.title)); return { title: t.title, style: t.category, url: v?.url || null, views: v?.views ?? null, file: e.songs ? `${i + 1}.mp3` : null, from: e.songs || null }; }) }; });
  // singles: the ones made here that are not out yet first, then everything on the channel, newest first
  const seen = new Map((yt.releases || []).filter(r => r.songs === 1 && !isEp(r.title)).map(r => [same(r.title), r])), mine = (st.singles || []).slice().reverse();
  const one = (title, made, y) => ({ ep: title, single: true, tag: made?.release_tag || null, card: null, cover: false, url: y?.url || null, views: y?.views ?? null, tracks: [{ title, style: made?.tracks[0].category || null, url: y?.url || null, views: y?.views ?? null, file: made?.songs ? "1.mp3" : null, from: made?.songs || null }] });
  const made = new Map(mine.map(x => [same(x.title), x]));
  const singles = [...mine.filter(x => !seen.has(same(x.title))).map(x => one(x.title, x, null)), ...[...seen].map(([k, r]) => one(r.title, made.get(k), r))];
  const songs = yt.eps.flatMap(e => e.songs).sort((a, b) => (b.views || 0) - (a.views || 0));
  const styles = prompts.map(p => { const l = look.find(x => x.name === p.name) || {}; return { name: p.name, short: l.short || p.name, color: l.color || "#d5dbe8", group: l.group || (/drill/i.test(p.name) ? "Drill" : /rap|trap/i.test(p.name) ? "Rap and trap" : /afro|amapiano|dancehall/i.test(p.name) ? "Afro" : "More"), core: p.role === "core", at: look.indexOf(l) < 0 ? 99 : look.indexOf(l) }; }).sort((a, b) => a.at - b.at);
  const link = new Map((yt.releases || []).map(r => [same(r.title), r.url])), at = new Map(yt.eps.flatMap(e => e.songs.map(x => [same(x.title), x.url]))), money = sales.songs.map(r => ({ title: r.title, earned: r.earned, url: at.get(same(r.title)) || link.get(same(r.title)) || link.get(same(r.release)) || null })).sort((a, b) => b.earned - a.earned);
  // which style a release belongs to is read from the words in its title; the style that earned most is the best seller
  const earned = new Map(), words = look.flatMap(l => (l.words || []).map(w => [w, l.name])).sort((a, b) => b[0].length - a[0].length);
  for (const r of money) { const hit = (same(r.title).match(/pain|rod ?wave/) && words.find(([w]) => w === "pain")) || words.find(([w]) => ` ${same(r.title)} `.includes(` ${w} `)); if (hit) earned.set(hit[1], (earned.get(hit[1]) || 0) + r.earned); }
  const top = [...earned].sort((a, b) => b[1] - a[1])[0]?.[0] || null; for (const x of styles) x.top = x.name === top;
  S = { eps, singles, styles, songs, money: money.slice(0, 10).map(({ title, url }) => ({ title, url })),  next: st.next_project }; mem.set("shown7", S);
  if (Date.now() / 1000 - yt.at > 43200 && Date.now() - (mem.get("counted") || 0) > 3600000) {        // numbers older than half a day: GitHub reads the channel again
    mem.set("counted", Date.now()); ask("/actions/workflows/youtube.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) }).then(() => setTimeout(() => load().then(draw).catch(() => {}), 75000)).catch(() => {});
  }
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
      if (page().name === "create" && progress?.ep && !progress.test) return location.replace((progress.single ? "#/single/" : "#/project/") + encodeURIComponent(progress.single ? progress.ep : letter(progress.ep))), again();
    }
    wrong = "";
  } catch (e) { if (key) wrong = e.message; }
  draw(); again();
}
const again = () => { clearTimeout(timer); timer = setTimeout(() => document.hidden ? again() : watch(), running() ? 6000 : 60000); };
async function make(styles, single = false) {
  if (busyTap || running()) return; busyTap = true; wrong = ""; draw();
  try {
    await look(); if (running()) return;                         // started on another device
    await ask("/actions/workflows/make-ep.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main", inputs: { styles: styles.join("|"), single: String(single), test: "false" } }) });
    mem.set("asked", { at: Date.now(), styles, single, after: run?.id || 0 }); picked = null;
  } catch (e) { wrong = e.status === 403 ? "This key can't start an EP. Make a new one with the link." : e.message; if (e.status === 403) { key = null; mem.del("key"); } }
  finally { busyTap = false; draw(); again(); }
}

// ---- screens
const page = () => { const [, a, b] = location.hash.split("/"); return { name: ["create", "project", "single"].includes(a) ? a : "home", id: b && decodeURIComponent(b) }; };
const logo = () => h("img", { src: "logo.svg", alt: "CVK Instrumentals", width: 387, height: 226 });
const top_ = (t, more) => h("header", { class: "top" }, h("div", {}, h("h1", {}, t), more), logo());
const say = () => wrong && h("p", { class: "say bad", role: "alert" }, wrong);
const colour = l => TILES[(l.charCodeAt(0) - 87 + 26 * 4) % 4], glow = l => GLOW[(l.charCodeAt(0) - 87 + 26 * 4) % 4];

function coverOf(e, cls) {
  if (!e.cover) return null;
  const img = h("img", { class: cls, alt: `${e.ep} cover` });
  if (!covers.has(e.ep)) covers.set(e.ep, raw(`covers/${e.ep}.jpg`, "app").then(r => r.blob()).then(b => URL.createObjectURL(b)).catch(() => { covers.delete(e.ep); return null; }));
  covers.get(e.ep).then(u => u ? img.src = u : img.remove()); return img;
}
// Making: GitHub is busy with it. Ready: made, zip waiting, not on the channel. Live: it is on the YouTube channel.
const status = e => e.url ? "Live" : e.making ? "Making" : running() && progress?.ep === e.ep && !progress.test ? "Making" : "Ready";
const pill = e => { const s = status(e); return h("span", { class: "pill " + s.toLowerCase() }, s === "Ready" ? "Not out yet" : s); };
const n0 = n => n.toLocaleString("en"), count = n => n == null ? null : n0(n) + (n === 1 ? " view" : " views"), out_ = { target: "_blank", rel: "noopener" };
const open_ = new Set();
function chart(name, all, row) {
  if (!all.length) return null; const few = !open_.has(name) && all.length > 12;
  return h("section", { class: "group" }, h("h2", {}, name), h("ul", { class: "list" }, (few ? all.slice(0, 10) : all).map(x => h("li", {}, row(x))), few && h("li", {}, h("button", { type: "button", class: "song all", onclick: () => { open_.add(name); drawn = ""; draw(); } }, h("b", {}, "Show all")))));
}
function home() {
  const lone = progress ? progress.single : mem.get("asked")?.single, soon = progress?.ep || S.next, [n, ...rest] = running() && !lone && !progress?.test && !S.eps.some(e => e.ep === soon) ? [{ ep: soon, making: true, tracks: [] }, ...S.eps] : S.eps;
  const tile = e => h("a", { class: "tile tap", ...(e.url ? { href: e.url, ...out_ } : { href: "#/project/" + letter(e.ep) }), css: { background: colour(letter(e.ep)), boxShadow: `0 10px 22px ${glow(letter(e.ep))}` } }, e.ep, e.views != null && h("small", {}, count(e.views)), pill(e), h("i", { "aria-hidden": "true" }, letter(e.ep)));
  return [h("header", { class: "big" }, logo(), h("h1", {}, "Beats Automation")), say(),
    h("div", { class: "home" }, n && h("a", { class: "latest tap", href: n.making ? "#/create" : "#/project/" + letter(n.ep), css: n.card ? { background: n.card, boxShadow: `0 16px 30px ${n.card}57` } : {} }, h("div", {}, h("span", {}, n.ep), n.views != null && h("small", {}, count(n.views)), pill(n)), coverOf(n) || h("i", { "aria-hidden": "true" }, letter(n.ep))),
      h("div", { class: "tiles" }, rest.map(tile))),
    h("div", { class: "charts" }, S.money.length ? h("section", { class: "group" }, h("h2", {}, "Best sellers"), h("ul", { class: "list" }, S.money.map((r, i) => h("li", {}, h(r.url ? "a" : "span", { class: "song", href: r.url, ...(r.url ? out_ : {}) }, h("i", {}, String(i + 1)), h("b", {}, r.title)))))) : null,
    chart("Singles", S.singles, e => e.url && !e.tracks[0].file ? h("a", { class: "song", href: e.url, ...out_ }, h("b", {}, e.ep), h("em", {}, count(e.views) || "Live")) : h("a", { class: "song", href: "#/single/" + encodeURIComponent(e.ep) }, h("b", {}, e.ep), h("em", {}, e.url ? count(e.views) || "Live" : "Not out yet"))),
    chart("EP songs", S.songs, t => h("a", { class: "song", href: t.url, ...out_ }, h("b", {}, t.title), h("em", {}, count(t.views) || ""))))];
}

// ---- the player: one bar that stays while you move around the app
const A = new Audio(), sound = new Map(); let Q = [], at = -1, ready = false, turn = 0, sliding = false;
const silence = (() => { const b = new Uint8Array(844).fill(128), d = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => b[o + i] = c.charCodeAt(0)); w(0, "RIFF"); d.setUint32(4, 836, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, "data"); d.setUint32(40, 800, true); return URL.createObjectURL(new Blob([b], { type: "audio/wav" })); })();
const clock = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00", idOf = t => t.from + "/" + t.file;
const shape = d => { const v = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); v.setAttribute("viewBox", "0 0 24 24"); v.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); v.append(p); return v; };
const PLAY = "M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z", PAUSE = "M7 5h3.2v14H7zM13.8 5H17v14h-3.2z", BACK = "M6 5.5h2.2v13H6zM19 6.2v11.6a.7.7 0 0 1-1.1.6L9.6 12.6a.7.7 0 0 1 0-1.2l8.3-5.8a.7.7 0 0 1 1.1.6z", NEXT = "M18 5.5h-2.2v13H18zM5 6.2v11.6a.7.7 0 0 0 1.1.6l8.3-5.8a.7.7 0 0 0 0-1.2L6.1 5.6A.7.7 0 0 0 5 6.2z";
const press = (name, d, f, c = "") => h("button", { type: "button", class: "ctl " + c, "aria-label": name, onclick: f }, shape(d));
const bar = { art: h("div", { class: "art" }), title: h("b", {}), sub: h("small", {}), now: h("time", {}, "0:00"), end: h("time", {}, "0:00"), slide: h("input", { type: "range", min: "0", max: "1000", value: "0", "aria-label": "Place in the beat" }), play: press("Play", PLAY, () => toggle(), "main"), back: press("Previous beat", BACK, () => back()), next: press("Next beat", NEXT, () => skip(1)) };
const deck = h("section", { id: "player", "aria-label": "Player", hidden: true }, h("div", { class: "what" }, bar.art, h("div", {}, bar.title, bar.sub)), h("div", { class: "keys" }, bar.back, bar.play, bar.next), h("div", { class: "line" }, bar.now, bar.slide, bar.end));
document.body.append(deck);

async function fetchBeat(t) {
  const id = idOf(t);
  if (!sound.has(id)) { const p = raw(t.file, t.from).then(r => r.arrayBuffer()).then(b => URL.createObjectURL(new Blob([b], { type: "audio/mpeg" }))); sound.set(id, p); p.catch(() => sound.delete(id)); }
  return sound.get(id);
}
async function start(list, i) {
  Q = list; at = i; ready = false; const me = ++turn, t = Q[at]; deck.hidden = false; document.body.classList.add("playing");
  A.src = silence; A.play().catch(() => {}); light();                    // a phone only allows sound that starts with the tap
  try {
    const u = await fetchBeat(t); if (me !== turn) return;
    A.src = u; ready = true; await A.play();
  } catch (e) { if (me === turn && !["AbortError", "NotAllowedError"].includes(e.name)) { ready = false; bar.sub.textContent = e.message || "It didn't load"; return; } }
  if (me === turn) { media(t); light(); }
}
const toggle = () => { if (!ready) return; A.paused ? A.play().catch(() => {}) : A.pause(); };
const skip = d => { if (Q[at + d]) start(Q, at + d); };
const back = () => { if (ready && (A.currentTime > 3 || !Q[at - 1])) { A.currentTime = 0; light(); } else skip(-1); };
const tapBeat = (e, t) => { const l = e.tracks.filter(x => x.file).map(x => ({ ...x, ep: e.ep, cover: e.cover })), i = l.findIndex(x => idOf(x) === idOf(t)); Q[at] && idOf(Q[at]) === idOf(t) ? toggle() : start(l, i); };
function media(t) {
  if (!("mediaSession" in navigator)) return; const m = navigator.mediaSession;
  m.metadata = new MediaMetadata({ title: t.title, artist: "CVK Instrumentals", album: t.ep, artwork: [{ src: new URL("icons/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }] });
  const on = { play: toggle, pause: toggle, previoustrack: Q[at - 1] ? () => skip(-1) : null, nexttrack: Q[at + 1] ? () => skip(1) : null, seekto: d => { A.currentTime = d.seekTime; } };
  for (const [k, f] of Object.entries(on)) try { m.setActionHandler(k, f); } catch {}
}
let shownArt = "";
function light() {
  const t = Q[at]; root.querySelectorAll(".song[data-id]").forEach(e => { const on = !!t && e.dataset.id === idOf(t); e.classList.toggle("on", on); e.setAttribute("aria-pressed", String(on && ready && !A.paused)); });
  if (!t) return;
  const go = ready && !A.paused, len = ready ? A.duration : NaN, name = go ? "Pause" : "Play"; bar.title.textContent = t.title; bar.sub.textContent = !ready ? "Loading" : t.ep === t.title ? "Single" : t.ep;
  if (bar.play.getAttribute("aria-label") !== name) { bar.play.setAttribute("aria-label", name); bar.play.querySelector("path").setAttribute("d", go ? PAUSE : PLAY); }
  bar.play.disabled = bar.slide.disabled = !ready; bar.next.disabled = !Q[at + 1];
  if (!sliding) { bar.slide.value = ready && len ? Math.round(1000 * A.currentTime / len) : 0; bar.now.textContent = clock(ready ? A.currentTime : 0); }
  bar.end.textContent = clock(len); bar.slide.style.setProperty("--done", bar.slide.value / 10 + "%"); const c = S.styles.find(x => x.name === t.style)?.color || "#d5dbe8"; bar.slide.style.setProperty("--c", c);
  if (shownArt !== t.ep + c) { shownArt = t.ep + c; bar.art.style.background = c; bar.art.replaceChildren(coverOf({ ep: t.ep, cover: t.cover }) || mark(t.ep)); }
}
bar.slide.addEventListener("input", () => { sliding = true; bar.now.textContent = clock(bar.slide.value / 1000 * A.duration); bar.slide.style.setProperty("--done", bar.slide.value / 10 + "%"); });
bar.slide.addEventListener("change", () => { if (ready) A.currentTime = bar.slide.value / 1000 * A.duration; sliding = false; light(); });
for (const ev of ["play", "pause", "loadedmetadata", "seeked"]) A.addEventListener(ev, light);
A.addEventListener("timeupdate", () => { light(); if (ready && Q[at + 1] && A.currentTime > A.duration / 2) fetchBeat(Q[at + 1]).catch(() => {}); });
A.addEventListener("ended", () => { if (!ready) return; if (Q[at + 1]) skip(1); else { A.currentTime = 0; light(); } });
addEventListener("keydown", e => { if (e.code === "Space" && at >= 0 && !e.target.closest("button, a, input")) { e.preventDefault(); toggle(); } });

function create() {
  if (running()) return making();
  const mine = progress ? !progress.test : run && run.id > (mem.get("asked")?.after ?? Infinity);
  if (run && run.conclusion !== "success" && mine && mem.get("seen") !== run.id) return stopped();
  const single = mem.get("kind") === "single", most = single ? 1 : MAX, best = S.styles.find(s => s.top) || S.styles[0];
  picked ??= single ? (best ? [best.name] : []) : S.styles.filter(s => s.core).map(s => s.name);
  const kind = (name, v) => h("button", { type: "button", "aria-pressed": String(single === v), "data-k": "k" + name, onclick: () => { mem.set("kind", v ? "single" : "ep"); picked = null; drawn = ""; draw("k" + name); } }, name);
  const at = n => S.styles.find(s => s.name === n), names = [...new Set(["Afro", "Rap and trap", "Drill", ...S.styles.map(s => s.group)])];
  const tap = s => { if (picked.includes(s.name)) picked = picked.filter(x => x !== s.name); else if (single) picked = [s.name]; else if (picked.length < MAX) picked = [...picked, s.name]; else return; draw(s.name); };
  return [top_(single ? "Single" : S.next), h("div", { class: "kind", role: "group", "aria-label": "What to make" }, kind("EP", false), kind("Single", true)), h("div", { class: "bars" + (single ? " one" : ""), "aria-hidden": "true" }, Array.from({ length: most }, (_, i) => h("span", { css: picked[i] ? { background: at(picked[i]).color } : {} }))),
    h("div", { class: "groups" }, names.map(g => { const of = S.styles.filter(s => s.group === g); return of.length && h("section", { class: "group" }, h("h2", {}, g), h("div", { class: "picks" }, of.map(s => { const on = picked.includes(s.name); return h("button", { type: "button", class: "pick tap", "aria-pressed": String(on), "data-k": s.name, onclick: () => tap(s), css: on ? { background: s.color, boxShadow: `0 8px 18px ${s.color}` } : {} }, s.top && h("small", {}, "Best seller"), s.short); }))); })),
    say(), h("button", { type: "button", class: "go tap", "data-k": "go", disabled: busyTap || !S.styles.length || (single && !picked.length), onclick: () => make(picked, single) }, single ? "Make single" : "Make EP")];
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
    h("button", { type: "button", class: "go tap", disabled: busyTap, onclick: () => make(beats.map(b => b.style), !!(progress ? progress.single : mem.get("asked")?.single)) }, "Try again"),
    h("a", { class: "link", href: "#/create", onclick: () => { mem.set("seen", run.id); draw(); } }, "Choose styles again")];
}
function project(e) {
  if (!e) return home();
  const pic = coverOf(e, "cover"), get = h("a", { class: "go tap", hidden: true }, "Download");
  if (e.tag) ask(`/releases/tags/${encodeURIComponent(e.tag)}`).then(r => r.json()).then(r => { const a = r.assets?.[0]; if (a && a.browser_download_url.startsWith(`https://github.com/${OWNER}/`)) { get.href = a.browser_download_url; get.target = "_blank"; get.rel = "noopener"; get.hidden = false; } }).catch(() => {});
  return [top_(e.ep, pill(e)), h("div", { class: "project" + (pic ? "" : " plain") }, pic, h("ul", { class: "list" }, e.tracks.map(t => h("li", {},
    t.file ? [h("button", { type: "button", class: "song", "data-id": idOf(t), "aria-pressed": "false", onclick: () => tapBeat(e, t) }, h("b", {}, t.title)), t.url && h("a", { class: "seen", href: t.url, ...out_ }, count(t.views) || "YouTube")]
    : t.url ? h("a", { class: "song", href: t.url, ...out_ }, h("b", {}, t.title), h("em", {}, count(t.views) || ""))
    : h("span", { class: "song" }, h("b", {}, t.title)))))), say(), get];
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
  const p = page(), body = p.name === "create" ? create() : p.name === "project" ? project(S.eps.find(x => letter(x.ep) === p.id)) : p.name === "single" ? project(S.singles.find(x => x.ep === p.id)) : home();
  const now = JSON.stringify([p, S, picked, run?.id, run?.status, run?.conclusion, progress, wrong, busyTap, starting(), mem.get("seen"), mem.get("kind")]);
  if (now === drawn) return; const same = drawn && JSON.stringify(JSON.parse(drawn)[0]) === JSON.stringify(p); drawn = now;
  const tab = (t, to, on) => h("a", { href: to, "aria-current": on ? "page" : null }, t);
  const old = [...root.querySelectorAll(".beat .fill")].map(x => x.style.width);
  root.replaceChildren(h("main", { class: "page" }, h("div", { class: "stack" }, body)), h("nav", { "aria-label": "Main" }, tab("Home", "#/", p.name !== "create"), tab("Create", "#/create", p.name === "create")));
  root.querySelectorAll(".beat .fill").forEach((x, i) => { if (old[i] != null && old[i] !== x.style.width) { const w = x.style.width; x.style.width = old[i]; x.offsetWidth; x.style.width = w; } });
  if (typeof focus === "string") root.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  if (!same) scrollTo(0, 0);
  light();
}
addEventListener("hashchange", () => { wrong = ""; draw(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && key) watch(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
draw();
if (key) load().catch(e => { if (key) wrong = e.message; }).finally(watch);

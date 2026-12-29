// Beats Automation. The app holds no music data: it reads everything from the owner's private repo with the owner's own key,
// which stays on this device.
"use strict";
const OWNER = "troshka7424-collab", REPO = "Beats-App", API = `https://api.github.com/repos/${OWNER}/${REPO}`, MAX = 6;
const NEW_KEY = `https://github.com/settings/personal-access-tokens/new?name=Beats&description=Beats+Automation&target_name=${OWNER}&expires_in=366&contents=read&actions=write`;
const root = document.getElementById("app");

const mem = {                                                   // light things only; never breaks the app if the browser says no
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
for (const k of ["shown", "shown3", "shown4", "shown5", "shown6", "shown7", "shown8", "shown9", "shown10"]) mem.del(k);          // older copies on this device, some with amounts in them
const keyOf = t => [...new Set((t.toLowerCase().match(/[a-z]+/g) || []).filter(w => !["beat", "beats", "song", "the", "extra"].includes(w)))].sort().join(" ");      // the same words in another order are the same title
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let typed = "";                                                  // the name in the box on Create
let S = mem.get("shown11", { eps: [], singles: [], styles: [], money: [], have: [], names: [] });    // what was shown last time, until the new answer is in
let key = mem.get("key"), picked = null, run = null, progress = null, timer = 0, wrong = "", busyTap = false, fresh = false, readAt = 0;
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
  for (let n = 0; !r; n++) try {                                 // a dropped connection is tried again quietly; starting a run is never sent twice
    r = await fetch(API + path, { cache: "no-store", ...opt, headers: { Accept: opt.accept || "application/vnd.github+json", Authorization: `Bearer ${key}`, ...(opt.body ? { "Content-Type": "application/json" } : {}) } });
  } catch { if (opt.method || n > 2) throw new Bad(0, "It didn't load"); await new Promise(f => setTimeout(f, 700 * 2 ** n)); }
  if (r.status === 401) { key = null; mem.del("key"); wrong = "That key doesn't work any more. Put in a new one."; draw(); }
  if (!r.ok) throw new Bad(r.status, `GitHub said no (${r.status})`);
  return r;
}
const passing = e => e.status === 0 || e.status >= 500;            // nothing the owner can do about it: no note, the app just tries again
const raw = (path, ref) => ask(`/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${ref}`, { accept: "application/vnd.github.raw+json" });

const pageOf = e => "#/project/" + encodeURIComponent(e.ep);
async function load() {
  const file = (p, ref) => raw(p, ref).then(r => r.json());
  const none = d => e => { if (e.status === 404) return d; throw e; };
  const [st, look, prompts, sales, yt, suno] = await Promise.all([file("state/eps.json", "main"), file("styles.json", "main"), file("prompts.json", "main"), file("state/sales.json", "main").catch(none({ songs: [] })), file("youtube.json", "app").catch(none({ at: 0, eps: [] })), file("suno.json", "app").catch(none(null))]);
  const all = new Map(), out = new Map(yt.eps.map(e => [e.ep, e])), same = t => t.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  for (const e of yt.eps) if (!/^beat dump/i.test(e.ep)) all.set(e.ep, { ep: e.ep, tracks: [] });     // every EP on the channel; the Beat Dumps are not EPs
  for (const e of st.eps) if (Array.isArray(e.tracks)) all.set(e.ep, e);                             // and every EP made here
  const made = new Map(st.eps.map((e, i) => [e.ep, i]));            // not out yet first, the newest on top; then the channel, newest first
  const eps = [...all.values()].sort((a, b) => { const x = out.get(a.ep), y = out.get(b.ep); return (x ? 1 : 0) - (y ? 1 : 0) || (x ? (x.days ?? 0) - (y.days ?? 0) : made.get(b.ep) - made.get(a.ep)); }).map(e => { const y = out.get(e.ep); return { ep: e.ep, tag: e.release_tag || null, cover: !!e.cover_photo, url: y?.url || null, views: y ? y.views : null,
    tracks: e.tracks.map((t, i) => { const v = y?.songs.find(x => same(x.title) === same(t.title)); return { title: t.title, style: t.category, url: v?.url || null, views: v?.views ?? null, file: e.songs ? `${i + 1}.mp3` : null, from: e.songs || null }; }) }; });
  // singles made here that are not on the channel yet; once a single is out it leaves Home
  const seen = new Set((yt.releases || []).map(r => same(r.title)));
  const singles = (st.singles || []).filter(x => !seen.has(same(x.title))).reverse().map(x => ({ ep: x.title, single: true, tag: x.release_tag, cover: !!x.cover_photo, url: null, views: null, tracks: [{ title: x.title, style: x.tracks[0].category, url: null, views: null, file: "1.mp3", from: x.songs }] }));
  const tracksMade = [...st.eps, ...(st.singles || [])].flatMap(e => Array.isArray(e.tracks) ? e.tracks : []);
  const styles = prompts.map(p => { const l = look.find(x => x.name === p.name) || {}; return { name: p.name, short: l.short || p.name, group: l.group || (/pain/i.test(p.name) ? "Pain" : /drill/i.test(p.name) ? "Drill" : /rap|trap/i.test(p.name) ? "Rap and trap" : /afro|amapiano|dancehall/i.test(p.name) ? "Afro" : "More"), core: p.role === "core", n: prompts.indexOf(p), made: tracksMade.filter(t => t.category === p.name).length, at: look.indexOf(l) < 0 ? 99 : look.indexOf(l) }; }).sort((a, b) => a.at - b.at);
  const link = new Map((yt.releases || []).map(r => [same(r.title), r.url])), at = new Map(yt.eps.flatMap(e => e.songs.map(x => [same(x.title), x.url]))), money = sales.songs.map(r => ({ title: r.title, earned: r.earned, url: at.get(same(r.title)) || link.get(same(r.title)) || link.get(same(r.release)) || null })).sort((a, b) => b.earned - a.earned);
  // which style a release belongs to is read from the words in its title; the style that earned most is the best seller
  const earned = new Map(), words = look.flatMap(l => (l.words || []).map(w => [w, l.name])).sort((a, b) => b[0].length - a[0].length);
  for (const r of money) { const hit = (same(r.title).match(/pain|rod ?wave/) && words.find(([w]) => w === "pain")) || words.find(([w]) => ` ${same(r.title)} `.includes(` ${w} `)); if (hit) earned.set(hit[1], (earned.get(hit[1]) || 0) + r.earned); }
  const top = [...earned].sort((a, b) => b[1] - a[1])[0]?.[0] || null; for (const x of styles) x.top = x.name === top;
  const have = [...new Set([...st.used_titles, ...tracksMade.map(t => t.title), ...sales.songs.map(x => x.title), ...yt.eps.flatMap(e => e.songs.map(x => x.title)), ...(yt.releases || []).map(r => r.title)].map(keyOf))];      // every title he already has
  const names = [...st.eps, ...yt.eps].map(e => slug(e.ep));
  S = { eps, singles, styles, have, names, money: money.slice(0, 10).map(({ title, url }) => ({ title, url })), suno: suno && { credits: suno.credits, downloads: suno.downloads } }; mem.set("shown11", S); fresh = true; readAt = Date.now();
  if (!running() && Date.now() / 1000 - (suno?.at || 0) > 3600 && Date.now() - (mem.get("asked balance") || 0) > 600000) {      // the Suno balance is more than an hour old: GitHub reads it again
    mem.set("asked balance", Date.now()); ask("/actions/workflows/balance.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) }).then(() => setTimeout(() => load().then(draw).catch(() => {}), 45000)).catch(() => {});
  }
  if (Date.now() / 1000 - yt.at > 3600 && Date.now() - (mem.get("counted") || 0) > 3600000) {        // numbers older than an hour: GitHub reads the channel again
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
    await look(); if (!fresh || renaming() || Date.now() - readAt > 50000) await load(); if (renaming()) await renamed();
    if (was && !running() && run?.conclusion === "success") {
      await load(); mem.del("asked");
      if (page().name === "create" && progress?.ep && !progress.test) return location.replace((progress.single ? "#/single/" : "#/project/") + encodeURIComponent(progress.ep)), again();
    }
    wrong = "";
  } catch (e) { if (key && !passing(e)) wrong = e.message; }
  draw(); again();
}
// saved titles: done when the new zip is there; after a failure the typed titles come back, ready to save again
async function renamed() {
  const r = renaming(), to = S.eps.find(x => x.ep === (r.name || r.ep) && x.tag !== r.tag) || S.singles.find(x => x.ep === r.titles[0] && x.tag !== r.tag);
  if (to) {
    mem.del("renaming"); for (const q of Q) { const t = [...S.eps, ...S.singles].flatMap(x => x.tracks).find(x => x.file && idOf(x) === idOf(q)); if (t) { q.title = t.title; if (q.ep === r.ep) q.ep = to.ep; } }
    const p = page(); if (/^(project|single)$/.test(p.name) && p.id === r.ep && r.ep !== to.ep) location.replace(`#/${p.name}/` + encodeURIComponent(to.ep)); return;
  }
  const x = (await (await ask("/actions/workflows/rename.yml/runs?per_page=1")).json()).workflow_runs?.[0], stop = x && Date.parse(x.created_at) > r.at - 20000 && x.status === "completed" && x.conclusion !== "success";
  if (stop || Date.now() - r.at > 420000) { mem.del("renaming"); draft = { ep: r.ep, titles: r.titles, name: r.name, failed: true }; }
}
const again = () => { clearTimeout(timer); timer = setTimeout(() => document.hidden ? again() : watch(), renaming() ? 4000 : running() ? (progress?.beats?.every(b => b.state === "Done") ? 3000 : 6000) : fresh ? 60000 : 6000); };
async function make(styles, single = false, name = "", titles = "") {
  if (busyTap || running()) return; busyTap = true; wrong = ""; draw();
  try {
    await look(); if (running()) return;                         // started on another device
    await ask("/actions/workflows/make-ep.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main", inputs: { styles: styles.join("|"), single: String(single), name, titles, test: "false" } }) });
    mem.set("asked", { at: Date.now(), styles, single, name, titles, after: run?.id || 0 }); picked = null; typed = "";
  } catch (e) { wrong = e.status === 403 ? "This key can't start an EP. Make a new one with the link." : e.status ? e.message : "It didn't start. Tap it again."; if (e.status === 403) { key = null; mem.del("key"); } }
  finally { busyTap = false; draw(); again(); }
}

// ---- screens
const page = () => { const [, a, b] = location.hash.split("/"); return { name: ["create", "project", "single"].includes(a) ? a : "home", id: b && decodeURIComponent(b) }; };
const logo = () => h("img", { src: "logo.svg", alt: "CVK Instrumentals", width: 387, height: 226 });
const PEN = "M4 16.6V20h3.4L17.9 9.5l-3.4-3.4L4 16.6zM20.6 6.8a1 1 0 0 0 0-1.4l-2-2a1 1 0 0 0-1.4 0L15.6 5l3.4 3.4 1.6-1.6z";
const ARROW = "M15.7 4.3a1 1 0 0 1 0 1.4L9.4 12l6.3 6.3a1 1 0 1 1-1.4 1.4l-7-7a1 1 0 0 1 0-1.4l7-7a1 1 0 0 1 1.4 0z";
// the arrow and the phone's own back button do the same: one step back to Home. "came" is true when Home is the page right behind this one
let came = !!history.state?.came, going = false;
const goBack = e => { e.preventDefault(); if (came) { going = true; history.back(); } else location.replace("#/"); };
const top_ = (t, more) => h("header", { class: "top" }, h("a", { class: "back", href: "#/", "aria-label": "Back", onclick: goBack }, shape(ARROW)), h("div", {}, h("h1", {}, t), more), logo());
const say = () => !key && wrong && h("p", { class: "say bad", role: "alert" }, wrong);     // only where the key goes in
const left = () => S.suno && h("p", { class: "left" }, [[S.suno.credits, "credit"], [S.suno.downloads, "download"]].map(([n, w]) => h("span", {}, n0(n) + " " + w + (n === 1 ? "" : "s"))));      // what is left on Suno

function coverOf(e, cls) {
  if (!e.cover) return null;
  const img = h("img", { class: cls, alt: `${e.ep} cover` });
  if (!covers.has(e.ep)) covers.set(e.ep, raw(`covers/${e.ep}.jpg`, "app").then(r => r.blob()).then(b => URL.createObjectURL(b)).catch(() => { covers.delete(e.ep); return null; }));
  covers.get(e.ep).then(u => u ? img.src = u : img.remove()); return img;
}
// Live: it is on the YouTube channel. Not out yet: made, zip waiting. Making: it does not exist yet. An EP that is only being zipped again keeps its status.
const status = e => e.url ? "Live" : e.making ? "Making" : "Not out yet";
const line = e => [h("small", {}, status(e)), e.views != null && h("small", {}, count(e.views))];
const n0 = n => n.toLocaleString("en"), count = n => n == null ? null : n0(n) + (n === 1 ? " view" : " views"), out_ = { target: "_blank", rel: "noopener" };
function home() {
  const p = starting() ? null : progress, lone = p ? p.single : mem.get("asked")?.single, soon = p?.name || mem.get("asked")?.name || "", [n, ...rest] = soon && running() && !lone && !p?.test && !S.eps.some(e => e.ep === soon) ? [{ ep: soon, making: true, tracks: [] }, ...S.eps] : S.eps;
  const tile = e => h("a", { class: "tile tap", ...(e.url ? { href: e.url, ...out_ } : { href: pageOf(e) }), }, e.ep, line(e));
  const waiting = e => h("a", { class: "tile tap", href: "#/single/" + encodeURIComponent(e.ep) }, e.ep, line(e));
  return [h("header", { class: "big" }, logo(), h("h1", {}, "Beats Automation"), left()), say(), h("a", { class: "go tap create", href: "#/create" }, "Create"),
    h("div", { class: "home" }, n && h("a", { class: "latest tap", href: n.making ? "#/create" : pageOf(n)}, h("div", {}, h("span", {}, n.ep), line(n)), coverOf(n)),
      h("div", { class: "tiles" }, S.singles.map(waiting), rest.map(tile))),
    h("div", { class: "charts" }, S.money.length ? h("section", { class: "group" }, h("h2", {}, "Best sellers"), h("ul", { class: "list" }, S.money.map((r, i) => h("li", {}, h(r.url ? "a" : "span", { class: "song", href: r.url, ...(r.url ? out_ : {}) }, h("i", {}, String(i + 1)), h("b", {}, r.title)))))) : null)];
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
let idle = true;                                                  // nothing was played yet: the first song of the page is ready in the player
const playable = e => e.tracks.filter(x => x.file).map(x => ({ ...x, ep: e.ep, cover: e.cover }));
function offer() {                                                 // only on a project or a single, never on Home or Create
  const p = page(), here = p.name === "project" ? S.eps.find(x => x.ep === p.id) : p.name === "single" ? S.singles.find(x => x.ep === p.id) : null;
  if (idle) { Q = here ? playable(here) : []; at = Q.length ? 0 : -1; }
  const show = !!here && at >= 0; deck.hidden = !show; document.body.classList.toggle("playing", show);
}

async function fetchBeat(t) {
  const id = idOf(t);
  if (!sound.has(id)) { const p = raw(t.file, t.from).then(r => r.arrayBuffer()).then(b => URL.createObjectURL(new Blob([b], { type: "audio/mpeg" }))); sound.set(id, p); p.catch(() => sound.delete(id)); }
  return sound.get(id);
}
async function start(list, i) {
  Q = list; at = i; ready = idle = false; const me = ++turn, t = Q[at]; offer();
  A.src = silence; A.play().catch(() => {}); light();                    // a phone only allows sound that starts with the tap
  try {
    const u = await fetchBeat(t); if (me !== turn) return;
    A.src = u; ready = true; await A.play();
  } catch (e) { if (me === turn && !["AbortError", "NotAllowedError"].includes(e.name)) { ready = false; idle = true; light(); return; } }
  if (me === turn) { media(t); light(); }
}
const toggle = () => { if (idle && Q[at]) return start(Q, at); if (!ready) return; A.paused ? A.play().catch(() => {}) : A.pause(); };
const skip = d => { if (Q[at + d]) start(Q, at + d); };
const back = () => { if (ready && (A.currentTime > 3 || !Q[at - 1])) { A.currentTime = 0; light(); } else skip(-1); };
const tapBeat = (e, t) => { const l = playable(e), i = l.findIndex(x => idOf(x) === idOf(t)); Q[at] && idOf(Q[at]) === idOf(t) ? toggle() : start(l, i); };
function media(t) {
  if (!("mediaSession" in navigator)) return; const m = navigator.mediaSession;
  m.metadata = new MediaMetadata({ title: t.title, artist: "CVK Instrumentals", album: t.ep, artwork: [{ src: new URL("icons/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }] });
  const on = { play: toggle, pause: toggle, previoustrack: Q[at - 1] ? () => skip(-1) : null, nexttrack: Q[at + 1] ? () => skip(1) : null, seekto: d => { A.currentTime = d.seekTime; } };
  for (const [k, f] of Object.entries(on)) try { m.setActionHandler(k, f); } catch {}
}
let shownArt = "";
function light() {
  const t = Q[at]; root.querySelectorAll("[data-id]").forEach(e => { const on = !idle && !!t && e.dataset.id === idOf(t), plays = on && ready && !A.paused; e.closest("li").classList.toggle("on", on); e.setAttribute("aria-pressed", String(plays)); e.querySelector("path").setAttribute("d", plays ? PAUSE : PLAY); });
  if (!t) return;
  const go = ready && !A.paused, len = ready ? A.duration : NaN, name = go ? "Pause" : "Play"; bar.title.textContent = t.title; bar.sub.textContent = !ready && !idle ? "Loading" : t.ep === t.title ? "Single" : t.ep;
  if (bar.play.getAttribute("aria-label") !== name) { bar.play.setAttribute("aria-label", name); bar.play.querySelector("path").setAttribute("d", go ? PAUSE : PLAY); }
  bar.play.disabled = !ready && !idle; bar.slide.disabled = !ready; bar.next.disabled = !Q[at + 1];
  if (!sliding) { bar.slide.value = ready && len ? Math.round(1000 * A.currentTime / len) : 0; bar.now.textContent = clock(ready ? A.currentTime : 0); }
  bar.end.textContent = clock(len); bar.slide.style.setProperty("--done", bar.slide.value / 10 + "%");
  if (shownArt !== t.ep) { shownArt = t.ep; bar.art.replaceChildren(coverOf({ ep: t.ep, cover: t.cover }) || h("img", { src: "icons/icon-192.png", alt: "" })); }
}
bar.slide.addEventListener("input", () => { sliding = true; bar.now.textContent = clock(bar.slide.value / 1000 * A.duration); bar.slide.style.setProperty("--done", bar.slide.value / 10 + "%"); });
bar.slide.addEventListener("change", () => { if (ready) A.currentTime = bar.slide.value / 1000 * A.duration; sliding = false; light(); });
for (const ev of ["play", "pause", "loadedmetadata", "seeked"]) A.addEventListener(ev, light);
A.addEventListener("timeupdate", () => { light(); if (ready && Q[at + 1] && A.currentTime > A.duration / 2) fetchBeat(Q[at + 1]).catch(() => {}); });
A.addEventListener("ended", () => { if (!ready) return; if (Q[at + 1]) skip(1); else { A.currentTime = 0; light(); } });
addEventListener("keydown", e => { if (e.code === "Space" && at >= 0 && !e.target.closest("button, a, input, textarea")) { e.preventDefault(); toggle(); } });

// the focus is pain: a new EP starts with six pain songs, every pain style in turn
function six() {
  const pain = S.styles.filter(s => s.group === "Pain").sort((a, b) => a.n - b.n).map(s => s.name);
  return pain.length ? Array.from({ length: MAX }, (_, i) => pain[i % pain.length]) : [];
}
const clean = v => v.replace(/[^\p{L}\p{N}_ '&.,!()-]/gu, "");
function create() {
  if (running()) return making();
  const mine = progress ? !progress.test : run && run.id > (mem.get("asked")?.after ?? Infinity);
  if (run && run.conclusion !== "success" && mine && mem.get("seen") !== run.id) return stopped();
  const single = mem.get("kind") === "single", most = single ? 1 : MAX, best = S.styles.find(s => s.top) || S.styles[0];
  picked ??= single ? (best ? [best.name] : []) : six();
  const kind = (name, v) => h("button", { type: "button", "aria-pressed": String(single === v), "data-k": "k" + name, onclick: () => { mem.set("kind", v ? "single" : "ep"); picked = null; drawn = ""; draw("k" + name); } }, name);
  const at = n => S.styles.find(s => s.name === n), names = [...new Set(["Pain", "Rap and trap", "Afro", "Drill", ...S.styles.map(s => s.group)])];
  const tap = s => { if (picked.includes(s.name)) picked = picked.filter(x => x !== s.name); else if (single) picked = [s.name]; else if (picked.length < MAX) picked = [...picked, s.name]; else return; draw(s.name); };
  const what = "EP name", box = h("input", { class: "key name", type: "text", maxlength: "40", placeholder: what, "aria-label": what, autocomplete: "off", "data-k": "name" }), taken = h("em", {}), field = h("div", { class: "field" }, box, taken);
  const go = h("button", { type: "button", class: "go tap", "data-k": "go", onclick: () => make(picked, single, single ? "" : typed.trim()) }, wrong ? "Try again" : single ? "Make single" : "Make EP");
  const check = () => {                                          // a name that he already has goes red and can't be made
    const t = typed.trim(), dup = !single && !!t && S.names.includes(slug(t));
    field.classList.toggle("taken", dup); taken.textContent = dup ? "Used" : "";
    go.disabled = busyTap || !S.styles.length || (!single && !slug(t)) || dup || !picked.length;
  };
  box.value = typed; box.addEventListener("input", () => { const v = clean(box.value); if (v !== box.value) box.value = v; typed = v; check(); }); check();
  return [top_("Create", left()), h("div", { class: "kind", role: "group", "aria-label": "What to make" }, kind("EP", false), kind("Single", true)), single ? null : field, h("div", { class: "bars" + (single ? " one" : ""), "aria-hidden": "true" }, Array.from({ length: most }, (_, i) => h("span", { class: picked[i] ? "on" : null }))),
    h("div", { class: "groups" }, names.map(g => { const of = S.styles.filter(s => s.group === g); return of.length && h("section", { class: "group" }, h("h2", {}, g), h("div", { class: "picks" }, of.map(s => {
      const n = picked.filter(x => x === s.name).length, on = n > 0;
      const best = s.top && h("small", {}, "Best seller"), name = h("button", { type: "button", class: "name_", "aria-pressed": String(on), "data-k": s.name, onclick: () => tap(s) }, s.short);
      if (single) return h("div", { class: "pick tap" + (on ? " on" : "") }, best, name);
      const step = (sign, word, off, go_) => h("button", { type: "button", "aria-label": `${word} ${s.short}`, disabled: off, "data-k": s.name + sign, onclick: go_ }, sign);          // more than one song of the same style
      return h("div", { class: "pick many tap" + (on ? " on" : "") }, best, on && h("div", { class: "step" }, step("−", "One less", false, () => { const at_ = picked.lastIndexOf(s.name); picked = picked.filter((_, k) => k !== at_); draw(n > 1 ? s.name + "−" : s.name); }), h("b", {}, String(n)), step("+", "One more", picked.length >= MAX, () => { if (picked.length < MAX) { picked = [...picked, s.name]; draw(s.name + "+"); } })), name);
    }))); })),
    say(), go];
}
function rows(beats) {
  return h("div", { class: "beats" }, beats.map((b, n) => { const s = S.styles.find(x => x.name === b.style) || { short: b.style };
    return h("div", { class: "beat" + (b.state === "Failed" ? " failed" : "") }, h("div", { class: "fill", "aria-hidden": "true", css: { width: (b.part || 0) + "%" } }), beats.length > 1 && h("i", {}, String(n + 1)), h("div", {}, h("b", {}, s.short), h("small", {}, b.state))); }));
}
function making() {
  const beats = (starting() ? null : progress)?.beats || (mem.get("asked")?.styles || []).map(s => ({ style: s, state: "Waiting", part: 0 }));
  const full = beats.length > 0 && beats.every(b => b.state === "Done");      // the songs are done; the cover and the zip still have to be made
  return [top_(full ? "Almost done" : "Making it"), rows(beats), full && loader(), say()];
}
function stopped() {
  const beats = (progress?.beats || (mem.get("asked")?.styles || []).map(s => ({ style: s, part: 0 }))).map(b => b.state === "Done" ? b : { ...b, state: "Failed", part: 100 });
  return [top_("It stopped"), beats.length ? rows(beats) : null,
    h("button", { type: "button", class: "go tap", disabled: busyTap, onclick: () => make(beats.map(b => b.style), !!(progress ? progress.single : mem.get("asked")?.single), progress?.name || mem.get("asked")?.name || "", (progress ? progress.beats.map(b => b.title || "").join("|") : mem.get("asked")?.titles) || "") }, "Try again"),
    h("a", { class: "link", href: "#/create", onclick: () => { mem.set("seen", run.id); draw(); } }, "Choose styles again")];
}
// the songs are named after they are heard: play one, type over its title, save. GitHub then puts the names on the files in the zip
const zips = new Map(); let draft = null;                         // the titles he typed and did not save yet
const renaming = e => { const r = mem.get("renaming"); return r && (!e || r.ep === e.ep) ? r : null; };
const fit = el => { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; };
async function save(e, titles, name) {
  if (busyTap) return; busyTap = true;
  try { await ask("/actions/workflows/rename.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main", inputs: { ep: e.ep, titles: titles.join("|"), name } }) }); mem.set("renaming", { ep: e.ep, titles, name, tag: e.tag, at: Date.now() }); draft = null; }
  catch { draft = { ep: e.ep, titles, name, failed: true }; }
  finally { busyTap = false; drawn = ""; draw(); again(); }
}
const loader = () => h("div", { class: "load", role: "status", "aria-label": "Loading" }, h("span", { class: "eq", "aria-hidden": "true" }, h("i", {}), h("i", {}), h("i", {}), h("i", {}), h("i", {})));
function project(e) {
  if (!e) return home();
  const pic = coverOf(e, "cover"), busy = renaming(e), was = e.tracks.map(t => t.title), can = !!e.tag && !e.url && !busy;
  const names = busy ? busy.titles : draft?.ep === e.ep ? draft.titles : [...was], mine = new Set(was.map(keyOf)), have = new Set(S.have.filter(k => !mine.has(k))), tidy = t => t.trim().replace(/\s+/g, " ");
  let call = (busy || (draft?.ep === e.ep ? draft : {})).name || e.ep; const typed_ = () => { draft = { ep: e.ep, titles: names, name: call }; };      // the name of the project itself
  const get = h("a", { class: "go tap", target: "_blank", rel: "noopener", hidden: true }, "Download"), keep = h("button", { type: "button", class: "go tap", hidden: true, onclick: () => save(e, names.map(tidy), tidy(call) === e.ep ? "" : tidy(call)) }, draft?.ep === e.ep && draft.failed ? "Try again" : was.length > 1 ? "Save names" : "Save name");
  const zip = () => { const u = zips.get(e.tag); if (u) get.href = u; get.hidden = !u || !!busy || !keep.hidden; };
  if (e.tag && !zips.has(e.tag)) ask(`/releases/tags/${encodeURIComponent(e.tag)}`).then(r => r.json()).then(r => { const a = r.assets?.[0]; if (a && a.browser_download_url.startsWith(`https://github.com/${OWNER}/`)) { zips.set(e.tag, a.browser_download_url); zip(); } }).catch(() => {});
  const lines = e.tracks.map((t, n) => {
    const box = h("textarea", { class: "title_", rows: "1", maxlength: "60", readonly: !can, "aria-label": `Title of song ${n + 1}`, autocomplete: "off", enterkeyhint: "done", "data-k": "t" + n }), em = h("em", {}); box.value = names[n];
    box.addEventListener("input", () => { const v = clean(box.value); if (v !== box.value) box.value = v; names[n] = v; typed_(); fit(box); check(); });
    box.addEventListener("keydown", k => { if (k.key === "Enter") { k.preventDefault(); box.blur(); } });
    box.addEventListener("blur", () => { if (!box.value.trim()) { box.value = names[n] = was[n]; fit(box); check(); } });
    const li = h("li", {}, was.length > 1 && h("i", { class: "num" }, String(n + 1)), t.file && h("button", { type: "button", class: "tri", "data-id": idOf(t), "aria-label": `Play ${t.title}`, "aria-pressed": "false", onclick: () => tapBeat(e, t) }, shape(PLAY)), box, em, can && h("span", { class: "pen", "aria-hidden": "true", onclick: () => box.focus() }, shape(PEN)));
    return { li, em, box };
  });
  const head = can && !e.single && h("textarea", { class: "title_", rows: "1", maxlength: "40", "aria-label": "Project name", autocomplete: "off", enterkeyhint: "done", "data-k": "ep" }), used = h("em", {});
  if (head) {
    head.value = call; head.addEventListener("input", () => { const v = clean(head.value); if (v !== head.value) head.value = v; call = v; typed_(); fit(head); check(); });
    head.addEventListener("keydown", k => { if (k.key === "Enter") { k.preventDefault(); head.blur(); } });
    head.addEventListener("blur", () => { if (!slug(head.value)) { head.value = call = e.ep; typed_(); fit(head); check(); } });
  }
  const top = top_(head ? h("span", { class: "call" }, head, used, h("span", { class: "pen", "aria-hidden": "true", onclick: () => head.focus() }, shape(PEN))) : call);
  const check = () => {                                          // a title that he already has goes red and can't be saved
    const keys = names.map(keyOf), bad = keys.map((k, n) => !!k && (have.has(k) || keys.indexOf(k) !== n)), changed = tidy(call) !== e.ep || names.some((t, n) => t.trim() !== was[n]), key_ = slug(call), dup = !!head && key_ !== slug(e.ep) && (S.names.includes(key_) || S.singles.some(x => slug(x.ep) === key_));
    top.classList.toggle("taken", dup); used.textContent = dup ? "Used" : ""; if (head && head.isConnected) fit(head);
    lines.forEach((l, n) => { l.li.classList.toggle("taken", bad[n]); l.em.textContent = bad[n] ? "Used" : ""; if (l.box.isConnected) fit(l.box); });
    keep.hidden = !can || !changed; keep.disabled = busyTap || dup || !key_ || bad.includes(true) || keys.includes(""); zip();
  };
  check();
  const side = h("div", { class: "side" }, pic, keep, get, busy && loader()), list = h("ul", { class: "list songs" }, lines.map(l => l.li));
  return [top, h("div", { class: "project" + (pic ? "" : " plain") }, pic ? [side, list] : [list, side]), say()];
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
  if (!key) { if (!root.querySelector(".key") || wrong) root.replaceChildren(h("main", { class: "page gate" }, h("div", { class: "stack" }, gate()))); drawn = ""; deck.hidden = true; document.body.classList.remove("playing"); return; }
  const p = page(), body = p.name === "create" ? create() : p.name === "project" ? project(S.eps.find(x => x.ep === p.id)) : p.name === "single" ? project(S.singles.find(x => x.ep === p.id)) : home();
  const now = JSON.stringify([p, S, picked, run?.id, run?.status, run?.conclusion, progress, wrong, busyTap, starting(), mem.get("seen"), mem.get("kind"), mem.get("renaming")]);
  if (now === drawn) return; const same = drawn && JSON.stringify(JSON.parse(drawn)[0]) === JSON.stringify(p); drawn = now;
  const ae = document.activeElement, hold = same && typeof focus !== "string" && /^(INPUT|TEXTAREA)$/.test(ae?.tagName) && root.contains(ae) ? [ae.dataset.k, ae.selectionStart, ae.selectionEnd] : null;
  const old = [...root.querySelectorAll(".beat .fill")].map(x => x.style.width);
  root.replaceChildren(h("main", { class: "page" }, h("div", { class: "stack" }, body)));
  root.querySelectorAll(".beat .fill").forEach((x, i) => { if (old[i] != null && old[i] !== x.style.width) { const w = x.style.width; x.style.width = old[i]; x.offsetWidth; x.style.width = w; } });
  if (typeof focus === "string") root.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  if (hold) { const x = root.querySelector(`[data-k="${CSS.escape(hold[0] || "")}"]`); if (x) { x.focus({ preventScroll: true }); try { x.setSelectionRange(hold[1], hold[2]); } catch {} } }
  root.querySelectorAll("textarea").forEach(fit);
  if (!same) scrollTo(0, 0);
  offer(); light();
}
addEventListener("hashchange", e => {
  const inside = u => /^#\/(create|project|single)/.test(new URL(u).hash);
  came = inside(e.newURL) && (inside(e.oldURL) ? came : true); history.replaceState({ came }, "");
  if (going) { going = false; if (inside(e.newURL)) return location.replace("#/"); }          // the arrow always ends on Home
  wrong = ""; draw();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && key) watch(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
draw();
if (key) watch();

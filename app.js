// Viewer: 3D (model-viewer) / Turntable (video) / Views (rendered stills)
const mv = document.getElementById("mv");
const video = document.getElementById("spin");
const still = document.getElementById("still");
const tabs = document.querySelectorAll(".tab");
const panels = document.querySelectorAll(".stage__panel");
const viewBtns = document.querySelectorAll(".viewbar [data-view]");
const thumbBtns = document.querySelectorAll("#thumbs [data-view]");
const spinBtn = document.getElementById("toggleSpin");

const ORDER = ["front", "right", "back", "left", "top", "threequarter"];
// camera orbit per named view (theta, phi, radius)
const R = matchMedia("(max-width: 520px)").matches ? "1.02m" : "0.82m";
const ORBITS = {
  front: `0deg 82deg ${R}`,
  right: `-90deg 82deg ${R}`,
  back: `180deg 82deg ${R}`,
  left: `90deg 82deg ${R}`,
  top: `0deg 1deg ${R === "0.82m" ? "1.05m" : "1.25m"}`,
  threequarter: `35deg 72deg ${R}`,
};
mv.cameraOrbit = ORBITS.front;
const LABELS = { front: "Front", right: "Right side", back: "Back", left: "Left side", top: "Top", threequarter: "Three-quarter" };
let mode = "3d";
let current = "front";

function setMode(next) {
  mode = next;
  tabs.forEach(t => { const on = t.dataset.mode === next; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", on); });
  panels.forEach(p => p.classList.toggle("is-active", p.dataset.panel === next));
  if (next === "spin") { video.currentTime = 0; video.play().catch(() => {}); } else { video.pause(); }
  document.querySelector(".viewbar").style.display = next === "spin" ? "none" : "";
}

function setView(name, { fromUser = true } = {}) {
  current = name;
  viewBtns.forEach(b => b.classList.toggle("is-active", b.dataset.view === name));
  thumbBtns.forEach(b => b.classList.toggle("is-active", b.dataset.view === name));
  if (mode === "3d") {
    if (fromUser) setAutoRotate(false);
    mv.cameraOrbit = ORBITS[name];
    mv.resetTurntableRotation?.(0);
  } else if (mode === "views") {
    still.style.opacity = 0;
    setTimeout(() => { still.src = `assets/views/${name}.webp`; still.alt = LABELS[name] + " view"; still.style.opacity = 1; }, 150);
  }
}

// ---- Camera orbit spin: the camera circles the figure slowly; press and hold to pause ----
const SPIN_SPEED = 0.26;            // radians per second (about 15 degrees/s, one lap in ~24 s)
let spinning = false, held = false, lastT = 0, rafId = 0, theta = null;

function spinLoop(t) {
  if (!spinning) return;
  if (!held && mv.loaded) {
    const dt = lastT ? Math.min((t - lastT) / 1000, 0.1) : 0;
    const o = mv.getCameraOrbit();
    if (theta === null) theta = o.theta;          // resync after a hold, a drag or a view jump
    theta += SPIN_SPEED * dt;
    mv.cameraOrbit = `${theta}rad ${o.phi}rad ${o.radius}m`;
    mv.jumpCameraToGoal();
  }
  lastT = t;
  rafId = requestAnimationFrame(spinLoop);
}

function setAutoRotate(on) {
  spinning = on;
  cancelAnimationFrame(rafId);
  if (on) { lastT = 0; theta = null; rafId = requestAnimationFrame(spinLoop); }
  spinBtn.classList.toggle("is-on", on);
  spinBtn.setAttribute("aria-pressed", on);
  spinBtn.textContent = on ? "⟳ Spinning" : "⟳ Spin";
}

// Hold the figure to pause; let go and the camera carries on from wherever you dragged it.
mv.addEventListener("pointerdown", () => { held = true; mv.classList.add("is-held"); });
const release = () => { if (!held) return; held = false; lastT = 0; theta = null; mv.classList.remove("is-held"); };
window.addEventListener("pointerup", release);
window.addEventListener("pointercancel", release);
window.addEventListener("blur", release);

tabs.forEach(t => t.addEventListener("click", () => { setMode(t.dataset.mode); setView(current, { fromUser: false }); }));
viewBtns.forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
thumbBtns.forEach(b => b.addEventListener("click", () => {
  if (mode === "spin") setMode("views");
  setView(b.dataset.view);
  document.querySelector(".stage").scrollIntoView({ behavior: "smooth", block: "center" });
}));
spinBtn.addEventListener("click", () => {
  if (mode !== "3d") setMode("3d");
  setAutoRotate(!spinning);
});
// start with the slow orbit running, unless the viewer prefers reduced motion
setAutoRotate(!matchMedia("(prefers-reduced-motion: reduce)").matches);
document.querySelector(".arrow--l").addEventListener("click", () => step(-1));
document.querySelector(".arrow--r").addEventListener("click", () => step(1));
function step(d) { const i = (ORDER.indexOf(current) + d + ORDER.length) % ORDER.length; setView(ORDER[i]); }
document.addEventListener("keydown", e => {
  if (e.target.closest("input")) return;
  if (e.key === "ArrowRight") step(1);
  if (e.key === "ArrowLeft") step(-1);
});

// Likes
const likeBtn = document.getElementById("likeBtn"), likes = document.getElementById("likes");
likeBtn.addEventListener("click", () => {
  const on = likeBtn.classList.toggle("liked");
  likes.textContent = (+likes.textContent + (on ? 1 : -1)).toString();
  likeBtn.firstChild.textContent = on ? "♥ " : "♡ ";
});

// Drop countdown
const DROP = new Date("2026-12-12T10:00:00");
const cd = document.getElementById("countdown");
function tick() {
  let s = Math.max(0, (DROP - new Date()) / 1000);
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60);
  cd.textContent = d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
}
tick(); setInterval(tick, 30000);

import type { GiftTheme } from '@/lib/gift/themes';

/**
 * Shared runtime for every generated gift experience.
 *
 * The generated document is fully self-contained: styles and behaviour are
 * inlined, media is embedded as data URLs, and nothing is fetched from the
 * network. It runs inside a sandboxed iframe in receiver mode and as a plain
 * standalone HTML file when exported.
 */

export const GIFT_CHANNEL = 'artifex-gift';

export function buildGiftStyles(theme: GiftTheme): string {
  const c = theme.colors;
  return `
:root{
  --g-bg:${c.background};
  --g-bg-alt:${c.backgroundAlt};
  --g-surface:${c.surface};
  --g-surface-strong:${c.surfaceStrong};
  --g-primary:${c.primary};
  --g-primary-soft:${c.primarySoft};
  --g-secondary:${c.secondary};
  --g-text:${c.text};
  --g-muted:${c.textMuted};
  --g-border:${c.border};
  --g-display:${theme.fonts.display};
  --g-body:${theme.fonts.body};
}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0}
body{
  min-height:100vh;
  background:
    radial-gradient(1200px 600px at 50% -10%, var(--g-primary-soft) 0%, transparent 60%),
    var(--g-bg);
  color:var(--g-text);
  font-family:var(--g-body);
  -webkit-font-smoothing:antialiased;
  line-height:1.55;
  overflow-x:hidden;
}
.g-stage{position:relative;min-height:100vh;display:flex;flex-direction:column}
.g-stage-inner{flex:1;width:100%;max-width:760px;margin:0 auto;padding:clamp(20px,5vw,48px) clamp(16px,4vw,32px) 96px}
.g-screen{display:none;animation:g-fade .5s ease both}
.g-screen[data-active="true"]{display:block}
@keyframes g-fade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.g-card{
  background:var(--g-surface);
  border:1px solid var(--g-border);
  border-radius:24px;
  padding:clamp(20px,4vw,36px);
  box-shadow:0 24px 60px -32px rgba(0,0,0,.45);
  margin:0 auto;
}
.g-eyebrow{
  font-size:11px;letter-spacing:.22em;text-transform:uppercase;
  color:var(--g-muted);margin:0 0 14px;font-weight:600;
}
.g-title{
  font-family:var(--g-display);
  font-size:clamp(28px,6.5vw,44px);
  line-height:1.1;margin:0 0 14px;font-weight:600;
  letter-spacing:-.01em;
}
.g-title-sm{font-size:clamp(22px,4.5vw,30px)}
.g-sub{color:var(--g-muted);margin:0 0 22px;font-size:clamp(15px,2.4vw,17px)}
.g-body{font-size:16px;color:var(--g-text);opacity:.92;white-space:pre-wrap}
.g-note{
  border-left:3px solid var(--g-primary);
  padding:6px 0 6px 16px;margin:22px 0;
  font-family:var(--g-display);font-size:18px;font-style:italic;
}
.g-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}
.g-btn{
  appearance:none;border:1px solid var(--g-border);background:var(--g-surface-strong);
  color:var(--g-text);font:inherit;font-weight:600;font-size:15px;
  padding:14px 22px;border-radius:999px;cursor:pointer;
  min-height:48px;transition:transform .18s ease,background .18s ease,opacity .18s;
}
.g-btn:hover{transform:translateY(-1px)}
.g-btn:active{transform:translateY(0)}
.g-btn:disabled{opacity:.45;cursor:not-allowed;transform:none}
.g-btn-primary{background:var(--g-primary);border-color:var(--g-primary);color:#fff}
.g-btn-ghost{background:transparent}
.g-btn-wide{width:100%}
.g-hero{text-align:center;padding:clamp(12px,4vw,28px) 0}
.g-heart-emoji{font-size:52px;line-height:1;display:block;margin-bottom:8px}
.g-photo{
  width:100%;height:auto;display:block;border-radius:16px;object-fit:cover;
  max-height:420px;
}
.g-polaroid{
  background:#fff;padding:12px 12px 34px;border-radius:6px;
  box-shadow:0 18px 40px -24px rgba(0,0,0,.55);
  transform:rotate(-1.5deg);
}
.g-polaroid:nth-child(even){transform:rotate(1.5deg)}
.g-polaroid img{border-radius:2px;max-height:320px;object-fit:cover;width:100%}
.g-polaroid-cap{font-family:var(--g-display);font-size:14px;color:#4a4a4a;text-align:center;padding-top:10px}
.g-gallery{display:grid;gap:18px;grid-template-columns:1fr;margin:22px 0}
@media(min-width:560px){.g-gallery{grid-template-columns:repeat(2,1fr)}}
.g-timer{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:22px 0}
.g-timer-cell{background:var(--g-surface-strong);border-radius:14px;padding:12px 6px;text-align:center}
.g-timer-num{font-family:var(--g-display);font-size:clamp(20px,5vw,28px);font-weight:700;display:block;font-variant-numeric:tabular-nums}
.g-timer-label{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--g-muted)}
.g-hold{
  position:relative;width:132px;height:132px;margin:26px auto 8px;
  display:grid;place-items:center;border-radius:50%;cursor:pointer;
  background:radial-gradient(circle at 50% 45%,var(--g-primary-soft),transparent 70%);
  touch-action:none;user-select:none;-webkit-user-select:none;
  border:2px solid var(--g-border);
}
.g-hold:focus-visible{outline:3px solid var(--g-primary);outline-offset:4px}
.g-hold{touch-action:manipulation}
.g-hold[data-holding="true"]{touch-action:none}
.g-hold[data-holding="true"] .g-hold-heart{animation:g-heartbeat 1.1s ease-in-out infinite;filter:none}
@keyframes g-heartbeat{0%,100%{transform:scale(1)}30%{transform:scale(1.12)}60%{transform:scale(1.04)}}
.g-hold[data-holding="true"]{box-shadow:0 0 0 6px var(--g-primary-soft),0 0 34px var(--g-primary-soft)}
.g-hold-heart{font-size:46px;filter:grayscale(.35);transition:filter .2s,transform .2s;pointer-events:none}
.g-hold[data-progress="1"] .g-hold-heart{filter:none;transform:scale(1.06)}
.g-hold-ring{position:absolute;inset:-2px;border-radius:50%;transform:rotate(-90deg);pointer-events:none}
.g-hold-ring circle{fill:none;stroke:var(--g-primary);stroke-width:4;stroke-linecap:round;transition:stroke-dashoffset .12s linear}
.g-scratch-wrap{position:relative;border-radius:18px;overflow:hidden;background:var(--g-surface-strong);margin:22px 0}
.g-scratch-content{padding:28px;text-align:center;min-height:190px;display:grid;place-items:center}
.g-scratch-canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}
.g-candle{position:relative;width:80px;height:150px;margin:18px auto;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}
.g-candle-body{width:26px;height:96px;border-radius:8px;background:linear-gradient(180deg,var(--g-primary-soft),var(--g-primary));box-shadow:inset 0 -8px 12px rgba(0,0,0,.15)}
.g-flame{
  width:16px;height:26px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;
  background:radial-gradient(circle at 50% 70%,#fff6c4,#ffb03a 55%,#ff6a00 100%);
  margin-bottom:6px;transform-origin:50% 100%;
  animation:g-flicker 1.1s ease-in-out infinite;
  transition:opacity .35s,transform .35s;
}
.g-candle[data-out="true"] .g-flame{opacity:0;transform:scale(.2)}
@keyframes g-flicker{0%,100%{transform:scale(1) rotate(-2deg)}50%{transform:scale(1.08) rotate(2deg)}}
.g-envelope-grid{display:grid;gap:14px;grid-template-columns:1fr;margin:20px 0}
@media(min-width:600px){.g-envelope-grid{grid-template-columns:repeat(2,1fr)}}
.g-envelope{
  text-align:left;width:100%;border:1px solid var(--g-border);border-radius:16px;
  background:var(--g-surface-strong);padding:18px;cursor:pointer;font:inherit;color:inherit;
  min-height:88px;transition:transform .18s ease;
}
.g-envelope:hover{transform:translateY(-2px)}
.g-envelope-title{font-family:var(--g-display);font-size:17px;display:block;margin-bottom:4px}
.g-envelope-hint{font-size:12px;color:var(--g-muted)}
.g-envelope-body{display:none;margin-top:14px;padding-top:14px;border-top:1px dashed var(--g-border)}
.g-envelope[data-open="true"] .g-envelope-body{display:block}
.g-envelope[data-locked="true"]{opacity:.65}
.g-song{
  display:flex;gap:14px;align-items:center;padding:14px;border-radius:16px;
  background:var(--g-surface-strong);border:1px solid var(--g-border);margin-bottom:12px;
}
.g-song-cover{width:56px;height:56px;border-radius:12px;object-fit:cover;flex-shrink:0;background:var(--g-primary-soft)}
.g-song-meta{flex:1;min-width:0}
.g-song-title{font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.g-song-artist{font-size:12px;color:var(--g-muted)}
.g-song-note{font-size:13px;color:var(--g-muted);margin-top:4px}
.g-play{
  width:44px;height:44px;border-radius:50%;border:1px solid var(--g-border);
  background:var(--g-primary);color:#fff;cursor:pointer;font-size:16px;flex-shrink:0;
  display:grid;place-items:center;
}
.g-bars{display:flex;gap:3px;align-items:flex-end;height:18px;margin-left:8px}
.g-bars span{width:3px;background:var(--g-primary);border-radius:2px;height:5px;opacity:.4}
.g-bars[data-playing="true"] span{animation:g-bar .9s ease-in-out infinite;opacity:1}
.g-bars span:nth-child(2){animation-delay:.15s}
.g-bars span:nth-child(3){animation-delay:.3s}
.g-bars span:nth-child(4){animation-delay:.45s}
@keyframes g-bar{0%,100%{height:5px}50%{height:17px}}
.g-clue-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:22px 0}
.g-clue{
  aspect-ratio:1;border-radius:18px;border:1px solid var(--g-border);
  background:var(--g-surface-strong);display:grid;place-items:center;
  font-size:28px;cursor:pointer;color:inherit;transition:transform .2s,background .2s;
}
.g-clue[data-found="true"]{background:var(--g-primary-soft);transform:scale(.96)}
.g-clue-reveal{font-size:14px;color:var(--g-text);padding:8px;text-align:center;line-height:1.35}
.g-progress{height:6px;border-radius:999px;background:var(--g-border);overflow:hidden;margin:14px 0}
.g-progress > span{display:block;height:100%;width:0;background:var(--g-primary);transition:width .4s ease}
.g-footer{
  margin-top:40px;padding-top:18px;border-top:1px solid var(--g-border);
  text-align:center;font-size:11px;letter-spacing:.06em;color:var(--g-muted);
}
.g-footer strong{font-weight:600}
.g-logo{display:block;margin:0 auto 10px;max-height:44px;width:auto;border-radius:8px}
.g-voucher{
  margin:26px 0 0;padding:22px 18px;border-radius:16px;text-align:center;
  border:1px dashed var(--g-primary);background:var(--g-primary-soft);
}
.g-voucher .g-title{font-size:22px;margin:6px 0 4px}
.g-voucher-code{
  margin:14px 0 0;font-size:13px;letter-spacing:.08em;color:var(--g-muted);
}
.g-voucher-code strong{
  display:inline-block;margin-left:6px;padding:4px 10px;border-radius:8px;
  background:var(--g-surface-strong);color:var(--g-text);font-size:14px;letter-spacing:.14em;
}
.g-voucher-note{font-size:11px;line-height:1.5;color:var(--g-muted);margin:14px 0 0}
.g-confetti{position:fixed;inset:0;pointer-events:none;z-index:60}
.g-countdown{font-variant-numeric:tabular-nums;font-weight:600;color:var(--g-primary)}
.g-audio{width:100%;margin:14px 0}
.g-locked-note{font-size:13px;color:var(--g-muted);margin-top:8px}
.g-badge{
  display:inline-block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;
  padding:5px 10px;border-radius:999px;background:var(--g-primary-soft);color:var(--g-text);
  font-weight:600;margin-bottom:14px;
}
.g-center{text-align:center}
.g-muted{color:var(--g-muted)}
.g-mt{margin-top:22px}
.g-logo{max-height:36px;width:auto;margin:0 auto 12px;display:block}
/* ---------------------------------------------------- Phase 2 additions */
.g-giftbox{
  position:relative;width:190px;height:180px;margin:26px auto 6px;cursor:pointer;
  background:none;border:0;padding:0;display:block;color:inherit;font:inherit;
}
.g-giftbox:focus-visible{outline:3px solid var(--g-primary);outline-offset:8px;border-radius:16px}
.g-giftbox-base{
  position:absolute;left:14px;right:14px;bottom:0;height:110px;border-radius:12px;
  background:linear-gradient(180deg,var(--g-primary),var(--g-primary-soft));
  box-shadow:0 26px 48px -28px rgba(0,0,0,.6);
}
.g-giftbox-ribbon{
  position:absolute;left:50%;top:60px;bottom:0;width:18px;transform:translateX(-50%);
  background:var(--g-secondary);opacity:.85;border-radius:4px;
}
.g-giftbox-lid{
  position:absolute;left:0;right:0;top:58px;height:38px;border-radius:10px;
  background:var(--g-secondary);transform-origin:50% 100%;
  transition:transform .75s cubic-bezier(.2,.9,.3,1.15),opacity .75s ease;
  box-shadow:0 12px 22px -16px rgba(0,0,0,.5);
}
.g-giftbox-bow{
  position:absolute;left:50%;top:24px;transform:translateX(-50%);font-size:32px;line-height:1;
  transition:transform .75s ease,opacity .75s ease;
}
.g-giftbox[data-opened="true"] .g-giftbox-lid{transform:translateY(-84px) rotate(-18deg);opacity:0}
.g-giftbox[data-opened="true"] .g-giftbox-bow{transform:translate(-50%,-104px) scale(.75);opacity:0}
.g-giftbox-hint{font-size:12px;color:var(--g-muted);text-align:center;margin:0 0 18px}
.g-cake{position:relative;width:210px;height:150px;margin:22px auto 6px;cursor:pointer}
.g-cake:focus-visible{outline:3px solid var(--g-primary);outline-offset:8px;border-radius:16px}
.g-cake-tier{
  position:absolute;left:0;right:0;bottom:0;height:78px;border-radius:16px 16px 10px 10px;
  background:linear-gradient(180deg,var(--g-primary-soft),var(--g-primary));
  box-shadow:inset 0 -12px 18px rgba(0,0,0,.12);
}
.g-cake-icing{
  position:absolute;left:-4px;right:-4px;bottom:66px;height:20px;border-radius:14px;
  background:var(--g-surface-strong);
}
.g-cake-candles{position:absolute;left:0;right:0;bottom:80px;display:flex;justify-content:center;gap:18px}
.g-candle-mini{width:8px;height:28px;border-radius:3px;background:var(--g-secondary);position:relative}
.g-candle-mini::after{
  content:"";position:absolute;left:50%;top:-12px;width:8px;height:13px;transform:translateX(-50%);
  border-radius:50% 50% 50% 50%/60% 60% 40% 40%;
  background:radial-gradient(circle at 50% 70%,#fff6c4,#ffb03a 55%,#ff6a00 100%);
  animation:g-flicker 1.1s ease-in-out infinite;
  transition:opacity .35s ease;
}
.g-cake[data-out="true"] .g-candle-mini::after{opacity:0;animation:none}
.g-emotion{display:flex;align-items:center;gap:12px;margin:18px 0}
.g-emotion-track{flex:1;height:10px;border-radius:999px;background:var(--g-border);overflow:hidden}
.g-emotion-fill{
  display:block;height:100%;width:0;border-radius:999px;
  background:linear-gradient(90deg,var(--g-primary),var(--g-secondary));
  transition:width .55s cubic-bezier(.2,.8,.3,1);
}
.g-emotion-label{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--g-muted);min-width:86px;text-align:right}
.g-env-status{
  display:inline-block;margin-top:10px;font-size:10px;letter-spacing:.12em;
  text-transform:uppercase;color:var(--g-muted);border:1px solid var(--g-border);
  border-radius:999px;padding:3px 9px;
}
.g-env-status[data-available="true"]{color:var(--g-primary);border-color:var(--g-primary)}
.g-env-audio{margin-top:12px}
.g-env-lock{margin-top:10px;font-size:12px;color:var(--g-muted)}
.g-dodge{transition:transform .28s cubic-bezier(.2,.8,.3,1)}
.g-answer-chosen{font-size:12px;color:var(--g-primary);margin-top:10px;font-weight:600}
.g-btn[data-chosen="true"]{border-color:var(--g-primary);box-shadow:0 0 0 1px var(--g-primary) inset}
.g-polaroid img{aspect-ratio:4/5}
.g-timer-4{grid-template-columns:repeat(4,1fr)}
@media (prefers-reduced-motion: reduce){
  *,*::before,*::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}
  .g-screen{animation:none}
}
`;
}

/**
 * Behaviour shared by all templates. Kept dependency-free and defensive: every
 * feature degrades to a visible manual alternative when its API is missing.
 */
export const GIFT_RUNTIME_SCRIPT = String.raw`
(function(){
  "use strict";
  var doc = document;
  var CHANNEL = "artifex-gift";
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) { reduceMotion = false; }

  function all(selector, root) {
    return Array.prototype.slice.call((root || doc).querySelectorAll(selector));
  }

  function notify(type, detail) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ channel: CHANNEL, type: type, detail: detail || null }, "*");
      }
    } catch (e) { /* opaque sandbox */ }
  }

  /* ---------------------------------------------------------- screen flow */
  function showScreen(id) {
    if (!id) return;
    var target = doc.querySelector('[data-screen="' + id + '"]');
    if (!target) return;
    all(".g-screen").forEach(function (s) { s.setAttribute("data-active", "false"); });
    target.setAttribute("data-active", "true");
    try { target.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" }); } catch (e) { window.scrollTo(0, 0); }
    if (id === "final" || id === "celebration") notify("completed", { screen: id });
    var heading = target.querySelector("h1,h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      try { heading.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  doc.addEventListener("click", function (event) {
    var next = event.target.closest("[data-next]");
    if (next) {
      event.preventDefault();
      showScreen(next.getAttribute("data-next"));
      return;
    }
    var back = event.target.closest("[data-prev]");
    if (back) {
      event.preventDefault();
      showScreen(back.getAttribute("data-prev"));
    }
  });

  /* -------------------------------------------------------------- confetti */
  function confetti(host) {
    if (reduceMotion) return;
    var canvas = doc.createElement("canvas");
    canvas.className = "g-confetti";
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    (host || doc.body).appendChild(canvas);
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    var colors = ["#ff6b8b", "#ffd166", "#8be0c4", "#8ba4ff", "#ffffff"];
    var pieces = [];
    for (var i = 0; i < 140; i++) {
      pieces.push({
        x: Math.random() * canvas.width,
        y: -Math.random() * canvas.height * 0.4,
        w: (6 + Math.random() * 7) * dpr,
        h: (9 + Math.random() * 10) * dpr,
        vy: (2 + Math.random() * 3.5) * dpr,
        vx: (-1 + Math.random() * 2) * dpr,
        rot: Math.random() * Math.PI,
        vr: (-0.12 + Math.random() * 0.24),
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    var frames = 0;
    function tick() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frames < 320) {
        requestAnimationFrame(tick);
      } else {
        canvas.remove();
      }
    }
    requestAnimationFrame(tick);
  }

  all("[data-confetti]").forEach(function (btn) {
    btn.addEventListener("click", function () { confetti(); });
  });

  /* ------------------------------------------------------- hold to unlock */
  all("[data-hold]").forEach(function (el) {
    var duration = Number(el.getAttribute("data-hold")) || 3000;
    var circle = el.querySelector(".g-hold-ring circle");
    var radius = circle ? Number(circle.getAttribute("r")) || 62 : 62;
    var circumference = 2 * Math.PI * radius;
    if (circle) {
      circle.style.strokeDasharray = String(circumference);
      circle.style.strokeDashoffset = String(circumference);
    }
    var start = 0;
    var raf = 0;
    var holding = false;

    function reset() {
      holding = false;
      cancelAnimationFrame(raf);
      if (circle) circle.style.strokeDashoffset = String(circumference);
      el.setAttribute("data-progress", "0");
      el.removeAttribute("data-holding");
      doc.removeEventListener("touchmove", blockScroll, { passive: false });
    }

    // Scrolling is blocked only while the heart is actually being held, so the
    // rest of the page stays scrollable.
    function blockScroll(event) {
      if (holding && event.cancelable) event.preventDefault();
    }

    function complete() {
      reset();
      if (navigator.vibrate) { try { navigator.vibrate([30, 40, 60]); } catch (e) {} }
      showScreen(el.getAttribute("data-hold-target"));
      notify("unlocked", null);
    }

    function frame(now) {
      if (!holding) return;
      var pct = Math.min(1, (now - start) / duration);
      if (circle) circle.style.strokeDashoffset = String(circumference * (1 - pct));
      if (pct >= 1) { complete(); return; }
      raf = requestAnimationFrame(frame);
    }

    function begin(event) {
      if (event && event.cancelable) event.preventDefault();
      holding = true;
      start = performance.now();
      el.setAttribute("data-progress", "1");
      el.setAttribute("data-holding", "true");
      doc.addEventListener("touchmove", blockScroll, { passive: false });
      if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) {} }
      raf = requestAnimationFrame(frame);
    }

    el.addEventListener("pointerdown", begin);
    el.addEventListener("pointerup", reset);
    el.addEventListener("pointerleave", reset);
    el.addEventListener("pointercancel", reset);
    el.addEventListener("keydown", function (event) {
      if (event.key === " " || event.key === "Enter") { event.preventDefault(); begin(event); }
    });
    el.addEventListener("keyup", function (event) {
      if (event.key === " " || event.key === "Enter") reset();
    });
  });

  all("[data-hold-skip]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      showScreen(btn.getAttribute("data-hold-skip"));
      notify("unlocked", { method: "button" });
    });
  });

  /* ---------------------------------------------------------- scratch card */
  all("[data-scratch]").forEach(function (wrap) {
    var canvas = wrap.querySelector(".g-scratch-canvas");
    var revealBtn = wrap.querySelector("[data-scratch-reveal]");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var done = false;
    var drawing = false;

    function paint() {
      var rect = canvas.getBoundingClientRect();
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.globalCompositeOperation = "source-over";
      var gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      if (wrap.getAttribute("data-surface") === "silver") {
        gradient.addColorStop(0, "#d9dde3");
        gradient.addColorStop(0.5, "#aeb6c2");
        gradient.addColorStop(1, "#e6e9ee");
      } else {
        gradient.addColorStop(0, "#d8b25a");
        gradient.addColorStop(0.45, "#f3dc9a");
        gradient.addColorStop(1, "#b8912f");
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.font = "600 " + Math.round(13 * dpr) + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SCRATCH TO REVEAL", canvas.width / 2, canvas.height / 2);
      ctx.globalCompositeOperation = "destination-out";
    }

    function revealAll() {
      if (done) return;
      done = true;
      canvas.style.transition = "opacity .5s ease";
      canvas.style.opacity = "0";
      window.setTimeout(function () { canvas.style.display = "none"; }, 520);
      notify("scratch-revealed", null);
    }

    function progress() {
      try {
        var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        var cleared = 0;
        var total = 0;
        for (var i = 3; i < data.length; i += 40) {
          total++;
          if (data[i] === 0) cleared++;
        }
        return total === 0 ? 0 : cleared / total;
      } catch (e) { return 0; }
    }

    function scratch(event) {
      if (!drawing || done) return;
      var rect = canvas.getBoundingClientRect();
      var dpr = canvas.width / rect.width;
      var x = (event.clientX - rect.left) * dpr;
      var y = (event.clientY - rect.top) * dpr;
      ctx.beginPath();
      ctx.arc(x, y, 22 * dpr, 0, Math.PI * 2);
      ctx.fill();
      if (progress() > 0.45) revealAll();
    }

    canvas.addEventListener("pointerdown", function (event) {
      drawing = true;
      try { canvas.setPointerCapture(event.pointerId); } catch (e) {}
      scratch(event);
    });
    canvas.addEventListener("pointermove", scratch);
    canvas.addEventListener("pointerup", function () { drawing = false; });
    canvas.addEventListener("pointerleave", function () { drawing = false; });
    if (revealBtn) revealBtn.addEventListener("click", revealAll);
    paint();
    window.addEventListener("resize", function () { if (!done) paint(); });
  });

  /* ------------------------------------------------- birthday candle + mic */
  all("[data-candle-mic]").forEach(function (btn) {
    var wrap = doc.querySelector('[data-candle-wrap="' + btn.getAttribute("data-candle-mic") + '"]');
    var status = doc.querySelector('[data-candle-status="' + btn.getAttribute("data-candle-mic") + '"]');
    var stream = null;
    var audioCtx = null;
    var raf = 0;

    function setStatus(text) { if (status) status.textContent = text; }

    function stop() {
      cancelAnimationFrame(raf);
      if (stream) {
        stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
        stream = null;
      }
      if (audioCtx) {
        try { audioCtx.close(); } catch (e) {}
        audioCtx = null;
      }
      btn.setAttribute("data-listening", "false");
    }

    function extinguish() {
      if (wrap) wrap.setAttribute("data-out", "true");
      setStatus("Candle blown out. Happy birthday!");
      confetti();
      notify("candle-out", null);
      stop();
    }

    btn.addEventListener("click", function () {
      if (btn.getAttribute("data-listening") === "true") { stop(); setStatus("Listening stopped."); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus("This browser cannot use the microphone here. Tap the flame instead.");
        return;
      }
      setStatus("Requesting microphone permission...");
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        .then(function (mediaStream) {
          stream = mediaStream;
          var Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) { setStatus("Audio analysis is unavailable. Tap the flame instead."); stop(); return; }
          audioCtx = new Ctx();
          var source = audioCtx.createMediaStreamSource(mediaStream);
          var analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          var buffer = new Uint8Array(analyser.fftSize);
          var threshold = Number(wrap && wrap.getAttribute("data-threshold")) || 0.14;
          btn.setAttribute("data-listening", "true");
          setStatus("Listening... blow toward the microphone.");
          function analyse() {
            analyser.getByteTimeDomainData(buffer);
            var sum = 0;
            for (var i = 0; i < buffer.length; i++) {
              var v = (buffer[i] - 128) / 128;
              sum += v * v;
            }
            var rms = Math.sqrt(sum / buffer.length);
            if (rms > threshold) { extinguish(); return; }
            raf = requestAnimationFrame(analyse);
          }
          analyse();
        })
        .catch(function () {
          setStatus("Microphone permission was not granted. Tap the flame instead.");
          stop();
        });
    });

    window.addEventListener("pagehide", stop);
    window.addEventListener("beforeunload", stop);
  });

  all("[data-candle-tap]").forEach(function (flame) {
    flame.addEventListener("click", function () {
      var wrap = flame.closest("[data-candle-wrap]");
      if (wrap) wrap.setAttribute("data-out", "true");
      confetti();
      notify("candle-out", { method: "tap" });
    });
    flame.setAttribute("tabindex", "0");
    flame.setAttribute("role", "button");
    flame.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        flame.click();
      }
    });
  });

  /* ------------------------------------------------------------- envelopes */
  all("[data-envelope]").forEach(function (env) {
    env.addEventListener("click", function (event) {
      if (env.getAttribute("data-locked") === "true") return;
      if (event.target.closest("audio")) return;
      var open = env.getAttribute("data-open") === "true";
      env.setAttribute("data-open", open ? "false" : "true");
      env.setAttribute("aria-expanded", open ? "false" : "true");
      if (!open) notify("envelope-opened", { id: env.getAttribute("data-envelope") });
    });
  });

  /* ---------------------------------------------------------- audio players */
  all("[data-audio]").forEach(function (audio) {
    var id = audio.getAttribute("data-audio");
    var playBtn = doc.querySelector('[data-play="' + id + '"]');
    var bars = doc.querySelector('[data-bars="' + id + '"]');
    if (!playBtn) return;
    function sync() {
      var playing = !audio.paused && !audio.ended;
      playBtn.textContent = playing ? "❚❚" : "▶";
      playBtn.setAttribute("aria-label", playing ? "Pause audio" : "Play audio");
      if (bars) bars.setAttribute("data-playing", playing ? "true" : "false");
    }
    playBtn.addEventListener("click", function () {
      if (audio.paused) {
        all("audio").forEach(function (other) { if (other !== audio) { try { other.pause(); } catch (e) {} } });
        audio.play().catch(function () {
          playBtn.setAttribute("aria-label", "Audio could not start. Try again.");
        });
      } else {
        audio.pause();
      }
    });
    audio.addEventListener("play", sync);
    audio.addEventListener("pause", sync);
    audio.addEventListener("ended", sync);
    sync();
  });

  /* ------------------------------------------------------- elapsed / count */
  function pad(n) { return n < 10 ? "0" + n : String(n); }

  all("[data-elapsed]").forEach(function (el) {
    var target = new Date(el.getAttribute("data-elapsed"));
    if (isNaN(target.getTime())) {
      el.textContent = "Date unavailable";
      return;
    }
    function render() {
      var diff = Date.now() - target.getTime();
      var future = diff < 0;
      diff = Math.abs(diff);
      var days = Math.floor(diff / 86400000);
      var hours = Math.floor((diff % 86400000) / 3600000);
      var minutes = Math.floor((diff % 3600000) / 60000);
      var seconds = Math.floor((diff % 60000) / 1000);
      el.textContent = days + "d " + pad(hours) + "h " + pad(minutes) + "m " + pad(seconds) + "s" + (future ? " to go" : "");
    }
    render();
    window.setInterval(render, 1000);
  });

  all("[data-elapsed-parts]").forEach(function (el) {
    var target = new Date(el.getAttribute("data-elapsed-parts"));
    var parts = {
      days: el.querySelector('[data-part="days"]'),
      hours: el.querySelector('[data-part="hours"]'),
      minutes: el.querySelector('[data-part="minutes"]'),
      seconds: el.querySelector('[data-part="seconds"]')
    };
    if (isNaN(target.getTime())) {
      ["days", "hours", "minutes", "seconds"].forEach(function (key) {
        if (parts[key]) parts[key].textContent = "—";
      });
      var warning = doc.querySelector("[data-elapsed-warning]");
      if (warning) warning.hidden = false;
      return;
    }
    function renderParts() {
      var diff = Math.abs(Date.now() - target.getTime());
      var days = Math.floor(diff / 86400000);
      var hours = Math.floor((diff % 86400000) / 3600000);
      var minutes = Math.floor((diff % 3600000) / 60000);
      var seconds = Math.floor((diff % 60000) / 1000);
      if (parts.days) parts.days.textContent = String(days);
      if (parts.hours) parts.hours.textContent = pad(hours);
      if (parts.minutes) parts.minutes.textContent = pad(minutes);
      if (parts.seconds) parts.seconds.textContent = pad(seconds);
    }
    renderParts();
    window.setInterval(renderParts, 1000);
  });

  all("[data-countdown]").forEach(function (el) {
    var target = new Date(el.getAttribute("data-countdown"));
    if (isNaN(target.getTime())) {
      el.textContent = "Date unavailable";
      return;
    }
    function render() {
      var diff = target.getTime() - Date.now();
      if (diff <= 0) { el.textContent = "Today"; return; }
      var days = Math.floor(diff / 86400000);
      var hours = Math.floor((diff % 86400000) / 3600000);
      var minutes = Math.floor((diff % 3600000) / 60000);
      el.textContent = days + "d " + pad(hours) + "h " + pad(minutes) + "m";
    }
    render();
    window.setInterval(render, 30000);
  });

  /* --------------------------------------------------------- treasure hunt */
  all("[data-hunt]").forEach(function (hunt) {
    var clues = all("[data-clue]", hunt);
    var total = clues.length;
    var found = 0;
    var progressBar = hunt.querySelector("[data-hunt-progress]");
    var finalBox = hunt.querySelector("[data-hunt-final]");
    var hint = hunt.querySelector("[data-hunt-hint]");
    if (hint) {
      hint.addEventListener("click", function () {
        var nextClue = clues.filter(function (c) { return c.getAttribute("data-found") !== "true"; })[0];
        if (nextClue) {
          nextClue.setAttribute("data-found", "true");
          nextClue.setAttribute("aria-label", "Clue revealed");
          nextClue.innerHTML = '<span class="g-clue-reveal">' + nextClue.getAttribute("data-hint") + "</span>";
          found += 1;
          update();
        }
      });
    }
    function update() {
      if (progressBar) progressBar.style.width = Math.round((found / total) * 100) + "%";
      if (found >= total && finalBox) {
        finalBox.hidden = false;
        notify("hunt-complete", null);
      }
    }
    clues.forEach(function (clue) {
      clue.addEventListener("click", function () {
        if (clue.getAttribute("data-found") === "true") return;
        clue.setAttribute("data-found", "true");
        clue.innerHTML = '<span class="g-clue-reveal">' + (clue.getAttribute("data-reveal") || "") + "</span>";
        found++;
        update();
      });
    });
    update();
  });

  /* -------------------------------------------------------- gift box open */
  all("[data-giftbox]").forEach(function (box) {
    function openBox() {
      if (box.getAttribute("data-opened") === "true") return;
      box.setAttribute("data-opened", "true");
      box.setAttribute("aria-expanded", "true");
      confetti();
      notify("box-opened", null);
      var target = box.getAttribute("data-box-target");
      if (target) {
        window.setTimeout(function () { showScreen(target); }, reduceMotion ? 80 : 900);
      }
    }
    box.addEventListener("click", openBox);
    box.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openBox();
      }
    });
  });

  /* ------------------------------------------- playful (but escapable) no */
  all("[data-dodge]").forEach(function (btn) {
    var moves = 0;
    function dodge() {
      if (reduceMotion || moves >= 2) return;
      moves += 1;
      var x = (moves % 2 === 0 ? 1 : -1) * (16 + Math.round(Math.random() * 12));
      var y = -(6 + Math.round(Math.random() * 10));
      btn.style.transform = "translate(" + x + "px," + y + "px)";
    }
    btn.addEventListener("pointerenter", dodge);
    btn.addEventListener("focus", dodge);
    // Keyboard and screen-reader users always get a stationary, working button.
    btn.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") btn.style.transform = "";
    });
  });

  /* --------------------------------------------------- apology progress */
  all("[data-apology]").forEach(function (root) {
    var buttons = all("[data-answer]", root);
    var total = Number(root.getAttribute("data-questions")) || 2;
    var answered = {};
    var fill = root.querySelector("[data-emotion-fill]");
    var label = root.querySelector("[data-emotion-label]");
    function render() {
      var count = Object.keys(answered).length;
      if (fill) fill.style.width = Math.round((count / total) * 100) + "%";
      if (label) label.textContent = count + " / " + total + " answered";
    }
    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var question = btn.getAttribute("data-question") || "q";
        answered[question] = btn.getAttribute("data-answer");
        buttons.forEach(function (other) {
          if ((other.getAttribute("data-question") || "q") === question) {
            other.setAttribute("data-chosen", "false");
            other.setAttribute("aria-pressed", "false");
          }
        });
        btn.setAttribute("data-chosen", "true");
        btn.setAttribute("aria-pressed", "true");
        var note = root.querySelector('[data-answer-note="' + question + '"]');
        if (note) {
          note.hidden = false;
          note.textContent = "You chose “" + answered[question] + "”. Nothing is expected of you.";
        }
        render();
        notify("answered", { question: question, answer: answered[question] });
      });
    });
    render();
  });

  notify("ready", { title: doc.title });
})();
`;

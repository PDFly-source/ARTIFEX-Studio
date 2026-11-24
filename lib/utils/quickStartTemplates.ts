/**
 * Quick-start gallery templates.
 *
 * Each entry is a complete, standalone HTML5 document that becomes a real
 * artifact — the same source the editor and preview already understand. Nothing
 * here fetches anything or depends on a framework.
 */

export type QuickStartCategory = 'App' | 'Business' | 'Personal' | 'Play';

export interface QuickStartTemplate {
  id: string;
  name: string;
  description: string;
  category: QuickStartCategory;
  accent: string;
  source: string;
}

const dashboard = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Studio Dashboard</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #0B1020; color: #E6EDF7; padding: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    p.lead { color: #94A3B8; margin: 0 0 20px; font-size: 13px; }
    .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
    .card { background: #131A2E; border: 1px solid #23304D; border-radius: 14px; padding: 16px; }
    .label { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #7C8BA6; }
    .value { font-size: 24px; font-weight: 700; margin-top: 6px; color: #A5B4FC; }
    .bar { height: 8px; border-radius: 999px; background: #1E293B; margin-top: 14px; overflow: hidden; }
    .bar > span { display: block; height: 100%; width: 68%; background: linear-gradient(90deg, #6366F1, #22D3EE); }
  </style>
</head>
<body>
  <main>
    <h1>Studio Dashboard</h1>
    <p class="lead">A calm overview card grid you can wire to real numbers.</p>
    <section class="grid">
      <article class="card"><div class="label">Projects</div><div class="value">12</div></article>
      <article class="card"><div class="label">Exports</div><div class="value">34</div></article>
      <article class="card"><div class="label">Storage</div><div class="value">68%</div><div class="bar"><span></span></div></article>
    </section>
  </main>
</body>
</html>
`;

const portfolio = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Portfolio</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #FFFDF9; color: #1F2937; padding: 28px; }
    header { max-width: 640px; }
    h1 { font-size: 28px; margin: 0 0 8px; letter-spacing: -0.02em; }
    p { color: #4B5563; line-height: 1.6; }
    .work { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-top: 26px; }
    .item { border: 1px solid #E7E2D8; border-radius: 14px; padding: 18px; background: #fff; }
    .item h2 { font-size: 15px; margin: 0 0 6px; }
    .tag { font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: #B45309; }
  </style>
</head>
<body>
  <header>
    <h1>Your Name</h1>
    <p>Designer and builder. This is a quiet portfolio shell: swap the copy, add your projects, keep the layout.</p>
  </header>
  <main class="work">
    <article class="item"><div class="tag">Case study</div><h2>Project one</h2><p>What it was and what changed.</p></article>
    <article class="item"><div class="tag">Experiment</div><h2>Project two</h2><p>A small idea taken seriously.</p></article>
  </main>
</body>
</html>
`;

const landing = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Landing Page</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: radial-gradient(circle at 20% 0%, #1E1B4B, #05060F 60%); color: #F8FAFC; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    .hero { max-width: 560px; text-align: center; }
    h1 { font-size: 34px; line-height: 1.15; margin: 0 0 12px; }
    p { color: #B4C0D3; line-height: 1.6; }
    a.button { display: inline-block; margin-top: 18px; padding: 12px 22px; border-radius: 999px; background: #6366F1; color: #fff; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <main class="hero">
    <h1>One clear promise, stated plainly.</h1>
    <p>Say what the product does, who it is for, and what happens next. Keep the single call to action.</p>
    <a class="button" href="#">Get started</a>
  </main>
</body>
</html>
`;

const miniGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mini Game</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #0B1020; color: #E6EDF7; display: grid; place-items: center; min-height: 100vh; }
    canvas { background: #111A2E; border-radius: 14px; touch-action: none; }
    p { color: #94A3B8; font-size: 13px; text-align: center; }
  </style>
</head>
<body>
  <main>
    <canvas id="game" width="320" height="220"></canvas>
    <p>Tap or click to move the square.</p>
  </main>
  <script>
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    let x = 160, y = 110, tx = 160, ty = 110;
    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      tx = event.clientX - rect.left;
      ty = event.clientY - rect.top;
    });
    function frame() {
      x += (tx - x) * 0.15;
      y += (ty - y) * 0.15;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#6366F1';
      ctx.fillRect(x - 12, y - 12, 24, 24);
      requestAnimationFrame(frame);
    }
    frame();
  </script>
</body>
</html>
`;

const romanticGift = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>A Little Gift For You</title>
  <style>
    body { margin: 0; font-family: Georgia, serif; background: #2B0A16; color: #FFE4EC; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    .card { max-width: 460px; text-align: center; border: 1px solid #5C1B2E; border-radius: 20px; padding: 36px 28px; background: linear-gradient(160deg, #3A0D1E, #24070F); }
    h1 { font-size: 26px; margin: 0 0 10px; }
    p { color: #F4B7C9; line-height: 1.7; }
    button { margin-top: 20px; padding: 11px 22px; border-radius: 999px; border: 0; background: #E11D48; color: #fff; font-weight: 600; }
    .hidden { margin-top: 18px; font-style: italic; color: #FFD9E3; }
  </style>
</head>
<body>
  <main class="card">
    <h1>A little gift for you</h1>
    <p>Some things are easier to say when they are written down.</p>
    <button id="reveal" type="button">Open it</button>
    <p class="hidden" id="note" hidden>You make ordinary days feel like something worth remembering.</p>
  </main>
  <script>
    document.getElementById('reveal').addEventListener('click', () => {
      document.getElementById('note').hidden = false;
    });
  </script>
</body>
</html>
`;

export const QUICK_START_TEMPLATES: QuickStartTemplate[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    description: 'Metric cards with a calm dark layout and a progress bar.',
    category: 'App',
    accent: '#6366F1',
    source: dashboard,
  },
  {
    id: 'portfolio',
    name: 'Portfolio',
    description: 'A quiet personal page with a project grid.',
    category: 'Personal',
    accent: '#B45309',
    source: portfolio,
  },
  {
    id: 'landing',
    name: 'Landing Page',
    description: 'One promise, one call to action, centered hero.',
    category: 'Business',
    accent: '#22D3EE',
    source: landing,
  },
  {
    id: 'mini-game',
    name: 'Mini Game',
    description: 'Canvas playground with pointer input and a render loop.',
    category: 'Play',
    accent: '#34D399',
    source: miniGame,
  },
  {
    id: 'romantic-gift',
    name: 'Romantic Gift Card',
    description: 'A hidden message that reveals on a button press.',
    category: 'Personal',
    accent: '#E11D48',
    source: romanticGift,
  },
];

export const QUICK_START_CATEGORIES: QuickStartCategory[] = ['App', 'Business', 'Personal', 'Play'];

export function findQuickStartTemplate(id: string): QuickStartTemplate | null {
  return QUICK_START_TEMPLATES.find((template) => template.id === id) ?? null;
}

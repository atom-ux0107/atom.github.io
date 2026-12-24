"use strict";
/* The city: streets, buildings and the route through them. It knows nothing about lectures. */
const City = (() => {
  const cv = document.getElementById("map"),
    g = cv.getContext("2d"),
    calm = matchMedia("(prefers-reduced-motion:reduce)"),
    A = -0.2, // the whole city is turned a little, so it never looks like a table
    M = 240; // how far the map can be dragged
  const rnd = (n) => {
    const x = Math.sin(n * 91.7 + 13) * 43758.5;
    return x - Math.floor(x);
  };
  const PAINT = [28, 36, 200, 214, 258, 345, 172]; // sand, sky, lavender, a little rose, mint
  /* s, l: plain buildings, in the paints above. light: the colour the sun puts over everything, top right to bottom left */
  const LOOKS = {
    night: {
      road: "#0f1014",
      block: "#1e1f26",
      park: "#16382d",
      tree: "#22604a",
      water: "#0c2a3a",
      deep: "#081622",
      sand: "#4a4038",
      line: "#41424c",
      s: 16,
      l: 21,
      lamp: 0.6,
      claim: 0.68,
      light: ["rgba(255,150,60,.16)", "rgba(20,30,70,.3)"],
      neon: 1,
    },
    dawn: {
      road: "#434a5c",
      block: "#6d7488",
      park: "#4b8a72",
      tree: "#5fae82",
      water: "#3aa7b8",
      deep: "#2f6d9e",
      sand: "#f0d2ac",
      line: "#8f97ad",
      s: 26,
      l: 64,
      lamp: 0.08,
      claim: 0.74,
      light: ["rgba(255,190,120,.34)", "rgba(110,120,230,.2)"],
    },
    day: {
      road: "#4c5468",
      block: "#858da0",
      park: "#3f9a6d",
      tree: "#56bd7c",
      water: "#1cb9c4",
      deep: "#1583bb",
      sand: "#f7dcae",
      line: "#aab2c6",
      s: 30,
      l: 74,
      lamp: 0,
      claim: 0.72,
      light: ["rgba(255,220,160,.24)", "rgba(90,190,255,.14)"],
    },
    dusk: {
      road: "#1d1d22",
      block: "#35343b",
      park: "#24503f",
      tree: "#3b8765",
      water: "#2d6272",
      deep: "#143344",
      sand: "#c8935f",
      line: "#5d5b62",
      s: 19,
      l: 40,
      lamp: 0.4,
      claim: 0.72,
      light: ["rgba(255,150,50,.46)", "rgba(70,14,20,.46)"],
      neon: 1,
    },
  };
  let W = 0,
    H = 0,
    k = 1,
    X = [],
    Y = [],
    shore = 0, // the last street before the beach
    lots = [], // every building: x, y, w, h, seed
    parks = [],
    order = [],
    drawn = "";
  const c = Math.cos(A),
    s = Math.sin(A);
  const out = (x, y) => [W / 2 + x * c - y * s, H / 2 + x * s + y * c],
    into = (x, y) => [(x - W / 2) * c + (y - H / 2) * s, -(x - W / 2) * s + (y - H / 2) * c];
  const build = () => {
    k = W < 900 ? 0.6 : 1;
    const R = Math.hypot(W, H) / 2 + M,
      line = (a, b, o) => {
        const l = [-R];
        for (let i = 0; l.at(-1) < R; i++) l.push(l.at(-1) + (a + rnd(i + o) * b) * k);
        return l;
      };
    X = line(150, 60, 3);
    Y = line(132, 44, 71);
    shore = X.findIndex((x) => x > W * (W < 900 ? 0.3 : W < 1100 ? 0.36 : 0.26));
    lots = [];
    parks = [];
    for (let i = 0; i < shore; i++)
      for (let j = 0; j < Y.length - 1; j++) {
        const e = 12 * k,
          x = X[i] + e,
          y = Y[j] + e,
          w = X[i + 1] - X[i] - 2 * e,
          h = Y[j + 1] - Y[j] - 2 * e,
          n = i * 37 + j * 101;
        if (rnd(n) > 0.87) {
          parks.push([x, y, w, h, n]);
          continue;
        }
        const pad = 6 * k;
        for (let u = x + pad, a = 0; u < x + w - 14 * k; a++) {
          let bw = (30 + rnd(n + a * 7) * 34) * k;
          if (x + w - pad - u - bw < 22 * k) bw = x + w - pad - u;
          for (let v = y + pad, b = 0; v < y + h - 14 * k; b++) {
            let bh = (26 + rnd(n + a * 13 + b * 5) * 36) * k;
            if (y + h - pad - v - bh < 20 * k) bh = y + h - pad - v;
            lots.push([u, v, bw - 4 * k, bh - 4 * k, n * 31 + a * 17 + b]);
            v += bh;
          }
          u += bw;
        }
      }
    const mid = (b) => Math.hypot(b[0] + b[2] / 2 + W * 0.04, (b[1] + b[3] / 2 + H * 0.12) * 1.15) + rnd(b[4]) * 60 * k;
    order = lots
      .map((b) => [mid(b), b])
      .sort((a, b) => a[0] - b[0])
      .map((a) => a[1]); // claimed from the middle outwards
  };
  const paint = (look, hues) => {
    const L = LOOKS[look],
      d = Math.min(W < 900 ? 2 : 1.5, Math.max(1, devicePixelRatio || 1)),
      w = W + 2 * M,
      h = H + 2 * M;
    cv.width = w * d;
    cv.height = h * d;
    cv.style.cssText = `left:${-M}px;top:${-M}px;width:${w}px;height:${h}px`;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = L.road;
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.rotate(A);
    const box = (x, y, w, h, r, f) => {
      g.fillStyle = f;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    const T = Y[0],
      B = Y.at(-1);
    /* beach and sea */
    const S = X[shore] + 16 * k,
      foam = (y, o) => S + (74 + o) * k + Math.sin(y / (70 * k)) * 12 * k + Math.sin(y / (31 * k) + 1) * 5 * k,
      coast = (o, f) => {
        g.fillStyle = f;
        g.beginPath();
        g.moveTo(S + 2600, T);
        for (let y = T; y <= B; y += 12) g.lineTo(foam(y, o), y);
        g.lineTo(S + 2600, B);
        g.fill();
      };
    g.fillStyle = L.sand;
    g.fillRect(S, T, 2600, B - T);
    const sea = g.createLinearGradient(S + 60 * k, 0, S + 420 * k, 0);
    sea.addColorStop(0, L.water);
    sea.addColorStop(1, L.deep);
    coast(-9, "rgba(0,0,0,.12)");
    coast(0, "rgba(255,255,255,.85)");
    coast(7, L.water);
    coast(14, "rgba(255,255,255,.35)");
    coast(18, sea);
    g.strokeStyle = "rgba(255,255,255,.22)";
    g.lineWidth = 2;
    for (let i = 0; i < 130; i++) {
      const x = S + (120 + rnd(i) * 700) * k,
        y = T + rnd(i + 300) * (B - T);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 9 * k, y - 4 * k, x + (18 + rnd(i + 9) * 16) * k, y);
      g.stroke();
    }
    for (let i = 0, y = T + 30; y < B; i++, y += (34 + rnd(i) * 46) * k) {
      const x = S + (14 + rnd(i + 60) * 38) * k; // umbrellas and towels
      if (rnd(i + 7) > 0.5) {
        g.fillStyle = ["#ff5fa2", "#fff", "#2fd6d0", "#ffd05c"][i % 4];
        g.fillRect(x, y, 6 * k, 13 * k);
      } else {
        const r = 8 * k;
        for (let q = 0; q < 8; q++) {
          g.fillStyle = q % 2 ? "#fff" : ["#ff4f93", "#19c2c9", "#ff9d3c"][i % 3];
          g.beginPath();
          g.moveTo(x, y);
          g.arc(x, y, r, (q * Math.PI) / 4, ((q + 1) * Math.PI) / 4);
          g.fill();
        }
      }
    }
    for (let i = 0; i < 7; i++) {
      const x = S + (170 + rnd(i + 21) * 260) * k, // boats and their wake
        y = T + (B - T) * ((i + 0.5) / 7);
      g.fillStyle = "rgba(255,255,255,.25)";
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 9 * k, y + 62 * k);
      g.lineTo(x + 9 * k, y + 62 * k);
      g.fill();
      g.fillStyle = "#fff";
      g.beginPath();
      g.ellipse(x, y, 6 * k, 15 * k, 0, 0, 7);
      g.fill();
      g.fillStyle = "#ff5fa2";
      g.fillRect(x - 3 * k, y - 3 * k, 6 * k, 9 * k);
    }
    /* two piers */
    for (const y of Y.filter((_, i) => i % 3 == 1)) {
      box(S, y - 8 * k + 5 * k, 190 * k, 16 * k, 0, "rgba(0,0,0,.25)");
      box(S - 6 * k, y - 8 * k, 190 * k, 16 * k, 2, L.neon ? "#7b4a6d" : "#c79a77");
      box(S + 160 * k, y - 26 * k, 52 * k, 52 * k, 26 * k, L.neon ? "#7b4a6d" : "#c79a77");
      g.lineWidth = 3 * k;
      g.strokeStyle = "#ff6fb0";
      g.beginPath();
      g.arc(S + 186 * k, y, 17 * k, 0, 7);
      for (let q = 0; q < 6; q++) {
        g.moveTo(S + 186 * k, y);
        g.lineTo(S + 186 * k + Math.cos((q * Math.PI) / 3) * 17 * k, y + Math.sin((q * Math.PI) / 3) * 17 * k);
      }
      g.stroke();
    }
    const palm = (x, y, r, n) => {
      for (const [o, f] of [
        [3.5 * k, "rgba(0,0,0,.3)"],
        [0, L.tree],
      ]) {
        g.fillStyle = f;
        for (let q = 0; q < 7; q++) {
          const a = (q / 7) * 6.283 + rnd(n) * 6,
            c = Math.cos(a),
            s = Math.sin(a);
          g.beginPath();
          g.moveTo(x + o, y + o);
          g.quadraticCurveTo(x + o + (c * 0.6 - s * 0.32) * r, y + o + (s * 0.6 + c * 0.32) * r, x + o + c * r, y + o + s * r);
          g.quadraticCurveTo(x + o + (c * 0.5 + s * 0.06) * r, y + o + (s * 0.5 - c * 0.06) * r, x + o, y + o);
          g.fill();
        }
      }
      g.fillStyle = "rgba(255,255,255,.28)";
      g.beginPath();
      g.arc(x, y, r * 0.14, 0, 7);
      g.fill();
    };
    g.strokeStyle = L.line;
    g.lineWidth = 1.5;
    g.setLineDash([9 * k, 11 * k]);
    X.slice(0, shore + 1).forEach((x) => {
      g.beginPath();
      g.moveTo(x, T);
      g.lineTo(x, B);
      g.stroke();
    });
    Y.forEach((y) => {
      g.beginPath();
      g.moveTo(X[0], y);
      g.lineTo(X[shore], y);
      g.stroke();
    });
    g.setLineDash([]);
    for (let i = 0; i < shore; i++)
      for (let j = 0; j < Y.length - 1; j++)
        box(X[i] + 11 * k, Y[j] + 11 * k, X[i + 1] - X[i] - 22 * k, Y[j + 1] - Y[j] - 22 * k, 7 * k, L.block);
    for (const [x, y, w, h, n] of parks) {
      box(x, y, w, h, 7 * k, L.park);
      if (rnd(n + 2) > 0.45) {
        box(x + w * 0.3, y + h * 0.3, w * 0.42, h * 0.38, 16 * k, "#fff");
        box(x + w * 0.3 + 4 * k, y + h * 0.3 + 4 * k, w * 0.42 - 8 * k, h * 0.38 - 8 * k, 13 * k, "#25cfd6");
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        palm(
          x + w * (0.5 + 0.39 * Math.cos(a) + 0.05 * rnd(n + i)),
          y + h * (0.5 + 0.37 * Math.sin(a)),
          (10 + rnd(n + i) * 6) * k,
          n + i,
        );
      }
    }
    const mine = new Map(hues.map((h, i) => [order[i], h]));
    const glow = [];
    for (const b of lots) {
      const [x, y, w, h, n] = b,
        own = mine.get(b),
        t = rnd(n),
        f =
          own == null
            ? `hsl(${PAINT[Math.floor(rnd(n + 3) * PAINT.length)]} ${L.s}% ${L.l + t * 14 - 6}%)`
            : `oklch(${L.claim} .19 ${own})`;
      g.fillStyle = "rgba(0,0,0,.38)";
      g.fillRect(x + 4 * k, y + 5 * k, w, h);
      g.fillStyle = f;
      g.fillRect(x, y, w, h);
      g.fillStyle = "rgba(255,255,255,.09)";
      g.fillRect(x, y, w, 3 * k);
      if (own != null) {
        if (L.neon) glow.push(b.concat(own));
        g.strokeStyle = "rgba(255,255,255,.85)";
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      } else if (t > 0.5 && w > 24 * k && h > 24 * k) {
        const pool = t > 0.86; // a pool on the roof, or a box
        g.fillStyle = pool ? "#2bd0d6" : "rgba(0,0,0,.16)";
        g.fillRect(x + w * 0.2, y + h * 0.28, w * (pool ? 0.5 : 0.26), h * (pool ? 0.36 : 0.26));
      }
      if (rnd(n + 5) < L.lamp) {
        g.fillStyle = "rgba(255,207,110,.85)";
        for (let i = 0; i < 3; i++)
          if (rnd(n + i * 3) > 0.35) g.fillRect(x + w * (0.2 + 0.25 * i), y + h * 0.68, 3.5 * k, 3.5 * k);
      }
    }
    /* palms along the streets and on the beach walk */
    for (let i = 0; i <= shore; i++)
      for (let y = T + 40, q = 0; y < B; y += 46 * k, q++)
        if ((i == shore || rnd(i * 53 + q) > 0.55) && !Y.some((v) => Math.abs(v - y) < 18 * k))
          palm(X[i] + (i == shore ? 17 : 11) * k, y, (i == shore ? 13 : 9) * k, i * 7 + q);
    /* the sun over everything, then the neon on top of it */
    g.setTransform(d, 0, 0, d, 0, 0);
    const sun = g.createLinearGradient(w - M, M * 0.6, M, h - M * 0.6);
    sun.addColorStop(0, L.light[0]);
    sun.addColorStop(0.5, "rgba(190,60,30,.07)");
    sun.addColorStop(1, L.light[1]);
    g.globalCompositeOperation = "soft-light";
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 0.24;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.translate(w / 2, h / 2);
    g.rotate(A);
    for (const [x, y, w, h, , own] of glow)
      for (const [o, a] of [
        [9, 0.1],
        [6, 0.16],
        [3, 0.3],
      ]) {
        g.strokeStyle = `oklch(.78 .2 ${own} / ${a})`;
        g.lineWidth = o * 2 * k;
        g.strokeRect(x - 1, y - 1, w + 2, h + 2);
      }
    for (const [x, y, w, h, , own] of glow) {
      g.fillStyle = `oklch(${L.claim} .19 ${own})`;
      g.fillRect(x, y, w, h);
      g.strokeStyle = "rgba(255,255,255,.9)";
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
    }
    traffic(L);
  };
  /* a little traffic, moved by the browser itself so it costs almost nothing */
  const traffic = () => {
    const el = document.getElementById("cars");
    el.textContent = "";
    if (calm.matches) return;
    for (let i = 0; i < (W < 900 ? 9 : 20); i++) {
      const flat = i % 2,
        q = flat ? Y : X.slice(0, shore + 1),
        z = flat ? X.slice(0, shore + 1) : Y,
        n = Math.floor(q.length * (0.2 + 0.6 * rnd(i + 5))),
        back = rnd(i + 50) > 0.5,
        l = q[n] + (back == !!flat ? -5 : 5) * k,
        p = [z[0], z.at(-1)];
      if (back) p.reverse();
      const [a, b] = p.map((v) => (flat ? out(v, l) : out(l, v))),
        r = Math.atan2(b[1] - a[1], b[0] - a[0]),
        car = document.createElement("i");
      car.style.setProperty("--c", ["#ff4f93", "#ffffff", "#25cfd6", "#ffd05c", "#ff7a3c"][i % 5]);
      el.append(car);
      const t = (Math.hypot(b[0] - a[0], b[1] - a[1]) / (26 + rnd(i) * 22)) * 1000;
      car.animate(
        [a, b].map(([x, y]) => ({ transform: `translate(${x}px,${y}px) rotate(${r}rad) scale(${k == 1 ? 1 : 0.75})` })),
        {
          duration: t,
          delay: -rnd(i + 80) * t,
          iterations: Infinity,
        },
      );
    }
  };
  /**
   * A route with n stops. Stops stay clear of `walls` (screen rectangles) and of each other.
   * Returns the start, the stops, the finish, up to `more` places beside the route, and the line itself.
   */
  const plan = (n, walls, pin, more) => {
    const free = [],
      ends = [], // the start and the finish have no label, so they fit in more places
      hits = (x, y, a, b) => walls.some((r) => x + a > r.left && x - a < r.right && y + 20 > r.top && y - b < r.bottom);
    X.slice(0, shore + 1).forEach((u, i) =>
      Y.forEach((v, j) => {
        const [x, y] = out(u, v);
        const o = { i, j, x, y };
        if (x > 24 && x < W - 24 && y > 24 && !hits(x, y, 24, 24)) ends.push(o);
        if (x < pin.w / 2 + 8 || x > W - pin.w / 2 - 8 || y < pin.h + 8 || y > H - 20) return;
        if (!hits(x, y, pin.w / 2 + 4, pin.h + 6)) free.push(o);
      }),
    );
    if (!free.length) return null;
    const lo = (f) => Math.min(...free.map(f)),
      hi = (f) => Math.max(...free.map(f)),
      [x0, x1, y0, y1] = [lo((p) => p.x), hi((p) => p.x), lo((p) => p.y), hi((p) => p.y)],
      wide = x1 - x0 > (y1 - y0) * 1.1,
      used = [];
    const take = (tx, ty, small) => {
      let best = null;
      for (const p of small ? ends : free) {
        if (used.includes(p)) continue;
        let d = Math.hypot(p.x - tx, p.y - ty);
        for (const o of used) {
          const a = small || o.small ? 0.62 : 1;
          if (Math.abs(p.x - o.x) < (pin.w + 8) * a && Math.abs(p.y - o.y) < (pin.h + 14) * a) d += 5000;
        }
        if (!best || d < best.d) best = { d, p };
      }
      if (!best) return null;
      best.p.small = small;
      best.p.bad = best.d >= 5000;
      used.push(best.p);
      return best.p;
    };
    const N = n + 2,
      nodes = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1),
        z = 0.5 + 0.42 * Math.sin(i * 2.1 + 0.6);
      const p = wide
        ? take(x0 + (x1 - x0) * t, y0 + (y1 - y0) * (1 - z), i == 0 || i == N - 1)
        : take(x0 + (x1 - x0) * z, y1 - (y1 - y0) * t, i == 0 || i == N - 1);
      if (p) nodes.push(p);
    }
    /* street by street, with few turns and without driving the same street twice */
    const seen = new Set(),
      key = (a, b) =>
        [a, b]
          .map((p) => p.join())
          .sort()
          .join("|"),
      legs = [];
    const walk = (P) => {
      const r = [P[0]];
      for (const q of P.slice(1))
        while (r.at(-1).join() != q.join()) {
          const [a, b] = r.at(-1);
          r.push([a + Math.sign(q[0] - a), b + Math.sign(q[1] - b)]);
        }
      return r;
    };
    for (let m = 1; m < nodes.length; m++) {
      const a = nodes[m - 1],
        b = nodes[m],
        ways = [];
      const range = (p, q) => Array.from({ length: Math.abs(q - p) + 1 }, (_, i) => p + Math.sign(q - p) * i);
      for (const i of range(a.i, b.i))
        ways.push([
          [a.i, a.j],
          [i, a.j],
          [i, b.j],
          [b.i, b.j],
        ]);
      for (const j of range(a.j, b.j))
        ways.push([
          [a.i, a.j],
          [a.i, j],
          [b.i, j],
          [b.i, b.j],
        ]);
      let best = null;
      for (const w of ways) {
        const r = walk(w);
        let d = 0;
        for (let i = 1; i < r.length; i++) {
          if (seen.has(key(r[i - 1], r[i]))) d += 9;
          if (i < r.length - 1) {
            if (nodes.some((o) => o.i == r[i][0] && o.j == r[i][1])) d += 5;
            const [x, y] = out(X[r[i][0]], Y[r[i][1]]);
            if (hits(x, y, 6, 10) || x < 10 || x > W - 10 || y < 10) d += 3;
            if (r[i - 1][0] != r[i + 1][0] && r[i - 1][1] != r[i + 1][1]) d += 1;
          }
        }
        if (!best || d < best.d) best = { d, r };
      }
      best.r.forEach((q, i) => i && seen.add(key(best.r[i - 1], q)));
      legs.push(best.r.map(([i, j]) => out(X[i], Y[j])));
    }
    const line = [],
      at = [0];
    let sum = 0;
    legs.forEach((l, m) => {
      l.forEach((p, i) => {
        if (m && !i) return;
        if (line.length) sum += Math.hypot(p[0] - line.at(-1)[0], p[1] - line.at(-1)[1]);
        line.push([...p, sum]);
      });
      at.push(sum);
    });
    if (!line.length) line.push([nodes[0].x, nodes[0].y, 0]);
    const side = [];
    for (let i = 0; i < more; i++) {
      const p = take(x0 + (x1 - x0) * rnd(i * 3 + n), y0 + (y1 - y0) * rnd(i * 5 + n + 2));
      if (p && !p.bad && !line.some(([x, y]) => Math.abs(x - p.x) < 12 && Math.abs(y - p.y) < 12)) side.push(p);
    }
    return { stops: nodes.slice(1, 1 + n), at, line, side, len: sum };
  };
  /** The artwork: sun going down behind a beach town. Drawn here, nothing is loaded. */
  const art = (c, w, h) => {
    c.width = w;
    c.height = h;
    const a = c.getContext("2d"),
      u = Math.min(w, h * 1.5) / 100,
      hz = h * 0.66,
      sky = a.createLinearGradient(0, 0, 0, hz);
    [
      [0, "#120609"],
      [0.28, "#3d0d14"],
      [0.55, "#9c2219"],
      [0.8, "#e5672a"],
      [1, "#ffc765"],
    ].forEach((x) => sky.addColorStop(...x));
    a.fillStyle = sky;
    a.fillRect(0, 0, w, hz);
    for (let i = 0; i < 70; i++) {
      a.fillStyle = `rgba(255,255,255,${0.15 + rnd(i) * 0.5})`;
      a.fillRect(rnd(i + 5) * w, rnd(i + 90) * h * 0.24, 1.5, 1.5);
    }
    const sx = w * 0.62,
      sr = Math.min(w * 0.2, h * 0.21),
      halo = a.createRadialGradient(sx, hz - sr * 0.45, sr * 0.5, sx, hz - sr * 0.45, sr * 3.2);
    halo.addColorStop(0, "rgba(255,225,140,.75)");
    halo.addColorStop(1, "rgba(255,120,90,0)");
    a.fillStyle = halo;
    a.fillRect(0, 0, w, hz);
    const disc = a.createLinearGradient(0, hz - sr * 1.45, 0, hz);
    disc.addColorStop(0, "#fff3b0");
    disc.addColorStop(1, "#ff8f5a");
    a.fillStyle = disc;
    a.beginPath();
    a.arc(sx, hz - sr * 0.45, sr, 0, 7);
    a.fill();
    for (let i = 0; i < 16; i++) {
      const y = h * (0.12 + rnd(i + 31) * 0.46), // long flat clouds
        x = rnd(i + 17) * w * 1.2 - w * 0.1,
        l = w * (0.08 + rnd(i + 3) * 0.2);
      a.fillStyle = `rgba(${i % 2 ? "255,170,110" : "40,8,12"},${0.16 + rnd(i) * 0.2})`;
      for (let q = 0; q < 4; q++) {
        a.beginPath();
        a.ellipse(
          x + (rnd(i * 5 + q) - 0.5) * l,
          y + q * u * 0.5,
          l * (0.3 + rnd(q + i) * 0.3),
          u * (0.2 + rnd(i + q * 3) * 0.32),
          0,
          0,
          7,
        );
        a.fill();
      }
    }
    /* the town, far row then near row */
    [
      ["#651a1b", 0.55, 0.16, 200],
      ["#1c0b10", 1, 0.25, 400],
    ].forEach(([f, z, top, o]) => {
      for (let x = -10, i = 0; x < w; i++) {
        const bw = u * (3 + rnd(i + o) * 5) * z,
          edge = Math.abs(x / w - 0.62) < 0.17 ? 0.45 : 1, // lower where the sun is
          bh = h * top * (0.3 + rnd(i + o + 50) * 0.7) * edge;
        a.fillStyle = f;
        a.fillRect(x, hz - bh, bw + 1, bh);
        if (rnd(i + o + 9) > 0.5) a.fillRect(x + bw * 0.2, hz - bh - u * 1.2 * z, bw * 0.6, u * 1.3 * z);
        if (rnd(i + o + 9) > 0.8) a.fillRect(x + bw * 0.48, hz - bh - u * 4 * z, u * 0.2, u * 4 * z);
        if (z == 1)
          for (let y = hz - bh + u; y < hz - u; y += u * 1.25)
            for (let q = u * 0.6; q < bw - u * 0.6; q += u * 0.95) {
              if (rnd(x + y * 3 + q) < 0.6) continue;
              a.fillStyle = ["#ffd98a", "#f0b050", "#ffe9b8"][Math.floor(rnd(q + y) * 3)];
              a.fillRect(x + q, y, u * 0.42, u * 0.5);
            }
        x += bw + u * 0.25 * rnd(i);
      }
    });
    const sea = a.createLinearGradient(0, hz, 0, h);
    [
      [0, "#e26a30"],
      [0.25, "#8a2119"],
      [1, "#160709"],
    ].forEach((x) => sea.addColorStop(...x));
    a.fillStyle = sea;
    a.fillRect(0, hz, w, h - hz);
    for (let i = 0; i < 90; i++) {
      const t = rnd(i + 70) ** 1.5,
        y = hz + 2 + t * (h - hz),
        l = sr * (0.3 + t * 0.9) * (0.4 + rnd(i));
      a.fillStyle = `rgba(255,220,150,${0.5 - t * 0.38})`;
      a.fillRect(sx + (rnd(i + 200) - 0.5) * sr * (1.4 + t * 1.6) - l / 2, y, l, Math.max(1.2, u * 0.22 * (0.5 + t)));
    }
    /* palms in front */
    const palm = (x, y, s, lean) => {
      a.strokeStyle = a.fillStyle = "#0c0606";
      a.lineCap = "round";
      const tx = x + lean * s,
        ty = y - s;
      for (let i = 0; i < 22; i++) {
        const p = (q) => [x + (tx - x) * q * q, y + (ty - y) * q];
        a.lineWidth = s * (0.05 - i * 0.0011);
        a.beginPath();
        a.moveTo(...p(i / 22));
        a.lineTo(...p((i + 1) / 22));
        a.stroke();
      }
      /* each frond bends over and hangs its leaves from the rib */
      for (let i = 0; i < 10; i++) {
        const g = -3.45 + (i / 9) * 3.75 + (rnd(i + s) - 0.5) * 0.12,
          l = s * (0.4 + rnd(i + 3) * 0.1),
          mx = tx + Math.cos(g) * l * 0.6,
          my = ty + Math.sin(g) * l * 0.75 - l * 0.1,
          ex = tx + Math.cos(g) * l * 1.05,
          ey = ty + Math.sin(g) * l * 0.62 + l * 0.34,
          at = (t) => [
            (1 - t) ** 2 * tx + 2 * t * (1 - t) * mx + t * t * ex,
            (1 - t) ** 2 * ty + 2 * t * (1 - t) * my + t * t * ey,
          ];
        for (let q = 1; q <= 34; q++) {
          const t = q / 34,
            [bx, by] = at(t),
            [px, py] = at(t - 0.02),
            r = Math.atan2(by - py, bx - px),
            f = l * 0.23 * Math.sin(Math.PI * (0.12 + t * 0.8));
          a.lineWidth = s * 0.011 * (1.15 - t);
          a.beginPath();
          a.moveTo(px, py);
          a.lineTo(bx, by);
          a.stroke();
          a.lineWidth = s * 0.0052;
          for (const v of [0.75, -0.75]) {
            const cx = Math.cos(r + v) * f,
              cy = Math.sin(r + v) * f + f * 0.45;
            a.beginPath();
            a.moveTo(bx, by);
            a.quadraticCurveTo(bx + cx * 0.6, by + cy * 0.4, bx + cx, by + cy);
            a.stroke();
          }
        }
      }
    };
    const s = Math.min(h * 0.72, w * 0.8);
    palm(w * 0.93, h * 1.02, s, -0.1);
    palm(w * 0.985, h * 1.03, s * 0.66, -0.2);
    palm(w * 0.8, h * 1.03, s * 0.5, 0.05);
    a.fillStyle = "#0c0606";
    a.beginPath();
    a.moveTo(0, h);
    a.lineTo(0, h * 0.95);
    a.quadraticCurveTo(w * 0.4, h * 0.985, w, h * 0.93);
    a.lineTo(w, h);
    a.fill();
    /* the boss and the car */
    const z = u * 0.34,
      gy = h * 0.965,
      ink = "#0c0606";
    a.save();
    a.translate(w * 0.56, gy);
    a.scale(z, z);
    const beam = a.createLinearGradient(2, 0, -46, 0);
    beam.addColorStop(0, "rgba(255,222,140,.75)");
    beam.addColorStop(1, "rgba(255,222,140,0)");
    a.fillStyle = beam;
    a.beginPath();
    a.moveTo(3, -17);
    a.lineTo(-46, -25);
    a.lineTo(-46, -2);
    a.lineTo(3, -13);
    a.fill();
    a.fillStyle = ink;
    a.fill(new Path2D("M0-7C0-15 3-18 8-19L36-22C41-32 46-37 56-37H68C79-36 85-29 89-21C97-20 101-15 101-9V-6H0Z"));
    for (const x of [18, 81]) {
      a.beginPath();
      a.arc(x, -8, 12, Math.PI, 0);
      a.fill();
      a.beginPath();
      a.arc(x, -7, 7.4, 0, 7);
      a.fill();
      a.fillStyle = "#c9a24a";
      a.beginPath();
      a.arc(x, -7, 3.2, 0, 7);
      a.fill();
      a.fillStyle = ink;
      a.beginPath();
      a.arc(x, -7, 1.6, 0, 7);
      a.fill();
    }
    a.fillStyle = "rgba(255,170,90,.75)";
    a.fill(new Path2D("M41-23L47-32C49-34 52-34 56-34V-23ZM59-23V-34H67C74-34 79-29 82-23Z"));
    a.fillStyle = "#ffe7a8";
    a.beginPath();
    a.arc(3, -15, 2.1, 0, 7);
    a.fill();
    a.strokeStyle = "rgba(255,190,110,.8)";
    a.lineWidth = 0.7;
    a.stroke(new Path2D("M8-19.500L36-22.500C41-32.500 46-37.500 56-37.500H68C79-36.500 85-29.500 89-21.500"));
    a.translate(-16, 1);
    a.scale(1.12, 1.12);
    a.fillStyle = ink;
    a.fill(
      new Path2D(
        "M-3-39C-8-38-10-36-10.500-32L-12-17-9.500-16-8.500-22-9-9H-5.500L-5 0H-7.500V1.500H-1L0-9 1 1.500H7.500V0H5L5.500-9H9L8.500-22 9.500-16 12-17 10.500-32C10-36 8-38 3-39Z",
      ),
    );
    a.beginPath();
    a.arc(0, -42, 3.5, 0, 7);
    a.fill();
    a.fill(
      new Path2D(
        "M-8.500-44.500C-5-43 5-43 8.500-44.500 7-46 5-46 4.500-46L4-50.500C2-52 1-50.500 0-50.500S-2-52-4-50.500L-4.500-46C-5-46-7-46-8.500-44.500Z",
      ),
    );
    a.stroke(new Path2D("M3-39C8-38 10-36 10.500-32L12-17M8.500-44.500C7-46 5-46 4.500-46L4-50.500"));
    a.restore();
  };
  /** Fireworks and confetti on a canvas, until the returned function is called. */
  const fireworks = (c) => {
    const d = Math.min(1.5, devicePixelRatio || 1),
      a = c.getContext("2d"),
      w = innerWidth,
      h = innerHeight,
      u = Math.min(w, h) / 860,
      P = [],
      COL = ["#f0c14f", "#e2482f", "#fff1c9", "#ffb347", "#f0c14f", "#ffffff"];
    c.width = w * d;
    c.height = h * d;
    a.setTransform(d, 0, 0, d, 0, 0);
    let on = true,
      t0 = 0,
      last = 0,
      next = 0,
      n = 0;
    const burst = () => {
      const x = w * (0.12 + Math.random() * 0.76),
        y = h * (0.08 + Math.random() * 0.34),
        col = COL[n++ % COL.length],
        big = 0.75 + Math.random() * 0.6;
      for (let i = 0; i < 70; i++) {
        const r = (i / 70) * 6.283,
          v = (i % 2 ? 270 : 170) * big * u * (0.92 + Math.random() * 0.16);
        P.push({
          x,
          y,
          vx: Math.cos(r) * v,
          vy: Math.sin(r) * v,
          age: 0,
          life: 1.5 + Math.random() * 0.5,
          col: i % 2 ? col : "#fff4cf",
        });
      }
    };
    for (let i = 0; i < 110; i++)
      P.push({
        paper: 1,
        x: Math.random() * w,
        y: -20 - Math.random() * h * 0.9,
        vx: 0,
        vy: (110 + Math.random() * 90) * u,
        age: 0,
        life: 12,
        col: COL[i % 6],
        r: Math.random() * 6,
      });
    const step = (t) => {
      if (!on) return;
      t0 ||= t;
      const s = Math.min(0.05, (t - (last || t)) / 1000);
      last = t;
      if (t - t0 > next) {
        burst();
        next += 330 + Math.random() * 420;
      }
      a.clearRect(0, 0, w, h);
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i];
        p.age += s;
        if (p.age > p.life || p.y > h + 20) {
          P.splice(i, 1);
          continue;
        }
        if (p.paper) {
          p.y += p.vy * s;
          const f = Math.cos(p.age * 5 + p.r);
          const x = p.x + Math.sin(p.age * 2 + p.r) * 24, // banknotes, tumbling down
            bw = 30 * u + 6,
            bh = (15 * u + 3) * Math.max(0.12, Math.abs(f));
          a.save();
          a.translate(x, p.y);
          a.rotate(Math.sin(p.age * 1.3 + p.r) * 0.6);
          a.fillStyle = f > 0 ? "#6fae7b" : "#4f8d62";
          a.fillRect(-bw / 2, -bh / 2, bw, bh);
          a.strokeStyle = "#dcefd8";
          a.lineWidth = 1;
          a.strokeRect(-bw / 2 + 2, -bh / 2 + bh * 0.13, bw - 4, bh * 0.74);
          a.fillStyle = "#dcefd8";
          a.beginPath();
          a.ellipse(0, 0, bw * 0.13, bh * 0.26, 0, 0, 7);
          a.fill();
          a.restore();
          continue;
        }
        p.vx *= 1 - 1.5 * s;
        p.vy = p.vy * (1 - 1.5 * s) + 70 * u * s;
        p.x += p.vx * s;
        p.y += p.vy * s;
        a.globalAlpha = Math.max(0, 1 - p.age / p.life);
        a.strokeStyle = p.col;
        a.lineWidth = 2.4 * u + 0.6;
        a.beginPath();
        a.moveTo(p.x, p.y);
        a.lineTo(p.x - p.vx * 0.07, p.y - p.vy * 0.07);
        a.stroke();
        a.globalAlpha = 1;
      }
      requestAnimationFrame(step);
    };
    if (!calm.matches) requestAnimationFrame(step);
    return () => (on = false);
  };
  return {
    margin: M,
    fireworks,
    art,
    set(look, hues) {
      const key = [innerWidth, innerHeight, look, hues.join()].join("/");
      if (key == drawn) return;
      if (W != innerWidth || H != innerHeight) {
        W = innerWidth;
        H = innerHeight;
        build();
      }
      drawn = key;
      paint(look, hues);
    },
    plan,
    /** The claimed building under a point, counted in the order they were claimed. */
    hit(x, y, count) {
      const [u, v] = into(x, y);
      for (let i = 0; i < Math.min(count, order.length); i++) {
        const [a, b, w, h] = order[i];
        if (u >= a - 3 && u <= a + w + 3 && v >= b - 3 && v <= b + h + 3) {
          const p = out(a + w / 2, b);
          return { n: i, x: p[0], y: p[1] };
        }
      }
    },
  };
})();

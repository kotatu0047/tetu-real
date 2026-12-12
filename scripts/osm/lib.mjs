// OSM の線路データを扱う共通処理（build-geo.mjs・estimate-speeds.mjs・inspect.mjs）

const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
/** 2 つの向きの差 [rad]（0〜π） */
export const angDiff = (h1, h2) => Math.abs(((h1 - h2 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

/**
 * 線路網（無向グラフ）。ノードは OSM のノード ID。
 *  - xy: ノード → 平面座標 [m]
 *  - adj: ノード → 隣のノードの一覧
 */
export function railNetwork(osm, proj) {
  const rails = osm.ways.filter((w) => w.tags.railway === 'rail' || w.tags.railway === 'subway');
  const xy = new Map();
  const adj = new Map();
  const ways = new Map();
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const w of rails) {
    w.nodes.forEach((n, i) => xy.set(n, proj.toXY(w.coords[i])));
    for (let i = 0; i + 1 < w.nodes.length; i++) {
      const [a, b] = [w.nodes[i], w.nodes[i + 1]];
      if (a === b) continue;
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      if (!adj.get(a).includes(b)) adj.get(a).push(b);
      if (!adj.get(b).includes(a)) adj.get(b).push(a);
      ways.set(key(a, b), w);
    }
  }
  const dist = (a, b) => Math.hypot(xy.get(b).x - xy.get(a).x, xy.get(b).y - xy.get(a).y);

  /** start から first の方向へ、分岐ではまっすぐな方を選びながら L [m] 進んだ点 */
  function walkFrom(start, first, L) {
    let [prev, cur, acc] = [start, first, 0];
    for (;;) {
      const a = xy.get(prev);
      const b = xy.get(cur);
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (acc + seg >= L) {
        const t = (L - acc) / seg;
        return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      }
      acc += seg;
      const h = heading(a, b);
      const next = adj.get(cur).filter((n) => n !== prev);
      if (!next.length) return b;
      next.sort((m, n) => angDiff(heading(b, xy.get(m)), h) - angDiff(heading(b, xy.get(n)), h));
      [prev, cur] = [cur, next[0]];
    }
  }

  return { xy, adj, dist, walkFrom, wayOf: (a, b) => ways.get(key(a, b)), heading: (a, b) => heading(xy.get(a), xy.get(b)) };
}

/**
 * 線路網の上での最短経路。各ノードで maxTurnDeg より大きく折れる進み方はしない（分岐器での折り返しを防ぐ）。
 * blocked のノードは通らない（配線図の別のノードを経由する経路を除く）
 */
export function shortestPath(net, from, to, maxTurnDeg = 35, blocked = new Set()) {
  if (from === to) return [from];
  const maxTurn = (maxTurnDeg * Math.PI) / 180;
  // 状態 = (直前のノード, 今のノード)
  const sk = (p, n) => `${p}>${n}`;
  const dist = new Map();
  const prev = new Map();
  const heap = [];
  const push = (d, p, n) => {
    heap.push([d, p, n]);
    for (let i = heap.length - 1; i > 0; ) {
      const j = (i - 1) >> 1;
      if (heap[j][0] <= heap[i][0]) break;
      [heap[i], heap[j]] = [heap[j], heap[i]];
      i = j;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  for (const n of net.adj.get(from) ?? []) {
    if (n !== to && blocked.has(n)) continue;
    const d = net.dist(from, n);
    dist.set(sk(from, n), d);
    push(d, from, n);
  }
  while (heap.length) {
    const [d, p, n] = pop();
    if (d > dist.get(sk(p, n))) continue;
    if (n === to) {
      const path = [n, p];
      let s = sk(p, n);
      while (prev.has(s)) {
        s = prev.get(s);
        path.push(Number(s.split('>')[0]) || s.split('>')[0]);
      }
      return path.reverse();
    }
    const h = net.heading(p, n);
    for (const m of net.adj.get(n)) {
      if (m === p || (m !== to && blocked.has(m)) || angDiff(net.heading(n, m), h) > maxTurn) continue;
      const nd = d + net.dist(n, m);
      const s = sk(n, m);
      if (nd < (dist.get(s) ?? Infinity)) {
        dist.set(s, nd);
        prev.set(s, sk(p, n));
        push(nd, n, m);
      }
    }
  }
  return null;
}

/**
 * 線路に沿った距離の軸。ends（平面座標）に最も近いノードどうしを線路網でつなぎ、
 * ±150 m 程度でならした中心線を作る。locate(p) は点 p の { s: 軸に沿った距離, l: 左へのずれ } を返す。
 */
export function buildAxis(net, ends) {
  const nearest = (p) => {
    let best = null;
    for (const [n, q] of net.xy) {
      if (!net.adj.has(n)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (!best || d < best.d) best = { n, d };
    }
    return best.n;
  };
  const path = shortestPath(net, nearest(ends[0]), nearest(ends[1]), 60);
  if (!path) throw new Error('軸の経路が見つからない');
  const pts = path.map((n) => net.xy.get(n));
  // 5 m ごとに取り直す
  let c = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    let t = 5 - carry;
    for (; t <= L; t += 5) c.push({ x: a.x + ((b.x - a.x) * t) / L, y: a.y + ((b.y - a.y) * t) / L });
    carry = L - (t - 5);
  }
  for (let it = 0; it < 3; it++) {
    const K = 30;
    c = c.map((_, i) => {
      let [sx, sy, n] = [0, 0, 0];
      for (let j = Math.max(0, i - K); j <= Math.min(c.length - 1, i + K); j++) {
        sx += c[j].x;
        sy += c[j].y;
        n++;
      }
      return { x: sx / n, y: sy / n };
    });
  }
  const cum = [0];
  for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + Math.hypot(c[i].x - c[i - 1].x, c[i].y - c[i - 1].y));
  function locate(p) {
    let best = null;
    for (let i = 0; i + 1 < c.length; i++) {
      const a = c[i];
      const b = c[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const L2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
      const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
      if (!best || d < best.d) best = { d, s: cum[i] + t * Math.sqrt(L2), l: Math.sign(dx * (p.y - a.y) - dy * (p.x - a.x)) * d };
    }
    return { s: best.s, l: best.l };
  }
  return { points: c, length: cum.at(-1), locate };
}

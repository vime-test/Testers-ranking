/* ---------------------------------------------------------------------
   Snow — purely decorative overlay. Falls over the page, piles up on the
   roof and the grass, and can be brushed, scooped and thrown.
   Draws to its own canvas; app.js calls window.drawSnowOnExport() to add
   the snow over the building to Copy/Export PNG.
--------------------------------------------------------------------- */

(function () {
  "use strict";

  var COL = 2;            // px per snow column / "pixel"
  var FLAKES_PER_PX = 1 / 9000; // flakes per square px of viewport
  var FLAKE_SNOW = 2.4;   // px of depth each landed flake adds; raise to pile up faster
  var GRAVITY = 900;      // px/s^2, for loose snow and snowballs
  var BRUSH = 16;         // px, pointer radius
  var HOVER_FLOOR = 2;    // hovering dents snow to this depth; scooping clears it
  var MAX_BALL = 40;      // px radius
  var MAX_BALLS = 8;      // loose balls; the oldest crumbles beyond this (stacks are kept)
  var SNOWMAN = 3;        // balls in a full stack
  var SINK = 0.86;        // stacked balls press into each other this much
  var STICK_SPEED = 500;  // px/s; about a 140px drop. Set down slower it stacks, faster both balls break
  var CRUSH_RATIO = 1.1;  // a ball this many times bigger than the one it is set on breaks both
  var KNOCK_SPEED = 500;  // px/s; a hit harder than this knocks a stack apart
  var MAX_THROW = 2500;   // px/s
  var BURST_SPEED = 750;  // px/s; about a 310px drop. Softer landings bounce and roll
  var SMASH_SPEED = 1000; // px/s; same, for hitting the page sides or another ball
  var SWEEP_START = 8;    // px swiped one way before the pointer clears down to the ledge
  var ROLL_SNOW = 140;    // gathered snow needed to form a ball; raise to sweep more, roll less
  var ROLL_FADE = 120;    // px over which gathered snow scatters, so thin layers never add up
  var STORE_KEY = "snow";

  // Ledges in assets/background.png, measured in its 1024px space.
  var BG_SIZE = 1024;
  // closed: walls at both ends, so heaped snow stays on it.
  // toEdge: carries on across the scenery beside the square (backdrop.js).
  var LEDGES = [
    { key: "roof", x: 62, y: 68, w: 900, cap: 14 },
    { key: "grassL", x: 0, y: 729, w: 70, cap: 9, toEdge: "left", closed: true },
    { key: "grassR", x: 953, y: 742, w: 71, cap: 9, toEdge: "right", closed: true }
  ];
  var HOUSE = { x: 70, y: 68, w: 883, h: 892 };
  var ROOM = { x: 88, w: 848 };           // between the inner faces of the walls
  var ROOM_FLOORS = [292, 511, 728, 942];
  // Solid to snowballs: the roof, the beam under each room and both walls.
  var BLOCKS = [
    { x: 62, y: 68, w: 900, h: 28 },
    { x: 70, y: 292, w: 883, h: 26 },
    { x: 70, y: 511, w: 883, h: 17 },
    { x: 70, y: 728, w: 883, h: 18 },
    { x: 70, y: 942, w: 883, h: 18 },
    { x: 70, y: 68, w: 18, h: 892 },
    { x: 936, y: 68, w: 17, h: 892 }
  ];

  var canvas = document.getElementById("snowCanvas");
  var toggle = document.getElementById("snowBtn");
  var stage = document.getElementById("stage");
  var building = document.getElementById("building");
  var panel = document.querySelector(".tray");
  var ctx = canvas.getContext("2d");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  var on = false, raf = 0, last = 0, startedAt = 0;
  var W = 0, H = 0;
  var flakes = [], bits = [], balls = [], surfaces = [];
  var chunks = [];        // pieces of broken balls, each carrying `area` px^2 of snow to where it lands
  var blocks = [];        // BLOCKS plus the side panel's border, in screen px
  var panelBox = null;    // side panel's rectangle; no snow falls there
  var panelTop = null;    // screen y of the panel when it sits below the house (phones)
  var maxBall = MAX_BALL; // smaller on small screens, so balls still fit in the rooms
  var piles = {};         // surface key -> column heights in px
  var held = null;        // snowball in hand
  var swipe = null;       // one-way swipe along a pile: { f, dir, dist, amount, vx, ball }
  var swallowClick = false; // a ball was grabbed on top of a button
  var pointer = null;     // last { x, y, t }

  function rand(a, b) { return a + Math.random() * (b - a); }

  // ---------------------------------------------------------------
  // Surfaces and piles
  // ---------------------------------------------------------------

  function readSurfaces(now) {
    var list = [];
    var b = building.getBoundingClientRect();
    var s = b.width / BG_SIZE;
    var area = stage.classList.contains("has-backdrop") ? stage.getBoundingClientRect() : b;
    LEDGES.forEach(function (l) {
      var left = b.left + l.x * s, right = left + l.w * s;
      if (l.toEdge === "left") left = Math.min(left, area.left);
      if (l.toEdge === "right") right = Math.max(right, area.right);
      list.push({ key: l.key, x: left, y: b.top + l.y * s, w: right - left, cap: l.cap, closed: l.closed });
    });
    ROOM_FLOORS.forEach(function (y, i) {
      list.push({ key: "room" + i, x: b.left + ROOM.x * s, y: b.top + y * s, w: ROOM.w * s, cap: 8, bare: true, closed: true });
    });
    blocks = BLOCKS.map(function (r) {
      return { x: b.left + r.x * s, y: b.top + r.y * s, w: r.w * s, h: r.h * s };
    });
    maxBall = Math.min(MAX_BALL, b.width * 0.08);

    // The panel's border: a wall beside the house, or a ledge below it.
    var p = panel.getBoundingClientRect();
    panelBox = p;
    panelTop = p.top >= b.bottom - 2 ? p.top : null;
    if (panelTop === null) {
      blocks.push({ x: p.right - 2, y: -H, w: 2, h: H * 2 });
    } else {
      blocks.push({ x: 0, y: panelTop, w: W, h: 2 });
      list.push({ key: "panel", x: 0, y: panelTop, w: W, cap: 8, bare: true, closed: true });
    }

    // `bare` surfaces only hold snow from broken balls, never snowfall.
    // The bottom of the page is split where the panel's border meets it.
    var split = panelTop === null ? p.right : W;
    list.push({ key: "floor", x: 0, y: H, w: split, cap: 8, bare: true, closed: true });
    if (split < W) list.push({ key: "floorRight", x: split, y: H, w: W - split, cap: 8, bare: true, closed: true });

    // Anything no longer listed loses its snow.
    var next = {};
    list.forEach(function (f) {
      var cols = Math.max(1, Math.floor(f.w / COL));
      var old = piles[f.key];
      var pile = old;
      if (!old || old.length !== cols) {
        pile = new Float32Array(cols);
        for (var i = 0; i < cols; i++) {
          if (old) pile[i] = old[Math.floor(i * old.length / cols)];
          else if (!f.bare && now - startedAt < 1000) pile[i] = capAt(f, i, cols) * 0.6;
        }
      }
      f.pile = next[f.key] = pile;
      f.peak = pile.reduce(function (m, h) { return Math.max(m, h); }, f.cap);
    });
    piles = next;
    surfaces = list;
  }

  // Uneven, round-shouldered maximum depth, so full banks look drifted.
  function capAt(f, i, cols) {
    var edge = Math.min(1, (Math.min(i, cols - 1 - i) + 1) / 5);
    var drift = 0.78 + 0.14 * Math.sin(i * 0.05 + f.w) + 0.08 * Math.sin(i * 0.17);
    return f.cap * Math.sqrt(edge) * drift;
  }

  function addSnow(f, x, amount, radius) {
    var cols = f.pile.length, mid = Math.floor((x - f.x) / COL);
    for (var i = Math.max(0, mid - radius); i <= Math.min(cols - 1, mid + radius); i++) {
      var add = amount * (1 - Math.abs(i - mid) / (radius + 1));
      f.pile[i] = Math.max(f.pile[i], Math.min(capAt(f, i, cols), f.pile[i] + add));
    }
  }

  // Heaps `area` px^2 of snow around x as a mound. Whatever hangs over the
  // edge of a ledge falls off it, so no snow is lost.
  function dumpSnow(f, x, area) {
    var cols = f.pile.length, mid = Math.floor((x - f.x) / COL);
    var half = Math.max(2, Math.round(Math.sqrt(area / Math.PI) * 3 / COL));
    var weight = 0, i, left = 0, right = 0;
    function shape(d) { return 1 - (d * d) / ((half + 1) * (half + 1)); }
    for (i = -half; i <= half; i++) weight += shape(i);
    for (i = -half; i <= half; i++) {
      var h = area / COL * shape(i) / weight, col = mid + i;
      if (f.closed) { // walls: fold back in
        if (col < 0) col = -col;
        if (col >= cols) col = 2 * cols - 2 - col;
        col = Math.max(0, Math.min(cols - 1, col));
      }
      if (col < 0) left += h * COL;
      else if (col >= cols) right += h * COL;
      else f.pile[col] += h;
    }
    spill(f, 0, f.x - 4, left);
    spill(f, cols - 1, f.x + f.w + 4, right);
  }

  function spill(f, edgeCol, x, area) {
    if (area > 4) chunks.push({ x: x, y: f.y, vx: 0, vy: 0, area: area });
    else f.pile[edgeCol] += area / COL;
  }

  function settle(f, dt) {
    var p = f.pile, k = Math.min(0.5, dt * 8);
    for (var i = 1; i < p.length; i++) {
      var d = p[i] - p[i - 1];
      if (Math.abs(d) > 1) { // steeper than snow can hold: slump sideways
        var move = (d - (d > 0 ? 1 : -1)) * k * 0.5;
        p[i] -= move;
        p[i - 1] += move;
      }
    }
  }

  // Surface whose top edge is crossed moving from y0 down to y1 at x.
  // Flakes and chunks stop on the snow; balls (`solid`) sink through it to
  // the ledge. Flakes ignore bare surfaces.
  function landing(x, y0, y1, solid, chunk) {
    for (var i = 0; i < surfaces.length; i++) {
      var f = surfaces[i];
      if (x < f.x || x >= f.x + f.w || (f.bare && !solid && !chunk)) continue;
      var top = solid ? f.y : f.y - (f.pile[Math.floor((x - f.x) / COL)] || 0);
      if (y0 <= top && y1 >= top) return f;
    }
    return null;
  }

  // `reach` widens the target for fingers.
  function snowAt(x, y, reach) {
    return surfaces.some(function (f) {
      if (x < f.x || x >= f.x + f.w) return false;
      var h = f.pile[Math.floor((x - f.x) / COL)] || 0;
      return h >= 1 && y >= f.y - h - (reach || 6) && y <= f.y + (reach || 5);
    });
  }

  // Removes snow around (x, y) down to `floor`; returns how much came off.
  function brush(x, y, floor) {
    var removed = 0;
    surfaces.forEach(function (f) {
      if (y < f.y - f.peak - 8 || y > f.y + 8) return;
      var from = Math.max(0, Math.ceil((x - BRUSH - f.x) / COL));
      var to = Math.min(f.pile.length - 1, Math.floor((x + BRUSH - f.x) / COL));
      for (var i = from; i <= to; i++) {
        if (y < f.y - Math.max(f.cap, f.pile[i]) - 8) continue; // passing above a low spot
        var dist = Math.abs(f.x + i * COL - x) / BRUSH;
        var keep = Math.max(floor, f.cap * dist * dist);
        if (f.pile[i] > keep) {
          removed += f.pile[i] - keep;
          f.pile[i] = keep;
        }
      }
    });
    return removed;
  }

  function spray(x, y, count, vx, vy, spread) {
    for (var i = 0; i < count && bits.length < 400; i++) {
      bits.push({
        x: x + rand(-6, 6), y: y + rand(-4, 2),
        vx: vx + rand(-spread, spread), vy: vy + rand(-spread, spread * 0.3),
        life: rand(0.4, 0.9)
      });
    }
  }

  // ---------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------

  function clamp(v, max) { return Math.max(-max, Math.min(max, v)); }

  // Ball area grows by the area of snow it picked up.
  function grow(r, removed) {
    return Math.min(Math.max(r, maxBall), Math.sqrt(r * r + removed * COL / Math.PI));
  }

  function ballAt(x, y, reach) {
    for (var i = balls.length - 1; i >= 0; i--) {
      if (Math.hypot(balls[i].x - x, balls[i].y - y) <= balls[i].r + (reach || 4)) return balls[i];
    }
    return null;
  }

  function addBall(ball) {
    ball.bottom = null;
    ball.grounded = false;
    balls.push(ball);
    var loose = balls.filter(function (b) { return !b.on && !rider(b); });
    if (loose.length > MAX_BALLS) {
      balls.splice(balls.indexOf(loose[0]), 1);
      burst(loose[0]);
    }
  }

  // Breaks a ball into chunks that together hold all of its snow.
  function burst(p) {
    p.broken = true;
    var area = Math.PI * p.r * p.r;
    var count = Math.max(6, Math.min(90, Math.round(area / 24)));
    for (var i = 0; i < count; i++) {
      var angle = rand(0, 6.28), dist = p.r * Math.sqrt(Math.random());
      var x = p.x + Math.cos(angle) * dist, y = p.y + Math.sin(angle) * dist;
      if (blockAt(x, y)) { x = p.x; y = p.y; }
      chunks.push({
        x: x, y: y, area: area / count,
        // Snow is soft: it slumps where it broke, with next to no rebound.
        vx: p.vx * 0.08 + (p.grounded ? rand(-170, 170) : rand(-45, 45)),
        vy: p.grounded ? 0 : Math.max(0, p.vy * 0.2) + rand(-15, 40)
      });
    }
    spray(p.x, p.y, Math.ceil(p.r * 0.7), 0, -20, 70); // fine powder, just for show
  }

  function blockAt(x, y) {
    return blocks.find(function (r) {
      return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    });
  }

  function stepChunks(dt) {
    var fastest = chunks.reduce(function (v, c) {
      return Math.max(v, Math.abs(c.vx) / 2, Math.abs(c.vy) / 6);
    }, 0);
    var steps = Math.max(1, Math.min(30, Math.ceil(fastest * dt))); // too short to skip a wall
    for (var n = 0; n < steps; n++) {
      var moving = chunks;
      chunks = []; // spill() may add more while these land
      moving.forEach(function (c) { if (!moveChunk(c, dt / steps)) chunks.push(c); });
    }
  }

  // Returns true once the chunk has landed and joined a pile.
  function moveChunk(c, dt) {
    var y0 = c.y;
    c.vy += GRAVITY * dt;
    c.vx *= Math.exp(-1.5 * dt);
    var x = Math.max(1, Math.min(W - 1, c.x + c.vx * dt)), y = c.y + c.vy * dt;
    if (!blockAt(c.x, c.y)) {
      if (blockAt(x, c.y)) { // wall
        x = c.x;
        c.vx = 0;
      }
      if (c.vy < 0 && blockAt(x, y)) { // ceiling
        y = c.y;
        c.vy = 0;
      }
    }
    c.x = x;
    c.y = y;
    // The second check catches chunks the pile has already risen past.
    var f = c.vy > 0 && (landing(x, y0, y, false, true) || landing(x, y0, y, true));
    if (f) dumpSnow(f, x, c.area);
    return !!f;
  }

  // ---------------------------------------------------------------
  // Stacks — ball.on is the ball underneath. Only the bottom ball has
  // physics; the rest follow it.
  // ---------------------------------------------------------------

  function rider(b) {
    return balls.find(function (q) { return q.on === b; });
  }

  function root(b) {
    while (b.on) b = b.on;
    return b;
  }

  // b and everything above it, bottom first.
  function chain(b) {
    var list = [];
    for (; b; b = rider(b)) list.push(b);
    return list;
  }

  function detach(b, vx, vy) {
    b.on = null;
    b.vx = vx;
    b.vy = vy;
    b.bottom = null;
    b.grounded = false;
    b.unstuck = 0.4; // seconds before it may stick again, so it can fall clear
  }

  function tryStack(up, low, impact) {
    if (up.on || up.grounded || up.unstuck > 0 || low.unstuck > 0) return false;
    if (rider(low) || !root(low).grounded) return false;
    if (swipe && (swipe.ball === up || swipe.ball === low)) return false;
    if (up.y >= low.y || Math.abs(up.x - low.x) > low.r * 0.8 + 4) return false;
    if (impact > STICK_SPEED || up.r > low.r * CRUSH_RATIO) {
      smash(low);
      smash(up);
      return true;
    }
    var base = root(low);
    if (chain(base).length + chain(up).length > SNOWMAN) return false;
    up.on = low;
    up.offX = up.x - low.x; // eased to zero, so it slides into place
    up.offY = up.y - (low.y - (low.r + up.r) * SINK);
    up.vx = up.vy = 0;
    var stack = chain(base);
    if (stack.length === SNOWMAN) {
      var head = stack[SNOWMAN - 1];
      spray(head.x, head.y - head.r, 24, 0, -160, 120);
    }
    return true;
  }

  function followStacks(dt) {
    var ease = Math.exp(-12 * dt);
    balls.concat(held || []).forEach(function (b) {
      if (b.on) return;
      chain(b).slice(1).forEach(function (q) {
        q.offX *= ease;
        q.offY *= ease;
        q.x = q.on.x + q.offX;
        q.y = q.on.y - (q.on.r + q.r) * SINK + q.offY;
      });
    });
  }

  function mass(b) {
    return chain(b).reduce(function (m, q) { return m + q.r * q.r; }, 0);
  }

  // ponytail: checks every pair; fine for dozens of balls, needs a grid for hundreds.
  function collideBalls() {
    var pushed = swipe && swipe.ball;
    var all = balls.concat(pushed || []);
    for (var i = 0; i < all.length; i++) {
      for (var j = i + 1; j < all.length; j++) collide(all[i], all[j], pushed);
    }
  }

  function collide(a, b, pushed) {
    var dx = b.x - a.x, dy = b.y - a.y, reach = a.r + b.r;
    if (a.broken || b.broken || dx * dx + dy * dy >= reach * reach) return;
    var A = root(a), B = root(b);
    if (A === B || A === held || B === held) return;

    var dist = Math.hypot(dx, dy) || 0.01;
    var nx = dx / dist, ny = dy / dist, overlap = reach - dist;
    var impact = (A.vx - B.vx) * nx + (A.vy - B.vy) * ny; // > 0: closing in
    if (tryStack(a, b, impact) || tryStack(b, a, impact)) return;

    // The ball being pushed by the pointer can't be pushed back.
    var ia = A === pushed ? 0 : 1 / mass(A), ib = B === pushed ? 0 : 1 / mass(B);
    var sa = ia / (ia + ib), sb = 1 - sa;
    A.x -= nx * overlap * sa;
    B.x += nx * overlap * sb;
    // Balls on a ledge only move sideways; pushing them down would sink them.
    if (!A.grounded) A.y -= ny * overlap * (B.grounded ? 1 : sa);
    if (!B.grounded) B.y += ny * overlap * (A.grounded ? 1 : sb);
    if (impact <= 0) return;
    var faster = Math.hypot(A.vx, A.vy) > Math.hypot(B.vx, B.vy) ? a : b;

    var push = 1.4 * impact / (ia + ib);
    if (A !== pushed) { A.vx -= push * ia * nx; A.vy -= push * ia * ny; }
    if (B !== pushed) { B.vx += push * ib * nx; B.vy += push * ib * ny; }
    // Never let one ball balance on a stack that is already full.
    if (Math.abs(nx) < 0.2) (ny > 0 ? A : B).vx += (Math.random() < 0.5 ? -1 : 1) * 40;

    if (impact > KNOCK_SPEED) {
      topple(a, -nx * impact * 0.5);
      topple(b, nx * impact * 0.5);
    }
    if (impact > SMASH_SPEED) smash(faster === pushed ? (a === pushed ? b : a) : faster);
  }

  // Breaks a ball and everything stacked on it.
  function smash(p) {
    chain(p).forEach(function (q) {
      balls.splice(balls.indexOf(q), 1);
      burst(q);
    });
  }

  function topple(hit, vx) {
    var stack = chain(root(hit));
    if (stack.length < 2) return;
    stack.slice(Math.max(1, stack.indexOf(hit))).forEach(function (q, i) {
      detach(q, vx * (1 + i * 0.4), -120 - i * 60);
    });
  }

  function endSwipe(vx) {
    if (swipe && swipe.ball) {
      swipe.ball.vx = clamp(vx, MAX_THROW);
      addBall(swipe.ball);
    }
    swipe = null;
  }

  function updateSwipe(x, y, dx, dt, removed) {
    var reach = swipe && swipe.ball ? swipe.ball.r * 2 : 0;
    var f = surfaces.find(function (s) {
      return x >= s.x && x < s.x + s.w && y >= s.y - s.peak - 8 - reach && y <= s.y + (reach ? 24 : 8);
    });
    // readSurfaces() rebuilds the list every frame, so compare by key.
    if (swipe && (!f || f.key !== swipe.f.key || dx * swipe.dir < 0)) endSwipe(swipe.vx);
    if (!f || !dx) return;

    if (!swipe) swipe = { f: f, dir: dx > 0 ? 1 : -1, dist: 0, amount: 0, vx: 0, ball: null };
    swipe.f = f;
    swipe.dist += Math.abs(dx);
    swipe.vx = swipe.vx * 0.5 + dx / dt * 0.5;
    var ball = swipe.ball;
    if (ball) {
      ball.r = grow(ball.r, removed);
    } else {
      swipe.amount = swipe.amount * Math.exp(-Math.abs(dx) / ROLL_FADE) + removed;
      if (swipe.amount < ROLL_SNOW) return; // too little snow: just sweep it
      ball = swipe.ball = { x: x, y: 0, vx: 0, vy: 0, a: 0, r: grow(0, swipe.amount), grounded: true };
    }
    ball.x = x + swipe.dir * ball.r; // pushed along just ahead of the pointer
    if (f.closed) ball.x = Math.max(f.x + ball.r, Math.min(f.x + f.w - ball.r, ball.x));
    ball.y = f.y - ball.r;
    ball.a += dx / ball.r;
    ball.vx = swipe.vx; // so it knocks other balls along
    if (ball.x < f.x || ball.x >= f.x + f.w) endSwipe(swipe.vx); // off the edge
  }

  function onMove(e) {
    var prev = pointer || { x: e.clientX, y: e.clientY, t: e.timeStamp };
    var dt = Math.max(8, e.timeStamp - prev.t) / 1000;
    var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointer = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (document.querySelector("dialog[open]")) return;

    // Reaching for a ball must not brush or push the snow around it.
    var over = !held && !(swipe && swipe.ball) && ballAt(e.clientX, e.clientY);
    var removed = 0;
    if (over) {
      swipe = null;
    } else {
      // Walk the segment so quick swipes don't skip over snow.
      var steps = Math.min(60, Math.ceil(Math.hypot(dx, dy) / BRUSH) || 1);
      var sweeping = swipe && swipe.dist > SWEEP_START;
      var floor = held || sweeping ? 0 : HOVER_FLOOR;
      for (var i = 1; i <= steps; i++) {
        removed += brush(prev.x + dx * i / steps, prev.y + dy * i / steps, floor);
      }
    }

    if (held) {
      held.vx = held.vx * 0.5 + dx / dt * 0.5;
      held.vy = held.vy * 0.5 + dy / dt * 0.5;
      held.x = e.clientX + held.ox;
      held.y = e.clientY + held.oy;
      if (!rider(held)) held.a += dx / held.r;
      held.r = grow(held.r, removed);
      return;
    }

    if (!over && !e.buttons) updateSwipe(e.clientX, e.clientY, dx, dt, removed);
    else if (e.buttons) endSwipe(0); // dragging an item, not swiping
    if (removed > (sweeping ? 0.5 : 3) && !(swipe && swipe.ball)) {
      spray(e.clientX, e.clientY - 4, Math.min(12, Math.ceil(removed / 8)),
        clamp(dx / dt * 0.3, 200), -90, 60);
    }
    document.body.classList.toggle("snow-grab",
      !!over || (!isControl(e.target) && snowAt(e.clientX, e.clientY)));
  }

  function isControl(el) {
    return !el.closest || !!el.closest("button, input, dialog, [data-item-id]");
  }

  // Capture phase. A visible ball is on top of everything, so it wins;
  // scooping loose snow gives way to controls and items.
  function onDown(e) {
    swallowClick = false;
    if (e.button !== 0 || held || document.querySelector("dialog[open]")) return;
    endSwipe(0);
    var reach = e.pointerType === "touch" ? 12 : 0;
    var ball = ballAt(e.clientX, e.clientY, reach);
    if (ball) {
      balls.splice(balls.indexOf(ball), 1);
      ball.on = null; // lifts off its stack; balls on top come along
      e.stopPropagation(); // don't also pick up the item underneath
      swallowClick = true;
    } else {
      if (isControl(e.target) || !snowAt(e.clientX, e.clientY, reach)) return;
      ball = { x: e.clientX, y: e.clientY, a: 0, r: grow(4, brush(e.clientX, e.clientY, 0)) };
    }
    held = ball;
    held.id = e.pointerId;
    held.vx = held.vy = 0;
    held.ox = held.x - e.clientX;
    held.oy = held.y - e.clientY;
    document.body.classList.add("snow-holding");
  }

  function onUp(e) {
    if (!held || (e && e.pointerId !== held.id)) return;
    // Paused before letting go: drop it rather than throw it.
    if (e && pointer && e.timeStamp - pointer.t > 120) held.vx = held.vy = 0;
    held.vx = clamp(held.vx, MAX_THROW);
    held.vy = clamp(held.vy, MAX_THROW);
    addBall(held);
    held = null;
    document.body.classList.remove("snow-holding", "snow-grab");
    setTimeout(function () { swallowClick = false; }, 50); // the click follows pointerup
  }

  // A finger holding snow must not scroll the page.
  function onTouchMove(e) {
    if (held && e.cancelable) e.preventDefault();
  }

  // Phone layout scrolls: balls on ledges move with the page, those on
  // the bottom of the screen stay there.
  var scrollTop = 0;
  function onScroll() {
    var dy = window.scrollY - scrollTop;
    scrollTop = window.scrollY;
    balls.forEach(function (b) {
      if (b.on || (b.grounded && b.bottom >= H - 1)) return;
      b.y -= dy;
      if (b.bottom !== null) b.bottom -= dy;
    });
    chunks.forEach(function (c) { c.y -= dy; });
  }

  function onClick(e) {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  }

  // ---------------------------------------------------------------
  // Frame
  // ---------------------------------------------------------------

  // Screen y of the grass on x's side of the house.
  function groundAt(x, b) {
    var ledge = LEDGES[x < b.left + b.width / 2 ? 1 : 2]; // grassL, grassR
    return b.top + ledge.y * b.width / BG_SIZE;
  }

  function newFlake(anywhere) {
    var depth = Math.random(), x = rand(-40, W + 40);
    return {
      x: x, y: anywhere ? rand(0, groundAt(x, building.getBoundingClientRect())) : rand(-30, 0),
      v: 28 + depth * 45, size: depth > 0.8 ? 3 : 2,
      alpha: 0.35 + depth * 0.6, phase: rand(0, 6.28)
    };
  }

  function resize() {
    var dpr = window.devicePixelRatio || 1;
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var count = Math.round(W * H * FLAKES_PER_PX);
    while (flakes.length < count) flakes.push(newFlake(true));
    flakes.length = count;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!startedAt) startedAt = last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    readSurfaces(now);
    step(dt, now / 1000);
    draw();
  }

  function step(dt, t) {
    var b = building.getBoundingClientRect(), s = b.width / BG_SIZE;
    var hx = b.left + HOUSE.x * s, hy = b.top + HOUSE.y * s;
    var wind = 8 + 10 * Math.sin(t * 0.15);

    flakes.forEach(function (f, i) {
      var y0 = f.y;
      f.y += f.v * dt;
      f.x += (wind + Math.sin(t + f.phase) * 10) * dt;
      var hit = landing(f.x, y0, f.y);
      if (hit) addSnow(hit, f.x, FLAKE_SNOW, 8);
      var indoors = f.x > hx && f.x < hx + HOUSE.w * s && f.y > hy && f.y < hy + HOUSE.h * s;
      // A flake can miss the grass when the snow rises around it.
      if (hit || indoors || f.y > groundAt(f.x, b)) flakes[i] = newFlake(false);
    });

    bits = bits.filter(function (p) {
      var y0 = p.y, ground = groundAt(p.x, b);
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      var outside = p.x < hx || p.x > hx + HOUSE.w * s;
      return p.life > 0 && !(outside && y0 <= ground && p.y > ground);
    });

    // Pointer stopped mid-swipe: leave the ball where it is.
    if (swipe && pointer && performance.now() - pointer.t > 150) endSwipe(0);

    stepChunks(dt);

    // Small steps, so fast balls can't skip through each other
    // or through a wall.
    var fastest = balls.reduce(function (v, p) { return Math.max(v, Math.abs(p.vx), Math.abs(p.vy)); }, 0);
    var steps = Math.max(3, Math.min(40, Math.ceil(fastest * dt / 4)));
    for (var n = 0; n < steps; n++) {
      stepBalls(dt / steps);
      hitBlocks();
      collideBalls();
      followStacks(dt / steps);
    }

    surfaces.forEach(function (f) { settle(f, dt); });
  }

  function stepBalls(dt) {
    balls.slice().forEach(function (p) {
      if (p.unstuck > 0) p.unstuck -= dt;
      if (p.on) return; // followStacks() places it
      var loaded = !!rider(p);
      // Collisions may have nudged it past a ledge since the last step.
      var y0 = p.bottom === null ? p.y + p.r : Math.min(p.y + p.r, p.bottom);
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!loaded) p.a += p.vx * dt / p.r;

      if (p.x < p.r || p.x > W - p.r) {
        var speed = Math.abs(p.vx);
        p.x = Math.max(p.r, Math.min(W - p.r, p.x));
        p.vx *= -0.5;
        if (speed > SMASH_SPEED) { smash(p); return; }
      }

      var f = p.vy > 0 ? landing(p.x, y0 - 1, p.y + p.r, true) : null;
      var ground = f ? f.y : H;
      p.bottom = p.y + p.r;
      p.grounded = p.vy > 0 && p.bottom >= ground;
      if (!p.grounded) return;

      if (p.vy > BURST_SPEED) {
        p.y = ground - p.r;
        smash(p);
        return;
      }
      p.bottom = ground;
      p.y = ground - p.r;
      p.vy = p.vy > 80 ? -p.vy * 0.3 : 0;
      p.vx *= Math.exp((loaded ? -5 : -1.2) * dt); // stacks slide, single balls roll
      if (Math.abs(p.vx) < 5) p.vx = 0;
      if (f && Math.abs(p.vx) > 20) p.r = grow(p.r, brush(p.x, f.y, 0)); // rolls up more snow
    });
  }

  // Pushes stacks out of the walls, beams and panel border they run into.
  function hitBlocks() {
    balls.slice().forEach(function (p) {
      if (p.on || p.broken) return;
      var stack = chain(p);
      stack.forEach(function (q) {
        blocks.forEach(function (r) {
          if (p.broken) return;
          var dx = q.x - Math.max(r.x, Math.min(r.x + r.w, q.x));
          var dy = q.y - Math.max(r.y, Math.min(r.y + r.h, q.y));
          var dist = Math.hypot(dx, dy), nx, ny, depth;
          if (dist >= q.r - 0.01) return;
          if (dist > 0) {
            nx = dx / dist;
            ny = dy / dist;
            depth = q.r - dist;
          } else { // center is inside (let go on top of a wall): nearest way out
            var out = [[-1, 0, q.x - r.x], [1, 0, r.x + r.w - q.x], [0, -1, q.y - r.y], [0, 1, r.y + r.h - q.y]]
              .sort(function (a, b) { return a[2] - b[2]; })[0];
            nx = out[0];
            ny = out[1];
            depth = out[2] + q.r;
          }
          if (p.grounded) { // standing on something: only sideways
            if (Math.abs(nx) < 0.5) return;
            nx = nx < 0 ? -1 : 1;
            ny = 0;
          }
          stack.forEach(function (m) {
            m.x += nx * depth;
            m.y += ny * depth;
          });
          var speed = -(p.vx * nx + p.vy * ny);
          if (speed <= 0) return;
          p.vx += 1.5 * speed * nx;
          p.vy += 1.5 * speed * ny;
          if (speed > SMASH_SPEED) smash(p);
        });
      });
    });
  }

  function snap(v) { return Math.round(v / COL) * COL; }

  function drawBall(p, plain) {
    var r = Math.max(COL * 2, snap(p.r)), x = Math.round(p.x), y0 = Math.round(p.y);
    for (var y = -r; y < r; y += COL) { // stacked rows = pixel-art circle
      var half = snap(Math.sqrt(Math.max(0, r * r - (y + 1) * (y + 1))));
      ctx.fillStyle = y > r * 0.45 ? "#c9d5e8" : "#ffffff";
      ctx.fillRect(x - half, y0 + y, half * 2, COL);
    }
    if (plain) return;
    ctx.fillStyle = "#dbe4f1"; // specks that turn with the ball, so it reads as rolling
    var speck = Math.max(COL, snap(r / 5));
    for (var i = 0; i < 3; i++) {
      var a = p.a + i * 2.1;
      ctx.fillRect(x + snap(Math.cos(a) * r * 0.55), y0 + snap(Math.sin(a) * r * 0.55), speck, speck);
    }
  }

  function drawStack(b) {
    var stack = chain(b), whole = stack.length === SNOWMAN;
    stack.forEach(function (q) { drawBall(q, whole); });
    if (whole) dressSnowman(stack[1], stack[2]);
  }

  // Everything is sized from the balls, so any stack makes a proportional snowman.
  function dressSnowman(body, head) {
    var r = head.r, x = Math.round(head.x), y = Math.round(head.y);

    [-1, 1].forEach(function (side) { // twig arms with one finger
      var ax = body.x + side * body.r * 0.8, ay = body.y - body.r * 0.15;
      var hx = body.x + side * body.r * 1.8, hy = body.y - body.r * 0.75;
      var w = Math.max(COL, snap(body.r / 9));
      ctx.fillStyle = "#7a4f2e";
      drawTwig(ax, ay, hx, hy, w);
      drawTwig(ax + (hx - ax) * 0.65, ay + (hy - ay) * 0.65, hx - side * body.r * 0.1, hy - body.r * 0.35, w);
    });

    var eye = Math.max(COL, snap(r / 4)), gap = snap(r * 0.38);
    ctx.fillStyle = "#17161c";
    ctx.fillRect(x - gap - eye / 2, y - snap(r * 0.3), eye, eye);
    ctx.fillRect(x + gap - eye / 2, y - snap(r * 0.3), eye, eye);

    var half = snap(Math.min(r, body.r) * 0.85), h = Math.max(COL * 2, snap(r * 0.34));
    var top = y + snap(r * 0.62), tail = Math.max(COL * 2, snap(half * 0.45));
    var tx = x + snap(half * 0.3), long = snap(r * 0.8);
    ctx.fillStyle = "#c23b3b";
    ctx.fillRect(x - half, top, half * 2, h);
    ctx.fillRect(tx, top + h, tail, long);
    ctx.fillStyle = "#8f2630"; // shaded edge and fringe
    ctx.fillRect(x - half, top + h - COL, half * 2, COL);
    ctx.fillRect(tx, top + h + long - COL, tail, COL);
  }

  function drawTwig(x0, y0, x1, y1, w) {
    var steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / COL) || 1;
    for (var i = 0; i <= steps; i++) {
      ctx.fillRect(snap(x0 + (x1 - x0) * i / steps), snap(y0 + (y1 - y0) * i / steps), w, w);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    paint();
  }

  function paint() {
    ctx.fillStyle = "#ffffff";
    flakes.forEach(function (f) {
      if (panelBox && f.x < panelBox.right && f.x + f.size > panelBox.left && f.y + f.size > panelBox.top) return;
      ctx.globalAlpha = f.alpha;
      ctx.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
    });
    ctx.globalAlpha = 1;

    surfaces.forEach(function (f) {
      var x = Math.round(f.x), y = Math.round(f.y) + 1;
      for (var i = 0; i < f.pile.length; i++) {
        var h = snap(f.pile[i]);
        if (h < COL) continue;
        ctx.fillStyle = "#c9d5e8";
        ctx.fillRect(x + i * COL, y - COL, COL, COL);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + i * COL, y - h, COL, Math.max(COL, h - COL));
      }
    });

    ctx.fillStyle = "#ffffff";
    bits.forEach(function (p) { ctx.fillRect(Math.round(p.x), Math.round(p.y), COL, COL); });
    chunks.forEach(function (c) {
      var side = Math.max(COL, snap(Math.sqrt(c.area))), x = Math.round(c.x - side / 2), y = Math.round(c.y - side);
      ctx.fillStyle = "#c9d5e8";
      ctx.fillRect(x, y, side, side);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y, side, Math.max(COL, side - COL));
    });
    balls.forEach(function (b) { if (!b.on) drawStack(b); });
    if (swipe && swipe.ball) drawBall(swipe.ball);
    if (held) drawStack(held);
  }

  // Paints the snow in front of the building, as it looks right now, over
  // a size x size export. Drawn at screen size first and then enlarged
  // without smoothing, so the snow pixels stay crisp and gap-free.
  window.drawSnowOnExport = function (target, size) {
    if (!on) return;
    var b = building.getBoundingClientRect();
    var layer = document.createElement("canvas");
    layer.width = layer.height = Math.round(b.width);
    var screen = ctx;
    ctx = layer.getContext("2d");
    try {
      ctx.translate(-Math.round(b.left), -Math.round(b.top));
      paint();
    } finally {
      ctx = screen;
    }
    target.imageSmoothingEnabled = false;
    target.drawImage(layer, 0, 0, size, size);
  };

  // ---------------------------------------------------------------
  // On / off
  // ---------------------------------------------------------------

  function setOn(next) {
    if (next === on) return;
    on = next;
    canvas.hidden = !on;
    toggle.setAttribute("aria-pressed", String(on));
    var listen = on ? "addEventListener" : "removeEventListener";
    window[listen]("resize", resize);
    window[listen]("pointermove", onMove);
    window[listen]("pointerdown", onDown, true);
    window[listen]("pointerup", onUp);
    window[listen]("pointercancel", onUp);
    window[listen]("click", onClick, true);
    window[listen]("touchmove", onTouchMove, { passive: false });
    window[listen]("scroll", onScroll);
    if (on) {
      scrollTop = window.scrollY;
      startedAt = 0; // set by the first frame, which a slow load can delay
      resize();
      raf = requestAnimationFrame(frame);
    } else {
      cancelAnimationFrame(raf);
      onUp();
      swipe = null;
      flakes = []; bits = []; balls = []; chunks = []; surfaces = []; piles = {}; pointer = null;
      document.body.classList.remove("snow-grab");
    }
  }

  toggle.addEventListener("click", function () {
    setOn(!on);
    try { localStorage.setItem(STORE_KEY, on ? "on" : "off"); } catch (err) { /* private mode */ }
  });

  // Reduced motion wins on load; the button can still turn snow on by hand.
  reduceMotion.addEventListener("change", function (e) { if (e.matches) setOn(false); });

  var saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch (err) { /* private mode */ }
  setOn(!reduceMotion.matches && saved !== "off");
})();

/* ---------------------------------------------------------------------
   Backdrop — continues the artwork on both sides of the square on wide
   screens: sky, mountains, forest, grass and soil. Purely decorative: it
   sits outside #building and is never part of Copy/Export PNG.

   Layer heights and colors are measured from the outer edges of
   assets/background.png; remeasure them if the artwork changes.
--------------------------------------------------------------------- */

(function () {
  "use strict";

  var PX = 2;                  // one backdrop pixel = 2px of the 1024px artwork
  var W = 1024, H = 1024 / PX; // each side is two squares wide; the stage clips it

  var SKY = "#111427", SKY_LOW = "#151a2f", CLOUD = "#1f213a", CLOUD_DARK = "#1a1d35", HAZE = "#262b3f";
  var GRASS = "#4a9746", GRASS_DARK = "#23683f", OUTLINE = "#15130f";
  var SOIL = ["#67412d", "#4d2f22", "#341f1a", "#211515"];

  // Artwork y of each layer's top edge, where it meets the square. `props`
  // stand on the grass and `buried` lie in the soil, at fixed distances (in
  // backdrop pixels) from the square; past them the scenery is random.
  var SIDES = [
    {
      id: "backdropLeft", left: true, seed: 7, cloud: 551, haze: 572, grass: 728, soil: [745, 772, 807, 865],
      props: [["bush", 22], ["lamp", 46], ["fence", 62, 5], ["pine", 128, 84], ["mushroom", 146], ["pine", 166, 58],
        ["rock", 186], ["bush", 204], ["pine", 232, 72]],
      buried: [["chest", 74, 448], ["bone", 150, 420], ["gold", 118, 480], ["skull", 196, 466], ["crystal", 34, 486]]
    },
    {
      id: "backdropRight", left: false, seed: 23, cloud: 555, haze: 574, grass: 742, soil: [759, 783, 818, 865],
      props: [["rock", 20], ["pine", 50, 66], ["bush", 74], ["pine", 98, 92], ["mushroom", 116], ["bareTree", 146],
        ["fence", 170, 4], ["bush", 222], ["pine", 246, 60]],
      buried: [["crystal", 60, 452], ["skull", 112, 484], ["gold", 160, 440], ["bone", 210, 476], ["chest", 262, 456]]
    }
  ];

  var COLORS = {
    k: "#120e10", w: "#d8d3c4", s: "#a39c8c", y: "#f2c744", o: "#b8791f", b: "#8a5a34", d: "#5a3827",
    r: "#c23b3b", c: "#6fe0e8", t: "#2f93a8", g: "#4a9746", e: "#2b2a33", l: "#ffe9a3", n: "#54525f"
  };
  var SPRITES = {
    chest: ["..kkkkkkkkkk..", ".kbbbbbbbbbbk.", "kbbddddddddbbk", "kbbbbbbbbbbbbk", "kkkkkkyykkkkkk", "kbbbbkyykbbbbk",
      "kbddbbkkbbddbk", "kbbbbbbbbbbbbk", ".kkkkkkkkkkkk."],
    skull: ["..kkkkkk..", ".kwwwwwwk.", "kwwwwwwwwk", "kwkkwwkkwk", "kwkkwwkksk", "kswwkkwwsk", ".kkwwwwkk.", "..kwkwkk..",
      "...kkkk..."],
    bone: [".kk........kk.", "kwwk......kwwk", "kwwwkkkkkkwwwk", ".kwwwwwwwwwwk.", "kwwwkkkkkkwwsk", "kwsk......kssk", ".kk........kk."],
    gold: ["....kk....", "..kkyykk..", ".kyyyoyyk.", "kyoykkyoyk", "kooykkoook", ".kkk..kkk."],
    crystal: ["....k.....", "...kck.k..", "...kckkck.", ".k.kctkck.", "kckkctkctk", "kctkctkctk", "kctkctkctk", ".kkkkkkkk."],
    mushroom: ["..kkk..", ".krrwk.", "krwrrrk", "krrrwrk", ".kkwkk.", "..kwk..", "..kwk.."],
    rock: ["...kkkkk....", ".kknnnnnkk..", "knnnneeennk.", "knneeeeeeenk", "keeeeeeeeeek"],
    lamp: ["..kkkkk..", ".knnnnnk.", "kkkkkkkkk", ".klllllk.", ".klyyylk.", ".klyyylk.", ".klllllk.", "..kkkkk..", "...kek...",
      "...kek...", "...kek...", "...kek...", "...kek...", "...kek...", "...kek...", "...kek...", "...kek...", "...kek...",
      "...kek...", "...kek...", "...kek...", "...kek...", "...kek...", "..kkekk..", ".keeeeek."]
  };

  function draw(side) {
    var canvas = document.getElementById(side.id);
    var ctx = canvas.getContext("2d");
    var seed = side.seed;
    var i, x, d;
    canvas.width = W;
    canvas.height = H;

    // Seeded, so the scenery is the same on every visit.
    function rand(a, b) {
      seed = (seed * 16807) % 2147483647;
      return a + (seed / 2147483647) * (b - a);
    }
    function int(a, b) { return Math.floor(rand(a, b + 1)); }
    function rect(color, x, y, w, h) {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), w, h);
    }
    function row(y) { return Math.round(y / PX); }
    function at(d) { return side.left ? W - 1 - d : d; } // d = distance from the square

    var g = row(side.grass);
    var soil = side.soil.map(row);

    // Fills from an uneven top edge down to the bottom, in runs of columns.
    function layer(color, top, wobble, minRun, maxRun) {
      for (var x = 0; x < W;) {
        var run = int(minRun, maxRun), y = top + int(-wobble, wobble);
        rect(color, x, y, run, H - y);
        x += run;
      }
    }

    function sprite(name, cx, bottom) {
      var rows = SPRITES[name], left = cx - Math.floor(rows[0].length / 2);
      rows.forEach(function (line, y) {
        for (var x = 0; x < line.length; x++) {
          if (line[x] !== ".") rect(COLORS[line[x]], left + x, bottom - rows.length + y, 1, 1);
        }
      });
    }

    function ellipse(color, cx, cy, rx, ry) {
      for (var y = -ry; y <= ry; y++) {
        var half = Math.round(rx * Math.sqrt(1 - (y * y) / ((ry + 0.5) * (ry + 0.5))));
        rect(color, cx - half, cy + y, half * 2 + 1, 1);
      }
    }

    // ---- Sky ----

    rect(SKY, 0, 0, W, H);
    rect(SKY_LOW, 0, row(163), W, H);
    for (i = 0; i < 270; i++) {
      var sx = int(2, W - 3), sy = int(2, row(side.cloud) - 6);
      if (rand(0, 1) < 0.28) { // four-pointed star
        rect("#5b6c88", sx - 2, sy, 5, 1);
        rect("#5b6c88", sx, sy - 2, 1, 5);
        rect("#a9bdd0", sx, sy, 1, 1);
      } else {
        rect(rand(0, 1) < 0.6 ? "#dfe5ee" : "#7f8ba6", sx, sy, 1, 1);
      }
    }
    for (d = 40; d < W; d += int(70, 150)) cloud(at(d), int(60, 235), int(26, 56));

    function cloud(cx, y, w) { // flat-bottomed, stepped top
      for (var n = 0; n < 4; n++) {
        var part = Math.round(w * (1 - n * 0.24));
        rect(n > 1 ? "#262a45" : "#1e2239", cx - part / 2 + int(-4, 4), y - n * 3, part, 3);
      }
      rect("#1a1d33", cx - w / 2 + 3, y + 3, w - 8, 1);
    }

    layer(CLOUD, row(side.cloud), 1, 12, 40);
    for (i = 0; i < 26; i++) {
      rect(CLOUD_DARK, int(0, W), row(side.cloud) + int(3, 7), int(10, 34), int(1, 3));
    }
    layer(HAZE, row(side.haze), 1, 10, 36);

    // ---- Distance: everything rises from nothing at the square's edge ----

    function rise(d, from, over) { return Math.max(0, Math.min(1, (d - from) / over)); }

    function ridge(color, light, height, scale, phase, from) {
      for (var d = 0; d < W; d++) {
        var peak = Math.abs(Math.sin(d * scale + phase)) * 0.65 + Math.abs(Math.sin(d * scale * 2.3 + phase * 2)) * 0.35;
        var h = Math.round((height * (1 - peak) + height * 0.25) * rise(d, from, 50) / 2) * 2;
        if (h <= 0) continue;
        rect(color, at(d), g - h, 1, h);
        if (h > height * 0.72) rect(light, at(d), g - h, 1, Math.round((h - height * 0.72) * 0.7) + (d % 3)); // pale peaks
      }
    }
    ridge("#20253b", "#4a5470", 92, 0.021, 0.6 + side.seed, 8);
    ridge("#1b2034", "#262c45", 52, 0.034, 1.9 + side.seed, 4);

    for (d = 16; d < W; d += int(3, 7)) { // forest silhouette
      var fh = Math.round(int(12, 30) * rise(d, 6, 40));
      for (var fy = 0; fy < fh; fy++) {
        var fw = Math.floor((fy / fh) * 4 + (fy % 5) * 0.5);
        rect(d % 2 ? "#141a2b" : "#171e31", at(d) - fw, g - fh + fy, fw * 2 + 1, 1);
      }
    }

    // ---- Soil ----

    layer(SOIL[0], soil[0], 0, W, W);
    layer(SOIL[1], soil[1], 2, 3, 12);
    layer(SOIL[2], soil[2], 1, 3, 14);
    layer(SOIL[3], soil[3], 1, 8, 30);

    for (i = 0; i < 26; i++) { // lighter and darker pockets
      var px = int(0, W), py = int(soil[3] + 8, H - 6), pr = int(8, 20);
      ellipse(i % 2 ? "#2c1b18" : "#190f10", px, py, pr, Math.round(pr / 3));
      ellipse(i % 2 ? "#2c1b18" : "#190f10", px + int(-10, 10), py + int(-4, 4), Math.round(pr * 0.7), Math.round(pr / 3));
    }
    for (i = 0; i < 1100; i++) { // crumbs, a shade off the soil around them
      var cy = int(soil[0] + 6, H - 3), depth = 0;
      while (depth < 3 && cy >= soil[depth + 1]) depth++;
      var shade = rand(0, 1) < 0.5 ? Math.max(0, depth - 1) : Math.min(3, depth + 1);
      rect(SOIL[shade], int(0, W), cy, int(2, 6), int(1, 2));
    }
    for (i = 0; i < 230; i++) {
      var size = int(2, 5);
      stone(int(0, W), int(soil[1], H - 5), size, int(1, Math.min(3, size - 1)));
    }

    function stone(cx, cy, rx, ry) {
      ellipse("#160e0e", cx, cy + 1, rx + 1, ry);
      ellipse("#5a3827", cx, cy, rx, ry);
      ellipse("#7a4e35", cx, cy - 1, Math.max(0, rx - 1), Math.max(0, ry - 1));
      if (rx > 2) rect("#96664a", cx - rx + 2, cy - ry, rx, 1);
    }

    function root(x, y, length, lean) {
      for (var n = 0; n < length; n++) {
        rect(n < length / 2 ? "#8a5a34" : "#6b452c", x, y + n, n < length / 3 ? 2 : 1, 1);
        if (rand(0, 1) < 0.45) x += rand(0, 1) < 0.7 ? lean : -lean;
        if (n > 4 && rand(0, 1) < 0.08) root(x, y + n, Math.round((length - n) * 0.6), -lean);
      }
    }
    for (d = 14; d < W; d += int(12, 34)) root(at(d), soil[0] + 3, int(6, 16), d % 2 ? 1 : -1);

    var things = ["crystal", "bone", "gold", "skull"];
    var buried = side.buried.slice();
    for (d = 310; d < W; d += int(40, 80)) buried.push([things[int(0, 3)], d, int(soil[3] + 6, H - 8)]);
    buried.forEach(function (b) { sprite(b[0], at(b[1]), b[2]); });

    // ---- Grass ----

    for (x = 0; x < W; x++) { // scalloped underside
      var dip = Math.round(1.5 * Math.sin(x * 0.42) + Math.sin(x * 0.19));
      rect(OUTLINE, x, g + 7 + dip, 1, 2);
      rect(GRASS_DARK, x, g + 5 + dip, 1, 3);
      rect(GRASS, x, g, 1, 5 + dip);
    }
    for (i = 0; i < 150; i++) rect(i % 2 ? "#62b257" : "#3a8440", int(0, W), g + int(1, 3), int(2, 5), 1);
    rect(OUTLINE, 0, g - 1, W, 1);

    // ---- On the grass ----

    var draws = {
      pine: function (cx, h) {
        rect("#120e10", cx - 3, g - 8, 7, 8);
        rect("#5a3827", cx - 2, g - 8, 5, 8);
        rect("#8a5a34", cx - 1, g - 8, 1, 8);
        for (var y = 0; y < h - 6; y++) {
          var tier = (y % 11) / 11;
          var half = Math.round(1 + (y / h) * h * 0.24 * (0.6 + 0.5 * tier) + tier * 2);
          var top = g - h + y;
          rect("#0d1a18", cx - half - 1, top, half * 2 + 3, 1);
          rect("#1c4a38", cx - half, top, half * 2 + 1, 1);
          rect("#2a6846", cx - half, top, Math.max(1, Math.round(half * 0.9)), 1); // lit side
          if (y % 11 > 8) rect("#123228", cx - half + 1, top, half * 2 - 1, 1);
          else if (rand(0, 1) < 0.5) rect("#3d8a57", cx - int(0, half), top, int(1, 3), 1);
        }
        root(cx - 2, soil[0] + 1, 22, -1);
        root(cx + 2, soil[0] + 1, 18, 1);
      },
      bareTree: function (cx) {
        function branch(x, y, length, dx, w) {
          for (var n = 0; n < length; n++) {
            rect("#120e10", x - 1, y - n, w + 2, 1);
            rect("#5a3d30", x, y - n, w, 1);
            if (w > 1) rect("#7d5843", x, y - n, 1, 1);
            if (n % 2 === 0) x += dx;
          }
          if (length > 7) {
            branch(x, y - length + 1, Math.round(length * 0.62), dx + 1, Math.max(1, w - 1));
            branch(x, y - length + 2, Math.round(length * 0.55), dx - 1, Math.max(1, w - 1));
          }
        }
        branch(cx - 2, g - 1, 26, 0, 4);
        root(cx - 2, soil[0] + 1, 24, -1);
        root(cx + 1, soil[0] + 1, 20, 1);
      },
      bush: function (cx) {
        [["#0d1a18", 1], ["#1f5a3a", 0]].forEach(function (c) {
          ellipse(c[0], cx - 7, g - 5, 6 + c[1], 4 + c[1]);
          ellipse(c[0], cx + 6, g - 5, 7 + c[1], 4 + c[1]);
          ellipse(c[0], cx - 1, g - 8, 7 + c[1], 6 + c[1]);
        });
        ellipse("#2f7a48", cx - 3, g - 10, 4, 3);
        ellipse("#2f7a48", cx + 6, g - 7, 3, 1);
        for (var n = 0; n < 7; n++) rect(n < 4 ? "#4a9746" : "#c23b3b", cx + int(-10, 9), g - int(3, 11), n < 4 ? 2 : 1, 1);
      },
      fence: function (cx, posts) {
        var step = side.left ? -11 : 11, end = cx + step * (posts - 1);
        [12, 6].forEach(function (y) {
          rect("#120e10", Math.min(cx, end) - 3, g - y - 1, Math.abs(end - cx) + 8, 4);
          rect("#7a5238", Math.min(cx, end) - 2, g - y, Math.abs(end - cx) + 6, 2);
          rect("#96694a", Math.min(cx, end) - 2, g - y, Math.abs(end - cx) + 6, 1);
        });
        for (var n = 0; n < posts; n++) {
          rect("#120e10", cx + n * step - 1, g - 17, 5, 17);
          rect("#7a5238", cx + n * step, g - 16, 3, 16);
          rect("#a87955", cx + n * step, g - 16, 1, 16);
        }
      },
      lamp: function (cx) {
        for (var r = 30; r > 0; r -= 6) { // stepped glow
          ctx.globalAlpha = 0.07;
          ellipse("#ffc85a", cx, g - 20, r, r);
        }
        ctx.globalAlpha = 1;
        sprite("lamp", cx, g);
      }
    };

    var props = side.props.slice(), kinds = ["pine", "bush", "pine", "rock", "bareTree", "mushroom", "pine", "fence", "lamp"];
    for (d = 290; d < W - 20; d += int(20, 44)) {
      var kind = kinds[int(0, kinds.length - 1)];
      props.push([kind, d, kind === "fence" ? 3 : int(50, 92)]);
      if (kind === "fence") d += 24;
    }
    props.forEach(function (p) {
      if (draws[p[0]]) draws[p[0]](at(p[1]), p[2]);
      else sprite(p[0], at(p[1]), g);
    });

    for (x = int(3, 10); x < W; x += int(4, 12)) { // blades and the odd flower, in front
      var tall = int(2, 5), lean = rand(0, 1) < 0.5 ? -1 : 1;
      rect(OUTLINE, x - 1, g - tall, 3, tall);
      rect(OUTLINE, x + lean - 1, g - tall - 1, 3, 2);
      rect(GRASS, x, g - tall, 1, tall);
      rect(GRASS, x + lean, g - tall, 1, 1);
      if (rand(0, 1) < 0.1) rect(x % 2 ? "#e8d36a" : "#c9a4e0", x - 1, g - tall - 2, 2, 2);
    }
  }

  // Only beside the real artwork, not the placeholder layout.
  var image = document.getElementById("bgImage");
  function show() {
    SIDES.forEach(draw);
    document.getElementById("stage").classList.add("has-backdrop");
  }
  if (image.complete && image.naturalWidth) show();
  else image.addEventListener("load", show, { once: true });
})();

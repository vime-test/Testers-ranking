/* ---------------------------------------------------------------------
   Backdrop — continues the artwork's sky, grass and soil on both sides of
   the square on wide screens. Purely decorative: it sits outside #building
   and is never part of Copy/Export PNG.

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
  var STONE = "#7a4e35", STONE_DARK = "#5a3827";

  // Artwork y of each layer's top edge, where it meets the square.
  var SIDES = [
    { id: "backdropLeft", seed: 7, cloud: 551, haze: 572, grass: 728, soil: [745, 772, 807, 865] },
    { id: "backdropRight", seed: 23, cloud: 555, haze: 574, grass: 742, soil: [759, 783, 818, 865] }
  ];

  function draw(side) {
    var canvas = document.getElementById(side.id);
    var ctx = canvas.getContext("2d");
    var seed = side.seed;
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
      ctx.fillRect(x, y, w, h);
    }
    function row(y) { return Math.round(y / PX); }

    // Fills from an uneven top edge down to the bottom, in runs of columns.
    function layer(color, top, wobble, minRun, maxRun) {
      for (var x = 0; x < W;) {
        var run = int(minRun, maxRun), y = top + int(-wobble, wobble);
        rect(color, x, y, run, H - y);
        x += run;
      }
    }

    rect(SKY, 0, 0, W, H);
    rect(SKY_LOW, 0, row(163), W, H);
    layer(CLOUD, row(side.cloud), 1, 12, 40);
    for (var i = 0; i < 26; i++) {
      rect(CLOUD_DARK, int(0, W), row(side.cloud) + int(3, 7), int(10, 34), int(1, 3));
    }
    layer(HAZE, row(side.haze), 1, 10, 36);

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

    layer(SOIL[0], row(side.soil[0]), 0, W, W);
    layer(SOIL[1], row(side.soil[1]), 2, 3, 12);
    layer(SOIL[2], row(side.soil[2]), 1, 3, 14);
    layer(SOIL[3], row(side.soil[3]), 1, 8, 30);

    for (i = 0; i < 420; i++) { // crumbs, a shade off the soil around them
      var cy = int(row(side.soil[0]) + 6, H - 3), depth = 0;
      while (depth < 3 && cy >= row(side.soil[depth + 1])) depth++;
      var shade = rand(0, 1) < 0.5 ? Math.max(0, depth - 1) : Math.min(3, depth + 1);
      rect(SOIL[shade], int(0, W), cy, int(2, 6), int(1, 2));
    }
    for (i = 0; i < 110; i++) stone(int(0, W), int(row(side.soil[1]), H - 8), int(3, 7), int(2, 4));

    function stone(x, y, w, h) {
      rect(OUTLINE, x, y + 1, w + 1, h);
      rect(STONE_DARK, x, y, w, h);
      rect(STONE, x + 1, y, Math.max(1, w - 2), h - 1);
    }

    var g = row(side.grass);
    for (var x = 0; x < W; x++) { // scalloped underside
      var dip = Math.round(1.5 * Math.sin(x * 0.42) + Math.sin(x * 0.19));
      rect(OUTLINE, x, g + 7 + dip, 1, 2);
      rect(GRASS_DARK, x, g + 5 + dip, 1, 3);
      rect(GRASS, x, g, 1, 5 + dip);
    }
    rect(OUTLINE, 0, g - 1, W, 1);
    for (x = int(3, 10); x < W; x += int(5, 16)) { // blades
      var tall = int(2, 5), lean = rand(0, 1) < 0.5 ? -1 : 1;
      rect(OUTLINE, x - 1, g - tall, 3, tall);
      rect(OUTLINE, x + lean - 1, g - tall - 1, 3, 2);
      rect(GRASS, x, g - tall, 1, tall);
      rect(GRASS, x + lean, g - tall, 1, 1);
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

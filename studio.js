/* Outfit Studio — image engine. No dependencies. */
(function () {
  'use strict';

  var LOOKS = {
    studio: { label: 'Studio',  top: '#efece6', bottom: '#c9c3b8', ink: '#17150f', sub: 'rgba(23,21,15,.55)', rule: 'rgba(23,21,15,.18)', form: '#d3ccc0' },
    warm:   { label: 'Daylight', top: '#f7ead8', bottom: '#d9bd99', ink: '#2b1d11', sub: 'rgba(43,29,17,.58)', rule: 'rgba(43,29,17,.18)', form: '#dcc4a3' },
    grey:   { label: 'Editorial', top: '#2b2c30', bottom: '#101113', ink: '#f4f1ea', sub: 'rgba(244,241,234,.6)', rule: 'rgba(244,241,234,.2)', form: '#35363b' }
  };

  var FRAMES = {
    '4:5':  { w: 1080, h: 1350, label: '4:5' },
    '1:1':  { w: 1080, h: 1080, label: '1:1' },
    '9:16': { w: 1080, h: 1920, label: '9:16' }
  };

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Image could not be loaded')); };
      img.src = src;
    });
  }

  function loadFile(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error('Could not read that file')); };
      fr.readAsDataURL(file);
    });
  }

  function downscale(img, maxSide) {
    var scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    var w = Math.round(img.naturalWidth * scale);
    var h = Math.round(img.naturalHeight * scale);
    var c = makeCanvas(w, h);
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c;
  }

  function medianBorderColor(ctx, w, h) {
    var data = ctx.getImageData(0, 0, w, h).data;
    var samples = [];
    function push(x, y) {
      var i = (y * w + x) * 4;
      samples.push([data[i], data[i + 1], data[i + 2]]);
    }
    var stepX = Math.max(1, Math.floor(w / 40));
    var stepY = Math.max(1, Math.floor(h / 40));
    for (var x = 0; x < w; x += stepX) { push(x, 0); push(x, h - 1); }
    for (var y = 0; y < h; y += stepY) { push(0, y); push(w - 1, y); }
    var r = [], g = [], b = [];
    samples.forEach(function (s) { r.push(s[0]); g.push(s[1]); b.push(s[2]); });
    function med(a) { a.sort(function (p, q) { return p - q; }); return a[Math.floor(a.length / 2)]; }
    return [med(r), med(g), med(b)];
  }

  // Region-grow from the border: smooth studio backdrops fall away even when
  // they are a gradient. Returns a mask where 1 means background.
  function backgroundMask(canvas) {
    var w = canvas.width, h = canvas.height;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var d = ctx.getImageData(0, 0, w, h).data;
    var seed = medianBorderColor(ctx, w, h);
    var mask = new Uint8Array(w * h);
    var queue = new Int32Array(w * h);
    var head = 0, tail = 0;
    var x, y;
    for (x = 0; x < w; x++) {
      queue[tail++] = x;
      queue[tail++] = (h - 1) * w + x;
    }
    for (y = 0; y < h; y++) {
      queue[tail++] = y * w;
      queue[tail++] = y * w + w - 1;
    }
    function toSeed(p) {
      var i = p * 4;
      return Math.abs(d[i] - seed[0]) + Math.abs(d[i + 1] - seed[1]) + Math.abs(d[i + 2] - seed[2]);
    }
    function step(a, b) {
      var i = a * 4, j = b * 4;
      return Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]);
    }
    var STEP = 9, SEED = 155;
    while (head < tail) {
      var p = queue[head++];
      if (p < 0 || p >= w * h || mask[p]) continue;
      mask[p] = 1;
      var px = p % w, py = (p - px) / w;
      var cand = [];
      if (px > 0) cand.push(p - 1);
      if (px < w - 1) cand.push(p + 1);
      if (py > 0) cand.push(p - w);
      if (py < h - 1) cand.push(p + w);
      for (var c = 0; c < cand.length; c++) {
        var n = cand[c];
        if (mask[n]) continue;
        if (step(p, n) < STEP && toSeed(n) < SEED) {
          if (tail < queue.length) queue[tail++] = n;
        }
      }
    }
    return { mask: mask, seed: seed, w: w, h: h };
  }

  // Subject box of a product shot.
  function analyze(img) {
    var small = downscale(img, 420);
    var w = small.width, h = small.height;
    var res = backgroundMask(small);
    var minX = w, minY = h, maxX = -1, maxY = -1, hits = 0;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (!res.mask[y * w + x]) {
          hits++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    var sx = img.naturalWidth / w, sy = img.naturalHeight / h;
    if (maxX < 0 || hits < w * h * 0.015) {
      return { bg: res.seed, bbox: { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight } };
    }
    var pad = 4;
    return {
      bg: res.seed,
      bbox: {
        x: Math.max(0, (minX - pad) * sx),
        y: Math.max(0, (minY - pad) * sy),
        w: Math.min(img.naturalWidth, (maxX - minX + pad * 2) * sx),
        h: Math.min(img.naturalHeight, (maxY - minY + pad * 2) * sy)
      }
    };
  }

  // Crop a rectangle out of an image.
  function crop(img, rect) {
    var r = {
      x: Math.max(0, Math.round(rect.x)),
      y: Math.max(0, Math.round(rect.y)),
      w: Math.max(1, Math.round(rect.w)),
      h: Math.max(1, Math.round(rect.h))
    };
    var maxSide = 1400;
    var scale = Math.min(1, maxSide / Math.max(r.w, r.h));
    var c = makeCanvas(r.w * scale, r.h * scale);
    c.getContext('2d').drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    return c;
  }

  // Drop the backdrop and feather the edge.
  function cutout(canvas) {
    var w = canvas.width, h = canvas.height;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var imgData = ctx.getImageData(0, 0, w, h);
    var d = imgData.data;
    var res = backgroundMask(canvas);
    var mask = res.mask;
    var i, x, y, q;
    for (i = 0; i < w * h; i++) {
      if (mask[i]) d[i * 4 + 3] = 0;
    }
    // feather: soften subject pixels that touch removed area
    var alpha = new Uint8Array(w * h);
    for (i = 0; i < w * h; i++) alpha[i] = d[i * 4 + 3];
    for (y = 1; y < h - 1; y++) {
      for (x = 1; x < w - 1; x++) {
        q = y * w + x;
        if (alpha[q] === 0) continue;
        if (alpha[q - 1] === 0 || alpha[q + 1] === 0 || alpha[q - w] === 0 || alpha[q + w] === 0) {
          d[q * 4 + 3] = 170;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  function trimTransparent(canvas) {
    var w = canvas.width, h = canvas.height;
    var data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 24) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return canvas;
    var out = makeCanvas(maxX - minX + 1, maxY - minY + 1);
    out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function noiseTile() {
    var c = makeCanvas(140, 140);
    var ctx = c.getContext('2d');
    var d = ctx.createImageData(140, 140);
    for (var i = 0; i < d.data.length; i += 4) {
      var v = 128 + (Math.random() * 70 - 35);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
    return c;
  }
  var NOISE = null;

  function formSilhouette(ctx, cx, top, bodyW, bodyH, tone) {
    // stylised dress form: neck, shoulders, waist, hem
    var halfW = bodyW / 2;
    var shoulderY = top + bodyH * 0.10;
    var waistY = top + bodyH * 0.52;
    var hemY = top + bodyH * 0.95;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - halfW * 0.20, top);
    ctx.lineTo(cx + halfW * 0.20, top);
    ctx.quadraticCurveTo(cx + halfW * 0.24, shoulderY - bodyH * 0.02, cx + halfW * 0.92, shoulderY);
    ctx.quadraticCurveTo(cx + halfW * 1.02, shoulderY + bodyH * 0.14, cx + halfW * 0.86, waistY);
    ctx.quadraticCurveTo(cx + halfW * 0.80, waistY + bodyH * 0.10, cx + halfW * 0.92, hemY);
    ctx.quadraticCurveTo(cx, hemY + bodyH * 0.035, cx - halfW * 0.92, hemY);
    ctx.quadraticCurveTo(cx - halfW * 0.80, waistY + bodyH * 0.10, cx - halfW * 0.86, waistY);
    ctx.quadraticCurveTo(cx - halfW * 1.02, shoulderY + bodyH * 0.14, cx - halfW * 0.92, shoulderY);
    ctx.quadraticCurveTo(cx - halfW * 0.24, shoulderY - bodyH * 0.02, cx - halfW * 0.20, top);
    ctx.closePath();
    var g = ctx.createLinearGradient(cx - halfW, top, cx + halfW, hemY);
    g.addColorStop(0, shade(tone, 6));
    g.addColorStop(0.45, tone);
    g.addColorStop(1, shade(tone, -14));
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(0,0,0,.28)';
    ctx.shadowBlur = bodyW * 0.10;
    ctx.shadowOffsetY = bodyW * 0.02;
    ctx.fill();
    ctx.restore();
  }

  function shade(hex, amt) {
    var c = hex.replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    r = Math.max(0, Math.min(255, r + amt));
    g = Math.max(0, Math.min(255, g + amt));
    b = Math.max(0, Math.min(255, b + amt));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function wrapText(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
        if (lines.length === maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line && lines.length < maxLines) lines.push(line);
    return lines;
  }

  // Full-bleed photo post: cover-fit, scrims, type. Works on any crop, model shot or flat lay.
  function renderPhoto(photo, opts) {
    var frame = FRAMES[opts.frame] || FRAMES['4:5'];
    var W = frame.w, H = frame.h;
    var canvas = makeCanvas(W, H);
    var ctx = canvas.getContext('2d');
    var pw = photo.width, ph = photo.height;
    var scale = Math.max(W / pw, H / ph);
    var dw = pw * scale, dh = ph * scale;
    ctx.drawImage(photo, (W - dw) / 2, (H - dh) / 2, dw, dh);

    // bottom scrim
    var sc = ctx.createLinearGradient(0, H * 0.52, 0, H);
    sc.addColorStop(0, 'rgba(0,0,0,0)');
    sc.addColorStop(0.55, 'rgba(0,0,0,.30)');
    sc.addColorStop(1, 'rgba(0,0,0,.72)');
    ctx.fillStyle = sc;
    ctx.fillRect(0, H * 0.52, W, H * 0.48);

    // top scrim
    var tc = ctx.createLinearGradient(0, 0, 0, H * 0.16);
    tc.addColorStop(0, 'rgba(0,0,0,.42)');
    tc.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = tc;
    ctx.fillRect(0, 0, W, H * 0.16);

    var pad = W * 0.075;
    var ink = '#ffffff';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;

    var brand = (opts.meta.brand || '').toUpperCase();
    if (brand) {
      ctx.font = '600 ' + Math.round(W * 0.028) + 'px ui-sans-serif, -apple-system, Helvetica, Arial';
      var spacing = W * 0.007;
      var bx = pad;
      for (var i = 0; i < brand.length; i++) {
        ctx.fillText(brand[i], bx, H * 0.062);
        bx += ctx.measureText(brand[i]).width + spacing;
      }
    }

    var price = opts.meta.price ? '\u20b9' + String(opts.meta.price).replace(/[^\d.,]/g, '') : '';
    if (price) {
      ctx.font = '600 ' + Math.round(W * 0.034) + 'px ui-sans-serif, -apple-system, Helvetica, Arial';
      ctx.textAlign = 'right';
      ctx.fillText(price, W - pad, H * 0.062);
      ctx.textAlign = 'left';
    }

    var name = opts.meta.name || '';
    if (name) {
      ctx.font = '500 ' + Math.round(W * 0.048) + 'px ui-sans-serif, -apple-system, Helvetica, Arial';
      var lines = wrapText(ctx, name, W - pad * 2, 2);
      var lineH = W * 0.060;
      var baseY = H * 0.945 - (lines.length - 1) * lineH;
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fillRect(pad, baseY - lineH * 1.45, W - pad * 2, Math.max(1, W * 0.0016));
      ctx.fillStyle = ink;
      lines.forEach(function (ln, idx) { ctx.fillText(ln, pad, baseY + idx * lineH); });
    }
    return canvas;
  }

  // Product post: cut-out garment on a studio backdrop, optionally over a form.
  function renderMock(opts) {
    var look = LOOKS[opts.look] || LOOKS.studio;
    var frame = FRAMES[opts.frame] || FRAMES['4:5'];
    var W = frame.w, H = frame.h;
    var canvas = makeCanvas(W, H);
    var ctx = canvas.getContext('2d');

    var g = ctx.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, look.top);
    g.addColorStop(1, look.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    var v = ctx.createRadialGradient(W * 0.5, H * 0.42, W * 0.12, W * 0.5, H * 0.5, H * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.20)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);

    if (!NOISE) NOISE = noiseTile();
    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(NOISE, 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    var garment = opts.garment;
    var gw = garment.width, gh = garment.height;
    var artTop = H * 0.13;
    var artBottom = H * 0.86;
    var maxW = W * 0.72;
    var maxH = (artBottom - artTop) * 0.98;
    var scale = Math.min(maxW / gw, maxH / gh);
    var dw = gw * scale, dh = gh * scale;
    var dx = (W - dw) / 2;
    var dy = artTop + (artBottom - artTop - dh) / 2;

    var sh = ctx.createRadialGradient(W / 2, dy + dh * 0.99, 0, W / 2, dy + dh * 0.99, dw * 0.62);
    sh.addColorStop(0, 'rgba(0,0,0,.30)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.scale(1, 0.28);
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.arc(W / 2, (dy + dh * 0.99) / 0.28, dw * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (opts.form) {
      formSilhouette(ctx, W / 2, dy - dh * 0.05, dw * 0.94, dh * 1.02, look.form);
    }

    var layer = makeCanvas(dw, dh);
    var lctx = layer.getContext('2d');
    lctx.drawImage(garment, 0, 0, dw, dh);
    lctx.globalCompositeOperation = 'source-atop';
    var fold = lctx.createLinearGradient(0, 0, dw, dh);
    fold.addColorStop(0, 'rgba(255,255,255,.10)');
    fold.addColorStop(0.45, 'rgba(0,0,0,0)');
    fold.addColorStop(0.75, 'rgba(0,0,0,.14)');
    fold.addColorStop(1, 'rgba(0,0,0,.05)');
    lctx.fillStyle = fold;
    lctx.fillRect(0, 0, dw, dh);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.22)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 16;
    ctx.drawImage(layer, dx, dy);
    ctx.restore();

    var pad = W * 0.075;
    var ink = look.ink;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'alphabetic';

    var brand = (opts.meta.brand || '').toUpperCase();
    if (brand) {
      ctx.font = '600 ' + Math.round(W * 0.030) + 'px ui-sans-serif, -apple-system, Helvetica, Arial';
      var spacing = W * 0.006;
      var bx = pad;
      for (var i = 0; i < brand.length; i++) {
        ctx.fillText(brand[i], bx, H * 0.062);
        bx += ctx.measureText(brand[i]).width + spacing;
      }
    }

    var price = opts.meta.price ? '\u20b9' + String(opts.meta.price).replace(/[^\d.,]/g, '') : '';
    if (price) {
      ctx.font = '600 ' + Math.round(W * 0.036) + 'px ui-sans-serif, -apple-system, Helvetica, Arial';
      ctx.textAlign = 'right';
      ctx.fillText(price, W - pad, H * 0.062);
      ctx.textAlign = 'left';
    }

    var name = opts.meta.name || '';
    if (name) {
      ctx.font = '500 ' + Math.round(W * 0.050) + 'px ui-sans-serif, -apple-system, Helvetica, Arial';
      var lines = wrapText(ctx, name, W - pad * 2, 2);
      var lineH = W * 0.062;
      var baseY = H * 0.945 - (lines.length - 1) * lineH;
      ctx.fillStyle = look.rule;
      ctx.fillRect(pad, baseY - lineH * 1.5, W - pad * 2, Math.max(1, W * 0.0016));
      ctx.fillStyle = ink;
      lines.forEach(function (ln, idx) { ctx.fillText(ln, pad, baseY + idx * lineH); });
    }

    return canvas;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function dominantColor(canvas) {
    var small = makeCanvas(80, Math.max(1, Math.round(80 * canvas.height / canvas.width)) || 80);
    small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
    var d = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small.width, small.height).data;
    var buckets = {};
    var rs = 0, gs = 0, bs = 0, n = 0;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 120) continue;
      var r = d[i], g = d[i + 1], b = d[i + 2];
      rs += r; gs += g; bs += b; n++;
      var key = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
      buckets[key] = (buckets[key] || 0) + 1;
    }
    if (!n) return { name: 'neutral', hex: '#8a8781' };
    var hex = '#' + [rs / n, gs / n, bs / n].map(function (v) {
      return ('0' + Math.round(v).toString(16)).slice(-2);
    }).join('');
    return { name: colorName(rs / n, gs / n, bs / n), hex: hex };
  }

  function colorName(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2, s = 0, h = 0;
    if (max !== min) {
      var dd = max - min;
      s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
      if (max === r) h = ((g - b) / dd + (g < b ? 6 : 0));
      else if (max === g) h = (b - r) / dd + 2;
      else h = (r - g) / dd + 4;
      h *= 60;
    }
    if (l < 0.18) return 'black';
    if (l > 0.92 && s < 0.15) return 'white';
    if (s < 0.12) return l > 0.65 ? 'light grey' : l > 0.35 ? 'grey' : 'charcoal';
    if (l < 0.22) return h > 200 && h < 260 ? 'navy' : 'black';
    if (h < 15 || h >= 345) return l > 0.6 ? 'coral' : 'red';
    if (h < 40) return l < 0.4 ? 'brown' : s < 0.45 ? 'beige' : 'tan';
    if (h < 65) return l < 0.45 ? 'olive' : 'mustard';
    if (h < 155) return l < 0.4 ? 'forest' : 'green';
    if (h < 200) return 'teal';
    if (h < 250) return l < 0.35 ? 'navy' : 'blue';
    if (h < 290) return 'purple';
    if (h < 330) return l > 0.6 ? 'pink' : 'magenta';
    return 'rose';
  }

  function categoryFromUrl(url) {
    var m = String(url || '').match(/myntra\.com\/([a-z0-9-]+)\//i);
    if (!m) return '';
    var seg = m[1].replace(/-/g, ' ');
    return seg;
  }

  function genderFromUrl(url) {
    var u = String(url || '').toLowerCase();
    if (u.indexOf('women') > -1 || u.indexOf('/w-') > -1) return 'women';
    if (u.indexOf('men') > -1) return 'men';
    return '';
  }

  var CATEGORY_WORDS = {
    'tshirts': 't-shirt', 't-shirts': 't-shirt', 'shirts': 'shirt', 'jeans': 'jeans',
    'trousers': 'trousers', 'dresses': 'dress', 'kurtas': 'kurta', 'kurtis': 'kurti',
    'tops': 'top', 'sweatshirts': 'sweatshirt', 'jackets': 'jacket', 'shorts': 'shorts',
    'co-ords': 'co-ord set', 'sarees': 'saree', 'blouses': 'blouse', 'track-pants': 'track pants',
    'jeggings': 'jeggings', 'sneakers': 'sneakers', 'heels': 'heels', 'watches': 'watch',
    'bags': 'bag', 'sunglasses': 'sunglasses', 'ethnic-sets': 'ethnic set', 'kurta-sets': 'kurta set'
  };

  function categoryWord(raw) {
    var key = String(raw || '').toLowerCase().trim().replace(/\s+/g, '-');
    if (CATEGORY_WORDS[key]) return CATEGORY_WORDS[key];
    if (key.length > 4 && key.charAt(key.length - 1) === 's' && key.indexOf(' ') === -1) return key.slice(0, -1);
    return key || 'piece';
  }

  var HOOKS_PRICE = [
    'Found this {color} {cat} on Myntra and it does more than it should for ₹{price}.',
    'Simple pieces win. {brand} {cat}, ₹{price}.',
    'Picked this up for ₹{price} and it fits like it cost five times that.',
    'The {color} {cat} that made me stop scrolling. ₹{price}.'
  ];

  var HOOKS_PLAIN = [
    'The {color} {cat} that made me stop scrolling.',
    'Simple pieces win. {brand} {cat}.',
    'Wearing this {color} {brand} {cat} on repeat this week.',
    'No styling tricks needed. Just a good {color} {cat}.',
    'Found this {color} {cat} on Myntra and it does more than it should.'
  ];

  function fill(tpl, meta, color) {
    return tpl
      .replace(/\{color\}/g, color && color.name ? color.name : 'neutral')
      .replace(/\{cat\}/g, categoryWord(meta.category))
      .replace(/\{brand\}/g, meta.brand || 'this')
      .replace(/\{price\}/g, meta.price || '')
      .replace(/\s+([.,])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function captions(meta, color) {
    var set = meta.price ? HOOKS_PRICE.concat(HOOKS_PLAIN.slice(0, 2)) : HOOKS_PLAIN;
    return set.map(function (h) { return fill(h, meta, color); });
  }

  function hashtags(meta, color) {
    var tags = ['#ootd', '#myntrafinds', '#indianfashion', '#streetstyle'];
    var g = meta.gender;
    if (g === 'men') tags.unshift('#menswear', '#mensstyle');
    else if (g === 'women') tags.unshift('#womenswear', '#outfitinspo');
    if (meta.category) tags.push('#' + categoryWord(meta.category).replace(/[^a-z0-9]/gi, ''));
    if (color && color.name) tags.push('#' + color.name.replace(/\s+/g, ''));
    if (meta.brand) tags.push('#' + String(meta.brand).replace(/[^a-z0-9]/gi, '').toLowerCase());
    return tags.filter(Boolean).slice(0, 9);
  }

  function downloadCanvas(canvas, filename) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          URL.revokeObjectURL(a.href);
          a.remove();
          resolve();
        }, 1200);
      }, 'image/jpeg', 0.92);
    });
  }

  function toDataURL(canvas, quality) {
    return canvas.toDataURL('image/jpeg', quality || 0.9);
  }

  window.Studio = {
    LOOKS: LOOKS,
    FRAMES: FRAMES,
    loadImage: loadImage,
    loadFile: loadFile,
    analyze: analyze,
    crop: crop,
    cutout: cutout,
    trimTransparent: trimTransparent,
    renderMock: renderMock,
    renderPhoto: renderPhoto,
    dominantColor: dominantColor,
    categoryFromUrl: categoryFromUrl,
    genderFromUrl: genderFromUrl,
    captions: captions,
    hashtags: hashtags,
    downloadCanvas: downloadCanvas,
    toDataURL: toDataURL,
    makeCanvas: makeCanvas
  };
})();

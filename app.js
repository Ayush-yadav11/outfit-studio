/* Outfit Studio — UI and state. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var S = window.Studio;

  var LS_SETTINGS = 'os.settings.v1';
  var LS_POSTS = 'os.posts.v1';

  var settings = { key: '', imageModel: 'gemini-2.5-flash-image', textModel: 'gemini-2.5-flash', modelPhoto: '' };
  var posts = [];
  var draft = {
    url: '', brand: '', name: '', price: '', category: '', gender: '',
    imgEl: null, cropRect: null, garment: null, color: null,
    style: 'photo', frame: '4:5',
    render: null, caption: '', tags: [], busy: false
  };

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}');
      Object.keys(settings).forEach(function (k) { if (s[k] !== undefined) settings[k] = s[k]; });
    } catch (e) {}
    try {
      posts = JSON.parse(localStorage.getItem(LS_POSTS) || '[]') || [];
    } catch (e) { posts = []; }
  }

  function saveSettings() {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); } catch (e) {}
  }

  function savePosts() {
    try {
      localStorage.setItem(LS_POSTS, JSON.stringify(posts));
      return true;
    } catch (e) {
      toast('Storage full. Download and delete a few queued posts.');
      return false;
    }
  }

  function toast(msg, kind) {
    var el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(22px + env(safe-area-inset-bottom,0px));' +
      'background:' + (kind === 'error' ? '#3a1d18' : '#20211f') + ';color:' + (kind === 'error' ? '#f0b5a8' : '#f4f1ea') + ';' +
      'border:1px solid ' + (kind === 'error' ? '#5c2b23' : '#31322f') + ';padding:11px 15px;border-radius:11px;' +
      'font:600 13px/1.35 ui-sans-serif,system-ui;z-index:200;max-width:88vw;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.45)';
    document.body.appendChild(el);
    setTimeout(function () { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; }, 2200);
    setTimeout(function () { el.remove(); }, 2600);
  }

  function setStatus(id, msg, kind) {
    var el = $(id);
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  /* ---------- settings / mode ---------- */

  function paintMode() {
    var chip = $('modeChip');
    var live = !!settings.key;
    chip.textContent = live ? 'LIVE' : 'MOCK';
    chip.classList.toggle('live', live);
    $('modelFields').hidden = !live;
  }

  function openSettings() {
    $('keyInput').value = settings.key || '';
    $('storageNote').textContent = posts.length + ' post' + (posts.length === 1 ? '' : 's') + ' queued on this device.';
    paintModelThumb();
    $('settingsSheet').hidden = false;
  }

  function closeSettings() { $('settingsSheet').hidden = true; }

  async function saveKey() {
    var key = $('keyInput').value.trim();
    if (!key) { toast('Paste a key first', 'error'); return; }
    toast('Checking key…');
    try {
      var models = await window.AI.listModels(key);
      settings.key = key;
      if (models.image.length) {
        var pick = models.image.filter(function (m) { return /2\.5-flash-image/.test(m); })[0] || models.image[0];
        if (models.image.indexOf(settings.imageModel) === -1) settings.imageModel = pick;
      }
      if (models.text.length && models.text.indexOf(settings.textModel) === -1) {
        settings.textModel = models.text.filter(function (m) { return /2\.5-flash$/.test(m); })[0] || models.text[0];
      }
      saveSettings();
      fillModelSelects(models);
      paintMode();
      toast('Key works. Live mode on.', 'ok');
    } catch (e) {
      settings.key = '';
      saveSettings();
      paintMode();
      toast('Key rejected: ' + e.message, 'error');
    }
  }

  function fillModelSelects(models) {
    var imgSel = $('imageModelSelect');
    var txtSel = $('textModelSelect');
    imgSel.innerHTML = '';
    txtSel.innerHTML = '';
    (models.image.length ? models.image : [settings.imageModel]).forEach(function (m) {
      var o = document.createElement('option');
      o.value = m; o.textContent = m;
      if (m === settings.imageModel) o.selected = true;
      imgSel.appendChild(o);
    });
    (models.text.length ? models.text : [settings.textModel]).forEach(function (m) {
      var o = document.createElement('option');
      o.value = m; o.textContent = m;
      if (m === settings.textModel) o.selected = true;
      txtSel.appendChild(o);
    });
  }

  function paintModelThumb() {
    var t = $('modelThumb');
    if (settings.modelPhoto) {
      t.style.backgroundImage = 'url(' + settings.modelPhoto + ')';
      t.textContent = '';
    } else {
      t.style.backgroundImage = '';
      t.textContent = 'none';
    }
  }

  /* ---------- source ---------- */

  function parseUrl(raw) {
    var url = String(raw || '').trim();
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    var m = url.match(/myntra\.com\/([^?#]+)/i);
    if (!m) return null;
    var segs = m[1].split('/').filter(Boolean);
    var id = '';
    for (var i = segs.length - 1; i >= 0; i--) {
      if (/^\d{5,}$/.test(segs[i])) { id = segs[i]; break; }
    }
    var cat = segs[0] || '';
    var brand = segs.length > 2 ? segs[1] : '';
    var titleSeg = segs.length > 3 ? segs[2] : segs[1] || '';
    var title = titleSeg.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    if (brand) brand = brand.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    return { url: url, id: id, category: cat.replace(/-/g, ' '), brand: brand, name: title };
  }

  function readLink() {
    var parsed = parseUrl($('urlInput').value);
    if (!parsed) { setStatus('sourceStatus', 'That does not look like a Myntra product link.', 'error'); return; }
    draft.url = parsed.url;
    draft.category = parsed.category;
    draft.gender = S.genderFromUrl(parsed.url);
    if (!$('brandInput').value) $('brandInput').value = parsed.brand || '';
    if (!$('nameInput').value) $('nameInput').value = parsed.name || '';
    var bits = [];
    if (parsed.brand) bits.push(parsed.brand);
    if (parsed.id) bits.push('#' + parsed.id);
    setStatus('sourceStatus', 'Link read' + (bits.length ? ': ' + bits.join(' · ') : '') + '. Now bring the product photo in below.', 'ok');
    if (!draft.imgEl) {
      var hint = $('fetchHint');
      hint.style.borderLeft = '2px solid #e6d5b8';
      hint.style.paddingLeft = '10px';
    }
  }

  function syncMeta() {
    draft.brand = $('brandInput').value.trim();
    draft.name = $('nameInput').value.trim();
    draft.price = $('priceInput').value.trim();
  }

  async function useImageSrc(src, note) {
    try {
      var img = await S.loadImage(src);
      draft.imgEl = img;
      draft.garment = null;
      draft.render = null;
      $('renderOut').hidden = true;
      $('cardRender').hidden = true;
      $('cardCaption').hidden = true;
      showCrop(img);
      setStatus('sourceStatus', note || ('Image loaded · ' + img.naturalWidth + '×' + img.naturalHeight), 'ok');
    } catch (e) {
      setStatus('sourceStatus', 'That image would not load. Myntra image links usually work; if it keeps failing, screenshot it instead.', 'error');
    }
  }

  function loadImgUrl() {
    var v = $('imgUrlInput').value.trim();
    if (!v) { setStatus('sourceStatus', 'Paste an image link first.', 'error'); return; }
    useImageSrc(v, 'Image loaded from link.');
  }

  async function useFile(file) {
    if (!file) return;
    try {
      var dataUrl = await S.loadFile(file);
      await useImageSrc(dataUrl, 'Screenshot loaded.');
    } catch (e) {
      setStatus('sourceStatus', e.message, 'error');
    }
  }

  /* ---------- crop ---------- */

  var cropView = { dispW: 0, scale: 1 };

  function showCrop(img) {
    $('cardCrop').hidden = false;
    var canvas = $('cropCanvas');
    var stageW = Math.min(560, $('cropStage').clientWidth || 340);
    var scale = stageW / img.naturalWidth;
    var w = Math.round(img.naturalWidth * scale);
    var h = Math.round(img.naturalHeight * scale);
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    cropView = { dispW: w, scale: scale };

    var analysis = S.analyze(img);
    draft.cropRect = analysis.bbox;
    paintCropBox();
    $('cardCrop').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function paintCropBox() {
    var box = $('cropBox');
    if (!draft.cropRect) return;
    var r = draft.cropRect;
    var k = cropView.scale;
    box.style.left = (r.x * k) + 'px';
    box.style.top = (r.y * k) + 'px';
    box.style.width = Math.max(24, r.w * k) + 'px';
    box.style.height = Math.max(24, r.h * k) + 'px';
  }

  function bindCrop() {
    var stage = $('cropStage');
    var box = $('cropBox');
    var drag = null;

    function pt(e) {
      var rect = stage.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function start(mode, e) {
      if (!draft.cropRect || !draft.imgEl) return;
      e.preventDefault();
      var p = pt(e);
      drag = {
        mode: mode,
        startX: p.x, startY: p.y,
        rect: Object.assign({}, draft.cropRect)
      };
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    }

    box.addEventListener('pointerdown', function (e) {
      if (e.target.classList.contains('handle')) return;
      start('move', e);
    });
    Array.prototype.forEach.call(box.querySelectorAll('.handle'), function (h) {
      h.addEventListener('pointerdown', function (e) { start(h.getAttribute('data-h'), e); });
    });

    stage.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var p = pt(e);
      var dx = (p.x - drag.startX) / cropView.scale;
      var dy = (p.y - drag.startY) / cropView.scale;
      var r = Object.assign({}, drag.rect);
      var maxW = draft.imgEl.naturalWidth, maxH = draft.imgEl.naturalHeight;
      var min = 40;

      if (drag.mode === 'move') {
        r.x = Math.max(0, Math.min(maxW - r.w, drag.rect.x + dx));
        r.y = Math.max(0, Math.min(maxH - r.h, drag.rect.y + dy));
      } else {
        if (drag.mode.indexOf('l') > -1) {
          var nx = Math.max(0, Math.min(drag.rect.x + drag.rect.w - min, drag.rect.x + dx));
          r.w = drag.rect.w + (drag.rect.x - nx);
          r.x = nx;
        }
        if (drag.mode.indexOf('r') > -1) {
          r.w = Math.max(min, Math.min(maxW - drag.rect.x, drag.rect.w + dx));
        }
        if (drag.mode.indexOf('t') > -1) {
          var ny = Math.max(0, Math.min(drag.rect.y + drag.rect.h - min, drag.rect.y + dy));
          r.h = drag.rect.h + (drag.rect.y - ny);
          r.y = ny;
        }
        if (drag.mode.indexOf('b') > -1) {
          r.h = Math.max(min, Math.min(maxH - drag.rect.y, drag.rect.h + dy));
        }
      }
      draft.cropRect = r;
      paintCropBox();
    });

    function end() { drag = null; }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('pointerleave', end);
  }

  function autoCrop() {
    if (!draft.imgEl) return;
    draft.cropRect = S.analyze(draft.imgEl).bbox;
    paintCropBox();
    setStatus('cropStatus', 'Trimmed to the garment.', 'ok');
  }

  function resetCrop() {
    if (!draft.imgEl) return;
    draft.cropRect = { x: 0, y: 0, w: draft.imgEl.naturalWidth, h: draft.imgEl.naturalHeight };
    paintCropBox();
  }

  function useCrop() {
    if (!draft.imgEl || !draft.cropRect) return;
    var c = S.crop(draft.imgEl, draft.cropRect);
    draft.garment = c;
    draft.color = S.dominantColor(S.trimTransparent(S.cutout(S.crop(draft.imgEl, draft.cropRect))));
    draft.render = null;
    $('renderOut').hidden = true;
    $('cardRender').hidden = false;
    $('cardCaption').hidden = true;
    setStatus('cropStatus', 'Crop set · ' + c.width + '×' + c.height + ' · ' + draft.color.name, 'ok');
    $('cardRender').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!draft.caption) {
      draft.caption = pickCaption();
      $('captionInput').value = draft.caption;
      renderHashtags();
    }
  }

  /* ---------- render ---------- */

  function pickCaption() {
    syncMeta();
    var meta = { brand: draft.brand, name: draft.name, price: draft.price, category: draft.category, gender: draft.gender };
    var list = S.captions(meta, draft.color || { name: 'neutral' });
    return list[Math.floor(Math.random() * list.length)];
  }

  function renderHashtags() {
    syncMeta();
    var meta = { brand: draft.brand, name: draft.name, price: draft.price, category: draft.category, gender: draft.gender };
    var tags = S.hashtags(meta, draft.color);
    draft.tags = tags.slice(0, 6);
    var wrap = $('hashtagChips');
    wrap.innerHTML = '';
    tags.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t;
      b.setAttribute('aria-pressed', draft.tags.indexOf(t) > -1 ? 'true' : 'false');
      b.addEventListener('click', function () {
        var on = b.getAttribute('aria-pressed') === 'true';
        b.setAttribute('aria-pressed', on ? 'false' : 'true');
        if (on) draft.tags = draft.tags.filter(function (x) { return x !== t; });
        else draft.tags.push(t);
      });
      wrap.appendChild(b);
    });
  }

  var STYLES = [
    { id: 'photo', label: 'Photo' },
    { id: 'studio', label: 'Cut-out' },
    { id: 'dark', label: 'Cut-out dark' }
  ];

  function renderPresets() {
    var wrap = $('presetChips');
    wrap.innerHTML = '';
    STYLES.forEach(function (st) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = st.label;
      b.setAttribute('aria-pressed', draft.style === st.id ? 'true' : 'false');
      b.addEventListener('click', function () {
        draft.style = st.id;
        Array.prototype.forEach.call(wrap.children, function (c) { c.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
      });
      wrap.appendChild(b);
    });
    var fwrap = $('frameChips');
    fwrap.innerHTML = '';
    Object.keys(S.FRAMES).forEach(function (k) {
      var b2 = document.createElement('button');
      b2.type = 'button';
      b2.className = 'chip';
      b2.textContent = S.FRAMES[k].label;
      b2.setAttribute('aria-pressed', draft.frame === k ? 'true' : 'false');
      b2.addEventListener('click', function () {
        draft.frame = k;
        Array.prototype.forEach.call(fwrap.children, function (c) { c.setAttribute('aria-pressed', 'false'); });
        b2.setAttribute('aria-pressed', 'true');
      });
      fwrap.appendChild(b2);
    });
  }

  function setBusy(on, msg) {
    draft.busy = on;
    $('renderBtn').disabled = on;
    $('renderProgress').hidden = !on;
    if (msg) setStatus('renderStatus', msg);
  }

  function garmentForAI() {
    var cut = S.cutout(S.crop(draft.imgEl, draft.cropRect));
    var trimmed = S.trimTransparent(cut);
    return trimmed.toDataURL('image/png');
  }

  function imageToCanvas(img) {
    var c = S.makeCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  }

  function meta() {
    return { brand: draft.brand, name: draft.name, price: draft.price };
  }

  function composeMock(note) {
    var canvas;
    if (draft.style === 'photo') {
      canvas = S.renderPhoto(draft.garment, { meta: meta(), frame: draft.frame });
    } else {
      var cut = S.trimTransparent(S.cutout(S.crop(draft.imgEl, draft.cropRect)));
      canvas = S.renderMock({
        garment: cut,
        look: draft.style === 'dark' ? 'grey' : 'studio',
        frame: draft.frame,
        form: false,
        meta: meta()
      });
    }
    finishRender(canvas.toDataURL('image/jpeg', 0.92), note || 'Rendered locally from your crop. No AI key, so no invented model.');
  }

  async function render() {
    if (!draft.garment) { toast('Set the crop first'); return; }
    syncMeta();
    if (!draft.brand && !draft.name) {
      setStatus('renderStatus', 'Add a brand or product name so the post has a label.', 'error');
      return;
    }

    if (!settings.key) { composeMock(); return; }

    setBusy(true, 'Sending the garment to ' + settings.imageModel + '…');
    try {
      var dataUrl = await window.AI.generateImage({
        key: settings.key,
        model: settings.imageModel,
        garmentDataUrl: garmentForAI(),
        modelPhotoDataUrl: settings.modelPhoto || '',
        prompt: window.AI.imagePrompt({ modelPhotoDataUrl: settings.modelPhoto || '' }),
        aspectRatio: draft.frame
      });
      var out = dataUrl;
      if ($('overlayToggle').checked) {
        var img = await S.loadImage(dataUrl);
        out = S.renderPhoto(imageToCanvas(img), { meta: meta(), frame: draft.frame }).toDataURL('image/jpeg', 0.92);
      }
      finishRender(out, 'Rendered on the model with ' + settings.imageModel + '.');
      if (!draft.captionFromAI) aiCaption();
    } catch (e) {
      setBusy(false, '');
      composeMock('The model call failed (' + e.message + '), so this is a local render instead.');
    }
  }

  function finishRender(dataUrl, note) {
    setBusy(false, '');
    draft.render = dataUrl;
    $('renderImg').src = dataUrl;
    $('renderOut').hidden = false;
    $('cardCaption').hidden = false;
    if (note) setStatus('renderStatus', note, 'ok');
    $('cardCaption').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function aiCaption() {
    if (!settings.key) { return; }
    setStatus('captionStatus', 'Writing caption…');
    try {
      syncMeta();
      var text = await window.AI.caption({
        key: settings.key,
        model: settings.textModel,
        meta: { brand: draft.brand, name: draft.name, price: draft.price, category: draft.category, gender: draft.gender },
        color: draft.color
      });
      draft.caption = text;
      draft.captionFromAI = true;
      $('captionInput').value = text;
      setStatus('captionStatus', '');
    } catch (e) {
      setStatus('captionStatus', 'Caption model failed: ' + e.message, 'error');
    }
  }

  function regenerateCaption() {
    if (settings.key) { aiCaption(); return; }
    draft.caption = pickCaption();
    $('captionInput').value = draft.caption;
    renderHashtags();
    setStatus('captionStatus', 'New template caption.', 'ok');
  }

  /* ---------- queue ---------- */

  function queuePost() {
    if (!draft.render) { toast('Render the post first', 'error'); return; }
    syncMeta();
    var post = {
      id: 'p' + Date.now().toString(36),
      ts: Date.now(),
      title: draft.name || draft.brand || 'Post',
      caption: $('captionInput').value.trim(),
      tags: draft.tags.slice(),
      image: draft.render,
      source: { url: draft.url, brand: draft.brand, name: draft.name, price: draft.price }
    };
    posts.unshift(post);
    if (!savePosts()) { posts.shift(); return; }
    paintQueue();
    setStatus('captionStatus', 'Queued.', 'ok');
    $('cardQueue').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function captionText(post) {
    return [post.caption, post.tags.join(' ')].filter(Boolean).join('\n\n');
  }

  function paintQueue() {
    var list = $('queueList');
    list.innerHTML = '';
    $('queueCount').textContent = String(posts.length);
    $('queueEmpty').hidden = posts.length > 0;
    $('queueActions').hidden = posts.length === 0;

    posts.forEach(function (p) {
      var item = document.createElement('div');
      item.className = 'queue-item';

      var img = document.createElement('img');
      img.src = p.image;
      img.alt = '';
      item.appendChild(img);

      var body = document.createElement('div');
      body.className = 'qi-body';

      var title = document.createElement('div');
      title.className = 'qi-title';
      title.textContent = p.title;
      body.appendChild(title);

      var cap = document.createElement('div');
      cap.className = 'qi-cap';
      cap.textContent = p.caption || '(no caption)';
      body.appendChild(cap);

      var actions = document.createElement('div');
      actions.className = 'qi-actions';

      var dl = document.createElement('button');
      dl.type = 'button';
      dl.textContent = 'Download';
      dl.addEventListener('click', function () { downloadPost(p); });
      actions.appendChild(dl);

      var copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Copy caption';
      copy.addEventListener('click', function () {
        navigator.clipboard.writeText(captionText(p)).then(function () { toast('Caption copied', 'ok'); },
          function () { toast('Could not copy', 'error'); });
      });
      actions.appendChild(copy);

      if (navigator.share) {
        var share = document.createElement('button');
        share.type = 'button';
        share.textContent = 'Share';
        share.addEventListener('click', function () { sharePost(p); });
        actions.appendChild(share);
      }

      var del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Delete';
      del.addEventListener('click', function () {
        posts = posts.filter(function (x) { return x.id !== p.id; });
        savePosts();
        paintQueue();
      });
      actions.appendChild(del);

      body.appendChild(actions);
      item.appendChild(body);
      list.appendChild(item);
    });
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    var bin = atob(parts[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function downloadPost(p) {
    var a = document.createElement('a');
    a.href = p.image;
    a.download = p.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 48) + '.jpg';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 800);
    if (p.caption) {
      var t = document.createElement('a');
      t.href = URL.createObjectURL(new Blob([captionText(p)], { type: 'text/plain' }));
      t.download = a.download.replace(/\.jpg$/, '-caption.txt');
      document.body.appendChild(t);
      t.click();
      setTimeout(function () { t.remove(); URL.revokeObjectURL(t.href); }, 1200);
    }
  }

  async function sharePost(p) {
    try {
      var blob = dataUrlToBlob(p.image);
      var file = new File([blob], 'outfit.jpg', { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: captionText(p) });
      } else {
        await navigator.clipboard.writeText(captionText(p));
        toast('Caption copied. Use Download for the image.', 'ok');
      }
    } catch (e) {
      if (String(e.name) !== 'AbortError') toast('Share did not open', 'error');
    }
  }

  async function exportAll() {
    for (var i = 0; i < posts.length; i++) {
      downloadPost(posts[i]);
      await new Promise(function (r) { setTimeout(r, 700); });
    }
    toast('Downloading ' + posts.length + ' posts');
  }

  /* ---------- wiring ---------- */

  function bind() {
    $('modeChip').addEventListener('click', openSettings);
    $('closeSettings').addEventListener('click', closeSettings);
    $('settingsSheet').addEventListener('click', function (e) {
      if (e.target === $('settingsSheet')) closeSettings();
    });
    $('saveKeyBtn').addEventListener('click', saveKey);
    $('clearKeyBtn').addEventListener('click', function () {
      settings.key = '';
      saveSettings();
      paintMode();
      toast('Key removed. Back to mock mode.');
    });
    $('imageModelSelect').addEventListener('change', function (e) { settings.imageModel = e.target.value; saveSettings(); });
    $('textModelSelect').addEventListener('change', function (e) { settings.textModel = e.target.value; saveSettings(); });
    $('wipeBtn').addEventListener('click', function () {
      if (!confirm('Delete every queued post and the saved key on this device?')) return;
      posts = [];
      settings = { key: '', imageModel: 'gemini-2.5-flash-image', textModel: 'gemini-2.5-flash', modelPhoto: '' };
      localStorage.removeItem(LS_POSTS);
      saveSettings();
      paintQueue();
      paintMode();
      paintModelThumb();
      toast('Cleared.');
    });

    $('parseBtn').addEventListener('click', readLink);
    $('urlInput').addEventListener('change', readLink);
    $('clearBtn').addEventListener('click', function () {
      $('urlInput').value = '';
      $('brandInput').value = '';
      $('nameInput').value = '';
      $('priceInput').value = '';
      setStatus('sourceStatus', '');
    });
    ['brandInput', 'nameInput', 'priceInput'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        syncMeta();
        if (draft.garment && !draft.captionFromAI) {
          draft.caption = pickCaption();
          $('captionInput').value = draft.caption;
          renderHashtags();
        }
      });
    });

    $('loadImgBtn').addEventListener('click', loadImgUrl);
    $('imgUrlInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadImgUrl(); });
    $('pickFileBtn').addEventListener('click', function () { $('fileInput').click(); });
    $('fileInput').addEventListener('change', function (e) { useFile(e.target.files && e.target.files[0]); });
    $('pasteBtn').addEventListener('click', async function () {
      try {
        var items = await navigator.clipboard.read();
        for (var i = 0; i < items.length; i++) {
          var type = items[i].types.filter(function (t) { return t.indexOf('image/') === 0; })[0];
          if (type) {
            var blob = await items[i].getType(type);
            useFile(new File([blob], 'pasted.png', { type: type }));
            return;
          }
        }
        toast('No image on the clipboard. Copy the image itself, or paste its link.', 'error');
      } catch (e) {
        toast('Clipboard is blocked here. Use Screenshot or the image link.', 'error');
      }
    });

    var dz = $('dropzone');
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); });
    });
    dz.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) useFile(f);
    });
    document.addEventListener('paste', function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image/') === 0) {
          useFile(items[i].getAsFile());
          return;
        }
      }
    });

    $('autoCropBtn').addEventListener('click', autoCrop);
    $('resetCropBtn').addEventListener('click', resetCrop);
    $('useCropBtn').addEventListener('click', useCrop);
    $('renderBtn').addEventListener('click', render);
    $('rerenderBtn').addEventListener('click', render);
    $('downloadRenderBtn').addEventListener('click', function () {
      if (!draft.render) return;
      var a = document.createElement('a');
      a.href = draft.render;
      a.download = 'outfit-' + Date.now() + '.jpg';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); }, 800);
    });

    $('modelBtn').addEventListener('click', function () { $('modelInput').click(); });
    $('modelInput').addEventListener('change', async function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var dataUrl = await S.loadFile(f);
      var img = await S.loadImage(dataUrl);
      var small = S.makeCanvas(700, Math.round(700 * img.naturalHeight / img.naturalWidth));
      small.getContext('2d').drawImage(img, 0, 0, small.width, small.height);
      settings.modelPhoto = small.toDataURL('image/jpeg', 0.85);
      saveSettings();
      paintModelThumb();
      toast('Model photo saved. Every render will use her.', 'ok');
    });

    $('captionBtn').addEventListener('click', regenerateCaption);
    $('queueBtn').addEventListener('click', queuePost);
    $('exportAllBtn').addEventListener('click', exportAll);
    $('postBtn').addEventListener('click', function () {
      document.querySelector('.muted-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    bindCrop();
  }

  load();
  bind();
  paintMode();
  paintModelThumb();
  paintQueue();
  renderPresets();
  renderHashtags();
  if (settings.key) {
    window.AI.listModels(settings.key).then(fillModelSelects).catch(function () {});
  }
})();

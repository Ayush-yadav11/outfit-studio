/* Outfit Studio — Google AI Studio (Gemini) calls, straight from the browser. */
(function () {
  'use strict';

  var BASE = 'https://generativelanguage.googleapis.com/v1beta';

  function b64(dataUrl) {
    var i = String(dataUrl).indexOf(',');
    return i > -1 ? dataUrl.slice(i + 1) : dataUrl;
  }

  function mime(dataUrl) {
    var m = String(dataUrl).match(/^data:([^;]+);/);
    return m ? m[1] : 'image/jpeg';
  }

  async function readError(res) {
    var body = '';
    try { body = await res.text(); } catch (e) { body = ''; }
    var msg = '';
    try {
      var j = JSON.parse(body);
      msg = (j.error && (j.error.message || j.error.status)) || '';
    } catch (e) { msg = body.slice(0, 200); }
    return 'HTTP ' + res.status + (msg ? ' — ' + msg : '');
  }

  async function listModels(key) {
    var res = await fetch(BASE + '/models?pageSize=200', {
      headers: { 'x-goog-api-key': key }
    });
    if (!res.ok) throw new Error(await readError(res));
    var data = await res.json();
    var models = (data.models || []).filter(function (m) {
      return (m.supportedGenerationMethods || []).indexOf('generateContent') > -1;
    }).map(function (m) {
      return String(m.name || '').replace(/^models\//, '');
    });
    var image = models.filter(function (id) {
      return /image|imagen/i.test(id) && !/embedding/i.test(id);
    });
    var text = models.filter(function (id) {
      return /flash|pro|flash-lite/i.test(id) && !/image|imagen|tts|embedding|vision/i.test(id);
    });
    return { all: models, image: image, text: text };
  }

  async function generateImage(opts) {
    var model = opts.model || 'gemini-2.5-flash-image';
    var parts = [{ text: opts.prompt }];
    parts.push({ inline_data: { mime_type: mime(opts.garmentDataUrl), data: b64(opts.garmentDataUrl) } });
    if (opts.modelPhotoDataUrl) {
      parts.push({ inline_data: { mime_type: mime(opts.modelPhotoDataUrl), data: b64(opts.modelPhotoDataUrl) } });
    }
    var body = {
      contents: [{ role: 'user', parts: parts }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: opts.aspectRatio || '4:5' }
      }
    };

    async function call(payload) {
      return fetch(BASE + '/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.key },
        body: JSON.stringify(payload)
      });
    }

    var res = await call(body);
    if (res.status === 400) {
      // some image models reject imageConfig / responseModalities — retry plain
      var plain = { contents: body.contents };
      res = await call(plain);
    }
    if (!res.ok) throw new Error(await readError(res));
    var data = await res.json();
    var cands = data.candidates || [];
    for (var c = 0; c < cands.length; c++) {
      var ps = (cands[c].content && cands[c].content.parts) || [];
      for (var p = 0; p < ps.length; p++) {
        var inl = ps[p].inlineData || ps[p].inline_data;
        if (inl && inl.data) {
          var m = inl.mimeType || inl.mime_type || 'image/png';
          return 'data:' + m + ';base64,' + inl.data;
        }
      }
    }
    var blocked = data.promptFeedback && data.promptFeedback.blockReason;
    throw new Error(blocked ? 'Blocked: ' + blocked : 'No image came back from the model');
  }

  async function caption(opts) {
    var model = opts.model || 'gemini-2.5-flash';
    var meta = opts.meta || {};
    var prompt = [
      'Write one Instagram caption for a fashion post.',
      'Product: ' + (meta.name || 'a garment'),
      'Brand: ' + (meta.brand || 'unknown'),
      'Price: ' + (meta.price ? '₹' + meta.price : 'unknown'),
      'Colour: ' + (opts.color ? opts.color.name : 'unknown'),
      'Category: ' + (meta.category || 'clothing'),
      'Rules: 1-2 sentences, under 160 characters, first person, specific, no emojis, no hashtags, no exclamation marks, no words like elevate or curated or vibes. Sound like a person who actually bought it. Return only the caption text.'
    ].join('\n');

    var res = await fetch(BASE + '/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.9, maxOutputTokens: 160 }
      })
    });
    if (!res.ok) throw new Error(await readError(res));
    var data = await res.json();
    var text = '';
    var cands = data.candidates || [];
    if (cands[0] && cands[0].content && cands[0].content.parts) {
      cands[0].content.parts.forEach(function (p) { if (p.text) text += p.text; });
    }
    text = text.trim().replace(/^["']|["']$/g, '');
    if (!text) throw new Error('Empty caption');
    return text;
  }

  function imagePrompt(opts) {
    var hasModel = !!opts.modelPhotoDataUrl;
    var lines = [];
    lines.push('Photorealistic editorial fashion photograph for Instagram.');
    if (hasModel) {
      lines.push('Image 1 is the garment. Image 2 is the model.');
      lines.push('Dress the person from image 2 in the exact garment from image 1. Keep her face, hair, skin tone, body shape and expression identical to image 2 — she must be recognisably the same person.');
    } else {
      lines.push('Image 1 is the garment.');
      lines.push('Put this exact garment on a single consistent model: a 25-year-old Indian woman, 168 cm, long dark brown hair, medium-brown skin, natural makeup, neutral relaxed expression. Use this same model description every time so the posts look like one account.');
    }
    lines.push('The garment must stay exactly as photographed: same colour, same print, same embroidery, same neckline, same sleeves, same seams, same length. Do not restyle it, do not invent details, do not change the fabric.');
    lines.push('Full-length framing, standing naturally, arms relaxed, soft directional studio light, plain warm neutral seamless backdrop, 85mm lens look, shallow depth of field, vertical composition with headroom.');
    lines.push('No text, no watermark, no added logos, no collage, one person only.');
    if (opts.look) lines.push('Mood: ' + opts.look + '.');
    return lines.join(' ');
  }

  window.AI = {
    listModels: listModels,
    generateImage: generateImage,
    caption: caption,
    imagePrompt: imagePrompt
  };
})();

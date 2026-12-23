# Outfit Studio

Paste a Myntra product, get an Instagram-ready post: crop, render, caption, queue.

Static site, no build step, no dependencies. Open `index.html` or the Pages URL on a phone.

## How it works

1. **Product.** Paste a Myntra product link. The app reads brand, product name and product ID out of the URL slug itself. It does not fetch the page: Myntra blocks scripted fetches, and a static page cannot read another site's HTML anyway.
2. **Image.** Long-press the product photo in the Myntra app, **Copy image link**, paste it. `assets.myntassets.com` allows cross-origin reads, so the app can crop and export it. A screenshot works as a fallback.
3. **Crop.** Auto-trim finds the subject, or drag the box.
4. **Render.** Photo style puts your crop full-bleed with the brand and product name set over it. Cut-out styles remove the backdrop and composite the garment on a studio ground.
5. **Caption.** Template captions offline, or a model-written caption with a key.
6. **Queue.** Stored on the device. Download, copy the caption, or Share (the phone share sheet has Instagram in it).

## Modes

- **Mock** (default, no key): crops, backdrop removal, studio composites, template captions. Nothing is invented; no model is generated.
- **Live**: paste a Google AI Studio key in Settings (`aistudio.google.com/apikey`). The garment image goes to a Gemini image model with a fixed model description, or to your own model photo if you add one, which is what keeps the face consistent across posts. Captions come from a text model. The key is stored in `localStorage` and only ever sent to Google.

If a live call fails the app says so and renders locally instead, so a broken key never leaves you with nothing.

## Posting

There is no script posting here, by design.

- **Phone**: Share on a queued post opens the system sheet, Instagram included. Works for personal accounts.
- **API**: Instagram Graph API publishing needs a Business or Creator account linked to a Facebook Page, a Meta app with `instagram_content_publish` reviewed and approved, and the image hosted at a public URL. Personal accounts cannot publish by API.

## Storage

Queue and settings live in `localStorage` (about 5 MB, roughly 15 posts at 4:5). Settings → Clear all data wipes both.

## Files

- `index.html`, `styles.css` — shell and styling
- `studio.js` — crop, backdrop removal, compositing, caption templates
- `ai.js` — Gemini calls (image and text)
- `app.js` — state, UI wiring, queue, share/export

# Image Tools

**Free image tools that never upload your photos.**
Compress, resize, crop, rotate and convert images, make favicons and remove EXIF data. Everything runs in your browser.

**Live:** https://img.vivekbhange.tech

## Tools

| Compress | Resize and edit | Convert | Create | Privacy |
|---|---|---|---|---|
| [Compress image](https://img.vivekbhange.tech/compress-image/) | [Resize image](https://img.vivekbhange.tech/resize-image/) | [Convert image](https://img.vivekbhange.tech/convert-image/) | [Favicon generator](https://img.vivekbhange.tech/favicon-generator/) | [Remove EXIF](https://img.vivekbhange.tech/remove-exif/) |
| [Compress JPEG](https://img.vivekbhange.tech/compress-jpeg/) | [Crop image](https://img.vivekbhange.tech/crop-image/) | [HEIC to JPG](https://img.vivekbhange.tech/heic-to-jpg/) | [Image to Base64](https://img.vivekbhange.tech/image-to-base64/) | |
| [Compress PNG](https://img.vivekbhange.tech/compress-png/) | [Rotate or flip](https://img.vivekbhange.tech/rotate-flip-image/) | [JPG to PNG](https://img.vivekbhange.tech/jpg-to-png/), [PNG to JPG](https://img.vivekbhange.tech/png-to-jpg/) | | |
| | | [WebP to JPG](https://img.vivekbhange.tech/webp-to-jpg/), [JPG to WebP](https://img.vivekbhange.tech/jpg-to-webp/), [PNG to WebP](https://img.vivekbhange.tech/png-to-webp/) | | |
| | | [Convert to AVIF](https://img.vivekbhange.tech/image-to-avif/) | | |

## What it does

- **Compress** with a quality slider, or a target size in KB (a binary search finds the highest quality that fits). If a file cannot get smaller, the original comes back.
- **Resize** by pixels, percent or longest side, or to Instagram, YouTube, LinkedIn, X, link-preview and passport (35 × 45 mm at 300 DPI) sizes. Never enlarges unless asked.
- **Crop** with drag handles or the keyboard (arrows move, Shift + arrows resize), with 1:1, 4:5, 16:9, 4:3 and 9:16 presets.
- **Convert** between JPG, PNG, WebP and AVIF, and from HEIC/HEIF, GIF and BMP. Phone photos come out the right way up.
- **Favicons:** `favicon.ico` (16/32/48), PNGs at 16, 32, 180, 192 and 512, `site.webmanifest`, and the HTML to paste.
- **Remove EXIF** from JPG, PNG and WebP without re-encoding: only metadata blocks are dropped and the picture data is copied byte for byte. A JPEG that relied on its orientation tag keeps a tiny tag holding only that, so it stays upright. For deeper metadata work see [TagLens](https://taglens.vivekbhange.tech).
- **Metadata policy:** every re-saved image is written without metadata (GPS, camera details). This is deliberate.

## Why it is private

- **No upload server.** The browser downloads the tools and does the work in memory. Encoding runs in a Web Worker.
- **Locked to its own origin.** `public/_headers` sends a `Content-Security-Policy` with `connect-src 'self'` and a `Connection-Allowlist` header, so the page cannot send data anywhere else.
- **No third-party requests.** Every encoder and decoder is served from the site, never a CDN.

## Codecs

| Job | Library | Licence | Download (loaded only when used) |
|---|---|---|---|
| JPEG | MozJPEG via [`@jsquash/jpeg`](https://github.com/jamsinclair/jSquash) 1.6.0 | Apache-2.0 (MozJPEG: BSD-style) | 250 KB |
| WebP | libwebp via `@jsquash/webp` 1.5.0 | Apache-2.0 (libwebp: BSD) | 280-345 KB |
| AVIF | libavif/aom via `@jsquash/avif` 2.1.1 | Apache-2.0 (libavif/aom: BSD) | 3.5 MB |
| PNG | OxiPNG via `@jsquash/oxipng` 2.3.0, plus a median-cut colour reducer in `src/lib/quantize.js` | Apache-2.0 (OxiPNG: MIT) | 165 KB |
| HEIC decode | [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.5 | **LGPL-3.0** | 2 MB |
| ZIP | fflate 0.8.3 | MIT | small |

libheif is LGPL-3.0. It is used unmodified, as a separate file that is only downloaded when a HEIC photo needs decoding (Safari decodes HEIC itself and never loads it), and its source is at the link above. The rest of this project is MIT.

## Run it locally

Requires Node 22.23.4 or newer (see `.nvmrc`).

```sh
npm install
npm run dev      # http://localhost:4460
npm test         # sizing, target-size search, ICO writer, metadata stripping, names, colour reduction
npm run build    # static site in dist/
```

## How it works

| File | Job |
|---|---|
| `src/data/tools.js` | Every tool page's text, options, steps and FAQ. Add a page here. |
| `src/scripts/app.js` | Page glue: choosing images (pick, drop or paste), options, every job, results and ZIP, and the crop editor. |
| `src/lib/browser/engine.js` | Decoding (with EXIF orientation), resizing in halving steps for sharp results, rotation and flips, and the worker client. |
| `src/workers/codec.js` | Encoders and the HEIC decoder, run off the main thread. |
| `src/lib/` | Pure, tested logic: `sizing.js`, `target.js`, `ico.js`, `metadata.js`, `names.js`, `quantize.js`. |

## Deploy

Static site. On Cloudflare Pages: build command `npm run build`, output folder `dist`, environment variable `NODE_VERSION=22.23.4`. Leave Web Analytics off (the CSP blocks its script).

## Roadmap

- Batch rename, and watermark with text or a logo
- Background removal (on-device model)
- Animated GIF and WebP support
- Side-by-side before/after comparison slider

## Author

Built by [Vivek Bhange](https://vivekbhange.tech), Full-Stack AI Engineer.
See this project on my portfolio: https://vivekbhange.tech/projects/image-tools/
More free tools: https://vivekbhange.tech/tools/

## Licence

MIT, except the bundled codecs, which keep their own licences (see Codecs above).

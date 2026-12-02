# Changelog

## 0.1.0 (2026-12-02)

First release at https://img.vivekbhange.tech.

- 17 tool pages: compress (any, JPEG, PNG), resize, crop, rotate and flip, convert (any, JPG to PNG, PNG to JPG, WebP to JPG, JPG to WebP, PNG to WebP, HEIC to JPG, to AVIF), favicon generator, image to Base64 and remove EXIF.
- Encoding with MozJPEG, libwebp, libavif and OxiPNG (jSquash, WebAssembly) in a Web Worker; each codec loads only when needed.
- HEIC decoding in every browser: native in Safari, libheif elsewhere (loaded only for HEIC files).
- Target-size compression, social and passport presets, a keyboard-accessible crop editor, batch processing with a ZIP download.
- Metadata removal without re-encoding for JPG, PNG and WebP, keeping orientation so photos stay upright.
- System, Light and Dark theme switch; Content-Security-Policy and Connection-Allowlist keep the page on its own origin.

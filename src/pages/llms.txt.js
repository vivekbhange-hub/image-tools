// /llms.txt: a plain summary for AI search and answer engines, following the llms.txt proposal.
import { TOOLS, SITE } from '../data/tools.js';

export function GET() {
  const lines = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.name} (${SITE.origin}) is a free, open-source set of image tools that run entirely in the web browser: compress, resize, crop, rotate and flip images, convert between JPG, PNG, WebP and AVIF (and from HEIC, GIF and BMP), make favicons, encode images as Base64 and remove EXIF metadata such as GPS location. Photos are never uploaded; encoding uses MozJPEG, libwebp, libavif and OxiPNG compiled to WebAssembly (jSquash), and HEIC decoding uses libheif.`,
    '',
    'Key facts:',
    `- Price: free, no sign-up, no watermark, no file limits. Licence: MIT. Source: ${SITE.repo}`,
    '- Privacy: no upload server. A Content-Security-Policy (and Connection-Allowlist in Chromium) limits the page to its own origin. Works offline once loaded.',
    '- Remove EXIF strips metadata from JPG, PNG and WebP without re-encoding the picture; re-saved images never carry metadata.',
    `- Made by ${SITE.author} (${SITE.authorUrl}).`,
    '',
    '## Tools',
    '',
    ...TOOLS.map((t) => `- [${t.name}](${SITE.origin}/${t.slug}/): ${t.description}`),
    '',
    '## More',
    '',
    `- [Privacy](${SITE.origin}/privacy/)`,
    `- [More free tools by ${SITE.author}](${SITE.hub})`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

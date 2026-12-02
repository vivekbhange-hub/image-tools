// "Compress image to 200 KB" pages: the most searched way people ask for compression. Each is a normal
// compress page with the target size filled in (and still editable). Added to TOOLS in tools.js.
// Titles stay within 60 characters including " | Image Tools", descriptions within 70-160.

const target = (kb) => ({ id: 'targetKb', label: 'Target size (KB)', type: 'number', value: kb, min: 5, step: 'any', primary: true, help: 'Each file is made to fit under this size. Change it if your form asks for a different limit.' });
const format = (value) => ({ id: 'format', label: 'Save as', type: 'select', value, choices: [['same', 'Same format'], ['jpeg', 'JPG'], ['webp', 'WebP'], ['png', 'PNG']] });
const maxSide = { id: 'maxSide', label: 'Longest side in pixels (optional)', type: 'number', value: '', min: 16, step: 1, placeholder: 'Automatic', help: 'Leave empty: the photo is only made smaller if quality alone cannot reach the target.' };

const PRIVATE = { q: 'Are my photos uploaded?', a: 'No. The photo is compressed inside this browser tab and saved straight back to your device. The site has no upload server, so it is safe for ID photos, signatures and documents.' };
const HOW = (kb) => ({ q: `How does it get the photo under ${kb}?`, a: `It tries the highest quality first and lowers it until the file fits under ${kb}. If even a modest quality is too big, it also makes the image smaller, a step at a time, and tells you the final size in pixels. Location and camera data are removed too.` });
const TOO_SMALL = (kb) => ({ q: `What if it cannot reach ${kb}?`, a: 'Very large or very detailed photos sometimes cannot fit a small limit while staying recognisable. The result then shows the smallest size it reached. Cropping away the edges first, or saving as JPG instead of PNG, usually gets it under.' });

const SIZES = [
  { kb: 20, slug: '20kb', label: '20 KB', why: 'Signature images and small photos on exam, admission and government application forms are often limited to 10 to 20 KB.', short: 'For signatures and form photos.' },
  { kb: 50, slug: '50kb', label: '50 KB', why: 'Passport-size and ID photos for online applications are commonly limited to about 50 KB.', short: 'For passport and ID photos.' },
  { kb: 100, slug: '100kb', label: '100 KB', why: 'Many job portals, exam forms and college applications accept photos up to 100 KB.', short: 'For job portals and exam forms.' },
  { kb: 200, slug: '200kb', label: '200 KB', why: 'A 200 KB limit is common for document photos and scans on upload forms, and keeps email attachments small.', short: 'For forms, scans and email.' },
  { kb: 500, slug: '500kb', label: '500 KB', why: 'Websites, marketplaces and listing sites often cap photo uploads at 500 KB, which still allows a sharp, large photo.', short: 'For websites and listings.' },
  { kb: 1024, slug: '1mb', label: '1 MB', why: 'A 1 MB limit is common on email and upload forms; at that size most photos keep their full resolution.', short: 'For email and upload limits.' },
];

const imagePages = SIZES.map(({ kb, slug, label, why, short }) => ({
  slug: `compress-image-to-${slug}`, op: 'compress', group: 'size', icon: 'compress',
  name: `Compress image to ${label}`, short, cta: `Compress to ${label}`,
  title: `Compress Image to ${label.replace(' ', '')} Online, Free`,
  description: `Compress a JPG, PNG or WebP image to under ${label} in your browser. The best quality that fits is chosen for you. Free, private, nothing uploaded.`,
  h1: `Compress an image to ${label}`,
  lede: `${why} Choose your photo and it is made to fit under ${label} at the best quality possible.`,
  accept: 'image', multiple: true,
  options: [target(kb), format('same'), maxSide],
  steps: ['Choose one or more photos, or drop them on the box.', `Check the target (${label}) and change it if your form needs another limit.`, `Select Compress to ${label} and download.`],
  faq: [PRIVATE, HOW(label), TOO_SMALL(label), { q: 'Which format should I upload?', a: 'Keep JPG for forms that ask for JPG or JPEG. It is the most widely accepted and compresses photos well. PNG is much larger for photos, so convert it to JPG if a form allows.' }],
  related: SIZES.filter((s) => s.kb !== kb).slice(0, 3).map((s) => `compress-image-to-${s.slug}`).concat('compress-image'),
}));

const jpegPages = [100, 200].map((kb) => ({
  slug: `compress-jpeg-to-${kb}kb`, op: 'compress', group: 'size', icon: 'compress',
  name: `Compress JPEG to ${kb} KB`, short: 'JPG photos under a fixed limit.', cta: `Compress to ${kb} KB`,
  title: `Compress JPEG to ${kb}KB Online, Free`,
  description: `Compress a JPG or JPEG photo to under ${kb} KB in your browser, with the MozJPEG encoder for the best quality at that size. Free, nothing uploaded.`,
  h1: `Compress a JPEG to ${kb} KB`,
  lede: `For forms that ask for a JPG or JPEG under ${kb} KB. The photo stays a JPG and is made to fit at the best quality possible.`,
  accept: 'image', multiple: true,
  options: [target(kb), { ...format('jpeg'), hidden: true }, maxSide],
  steps: ['Choose your JPG photos (PNG, WebP and HEIC are turned into JPG).', `Check the target (${kb} KB).`, `Select Compress to ${kb} KB and download.`],
  faq: [PRIVATE, HOW(`${kb} KB`), TOO_SMALL(`${kb} KB`), { q: 'Is JPG the same as JPEG?', a: 'Yes. They are two spellings of the same format; .jpg and .jpeg files are identical.' }],
  related: [`compress-image-to-${kb}kb`, 'compress-jpeg', 'resize-image'],
}));

export const SIZE_GROUP = { id: 'size', name: 'Compress to a size' };
export const SIZE_PRESETS = [...imagePages, ...jpegPages];

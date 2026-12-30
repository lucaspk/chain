import { test, expect } from '@playwright/test';

test('ícones de instalação são opacos e os elos ficam dentro da área segura de recorte', async ({ page }) => {
  await page.route('**/__icon_preview__', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Ícones</title>' }));
  await page.goto('/__icon_preview__');
  const results = await page.evaluate(async () => {
    const manifest = await (await fetch('/manifest.webmanifest')).json();
    const sources = ['./apple-touch-icon.png', ...manifest.icons.map(icon => icon.src)];
    return Promise.all(sources.map(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let transparent = 0;
      let cropped = 0;
      let symbol = 0;
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const offset = (y * canvas.width + x) * 4;
          if (data[offset + 3] !== 255) transparent++;
          // The light links must survive circular and platform-specific masks.
          if (data[offset] > 70 && data[offset + 1] > 140 && data[offset + 2] > 100) {
            symbol++;
            if (Math.hypot(x + .5 - canvas.width / 2, y + .5 - canvas.height / 2) > canvas.width * .4) cropped++;
          }
        }
      }
      return { src, transparent, cropped, symbol };
    }));
  });
  for (const result of results) {
    expect(result.transparent, result.src).toBe(0);
    expect(result.symbol, result.src).toBeGreaterThan(100);
    expect(result.cropped, result.src).toBe(0);
  }
});

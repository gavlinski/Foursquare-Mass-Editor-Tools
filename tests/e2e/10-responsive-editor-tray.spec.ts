import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('mapa acompanha a lista e bandeja móvel permanece fixa em uma linha', async ({ page }) => {
  const editor = fs.readFileSync(path.resolve('edit.php'), 'utf8');
  const start = editor.indexOf("            const fixedTray = document.getElementById('fixedtray');");
  const end = editor.indexOf('            // Aguarda carregamento dos dados dos venues', start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);

  await page.setViewportSize({ width: 320, height: 658 });
  await page.setContent(`<body class="venue-edit-page">
    <div style="height:600px"></div><div id="mapa"></div>
    <div id="listContainer"><section class="row">Local</section><section class="row">Local</section></div>
    <div id="fixedtray-slot"><div id="fixedtray">
      <button style="display:inline-block;width:90px">Salvar</button>
      <button style="display:inline-block;width:110px">Recarregar</button>
      <button style="display:inline-block;width:80px">Voltar</button>
      <div style="display:inline-block"><button style="width:80px">Mais</button></div>
    </div></div><div style="height:800px"></div>
    </body>`);
  await page.addStyleTag({ path: path.resolve('estilo.css') });
  await page.addScriptTag({ content: editor.slice(start, end) });

  for (const width of [291, 320, 375, 650, 768]) {
    await page.setViewportSize({ width, height: 658 });
    for (const scroll of [0, 500, 1000]) {
      await page.evaluate(y => window.scrollTo(0, y), scroll);
      await page.waitForTimeout(100);
      const geometry = await page.evaluate(() => {
        const map = document.querySelector<HTMLElement>('#mapa')!.getBoundingClientRect();
        const list = document.querySelector<HTMLElement>('#listContainer')!.getBoundingClientRect();
        const tray = document.querySelector<HTMLElement>('#fixedtray')!;
        const rect = tray.getBoundingClientRect();
        const buttons = [...tray.querySelectorAll('button')].map(button => button.getBoundingClientRect());
        return {
          mapWidth: map.width, listWidth: list.width, position: getComputedStyle(tray).position,
          transform: getComputedStyle(tray).transform, bottom: rect.bottom, right: rect.right,
          clientWidth: tray.clientWidth, scrollWidth: tray.scrollWidth,
          buttonTops: buttons.map(button => button.top),
        };
      });
      expect(Math.abs(geometry.mapWidth - geometry.listWidth)).toBeLessThan(1);
      expect(geometry.position).toBe('fixed');
      expect(geometry.transform).toBe('none');
      expect(geometry.bottom).toBeCloseTo(650, 0);
      expect(geometry.right).toBeLessThanOrEqual(width);
      expect(Math.max(...geometry.buttonTops) - Math.min(...geometry.buttonTops)).toBeLessThan(1);
      if (width <= 320) expect(geometry.scrollWidth).toBeGreaterThan(geometry.clientWidth);
    }
  }
  await page.locator('#listContainer').evaluate(element => { (element as HTMLElement).style.width = '200px'; });
  await expect.poll(async () => page.evaluate(() => {
    const map = document.querySelector('#mapa')!.getBoundingClientRect();
    const list = document.querySelector('#listContainer')!.getBoundingClientRect();
    return Math.abs(map.width - list.width);
  })).toBeLessThan(1);
});

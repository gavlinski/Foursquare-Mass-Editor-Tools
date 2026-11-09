import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

async function abrirLista(page: Page, extraFields: boolean) {
  const fields = [
    ['name', '16 1 16em', '9.6em'],
    ['crossStreet', '14 1 14em', '8.4em'],
    ['city', '12 1 12em', '7.2em'],
    ['state', '0 0 2.5em', '1.5em'],
    ['zip', '2 1 6em', '3.6em'],
    ['url', '13 1 13em', '7.8em'],
    ['twitter', '12 1 12em', '7.2em'],
    ['facebook', '12 1 12em', '7.2em'],
  ];
  if (extraFields) {
    fields.push(
      ['parentId', '14 1 14em', 'var(--fit-min-parentId, 17em)'],
      ['venuell', '12 1 12em', 'var(--fit-min-venuell, 12em)'],
    );
  }
  const row = (index: number) => `
    <section class="row" id="linha${index}"><form>
      <div class="selectbox" style="width:18px;height:16px"></div>
      <span id="info${index}">${index + 1}</span>
      <span id="icone${index}"><img style="width:22px;height:22px;margin:0"></span>
      <span id="chainIcone${index}" style="margin-left:3px"><img style="width:22px;height:22px;margin:0"></span>
      ${fields.map(([name, flex, min]) => `<div class="dijitTextBox" style="flex:${flex};min-width:${min};margin-left:5px"><input class="dijitInputInner" name="${name}"></div>`).join('')}
      <span id="result${index}"></span>
    </form></section>`;
  await page.setContent(`<body><div id="listContainer" style="--venue-number-width:16px">${row(0)}${row(1)}</div></body>`);
  await page.addStyleTag({ path: path.resolve('estilo.css') });
  await page.addStyleTag({ content: `
    .dijitTextBox { border: 1px solid #999; }
    .dijitInputInner { width: 100%; box-sizing: border-box; }
  ` });
  await page.evaluate(() => {
    Object.assign(window, { dojo: { addOnLoad: (callback: () => void) => callback() } });
  });
  await page.addScriptTag({ path: path.resolve('js/field-width-fit.js') });
  await expect(page.locator('#listContainer')).toHaveCSS('--row-min-width', /px/);
}

async function verificarLimites(page: Page, status: boolean, settled = true) {
  const result = await page.evaluate((withStatus) => {
    const container = document.querySelector<HTMLElement>('#listContainer')!;
    container.scrollLeft = container.scrollWidth;
    return [...container.querySelectorAll<HTMLElement>('.row')].map(row => {
      const rowRect = row.getBoundingClientRect();
      const formRect = row.querySelector('form')!.getBoundingClientRect();
      const fields = [...row.querySelectorAll<HTMLElement>('.dijitTextBox')];
      const last = fields[fields.length - 1].getBoundingClientRect();
      const slot = row.querySelector<HTMLElement>('span[id^="result"]')!.getBoundingClientRect();
      const image = row.querySelector('span[id^="result"] img')?.getBoundingClientRect();
      return {
        rowRight: rowRect.right,
        formRight: formRect.right,
        lastRight: last.right,
        slotRight: slot.right,
        imageRight: image?.right,
        containerRight: container.getBoundingClientRect().right,
        positions: fields.map(field => {
          const rect = field.getBoundingClientRect();
          return [rect.left, rect.right];
        }),
        withStatus,
      };
    });
  }, status);
  for (const row of result) {
    expect(row.lastRight, JSON.stringify(row)).toBeLessThanOrEqual(row.formRight + 0.5);
    expect(row.formRight).toBeLessThan(row.rowRight);
    expect(row.rowRight).toBeLessThan(row.containerRight);
    if (row.withStatus) expect(row.slotRight).toBeLessThanOrEqual(row.formRight + 0.5);
    if (settled && row.imageRight !== undefined) expect(row.imageRight).toBeLessThan(row.rowRight - 1);
  }
  expect(result[0].positions).toEqual(result[1].positions);
}

for (const extraFields of [false, true]) {
  test(`campos e ícones ficam dentro das linhas em diferentes larguras (Dentro/LatLong: ${extraFields})`, async ({ page }) => {
    await page.setViewportSize({ width: 1035, height: 658 });
    await abrirLista(page, extraFields);
    for (const width of [800, 900, 1100]) {
      await page.locator('#listContainer').evaluate((element, value) => {
        element.style.width = `${value}px`;
      }, width);
      await page.waitForTimeout(100);
      await verificarLimites(page, false);

      await page.locator('#linha0').evaluate(element => element.classList.add('edited'));
      await expect(page.locator('#listContainer')).not.toHaveClass(/has-result-column/);
      await page.locator('#result0').evaluate(element => {
        element.innerHTML = '<img alt="sucesso" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">';
      });
      await expect(page.locator('#listContainer')).toHaveClass(/has-result-column/);
      await page.waitForTimeout(75);
      await verificarLimites(page, true, false);
      await page.waitForTimeout(325);
      await verificarLimites(page, true);
      await page.locator('#result0').evaluate(element => { element.innerHTML = ''; });
      await expect(page.locator('#listContainer')).not.toHaveClass(/has-result-column/);
      await page.waitForTimeout(400);
    }

    await page.setViewportSize({ width: 700, height: 658 });
    await page.waitForTimeout(200);
    await verificarLimites(page, false);
    await page.locator('#chainIcone0, #chainIcone1').evaluateAll(elements => {
      elements.forEach(element => { (element as HTMLElement).style.display = 'none'; });
    });
    await page.waitForTimeout(200);
    await verificarLimites(page, false);
  });
}

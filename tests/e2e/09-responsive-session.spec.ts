import { expect, test } from '@playwright/test';

test('barra e ferramenta de debug mantêm as variantes responsivas', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 658 });
  await page.goto('/4sqmet/debug/css_test_interface.php');
  await expect(page.locator('.preview-frame')).toHaveCount(8);

  for (const width of [291, 320, 375, 480, 650, 768, 1024]) {
    await page.setViewportSize({ width, height: 658 });
    for (const variant of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']) {
      for (const style of ['solid', 'outline', 'thick', 'inverted', 'gradient']) {
        const result = await page.evaluate(({ variant, style }) => {
          const variantSelect = document.querySelector<HTMLSelectElement>('#variant-selector')!;
          const styleSelect = document.querySelector<HTMLSelectElement>('#button-style-selector')!;
          variantSelect.value = variant;
          styleSelect.value = style;
          (window as any).applyVariant();
          const api = (window as any).sessionStatusBarAPI;
          api.updateUserInfo({
            name: 'Nome de usuário muito longo para verificar o truncamento responsivo',
            superuser_level: 9,
          });

          api.updateStatus('Falha de comunicação com a sessão, tente novamente', 'error', false);
          const bar = document.querySelector<HTMLElement>('#session-status-bar')!;
          const controls = bar.querySelector<HTMLElement>('#session-controls')!;
          const buttons = [...controls.querySelectorAll<HTMLButtonElement>('button')]
            .filter(button => getComputedStyle(button).display !== 'none');
          const container = bar.querySelector<HTMLElement>('#session-status-container')!;
          const content = container.firstElementChild!.getBoundingClientRect();
          const controlRect = controls.getBoundingClientRect();
          const barRect = bar.getBoundingClientRect();
          return {
            bar: [barRect.left, barRect.right],
            controls: [controlRect.left, controlRect.right, controlRect.top, controlRect.bottom],
            content: [content.left, content.right, content.top, content.bottom],
            buttons: buttons.map(button => {
              const rect = button.getBoundingClientRect();
              return {
                id: button.id,
                left: rect.left,
                right: rect.right,
                width: rect.width,
                label: button.getAttribute('aria-label') || button.getAttribute('title'),
                labelDisplay: button.querySelector('.session-button-label')
                  ? getComputedStyle(button.querySelector('.session-button-label')!).display : null,
              };
            }),
            documentWidth: document.documentElement.scrollWidth,
            textStyles: [...bar.querySelectorAll<HTMLElement>('#session-status-text, #session-user-info')]
              .map(element => ({
                whiteSpace: getComputedStyle(element).whiteSpace,
                overflow: getComputedStyle(element).overflow,
                textOverflow: getComputedStyle(element).textOverflow,
              })),
          };
        }, { variant, style });
        const description = `${width}px ${variant} ${style}: ${JSON.stringify(result)}`;
        expect(result.documentWidth, description).toBeLessThanOrEqual(width);
        expect(result.bar[0], description).toBeGreaterThanOrEqual(0);
        expect(result.bar[1], description).toBeLessThanOrEqual(width);
        expect(result.controls[0], description).toBeGreaterThanOrEqual(0);
        expect(result.controls[1], description).toBeLessThanOrEqual(width);
        expect(result.buttons, description).toHaveLength(5);
        for (const text of result.textStyles) {
          expect(text.whiteSpace, description).toBe('nowrap');
          expect(text.overflow, description).toBe('hidden');
          expect(text.textOverflow, description).toBe('ellipsis');
        }
        for (const [index, button] of result.buttons.entries()) {
          expect(button.label, description).toBeTruthy();
          expect(button.left, description).toBeGreaterThanOrEqual(result.controls[0] - 0.5);
          expect(button.right, description).toBeLessThanOrEqual(result.controls[1] + 0.5);
          if (index) expect(button.left, description).toBeGreaterThanOrEqual(result.buttons[index - 1].right);
          if (width <= 768 && button.id !== 'session-close-btn') {
            expect(button.width, description).toBe(32);
            expect(button.labelDisplay, description).toBe('none');
          }
        }
        if (width <= 768) {
          expect(result.content[1], description).toBeLessThanOrEqual(result.controls[0] + 0.5);
        }
      }
    }
  }

  for (const variant of ['v1', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']) {
    const timer = await page.evaluate(variant => {
      document.querySelector<HTMLSelectElement>('#variant-selector')!.value = variant;
      (window as any).applyVariant();
      const api = (window as any).sessionStatusBarAPI;
      api.sessionStartTime = Date.now() - 754_000;
      api.updateStatus('Conectado', 'success', true);
      const container = document.querySelector<HTMLElement>('.session-timer-container')!;
      return {
        whiteSpace: getComputedStyle(container).whiteSpace,
        lines: container.getClientRects().length,
      };
    }, variant);
    expect(timer.whiteSpace).toBe('nowrap');
    expect(timer.lines).toBe(1);
  }

  await expect(page.frameLocator('.preview-frame[data-variant="v1"]').locator('#session-status-bar'))
    .toHaveClass('variant-v1');
  await expect(page.frameLocator('.preview-frame[data-variant="v1"]').locator('#session-controls'))
    .toHaveClass(/btn-style-solid/);
  await page.locator('#session-close-btn').click();
  await expect(page.locator('#session-status-bar')).toBeHidden();
  await page.locator('#session-status-reopen-btn').click();
  await expect(page.locator('#session-status-bar')).toBeVisible();
});

test('prévias fixas, contador simulado e foto da variante 4', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/4sqmet/debug/css_test_interface.php');
  await expect(page.locator('.variant-description')).toHaveCount(8);
  const styles = ['solid', 'outline', 'gradient', 'solid', 'inverted', 'solid', 'thick', 'solid'];
  const sizes = ['12px', '13px', '13px', '12px', '12px', '12px', '14px', '12px'];
  const contentSelectors = ['.v1-status', '.v2-user-info', '.v3-status', '.v4-status', '.v5-status', '.v6-status-row', '.v7-status', '.v8-status-row'];
  const snapshot: string[] = [];

  for (let index = 0; index < 8; index++) {
    const frame = page.frameLocator(`.preview-frame[data-variant="v${index + 1}"]`);
    const bar = frame.locator('#session-status-bar');
    await expect(bar).toHaveClass(`variant-v${index + 1}`);
    await expect(frame.locator('#session-controls')).toHaveClass(new RegExp(`btn-style-${styles[index]}`));
    await expect(frame.locator(contentSelectors[index])).toHaveCSS('font-size', sizes[index]);
    snapshot.push(await bar.innerHTML());
    const heights = await page.locator(`.preview-frame[data-variant="v${index + 1}"]`).evaluate(frameElement => {
      const frame = frameElement as HTMLIFrameElement;
      return {
        frame: frame.getBoundingClientRect().height,
        bar: frame.contentDocument!.querySelector('#session-status-bar')!.getBoundingClientRect().height,
      };
    });
    expect(Math.abs(heights.frame - heights.bar)).toBeLessThanOrEqual(1);
  }
  await expect(page.frameLocator('.preview-frame[data-variant="v4"]').locator('.user-photo')).toHaveCount(1);
  await expect(page.frameLocator('.preview-frame[data-variant="v4"]').locator('.v4-superuser-icon')).toHaveCount(1);
  await expect(page.frameLocator('.preview-frame[data-variant="v2"]').locator('.v2-tooltip .session-timer'))
    .toHaveText('25:13');

  await page.locator('#variant-selector').selectOption('v4');
  await page.locator('#button-style-selector').selectOption('gradient');
  await page.getByRole('button', { name: 'Aplicar Combinação' }).click();
  for (let index = 0; index < 8; index++) {
    await expect(page.frameLocator(`.preview-frame[data-variant="v${index + 1}"]`).locator('#session-status-bar'))
      .toHaveJSProperty('innerHTML', snapshot[index]);
  }

  const timer = page.locator('#session-status-bar .session-timer');
  await expect(timer).toHaveText(/^25:\d\d$/);
  const samples: number[] = [];
  for (let index = 0; index < 7; index++) {
    const text = await timer.innerText();
    const [minutes, seconds] = text.split(':').map(Number);
    samples.push(minutes * 60 + seconds);
    await page.waitForTimeout(500);
  }
  expect(samples[0]).toBeGreaterThanOrEqual(1513);
  expect(samples.at(-1)! - samples[0]).toBeGreaterThanOrEqual(2);
  expect(samples.at(-1)! - samples[0]).toBeLessThanOrEqual(4);
  expect(samples.every((value, index) => !index || value >= samples[index - 1])).toBe(true);

  for (const width of [1280, 375, 291]) {
    await page.setViewportSize({ width, height: 800 });
    const alignment = await page.locator('#session-status-bar .v4-user-info').evaluate(element => {
      const photo = element.querySelector('.user-photo')!.getBoundingClientRect();
      const details = element.querySelector('.v4-user-details')!.getBoundingClientRect();
      return { photoCenter: (photo.top + photo.bottom) / 2, detailsCenter: (details.top + details.bottom) / 2 };
    });
    expect(Math.abs(alignment.photoCenter - alignment.detailsCenter)).toBeLessThan(1);
    const preview = page.frameLocator('.preview-frame[data-variant="v4"]');
    await expect(preview.locator('.user-photo')).toHaveCSS('width', '24px');
    await expect(preview.locator('#session-controls .session-button-label').first())
      .toHaveCSS('display', width <= 375 ? 'none' : 'inline');
    await expect.poll(async () => page.locator('.preview-frame[data-variant="v4"]').evaluate(frameElement => {
      const frame = frameElement as HTMLIFrameElement;
      return Math.abs(frame.getBoundingClientRect().height - frame.contentDocument!.querySelector('#session-status-bar')!.getBoundingClientRect().height);
    })).toBeLessThanOrEqual(1);
  }

  await page.locator('#variant-selector').selectOption('v2');
  await page.getByRole('button', { name: 'Aplicar Combinação' }).click();
  await expect(page.locator('#session-status-bar .v2-tooltip .session-timer')).toHaveText(/^25:\d\d$/);
});

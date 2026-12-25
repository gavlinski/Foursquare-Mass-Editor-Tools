import { test, expect, type Locator, type Page } from '@playwright/test';

declare global {
  interface Window {
    dijit?: unknown;
    horarios: Array<{
      estado?: string;
      conhecido: boolean;
      segmentos: Array<{ dia: number; inicio: string; fim: string; label?: string }>;
      valor: string;
      pendente: boolean;
    } | null>;
    horasDialogo: {
      alvos: number[];
      dias: Record<string, Array<{ dia: number; inicio: string; fim: string }>>;
    };
    csv: string[][];
    linhasEditadas: number[];
    salvarVenues(): void;
    retryRequest(index: number): void;
    carregarHorarioVenue(index: number, token: string): Promise<void>;
    abrirEditorHoras(index?: number): void;
    testeBuscaHoras: Promise<void>;
  }
}

test.use({ storageState: { cookies: [], origins: [] } });

const ids = ['650357c46060344f05e24d63', '650357c46060344f05e24d64'];
const edicaoRegistrada = {
  id: 'edit-123', type: 'info', correct: true, resolved: true,
  field: 'address', value: "Rua 'Exemplo' <teste>"
};

async function abrirEditor(page: Page, hoursIncompletos = false, options: {
  venues?: Array<Record<string, unknown>>;
  parcial?: boolean;
  respostaHours?: object;
  campos?: string[];
  venueIds?: string[];
} = {}) {
  const editorIds = options.venueIds ?? ids;
  await page.context().addCookies([{
    name: 'oauth_token', value: 'test-token', domain: 'localhost', path: '/',
    secure: true, httpOnly: false, sameSite: 'Lax'
  }]);
  await page.route('**/session_status.php**', route => route.fulfill({
    json: { status: 'valid', authenticated: true, user: { firstName: 'Teste' } }
  }));
  await page.route('https://api.foursquare.com/v2/**', async route => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: {
        'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': '*'
      } });
      return;
    }
    let response: object;
    if (url.pathname.endsWith('/categories')) {
      response = { categories: [] };
    } else if (url.pathname.endsWith('/hours')) {
      const segundo = url.pathname.includes(ids[1]);
      response = options.respostaHours || { hours: { timeframes: [{
        days: segundo ? [1, 7] : [1, 2, 3, 4, 5, 6],
        open: [{ start: '0800', end: segundo ? '+0230' : '2200' }],
        segments: segundo && hoursIncompletos ? [{ label: 'happy hour' }] : []
      }] }, popular: {} };
    } else if (url.pathname.endsWith('/proposeedit')) {
      response = { woes: [] };
    } else {
      const id = url.pathname.split('/').pop();
      response = { venue: {
        id, name: `Local ${id}`, categories: [], location: { lat: -30, lng: -51 },
        contact: {}, stats: { checkinsCount: 0, usersCount: 0, tipCount: 0 },
        ...options.venues?.find(venue => venue.id === id)
      } };
    }
    await route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 200 }, response }
    });
  });
  const form = new URLSearchParams();
  form.set('textarea', editorIds.join('\n'));
  for (const campo of options.campos ?? ['nome', 'horas']) form.append('campos3[]', campo);
  const response = await page.request.post('/4sqmet/load.php', {
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: form.toString()
  });
  expect(response.ok()).toBeTruthy();
  if (options.parcial) {
    await page.addInitScript(venues => {
      if (location.pathname.endsWith('/edit.php')) {
        localStorage.setItem('venues', JSON.stringify({ response: { venues } }));
      }
    }, options.venues);
  }
  await page.goto('/4sqmet/edit.php');
  const temHoras = (options.campos ?? ['nome', 'horas']).includes('horas');
  await page.waitForFunction(id => {
    const w = window as Window & { dijit?: { byId(id: string): unknown } };
    return Boolean(w.dijit?.byId(id));
  }, temHoras ? 'menu2ItemHours' : 'menuEditar', { timeout: 30_000 });
  if (temHoras) {
    await expect.poll(() => page.evaluate(() => {
      const w = window as Window & { horarios?: Array<{ conhecido: boolean }> };
      return w.horarios?.filter(Boolean).length || 0;
    }), { timeout: 30_000 }).toBe(editorIds.length);
  }
  await expect(page.locator('body')).not.toHaveClass(/loading/, { timeout: 30_000 });
}

async function abrirHoras(page: Page, colar = true, verificarMenu = false) {
  await page.getByRole('button', { name: 'Mais', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).hover();
  if (verificarMenu) {
    await expect(page.getByRole('menuitem', { name: 'Horas', exact: true }).locator('.dijitMenuItemLabel')).toHaveCSS('padding-left', '2px');
  }
  await page.getByRole('menuitem', { name: 'Horas' }).click();
  await expect(page.locator('#dlg_hours')).toBeVisible();
  await page.waitForFunction(() => {
    const w = window as Window & { dijit: { byId(id: string): { _fadeInDeferred?: unknown } } };
    return !w.dijit.byId('dlg_hours')._fadeInDeferred;
  });
  await expect(page.locator('#hoursStatus')).toContainText(/Configure os dias|Alguns horários/, { timeout: 15_000 });
  if (colar) await page.locator('#hoursModeToggle').click();
}

async function fecharDias(page: Page) {
  await page.locator('#hoursEditAdd_arrow').click();
  await page.getByRole('menuitem', { name: 'Fechar', exact: true }).click();
}

async function responderConfirmacaoHoras(page: Page, confirmar: boolean) {
  const backdrop = page.locator('#session-manager-dialog-backdrop');
  await expect(backdrop).toBeVisible();
  const mensagem = await page.locator('#session-manager-dialog-message').innerText();
  const botao = confirmar ? '#session-manager-dialog-confirm' : '#session-manager-dialog-cancel';
  await page.locator(botao).click();
  await expect(backdrop).toBeHidden();
  return mensagem;
}

async function tocarNoElemento(page: Page, elemento: Locator, position?: { x: number; y: number }) {
  if (test.info().project.name !== 'webkit-iphone') {
    await elemento.tap({ position });
    return;
  }
  await elemento.scrollIntoViewIfNeeded();
  const caixa = await elemento.boundingBox();
  if (!caixa) throw new Error('Elemento não disponível para toque.');
  // Sem meta viewport, o WebKit emulado usa coordenadas da viewport visual.
  const escala = await page.evaluate(() => window.visualViewport?.scale ?? 1);
  await page.touchscreen.tap(
    (caixa.x + (position?.x ?? caixa.width / 2)) * escala,
    (caixa.y + (position?.y ?? caixa.height / 2)) * escala
  );
}

test.describe('Edição de horas', () => {
  test('atalho abre para a linha, preserva a seleção e permite alternar o escopo', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    const campos = page.locator('input[name=hours]');
    const atalho = page.getByRole('button', { name: 'Editar horas do local 2', includeHidden: true });
    await expect(atalho).toBeHidden();
    await campos.nth(1).focus();
    await expect(atalho).toBeVisible();
    await expect(atalho).toHaveCSS('transition-duration', '0.3s, 0.25s, 0s');
    await page.keyboard.press('Tab');
    await expect(atalho).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.locator('#dlg_hours')).toBeVisible();
    const alvos = () => page.evaluate(() => window.horasDialogo.alvos);
    await expect.poll(alvos).toEqual([1]);
    await expect(page.locator('#selecao0')).toBeChecked();
    await expect(page.locator('#selecao1')).not.toBeChecked();
    const todos = page.locator('#editAllHoursCheckbox');
    await expect(todos).not.toBeChecked();
    await page.locator('label[for=editAllHoursCheckbox]').click();
    await expect.poll(alvos).toEqual([0, 1]);
    await page.locator('label[for=editAllHoursCheckbox]').click();
    await expect.poll(alvos).toEqual([1]);
    await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
    await page.locator('#hoursEditTab [data-hours-day="1"]').click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.locator('#hoursEditAdd_button').click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(campos.first()).toHaveValue('');
    await expect(campos.nth(1)).toHaveValue('1,0900,1700');
    await expect(page.locator('#selecao0')).toBeChecked();
    await expect(page.locator('#selecao1')).not.toBeChecked();
  });

  test.describe('atalho em dispositivos de toque', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

    for (const perdeFoco of [false, true]) {
      test(`abre a modal ao tocar no lápis${perdeFoco ? ' mesmo se o toque retirar o foco' : ''}`, async ({ page }) => {
        const respostaHours = perdeFoco ? { hours: { timeframes: [{
          days: [1], open: [{ start: '0800', end: '1700' }]
        }] } } : { hours: {} };
        await abrirEditor(page, false, { respostaHours });
        const campo = page.locator('input[name=hours]').nth(1);
        const atalho = page.locator('#hoursShortcut1');
        await expect(campo).toHaveValue(perdeFoco ? '1,0800,1700' : '');
        await tocarNoElemento(page, campo, { x: 10, y: 10 });
        await expect(atalho).toBeVisible();
        await page.evaluate(() => {
          const abrir = window.abrirEditorHoras;
          document.body.dataset.aberturasHoras = '0';
          window.abrirEditorHoras = function(index) {
            document.body.dataset.aberturasHoras = String(Number(document.body.dataset.aberturasHoras) + 1);
            abrir(index);
          };
        });
        if (perdeFoco) {
          await atalho.evaluate(element => {
            const input = element.parentElement?.querySelector<HTMLInputElement>('input[name=hours]');
            if (!input) throw new Error('Campo de horas não encontrado.');
            element.addEventListener('pointerdown', () => input.blur(), { once: true });
          });
        }
        await tocarNoElemento(page, atalho);
        await expect(page.locator('#dlg_hours')).toBeVisible();
        await expect.poll(() => page.evaluate(() => window.horasDialogo.alvos)).toEqual([1]);
        await expect(page.locator('#selecao0')).not.toBeChecked();
        await expect(page.locator('#selecao1')).not.toBeChecked();
        await page.waitForTimeout(750);
        expect(await page.locator('body').getAttribute('data-aberturas-horas')).toBe('1');
      });
    }

    test('não abre a modal nem bloqueia gestos de rolagem ou toques cancelados', async ({ page }) => {
      await abrirEditor(page, false, { respostaHours: { hours: {} } });
      const campo = page.locator('input[name=hours]').first();
      const atalho = page.locator('#hoursShortcut0');
      await tocarNoElemento(page, campo, { x: 10, y: 10 });
      await expect(atalho).toBeVisible();
      const naoBloqueados = await atalho.evaluate(elemento => {
        const rect = elemento.getBoundingClientRect();
        const x = (rect.left + rect.right) / 2;
        const y = (rect.top + rect.bottom) / 2;
        const toque = (identifier: number, clientX: number, clientY: number) => ({ identifier, clientX, clientY });
        const emitir = (type: string, touches: ReturnType<typeof toque>[], changedTouches: ReturnType<typeof toque>[]) => {
          const evento = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperties(evento, {
            touches: { value: touches },
            changedTouches: { value: changedTouches }
          });
          return elemento.dispatchEvent(evento);
        };
        const inicio = toque(1, x, y);
        emitir('touchstart', [inicio], [inicio]);
        const movimento = toque(1, x + 100, y);
        emitir('touchmove', [movimento], [movimento]);
        emitir('touchmove', [inicio], [inicio]);
        const rolado = emitir('touchend', [], [inicio]);
        emitir('touchstart', [inicio], [inicio]);
        const cancelado = emitir('touchcancel', [], [inicio]);
        const fimCancelado = emitir('touchend', [], [inicio]);
        emitir('touchstart', [inicio], [inicio]);
        const fora = toque(1, rect.right + 1, y);
        const terminouFora = emitir('touchend', [], [fora]);
        emitir('touchstart', [inicio], [inicio]);
        const segundo = toque(2, x, y);
        emitir('touchstart', [inicio, segundo], [segundo]);
        const multiplos = emitir('touchend', [], [inicio]);
        return [rolado, cancelado, fimCancelado, terminouFora, multiplos];
      });
      expect(naoBloqueados).toEqual([true, true, true, true, true]);
      await expect(page.locator('#dlg_hours')).toBeHidden();
    });
  });

  test('atalho acompanha foco, hover e movimento reduzido sem alterar o layout', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 375, height: 800 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const atalho = page.getByRole('button', { name: 'Editar horas do local 1', includeHidden: true });
    const wrapper = campo.locator('xpath=ancestor::span[contains(@class,"hours-field")]');
    const antes = await wrapper.boundingBox();
    await campo.focus();
    await expect(atalho).toBeVisible();
    await expect(atalho).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.88)');
    await expect(atalho).toHaveCSS('backdrop-filter', 'blur(3px)');
    await expect(atalho).toHaveCSS('color', 'rgb(45, 91, 227)');
    await expect(page.locator('#hoursSuggestions')).toBeVisible();
    await atalho.hover();
    await expect(atalho).toHaveText('');
    await expect(atalho).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.88)');
    await expect(atalho).toHaveCSS('color', 'rgb(79, 120, 240)');
    await expect(atalho.locator('svg')).toHaveCount(1);
    const tooltip = page.locator('.dijitTooltipContainer').filter({ hasText: 'Editar horas', visible: true });
    await expect(tooltip).toBeVisible();
    const caixaTooltip = await tooltip.boundingBox();
    const caixaAtalho = await atalho.boundingBox();
    const caixaCampo = await wrapper.boundingBox();
    expect(caixaTooltip!.y + caixaTooltip!.height).toBeLessThanOrEqual(caixaAtalho!.y);
    expect(caixaAtalho!.width).toBeLessThanOrEqual(24);
    expect(caixaCampo!.x + caixaCampo!.width - caixaAtalho!.x - caixaAtalho!.width).toBeGreaterThanOrEqual(2);
    await expect(atalho).toHaveCSS('transition-duration', '0s');
    const depois = await wrapper.boundingBox();
    expect(depois?.width).toBe(antes?.width);
    await atalho.click();
    await expect(page.locator('#hoursSuggestions')).toBeHidden();
    await expect(page.locator('#dlg_hours')).toBeVisible();
    await expect(tooltip).toBeHidden();
  });

  test('mantém o fundo claro e a borda do campo com e sem texto sob o atalho', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await page.addStyleTag({ content: '.hours-field-shortcut svg { visibility: hidden; }' });
    const campo = page.locator('input[name=hours]').first();
    const widget = campo.locator('xpath=ancestor::div[contains(@class,"dijitTextBox")]');
    const atalho = page.locator('#hoursShortcut0');

    async function amostrar() {
      const botao = (await atalho.boundingBox())!;
      const caixa = (await widget.boundingBox())!;
      const imagem = (await page.screenshot({ scale: 'css' })).toString('base64');
      return page.evaluate(async ({ imagem, botao, caixa }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${imagem}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(Math.ceil(botao.x + 2), Math.ceil(botao.y + 3),
          Math.floor(botao.width - 4), Math.floor(botao.height - 6)).data;
        let maisEscuro = 255;
        for (let i = 0; i < pixels.length; i += 4) {
          maisEscuro = Math.min(maisEscuro, pixels[i], pixels[i + 1], pixels[i + 2]);
        }
        const borda = Array.from(ctx.getImageData(Math.floor(caixa.x + caixa.width - 1),
          Math.floor(caixa.y + caixa.height / 2), 1, 1).data);
        return { maisEscuro, borda };
      }, { imagem, botao, caixa });
    }

    for (const valor of ['', Array(18).fill('1,0800,2200').join(';')]) {
      await campo.fill(valor);
      await campo.evaluate((input: HTMLInputElement) => {
        input.setSelectionRange(input.value.length, input.value.length);
        input.scrollLeft = input.scrollWidth;
      });
      await expect(atalho).toBeVisible();
      const visivel = await amostrar();
      await atalho.evaluate(element => { element.style.visibility = 'hidden'; });
      const oculto = await amostrar();
      await atalho.evaluate(element => { element.style.removeProperty('visibility'); });
      expect(visivel.maisEscuro).toBeGreaterThan(220);
      if (valor) expect(oculto.maisEscuro).toBeLessThan(180);
      expect(visivel.borda).toEqual(oculto.borda);
    }
  });

  test('ícones de categoria e rede possuem hover consistente preservando a opacidade da rede', async ({ page }) => {
    await abrirEditor(page, false, {
      campos: ['nome', 'horas', 'redes'],
      respostaHours: { hours: {} },
      venues: [{ id: ids[1], venueChains: [{
        id: '550000000000000000000001', bestName: { name: 'Rede de teste' },
        logo: { prefix: 'https://image.test/', suffix: 'logo.png' }
      }] }]
    });
    for (const [link, imagem, opacidade] of [
      ['#catLnk0', '#catImg0', '1'],
      ['#chainLnk0', '#chainImg0', '0.4'],
      ['#chainLnk1', '#chainImg1', '1']
    ]) {
      const icone = page.locator(imagem);
      await expect(icone).toHaveCSS('opacity', opacidade);
      await expect(icone).toHaveCSS('transition-duration', '0.25s');
      await page.locator(link).hover();
      await expect(icone).toHaveCSS('filter', 'opacity(0.65)');
      await expect(icone).toHaveCSS('opacity', opacidade);
      await page.locator('header').hover();
      await expect(icone).toHaveCSS('filter', 'none');
    }
    await page.locator('#catLnk0').click();
    await expect(page.locator('#dlg_cats')).toBeVisible();
    await page.locator('#dlg_cats').getByRole('button', { name: 'Cancelar' }).last().click();
    await expect(page.locator('#dlg_cats')).toBeHidden();
    await page.locator('#chainLnk0').click();
    await expect(page.locator('#dlg_chains')).toBeVisible();
  });

  test('atalho ignora linha desabilitada e todos inclui apenas locais elegíveis', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      const campo = document.querySelectorAll<HTMLInputElement>('input[name=hours]')[0];
      w.dijit.byId(campo.id).set('disabled', true);
    });
    await page.locator('.hours-field-shortcut').first().evaluate(element => (element as HTMLElement).click());
    await expect(page.locator('#dlg_hours')).toBeHidden();
    await page.locator('input[name=hours]').nth(1).focus();
    await page.getByRole('button', { name: 'Editar horas do local 2' }).click();
    await expect(page.locator('#dlg_hours')).toBeVisible();
    const alvos = () => page.evaluate(() => window.horasDialogo.alvos);
    await expect.poll(alvos).toEqual([1]);
    await page.locator('label[for=editAllHoursCheckbox]').click();
    await expect.poll(alvos).toEqual([1]);
  });

  test('mostra ajuda de Shift em cada dia por hover e foco', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const dias = page.locator('#hoursEditTab [data-hours-day]');
    const dica = page.locator('.dijitTooltipContainer').filter({
      hasText: /Utilize a tecla Shift para selecionar\s*um intervalo de dias\./,
      visible: true
    });
    for (let i = 0; i < 7; i++) {
      await dias.nth(i).hover();
      await expect(dica).toBeVisible();
    }
    const grupo = (await page.locator('#hoursDays').boundingBox())!;
    const tooltip = (await dica.boundingBox())!;
    expect(tooltip.y + tooltip.height).toBeLessThanOrEqual(grupo.y);
    await expect(dica.locator('b')).toHaveText('Shift');
    await expect(dica.locator('br')).toHaveCount(1);
    await page.locator('#hoursEditStart').hover();
    await page.locator('#hoursEditStart').focus();
    await expect(dica).toBeHidden();
    await dias.first().focus();
    await expect(dica).toBeVisible();
    await dias.first().click({ modifiers: ['Shift'] });
    await expect(page.locator('#tt_hoursDays')).toHaveCount(1);
    await dias.first().click({ modifiers: ['Shift'] });
    await expect(page.locator('#tt_hoursDays')).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect(dias.first()).toHaveAttribute('aria-pressed', 'true');
    await dias.last().hover();
    await expect(dica).toBeVisible();
    await dias.nth(5).click({ modifiers: ['Shift'] });
    await expect(dias.nth(5)).toHaveAttribute('aria-pressed', 'true');
    await expect(dica).toBeHidden();
    await expect(page.locator('#tt_hoursDays')).toHaveCount(0);
    await page.locator('#hoursEditStart').hover();
    await dias.last().hover();
    await page.waitForTimeout(800);
    await expect(dica).toBeHidden();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).filter({ visible: true }).last().click();
    await abrirHoras(page, false);
    await dias.first().hover();
    await expect(dica).toBeVisible();
  });

  test('oculta a ajuda de Shift dos locais após intervalo válido e restaura em nova edição', async ({ page }) => {
    const locais = [...ids, '650357c46060344f05e24d65', '650357c46060344f05e24d66'];
    await abrirEditor(page, false, { venueIds: locais, respostaHours: { hours: {} } });
    const checkbox = (index: number) => page.locator(`#selecao${index}`);
    const dica = page.locator('.dijitTooltipContainer').filter({
      hasText: /Utilize a tecla Shift para selecionar\s*um intervalo de locais\./,
      visible: true
    });
    const dicasRegistradas = () => page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { domNode: HTMLElement } } };
      return Array.from(document.querySelectorAll<HTMLInputElement>('input[name=selecao]'))
        .filter(input => document.getElementById(`tt_${w.dijit.byId(input.id).domNode.id || input.id}`)).length;
    });
    await checkbox(0).hover();
    await expect(dica).toBeVisible();
    await checkbox(0).click({ modifiers: ['Shift'] });
    expect(await dicasRegistradas()).toBe(4);
    await checkbox(0).click({ modifiers: ['Shift'] });
    expect(await dicasRegistradas()).toBe(4);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao1').set('disabled', true);
      w.dijit.byId('selecao0').set('disabled', true);
    });
    await checkbox(2).click({ modifiers: ['Shift'] });
    expect(await dicasRegistradas()).toBe(4);
    await checkbox(2).click();
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('disabled', false);
    });
    await checkbox(0).click();
    await checkbox(2).click({ modifiers: ['Shift'] });
    await expect(checkbox(0)).toBeChecked();
    await expect(checkbox(1)).not.toBeChecked();
    await expect(checkbox(2)).toBeChecked();
    await expect.poll(dicasRegistradas).toBe(0);
    await expect(dica).toBeHidden();
    await checkbox(3).hover();
    await page.waitForTimeout(800);
    await expect(dica).toBeHidden();
    await checkbox(2).click();
    await checkbox(0).click({ modifiers: ['Shift'] });
    await expect(checkbox(0)).not.toBeChecked();
    await expect(checkbox(2)).not.toBeChecked();
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day]').first().hover();
    await expect(page.locator('.dijitTooltipContainer').filter({
      hasText: /um intervalo de dias\./, visible: true
    })).toBeVisible();

    await abrirEditor(page, false, {
      venueIds: [locais[1], locais[2], locais[3]], respostaHours: { hours: {} }
    });
    await checkbox(0).hover();
    await expect(dica).toBeVisible();
    expect(await dicasRegistradas()).toBe(3);
    await abrirHoras(page, false);
    const dias = page.locator('#hoursEditTab [data-hours-day]');
    await dias.first().click();
    await dias.nth(2).click();
    await dias.first().click();
    await dias.nth(2).click({ modifiers: ['Shift'] });
    await expect(dias.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(dias.nth(2)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#tt_hoursDays')).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancelar', exact: true }).filter({ visible: true }).last().click();
    await checkbox(0).hover();
    await expect(dica).toBeVisible();
    await checkbox(0).click();
    await checkbox(2).click();
    await checkbox(0).click();
    await checkbox(2).click({ modifiers: ['Shift'] });
    await expect(checkbox(0)).not.toBeChecked();
    await expect(checkbox(2)).not.toBeChecked();
    await expect.poll(dicasRegistradas).toBe(0);
  });

  test('seleciona e desseleciona intervalos de dias com Shift', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const dia = (numero: number) => page.locator(`#hoursEditTab [data-hours-day="${numero}"]`);
    const estados = () => page.locator('#hoursEditTab [data-hours-day]').evaluateAll(
      botoes => botoes.map(botao => botao.getAttribute('aria-pressed'))
    );
    await dia(2).click();
    await dia(5).click({ modifiers: ['Shift'] });
    expect(await estados()).toEqual(['false', 'true', 'true', 'true', 'true', 'false', 'false']);
    await dia(4).click();
    await dia(2).click({ modifiers: ['Shift'] });
    expect(await estados()).toEqual(['false', 'false', 'false', 'false', 'true', 'false', 'false']);
    await dia(7).click();
    await dia(5).click({ modifiers: ['Shift'] });
    expect(await estados()).toEqual(['false', 'false', 'false', 'false', 'false', 'false', 'false']);
    await dia(3).click({ modifiers: ['Shift'] });
    expect(await estados()).toEqual(['false', 'false', 'true', 'true', 'true', 'true', 'true']);
    await page.locator('#hoursEditAdd_arrow').click();
    await page.getByRole('menuitem', { name: 'Limpar', exact: true }).click();
    await dia(5).click({ modifiers: ['Shift'] });
    expect(await estados()).toEqual(['false', 'false', 'false', 'false', 'true', 'false', 'false']);
    await page.locator('label[for=hoursEditAlwaysOpen]').click();
    await expect(dia(2)).toBeDisabled();
    await page.locator('label[for=hoursEditAlwaysOpen]').click();
    await expect(dia(5)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Cancelar', exact: true }).filter({ visible: true }).last().click();
    await abrirHoras(page, false);
    await dia(2).click({ modifiers: ['Shift'] });
    expect(await estados()).toEqual(['false', 'true', 'false', 'false', 'false', 'false', 'false']);
  });

  test('não exibe atalho quando horas não está selecionado', async ({ page }) => {
    await abrirEditor(page, false, { campos: ['nome'] });
    await expect(page.locator('.hours-field-shortcut')).toHaveCount(0);
  });

  for (const largura of [1000, 375, 320]) {
    test(`mantém a fonte dos dias consistente ao alternar modos em viewport de ${largura}px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 900 });
      await abrirEditor(page, false, { respostaHours: { hours: {} } });
      await abrirHoras(page, false);
      const botoesDias = page.locator('#hoursEditTab [data-hours-day]');
      const fonteEditor = await page.locator('#hoursEditor').evaluate(element => {
        const estilo = getComputedStyle(element);
        return { family: estilo.fontFamily, size: estilo.fontSize, lineHeight: estilo.lineHeight };
      });
      for (const botao of await botoesDias.all()) {
        await expect(botao).toBeVisible();
        await expect(botao).toHaveCSS('font-family', fonteEditor.family);
        await expect(botao).toHaveCSS('font-size', fonteEditor.size);
        await expect(botao).toHaveCSS('line-height', fonteEditor.lineHeight);
      }
      await page.locator('#hoursModeToggle').click();
      await expect(page.locator('#hoursPasteNew')).toBeVisible();
      await expect(botoesDias.first()).toBeHidden();
      await page.locator('#hoursModeToggle').click();
      await expect(botoesDias.first()).toBeVisible();
      await expect(botoesDias.first()).toHaveCSS('font-size', fonteEditor.size);
    });
  }

  test('agrupa ações e alterna modos pelo menu sem perder rascunhos', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false, true);
    await page.locator('#hoursEditTab [data-hours-day="1"]').click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.locator('#hoursEditAdd_arrow').click();
    await expect(page.locator('#hoursEditAdd_arrow')).toHaveCSS('padding-right', '2px');
    await expect(page.getByRole('menuitem', { name: 'Adicionar', exact: true })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Fechar', exact: true })).toBeVisible();
    for (const nome of ['Fechar', 'Limpar', 'Colar']) {
      await expect(page.getByRole('menuitem', { name: nome, exact: true }).locator('.dijitMenuItemLabel')).toHaveCSS('padding', '4px 4px 4px 6px');
    }
    const icone = page.getByRole('menuitem', { name: 'Colar', exact: true }).locator('.dijitMenuItemIconCell');
    await expect(icone).toBeHidden();
    await page.getByRole('menuitem', { name: 'Colar', exact: true }).click();
    await expect(page.locator('#hoursPasteNewButton_button')).toBeVisible();
    await expect(page.locator('#hoursModeToggle')).toContainText('Voltar');
    await page.locator('#hoursPasteNew').fill('ter 10:00-18:00');
    await page.locator('#hoursPasteNewButton_arrow').click();
    await expect(page.locator('#hoursPasteNewButton_arrow')).toHaveCSS('padding-right', '2px');
    await expect(page.getByRole('menuitem', { name: 'Importar', exact: true })).toHaveCount(0);
    for (const nome of ['Limpar', 'Editar']) {
      await expect(page.getByRole('menuitem', { name: nome, exact: true }).locator('.dijitMenuItemLabel')).toHaveCSS('padding', '4px 4px 4px 6px');
    }
    const iconeEditar = page.getByRole('menuitem', { name: 'Editar', exact: true }).locator('.dijitMenuItemIconCell');
    await expect(iconeEditar).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#dlg_hours')).toBeVisible();
    await page.locator('#hoursPasteNewButton_arrow').click();
    await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
    await expect(page.locator('#hoursEditStart')).toHaveValue('09:00');
    await expect(page.locator('#hoursEditEnd')).toHaveValue('17:00');
    await page.locator('#hoursEditAdd_button').click();
    await expect(page.locator('#hoursContainer')).toContainText('09:00–17:00');
    await page.locator('#hoursEditAdd_arrow').click();
    await page.getByRole('menuitem', { name: 'Colar', exact: true }).click();
    await expect(page.locator('#hoursPasteNew')).toHaveValue('ter 10:00-18:00');
    await page.locator('#hoursPasteNewButton_button').click();
    await expect(page.locator('#hoursContainer')).toContainText('10:00–18:00');
  });

  test('preserva a borda direita dos menus de horários', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    for (const [botao, itens, proximaAcao] of [
      ['#hoursEditAdd_arrow', ['Fechar', 'Limpar', 'Colar'], 'Colar'],
      ['#hoursPasteNewButton_arrow', ['Limpar', 'Editar'], 'Editar']
    ] as const) {
      if (test.info().project.name === 'webkit-iphone') {
        await tocarNoElemento(page, page.locator(botao));
      } else {
        await page.locator(botao).click();
      }
      const menu = page.getByRole('menuitem', { name: itens[0], exact: true }).locator('xpath=ancestor::table');
      await expect(menu).toBeVisible();
      const { posicoes, cor } = await menu.evaluate(element => {
        const caixa = element.getBoundingClientRect();
        const cor = getComputedStyle(element).borderRightColor.match(/\d+/g)?.map(Number);
        if (!cor || cor.length < 3) throw new Error('Cor da borda do menu indisponível.');
        return {
          cor,
          posicoes: Array.from(element.querySelectorAll('[role=menuitem]'), item => {
            const linha = item.getBoundingClientRect();
            return (linha.top + linha.height / 2 - caixa.top) / caixa.height;
          })
        };
      });
      const imagem = await menu.screenshot({ scale: 'css' });
      // Uma borda declarada na tabela ainda pode desaparecer ao renderizar células colapsadas.
      const bordas = await page.evaluate(async ({ imagem, posicoes, cor }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${imagem}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas indisponível para verificar a borda.');
        ctx.drawImage(img, 0, 0);
        return posicoes.map(posicao => {
          const pixels = ctx.getImageData(img.width - 3, Math.floor(posicao * img.height), 3, 1).data;
          return Array.from({ length: 3 }, (_, i) =>
            Math.abs(pixels[i * 4] - cor[0]) + Math.abs(pixels[i * 4 + 1] - cor[1]) + Math.abs(pixels[i * 4 + 2] - cor[2])
          );
        });
      }, { imagem: imagem.toString('base64'), posicoes, cor });
      for (const linha of bordas) expect(Math.min(...linha)).toBeLessThan(80);
      await menu.getByRole('menuitem', { name: proximaAcao, exact: true }).click();
    }
  });

  test('limpa apenas o rascunho do modo ativo e mantém as propostas', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const segunda = page.locator('#hoursEditTab [data-hours-day="1"]');
    const terca = page.locator('#hoursEditTab [data-hours-day="2"]');
    await segunda.click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.locator('#hoursEditAdd_button').click();
    await expect(page.locator('#hoursContainer')).toContainText('09:00–17:00');

    await terca.click();
    await page.locator('#hoursEditStart').fill('10:00');
    await page.locator('#hoursEditEnd').fill('18:00');
    await page.locator('#hoursEditLabel').fill('Lojas');
    await page.locator('#hoursEditAdd_arrow').click();
    const colar = page.getByRole('menuitem', { name: 'Colar', exact: true });
    await expect(colar.locator('xpath=preceding-sibling::*[1]')).toHaveAttribute('role', 'separator');
    await page.getByRole('menuitem', { name: 'Limpar', exact: true }).click();
    await expect(segunda).toHaveAttribute('aria-pressed', 'false');
    await expect(terca).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#hoursEditStart')).toHaveValue('');
    await expect(page.locator('#hoursEditEnd')).toHaveValue('');
    await expect(page.locator('#hoursEditLabel')).toHaveValue('Lojas');
    await expect(page.locator('#hoursContainer')).toContainText('09:00–17:00');

    await terca.click();
    await page.locator('#hoursEditStart').fill('10:00');
    await page.locator('#hoursEditEnd').fill('18:00');
    await page.locator('#hoursEditAdd_arrow').click();
    await colar.click();
    await page.locator('#hoursPasteNew').fill('qua 10:00-18:00');
    await page.locator('#hoursPasteNewButton_arrow').click();
    const editar = page.getByRole('menuitem', { name: 'Editar', exact: true });
    await expect(editar.locator('xpath=preceding-sibling::*[1]')).toHaveAttribute('role', 'separator');
    await page.getByRole('menuitem', { name: 'Limpar', exact: true }).click();
    await expect(page.locator('#hoursPasteNew')).toHaveValue('');
    await expect(page.locator('#hoursContainer')).toContainText('09:00–17:00');
    await page.locator('#hoursPasteNewButton_arrow').click();
    await editar.click();
    await expect(terca).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#hoursEditStart')).toHaveValue('10:00');
    await expect(page.locator('#hoursEditEnd')).toHaveValue('18:00');
    await expect(page.locator('#hoursEditLabel')).toHaveValue('Lojas');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('input[name=hours]').first()).toHaveValue('1,0900,1700');
  });

  test('oferece sugestões ao focar ou apagar horas e envia o formato escolhido', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const menu = page.locator('#hoursSuggestions');
    await expect(campo).toBeEnabled();
    await campo.click();
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button')).toHaveCount(3);
    await expect(menu).toContainText('Seg–Sex: 08:00–18:00');
    await expect(menu).toContainText('Dom: 12:00–21:00, Lojas: 14:00–20:00');
    const opcoes = [
      { nome: 'Horário comercial', valor: [1, 2, 3, 4, 5].map(dia => `${dia},0800,1800`).join(';') },
      { nome: 'Horário administrativo', valor: [1, 2, 3, 4, 5].flatMap(dia => [
        `${dia},0900,1200`, `${dia},1300,1700`
      ]).concat('6,0900,1300').join(';') },
      { nome: 'Shopping Centers', valor: [1, 2, 3, 4, 5, 6].map(dia => `${dia},1000,2200`)
        .concat('7,1200,2100', '7,1400,2000,Lojas').join(';') }
    ];
    for (const opcao of opcoes) {
      await menu.getByRole('button', { name: new RegExp(opcao.nome) }).click();
      await expect(campo).toHaveValue(opcao.valor);
      await expect(menu).toBeHidden();
      await campo.blur();
      await campo.click();
      await expect(menu).toBeHidden();
      if (opcao !== opcoes[opcoes.length - 1]) {
        await campo.fill('');
        await expect(menu).toBeVisible();
      }
    }
    expect(await page.evaluate(() => window.csv[1][window.csv[0].indexOf('hours')]))
      .toBe(`"${opcoes[2].valor}"`);
    const payloads: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payloads.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payloads.length).toBe(1);
    expect(new URLSearchParams(payloads[0]).get('hours')).toBe(opcoes[2].valor);
  });

  test('posiciona as sugestões junto ao campo e dentro da viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const menu = page.locator('#hoursSuggestions');
    await campo.click();
    await expect(menu).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const ultimaLinha = menu.getByText('Dom: 12:00–21:00, Lojas: 14:00–20:00', { exact: true });
    expect(await ultimaLinha.evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    })).toBe(1);
    const posicao = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('input[name=hours]')!;
      const menu = document.getElementById('hoursSuggestions')!;
      const inputRect = input.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const largura = Math.min(250, window.innerWidth - 16);
      return {
        left: menuRect.left,
        width: menuRect.width,
        right: menuRect.right,
        expectedLeft: Math.max(8, Math.min(inputRect.left, window.innerWidth - largura - 8))
      };
    });
    expect(posicao.width).toBeLessThanOrEqual(250);
    expect(posicao.left).toBeCloseTo(posicao.expectedLeft, 0);
    expect(posicao.left).toBeGreaterThanOrEqual(8);
    expect(posicao.right).toBeLessThanOrEqual(367);
  });

  test('Esc fecha as sugestões e permite reabri-las ao focar novamente', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const menu = page.locator('#hoursSuggestions');
    await expect(campo).toBeEnabled();
    await campo.click();
    await expect(menu).toBeVisible();
    await campo.press('Escape');
    await expect(menu).toBeHidden();
    await expect(campo).toBeFocused();
    await campo.blur();
    await campo.focus();
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: /Horário comercial/ }).focus();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(campo).toBeFocused();
  });

  test('Esc fecha resultado de categoria antes de fechar a modal', async ({ page }) => {
    await abrirEditor(page);
    await page.route('https://api.foursquare.com/v2/search/autocomplete**', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 200 }, response: { groups: [{
        type: 'categories', items: [{ id: 'test-category', name: 'Categoria teste' }]
      }] } }
    }));
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { onClick(): void } } };
      w.dijit.byId('menu2ItemCategories').onClick();
    });
    const input = page.locator('#categorySearchInput');
    await input.fill('categoria');
    await expect(page.locator('#categorySearchResults')).toBeVisible();
    await input.press('Escape');
    await expect(page.locator('#categorySearchResults')).toBeHidden();
    await expect(page.locator('#dlg_cats')).toBeVisible();
    await input.press('Escape');
    await expect(page.locator('#dlg_cats')).toBeHidden();
  });

  test('Esc fecha o autocomplete Dentro na lista sem alterar o texto', async ({ page }) => {
    await abrirEditor(page, false, { campos: ['nome', 'horas', 'dentro'] });
    await page.route('https://api.foursquare.com/v2/search/autocomplete**', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 200 }, response: { groups: [{
        type: 'unified', items: [{ type: 'minivenue', object: {
          id: '5a177d2ce1f0aa75261b40b6', name: 'Shopping teste', location: {}
        } }]
      }] } }
    }));
    const input = page.locator('input[name=parentId]').first();
    await input.fill('shopping');
    await expect(page.locator('#parentSearchResults')).toBeVisible();
    await input.press('Escape');
    await expect(page.locator('#parentSearchResults')).toBeHidden();
    await expect(input).toHaveValue('shopping');
  });

  test('Esc fecha o autocomplete de local pai na tela principal', async ({ page }) => {
    await abrirEditor(page);
    await page.route('https://api.foursquare.com/v2/search/autocomplete**', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 200 }, response: { groups: [{
        type: 'unified', items: [{ type: 'minivenue', object: {
          id: '5a177d2ce1f0aa75261b40b6', name: 'Shopping teste', location: {}
        } }]
      }] } }
    }));
    await page.goto('/4sqmet/main.php');
    await page.waitForFunction(() => {
      const w = window as Window & { dijit?: { byId(id: string): unknown } };
      return Boolean(w.dijit?.byId('paneDentro'));
    });
    await page.evaluate(() => {
      const w = window as Window & {
        dijit: { byId(id: string): { selectChild(child: unknown, animate: boolean): void } };
      };
      w.dijit.byId('accordion').selectChild(w.dijit.byId('paneDentro'), false);
    });
    await page.locator('#ll5').fill('-29.91,-51.16');
    const input = page.locator('#parentSearchMain');
    await input.fill('shopping');
    await expect(page.locator('#parentSearchMainResults')).toBeVisible();
    await input.press('Escape');
    await expect(page.locator('#parentSearchMainResults')).toBeHidden();
    await expect(input).toHaveValue('shopping');
  });

  test('sugere horas válidas e permite seleção por teclado sem fechar a modal', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await abrirEditor(page);
    await abrirHoras(page, false);
    const campo = page.locator('#hoursEditStart');
    const lista = page.locator('#hoursTimeSuggestions');
    for (const [valor, esperados] of [
      ['10', ['10:00', '10:30']],
      ['1', ['01:00', '01:30', '10:00', '10:30', '11:00', '11:30',
        '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
        '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30']],
      ['123', ['12:30', '12:35']],
      ['94', ['09:40', '09:45']],
      ['1234', ['12:34']]
    ] as Array<[string, string[]]>) {
      await campo.fill(valor);
      await expect(lista.getByRole('option')).toHaveText(esperados);
    }
    await campo.fill('2969');
    await expect(lista).toBeHidden();
    await campo.fill('10');
    await campo.press('ArrowDown');
    await campo.press('ArrowDown');
    await campo.press('Enter');
    await expect(campo).toHaveValue('10:30');
    await expect(lista).toBeHidden();
    await campo.fill('94');
    const bounds = await lista.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
    await campo.press('Escape');
    await expect(lista).toBeHidden();
    await expect(page.locator('#dlg_hours')).toBeVisible();
    const fim = page.locator('#hoursEditEnd');
    await campo.fill('10');
    await expect(campo).toHaveAttribute('aria-expanded', 'true');
    await fim.fill('2400');
    await expect(campo).toHaveAttribute('aria-expanded', 'false');
    await expect(fim).toHaveAttribute('aria-expanded', 'true');
    await expect(lista.getByRole('option')).toHaveText(['24:00']);
    await campo.fill('2400');
    await expect(lista).toBeHidden();
  });

  test('completa ao desfocar, não repete valor ao focar e posiciona sugestões abaixo', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const inicio = page.locator('#hoursEditStart');
    const fim = page.locator('#hoursEditEnd');
    const lista = page.locator('#hoursTimeSuggestions');
    await inicio.fill('12');
    const campoBounds = await inicio.boundingBox();
    const listaBounds = await lista.boundingBox();
    expect(campoBounds).not.toBeNull();
    expect(listaBounds).not.toBeNull();
    expect(listaBounds!.y).toBeGreaterThanOrEqual(campoBounds!.y + campoBounds!.height - 1);
    await fim.focus();
    await expect(inicio).toHaveValue('12:00');
    await inicio.focus();
    await expect(lista).toBeHidden();
    await inicio.fill('123');
    await expect(lista.getByRole('option')).toHaveText(['12:30', '12:35']);
    await lista.getByRole('option', { name: '12:35' }).click();
    await expect(inicio).toHaveValue('12:35');
    await fim.focus();
    await expect(inicio).toHaveValue('12:35');
    await inicio.fill('2969');
    await fim.focus();
    await expect(inicio).toHaveValue('2969');
    await inicio.fill('');
    await fim.focus();
    await expect(inicio).toHaveValue('');
  });

  test('compacta a modal e sobrepõe sugestões sem deslocar controles', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 900 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const dialog = page.locator('#dlg_hours');
    const inicio = page.locator('#hoursEditStart');
    const lista = page.locator('#hoursTimeSuggestions');
    const controle = page.locator('#hoursEditAdd_button');
    const antes = await dialog.boundingBox();
    const acaoAntes = await controle.boundingBox();
    expect(antes!.width).toBeGreaterThanOrEqual(370);
    expect(antes!.width).toBeLessThanOrEqual(376);
    const campos = await Promise.all(['#hoursEditStart', '#hoursEditEnd', '#hoursEditLabel']
      .map(selector => page.locator(selector).boundingBox()));
    expect(campos.every(Boolean)).toBe(true);
    expect(Math.max(...campos.map(box => box!.y)) - Math.min(...campos.map(box => box!.y))).toBeLessThan(2);
    const linha = await page.locator('#hoursEditAlwaysOpen').boundingBox();
    expect(Math.abs(linha!.y + linha!.height / 2 - acaoAntes!.y - acaoAntes!.height / 2)).toBeLessThan(3);
    await page.locator('#hoursEditTab [data-hours-day="1"]').click();
    await page.locator('#hoursEditEnd').fill('17:00');
    await inicio.fill('12');
    const depois = await dialog.boundingBox();
    const acaoDepois = await controle.boundingBox();
    const sugestoes = await lista.boundingBox();
    const campo = await inicio.locator('xpath=ancestor::div[contains(@class,"dijitTextBox")]').boundingBox();
    expect(depois).toEqual(antes);
    expect(acaoDepois).toEqual(acaoAntes);
    expect(Math.abs(sugestoes!.x - campo!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(sugestoes!.width - campo!.width)).toBeLessThanOrEqual(1);
    expect(sugestoes!.y).toBeGreaterThanOrEqual(campo!.y + campo!.height - 1);
    expect(sugestoes!.y).toBeLessThan(linha!.y + linha!.height);
    expect(sugestoes!.y + sugestoes!.height).toBeGreaterThan(linha!.y);
    await controle.click();
    await expect(lista).toBeHidden();
    await expect(page.locator('#hoursStatus')).toContainText('adicionado');
    await expect(page.locator('#hoursContainer')).toContainText('12:00–17:00');
  });

  test('ajusta área de colagem e status ao padrão das outras modais', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const alternar = page.locator('#hoursModeToggle');
    await expect(alternar).toHaveText('Alternar para o modo de copiar e colar os horários.');
    await expect(page.locator('#hoursEditor #hoursModeToggle')).toBeVisible();
    await alternar.click();
    const campo = page.locator('#hoursPasteNew');
    const label = page.locator('label[for="hoursPasteNew"]');
    await expect(campo).toHaveAttribute('placeholder', 'seg-sex 08:00-12:00, 13:00-22:00');
    await expect(campo).toHaveValue('');
    const bounds = await campo.boundingBox();
    const labelBounds = await label.boundingBox();
    expect(labelBounds!.y + labelBounds!.height).toBeLessThan(bounds!.y);
    expect(await campo.evaluate(element => getComputedStyle(element).resize)).toBe('none');
    const caixa = await page.locator('.hours-paste-field').boundingBox();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(caixa!.x + caixa!.width + 1);
    const check = await page.locator('#hoursEditAlwaysOpen').boundingBox();
    const importar = await page.locator('#hoursPasteNewButton').boundingBox();
    expect(Math.abs(check!.y + check!.height / 2 - importar!.y - importar!.height / 2)).toBeLessThan(3);
    await campo.click({ position: { x: 15, y: 8 } });
    await expect(campo).toBeFocused();
    await campo.fill('seg 09:00-17:00');
    await page.locator('#hoursPasteNewButton_button').click();
    await expect(page.locator('#hoursStatus')).toHaveClass(/is-success/);
    await campo.fill('texto inválido');
    await page.locator('#hoursPasteNewButton_button').click();
    await expect(page.locator('#hoursStatus')).toHaveClass(/is-error/);
    await campo.fill('');
    await expect(campo).toHaveValue('');
  });

  test('mantém sugestões na viewport quando falta espaço abaixo', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 420 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const campo = page.locator('#hoursEditStart');
    await campo.scrollIntoViewIfNeeded();
    await campo.fill('1');
    const lista = page.locator('#hoursTimeSuggestions');
    await expect(lista).toBeVisible();
    const campoBounds = await campo.boundingBox();
    const listaBounds = await lista.boundingBox();
    expect(campoBounds).not.toBeNull();
    expect(listaBounds).not.toBeNull();
    expect(listaBounds!.y).toBeGreaterThanOrEqual(0);
    expect(listaBounds!.y + listaBounds!.height).toBeLessThanOrEqual(420);
    expect(listaBounds!.y + listaBounds!.height).toBeLessThanOrEqual(campoBounds!.y + 1);
    await campo.press('Escape');
    await expect(lista).toBeHidden();
  });

  test('alterna modos preservando rascunhos e a proposta, inclusive com 24/7', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const alternar = page.locator('#hoursModeToggle');
    await expect(page.getByRole('tab')).toHaveCount(0);
    await page.locator('#hoursEditTab [data-hours-day="1"]').click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.locator('#hoursEditAdd_button').click();
    await page.locator('#hoursEditLabel').fill('Lojas');
    await alternar.focus();
    await page.keyboard.press('Enter');
    await expect(alternar).toHaveText('Voltar a adicionar os horários manualmente.');
    await page.locator('#hoursPasteNew').fill('dom 10:00–12:00');
    await page.getByLabel('Aberto 24/7').check();
    await expect(page.locator('#hoursPasteNew')).toBeDisabled();
    await alternar.click();
    await expect(page.locator('#hoursEditStart')).toBeDisabled();
    await page.getByLabel('Aberto 24/7').uncheck();
    await expect(page.locator('#hoursContainer')).toContainText('09:00–17:00');
    await expect(page.locator('#hoursEditLabel')).toHaveValue('Lojas');
    await expect(page.locator('#hoursEditTab [data-hours-day="1"]')).toHaveAttribute('aria-pressed', 'true');
    await alternar.click();
    await expect(page.locator('#hoursPasteNew')).toHaveValue('dom 10:00–12:00');
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('dialog', { name: 'Horas' }).getByLabel('Cancelar').last().click();
    await abrirHoras(page, false);
    await expect(page.getByLabel('Aberto 24/7')).not.toBeChecked();
    await page.getByLabel('Aberto 24/7').check();
    await expect(page.locator('#hoursContainer')).toContainText('24 horas');
    await expect(page.locator('#hoursEditStart')).toBeDisabled();
  });

  test('interpreta horários colados em português e inglês de modo atômico', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page);
    const campo = page.locator('#hoursPasteNew');
    const importar = page.getByRole('button', { name: 'Importar', exact: true });
    const obterProposta = () => page.evaluate(() => {
      return Object.values(window.horasDialogo.dias).flat().map(s => `${s.dia},${s.inicio},${s.fim}`).sort();
    });
    const comercial = [1, 2, 3, 4, 5].map(dia => `${dia},1000,2300`)
      .concat([6, 7].map(dia => `${dia},1200,+0200`)).sort();
    for (const texto of [
      'seg a sex 10h-23h, sáb e dom 12h-02h',
      'M-F 10:00 am - 11:00 pm, Sat to Sun 12 pm - 2 am',
      'seg–sex 10:00–23:00; sáb e dom 12:00–02:00'
    ]) {
      await campo.fill(texto);
      await importar.click();
      await expect(page.locator('#hoursStatus')).toContainText('importados');
      expect(await obterProposta()).toEqual(comercial);
    }
    await campo.fill('11:00-22:00');
    await importar.click();
    expect(await obterProposta()).toEqual([1, 2, 3, 4, 5, 6, 7].map(dia => `${dia},1100,2200`));
    await campo.fill('seg 08:00-12:00, 13:00-18:00; ter 12 am-12 pm');
    await importar.click();
    expect(await obterProposta()).toEqual(['1,0800,1200', '1,1300,1800', '2,0000,1200']);
    await campo.fill('Seg-Sáb 10h30–14h30 | 19h–23h');
    await importar.click();
    await expect(page.locator('#hoursStatus')).toContainText('importados');
    expect(await obterProposta()).toEqual([1, 2, 3, 4, 5, 6]
      .flatMap(dia => [`${dia},1030,1430`, `${dia},1900,2300`]).sort());
    await campo.fill('sex 11:15-12:45 | 13:10-23:59');
    await importar.click();
    expect(await obterProposta()).toEqual(['5,1115,1245', '5,1310,2359']);
    await campo.fill('sex 10:30 am-11:45 pm; sáb 22h30-02h15');
    await importar.click();
    expect(await obterProposta()).toEqual(['5,1030,2345', '6,2230,+0215']);
    const propostaValida = await obterProposta();
    for (const [texto, mensagem] of [
      ['seg 10h30-14h60', 'fechamento'],
      ['seg 24h-25h', 'abertura']
    ]) {
      await campo.fill(texto);
      await importar.click();
      await expect(page.locator('#hoursStatus')).toContainText(mensagem);
      await expect(page.locator('#hoursStatus')).toContainText(texto.slice(4));
      expect(await obterProposta()).toEqual(propostaValida);
    }
    await campo.fill('qua 08:00-08:00');
    await importar.click();
    expect(await obterProposta()).toEqual(['3,0800,+0800']);
    const antes = await obterProposta();
    for (const invalido of ['seg 09:00-17:00, T 10:00-12:00', 'S 09:00-12:00',
      '09:00-12:00, ter 10:00-12:00', 'seg 10 am-11', 'seg 10h-25h', 'seg 10h-12h, lixo']) {
      await campo.fill(invalido);
      await importar.click();
      await expect(page.locator('#hoursStatus')).not.toContainText('importados');
      expect(await obterProposta()).toEqual(antes);
      await expect(campo).toHaveValue(invalido);
    }
    await campo.fill('M-F 10:00 am - 11:00 pm, Sat to Sun 12 pm - 2 am');
    await importar.click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('input[name=hours]').first()).toHaveValue(comercial.join(';'));
  });

  test('aplica horários colados com minutos e barra vertical aos dias informados', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('Seg-Sáb 10h30–14h30 | 19h–23h');
    await page.getByRole('button', { name: 'Importar', exact: true }).click();
    await expect(page.locator('#hoursContainer')).toContainText('10:30–14:30');
    await expect(page.locator('#hoursContainer')).toContainText('19:00–23:00');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const esperado = [1, 2, 3, 4, 5, 6]
      .flatMap(dia => [`${dia},1030,1430`, `${dia},1900,2300`]).join(';');
    await expect(page.locator('input[name=hours]').first()).toHaveValue(esperado);
  });

  test('mantém os controles de edição acessíveis em tela estreita', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    for (const selector of ['#hoursEditTab [data-hours-day="7"]', '#hoursEditStart', '#hoursEditEnd',
      '#hoursEditLabel', '#hoursEditAlwaysOpen', '#hoursEditAdd']) {
      const controle = page.locator(selector);
      await controle.scrollIntoViewIfNeeded();
      const bounds = await controle.boundingBox();
      expect(bounds, selector).not.toBeNull();
      expect(bounds!.x, selector).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width, selector).toBeLessThanOrEqual(375);
    }
    const domingo = page.locator('#hoursEditTab [data-hours-day="7"]');
    const corNormal = await domingo.evaluate(element => getComputedStyle(element).backgroundColor);
    await domingo.hover();
    expect(await domingo.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(corNormal);
    await domingo.focus();
    await page.keyboard.press('Space');
    await expect(domingo).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(domingo).toHaveAttribute('aria-pressed', 'false');
  });

  test('acomoda ações e campos em viewport menor que a largura da modal', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const dialog = page.locator('#dlg_hours');
    const modal = await dialog.boundingBox();
    expect(modal!.width).toBeLessThanOrEqual(320 - 22);
    for (const selector of ['#hoursEditStart', '#hoursEditEnd', '#hoursEditLabel', '#hoursEditAlwaysOpen',
      '#hoursEditAdd', '#hoursModeToggle']) {
      const bounds = await page.locator(selector).boundingBox();
      expect(bounds, selector).not.toBeNull();
      expect(bounds!.x, selector).toBeGreaterThanOrEqual(modal!.x);
      expect(bounds!.x + bounds!.width, selector).toBeLessThanOrEqual(modal!.x + modal!.width);
    }
    await page.locator('#hoursModeToggle').click();
    for (const selector of ['#hoursPasteNew', '#hoursEditAlwaysOpen', '#hoursPasteNewButton']) {
      const bounds = await page.locator(selector).boundingBox();
      expect(bounds, selector).not.toBeNull();
      expect(bounds!.x, selector).toBeGreaterThanOrEqual(modal!.x);
      expect(bounds!.x + bounds!.width, selector).toBeLessThanOrEqual(modal!.x + modal!.width);
    }
  });

  test('infere madrugada e preserva horário regular ao adicionar rótulo', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [1], open: [{ start: '0800', end: '1800' }], segments: []
    }] } } });
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="1"]').click();
    await page.locator('#hoursEditStart').fill('2200');
    await page.locator('#hoursEditEnd').fill('0230');
    await page.locator('#hoursEditLabel').fill('Lojas');
    await page.locator('#hoursEditAdd_button').click();
    await expect(page.locator('#hoursContainer')).toContainText('Lojas: 22:00–02:30 (dia seguinte)');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('input[name=hours]').first()).toHaveValue('1,0800,1800;1,2200,+0230,Lojas');
    let payload: string | null = null;
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payload = route.request().postData();
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payload).not.toBeNull();
    expect(new URLSearchParams(payload || '').get('hours')).toBe('1,0800,1800;1,2200,+0230,Lojas');
  });

  test('aceita horas iguais como 24 horas e rejeita rótulo incompatível', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="1"]').click();
    await page.locator('#hoursEditStart').fill('08:00');
    await page.locator('#hoursEditEnd').fill('08:00');
    await page.locator('#hoursEditLabel').fill('Lojas;outro');
    await page.locator('#hoursEditAdd_button').click();
    await expect(page.locator('#hoursStatus')).toContainText('rótulo não pode conter');
    await page.locator('#hoursEditLabel').fill('');
    await page.locator('#hoursEditAdd_button').click();
    await expect(page.locator('#hoursContainer')).toContainText('08:00–08:00 (dia seguinte)');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('input[name=hours]').first()).toHaveValue('1,0800,+0800');
  });

  test('valida virada semanal, adjacência e intervalo de meia-noite a meia-noite', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    await abrirHoras(page, false);
    const dia = (numero: number) => page.locator(`#hoursEditTab [data-hours-day="${numero}"]`);
    const inicio = page.locator('#hoursEditStart');
    const fim = page.locator('#hoursEditEnd');
    const adicionar = page.locator('#hoursEditAdd_button');
    await dia(7).click();
    await inicio.fill('22:00');
    await fim.fill('02:30');
    await adicionar.click();
    await dia(7).click();
    await dia(1).click();
    await inicio.fill('01:00');
    await fim.fill('03:00');
    await adicionar.click();
    await expect(page.locator('#hoursStatus')).toContainText('sobrepostos');
    await inicio.fill('02:30');
    await adicionar.click();
    await expect(page.locator('#hoursStatus')).toContainText('adicionado');
    await dia(1).click();
    await dia(2).click();
    await inicio.fill('25:90');
    await fim.fill('00:00');
    await adicionar.click();
    await expect(page.locator('#hoursStatus')).toContainText('inválido');
    await inicio.fill('00:00');
    await adicionar.click();
    await expect(page.locator('#hoursStatus')).toContainText('adicionado');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('input[name=hours]').first()).toHaveValue(
      '1,0230,0300;2,0000,2400;7,2200,+0230'
    );
  });

  test('24/7 bloqueia alterações nos modos e restaura a proposta ao desmarcar', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await page.locator('#hoursEditStart').fill('0900');
    await page.locator('#hoursEditEnd').fill('1700');
    await page.locator('#hoursEditAdd_button').click();
    const lista = page.locator('#hoursContainer');
    await expect(lista).toContainText('09:00–17:00');
    const sempre = page.getByLabel('Aberto 24/7');
    await sempre.check();
    await expect(lista).toContainText('seg–dom');
    await expect(lista.getByRole('button', { name: /Remover/ }).first()).toBeDisabled();
    await expect(page.locator('#hoursEditStart')).toBeDisabled();
    await expect(page.locator('#hoursEditAdd_button')).toBeDisabled();
    await page.locator('#hoursModeToggle').click();
    await expect(page.locator('#hoursPasteNew')).toBeDisabled();
    await expect(page.locator('#hoursPasteNewButton_button')).toBeDisabled();
    await expect(sempre).toBeVisible();
    await page.locator('#hoursModeToggle').click();
    await sempre.uncheck();
    await expect(lista).toContainText('09:00–17:00');
    await expect(page.locator('#hoursEditStart')).toBeEnabled();
    await expect(page.locator('#hoursEditAdd_button')).toBeEnabled();
    await page.getByRole('dialog', { name: 'Horas' }).getByLabel('Cancelar').last().click();
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([]);
  });

  test('24/7 confirma remoção de rótulos e substituição de agendas diferentes', async ({ page }) => {
    await abrirEditor(page, false, { venues: [{
      id: ids[0], hours: { timeframes: [{
        days: [1], open: [{ start: '0800', end: '1800' }],
        segments: [{ start: '1000', end: '1200', label: 'Lojas' }]
      }] }
    }] });
    await abrirHoras(page, false);
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const aviso = await responderConfirmacaoHoras(page, false);
    expect(aviso).toContain('removerá rótulos');
    expect(aviso).toContain('agendas diferentes');
    await expect(page.locator('#dlg_hours')).toBeVisible();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    const esperado = [1, 2, 3, 4, 5, 6, 7].map(dia => `${dia},0000,2400`).join(';');
    await expect(page.locator('input[name=hours]').nth(0)).toHaveValue(esperado);
    await expect(page.locator('input[name=hours]').nth(1)).toHaveValue(esperado);
    const payloads: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payloads.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payloads.length).toBe(2);
    expect(payloads.map(payload => new URLSearchParams(payload).get('hours'))).toEqual([esperado, esperado]);
  });

  test('fechar dia em agendas diferentes preserva demais dias e rótulos', async ({ page }) => {
    await abrirEditor(page, false, { venues: [{
      id: ids[0], hours: { timeframes: [{
        days: [1, 2], open: [{ start: '0800', end: '1800' }],
        segments: [{ start: '1000', end: '1200', label: 'Lojas' }]
      }] }
    }] });
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await fecharDias(page);
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('input[name=hours]').nth(0)).toHaveValue('1,0800,1800;1,1000,1200,Lojas');
    await expect(page.locator('input[name=hours]').nth(1)).toHaveValue('1,0800,+0230;7,0800,+0230');
  });

  test('mostra horários comuns, remove um grupo e preserva os outros intervalos', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [1, 2, 3, 4, 5, 6], open: [
        { start: '0800', end: '1200' }, { start: '1300', end: '2200' }
      ], segments: []
    }] } } });
    await abrirHoras(page, false);
    const lista = page.locator('#hoursContainer');
    await expect(lista.locator('.categoria')).toHaveCount(2);
    await expect(lista).toContainText('seg–sáb');
    await lista.getByRole('button', { name: 'Remover seg–sáb 08:00–12:00' }).click();
    await expect(lista.locator('.categoria')).toHaveCount(1);
    await expect(lista).toContainText('13:00–22:00');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const valores = await page.evaluate(() => window.horarios.map(h => h?.valor));
    const esperado = [1, 2, 3, 4, 5, 6].map(dia => `${dia},1300,2200`).join(';');
    expect(valores).toEqual([esperado, esperado]);
    await expect(page.locator('input[name=hours]').first()).toHaveValue(esperado);
  });

  test('mantém lista e editor acessíveis em tela estreita', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [1, 2, 3, 4, 5, 6], open: [{ start: '0800', end: '2200' }], segments: []
    }] } } });
    await abrirHoras(page, false);
    const dialog = page.getByRole('dialog', { name: 'Horas' });
    const bounds = await dialog.boundingBox();
    const lista = await page.locator('#hoursContainer').boundingBox();
    const abas = await page.locator('#hoursEditor').boundingBox();
    expect(bounds).not.toBeNull();
    expect(lista).not.toBeNull();
    expect(abas).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
    expect(lista!.y + lista!.height).toBeLessThanOrEqual(abas!.y);
    await page.locator('#hoursContainer').getByRole('button', { name: 'Remover seg–sáb 08:00–22:00' }).focus();
    await expect(page.locator('#hoursContainer').getByRole('button', { name: 'Remover seg–sáb 08:00–22:00' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#hoursContainer')).toContainText('Nenhum horário comum');
  });

  test('sincroniza modos e mantém alterações ao trocar o escopo', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    const lista = page.locator('#hoursContainer');
    await expect(lista).toContainText('seg–sáb');
    const aplicarTodos = page.getByLabel('Aplicar horário(s) a todos os locais');
    await expect(aplicarTodos).not.toBeChecked();
    await aplicarTodos.check();
    await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
    await expect(lista).toContainText('Nenhum horário comum');
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).filter({ visible: true }).click();
    await expect(lista).toContainText('ter');
    await expect(lista).toContainText('09:00–17:00');
    await page.locator('#hoursModeToggle').click();
    await page.locator('#hoursPasteNew').fill('qua 10:00–18:00');
    await page.getByRole('button', { name: 'Importar' }).filter({ visible: true }).click();
    await expect(lista).toContainText('qua');
    await expect(lista).toContainText('10:00–18:00');
    await aplicarTodos.uncheck();
    await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
    await expect(lista).toContainText('10:00–18:00');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const valores = await page.evaluate(() => window.horarios.map(h => h?.valor));
    expect(valores[0]).toContain('3,1000,1800');
    expect(valores[1]).toBe('1,0800,+0230;7,0800,+0230');
  });

  test('sem seleção, exige marcar aplicar a todos e não modifica ao cancelar', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page, false);
    const aplicarTodos = page.getByLabel('Aplicar horário(s) a todos os locais');
    await expect(aplicarTodos).toBeChecked();
    await aplicarTodos.uncheck();
    await expect(page.locator('#hoursStatus')).toContainText('Selecione locais');
    await expect(page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true })).toBeDisabled();
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('dialog', { name: 'Horas' }).getByLabel('Cancelar').last().click();
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([]);
  });

  test('checkbox marcada inclui locais não selecionados, mas exclui linhas desabilitadas', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await page.getByLabel('Aplicar horário(s) a todos os locais').check();
    await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([0, 1]);

    await abrirHoras(page, false);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao1').set('disabled', true);
    });
    await page.getByLabel('Aplicar horário(s) a todos os locais').check();
    await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
    await fecharDias(page);
    await expect(page.locator('#hoursStatus')).toContainText('Selecione os dias');
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await fecharDias(page);
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const valores = await page.evaluate(() => window.horarios.map(h => h?.valor));
    expect(valores[0]).not.toContain('2,0000,2400');
    expect(valores[1]).toContain('2,0000,2400');
  });

  test('aguarda horários ao ampliar escopo sem perder a proposta', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
      window.horarios[1] = null;
    });
    let liberar = () => {};
    const espera = new Promise<void>(resolve => { liberar = resolve; });
    let chamada = false;
    await page.route('https://api.foursquare.com/v2/**/hours**', async route => {
      chamada = true;
      await espera;
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { hours: { timeframes: [{
          days: [1], open: [{ start: '0800', end: '2200' }], segments: []
        }] } }
      } });
    });
    await abrirHoras(page, false);
    await page.getByLabel('Aberto 24/7').check();
    await page.getByLabel('Aplicar horário(s) a todos os locais').check();
    await expect.poll(() => chamada).toBe(true);
    await expect(page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true })).toBeDisabled();
    await expect(page.locator('#hoursContainer')).toContainText('24 horas');
    liberar();
    await expect(page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true })).toBeEnabled();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([0, 1]);
  });

  test('ao ampliar escopo, remoção preserva horários distintos dos demais locais', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await page.locator('#hoursContainer').getByRole('button', { name: 'Remover seg–sáb 08:00–22:00' }).click();
    await page.getByLabel('Aplicar horário(s) a todos os locais').check();
    await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    expect(await page.evaluate(() => window.horarios.map(h => h?.valor))).toEqual([
      ':', '1,0800,+0230;7,0800,+0230'
    ]);
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([0]);
    await page.locator('#hoursModeToggle').click();
    await page.locator('#hoursPasteNew').fill('dom 10:00–12:00');
    await page.getByRole('button', { name: 'Importar' }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const valores = await page.evaluate(() => window.horarios.map(h => h?.valor));
    expect(valores).toEqual(['7,1000,1200', '1,0800,+0230;7,1000,1200']);
    const corpos: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      corpos.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => corpos.length).toBe(2);
    expect(corpos.map(body => new URLSearchParams(body).get('hours')).sort()).toEqual([...valores].sort());
  });

  for (const parcial of [false, true]) {
    for (const outrosCampos of [false, true]) {
      test(`posiciona Horas por último no modo ${parcial ? 'parcial' : 'completo'} com ${outrosCampos ? 'outros campos' : 'apenas Horas'}`, async ({ page }) => {
        const venues = ids.map(id => ({
          id, name: `Local ${id}`, categories: [], location: { lat: -30, lng: -51 },
          contact: {}, stats: { checkinsCount: 0, usersCount: 0, tipCount: 0 }
        }));
        await abrirEditor(page, false, {
          parcial, venues, campos: outrosCampos ? ['nome', 'menu', 'horas'] : ['horas']
        });
        const itens = await page.evaluate(() => {
          const w = window as Window & { dijit?: {
            byId(id: string): { popup: { getChildren(): Array<{ id: string; declaredClass: string }> } };
          } };
          return w.dijit!.byId('menuEditar').popup.getChildren()
            .map(item => ({ id: item.id, tipo: item.declaredClass }));
        });
        expect(itens.at(-1)?.id).toBe('menu2ItemHours');
        expect(itens.at(-2)?.tipo).toBe('dijit.MenuSeparator');
        if (outrosCampos) expect(itens.at(-3)?.id).toBe('menu2Itemmenu');
        expect(itens.at(-3)?.tipo).not.toBe('dijit.MenuSeparator');
        await abrirHoras(page);
      });
    }
  }

  test('mescla por dia e envia horários específicos sem gravações reais', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('ter 09:00–12:00, 13:00–22:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await expect(page.locator('#hoursContainer')).toContainText('09:00–12:00');
    await expect(page.locator('#hoursContainer')).toContainText('13:00–22:00');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const capturados: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      capturados.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => {
      const w = window as Window & { salvarVenues(): void };
      w.salvarVenues();
    });
    await expect.poll(() => capturados.length).toBe(2);
    const valores = capturados.map(body => new URLSearchParams(body).get('hours'));
    expect(valores).toContain('1,0800,2200;2,0900,1200;2,1300,2200;3,0800,2200;4,0800,2200;5,0800,2200;6,0800,2200');
    expect(valores).toContain('1,0800,+0230;2,0900,1200;2,1300,2200;7,0800,+0230');
    expect(capturados.some(body => body.includes('%2B0230'))).toBeTruthy();
  });

  test('valida colagem, 24/7, fechamento e cancelamento', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('seg–sex 08:00–12:00, 13:00–22:00\nsáb 09:00–13:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await expect(page.locator('#hoursContainer .categoria')).toHaveCount(3);
    await page.locator('#hoursPasteNew').fill('seg 08:00–12:00\ntexto inválido');
    await page.getByRole('button', { name: 'Importar' }).click();
    await expect(page.locator('#hoursStatus')).toContainText('inválid');
    await expect(page.locator('#hoursContainer .categoria')).toHaveCount(3);
    await page.locator('#hoursPasteNew').fill('1,0800,2200:');
    await page.getByRole('button', { name: 'Importar' }).click();
    await expect(page.locator('#hoursStatus')).toContainText('inválido');
    await expect(page.locator('#hoursContainer .categoria')).toHaveCount(3);
    await page.getByLabel('Aberto 24/7').check();
    await expect(page.locator('#hoursContainer')).toContainText('seg–dom');
    await expect(page.locator('#hoursContainer')).toContainText('24 horas');
    await page.getByRole('dialog', { name: 'Horas' }).getByLabel('Cancelar').last().click();
    const pendentes = await page.evaluate(() => (window as Window & { linhasEditadas: number[] }).linhasEditadas);
    expect(pendentes).toEqual([]);
  });

  test('aplica 24/7, fecha um dia e mantém o CSV alinhado', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    const snapshot = await page.evaluate(() => {
      const w = window as Window & { csv: string[][]; horarios: Array<{ valor: string }> };
      return { csv: w.csv, horarios: w.horarios.map(item => item?.valor) };
    });
    const esperado = [1, 2, 3, 4, 5, 6, 7].map(dia => `${dia},0000,2400`).join(';');
    expect(snapshot.horarios).toEqual([esperado, esperado]);
    expect(snapshot.csv.slice(1).every(row => row.length === snapshot.csv[0].length)).toBeTruthy();
    expect(snapshot.csv[1][snapshot.csv[0].indexOf('hours')]).toBe(`"${esperado}"`);
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await fecharDias(page);
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const atualizado = await page.evaluate(() =>
      (window as Window & { horarios: Array<{ valor: string }> }).horarios[0].valor
    );
    expect(atualizado).toBe([1, 3, 4, 5, 6, 7].map(dia => `${dia},0000,2400`).join(';'));
  });

  test('horário não interpretável exige confirmação antes de substituir', async ({ page }) => {
    await abrirEditor(page, true);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { onClick(): void } } };
      w.dijit.byId('menu2ItemHours').onClick();
    });
    await expect(page.locator('#hoursStatus')).toContainText('confirmação');
    await page.locator('#hoursModeToggle').click();
    await page.locator('#hoursPasteNew').fill('seg 08:00–22:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, false);
    await expect(page.locator('#dlg_hours')).toBeVisible();
    expect(await page.evaluate(() => (window as Window & { linhasEditadas: number[] }).linhasEditadas)).toEqual([]);
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    const values = await page.evaluate(() =>
      window.horarios.map(item => item?.valor)
    );
    expect(values[1]).toBe('1,0800,2200');
    expect(values[0]).toContain('6,0800,2200');
  });

  for (const quantidade of [1, 2]) {
    test(`não pede confirmação para ${quantidade} campo(s) de horas limpo(s)`, async ({ page }) => {
      await abrirEditor(page);
      for (let i = 0; i < quantidade; i++) {
        const campo = page.locator('input[name=hours]').nth(i);
        await campo.fill('');
        await campo.press('Tab');
      }
      if (quantidade === 1) {
        await page.evaluate(() => {
          const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
          w.dijit.byId('selecao0').set('checked', true);
        });
      }
      await abrirHoras(page);
      await expect(page.locator('#hoursStatus')).toContainText('Configure os dias');
      await page.locator('#hoursPasteNew').fill('seg 09:00–17:00');
      await page.getByRole('button', { name: 'Importar' }).click();
      await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
      await expect(page.locator('#dlg_hours')).toBeHidden();
      await expect(page.locator('#session-manager-dialog-backdrop')).toBeHidden();
      for (let i = 0; i < quantidade; i++)
        await expect(page.locator('input[name=hours]').nth(i)).toHaveValue('1,0900,1700');
    });
  }

  test('avisa apenas sobre o campo não interpretável quando outro foi limpo', async ({ page }) => {
    await abrirEditor(page);
    await page.locator('input[name=hours]').nth(0).fill('');
    await page.locator('input[name=hours]').nth(0).press('Tab');
    await page.locator('input[name=hours]').nth(1).fill('inválido');
    await page.locator('input[name=hours]').nth(1).press('Tab');
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('seg 09:00–17:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const mensagem = await responderConfirmacaoHoras(page, false);
    expect(mensagem).toContain(ids[1]);
    expect(mensagem).not.toContain(ids[0]);
    await expect(page.locator('#dlg_hours')).toBeVisible();
  });

  test('modal informa duração inválida acima de 24 horas sem alterar a proposta', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('1,0000,+0001');
    await page.getByRole('button', { name: 'Importar' }).click();
    await expect(page.locator('#hoursStatus')).toContainText('duração de até 24 horas');
    await expect(page.locator('#hoursContainer')).not.toContainText('00:00–00:01');
  });

  test('mantém a edição pendente após rejeição da API', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    await page.route('https://api.foursquare.com/v2/**/proposeedit', route => route.fulfill({
      status: 400,
      headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 400, errorType: 'param_error', errorDetail: 'invalid hours' } }
    }));
    await page.evaluate(() => (window as Window & { salvarVenues(): void }).salvarVenues());
    await expect(page.locator('#result0 img[alt*="Erro 400"]')).toBeVisible();
    const resultado = await page.evaluate(() => {
      const w = window as Window & { linhasEditadas: number[]; horarios: Array<{ pendente: boolean }> };
      return { linhas: w.linhasEditadas, pendentes: w.horarios.map(item => item?.pendente) };
    });
    expect(resultado.linhas).toEqual([0, 1]);
    expect(resultado.pendentes).toEqual([true, true]);
  });

  test('aceita registros de edição em woes sem indicar falha nos horários', async ({ page }) => {
    await abrirEditor(page);
    const valor = '1,0800,1800;6,0800,1200;6,0800,1200,Oração';
    for (const campo of await page.locator('input[name=hours]').all()) {
      await campo.fill(valor);
      await campo.press('Tab');
    }
    const payloads: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payloads.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: route.request().url().includes(ids[0]) ? [edicaoRegistrada] : [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payloads.length).toBe(2);
    expect(payloads.map(payload => new URLSearchParams(payload).get('hours'))).toEqual([valor, valor]);
    for (const i of [0, 1]) {
      await expect(page.locator(`#result${i} img`)).toHaveAttribute('alt', 'Operação concluída com sucesso');
      await expect.poll(() => page.evaluate(index => window.horarios[index]?.pendente, i)).toBe(false);
    }
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([]);
    await expect(page.locator('#result0')).not.toContainText('Rua');
  });

  test('não apresenta resposta inconclusiva como rejeição de horários', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await responderConfirmacaoHoras(page, true);
    await page.route('https://api.foursquare.com/v2/**/proposeedit', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 200 }, response: route.request().url().includes(ids[0]) ? {} : { woes: {} } }
    }));
    await page.evaluate(() => window.salvarVenues());
    for (const i of [0, 1]) {
      await expect(page.locator(`#result${i} img`)).toHaveAttribute('alt', 'Resposta inconclusiva ao salvar horários');
      await expect.poll(() => page.evaluate(index => window.horarios[index]?.pendente, i)).toBe(true);
    }
    await page.locator('#result0').hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true }))
      .toContainText('Verifique o histórico antes de tentar novamente.');
  });

  test('editor manual configura madrugada somente para o local selecionado', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="7"]').click();
    await page.locator('#hoursEditStart').fill('22:00');
    await page.locator('#hoursEditEnd').fill('02:30');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await expect(page.locator('#hoursStatus')).toContainText('adicionado');
    await expect(page.locator('#hoursContainer')).toContainText('22:00–02:30 (dia seguinte)');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const resultado = await page.evaluate(() => {
      const w = window as Window & { linhasEditadas: number[]; horarios: Array<{ valor: string; pendente: boolean }> };
      return { linhas: w.linhasEditadas, horarios: w.horarios };
    });
    expect(resultado.linhas).toEqual([0]);
    expect(resultado.horarios[0].valor).toContain('7,2200,+0230');
    expect(resultado.horarios[1].pendente).toBe(false);
    await expect(page.locator('input[name=hours]').nth(0)).toHaveValue(resultado.horarios[0].valor);
    await expect(page.locator('input[name=hours]').nth(1)).toHaveValue(resultado.horarios[1].valor);
    await page.locator('input[name=hours]').first().hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Dom: 22:00–02:30 (dia seguinte)');
  });

  test('não envia hours ao salvar apenas outro campo', async ({ page }) => {
    await abrirEditor(page);
    const capturados: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      capturados.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });

    await page.locator('input[name=name]').first().fill('Nome alterado');
    await page.locator('input[name=name]').first().press('Tab');
    await expect.poll(() => page.evaluate(() => window.linhasEditadas.includes(0))).toBe(true);
    await page.evaluate(() => (window as Window & { salvarVenues(): void }).salvarVenues());
    await expect.poll(() => capturados.length).toBe(1);
    expect(new URLSearchParams(capturados[0]).has('hours')).toBe(false);
  });

  test('envia valor vazio editado diretamente para a API decidir', async ({ page }) => {
    await abrirEditor(page);
    const campo = page.locator('input[name=hours]').first();
    await campo.fill('inválido');
    await campo.press('Tab');
    await campo.hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true }))
      .toContainText('Horários não interpretáveis; a API avaliará o valor ao salvar.');
    await campo.fill('');
    await campo.press('Tab');
    await campo.hover();
    await expect.poll(() => campo.evaluate(input => Boolean(document.getElementById('tt_' + input.id)))).toBe(false);
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true, hasText: 'Horários não interpretáveis' }))
      .toHaveCount(0);
    let payload: string | null = null;
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payload = route.request().postData();
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payload).not.toBeNull();
    expect(new URLSearchParams(payload || '').get('hours')).toBe('');
  });

    test('exibe horários, tooltip legível e envia edição direta sem validar', async ({ page }) => {
      await abrirEditor(page);
      const campo = page.locator('input[name=hours]').first();
      await expect(campo).toHaveValue('1,0800,2200;2,0800,2200;3,0800,2200;4,0800,2200;5,0800,2200;6,0800,2200');
      await campo.hover();
      await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Seg–Sáb: 08:00–22:00');
      await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Dom: Fechado');

      const valor = 'inválido "+0230" &';
      await campo.fill(valor);
      await campo.press('Tab');
      await expect.poll(() => page.evaluate(() => window.horarios[0]?.valor)).toBe(valor);
      expect(await page.evaluate(() => window.csv[1][window.csv[0].indexOf('hours')])).toBe('"inválido ""+0230"" &"');
      await page.reload();
      await expect(campo).toHaveValue(valor);
      const capturados: string[] = [];
      await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
        capturados.push(route.request().postData() || '');
        await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: {
          meta: { code: 400, errorType: 'param_error', errorDetail: 'invalid hours' }
        } });
      });
      await page.evaluate(() => window.salvarVenues());
      await expect.poll(() => capturados.length).toBe(1);
      expect(new URLSearchParams(capturados[0]).get('hours')).toBe(valor);
      await expect.poll(() => page.evaluate(() => window.horarios[0]?.pendente)).toBe(true);
    });

    for (const origem of ['busca', 'locais dentro']) {
      test(`reutiliza horários disponíveis nos dados parciais de ${origem} e busca apenas os ausentes`, async ({ page }) => {
        const requisitados: string[] = [];
        page.on('request', request => {
          const url = new URL(request.url());
          if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
        });
        const venues = ids.map(id => ({
          id, name: `Local ${id}`, categories: [], location: { lat: -30, lng: -51 },
          contact: {}, stats: { checkinsCount: 0, usersCount: 0, tipCount: 0 },
          ...(id === ids[0] ? { hours: { timeframes: [{
            days: 'ter.–dom.', open: [{ renderedTime: '08:00–22:00' }], segments: []
          }] } } : {})
        }));
        await abrirEditor(page, false, { venues, parcial: true });
        expect(requisitados).toEqual([`/v2/venues/${ids[1]}/hours`]);
        await expect(page.locator('input[name=hours]').first()).toHaveValue(
          '2,0800,2200;3,0800,2200;4,0800,2200;5,0800,2200;6,0800,2200;7,0800,2200'
        );
        await page.locator('input[name=hours]').first().hover();
        await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Seg: Fechado');
        await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Ter–Dom: 08:00–22:00');
        expect(await page.evaluate(() => window.csv.slice(1).every(row => row.length === window.csv[0].length))).toBe(true);
        if (origem === 'busca') {
          await page.evaluate(() => {
            const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
            w.dijit.byId('selecao0').set('checked', true);
          });
          await page.getByRole('button', { name: 'Recarregar', exact: true }).click();
          await expect.poll(() => page.evaluate(() => window.csv[0].includes('createdAt'))).toBe(true);
          await expect.poll(() => page.evaluate(() => window.csv.slice(1).every(row => row.length === window.csv[0].length))).toBe(true);
          await expect(page.locator('input[name=hours]').first()).toHaveValue(
            '2,0800,2200;3,0800,2200;4,0800,2200;5,0800,2200;6,0800,2200;7,0800,2200'
          );
        }
      });
    }

    test('reutiliza horários estruturados dos dados completos', async ({ page }) => {
      const requisitados: string[] = [];
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
      });
      await abrirEditor(page, false, { venues: [{
        id: ids[0], hours: { timeframes: [{ days: [1], open: [{ start: '2200', end: '+0230' }], segments: [] }] }
      }] });
      expect(requisitados).toEqual([`/v2/venues/${ids[1]}/hours`]);
      await expect(page.locator('input[name=hours]').first()).toHaveValue('1,2200,+0230');
    });
  test('remove todos os horários existentes usando o valor de remoção confirmado pela API', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page, false);
    for (let dia = 1; dia <= 7; dia++) await page.locator(`#hoursEditTab [data-hours-day="${dia}"]`).click();
    await fecharDias(page);
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    expect(await page.evaluate(() => window.horarios.map(h => h?.valor))).toEqual([':', ':']);
    expect(await page.evaluate(() => window.linhasEditadas)).toEqual([0, 1]);
    let payloads: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payloads.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payloads.length).toBe(2);
    expect(payloads.map(payload => new URLSearchParams(payload).get('hours'))).toEqual([':', ':']);
  });

  test('permite importar o valor explícito de remoção na modal', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page, false);
    await page.locator('#hoursModeToggle').click();
    await page.locator('#hoursPasteNew').fill(':');
    await page.getByRole('button', { name: 'Importar' }).filter({ visible: true }).click();
    await expect(page.locator('#hoursContainer')).toContainText('Nenhum horário comum ou configurado');
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    expect(await page.evaluate(() => window.horarios.map(h => h?.valor))).toEqual([':', ':']);
  });

  test('retry de rejeição reaproveita a edição pendente', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page);
    await page.getByLabel('Aberto 24/7').check();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    let tentativas = 0;
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      tentativas++;
      await route.fulfill({ status: tentativas === 1 ? 429 : 200, headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: tentativas === 1 ? 429 : 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => (window as Window & { salvarVenues(): void }).salvarVenues());
    await expect(page.locator('#result0 img[alt*="429"]')).toBeVisible();
    await page.evaluate(() => (window as Window & { retryRequest(i: number): void }).retryRequest(0));
    await expect.poll(() => tentativas).toBe(2);
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { horarios: Array<{ pendente: boolean }> }).horarios[0].pendente
    )).toBe(false);
  });

  test('envia exatamente o exemplo de segmentos da API', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('seg 09:00–22:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await abrirHoras(page);
    const segmentos = '1,0800,2200;2,0800,2200;3,0800,2200;4,0800,2200;5,0800,2200;6,0800,2200';
    await page.locator('#hoursPasteNew').fill(segmentos);
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    let payload = '';
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payload = route.request().postData() || '';
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payload).not.toBe('');
    expect(new URLSearchParams(payload).get('hours')).toBe(segmentos);
  });

  test('restaura horários pendentes após recarregar e mantém CSV exportável', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('seg 09:00–17:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const antes = await page.evaluate(() => {
      const w = window as Window & { horarios: Array<{ valor: string }>; csv: string[][] };
      return { valor: w.horarios[0]?.valor, coluna: w.csv[1][w.csv[0].indexOf('hours')] };
    });

    await page.reload();
    await expect.poll(() => page.evaluate(() => {
      const w = window as Window & { horarios?: Array<{ valor: string; pendente: boolean }> };
      return w.horarios?.[0]?.pendente;
    })).toBe(true);
    const depois = await page.evaluate(() => {
      const w = window as Window & { horarios: Array<{ valor: string }>; csv: string[][] };
      return { valor: w.horarios[0]?.valor, coluna: w.csv[1][w.csv[0].indexOf('hours')] };
    });
    expect(depois).toEqual(antes);
    expect(depois.coluna).toBe(`"${depois.valor}"`);
  });

  test('preserva domingo iniciado antes da segunda-feira editada', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao1').set('checked', true);
    });
    await abrirHoras(page);
    await page.locator('#hoursPasteNew').fill('seg 09:00–17:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const horario = await page.evaluate(() => window.horarios[1]?.valor);
    expect(horario).toBe('1,0900,1700;7,0800,+0230');
  });

  test('restaura outras edições enquanto horários ainda estão carregando', async ({ page }) => {
    await abrirEditor(page);
    let liberar = () => {};
    const espera = new Promise<void>(resolve => { liberar = resolve; });
    let chamadas = 0;
    await page.route('https://api.foursquare.com/v2/**/hours**', async route => {
      chamadas++;
      if (chamadas === 1) await espera;
      try {
        await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
          meta: { code: 200 }, response: { hours: { timeframes: [{
            days: [1], open: [{ start: '0800', end: '2200' }], segments: []
          }] } }
        } });
      } catch (error) {
        if (route.request().failure()?.errorText !== 'net::ERR_ABORTED') throw error;
      }
    });
    await page.evaluate(() => {
      window.horarios[0] = null;
      window.carregarHorarioVenue(0, 'test-token');
    });
    await expect.poll(() => chamadas).toBe(1);
    await page.locator('input[name=name]').first().fill('Edição pendente');
    await page.locator('input[name=name]').first().press('Tab');
    await expect.poll(() => page.evaluate(() => window.linhasEditadas.includes(0))).toBe(true);
    await page.reload();
    liberar();
    await expect(page.locator('input[name=name]').first()).toHaveValue('Edição pendente');
    await expect.poll(() => page.evaluate(() => window.horarios[0]?.valor)).toBe('1,0800,2200');
    expect(await page.evaluate(() => window.linhasEditadas)).toContain(0);
  });

    test('não sobrescreve edição direta quando a busca de horários termina', async ({ page }) => {
      await abrirEditor(page);
      let liberar = () => {};
      const espera = new Promise<void>(resolve => { liberar = resolve; });
      let chamada = false;
      await page.route('https://api.foursquare.com/v2/**/hours**', async route => {
        chamada = true;
        await espera;
        await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
          meta: { code: 200 }, response: { hours: { timeframes: [{
            days: [1], open: [{ start: '0800', end: '2200' }], segments: []
          }] } }
        } });
      });
      await page.evaluate(() => {
        window.horarios[0] = null;
        window.testeBuscaHoras = window.carregarHorarioVenue(0, 'test-token');
      });
      await expect.poll(() => chamada).toBe(true);
      const campo = page.locator('input[name=hours]').first();
      await campo.fill('valor digitado');
      await expect.poll(() => page.evaluate(() => window.horarios[0]?.valor)).toBe('valor digitado');
      liberar();
      await page.evaluate(() => window.testeBuscaHoras);
      await expect(campo).toHaveValue('valor digitado');
      await expect.poll(() => page.evaluate(() => window.horarios[0]?.pendente)).toBe(true);
    });

    test('mantém a descrição remota não interpretável como texto seguro', async ({ page }) => {
      const texto = '<img src=x onerror=alert(1)>';
      const respostaHours = { hours: { timeframes: [{
        days: texto, open: [{ renderedTime: '08:00–22:00' }], segments: []
      }] } };
      await abrirEditor(page, false, { respostaHours });
      const campo = page.locator('input[name=hours]').first();
      await expect(campo).toHaveValue('');
      await campo.hover();
      const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
      await expect(tooltip).toContainText(texto);
      await expect(tooltip.locator('img')).toHaveCount(0);
    });
  test('importa, edita e envia hours no editor CSV sem validação local', async ({ page }) => {
    await abrirEditor(page);
    const response = await page.request.post('/4sqmet/load_csv.php', {
      multipart: {
        csv: {
          name: 'locais.csv', mimeType: 'text/csv',
          buffer: Buffer.from(`venue;name;hours\n${ids[0]};Teste;"1,0800,2200;2,0800,2200"\n`)
        }
      }
    });
    expect(response.ok()).toBeTruthy();
    await page.goto('/4sqmet/edit_csv.php');
    const campo = page.locator('input[name=hours]');
    await expect(campo).toHaveValue('1,0800,2200;2,0800,2200');
    const valor = 'texto inválido + &';
    await campo.fill(valor);
    await campo.press('Tab');
    const capturados: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      capturados.push(route.request().postData() || '');
      const resposta = capturados.length === 1
        ? { meta: { code: 400, errorType: 'param_error', errorDetail: 'invalid hours' } }
        : { meta: { code: 200 }, response: capturados.length === 2 ? { woes: [edicaoRegistrada] } : {} };
      await route.fulfill({
        status: capturados.length === 1 ? 400 : 200,
        headers: { 'access-control-allow-origin': '*' }, json: resposta
      });
    });
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect.poll(() => capturados.length).toBe(1);
    expect(new URLSearchParams(capturados[0]).get('hours')).toBe(valor);
    await expect(page.locator('#result0 img')).toHaveAttribute('alt', /Erro 400/);
    await expect(campo).toHaveValue(valor);
    await campo.fill('1,0800,1200;1,0800,1200,Oração');
    await campo.press('Tab');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect.poll(() => capturados.length).toBe(2);
    expect(new URLSearchParams(capturados[1]).get('hours')).toBe('1,0800,1200;1,0800,1200,Oração');
    await expect(page.locator('#result0 img')).toHaveAttribute('alt', 'Operação concluída com sucesso');
    await expect(page.locator('#result0')).not.toContainText('Rua');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect.poll(() => capturados.length).toBe(3);
    await expect(page.locator('#result0 img')).toHaveAttribute('alt', 'Resposta inconclusiva ao salvar horários');
    await expect(campo).toHaveValue('1,0800,1200;1,0800,1200,Oração');
  });

  test('não habilita nem exporta horários quando o campo não foi selecionado', async ({ page }) => {
    await abrirEditor(page);
    const requisitados: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
    });
    const form = new URLSearchParams({ textarea: ids[0] });
    form.append('campos3[]', 'nome');
    await page.request.post('/4sqmet/load.php', {
      headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: form.toString()
    });
    await page.goto('/4sqmet/edit.php');
    await expect.poll(() => page.evaluate(() => Boolean(window.csv?.[0]))).toBe(true);
    const estado = await page.evaluate(() => {
      const w = window as Window & { appBootstrap?: { editHours: boolean }; dijit?: { byId(id: string): unknown } };
      return { editHours: w.appBootstrap?.editHours, menu: Boolean(w.dijit?.byId('menu2ItemHours')), csv: w.csv[0] };
    });
    expect(estado.editHours).toBe(false);
    expect(estado.menu).toBe(false);
    expect(estado.csv).not.toContain('hours');
    expect(requisitados).toEqual([]);
  });

  test('mantém o campo Horas dimensionado em telas largas e estreitas', async ({ page }) => {
    await abrirEditor(page);
    for (const width of [1280, 720]) {
      await page.setViewportSize({ width, height: 900 });
      const medidas = await page.locator('input[name=hours]').first().evaluate(input => {
        const widget = input.closest('.dijitTextBox');
        const form = input.closest('form');
        if (!widget || !form) throw new Error('Campo ou formulário não encontrado');
        const caixa = widget.getBoundingClientRect();
        const linha = form.getBoundingClientRect();
        return { width: caixa.width, right: caixa.right, formRight: linha.right };
      });
      expect(medidas.width).toBeGreaterThanOrEqual(160);
      expect(medidas.width).toBeLessThanOrEqual(600);
      expect(medidas.right).toBeLessThanOrEqual(medidas.formRight + 1);
    }
  });

  test('exibe intervalos legíveis mesmo quando há segmentos especiais', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [1, 2], open: [{ start: '2200', end: '+0230' }], segments: [{ label: 'especial' }]
    }] } } });
    const campo = page.locator('input[name=hours]').first();
    await expect(campo).toHaveValue('1,2200,+0230;2,2200,+0230');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Seg–Ter: 22:00–02:30 (dia seguinte)');
    await expect(tooltip).toContainText('especial');
  });

  test('mostra o horário de 24 horas como período contínuo', async ({ page }) => {
    const requisitados: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
    });
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [1, 2, 3, 4, 5, 6, 7], open: [{ renderedTime: '00:00–00:00' }], segments: []
    }] } } });
    expect(requisitados).toHaveLength(2);
    await expect(page.locator('input[name=hours]').first()).toHaveValue(
      [1, 2, 3, 4, 5, 6, 7].map(dia => `${dia},0000,2400`).join(';')
    );
    await page.locator('input[name=hours]').first().hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Seg–Dom: 24 horas');
  });

  test('mostra as três representações de 24 horas sem modificar os valores da API', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [
      { days: [1, 3], open: [{ start: '0000', end: '+0000' }], segments: [] },
      { days: [2], open: [{ start: '0000', end: '2359' }], segments: [] },
      { days: [4], open: [{ start: '0000', end: '2400' }], segments: [] }
    ] } } });
    const campo = page.locator('input[name=hours]').first();
    const valor = '1,0000,+0000;2,0000,2359;3,0000,+0000;4,0000,2400';
    await expect(campo).toHaveValue(valor);
    await campo.hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true })).toContainText('Seg–Qui: 24 horas');
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page);
    await expect(page.locator('#hoursContainer')).toContainText('24 horas');
    await page.locator('#hoursPasteNew').fill('sex 09:00–17:00');
    await page.getByRole('button', { name: 'Importar' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(campo).toHaveValue(valor + ';5,0900,1700');
    let payload: string | null = null;
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payload = route.request().postData();
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payload).not.toBeNull();
    expect(new URLSearchParams(payload || '').get('hours')).toBe(valor + ';5,0900,1700');
  });

  test('consolida horários gerais antes dos rótulos sem alterar o valor enviado', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const valor = '1,0700,0800,Teste;1,1100,1200;1,1100,1200,Lojas;2,1100,1200,Lojas;2,1100,1200;2,0700,0800,Teste';
    await campo.fill(valor);
    await campo.press('Tab');
    await campo.hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true }))
      .toContainText('Seg–Ter: 07:00–08:00, 11:00–12:00, Teste: 07:00–08:00, Lojas: 11:00–12:00');
    await expect(campo).toHaveValue(valor);

    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await expect(page.locator('#hoursContainer .hours-time')).toHaveText([
      '11:00–12:00', 'Teste: 07:00–08:00', 'Lojas: 11:00–12:00'
    ]);
    await page.locator('#cancelHoursButton').click();
    let payload = '';
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payload = route.request().postData() || '';
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payload).not.toBe('');
    expect(new URLSearchParams(payload).get('hours')).toBe(valor);
  });

  test('consolida intervalos sobrepostos, consecutivos e contidos como o editor oficial', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const valor = '4,0800,1200;4,1000,1300,Oração;5,0800,1200;5,1200,1400,Oração;6,0800,1800;6,1000,1200,Oração';
    await campo.fill(valor);
    await campo.press('Tab');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Qui: 08:00–13:00, Oração: 10:00–13:00');
    await expect(tooltip).toContainText('Sex: 08:00–14:00, Oração: 12:00–14:00');
    await expect(tooltip).toContainText('Sáb: 08:00–18:00, Oração: 10:00–12:00');
    await expect(campo).toHaveValue(valor);
    expect(await page.evaluate(() => window.horarios[0]?.valor)).toBe(valor);
  });

  test('agrupa horários iguais em dias não consecutivos na tooltip e na modal', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const valor = '1,1130,2200;2,1130,2200;3,1130,2200;4,1130,2200;5,1100,2200;6,1100,2200;7,1130,2200';
    await campo.fill(valor);
    await campo.press('Tab');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Seg–Qui, Dom: 11:30–22:00');
    await expect(tooltip).toContainText('Sex–Sáb: 11:00–22:00');

    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, true);
    await page.locator('#hoursPasteNew').fill(valor);
    await page.getByRole('button', { name: 'Importar' }).click();
    await expect(page.locator('#hoursContainer .categoria')).toHaveCount(2);
    await expect(page.locator('#hoursContainer')).toContainText('seg–qui, dom');
    await expect(page.locator('#hoursContainer')).toContainText('sex–sáb');
  });

  test('apresenta intervalos nomeados complementares após todos os horários do dia', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const valor = [1, 2, 3, 4, 5].map(dia => `${dia},0800,1800`)
      .concat('6,0800,1200', '6,0800,1200,Oração', '6,1300,1600,Limpeza semanal').join(';');
    await campo.fill(valor);
    await campo.press('Tab');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Seg–Sex: 08:00–18:00');
    await expect(tooltip).toContainText('Sáb: 08:00–12:00, 13:00–16:00, Oração: 08:00–12:00, Limpeza semanal: 13:00–16:00');
    await expect(tooltip.locator('strong')).toHaveText(['Seg–Sex:', 'Sáb:', 'Oração:', 'Limpeza semanal:', 'Dom:']);
    const linhas = (await tooltip.innerText()).split('\n');
    expect(linhas).toContain('Sáb: 08:00–12:00, 13:00–16:00, Oração: 08:00–12:00, Limpeza semanal: 13:00–16:00');
    await expect(campo).toHaveValue(valor);
  });

  test('mantém rótulos como texto ao destacar os dias da tooltip', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    await campo.fill('6,0800,1200,<img src=x onerror=alert(1)>');
    await campo.press('Tab');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Sáb: 08:00–12:00, <img src=x onerror=alert(1)>: 08:00–12:00');
    await expect(tooltip.locator('img')).toHaveCount(0);
    await expect(tooltip.locator('strong')).toHaveText(['Seg–Sex, Dom:', 'Sáb:', '<img src=x onerror=alert(1)>:']);
  });

  test('consolida intervalos de 24 horas e madrugada preservando os rótulos', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const valor = '1,0000,2359;1,1000,1200,Oração;2,2200,+0200;2,2300,+0300,Bar';
    await campo.fill(valor);
    await campo.press('Tab');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Seg: 24 horas, Oração: 10:00–12:00');
    await expect(tooltip).toContainText('Ter: 22:00–03:00 (dia seguinte), Bar: 23:00–03:00 (dia seguinte)');
    await expect(campo).toHaveValue(valor);
  });

  test('exibe o mesmo intervalo geral com ou sem segmento geral explícito', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    const campo = page.locator('input[name=hours]').first();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    for (const valor of ['6,0800,1200,Oração', '6,0800,1200;6,0800,1200,Oração']) {
      await campo.fill(valor);
      await campo.press('Tab');
      await page.mouse.move(0, 0);
      await campo.hover();
      await expect(tooltip).toContainText('Sáb: 08:00–12:00, Oração: 08:00–12:00');
      await expect(campo).toHaveValue(valor);
    }
  });

  test('interpreta segmento nomeado sem horário geral retornado pela API', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [6], open: [], segments: [{ start: '0800', end: '1200', label: 'Oração' }]
    }] } } });
    const campo = page.locator('input[name=hours]').first();
    await expect(campo).toHaveValue('6,0800,1200,Oração');
    await campo.hover();
    await expect(page.locator('.dijitTooltipContainer').filter({ visible: true }))
      .toContainText('Sáb: 08:00–12:00, Oração: 08:00–12:00');
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await expect(page.locator('#hoursContainer .hours-time')).toHaveText(['Oração: 08:00–12:00']);
    await page.locator('#cancelHoursButton').click();
    await expect(campo).toHaveValue('6,0800,1200,Oração');
  });

  test('interpreta a resposta real da API com horários gerais consolidados e rótulos', async ({ page }) => {
    const timeframes = [
      { days: [4], open: [{ start: '0800', end: '1300' }], segments: [{ start: '1000', end: '1300', label: 'Oração' }] },
      { days: [5], open: [{ start: '0800', end: '1400' }], segments: [{ start: '1200', end: '1400', label: 'Oração' }] },
      { days: [6], open: [{ start: '0800', end: '1800' }], segments: [{ start: '1000', end: '1200', label: 'Oração' }] }
    ];
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes } } });
    const campo = page.locator('input[name=hours]').first();
    const valor = '4,0800,1300;4,1000,1300,Oração;5,0800,1400;5,1200,1400,Oração;6,0800,1800;6,1000,1200,Oração';
    await expect(campo).toHaveValue(valor);
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Qui: 08:00–13:00, Oração: 10:00–13:00');
    await expect(tooltip).toContainText('Sex: 08:00–14:00, Oração: 12:00–14:00');
    await expect(tooltip).toContainText('Sáb: 08:00–18:00, Oração: 10:00–12:00');
    expect(await page.evaluate(() => window.horarios[0]?.conhecido)).toBe(true);
  });

  test('exibe a grade base e o rótulo Lojas para horários com segmentos especiais e permite salvar', async ({ page }) => {
    const requisitados: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
    });
    const respostaHours = { hours: { timeframes: [
      { days: [1, 2, 3, 4, 5, 6], open: [{ renderedTime: '11:00–23:00' }], segments: [] },
      { days: [7], open: [{ renderedTime: '11:00–21:00' }], segments: [{
        start: '1400', end: '2000', label: 'Lojas'
      }] }
    ] } };
    await abrirEditor(page, false, { respostaHours });
    expect(requisitados).toHaveLength(2);
    const campo = page.locator('input[name=hours]').first();
    await expect(campo).toHaveValue(
      '1,1100,2300;2,1100,2300;3,1100,2300;4,1100,2300;5,1100,2300;6,1100,2300;7,1100,2100;7,1400,2000,Lojas'
    );
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('Dom: 11:00–21:00');
    await expect(tooltip).toContainText('Lojas: 14:00–20:00');
    const proposta = '1,1000,2200;2,1000,2200;3,1100,2300;4,1100,2300;5,1100,2300;6,1100,2300;7,1100,2100;7,1400,2000,Lojas';
    await campo.fill(proposta);
    await campo.press('Tab');
    let payload = '';
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payload = route.request().postData() || '';
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payload).not.toBe('');
    expect(new URLSearchParams(payload).get('hours')).toBe(proposta);
  });

  test('a modal preserva e envia o rótulo existente ao substituir horários do mesmo dia', async ({ page }) => {
    const respostaHours = { hours: { timeframes: [
      { days: [1, 2, 3, 4, 5, 6], open: [{ start: '1100', end: '2300' }], segments: [] },
      { days: [7], open: [{ start: '1100', end: '2100' }], segments: [{
        start: '1400', end: '2000', label: 'Lojas'
      }] }
    ] } };
    await abrirEditor(page, false, { respostaHours });
    await abrirHoras(page, false);
    await expect(page.locator('#hoursContainer')).toContainText('Lojas: 14:00–20:00');
    await page.locator('#hoursEditTab [data-hours-day="7"]').click();
    await page.locator('#hoursEditStart').fill('12:00');
    await page.locator('#hoursEditEnd').fill('18:00');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();

    const esperado = '1,1100,2300;2,1100,2300;3,1100,2300;4,1100,2300;5,1100,2300;6,1100,2300;7,1200,1800;7,1400,2000,Lojas';
    const valores = await page.evaluate(() => window.horarios.map(h => h?.valor));
    expect(valores).toEqual([esperado, esperado]);

    const payloads: string[] = [];
    await page.route('https://api.foursquare.com/v2/**/proposeedit', async route => {
      payloads.push(route.request().postData() || '');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: [] }
      } });
    });
    await page.evaluate(() => window.salvarVenues());
    await expect.poll(() => payloads.length).toBe(2);
    expect(payloads.map(payload => new URLSearchParams(payload).get('hours'))).toEqual([esperado, esperado]);
  });

  for (const parcial of [false, true]) {
    test(`reconhece que não há horários nos dados ${parcial ? 'parciais' : 'completos'} sem pedir confirmação`, async ({ page }) => {
      const requisitados: string[] = [];
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
      });
      const venues = ids.map(id => ({
        id, name: `Local ${id}`, categories: [], location: { lat: -30, lng: -51 },
        contact: {}, stats: { checkinsCount: 0, usersCount: 0, tipCount: 0 }, hours: {}
      }));
      await abrirEditor(page, false, { venues, parcial });
      expect(requisitados).toEqual([]);
      expect(await page.evaluate(() => window.horarios.map(h => h?.estado))).toEqual(['sem-horarios', 'sem-horarios']);
      const campo = page.locator('input[name=hours]').first();
      await expect(campo).toHaveValue('');
      await campo.hover();
      await expect(page.locator('.dijitTooltipContainer').filter({ visible: true }))
        .toContainText('Nenhum horário cadastrado');

      let confirmacoes = 0;
      page.on('dialog', async dialog => { confirmacoes++; await dialog.accept(); });
      await abrirHoras(page, false);
      await page.locator('#hoursEditTab [data-hours-day="1"]').click();
      await page.locator('#hoursEditStart').fill('09:00');
      await page.locator('#hoursEditEnd').fill('17:00');
      await page.getByRole('button', { name: 'Adicionar', exact: true }).filter({ visible: true }).click();
      await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
      expect(confirmacoes).toBe(0);
      expect(await page.evaluate(() => window.horarios.map(h => h?.valor))).toEqual([
        '1,0900,1700', '1,0900,1700'
      ]);
    });
  }

  test('trata hours vazio no endpoint como ausência confirmada de horários', async ({ page }) => {
    const requisitados: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.hostname === 'api.foursquare.com' && url.pathname.endsWith('/hours')) requisitados.push(url.pathname);
    });
    await abrirEditor(page, false, { respostaHours: { hours: {} } });
    expect(requisitados).toEqual(ids.map(id => `/v2/venues/${id}/hours`));
    expect(await page.evaluate(() => window.horarios.map(h => h?.estado))).toEqual(['sem-horarios', 'sem-horarios']);
    expect(await page.evaluate(() => window.horarios.map(h => h?.valor))).toEqual(['', '']);
  });

  test('avisa em singular quando o horário existente do único local é ilegível', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: { hours: { timeframes: [{
      days: [1], open: [{ start: 'bad', end: 'value' }], segments: []
    }] } } });
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const mensagem = await responderConfirmacaoHoras(page, false);
    expect(mensagem).toContain(`Os horários existentes do local ${ids[0]} não puderam ser lidos.`);
    expect(mensagem).not.toContain('dos locais');
    await expect(page.locator('#dlg_hours')).toBeVisible();
  });

  test('mantém estado desconhecido se o endpoint não retornar o campo hours', async ({ page }) => {
    await abrirEditor(page, false, { respostaHours: {} });
    expect(await page.evaluate(() => window.horarios.map(h => h?.estado))).toEqual(['desconhecido', 'desconhecido']);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page, false);
    await page.locator('#hoursEditTab [data-hours-day="2"]').click();
    await page.locator('#hoursEditStart').fill('09:00');
    await page.locator('#hoursEditEnd').fill('17:00');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const mensagem = await responderConfirmacaoHoras(page, false);
    expect(mensagem).toContain(`Os horários do local ${ids[0]} não foram retornados.`);
    await expect(page.locator('#dlg_hours')).toBeVisible();
  });

  test('seleciona Horas no fluxo de URL direta', async ({ page }) => {
    await abrirEditor(page);
    const response = await page.request.get(`/4sqmet/load.php?venues=${ids[0]}`);
    expect(response.ok()).toBeTruthy();
    await page.goto('/4sqmet/edit.php');
    await expect.poll(() => page.evaluate(() => {
      const w = window as Window & { appBootstrap?: { editHours: boolean } };
      return w.appBootstrap?.editHours;
    })).toBe(true);
    await expect.poll(() => page.evaluate(() => window.csv?.[0]?.includes('hours'))).toBe(true);
  });
});

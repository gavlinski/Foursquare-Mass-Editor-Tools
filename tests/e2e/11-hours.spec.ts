import { test, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    dijit?: unknown;
    horarios: Array<{
      conhecido: boolean;
      segmentos: Array<{ dia: number; inicio: string; fim: string }>;
      valor: string;
      pendente: boolean;
    } | null>;
    csv: string[][];
    linhasEditadas: number[];
    salvarVenues(): void;
    retryRequest(index: number): void;
    carregarHorarioVenue(index: number, token: string): Promise<void>;
    testeBuscaHoras: Promise<void>;
  }
}

test.use({ storageState: { cookies: [], origins: [] } });

const ids = ['650357c46060344f05e24d63', '650357c46060344f05e24d64'];

async function abrirEditor(page: Page, hoursIncompletos = false, options: {
  venues?: Array<Record<string, unknown>>;
  parcial?: boolean;
  respostaHours?: object;
  campos?: string[];
} = {}) {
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
  form.set('textarea', ids.join('\n'));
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
  await page.waitForFunction(() => {
    const w = window as Window & { dijit?: { byId(id: string): unknown } };
    return Boolean(w.dijit?.byId('menu2ItemHours'));
  }, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => {
    const w = window as Window & { horarios?: Array<{ conhecido: boolean }> };
    return w.horarios?.filter(Boolean).length || 0;
  }), { timeout: 30_000 }).toBe(ids.length);
}

async function abrirHoras(page: Page) {
  await page.getByRole('button', { name: 'Mais' }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).hover();
  await page.getByRole('menuitem', { name: 'Horas' }).click();
  await expect(page.locator('#dlg_hours')).toBeVisible();
  await expect(page.locator('#hoursStatus')).toContainText('Configure os dias', { timeout: 15_000 });
}

test.describe('Edição de horas', () => {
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
    await page.locator('#hoursPaste').fill('ter 09:00–12:00, 13:00–22:00');
    await page.getByRole('button', { name: 'Importar horários' }).click();
    await expect(page.locator('#hoursIntervals li')).toHaveCount(2);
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
    await page.locator('#hoursPaste').fill('seg–sex 08:00–12:00, 13:00–22:00\nsáb 09:00–13:00');
    await page.getByRole('button', { name: 'Importar horários' }).click();
    await expect(page.locator('#hoursIntervals li')).toHaveCount(11);
    await page.locator('#hoursPaste').fill('seg 08:00–12:00\ntexto inválido');
    await page.getByRole('button', { name: 'Importar horários' }).click();
    await expect(page.locator('#hoursStatus')).toContainText('inválida');
    await expect(page.locator('#hoursIntervals li')).toHaveCount(11);
    await page.locator('#hoursPaste').fill('1,0800,2200:');
    await page.getByRole('button', { name: 'Importar horários' }).click();
    await expect(page.locator('#hoursStatus')).toContainText('inválido');
    await expect(page.locator('#hoursIntervals li')).toHaveCount(11);
    await page.getByRole('button', { name: '24/7' }).click();
    await expect(page.locator('#hoursIntervals li')).toHaveCount(7);
    await page.getByRole('dialog', { name: 'Horas' }).getByLabel('Cancelar').last().click();
    const pendentes = await page.evaluate(() => (window as Window & { linhasEditadas: number[] }).linhasEditadas);
    expect(pendentes).toEqual([]);
  });

  test('aplica 24/7, fecha um dia e mantém o CSV alinhado', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.getByRole('button', { name: '24/7' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const snapshot = await page.evaluate(() => {
      const w = window as Window & { csv: string[][]; horarios: Array<{ valor: string }> };
      return { csv: w.csv, horarios: w.horarios.map(item => item?.valor) };
    });
    const esperado = [1, 2, 3, 4, 5, 6, 7].map(dia => `${dia},0000,2400`).join(';');
    expect(snapshot.horarios).toEqual([esperado, esperado]);
    expect(snapshot.csv.slice(1).every(row => row.length === snapshot.csv[0].length)).toBeTruthy();
    expect(snapshot.csv[1][snapshot.csv[0].indexOf('hours')]).toBe(`"${esperado}"`);
    await abrirHoras(page);
    await page.locator('input[name=hoursDay][value="2"]').check();
    await page.getByRole('button', { name: 'Fechado nos dias selecionados' }).click();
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
    await page.locator('#hoursPaste').fill('seg 08:00–22:00');
    await page.getByRole('button', { name: 'Importar horários' }).click();
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('#dlg_hours')).toBeVisible();
    expect(await page.evaluate(() => (window as Window & { linhasEditadas: number[] }).linhasEditadas)).toEqual([]);
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    const values = await page.evaluate(() =>
      window.horarios.map(item => item?.valor)
    );
    expect(values[1]).toBe('1,0800,2200');
    expect(values[0]).toContain('6,0800,2200');
  });

  test('mantém a edição pendente após rejeição da API', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    await page.getByRole('button', { name: '24/7' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await page.route('https://api.foursquare.com/v2/**/proposeedit', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { meta: { code: 200 }, response: { woes: [{ message: 'rejeitado' }] } }
    }));
    await page.evaluate(() => (window as Window & { salvarVenues(): void }).salvarVenues());
    await expect(page.locator('#result0 img[alt*="rejeitou"]')).toBeVisible();
    const resultado = await page.evaluate(() => {
      const w = window as Window & { linhasEditadas: number[]; horarios: Array<{ pendente: boolean }> };
      return { linhas: w.linhasEditadas, pendentes: w.horarios.map(item => item?.pendente) };
    });
    expect(resultado.linhas).toEqual([0, 1]);
    expect(resultado.pendentes).toEqual([true, true]);
  });

  test('TimeTextBox configura madrugada somente para o local selecionado', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page);
    await page.locator('input[name=hoursDay][value="7"]').check();
    await page.locator('#hoursStart').fill('22:00');
    await page.locator('#hoursEnd').fill('02:30');
    await page.locator('#hoursNextDay').check();
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await expect(page.locator('#hoursStatus')).toContainText('adicionado');
    await expect(page.locator('#hoursIntervals')).toContainText('22:00–02:30 (dia seguinte)');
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
    await campo.fill('');
    await campo.press('Tab');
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
        await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
          meta: { code: 200 }, response: { woes: ['invalid hours'] }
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
  test('impede remover a semana inteira enquanto o contrato v2 não é conhecido', async ({ page }) => {
    await abrirEditor(page);
    await abrirHoras(page);
    for (let dia = 1; dia <= 7; dia++) await page.locator(`input[name=hoursDay][value="${dia}"]`).check();
    await page.getByRole('button', { name: 'Fechado nos dias selecionados' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await expect(page.locator('#hoursStatus')).toContainText('Não é possível remover todos');
    expect(await page.evaluate(() => (window as Window & { linhasEditadas: number[] }).linhasEditadas)).toEqual([]);
  });

  test('retry de rejeição reaproveita a edição pendente', async ({ page }) => {
    await abrirEditor(page);
    await page.evaluate(() => {
      const w = window as Window & { dijit: { byId(id: string): { set(name: string, value: boolean): void } } };
      w.dijit.byId('selecao0').set('checked', true);
    });
    await abrirHoras(page);
    await page.getByRole('button', { name: '24/7' }).click();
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
    await page.locator('#hoursPaste').fill('seg 09:00–22:00');
    await page.getByRole('button', { name: 'Importar horários' }).click();
    await page.getByRole('button', { name: 'OK', exact: true }).filter({ visible: true }).click();
    await abrirHoras(page);
    const segmentos = '1,0800,2200;2,0800,2200;3,0800,2200;4,0800,2200;5,0800,2200;6,0800,2200';
    await page.locator('#hoursPaste').fill(segmentos);
    await page.getByRole('button', { name: 'Importar horários' }).click();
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
    await page.locator('#hoursPaste').fill('seg 09:00–17:00');
    await page.getByRole('button', { name: 'Importar horários' }).click();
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
    await page.locator('#hoursPaste').fill('seg 09:00–17:00');
    await page.getByRole('button', { name: 'Importar horários' }).click();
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
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        meta: { code: 200 }, response: { woes: ['invalid hours'] }
      } });
    });
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect.poll(() => capturados.length).toBe(1);
    expect(new URLSearchParams(capturados[0]).get('hours')).toBe(valor);
    await expect(page.locator('#result0 img')).toHaveAttribute('alt', 'Horários rejeitados');
    await expect(campo).toHaveValue(valor);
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
    await expect(campo).toHaveValue('');
    await campo.hover();
    const tooltip = page.locator('.dijitTooltipContainer').filter({ visible: true });
    await expect(tooltip).toContainText('seg, ter: 22:00–02:30 (dia seguinte)');
    await expect(tooltip).toContainText('detalhes adicionais não interpretados');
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

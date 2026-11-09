import { test, expect } from '@playwright/test';
import path from 'node:path';

type FlagRequest = {
  method: string;
  endpoint: string;
  action: string;
  data: string;
  index: number;
};

type HarnessWidget = {
  value?: string;
  update?: () => void;
  show?: () => void;
  hide?: () => void;
  setChecked?: (checked: boolean) => void;
  get?: (name: string) => boolean | number | undefined;
  set: (name?: string, value?: unknown) => void;
  setAttribute: (name?: string, value?: unknown) => void;
};

type FlagHarnessWindow = Window & {
  appBootstrap: { oauthToken: string };
  dojo: {
    require: (moduleName: string) => void;
    ready: (callback: () => void) => void;
    addOnLoad: (callback: () => void) => void;
    query: (selector: string) => Element[];
    byId: (id: string) => HTMLElement | null;
    cookie: () => undefined;
  };
  dijit: {
    byId: (id: string) => HarnessWidget;
  };
  totalSelecionadas: number;
  debugInfo: (...values: unknown[]) => void;
  debugLog: (...values: unknown[]) => void;
  sinalizarVenues: (problema: string) => void;
  atualizarSinalizadas: (index: number, timeout: boolean) => void;
  xmlhttpRequest: (method: string, endpoint: string, action: string, data: string, index: number) => void;
  desabilitarLinha: (index: number) => void;
  __flagRequests: FlagRequest[];
  __flagCallbacks: number;
  __rangeValues: { start: number; end: number };
  aplicarSelecaoIntervalo: (checked: boolean) => void;
};

async function prepararHarness(page: import('@playwright/test').Page, checkins: number[]) {
  const rows = checkins.map((value, index) => `
    <section id="linha${index}">
      <form>
        <input id="selecao${index}" type="checkbox" name="selecao" value="${index}" checked>
        <input type="hidden" name="venue" value="venue-${index}">
        <input id="vcc${index}" value="${value}">
        <span id="result${index}"></span>
      </form>
    </section>
  `).join('');

  await page.setContent(rows);
  await page.evaluate(() => {
    const editor = window as unknown as FlagHarnessWindow;
    const controls: Record<string, HarnessWidget> = {};

    editor.appBootstrap = { oauthToken: 'mock-token' };
    editor.__rangeValues = { start: 1, end: 1 };
    editor.dojo = {
      require: () => undefined,
      ready: () => undefined,
      addOnLoad: () => undefined,
      query: selector => Array.from(document.querySelectorAll(selector)),
      byId: id => document.getElementById(id),
      cookie: () => undefined
    };
    editor.dijit = {
      byId: id => {
        const input = document.getElementById(id) as HTMLInputElement | null;
        if (input && input.type === 'checkbox') {
          return {
            get: name => name === 'checked' ? input.checked : name === 'disabled' ? input.disabled : undefined,
            setChecked: checked => { input.checked = checked; },
            set: (name, value) => {
              if (name === 'checked') input.checked = Boolean(value);
            },
            setAttribute: () => undefined
          };
        }
        if (id === 'selectRangeStart' || id === 'selectRangeEnd') {
          return {
            get: () => id === 'selectRangeStart' ? editor.__rangeValues.start : editor.__rangeValues.end,
            set: () => undefined,
            setAttribute: () => undefined
          };
        }
        if (!controls[id]) {
          controls[id] = {
            update: () => undefined,
            show: () => undefined,
            hide: () => undefined,
            set: () => undefined,
            setAttribute: () => undefined
          };
        }
        return controls[id];
      }
    };
    editor.debugInfo = () => undefined;
    editor.debugLog = () => undefined;
  });
  await page.addScriptTag({ path: path.resolve(process.cwd(), 'js/4sq.js') });
  await page.evaluate(() => {
    const editor = window as unknown as FlagHarnessWindow;
    editor.__flagRequests = [];
    editor.__flagCallbacks = 0;
    editor.totalSelecionadas = document.querySelectorAll('input[name="selecao"]:checked').length;
    editor.desabilitarLinha = index => {
      const checkbox = document.getElementById(`selecao${index}`) as HTMLInputElement;
      checkbox.checked = false;
    };
    editor.xmlhttpRequest = (method, endpoint, action, data, index) => {
      editor.__flagRequests.push({ method, endpoint, action, data, index });
      window.setTimeout(() => {
        const problem = new URLSearchParams(data).get('problem');
        if (!['public', 'private', 'not_closed', 'un_delete'].includes(problem || '')) {
          editor.desabilitarLinha(index);
        }
        editor.atualizarSinalizadas(index, false);
        editor.__flagCallbacks++;
      }, 0);
    };
  });
}

test.describe('Seleção após sinalização mockada', () => {
  test('marca um intervalo inclusivo e preserva as seleções externas', async ({ page }) => {
    await prepararHarness(page, [30, 20, 10, 5, 1]);

    const checked = await page.evaluate(() => {
      const editor = window as unknown as FlagHarnessWindow;
      const checkboxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="selecao"]'));
      checkboxes.forEach((checkbox, index) => {
        checkbox.checked = [false, false, true, false, false][index];
      });
      editor.__rangeValues = { start: 2, end: 4 };
      editor.aplicarSelecaoIntervalo(true);
      return checkboxes.map(checkbox => checkbox.checked);
    });

    expect(checked).toEqual([false, true, true, true, false]);
  });

  test('desmarca um intervalo inclusivo, preserva o exterior e ignora checkboxes desabilitados', async ({ page }) => {
    await prepararHarness(page, [30, 20, 10, 5, 1]);

    const checked = await page.evaluate(() => {
      const editor = window as unknown as FlagHarnessWindow;
      const checkboxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="selecao"]'));
      checkboxes.forEach((checkbox, index) => {
        checkbox.checked = [true, true, true, true, true][index];
      });
      checkboxes[2].disabled = true;
      editor.__rangeValues = { start: 2, end: 4 };
      editor.aplicarSelecaoIntervalo(false);
      return checkboxes.map(checkbox => checkbox.checked);
    });

    expect(checked).toEqual([true, false, true, false, true]);
  });

  test('mantém a seleção em sinalizações comuns que não desabilitam as linhas', async ({ page }) => {
    await prepararHarness(page, [30, 20, 10]);

    await page.evaluate(() => (window as unknown as FlagHarnessWindow).sinalizarVenues('public'));
    await page.waitForFunction(() => {
      const editor = window as unknown as FlagHarnessWindow;
      return editor.__flagCallbacks === 3;
    });

    const result = await page.evaluate(() => {
      const editor = window as unknown as FlagHarnessWindow;
      return {
        requests: editor.__flagRequests,
        checked: Array.from(document.querySelectorAll<HTMLInputElement>('input[name="selecao"]'))
          .map(checkbox => checkbox.checked)
      };
    });

    expect(result.requests).toHaveLength(3);
    expect(result.requests.map(request => request.endpoint)).toEqual([
      'https://api.foursquare.com/v2/venues/venue-0/flag',
      'https://api.foursquare.com/v2/venues/venue-1/flag',
      'https://api.foursquare.com/v2/venues/venue-2/flag'
    ]);
    expect(result.requests.every(request => request.method === 'POST' && request.action === 'flag')).toBe(true);
    expect(result.checked).toEqual([true, true, true]);
  });

  test('marca todas as venues para event_over sem chamar a API real', async ({ page }) => {
    await prepararHarness(page, [30, 20, 10]);

    await page.evaluate(() => (window as unknown as FlagHarnessWindow).sinalizarVenues('event_over'));
    await page.waitForFunction(() => {
      const editor = window as unknown as FlagHarnessWindow;
      return editor.__flagCallbacks === 3;
    });

    const result = await page.evaluate(() => {
      const editor = window as unknown as FlagHarnessWindow;
      return {
        venues: editor.__flagRequests.map(request => request.endpoint.split('/').at(-2)),
        checked: Array.from(document.querySelectorAll<HTMLInputElement>('input[name="selecao"]'))
          .map(checkbox => checkbox.checked)
      };
    });

    expect(result.venues).toEqual(['venue-0', 'venue-1', 'venue-2']);
    expect(result.checked).toEqual([false, false, false]);
  });

  test('reserva a venue com mais check-ins para a sinalização duplicate', async ({ page }) => {
    await prepararHarness(page, [30, 20]);

    await page.evaluate(() => (window as unknown as FlagHarnessWindow).sinalizarVenues('duplicate'));
    await page.waitForFunction(() => {
      const editor = window as unknown as FlagHarnessWindow;
      return editor.__flagCallbacks === 1;
    });

    const result = await page.evaluate(() => {
      const editor = window as unknown as FlagHarnessWindow;
      return {
        requests: editor.__flagRequests,
        checked: Array.from(document.querySelectorAll<HTMLInputElement>('input[name="selecao"]'))
          .map(checkbox => checkbox.checked)
      };
    });

    expect(result.requests).toHaveLength(1);
    expect(result.requests[0].endpoint).toBe('https://api.foursquare.com/v2/venues/venue-1/flag');
    expect(new URLSearchParams(result.requests[0].data).get('venueId')).toBe('venue-0');
    expect(result.checked).toEqual([false, false]);
  });
});

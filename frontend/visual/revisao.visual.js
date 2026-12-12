import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const sobrepoe = (a, b) => a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
const dentro = (a, c) => a.x >= c.x - 1 && a.r <= c.r + 1 && a.y >= c.y - 1 && a.b <= c.b + 1;

async function medirConferencia(page) {
  return page.evaluate(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    const janela = document.querySelector('.fadein');
    return {
      larguraTela: innerWidth,
      larguraPagina: document.documentElement.scrollWidth,
      janela: { ...r(janela), rolaProLado: janela.scrollWidth > janela.clientWidth + 1 },
      kpis: [...document.querySelectorAll('.rx-kpi')].map(k => { const v = k.querySelector('.rx-kpi-v'); return { caixa: r(k), valor: r(v), cortado: v.scrollWidth > v.clientWidth + 1 }; }),
      linhas: [...document.querySelectorAll('[data-testid="linha-revisao"]')].map(l => {
        const filhos = [...l.children];
        const valor = l.querySelector('.rx-valor');
        return {
          desc: l.querySelector('.rx-desc').textContent,
          linha: r(l),
          partes: Object.fromEntries(['chk', 'data', 'desc', 'natureza', 'categoria', 'valor'].map((n, i) => [n, r(filhos[i])])),
          selects: [...l.querySelectorAll('select.rx-sel:not(.rx-sel-mini)')].map(s => ({ ...r(s), cortado: false })),
          valorUmaLinha: valor.getBoundingClientRect().height < parseFloat(getComputedStyle(valor).lineHeight || 20) * 1.6 || valor.getBoundingClientRect().height < 28,
          valorCortado: valor.scrollWidth > valor.clientWidth + 1,
        };
      }),
      rodape: [...document.querySelectorAll('.rx-rodape button')].map(r),
      chips: [...document.querySelectorAll('.rx-chip')].map(r),
    };
  });
}

for (const tema of ['claro', 'escuro']) {
  test(`conferência do extrato bem diagramada — tema ${tema}`, async ({ page }, info) => {
    await page.goto(`/visual/revisao.html?tema=${tema}`);
    await page.getByTestId('linha-revisao').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const tela = info.project.name;
    mkdirSync('visual/capturas', { recursive: true });
    await page.screenshot({ path: `visual/capturas/conferencia-${tela}-${tema}.png`, fullPage: false });
    await page.locator('.fadein').screenshot({ path: `visual/capturas/conferencia-inteira-${tela}-${tema}.png` });
    const m = await medirConferencia(page);

    expect(m.larguraPagina, 'sem rolagem para o lado').toBeLessThanOrEqual(m.larguraTela);
    expect(m.janela.rolaProLado, 'janela sem rolagem para o lado').toBe(false);
    expect(m.linhas).toHaveLength(8);
    for (const k of m.kpis) expect(k.cortado, 'número do resumo inteiro').toBe(false);
    for (const l of m.linhas) {
      for (const [n, c] of Object.entries(l.partes)) expect(dentro(c, l.linha), `"${l.desc}": ${n} dentro da linha`).toBe(true);
      const nomes = Object.keys(l.partes);
      for (let i = 0; i < nomes.length; i++) for (let j = i + 1; j < nomes.length; j++) {
        expect(sobrepoe(l.partes[nomes[i]], l.partes[nomes[j]]), `"${l.desc}": ${nomes[i]} × ${nomes[j]}`).toBe(false);
      }
      expect(l.valorCortado, `"${l.desc}": valor inteiro`).toBe(false);
      expect(l.valorUmaLinha, `"${l.desc}": valor em uma linha`).toBe(true);
      for (const s of l.selects) { expect(s.h).toBeGreaterThanOrEqual(32); expect(s.w, `"${l.desc}": seletor largo o bastante`).toBeGreaterThanOrEqual(tela === 'celular' ? 120 : 150); }
    }
    // Botões do rodapé dentro da janela e sem um por cima do outro
    for (const b of m.rodape) { expect(dentro(b, m.janela)).toBe(true); expect(b.h).toBeGreaterThanOrEqual(32); }
    for (let i = 0; i < m.rodape.length; i++) for (let j = i + 1; j < m.rodape.length; j++) expect(sobrepoe(m.rodape[i], m.rodape[j])).toBe(false);
    for (let i = 0; i < m.chips.length; i++) for (let j = i + 1; j < m.chips.length; j++) expect(sobrepoe(m.chips[i], m.chips[j]), 'filtros sem se encostar').toBe(false);
    if (tela !== 'celular') {
      // Colunas alinhadas: seletores e valores na mesma coluna em todas as linhas
      for (const parte of ['natureza', 'categoria']) {
        const xs = m.linhas.map(l => Math.round(l.partes[parte].x));
        expect(Math.max(...xs) - Math.min(...xs), `coluna ${parte} alinhada`).toBeLessThanOrEqual(1);
      }
      const rs = m.linhas.map(l => Math.round(l.partes.valor.r));
      expect(Math.max(...rs) - Math.min(...rs), 'valores alinhados à direita').toBeLessThanOrEqual(1);
    }
  });

  test(`aviso de extrato pronto — tema ${tema}`, async ({ page }, info) => {
    await page.goto(`/visual/revisao.html?tela=aviso&tema=${tema}`);
    const aviso = page.getByRole('alertdialog', { name: 'Extrato pronto' });
    await aviso.waitFor();
    mkdirSync('visual/capturas', { recursive: true });
    await page.screenshot({ path: `visual/capturas/aviso-pronto-${info.project.name}-${tema}.png` });
    const m = await page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
      const a = document.querySelector('[role="alertdialog"]');
      return { aviso: r(a), botoes: [...a.querySelectorAll('button')].map(r), tela: { x: 0, y: 0, r: innerWidth, b: innerHeight } };
    });
    expect(dentro(m.aviso, m.tela), 'aviso inteiro na tela').toBe(true);
    for (const b of m.botoes.slice(1)) { expect(b.h).toBeGreaterThanOrEqual(32); expect(dentro(b, m.aviso)).toBe(true); }
  });
}

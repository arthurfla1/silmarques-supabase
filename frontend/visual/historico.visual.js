import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Mede a tela no navegador e devolve o que precisamos conferir.
async function medir(page) {
  return page.evaluate(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    const lum = (cor) => {
      const [rr, gg, bb] = cor.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
    };
    const fundo = (el) => { while (el) { const c = getComputedStyle(el).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; el = el.parentElement; } return 'rgb(255,255,255)'; };
    const contraste = (el) => { const a = lum(getComputedStyle(el).color), b = lum(fundo(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    return {
      larguraTela: window.innerWidth,
      larguraPagina: document.documentElement.scrollWidth,
      linhas: [...document.querySelectorAll('[data-testid="linha-lancamento"]')].map(l => {
        const q = (s) => l.querySelector(s);
        const valor = q('[data-testid="valor"]');
        const lh = parseFloat(getComputedStyle(valor).lineHeight) || 20;
        return {
          desc: q('.hc-desc').textContent,
          linha: r(l),
          partes: { main: r(q('.hc-main')), sit: r(q('[data-testid="situacao"] > span')), val: r(q('.hc-val')), acoes: r(q('[data-testid="acoes"]')), toggle: r(q('.hc-tog')), sel: r(q('.hc-sel')) },
          valorUmaLinha: valor.getBoundingClientRect().height < lh * 1.6,
          valorCabe: valor.scrollWidth <= valor.clientWidth + 1,
          cat: r(q('.hc-cat')),
          catFonte: parseFloat(getComputedStyle(q('.hc-cat')).fontSize),
          descFonte: parseFloat(getComputedStyle(q('.hc-desc')).fontSize),
          botoes: [...l.querySelectorAll('[data-testid="acoes"] button')].map(r),
          seloInteiro: (() => { const b = q('[data-testid="situacao"] > span'); return b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().width >= b.scrollWidth - 1; })(),
          descVisivel: (() => {
            const d = q('.hc-desc'); const cortada = d.scrollWidth > d.clientWidth + 1 || d.scrollHeight > d.clientHeight + 1;
            if (!cortada) return d.textContent.length; // aparece inteira
            const linhas = Math.max(1, Math.round(d.clientHeight / (parseFloat(getComputedStyle(d).lineHeight) || 19)));
            return Math.floor((d.clientWidth * linhas) / (parseFloat(getComputedStyle(d).fontSize) * 0.62)); // letras que cabem
          })(),
          contrasteDesc: contraste(q('.hc-desc')),
          contrasteInfo: q('.hc-info') ? contraste(q('.hc-info')) : 99,
          contrasteValor: contraste(valor),
        };
      }),
    };
  });
}

const sobrepoe = (a, b) => a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
const dentro = (a, caixa) => a.x >= caixa.x - 1 && a.r <= caixa.r + 1 && a.y >= caixa.y - 1 && a.b <= caixa.b + 1;

for (const tema of ['claro', 'escuro']) {
  test(`histórico bem diagramado — tema ${tema}`, async ({ page }, info) => {
    await page.goto(`/visual/historico.html?tema=${tema}`);
    await page.getByTestId('linha-lancamento').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const m = await medir(page);
    const tela = info.project.name;

    // Fotos para olhar (ficam em visual/capturas, fora do git)
    mkdirSync('visual/capturas', { recursive: true });
    await page.screenshot({ path: `visual/capturas/historico-${tela}-${tema}.png`, fullPage: true });

    expect(m.linhas.length, 'todas as linhas aparecem').toBe(9);
    expect(m.larguraPagina, 'sem rolagem para o lado').toBeLessThanOrEqual(m.larguraTela);

    for (const l of m.linhas) {
      const p = l.partes;
      // Cada parte dentro da sua linha, sem uma ficar por cima da outra
      for (const [nome, caixa] of Object.entries(p)) expect(dentro(caixa, l.linha), `"${l.desc}": ${nome} dentro da linha`).toBe(true);
      const nomes = Object.keys(p);
      for (let i = 0; i < nomes.length; i++) for (let j = i + 1; j < nomes.length; j++) {
        expect(sobrepoe(p[nomes[i]], p[nomes[j]]), `"${l.desc}": ${nomes[i]} não cobre ${nomes[j]}`).toBe(false);
      }
      // Selo de situação inteiro ("Realizada", "Programado"...) e descrição com texto suficiente
      expect(l.seloInteiro, `"${l.desc}": selo de situação sem cortar`).toBe(true);
      expect(l.descVisivel, `"${l.desc}": descrição mostra pelo menos 24 letras (ou inteira)`).toBeGreaterThanOrEqual(Math.min(24, l.desc.length));
      // Valor numa linha só e inteiro (R$ 128.791,91 também)
      expect(l.valorUmaLinha, `"${l.desc}": valor em uma linha`).toBe(true);
      expect(l.valorCabe, `"${l.desc}": valor não cortado`).toBe(true);
      // Tamanhos confortáveis de ler e tocar
      expect(l.descFonte).toBeGreaterThanOrEqual(14);
      expect(l.catFonte).toBeGreaterThanOrEqual(12);
      expect(l.cat.h).toBeGreaterThanOrEqual(24);
      expect(l.cat.w, `"${l.desc}": categoria legível`).toBeGreaterThanOrEqual(80);
      for (const b of l.botoes) { expect(b.w).toBeGreaterThanOrEqual(32); expect(b.h).toBeGreaterThanOrEqual(32); }
      // Contraste (WCAG AA): texto principal 4,5:1, detalhes 3:1
      expect(l.contrasteDesc, `"${l.desc}": contraste da descrição`).toBeGreaterThanOrEqual(4.5);
      expect(l.contrasteInfo, `"${l.desc}": contraste dos detalhes`).toBeGreaterThanOrEqual(3);
      expect(l.contrasteValor, `"${l.desc}": contraste do valor`).toBeGreaterThanOrEqual(3);
    }

    if (tela !== 'celular') {
      // Colunas alinhadas: todas as linhas com a mesma altura, selos e valores na mesma coluna
      if (tela === 'computador') {
        const alturas = m.linhas.map(l => Math.round(l.linha.h));
        expect(Math.max(...alturas) - Math.min(...alturas), 'linhas com a mesma altura').toBeLessThanOrEqual(2);
      }
      const centrosSelo = m.linhas.map(l => l.partes.sit.x + l.partes.sit.w / 2);
      expect(Math.max(...centrosSelo) - Math.min(...centrosSelo), 'selos de situação alinhados').toBeLessThanOrEqual(2);
      const bordasValor = m.linhas.map(l => l.partes.val.r);
      expect(Math.max(...bordasValor) - Math.min(...bordasValor), 'valores alinhados à direita').toBeLessThanOrEqual(2);
      // A descrição tem espaço de verdade (não fica espremida)
      for (const l of m.linhas) expect(l.partes.main.w, `"${l.desc}": espaço da descrição`).toBeGreaterThanOrEqual(tela === 'tablet' ? 200 : 380);
    } else {
      // No celular: descrição com a largura toda; situação, valor e ações na linha de baixo
      for (const l of m.linhas) {
        for (const parte of ['sit', 'val', 'acoes']) expect(l.partes[parte].y, `"${l.desc}": ${parte} abaixo do texto`).toBeGreaterThanOrEqual(l.partes.main.b - 2);
        expect(l.partes.main.w, `"${l.desc}": espaço da descrição`).toBeGreaterThanOrEqual(260);
      }
    }
  });
}

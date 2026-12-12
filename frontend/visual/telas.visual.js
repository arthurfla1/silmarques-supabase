import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Todas as telas do app (e as abas de Contas), abertas com dados de teste.
const TELAS = [
  { nome: 'login', rota: '/login', deslogado: true },
  { nome: 'inicio', rota: '/' },
  { nome: 'contas-dashboard', rota: '/contas' },
  { nome: 'contas-historico', rota: '/contas', aba: 'Histórico de Contas' },
  { nome: 'contas-cartoes', rota: '/contas', aba: 'Meus Cartões' },
  { nome: 'contas-investimentos', rota: '/contas', aba: 'Investimentos e Caixinhas' },
  { nome: 'compras', rota: '/compras' },
  { nome: 'estoque', rota: '/estoque' },
  { nome: 'limpeza', rota: '/limpeza' },
  { nome: 'veiculos', rota: '/veiculos' },
  { nome: 'documentos', rota: '/documentos' },
  { nome: 'patrimonio', rota: '/patrimonio' },
  { nome: 'familia', rota: '/familia' },
  { nome: 'relatorios', rota: '/relatorios' },
];

/** Procura problemas de diagramação na tela inteira. */
async function procurarProblemas(page, tela) {
  return page.evaluate((tela) => {
    const W = innerWidth;
    const problemas = [];
    const visivel = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    // Dentro de uma área que rola para o lado de propósito (tabela larga, carrossel)?
    const emAreaRolavel = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const ox = getComputedStyle(p).overflowX; if ((ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') && p.scrollWidth > p.clientWidth) return true; } return false; };
    const nome = (el) => (el.getAttribute('aria-label') || el.title || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);

    if (document.documentElement.scrollWidth > W + 1) problemas.push(`rolagem para o lado: página com ${document.documentElement.scrollWidth}px numa tela de ${W}px`);

    const vistos = new Set();
    for (const el of document.querySelectorAll('body *')) {
      if (!visivel(el) || el.closest('svg') && el.tagName !== 'svg') continue;
      const r = el.getBoundingClientRect();
      // Sai da tela pela direita/esquerda (e não está numa área rolável de propósito)
      if ((r.right > W + 1 || r.left < -1) && !emAreaRolavel(el) && getComputedStyle(el).position !== 'fixed') {
        const pai = el.parentElement && el.parentElement.getBoundingClientRect();
        if (!pai || !(pai.right > W + 1 || pai.left < -1)) { // só o mais externo que sai
          const k = `sai:${nome(el)}`; if (!vistos.has(k)) { vistos.add(k); problemas.push(`sai da tela (${Math.round(r.left)}→${Math.round(r.right)}px): "${nome(el)}"`); }
        }
      }
      // Texto vazando da própria caixa (por cima do vizinho), sem reticências
      if (el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) {
        const st = getComputedStyle(el);
        if (st.overflowX === 'visible' && st.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && st.display !== 'inline' && !el.closest('svg, .recharts-wrapper')) {
          const k = `vaza:${nome(el)}`; if (!vistos.has(k)) { vistos.add(k); problemas.push(`texto vazando da caixa (${el.scrollWidth}px em ${el.clientWidth}px): "${nome(el)}"`); }
        }
      }
      // Texto pequeno demais para ler
      if (el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) {
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 10.5) { const k = `fonte:${nome(el)}`; if (!vistos.has(k)) { vistos.add(k); problemas.push(`texto com ${fs}px (mínimo 10,5): "${nome(el)}"`); } }
      }
    }
    // No celular, botões e campos precisam ser fáceis de tocar
    if (tela === 'celular') {
      for (const el of document.querySelectorAll('button, a[href], input:not([type=checkbox]):not([type=radio]):not([type=file]), select')) {
        if (!visivel(el) || emAreaRolavel(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.height < 30 && r.width < 30) { const k = `toque:${nome(el)}`; if (!vistos.has(k)) { vistos.add(k); problemas.push(`difícil de tocar (${Math.round(r.width)}×${Math.round(r.height)}px): "${nome(el)}"`); } }
      }
    }
    return problemas;
  }, tela);
}

for (const tema of ['claro', 'escuro']) {
  for (const t of TELAS) {
    test(`${t.nome} — ${tema}`, async ({ page }, info) => {
      const erros = [];
      page.on('pageerror', e => erros.push(e.message));
      await page.addInitScript((deslogado) => { if (deslogado) window.__deslogado = true; }, !!t.deslogado);
      await page.goto(`/visual/app.html?rota=${encodeURIComponent(t.rota)}&tema=${tema}${t.deslogado ? '&deslogado=1' : ''}`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(400);
      if (t.aba) { await page.getByRole('button', { name: t.aba }).first().click(); await page.waitForTimeout(400); }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1200); // gráficos terminam a animação antes da foto
      mkdirSync('visual/capturas/telas', { recursive: true });
      await page.screenshot({ path: `visual/capturas/telas/${t.nome}-${info.project.name}-${tema}.png`, fullPage: true });
      const problemas = await procurarProblemas(page, info.project.name);
      expect(erros, 'a tela não pode dar erro').toEqual([]);
      expect(problemas, `problemas de diagramação em ${t.nome} (${info.project.name}, ${tema})`).toEqual([]);
    });
  }
}

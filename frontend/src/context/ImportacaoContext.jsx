// Importação de extratos em segundo plano.
// A leitura roda aqui (fora da janela), então dá para fechar a janela e continuar usando o app;
// quando termina, o aviso global (ImportacaoGlobal) mostra o pop-up para conferir.
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { processarVariosExtratos } from '../lib/importer';

const Ctx = createContext(null);

/** Transforma o resultado do importador no estado da conferência. */
export function montarPrevia(json) {
  const primeiro = json.arquivos.find(a => a.ok);
  return {
    // O que já está cadastrado (ou veio repetido em outro arquivo) vem desmarcado, com o aviso.
    transacoes: json.transacoes.map(t => ({ ...t, selected: !t.duplicada, justificativa: t.duplicada ? '⚠️ Já existe no sistema ou em outro arquivo' : undefined })),
    duplicados: json.duplicados,
    arquivos: json.arquivos,
    formato: json.arquivos.length === 1 ? primeiro.formato : null,
    avisos: json.avisos || [],
  };
}

function avisarNavegador(titulo, corpo) {
  try {
    if (typeof document !== 'undefined' && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(titulo, { body: corpo, tag: 'silmarques-importacao' });
    }
  } catch { /* navegador sem suporte: o pop-up na tela já avisa */ }
}

export function ImportacaoProvider({ children, jobInicial = null }) {
  // job: { id, status: 'lendo'|'pronta'|'salva'|'erro', progresso, nomes, cartoes, preview, erro, aberta, avisoVisto }
  // jobInicial: só para testes e para a página de teste visual.
  const [job, setJob] = useState(jobInicial);
  const [versao, setVersao] = useState(0); // muda quando lançamentos novos foram salvos (telas recarregam)
  const atual = useRef(null);

  const iniciar = useCallback(async ({ files, householdId, responsavel, visibilidade, cartao, contasExistentes, cartoes }) => {
    const id = Date.now() + Math.random();
    atual.current = id;
    const nomes = files.map(f => f.name);
    setJob({ id, status: 'lendo', progresso: { atual: 0, total: files.length, nome: nomes[0] }, nomes, cartoes: cartoes || [], aberta: true, avisoVisto: false });
    const doJob = (fn) => setJob(j => (j && j.id === id ? fn(j) : j));
    try {
      const json = await processarVariosExtratos(files, householdId, responsavel, visibilidade, cartao, contasExistentes || [], {
        onProgresso: (p) => doJob(j => ({ ...j, progresso: p })),
      });
      if (atual.current !== id) return; // foi descartada enquanto lia
      if (json.transacoes.length === 0) {
        const comErro = json.arquivos.filter(a => !a.ok);
        const erro = comErro.length
          ? comErro.map(a => (files.length > 1 ? `${a.nome}: ${a.erro}` : a.erro)).join('\n')
          : 'Nenhum lançamento encontrado neste arquivo. Confira se o período exportado tem movimentações.';
        doJob(j => ({ ...j, status: 'erro', erro }));
        avisarNavegador('Não foi possível ler o extrato', erro.slice(0, 120));
        return;
      }
      const preview = montarPrevia(json);
      doJob(j => ({ ...j, status: 'pronta', preview }));
      avisarNavegador('Extrato pronto para conferir', `${preview.transacoes.length} lançamentos lidos de ${nomes.length} arquivo(s).`);
    } catch (e) {
      if (atual.current !== id) return;
      doJob(j => ({ ...j, status: 'erro', erro: e.message || 'Erro ao processar arquivo.' }));
    }
  }, []);

  const abrir = useCallback(() => setJob(j => (j ? { ...j, aberta: true, avisoVisto: true } : j)), []);
  const minimizar = useCallback(() => {
    // Fechou a conferência já pronta: o pop-up "pronto" não aparece de novo, só o botão no canto.
    setJob(j => (j ? { ...j, aberta: false, avisoVisto: j.avisoVisto || j.status !== 'lendo' } : j));
    // Pede para avisar pelo navegador quando terminar (só pergunta uma vez).
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* sem suporte */ }
  }, []);
  const verAviso = useCallback(() => setJob(j => (j ? { ...j, avisoVisto: true } : j)), []);
  const descartar = useCallback(() => { atual.current = null; setJob(null); }, []);
  const atualizarPreview = useCallback((fn) => setJob(j => (j ? { ...j, preview: typeof fn === 'function' ? fn(j.preview) : fn } : j)), []);
  const marcarSalva = useCallback(() => { setJob(j => (j ? { ...j, status: 'salva' } : j)); setVersao(v => v + 1); }, []);

  const valor = useMemo(() => ({ job, versao, iniciar, abrir, minimizar, verAviso, descartar, atualizarPreview, marcarSalva }),
    [job, versao, iniciar, abrir, minimizar, verAviso, descartar, atualizarPreview, marcarSalva]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

const SEM_PROVIDER = { job: null, versao: 0, iniciar: async () => {}, abrir() {}, minimizar() {}, verAviso() {}, descartar() {}, atualizarPreview() {}, marcarSalva() {} };
export const useImportacao = () => useContext(Ctx) || SEM_PROVIDER;

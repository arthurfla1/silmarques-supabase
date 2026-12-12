# Testes automatizados — Família SilMarques

A regra do projeto: **toda mudança passa pela conferência antes de subir.**
Melhoria nova → roda os testes → se tudo passar, sobe. Se algo que funcionava quebrou, o teste aponta onde.

## Como rodar

```bash
cd frontend
npm run check       # testes do app + build de produção (o principal, ~20 s)
npm test            # só os testes do app
npm run test:watch  # fica rodando e repete a cada arquivo salvo (bom enquanto programa)
npm run test:db     # migrations + segurança do banco (precisa de PostgreSQL e bash)
```

No GitHub isso roda sozinho a cada `push` (`.github/workflows/testes.yml`). Se aparecer um ✗ vermelho no commit, algo quebrou.

Os testes **nunca tocam no Supabase de verdade**: o app usa um banco falso em memória (`frontend/src/test/supabaseMock.js`) e o teste do banco sobe um PostgreSQL descartável.

## O que é testado

| Arquivo | O que confere |
|---|---|
| `src/lib/constants.test.js` | Formatação de data e dinheiro, contagem de dias, listas fixas, exportação CSV |
| `src/api/db.test.js` | Toda a camada de banco: login, cadastro, convites, CRUD de cada módulo, campos protegidos, cálculos do dashboard e dos relatórios |
| `src/lib/extratos.test.js` | Leitura de extratos CSV/OFX de vários bancos (Nubank, Inter, Itaú, BB, Bradesco, Santander, Caixa, C6, Mercado Pago, XP, OFX de conta e cartão): acentos, separador, cabeçalho do banco, crédito/débito, C/D, parcela, saldo, datas e valores em vários formatos |
| `src/lib/extratoPdf.test.js` | PDF do extrato da conta Nubank: colunas, virada de página, continuações, limpeza de CPF/CNPJ/agência e conferência com o resumo do PDF (validado também com 72 extratos reais, fora do repositório) |
| `src/lib/importer.test.js` (PDF de qualquer banco) | Leitura automática de PDF: extrato tipo Itaú (lançamentos futuros ignorados, texto quebrado por coluna, conferência pelos saldos do dia), fatura com datas sem ano, extrato agrupado por dia, colunas Crédito/Débito, Pix para o próprio titular como transferência e IA como reserva sem CPF/agência. Validado fora do repositório com 1 extrato Itaú real (409 lançamentos, todos os valores iguais aos do PDF) e com os 72 extratos Nubank (idêntico ao leitor específico) |
| `src/lib/importer.test.js` | Importação: vários arquivos de uma vez (ordem, arquivo ruim não derruba os outros, repetidos entre arquivos, avisos sem repetir, IA em blocos e sem perguntar duas vezes), gravação em blocos que retoma após falha sem duplicar, tipo (receita/despesa/transferência), forma de pagamento, categoria do banco, duplicadas, PDF/Excel com aviso, regras de categoria, Gemini (com resposta boa, ruim e fora do ar) |
| `src/components/CartaoVisual.test.jsx` | Cálculos do cartão: dias até fechar/vencer, melhor dia de compra, fatura, limite, categorias, faturas anteriores, linha do cartão |
| `src/lib/pdfGenerator.test.js` | PDF da Ordem de Serviço e do relatório do veículo, junção de anexos, anexo quebrado |
| `src/lib/supabase.test.js` | Leitura das variáveis de ambiente, upload/remoção de arquivos |
| `src/components/ui.test.jsx` | Componentes de tela e o hook `useApiList` |
| `src/App.test.jsx` | As 15 páginas abrem sem erro, login obrigatório, menu por permissão, bloqueio de URL, tema, sair |
| `src/pages/AuthPages.test.jsx` | Login, cadastro, convite, recuperar e redefinir senha |
| `src/pages/ModulePages.test.jsx` | Fluxos de cada módulo: criar conta, importar extrato, estoque +/−, lista de compras, concluir limpeza, manutenção, PDF, documentos, patrimônio, aprovar membro, relatórios |
| `supabase/tests/10_rls.test.sql` | Aplica todas as migrations e confere: cada casa só vê os próprios dados, itens "Individual" são privados, ninguém se promove nem troca de casa, pendente não vê nada antes de ser aprovado, cadastro/convite/novo membro pelas funções seguras, regras (CHECK), gatilhos, storage e importação sem lançamento em dobro (migration 017) |

## Bugs conhecidos (marcados nos testes)

Quando aparecer um bug que ainda não dá para corrigir, escreva o teste do comportamento **certo** e marque como
`it.fails(...)` (app) ou `teste.bug(...)` (banco). Ele **passa enquanto o bug existir**. Quando o bug for corrigido,
o teste "falha" de propósito para avisar: aí é só trocar `it.fails` → `it` (ou `teste.bug` → `teste.ok`).

Hoje não há nenhum bug conhecido aberto. Os 10 encontrados em 11/12/2026 foram corrigidos e viraram testes normais.
Para conferir: `grep -rn "it.fails\|teste.bug(" frontend/src supabase/tests/10_rls.test.sql`

## Ao adicionar uma melhoria

1. Faça a mudança.
2. Rode `npm run check`. Se algo falhar, veja se foi quebra de verdade ou se o teste precisa refletir o novo comportamento.
3. Escreva pelo menos um teste para a funcionalidade nova (copie o padrão de um parecido em `ModulePages.test.jsx` ou `db.test.js`).
4. Mudou o banco? Crie a migration nova em `supabase/migrations/` e rode `npm run test:db`.
5. Tudo verde → commit e push.

## Dados de exemplo

Os testes usam uma família fictícia em `frontend/src/test/fixtures.js` (contas, estoque, veículo etc.),
com datas relativas a "hoje" para os testes não envelhecerem. O fuso dos testes é `America/Fortaleza`.

### IA das categorias (limite grátis do Gemini)
- Transferências e palavras óbvias (rendimento, iFood, farmácia, posto, energia...) são classificadas sem IA.
- Cada descrição diferente vai uma vez só para a IA, em blocos de 150.
- Erro 429/limite: mensagem em português dizendo que o extrato foi lido e os sem categoria ficaram "Outros"; nos próximos arquivos da mesma importação a IA não é chamada de novo.

### Cofrinho / caixinha
- `movimentoCofrinho` (extratos.js): aplicação/guardado = "🐷 Guardado no Cofrinho", resgate = "🐷 Resgate do Cofrinho"; rendimento e "resgate de limite adicional" não contam.
- Continuam como transferência (fora de receitas e despesas); o dashboard mostra guardado, resgatado e o que ficou no período.

### Natureza financeira (naturezaFinanceira.test.js)
- despesa: Paga / A pagar / Vence em breve / Vencida · receita: Recebida / A receber / Atrasada
- reserva (cofrinho): Guardado / Resgatado / Programado · entre contas: Realizada / Agendada
- Totais: receitas, despesas, vencidas e saldo; cofrinho e transferência ficam "fora do saldo".
- O banco continua com status 'paga' (já aconteceu) / 'pendente'; só a tela muda a palavra.

### Histórico: busca, filtros, agrupar e edição em lote (criterios.test.js, ModulePages.test.jsx)
- Busca por texto, categoria, banco e valor ("35,50", "1.287,91"); filtros de situação, categoria, forma, banco, origem, valor e "IA sugeriu".
- Agrupar parecidos (descrição sem números, ou só o começo, ex. "PAGAMENTO DE PIX QR CODE"); selecionar o grupo e mudar natureza/categoria de todos.
- Edição rápida na linha; "Lembrar para as próximas importações" cria regra (texto sem acento/pontuação) com natureza; aplicar nos outros que batem.
- Regras com natureza (migration 018) mudam o tipo na importação; a regra mais específica ganha. Lançamento importado guarda o banco.

### Cartões
- Pagamentos da fatura achados no extrato da conta (nome do banco + pagamento, ou "Pagamento de fatura" no extrato do mesmo banco); média e último pagamento.
- Sem fatura importada: aviso + "Importar fatura deste cartão" (abre a importação com o cartão escolhido).

### Caixinhas dos extratos (caixinhas.test.js)
- Por banco: guardado, resgatado, rendimentos, líquido e mês a mês; criar/atualizar caixinha ligada ao extrato (investimentos.banco_extrato).
- Cofrinho programado (pendente) não conta como guardado.

### KPIs
- Dashboard de contas: recebido/a receber, variação vs período anterior, % guardado do que recebeu, a pagar e vencido.
- Início: só despesa gera alerta de conta vencida; KPIs de recebido, saldo e cofrinho.

### Testes visuais (`npm run test:visual`, Playwright + Chrome instalado)
- `frontend/visual/historico.html` mostra o histórico com lançamentos inventados (descrição longa, valor de R$ 128 mil, todas as naturezas).
- Roda em computador (1280), tablet (820) e celular (390), nos temas claro e escuro, e confere:
  sem rolagem para o lado; nenhuma parte da linha por cima da outra nem fora dela; valor em uma linha e inteiro;
  selo de situação sem cortar; descrição mostrando pelo menos 24 letras; fontes ≥ 14/12 px; botões ≥ 32 px;
  contraste WCAG (4,5:1 na descrição); no computador, linhas da mesma altura e colunas alinhadas; no celular, situação/valor/ações embaixo do texto.
- As fotos ficam em `frontend/visual/capturas/` (fora do git) para conferir a olho.

### Importação em segundo plano e conferência (RevisaoExtrato.test.jsx, visual/revisao.visual.js)
- A leitura roda no `ImportacaoContext` (fora da janela): "Continuar usando o app" fecha a janela e deixa o progresso no canto; ao terminar, pop-up "Extrato pronto" (e notificação do navegador se a aba estiver escondida e houver permissão). Erro de leitura também avisa.
- "Depois" deixa um botão discreto para voltar; fechar a conferência não perde nada; "Descartar" pede confirmação.
- Conferência: resumo (para salvar, entradas, saídas, cofrinho), conferências do extrato e avisos (sem alert), filtros com contagem, busca, natureza/categoria por linha, "marcar todos" só do filtro, rodapé fixo; salvar grava só os marcados, mostra a conclusão com totais e faz as telas recarregarem.
- Visual: computador/tablet/celular × claro/escuro, sem sobreposição, valores e números inteiros, seletores largos o bastante, colunas alinhadas, aviso inteiro na tela.

### Todas as telas em todos os aparelhos (`visual/telas.visual.js`)
- `visual/app.html` roda o app inteiro no Chrome com o Supabase falso (`visual/supabaseVisual.js`, via `vite.visual.config.js`), com dados difíceis (nomes longos, R$ 128 mil, cofrinho, 3 cartões).
- Abre as 14 telas (login, início, contas: dashboard/histórico/cartões/investimentos, compras, estoque, limpeza, veículos, documentos, patrimônio, família, relatórios) em computador, tablet e celular, claro e escuro, e falha se:
  a tela der erro; houver rolagem para o lado; algo sair da tela; texto vazar da própria caixa; texto menor que 10,5 px; botão/campo menor que 30×30 px no celular.
- Fotos de todas as telas em `frontend/visual/capturas/telas/`.

### Filtro de data do histórico
- Fica na barra do histórico (ao lado da busca): Este mês, Mês passado, Últimos 30 dias, Últimos 3 meses, Este ano, Todo o período, Escolher datas, e os meses que têm lançamentos.
- Abre no mês atual; se ele estiver vazio, no mês mais recente com lançamentos. O intervalo aparece no resumo ("01/04/2025 a 30/04/2025").
- `criterios.test.js` confere os intervalos (inclusive fevereiro bissexto e datas com uma ponta aberta); `ModulePages.test.jsx` confere o filtro na tela.

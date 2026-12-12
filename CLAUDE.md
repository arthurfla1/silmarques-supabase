# Família SilMarques — instruções para o Claude

Projeto pessoal do Arthur: app de gestão residencial (React + Vite no `frontend/`, Supabase em `supabase/migrations/`, deploy na Vercel). Responder em português.

## Fluxo obrigatório a cada mudança

1. Antes de mexer: `cd frontend && npm run check` para confirmar que está tudo verde.
2. Fazer a mudança.
3. Rodar `npm run check` de novo. Se mexeu em `supabase/migrations/`, rodar também `npm run test:db`. Se mexeu no visual de qualquer tela, rodar também `npm run test:visual` (abre todas as telas no Chrome em computador, tablet e celular, claro e escuro). Tela nova = incluir em `frontend/visual/telas.visual.js`.
4. Adicionar ou atualizar testes para o que mudou (ver `TESTES.md`).
5. Só considerar pronto com tudo verde, e relatar ao Arthur o que os testes conferiram.

## Regras dos testes

- Testes nunca falam com o Supabase real: usam `frontend/src/test/supabaseMock.js` e os dados de `fixtures.js`.
- `it.fails(...)` / `teste.bug(...)` marcam bugs conhecidos. Ao corrigir um desses bugs, trocar para `it(...)` / `teste.ok(...)`.
- Não apagar nem afrouxar teste para "fazer passar" sem explicar ao Arthur o porquê.
- Mudança de banco = migration nova numerada (`015_...sql`); não editar migrations antigas já aplicadas.

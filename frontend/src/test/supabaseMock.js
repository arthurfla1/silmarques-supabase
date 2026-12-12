/**
 * Supabase falso, em memória, para os testes.
 *
 * Imita o suficiente da API do @supabase/supabase-js (from/select/insert/update/
 * delete/eq/order/single, auth e storage) para que o app rode sem internet e sem
 * tocar no banco real. Cada operação fica registrada em `mock.calls` para os testes
 * conferirem o que o app tentou gravar.
 */

let idSeq = 1000;
const newId = () => `id-${++idSeq}`;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export function createSupabaseMock({ tables = {}, user = null } = {}) {
  const db = {};
  Object.entries(tables).forEach(([t, rows]) => { db[t] = clone(rows); });

  const mock = {
    db,
    calls: [],
    failures: {}, // { 'contas:insert': 'mensagem' }
    authUser: user,
    authListeners: [],
    storageFiles: {},

    /** Faz a próxima operação `op` na tabela falhar com `message` (ou a de número pular+1). */
    failNext(table, op, message = 'Erro simulado', pular = 0) {
      mock.failures[`${table}:${op}`] = { message, pular };
    },
    callsFor(table, op) {
      return mock.calls.filter(c => c.table === table && (!op || c.op === op));
    },
  };

  function builder(table) {
    const state = { table, op: 'select', payload: null, filters: [], order: null, single: false, maybeSingle: false, select: null, returning: false };

    const run = () => {
      mock.calls.push({ table, op: state.op, payload: clone(state.payload), opts: state.opts ? clone(state.opts) : undefined, filters: [...state.filters], select: state.select, order: state.order });
      const key = `${table}:${state.op}`;
      if (mock.failures[key]) {
        const f = mock.failures[key];
        if (f.pular > 0) f.pular--;
        else {
          delete mock.failures[key];
          return { data: null, error: { message: f.message } };
        }
      }
      if (!db[table]) db[table] = [];
      const match = (row) => state.filters.every(([col, val, kind]) => {
        if (kind === 'in') return val.includes(row[col]);
        if (kind === 'neq') return row[col] !== val;
        return row[col] === val;
      });

      let result;
      if (state.op === 'select') {
        result = db[table].filter(match);
        if (state.order) {
          const { col, ascending } = state.order;
          result = [...result].sort((a, b) => {
            if (a[col] === b[col]) return 0;
            if (a[col] == null) return 1;
            if (b[col] == null) return -1;
            return (a[col] > b[col] ? 1 : -1) * (ascending ? 1 : -1);
          });
        }
      } else if (state.op === 'insert') {
        const arr = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = arr.map(r => ({ id: newId(), created_at: new Date().toISOString(), ...r }));
        db[table].push(...inserted);
        result = inserted;
      } else if (state.op === 'update') {
        result = [];
        db[table] = db[table].map(r => {
          if (!match(r)) return r;
          const u = { ...r, ...state.payload };
          result.push(u);
          return u;
        });
      } else if (state.op === 'delete') {
        result = db[table].filter(match);
        db[table] = db[table].filter(r => !match(r));
      } else if (state.op === 'upsert') {
        const arr = Array.isArray(state.payload) ? state.payload : [state.payload];
        // onConflict + ignoreDuplicates = "ON CONFLICT DO NOTHING" (ex.: índice único da migration 017)
        const cols = state.opts?.onConflict ? state.opts.onConflict.split(',').map(c => c.trim()) : null;
        const conflita = (r) => cols && db[table].some(e => cols.every(c => e[c] != null && e[c] === r[c]));
        const novos = state.opts?.ignoreDuplicates ? arr.filter(r => !conflita(r)) : arr;
        result = novos.map(r => ({ id: r.id || newId(), created_at: new Date().toISOString(), ...r }));
        db[table].push(...result);
      }

      result = clone(result);
      if (state.op !== 'select' && !state.returning && !state.single) return { data: null, error: null };
      if (state.single || state.maybeSingle) {
        if (!result.length) {
          return state.maybeSingle ? { data: null, error: null } : { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } };
        }
        return { data: result[0], error: null };
      }
      return { data: result, error: null };
    };

    const b = {
      select(cols = '*') { state.select = cols; if (state.op !== 'select') state.returning = true; return b; },
      insert(p) { state.op = 'insert'; state.payload = p; return b; },
      upsert(p, opts) { state.op = 'upsert'; state.payload = p; state.opts = opts || null; return b; },
      update(p) { state.op = 'update'; state.payload = p; return b; },
      delete() { state.op = 'delete'; return b; },
      eq(col, val) { state.filters.push([col, val, 'eq']); return b; },
      neq(col, val) { state.filters.push([col, val, 'neq']); return b; },
      in(col, vals) { state.filters.push([col, vals, 'in']); return b; },
      gte() { return b; }, lte() { return b; }, gt() { return b; }, lt() { return b; },
      ilike() { return b; }, like() { return b; }, is() { return b; }, or() { return b; },
      not() { return b; }, limit() { return b; }, range() { return b; },
      order(col, opts = {}) { state.order = { col, ascending: opts.ascending !== false }; return b; },
      single() { state.single = true; return b; },
      maybeSingle() { state.maybeSingle = true; return b; },
      then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
    };
    return b;
  }

  const session = () => (mock.authUser ? { user: mock.authUser, access_token: 'tok' } : null);
  const emit = (event) => mock.authListeners.forEach(fn => fn(event, session()));

  // Funções seguras do banco (migration 015), imitadas em memória.
  const me = () => (db.profiles || []).find(p => p.id === mock.authUser?.id);
  const rpcs = {
    criar_residencia({ p_nome }) {
      if (!mock.authUser) throw new Error('É preciso estar logado.');
      if (me()?.household_id) throw new Error('Este usuário já pertence a uma residência.');
      const h = { id: newId(), nome: p_nome || 'Minha Residência' };
      (db.households ||= []).push(h);
      Object.assign(me(), { household_id: h.id, permissao: 'Administrador', status: 'aprovado', households: { nome: h.nome } });
      return h.id;
    },
    entrar_por_convite({ p_household }) {
      if (!mock.authUser) throw new Error('É preciso estar logado.');
      if (!(db.households || []).some(h => h.id === p_household)) throw new Error('Convite inválido.');
      if (me()?.household_id) throw new Error('Este usuário já pertence a uma residência.');
      Object.assign(me(), { household_id: p_household, permissao: 'Morador', status: 'pendente' });
      return null;
    },
    vincular_membro({ p_user, p_permissao, p_modulos }) {
      const eu = me();
      if (!(eu && eu.permissao === 'Administrador' && eu.status === 'aprovado')) throw new Error('Só um Administrador pode cadastrar membros.');
      const alvo = (db.profiles || []).find(p => p.id === p_user && !p.household_id);
      if (!alvo) throw new Error('Usuário não encontrado ou já pertence a uma residência.');
      Object.assign(alvo, { household_id: eu.household_id, permissao: p_permissao || 'Morador', status: 'aprovado', modulos: p_modulos || null });
      return null;
    },
    nome_residencia_convite({ p_household }) {
      return (db.households || []).find(h => h.id === p_household)?.nome ?? null;
    },
  };

  mock.client = {
    from: (t) => builder(t),
    async rpc(nome, args = {}) {
      mock.calls.push({ table: 'rpc', op: nome, payload: clone(args) });
      if (mock.failures[`rpc:${nome}`]) {
        const message = mock.failures[`rpc:${nome}`].message; delete mock.failures[`rpc:${nome}`];
        return { data: null, error: { message } };
      }
      if (!rpcs[nome]) return { data: null, error: { message: `function ${nome} does not exist` } };
      try { return { data: rpcs[nome](args), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
    },
    auth: {
      async getUser() { return { data: { user: mock.authUser }, error: null }; },
      async getSession() { return { data: { session: session() }, error: null }; },
      onAuthStateChange(fn) {
        mock.authListeners.push(fn);
        return { data: { subscription: { unsubscribe: () => { mock.authListeners = mock.authListeners.filter(f => f !== fn); } } } };
      },
      async signInWithPassword({ email, password }) {
        mock.calls.push({ table: 'auth', op: 'signIn', payload: { email } });
        if (password === 'senha-errada') return { data: {}, error: { message: 'Invalid login credentials' } };
        mock.authUser = { id: 'user-1', email };
        emit('SIGNED_IN');
        return { data: { user: mock.authUser }, error: null };
      },
      async signUp({ email, options }) {
        mock.calls.push({ table: 'auth', op: 'signUp', payload: { email, options } });
        if (mock.failures['auth:signUp']) {
          const message = mock.failures['auth:signUp'].message; delete mock.failures['auth:signUp'];
          return { data: {}, error: { message } };
        }
        const u = { id: newId(), email };
        // imita o trigger handle_new_user que cria o profile, e o login automático do Supabase
        (db.profiles ||= []).push({ id: u.id, email, nome: options?.data?.nome || null, household_id: null, permissao: 'Morador', status: 'aprovado' });
        mock.authUser = u;
        return { data: { user: u }, error: null };
      },
      // signUp sem trocar o usuário logado (cliente separado do Administrador)
      async signUpSemSessao({ email, options }) {
        mock.calls.push({ table: 'auth', op: 'signUpSemSessao', payload: { email } });
        const u = { id: newId(), email };
        (db.profiles ||= []).push({ id: u.id, email, nome: options?.data?.nome || null, household_id: null, permissao: 'Morador', status: 'aprovado' });
        return { data: { user: u }, error: null };
      },
      async signOut() { mock.calls.push({ table: 'auth', op: 'signOut' }); mock.authUser = null; emit('SIGNED_OUT'); return { error: null }; },
      async updateUser(p) { mock.calls.push({ table: 'auth', op: 'updateUser', payload: { hasPassword: !!p.password } }); return { data: {}, error: null }; },
      async resetPasswordForEmail(email, opts) { mock.calls.push({ table: 'auth', op: 'resetPassword', payload: { email, opts } }); return { data: {}, error: null }; },
    },
    storage: {
      from: (bucket) => ({
        async upload(path, file) { mock.calls.push({ table: `storage:${bucket}`, op: 'upload', payload: { path } }); mock.storageFiles[path] = file; return { data: { path }, error: null }; },
        getPublicUrl(path) { return { data: { publicUrl: `https://teste.supabase.co/storage/v1/object/public/${bucket}/${path}` } }; },
        async remove(paths) { mock.calls.push({ table: `storage:${bucket}`, op: 'remove', payload: paths }); paths.forEach(p => delete mock.storageFiles[p]); return { data: [], error: null }; },
      }),
    },
  };

  return mock;
}

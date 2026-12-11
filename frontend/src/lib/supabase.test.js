import { describe, it, expect, vi, beforeEach } from 'vitest';

// Aqui testamos o arquivo REAL lib/supabase.js (os outros testes usam o falso).
vi.unmock('../lib/supabase.js');
vi.unmock('./supabase.js');

const created = vi.hoisted(() => ({ args: null, storage: { uploads: [], removes: [], erro: null } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (url, key, opts) => {
    created.args = { url, key, opts };
    return {
      storage: {
        from: () => ({
          upload: async (path) => { created.storage.uploads.push(path); return created.storage.erro ? { error: { message: created.storage.erro } } : { data: { path }, error: null }; },
          getPublicUrl: (path) => ({ data: { publicUrl: `${url}/public/${path}` } }),
          remove: async (paths) => { created.storage.removes.push(...paths); return created.storage.erro ? { error: { message: created.storage.erro } } : { error: null }; },
        }),
      },
    };
  },
}));

async function carregar(env = {}) {
  vi.resetModules();
  Object.entries(env).forEach(([k, v]) => vi.stubEnv(k, v));
  return import('./supabase.js');
}

beforeEach(() => {
  vi.unstubAllEnvs();
  created.storage = { uploads: [], removes: [], erro: null };
});

describe('lib/supabase.js — configuração', () => {
  it('usa URL e chave das variáveis de ambiente, tirando aspas e espaços', async () => {
    await carregar({ VITE_SUPABASE_URL: ' "https://meu.supabase.co" ', VITE_SUPABASE_ANON_KEY: "'sb_publishable_ABC'" });
    expect(created.args).toMatchObject({ url: 'https://meu.supabase.co', key: 'sb_publishable_ABC' });
  });

  it('aceita chave antiga no formato JWT (eyJ...)', async () => {
    await carregar({ VITE_SUPABASE_URL: 'https://meu.supabase.co', VITE_SUPABASE_ANON_KEY: 'eyJhbGciOi' });
    expect(created.args.key).toBe('eyJhbGciOi');
  });

  it('ignora URL inválida e chave secreta, caindo no projeto padrão', async () => {
    await carregar({ VITE_SUPABASE_URL: 'meu-projeto', VITE_SUPABASE_ANON_KEY: 'sb_secret_NAO_PODE' });
    expect(created.args.url).toMatch(/^https:\/\/.+\.supabase\.co$/);
    expect(created.args.key).toMatch(/^sb_publishable_/);
    expect(created.args.key).not.toContain('sb_secret');
  });
});

describe('lib/supabase.js — cliente de cadastro de membro', () => {
  it('não guarda sessão (para não trocar o login do Administrador) e é reaproveitado', async () => {
    const { getClienteCadastro } = await carregar();
    const a = getClienteCadastro();
    expect(created.args.opts.auth).toMatchObject({ persistSession: false, autoRefreshToken: false });
    expect(getClienteCadastro()).toBe(a);
  });
});

describe('lib/supabase.js — arquivos', () => {
  it('uploadFile grava na pasta pedida com nome único e devolve a URL pública', async () => {
    const { uploadFile } = await carregar({ VITE_SUPABASE_URL: 'https://meu.supabase.co', VITE_SUPABASE_ANON_KEY: 'sb_publishable_ABC' });
    const f = new File(['x'], 'nota fiscal.PDF');
    const a = await uploadFile('veiculos', f);
    const b = await uploadFile('veiculos', f);
    expect(a.path).toMatch(/^veiculos\/[a-z0-9]+_\d+\.PDF$/);
    expect(a.path).not.toBe(b.path);
    expect(a.url).toBe(`https://meu.supabase.co/public/${a.path}`);
  });

  it('uploadFile repassa erro do storage', async () => {
    const { uploadFile } = await carregar();
    created.storage.erro = 'Payload too large';
    await expect(uploadFile('docs', new File(['x'], 'a.pdf'))).rejects.toThrow('Payload too large');
  });

  it('deleteFile remove o caminho e repassa erro', async () => {
    const { deleteFile } = await carregar();
    await deleteFile('docs/a.pdf');
    expect(created.storage.removes).toEqual(['docs/a.pdf']);
    created.storage.erro = 'not found';
    await expect(deleteFile('docs/b.pdf')).rejects.toThrow('not found');
  });
});

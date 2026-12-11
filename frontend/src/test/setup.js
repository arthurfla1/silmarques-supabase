import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { createSupabaseMock } from './supabaseMock';
import { buildFixtures } from './fixtures';

// ── Supabase falso para TODOS os testes ────────────────────────────────────
// Nenhum teste fala com o banco real. Cada teste começa com uma "família"
// de exemplo (ver fixtures.js) e pode trocar com resetSupabase(...).
globalThis.__sb = createSupabaseMock(buildFixtures());

vi.mock('../lib/supabase.js', () => {
  const supabase = new Proxy({}, { get: (_, k) => globalThis.__sb.client[k] });
  return {
    supabase,
    uploadFile: async (folder, file) => {
      const path = `${folder}/${file.name}`;
      await globalThis.__sb.client.storage.from('arquivos').upload(path, file);
      return { path, url: `https://teste.supabase.co/storage/v1/object/public/arquivos/${path}` };
    },
    getClienteCadastro: () => ({ auth: { signUp: (args) => globalThis.__sb.client.auth.signUpSemSessao(args) } }),
    deleteFile: async (path) => { await globalThis.__sb.client.storage.from('arquivos').remove([path]); },
  };
});

export function resetSupabase(opts = buildFixtures()) {
  globalThis.__sb = createSupabaseMock(opts);
  return globalThis.__sb;
}
export const sb = () => globalThis.__sb;

// ── APIs do navegador que o jsdom não tem ──────────────────────────────────
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver ||= ResizeObserverStub;
window.matchMedia ||= (q) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } });
window.scrollTo = () => {};
// jsdom não tem Blob.text()/arrayBuffer(), que todo navegador moderno tem.
const readAs = (blob, how) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r[how](blob); });
Blob.prototype.text ||= function () { return readAs(this, 'readAsText'); };
Blob.prototype.arrayBuffer ||= function () { return readAs(this, 'readAsArrayBuffer'); };
URL.createObjectURL ||= () => 'blob:teste';
URL.revokeObjectURL ||= () => {};
HTMLAnchorElement.prototype.click = function () {}; // evita "navegação" do jsdom em downloads

beforeEach(() => {
  resetSupabase();
  localStorage.clear();
  window.alert = vi.fn();
  window.confirm = vi.fn(() => true);
  window.open = vi.fn();
  // Cotações (InvestimentosView) e anexos de PDF: nunca vai para a internet.
  globalThis.fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      USDBRL: { bid: '5.00' }, EURBRL: { bid: '6.00' }, BTCBRL: { bid: '500000' }, ETHBRL: { bid: '20000' },
    }),
    arrayBuffer: async () => new ArrayBuffer(0),
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

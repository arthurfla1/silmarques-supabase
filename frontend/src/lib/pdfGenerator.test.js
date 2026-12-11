import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateOSReport, generateVehicleReport } from './pdfGenerator';

// PNG 1x1 válido, usado como "foto" do html2canvas e como anexo de imagem.
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pngBytes = () => Uint8Array.from(atob(PNG_1PX), c => c.charCodeAt(0)).buffer;

vi.mock('html2canvas', () => ({
  default: vi.fn(async () => ({ width: 800, height: 600, toDataURL: () => `data:image/png;base64,${PNG_1PX}` })),
}));

const veiculo = { marca: 'Fiat', modelo: 'Argo', ano: 2021, placa: 'ABC1D23' };
const manut = { titulo: 'Troca de óleo', data: '2026-12-01', status: 'realizada', categoria: 'Troca de Óleo', local: 'Oficina', km: 45000, valor: 280.5, descricao: 'Óleo 5W30 e filtro' };

let pdfGerado, nomeArquivo;
beforeEach(() => {
  pdfGerado = null; nomeArquivo = null;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { pdfGerado = blob; return 'blob:pdf'; });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { nomeArquivo = this.download; });
});

async function paginas() {
  const doc = await PDFDocument.load(await pdfGerado.arrayBuffer());
  return doc.getPageCount();
}

async function pdfDeUmaPagina() {
  const d = await PDFDocument.create(); d.addPage(); return (await d.save()).buffer;
}

describe('generateOSReport (Ordem de Serviço)', () => {
  it('gera um PDF válido de 1 página e baixa com nome seguro', async () => {
    await expect(generateOSReport(veiculo, manut)).resolves.toBe(true);
    expect(pdfGerado.type).toBe('application/pdf');
    expect(await paginas()).toBe(1);
    expect(nomeArquivo).toBe('OS_ABC1D23_Troca_de__leo.pdf');
  });

  it('funciona com campos opcionais vazios', async () => {
    await expect(generateOSReport(veiculo, { data: '2026-12-01' })).resolves.toBe(true);
    expect(nomeArquivo).toBe('OS_ABC1D23_Servico.pdf');
  });

  it('junta anexos PDF e imagem ao final, sem repetir o mesmo arquivo', async () => {
    const pdfAnexo = await pdfDeUmaPagina();
    globalThis.fetch = vi.fn(async (url) => ({
      ok: true,
      arrayBuffer: async () => (url.endsWith('.pdf') ? pdfAnexo : pngBytes()),
    }));
    await generateOSReport(veiculo, { ...manut, nota_fiscal_path: 'nf/nota.pdf', anexos: ['nf/nota.pdf', 'fotos/peca.png'] });
    expect(await paginas()).toBe(3); // OS + nota + foto
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toMatch(/\/storage\/v1\/object\/public\/arquivos\/nf\/nota\.pdf$/);
  });

  it('anexo que não baixa é pulado sem quebrar o relatório', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.fetch = vi.fn(async () => ({ ok: false }));
    await generateOSReport(veiculo, { ...manut, anexos: ['sumiu.pdf'] });
    expect(await paginas()).toBe(1);
  });

  it('anexo corrompido também é pulado', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(10) }));
    await generateOSReport(veiculo, { ...manut, anexos: ['quebrado.pdf'] });
    expect(await paginas()).toBe(1);
  });
});

describe('generateVehicleReport (relatório do veículo)', () => {
  it('captura a tela do histórico e gera o PDF', async () => {
    document.body.innerHTML = '<div id="relatorio">Histórico</div>';
    await expect(generateVehicleReport('relatorio', veiculo, [manut])).resolves.toBe(true);
    expect(await paginas()).toBeGreaterThanOrEqual(1);
    expect(nomeArquivo).toBe('Relatorio_Fiat_Argo.pdf');
    // devolve o fundo original do elemento depois da captura
    expect(document.getElementById('relatorio').style.background).toBe('');
  });

  it('lança erro se o elemento da tela não existe', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(generateVehicleReport('nao-existe', veiculo, [])).rejects.toThrow('Element not found');
  });
});

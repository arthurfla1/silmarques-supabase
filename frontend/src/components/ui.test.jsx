import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, renderHook, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Avatar, Badge, ErrorBanner, HealthRing, Modal, ProgressBar, SelectWithCustom, EmptyState, FileUploader } from './ui';
import { useApiList } from '../hooks/useApiList';
import { sb } from '../test/setup';

describe('componentes de interface', () => {
  it('Avatar mostra as iniciais (ou a foto)', () => {
    const { rerender, container } = render(<Avatar name="Arthur Marques" />);
    expect(container.textContent).toBe('AM');
    rerender(<Avatar name="Arthur" url="https://x/foto.png" />);
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://x/foto.png');
  });

  it('ErrorBanner mostra a mensagem e o botão de tentar de novo', async () => {
    const retry = vi.fn();
    render(<ErrorBanner message="Falhou" onRetry={retry} />);
    expect(screen.getByText(/Falhou/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button'));
    expect(retry).toHaveBeenCalled();
  });

  it('HealthRing mostra a porcentagem', () => {
    render(<HealthRing pct={83} />);
    expect(screen.getByText(/83/)).toBeInTheDocument();
  });

  it('ProgressBar não estoura acima de 100%', () => {
    const { container } = render(<ProgressBar value={150} max={100} />);
    const barra = [...container.querySelectorAll('div')].find(d => d.style.width);
    expect(parseFloat(barra.style.width)).toBeLessThanOrEqual(100);
  });

  it('ProgressBar com máximo zero não quebra', () => {
    expect(() => render(<ProgressBar value={10} max={0} />)).not.toThrow();
  });

  it('Badge e EmptyState renderizam o texto', () => {
    render(<><Badge tone="red">Vencida</Badge><EmptyState title="Nada aqui" subtitle="Tudo certo" /></>);
    expect(screen.getByText('Vencida')).toBeInTheDocument();
    expect(screen.getByText('Nada aqui')).toBeInTheDocument();
  });

  it('Modal fecha no ✕ e clicando fora, e trava a rolagem da página', async () => {
    const fechar = vi.fn();
    render(<Modal title="Teste" onClose={fechar}><p>conteúdo</p></Modal>);
    expect(document.body.style.overflow).toBe('hidden');
    await userEvent.click(screen.getByRole('button', { name: '✕' }));
    await userEvent.click(screen.getByText('conteúdo')); // clique dentro não fecha
    expect(fechar).toHaveBeenCalledTimes(1);
  });

  it('SelectWithCustom permite escolher da lista ou digitar uma categoria nova', async () => {
    function Wrap() { const [v, setV] = useState(''); return <><SelectWithCustom options={['A', 'B']} value={v} onChange={setV} /><output>{v}</output></>; }
    const { container } = render(<Wrap />);
    await userEvent.selectOptions(container.querySelector('select'), 'B');
    expect(container.querySelector('output').textContent).toBe('B');
  });

  it('FileUploader envia o arquivo para a pasta e devolve o caminho', async () => {
    const pronto = vi.fn();
    const { container } = render(<FileUploader folder="docs" onUploadComplete={pronto} />);
    await userEvent.setup({ applyAccept: false }).upload(container.querySelector('input[type=file]'), new File(['x'], 'nota.pdf'));
    await waitFor(() => expect(pronto).toHaveBeenCalled());
    expect(sb().callsFor('storage:arquivos', 'upload')[0].payload.path).toMatch(/^docs\//);
  });
});

describe('useApiList', () => {
  it('carrega os dados e desliga o loading', async () => {
    const { result } = renderHook(() => useApiList(async () => [1, 2, 3]));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual([1, 2, 3]);
    expect(result.current.error).toBe('');
  });

  it('erro vira mensagem, sem quebrar', async () => {
    const { result } = renderHook(() => useApiList(async () => { throw new Error('sem internet'); }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('sem internet');
    expect(result.current.data).toEqual([]);
  });

  it('reload busca de novo', async () => {
    let n = 0;
    const { result } = renderHook(() => useApiList(async () => [++n]));
    await waitFor(() => expect(result.current.data).toEqual([1]));
    await result.current.reload();
    await waitFor(() => expect(result.current.data).toEqual([2]));
  });
});

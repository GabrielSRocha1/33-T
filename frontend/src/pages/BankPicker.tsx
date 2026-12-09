import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { BANK_LIST, BANK_BY_CODE, type Bank } from '../data/banks';
import { brandOf } from '../data/brands';
import { officialLogo } from '../data/logos';
import { cx, Input, Modal } from '../ui';

// Instituição "interna" da 33T Invest: código 000 dispara transferência local entre contas 33T Invest.
export const TREE_BANK: Bank = { code: '000', name: '33T Invest (entre contas 33T Invest)' };

// Lista completa exibida no seletor: 33T Invest primeiro, depois todas as instituições do SPB.
export const ALL_BANKS: Bank[] = [TREE_BANK, ...BANK_LIST];

/** Resolve um banco pelo código, incluindo o pseudo-banco 33T Invest (000). */
export function bankByCode(code: string | undefined): Bank | undefined {
  if (!code) return undefined;
  if (code === '000') return TREE_BANK;
  return BANK_BY_CODE[code];
}

// Normaliza texto para busca sem acentos / caixa.
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Monograma: iniciais das palavras relevantes do nome (ignora sufixos societários).
function initials(name: string) {
  const skip = new Set(['s.a.', 'sa', 's/a', 'ltda.', 'ltda', 'do', 'da', 'de', 'dos', 'das', 'e', 'bco', 'banco']);
  const words = name.split(/[\s./]+/).filter((w) => w && !skip.has(norm(w)));
  const pick = (words.length ? words : name.split(/\s+/)).slice(0, 2);
  return pick.map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
}

/** Marca da instituição. Exibe o logo OFICIAL (arquivo em data/logos/<codigo>.svg)
 *  quando existir; caso contrário, cai no fallback: cor de marca + detalhe + monograma. */
export function BankAvatar({ bank, size = 36 }: { bank: Bank; size?: number }) {
  // 1) Logo oficial fornecido pelo projeto (recomendado).
  const logo = officialLogo(bank.code);
  if (logo) {
    return (
      <span
        role="img"
        aria-label={bank.name}
        style={{ width: size, height: size }}
        className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl [&>svg]:h-full [&>svg]:w-full"
        dangerouslySetInnerHTML={{ __html: logo }}
      />
    );
  }
  // 2) Fallback: marca colorida em SVG (composição original).
  const brand = brandOf(bank);
  const label = brand.label ?? initials(bank.name);
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="shrink-0" role="img" aria-label={bank.name}>
      <rect width="40" height="40" rx="11" fill={brand.bg} />
      {/* Detalhe de marca: arco no canto inferior direito na cor de destaque. */}
      {brand.accent && <path d="M40 40 H24 A16 16 0 0 0 40 24 Z" fill={brand.accent} opacity={0.9} />}
      <text x="20" y="21" textAnchor="middle" dominantBaseline="central" fontFamily="inherit" fontWeight="700" fontSize={label.length > 2 ? 12 : label.length > 1 ? 15 : 18} fill={brand.fg}>{label}</text>
    </svg>
  );
}

/** Modal de pesquisa de instituições (por nome ou código). */
export function BankPicker({ open, onClose, selected, onSelect }: { open: boolean; onClose: () => void; selected?: string; onSelect: (bank: Bank) => void }) {
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(''); setTimeout(() => inputRef.current?.focus(), 50); } }, [open]);

  const results = useMemo(() => {
    const term = norm(q.trim());
    if (!term) return ALL_BANKS;
    const digits = term.replace(/\D/g, '');
    return ALL_BANKS.filter((b) => norm(b.name).includes(term) || (digits && b.code.includes(digits)));
  }, [q]);

  const MAX = 120; // limita a renderização; a busca estreita o resultado.
  const shown = results.slice(0, MAX);

  return (
    <Modal open={open} onClose={onClose} title="Selecione a instituição">
      <div className="space-y-3">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
          <Input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou código (ex.: 237, Bradesco)" className="pl-10" />
        </div>
        <div className="scroll-thin -mx-1 max-h-[55dvh] overflow-y-auto px-1">
          {shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/55">Nenhuma instituição encontrada para “{q}”.</p>
          ) : (
            <ul className="space-y-1">
              {shown.map((b) => {
                const active = b.code === selected;
                return (
                  <li key={b.code}>
                    <button
                      type="button"
                      onClick={() => { onSelect(b); onClose(); }}
                      className={cx('flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-tree-50', active && 'bg-tree-50 ring-1 ring-tree-200')}
                    >
                      <BankAvatar bank={b} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{b.name}</span>
                        <span className="tabular block text-xs text-ink/50">{b.code}</span>
                      </span>
                      {active && <Check size={18} className="shrink-0 text-tree-700" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {results.length > MAX && <p className="px-2 py-3 text-center text-xs text-ink/50">Exibindo {MAX} de {results.length}. Refine a busca para ver as demais.</p>}
        </div>
      </div>
    </Modal>
  );
}

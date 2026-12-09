// Cores de marca das instituições para compor as logos em SVG.
// Observação: são usadas as CORES de marca (fatos públicos) + monograma em SVG;
// não reproduzimos a arte oficial/registrada de cada logotipo.
import type { Bank } from './banks';

// bg/fg: fundo e cor do texto. accent (opcional): segunda cor da marca,
// usada para desenhar um detalhe geométrico (composição ORIGINAL — não é a arte
// oficial registrada, apenas a identidade cromática da instituição). label: texto
// do monograma quando difere das iniciais automáticas.
export interface Brand { bg: string; fg: string; accent?: string; label?: string; }

const WHITE = '#ffffff';

// Cores por código COMPE dos principais bancos/IPs.
const BY_CODE: Record<string, Brand> = {
  '000': { bg: '#0b3d2e', fg: WHITE, label: 'TR' }, // 33T Invest
  '001': { bg: '#fae128', fg: '#0038a8', accent: '#0038a8', label: 'BB' }, // Banco do Brasil
  '003': { bg: '#005baa', fg: WHITE }, // Amazônia
  '004': { bg: '#e30613', fg: WHITE }, // Nordeste
  '021': { bg: '#0a6e3b', fg: WHITE }, // Banestes
  '033': { bg: '#ec0000', fg: WHITE, accent: '#ffffff', label: 'S' }, // Santander
  '041': { bg: '#0033a0', fg: WHITE }, // Banrisul
  '070': { bg: '#00447c', fg: WHITE }, // BRB
  '077': { bg: '#ff7a00', fg: WHITE, label: 'in' }, // Inter
  '082': { bg: '#e2001a', fg: WHITE }, // Topázio
  '085': { bg: '#0090d4', fg: WHITE }, // Ailos
  '104': { bg: '#005ca9', fg: WHITE, accent: '#f7941e', label: 'C' }, // Caixa
  '125': { bg: '#111111', fg: WHITE }, // Genial
  '133': { bg: '#008d36', fg: WHITE }, // Cresol
  '136': { bg: '#00a19a', fg: WHITE }, // Unicred
  '197': { bg: '#12b76a', fg: WHITE }, // Stone
  '208': { bg: '#001e62', fg: WHITE, accent: '#c9a24b', label: 'BTG' }, // BTG Pactual
  '212': { bg: '#7ab800', fg: WHITE }, // Original
  '237': { bg: '#cc092f', fg: WHITE, accent: '#ffffff', label: 'b' }, // Bradesco
  '246': { bg: '#003366', fg: WHITE }, // ABC Brasil
  '254': { bg: '#003c71', fg: WHITE }, // Paraná Banco
  '260': { bg: '#820ad1', fg: WHITE, label: 'nu' }, // Nubank
  '290': { bg: '#00a868', fg: WHITE }, // PagSeguro / PagBank
  '318': { bg: '#ff6600', fg: WHITE }, // BMG
  '336': { bg: '#1d1d1b', fg: WHITE, accent: '#ffcc00', label: 'C6' }, // C6 Bank
  '341': { bg: '#004990', fg: WHITE, accent: '#ec7000', label: 'i' }, // Itaú
  '380': { bg: '#11c76f', fg: WHITE }, // PicPay
  '389': { bg: '#e2001a', fg: WHITE }, // Mercantil
  '413': { bg: '#003da5', fg: WHITE }, // BV
  '422': { bg: '#002855', fg: '#e8c45a' }, // Safra
  '623': { bg: '#00aeef', fg: WHITE }, // Pan
  '633': { bg: '#003b70', fg: WHITE }, // Rendimento
  '637': { bg: '#e2001a', fg: WHITE }, // Sofisa
  '655': { bg: '#0a3d62', fg: WHITE }, // Votorantim
  '707': { bg: '#004b8d', fg: WHITE }, // Daycoval
  '745': { bg: '#003b70', fg: WHITE }, // Citibank
  '748': { bg: '#008542', fg: WHITE, accent: '#95c11f' }, // Sicredi
  '756': { bg: '#00995d', fg: WHITE, accent: '#003641' }, // Sicoob
  '350': { bg: '#e40521', fg: WHITE }, // Alelo
  '362': { bg: '#00b1e2', fg: WHITE }, // Cielo
  '323': { bg: '#00aeef', fg: WHITE }, // Mercado Pago (IP)
  '403': { bg: '#ff2d55', fg: WHITE }, // Cora
  '335': { bg: '#003cff', fg: WHITE }, // Digio
  '121': { bg: '#6a1b9a', fg: WHITE }, // Agibank
};

// Redes de cooperativas/pagamento identificadas pelo nome (cobrem a cauda longa).
const BY_NAME: { test: RegExp; brand: Brand }[] = [
  { test: /sicoob/i, brand: { bg: '#00995d', fg: WHITE } },
  { test: /sicredi/i, brand: { bg: '#008542', fg: WHITE } },
  { test: /cresol/i, brand: { bg: '#008d36', fg: WHITE } },
  { test: /unicred/i, brand: { bg: '#00a19a', fg: WHITE } },
  { test: /uniprime/i, brand: { bg: '#0e4d92', fg: WHITE } },
  { test: /ailos/i, brand: { bg: '#0090d4', fg: WHITE } },
  { test: /viacredi/i, brand: { bg: '#0090d4', fg: WHITE } },
  { test: /\bpag/i, brand: { bg: '#00a868', fg: WHITE } },
  { test: /\bip\b|pagamento/i, brand: { bg: '#4338ca', fg: WHITE } },
];

// Paleta determinística para o restante (sem marca mapeada).
const FALLBACK = ['#125240', '#1a6b52', '#0b3d2e', '#a9833a', '#7d5f25', '#2563eb', '#7c3aed', '#be123c', '#b45309', '#0e7490', '#4338ca', '#15803d'];
function fallbackBrand(code: string): Brand {
  let h = 0;
  for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { bg: FALLBACK[h % FALLBACK.length], fg: WHITE };
}

/** Resolve a marca (cores) de uma instituição: código → rede (nome) → fallback. */
export function brandOf(bank: Bank): Brand {
  return BY_CODE[bank.code] || BY_NAME.find((b) => b.test.test(bank.name))?.brand || fallbackBrand(bank.code);
}

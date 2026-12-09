// Carrega automaticamente os logos OFICIAIS que você adicionar em ./logos/.
//
// Convenção: um arquivo SVG por instituição, nomeado com o CÓDIGO do banco:
//   src/data/logos/260.svg      → Nubank
//   src/data/logos/341.svg      → Itaú
//   src/data/logos/95163002.svg → Unicred Eleva
//
// Ao recompilar (npm run build:preview), cada SVG é embutido no bundle e passa a
// ser exibido no lugar da marca colorida de fallback. Use apenas artes que você
// tenha direito de utilizar.
const files = import.meta.glob('./logos/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

export const OFFICIAL_LOGOS: Record<string, string> = {};
for (const path in files) {
  const m = path.match(/\/([^/]+)\.svg$/);
  if (m) OFFICIAL_LOGOS[m[1]] = files[path];
}

/** Retorna o SVG oficial (string) da instituição, se houver um arquivo cadastrado. */
export function officialLogo(code: string): string | undefined {
  return OFFICIAL_LOGOS[code];
}

# Logos oficiais das instituições

Coloque aqui os arquivos **SVG oficiais** dos bancos, um por arquivo, nomeados com o
**código** da instituição (o mesmo usado em `banks.ts`):

```
260.svg        → Nubank
341.svg        → Itaú
237.svg        → Bradesco
001.svg        → Banco do Brasil
104.svg        → Caixa
95163002.svg   → Unicred Eleva
```

Regras:

- **Um SVG por instituição**, com o nome `<codigo>.svg`.
- Prefira SVGs quadrados (o ícone/símbolo), que cabem melhor no avatar.
- Use somente artes que você **tem direito de utilizar** (marcas registradas pertencem
  aos respectivos titulares).

Depois de adicionar os arquivos, recompile:

```
cd frontend && npm run build:preview
cp dist-preview/index.html ../preview/TREE-preview.html
```

Qualquer instituição **sem** logo oficial cadastrado continua usando a marca colorida
de fallback (cor de marca + monograma), definida em `../brands.ts`.

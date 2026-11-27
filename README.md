# A minha garrafeira

Catálogo pessoal de vinhos — não é uma loja. Uma única página HTML, sem build nem dependências.

## Funcionalidades

- **Estante visual**: cada garrafa em stock é um círculo com a cor do tipo de vinho; clicar abre a ficha.
- **Ficha do vinho**: produtor, vinho, tipo, colheita (ou NV), região, país, castas, garrafas, formato, localização, preço por garrafa, data e local de compra, janela de consumo (beber de / até), pontuação (1–5) e notas.
- **Abrir uma garrafa**: retira 1 do stock e regista data e nota de prova no histórico do vinho.
- **Janela de consumo**: classifica cada vinho em *Beber agora*, *Passou da janela*, *Guardar até…* ou *Sem janela*, e ordena a lista pelo que é mais urgente beber.
- **Pesquisa e filtros** por tipo e por janela, incluindo vinhos já bebidos (stock 0).
- **Exportar** CSV (separador `;`, para Excel) ou JSON; **importar** JSON.

## Como usar

Abre `index.html` num browser. Os dados ficam guardados no `localStorage` desse browser — faz cópias de segurança com *Exportar → Copiar JSON*.

Quando publicada como artefacto no Claude, a página guarda o estado no próprio artefacto (capability `artifact`).

## Dados de exemplo

Arranca com 5 vinhos marcados como *exemplo* (preços e janelas ilustrativos). O botão *Apagar exemplos* remove-os.

## Limitações conhecidas

- Preço é o valor pago, não o valor de mercado.
- Sem fotografias de rótulos.
- Uso individual: sem sincronização entre dispositivos fora do artefacto.

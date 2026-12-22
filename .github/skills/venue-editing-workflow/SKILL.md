---
name: venue-editing-workflow
description: Documenta o fluxo central do produto — Import → Load → Edit → Save de venues do Foursquare (load.php, edit.php, js/4sq.js) — incluindo campos editáveis, funções core de js/4sq.js e tratamento de status HTTP da API. Use ao adicionar/alterar um campo editável, modificar o fluxo de carregamento/salvamento em massa, depurar erros de API durante edição, ou entender como main.php/load.php/edit.php se conectam.
---

# Venue Editing Workflow

## Process Flow

```
1. Import  → CSV upload (load_csv.php), busca por coordenadas (search.php), IDs/URLs (load.php) ou locais-filhos (children.php)
2. Load    → Busca dados da venue na API (load.php)
3. Edit    → Interface de edição em massa (edit.php, widgets Dojo)
4. Save    → Chamadas em lote à API (js/4sq.js → xmlhttpRequest())
```

Também suportado: `load.php?venues=id1,id2,id3` para carregar venues diretamente por ID via URL.

A aba "Importar locais dentro de outro local" usa `GET /v2/venues/{id}/children`. O campo de local pai aceita busca por nome via `search/autocomplete`, além de ID ou link; informe também uma região como coordenadas ou cidade para restringir/ordenar resultados conforme suportado pela API. O helper compartilhado `js/fsq-autocomplete.js` fornece autocomplete e geocodificação ao frontend.

## Editable Fields

Campos editáveis, incluindo controles especiais (lista conceitual; não há uma constante `EDITABLE_FIELDS` no código):

```javascript
[
    'name', 'address', 'crossStreet', 'neighborhood',
    'city', 'state', 'zip', 'phone', 'url',
    'twitter', 'facebook', 'instagram', 'categoryId',
    'description', 'menu', 'venuell', 'redes', 'hours' // lat/lng, redes e horários
]
```

Ao adicionar um campo editável, mantenha alinhados a seleção/carregamento, a renderização em `edit.php`, a serialização CSV e o payload enviado ao salvar. Campos com modal e controles próprios, como Redes, não usam um input simples de `renderizarCampo()`.

## Chains (Redes)

O campo **Redes** é opcional e acompanha a seleção `editChains` publicada por `edit.php` em `window.appBootstrap`. Quando desmarcado, os dados de `venueChains` não são processados nem exibidos, as consultas adicionais de chains não são iniciadas e as colunas de Redes não são inseridas no CSV — inclusive durante a recarga de dados parciais como venues completas. O fluxo direto de venues continua selecionando todos os campos conforme definido em `load.php`.

Com Redes selecionado, `processarRedesVenue()` lê `venueChains` da resposta da venue. `GET /v2/chains/search?query=...` fornece sugestões e `GET /v2/chains/{chainId}` pode completar nome/logo ausentes. A interface permite pesquisar por nome, informar o ID diretamente, adicionar/remover redes e promover uma rede principal. Logos e nomes são compartilhados com o CSV e tooltips.

No salvamento, `salvarVenues()` envia pelo endpoint `proposeedit` os parâmetros `primaryVenueChainId`, `addVenueChainIds` e `removeVenueChainIds`, somente quando há mudanças. O comportamento desses parâmetros foi testado na API v2, embora não esteja documentado na referência pública da API. Não inferir sucesso apenas pela presença dos parâmetros no payload: verificar status e resultado da API ao validar alterações.

O CSV inclui `venueChainId` apenas quando Redes foi selecionado. Quando disponível, os campos de proposta são `primaryVenueChainId`, `addVenueChainIds` e `removeVenueChainIds`. `normalizarCsv()` deve manter cabeçalho e linhas alinhados nos modos parcial e completo, inclusive após recarga.

## Horários

Selecionar Horas exibe o campo editável na linha e habilita Mais > Editar > Horas. O editor reutiliza `timeframes` estruturados ou grupos e intervalos em português que possa reconstruir com segurança, e busca `GET /v2/venues/{id}/hours` somente quando necessário, tanto em dados parciais quanto completos. Segmentos nomeados da API são lidos e serializados como `dia,início,fim,rótulo` (por exemplo, `7,1400,2000,Lojas`); o campo e a tooltip exibem os rótulos. Ao substituir horários de um dia na modal, segmentos nomeados existentes desse dia são preservados até serem removidos explicitamente. A tooltip e a modal apresentam os intervalos `0000,+0000`, `0000,2359` e `0000,2400` como “24 horas”, preservando o valor original na edição. A tooltip indica “Nenhum horário cadastrado” para uma ausência confirmada e “Horários indisponíveis” quando não há dados interpretáveis ou a API não retornou o campo.

Ao focar o campo, o atalho com lápis abre a modal para o local daquela linha, sem alterar as checkboxes de seleção. A opção de aplicar a todos muda o escopo para todos os elegíveis e, ao desmarcar, retorna ao local original; a abertura pelo menu mantém o comportamento de seleção em massa.

O campo vazio oferece sugestões comercial, administrativa e de shopping ao receber foco ou ser apagado; a seleção preenche a string da API e marca a linha como alterada. O shopping inclui o segmento nomeado de domingo `Lojas`. A tecla Esc fecha a lista de sugestões ou autocomplete ativa antes de fechar uma modal.

A tooltip consolida todos os intervalos de cada dia, incluindo os rotulados, unindo os que se sobrepõem ou são consecutivos; exibe os rótulos na mesma linha, após os horários, e destaca dias e nomes dos rótulos em negrito. A consolidação é somente visual: a modal mantém os segmentos separados para remoção individual e os valores enviados não são alterados.

A modal compartilha a proposta entre os modos manual e colar, alternados pelo menu de ações ou pelo link inferior sem descartar rascunhos, e apresenta uma lista superior com horários legíveis. Horários existentes são exibidos apenas para um local ou quando todos os destinatários possuem agendas conhecidas equivalentes. O X remove o intervalo exibido, preservando outros intervalos. A checkbox marcada aplica a todos os elegíveis, inclusive não selecionados; desmarcada aplica somente aos selecionados. Inicialmente fica marcada quando não há seleção e desmarcada quando há; sem seleção e desmarcada, não é possível aplicar.

A ação Limpar desmarca os dias e limpa apenas Abre e Fecha no modo manual ou a textarea no modo colar; preserva o rótulo, o rascunho do outro modo e as propostas já adicionadas.

No modo manual, toggles selecionam os dias; Shift + clique aplica o novo estado do dia clicado a todo o intervalo inclusivo desde o último clique normal, permitindo marcar ou desmarcar. A dica de Shift é ocultada após um intervalo válido e volta ao abrir outra modal; a dica equivalente para selecionar locais volta ao carregar uma nova tela de edição. Abre e Fecha oferecem sugestões locais e há um rótulo opcional. Um horário parcial válido é completado ao perder o foco. O fim anterior ou igual ao início é no dia seguinte; valores iguais representam 24 horas. Adicionar apenas um segmento nomeado preserva os horários regulares do dia. Dias não informados são preservados e podem ser fechados explicitamente. A checkbox Aberto 24/7 fica visível nos dois modos, substitui toda a proposta, inclusive rótulos, e desabilita alterações conflitantes; desmarcá-la restaura a proposta anterior. A substituição de agendas diferentes ou a perda de rótulos exige confirmação.

Na colagem são aceitos segmentos da API (`1,0800,2200;2,0800,2200`) e grupos em português ou inglês, como `Seg-Sáb 10h30–14h30 | 19h–23h`, `seg a sex 10h-23h, sáb e dom 12h-02h` e `M-F 10:00 am - 11:00 pm, Sat to Sun 12 pm - 2 am`. Intervalos podem ser separados por vírgula, ponto e vírgula, barra vertical ou quebra de linha. Sem dias, os intervalos aplicam-se a todos; intervalos seguintes sem dia herdam o grupo anterior. Textos ambíguos ou inválidos são rejeitados integralmente sem mudar a proposta. A remoção de todos os horários envia `hours=:` ao `proposeedit`; esse formato foi confirmado pelo histórico da venue e por uma resposta posterior de `/hours` com `hours: {}`. Horários comprovadamente ausentes (`hours: {}`, `timeframes: []` ou períodos vazios bem estruturados) e campos limpos por edição pendente não geram aviso de substituição. A limpeza pendente não comprova a ausência de horários no servidor. Horários existentes não interpretáveis e estados ainda desconhecidos permanecem distintos e geram confirmação; quando o campo não vem nos dados de venue, consulta-se `/hours`.

O salvamento normal envia `hours` somente quando alterado, escapando `+` como parâmetro de formulário; falhas mantêm a alteração pendente. Uma resposta HTTP 200 com `meta.code` 200 e `woes` estruturado indica que a solicitação foi aceita, mesmo quando a lista contém registros de edição; não pressupõe aprovação individual de cada proposta. Uma resposta incompleta é inconclusiva. A edição direta da string e o editor separado de CSV não validam o valor localmente: a API aceita ou rejeita o conteúdo. O CSV exportado inclui `hours` quando selecionado, com a string entre aspas; o editor de CSV importa, edita e envia essa coluna quando presente.

## Category Search and Facebook

A busca de categorias da página principal e da modal de edição usa `search/autocomplete` através de `js/fsq-autocomplete.js`, em vez de depender da correspondência textual do widget Dijit. A modal mantém feedback de adição, duplicata e limite de três categorias; preserve os textos de status específicos da página principal ao alterar o helper compartilhado.

Os GETs de categorias enviam a subtag primária do idioma preferido do navegador (por exemplo, `pt-BR` → `pt`) e mantêm caches separados por idioma. A API `users/self` não fornece uma preferência de locale do perfil.

Na edição, o campo Facebook exibe `contact.facebookUsername` quando presente e usa `contact.facebook` como fallback. Antes de salvar, prefixos como `facebook.com/` e `https://` são removidos; o payload atual continua usando `facebookUrl`.

As regressões de UI ficam em `tests/e2e/02-mass-editing.spec.ts`; os cenários de alinhamento, recarga e seleção condicional estão em `tests/e2e/05-csv-consistency.spec.ts`.

## Core Functions (js/4sq.js)

- **`carregarDadosVenues()`** — Busca os dados das venues na API e popula a interface de edição.
- **`salvarVenues()`** — Envia as edições em lote para a API.
- **`sinalizarVenues()`** — Aplica flags/reports em venues problemáticas.
- **`xmlhttpRequest(metodo, endpoint, acao, dados, i)`** — Camada de comunicação AJAX com a Foursquare API; centraliza o tratamento de erros por status code.
- **`retryRequest()`** — Reexecuta chamadas que falharam (ex.: após 429/504).

## API Error Handling Pattern

Toda chamada via `xmlhttpRequest()` deve tratar os códigos de status da Foursquare API:

```javascript
function xmlhttpRequest(metodo, endpoint, acao, dados, i) {
    switch (xmlhttp.status) {
        case 400: // Bad Request — payload inválido
        case 401: // Unauthorized — token expirado, redirecionar para login
        case 403: // Forbidden — permissão insuficiente na venue
        case 404: // Not Found — venue removida/ID inválido
        case 429: // Rate Limited — usar retryRequest() com backoff
        case 500: // Server Error — erro do lado da Foursquare
        case 504: // Gateway Timeout — usar retryRequest()
    }
}
```

Ao adicionar uma nova chamada de API, sempre passe por `xmlhttpRequest()` em vez de duplicar lógica de `fetch`/`XMLHttpRequest` — isso mantém o tratamento de erros consistente em toda a edição em massa.

## Related

- Convenções de widgets Dojo (renderizarCampo, estilos inline): `.github/instructions/dojo-widgets.instructions.md`
- Autenticação/expiração de token durante a edição: skill `session-management`

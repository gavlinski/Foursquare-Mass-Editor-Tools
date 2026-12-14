# Migração, estado atual e roadmap

**Atualizado em:** 1 de novembro de 2026

**Escopo:** evolução da aplicação legada para uma arquitetura híbrida; este documento também registra lacunas e propostas para os próximos ciclos.

## Resumo executivo

A modernização da aplicação está em andamento, não é uma conversão integral para uma nova stack. O backend já exige PHP 8.5.13 ou superior e combina classes PSR-4 em `src/` com páginas PHP procedurais na raiz. O frontend continua híbrido: Dojo Toolkit 1.8 nos fluxos existentes e JavaScript ES6 nos componentes mais novos.

Os fluxos centrais de edição em massa foram preservados e ampliados. Em particular, Chains, busca de categorias, importação de locais dentro de um local pai, testes de regressão E2E e automações de CI já fazem parte do projeto. Uma suíte PHPUnit agora cobre as classes PSR-4 e é executada obrigatoriamente no CI. Ainda não há evidência de edição de horários, tema escuro, notificações toast ou virtualização da lista.

A aplicação continuará usando a Foursquare API v2. A ferramenta de edição web do próprio Foursquare ainda a utiliza; portanto, não há migração de API planejada enquanto essa compatibilidade permanecer e não houver uma mudança oficial que exija reavaliação.

## Estado da migração

| Área | Estado verificado |
|---|---|
| **PHP e arquitetura** | PHP `>=8.5` no Composer; autoload PSR-4 para `ElioTools\` em `src/`, coexistindo com PHP procedural legado. |
| **Autenticação e sessão** | Fluxo OAuth2, gerenciamento de sessão no backend e monitoramento no frontend com barra de status. |
| **Frontend** | Dojo/Dijit continua sendo a base da interface legada; ES6 atende componentes compartilhados e funcionalidades mais novas. A migração para outro framework não foi iniciada. |
| **Edição de locais** | Fluxo de importação, carregamento, edição e envio permanece baseado na API v2. A edição de Chains, incluindo seleção da rede primária, está implementada; existem testes E2E e de consistência CSV relacionados. |
| **Busca e importação** | Busca de categorias com autocomplete, importação de locais contidos em um local pai e autocomplete de local pai estão registrados no changelog da versão 3.4.0. |
| **Mapas** | Há uma implementação modernizada do Google Maps documentada separadamente, incluindo carregamento assíncrono e integração/fallback. A operação ainda depende da configuração de API key e Map ID. |
| **Build e entrega** | Existem scripts de build/minificação, workflow GitHub Actions e procedimentos de deploy com backup e recuperação. Para os detalhes operacionais, consulte [BUILD_AND_DEPLOY.md](../BUILD_AND_DEPLOY.md). |
| **Testes** | Sete fluxos E2E Playwright, testes dos hooks e 14 testes PHPUnit para as classes PSR-4 em `src/`. `phpunit.xml` define a suíte `Unit`; `composer test` e `composer test:ci` executam os testes. O workflow PHP os exige sem um percentual mínimo de cobertura. |

### Melhorias planejadas anteriormente que já foram entregues

- **Navegação vertical entre campos:** há tratamento das teclas para navegar entre campos no editor.
- **Redimensionamento do mapa/área de edição:** a folha de estilos usa `resize: both`.
- **Retry de requisições de edição:** `js/4sq.js` mantém requisições com falha para nova tentativa.
- **Chains:** busca, edição, seleção de rede primária, integração com CSV e cobertura E2E.
- **Deploy e CI:** build, validações automatizadas, testes E2E e fluxo de deploy estão configurados; não devem continuar marcados como “próxima milestone”.
- **Busca/importação aprimoradas:** autocomplete de categoria e importação por local pai foram entregues.
- **Atualização de runtime:** a versão atual requer PHP 8.5.13 ou superior, substituindo a meta antiga de PHP 8.1.
- **Base de testes PHP:** PHPUnit configurado, cobertura inicial das classes PSR-4 e execução obrigatória no CI; o primeiro baseline não fixa percentual de cobertura.

As entregas de produto e correções recentes estão detalhadas no [CHANGELOG.md](../../CHANGELOG.md). A análise das diferenças entre APIs está em [API_COMPARISON.md](../api/API_COMPARISON.md).

### Lacunas identificadas

- **Edição de horários:** não está implementada no fluxo de edição; o código legado mantém referências ao campo `hours` comentadas.
- **Tema escuro e notificações toast:** não foram identificados como funcionalidades implementadas.
- **Carregamento progressivo/virtualização:** não foi identificada uma solução de virtualização ou carregamento incremental da lista de edição.
- **Migração da API:** fora do roadmap atual; manter a API v2 enquanto ela continuar compatível com as ferramentas de edição do Foursquare e reavaliar somente diante de mudança oficial.
- **Testes de PHP legado:** a suíte atual cobre `src/`, não os scripts procedurais na raiz.

“Não identificado” significa que a funcionalidade não aparece implementada no código e documentação consultados; não é uma garantia sobre ambientes externos ou branches diferentes.

## Roadmap proposto

As prioridades abaixo combinam valor para o produto, risco e viabilidade técnica. P0 registra a base de testes recém-concluída; as demais propostas não representam compromisso de release.

| Prioridade/status | Proposta | Importância | Viabilidade | Porte | Primeiro passo / critério de saída |
|---|---|---:|---:|---:|---|
| **P0 — concluído** | **Ativar uma base confiável de testes PHP** | Alta | Alta | M | PHPUnit cobre `AppConfig`, `SessionManager` e `FoursquareApi` com 14 testes/74 assertions, sem chamadas externas. `composer test:ci` é obrigatório no CI; não há percentual mínimo até avaliar a baseline. |
| **P1** | **Avaliar e implementar edição de horários** | Alta | Média a baixa | M–L | Confirmar que a API v2 e a conta permitem propor alterações de horários e verificar formato/semântica dos dados. Depois, desenhar edição em massa, validação, CSV e confirmação do usuário. Saída: edição testada sem perda de horários ou alteração de locais não selecionados. |
| **P2** | **Medir e melhorar listas grandes** | Média a alta, dependente do volume real | Média | M–L | Medir carregamento, edição e renderização do mapa com conjuntos representativos. Se o gargalo for DOM, avaliar renderização virtual; se for mapa, avaliar agrupamento de marcadores. Saída: melhoria medida sem quebrar seleção, edição em massa, CSV ou sincronização do mapa. |
| **P2** | **Melhorar feedback e personalização da interface** | Média | Alta para toasts; média para tema escuro | S–M | Implementar notificações acessíveis e não intrusivas; avaliar tema escuro com preferência persistida. Respeitar a integração com Dojo e as convenções de estilo inline dos widgets. Saída: feedback consistente e testes visuais/funcionais nos fluxos principais. |
| **P3** | **Reforçar acessibilidade e compatibilidade visual** | Média | Alta | M | Revisar foco por teclado, nomes acessíveis, contraste e layouts estreitos, especialmente em componentes Dojo. Saída: checklist documentado e regressões básicas cobertas. |
| **Manutenção** | **Acompanhar a compatibilidade da API v2** | Alta | Alta | S | Manter o fluxo atual; reavaliar somente quando o Foursquare anunciar alteração de suporte ou sua própria ferramenta web deixar de usar v2. |

### Ideias a adiar

- **Migração geral do JavaScript para TypeScript:** pode melhorar contratos, mas há custo de integração com Dojo e não é pré-requisito para as prioridades acima. Preferir tipar novos módulos ou módulos isolados quando houver benefício claro.
- **PWA/offline:** o fluxo depende de autenticação e operações remotas da Foursquare; cache offline pode exibir dados desatualizados ou criar expectativas de edição não suportadas.
- **SPA, React/Vue, GraphQL ou microserviços:** representam uma reescrita e uma nova superfície operacional sem necessidade demonstrada. Reavaliar somente se os limites da arquitetura atual impedirem uma demanda concreta.
- **Conversão completa de Dojo:** fazer incrementalmente, apenas em componentes com custo de manutenção ou UX comprovadamente alto; não como objetivo por si só.

## Sequência recomendada para decisão

1. Escolher em conjunto entre explorar edição de horários e medir gargalos em listas grandes.
2. Planejar melhorias de feedback/interface com critérios de acessibilidade e testes.
3. Manter a API v2; reavaliar sua continuidade apenas se houver mudança oficial relevante.

Este roadmap é uma proposta para discussão, não um compromisso de implementação. As prioridades e o escopo devem ser revistos em conjunto antes de abrir tarefas de execução.

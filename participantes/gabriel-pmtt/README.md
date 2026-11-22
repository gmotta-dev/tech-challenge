# Entrega — gabriel-pmtt

## 1. Resumo da entrega

Corrigi os defeitos do módulo de **Beneficiários** na API (.NET 10) e implementei os endpoints que faltavam (`GET /beneficiarios/{id}`, `PUT /beneficiarios/{id}`, `DELETE /beneficiarios/{id}`), além de paginação estável e filtros combináveis em `GET /beneficiarios`, seguindo o padrão estrutural do módulo de `Planos` (domínio rico, serviço com `AppDbContext`, contratos em `Api/Contratos`, exceções de domínio + middleware centralizado e `snake_case`).

No **frontend (Angular 20)**, implementei o fluxo completo de Beneficiários (listagem paginada, busca por nome, filtros combináveis por situação e plano, cadastro, edição e exclusão com confirmação), estruturei a navegação em rotas (`/` e `/planos`) e criei componentes reutilizáveis no padrão *Compound Components* (`ui/menu`, `ui/select`, `ui/tabela`, `ui/button`, `ui/input`, `ui/paginacao`, `ui/toast`).

Não implementei CRUD de Planos na interface web porque a especificação pede apenas a listagem de Planos (já entregue no código base) e o foco da entrega é o módulo de Beneficiários.

---

## 2. Decisões

### 2.1 Defeitos que encontrei no código base

**1. `POST /beneficiarios` aceitava a entidade de domínio direto no `[FromBody]`**
- **Onde:** `base/backend-dotnet/src/Desafio.Api/Controllers/BeneficiariosController.cs` e `Dominio/Beneficiario.cs`
- **O que estava errado:** o endpoint recebia `Beneficiario` direto do JSON, permitindo que o cliente enviasse `id`, `status` (ex.: `"INATIVO"`) e `data_cadastro`, contrariando a SPEC §2.3.
- **Como percebi:** leitura da SPEC §2.3 comparada ao código de `PlanosController`.
- **Como corrigi:** criei o contrato `BeneficiarioRequest` em `Api/Contratos/BeneficiarioContratos.cs` (apenas `nome_completo`, `cpf`, `data_nascimento`, `plano_id`), fechei as propriedades do domínio com `private set` e passei a definição de `Id`, `Status = ATIVO` e `DataCadastro = DateTime.UtcNow` para o construtor de `Beneficiario`.
- **O que quebraria em produção:** clientes maliciosos ou bugados conseguiriam forjar IDs, criar beneficiários já inativos ou adulterar datas de auditoria.

**2. Ausência de índice único no CPF (race condition) e erro 400 em texto puro**
- **Onde:** `Infraestrutura/AppDbContext.cs`, `Controllers/BeneficiariosController.cs` e `Aplicacao/BeneficiarioServico.cs`
- **O que estava errado:** um comentário no controller afirmava existir índice único de CPF no banco, mas `\d "Beneficiarios"` mostrou que o índice não existia. Além disso, o check prévio devolvia `BadRequest("texto")` em vez de `409` com `ErroResponse`.
- **Como percebi:** inspeção direta do schema no PostgreSQL via `psql` + leitura da SPEC §4.1.
- **Como corrigi:** adicionei `HasIndex(b => b.Cpf).IsUnique()` no `AppDbContext`, gerei a migration `CpfUnico`, movi a checagem para `BeneficiarioServico.GarantirCpfUnicoAsync` (com `IgnoreQueryFilters()`) e tratei o erro `23505` do Postgres no `SalvarAsync` convertendo em `ConflitoException` (`409`) com detalhe `("cpf", "duplicado")`.
- **O que quebraria em produção:** duas requisições simultâneas com o mesmo CPF passariam pelo check em memória e gravariam dois beneficiários duplicados no banco.

**3. Validação incompleta de CPF**
- **Onde:** `Dominio/Beneficiario.cs`
- **O que estava errado:** o código validava apenas o formato de 11 dígitos, aceitando sequências repetidas (`11111111111`) e dígitos verificadores inválidos.
- **Como percebi:** leitura da SPEC §4.1 comparada à implementação de `Beneficiario.cs`.
- **Como corrigi:** implementei `CpfValido` no domínio rejeitando sequências de dígitos repetidos e validando os dois dígitos verificadores (módulo 11), coberto por `[Theory]` nos testes.
- **O que quebraria em produção:** cadastros com CPFs fictícios/inválidos entrariam na base, comprometendo faturamento e envio à ANS.

**4. Violação de FK em `plano_id` inexistente retornando 500**
- **Onde:** `Aplicacao/BeneficiarioServico.cs`
- **O que estava errado:** ao tentar criar um beneficiário com `plano_id` inexistente (ou excluído), a requisição chegava até o `SaveChangesAsync`, disparava `DbUpdateException` de FK e caía no middleware como `500 ErroInterno`.
- **Como percebi:** teste vermelho `Criar_com_plano_inexistente_deve_devolver_422` + logs da API.
- **Como corrigi:** criei `GarantirPlanoExistenteAsync` no `BeneficiarioServico` consultando `db.Planos.AnyAsync(...)` (que já respeita o query filter de exclusão lógica de `Plano`) e lançando `NaoProcessavelException` (`422`) com detalhe `("plano_id", "inexistente")`.
- **O que quebraria em produção:** erros de entrada do cliente apareceriam como falhas internas (500) nos alertas e métricas de saúde da API.

**5. Bug N+1 e acesso direto ao `AppDbContext` em `GET /beneficiarios`**
- **Onde:** `Controllers/BeneficiariosController.cs`
- **O que estava errado:** o controller injetava `AppDbContext` diretamente, devolvia a lista crua sem envelope paginado e fazia um `foreach` chamando `FindAsync` para cada item (N+1 queries), apesar de um comentário afirmar o contrário.
- **Como percebi:** leitura do controller + SPEC §3 (tempo constante em relação ao número de registros).
- **Como corrigi:** removi `AppDbContext` do controller e movi a listagem para `BeneficiarioServico.ListarAsync` com `AsNoTracking()`, filtros combináveis e exatamente 2 queries fixas (`CountAsync` + `OrderBy/ThenBy/Skip/Take`).
- **O que quebraria em produção:** degradação severa de latência e saturação de conexões do banco conforme a tabela crescesse.

**6. Falta de exclusão lógica em `Beneficiarios`**
- **Onde:** `Dominio/Beneficiario.cs` e `Infraestrutura/AppDbContext.cs`
- **O que estava errado:** a entidade não possuía `ExcluidoEm` nem filtro global de consulta.
- **Como percebi:** comparação com `Plano` + SPEC §2.3.
- **Como corrigi:** adicionei `ExcluidoEm`, método `Excluir()`, migration `ExclusaoLogicaBeneficiario` e `HasQueryFilter(b => b.ExcluidoEm == null)` no `AppDbContext`, mantendo a unicidade do CPF via `IgnoreQueryFilters()` + índice único.
- **O que quebraria em produção:** exclusão física perderia histórico e permitiria reutilização indevida de CPF.

**7. Vazamento de subscription no frontend de Planos**
- **Onde:** `base/frontend-angular/src/app/planos/planos-lista.ts`
- **O que estava errado:** o `subscribe()` em `PlanosLista` não era cancelado na destruição do componente.
- **Como percebi:** revisão do componente ao introduzir roteamento no Angular.
- **Como corrigi:** adicionei `takeUntilDestroyed(this.destroyRef)` seguindo o mesmo padrão aplicado em `BeneficiariosLista`.
- **O que quebraria em produção:** vazamento de memória e atualizações de estado em componentes já destruídos ao navegar entre rotas.

---

### 2.2 Pontos em que a especificação não definiu o comportamento

**1. Ordenação padrão de `GET /beneficiarios`**
- **O que a spec não define:** qual campo ordena a listagem (pede apenas estabilidade na paginação).
- **O que decidi:** ordenar por `NomeCompleto` ascendente com desempate determinístico por `Id` (`OrderBy(b => b.NomeCompleto).ThenBy(b => b.Id)`).
- **Por quê:** segue a ordenação alfabética já usada em `PlanoServico.ListarAsync` e o desempate por `Id` garante que nomes iguais nunca oscilem entre páginas.
- **O que consideraria diferente:** ordenar por `DataCadastro` descendente caso o fluxo principal do operador fosse sempre revisar os cadastros mais recentes primeiro.

**2. Reativação + alteração de dados no mesmo `PUT /beneficiarios/{id}`**
- **O que a spec não define:** se ao reativar um beneficiário `INATIVO` (`status: "ATIVO"`), é permitido atualizar dados cadastrais na mesma requisição ou apenas em um segundo `PUT`.
- **O que decidi:** permitir atualizar os dados no mesmo `PUT` em que o `status` passa para `ATIVO`, bloqueando com `409` apenas quando o registro permanece `INATIVO` com alteração cadastral.
- **Por quê:** trata-se de um `PUT` completo do recurso e mantém compatibilidade direta com o caso de reativação.
- **O que consideraria diferente:** exigir duas chamadas separadas (primeiro reativar, depois editar) se houvesse exigência de auditoria separando a transição de estado da alteração cadastral.

**3. Filtro opcional `?busca=` em `GET /beneficiarios`**
- **O que a spec não define:** busca textual por nome na listagem.
- **O que decidi:** adicionar o parâmetro opcional `busca` usando `EF.Functions.ILike(b.NomeCompleto, $"%{termo}%")`, combinável com `status` e `plano_id`.
- **Por quê:** melhora significativamente o uso da interface web sem quebrar nenhum contrato existente (quando ausente, o comportamento é idêntico à SPEC).

---

### 2.3 Inconsistências que percebi

**1. Tamanho padrão de página em `GET /beneficiarios` (SPEC §3 × teste público)**
- **A spec diz:** *"tamanho: inteiro entre 1 e 100. Quando ausente, 10."*
- **O teste esperava:** `Listar_sem_informar_tamanho_deve_devolver_20_itens_por_pagina` esperava `20`.
- **Segui:** a SPEC (`10`). Ajustei o teste para `Listar_sem_informar_tamanho_deve_devolver_10_itens_por_pagina` com comentário explicando o motivo.
- **Por quê:** a SPEC é o contrato explícito e define `10` na tabela da seção 3 e no exemplo de envelope JSON.

**2. `PUT /beneficiarios/{id}` em registro `INATIVO` (SPEC §2.3 × teste público)**
- **A spec diz:** *"Beneficiário com status INATIVO é um registro congelado: seus dados cadastrais não podem ser alterados, e uma tentativa de alteração responde 409."*
- **O teste esperava:** `Atualizar_dados_de_beneficiario_inativo_deve_devolver_200` alterava o nome mantendo `Status = "INATIVO"` e esperava `200`.
- **Segui:** a SPEC (`409`). Ajustei o teste para esperar `409` (`Atualizar_dados_de_beneficiario_inativo_deve_devolver_409`) e adicionei teste separado de reativação (`200`).
- **Por quê:** a regra de congelamento é descrita de forma explícita na SPEC §2.3 e o próprio enunciado alerta que nem todo teste público está em sincronia com a especificação.

---

### 2.4 Decisões técnicas

- **Backend fiel ao padrão de `Planos`:** mantive a arquitetura enxuta existente (domínio rico + serviço com `AppDbContext` direto + contratos em `record`) sem introduzir MediatR, Repository genérico ou FluentValidation, evitando complexidade desnecessária.
- **Log estruturado de requisições:** adicionei log estruturado no `finally` de `TratamentoDeErroMiddleware` com `Stopwatch` registrando método, rota, status e duração sem interpolação de string (SPEC §7).
- **Frontend com Angular 20 + Signals + Tailwind v4 + Compound Components:** construí primitivos reutilizáveis em `src/app/ui/` (`menu`, `select`, `tabela`, `button`, `input`, `paginacao`, `toast`, `icon`) usando DI hierárquica (`MenuEstado`, `SelectEstado`), diretivas de atributo (evitando quebra de parser HTML em `<table>` e wrappers extras no trigger) e `ControlValueAccessor` (para `Select` e `InputMascara` integrarem com Reactive Forms mantendo CPF sem máscara e data ISO `YYYY-MM-DD` no modelo).
- **Ferramenta de demo em memória (`SimuladorApi` + `HttpInterceptorFn`):** adicionei um menu discreto na engrenagem da navbar (100% em memória, sem `localStorage`/cookie) permitindo simular latência, erro `503` e popular 15 beneficiários de forma idempotente (CPFs determinísticos válidos), mantendo o banco inicial zerado conforme exigido pelo `./verificar.sh`.

### 2.5 O que ficou de fora

- **CRUD de Planos no frontend:** a API já expõe todos os endpoints de Planos, mas a SPEC pede apenas a listagem na interface web; priorizei robustez, UX e testes no módulo de Beneficiários.
- **Testes automatizados E2E no frontend (Playwright/Karma):** priorizei a suíte de integração completa da API (38 testes) e testes manuais de todos os fluxos de erro e borda no navegador.

---

## 3. Uso de IA

> **Nota para o Gabriel:** revise e personalize os itens 3.1 a 3.4 com suas palavras reais antes de abrir o PR (principalmente os 3 prompts reais que você usou e o item 3.4 com honestidade total).

**Nível de uso:** intenso (como tutora técnica e aceleradora de implementação, já que eu não tinha experiência prévia com C#/.NET nem Angular — minha base é TypeScript, React, Node e PostgreSQL).

### 3.1 Ferramentas
- **T3 Code + Gemini 4 Neon:** usado como par de programação guiado — explicando conceitos de .NET/Angular com paralelos em Node/React, revisando minhas implementações, escrevendo trechos repetitivos/UI e auditando o código contra a SPEC.

### 3.2 Os 3 prompts que mais influenciaram o resultado

**Prompt 1** *(substitua pelo seu prompt real sobre o método de estudo / revisão guiada)*
```
(cole aqui o prompt em que você pediu para não entregar os defeitos de bandeja e fazer pontes com React/Node)
```
- **O que aceitei:** o método de investigar os defeitos lendo SPEC, código e `psql` antes de corrigir, e manter o padrão exato do módulo `Planos`.
- **O que descartei e por quê:** abstrações extras como MediatR/Repository para não desviar da arquitetura do projeto.

**Prompt 2** *(substitua pelo seu prompt real trazendo o padrão de Compound Components do React para o Angular)*
```
(cole aqui o prompt em que você pediu para trazer o padrão de componentes modulares — context menu, select, trigger, tabela — para o Angular)
```
- **O que aceitei:** tradução do padrão para DI hierárquica (`MenuEstado`), diretivas (`[appMenuTrigger]`, `tbody[appTabelaCorpo]`) e `ControlValueAccessor`.
- **O que descartei e por quê:** calendário visual completo no date picker (substituí por input com máscara `DD/MM/AAAA` + validação real de calendário para evitar bugs de fuso horário e UX ruim para data de nascimento).

**Prompt 3** *(substitua pelo seu prompt real de auditoria final contra a SPEC)*
```
(cole aqui o prompt em que você pediu para revisar a codebase de cabo a rabo contra a SPEC e apontar pegadinhas)
```
- **O que aceitei:** correção do payload do simulador de erro (`mensagem`), tratamento do estado vazio × erro na tabela, adição de `DetalheErro` no `catch` de corrida de CPF e os testes extras espelhando `PlanosTests`.
- **O que descartei e por quê:** testes excessivos de borda que seriam overkill frente ao escopo de `PlanosTests`, e seed automático no banco (que quebraria as asserções de total do `./verificar.sh`).

### 3.3 O que fiz sem IA
- Análise das divergências entre SPEC e testes públicos e a decisão de seguir a SPEC como fonte de verdade.
- Diagnóstico inicial do schema no PostgreSQL (`psql`) comparando `Planos` × `Beneficiarios` (falta de índice único de CPF e coluna `ExcluidoEm`).
- Direcionamento de arquitetura e UX do frontend (decisão de rotas, padrão Compound Components, máscaras de CPF/data sem impactar contrato da API, remoção de cards aninhados e ferramenta de simulação de rede/seed idempotente).
- Validação manual dos fluxos no navegador e execução/verificação de toda a stack Docker.

### 3.4 O que ainda não domino
> *(Preencha com sinceridade o que você ainda não explicaria 100% de cabeça — por exemplo: detalhes internos de configuração do EF Core / migrations geradas automaticamente pelo `dotnet ef`, ou nuances de ciclo de vida de `ControlValueAccessor` / `RxJS` avançado.)*

---

## 4. Perguntas de compreensão

### 4.1 Concorrência
**O que acontece se duas requisições simultâneas tentarem criar beneficiários com o mesmo CPF? Onde exatamente, na sua implementação, a unicidade é garantida?**

No `BeneficiarioServico.CriarAsync` (`base/backend-dotnet/src/Desafio.Api/Aplicacao/BeneficiarioServico.cs`), existe primeiro uma verificação prévia em `GarantirCpfUnicoAsync` usando `IgnoreQueryFilters()` (para considerar também registros excluídos logicamente). Porém, quando duas requisições chegam ao mesmo tempo, ambas podem passar por essa consulta antes de qualquer uma gravar. A garantia real de unicidade está no banco de dados: o índice único `IX_Beneficiarios_Cpf` definido em `AppDbContext.cs` (`entidade.HasIndex(b => b.Cpf).IsUnique()`) e aplicado pela migration `20261120221633_CpfUnico.cs`. O PostgreSQL permite apenas o primeiro `INSERT` e rejeita o segundo com o código SQL `23505` (violação de unicidade). No `BeneficiarioServico.SalvarAsync`, capturamos `DbUpdateException` filtrando `PostgresException.SqlState == "23505"` e convertemos em `ConflitoException` (`409` com detalhe `("cpf", "duplicado")`). Esse cenário está coberto pelo teste `Criar_com_mesmo_cpf_simultaneamente_deve_criar_apenas_um` com `Task.WhenAll`, que garante exatamente um `201` e um `409`.

### 4.2 Um defeito que você corrigiu
**Escolha um dos defeitos que encontrou no código base e explique: por que o código original estava errado, e em que situação real ele quebraria em produção?**

No `BeneficiariosController.cs` original, o endpoint `GET /beneficiarios` injetava `AppDbContext` diretamente e, após buscar os beneficiários, fazia um `foreach` chamando `FindAsync` para cada registro, além de não paginar nem devolver o envelope esperado. Isso criava um problema clássico de **N+1 queries**: para listar 100 beneficiários, a API disparava 101 consultas ao PostgreSQL (violando a SPEC §3, que exige tempo constante em relação ao número de registros). Em produção, conforme a base crescesse, uma tela de listagem simples multiplicaria a carga de conexões e latência no banco, podendo degradar toda a API sob uso concorrente. Corrigi removendo `AppDbContext` do controller e movendo a consulta para `BeneficiarioServico.ListarAsync` com `AsNoTracking()`, filtros combináveis (`status`, `plano_id`, `busca`) e exatamente duas queries fixas: `CountAsync` para o total filtrado e `OrderBy(b => b.NomeCompleto).ThenBy(b => b.Id).Skip(...).Take(...)` para a página.

### 4.3 O trecho mais complexo
**Escolha o trecho mais complexo que a IA gerou para você, ou o trecho mais complexo do projeto se você não usou IA, e explique linha a linha o que ele faz.**

> **Nota para o Gabriel:** escolha 1 trecho que você domina 100% (sugestão: `Select` + `SelectEstado` em `base/frontend-angular/src/app/ui/select/select.ts`, ou `InputMascara` com `ControlValueAccessor` em `ui/input/input.ts`, ou `Beneficiario.Atualizar` em `Dominio/Beneficiario.cs`). Me avisa qual você quer explicar que a gente revisa linha a linha junto pra você escrever com suas próprias palavras!

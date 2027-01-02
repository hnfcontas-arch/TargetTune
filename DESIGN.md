# Especificação de design: TargetTune com cara de ferramenta profissional

## Visão geral
O TargetTune é usado na hora de alinhar um sistema de som: com o técnico em pé ao lado do rack, quase sempre num notebook, às vezes no escuro e com pressa. O app já calcula bem. O que o faz parecer amador é a apresentação:
- ícones de emoji nos botões;
- abas de naturezas diferentes misturadas na mesma linha;
- seções numeradas fora de ordem;
- textos longos sem hierarquia;
- gráfico com rótulos pequenos e apagados;
- foco do teclado invisível.

A referência visual são os medidores profissionais: escuros, densos, mas organizados. Cada cor tem um significado e cada número tem unidade e alinhamento.

Esta especificação não muda nenhum cálculo. Ela muda só HTML e CSS e um pouco do código de desenho dos gráficos.

### Diagnóstico da tela atual (medido em 1440×900)
| # | Problema | Onde | Por que importa |
|---|---|---|---|
| D1 | Botões com emoji (🆕 📂 💾) | cabeçalho | O emoji muda de desenho entre Mac e Windows e passa ar de protótipo |
| D2 | O modo (Sala / Vias) e as vistas do gráfico (Fase, Impulso, RTA…) ficam na mesma linha e com o mesmo peso | cabeçalho | A pessoa não distingue "o que estou fazendo" de "o que estou vendo" |
| D3 | Seções fora de ordem: 1, Processador (sem número), V1–V3, 2, 3, Qualidade, 4–7 | barra lateral | O fluxo de trabalho não fica claro |
| D4 | Texto de limites do processador num bloco corrido de 5 linhas | lateral | Ninguém lê. Deveria ser uma tabela curta |
| D5 | Texto de ajuda sobreposto à curva de fase; eixos sem unidade, com "20.0" e hífen no lugar do sinal de menos; legenda com cor diferente da curva. *(Correção: os números dos eixos já tinham 11 px; pareciam menores só porque as capturas de tela eram reduzidas.)* | gráficos | Leitura e consistência |
| D6 | Indicadores do rodapé em texto corrido ("Desvio RMS antes: — depois: —") | rodapé | O resultado principal não se destaca |
| D7 | `outline: none` em todos os controles | global | Quem usa o teclado não vê onde está o foco (falha WCAG 2.4.7) |
| D8 | 46 campos sem rótulo ligado (`<label for>`) e gráficos sem descrição | global | Leitores de tela leem só "caixa de combinação" |
| D9 | Texto branco em fundo azul na aba ativa: contraste 2,54:1. Botão Parar: 3,37:1 | abas, botão | Abaixo do mínimo de 4,5:1 |
| D10 | Sem ícone do app, sem favicon e sem estado vazio no gráfico | geral | Primeira impressão fraca |

---

## Layout

Grade de 4 áreas, mantendo a estrutura atual:

```
┌──────────────────────────────── barra do app (48) ───────────────────────────────┐
│ [logo] TargetTune · nome do projeto   [ Sala / EQ | Vias / Crossover ]   ● estado  [Novo][Abrir][Salvar] │
├───────────────────────────────────────────────────────────┬──────────────────────┤
│ barra de vistas (36): Magnitude+Fase | Impulso | RTA | ... │                      │
├───────────────────────────────────────────────────────────┤  painel de passos    │
│ gráfico principal (magnitude)                    flex 1.15 │  (290 px)            │
├───────────────────────────────────────────────────────────┤  ① Equipamento       │
│ gráfico secundário (fase / vista escolhida)         flex 1 │  ② Medir             │
├───────────────────────────────────────────────────────────┤  ③ Analisar          │
│ faixa de resultados (KPIs) + tabela de filtros  máx. 30 vh │  ④ Corrigir          │
└───────────────────────────────────────────────────────────┴  ⑤ Exportar e conferir┘
```

- **Barra do app** (`--size-appbar` 48 px): só identidade, modo, estado e arquivo. O modo vira um *controle segmentado* centralizado. Ele é a decisão mais importante da tela.
- **Barra de vistas** (36 px), logo acima dos gráficos: as abas Fase, Impulso, RTA, Coerência, Filtros e Qualidade saem do cabeçalho. Assim fica claro que elas mudam só o gráfico.
- **Painel de passos** à direita, com largura fixa de 290 px (era de até 360 px até a v1.45, reduzida para dar espaço aos gráficos). As seções viram 5 passos numerados, na ordem em que o trabalho acontece:

| Passo | Modo Sala / EQ | Modo Vias / Crossover |
|---|---|---|
| ① Equipamento | placa de áudio, microfone, processador | o mesmo + questionário (V1) |
| ② Medir | sinal, duração, repetições, botão Medir | medir cada via (V2) |
| ③ Analisar | medições, média, qualidade, critérios | — (a qualidade aparece dentro do ②) |
| ④ Corrigir | curva-alvo, Auto-EQ | calcular e verificar (V3) |
| ⑤ Exportar e conferir | exportar, folha do processador, conferência elétrica | folha do processador, verificação |

Cada passo mostra no cabeçalho um **selo de estado**: `pendente` (cinza), `pronto` (verde) ou `atenção` (âmbar), com resumo de uma linha. Exemplo: "② Medir · 7 posições · média ok". Os passos continuam recolhíveis (`<details>`). Ao abrir o app, abre o primeiro passo que ainda não está pronto.

---

## Tokens de design

Todos ficam em `:root`. Os nomes atuais (`--bg`, `--acc`…) viram apelidos durante a troca, para não quebrar nada.

### Cor
| Token | Valor | Uso |
|---|---|---|
| `--color-bg` | `#111318` | fundo da janela, atrás dos gráficos |
| `--color-surface-1` | `#181b21` | barra do app, painel lateral, rodapé |
| `--color-surface-2` | `#20242c` | campos, cartões, linhas da tabela |
| `--color-surface-3` | `#2a2f39` | campo em foco e hover de linha |
| `--color-border` | `#2f3540` | divisões entre áreas |
| `--color-border-strong` | `#727b8e` | borda de campo (≥ 3:1 sobre surface-2, mínimo exigido para componente) |
| `--color-text` | `#e8ebf0` | texto principal |
| `--color-text-muted` | `#9aa3b2` | rótulos e unidades (6,8:1 sobre surface-1; 6,1:1 sobre surface-2) |
| `--color-text-faint` | `#6c7585` | só para eixos secundários e marcas d'água, nunca para texto que precisa ser lido |
| `--color-accent` | `#3da9fc` | ação principal, seleção e foco |
| `--color-on-accent` | `#06121f` | texto sobre o acento (7,4:1). Substitui o branco de hoje (D9) |
| `--color-ok` | `#4cc38a` | pronto, dentro da tolerância |
| `--color-warn` | `#f5a524` | atenção |
| `--color-bad` | `#f2555a` | erro, clipping, parar |
| `--color-on-bad` | `#1a0405` | texto sobre o botão Parar (contraste 5,9:1) |
| `--color-focus` | `#8cc8ff` | anel de foco |

**Cores dos gráficos.** São reservadas para dados e nunca se repetem na interface.

| Token | Valor | Série |
|---|---|---|
| `--plot-target` | `#e8ebf0`, tracejado 6/4 | curva-alvo |
| `--plot-eq` | `#f5c451` | filtros de EQ |
| `--plot-pred` | `#4cc38a` | previsão com EQ |
| `COLORS` (app.js) | 12 pares escuro/claro em `PAR_CLARO` | medições (linha contínua; a ativa é mais grossa). As 4 primeiras são as vias |
| `--plot-grid` | `#ffffff10` (decadas `#ffffff22`) | grade |
| `--plot-axis-text` | `#9aa3b2` | números dos eixos |

### Tipografia
Usa a fonte do sistema (Segoe UI no Windows, SF no Mac), sem baixar nenhuma fonte.

| Token | Tamanho/peso | Uso |
|---|---|---|
| `--font-title` | 15 px / 650 | nome do app |
| `--font-step` | 13 px / 600, maiúsculas pequenas, `letter-spacing .04em` | cabeçalho dos passos |
| `--font-body` | 13 px / 400 / 1,4 | campos e textos |
| `--font-label` | 12 px / 500 | rótulos dos campos |
| `--font-hint` | 12 px / 400 / 1,45 | ajuda; no máximo 2 linhas, o resto vai em "Saiba mais" |
| `--font-kpi` | 22 px / 650, algarismos tabulares | números da faixa de resultados |
| `--font-axis` | 11 px / 500, tabulares | eixos dos gráficos (hoje ~9 px, D5) |
| `--font-mono` | `ui-monospace, Consolas, monospace`, 12 px | valores na tabela de filtros e nas folhas |

Todo número com unidade segue o padrão *valor + espaço fino + unidade*, com vírgula decimal ("−7,3 dB", "63,3 Hz"). A unidade vai em `--color-text-muted`.

### Espaçamento, raio e tamanho
| Token | Valor | Uso |
|---|---|---|
| `--space-1` | 4 px | entre ícone e texto |
| `--space-2` | 8 px | entre campos |
| `--space-3` | 12 px | margem interna dos passos |
| `--space-4` | 16 px | entre grupos |
| `--radius-sm` | 4 px | campos, botões |
| `--radius-md` | 8 px | cartões, avisos |
| `--size-control` | 30 px | altura de campo e botão. Hoje ~24 px; 30 é melhor para o touchpad |
| `--size-appbar` | 48 px | barra do app |

### Movimento
| Token | Valor |
|---|---|
| `--motion-fast` | 120 ms `cubic-bezier(.2,0,0,1)` |
| `--motion-base` | 200 ms `cubic-bezier(.2,0,0,1)` |

Com `prefers-reduced-motion: reduce`, toda transição vale 0 ms.

---

## Componentes

| Componente | Variantes | Propriedades | Observações |
|---|---|---|---|
| **Ícone** | 16 / 20 px | `name` | SVG embutido num `<svg><symbol>` no próprio HTML, estilo de traço 1,75 px. Substitui os emojis (D1). Conjunto: novo, abrir, salvar, medir, parar, alto-falante, microfone, processador, exportar, conferir, aviso, ok, erro, info, mais, lixeira, olho |
| **Botão** | primário · secundário · fantasma · perigo | `icon`, `label`, `disabled`, `busy` | Primário: só 1 por passo (Medir, Calcular, Exportar). Perigo: Parar. Ícone à esquerda, texto sempre presente (nada de botão só com ícone, exceto na lista de medições, com `aria-label`) |
| **Controle segmentado** | 2–4 opções | `options`, `value` | Modo Sala/Vias; Sweep/Ruído rosa. `role="radiogroup"`, setas trocam a opção |
| **Barra de vistas** | — | `views`, `value` | `role="tablist"`; a aba ativa tem um sublinhado de 2 px no acento, sem fundo azul (resolve D9) |
| **Passo** | pendente · pronto · atenção · bloqueado | `n`, `title`, `summary`, `state` | `<details>` com círculo numerado de 20 px. O círculo fica verde com ✓ quando pronto e âmbar com ! em atenção |
| **Campo** | texto · número · seleção · caixa | `label`, `unit`, `hint`, `error` | Rótulo acima e unidade dentro do campo, à direita ("dB", "Hz", "ms"). Todo campo com `<label for>` (D8) |
| **Tabela de limites** | — | `rows` | Substitui o parágrafo do processador (D4): 2 colunas (Limite · Valor), 6 linhas, e um link "Manual" no fim. Notas "ASSUMIDO" viram selo âmbar na linha |
| **Aviso** | info · atenção · erro · ok | `title`, `body`, `action` | Ícone + título em negrito + texto. Ação opcional (ex.: "Repetir"). Mantém a borda lateral de 3 px atual |
| **KPI** | normal · bom · ruim | `label`, `value`, `unit`, `delta` | Faixa no topo do rodapé: Desvio antes → depois, Headroom, Faixa, Índice de qualidade. O valor vem em `--font-kpi` e a seta de melhora em verde (D6) |
| **Medidor de nível (VU)** | mini (cabeçalho) · painel | microfone, referência | LEDs em dBFS: verde até −6, âmbar acima, e um LED vermelho de saturação que fica aceso até zerar (microfone > −1, loopback > −0,5, os mesmos limites de *Checar níveis*). O pico fica parado por 1,5 s. Estado em `data-on`, não em `class`, para não disparar `a11yPass` a cada quadro (v1.23) |
| **Item de medição** | normal · ativo · marcado · oculto | `color`, `name`, `meta` | Linha de 32 px: amostra de cor, nome e metadado curto ("sweep · 48 kHz · 14:32"). Ações aparecem no hover e no foco |
| **Gráfico** | magnitude · fase · impulso · RTA · coerência | `series`, `range` | Canvas com `role="img"` e `aria-label` gerado ("Magnitude, 20 Hz a 20 kHz, 3 curvas"). A legenda vira lista HTML real, fora do canvas |
| **Notificação** | info · ok · erro | `text` | Canto inferior direito, 4 s, `role="status"` |

---

## Estados e interações

| Elemento | Estado | Comportamento |
|---|---|---|
| Botão (todos) | Hover | Fundo `--color-surface-3` (secundário) ou acento clareado 8% (primário), `--motion-fast` |
| Botão | Foco por teclado | Anel de 2 px em `--color-focus` com afastamento de 2 px, via `:focus-visible` (D7) |
| Botão | Desabilitado | Opacidade 0,45. Um `title` diz o motivo ("Meça primeiro uma posição") |
| Botão Medir | Medindo | Vira o botão **Parar** (perigo) com barra de progresso fina embaixo e tempo restante ("2,1 s") |
| Passo | Pendente → pronto | O círculo troca de cinza para verde com ✓ e o resumo da linha atualiza |
| Passo | Atenção | Círculo âmbar com "!". O resumo diz o motivo em até 40 caracteres ("SNR baixo abaixo de 60 Hz") |
| Campo numérico | Fora do limite | Borda `--color-bad` e mensagem abaixo ("máximo 12 dB no PA2"). O valor não é corrigido em silêncio |
| Campo numérico | Roda do mouse / setas | ↑↓ andam o passo do processador; Shift faz ×10 |
| Gráfico | Hover | Cursor em cruz e leitura no canto ("1,25 kHz · −3,4 dB · 42°") em `--font-mono` |
| Gráfico | Arrastar | Zoom horizontal na faixa arrastada; duplo clique volta a 20 Hz–20 kHz |
| Legenda | Clique | Liga ou desliga a série; a série desligada fica com o texto riscado em `--color-text-faint` |
| Item de medição | Clique | Torna ativa. Ctrl/Cmd+clique marca para a média |
| Modo Sala/Vias | Troca | O painel de passos troca o conteúdo com fade de 120 ms. A vista do gráfico se mantém se existir nos dois modos |
| Notificação | Aparece | Sobe 8 px com fade, `--motion-base`; some depois de 4 s ou com Esc |

---

## Comportamento responsivo

O app é de desktop, mas tem que funcionar no notebook de 13" do técnico e no Windows com escala de 125–150%.

| Largura | Mudanças |
|---|---|
| ≥ 1280 px | Layout completo; painel de passos com 290 px |
| 1024–1279 px | Painel de passos com 290 px; a barra de vistas vira um menu "Vista ▾" se não couber |
| 768–1023 px | O painel de passos vira gaveta sobre os gráficos (botão "Passos" na barra do app). O gráfico secundário recolhe para 40% |
| < 768 px | Não é o uso previsto. Mostra um único gráfico e avisa: "Use uma tela maior para medir" |

O motivo da gaveta abaixo de 1024 px: medindo, o gráfico importa mais que os campos, e o técnico abre os passos só para mudar algo.

---

## Casos-limite

- **Sem medição (estado vazio):** os gráficos mostram a grade com o texto centralizado "Nenhuma medição ainda" e um botão secundário "Medir agora" (vai ao passo ②) ou "Ver demonstração". Hoje aparece uma grade vazia sem explicação (D10).
- **Placa não detectada:** um aviso de erro no passo ①, com a ação "Detectar placas" e a dica "Permita o microfone quando o navegador perguntar".
- **Medindo:** os campos dos passos ①–② ficam travados. O medidor de nível pisca vermelho em clipping.
- **Cálculo demorado (crossover leva ~2–8 s):** o botão mostra "Calculando…" com um indicador giratório e o painel fica travado. Se passar de 10 s, mostra "Ainda calculando, pode levar até 30 s".
- **Nome de projeto longo:** corta com reticências em 240 px; o nome completo aparece no `title`.
- **Nomes de medição longos ou muitas medições (> 20):** a lista rola dentro do passo com altura máxima de 260 px, e um campo de busca aparece a partir de 10 itens.
- **Muitos filtros (até 30 no modo genérico):** a tabela tem cabeçalho fixo e rola dentro do rodapé.
- **Escala do Windows em 150%:** testar em 1280×720 efetivos. Nenhum controle pode ficar fora da tela.
- **Tudo em português:** frases mais longas que em inglês. Botões com largura automática, sem largura fixa.

---

## Movimento

| Elemento | Gatilho | Animação | Duração | Curva |
|---|---|---|---|---|
| Passo | Abrir/fechar | Altura e opacidade do conteúdo | 200 ms | `cubic-bezier(.2,0,0,1)` |
| Selo do passo | Muda de estado | Cor cruzada + leve aumento (1 → 1,08 → 1) | 200 ms | idem |
| Medidor de nível | Novo valor | Largura | 80 ms | linear (já existe) |
| Notificação | Aparecer/sumir | Sobe 8 px + opacidade | 200 ms | idem |
| Painel em gaveta | Abrir | Desliza da direita | 200 ms | idem |
| Curvas do gráfico | Novo cálculo | **sem animação**: o técnico compara antes/depois, e uma animação atrapalharia a leitura | — | — |

---

## Acessibilidade

- **Ordem do foco:** barra do app (modo → arquivo) → barra de vistas → gráficos → faixa de resultados → tabela de filtros → passos ① a ⑤. Um link "Pular para os passos" aparece no primeiro Tab.
- **Rótulos:** todo campo com `<label for>`; botões só com ícone ganham `aria-label`; canvas com `role="img"` e `aria-label` atualizado a cada desenho.
- **Regiões:** `<header>`, `<main aria-label="Gráficos">`, `<aside aria-label="Passos">`, `<footer aria-label="Resultados e filtros">`.
- **Atalhos de teclado:**
  - `Espaço` mede ou para (fora de campos);
  - `1`–`6` trocam a vista do gráfico;
  - `Ctrl/Cmd+S` salva o projeto;
  - `Ctrl/Cmd+O` abre um projeto;
  - `Esc` fecha a notificação ou a gaveta.
  
  A lista fica num "?" na barra do app.
- **Anúncios:** o estado da medição ("Medindo posição 3…", "Medição concluída, qualidade 82") vai para uma região `aria-live="polite"`. Erros usam `role="alert"`.
- **Cor nunca sozinha:** estados levam ícone e texto (✓, !, ×), além da cor. As medições são todas contínuas, a pedido do usuário (v1.45): quem as separa é a cor, a espessura da ativa e a lista com nome e valor no cursor. Tracejado é só do que não foi medido.
- **Contraste:** texto ≥ 4,5:1 e bordas de controle ≥ 3:1 sobre o fundo onde ficam. Corrige D9 (aba ativa e Parar).

---

## Ordem sugerida de implementação
1. ✅ **Base** (feita na v1.16.2): tokens, `:focus-visible`, contraste (D7, D9) e rótulos (D8). Os rótulos são ligados por uma rotina (`a11yPass` em app.js) que roda a cada redesenho; campo novo com `<label>` logo antes já fica certo sem código extra.
2. ✅ **Cabeçalho** (feita na v1.17.5): ícones SVG (sprite em index.html, função `ic()` em app.js), logo e favicon, controle segmentado do modo centralizado e barra de vistas separada (D1, D2). Os símbolos ✓ ⚠ ✖ ⏱ dentro dos avisos ficam para a etapa 3 (componente Aviso).
3. ✅ **Painel de passos** (feita na v1.18.3): as seções continuam as mesmas (ids `sec-*`) e são agrupadas em passos por `buildSteps()` conforme o modo; estado e resumo vêm de `stepInfo()`. Tabela de limites do processador, microfone numa seção própria, e símbolos ✓ ⚠ ✖ ⏱ ℹ convertidos em ícones por `glyphPass()` (D3, D4). Corrigido de passagem: negrito dentro dos avisos quebrava linha.
4. ✅ **Gráficos** (feita na v1.19.1): fonte do sistema também no Windows, unidade nos eixos (dB, dBFS, Hz), sinal de menos tipográfico, "20" em vez de "20.0", grade com 0 dB e décadas destacadas, títulos com fundo, cores de dados separadas das cores de estado, legenda com a cor real da medição ativa e riscada quando desligada, e mensagem com ação quando não há medição (D5, D10).
5. ✅ **Rodapé** (feita na v1.20.3): faixa de indicadores nos dois modos (Sala: desvio antes → depois com ▼ verde/▲ vermelho, headroom, qualidade, exportação; Vias: planura prevista e, depois de verificar, quanto a medição difere; maior delay, polaridade, avisos). Corrigido de passagem: a faixa do Auto-EQ não era salva no navegador, e o desvio sumia ao recarregar (D6).
6. ✅ **Ícone do app e favicon** (feita na v1.21.0): o logo do cabeçalho virou `icons/icon.svg`, PNG 192/512 e `windows/autoeq.ico` (16 a 256 px), gerados por `windows/gerar_icone.py` sem bibliotecas externas. O manifesto `manifest.webmanifest` dá nome e ícone à janela do Edge, e os atalhos do Windows usam o `autoeq.ico` (com o ícone de volume do sistema como reserva). Ainda não conferido num Windows real.

Cada etapa é independente e pode ser conferida no navegador antes da próxima. Os testes de cálculo (`testes/`) não são afetados.

## Tema claro (v1.22)

- Os tokens `--color-*` ganharam valores para `:root[data-theme="light"]`; o botão sol/lua no topo alterna e guarda em `localStorage` (`aeqm.theme`). Padrão: escuro. Um script no `<head>` aplica o tema antes de desenhar, para não piscar.
- Cores que estavam fixas no CSS (hover, toast, trilho do medidor, divisórias, etiqueta ASSUMIDO) viraram tokens.
- Gráficos: o código de desenho continua com as cores do tema escuro. `ink()` (app.js) traduz cada cor do canvas no tema claro: cinzas têm a luminosidade invertida, cores de dados são escurecidas até ter contraste ≥ 3,3:1 sobre o fundo (WCAG 1.4.11). A mesma função colore as amostras em HTML (legenda, lista de medições, vias).
- Contrastes medidos no tema claro: texto 16,9:1; texto secundário 6,4:1; botão principal e aba ativa 5,4:1; verde de "ok" 5,4:1; borda de campo 3,8:1.

## Auditoria de acessibilidade (v1.32)

Auditoria WCAG 2.1 AA de 23/12/2026. O que passou a valer:
- **Foco:** dentro de `.seg` o anel vai por dentro (`outline-offset` negativo), porque o grupo corta o que sai dele. Painéis recriados devolvem o foco ao controle equivalente (`renderList` em app.js, `keepFocus` em xover.js). Num `onchange` que recria o painel, use `depois()`: com Tab, o evento chega antes de o foco andar.
- **Gráficos:** com cursor, o canvas é `role="slider"` (frequência) e recebe foco; sem cursor (impulso e modo Vias), é `role="img"`.
- **Traço por medição:** retirado na v1.45 (`dashOf()`, `WAY_DASH`); veja *Cor nunca sozinha*. A coerência usa `C.coh` (`#b9e03a`), que não se repete em outra série.
- **Notificação:** 6 s; 8 s com *Desfazer*; erro (`{ err: true }`) fica até fechar e usa `role="alert"`. Substitui os 4 s previstos acima.
- **Tela estreita:** até 900 px de largura ou 500 px de altura, as áreas ficam empilhadas. Substitui a gaveta prevista em *Comportamento responsivo*. A condição está no CSS e em `empilhado` (app.js): mude as duas juntas.
- **Tamanho:** botões de lista com 28 px e caixas de seleção com 18 px. Os 44 px da WCAG 2.5.5 são nível AAA e não cabem na densidade do app.
- **Contraste medido:** borda de campo 3,3:1 (antes 2,94:1); título do gráfico no tema claro 5,5:1 (antes 2,2:1).

## Correções da auditoria de design (v1.34)

- **Curva prevista:** `PRED_DASH` (app.js), traço longo, em todos os gráficos. As medições são contínuas.
- **Perguntas:** `ask()` (app.js) abre um `<dialog>` com botões nomeados. Use quando "OK / Cancelar" não descrever as opções; o retorno `null` (Cancelar ou Esc) é sempre desistir. `confirm()` continua nos casos de "fazer ou não fazer".
- **Limites dos filtros:** `filterLimits()` (app.js). Valor fora do limite não entra no cálculo: o campo recebe `aria-invalid` e a linha de baixo diz o limite e o valor que continua valendo.

## Medição ativa, rascunho e passos (v1.38)

- **Medição ativa por modo:** `st.active` é a do modo na tela e `st.activeBy` guarda a do outro. `isXo()` separa vias e soma do crossover das medições de sala; `pickActive()` escolhe a substituta. Se a ativa não é a do EQ (`st.eqFor`), `#kFor` avisa no indicador de desvio.
- **Vias fora da Sala:** ao desenhar ou juntar medições marcadas, use `shown(m)` e não `m.visible`. A marca da via fica guardada para o modo Vias.
- **Não salvo:** `workSig()` resume o que vai para o arquivo; `markSaved()` guarda o resumo ao salvar ou abrir. Ajuste que só muda a tela entra em `SO_TELA`. Falha do `localStorage` passa por `draftOk()`: aviso com ação, texto no cabeçalho e pergunta ao sair.
- **Notificação com ação:** `toast(msg, { act: [texto, função] })`.
- **Passos:** começa aberto só o primeiro que não está pronto. Ao concluir um, `updateSteps()` abre o próximo e não fecha nenhum. O estado aberto/fechado vale para a sessão, não fica gravado.

## Itens finais da auditoria (v1.39)

- **Números na tela:** vírgula decimal. Use `fmtHz()`, `menos()` ou `.replace('.', ',')`. Exportação e campo `type=number` usam ponto.
- **Faixas do gráfico:** `bandKey()` mostra o nome das que estão visíveis. Faixa nova precisa de entrada ali.
- **Ajuda:** `LER` (Sala) e `LER_XO` (Vias), no mesmo painel. O botão fica no cabeçalho para valer nos dois modos.
- **Indicadores:** sempre 4 colunas; 2 × 2 até 600 px.
- **Ícone em botão:** margem de 6 px. `:only-child` não serve para achar botão só com ícone, porque ignora texto.
- **Média:** só posições. Medição com `posIds` é média e não entra em outra.

## Sistema visual (v1.39)

Só apresentação: nenhum cálculo, limite, cor de curva ou texto de interpretação mudou.

- **Tokens:** letra `--font-xs` 11, `-sm` 12, `-md` 13, `-lg` 15, `-kpi` 22 px; raio `--radius-sm` 5 e `--radius-md` 8 px; `--size-control` 30 px; `--shadow-pop` para painéis. Não escreva tamanho de letra ou raio fixo em componente novo. Exceção: o número grande do medidor de SPL (44 px).
- **Azul cheio:** só no modo de trabalho e no botão principal (`.pri`). As outras escolhas (`.seg`) usam `--color-seg-on` com contorno.
- **Contorno:** campo usa `--color-border-strong` (3:1). Botão usa `--color-btn-border`, mais discreto, porque o texto já o identifica.
- **Barra de estado:** `.statusbar`, embaixo, em uma linha. `setStatus()` continua igual. Substitui o estado no cabeçalho.
- **Barra de vistas:** existe nos dois modos. Nas Vias é `#xoLow`, com a vista atual em `data-v`.
- **Passo:** número sempre no círculo; o estado aparece em `.stepst` (✓ ou !), além da cor.
- **Abrir e fechar:** todo `summary` usa a mesma seta em CSS; os passos usam `.chev`.
- **Lista de medições:** ações sem contorno, para sobrar largura para o nome.

## Ambiente e conferência (v1.40)
- **Ambiente** é o primeiro campo da curva-alvo e aparece no Básico. O texto abaixo resume os valores e a origem. Editar a curva volta para *Personalizado*.
- **Conferir o resultado** fica no passo 5, entre Exportar e a conferência elétrica. Usa os cartões `.fd` da análise; o botão de correção fica dentro do aviso que o justifica.
- Tabelas pequenas com texto na primeira coluna usam `.mini.vtab`.
- `.kfor.ok` (verde) indica resultado medido com o EQ; `.kfor` (âmbar) continua sendo aviso.
- Ajustes novos entram em `SETTINGS` e em `NOVOS`: projeto antigo abre com o padrão, não com o valor que estava na tela.
- **Gráficos ampliados:** `data-big` no `body` (`both`, `top` ou `bottom`). É só layout e não é salvo. Os botões são `button[data-big]`; `bigButtons()` escreve ícone, rótulo e dica. Esc fecha uma coisa por vez: painel, aviso, cursor fixo e, por último, a ampliação.
  - **Áreas (v1.41):** `.bigkpi` (leitura) em cima, `.bigside` (medições) à esquerda, `main` no centro, `.bigbar` (ações) embaixo. O cabeçalho e `.viewbar` ficam escondidos. Nada de texto novo por cima das curvas: o que for leitura vai para `.bigkpi`.
  - **Gráficos visíveis:** `data-hide` no `body` (`third`, `top`, `low`), só com `data-big=both`. `data-noside` recolhe a lista. A escolha fica em `localStorage` (`aeqm.big`), fora do projeto.
  - **Gráfico extra:** `#third`, vista em `st.third`; `drawLower(canvas, vista)` desenha os dois. `syncTabs()` impede que mostrem a mesma vista. `#thirdCtl` é cópia de `#lowCtl`: `data-src` aponta para o controle original.
  - **Sincronia:** `syncBig()` atualiza menus e botões; `renderSide()` a lista, cujos cliques passam por `#mList`; `bigRead()` os valores.
- `aside` e `footer` são `position:relative` para conter os textos `.sr`.

## Medidor de SPL (v1.43)
- `#btnSpl` no cabeçalho mostra o nível sempre; `#splPop` é o placar (mesmo `.vupop` do VU, um fecha o outro). `data-full` = tela cheia, número em `vw`/`vh`.
- A calibração (`#splCalBox`) abre dentro do placar, sem modal: é preciso ver o nível e ligar o ruído rosa enquanto calibra.

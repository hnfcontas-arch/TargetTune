# TargetTune

Medidor acústico simples (no estilo do Open Sound Meter) que **já entrega os filtros de EQ paramétrico** para levar a resposta até a curva-alvo (como a função EQ do REW).

## Como abrir
- **Instalado** (pacotes em https://github.com/hnfcontas-arch/TargetTune/releases): abra pelo atalho ou pelo ícone do TargetTune. Os itens abaixo são para quem usa o código-fonte.
- **No computador, sem internet**: dê dois cliques em **Iniciar TargetTune.command** (macOS). Ele sobe um servidor local em `http://localhost:8765`, porque o navegador só libera o microfone em localhost ou https. No Windows ou no Linux, rode `python3 -m http.server 8765` na pasta do app e abra `http://localhost:8765`.
- Na primeira vez, o navegador pede autorização para usar o microfone.
- As medições ficam guardadas **no navegador de cada computador**. Para levar uma análise de um computador para outro, use **💾 Salvar** e **📂 Abrir**.

### No Mac (aplicativo)
Gere o pacote com `./mac/empacotar.sh` (sai em `dist/TargetTune-Mac-<versão>.dmg`; precisa das Command Line Tools da Apple). Abra o .dmg e arraste o TargetTune para Aplicativos. O app tem o servidor embutido (porta 8765, só este computador), dispensa o Python e fica no Dock enquanto você usa a página no navegador. Detalhes, inclusive a liberação na primeira abertura, em *LEIA-ME MAC.txt* dentro do pacote.

### No Windows 10/11
Gere o pacote com `python3 windows/empacotar.py` (sai em `dist/TargetTune-Windows-<versão>.zip`). No Windows: desbloqueie o .zip (Propriedades), extraia e rode **Instalar.bat**. Ele instala para o usuário, sem administrador, e cria atalhos que ligam um servidor local (PowerShell, porta 8765, só este computador) e abrem o app numa janela do Edge. Detalhes em *LEIA-ME WINDOWS.txt* dentro do pacote.

## Projetos: salvar, abrir e começar de novo
Os botões ficam no topo da tela, ao lado do nome do app:
- **💾 Salvar** grava tudo num arquivo `.aeqm.json` com o nome que você escolher. No Chrome e no Edge, abre a janela "Salvar como"; nos outros navegadores, pede o nome e baixa o arquivo. O arquivo guarda:
  - as medições, com impulso, fase, qualidade e calibração;
  - a curva-alvo, os ajustes de medição e os filtros de EQ;
  - o questionário do crossover e o **resultado calculado** (cortes, ganhos, delays, polaridades, EQ por via e soma prevista).

  Ao abrir, a análise volta exatamente como estava, sem recalcular.
- **📂 Abrir** carrega um projeto salvo e substitui o que está na tela (pergunta antes).
- **🆕 Novo** zera tudo para uma medição nova: medições, filtros, crossover e cálculos. Antes, pergunta se você quer salvar o atual. Os ajustes da placa de áudio e de medição continuam.

O nome do projeto aberto aparece no topo e na aba do navegador. O arquivo de projeto fica no seu computador, não no GitHub.

## Tela
- **Topo**: logo e nome do projeto à esquerda; no centro, o modo de trabalho (**Sala / EQ** ou **Vias / Crossover**); à direita, o estado, os botões Novo, Abrir e Salvar e o botão de tema (sol = mudar para o claro, lua = voltar ao escuro). A escolha do tema fica guardada neste navegador.
- **Painel da direita, em passos numerados.** Cada passo mostra no título se está pendente (número), pronto (✓ verde) ou pede atenção (! âmbar), com um resumo de uma linha. Clique no título para abrir ou fechar. Só um passo fica aberto por vez: abrir um recolhe os outros.
  - *Sala / EQ*: 1 Equipamento (placa, microfone, processador) · 2 Medir · 3 Analisar (medições, qualidade, critérios) · 4 Corrigir (curva-alvo, Auto-EQ) · 5 Exportar e conferir.
  - *Vias / Crossover*: 1 Equipamento e sistema (inclui o questionário) · 2 Medir cada via · 3 Calcular, verificar e exportar · Apoio (medições, qualidade e alvo).
- **Barra acima dos gráficos**: escolhe o que o gráfico de baixo mostra.
- **Teclado**: Tab percorre tudo com destaque visível; o primeiro Tab oferece *Pular para os ajustes*.

Dois gráficos, um embaixo do outro, no mesmo eixo de frequência:
- **Em cima: magnitude** (medição, alvo, EQ e curva prevista).
- **Embaixo: fase** (aba **Fase**, a padrão). Mostra a fase da medição ativa (mais forte) e das outras visíveis (mais fracas), suavizada pela mesma opção de suavização da tela. A referência de tempo é a chegada do impulso, para que a distância até o microfone não vire uma "espiral" de fase. Some onde a magnitude fica 40 dB abaixo do máximo, porque ali não há sinal para medir fase. Com filtros de EQ, a linha tracejada é a fase prevista, isto é, a medida mais a fase dos próprios filtros.
  - Com o ruído rosa ligado, a fase aparece em **tempo real** (H = Sxy/Sxx, a partir do atraso do Delay finder) e fica mais apagada onde a coerência é baixa.
  - Têm fase: medições por sweep, capturas do ruído rosa feitas a partir desta versão e arquivos importados com coluna de fase. Arquivos só de magnitude e médias de posições não têm fase, e o gráfico diz isso em vez de inventar uma.
- Abas do gráfico de baixo: Fase, Impulso, RTA, Espectrograma, Coerência, Comparar, Filtros e Qualidade. O botão **Como ler**, no topo da janela, explica a aba aberta e lista os atalhos.

## Novidades da versão 1.46.0
- **Mais espaço para os gráficos.** O painel da direita ficou mais estreito (290 px, antes até 360 px), e os gráficos ocupam a diferença.
- **Passo 2 aberto até confirmar as vias importadas (modo Vias).** Com vias importadas, o app só passa para o passo 3 depois que você marca a confirmação da referência de tempo. Antes o passo 2 se fechava e escondia essa caixa, sem a qual o cálculo é recusado.
- Estas duas mudanças também estão nos pacotes da 1.45.0 publicados em 01/01/2027. As contas não mudaram.

## Novidades da versão 1.45.0
- **Arrastar a medição para comparar (modo Sala).** Clique numa curva do gráfico de magnitude para selecioná-la e arraste para cima ou para baixo. Uma etiqueta ao lado do ponteiro e a barra de leitura mostram quantos dB ela subiu ou desceu. **Zerar**, na barra, volta à altura medida. Pelo teclado, com o foco no gráfico: **Alt + ↑ ↓**, 0,5 dB por toque. Só o desenho muda: Auto-EQ, médias, desvio do alvo e exportação usam o valor medido.
- **Achar uma medição no gráfico.** Passe o mouse sobre o nome dela na lista (a flutuante, a da ampliação, a do painel ou os nomes dentro do gráfico): a curva ganha borda e halo, na magnitude e na fase. Ao tirar o mouse, o destaque some.
- **Medições em linha contínua.** Nenhuma curva medida é mais pontilhada, em nenhum gráfico, nos modos Sala e Vias. A medição ativa é a mais grossa. Tracejado ficou só para o que não foi medido: alvo, curva prevista, limites e delay calculado.
- **12 cores bem diferentes entre si**, nos temas escuro e claro. Cada medição nova recebe uma cor que ainda não está em uso. Medições antigas com as cores automáticas trocam para as novas ao abrir; cor que você escolheu não muda.
- **Leitura grande também no tamanho normal (modo Sala).** A barra acima dos gráficos mostra frequência, nível, desvio do alvo, fase e coerência no cursor. O nível aparece na cor da medição ativa. Antes, só a ampliação tinha essa barra.
- **Lista de medições sobre os gráficos.** O botão **Medições**, na barra acima dos gráficos (ou a tecla **M**), abre uma lista flutuante para marcar e desmarcar curvas no tamanho normal. Arraste pelo título para mudar de lugar; duplo clique no título volta ao lugar inicial. Mostra a cor, o valor no cursor e a nota de cada medição, com os botões **Todas** e **Só a ativa**.
- **Desmarcar a medição ativa agora também a esconde.** Antes ela continuava no gráfico. Clicar no nome torna ativa e marca de novo.
- **Nome da medição.** Ao terminar um sweep ou uma captura, o app pergunta o nome e já sugere um. Enter salva; Esc mantém o sugerido. Se o nome termina em número ("Palco 1"), a próxima sugestão continua a série ("Palco 2"). Dá para desligar na própria pergunta ou no passo 2. Vale também para as vias.
- **Como melhorar a medição.** Diagnóstico com as causas em ordem, quantos pontos cada uma tira, o que fazer e a nota estimada depois de resolver. Separa o que depende da medição do que é da sala. Abre pela pergunta do nome, pela nota na lista de medições e pelo painel Qualidade.
- **Medição sem som recebe nota 0.** Se o microfone gravou só silêncio ou vazamento da placa, o app avisa. Antes uma gravação assim podia passar de 70.
- **Referência conferida em cada repetição.** Se o sweep não aparecer no loopback em alguma delas, a medição para com o aviso do cabo, em vez de salvar uma curva errada. Nas medições já salvas, o diagnóstico aponta a referência.
- **Coerência baixa com o atraso certo.** O app usa a fase para separar os casos: atraso errado (e de quanto), microfone longe demais para o ruído rosa ou barulho no lugar.
- **Sobre o TargetTune.** Clique no ícone ou no nome do app, no alto à esquerda, para ver a versão, o autor, o contato para parcerias e a licença completa. Também abre pelo fim do *Como ler*.
- **Um passo aberto por vez.** Abrir um passo do painel da direita recolhe os outros. Ao ativar o áudio no passo 1, ou ao medir a última via, o app já passa para o seguinte. Depois de medir uma posição ele continua no passo de medição, para você medir as próximas.
- **Microfone no mesmo lugar.** Ao medir, o app avisa quando o sweep parece feito no mesmo ponto de outro. A média com pontos repetidos também avisa. Só vale para sweeps.
- Fora esses casos (medição sem som ou sem referência, média com pontos repetidos), as contas da nota não mudaram.

## Novidades da versão 1.44.0
Mudam os resultados do modo Vias. Projetos com vias medidas antes desta versão podem pedir nova medição.
- **Chegada do som em cada via.** O app só aceita instantes possíveis (de 0 a 1 s) e ignora o estalo da referência que vaza para a entrada do microfone. Antes, uma via baixa podia ficar marcada em 0 ms ou em mais de 20 segundos.
- **Tempo inválido bloqueia o cálculo.** Se as repetições discordarem mais de 0,3 ms ou o pico cair fora do possível, o app diz qual via medir de novo e não calcula corte, delay, polaridade nem nível.
- **Nível entre as vias.** Só conta o trecho em que a via toca de verdade. Diferença acima de 15 dB vira aviso para conferir a medição, e não ordem de atenuar.
- **A via mais grave é subwoofer?** Pergunta para 2 ou 3 vias. Com sub, o corte fica entre 60 e 120 Hz e a via de cima começa em 60 Hz. O limite padrão do sub caiu de 200 para 120 Hz. Trocar a resposta não apaga as medições.
- **Via já filtrada.** O app avisa quando a via medida parece vir com o crossover do processador ligado.

## Novidades da versão 1.43.0
- **Medidor de SPL no topo da tela, nos dois modos.** O nível aparece sempre ao lado do VU. Clique nele para abrir o placar, com número grande, Leq, máximo e tempo. O botão de ampliar mostra o placar em tela cheia, para ler de longe. Nos gráficos ampliados, use o botão **SPL** da barra de baixo.
- **Calibração do SPL** agora fica no botão *Calibração* do placar. Mostra a entrada em uso, o nível atual e a quantos dB SPL equivale 0 dBFS. Saiu do passo 2; as calibrações já feitas continuam valendo.
- **Ruído rosa 3 dB mais forte** com o mesmo nível de saída: pico em −3 dBFS, RMS perto de −17 dBFS. O sweep não mudou e continua cerca de 14 dB acima em RMS, porque o ruído tem picos bem maiores que a média. **Baixe o nível ao voltar para o sweep** se você o subiu para o ruído. A diferença não altera a curva do tempo real.

## Novidades da versão 1.42.1
Só a licença mudou. O programa funciona como na 1.42.0.
- **Licença MIT + Commons Clause.** O uso continua gratuito, inclusive em trabalhos pagos. Vender o programa passa a exigir licença comercial do autor. A 1.42.0 foi publicada sob a licença MIT.

## Novidades da versão 1.42.0
Medições, filtros e crossover são calculados como antes.
- **Versão em inglês.** O TargetTune tem pacotes em inglês para Windows e Mac, com manual próprio. As duas versões abrem os mesmos projetos; instalar uma substitui a outra.
- **Licença MIT e autoria.** O programa é software livre, criado por Helthon Neves Farias. O aviso aparece em *Como ler* e nos pacotes.
- **Segurança ao abrir projetos de outras pessoas.** Um arquivo de projeto adulterado podia executar código na página do app. Agora só roda código do próprio TargetTune, e textos do arquivo não viram mais HTML.
- Para quem mexe no código: a versão em inglês é gerada por `node ferramentas/ingles.js` a partir do português e do dicionário `ingles/textos.json`. Texto novo sem tradução é acusado por `node ferramentas/ingles.js --conferir`.

## Novidades da versão 1.41.0
Só a tela ampliada mudou. Medições, filtros e crossover são calculados como antes.
- **Leitura grande no topo (modo Sala).** Frequência, nível, desvio do alvo, fase e coerência no cursor, em lugar fixo. O desvio fica âmbar quando passa da tolerância do alvo. Sem o mouse no gráfico, mostra o cursor fixo.
- **Medições à esquerda (modo Sala).** Cor, nome e valor de cada curva no cursor. Clique no nome para tornar a medição ativa; a caixa mostra ou esconde e, como no painel, inclui na média. A lista recolhe.
- **Até três gráficos.** Um gráfico extra (começa no Impulso) acima da magnitude e do gráfico de baixo. O menu no canto troca o que ele mostra e o × fecha. No modo Vias, o extra mostra a outra vista: fase ou impulso.
- **Barra de ações embaixo.** Capturar, zerar média, fixar cursor, suavização, escala e quais gráficos aparecem. *dB +* e *dB −* só sobem ou descem as curvas na tela.
- O cabeçalho some na ampliação. Para salvar, abrir ou ver os níveis de entrada, volte com **Esc** ou **F**.
- O app lembra quais gráficos e se a lista estavam abertos.

## Novidades da versão 1.40.0
- **Ambiente (passo 4, Curva-alvo).** Escolha casa, cinema, PA, igreja ou campo aberto: o app preenche o reforço de graves, a queda dos agudos, a tolerância e os limites de RT60 e C50. É um ponto de partida, não uma norma. Mudar a curva à mão volta para *Personalizado*.

  | Ambiente | Graves | Agudos | RT60 máx. |
  |---|---|---|---|
  | Casa / home theater | +6 dB | −0,9 dB/oit desde 1 kHz | 0,6 s |
  | Casa, preferência média (Olive) | +6,5 dB | −0,7 dB/oit desde 1 kHz | 0,6 s |
  | Cinema (curva X) | 0 | −3 dB/oit desde 2 kHz | 0,8 s |
  | PA / show | +6 dB | −1,4 dB/oit desde 1,5 kHz | 1,5 s |
  | PA / show, mais grave | +8 dB | −1,2 dB/oit desde 1,5 kHz | 1,5 s |
  | Igreja com música | +3 dB | −1 dB/oit desde 2 kHz | 1,5 s |
  | Igreja, só fala | 0 | −1 dB/oit desde 2 kHz | 1,0 s |
  | Campo aberto | +6 dB | −0,3 dB/oit desde 2 kHz | 1,5 s |

  As curvas de cinema, igreja só com fala e campo aberto são aproximações ou sugestões do app. Os limites de RT60 e C50 são sugestões do app: só geram avisos, não mudam os filtros.
- **Conferir o resultado (passo 5).** Compara a medição de antes com a de depois do EQ, no mesmo lugar. Diz se o EQ está ligado, se o ganho está certo, se o microfone mudou de lugar e se o processador faz filtros mais largos do que o app previu.
- **Definição do Q (passo 1, Processador, no Avançado).** O mesmo número de Q pode dar larguras diferentes em cada aparelho. O padrão não mudou. Se a conferência apontar filtros mais largos, troque para *Filtros mais largos*, volte à medição sem EQ e calcule de novo. A tabela mostra o Q a digitar no processador; os arquivos para Equalizer APO, CamillaDSP e biquads já saem convertidos.
- **O EQ não é mais somado duas vezes.** Numa medição marcada como feita com o EQ da tabela, o app mostra o desvio medido e não desenha a previsão.
- **O corte natural da caixa não depende mais da curva escolhida.** Antes, o reforço de graves mudava o corte encontrado. Com reforço de graves, *Calcular também cortes e agudos* pode dar um valor diferente do da versão 1.39.
- **Suavização nova: variável, 1/6 nos médios e agudos.** É o padrão em trabalhos novos. Projetos salvos continuam com a suavização que tinham.
- **Gráficos ampliados, nos modos Sala e Vias.** Não muda medições nem cálculos.
  - **Ampliar** (barra dos gráficos ou tecla **F**): magnitude e gráfico de baixo juntos, sem o painel de ajustes, os indicadores e a tabela.
  - **Setas no canto de cada gráfico**: só aquele gráfico, na janela inteira.
  - **Esc**, **F** ou o mesmo botão voltam ao tamanho normal. O tempo real, o cursor e os atalhos continuam funcionando.
- **Distância da caixa à parede de trás e C50 mínimo (passo 3, Critérios).** Com a distância, o app diz se um vale bate com o cancelamento da parede (343 ÷ 4 × distância).

## Novidades da versão 1.39.0
O cálculo dos filtros e do crossover não mudou.
- **As faixas coloridas do gráfico de cima têm nome:** *Cancelamento: não reforçar*, *Baixa confiança* e *Faixa do Auto-EQ*. Só aparecem as que estão na tela.
- **Como ler agora também vale no modo Vias**, com a explicação da soma, da fase no corte e do impulso. O botão foi para o topo da janela.
- **A média ignora médias anteriores.** Antes, uma média marcada contava como mais uma posição e podia dar peso maior às posições já incluídas nela. O app avisa quando deixa uma de fora.
- **Números na tela sempre com vírgula.** Os arquivos exportados não mudaram: continuam no formato que cada programa lê.
- Em janelas estreitas, os indicadores ficam numa linha só, e os botões de escala não cobrem mais a frequência de corte.
- Depois da verificação final das vias, a mensagem de estado não fica mais parada em "Analisando…".
- **Visual revisto, sem mudar medições nem resultados:**
  - as mensagens de estado ficam numa barra embaixo da janela, sem corte;
  - o modo Vias ganhou a barra **Fase / Impulso**, no lugar do botão *Ver impulso*, e botões para começar quando não há medição;
  - só a ação principal e o modo de trabalho usam o azul cheio;
  - o número do passo fica sempre visível, com ✓ ou aviso ao lado.

## Novidades da versão 1.38.0
Nenhum cálculo mudou.
- **Sala e Vias não misturam mais a medição ativa.** Antes, medir uma via trocava a medição usada no EQ de sala, e o desvio e o nível do alvo mudavam sozinhos. Agora cada modo guarda a sua.
- **As vias não entram mais no gráfico nem na média da Sala.** Elas continuam na lista, com a caixa desligada. Para ver uma via na Sala, clique no nome dela. A *Média das marcadas* ignora as vias nos dois modos.
- **Aviso quando o EQ é de outra medição.** Se você escolher uma medição diferente daquela em que o EQ foi calculado, o quadro *Desvio do alvo* diz isso.
- **Trabalho não salvo aparece no topo**, com um ponto no botão *Salvar*. Se o navegador não conseguir guardar o rascunho automático (por falta de espaço, por exemplo), o app avisa, oferece *Salvar projeto* e pergunta antes de fechar.
- **Só o passo da vez começa aberto.** Ao concluir um passo, o próximo que falta se abre. O app não fecha os que você abriu (mudou na 1.45.0: agora só um fica aberto por vez). O *Gerador de sinal* começa fechado.
- Projetos salvos antes abrem normalmente.

## Novidades da versão 1.37.0
Mudanças que vieram de comparar o app com o REW na mesma caixa, em três posições. A medição em si não mudou: os dois programas concordaram.
- **Repetições que falham em parte da faixa agora reprovam a medição.** Antes, só a mediana contava, e uma varredura com defeito em 2 oitavas passava. Se as repetições diferirem em meia oitava seguida ou mais (fora do que já é ruído), aparece um erro, a nota cai e o critério *Maior faixa com repetições diferentes* fica reprovado.
- **O Auto-EQ não cria mais filtros abaixo do corte de graves do alvo.** Ele começa onde o corte já baixou o alvo em 6 dB, mesmo que a *Faixa de ajuste* comece antes.
- **Filtros com ganho quase zero são retirados**, para não ocupar bandas do processador à toa.
- **Aviso quando o reforço total limita o reforço por filtro.** Aparece embaixo dos dois campos.
- **Aviso de EQ calculado em uma posição só**, na tela e nos arquivos exportados (texto, Equalizer APO, CamillaDSP e folha do processador).
- **Gerador com tom puro.** O gerador (passo 1) agora toca um tom senoidal limpo na frequência ajustada, e esse é o padrão. Mudar a frequência com o som ligado desliza de uma para a outra, sem estalo. O ruído em banda continua disponível no campo *Som*.
- Projetos salvos antes abrem normalmente. Os filtros guardados neles só mudam se você recalcular o EQ.

## Novidades da versão 1.36.0
- **Exportar FIR** (passo *Exportar* da Sala e passo 3 das Vias). Gera os filtros como FIR em WAV de 32 bits float, texto (um coeficiente por linha) ou binário float de 32 bits. O número de coeficientes pode ser automático ou escolhido (512 a 65536), e o app mostra quanto o FIR difere da curva prevista.
  - *Sala*: um arquivo com todos os filtros ligados e o volume já reduzido para não saturar. A fase pode ser a mesma dos filtros (sem atraso) ou linear (atrasa o som).
  - *Vias*: um arquivo por via, com passa-altas, passa-baixas e EQ. **Ganho, polaridade e delay ficam de fora**: programe os da folha.
  - Não use o FIR junto com os mesmos filtros no processador, senão a correção dobra. A taxa do arquivo tem de ser a do aparelho.
- **Medições para o Smaart** (lista de medições: *Ativa para o Smaart* e *Marcadas p/ Smaart*). Texto com frequência, magnitude, fase e coerência (nas medições por sweep, a coerência é estimada pela relação sinal/ruído). No Smaart: *File > Import > ASCII* (o Smaart LE não importa ASCII). Vias medidas em sequência saem com a mesma referência de tempo.
- **Caixa de 1 via (full range)** no modo Vias. O app mede a caixa, calcula o EQ e, se você quiser, o passa-altas de proteção dos graves. Sem corte, delay nem polaridade para acertar.
- **Nível entre as vias** (passo 2 das Vias). Assim que todas estão medidas, um quadro mostra a diferença em dB e quanto atenuar ou aumentar em cada uma. Dá para comparar com a via mais fraca, com a média ou com uma via escolhida. Os ganhos calculados na folha não mudaram.

## Novidades da versão 1.35.0
- **Aviso de corte fora do limite do falante** (modo Vias). O app avisa quando o passa-altas de uma via fica abaixo do limite seguro, ou o passa-baixas acima do recomendado. Isso acontece quando você fixa o corte ou quando as faixas das duas vias não se encontram. Antes, o corte fixado era aceito sem dizer nada.
  - O aviso aparece em *A resolver*, junto do corte e no começo da folha exportada. O app não muda o valor que você fixou.
  - Nenhum cálculo mudou. Em projetos salvos antes, clique em **Calcular** para o aviso aparecer.

## Novidades da versão 1.34.0
- **Curva prevista tracejada.** No gráfico de magnitude e na legenda, a *Prevista* agora tem traço longo. Antes, só a cor a separava da *Medição*, e as duas podiam ficar em verdes quase iguais.
- **Filtro fora do limite não é mais trocado em silêncio.** Ao digitar um valor que o processador não aceita (ex.: 40 dB no PA2), o campo fica marcado, o app diz o limite e o filtro continua com o valor anterior.
- **Perguntas com botões claros.** *Novo* e a importação de uma via com filtro de proteção não usam mais "OK / Cancelar". Cancelar ou Esc sempre desiste. Se você escolher salvar e desistir na janela de salvar, nada é apagado.
- **Movimento reduzido.** Com essa opção ligada no sistema, *Medir agora* vai direto ao passo, sem rolagem animada.

## Novidades da versão 1.33.0
- **Gerador de ruído** (passo 1, abaixo da placa de áudio, nos modos Sala e Vias). Toca ruído só na faixa escolhida: frequência de 20 Hz a 20 kHz (digitada ou no controle, em terços de oitava), largura de 1, 1/3 ou 1/6 de oitava e nível de −60 a 0 dB.
  - O nível é só do gerador e não muda o das medições. O volume elétrico (RMS) é o mesmo em qualquer frequência: −18 dBFS com o nível em 0 dB.
  - Toca no *Canal de saída* do passo 1 e entra aos poucos. Medir, testar a saída, checar níveis ou ligar o ruído rosa o desliga.
  - Para vê-lo no RTA (modo Sala): no passo 2, abra *Ruído rosa (tempo real)*, escolha *Sinal: Nenhum (sinal externo)* e clique em *Ouvir sinal externo*.
  - Comece com o nível baixo. Graves fortes num driver de agudos podem danificá-lo.

## Novidades da versão 1.32.0
Acessibilidade e leitura. Nenhum cálculo mudou.
- **Tudo pelo teclado.** O nome da medição virou botão. Com o foco num gráfico (modo Sala), as setas movem o cursor (Shift: 1 oitava), Home e End vão às pontas e Enter fixa um ponto. O anel de foco aparece também nos seletores, e o foco não se perde mais ao editar ou excluir.
- **Desfazer exclusão.** Excluir uma medição ou um filtro mostra **Desfazer** por 8 segundos (ou Ctrl/⌘ + Z).
- **Botões de escala** no canto do gráfico de cima: aproximar, afastar, subir, descer e automática. No modo Vias, o botão **Ver impulso / Ver fase** troca o gráfico de baixo.
- **Curvas por cor e por traço.** A medição ativa é contínua; cada uma das outras tem um traço (mudou na 1.45.0: todas são contínuas). A coerência ganhou cor própria (verde-limão, pontilhada).
- **Zoom de 200% e janelas estreitas.** Abaixo de 900 px de largura, gráficos, ajustes e resultados ficam um embaixo do outro. Ali a roda do mouse rola a página; use Shift + roda ou os botões para a escala.
- **Avisos.** Ficam 6 segundos na tela, e os de erro ficam até você fechar (✕ ou Esc).
- Botões e caixas de seleção maiores na lista de medições, e título do gráfico legível no tema claro.

## Novidades da versão 1.31.0
- **Crossover com várias posições do microfone** (modo Vias, passo 2, até 5). Meça todas as vias na posição 1, clique em **+**, mude o microfone e repita. O app escolhe o corte, o delay e a polaridade que melhor servem a todas as posições e mostra quanto a soma perde em cada uma. Em salas simuladas muito reverberantes, a perda média em lugares não medidos caiu de cerca de 1,2–1,4 dB (uma posição) para 0,6–0,7 dB (três).
- Com uma posição só, o cálculo é o mesmo de antes, e o app avisa que o ajuste vale só para aquele ponto.
- **EQ sem filtros que brigam entre si.** O Auto-EQ não deixa mais um reforço a menos de 1/4 de oitava de um corte. Usa menos filtros, com resultado praticamente igual fora dos pontos medidos. O mesmo vale para o EQ de cada via.
- **Resultado do EQ por posição.** Com a média de várias posições, o número em destaque é o desvio médio **nas posições**. O da curva média, que parecia melhor do que a realidade, aparece abaixo.
- **Básico e Avançado.** O botão no alto do painel mostra só os ajustes essenciais ou todos. No Básico, os avançados continuam valendo, e o app avisa se algum está fora do padrão.

## Novidades da versão 1.30.0
- **Quadro do resultado do crossover refeito.** Primeiro o resumo, depois os avisos (clique para ler cada um), os pontos de corte e o que programar em cada via. Cada valor traz logo abaixo **o motivo da sugestão**, calculado no seu caso: por exemplo, quanto a soma perderia sem aquele delay. Os motivos também saem na folha exportada.
- **Proteção do sub.** O EQ não reforça mais abaixo do que a caixa responde, nem no crossover nem no Auto-EQ de sala. No passo 1 do modo Vias há o campo **Proteção em graves**: informe a sintonia do duto, ou o passa-altas do fabricante, e ele entra na fase e na soma previstas. Com a sintonia, o app usa um passa-altas 10% abaixo dela.
- **Filtro Butterworth de 18 dB/oitava corrigido.** Atenuava 7,8 dB no corte, em vez de 3 dB. **Se você usou BW18 no crossover ou como proteção ao medir, calcule de novo.**
- **Salas muito reverberantes.** A reverberação longa não é mais confundida com ruído de fundo. Nessas salas, a gravação de cada sweep dura até 5 s a mais.
- **Cancelamentos.** Vales largos, causados por paredes, também são reconhecidos e não são reforçados. Reforços usam Q de no máximo 2.
- **Resultado do crossover mais seguro de ler.** O selo só diz *Pronto para programar e verificar* quando não há pendência. Os avisos se dividem em *A resolver* e *Para saber*. **Verificar** e a folha do processador ficam logo abaixo deles.
- **Verificar não reprova mais ajuste certo em sala viva.** A medição final e a previsão agora usam a mesma janela de tempo.
- **Alvo no gráfico do crossover.** A linha tracejada mostra o alvo usado no cálculo. Antes, mostrava sempre a curva da aba Sala.
- Cada via aparece com o nome, a nota e o botão *Medir* inteiros, e a mensagem do topo usa até duas linhas.
- **Ver todos os filtros.** O botão no quadro de baixo (no modo Vias, **Ver todas as vias**) esconde o gráfico de fase e mostra a tabela inteira, com a curva de resposta ainda à vista. Esc volta ao normal. O efeito por posição virou uma linha de resumo: clique para abrir.
- Medições já salvas mantêm o ruído e o RT60 calculados na versão antiga: em sala reverberante, meça de novo. Clique em **Calcular** para atualizar resultados salvos.

## Novidades da versão 1.29.0

- **Nível do ruído rosa ao lado do botão de ligar**: os botões **−** e **+** mudam o nível em 1 dB (com Shift, 5 dB), com o ruído tocando ou não. As teclas **+** e **−** fazem o mesmo. Vale também para arquivo de música.
- É o mesmo valor do *Nível de saída* da placa: muda também o nível do próximo sweep e do cabo de loopback.

## Novidades da versão 1.28.0

- **Novo nome**: o AutoEQ Meter agora se chama **TargetTune**. Os cálculos e as funções são os mesmos.
- **Seus projetos continuam abrindo**: os arquivos seguem com o final `.aeqm.json`, e as medições guardadas no navegador aparecem normalmente.
- **No Windows**, o instalador troca o programa antigo pelo novo, com a pasta e os atalhos.

## Correção da versão 1.27.1

- **Não reforçar cancelamentos**: a proteção agora vale para a soma dos filtros, não só para o ponto onde cada filtro nasce. Antes, um filtro ao lado do vale, ou entre dois vales próximos, podia crescer e encher o cancelamento. O reforço dentro do vale fica em torno de 1 dB acima do que a região em volta pede.
- **Alerta de distorção perto de 10 kHz**: era falso. Os harmônicos só podem ser medidos até perto do fim do sweep (22 kHz), e o app contava os que caíam além disso. Agora a distorção é avaliada até cerca de 9,8 kHz; acima disso ela não é medida. A correção do índice de qualidade e do gráfico vale também para medições já salvas.
## Novidades da versão 1.27.0

### Nível do alvo calculado pela medição (passo 4, Corrigir)
O botão **Calcular nível do alvo pela medição** sobe ou desce a curva-alvo até encaixar na medição ativa. Assim o Auto-EQ não gasta filtros com diferença de volume. **O formato não muda**: tipo, cortes, curva de sala e house curve ficam como você definiu.

- O cálculo usa o corpo da resposta dentro da faixa do alvo e dá pouco peso a picos de modos e a cancelamentos. A opção *auto*, ao lado do nível, é mais simples: faz a média da faixa do Auto-EQ. Ao usar o botão, ela é desligada.
- Marque **Calcular antes dos filtros** para o nível ser refeito toda vez que você usar *Casar resposta com o alvo*.
- **Desfazer cálculo do alvo** volta aos valores anteriores.

Escolha antes o **Tipo** certo (faixa completa ou subwoofer). O app recusa medições de uma via só ou com pouca faixa confiável. De preferência, use a média de várias posições.

**Opcional: Calcular também cortes e agudos** (vem desligado). Muda também os campos de corte natural da caixa, nos graves e nos agudos, e a queda dos agudos, de 0 a 1,5 dB por oitava. O reforço de graves nunca é calculado: numa medição ele se confunde com os modos da sala, e é questão de gosto. Com house curve carregada ou curva de sala desligada, a queda também não é calculada.

## Correção da versão 1.26.1
O índice de qualidade só olhava a coerência dentro da faixa do Auto-EQ. Uma curva do tempo real podia receber 100/100 com os agudos ruins. Agora a coerência baixa fora dessa faixa também gera alerta e tira pontos. Medições já feitas são reavaliadas ao abrir.

## Novidades da versão 1.26.0

### Medidor de SPL (no topo da tela)
Mostra o volume em dB(A) ou dB(C), Slow, Fast ou Leq, com média, máximo e tempo. Sem calibração, o valor aparece em dBFS: serve para comparar, mas não é o volume real.

Para calibrar, ative o áudio, clique no nível no topo, depois em **Calibração**, e escolha em **Calibrar com**:
- **Calibrador de 94 ou 114 dB** (recomendado): encaixe o microfone, ligue o calibrador e clique em *Calibrar*. O tom precisa ser de 1 kHz.
- **Decibelímetro**: ligue o ruído rosa, ponha o aparelho ao lado do microfone, digite a leitura dele e clique em *Calibrar*. O erro do decibelímetro passa para o app.

A calibração fica guardada neste navegador, uma por placa e canal. **Ela só vale para o ganho usado na hora**: se mexer no ganho da placa ou trocar de microfone, calibre de novo. O app não tem como perceber essa mudança. Se a entrada saturar, ele avisa.

As curvas A e C seguem as fórmulas da IEC 61672-1, e o arquivo de calibração do microfone é descontado. Mesmo assim, é uma orientação: não substitui um decibelímetro certificado em laudo ou fiscalização.

### Ignorar frequências sem sinal na referência (tempo real)
Com música, nem toda frequência toca o tempo todo. Nas pausas, o app passava a medir só o ruído da sala e a curva dançava. Agora cada frequência só entra na média quando a referência tem som nela; nas outras fica a última leitura boa. Onde nunca houve som, a coerência fica em 0. Vem ligado, e com ruído rosa não muda o resultado. O RTA continua mostrando tudo.

### Observações e ajuste em dB por curva
Clique em ⓘ ao lado da medição para anotar posição e condições, e para subir ou descer a curva (também dá para arrastá-la no gráfico). **O ajuste muda só o desenho**: Auto-EQ, médias, desvio do alvo e exportação usam o valor medido. O painel mostra também a data, a placa, o pico de entrada e, nas capturas com SPL calibrado, o nível em dB(A). Tudo vai junto no projeto, e as observações saem também no .txt da resposta.

## Novidades da versão 1.25.0

### Conferir com o Smaart (passo 3, Analisar)
Mede a mesma caixa nos dois programas, mostra a diferença e, se for o caso, corrige as medições deste app.
1. Deixe o microfone parado e não mexa em volume, EQ nem ganho da placa até o fim. Use o mesmo canal e, de preferência, a mesma referência nos dois (cabo na entrada 2).
2. Confira se o arquivo de calibração do microfone está carregado nos dois programas, ou em nenhum.
3. Neste app, faça um sweep ou capture a curva do ruído rosa.
4. No Smaart, acerte o atraso e meça a função de transferência sem suavização, com o limite de coerência (blanking) em 0. Guarde a curva.
5. Selecione a curva guardada, tecle **Ctrl + C** e clique em **Colar do Smaart**. Também dá para usar *Export to ASCII* e *Importar arquivo*.
6. Clique em **Comparar**.

O app só compara onde a coerência passa do limite nas duas medições, desconta o nível e diz uma destas coisas:
- **Os dois apps concordam**: até 1 dB RMS e até 1,5 dB na tendência. Não há o que corrigir.
- **Dá para corrigir**: diferença larga e suave, de até 6 dB. O botão *Aplicar correção* passa a descontá-la de sweeps e capturas, nos dois modos. O RTA não muda.
- **Meça de novo**: pouca coerência, diferença maior que 6 dB ou irregular. O app não deixa corrigir, porque isso não é calibração.

Esses limites são heurísticos. A correção usa a diferença alisada em 1/3 de oitava. **Confirme em outra posição do microfone**: se ali os dois não concordarem, remova a correção. Ela vale para este conjunto de microfone, placa e referência, fica guardada no projeto e pode ser desligada. Médias calculadas antes de ligar ou desligar a correção não mudam: refaça-as.

**Coerência**: o Smaart mostra por padrão a raiz da coerência e este app usa a forma ao quadrado (0,80 lá = 0,64 aqui). A importação converte. Se você ligou *Squared Coh* no Smaart, marque a opção.

### Várias curvas sobrepostas
- Marque as curvas na lista, ou use **Sobrepor todas** e **Só a ativa**. O gráfico mostra os nomes e o valor de cada uma na frequência do cursor.
- **Igualar níveis na tela** põe todas na altura da curva ativa, para comparar só o timbre. Os dados não mudam.
- Clique no quadradinho de cor para trocar a cor da curva.
- *Importar .txt* aceita vários arquivos de uma vez. Os do Smaart trazem fase e coerência.

### Aviso de coerência baixa
Aparece no gráfico, ao vivo e na medição ativa, com as faixas ruins, uma faixa âmbar no pé do gráfico e a causa mais provável (atraso, ruído nos graves ou referência). Curvas com coerência baixa recebem ⚠ na lista. O limite é a *Coerência mínima* dos critérios de qualidade (0,7). Para desligar: *Avisar coerência baixa*, no passo 2.

## Novidades da versão 1.24.0

### Tempo real (passo 2, aba Ruído rosa)
- **Captura em thread própria (AudioWorklet).** Antes, desenhar os gráficos podia corromper trechos da gravação e derrubar a coerência sem motivo acústico. Navegador sem esse recurso usa o método antigo.
- **FFT: janela múltipla** (padrão em instalações novas). Janela longa nos graves, para separar frequências próximas, e curta nos agudos, para rejeitar reflexões. Quem já usava o app continua com a FFT que tinha: troque no campo *FFT*.
- **Tipo de média**: a *complexa* reforça o som que chega em fase com a referência e rejeita ruído e reverberação. A de *energia* soma tudo o que chega ao microfone, mesmo fora de fase, e se parece mais com o que se ouve. Muita diferença entre as duas indica sala ou ruído dominando.
- **Média infinita**: acumula até você clicar em *Recomeçar média*.
- **Ocultar coerência abaixo de**: esconde os trechos em que não se pode confiar (0 = mostra tudo).
- **Sinal**: ruído rosa do app, um arquivo de música ou um sinal externo. Com sinal externo e sem cabo de referência, só o RTA e o espectrograma funcionam.
- **Atraso**: botões − e + andam 1 amostra. *Seguir o atraso* refaz o alinhamento sozinho se o microfone mudar de lugar.

### Gráficos
- **Fase**: ±180°, desdobrada ou atraso de grupo (ms).
- **Impulso**: linear, em dB ou envelope (ETC), por faixa de oitava, com a curva de Schroeder.
- **RTA**: barras por fração de oitava e retenção de picos.
- **Espectrograma**: frequência × tempo. Uma linha vertical que persiste é uma ressonância ou uma microfonia começando.
- **Comparar**: cada curva menos a medição de referência, com opção de igualar o nível.
- **Magnitude**: faixa de tolerância em volta do alvo (passo 4) e a porcentagem da faixa que está dentro dela, antes e depois do EQ. A coerência aparece no alto do gráfico.
- **Cursor**: a barra acima dos gráficos mostra frequência, nota musical, comprimento de onda, nível, desvio do alvo, fase e coerência. **Ctrl + clique** fixa um ponto e mostra a diferença até ele. Esc solta.

### Médias de posições e STI
- A *Média das marcadas* tem quatro tipos: energia; energia com níveis igualados; dB ponderada pela confiança; dB simples.
- **STI** (inteligibilidade da fala, 0 a 1): estimativa feita a partir da resposta ao impulso do sweep. Não é uma medição conforme a IEC 60268-16, porque não considera o nível real da fala nem o ruído no local.

### Atalhos (modo Sala / EQ)
| Tecla | O que faz | Tecla | O que faz |
|---|---|---|---|
| G | liga ou desliga o tempo real | Espaço | captura a curva |
| V | recomeça a média | L | procura o atraso |
| D | liga ou desliga o seguir atraso | , e . | atraso −1 / +1 amostra |
| C | mostra a coerência | Q | compara com a medição ativa |
| P | retém os picos do RTA | X | mostra o alvo |
| Z | próxima medição | 1 a 8 | troca o gráfico de baixo |
| ? | abre a ajuda | Esc | fecha painéis e solta o cursor |
| + e − | nível do ruído rosa ou da música, ±1 dB | Ctrl/⌘ + Z | desfaz a exclusão, com o aviso na tela |
| F | amplia os dois gráficos ou volta | Esc | também sai da ampliação |
| M | abre ou fecha a lista de medições sobre os gráficos | | |
| ← e → | com o foco no gráfico, move o cursor (Shift: 1 oitava) | Enter | com o foco no gráfico, fixa o cursor |

Os atalhos podem ser desligados no painel *Como ler*.

### Correções
- A curva em tempo real agora desconta a calibração do microfone.
- A curva em tempo real aparece no tema claro (antes era branca sobre branco).
- Esconder *Medição* com *Prevista* ligada não trava mais o gráfico.
## Fluxo de uso
1. **Placa de áudio**: configure a placa (veja abaixo) e clique em *Ativar áudio*. Ajuste o *Nível de saída* para o pico de entrada ficar entre -20 e -6 dBFS.
   - **VU no topo da tela**: duas barrinhas de LED, **M** (microfone) e **R** (referência). Verde até −6 dBFS, amarelo acima disso e o último LED vermelho quando satura. O vermelho fica aceso até clicar em *Zerar picos* ou começar outra medição.
   - **Clique no VU** para abrir o painel de níveis: valor em dBFS e um check de cada entrada (bom, baixo, alto, saturado, sem sinal). Ligue o ruído rosa e ajuste o ganho olhando o painel. No modo Sala, o botão *Checar níveis* também está ali. `Esc` ou ✕ fecha.
   - Com referência **interna**, a barra R mostra o sinal digital do próprio app, que só aparece quando ele toca algo. Com **cabo (loopback)**, mostra o que chega na entrada de referência.
2. **Medição**:
   - *Sweep* (aba **Sweep**, botão **▶ Medir (sweep)**): varredura logarítmica de 15 Hz a 22 kHz, com média de N repetições. Gera a resposta ao impulso, aplica a janela (125/500 ms) e calcula a resposta em frequência. É o método do REW.
   - *Ruído rosa (tempo real)*: escolha a aba **Ruído rosa** e use o botão **Ligar / Desligar ruído rosa**. Com ele ligado, o gráfico de cima mostra a resposta em tempo real (selo vermelho *TEMPO REAL*, com atraso e coerência média; a curva fica mais apagada onde a coerência é baixa) e o de baixo mostra coerência ou RTA, como no OSM. O botão *Capturar* salva a curva atual como medição. Os botões **−** e **+** em *Nível do sinal* mudam o nível em 1 dB (com Shift, 5 dB), com o ruído tocando ou não. É o mesmo valor do *Nível de saída* da placa, então vale também para o sweep.
   - *Checar níveis* (como o *Check levels* do REW): grava 1 s de silêncio e toca um sweep curto no mesmo nível e canal da medição. Mostra o pico (ideal entre -20 e -6 dBFS), o ruído de fundo e a relação sinal/ruído, avisa sobre saturação, microfone sem sinal ou som que não chega, e sugere quantos dB subir ou baixar. No modo Vias, o botão 🎚 de cada via faz a checagem com a faixa de sweep daquela via.
   - *Gráfico Impulso*: sobrepõe as medições visíveis no mesmo eixo de tempo. Cada uma tem uma linha no seu atraso (primeira chegada do som), com o valor e a diferença em ms e cm para a medição ativa. Clique no gráfico para alternar entre o zoom no pico e a janela inteira.
   - *Delay finder*: toca ruído rosa por cerca de 2 s e acha o atraso entre a referência e o microfone. No tempo real, alinha a curva na hora. O campo *Atraso (ms)* aceita um valor digitado (vazio = automático). Com referência interna, o valor inclui a latência da placa: compare caixas pela diferença entre os atrasos.
3. **Medições**: antes de medir, indique em *EQ de sala no processador durante a medição* se o EQ estava **plano**, **com o EQ deste app já programado** ou **outro / não sei**. Isso evita corrigir duas vezes (veja *Exportar*). Meça várias posições, marque as que quiser e use *Média das marcadas*. Também dá para importar `.txt` exportado do REW ou do OSM e carregar o arquivo de calibração do microfone.
4. **Curva-alvo**: plana, limitada em graves (HPF) ou subwoofer. Tem house curve com reforço de graves e queda nos agudos, ou um arquivo próprio. O nível é automático (o alvo passa pelo meio da medição).
5. **Auto-EQ**: defina a faixa, o máximo de filtros, os limites de reforço e corte e a meta de planura. Depois clique em **Casar resposta com o alvo**.
   Os filtros aparecem na tabela e podem ser editados à mão. Desmarque *Auto* para fixar um filtro, e o Auto-EQ trabalha em volta dele.
   - **Efeito previsto por posição**: depois de calcular o EQ sobre uma média, a tabela abaixo dos filtros mostra, para cada posição, o erro em relação ao alvo antes e depois do EQ, descontado o nível de cada posição. Avisa se alguma posição piora no geral ou mais de 3 dB numa frequência isolada. Posições visíveis que não entraram na média aparecem como *validação*. É uma previsão: confirme medindo de novo.
6. **Exportar**: Equalizer APO/Peace, texto, CamillaDSP (YAML), biquads (miniDSP), folha do PA2, filtros FIR e as curvas medida/prevista. Cada arquivo diz como programar:
   - **Substituição completa**: a medição foi feita com o EQ plano. Programe no lugar do EQ anterior.
   - **Incremental**: a medição já incluía o EQ deste app. Os filtros novos se somam aos que estão no processador.
   - **Estado desconhecido**: o app pede confirmação antes de calcular e o arquivo recomenda zerar o EQ, medir de novo e recalcular.
   - Com o perfil **dbx PA2**, a tabela já mostra os filtros **arredondados** para o que o PA2 aceita: frequência com 3 dígitos, ganho em 0,1 dB, Q em 0,01, ganho até ±12 dB e Q de 0,1 a 15,9. A curva prevista usa esses valores, então a tela é exatamente o que vai na folha.
7. **Conferir o EQ no processador (elétrico)**: confere se o processador aplica os filtros como o app prevê.
   - Abaixe os amplificadores e ligue uma saída do processador na entrada da placa, em nível baixo.
   - Meça com o EQ de sala desligado e depois ligado. Escolha as duas medições e compare.
   - Tolerância: 0,25 dB RMS e nenhum ponto além de 0,5 dB, porque sem sala e sem microfone a diferença deve ser mínima.
   - É o único jeito de confirmar que o PA2 implementa os filtros pelas mesmas fórmulas do app.
   - Arquivos importados com linhas inválidas (`-inf`, `nan`) ou frequências repetidas geram um aviso com a contagem.

## Configuração da placa de áudio
1. Conecte a placa e clique em **Detectar placas** (o navegador pede acesso ao microfone).
2. Escolha a **placa de entrada** e a **placa de saída**. Prefira a mesma placa nas duas: com placas diferentes, os relógios derivam e afetam delay e fase.
3. **Taxa de amostragem**: use a mesma da *Configuração de Áudio e MIDI* do Mac.
4. **Canal do microfone** e **canal de saída**. A quantidade listada é a que o navegador enxerga, que pode ser menor que a da placa.
5. **Referência**: *Interna* serve para o uso normal. *Cabo na entrada N* (loopback) usa um cabo de uma saída da placa até essa entrada e desconta a latência da placa. O cabo precisa receber o mesmo sinal da medição: com um único canal de saída selecionado, ele tem de vir desse canal.
6. Clique em *Ativar áudio* e em **Testar saída**: são 3 bipes de 1 kHz, 20 dB abaixo do nível escolhido, só no canal selecionado. Faça isso antes de medir vias ligadas direto ao amplificador.

As escolhas ficam salvas. A escolha da placa de saída depende do navegador (funciona no Chrome); sem suporte, defina a saída em Ajustes do Sistema › Som. Ganho do microfone e phantom power (48 V) são ajustados na própria placa.

## Processadores e microfone
**Processador** (passo 1, Equipamento): escolha o modelo para o app limitar o cálculo ao que o aparelho aceita e gerar a folha de ajuste com os valores já arredondados. Perfis incluídos: dbx DriveRack PA2, VENU360 e 260; Behringer DCX2496 e DEQ2496 (este só faz EQ de sala); Xilica XP-3060; Yamaha SP2060; XTA DP448; miniDSP 2x4 HD; Ashly Protea ne24.24M; Taramps Pro 2.6S (nacional, linha 12 V).

- Os limites (vias, bandas de PEQ por saída e na entrada, ganho, Q ou largura em oitavas, delay, taxa de amostragem) vêm dos manuais. O link do manual aparece abaixo da escolha.
- Quando o manual não diz o passo de um ajuste (ex.: de quanto em quanto anda o Q), o perfil usa um valor conservador e escreve **ASSUMIDO** na observação.
- Aparelhos que medem largura em oitavas (DEQ2496, Xilica, Ashly) recebem a largura na folha, com o Q entre parênteses.
- Aparelho sem PEQ na entrada (Taramps): a folha do EQ de sala manda programar as mesmas bandas no PEQ das saídas que tocam aquela faixa.
- Ficou de fora o Lake LM 26: o manual encontrado não informa o número de bandas de PEQ nem a faixa de ganho. Use *Outro / genérico*.
- Nenhum perfil foi conferido em aparelho real. Depois de programar, meça de novo (passo 5, *Conferir o EQ no processador*, confere o EQ eletricamente).

**Microfone** (passo 1, Equipamento): escolha o modelo. Para o **Superlux ECM999** e outros de XLR: entrada 1 da UMC22, **+48V ligado**, Direct Monitor desligado. O app não traz curva de calibração de nenhum modelo; carregue em *Calibração mic…* o arquivo do seu exemplar, se tiver.

## Passo a passo: UMC22 + dbx DriveRack PA2 + microfone de medição (ECM999 ou RTA-M)
**Ligação:** microfone → entrada 1 da UMC22 (XLR, +48V ligado, Direct Monitor desligado) → USB → Mac. Saídas da UMC22 → entradas do PA2 → amplificadores. O microfone vai na UMC22, não na entrada RTA do PA2.

**No app:** Processador = *dbx DriveRack PA2*, 48 kHz, microfone na entrada 1, saída L + R, referência interna.

**Preparar o PA2 para medir as vias** (salve antes o preset atual e trabalhe em uma cópia):
1. Configure a saída em 2 ou 3 vias, conforme o sistema.
2. Desligue AutoEQ PEQ, PEQs de saída, AFS, compressor, subharmônico e delays; deixe o GEQ plano. Mantenha os limiters que protegem as caixas e meça em volume baixo, para que não atuem.
3. No XOVER: ganhos em 0 dB, polaridade NORMAL, LP de todas as vias em OUT. HP do LOW e do MID em OUT, exceto se o falante precisar de proteção.
4. **HIGH: nunca deixe o HP em OUT.** Use BW 12 em 1500 Hz, ou mais alto se o fabricante do driver pedir. Informe no app o mesmo tipo e frequência de todo HP que ficar ligado (campo *Proteção no DSP ao medir*).
5. Use os botões MUTE do painel para tocar só a via e o lado que está medindo.

**Depois de calcular:** com o amplificador baixo ou as saídas em MUTE, digite a *Folha dbx PA2*. Ela usa os nomes dos menus. Solte os mutes e clique em *Verificar*. Faça um lado por vez. Por fim, volte ao modo Sala / EQ, meça várias posições e digite o resultado no AUTOEQ PEQ (entrada).

**Limites do perfil PA2:** 3 vias, 8 bandas PEQ por via, ±12 dB, Q até 15,9, delay de até 10 ms por via em passos de 0,02 ms.

## Controle de qualidade da medição
Cada medição recebe um **índice de qualidade (0–100, heurístico)**, uma lista de alertas com a causa provável e o que fazer, e um **peso por frequência** que o Auto-EQ usa. Trechos pouco confiáveis contam menos ou nada. No gráfico, aparecem em vermelho; os cancelamentos aparecem em roxo.

O índice **não é probabilidade nem porcentagem de acerto**. É uma nota de triagem: 100 × (0,4 + 0,6 × cobertura) − 25 por erro − 7 por alerta, limitada a 0–100. Se a coerência for baixa em mais de 10% do trecho de 40 Hz a 16 kHz, fora da faixa do Auto-EQ, saem mais até 40 pontos, na proporção do trecho ruim (não vale para alvo de subwoofer nem para vias do crossover). A aba Qualidade mostra essa conta e uma tabela de **critérios verificáveis**, cada um com o valor medido e o limite: SNR, repetibilidade entre sweeps, variação do atraso, coerência, reflexão mais forte, pico de entrada e desvio entre posições. O que não foi medido aparece como "não medido".

| Verificação | Como é medida | O que indica |
|---|---|---|
| Clipping / sinal baixo | pico de entrada | volume errado |
| Ruído de fundo (SNR por frequência) | ruído depositado na IR após a cauda de reverberação | ar-condicionado, rua, ventoinha |
| Distorção harmônica (THD 2º–5º) | harmônicos separados no tempo pelo sweep exponencial, com o ruído descontado | caixa/sub no limite |
| Repetibilidade | diferença entre os sweeps repetidos | ruído intermitente, movimento |
| Atraso alto / variando | pico da IR em cada repetição | Bluetooth/AirPlay, relógios diferentes |
| Reflexões fortes (0,5–25 ms) | envelope da IR filtrada | microfone sobre mesa/encosto/parede (filtro pente) |
| Reverberação (RT60, EDT, C50 por oitava) | integral de Schroeder com compensação de ruído | sala viva demais: o EQ só ajuda nos graves |
| Som direto × refletido | energia ±2,5 ms vs. resto | microfone perto ou longe demais |
| Coerência (tempo real) | função de coerência dual-canal | trechos não confiáveis |
| Variação entre posições | desvio padrão entre as medições da média | não corrigir o que muda de lugar para lugar |
| Cancelamentos (nulos) | vales estreitos e profundos | nunca recebem reforço |
| Microfone / processamento | nome do dispositivo e ajustes da trilha de áudio | microfone embutido, AGC/eco/ruído ativos |
| Sala (opcional) | dimensões → modos axiais e frequência de Schroeder | até onde o EQ faz sentido |

### Como melhorar uma nota baixa
Abra **Como melhorar a medição** e siga a ordem. Os pontos de cada causa saem da própria conta da nota, refeita sem aquela causa; por isso a soma pode passar da diferença total. A nota estimada supõe que tudo o que não é da sala foi resolvido, e não é garantia. Quando a gravação é quase só ruído, o app não estima: pede para resolver primeiro o sinal.
- **Ruído**: mostra quantos dB faltam, quanto o volume ainda pode subir e quanto o ruído cai com sweep mais longo e mais repetições.
- **Caixa que não desce**: se o sinal some no extremo grave porque a caixa não toca ali, o app sugere começar a faixa do Auto-EQ onde ela responde. A nota passa a valer só para essa faixa.

Os limites ficam em **Critérios de qualidade e ambiente**. Se a nota ficar abaixo de 50, o app pede confirmação antes de calcular o EQ.
A **Sala de demonstração** simula 3 posições de microfone (sweep, modos, reverberação e ruído; uma delas sobre a mesa) e passa pelo mesmo caminho de análise.

## Modo Vias / Crossover (ajuste de 2, 3 ou 4 vias)

**Objetivo deste modo**: integrar as vias de uma caixa (ou sub + caixa no mesmo sinal) no ponto do microfone. O **alvo da soma das vias** é **plano** por padrão; a curva de tonalidade da sala fica para o EQ de sala (dá para escolher "Usar a curva-alvo da aba Sala"). O EQ por via só faz correções largas nos graves (Q ≤ 2 abaixo de 300 Hz): modos da sala são assunto do EQ de sala. **Cortes diferentes em cada via** (opção ligada por padrão): o passa-baixas de uma via e o passa-altas da seguinte podem ter frequência (até ±1/3 oitava) e inclinação próprias. O app calcula a solução com cortes iguais e a com cortes independentes, e só usa a segunda se a soma prevista final ficar melhor. Isso costuma acontecer quando os falantes caem naturalmente de forma diferente e há pouco EQ por via. Na busca automática, o passa-altas não desce abaixo do limite seguro (1,4 × esse limite com 12 dB/oitava; 0,85 × com 48 dB/oitava). Há duas exceções, sempre com aviso: corte fixado por você e vias cujas faixas não se encontram.
**Função de custo** (quadro no app): mostra os pesos e o valor de cada termo por par (erro em relação ao alvo, perda de coerência, diferença de atraso de grupo, penalidades) e o custo global da soma de todas as vias, antes e depois do refino conjunto dos delays. Os pesos foram calibrados em casos sintéticos, não em medições reais.
**Sweep de controle de tempo**: depois de medir todas as vias no app, o botão ⏱ mede de novo a primeira via sem mexer em nada e compara o tempo de chegada. Uma falha de buffer da placa pode deslocar a latência sem aviso. Se a diferença passar de 0,05 ms (≈ 1,7 cm), o app **recusa** o cálculo e pede para medir todas as vias de novo. Sem o controle, o cálculo avisa que ele não foi feito.
**Reflexões**: se uma reflexão forte (até 10 dB abaixo do som direto) chega dentro da janela de análise usada na frequência de corte, o app avisa. Perto do corte, a medição mistura som direto e sala, e o delay e a polaridade podem sair errados. A solução é mudar o microfone de lugar ou medir mais perto, na mesma posição para todas as vias.
O cálculo **não avalia** outras posições da plateia, cobertura e diretividade, potência e distorção, sub em outro lugar da sala ou caixas de reforço. Isso está escrito também no app, em "De onde vêm esses números".

Botão **Vias / Crossover** no topo. O app faz tudo: mede cada via, calcula e exporta.

1. **Questionário** (passo 1): ambiente (casa, carro, palco, estúdio), número de vias (1 a 4; 1 = caixa full range), se a via mais grave é um subwoofer (com 2 ou 3 vias), lado, inclinações a testar, busca de delay, filtros de EQ por via. Para cada via: tipo (sub, grave, médio, agudo), faixa segura do falante, Fs e diâmetro (opcionais, apertam a faixa útil), início do sweep, **filtro de proteção que está ligado no DSP durante a medição** (o app desconta esse filtro) e saída de áudio (L+R se o DSP separa as vias, ou um canal da interface).
2. **Medir cada via** (passo 2), uma por vez, com o microfone **parado no mesmo lugar** (é isso que permite achar o delay e a fase):
   - DSP sem crossover, EQ ou delay; só a proteção informada.
   - **Proteja o tweeter**: passa-altas no DSP (ex.: 1,5 kHz 12 dB/oit) e sweep começando em ~1 kHz.
   - Toque só a via medida (mute nas outras); não mexa no volume nem nos ganhos do amplificador entre as vias.
   - Meça todas as vias em sequência, sem desligar o áudio (o app avisa se a sessão mudou, porque a latência pode mudar).
   - Também dá para usar uma medição já feita (lista "usar…"), desde que feita com sweep neste app.
   - **Picos do impulso (informativo)**: assim que duas vias são medidas, o app mostra em que momento fica o pico de cada uma. **Isso não é o delay a aplicar**: vias de faixas diferentes têm o pico em tempos diferentes mesmo alinhadas (os filtros atrasam mais os graves). O delay sai em Calcular.
3. **Calcular** (passo 3): o app testa frequências de corte, inclinações (LR24, LR48, BW24, LR12), delay e polaridade de cada par de vias, buscando a soma mais coerente (fases sobrepostas no corte), depois ajusta o ganho e um EQ paramétrico por via. Resultado no rodapé: passa-altas, passa-baixas, ganho, **delay (ms e cm)**, **polaridade** e EQ de cada via. Pode **fixar** um corte/inclinação e recalcular. A caixa **Atrasos a aplicar** diz quanto atrasar cada via, com o nome do menu do PA2 (ex.: *MID DELAY ON · LENGTH 0,10 ms*). O delay é o que deixa as fases das vias iguais em toda a faixa de sobreposição (1/3 a 3× o corte). Quando há duas soluções quase iguais (por exemplo, a meio ciclo de distância), o app escolhe a que iguala o atraso de grupo das vias no corte, e não a do pico do impulso. Se o modelo de um médio ou agudo não foi informado, o passa-altas dele aparece como **⚠ provisório**, e a folha exportada começa com um aviso: não programe um corte abaixo da proteção que já existe até confirmar o limite do fabricante. Clique no gráfico de baixo para alternar entre a fase e o **impulso das vias**, que mostra a chegada de cada uma (linha cheia) e onde ela fica depois do delay (tracejada).
   - **Mais de uma posição** (recomendado: 3): no passo 2, clique em **+** depois de medir todas as vias, mude o microfone 30 a 60 cm ou para outro lugar da plateia, e meça todas de novo. Não mexa em volumes nem no DSP. O sweep de controle vale para cada posição.
4. **Verificar**: ponha o microfone na posição 1, digite os valores no DSP, ligue todas as vias e clique em "medir sistema completo". O app compara a soma medida com a prevista e diz se o alinhamento foi aplicado (dica de teste: inverter a polaridade de uma via deve abrir um vale profundo no corte).
5. **Exportar**: relatório .txt (para digitar em qualquer DSP), configuração CamillaDSP ou um FIR por via.

Os gráficos mostram: em cima, a resposta bruta de cada via (linha fina), a resposta após o ajuste e a soma prevista; embaixo, a fase de cada via após o ajuste.

### Importar a resposta de cada via (REW, Open Sound Meter)
No modo Vias, o botão **📂** de cada via importa um arquivo texto com **frequência, magnitude e fase**. Aceita o REW (*File → Export → Measurement as text*), o CSV do Open Sound Meter e arquivos .frd. Arquivo sem fase é recusado, porque sem fase não dá para calcular delay nem polaridade.
- Meça todas as vias com o microfone no mesmo lugar e com a **mesma referência de tempo**. No REW, use a referência por loopback ou acústica. No OSM, use o mesmo delay para todas as vias. Exporte sem suavização.
- Para cada arquivo, informe a **compensação de delay** que o analisador tinha aplicado (OSM/Smaart: o valor do campo de delay da medição; REW com referência de tempo e sem ajuste: 0) e um **ajuste de nível** se algum arquivo foi exportado com outro offset.
- Marque a confirmação de que todos os arquivos têm a mesma referência de tempo e a mesma escala de nível. **Sem ela, o app não calcula** delay nem polaridade. Cada arquivo novo exige confirmar de novo. O passo 2 fica aberto até você marcar.
- Vias importadas misturadas com vias medidas no app, ou vias medidas em sessões de áudio diferentes: o cálculo é recusado.
- O app avisa quando a magnitude parece linear (e não em dB), quando o arquivo parece normalizado (máximo exatamente 0 dB) e quando linhas foram ignoradas.
- Ao importar, o app pergunta se o arquivo foi medido **com o filtro de proteção** da via ligado. A resposta precisa ser a verdade, porque o app desconta esse filtro da resposta.
- Uma via importada não tem nota de qualidade: sem os dados brutos não dá para medir ruído, distorção nem coerência. Se o arquivo do OSM trouxer coerência, o app avisa quando ela estiver baixa.

### Como conferir que os números são calculados
- Depois de **Calcular**, abra **De onde vêm esses números**. Ali aparece o que veio da medição, qual filtro de proteção foi descontado e o que é premissa: faixa segura de cada falante, curva-alvo e limites do processador.
- O script `testes/verificar.js` confere o app com um cálculo independente. Ele monta alto-falantes com resposta conhecida, deixa o app calcular e aplica os valores recomendados aos falantes "verdadeiros" com filtros escritos à parte. Depois mede o desvio da soma em relação ao alvo e compara com a previsão do app. Também testa a importação nos formatos REW e OSM. Rode na pasta do app com `node testes/verificar.js`; com `--exportar`, ele grava os arquivos de exemplo `testes/exemplo-rew-*.txt`, que servem para testar a importação.
- A prova final é medir de novo com tudo ligado (botão **Verificar**).

## Como o Auto-EQ decide
- Suaviza a medição. No padrão, os graves mantêm o detalhe da suavização variável e, de 400 Hz para cima, a largura é de 1/6 de oitava. A opção *variável* vai de 1/48 oit abaixo de 100 Hz até 1/3 oit acima de 10 kHz.
- Só equaliza entre o primeiro e o último ponto em que a medição cruza o alvo (vales profundos fora disso não recebem reforço).
- Coloca filtros um a um no desvio de maior área. Picos recebem cortes e vales recebem reforços, limitados (reforço de Q alto é contido para o decaimento ficar abaixo de ~0,5 s).
- Otimiza ganho, Q e frequência de todos os filtros juntos (Levenberg–Marquardt). Respeita o reforço total máximo e descarta filtros de ganho irrelevante. Também descarta o reforço que ficar a menos de 1/4 de oitava de um corte.
- Dica: corrija com EQ principalmente abaixo de ~300 Hz (modos da sala). Acima disso, prefira o posicionamento e o tratamento acústico.

## Arquivos
- `dsp.js`: núcleo de processamento (FFT, sweep, deconvolução, suavização, alvo, biquads RBJ, otimizador, avaliação de qualidade, cálculo de crossover, exportações).
- `app.js`: interface, captura de áudio e gráficos do modo Sala / EQ.
- `xover.js`: questionário, medição por via e resultados do modo Vias / Crossover.
- `index.html`: layout.

# TargetTune: medição acústica, alinhamento de sistemas de som, EQ automático e crossover

🇺🇸 [Read in English](README.en.md)

**Meça, alinhe e corrija o seu sistema de som num só programa, gratuito, em português e em inglês.** O TargetTune mede a resposta de caixas e salas, calcula o **alinhamento entre as vias** (delay, fase, polaridade e ganho), sugere os **cortes de crossover** e gera os **filtros de EQ** prontos para o seu processador.

Feito para PA e sonorização ao vivo, igrejas, estúdios, home theater, hi-fi e som automotivo. Funciona no Windows e no Mac.

![Alinhamento de um sistema de 3 vias no TargetTune: resposta e fase de cada via, delay, ganho, polaridade e EQ](docs/alinhamento-crossover.jpg)

## Por que usar o TargetTune
O REW é referência em medição por sweep e EQ de sala. O Smaart e o Open Sound Meter são referência em função de transferência em tempo real. **O TargetTune reúne num só fluxo os recursos essenciais desses dois mundos** e acrescenta o cálculo automático do crossover, do alinhamento e da folha de ajuste do processador.

| O que você precisa fazer | No TargetTune |
|---|---|
| Medir com sweep, como no REW | Resposta, fase, impulso, distorção, RT60, EDT, C50 e estimativa de STI |
| Medir em tempo real, como no Smaart e no Open Sound Meter | Função de transferência de dois canais, coerência, delay finder, RTA e espectrograma |
| Corrigir a sala | Auto-EQ até a curva-alvo, com média de várias posições do microfone |
| Alinhar as vias da caixa ou o sub com o satélite | Delay, polaridade, ganho e fase no corte, calculados a partir da medição |
| Definir o crossover | Testa frequências e inclinações (LR24, LR48, BW24, LR12) e escolhe a melhor soma prevista |
| Levar para o processador | Folha com os valores já dentro dos limites do seu modelo |
| Confirmar o resultado | Mede o sistema completo e compara com a previsão |

**Já usa outro programa?** O TargetTune trabalha junto: importa medições do REW, do Smaart e do Open Sound Meter, compara a sua medição com a do Smaart e exporta curvas em texto para ele.

## Recursos

### Alinhamento de sistemas de som e crossover ativo
- Caixas de **1 a 4 vias**: full range, biamplificada, triamplificada e com subwoofer.
- **Alinhamento de tempo e de fase** entre sub, grave, médio e agudo, com delay em ms e cm.
- Diferença de **nível entre as vias**, com a indicação de qual atenuar ou aumentar.
- Ajuste para **várias posições** do microfone, e não só para um ponto.
- EQ paramétrico por via e avisos de corte fora da faixa segura do falante.
- Cada valor vem com **o motivo**, em linguagem simples.

### EQ de sala automático
- Auto-EQ paramétrico com limites de reforço, sem tentar preencher cancelamentos.
- Curva-alvo plana, com HPF, para subwoofer, house curve ou a partir de arquivo.
- Previsão do resultado antes de programar e efeito em cada posição medida.

### Medição e análise
- Sweep logarítmico, ruído rosa, música ou sinal externo.
- Magnitude, fase, atraso de grupo, impulso, coerência, RTA, espectrograma e medidor de SPL.
- **Nota de qualidade de cada medição**, com a causa provável do problema e o que fazer.
- Calibração do microfone por arquivo e gerador de tom senoidal e de ruído em banda.

![EQ de sala no TargetTune: medição, curva-alvo, filtros calculados e resposta prevista](docs/sala-eq.jpg)

### Processadores com perfil próprio
dbx DriveRack PA2, VENU360 e 260 · Behringer DCX2496 e DEQ2496 · Xilica XP-3060 · Yamaha SP2060 · XTA DP448 · miniDSP 2x4 HD · Ashly Protea ne24.24M · Taramps Pro 2.6S

Usa outro modelo? Exporte em texto e digite os valores. O app também exporta para **Equalizer APO, CamillaDSP, biquads (miniDSP) e filtros FIR** (WAV, texto e binário).

## Experimente sem equipamento
Abra o app e clique em **Ver demonstração**: ele simula uma sala ou um sistema de várias vias e percorre todo o cálculo.

Para medir de verdade, você precisa de um microfone de medição e de uma interface de áudio. Um cabo de referência (loopback) melhora o tempo e a fase.

## Limites
- O SPL e o STI são estimativas: não substituem instrumentos certificados em laudos.
- EQ não corrige posicionamento ruim, cancelamentos nem falta de tratamento acústico.
- Confira sempre os limites dos falantes no manual do fabricante antes de programar.

## Instalar
Baixe o pacote do seu sistema em **[Releases](https://github.com/hnfcontas-arch/TargetTune/releases/latest)**. Não precisa de Python nem de conta no GitHub.

- **Windows 10/11** (`TargetTune-Windows-….zip`): clique com o botão direito no .zip > *Propriedades* > *Desbloquear* (se aparecer), extraia tudo e rode **Instalar.bat**. Ele cria os atalhos na Área de Trabalho e no Menu Iniciar.
- **macOS 13 ou mais novo** (`TargetTune-Mac-….dmg`): abra o .dmg, arraste o TargetTune para **Aplicativos** e abra por lá. Na primeira vez o macOS bloqueia, porque o app não tem assinatura paga da Apple: vá em *Ajustes do Sistema > Privacidade e Segurança > Abrir Mesmo Assim*.

Os arquivos com `English` no nome são a versão em inglês. As duas abrem os mesmos projetos, e instalar uma substitui a outra.

A versão nos pacotes pode ser anterior à do código. As novidades de cada uma estão no [manual](LEIAME.md).

O botão *Code > Download ZIP* traz o código-fonte, não o instalador.

## Rodar pelo código-fonte
macOS: dois cliques em `Iniciar TargetTune.command`. Outros sistemas: na pasta do app, rode `python3 -m http.server 8765` e abra http://localhost:8765.

## Arquivos
| Arquivo | O que é |
|---|---|
| `index.html` | tela e estilos |
| `app.js` | áudio, medição, gráficos, EQ de sala, projetos (salvar/abrir/novo) |
| `xover.js` | assistente de crossover |
| `dsp.js` | cálculos (FFT, sweep, janelas, filtros, Auto-EQ, crossover, exportações) |
| `testes/` | verificação independente dos cálculos |
| `windows/`, `mac/` | instaladores; `python3 windows/empacotar.py` e `./mac/empacotar.sh` geram os pacotes em `dist/` (com `en` no fim, em inglês) |
| `ingles/`, `ferramentas/` | dicionário e gerador da versão em inglês |
| `en/` | versão em inglês, gerada por `node ferramentas/ingles.js`: não edite à mão |

Os projetos salvos (`*.aeqm.json`) ficam no seu computador e não entram no repositório (veja `.gitignore`).

## Documentação
- Manual de uso: [LEIAME.md](LEIAME.md)
- Auditoria técnica e situação das correções: [AUDITORIA.md](AUDITORIA.md)
- Testes de cálculo (Node.js): `node testes/verificar.js` e os demais arquivos de `testes/`

## Autor e licença
Criado por **Helthon Neves Farias**. Copyright © 2026 Helthon Neves Farias.

Licença [MIT + Commons Clause](LICENSE). Você pode usar, modificar e distribuir de graça, inclusive como ferramenta em trabalhos pagos, desde que mantenha o aviso de autoria e o texto da licença. **Não pode vender o programa**, nem cópias, versões modificadas ou acesso a ele: para isso é preciso uma [licença comercial](https://github.com/hnfcontas-arch), paga ao autor. O código é público, mas esta não é uma licença de código aberto.

A versão 1.42.0 foi publicada sob a licença MIT; a condição acima vale a partir da 1.42.1.

---
REW, Smaart, Open Sound Meter e os nomes dos processadores pertencem aos seus donos. O TargetTune é independente e não tem vínculo com eles.

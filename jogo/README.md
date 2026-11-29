# Panela de Pressão

Jogo de cozinha cooperativo em tempo real, para 1 a 4 jogadores no mesmo
computador. Roda no navegador (HTML5 Canvas + JavaScript puro, sem dependências).
Personagens, nomes, arte, sons e mapas são originais.

## Como jogar

- Abra `dist/panela-de-pressao.html` direto no navegador, ou
- rode um servidor nesta pasta (`python3 -m http.server`) e abra `index.html`.

| Ação | Solo | P1 | P2 | Gamepad |
|---|---|---|---|---|
| Mover | WASD ou setas | WASD | Setas | analógico / direcional |
| Pegar, soltar, entregar | Espaço | Espaço | K | A |
| Cortar, lavar, extintor (segurar) | E | E | L | X |
| Correr (dash) | Shift | Shift esq. | J | B |
| Pausa | Esc | Esc | Esc | Start |

P3 e P4 jogam com gamepad ou celular.

## Jogar na TV box com celulares como controle

1. Na TV box, abra o endereço do jogo no navegador (Chrome ou outro atualizado)
   e escolha **Jogar na TV com celulares** com o controle remoto (setas + OK).
2. Cada jogador aponta a câmera do celular para o QR code (ou abre
   `controle.html` e digita o código de 4 letras). Até 4 celulares: P1 a P4.
3. Aperte **Começar** na TV ou em qualquer celular.

O celular vira um controle com joystick (arraste no lado esquerdo) e os botões
**Pegar**, **Usar** (segurar) e **Correr**. Ele vibra nas ações do jogador e em
eventos da cozinha (entrega, pedido perdido, fogo), mostra a latência e traz os
menus de pausa e resultado. Se um celular cair no meio da partida, o jogo pausa
e o celular volta para a mesma vaga ao reconectar.

A conexão é WebRTC direta entre celular e TV (biblioteca PeerJS, em `vendor/`).
O servidor público gratuito do PeerJS só apresenta os aparelhos; depois o tráfego
vai direto pela Wi-Fi. TV e celulares devem estar na mesma rede. O jogo precisa
estar hospedado num endereço HTTPS (a pasta `dist/` gerada pelo build).
Para usar um servidor de pareamento próprio, acrescente ao endereço
`?peerHost=...&peerPort=...&peerPath=...`.

## Estado atual: fases 1-1 e 1-2 completas e testadas

**Cantina da Esquina** (sopa de tomate): pegar tomate na caixa, cortar na tábua
(segurando o botão, com progresso), cozinhar 3 na panela, servir num prato,
entregar na janela. Os pratos voltam sujos e são lavados na pia.

Sistemas funcionando: movimento com aceleração e dash, colisão com balcões e
entre cozinheiros, interação contextual, ingredientes com estados (inteiro,
cortado), corte, cozimento com timer por fogão, ponto, alerta e queima, lixeira,
pratos limitados com retorno sujo e lavagem, fila de pedidos com expiração,
combo por ordem, gorjeta por rapidez, timer da fase, estrelas calibradas por
número de jogadores, recorde salvo, pausa, reinício, efeitos sonoros e visuais.

**Bistrô do Viaduto** (fase 1-2, libera com 1 estrela na 1-1): entra a sopa de
cebola, misturada nos pedidos com a de tomate. Ingredientes trocados geram uma
sopa inválida, que vai para o lixo. Mecânica nova: **fogo**. Panela queimada
esquecida no fogão pega fogo em 4 s, bloqueia a estação e se espalha para um
balcão vizinho a cada 7 s. Pegue o extintor e segure "usar" para apagar. A
panela apagada não reacende: esvazie no lixo e o fogão volta a funcionar.

## Arquitetura

Cada sistema fica num arquivo; as fases são só dados.

```
src/
  core/    util.js (RNG com semente) · input.js (InputManager) · audio.js (AudioManager) · save.js (SaveSystem)
  data/    ingredients.js · recipes.js (receitas, tempos, pontuação) · characters.js · levels.js
  game/    items.js (ingredientes, panelas, pratos) · kitchen.js (mapa -> estações)
           player.js (PlayerController + física) · interaction.js (InteractionSystem)
           stations.js (cozimento, retorno de pratos) · orders.js (pedidos, combo, pontos)
           session.js (GameManager da partida, timer, resultado)
  render/  renderer.js (cozinha e HUD)
  net/     transport.js (WebRTC/PeerJS ou canal local) · remote.js (sala da TV, vagas, vibração)
  controller/ controller.js (controle no celular, usado por controle.html)
  ui/      screens.js (menu, pausa, resultado, sala da TV, navegação por controle remoto)
  main.js  (laço de passo fixo 1/60 s)
```

### Adicionar uma fase

Acrescente um objeto em `src/data/levels.js`: mapa (legenda no topo do
arquivo), receitas, duração, número de pratos, ritmo de pedidos e metas de
estrela por número de jogadores. Nenhuma lógica precisa mudar.

## Testes

```
npm test               # jogo (49) + modo TV com 5 celulares emulados (15)
npm install && npm run test:webrtc   # modo TV pelo WebRTC real, com servidor de pareamento local
```

49 testes de ponta a ponta no Chromium (Playwright), com eventos de teclado
reais: movimento, colisão, pegar e soltar, corte, cozimento, queima, montagem,
entrega, pedidos, combo, expiração, timer, resultado, reinício, pausa,
contagem de pratos e panelas (nada duplica ou some), 2 e 4 jogadores, save
corrompido, laço em tempo real, desbloqueio de fase, segunda receita, ignição,
propagação e extinção do fogo. Inclui partidas inteiras jogadas por um robô
que anda pelo mapa com busca de caminho (`tests/bot.js`), usado também para
calibrar as metas de estrela.

`npm run build` gera `dist/`: `index.html` e `controle.html` prontos para hospedar.

## Próximos passos

1. Fase 1-3 com uma nova mecânica.
2. Campanha em 6 mundos com cozinhas que se transformam.
3. Fases secretas, modo versus, seleção de personagem, música.

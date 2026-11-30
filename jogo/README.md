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
Navegadores de TV sem WebRTC (Samsung, LG) usam uma via de reserva: canais de broadcast
do Supabase Realtime (projeto próprio, chave pública em `src/net/supa.js`) e, se ele
falhar, servidores MQTT públicos. A TV escuta todas as vias; o celular tenta a direta e
cai na reserva sozinho. A sala mostra o estado de cada via.
O servidor público gratuito do PeerJS só apresenta os aparelhos; depois o tráfego
vai direto pela Wi-Fi. TV e celulares devem estar na mesma rede. O jogo precisa
estar hospedado num endereço HTTPS (a pasta `dist/` gerada pelo build).
Para usar um servidor de pareamento próprio, acrescente ao endereço
`?peerHost=...&peerPort=...&peerPath=...`.

## Conteúdo

**Campanha:** 6 mundos, 24 fases e 6 fases secretas. Cada mundo traz uma mecânica nova.

| Mundo | Mecânicas | Receitas |
|---|---|---|
| 1 Cidade | corte, panela, fogo e extintor, frigideira, montagem no prato | sopas, hambúrguer, X-Salada, X-Tudo |
| 2 Food Trucks | cozinha que se separa, esteira, rampas alternadas | saladas, hambúrgueres, sopas |
| 3 Gelo | fritadeira, chão escorregadio, gelo fino que racha | batata frita, peixe com fritas, peixe grelhado |
| 4 Casarão | portais, móveis que se mexem, escuridão | sopas, hambúrgueres, peixe |
| 5 Telhados | forno e pizza, carros atravessando a cozinha | pizzas, hambúrgueres, saladas |
| 6 Reino Encantado | combinações de tudo; 6-4 é o banquete final | todas |

Fase normal libera com 1 estrela na anterior. As secretas liberam por conquista
(combo x4, 3 estrelas ou número de entregas numa fase específica).

**Versus:** dois times (P1+P3 contra P2+P4) em arenas espelhadas, com os mesmos pedidos.

**Cozinheiros:** 8 personagens, 4 liberados por estrelas na campanha. Música sintetizada por mundo.

## Arquitetura

Cada sistema fica num arquivo; as fases são só dados.

```
src/
  core/    util.js (RNG com semente) · input.js (InputManager) · audio.js (AudioManager) · save.js (SaveSystem)
  data/    ingredients.js · recipes.js (recipientes, receitas) · characters.js · worlds.js · levels.js · arenas.js
  game/    items.js (ingredientes, panelas, pratos) · kitchen.js (mapa -> estações)
           player.js (PlayerController + física) · interaction.js (InteractionSystem)
           stations.js (cozimento, fogo, retorno de pratos) · dynamic.js (pontes, móveis, esteiras)
           traffic.js (carros) · orders.js (pedidos, combo, pontos, times)
           session.js (GameManager da partida, timer, resultado)
  render/  renderer.js (cozinha 2D "simples" e HUD), renderer3d.js (cozinha em 3D com three.js r149 em vendor/; o HUD 2D fica por cima. Menu "Gráficos: 3D/simples"; ?gfx=2d|3d|low força o modo; TV usa modo leve sem sombras)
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
npm test               # jogo (49) + modo TV (16) + campanha e versus (13)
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

1. Ajustes finos a partir de partidas reais (metas de estrela das fases com carros e escuridão foram estimadas).
2. Versus pelo modo TV com celulares.

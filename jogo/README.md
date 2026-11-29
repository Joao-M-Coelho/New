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
| Cortar, lavar (segurar) | E | E | L | X |
| Correr (dash) | Shift | Shift esq. | J | B |
| Pausa | Esc | Esc | Esc | Start |

P3 e P4 jogam com gamepad.

## Estado atual: fase 1-1 completa e testada

**Cantina da Esquina** (sopa de tomate): pegar tomate na caixa, cortar na tábua
(segurando o botão, com progresso), cozinhar 3 na panela, servir num prato,
entregar na janela. Os pratos voltam sujos e são lavados na pia.

Sistemas funcionando: movimento com aceleração e dash, colisão com balcões e
entre cozinheiros, interação contextual, ingredientes com estados (inteiro,
cortado), corte, cozimento com timer por fogão, ponto, alerta e queima, lixeira,
pratos limitados com retorno sujo e lavagem, fila de pedidos com expiração,
combo por ordem, gorjeta por rapidez, timer da fase, estrelas calibradas por
número de jogadores, recorde salvo, pausa, reinício, efeitos sonoros e visuais.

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
  ui/      screens.js (menu, pausa, resultado)
  main.js  (laço de passo fixo 1/60 s)
```

### Adicionar uma fase

Acrescente um objeto em `src/data/levels.js`: mapa (legenda no topo do
arquivo), receitas, duração, número de pratos, ritmo de pedidos e metas de
estrela por número de jogadores. Nenhuma lógica precisa mudar.

## Testes

```
node tests/game.test.js
```

37 testes de ponta a ponta no Chromium (Playwright), com eventos de teclado
reais: movimento, colisão, pegar e soltar, corte, cozimento, queima, montagem,
entrega, pedidos, combo, expiração, timer, resultado, reinício, pausa,
contagem de pratos e panelas (nada duplica ou some), 2 e 4 jogadores, save
corrompido, laço em tempo real. Inclui partidas inteiras jogadas por um robô
que anda pelo mapa com busca de caminho (`tests/bot.js`), usado também para
calibrar as metas de estrela.

`node tools/build.js` gera as versões de arquivo único em `dist/`.

## Próximos passos

1. Fase 1-2 com uma mecânica nova (segunda receita e fogo com extintor).
2. Campanha em 6 mundos com cozinhas que se transformam.
3. Fases secretas, modo versus, seleção de personagem, música.

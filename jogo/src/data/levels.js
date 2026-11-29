// Fases. Cada fase é só dados: mapa, receitas, tempo, pedidos e metas.
// Legenda do mapa:
//   .  chão          #  balcão          T  caixa de tomates   O cebolas   M cogumelos
//   C  tábua de corte  S  fogão com panela  P  janela de entrega
//   R  retorno de pratos sujos  W  pia  D  escorredor (pratos limpos)  X  lixeira
//   E  balcão com extintor
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.levels = [
    {
      id: '1-1',
      world: 1,
      name: 'Cantina da Esquina',
      intro: 'Primeiro turno! Corte 3 tomates, cozinhe na panela, sirva num prato e entregue na janela. Os pratos voltam sujos: lave na pia.',
      map: [
        '#T#CC##SS##',
        '#.........#',
        'T.........P',
        '#..#####..#',
        '#.........R',
        '#.........#',
        '##X#WD#####',
      ],
      duration: 180,
      recipes: ['tomato_soup'],
      plates: 3,
      plateReturnDelay: 6,
      orders: { initial: 2, max: 4, interval: { 1: 22, 2: 18, 3: 16, 4: 14 }, expire: 90, emptyDelay: 2 },
      // Calibrado com o robô de teste: solo perfeito ≈ 278, dupla perfeita ≈ 381.
      stars: { 1: [60, 140, 210], 2: [80, 180, 280], 3: [90, 200, 310], 4: [100, 220, 340] },
      spawns: [[2.5, 1.5], [8.5, 1.5], [2.5, 4.5], [8.5, 4.5]],
    },
    {
      id: '1-2',
      world: 1,
      name: 'Bistrô do Viaduto',
      intro: 'Chegou a sopa de cebola. Não misture os ingredientes na mesma panela. Panela queimada esquecida no fogão pega fogo: pegue o extintor e segure "usar" para apagar.',
      newMechanic: 'Fogo e extintor',
      map: [
        '##SSS##CC###',
        '#..........#',
        'T..........P',
        'O...##E#...R',
        '#..........#',
        '##X##WD#####',
      ],
      duration: 180,
      recipes: ['tomato_soup', 'onion_soup'],
      plates: 4,
      plateReturnDelay: 6,
      orders: { initial: 2, max: 4, interval: { 1: 22, 2: 18, 3: 16, 4: 14 }, expire: 90, emptyDelay: 2 },
      // Robô: solo perfeito ≈ 210, dupla ≈ 370 (mais caminhada e duas receitas).
      stars: { 1: [50, 120, 170], 2: [80, 170, 270], 3: [90, 190, 300], 4: [100, 210, 330] },
      spawns: [[1.5, 1.5], [10.5, 1.5], [1.5, 4.5], [10.5, 4.5]],
    },
    {
      id: '1-3',
      world: 1,
      name: 'Lanchonete do Mercado',
      intro: 'Hambúrgueres! Corte a carne, grelhe na frigideira e monte no prato com o pão (a caixa de pão fica ao lado da janela). X-Salada leva alface cortada.',
      newMechanic: 'Frigideira e montagem',
      map: [
        '##KK##CC#23#',
        '#..........#',
        '#..........P',
        '#...####...1',
        '#..........R',
        '#..........#',
        '##X#WD##E###',
      ],
      crates: { 1: 'bun', 2: 'meat', 3: 'lettuce' },
      duration: 180,
      recipes: ['burger', 'burger_lettuce'],
      plates: 4,
      plateReturnDelay: 6,
      orders: { initial: 2, max: 4, interval: { 1: 16, 2: 12, 3: 11, 4: 10 }, expire: 90, emptyDelay: 2 },
      // Robô: solo ≈ 320, dupla ≈ 450.
      stars: { 1: [70, 160, 240], 2: [90, 220, 340], 3: [100, 240, 370], 4: [110, 260, 400] },
      spawns: [[2.5, 1.5], [9.5, 1.5], [2.5, 4.5], [9.5, 4.5]],
    },
    {
      id: '1-4',
      world: 1,
      name: 'Festa na Praça',
      intro: 'Final do Mundo 1: sopa de tomate e hambúrgueres na mesma cozinha. O tomate serve para os dois: combine quem cuida de cada lado.',
      map: [
        '#S#S#CC#KK#2#',
        '#...........#',
        'T...........P',
        '#...#####...1',
        '3...........R',
        '#...........#',
        '##X#WD##E####',
      ],
      crates: { 1: 'bun', 2: 'meat', 3: 'lettuce' },
      duration: 210,
      recipes: ['tomato_soup', 'burger_lettuce', 'burger_full'],
      plates: 4,
      plateReturnDelay: 6,
      orders: { initial: 2, max: 4, interval: { 1: 18, 2: 14, 3: 12, 4: 11 }, expire: 95, emptyDelay: 2 },
      // Robô: solo ≈ 280, dupla ≈ 420.
      stars: { 1: [70, 150, 220], 2: [90, 210, 320], 3: [100, 230, 350], 4: [110, 250, 380] },
      spawns: [[2.5, 1.5], [10.5, 1.5], [2.5, 4.5], [10.5, 4.5]],
    },
  ];
})();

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
  ];
})();

// Arenas do modo versus: espelhadas, cada time com sua cozinha e sua janela.
// Time Vermelho (P1, P3) à esquerda; Time Azul (P2, P4) à direita. A porta do meio deixa invadir.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.arenas = [
    {
      id: 'V1', world: 1, versus: true, name: 'Duelo na Praça',
      intro: 'Sopa de tomate e hambúrguer. Os dois times recebem os mesmos pedidos: vence quem fizer mais pontos.',
      map: [
        '#2CC#SS#SS#CC2#',
        '#......#......#',
        'T......#......T',
        '1.............1',
        'P......#......P',
        'R......#......R',
        '#KKXWDE#EDWXKK#',
      ],
      crates: { 1: 'bun', 2: 'meat' },
      duration: 180, recipes: ['tomato_soup', 'burger'], plates: 3, plateReturnDelay: 6,
      orders: { initial: 2, max: 3, interval: { 1: 20, 2: 16 }, expire: 90, emptyDelay: 2 },
      stars: { 1: [0, 0, 0], 2: [0, 0, 0], 3: [0, 0, 0], 4: [0, 0, 0] },
      spawns: [[3.5, 2.5], [11.5, 2.5], [3.5, 4.5], [11.5, 4.5]],
    },
    {
      id: 'V2', world: 3, versus: true, name: 'Rinque Rival',
      intro: 'Batata frita e peixe com fritas sobre o gelo. Cuidado ao invadir: o rinque escorrega.',
      map: [
        '#4CC#FF#FF#CC4#',
        '#==...=#=...==#',
        '5==...=#=...==5',
        '#==.........==#',
        'P==...=#=...==P',
        'R==...=#=...==R',
        '##XWDE##EDWX###',
      ],
      crates: { 4: 'fish', 5: 'potato' },
      duration: 180, recipes: ['fries', 'fish_chips'], plates: 3, plateReturnDelay: 6,
      orders: { initial: 2, max: 3, interval: { 1: 20, 2: 16 }, expire: 90, emptyDelay: 2 },
      stars: { 1: [0, 0, 0], 2: [0, 0, 0], 3: [0, 0, 0], 4: [0, 0, 0] },
      spawns: [[3.5, 3.5], [11.5, 3.5], [4.5, 1.5], [10.5, 1.5]],
    },
  ];
})();

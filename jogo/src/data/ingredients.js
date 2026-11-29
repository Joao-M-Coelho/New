// Ingredientes. chop: segundos de corte (null = não corta). shape: desenho.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.ingredients = {
    tomato: { name: 'Tomate', color: '#e5483f', dark: '#a52a22', leaf: '#3f9b4a', chop: 2.0, shape: 'round' },
    onion: { name: 'Cebola', fem: true, color: '#f0dfb4', dark: '#b8975a', leaf: '#7aa84a', chop: 2.4, shape: 'round' },
    mushroom: { name: 'Cogumelo', color: '#c79f78', dark: '#7a5638', leaf: '#efe6da', chop: 1.6, shape: 'cap' },
    lettuce: { name: 'Alface', fem: true, color: '#7cc85a', dark: '#3f8a33', leaf: '#b6e58f', chop: 1.6, shape: 'leaf' },
    meat: { name: 'Carne', fem: true, color: '#d2545a', dark: '#8e2f35', leaf: '#f3c6c8', chop: 2.2, shape: 'steak', cooked: '#7a4a2c' },
    fish: { name: 'Peixe', color: '#9fc3d8', dark: '#5b8199', leaf: '#e7f1f6', chop: 2.0, shape: 'fish', cooked: '#d9a24c' },
    potato: { name: 'Batata', fem: true, color: '#d6b26e', dark: '#9b7a3c', leaf: '#efe0b8', chop: 2.0, shape: 'tuber', cooked: '#f2c84b' },
    cheese: { name: 'Queijo', color: '#f6cf4a', dark: '#c49a1f', leaf: '#fde9a2', chop: 1.4, shape: 'wedge' },
    dough: { name: 'Massa', fem: true, color: '#f1dfbe', dark: '#c6a774', leaf: '#fff3dc', chop: 2.4, shape: 'blob', choppedName: 'Massa aberta' },
    bun: { name: 'Pão', color: '#e2a65a', dark: '#a86e2b', leaf: '#f5d9a4', chop: null, shape: 'bun' },
  };
})();

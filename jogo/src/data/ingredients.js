// Dados dos ingredientes. Novos ingredientes entram aqui, sem mexer na lógica.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.ingredients = {
    // prep: preparo exigido antes de cozinhar; cook: equipamento compatível.
    tomato: { name: 'Tomate', color: '#e5483f', dark: '#a52a22', leaf: '#3f9b4a', chopTime: 2.0, prep: 'chop', cook: 'pot' },
    onion: { name: 'Cebola', fem: true, color: '#f0dfb4', dark: '#b8975a', leaf: '#7aa84a', chopTime: 2.4, prep: 'chop', cook: 'pot' },
    mushroom: { name: 'Cogumelo', color: '#c79f78', dark: '#7a5638', leaf: '#efe6da', chopTime: 1.6, prep: 'chop', cook: 'pot' },
  };
})();

// Mundos da campanha e seus temas visuais.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.worlds = {
    1: { name: 'Cidade', theme: {} },
    2: { name: 'Food Trucks', theme: { floorA: '#e9e4da', floorB: '#d9d2c4', wall: '#3a4048', wallTile: '#454d57', void: '#3b3f44', road: true, bg: '#262b31' } },
    3: { name: 'Gelo', theme: { floorA: '#eef6fb', floorB: '#dfeef7', wall: '#5b7c96', wallTile: '#6f91ab', void: '#1f5a7a', water: true, bg: '#17364a' } },
    4: { name: 'Casarão', theme: { floorA: '#c9b8d6', floorB: '#b8a5c8', wall: '#2e2240', wallTile: '#3c2d52', void: '#120c1c', bg: '#140f1e' } },
    5: { name: 'Telhados', theme: { floorA: '#d8d2c8', floorB: '#c9c2b6', wall: '#4a3a36', wallTile: '#5a4844', void: '#2c3440', road: true, bg: '#1f2530' } },
    6: { name: 'Reino Encantado', theme: { floorA: '#f3e6f2', floorB: '#e6d3e8', wall: '#3f2a5c', wallTile: '#523a74', void: '#1b1236', water: true, bg: '#1a1230' } },
  };
})();

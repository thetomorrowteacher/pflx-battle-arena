// Neon Harbor grid restart (starter code)
// Each district has a need (1-10) and power cost (kW).
const districts = [
  { name: "Hospital Pier", need: 10, cost: 40 },
  { name: "Water Pumps", need: 9, cost: 30 },
  { name: "School Deck", need: 7, cost: 20 },
  { name: "Night Market", need: 4, cost: 25 },
  { name: "Light Tower", need: 6, cost: 10 },
];
let power = 70; // kW from the first solar panels
// TODO: switch districts on in order of need while power lasts

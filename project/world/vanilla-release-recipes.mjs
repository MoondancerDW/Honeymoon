// Static crafting registrations from the archived Java 1.7.10 client
// (CraftingManager and its recipe groups). IDs are native Minecraft values.
// The matching layer translates collisions with the project's 1.4.7 registry.
// Damage -1 is the native wildcard for a block ingredient.
const shaped = (width, height, ingredients, output) => ({width, height, ingredients, output});
const shapeless = (ingredients, output) => ({ingredients, output});

const coloredBlocks = Array.from({length: 16}, (_, color) => {
  const dye = [351, 15 - color];
  const wool = [35, color];
  const stainedGlass = [95, color];
  const surroundDye = block => [block, block, block, block, dye, block, block, block, block];
  return [
    shaped(3, 3, surroundDye([20, 0]), [95, color, 8]),
    shaped(3, 3, surroundDye([172, 0]), [159, color, 8]),
    shaped(3, 2, Array(6).fill(stainedGlass), [160, color, 16]),
    shaped(2, 1, [wool, wool], [171, color, 3]),
  ];
}).flat();

const newWoods = [4, 5].flatMap((wood, index) => {
  const planks = [5, wood];
  return [
    shaped(1, 1, [[162, index]], [5, wood, 4]),
    shaped(3, 1, [planks, planks, planks], [126, wood, 6]),
    shaped(3, 3, [
      planks, null, null,
      planks, planks, null,
      planks, planks, planks,
    ], [163 + index, 0, 4]),
  ];
});

const smallFlowerDyes = [1, 12, 13, 7, 1, 14, 7, 9, 7];
const largeFlowerDyes = [[0, 11], [1, 13], [4, 1], [5, 9]];

// These varieties debuted in Java 1.8. The original wooden-door recipe stays
// in the 1.4.7 catalog, alongside the five explicitly added door variants.
const woodDoors = [1, 2, 3, 4, 5].map(wood =>
  shaped(2, 3, Array(6).fill([5, wood]), [426 + wood, 0, 3]));

export const vanillaReleaseRecipes = [
  shaped(2, 1, [[54, -1], [131, -1]], [146, 0, 1]),
  shaped(2, 1, [[266, 0], [266, 0]], [147, 0, 1]),
  shaped(2, 1, [[265, 0], [265, 0]], [148, 0, 1]),
  shaped(3, 3, [
    null, [76, -1], null,
    [76, -1], [406, 0], [76, -1],
    [1, -1], [1, -1], [1, -1],
  ], [404, 0, 1]),
  shaped(3, 3, [
    [20, -1], [20, -1], [20, -1],
    [406, 0], [406, 0], [406, 0],
    [126, -1], [126, -1], [126, -1],
  ], [151, 0, 1]),
  shaped(3, 3, Array(9).fill([331, 0]), [152, 0, 1]),
  shaped(1, 1, [[152, -1]], [331, 0, 9]),
  shaped(3, 3, [
    [265, 0], null, [265, 0],
    [265, 0], [54, -1], [265, 0],
    null, [265, 0], null,
  ], [154, 0, 1]),
  shaped(2, 2, Array(4).fill([406, 0]), [155, 0, 1]),
  shaped(1, 2, [[44, 7], [44, 7]], [155, 1, 1]),
  shaped(1, 2, [[155, 0], [155, 0]], [155, 2, 2]),
  shaped(3, 1, Array(3).fill([155, -1]), [44, 7, 6]),
  shaped(3, 3, [
    [155, -1], null, null,
    [155, -1], [155, -1], null,
    [155, -1], [155, -1], [155, -1],
  ], [156, 0, 4]),
  shaped(3, 3, [
    [265, 0], [280, 0], [265, 0],
    [265, 0], [76, -1], [265, 0],
    [265, 0], [280, 0], [265, 0],
  ], [157, 0, 6]),
  shaped(3, 3, [
    [4, -1], [4, -1], [4, -1],
    [4, -1], null, [4, -1],
    [4, -1], [331, 0], [4, -1],
  ], [158, 0, 1]),
  shaped(3, 3, Array(9).fill([296, 0]), [170, 0, 1]),
  shaped(1, 1, [[170, -1]], [296, 0, 9]),
  shaped(3, 3, Array(9).fill([263, 0]), [173, 0, 1]),
  shaped(1, 1, [[173, -1]], [263, 0, 9]),
  ...coloredBlocks,
  ...newWoods,
  ...smallFlowerDyes.map((dye, flower) => shapeless([[38, flower]], [351, dye, 1])),
  ...largeFlowerDyes.map(([flower, dye]) => shapeless([[175, flower]], [351, dye, 2])),
  ...woodDoors,
];

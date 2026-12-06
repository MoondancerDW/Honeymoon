import assert from 'node:assert/strict';
import test from 'node:test';
import {modWorkbenchData} from './mod-workbench-data.mjs';
import {matchWorkbench} from './workbench-recipes.mjs';

const item = key => ({key,count:1});
function registeredGrid({size,inputs}) {
  const grid = Array(9).fill(null);
  for (const [index,input] of inputs.entries()) {
    if (!input) continue;
    const key = (Array.isArray(input) ? input[0] : input).replace(/:\*$/,':0');
    const slot = size ? Math.floor(index / size[0]) * 3 + index % size[0] : index;
    grid[slot] = item(key);
  }
  return grid;
}

test('every captured Forge and CustomNPCs recipe is obtainable at its registered inputs', () => {
  for (const recipe of modWorkbenchData) {
    const actual = matchWorkbench(registeredGrid(recipe));
    assert.deepEqual([actual?.output.key,actual?.output.count,actual?.output.nbt],
      [recipe.output[0],recipe.output[1],recipe.output[2]], JSON.stringify(recipe));
  }
});

test('Forge repair applies to native mod tools and respects the no-repair flag on handsaws', () => {
  const grid = [item('creative:9281:380'),null,item('creative:9281:380'),null];
  assert.deepEqual(matchWorkbench(grid)?.output,item('creative:9281:235'));
  grid[0] = item('creative:9262:750');
  grid[2] = item('creative:9262:750');
  assert.equal(matchWorkbench(grid),null);
});

test('the original NPC world photo recipe distinguishes its two parts', () => {
  const ingredients = Array(4).fill(null);
  ingredients[0] = item('creative:5714:0');
  ingredients[1] = item('creative:5714:0');
  assert.equal(matchWorkbench(ingredients),null);
  ingredients[1] = item('creative:5715:0');
  assert.deepEqual(matchWorkbench(ingredients)?.output,item('creative:5712:0'));
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {blockKey} from './block-interactions.mjs';
import {releaseBlock,releaseRecipeKey,releasedWoodDoors,vanillaReleaseBlocks,vanillaReleaseItems} from './vanilla-release.mjs';
import {vanillaReleaseRecipes} from './vanilla-release-recipes.mjs';
import {matchWorkbench,releaseWorkbenchRecipes} from './workbench-recipes.mjs';
import {workbenchGuideRecipes} from './workbench-guide.mjs';
import {craftStack} from './crafting-catalog.mjs';
import {collisionFor,shapeFor} from './geometry.mjs';
import {harvestRule} from './survival-tools.mjs';

test('all additive crafting patterns keep the registered output identity and count',()=>{
  const keys=new Set([...vanillaReleaseBlocks,...vanillaReleaseItems].map(entry=>entry.key));
  assert.equal(keys.size,vanillaReleaseBlocks.length+vanillaReleaseItems.length);
  for (const [index,recipe] of vanillaReleaseRecipes.entries()) {
    const grid=Array(9).fill(null), width=recipe.width??3;
    for (const [i,ingredient] of recipe.ingredients.entries()) {
      if (!ingredient) continue;
      const [id,meta]=ingredient, key=releaseRecipeKey([id,meta===-1?0:meta]);
      grid[Math.floor(i/width)*3+i%width]=craftStack([key,1]);
    }
    const expected=craftStack([releaseRecipeKey(recipe.output),recipe.output[2]]);
    assert.deepEqual(matchWorkbench(grid)?.output,expected,`recipe ${index}: ${JSON.stringify(recipe)}`);
    assert.ok(workbenchGuideRecipes.includes(releaseWorkbenchRecipes[index]));
  }
});

test('release aliases preserve old locked chest, MoCreatures, rose, and slab identities',()=>{
  for (const [source,alias] of [[95,releaseBlock.stainedGlass],[160,releaseBlock.stainedPane],
    [161,releaseBlock.leaves],[162,releaseBlock.log],[38,releaseBlock.flower],[44,releaseBlock.quartzSlab]]) {
    const damage=source===44?7:0;
    assert.equal(releaseRecipeKey([source,damage]),blockKey(alias,0));
    assert.notDeepEqual(shapeFor(blockKey(source,damage)),shapeFor(blockKey(alias,0)));
  }
  assert.equal(collisionFor(blockKey(releaseBlock.quartzSlab,8))[0].y0,.5);
  assert.ok(collisionFor(blockKey(releaseBlock.hopper,0)).every(box=>
    box.x0!==0 || box.x1!==1 || box.z0!==0 || box.z1!==1 || box.y1<1));
  for (const [id,item] of releasedWoodDoors) {
    const lower=blockKey(id,7),upper=blockKey(id,9);
    assert.equal(collisionFor(lower,()=>upper)[0].x1,1);
    assert.equal(harvestRule(upper).drops[0].key,`creative:${item}:0`);
  }
});

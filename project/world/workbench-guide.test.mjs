import assert from 'node:assert/strict';
import test from 'node:test';
import {craftingIngredients,craftStack} from './crafting-catalog.mjs';
import {stackRevision} from './item-text.mjs';
import {modWorkbenchData} from './mod-workbench-data.mjs';
import {redPowerWorkbenchGuide} from './redpower-workbench.mjs';
import {craftingRecipeLayout,planCraftingRecipe,workbenchGuideRecipes} from './workbench-guide.mjs';
import {matchWorkbench} from './workbench-recipes.mjs';

test('the guide includes every captured mod recipe and exact RedPower cut and merge layouts',()=>{
  const known=new Set(workbenchGuideRecipes);
  assert.ok(modWorkbenchData.every(recipe=>known.has(recipe)));
  for (const recipe of redPowerWorkbenchGuide()) {
    const layout=craftingRecipeLayout(recipe,3);
    assert.ok(layout);
    const grid=layout.map(input=>input&&craftStack([(Array.isArray(input)?input[0]:input).replace(/\*$/,'0'),1]));
    const {output}=matchWorkbench(grid)??{};
    assert.deepEqual([output?.key,output?.count],recipe.output);
  }
});

test('recipe book autofill preserves the shape and checks current stack quantities',()=>{
  const recipe=workbenchGuideRecipes.find(recipe=>recipe.output[0]==='legacy:54:0');
  assert.equal(craftingRecipeLayout(recipe,2),null);
  const layout=craftingRecipeLayout(recipe,3);
  assert.deepEqual(layout,Array(9).fill('legacy:5:*').map((entry,index)=>index===4?null:entry));
  const slots=[{key:'legacy:5:2',count:7},null];
  assert.equal(planCraftingRecipe(recipe,layout,slots),null);
  slots[1]={key:'legacy:5:0',count:1};
  const plan=planCraftingRecipe(recipe,layout,slots);
  assert.equal(plan[4],null);
  const used=plan.filter(Boolean);
  assert.equal(used.filter(({slot})=>slot===0).length,7);
  assert.equal(used.filter(({slot})=>slot===1).length,1);
  assert.ok(used.every(({slot,revision})=>revision===stackRevision(slots[slot])));
  assert.equal(matchWorkbench(craftingIngredients(plan,slots)).output.key,'legacy:54:0');
  assert.deepEqual(slots,[{key:'legacy:5:2',count:7},{key:'legacy:5:0',count:1}]);
});

test('dynamic guide output keeps the original map identity instead of forcing the example damage',()=>{
  const recipe=workbenchGuideRecipes.find(({matchKey})=>matchKey==='creative:358:*');
  const slots=[{key:'creative:395:0',count:1},{key:'creative:358:660',count:1,nbt:{display:{Name:'Карта'}}}];
  const plan=planCraftingRecipe(recipe,craftingRecipeLayout(recipe,2),slots);
  assert.deepEqual(matchWorkbench(craftingIngredients(plan,slots)).output,
    {key:'creative:358:660',count:2,nbt:{display:{Name:'Карта'}}});
});

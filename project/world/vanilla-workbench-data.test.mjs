import assert from 'node:assert/strict';
import test from 'node:test';
import {vanillaWorkbenchData as recipes,vanillaWorkbenchDyeColors,vanillaWorkbenchRemainders,
  vanillaWorkbenchRepairDamage,vanillaWorkbenchWoolColors} from './vanilla-workbench-data.mjs';

const forOutput=(id,damage=0)=>recipes.filter(({output})=>output[0]===id&&output[1]===damage);

test('all 206 static recipes from the Minecraft 1.4.7 registry have valid recipes and item metadata',()=>{
  const shaped=recipes.filter(recipe=>recipe.width!==undefined);
  assert.equal(shaped.length,164);
  assert.equal(recipes.length-shaped.length,42);
  for (const recipe of recipes) {
    const {ingredients,output,width,height}=recipe;
    const [id,damage,count]=output;
    assert.ok(output.length===3&&id>0&&damage>=0&&count>0&&count<=64&&output.every(Number.isInteger));
    assert.ok(ingredients.length>=1&&ingredients.length<=9);
    if (width!==undefined) {
      assert.ok(width>=1&&height>=1&&width<=3&&height<=3&&width*height===ingredients.length);
    } else assert.ok(ingredients.every(Array.isArray));
    for (const ingredient of ingredients) {
      if (ingredient===null) continue;
      assert.ok(ingredient.length===2&&ingredient[0]>0&&ingredient[1]>=-1&&ingredient.every(Number.isInteger));
    }
  }
});

test('native patterns preserve wildcards, wood species, recipe alternatives and the carrot-on-a-stick tag',()=>{
  assert.deepEqual(forOutput(58),[{width:2,height:2,ingredients:Array(4).fill([5,-1]),output:[58,0,1]}]);
  for (const meta of [0,1,2,3]) {
    assert.deepEqual(forOutput(5,meta),[{width:1,height:1,ingredients:[[17,meta]],output:[5,meta,4]}]);
    assert.deepEqual(forOutput(126,meta),[{width:3,height:1,ingredients:Array(3).fill([5,meta]),output:[126,meta,6]}]);
  }
  assert.deepEqual(forOutput(398),[{width:2,height:2,ingredients:[[346,0],null,null,[391,0]],output:[398,0,1],copyNbt:true}]);
  assert.ok(forOutput(50).some(({ingredients})=>ingredients.some(item=>item?.[0]===263&&item[1]===0)));
  assert.ok(forOutput(50).some(({ingredients})=>ingredients.some(item=>item?.[0]===263&&item[1]===1)));
});

test('registry metadata captures repair, reusable containers, and both vanilla dye palettes',()=>{
  assert.equal(Object.keys(vanillaWorkbenchRepairDamage).length,50);
  assert.equal(vanillaWorkbenchRepairDamage[278],1561);
  assert.equal(vanillaWorkbenchRepairDamage[359],238);
  assert.equal(vanillaWorkbenchRepairDamage[397],undefined);
  assert.deepEqual(vanillaWorkbenchRemainders,{326:325,327:325,335:325});
  assert.equal(vanillaWorkbenchDyeColors.length,16);
  assert.equal(vanillaWorkbenchDyeColors[1],11743532);
  assert.equal(vanillaWorkbenchWoolColors.length,16);
  assert.deepEqual(vanillaWorkbenchWoolColors[1],[153,51,51]);
  assert.deepEqual(vanillaWorkbenchWoolColors[15],[255,255,255]);
});

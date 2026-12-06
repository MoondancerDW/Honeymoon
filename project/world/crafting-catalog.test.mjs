import test from 'node:test';
import assert from 'node:assert/strict';
import {craftingIngredientKey,craftingIngredients,createWorkbenchMatcher} from './crafting-catalog.mjs';
import {matchWorkbench} from './workbench-recipes.mjs';

const stack=key=>({key,count:1});

test('shaped recipes accept offsets and mirrors but reject extra cells and missing interior space',()=>{
  const match=createWorkbenchMatcher({vanilla:[{width:2,height:2,ingredients:[[5,-1],null,[5,-1],[280,0]],output:[324,0,1]}]});
  const oak=stack('legacy:5:0'),birch=stack('legacy:5:2'),stick=stack('creative:280:0');
  const output={key:'creative:324:0',count:1,cell:'legacy:64:0'};
  assert.deepEqual(match([null,null,null,null,oak,null,null,birch,stick]).output,output);
  assert.deepEqual(match([null,oak,stick,birch]).output,output);
  assert.equal(match([null,null,null,null,oak,stick,null,birch,stick]),null);
  assert.equal(match([oak,stick,birch,null]),null);
});

test('shapeless combinations match wildcard and exact slots without depending on insertion order',()=>{
  const recipe={inputs:[['legacy:35:*','legacy:5:0'],'legacy:35:1'],
    output:['creative:321:0',2,{display:{Name:'Картина'}}],
    returns:{1:['creative:325:0']}};
  const match=createWorkbenchMatcher({mods:[recipe]});
  const orange=stack('legacy:35:1'),white=stack('legacy:35:0');
  const expected={key:'creative:321:0',count:2,nbt:{display:{Name:'Картина'}}};
  assert.deepEqual(match([orange,null,white,null]),{output:expected,returns:[{slot:0,stack:{key:'creative:325:0',count:1}}]});
  assert.deepEqual(match([white,null,orange,null]).output,expected);
  assert.equal(match([white,null,white,null]),null);
});

test('item aliases match original IDs while distinct items and metadata stay distinct',()=>{
  assert.equal(craftingIngredientKey({key:'creative:9261:8',cell:'legacy:5:0'}),'creative:9261:8');
  assert.equal(craftingIngredientKey(stack('legacy:55:4')),'creative:331:0');
  assert.equal(craftingIngredientKey(stack('creative:5:3')),'legacy:5:3');
  assert.equal(craftingIngredientKey(stack('creative:750:0')),'creative:750:0');
  const match=createWorkbenchMatcher({vanilla:[{ingredients:[[331,0],[351,15]],output:[399,0,1]}]});
  assert.ok(match([null,stack('legacy:55:0'),stack('creative:351:15'),null]));
  assert.equal(match([null,stack('legacy:55:0'),stack('creative:351:14'),null]),null);
});

test('returns bind to recipes through shape mirroring and the last input name survives a native NBT copy',()=>{
  const match=createWorkbenchMatcher({
    vanilla:[{width:2,height:1,ingredients:[[346,-1],[391,0]],output:[398,0,1],copyNbt:true}],
    mods:[{size:[2,1],inputs:['creative:335:0','creative:353:0'],output:['creative:354:0'],
      returns:{0:['creative:325:0']}}],
  });
  const fishing={...stack('creative:346:7'),nbt:{display:{Name:'Удочка'}}};
  assert.deepEqual(match([null,null,stack('creative:391:0'),fishing]).output.nbt,fishing.nbt);
  const milk=stack('creative:335:0'),sugar=stack('creative:353:0');
  const cake=match([sugar,milk,null,null]);
  assert.equal(cake.output.cell,'legacy:92:0');
  assert.equal(cake.returns[0].slot,1);
});

test('a worn tool carries input metadata and breaks only after reaching maximum damage',()=>{
  const match=createWorkbenchMatcher({mods:[{size:[2,1],inputs:['creative:9265:*','legacy:5:*'],
    output:['creative:280:0',4],returns:{0:{wear:1,maxDamage:255}}}]});
  const tool={...stack('creative:9265:254'),damage:254,nbt:{display:{Name:'Инструмент'}}};
  const plank=stack('legacy:5:0');
  const worn=match([null,null,plank,tool]).returns[0];
  assert.deepEqual(worn,{slot:3,keepSlot:true,stack:{...tool,key:'creative:9265:255',damage:255}});
  assert.deepEqual(match([null,null,plank,worn.stack]).returns,[{slot:3,keepSlot:true,stack:null}]);
  const paint=createWorkbenchMatcher({mods:[{inputs:['creative:9275:*','legacy:5:*'],output:['legacy:5:0'],
    returns:{0:{wear:1,maxDamage:15,empty:['creative:9300:0']}}}]});
  assert.deepEqual(paint([plank,null,stack('creative:9275:15'),null]).returns,
    [{slot:2,keepSlot:true,stack:stack('creative:9300:0')}]);
});

test('RedPower recolors a canvas bag and allocates stacked original contents only once',()=>{
  const contents={contents:[{id:1,Slot:0,Count:12,Damage:0}],display:{Name:'Дорожная'}};
  const bag={key:'creative:9268:0',damage:0,count:1,nbt:contents,legacyNbt:{custom:1}};
  const dye=stack('creative:351:1');
  assert.deepEqual(matchWorkbench([dye,null,bag,null]).output,{...bag,key:'creative:9268:14',damage:14});
  assert.equal(matchWorkbench([null,bag,stack('creative:351:15'),null]),null);
  const reserved=craftingIngredients([{slot:0},{slot:1},null,null],[{...bag,count:2},dye]);
  assert.deepEqual(matchWorkbench(reserved).output.nbt,{display:{Name:'Дорожная'}});
});

test('the original diagonals let players craft both Chisel and RedPower tools',()=>{
  const iron=stack('creative:265:0'),stick=stack('creative:280:0');
  assert.equal(matchWorkbench([null,iron,stick,null]).output.key,'creative:8067:0');
  assert.equal(matchWorkbench([iron,null,null,stick]).output.key,'creative:9263:0');
});

test('Twilight Forest recipes clone each map with its own blank and preserve native armor enchantments',()=>{
  for (const [filled,blank] of [[27965,28015],[27966,28016],[27967,28017]]) {
    const map={...stack(`creative:${filled}:42`),nbt:{display:{Name:'Маршрут'},other:true}};
    const empty=stack(`creative:${blank}:0`);
    const clone=matchWorkbench([map,null,empty,empty]).output;
    assert.deepEqual(clone,{...map,count:3,nbt:{display:{Name:'Маршрут'}}});
    assert.equal(matchWorkbench([map,null,stack('creative:395:0'),null]),null);
  }
  const scales=stack('creative:27957:0');
  const naga=matchWorkbench([scales,null,scales,scales,scales,scales,scales,scales,scales]);
  assert.deepEqual(naga.output,{key:'creative:27958:0',count:1,nbt:{ench:[{id:1,lvl:3}]}});
});

test('a cloned map retains the pending status of its copied custom name',()=>{
  const filled={...stack('creative:358:42'),nbt:{display:{Name:'Маршрут',Lore:['Секрет'],
    HoneymoonTextOverride:true,HoneymoonUnapproved:true}}};
  const clone=matchWorkbench([filled,stack('creative:395:0'),null,null]).output;
  assert.deepEqual(clone,{key:'creative:358:42',count:2,nbt:{display:{Name:'Маршрут',
    HoneymoonTextOverride:true,HoneymoonUnapproved:true}}});
});

test('native cake, dye, fireworks, cloned maps and repairing items use their original counts and tags',()=>{
  const milk=stack('creative:335:0'),sugar=stack('creative:353:0'),egg=stack('creative:344:0'),wheat=stack('creative:296:0');
  const cake=matchWorkbench([milk,milk,milk,sugar,egg,sugar,wheat,wheat,wheat]);
  assert.deepEqual(cake.output,{key:'creative:354:0',cell:'legacy:92:0',count:1});
  assert.deepEqual(cake.returns,[0,1,2].map(slot=>({slot,stack:{key:'creative:325:0',count:1}})));
  const coat={...stack('creative:299:4'),nbt:{display:{Name:'Куртка'}}};
  const red=stack('creative:351:1'),white=stack('creative:351:15');
  assert.deepEqual(matchWorkbench([coat,null,red,null]).output,
    {...coat,nbt:{display:{Name:'Куртка',color:0x993333}}});
  const powder=stack('creative:289:0'),gold=stack('creative:371:0'),paper=stack('creative:339:0');
  const star=matchWorkbench([powder,red,gold,null]).output;
  assert.deepEqual(star.nbt,{Explosion:{Colors:[11743532],Type:2}});
  const faded=matchWorkbench([white,null,star,null]).output;
  assert.deepEqual(faded.nbt.Explosion.FadeColors,[15790320]);
  const rocket=matchWorkbench([powder,powder,paper,star,null,null,null,null,null]).output;
  assert.deepEqual(rocket,{key:'creative:401:0',count:1,nbt:{Fireworks:{Flight:2,Explosions:[star.nbt.Explosion]}}});
  const filled={...stack('creative:358:42'),nbt:{display:{Name:'Маршрут',Lore:['note']},untouched:1}};
  assert.deepEqual(matchWorkbench([filled,stack('creative:395:0'),null,null]).output,
    {key:'creative:358:42',count:2,nbt:{display:{Name:'Маршрут'}}});
  const old=stack('creative:257:200');
  assert.deepEqual(matchWorkbench([old,null,null,old]).output,stack('creative:257:138'));
});

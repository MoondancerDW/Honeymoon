import {microblockPartFromDamage} from './creative-items.mjs';

const saws=new Map([
  [9261,{sharpness:0,maxDamage:320,blade:'creative:265:0'}],
  [9262,{sharpness:2,maxDamage:1280,blade:'creative:264:0'}],
  [9270,{sharpness:1,maxDamage:640,blade:'creative:9258:0'}],
  [9271,{sharpness:1,maxDamage:640,blade:'creative:9258:1'}],
  [9272,{sharpness:1,maxDamage:640,blade:'creative:9258:2'}],
]);

// CoverLib's material numbers are independent of the actual block IDs.
const materialEntries=[
  [0,4,0,1],[1,1,0,1],[2,5,0,0],[3,24,0,1],[4,48,0,1],[5,45,0,1],[6,49,0,2],[7,20,0,1],
  [8,3,0,0],[9,82,0,0],[10,47,0,0],[11,87,0,0],[12,17,0,0],[13,17,1,0],[14,17,2,0],[15,88,0,0],
  [16,44,0,1],[17,42,0,1],[18,41,0,1],[19,57,0,2],[20,22,0,1],[21,80,0,0],[22,86,0,0],
  [23,98,0,1],[24,98,1,1],[25,98,2,1],[26,112,0,1],[27,98,3,1],[28,5,1,0],[29,5,2,0],[30,5,3,0],[31,24,1,1],
  ...Array.from({length:16},(_,color)=>[32+color,35,color,0]),
  [48,244,0,1],[49,244,1,1],[50,244,2,1],[51,244,3,1],[52,244,4,1],[53,245,0,0],
  [54,754,0,2],[55,754,1,2],[56,754,2,2],[57,244,5,1],[58,244,6,1],
  [64,24,2,1],[65,17,3,0],[66,754,3,2],[67,754,4,2],[68,754,5,2],
];
const materials=new Map(materialEntries.map(([material,id,meta,hardness])=>[material,{key:`legacy:${id}:${meta}`,hardness}]));
const materialId=new Map([...materials].map(([material,{key}])=>[key,material]));

const vertical=new Map([[-1,17],[16,0],[17,16],[25,24],[26,25],[29,27],[33,31]]);
const horizontal=new Map([[0,21],[16,22],[17,23],[21,18],[22,19],[23,20],
  [27,39],[28,40],[29,41],[30,42],[39,35],[40,36],[41,37],[42,38]]);
const columns=new Map([[22,43],[23,44],[41,45],[43,22],[44,23],[45,41]]);
const hollowByFace=new Map([[0,24],[16,25],[17,26],[27,31],[28,32],[29,33],[30,34]]);
const faceThickness=[1,2,4,1,2,4,3,5,6,7,3,5,6,7];
const edgeThickness=[1,2,4,3,5,6,7];
const facesByThickness=[,,16,27,17,28,29,30,'block'];
const hollowByThickness=[,,25,31,26,32,33,34,'block'];
const faceFromStrips={2:0,4:16,8:17,16:'block'};
const stripFromCorners={2:21,4:22,8:23};
const faceFromCorners={4:0,8:16,16:17,32:'block'};

function sawItem(key) {
  const match=/^creative:(\d+):(\d+)$/.exec(key??'');
  if (!match) return;
  const id=Number(match[1]), damage=Number(match[2]);
  const spec=saws.get(id);
  if (spec && damage<=spec.maxDamage) return {id,damage,...spec};
}

export function handsawBaseKey(key) {
  const saw=sawItem(key);
  if (saw) return `creative:${saw.id}:0`;
}

export function usedHandsaw(stack) {
  const saw=sawItem(stack?.key);
  if (!saw || saw.damage===saw.maxDamage) return null;
  const damage=saw.damage+1;
  return {...stack,key:`creative:${saw.id}:${damage}`,count:1,...(Object.hasOwn(stack,'damage')&&{damage})};
}

export function matchRedPowerBag(grid) {
  const items=grid.filter(Boolean);
  if (items.length!==2) return null;
  const bag=items.find(stack=>/^creative:9268:(?:[0-9]|1[0-5])$/.test(stack.key));
  if (!bag) return null;
  const dye=/^creative:351:([0-9]|1[0-5])$/.exec(items.find(stack=>stack!==bag)?.key);
  if (!dye) return null;
  const damage=15-Number(dye[1]), key=`creative:9268:${damage}`;
  if (key===bag.key) return null;
  return {output:{...bag,key,count:1,...(Object.hasOwn(bag,'damage')&&{damage})}};
}

function microblock(stack) {
  const match=/^creative:750:(\d+)$/.exec(stack?.key??'');
  if (!match) return;
  const damage=Number(match[1]);
  const part=microblockPartFromDamage(damage);
  if (!part || !materials.has(part.material)) return;
  const shape=damage>>8;
  const group=part.slot===0 ? (shape>=24&&shape<=26||shape>=31&&shape<=34?'hollow':'face') :
    part.slot===6 ? 'corner' : part.slot===14 ? 'strip' : 'post';
  const thickness=part.slot===0?faceThickness[part.shape]:edgeThickness[part.shape];
  return {shape,material:part.material,group,thickness};
}

function microblockOutput(shape,material,count=1) {
  if (shape==='block') {
    const {key}=materials.get(material);
    return {key,cell:key,count};
  }
  if (shape!==undefined) return {key:`creative:750:${(shape<<8)|material}`,count};
}

function sawOutput(saw,index,stack,materialIndex,side) {
  const part=microblock(stack);
  const material=part?.material??materialId.get(stack.cell??stack.key);
  const width=Math.abs(index%side-materialIndex%side);
  const height=Math.abs(Math.floor(index/side)-Math.floor(materialIndex/side));
  if (saw.id===9262 && stack.key==='creative:9259:3') return {key:'creative:9259:4',count:16};
  if (material===undefined || saw.sharpness<materials.get(material).hardness) return;
  const cuts=width===1&&height===0 ? horizontal : width===0&&height===1 ? vertical : null;
  return microblockOutput(cuts?.get(part?.shape??-1),material,2);
}

function mergeOutput(parts,center) {
  const first=parts[0];
  if (!first || parts.some(part=>!part||part.material!==first.material||part.group!==first.group)) return;
  const {shape,material,group}=first;
  if (group==='face' && parts.length===8 && !center && parts.every(part=>part.shape===shape)) {
    return microblockOutput(hollowByFace.get(shape),material,8);
  }
  const thickness=parts.reduce((sum,part)=>sum+part.thickness,0);
  const result={face:facesByThickness,hollow:hollowByThickness,strip:faceFromStrips,
    corner:parts.length===2?stripFromCorners:faceFromCorners}[group]?.[thickness];
  return microblockOutput(result,material);
}

function newSaw(grid,count) {
  if (count!==7) return;
  const [stick,iron]=['creative:280:0','creative:265:0'];
  if (!grid.slice(0,3).every(stack=>stack?.key===stick)) return;
  for (const column of [0,2]) {
    const opposite=2-column;
    if (grid[3+column] || grid[6+column] || grid[4]?.key!==iron || grid[3+opposite]?.key!==iron) continue;
    const blade=grid[7]?.key;
    if (!blade || grid[6+opposite]?.key!==blade) continue;
    const saw=[...saws].find(([,spec])=>spec.blade===blade);
    if (saw) return {key:`creative:${saw[0]}:0`,count:1};
  }
}

export function matchRedPowerWorkbench(grid) {
  if (!Array.isArray(grid)||![4,9].includes(grid.length)) return null;
  const ingredients=grid.flatMap((stack,index)=>stack?[{stack,index,saw:sawItem(stack.key)}]:[]);
  if (ingredients.length===0) return null;
  const saw=ingredients.find(value=>value.saw);
  if (saw) {
    const material=ingredients.length===2&&ingredients.find(value=>!value.saw);
    const output=material&&sawOutput(saw.saw,saw.index,material.stack,material.index,Math.sqrt(grid.length));
    return output ? {output,saw:saw.index} : null;
  }
  const parts=ingredients.map(({stack})=>microblock(stack));
  const output=ingredients.length===1 ? parts[0]&&microblockOutput(columns.get(parts[0].shape),parts[0].material) :
    mergeOutput(parts,grid[4])??newSaw(grid,ingredients.length);
  return output ? {output} : null;
}

export function redPowerWorkbenchGuide() {
  const rows=[];
  const solid=[0,16,27,17,28,29,30], hollow=[24,25,31,26,32,33,34];
  for (const [material,{key,hardness}] of materials) {
    const part=shape=>microblockOutput(shape,material)?.key;
    const blades=[...saws].filter(([,saw])=>saw.sharpness>=hardness).map(([id])=>`creative:${id}:*`);
    const cut=(direction,size,note)=>{
      for (const [from,to] of direction) rows.push({size,inputs:[blades,from===-1?key:part(from)],output:[part(to),2],note});
    };
    cut(vertical,[1,2],'Пила над или под заготовкой делит её по толщине.');
    cut(horizontal,[2,1],'Пила справа или слева от заготовки вырезает полоски или углы.');
    for (const [from,to] of columns) rows.push({inputs:[part(from)],output:[part(to),1]});
    for (const [from,to] of hollowByFace) {
      const inputs=Array(9).fill(part(from));
      inputs[4]=null;
      rows.push({size:[3,3],inputs,output:[part(to),8],note:'Восемь одинаковых деталей по краям образуют полые панели.'});
    }
    for (const [shapes,outputs] of [[solid,facesByThickness],[hollow,hollowByThickness]]) {
      for (const [index,shape] of shapes.entries()) rows.push({inputs:[part(shapes[0]),part(shape)],
        output:[part(outputs[index+2]),1],note:'Можно объединять детали одного материала и типа по суммарной толщине.'});
    }
    for (const [input,count,result] of [[21,2,0],[22,2,16],[23,2,17],[23,4,'block'],
      [18,2,21],[19,2,22],[20,2,23],[18,4,0],[19,4,16],[20,4,17],[20,8,'block']]) {
      rows.push({inputs:Array(count).fill(part(input)),output:[part(result),1],
        note:'Сложите части одного материала. Результат зависит от количества и толщины.'});
    }
  }
  for (let color=0;color<16;color++) {
    const key=`creative:9268:${color}`;
    const bags=Array.from({length:16},(_,damage)=>`creative:9268:${damage}`).filter(bag=>bag!==key);
    rows.push({inputs:[bags,`creative:351:${15-color}`],output:[key,1],
      note:'Покраска меняет цвет сумки и сохраняет содержимое.'});
  }
  return rows;
}

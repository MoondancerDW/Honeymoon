import {randomUUID} from 'node:crypto';
import {blockState} from '../world/block-interactions.mjs';
import {fluidState} from '../world/fluid-state.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';

const strength=4, radius=strength*2, fuseMs=4000;
const raySize=16, raySpacing=.3;
const resistant=new Set([7,49,90,116,119,120,130,137,138]);
const blockResistance=new Map([
  [1,6],[2,.6],[3,.5],[4,6],[5,3],[12,.5],[13,.6],[17,2],[18,.2],[20,.3],[24,.8],
  [35,.8],[41,6],[42,6],[43,6],[44,6],[45,6],[46,0],[47,1.5],[48,6],[51,0],[60,.6],
  [78,.1],[79,.5],[80,.2],[87,.4],[88,.5],[89,.3],[98,6],[110,.6],[173,6],
  [releaseBlock.redSand,.5],[releaseBlock.log,2],[releaseBlock.leaves,.2],[releaseBlock.planks,3],
]);
const directions=[];
for (let x=0;x<raySize;x++) for (let y=0;y<raySize;y++) for (let z=0;z<raySize;z++) {
  if ([x,y,z].every(axis=>axis>0 && axis<raySize-1)) continue;
  const direction=[x,y,z].map(axis=>2*axis/(raySize-1)-1);
  const magnitude=Math.hypot(...direction);
  directions.push(direction.map(value=>value*raySpacing/magnitude));
}

export const isTnt=cell=>blockState(cell)[0]===46;

function resistance(cell) {
  const [id]=blockState(cell);
  if (!id) {
    const key=cell?.cell??cell?.key;
    return !key||key==='air'?0:Infinity;
  }
  if (resistant.has(id)||cell.object||cell.parts?.length||cell.voxels) return Infinity;
  if (fluidState(cell)) return 100;
  return blockResistance.get(id)??3;
}

export function explosionDamage({position,radius},target,visibleFraction=1) {
  const distance=Math.hypot(target.x-position[0],target.y-position[1],target.z-position[2]);
  if (distance>=radius || visibleFraction<=0) return 0;
  const exposure=(1-distance/radius)*Math.min(1,visibleFraction);
  return Math.floor((exposure*exposure+exposure)*.5*8*radius+1);
}

export function createTntSimulation({read,canWrite,clock=Date.now,random=Math.random}) {
  const armed=([x,y,z],owner,now,duration)=>({id:randomUUID(),x,y,z,owner,at:now+duration,duration});
  const fuse=({x,y,z,duration})=>({type:'tnt-fuse',cell:'legacy:46:0',position:[x,y,z],duration});

  function prime(point,owner,now=clock()) {
    const [x,y,z]=point, cell=read(...point);
    if (!isTnt(cell) || resistance(cell)===Infinity || !canWrite(...point)) return;
    const pending=armed(point,owner,now,fuseMs);
    return {cells:[{x,y,z,cell:null,object:null}],effects:[fuse(pending)],pending};
  }

  function explode(pending,now=clock()) {
    if (now<pending.at) return;
    const {x,y,z,owner}=pending;
    const position=[x+.5,y+.5,z+.5];
    const visits=new Map(), affected=new Map();
    for (const [dx,dy,dz] of directions) {
      let [px,py,pz]=position;
      let energy=strength*(.7+random()*.6);
      while (energy>0 && Math.hypot(px-position[0],py-position[1],pz-position[2])<radius) {
        const point=[Math.floor(px),Math.floor(py),Math.floor(pz)], key=point.join(',');
        let visit=visits.get(key);
        if (!visit) {
          const block=canWrite(...point)?read(...point):null;
          const material=block?resistance(block):Infinity;
          visit={point,block,material};
          visits.set(key,visit);
        }
        if (visit.material===Infinity) break;
        if (blockState(visit.block)[0]) {
          energy-=(visit.material+.3)*raySpacing;
          if (energy>0 && !fluidState(visit.block)) affected.set(key,visit);
        }
        energy-=.225;
        px+=dx;
        py+=dy;
        pz+=dz;
      }
    }
    const cells=[], drops=[], chained=[], effects=[{type:'explosion',position,radius}];
    for (const {point,block} of affected.values()) {
      const [x,y,z]=point;
      cells.push({x,y,z,cell:null,object:null});
      if (isTnt(block)) {
        const child=armed(point,owner,now,(10+Math.floor(random()*20))*50);
        chained.push(child);
        effects.push(fuse(child));
      } else if (random()<1/strength) {
        drops.push({cell:block.cell??block.key,position:point});
      }
    }
    return {cells,effects,chained,drops,blast:{position,radius}};
  }

  return {prime,explode};
}

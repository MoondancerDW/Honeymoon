const chancePerTick=1-(4095/4096)**3;
const viewRadius=7;
const sectionSampleBudget=1200;
const editedSampleBudget=96;
const keyOf=({x,y,z})=>x+','+y+','+z;

export function createRandomWorldTicks({ticks,clock,random=Math.random,loadedSections,candidate}) {
  const tracked=new Map();
  let elapsed=Math.floor(ticks()),scanAt=0,sections=[],sampleCursor=0;
  let points=[];
  function wait() {
    return Math.max(1,Math.ceil(Math.log1p(-Math.min(.999999999,Math.max(0,random())))/Math.log1p(-chancePerTick)));
  }
  function track(changes) {
    for (const cell of changes) {
      const key=keyOf(cell);
      if (!candidate(cell)) tracked.delete(key);
      else if (!tracked.has(key)) tracked.set(key,{point:[cell.x,cell.y,cell.z],at:Math.floor(ticks())+wait()});
    }
  }
  function refreshSections(positions) {
    if (!loadedSections || clock()<scanAt) return;
    scanAt=clock()+1000;
    const visited=new Set();
    sections=[];
    for (const {x,z} of positions) {
      const cx=Math.floor(x/16),cz=Math.floor(z/16);
      for (let dx=-viewRadius;dx<=viewRadius;dx++) for (let dz=-viewRadius;dz<=viewRadius;dz++) {
        const ax=cx+dx,az=cz+dz;
        const key=ax+','+az;
        if (visited.has(key)) continue;
        visited.add(key);
        for (const y of loadedSections(ax,az)) sections.push([ax*16,y*16,az*16]);
      }
    }
    sampleCursor=sections.length ? sampleCursor%sections.length : 0;
  }

  function sample(positions,enabled) {
    const now=Math.floor(ticks());
    const steps=Math.max(0,now-elapsed);
    elapsed=now;
    if (!enabled) return {points:[],columns:[]};
    refreshSections(positions);
    points=[];
    for (const [key,entry] of tracked) {
      if (entry.at>now) continue;
      tracked.delete(key);
      tracked.set(key,{point:entry.point,at:now+wait()});
      points.push(entry.point);
      if (points.length===editedSampleBudget) break;
    }
    const columns=[], columnSet=new Set();
    const attempts=Math.min(sectionSampleBudget,steps*3*sections.length);
    for (let i=0;i<attempts;i++) {
      const [x,y,z]=sections[sampleCursor++%sections.length];
      const px=x+Math.floor(random()*16),py=y+Math.floor(random()*16),pz=z+Math.floor(random()*16);
      if (!tracked.has(px+','+py+','+pz)) points.push([px,py,pz]);
      if (random()<1/Math.max(48,sections.length)) {
        const key=px+','+pz;
        if (!columnSet.has(key)) {
          columnSet.add(key);
          columns.push([px,pz]);
        }
      }
    }
    return {points,columns};
  }
  return {track,sample};
}

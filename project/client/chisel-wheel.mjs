import {chiselShapeGroups,chiselShapeIcon} from '../world/chisel-shapes.mjs';

const turn=Math.PI*2;
const wedge=turn/chiselShapeGroups.length;
const axisNames=['x','y','z'];
const faceAxes=[[2,1],[0,2],[0,1]];
const faceColors=['#78a5af','#d8ebde','#9dc8c2'];
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

function makeNode(document,tag,className) {
  const node=document.createElement(tag);
  if (className) node.className=className;
  return node;
}

function drawShape(canvas,boxes,scale) {
  const context=canvas.getContext('2d');
  if (!context) return;
  const {width,height}=canvas;
  context.clearRect(0,0,width,height);
  if (!boxes?.length) return;

  // Rebuild the external faces on the same eighth-block grid as the brush.
  const cells=new Set();
  const bounds=boxes.map(box=>[...axisNames.map(axis=>box[axis+'0']*8),...axisNames.map(axis=>box[axis+'1']*8)]);
  for (const [x0,y0,z0,x1,y1,z1] of bounds) {
    for (let x=x0;x<x1;x++) for (let y=y0;y<y1;y++) for (let z=z0;z<z1;z++) cells.add(`${x},${y},${z}`);
  }
  const faces=[];
  for (const cell of cells) {
    const point=cell.split(',').map(Number);
    for (const [axis,[u,v]] of faceAxes.entries()) {
      const front=point.slice();
      front[axis]++;
      if (cells.has(front.join(','))) continue;
      const vertices=[[0,0],[1,0],[1,1],[0,1]].map(([du,dv])=>{
        const corner=front.slice();
        corner[u]+=du;
        corner[v]+=dv;
        return corner;
      });
      faces.push({axis,vertices,depth:front[0]+front[1]+front[2]});
    }
  }
  faces.sort((left,right)=>left.depth-right.depth||left.axis-right.axis);
  const project=([x,y,z])=>[(x-z)*Math.sqrt(3)/2,(x+z)/2-y];
  const projected=faces.map(({axis,vertices})=>({axis,vertices:vertices.map(project)}));
  const vertices=projected.flatMap(face=>face.vertices);
  const xs=vertices.map(([x])=>x), ys=vertices.map(([,y])=>y);
  const centerX=(Math.min(...xs)+Math.max(...xs))/2;
  const centerY=(Math.min(...ys)+Math.max(...ys))/2;
  for (const {axis,vertices:points} of projected) {
    context.beginPath();
    for (const [index,[x,y]] of points.entries()) {
      context[index?'lineTo':'moveTo'](width/2+(x-centerX)*scale,height/2+(y-centerY)*scale);
    }
    context.closePath();
    context.fillStyle=context.strokeStyle=faceColors[axis];
    context.lineWidth=.55;
    context.fill();
    context.stroke();
  }
}

function drawWheel(canvas,selected) {
  const context=canvas.getContext('2d');
  if (!context) return;
  const center=canvas.width/2;
  context.clearRect(0,0,canvas.width,canvas.height);
  for (const index of chiselShapeGroups.keys()) {
    const angle=index*wedge-Math.PI/2;
    const start=angle-wedge/2+.011, end=angle+wedge/2-.011;
    context.beginPath();
    context.arc(center,center,center*.96,start,end);
    context.arc(center,center,center*.37,end,start,true);
    context.closePath();
    context.fillStyle=index===selected?'#2f5055f5':'#142932ed';
    context.strokeStyle=index===selected?'#f0d297':'#abbaad75';
    context.lineWidth=index===selected?2.4:1.2;
    context.fill();
    context.stroke();
  }
}

function fingerRange(touch,view,dx,dy,distance,diameter) {
  const horizontal=dx>0?view.innerWidth-touch.x:touch.x;
  const vertical=dy>0?view.innerHeight-touch.y:touch.y;
  const edge=Math.min(dx?horizontal*distance/Math.abs(dx):Infinity,dy?vertical*distance/Math.abs(dy):Infinity);
  return Math.max(1,Math.min(edge,diameter*.43));
}

export function createChiselWheel(root,{icon=chiselShapeIcon,commit}) {
  const document=root.ownerDocument;
  const view=document.defaultView;
  const backdrop=makeNode(document,'canvas','chisel-wheel-surface');
  backdrop.width=backdrop.height=480;
  backdrop.setAttribute('aria-hidden','true');
  const center=makeNode(document,'div','chisel-wheel-center');
  const thickness=makeNode(document,'strong');
  thickness.id='chisel-wheel-thickness';
  const label=makeNode(document,'span');
  center.setAttribute('role','status');
  center.append(label,thickness);
  const cursor=makeNode(document,'span','chisel-wheel-cursor');
  cursor.setAttribute('aria-hidden','true');
  cursor.hidden=true;
  const hint=makeNode(document,'small','chisel-wheel-hint');
  hint.id='chisel-wheel-hint';
  root.setAttribute('aria-describedby',hint.id);
  const groups=chiselShapeGroups.map((group,index)=>{
    const angle=index*wedge-Math.PI/2;
    const sector=makeNode(document,'button','chisel-wheel-sector');
    sector.type='button';
    sector.tabIndex=-1;
    sector.dataset.chiselForm=group.id;
    sector.style.left=`${50+33.5*Math.cos(angle)}%`;
    sector.style.top=`${50+33.5*Math.sin(angle)}%`;
    sector.setAttribute('aria-keyshortcuts',String(index+1));
    const canvas=makeNode(document,'canvas');
    canvas.width=72;
    canvas.height=64;
    canvas.setAttribute('aria-hidden','true');
    const text=makeNode(document,'span');
    text.textContent=group.label;
    sector.append(canvas,text);
    return {...group,sector,canvas};
  });
  root.replaceChildren(backdrop,...groups.map(({sector})=>sector),center,cursor,hint);

  const remembered=groups.map(({sizes})=>sizes[0]);
  let state;
  function draw() {
    const {index,sizes}=state;
    const current=groups[index];
    const size=sizes[index];
    drawWheel(backdrop,index);
    for (const [position,{id,sector,canvas}] of groups.entries()) {
      const newSize=String(sizes[position]);
      if (sector.dataset.thickness!==newSize) drawShape(canvas,icon(id,sizes[position]),id.startsWith('cube-')?7.2:3.6);
      sector.dataset.thickness=newSize;
      sector.setAttribute('aria-pressed',String(position===index));
    }
    label.textContent=current.label;
    thickness.textContent=current.sizes.length>1 ? `${size}/8` : '';
    root.dataset.activeForm=current.id;
    root.dataset.thickness=String(size);
  }

  function choose(index,size) {
    if (state.index===index && (size===undefined||state.sizes[index]===size)) return;
    if (state.index!==index) state.scroll=0;
    state.index=index;
    if (size!==undefined) state.sizes[index]=size;
    draw();
  }

  function resizeBy(amount) {
    const {index,sizes}=state;
    const range=groups[index].sizes;
    choose(index,range[clamp(range.indexOf(sizes[index])+amount,0,range.length-1)]);
  }

  function aim(dx,dy,touch) {
    const diameter=root.offsetWidth;
    const distance=Math.hypot(dx,dy);
    if (!diameter||!distance) return;
    const range=touch?fingerRange(touch,view,dx,dy,distance,diameter):diameter*.43;
    const dead=Math.min(diameter*.09,range*.26);
    const index=Math.round((Math.atan2(dy,dx)+Math.PI/2)/wedge+groups.length)%groups.length;
    const limited=Math.min(distance,range);
    const fraction=limited/range;
    cursor.hidden=false;
    cursor.style.left=`${50+dx/distance*fraction*43}%`;
    cursor.style.top=`${50+dy/distance*fraction*43}%`;
    if (distance<dead) return;
    if (touch) {
      const sizes=groups[index].sizes;
      const step=Math.floor((limited-dead)/(range-dead)*sizes.length);
      choose(index,sizes[clamp(step,0,sizes.length-1)]);
    } else choose(index);
  }

  function close(apply) {
    if (!state) return false;
    const {index,sizes,touch,controller}=state;
    state=undefined;
    root.hidden=true;
    controller?.abort();
    if (touch?.target.hasPointerCapture(touch.pointerId)) touch.target.releasePointerCapture(touch.pointerId);
    if (apply) {
      remembered[index]=sizes[index];
      commit({id:groups[index].id,size:sizes[index]});
    }
    return true;
  }

  function open({selection,touch}={}) {
    if (state) return false;
    const selected=groups.findIndex(group=>group.id===selection?.id&&group.sizes.includes(selection.size));
    const index=Math.max(0,selected);
    const sizes=remembered.slice();
    if (selected>=0) sizes[index]=selection.size;
    state={index,sizes,touch,x:0,y:0,scroll:0};
    root.hidden=false;
    cursor.hidden=true;
    hint.textContent=touch?'Проведите к форме, дальше — толще':'Колесо или ↑↓ — толщина · 1–7 — форма';
    const radius=root.offsetWidth/2+8;
    const left=touch?clamp(touch.x,radius,view.innerWidth-radius):view.innerWidth/2;
    const top=touch?clamp(touch.y,radius,view.innerHeight-radius-25):view.innerHeight/2;
    root.style.left=`${left}px`;
    root.style.top=`${top}px`;
    if (touch) {
      const {target,pointerId}=touch;
      state.controller=new AbortController();
      const options={signal:state.controller.signal};
      const point=event=>aim(event.clientX-touch.x,event.clientY-touch.y,touch);
      target.addEventListener('pointermove',event=>{if (event.pointerId===pointerId) point(event);},options);
      target.addEventListener('pointerup',event=>{
        if (event.pointerId!==pointerId) return;
        point(event);
        close(true);
      },options);
      for (const type of ['pointercancel','lostpointercapture']) {
        target.addEventListener(type,event=>{if (event.pointerId===pointerId) close(false);},options);
      }
      try {if (!target.hasPointerCapture(pointerId)) target.setPointerCapture(pointerId);}
      catch {close(false);return false;}
    }
    draw();
    return true;
  }

  return {
    open,
    move(dx,dy) {
      if (!state||state.touch||!Number.isFinite(dx)||!Number.isFinite(dy)) return false;
      state.x+=dx;
      state.y+=dy;
      const scale=Math.min(1,root.offsetWidth*.43/Math.max(1,Math.hypot(state.x,state.y)));
      state.x*=scale;
      state.y*=scale;
      aim(state.x,state.y);
      return true;
    },
    scroll(deltaY,deltaMode=0) {
      if (!state||!Number.isFinite(deltaY)||deltaY===0) return false;
      state.scroll+=deltaY;
      if (deltaMode||Math.abs(state.scroll)>=30) {
        resizeBy(-Math.sign(state.scroll));
        state.scroll=0;
      }
      return true;
    },
    keydown(event) {
      if (!state) return false;
      const {code}=event;
      const direct=/^(?:Digit|Numpad)([1-7])$/.exec(code);
      if (direct) choose(Number(direct[1])-1);
      else if (code==='ArrowUp'||code==='ArrowDown') resizeBy(code==='ArrowUp'?1:-1);
      else if (code==='ArrowLeft'||code==='ArrowRight') {
        const offset=code==='ArrowRight'?1:-1;
        choose((state.index+groups.length+offset)%groups.length);
      } else if (code==='Enter'||code==='NumpadEnter') close(true);
      else if (code==='Escape') close(false);
      else return false;
      event.preventDefault?.();
      return true;
    },
    release:()=>close(true),
    cancel:()=>close(false),
    get active(){return Boolean(state);},
  };
}

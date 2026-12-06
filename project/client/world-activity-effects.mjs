import * as THREE from '/vendor/three/three.module.js';
import {blockItemAppearance} from '../world/item-appearance.mjs';

function dispose(mesh) {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
}

function starTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=32;
  const context=canvas.getContext('2d');
  const halo=context.createRadialGradient(16,16,0,16,16,15);
  halo.addColorStop(0,'rgba(255,244,198,.8)');
  halo.addColorStop(1,'rgba(255,223,155,0)');
  context.fillStyle=halo;
  context.fillRect(0,0,32,32);
  context.beginPath();
  const points=[[16,1],[19,12],[31,16],[19,19],[16,31],[12,19],[1,16],[12,12]];
  for (const [index,[x,y]] of points.entries()) {
    if (index) context.lineTo(x,y);
    else context.moveTo(x,y);
  }
  context.closePath();
  context.fillStyle='#fff3c8';
  context.fill();
  return new THREE.CanvasTexture(canvas);
}

export class WorldActivityEffects {
  constructor(scene) {
    this.scene=scene;
    this.shields=new Map();
    this.falls=new Map();
    this.bursts=[];
  }

  sparkle(id,position,duration,now) {
    if (typeof id!=='string' || !Number.isFinite(duration) || duration<=0) return;
    if (this.shields.has(id)) return;
    if (this.shields.size>=32) return;
    this.star??=starTexture();
    const particles=Array.from({length:18},()=>({
      phase:Math.random()*Math.PI*2,height:Math.random(),radius:.37+Math.random()*.32,
    }));
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(particles.length*3),3));
    const mesh=new THREE.Points(geometry,new THREE.PointsMaterial({map:this.star,size:.15,
      transparent:true,depthWrite:false,alphaTest:.02,toneMapped:false}));
    mesh.frustumCulled=false;
    this.scene.add(mesh);
    this.shields.set(id,{mesh,particles,position,now,ends:now+duration});
  }

  falling(effect,assets,now) {
    if (!assets?.terrain || !Array.isArray(effect.position) || effect.position.length!==3 ||
        !effect.position.every(Number.isFinite) || !Number.isFinite(effect.toY) || !(effect.duration>0)) return;
    const {quads}=blockItemAppearance({kind:'block',key:effect.cell},assets.models,assets.rows);
    if (!quads.length) return;
    const positions=[], colors=[], uv=[], indices=[];
    for (const face of quads) {
      const first=positions.length/3, color=new THREE.Color(face.tint??0xffffff).multiplyScalar(face.shade??1);
      for (const point of face.points) {
        positions.push(...point);
        colors.push(color.r,color.g,color.b);
      }
      for (const [u,v] of face.uv) uv.push(u,1-v);
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);
    const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:assets.terrain,vertexColors:true,side:THREE.DoubleSide}));
    const [x,y,z]=effect.position;
    mesh.position.set(x,y,z);
    if (this.falls.size>=100) {
      const key=this.falls.keys().next().value;
      dispose(this.falls.get(key).mesh);
      this.falls.delete(key);
    }
    this.scene.add(mesh);
    this.falls.set(mesh.id,{mesh,now,from:y,to:effect.toY,duration:effect.duration,fuse:effect.type==='tnt-fuse'});
  }

  burst(position,now) {
    if (!Array.isArray(position) || position.length!==3 || !position.every(Number.isFinite)) return;
    this.star??=starTexture();
    const directions=Array.from({length:42},()=>[Math.random()-.5,Math.random()*.7,Math.random()-.5]);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(directions.length*3),3));
    const mesh=new THREE.Points(geometry,new THREE.PointsMaterial({map:this.star,color:0xffbb75,size:.25,
      transparent:true,depthWrite:false,alphaTest:.02,toneMapped:false}));
    mesh.position.set(...position);
    mesh.frustumCulled=false;
    if (this.bursts.length>=24) dispose(this.bursts.shift().mesh);
    this.scene.add(mesh);
    this.bursts.push({mesh,directions,now});
  }

  update(now,positionOf) {
    for (const [id,state] of this.shields) {
      const {mesh,particles}=state;
      if (now>=state.ends) {
        dispose(mesh);
        this.shields.delete(id);
        continue;
      }
      const position=positionOf(id)??state.position;
      if (!position) continue;
      const age=(now-state.now)/1000;
      const points=mesh.geometry.attributes.position;
      for (const [index,{phase,height,radius}] of particles.entries()) {
        const angle=phase+age*2.7;
        points.setXYZ(index,position.x+Math.cos(angle)*radius,position.y+.22+((height+age*.42)%1)*1.44,
          position.z+Math.sin(angle)*radius);
      }
      points.needsUpdate=true;
      mesh.material.opacity=(.71+.28*Math.sin(age*15))*Math.min(1,(state.ends-now)/330);
    }
    for (const [id,state] of this.falls) {
      const {mesh,from,to,duration}=state;
      const elapsed=(now-state.now)/duration;
      if (elapsed>=1) {
        dispose(mesh);
        this.falls.delete(id);
      } else {
        mesh.position.y=from+(to-from)*Math.pow(Math.max(0,elapsed),1.65);
        if (state.fuse) mesh.material.color.setHex(Math.floor((now-state.now)/140)%2===0 ? 0xffffff : 0xf3dbba);
      }
    }
    this.bursts=this.bursts.filter(({mesh,directions,now:started})=>{
      const phase=(now-started)/700;
      if (phase>=1) {dispose(mesh);return false;}
      const points=mesh.geometry.attributes.position;
      for (const [index,[x,y,z]] of directions.entries()) {
        points.setXYZ(index,6*x*phase,6*y*phase-1.6*phase**2,6*z*phase);
      }
      points.needsUpdate=true;
      mesh.material.opacity=1-phase;
      return true;
    });
  }
}

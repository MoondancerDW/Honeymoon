import {readWorldBiomes} from '../world/biomes.mjs';
export {readWorldBiomes} from '../world/biomes.mjs';

const colors = [
  [0x8eb971,0x71a74d], [0x91bd59,0x77ab2f], [0xbfb755,0xaea42a], [0x8ab689,0x6da36b],
  [0x79c05a,0x59ae30], [0x82b593,0x63a277], [0x6ac44e,0x45b421], [0x8eb971,0x71a74d],
  [0xbfb755,0xaea42a], [0x8eb971,0x71a74d], [0x80b497,0x60a17b], [0x80b497,0x60a17b],
  [0x80b497,0x60a17b], [0x80b497,0x60a17b], [0x55c93f,0x2bbb0f], [0x55c93f,0x2bbb0f],
  [0x91bd59,0x77ab2f], [0xbfb755,0xaea42a], [0x79c05a,0x59ae30], [0x82b593,0x63a277],
  [0x8ab689,0x6da36b], [0x53ca37,0x29bc05], [0x53ca37,0x29bc05],
].map(([grass,leaves])=>Object.freeze({grass,leaves}));
const snowLine = 160;
const mountainBiomes = new Set([3,13,20]);
const defaultBiome = 4;
export const BIOME_PALETTE_SIZE = 128;

// These are the active My-Little-Ponyach-147f colormap pixels, addressed by
// the original biome temperature and rain values. The reference disables swamp blending.
export const biomeTint = biome => colors[biome & (BIOME_PALETTE_SIZE-1)] ?? colors[defaultBiome];
export const defaultGrassTint = biomeTint(defaultBiome).grass;

export function grassTintPalette() {
  const pixels=new Uint8Array(BIOME_PALETTE_SIZE*4);
  for (let id=0;id<BIOME_PALETTE_SIZE;id++) {
    const {grass}=biomeTint(id);
    pixels.set([grass>>16,grass>>8&255,grass&255,255],id*4);
  }
  return pixels;
}

export function terrainBiomePixels(climate,west,north,side,step) {
  const pixels=new Uint8Array(side**2);
  const center=Math.floor(step/2);
  for (let z=0;z<side;z++) for (let x=0;x<side;x++) {
    const biome=climate.biomeAt(west+x*step+center,north+z*step+center) ?? defaultBiome;
    pixels[x+z*side]=biome & (BIOME_PALETTE_SIZE-1);
  }
  return pixels;
}

export class Climate {
  constructor() { this.chunks = new Map(); this.columns = new Map(); }

  async load() {
    const full=await fetch('/generated/weather/biomes.bin',{priority:'low'});
    if (full.ok) this.full=readWorldBiomes(await full.arrayBuffer());
    else {
      const reply=await fetch('/generated/weather/biomes.json',{priority:'low'});
      if (!reply.ok) return false;
      this.chunks=readBiomes(await reply.json());
    }
    this.columns.clear();
    this.loaded=true;
    return true;
  }

  biomeAt(x,z) {
    x = Math.floor(x);
    z = Math.floor(z);
    if (this.full) return this.full(x,z);
    const chunk = this.chunks.get(`${x>>4}.${z>>4}`);
    const biome = typeof chunk === 'number' ? chunk : chunk?.[(z&15)*16+(x&15)];
    return biome === 255 ? undefined : biome;
  }

  snowAt(x,y,z) { return y>=snowLine || biomeSnow(this.biomeAt(x,z),y); }

  tintAt(x,z) { return biomeTint(this.biomeAt(x,z) ?? defaultBiome); }

  columnTints(cx,cz) {
    const key=`${cx}.${cz}`;
    if (!this.columns.has(key)) {
      const result=new Uint32Array(512);
      for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
        const {grass,leaves}=this.tintAt(cx*16+x,cz*16+z);
        const index=(z*16+x)*2;
        result[index]=grass;
        result[index+1]=leaves;
      }
      if (this.columns.size>=128) this.columns.delete(this.columns.keys().next().value);
      this.columns.set(key,result);
    }
    return this.columns.get(key);
  }
}

export function readBiomes({version,chunks}) {
  if (version !== 1 || !Array.isArray(chunks)) throw new Error('Invalid weather biome map');
  const biomes = new Map();
  for (const [x,z,data] of chunks) {
    if (!Number.isInteger(x) || !Number.isInteger(z)) throw new Error('Invalid biome chunk coordinates');
    const index = `${x}.${z}`;
    biomes.set(index,Number.isInteger(data) && data>=0 && data<255 ? data : readColumns(data));
  }
  return biomes;
}

function readColumns(data) {
  if (typeof data !== 'string') throw new Error('Invalid biome columns');
  const compressed = data.startsWith('r:');
  const bytes = Uint8Array.from(atob(compressed ? data.slice(2) : data),byte=>byte.charCodeAt(0));
  if (!compressed && bytes.length===256) return bytes;
  if (compressed && bytes.length%2===0) {
    const columns = new Uint8Array(256);
    let offset = 0;
    for (let i=0;i<bytes.length;i+=2) {
      const end = offset+bytes[i+1]+1;
      columns.fill(bytes[i],offset,end);
      offset=end;
    }
    if (offset===256) return columns;
  }
  throw new Error('Invalid biome columns');
}

export const biomeSnow = (biome,y) => y>=snowLine || mountainBiomes.has(biome&127);

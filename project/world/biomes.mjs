export function readWorldBiomes(buffer) {
  const view=new DataView(buffer);
  if (view.byteLength<16 || view.getUint32(0)!==0x4842494f) throw new Error('Invalid full-world biome map');
  const version=view.getUint16(4,true);
  if (version!==1 && version!==2) throw new Error('Unknown full-world biome map version');
  const x0=view.getInt16(6,true), z0=view.getInt16(8,true);
  const width=view.getUint16(10,true), depth=view.getUint16(12,true);
  const indexEnd=16+width*depth*4;
  if (!width || !depth || indexEnd>view.byteLength) throw new Error('Invalid full-world biome bounds');
  return (x,z)=>{
    const cx=(x>>4)-x0, cz=(z>>4)-z0;
    if (cx<0 || cz<0 || cx>=width || cz>=depth) return;
    const entry=view.getUint32(16+4*(cz*width+cx),true);
    if (!entry) return;
    if (!(entry&0x80000000)) return entry<=255 ? entry-1 : undefined;
    const offset=entry&0x7fffffff;
    if (offset<indexEnd || offset>=view.byteLength) return;
    const index=(z&15)*16+(x&15);
    const count=version===2 ? view.getUint8(offset) : 0;
    const palette=offset+(version===2 ? 1 : 0);
    let id;
    if (!count) {
      if (palette+256>view.byteLength) return;
      id=view.getUint8(palette+index);
    } else {
      const width=count<=2 ? 1 : count<=4 ? 2 : 4;
      if (count>16 || palette+count+32*width>view.byteLength) return;
      const bit=index*width;
      const color=(view.getUint8(palette+count+(bit>>3))>>(bit&7))&((1<<width)-1);
      if (color>=count) return;
      id=view.getUint8(palette+color);
    }
    return id===255 ? undefined : id;
  };
}

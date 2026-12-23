/** Survey stations ordered southwards, [centre x, z, bed elevation] in metres. */
export type RailProfile = [number,number,number][];

export function bedAt(profile:RailProfile,x:number,z:number,terrain:number,track=false) {
  for(let i=1;i<profile.length;i++) {
    const [ax,az,ah]=profile[i-1], [bx,bz,bh]=profile[i];
    if(z<az || z>bz) continue;
    const t=(z-az)/(bz-az);
    const offset=Math.abs(x-(ax+t*(bx-ax)));
    const weight=Math.min(1,(11-offset)/4,(z-profile[0][1])/25,(profile[profile.length-1][1]-z)/25);
    if(weight<=0) break;
    const level=ah+t*(bh-ah);
    return terrain+weight*((track ? level : Math.min(terrain,level))-terrain);
  }
  return terrain;
}

export function cutRailBed(profile:RailProfile,x:number,z:number,n:number,step:number,heights:Float32Array) {
  const span=(n-1)*step;
  if(!profile.length || z+span<profile[0][1] || z>profile[profile.length-1][1]) return;
  const xs=profile.map(p=>p[0]);
  const first=Math.max(0,Math.ceil((Math.min(...xs)-11-x)/step));
  const last=Math.min(n-1,Math.floor((Math.max(...xs)+11-x)/step));
  if(first>last) return;
  for(let j=0;j<n;j++) for(let i=first;i<=last;i++) {
    const k=j*n+i;
    heights[k]=bedAt(profile,x+i*step,z+j*step,heights[k]);
  }
}

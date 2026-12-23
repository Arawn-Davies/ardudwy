import * as T from "three";
import { onRoad, type RoadIndex } from "../world/roadIndex";
import { ROAD_LIFT } from "../world/roads";

/** Analytic contact shade for the two foreground subjects. No shadow map pass
 * or texture upload. The same local coordinates drive the native fragment shader. */
export const CONTACT_GLSL = `
float contactOpacity(vec2 p) {
  vec2 q = p * p;
  float r = dot(q, q);
  return (1.0 - smoothstep(0.11, 1.0, r)) * (1.0 - 0.36 * min(1.0, dot(q,q*0.85)));
}
`;

export function contactShade(parent:T.Object3D, vehicle:boolean) {
  const material = new T.MeshBasicMaterial({
    color:0x0c1016, transparent:true, depthWrite:false, polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  });
  material.userData.detailKind=8;
  material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 vFootprint;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n vFootprint=position.xz;");
    shader.fragmentShader="varying vec2 vFootprint;\n"+CONTACT_GLSL+shader.fragmentShader.replace(
      "#include <color_fragment>", "#include <color_fragment>\n diffuseColor.a*=contactOpacity(vFootprint);");
  };
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),material);
  mesh.name=vehicle?"carContact":"footContact";
  mesh.renderOrder=-1;
  mesh.visible=false;
  parent.add(mesh);
  return (subject:T.Object3D, floor:(x:number,z:number,y?:number)=>number, enabled:boolean, roads?:RoadIndex, scale?:T.Vector3)=>{
    mesh.visible=false;
    if(!enabled || !subject.visible) return;
    const {x,y,z}=subject.position;
    const ground=floor(x,z,y);
    const lift=Math.max(0,y-ground);
    if(!Number.isFinite(ground) || ground>y+.32 || lift>1.4) return;
    // Only adjust the visual root. Physics and save positions stay in terrain space.
    const offset=roads && onRoad(x,z,roads) ? ROAD_LIFT : 0;
    subject.position.y+=offset*Math.max(0,1-lift/.5);
    material.opacity=(vehicle ? .67 : .49)*Math.max(0,1-lift/1.4);
    mesh.position.set(x,ground+offset+.036,z);
    if(vehicle) {
      mesh.rotation.copy(subject.rotation);
      mesh.scale.set(1.13*(scale?.x??1),1,2.34*(scale?.z??1));
    } else {
      mesh.rotation.y=subject.rotation.y;
      mesh.scale.set(.42,1,.5);
    }
    mesh.visible=true;
  };
}

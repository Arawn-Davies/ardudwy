import * as T from "three";
import type { buildHumanFigure } from "./human";

// Follow the displacement that survived collision resolution,
// so pushing against a wall doesn't spin the legs in place.
export function createLocomotion(figure: ReturnType<typeof buildHumanFigure>) {
  const joint = (name: string) => figure.group.getObjectByName(name)!.parent!;
  const torso = joint("torso"), head = joint("head");
  const limbs = ["left","right"].map((side,i)=>({
    leg: joint(side+"Leg"), knee: joint(side+"Shin"), arm: joint(side+"Arm"),
    elbow: figure.group.getObjectByName(side+"Elbow")!,
    ankle: figure.group.getObjectByName(side+"Ankle")!, sign: i === 0 ? 1 : -1,
  }));
  const aside = new T.Vector3(), off = new T.Vector3();
  let lastVX=0, lastVZ=0;
  let hemSwing = 0, hemSpeed = 0;
  let previousDrop = 0, lift = 0, velocity = 0;
  let cycle = 0, weight = 0, run = 0, forward = 1, lateral = 0;
  let facing = 0, goal = 0, seen: number | undefined; // (facing and goal: round from the view)
  return (dx: number, dz: number, dt: number, pitch: number, aiming = false, view = 0) => {
    // Controls supply camera yaw each frame. Only the rendered skeleton
    // turns towards travel, leaving the camera and the next input stable.
    const distance = Math.hypot(dx,dz);
    // Looking round leaves you facing the way you were; setting off, you
    // turn to go where the view points.
    const turned = seen===undefined ? 0 : view-seen;
    seen = view;
    if (!aiming) { facing -= turned; goal -= turned; }
    if (!Number.isFinite(distance) || distance >= 3) {
      weight = run = cycle = facing = goal = 0;
    } else if (dt>0) {
      const speed = distance/dt;
      if (aiming) facing = goal = 0;
      else if (speed>0.01) goal = Math.atan2(-dx,-dz)-view;
      const delta = Math.atan2(Math.sin(goal-facing),Math.cos(goal-facing));
      const limit = dt*11;
      facing += T.MathUtils.clamp(delta*(1-Math.exp(-dt*21)),-limit,limit);
      const blend = 1-Math.exp(-dt*15);
      weight += (Math.min(1,speed/0.85)-weight)*blend;
      if (speed>0.01) {
        const yaw = view+facing;
        forward = (-Math.sin(yaw)*dx-Math.cos(yaw)*dz)/distance;
        lateral = (Math.cos(yaw)*dx-Math.sin(yaw)*dz)/distance;
        run += (T.MathUtils.smoothstep(speed,2.5,5.5)-run)*blend;
        // Cap cadence during sprints and speed boosts.
        cycle = (cycle+Math.min(1.95*dt,distance/(1.65+1.72*run)))%1;
      }
    }
    figure.group.rotation.y = view+facing;
    figure.animate(0,pitch,aiming);

    const phase = cycle*2*Math.PI;
    const stance = 0.46-0.23*run;
    const reach = (1.65+1.72*run)*stance*0.5;
    const sway = 0.022*Math.sin(phase)*weight;
    const drop = (0.059+0.045*Math.cos(phase*2)+0.018*run)*weight;
    // Follow vertical stride displacement with a damped spring, including the stop.
    if (dt > 0 && dt < 0.12 && distance < 3) {
      lift += (drop - previousDrop) * 0.28;
      const steps = Math.ceil(dt * 120), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        // The free edge trails the hips and settles when the player stops.
        hemSpeed += ((-sway*26 - hemSwing)*120 - hemSpeed*12)*h;
        hemSwing += hemSpeed*h;
        velocity -= (lift * 520 + velocity * 23) * h;
        lift += velocity * h;
      }
      lift = T.MathUtils.clamp(lift, -0.018, 0.018);
    } else if (dt > 0) lift = velocity = hemSwing = hemSpeed = 0;
    if (figure.group.userData.advanceHair && dt>0) {
      const yaw=view+facing, vx=dx/dt, vz=dz/dt;
      const ax=(lastVX-vx)/dt, az=(lastVZ-vz)/dt;
      const side=T.MathUtils.clamp(ax*Math.cos(yaw)-az*Math.sin(yaw),-4,4);
      const back=T.MathUtils.clamp(ax*Math.sin(yaw)+az*Math.cos(yaw),-4,4);
      figure.group.userData.advanceHair(distance < 3 ? dt : 1,
        sway*1.6 + side/42, weight*(0.012+0.038*run) + back/30);
      lastVX=distance<3 ? vx : 0;
      lastVZ=distance<3 ? vz : 0;
    }
    figure.group.userData.hemSwing = Math.abs(hemSwing)<0.002 ? 0 : T.MathUtils.clamp(hemSwing,-1,1);
    previousDrop = drop;
    figure.group.userData.chestLift = Math.abs(lift) < 0.00005 ? 0 : lift;
    if (weight<0.001) return;
    const swing = Math.sin(Math.PI*stance-phase)*weight;
    torso.position.y -= drop;
    torso.position.x += sway;
    torso.rotation.x = -weight*(0.028+0.1*run);
    torso.rotation.y = swing*forward*0.095;
    head.position.y -= drop*0.85;
    head.position.x += sway*0.65;
    head.position.z += torso.rotation.x*0.52;
    // Head leads the shoulders during a change of direction.
    head.rotation.y = 0.26*Math.sin(goal-facing);
    torso.rotation.y += head.rotation.y*0.48;
    for (const {leg,knee,ankle,arm,elbow,sign} of limbs) {
      const t = (cycle+(sign>0?0:0.5))%1;
      const recovery = Math.max(0,(t-stance)/(1-stance));
      // Travel backwards at ground speed during contact, then clear the
      // surface and bring the foot through to the next heel strike.
      // Match ground velocity on either side of toe-off and heel strike.
      const travel = (1.65+1.72*run)*(1-stance);
      const through = -Math.cos(recovery*Math.PI)*reach
        -travel*recovery*(1-recovery)*(1-2*recovery);
      const along = weight*(t<stance ? reach*(1-2*t/stance) : through);
      const lift = weight*(0.105+0.2*run)*Math.sin(recovery*Math.PI)**2;
      leg.position.y -= drop;
      leg.position.x += sway;
      const side = lateral*along*0.66-sway;
      // The foot rolls off its toes at the limit of the leg's reach.
      const vertical = Math.min(0.80-drop-lift,Math.sqrt(Math.max(0.01,
        0.8**2-side**2-(forward*along)**2)));
      // Two-bone solve from the hip to the ankle. The shoe rotates
      // separately so its sole stays level while the knee flexes.
      leg.rotation.order = "ZXY";
      aside.set(knee.position.x,0,knee.position.z);
      off.set(0,0,0);
      let bend = 0;
      // (a fitted body's knee isn't quite under its hip: what that moves the ankle by as the leg turns is taken off, a
      // tenth of it left each time round)
      for (let k=0;k<(aside.lengthSq()>1e-8 ? 5 : 1);k++) {
        const x = side-off.x, y = vertical+off.y, z = forward*along+off.z, down = Math.hypot(y,x);
        const d = T.MathUtils.clamp(Math.hypot(down,z),0.101,0.8);
        bend = Math.acos(T.MathUtils.clamp((d*d-0.45**2-0.35**2)/(2*0.45*0.35),-1,1));
        leg.rotation.z = Math.atan2(x,y);
        leg.rotation.x = Math.atan2(z,down)+Math.atan2(0.35*Math.sin(bend),0.45+0.35*Math.cos(bend));
        off.copy(aside).applyEuler(leg.rotation).sub(aside);
      }
      knee.rotation.x = -bend;
      ankle.rotation.x = bend-leg.rotation.x-lift*1.2;
      ankle.rotation.z = -leg.rotation.z;
      arm.position.y -= drop;
      arm.position.x += sway;
      arm.position.z += torso.rotation.x*0.54 + sign*torso.rotation.y*0.18;
      if (arm.rotation.x===0) {
        const pump = -sign*forward*swing;
        const flex = weight*(0.27+0.96*run)+pump*(0.11+0.17*run);
        arm.rotation.x = pump*(0.39+0.35*run)-flex*0.47;
        arm.rotation.z = -sign*weight*(0.042+0.055*run);
        arm.rotation.y = -sign*weight*(0.07+0.12*run);
        elbow.rotation.x = flex;
      }
    }
  };
}

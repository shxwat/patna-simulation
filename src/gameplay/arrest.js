import * as THREE from 'three';
import { A } from '../core/assets.js';
import { groundShoes } from '../people/shoe-contact.js';
import { Avatar } from '../people/people.js';
import { surrender, SURRENDER_SECONDS } from '../people/surrender.js';

const {smoothstep, damp, lerp} = THREE.MathUtils;
const grip = new THREE.Vector3(), hip = new THREE.Vector3();
const joint = new THREE.Vector3(), shoe = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0,1,0);
const tilt = new THREE.Quaternion(), above = new THREE.Quaternion(), held = new THREE.Quaternion();
const legs = [0,1].map(() => [0,1,2,3].map(() => new THREE.Quaternion()));
function beside(v, x, z) {
  const c=Math.cos(v.yaw), s=Math.sin(v.yaw);
  return { x:v.x+c*x+s*z, z:v.z-s*x+c*z, y:v.y };
}

// One arresting officer per chase. Keep the rig for subsequent stops.
export class Arrest {
  constructor(scene, interactions) {
    this.scene=scene;
    this.jobs=interactions;
    this.walker=interactions.walker;
  }

  preload() {
    return this.loading ||= import('../people/ragdoll.js').then(module=>this.physics=module)
      .catch(error=>{ this.loading=null; console.warn('Using assisted surrender',error); });
  }

  reset() {
    this.fall=null;
    this.physical=this.landed=false;
    this.zone?.door?.release(this);
    if (this.patrolDoor) {
      this.patrolDoor.request(this,false);
      this.patrolDoor.step(1);
      this.patrolDoor.release(this);
      this.patrolDoor=null;
    }
    if (this.source?.seat) this.source.seat.visible=true;
    if (this.source?.av) this.source.av.root.visible=true;
    if (this.officer) this.officer.root.visible=false;
    this.source=this.zone=this.car=this.path=null;
    this.elapsed=this.reach=this.exitTime=this.blocked=0;
    this.pulled=false;
    this.trail=this.home=null;
    this.returning=false; this.boarding=0;
    this.wind=1; this.stuck=0;
    this.stance=null;
  }

  // The officer stands in the street: past the climb out of the patrol, or a post's own.
  get out() { return !!this.source && (!this.source.model || this.elapsed>=this.exitEnd); }
  get exitEnd() { return (this.patrolDoor ? .48 : 0)+.74; }

  // Whoever is out in the street stays there. The suspect gets on a scooter, off it or drives a little: from where the
  // officer stands they turn to that, instead of being put back into the patrol and climbing out of it again.
  retarget(car) {
    this.zone?.door?.release(this);
    this.zone=this.path=null;
    this.car=car;
    this.reach=this.blocked=0;
    this.returning=false; this.boarding=0;
    if (!car) return true;
    const pos=this.officer.root.position;
    for (const side of [-1,1]) {
      const zone=this.jobs.access(car,side,true,car);
      if (!zone || zone.door?.owner) continue;
      const path=this.jobs.route(car,zone.stand,{x:pos.x,y:pos.y,z:pos.z,r:.29},this.source.model ? this.source : null);
      if (!path) continue;
      this.zone=zone; this.path=path;
      return true;
    }
    this.retry=.4;
    return false;
  }

  // Beside the suspect while there is nothing to lay hands on: they are getting on or off, or lie under their bike.
  attend(dt, target) {
    const pos=this.officer.root.position, d=Math.hypot(pos.x-target.x,pos.z-target.z);
    this.shutDoor(dt);
    const goal=this.jobs.busyAt(pos,target) && this.aside(pos,target) || target;
    this.pose(dt,goal,target,Math.min(3.8,Math.max(0,d-2)/Math.max(dt,1e-4)),d<2.6);
    this.crumb();
    return false;
  }

  shutDoor(dt) {
    const door=this.patrolDoor;
    if (door && !this.boarding) { door.request(this,false); door.step(dt); }
  }

  // The way out, to walk back along: never through a wall.
  crumb() {
    const pos=this.officer.root.position, home=this.home ||= [], last=home.at(-1);
    if (!last || Math.hypot(last.x-pos.x,last.z-pos.z)>1) home.push({x:pos.x,y:pos.y,z:pos.z});
  }

  // Called off: back to the patrol or the post on foot, in at the door, and only then is the officer gone.
  recall(dt, far) {
    const source=this.source;
    if (!source) return;
    if (far || !this.officer?.root.visible) { this.reset(); return; }
    if (!this.returning) {
      this.zone?.door?.release(this);
      this.zone=this.path=this.car=this.trail=null;
      this.reach=this.grab=this.blocked=0;
      this.fall=null; this.physical=this.landed=this.pulled=false;
      this.returning=true; this.boarding=0;
      this.lookout=0;
    }
    if (!this.out) { this.elapsed+=dt; this.climbOut(dt,this.officer.root.position); return; }
    const pos=this.officer.root.position;
    // Their car is burnt out: they stay by it.
    if (source.condition?.health===0) { this.shutDoor(dt); this.pose(dt,pos,source,0); return; }
    const seat=source.model ? beside(source,this.exitSide*(source.dims.W/2+.52),0) : source;
    if (this.boarding) { this.climbIn(dt,seat); return; }
    this.shutDoor(dt);
    const home=this.home ||= [];
    this.lookout-=dt;
    if (this.lookout<=0) { this.lookout=.4; if (home.length && this.jobs.lineClear(pos,seat)) home.length=0; }
    while (home.length && Math.hypot(home.at(-1).x-pos.x,home.at(-1).z-pos.z)<.8) home.pop();
    const next=home.at(-1) || seat, left=Math.hypot(seat.x-pos.x,seat.z-pos.z);
    const busy=left>1.2 && this.blocked<6 && this.jobs.busyAt(pos,next), goal=busy && this.aside(pos,next) || next;
    this.blocked+=busy ? dt : 0;
    this.pose(dt,goal,next,busy && goal===next ? 0 : Math.min(4.2,.7+2.4*left));
    if (Math.hypot(seat.x-pos.x,seat.z-pos.z)>.12) return;
    if (source.model) this.boarding=1e-4; else this.reset();
  }

  climbOut(dt, look) {
    const door=this.patrolDoor, delay=door ? .48 : 0;
    door?.step(dt);
    this.seatMove(dt,smoothstep(this.elapsed-delay,.06,.73),look);
  }

  climbIn(dt, seat) {
    const door=this.patrolDoor;
    this.boarding+=dt;
    door?.request(this,this.boarding<1.15);
    door?.step(dt);
    const delay=door ? .5 : 0;
    this.seatMove(dt,1-smoothstep(this.boarding-delay,0,.7),seat);
    if (this.boarding>delay+.7 && (!door || !door.angle)) this.reset();
    else if (this.boarding>4) this.reset();
  }

  // Between the driver's seat (0) and standing beside the patrol (1).
  seatMove(dt, u, look) {
    const source=this.source, exit=beside(source,this.exitSide*(source.dims.W/2+.52),0);
    this.pose(dt,exit,look,0);
    const seat=source.seat?.getWorldPosition(grip);
    if (!seat) return;
    const av=this.officer;
    exit.y=this.jobs.world.heightAt(exit.x,exit.z,source.y);
    av.root.position.lerpVectors(seat,exit,u);
    av.root.rotation.y=source.yaw+this.exitSide*u*Math.PI*.45;
    av.bones.Hips.getWorldPosition(hip);
    seat.lerp(hip,u);
    av.seatPose('car',1-u,seat,.32*Math.sin(u*Math.PI),0,0,1);
  }

  begin(source, car) {
    const tpl=A.templates.find(t=>t.checkpoint) || A.templates.find(t=>t.role==='police') || A.people[0];
    let origin;
    for (const exit of source.model ? [-1,1] : [0]) {
      const start=exit ? beside(source,exit*(source.dims.W/2+.52),0) : source;
      if (exit && !this.jobs.pointClear(source,start.x,start.z,.29,.2)) continue;
      if (car) {
        for (const side of [-1,1]) {
          const zone=this.jobs.access(car,side,true,car);
          if (!zone || zone.door?.owner) continue;
          const path=this.jobs.route(car,zone.stand,{...start,r:.29},source.model ? source : null);
          if (!path) continue;
          this.zone=zone;
          this.path=path;
          break;
        }
        if (!this.zone) continue;
      }
      origin=start;
      this.exitSide=exit;
      break;
    }
    if (!origin) return false;
    if (!this.officer) {
      const av=this.officer=new Avatar(tpl);
      av.shadow(true);
      for (const m of av.adultNear || []) m.visible=true;
      for (const m of av.adultCompact || []) m.visible=false;
      this.scene.add(av.root);
    }
    if (source.model) {
      this.patrolDoor=source.model.getDoor(this.exitSide);
      this.patrolDoor?.request(this,true);
    }
    this.baseY=origin.y;
    this.source=source;
    this.car=car;
    this.elapsed=this.reach=this.exitTime=this.blocked=0;
    this.officer.root.position.set(origin.x,origin.y,origin.z);
    this.officer.root.rotation.set(0,source.yaw || 0,0,'YXZ');
    return true;
  }

  pose(dt, goal, look, speed, faceTarget = false) {
    const av=this.officer, root=av.root, pos=root.position;
    if (this.source.av) this.source.av.root.visible=false;
    if (this.source.seat) this.source.seat.visible=false;
    root.visible=true;
    const dx=goal.x-pos.x, dz=goal.z-pos.z, distance=Math.hypot(dx,dz);
    const step=Math.min(distance,speed*dt);
    if (step>0) { pos.x+=dx*step/distance; pos.z+=dz*step/distance; }
    const facing=!faceTarget && distance>.18 ? goal : look;
    const angle=Math.atan2(facing.x-pos.x,facing.z-pos.z)-root.rotation.y;
    root.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-dt*14));
    const surface=this.jobs.world.walkAt || this.jobs.world.heightAt;
    this.baseY=damp(this.baseY ?? pos.y,surface(pos.x,pos.z,goal.y),16,dt);
    pos.y=this.baseY;
    av.move(step/dt,dt,'idle','walk',0,{standing:!step});
    groundShoes(av,this.jobs.world,goal.y);
    return distance-step;
  }

  // Raise a stop signal in the direction of the suspect. Blend it out
  // before reaching for a handle so the two IK targets never compete.
  signalStop(target, distance) {
    const sinceExit=this.elapsed-(this.source.model ? 1.22 : 0);
    const weight=smoothstep(sinceExit,0,.26)*(1-smoothstep(sinceExit,.72,1.2))*
      smoothstep(distance,1.25,2.3);
    if (!weight) return;
    const av=this.officer, pos=av.root.position;
    const dx=target.x-pos.x, dz=target.z-pos.z, len=Math.hypot(dx,dz) || 1;
    grip.set(pos.x+(.48*dx-.20*dz)/len,pos.y+1.58,pos.z+(.48*dz+.20*dx)/len);
    av.handTo('Right',grip,weight);
  }

  chaseGap(target) {
    const pos=this.officer.root.position;
    return Math.hypot(pos.x-target.x,pos.z-target.z);
  }

  // After a runner, along the way they themselves took, so never through a wall. The officer is a shade quicker
  // than a sprint to begin with and tires: a good start or a long chase gets away. True on laying hands on them.
  pursue(dt, target) {
    this.elapsed+=dt;
    const pos=this.officer.root.position, trail=this.trail ||= [], last=trail.at(-1);
    if (!last || Math.hypot(last.x-target.x,last.z-target.z)>.8) trail.push({x:target.x,y:target.y,z:target.z});
    if (!this.out) { this.climbOut(dt,target); return false; }
    this.returning=false;
    this.boarding=0;
    this.shutDoor(dt);
    this.crumb();
    while (trail.length>1 && Math.hypot(trail[0].x-pos.x,trail[0].z-pos.z)<.7) trail.shift();
    // Cut the corner when the way is open.
    this.lookout=(this.lookout || 0)-dt;
    if (this.lookout<=0 && trail.length>2) {
      this.lookout=.3;
      if (this.jobs.lineClear(pos,target)) trail.splice(0,trail.length-1);
    }
    const d=Math.hypot(pos.x-target.x,pos.z-target.z), busy=this.jobs.busyAt(pos,trail[0]);
    const goal=busy && this.aside(pos,trail[0]) || trail[0];
    this.wind=Math.max(0,(this.wind ?? 1)-dt/14);
    const pace=busy && goal===trail[0] ? 0 : 3.9+1.55*Math.min(1,this.wind*2);
    const x=pos.x, z=pos.z, level=Math.abs(pos.y-target.y)<1.6;
    this.pose(dt,goal,target,d<1.05 ? 0 : pace);
    this.signalStop(target,d);
    // On a roof, up a tower or behind a fence: after a while the officer gives up on this way.
    this.stuck=(d<1.25 && level) || Math.hypot(pos.x-x,pos.z-z)>.5*dt ? Math.max(0,(this.stuck || 0)-dt*2) : (this.stuck || 0)+dt;
    if (this.stuck>9) return 'lost';
    if (this.elapsed>(this.shoutAt || 0)) {
      this.shoutAt=this.elapsed+4.5;
      const { street }=this.jobs.crowd;
      const who=this.voice ||= {tpl:0};
      who.x=pos.x; who.y=pos.y; who.z=pos.z;
      street?.say(who,'cop',1,true);
    }
    this.grab=d<1.25 && level ? (this.grab || 0)+dt : 0;
    return this.grab>.22;
  }

  // A vehicle in the way, often their own: along its side, keeping to the side once chosen.
  aside(pos, goal) {
    const way=Math.atan2(goal.x-pos.x,goal.z-pos.z), at=this.detour ||= {x:0,y:0,z:0};
    this.hand ||= 1;
    for (let k=0;k<6;k++) {
      const turn=(.6+.55*(k>>1))*(k%2 ? -this.hand : this.hand);
      at.x=pos.x+Math.sin(way+turn); at.y=pos.y; at.z=pos.z+Math.cos(way+turn);
      if (this.jobs.busyAt(pos,at) || !this.jobs.lineClear(pos,at)) continue;
      if (k%2) this.hand=-this.hand;
      return at;
    }
    return null;
  }

  approach(dt, source, target, driving, citation=false) {
    const car=driving ? target : null;
    // Out already, for this one or for another patrol's: the same officer goes on from where they are.
    if (this.source && this.source!==source) {
      if (this.out) source=this.source; else this.reset();
    }
    const out=this.out;
    this.trail=null; this.grab=0;
    if (this.jobs.active || car?.rigid && (car.rigid.up<.6 || car.rigid.airTime>.1) || car && Math.abs(car.lean || 0)>.65) {
      if (out) { this.returning=false; this.boarding=0; return this.attend(dt,target); }
      if (this.source) { this.elapsed+=dt; this.climbOut(dt,target); }
      return false;
    }
    if (!this.source && (source.model && source.speed>.65 || !this.begin(source,car))) return false;
    this.elapsed+=dt;
    if (!this.out) { this.climbOut(dt,target); return false; }
    if (this.returning || this.car!==car || car && !this.path) {
      this.retry=(this.retry || 0)-dt;
      if (this.returning || this.car!==car || this.retry<=0) this.retarget(car);
      if (car && !this.path) return this.attend(dt,target);
    }
    this.shutDoor(dt);
    this.crumb();
    const pos=this.officer.root.position;
    if (!car) {
      const d=Math.hypot(pos.x-target.x,pos.z-target.z);
      // Round their own vehicle and any other that stands between, not through it.
      const busy=this.jobs.busyAt(pos,target) && this.blocked<6, goal=busy && this.aside(pos,target) || target;
      this.blocked+=busy ? dt : 0;
      this.pose(dt,goal,target,busy && goal===target ? 0 : Math.min(3.8,Math.max(0,d-1.25)/dt));
      this.signalStop(target,d);
      return d<1.6 && this.elapsed>.85;
    }
    const {door,side}=this.zone, next=this.path[0];
    const goal=beside(car,next.x,next.z);
    const finalLeg=this.path.length===1;
    const left=Math.hypot(goal.x-pos.x,goal.z-pos.z);
    const distance=this.pose(dt,goal,car,finalLeg ? Math.min(4.4,.65+2.6*left) : 4.4);
    if (!citation) this.signalStop(car,finalLeg ? distance : Math.hypot(car.x-pos.x,car.z-pos.z));
    if (distance>.09) { this.reach=0; return false; }
    if (this.path.length>1) { this.path.shift(); return false; }
    this.reach+=dt;
    if (citation || !door) return this.reach>.4;
    door.grip(grip);
    // Release the handle before the officer steps behind the open door.
    const hold = smoothstep(this.reach, 0, .32) * (1 - smoothstep(door.angle, .36, .94));
    this.officer.handTo(side<0?'Right':'Left',grip,hold);
    if (this.reach<.32 || !door.request(this,true)) return false;
    if (!door.angle) this.jobs.sound('hinge',goal.x,goal.y+.75,goal.z);
    if (!door.step(dt,a=>this.jobs.sweepClear(car,door,a))) {
      // Wait out passing traffic. If blocked, walk around the car
      // from our actual position rather than replaying the patrol exit.
      this.blocked+=dt;
      if (this.blocked>=.5) {
        this.blocked=0;
        const alternate=this.jobs.access(car,-side,true,car);
        const path=alternate && !alternate.door?.owner &&
          this.jobs.route(car,alternate.stand,{x:pos.x,y:pos.y,z:pos.z,r:.29},source.model ? source : null);
        if (path) {
          door.release(this);
          this.zone=alternate;
          this.path=path;
          this.reach=0;
        }
      }
      return false;
    }
    this.blocked=0;
    if (door.state!=='open') return false;
    door.release(this);
    return true;
  }

  detain(police) {
    const car=this.car;
    this.pulled=!!this.zone?.door && (police.peak>=3 || police.reason==='Patrol collision');
    if (car) {
      car.speed=car.vx=car.vz=car.spin=car.yawRate=0;
      if (this.pulled) {
        const {stand,side}=this.zone;
        const landing=beside(car,stand.x+side*.47,stand.z-.18);
        if (this.jobs.pointClear(car,landing.x,landing.z,.42,.2,true)) {
          stand.x+=side*.47;
          stand.z-=.18;
        } else this.pulled=false;
      }
      this.jobs.start({kind:'own',v:car},true,this.zone);
      if (this.jobs.active) this.jobs.active.pulled=this.pulled;
    }
    this.physical=this.pulled && !!this.physics;
    police.releaseAt=police.time+SURRENDER_SECONDS+(this.physical ? this.physics.FALL_SECONDS : 0);
  }

  update(dt,police,driving) {
    const w=this.walker, j=this.jobs.active;
    const remaining=police.releaseAt-police.time;
    if (driving && j?.arrest) {
      police.releaseAt+=dt;
      this.exitTime+=dt;
      const {stand,side}=this.zone;
      // Stay beside the sill while the driver turns. Step back with the
      // driver, facing their shoulder rather than walking away from them.
      if (this.pulled) {
        // On a high cab, wait for the descending elbow to reach street height.
        const highCab = this.car.type === 'bus' || this.car.type === 'truck';
        const step = 1 - smoothstep(j.progress, .01, highCab ? .23 : .37);
        const goal = beside(this.car, stand.x + side * (-.54 + .48 * step), stand.z - .25 - .71 * step);
        const look = w.av.bones.Hips.getWorldPosition(hip);
        this.pose(dt,goal,look,2.8,true);

        const lean = smoothstep(this.exitTime,0,.32) * smoothstep(j.progress,.07,.4);
        this.officer.bones.Spine?.rotateX(.43 * lean);
        this.officer.bones.Spine1?.rotateX(.21 * lean);
        const hand = side < 0 ? 'Right' : 'Left';
        const arm = w.av.bones[hand + (highCab ? 'ForeArm' : 'Arm')];
        if (arm) {
          arm.getWorldPosition(grip);
          const shoulder = this.officer.bones[hand+'Arm'].getWorldPosition(hip);
          // Stop the wrist at the sleeve surface rather than the bone centre.
          const distance = shoulder.distanceTo(grip);
          grip.lerp(shoulder, .085 / Math.max(.085, distance));
          const contact = 1 - smoothstep(distance, .72, 1.02);
          this.officer.handTo(hand, grip, contact * smoothstep(this.exitTime,0,.28) * smoothstep(j.progress,.01,highCab ? .07 : .15));
        }
      } else this.pose(dt,beside(this.car,stand.x+side*.55,stand.z-.96),w,2);
      return;
    }
    if (driving) return;
    // Pulled out half way they were still at the height of the sill, and knelt there in the air.
    if (!this.fall) {
      const floor=(this.jobs.world.walkAt || this.jobs.world.heightAt)(w.x,w.z,w.y);
      w.y=this.physical || w.y<floor ? floor : Math.max(floor,w.y-dt*2.6);
    }
    const door=this.zone?.door;
    if (door && remaining<2.3 && door.angle>0 && door.request(this,false)) {
      if (!door.step(dt,a=>this.jobs.sweepClear(this.car,door,a))) door.release(this);
      if (!door.angle) {
        this.jobs.sound('close',w.x,w.y+.7,w.z);
        door.release(this);
      }
    }
    const pos=this.officer.root.position;
    let down=1;
    this.pose(dt,pos,w,0);
    if (this.physical) {
      const {Ragdoll,FALL_SECONDS,RECOVERY_SECONDS}=this.physics;
      if (!this.fall) this.fall=new Ragdoll(w,this.jobs,this.car,this.zone.side,pos);
      const fall=this.fall;
      fall.advance(dt);
      if (!this.landed && fall.landed) {
        this.jobs.sound('land',w.x,w.y,w.z);
        this.landed=true;
      }
      if (fall.time>FALL_SECONDS) surrender(w,dt,remaining,true);
      fall.pose(w);
      if (fall.time>=FALL_SECONDS+RECOVERY_SECONDS) {
        this.physical=false;
        this.fall=null;
      }
    } else {
      surrender(w,dt,remaining,this.pulled);
      down=smoothstep(SURRENDER_SECONDS-remaining,.38,1.32)*smoothstep(remaining,.28,1.12);
      // someone thrown down is on both knees at once and only gets up like this
      if (!this.pulled || remaining<1.2) this.kneel(w,this.pulled ? smoothstep(remaining,.28,1.12) : down);
    }
    // Correct standing shoes at the root. Rotating a straight shin
    // for a small sole gap kicks the ankle forward at handoff.
    const folded=this.physical ? 1 : smoothstep(SURRENDER_SECONDS-remaining,this.pulled ? 0 : .38,this.pulled ? .46 : 1.32)
      *smoothstep(remaining,.28,1.12);
    groundShoes(w.av,this.jobs.world,w.y,folded);
    if (!down) this.stance=this.standing(w.av,w.y);
  }

  // Where the hips and feet are while he still stands.
  standing(av,floor) {
    const [l,r]=av.feet;
    if (!l.thigh || !r.thigh || !l.ankle || !r.ankle) return null;
    av.root.updateMatrixWorld(true);
    const height=(l.thigh.getWorldPosition(joint).y+r.thigh.getWorldPosition(shoe).y)/2-floor;
    return {height,feet:av.feet.map(f=>{ f.ankle.getWorldPosition(joint); return {x:joint.x,z:joint.z}; })};
  }

  // Onto the knees one leg after the other, and up again the same way: the right foot goes back and its knee comes
  // down while the left one carries him, then the left follows. With both shins folding at once he hung on his toes.
  kneel(w,k) {
    const av=w.av, {root,feet}=av, whole=smoothstep(k,0,.08)*(1-smoothstep(k,.95,1));
    if (!whole || !av.sole || feet.some(f=>!f.thigh || !f.shin || !f.ankle || !f.toe)) return;
    const s=Math.sin(w.yaw), c=Math.cos(w.yaw);
    root.updateMatrixWorld(true);
    feet.forEach((f,i)=>[f.thigh,f.shin,f.ankle,f.toe].forEach((bone,n)=>legs[i][n].copy(bone.quaternion)));
    const thigh=feet[0].thigh.getWorldPosition(joint).distanceTo(feet[0].shin.getWorldPosition(shoe));
    const shin=shoe.distanceTo(feet[0].ankle.getWorldPosition(hip));
    const now=(joint.y+feet[1].thigh.getWorldPosition(shoe).y)/2-w.y;
    const height=lerp(this.stance?.height ?? (thigh+shin)*.985+.09,.085+thigh*.912,smoothstep(k,.10,.78));
    root.position.y+=(height-now)*whole;
    root.updateMatrixWorld(true);
    side.set(c,0,-s);
    feet.forEach((f,i)=>{
      const back=i ? smoothstep(k,.02,.44) : smoothstep(k,.48,.94);
      f.thigh.getWorldPosition(joint);
      const from=this.stance?.feet[i] ?? joint, reach=thigh*.41-shin;
      const x=lerp(from.x,joint.x+s*reach,back), z=lerp(from.z,joint.z+c*reach,back);
      const floor=this.jobs.footing(x,z,w.y);
      let y=floor+.11;
      for (let pass=0;pass<3;pass++) {
        av.footTo(i,hip.set(x,y,z));
        av.levelShoe(f,1);
        f.ankle.getWorldPosition(joint); f.toe.getWorldPosition(shoe);
        // Levelling a shoe that was rolled over leaves it turned any way: point it ahead again.
        const off=w.yaw+(i ? -.12 : .12)-Math.atan2(shoe.x-joint.x,shoe.z-joint.z);
        f.ankle.getWorldQuaternion(held).premultiply(tilt.setFromAxisAngle(up,off));
        f.ankle.parent.getWorldQuaternion(above);
        f.ankle.quaternion.copy(above.invert().multiply(held));
        f.ankle.updateMatrixWorld(true);
        // from flat on the sole to the instep on the road, toes behind him
        const drop=Math.asin(Math.min(1,Math.max(0,(joint.y-shoe.y)/joint.distanceTo(shoe))));
        tilt.setFromAxisAngle(side,(Math.PI-.245-drop)*back);
        f.ankle.getWorldQuaternion(held).premultiply(tilt);
        f.ankle.parent.getWorldQuaternion(above);
        f.ankle.quaternion.copy(above.invert().multiply(held));
        f.ankle.updateMatrixWorld(true);
        const low=Math.min(av.soleY(i),f.toe.getWorldPosition(shoe).y-.055*back,joint.y-.11*back);
        const gap=floor+.004+.035*Math.sin(Math.PI*back)-low;
        if (Math.abs(gap)<.003) break;
        y+=gap;
      }
      if (whole<1) {
        [f.thigh,f.shin,f.ankle,f.toe].forEach((bone,n)=>bone.quaternion.slerp(legs[i][n],1-whole));
        f.thigh.updateMatrixWorld(true);
      }
    });
  }
}

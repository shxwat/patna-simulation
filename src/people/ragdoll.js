// A short-lived rigid body world in metres, local to the landing spot.
// No physics world, broadphase or skinning callbacks during normal driving.
import * as THREE from 'three';
import { oimo } from '../../lib/oimo-1.2.2.js';
import { vehicleBox, circleOBB } from '../core/collision.js';
import { wallsBy } from './lying.js';

const {Vec3, Quat}=oimo.common;
const {RigidBody, RigidBodyConfig, RigidBodyType, ShapeConfig, Shape}=oimo.dynamics.rigidbody;
const {BoxGeometry, CapsuleGeometry, SphereGeometry}=oimo.collision.geometry;
const {RagdollJointConfig,RagdollJoint,RevoluteJointConfig,RevoluteJoint}=oimo.dynamics.constraint.joint;
const vec=p=>new Vec3(p.x,p.y,p.z);
const up=new THREE.Vector3(0,1,0), temp=new THREE.Vector3(), hit={};
const q=new THREE.Quaternion(), parent=new THREE.Quaternion();
const position=new Vec3(), orientation=new Quat(), current=new THREE.Vector3();
const {smoothstep,clamp}=THREE.MathUtils;
const STEP=1/120;
export const FALL_SECONDS=1.05, RECOVERY_SECONDS=.92;

// From the fallen pose to the animated one, always round the same side. The shortest way changes sides when the two
// poses pass half a turn from each other, and the foot at the end of that leg would leap across.
const flip=(r)=>r.set(-r.x,-r.y,-r.z,-r.w);
function turnTo(segment,k) {
  const to=segment.animated, from=segment.bone.quaternion, was=segment.turn;
  if (was) {
    if (from.dot(was.from)<0) flip(from);
    if (to.dot(was.to)<0) flip(to);
    was.from.copy(from); was.to.copy(to);
  } else {
    if (from.dot(to)<0) flip(to);
    segment.turn={from:from.clone(),to:to.clone()};
  }
  const angle=Math.acos(clamp(from.dot(to),-1,1)), sin=Math.sin(angle);
  if (sin<1e-4) { if (angle<1) from.copy(to); return; }
  const u=Math.sin((1-k)*angle)/sin, w=Math.sin(k*angle)/sin;
  from.set(from.x*u+to.x*w,from.y*u+to.y*w,from.z*u+to.z*w,from.w*u+to.w*w).normalize();
}

// The hips of somebody who turns onto their back: they roll about the length of the body. The shortest way from face down
// to face up is as likely to go over the head.
const spine=new THREE.Vector3(), aim=new THREE.Vector3(), swing=new THREE.Quaternion(), rest=new THREE.Quaternion();
// They come down flat first (`flat`), and then roll over (`k`).
function rollTo(segment,k,flat) {
  const from=segment.bone.quaternion, to=segment.animated, along=spine.copy(segment.spine).normalize();
  aim.copy(along).applyQuaternion(to); along.applyQuaternion(from);
  swing.setFromUnitVectors(along,aim);
  rest.copy(swing).multiply(from).invert().premultiply(to);   // what is left is a turn about `aim`
  let angle=2*Math.atan2(rest.x*aim.x+rest.y*aim.y+rest.z*aim.z,rest.w);
  const was=segment.roll ?? 0;
  while (angle-was>Math.PI) angle-=2*Math.PI;
  while (angle-was<-Math.PI) angle+=2*Math.PI;
  segment.roll=angle;
  from.premultiply(rest.identity().slerp(swing,flat));
  aim.copy(segment.spine).normalize().applyQuaternion(from);
  from.premultiply(rest.setFromAxisAngle(aim,angle*k)).normalize();
}

// How far the joints go, radians: sideways, forwards and back, twist, and where forwards and back has its middle
// (standing straight is 0, forwards is negative). Knees and elbows are hinges: from, to.
const LIMITS={chest:[.54,.32,.4],head:[.59,.47,.72],arm:[1.48,1.1,.65],elbow:[-2.28,.025],hand:[.46,.32,.32],
  thigh:[.63,1.12,.38],knee:[-.14,2.35],foot:[.54,.33,.23]};
const LOOSE={...LIMITS,chest:[.5,.5,.4,-.18],arm:[1.48,1.45,.8,-.55],thigh:[.72,1.2,.45,-.8]};   // somebody who was sitting

class Figure {
  begin(x,y,z,wet) {
    this.origin=new THREE.Vector3(x,y,z);
    this.time=this.accumulator=0;
    this.world=new oimo.dynamics.World(2,new Vec3(0,-9.81,0));
    this.world.setNumVelocityIterations(12);
    this.world.setNumPositionIterations(5);
    this.segments=[];
    this.landed=false;
    this.friction=.82-.36*clamp(wet || 0,0,1);
    this.foot=new THREE.Vector3();   // a point of the ground, from the origin
  }

  // The bodies and joints of a standing person, from the pose the skeleton is in.
  assemble(bones,yaw,L) {
    const at=name=>bones[name].getWorldPosition(new THREE.Vector3()).sub(this.origin);
    const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const part=(name,end,r,mass,base,limits)=>{
      const a=at(name), b=typeof end==='string'?at(end):end;
      const mid=a.clone().lerp(b,.5), axis=b.clone().sub(a).normalize();
      const rot=new THREE.Quaternion().setFromUnitVectors(up,axis);
      const half=Math.max(0,a.distanceTo(b)*.5-r*.7);
      const shape=half ? new CapsuleGeometry(r,half) : new SphereGeometry(r);
      const body=this.body(shape,mid,rot,mass/(Math.PI*r*r*(2*half+4*r/3)));
      const bone=bones[name];
      const inv=rot.clone().invert();
      const segment={body,bone,name,r,half,animated:new THREE.Quaternion(),offset:a.clone().sub(mid).applyQuaternion(inv),
        bind:inv.multiply(bone.getWorldQuaternion(new THREE.Quaternion()))};
      this.segments.push(segment);
      if (base) {
        if (limits.length===2) {
          const config=new RevoluteJointConfig().init(base.body,body,vec(a),vec(right));
          config.limitMotor.setLimits(...limits);
          this.world.addJoint(new RevoluteJoint(config));
        } else {
          const swing=temp.crossVectors(axis,right).normalize();
          const config=new RagdollJointConfig().init(base.body,body,vec(a),vec(axis),vec(swing));
          config.maxSwingAngle1=limits[0];
          config.maxSwingAngle2=limits[1];
          config.twistLimitMotor.setLimits(-limits[2],limits[2]);
          if (limits[3]) {
            const across=vec(swing.applyAxisAngle(right,limits[3]));
            base.body.getLocalVectorTo(vec(temp.copy(axis).applyAxisAngle(right,limits[3])),config.localTwistAxis1);
            base.body.getLocalVectorTo(across,config.localSwingAxis1);
          }
          this.world.addJoint(new RagdollJoint(config));
        }
      }
      return segment;
    };
    const hips=part('Hips','Spine',.142,12);
    const chest=part('Spine','Neck',.151,23,hips,L.chest);
    part('Head',at('Head').addScaledVector(up,.116),.119,5,chest,L.head);
    for (const prefix of ['Left','Right']) {
      const upper=part(prefix+'Arm',prefix+'ForeArm',.062,2.4,chest,L.arm);
      const fore=part(prefix+'ForeArm',prefix+'Hand',.049,1.45,upper,L.elbow);
      part(prefix+'Hand',at(prefix+'Hand').addScaledVector(up,-.12),.048,.65,fore,L.hand);
      const thigh=part(prefix+'UpLeg',prefix+'Leg',.086,8,hips,L.thigh);
      const shin=part(prefix+'Leg',prefix+'Foot',.061,3.8,thigh,L.knee);
      part(prefix+'Foot',at(prefix+'Foot').addScaledVector(forward,.145),.062,1.2,shin,L.foot);
    }
    this.torso=[hips.body,chest.body];
    this.pelvis=hips.body;
    this.chest=chest.body;
    return at;
  }

  body(geometry,center,rotation,density=0) {
    const cfg=new RigidBodyConfig();
    cfg.position=vec(center);
    cfg.rotation.fromQuat(new Quat(rotation.x,rotation.y,rotation.z,rotation.w));
    cfg.type=density ? RigidBodyType.DYNAMIC : RigidBodyType.STATIC;
    cfg.angularDamping=this.damping ?? 3.3;
    cfg.linearDamping=.34;
    const body=new RigidBody(cfg), shape=new ShapeConfig();
    shape.geometry=geometry;
    shape.density=density || 1;
    shape.friction=this.friction;
    shape.restitution=.01;
    body.addShape(new Shape(shape));
    this.world.addRigidBody(body);
    return body;
  }

  advance(dt) {
    this.accumulator+=Math.min(dt,.05);
    while (this.accumulator+1e-9>=STEP) {
      this.world.step(STEP);
      if (!this.landed) for (const body of this.torso) {
        for (let link=body.getContactLinkList();link;link=link.getNext()) {
          if (link.getOther()===this.ground && link.getContact().isTouching()) this.landed=true;
        }
      }
      this.accumulator-=STEP;
      this.time+=STEP;
    }
  }

  // Convert absolute simulated orientations back into the original skeleton's
  // local rotations. The character keeps its authored proportions and skin.
  // `blend` is how much of the body the simulation has (`limbs`: of everything but the hips), `bones` whose skeleton it is.
  solve(root,blend,bones=null,limbs=blend) {
    // Solve the complete physics hierarchy first. Using an already
    // blended parent here counter-rotates each child during recovery.
    for (const segment of this.segments) {
      if (bones && segment.bone!==bones[segment.name]) { segment.bone=bones[segment.name]; segment.turn=null; }
      const {body,bone,offset,bind,animated}=segment;
      animated.copy(bone.quaternion);
      body.getOrientationTo(orientation);
      q.copy(orientation);
      if (body===this.pelvis) {
        body.getPositionTo(position);
        temp.copy(offset).applyQuaternion(q).add(position).add(this.origin);
        bone.getWorldPosition(current);
        root.position.addScaledVector(temp.sub(current),limbs);
      }
      bone.parent.getWorldQuaternion(parent);
      q.multiply(bind).premultiply(parent.invert());
      bone.quaternion.copy(q).normalize();
    }
    if (limbs<1) for (const segment of this.segments) {
      const hips=segment.body===this.pelvis;
      if (this.rolls && hips) rollTo(segment,1-blend,1-limbs); else turnTo(segment,1-limbs);
    }
    // Rotation interpolation can sweep a knee or foot through the road
    // between two valid poses. Project the blended skeleton onto the plane.
    let lift=0;
    for (const {name,bone} of this.segments) {
      if (name.endsWith('Foot')) continue; // resolved against the skinned shoe
      const clearance=name.endsWith('Leg') ? .065 : name==='Head' ? .102 : .052;
      const gap=bone.getWorldPosition(current).sub(this.origin).sub(this.foot).dot(this.normal);
      lift=Math.max(lift,clearance-gap);
    }
    root.position.y+=lift/this.normal.y * smoothstep(blend,0,.12);
  }
}

// Somebody thrown off a two-wheeler: they start in the very pose they were riding in, fly, slide and lie as they fell.
// The road goes along under them, and walls, posts and vehicles push the whole body. Lying still they belong to the
// crowd again (people/crowd.js), which has them roll onto their back and get up.
const TURN=1.25, WIDE=new Set(['Hips','Spine','Head','LeftLeg','RightLeg']), PARTS=[['Hips',.2],['Spine',.2],['Head',.15],['LeftLeg',.09],['RightLeg',.09]], carBox={}, shove=new Vec3(), speed=new Vec3();
export class Tumble extends Figure {
  // The avatar stands in its resting pose; `ride` puts it on the bike. `velocity` and `spin`: how it leaves it.
  constructor(avatar,ride,{x,y,z,world,wet,velocity,spin,bike,onLand}) {
    super();
    this.damping=.7;   // they turn over in the air; on the road that soon stops
    this.begin(x,y,z,wet);
    const {root,bones}=avatar;
    root.position.copy(this.origin); root.quaternion.identity(); root.updateMatrixWorld(true);
    this.assemble(bones,0,LOOSE);
    ride(); root.updateMatrixWorld(true);
    this.rolls=true;
    this.skirt=/saree/.test(avatar.tpl?.name) && [['LeftUpLeg','RightUpLeg',.25],['LeftLeg','RightLeg',.2],['LeftFoot','RightFoot',.2]].map(([a,b,far])=>[a,b].map(n=>this.segments.find(s=>s.name===n).body).concat(far));
    this.segments[0].spine=bones.Spine.position.clone();
    const own=new Set(this.segments.map(s=>s.name));
    this.rest=Object.entries(bones).filter(([name])=>!own.has(name)).map(([name,bone])=>[name,bone.quaternion.clone()]);
    const middle=bones.Hips.getWorldPosition(new THREE.Vector3()).sub(this.origin);
    for (const {body,bone,offset,bind} of this.segments) {
      bone.getWorldQuaternion(q).multiply(parent.copy(bind).invert());
      body.setOrientation(new Quat(q.x,q.y,q.z,q.w));
      bone.getWorldPosition(current).sub(this.origin).sub(temp.copy(offset).applyQuaternion(q));
      body.setPosition(vec(current));
      body.setAngularVelocity(vec(spin));
      body.setLinearVelocity(vec(temp.crossVectors(spin,current.sub(middle)).add(velocity)));
    }
    Object.assign(this,{sample:(world.walkAt || world.heightAt).bind(world),bike,onLand,height:y,still:0,turned:0,settled:false,mate:null,x,z});
    this.normal=new THREE.Vector3(0,1,0);
    this.under(x,z);
    this.ground=this.body(new BoxGeometry(new Vec3(6,.22,6)),temp.copy(this.foot).addScaledVector(this.normal,-.22),q.setFromUnitVectors(up,this.normal));
    this.locate();
  }

  // The road under a spot. A step higher than a kerb is not climbed.
  under(x,z) {
    const h=this.sample(x,z,this.height+.3);
    if (!(h>this.height+.45)) this.height=h;
    const at=(dx,dz)=>clamp(this.sample(x+dx,z+dz,this.height+.3)-this.height,-.25,.25);
    this.normal.set(at(-.5,0)-at(.5,0),1,at(0,-.5)-at(0,.5)).normalize();
    this.foot.set(x-this.origin.x,this.height-this.origin.y,z-this.origin.z);
  }
  locate() { this.pelvis.getPositionTo(position); this.x=this.origin.x+position.x; this.z=this.origin.z+position.z; }

  step(dt,world,cars) {
    const fromX=this.x, fromZ=this.z;
    if (Math.hypot(fromX-this.origin.x-this.foot.x,fromZ-this.origin.z-this.foot.z)>.12) {
      this.under(fromX,fromZ);
      this.ground.setPosition(vec(temp.copy(this.foot).addScaledVector(this.normal,-.22)));
      q.setFromUnitVectors(up,this.normal);
      this.ground.setOrientation(new Quat(q.x,q.y,q.z,q.w));
    }
    const flying=!this.landed;
    this.advance(dt); this.locate();
    if (flying && this.landed) {
      for (const {body} of this.segments) body.setAngularDamping(3.3);
      this.onLand?.(this);
    }
    if (this.skirt) this.wrap();
    this.bed();
    // through a parapet or a wall there is no way, however fast
    if (world.wallBetween?.(fromX,fromZ,this.x,this.z,this.height)) {
      const x=fromX-this.x, z=fromZ-this.z, d=Math.hypot(x,z) || 1;
      this.push(x,z,x/d,z/d);
    }
    for (const [name,r] of PARTS) this.keepOff(this.segments.find(s=>s.name===name).body,r,dt,world,cars,fromX);
    if (this.mate && this.time>.2) this.apart(dt);
    this.pelvis.getLinearVelocityTo(speed); let v=speed.length();
    this.chest.getLinearVelocityTo(speed); v=Math.max(v,speed.length());
    this.speed=v;
    this.still=this.landed && v<.3 ? this.still+dt : 0;
    if (this.still>.3 || this.time>7) this.settled=true;
  }
  // A saree is wound round both legs: they swing together, and the cloth is not pulled out flat between them.
  wrap() {
    for (const [a,b,far] of this.skirt) {
      a.getPositionTo(position); b.getPositionTo(shove);
      temp.set(shove.x-position.x,shove.y-position.y,shove.z-position.z);
      const d=temp.length(), over=d-far;
      if (over<=0) continue;
      temp.divideScalar(d);
      a.getLinearVelocityTo(speed); b.getLinearVelocityTo(shove);
      // drawn together at a pace that has them there in a moment, never flung
      const part=(shove.x-speed.x)*temp.x+(shove.y-speed.y)*temp.y+(shove.z-speed.z)*temp.z, want=-Math.min(2.4,over*14), k=(want-part)*.5;
      if (part<=want) continue;
      speed.x-=temp.x*k; speed.y-=temp.y*k; speed.z-=temp.z*k; a.setLinearVelocity(speed);
      shove.x+=temp.x*k; shove.y+=temp.y*k; shove.z+=temp.z*k; b.setLinearVelocity(shove);
    }
  }
  // The plane under them is that at their hips. On a kerb or a bank the road stands higher under a head or a hand.
  bed() {
    for (const {body,r,half} of this.segments) {
      body.getPositionTo(position); body.getOrientationTo(orientation);
      const reach=temp.set(0,half,0).applyQuaternion(q.copy(orientation)), end=reach.y>0 ? -1 : 1;
      const h=this.sample(this.origin.x+position.x+reach.x*end,this.origin.z+position.z+reach.z*end,this.height+.3);
      const deep=h+r-(this.origin.y+position.y+reach.y*end);
      if (!(deep>.01) || h>this.height+.45) continue;
      shove.x=shove.z=0; shove.y=Math.min(.06,deep);
      body.translate(shove);
      body.getLinearVelocityTo(speed);
      if (speed.y<0) speed.y=0;
      speed.x*=.94; speed.z*=.94;
      body.setLinearVelocity(speed);
    }
  }
  // The two of them do not end up inside each other: head, chest, hips and knees keep a body's width.
  apart(dt) {
    let nx=0, nz=0, near=.46;
    for (const a of this.segments) if (WIDE.has(a.name)) for (const b of this.mate.segments) if (WIDE.has(b.name)) {
      a.body.getPositionTo(position); b.body.getPositionTo(shove);
      const x=this.origin.x+position.x-this.mate.origin.x-shove.x, z=this.origin.z+position.z-this.mate.origin.z-shove.z, d=Math.hypot(x,z);
      if (d<near && Math.abs(this.origin.y+position.y-this.mate.origin.y-shove.y)<.5) { near=d; nx=x; nz=z; }
    }
    if (near>=.46) return;
    // out along the line between their hips, or two crossed bodies would only turn on the spot
    const x=this.x-this.mate.x, z=this.z-this.mate.z, d=Math.hypot(x,z), k=dt*1.7/(d>.05 ? d : near || 1);
    if (d>.05) this.push(x*k,z*k); else this.push(nx*k,nz*k);
  }
  // Moves everything by (x, z). Along (nx, nz) nothing goes against `least` any more.
  push(x,z,nx=0,nz=0,least=0,extra=null) {
    shove.x=x; shove.y=0; shove.z=z;
    for (const {body} of this.segments) {
      body.translate(shove);
      if (!nx && !nz && !extra) continue;
      body.getLinearVelocityTo(speed);
      const into=speed.x*nx+speed.z*nz-least;
      if (into<0) { speed.x-=nx*into; speed.z-=nz*into; }
      if (extra) { speed.x+=extra[0]; speed.z+=extra[1]; }
      body.setLinearVelocity(speed);
    }
    this.locate();
  }
  keepOff(body,r,dt,world,cars,wasX) {
    body.getPositionTo(position);
    let x=this.origin.x+position.x, z=this.origin.z+position.z;
    const y=this.origin.y+position.y, stop=(px,pz)=>{
      const d=Math.hypot(px,pz), k=Math.min(1,.2/d);
      if (d<1e-4 || d>1.6) return;
      this.push(px*k,pz*k,px/d,pz/d); x+=px*k; z+=pz*k;
    };
    const b=world.bounds?.(x,z,r,true,wasX,this.height);
    if (b) stop(b.x,b.z);
    for (const wall of wallsBy(world,x,z)) if (circleOBB(x,z,r,wall,hit,Math.max(this.height,y-.2),.3)) stop(hit.x,hit.z);
    for (const car of cars) {
      if (!car.dims || car===this.bike && this.time<.7 || y>car.y+car.dims.H+r*.5 || y<car.y-.4) continue;
      if (!circleOBB(x,z,r,vehicleBox(car,carBox),hit)) continue;
      const d=Math.hypot(hit.x,hit.z);
      if (d<1e-4) continue;
      const nx=hit.x/d, nz=hit.z/d, vx=car.wreck?.vx ?? car.vx ?? Math.sin(car.yaw)*(car.speed || 0), vz=car.wreck?.vz ?? car.vz ?? Math.cos(car.yaw)*(car.speed || 0);
      const fast=Math.hypot(vx,vz), most=Math.min(d,.05+(fast+(this.speed || 0))*dt*1.3), c=Math.cos(car.yaw), s=Math.sin(car.yaw);
      // caught by the front of a moving car they come off it sideways, they do not ride along on the bumper
      const side=(x-car.x)*c-(z-car.z)*s<0 ? -1 : 1, off=fast>3 && nx*vx+nz*vz>fast*.5 ? side*16*dt : 0;
      this.push(nx*most,nz*most,nx,nz,Math.max(0,vx*nx+vz*nz),off ? [c*off,-s*off] : null);
      x+=nx*most; z+=nz*most;
    }
  }

  // Which way they lie: from the head to the feet, as somebody on their back looks along (the lying clips).
  heading() {
    const at=name=>this.segments.find(s=>s.name===name).body.getPosition();
    const head=at('Head'), a=at('LeftLeg'), b=at('RightLeg');
    return Math.atan2((a.x+b.x)/2-head.x,(a.z+b.z)/2-head.z);
  }
  // Lying: `left` seconds until they get up. Before that they turn onto their back.
  lie(dt,left) {
    if (left<TURN || this.turned) this.turned=Math.min(1,this.turned+dt/TURN);
    return this.turned>=1;
  }
  // On top of the clip the crowd has posed: the body as it fell.
  pose(avatar,p) {
    const {root,bones}=avatar;
    // First the legs and arms straighten, then the body rolls: curled up it swung its feet through the air.
    const blend=1-smoothstep(this.turned,.3,1), limbs=1-smoothstep(this.turned,0,.6);
    if (this.settled) {
      if (!this.spot) {   // the clip lies where they lie
        const {body,offset}=this.segments[0];
        body.getOrientationTo(orientation); body.getPositionTo(position);
        temp.copy(offset).applyQuaternion(q.copy(orientation)).add(position).add(this.origin).sub(bones.Hips.getWorldPosition(current));
        p.x+=temp.x; p.z+=temp.z; root.position.x+=temp.x; root.position.z+=temp.z;
        this.spot={x:p.x,z:p.z};
      }
      this.origin.x+=p.x-this.spot.x; this.origin.z+=p.z-this.spot.z;
      this.spot.x=p.x; this.spot.z=p.z;
    }
    if (!blend) return;
    const k=smoothstep(this.time,0,.4);
    for (const [name,from] of this.rest) if (bones[name]) bones[name].quaternion.slerpQuaternions(from,q.copy(bones[name].quaternion),k);
    this.solve(root,blend,bones,limbs);
    if (limbs===1) return;
    // Rolling onto the back a leg swings round below the hips: its foot goes over the road, not through it.
    root.updateMatrixWorld(true);
    for (const [i,name] of ['LeftFoot','RightFoot'].entries()) {
      bones[name].getWorldPosition(current);
      const h=this.sample(current.x,current.z,this.height+.3)+.075;
      if (current.y<h) { current.y=h; avatar.footTo(i,temp.copy(current),1); }
    }
  }
}

export class Ragdoll extends Figure {
  constructor(walker,jobs,car,side,officer) {
    super();
    const {x,y,z,yaw,av,group}=walker;
    this.begin(x,y,z,car.envWet);
    this.floor(jobs.world);
    this.surroundings(jobs,car);
    if (officer) {
      const center=officer.clone().sub(this.origin);
      center.y+=.82;
      this.body(new CapsuleGeometry(.225,.59),center,q.identity());
    }
    group.updateMatrixWorld(true);
    const at=this.assemble(av.bones,yaw,LIMITS);
    // The boots catch as the shoulder is pulled out of the door. Apply
    // the impulse off centre so the two door sides produce mirrored rolls.
    // The forced exit ends facing out of the cabin. Derive the pull
    // from the door, independent of the final animated heading.
    const outward=new THREE.Vector3(side*Math.cos(car.yaw),0,-side*Math.sin(car.yaw));
    for (const {body,name} of this.segments) {
      const v=outward.clone().multiplyScalar(name.endsWith('Foot') ? .08 : .71);
      v.y=-.58;
      body.setLinearVelocity(vec(v));
    }
    this.chest.applyImpulse(vec(outward.multiplyScalar(24).addScaledVector(up,-13)),
      vec(at(side<0?'RightArm':'LeftArm')));
  }

  pose(walker) {
    const blend=1-smoothstep(this.time,FALL_SECONDS,FALL_SECONDS+RECOVERY_SECONDS);
    if (blend) this.solve(walker.group,blend);
  }

  floor(world) {
    const {x,y,z}=this.origin, sample=world.walkAt || world.heightAt;
    const height=(dx,dz)=>clamp(sample(x+dx,z+dz,y)-y,-.25,.25);
    const normal=new THREE.Vector3(height(-.5,0)-height(.5,0),1,height(0,-.5)-height(0,.5)).normalize();
    const rot=q.setFromUnitVectors(up,normal);
    this.normal=normal;
    this.ground=this.body(new BoxGeometry(new Vec3(5,.22,5)),temp.copy(normal).multiplyScalar(-.22),rot);
  }

  surroundings(jobs,car) {
    const {x,y,z}=this.origin;
    const add=(box,lo,hi)=>{
      if (!(hi>y && lo<y+2) || !circleOBB(x,z,3.6,box,hit)) return;
      const center=new THREE.Vector3(box.x-x,(lo+hi)*.5-y,box.z-z);
      this.body(new BoxGeometry(new Vec3(box.hw,(hi-lo)*.5,box.hl)),center,
        q.setFromAxisAngle(up,Math.atan2(box.s,box.c)));
    };
    const {world}=jobs;
    for (const wall of world.walkerWalls?.(x,z) || world.near(z)) {
      if (wall.soft) continue;
      // Boundary segments preserve empty corners on concave buildings.
      if (wall.footprint) {
        const points=wall.footprint;
        for (let i=0,j=points.length-1;i<points.length;j=i++) {
          const [ax,az]=points[j], [bx,bz]=points[i];
          const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
          if (len<.001) continue;
          add({x:(ax+bx)/2,z:(az+bz)/2,hw:.025,hl:len/2,s:dx/len,c:dz/len},
            Math.max(y-1,wall.bottom??y-1),Math.min(y+3,wall.top??y+3));
        }
        continue;
      }
      add(wall,Math.max(y-1,wall.bottom??y-1),Math.min(y+3,wall.top??y+3));
    }
    for (const v of [car,...jobs.obstacles(car,x,z)]) {
      if (v.dims) add(vehicleBox(v),v.y,v.y+v.dims.H);
    }
  }
}

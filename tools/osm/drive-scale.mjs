// Deterministic driver. A single spawn per route, then only W/A/S/D.
// Capture on distance marks and on stalls. Never resume beyond a failure.
import {launch,openPage} from '../headless.mjs';
import fs from 'node:fs';
import path from 'node:path';
const [out,route='eastbound',traffic='0',laneIndex='0',passing='']=process.argv.slice(2);
fs.mkdirSync(out,{recursive:true});
const {browser,context}=await launch({width:1100,height:640});
try {
  const {page,errors}=await openPage(context,'?capture&scale=short&intro=0&loc=marine-drive&mode=custom&hour=14&weather=clear&simSeed=77&q=balanced&traffic='+Number(traffic));
  page.on('console',m=>{if(m.text().startsWith('contact '))console.error(m.text());});
  page.on('pageerror',e=>console.error(e.message));
  await page.waitForFunction(()=>window.__step,null,{timeout:150000});
  await page.evaluate(async ([route,laneIndex,passing])=>{
    const g=window.__game,car=g.car;
    if(g.mode!=='car') throw Error(g.mode);
    const name=route==='atal'?'Atal Path':'Ganga Path '+route;
    const routes=route==='atal'?g.world.cityStreetActivity.routes:[...g.living.dispatch.nav.index.keys()];
    const lanes=routes.filter(p=>p.name===name).sort((a,b)=>b.len-a.len);
    let lane=lanes[laneIndex],changed=-600;
    if (!lane) throw Error('No lane '+laneIndex+' for '+name);
    if (route==='atal' && lane.len<4000) throw Error('Atal through route disconnected: '+lane.len);
    if (route !== 'atal' && !(lane.len > 10000 && lane.len < 12000)) throw Error('Unexpected route length '+lane.len);
    const start=lane.sample(12,{});
    Object.assign(car,start,{speed:0,vx:0,vz:0,spin:0});
    car.groundVisuals(g.world,true);
    Object.assign(g.camS,{init:false,yaw:start.yaw,uYaw:0});
    for(let i=0;i<240;i++){
      window.__step(1/60,[],i%10===0);
      if(i>=20&&g.world.streetTiles.readyAt(car.x,car.z))break;
      await new Promise(requestAnimationFrame);
    }
    let s=12,tick=0,best=12,last=0,peak=0,maxError=0,previous=car.yaw;
    window.driveSection=async target=>{
      let status='running';
      while(true) {
        s=lane.nearest(car.x,car.z,s,50);
        const speed=Math.abs(car.speed);
        // Pick the adjacent mapped lane only when it is clear. Changing
        // the steering target never moves the car or changes its velocity.
        if (passing && lane.mainline && tick-changed>600 && tick%15===0 &&
            speed<12 && s>50 && s<lane.len-60 && !lane.turn[Math.round(s/lane.spacing)]) {
          const alt=lanes[1-laneIndex],here=lane.sample(s,{});
          const otherS=alt.nearest(car.x,car.z,s,100);
          let queue=false,clear=true;
          for(const v of g.traffic.near(car.x,car.z,45)) {
            if(!v.active || v.gone || Math.abs(v.y-here.y)>2.5) continue;
            const u=lane.nearest(v.x,v.z,s,100),p=lane.sample(u,{});
            if(u-s>7 && u-s<28 && Math.hypot(v.x-p.x,v.z-p.z)<1.7 && v.speed<7) queue=true;
            const a=alt.nearest(v.x,v.z,otherS,100),q=alt.sample(a,{});
            if(a-otherS> -Math.max(14,2*v.speed) && a-otherS<32 && Math.hypot(v.x-q.x,v.z-q.z)<2.6) clear=false;
          }
          if(queue && clear) {
            laneIndex=1-laneIndex;lane=alt;s=otherS;changed=tick;
            best=s;last=tick;
          }
        }
        const p=lane.sample(s,{});
        const error=Math.hypot(p.x-car.x,p.z-car.z);
        maxError=Math.max(error,maxError);
        if(Math.abs(car.y-p.y)>2.5) status='wrong level';
        if(car.impact>2 && car.impact>peak)console.log('contact '+JSON.stringify({s,x:car.x,z:car.z,y:car.y,impact:car.impact,vehicle:car.impactVehicle?.variant??!!car.impactVehicle,contact:car.impactContact,normal:car.impactN,near:g.world.near(car.z).filter(o=>Math.hypot(o.x-car.x,o.z-car.z)<6).map(o=>[o.x,o.z,o.hw,o.hl,o.kind])}));
        peak=Math.max(peak,car.impact||0);
        if(s>best+1){best=s;last=tick;}
        if(status==='running' && s>=lane.len-12)status='complete';
        else if(error>7||g.mode!=='car')status='blocked';
        else if(tick-last>900) {
          const queued = g.traffic.near(car.x,car.z,20).some(v=>{
            if(!v.active || v.gone || Math.abs(v.y-p.y)>2.5 || Math.abs(v.speed)>2) return false;
            const at=lane.nearest(v.x,v.z,s,50),q=lane.sample(at,{});
            return at>s && Math.hypot(v.x-q.x,v.z-q.z)<2.1;
          });
          if(!queued) status='blocked';
          else if(tick-last>3600) status='queue timeout';
        }
        const draw=s>=target||status!=='running';
        const keys=[];
        const ahead=lane.sample(s+Math.max(6,speed*.85),{});
        const angle=Math.atan2(ahead.x-car.x,ahead.z-car.z)-car.yaw;
        const steer=Math.atan2(Math.sin(angle),Math.cos(angle))-.15*60*Math.sin(car.yaw-previous);
        previous=car.yaw;
        const curve=Math.abs(Math.sin(lane.sample(s+35,{}).yaw-p.yaw));
        let limit=Math.min(route==='atal'?16:21,Math.sqrt(120/Math.max(curve,.01)));
        // Brake for real traffic ahead, using lane distance around bends.
        // Wait for a queue rather than driving through it or moving the car.
        const radius=Math.max(25,speed*2.8);
        for (const v of g.traffic.near(car.x,car.z,radius)) {
          if (!v.active || v.gone || Math.abs(v.y-p.y)>2.5) continue;
          const at=lane.nearest(v.x,v.z,s,Math.ceil(radius*2)+4);
          if(at<=s) continue;
          const q=lane.sample(at,{});
          if(Math.hypot(v.x-q.x,v.z-q.z)>2.1) continue;
          const gap=at-s-(car.dims.L+(v.dims?.L??4.5))/2;
          const forward=Math.max(0,(v.speed||0)*Math.cos(v.yaw-q.yaw));
          limit=Math.min(limit,Math.max(0,forward+.55*(gap-3-speed*.95)),Math.sqrt(Math.max(0,8*(gap-2)+forward*forward)));
        }
        if(speed<limit)keys.push('KeyW');
        if(speed>limit+.6)keys.push('KeyS');
        if(Math.abs(steer)>.005)keys.push(steer>0?'KeyA':'KeyD');
        window.__step(1/60,keys,draw||tick%60===0);
        tick++;
        if(draw) return {status,s,laneIndex,length:lane.len,tick,seconds:tick/60,peak,maxError,x:car.x,z:car.z,y:car.y,
          image:g.renderer.domElement.toDataURL('image/jpeg',.91)};
        if(tick%60===0)await new Promise(r=>setTimeout(r,0));
      }
    };
  },[route,Number(laneIndex),passing==='--pass']);
  for(let station=0;station<25000;station+=250) {
    const {image,...record}=await page.evaluate(s=>window.driveSection(s),station);
    const file=path.join(out,route+'-'+String(Math.round(record.s)).padStart(5,'0'));
    fs.writeFileSync(file+'.jpg',Buffer.from(image.split(',')[1],'base64'));
    console.log(JSON.stringify(record));
    if(record.status!=='running') {
      if(record.status!=='complete')process.exitCode=1;
      break;
    }
  }
  if(errors.length)throw Error(errors.slice(0,4).join('\n'));
} finally {await browser.close();}

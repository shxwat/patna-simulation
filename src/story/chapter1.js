// Act 1 opens with Naya Shehar. The continuation takes Raghu from chai to Digha thana.
// Contract: docs/story/chapter-1.md. Every scene's setup/end leaves state consistent when skipped or resumed.
import { continuation } from './continuation.js';
import { StorySkip } from './actors.js';

// These movements run alongside dialogue and can be cancelled by a scene change.
function handleSceneCancellation(error) {
  if (!(error instanceof StorySkip)) throw error;
}
const offsetFrom = (p, right, up, forward) => {
  const c = Math.cos(p.yaw ?? 0), s = Math.sin(p.yaw ?? 0);
  return [p.x + right * c + forward * s, (p.y ?? 0) + up, p.z - right * s + forward * c];
};

const trainMessages = {
  from: '❤️',
  text: 'Patna pahunch gaye?',
  time: '7:12',
  date: 'Sun, 7 Jan',
  messages: ['Patna pahunch gaye?', 'Apna dhyan rakhna... aur ghoomna kam, kaam zyada 😉'],
};

// A checkpoint can start mid-conversation with no previous director shot.
function phoneShot(ctx, raghu, duration) {
  return ctx.shot({
    // From the aisle side, where the lit screen faces. The phone of the interface covers the right of the frame.
    anchor: 'set', pose: [-.42, 2.66, .60], look: raghu, aim: [-.05, .99, .04],
    lens: 27, dof: .8, duration, shake: .25,
  });
}

function mountLuggage(raghu) {
  raghu.attach('suitcase', 'RightHand', { mount: 'roll' });
  raghu.attach('duffel', 'Spine2', { mount: 'shoulder' });
}

export default {
  id: 'arrival',
  title: 'Naya Shehar',
  act: 'Act 1',
  scenes: [
    // -------------------------------------------------------------------------
    // Scene 1 — Train (moving LHB coach, Raghu at the window)
    // -------------------------------------------------------------------------
    {
      id: 'train',
      set: 'trainCoach',
      hour: 7 + 5 / 60,
      weather: 'clear',
      grade: 'dawn',
      cast: ['raghu'],
      skippable: true,
      fadeIn: true,
      setup(ctx) {
        ctx.set?.run?.(ctx.places.trainApproach, { speed: 16, loop: true, start: 60 });
        ctx.prefetch([ctx.places.trainApproach.path[2]]);
        const raghu = ctx.actor('raghu');
        raghu.seat(ctx.set, 'windowSeat', { clip: 'sitIdle' });
        raghu.lookAt('windowOut');
        if (ctx.set?.mount) {
          const duffel = ctx.prop('duffel');
          ctx.set.mount(duffel, 'rackAbove');
          ctx.set._storyDuffel = duffel;
        }
      },
      async run(ctx) {
        const raghu = ctx.actor('raghu');
        ctx.ambience('trainCabin', true, { gain: 0.72, fade: 1.2 });
        ctx.cue('trainHorn', { gain: 0.55, pan: -0.3 });

        // Establishing shot outside the barred window looking in as the train rolls through morning mist
        await ctx.parallel(
          ctx.shot({
            anchor: 'set',
            pose: ['camOutside', [-3.4, 2.35, 1.4]],
            look: raghu,
            aim: [0, 1.08, 0],
            lens: 42,
            duration: 4.0,
            ease: 'inOut',
            shake: 0.45,
          }),
          ctx.title({ kicker: 'ACT 1', text: 'Naya Shehar', sub: 'Subah 7:05 · Purab Express', hindi: 'अध्याय १ · नया शहर', duration: 3.4 }),
        );

        // Medium shot across the bay: Raghu watching the countryside slip past
        await ctx.shot({
          anchor: 'set',
          pose: ['camWindow', [0.05, 2.52, 1.68]],
          look: raghu,
          aim: [-0.08, 1.08, 0.05],
          lens: 36,
          toLens: 42,
          duration: 3.2,
          blend: 0.5,
          shake: 0.35,
        });
      },
      end(ctx) {
        ctx.set?._storyDuffel?.removeFromParent?.();
        const raghu = ctx.actor('raghu');
        if (ctx.set) raghu.seat(ctx.set, 'windowSeat', { clip: 'sitIdle' });
      },
    },

    // -------------------------------------------------------------------------
    // Scene 2 — Notification (phone chimes, OTS + insert shot)
    // -------------------------------------------------------------------------
    {
      id: 'notification',
      set: 'trainCoach',
      hour: 7 + 12 / 60,
      weather: 'clear',
      grade: 'dawn',
      cast: ['raghu'],
      skippable: true,
      setup(ctx) {
        ctx.set?.run?.(ctx.places.trainApproach, { speed: 15, loop: true, start: 180 });
        const raghu = ctx.actor('raghu');
        raghu.seat(ctx.set, 'windowSeat', { clip: 'sitIdle' });
        raghu.lookAt(null);
        const phone = raghu.attach('phone', 'RightHand');
        phone.userData?.notify?.(trainMessages);
      },
      async run(ctx) {
        const raghu = ctx.actor('raghu');
        ctx.ambience('trainCabin', true, { gain: 0.65, fade: 0.6 });
        ctx.cue('phoneChime', { gain: 0.9 });

        await phoneShot(ctx, raghu, 2.2);
        ctx.phone(trainMessages);
        await ctx.wait(1.6);
      },
    },

    // -------------------------------------------------------------------------
    // Scene 3 — Smile -> transition into flashback
    // -------------------------------------------------------------------------
    {
      id: 'smile',
      set: 'trainCoach',
      hour: 7 + 13 / 60,
      weather: 'clear',
      grade: 'dawn',
      cast: ['raghu'],
      skippable: true,
      setup(ctx) {
        ctx.set?.run?.(ctx.places.trainApproach, { speed: 14, loop: true, start: 260 });
        const raghu = ctx.actor('raghu');
        raghu.seat(ctx.set, 'windowSeat', { clip: 'sitIdle' });
        if (!raghu.props.has('phone')) raghu.attach('phone', 'RightHand');
      },
      async run(ctx) {
        const raghu = ctx.actor('raghu');
        raghu.lookAt(null);
        await phoneShot(ctx, raghu, 0);
        // Continue the same screen, or create it if this scene was resumed directly.
        const ph = ctx.phone(trainMessages);
        await ph.open();
        await ctx.wait(2.8);
        await ph.close();

        // Close-up on Raghu's half-smile as he gazes back out the window
        raghu.pose('lowerPhone').pose('warm', .9).lookAt('windowOut');
        raghu.play('sitIdle', { fade: 0.3 });
        await ctx.shot({
          anchor: 'set',
          pose: [[-0.32, 2.48, 1.46], [-0.43, 2.5, 1.35]],
          look: raghu,
          aim: [-0.02, 1.09, 0.04],
          lens: 48,
          dof: 1.0,
          duration: 2.8,
          blend: 0.5,
          shake: 0.2,
        });

        ctx.cue('memoryIn', { gain: 0.9 });
        ctx.music('flashback', true);
        await ctx.fade('memory', .52);
      },
      end(ctx) {
        ctx.actor('raghu').pose('lowerPhone', 0).pose('warm', 0).detach('phone')?.userData.dispose?.();
        ctx.ambience('trainCabin', false, { fade: 0.5 });
      },
    },

    // -------------------------------------------------------------------------
    // Scene 4 — Flashback (memory grade: paanipuri date & fields; girl's face NEVER shown)
    // -------------------------------------------------------------------------
    {
      id: 'flashback',
      set: 'village',
      hour: 16.8,
      weather: 'clear',
      grade: 'memory',
      cast: ['raghu', 'girl', 'hawker'],
      skippable: true,
      fadeIn: false,
      setup(ctx) {
        ctx.ui.memory?.(true);
        ctx.audio.memory?.(true);
        const s = ctx.set.anchors;
        const hawker = ctx.actor('hawker', s.hawkerThela);
        hawker.play('interact');
        const raghu = ctx.actor('raghu', s.raghuThela);
        raghu.attach('paanipuriPlate', 'LeftHand');
        raghu.play('idle', { fade: 0 });
        const girl = ctx.actor('girl', s.girlThela);
        raghu.body.recipient = girl.body;
        raghu.lookAt(girl);
        girl.lookAt(raghu).pose('warm', .72).play('idle');
      },
      async run(ctx) {
        const s = ctx.set.anchors;
        const raghu = ctx.actor('raghu');
        const girl = ctx.actor('girl');
        ctx.ambience('village', true, { gain: 0.75, fade: 0.8 });
        ctx.music('flashback', true);

        // Beat A: Paanipuri date at the thela. Camera is behind girl's shoulder so her face is never seen.
        await ctx.parallel(
          ctx.fade('clear', 0.9),
          ctx.shot({
            pose: [s.camThela, s.camThelaTight],
            look: raghu,
            aim: [0, 1.35, .1],
            lens: 42,
            dof: 'follow',
            duration: 4.1,
            ease: 'inOut',
          }),
        );
        raghu.pose('warm', .8).lookAt(girl);
        await ctx.say('raghu', 'Ek aur teekha! Dekhte hain kaun pehle haar maanta hai.', { voice: 'ch1_s4_raghu_01' });
        girl.play('yes', { loop: false, then: 'idle' });
        await ctx.say('girl', 'Haan haan, bade hero bano... kal toh train mein hi bhaag rahe ho.', { name: '', voice: 'ch1_s4_girl_01' });

        // Beat B: Walking beside the golden mustard & wheat fields — filmed strictly from behind / cropped side
        raghu.lookAt(null);
        raghu.detach('paanipuriPlate')?.userData.dispose?.();
        girl.lookAt(null).pose('warm', .1);
        raghu.place(s.fieldWalkStart);
        girl.place(s.girlWalkStart);
        const walkBoth = ctx.parallel(
          raghu.moveTo([s.fieldWalkMid, s.fieldWalkEnd], { speed: 1.05, clip: 'stroll' }),
          girl.moveTo([s.girlWalkMid, s.girlWalkEnd], { speed: 1.05, clip: 'stroll' }),
          ctx.shot({
            // A timed dolly overtook the walkers mid-dialogue. Stay behind both shoulders.
            follow: raghu,
            offset: [-0.35, 1.56, -3.3],
            aim: [-0.3, 1.42, 0.4],
            lens: 50,
            dof: 'follow',
            duration: 6.2,
          }),
        ).catch(handleSceneCancellation);
        await ctx.wait(1.4);
        girl.lookAt(raghu).pose('frown', .38);
        await ctx.say('girl', 'Patna bada shehar hai, Raghu. Bhool mat jaana.', { name: '', voice: 'ch1_s4_girl_02' });
        girl.lookAt(null).pose('frown', 0);
        raghu.lookAt(girl);
        await ctx.say('raghu', 'Arre, Patna kya poora Bihar bhi humko badal nahi sakta. Jaldi milenge.', { voice: 'ch1_s4_raghu_02' });
        raghu.lookAt(null);
        await walkBoth;

        // Closing golden silhouette frame before snapping back to Patna Junction
        await ctx.shot({
          pose: [offsetFrom(s.fieldWalkEnd, -0.4, 1.38, -2.2)],
          look: [offsetFrom(s.fieldWalkEnd, -0.35, 1.45, 5.0)],
          lens: 60,
          duration: 1.8,
          blend: 0.4,
        });
        ctx.cue('memoryOut', { gain: 0.9 });
        ctx.music('off');
        await ctx.fade('memory', .48);
      },
      end(ctx) {
        ctx.ui.memory?.(false);
        ctx.audio.memory?.(false);
        ctx.music('off');
        ctx.ambience('village', false, { fade: 0.4 });
        ctx.grade('day');
        ctx.actor('girl').lookAt(null).pose('warm', 0).pose('frown', 0);
        ctx.actor('raghu').pose('warm', 0).lookAt(null).detach('paanipuriPlate')?.userData.dispose?.();
        ctx.actors?.get?.('girl')?.hide?.();
      },
    },

    // -------------------------------------------------------------------------
    // Scene 5 — Patna Junction arrival, teen luggage help, goggle snatch & satellite reveal
    // -------------------------------------------------------------------------
    {
      id: 'arrival',
      exposure: 1.75,   // the platform and the forecourt are still in the shade of the station
      set: 'trainCoach',
      hour: 7.45,
      weather: 'clear',
      grade: 'day',
      cast: ['raghu', 'teen', 'pickpocket', 'hawker'],
      skippable: true,
      fadeIn: false,
      setup(ctx) {
        const p = ctx.places;
        ctx.prefetch([p.platform.door, p.forecourt, p.snatchPoint]);
        ctx.set?.park?.(p.platform);
        const s = ctx.set?.anchors;
        const raghu = ctx.actor('raghu');
        raghu.detach('phone');
        raghu.lookAt(null);
        raghu.detach('paanipuriPlate')?.userData.dispose?.();
        if (s) raghu.place(s.vestibule);
        raghu.attach('suitcase', 'RightHand', { mount: 'lift' });
        raghu.attach('duffel', 'Spine2', { mount: 'shoulder' });

        if (s) {
          const teen = ctx.actor('teen', s.helper);
          teen.face(s.doorOut).catch(handleSceneCancellation);
          const hawker = ctx.actor('hawker', offsetFrom(s.doorOut, -4.5, 0, 1.2));
          hawker.play('walk');
        }
        const pp = ctx.actor('pickpocket', [p.snatchPoint.x - 10, p.snatchPoint.y, p.snatchPoint.z + 4]);
        pp.play('foldArms');
      },
      async run(ctx) {
        const p = ctx.places;
        const s = ctx.set.anchors;
        const raghu = ctx.actor('raghu');
        const teen = ctx.actor('teen');
        const hawker = ctx.actor('hawker');
        const pp = ctx.actor('pickpocket');

        ctx.cue('trainBrake', { gain: 0.7 });
        ctx.ambience('station', true, { gain: 0.85, fade: 0.8 });
        ctx.cue('paChime', { gain: 0.8 });
        ctx.cue('paAnnouncement', { gain: 0.7, at: 0.9 });

        // Hawker passes on platform while Raghu wrestles his heavy bags down the steps
        hawker.moveTo(offsetFrom(s.doorOut, 5.5, 0, 1.2), { speed: 1.0, clip: 'stroll' }).catch(() => {});
        await ctx.parallel(
          ctx.fade('clear', 0.8),
          ctx.shot({
            pose: [offsetFrom(s.doorOut, -.86, 1.3, 2.02), offsetFrom(s.doorOut, -.62, 1.3, 2.1)],
            look: raghu,
            aim: [0, .88, 0],
            lens: 19,
            duration: 3.4,
          }),
          (async () => {
            await raghu.moveTo([s.doorInside, s.doorStep, s.doorOut], { speed: 0.65, clip: 'walk' });
            const trolley = raghu.props.get('suitcase');
            if (trolley) trolley.userData.lifting = false;
            await ctx.wait(.78);
            ctx.cue('luggageThud', { gain: 0.85 });
          })(),
        );

        // Teen steps in to steady the suitcase
        // Reframe for the helper, who is half a metre closer to the lens.
        await ctx.parallel(
          teen.moveTo(offsetFrom(s.doorOut, 0.65, 0, .55), { speed: 1.2, face: raghu }),
          ctx.shot({
            pose: [offsetFrom(s.doorOut, -.62, 1.36, 2.1)],
            look: offsetFrom(s.doorOut, .34, 1.14, .12),
            lens: 19, duration: .65, blend: .55,
          }),
        );
        await teen.play('interact', { loop: false, hold: 0.8, then: 'idle' });
        raghu.lookAt(teen);
        await ctx.say('teen', 'Sambhaal ke bhaiya, bhaari lagta hai!', { voice: 'ch1_s5_teen_01' });

        // Raghu's internal thought + laugh, puts on goggles
        await ctx.say('raghu', 'Waah, aate hi mehmaan nawazi! Sahi hai.', { kind: 'think', voice: 'ch1_s5_raghu_01' });
        raghu.play('yes', { loop: false, fade: 0.2 });
        raghu.attach('goggles', 'Head');
        await ctx.say('raghu', 'Shukriya chhote! Chalta hoon.', { voice: 'ch1_s5_raghu_02' });

        raghu.lookAt(null);
        // Cut to forecourt arch: Raghu struts out in a great mood, goggles on
        await ctx.fade('black', 0.45);
        raghu.place(p.forecourt);
        ctx.clearTraffic(p.snatchPoint, 14);   // no auto between him and the camera
        await raghu.face(p.snatchPoint, { instant: true });
        pp.place([p.snatchPoint.x - 6.5, p.snatchPoint.y, p.snatchPoint.z + 3.2]);
        pp.face(p.snatchPoint).catch(handleSceneCancellation);
        await ctx.parallel(
          ctx.fade('clear', 0.45),
          ctx.shot({
            pose: [offsetFrom(p.snatchPoint, -.6, 1.55, 3.4), offsetFrom(p.snatchPoint, -.6, 1.48, 3.4)],
            look: raghu,
            aim: [0, 1.0, 0],
            lens: 32,
            duration: 3.4,
          }),
          raghu.moveTo(p.snatchPoint, { speed: 1.3, clip: 'walk' }),
        );
        await raghu.face(p.autoStand);
        // The turn reverses his heading. Cut to his new eyeline without
        // interpolating the camera through his torso.
        await ctx.shot({
          pose: [offsetFrom(raghu, -1.6, 1.5, 2.55)],
          look: raghu, aim: [0, 1.29, 0], lens: 38, duration: .35,
        });

        await ctx.say('raghu', 'Naya shehar, nayi shuruwaat... Patna, ab Raghu aa gaya!', { voice: 'ch1_s5_raghu_03' });

        // Irony beat: pickpocket darts in, snatches the goggles, and bolts
        // Approach from Raghu's open side, clear of the suitcase. Keep the same
        // pair of glasses visible until the hand reaches the frame.
        await ctx.parallel(
          ctx.shot({
            pose: [offsetFrom(raghu, -2.05, 1.48, 1.48)],
            look: raghu, aim: [.13, 1.36, .21],
            lens: 38, duration: 1.05, blend: .25,
          }),
          pp.moveTo(offsetFrom(raghu, .30, 0, .40), { speed: 4.4, clip: 'run', face: raghu }),
        );
        const glasses = raghu.props.get('goggles');
        pp.play('interact', { loop: false, fade: .12 });
        for (const weight of [.28, .68, 1]) {
          pp.body.reach?.('Right', glasses, weight);
          await ctx.wait(weight === 1 ? .2 : .1);
        }
        pp.body.reach?.('Right', null);
        raghu.detach('goggles');
        pp.attach(glasses, 'RightHand', { mount: 'hand' });
        ctx.cue('snatch', { gain: 0.95 });
        ctx.cue('stinger', { gain: 0.85, at: 0.05 });
        ctx.cue('runSteps', { gain: 0.8, at: 0.1 });

        raghu.lookAt(pp).pose('shock');
        // Keep the escape running through Raghu's reaction and the station reveal.
        pp.moveTo(p.pickpocketFlee, { speed: 5.5, clip: 'sprint' })
          .then(() => pp.hide())
          .catch(handleSceneCancellation);
        await ctx.shot({
          pose: [offsetFrom(raghu, -1.1, 1.52, 2.1)],
          look: raghu,
          aim: [0, 1.55, 0],
          lens: 58,
          duration: 1.9,
          blend: 0.15,
        });

        raghu.pose('shock', 0).pose('frown');
        await ctx.say('raghu', 'Arre—?! Mera chashma! ...Wah Patna, kya welcome diya hai!', { voice: 'ch1_s5_raghu_04' });

        raghu.pose('frown', 0);
        // Satellite rise over Patna Junction & the city
        raghu.lookAt(null);
        ctx.ambience('station', false, { fade: 2.0 });
        ctx.music('patnaReveal', true);
        await ctx.parallel(
          ctx.shot({
            pose: [p.revealCamera.from, p.revealCamera.to],
            look: [p.snatchPoint, p.revealCamera.look],
            lens: 30,
            toLens: 24,
            duration: 6,
            ease: 'inOut',
            blend: 0.8,
          }),
          (async () => {
            await ctx.wait(1.1);
            await ctx.title({ kicker: 'PATNA · BIHAR', text: 'Naya Shehar', sub: 'Apna Shehar, Apna Raaj', hindi: 'पटना · बिहार', duration: 3.8 });
          })(),
        );
      },
      end(ctx) {
        const p = ctx.places;
        ctx.ambience('station', false, { fade: 0.3 });
        ctx.music('off');
        const raghu = ctx.actor('raghu');
        raghu.pose('shock', 0).pose('frown', 0).detach('goggles');
        mountLuggage(raghu);
        raghu.place(p.snatchPoint);
        raghu.face(p.autoStand).catch(handleSceneCancellation);
        raghu.lookAt(null);
        ctx.actors?.get?.('teen')?.hide?.();
        const thief = ctx.actors?.get?.('pickpocket');
        thief?.body.reach?.('Right', null);
        thief?.detach('prop:goggles')?.userData.dispose?.();
        thief?.hide();
        ctx.actors?.get?.('hawker')?.hide?.();
      },
    },

    // -------------------------------------------------------------------------
    // Scene 6 — Prologue (playable): Walk to the auto stand and hire an auto
    // -------------------------------------------------------------------------
    {
      id: 'walkToAuto',
      set: null,
      hour: 7.55,
      weather: 'clear',
      grade: 'day',
      cast: ['raghu', 'autoDriver'],
      skippable: false,
      setup(ctx) {
        const p = ctx.places;
        ctx.prefetch([p.autoStand, ...p.autoRoute.slice(0, 6)]);
        const auto = ctx.vehicle('Auto', p.autoStand);
        const driver = ctx.actor('autoDriver');
        driver.seat(auto, 'driver', { clip: 'sitIdle' });
        const raghu = ctx.actor('raghu', p.snatchPoint);
        raghu.face(p.autoStand).catch(handleSceneCancellation);
        mountLuggage(raghu);
      },
      async run(ctx) {
        const p = ctx.places;
        ctx.ambience('street', true, { gain: 0.55, fade: 0.8 });
        await ctx.playable({
          mode: 'foot',
          at: { ...p.snatchPoint, yaw: Math.atan2(p.autoStand.x - p.snatchPoint.x, p.autoStand.z - p.snatchPoint.z) },
          marker: p.autoStand,
          radius: 3.2,
          objective: 'Station ke bahar auto stand jaao aur auto roko',
          action: { at: p.autoStand, radius: 3.2, key: 'KeyF', label: 'F · Hire auto' },
        });

        const raghu = ctx.actor('raghu');
        const auto = ctx.vehicle('Auto');
        raghu.face(auto).catch(handleSceneCancellation);
        await ctx.shot({
          pose: [offsetFrom(p.autoStand, 3.75, 1.85, 2.3)],
          look: [(raghu.x + auto.x) / 2, raghu.y + 1.15, (raghu.z + auto.z) / 2],
          lens: 25,
          duration: 0.8,
          blend: 0.4,
        });
        await ctx.say('raghu', 'Digha chaloge? Mama ji ke ghar.', { voice: 'ch1_s6_raghu_01' });
        await ctx.say('autoDriver', 'Baithiye bhaiya, seedha Digha pahucha dete hain!', { voice: 'ch1_s6_driver_01' });
      },
      end(ctx) {
        const p = ctx.places;
        const auto = ctx.vehicle('Auto', p.autoStand);
        ctx.actor('autoDriver').seat(auto, 'driver', { clip: 'sitIdle' });
        const raghu = ctx.actor('raghu');
        raghu.detach('suitcase'); raghu.detach('duffel');
        raghu.seat(auto, 'passenger', { clip: 'sitIdle' });
      },
    },

    // -------------------------------------------------------------------------
    // Scene 7 — Auto ride montage (skippable cinematic in real Patna traffic)
    // -------------------------------------------------------------------------
    {
      id: 'autoRide',
      exposure: 1.6,
      set: null,
      hour: 8.05,
      weather: 'clear',
      grade: 'day',
      cast: ['raghu', 'autoDriver'],
      skippable: true,
      setup(ctx) {
        const p = ctx.places;
        const auto = ctx.vehicle('Auto', p.autoStand);
        ctx.actor('autoDriver').seat(auto, 'driver', { clip: 'sitIdle' });
        const raghu = ctx.actor('raghu');
        raghu.detach('suitcase'); raghu.detach('duffel');
        raghu.seat(auto, 'passenger', { clip: 'sitIdle' });
      },
      async run(ctx) {
        const p = ctx.places;
        const auto = ctx.vehicle('Auto');
        ctx.cue('autoStart', { gain: 0.85 });
        ctx.ambience('street', true, { gain: 0.78, fade: 0.6 });

        for (let i = 0; i < p.montageShots.length; i++) {
          const m = p.montageShots[i];
          const [x0, z0] = m.path[0], [x1, z1] = m.path[1] ?? m.path[0];
          const yaw = Math.atan2(x1 - x0, z1 - z0);
          const marks = ({ path: [a, b] }) => [0, .5, 1].map((k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
          ctx.prefetch([...marks(m), ...(p.montageShots[i + 1] ? marks(p.montageShots[i + 1]) : [])]);
          auto.place({ x: x0, z: z0, yaw });
          if (i) await ctx.streets(marks(m).slice(0, 2));
          ctx.ui.objective?.(m.label);
          // the camera rides in this lane: nobody else drives through it for these few seconds
          for (let d = 0; d < 84; d += 7) ctx.clearTraffic({ x: x0 + Math.sin(yaw) * d, y: auto.y, z: z0 + Math.cos(yaw) * d }, 5);
          auto.drive(m.path.slice(1), { speed: 11.5, stop: false, follow: true }).catch(handleSceneCancellation);   // the cut comes before the end of the road
          await ctx.parallel(
            i ? ctx.fade('clear', 0.28) : null,
            (async () => {
              for (const [n, { offset, aim, lens, duration }] of m.cuts.entries()) {
                await ctx.shot({ follow: auto, offset, aim, lens, duration, blend: i || n ? 0 : .4 });
              }
            })(),
          );
          await ctx.fade('black', 0.28);
        }
        ctx.ui.objective?.('');
      },
      end(ctx) {
        ctx.ui.objective?.('');
        const p = ctx.places;
        const auto = ctx.vehicle('Auto');
        auto.place(p.mamaHouse.autoDrop);
        const raghu = ctx.actor('raghu');
        raghu.unseat(p.mamaHouse.autoDrop);
        mountLuggage(raghu);
      },
    },

    // -------------------------------------------------------------------------
    // Scene 8 — Mama ji's House (Digha): tapri, chai, cigarette, courtyard greeting, feet-touch, hug
    // -------------------------------------------------------------------------
    {
      id: 'mamaArrival',
      exposure: 2.3,   // the lane is still in the shade of the houses at this hour
      set: 'mamaHouse',
      hour: 8.2,
      weather: 'clear',
      grade: 'day',
      cast: ['raghu', 'mamaji', 'hawker'],
      skippable: true,
      async setup(ctx) {
        const p = ctx.places;
        const s = ctx.set?.anchors;
        ctx.prefetch([p.mamaHouse]);
        // Park Mama ji's black Bullet in the yard
        ctx.vehicle('Bullet', s?.bulletPark ?? p.mamaHouse.bulletPark);
        const auto = ctx.vehicle('Auto', s.autoDrop);
        ctx.actor('autoDriver').seat(auto, 'driver', { clip: 'sitIdle' });
        const raghu = ctx.actor('raghu', offsetFrom(auto, -1.38, .04, 0));
        await raghu.face(auto, { instant: true });
        mountLuggage(raghu);
        const mamaji = ctx.actor('mamaji', s?.mamaStart ?? p.mamaHouse);
        mamaji.hide();
        const stall = await ctx.set.openTapri();
        ctx.actor('hawker', stall.hawker).play('idle');
      },
      async run(ctx) {
        const s = ctx.set.anchors;
        const raghu = ctx.actor('raghu');
        // actor() also unhides the body. He answers from inside first.
        const mamaji = ctx.actors.get('mamaji');
        const auto = ctx.vehicle('Auto');

        ctx.ambience('house', true, { gain: 0.65, fade: 0.8 });
        ctx.ambience('street', false, { fade: 1.0 });

        // Pay the driver at the lane entrance. Keep both bags with Raghu.
        const counter = s.tapri, vendor = ctx.actor('hawker');
        ctx.fade('clear', .4).catch(handleSceneCancellation);
        await ctx.shot({
          pose: [offsetFrom(counter, 4.5, 1.62, 1.9)],
          look: raghu, aim: [0, .98, 0], lens: 29, duration: 1.55, blend: 0,
        });
        await raghu.play('interact', { loop: false, hold: 0.6, then: 'idle' });
        const autoLeave = auto.drive([offsetFrom(auto, 0, 0, 36)], { speed: 7, stop: false, follow: false })
          .then(() => { auto.pv.group.visible = false; ctx.actors.get('autoDriver')?.hide(); })
          .catch(handleSceneCancellation);
        await ctx.parallel(
          raghu.moveTo(offsetFrom(counter, 0, 0, 1.06), { speed: 1.14, face: vendor }),
          ctx.shot({ pose: [offsetFrom(counter, 4.36, 1.5, 3.14)],
            look: raghu, aim: [0, 1.05, 0], lens: 24, duration: 2.72, blend: 0 }),
        );
        // Release only the handle. The case stands on its wheels at his side.
        raghu.body.freeGrip = true;
        vendor.lookAt(raghu);
        ctx.cue('chaiPour', { gain: .78 });
        await vendor.play('interact', { loop: false, hold: .45, then: 'idle' });
        raghu.play('idle');
        raghu.attach('chaiCup', 'RightHand');
        raghu.body.sip?.(.36);
        await ctx.shot({
          pose: [offsetFrom(counter, 1.88, 1.59, -.1)],
          look: raghu, aim: [0, 1.46, 0], lens: 43, duration: 3.65, blend: 0,
        });
        raghu.detach('chaiCup')?.userData.dispose?.();
        vendor.lookAt(null);
        const cig = raghu.attach('cigarette', 'RightHand');
        cig.userData.setEmber(0);
        await ctx.wait(.85);
        if (!raghu.body.handPose) raghu.attach(cig, 'Head', cig.userData.mounts.lips);
        ctx.cue('lighter', { gain: 0.85 });
        cig.userData.setEmber(1);
        ctx.cue('puff', { gain: 0.85 });
        await ctx.shot({
          pose: [offsetFrom(counter, -1.55, 1.55, .08)],
          look: raghu,
          aim: [0, 1.54, 0],
          lens: 48,
          dof: 1.2,
          duration: 2.0,
          blend: 0,
        });
        raghu.detach(cig)?.userData.dispose?.();
        await ctx.say('raghu', 'Bas Mama, aa gaya aapka chahita bhanja.', { voice: 'ch1_s8_raghu_01' });

        raghu.body.freeGrip = false;
        await ctx.wait(.46);
        await raghu.face(s.gate);
        const walk = raghu.moveTo([offsetFrom(s.gate, -2, -.04, -2.38), offsetFrom(s.gate, 0, -.04, -1.4),
          s.gate, offsetFrom(s.gateInside, -.36, 0, -.1), offsetFrom(s.gateInside, -1.82, 0, -.65)], { speed: 1.47, face: s.mamaDoor });
        await ctx.shot({ pose: [offsetFrom(counter, -5, 1.56, 5.6), offsetFrom(counter, -14, 1.42, 5.6)],
          look: raghu, aim: [0, 1, 0], lens: 32, duration: 7.4, blend: 0 });
        ctx.exposure(1.6);
        await ctx.parallel(walk, autoLeave, ctx.shot({
          pose: [offsetFrom(s.gate, 3.9, 1.78, -6.1)], look: raghu,
          aim: [0, 1.1, 0], lens: 30, duration: 3.4, blend: 0,
        }));
        await ctx.shot({pose: [offsetFrom(s.hugSpot,.84,1.41,-1.7)], look: raghu, aim: [0,.91,0], lens: 27, duration: .36, blend: 0});
        // Leave both bags by the gate before greeting Mama.
        ctx.scene.bags = [];
        raghu.body.lowerBagsAt = raghu.body.time;
        await ctx.wait(.64);
        raghu.play('crouch', { fade: .62 });
        await ctx.wait(.86);
        raghu.body.lowerBagsAt = null;
        raghu.play('idle', { fade: .52 });
        for (const key of ['suitcase', 'duffel']) {
          const bag = raghu.props.get(key);
          if (!bag) continue;
          const floor = raghu.y;
          const world = raghu.group.parent;
          world.attach(bag);
          raghu.detach(key);
          world.add(bag);
          bag.rotation.set(0, raghu.yaw + (key === 'suitcase' ? Math.PI : 0), 0);
          bag.position.y = floor + (key === 'suitcase' ? bag.userData.groundOffset : .32);
          ctx.scene.bags.push(bag);
        }
        await ctx.wait(.5);
        const close = (actor, side, ahead) => ctx.shot({
          pose: [offsetFrom(s.greeting, side, 1.53, ahead)], look: actor,
          aim: [0, 1.48, 0], lens: 44, duration: .28, blend: 0,
        });
        await close(raghu, -.45, -1.48);
        await ctx.say('raghu', 'Arre koi toh mera luggage upar le aao!', { kind: 'shout', voice: 'ch1_s8_raghu_02' });

        mamaji.show(true).place(s.mamaDoor);
        await mamaji.face(raghu,{instant:true});
        await close(mamaji, -1.9, -1.25);
        await ctx.say('mamaji', 'Arre kaun hai subah subah? Kaun Raja ka bhanja aa gaya ab?', { voice: 'ch1_s8_mama_01' });

        // Raghu waits just inside the gate.
        await ctx.parallel(
          mamaji.moveTo(s.greeting, { speed: 1.15, clip: 'stroll', face: s.gate }),
          raghu.face(s.greeting),
          ctx.shot({
            pose: [s.camHug],
            look: mamaji,
            aim: [0, 1.32, 0],
            lens: 38,
            duration: 3.4,
          }),
        );

        // Side reveal + feet-touch (pranam)
        await raghu.moveTo(offsetFrom(s.greeting, 0.0, 0, .895), { speed: 1.35, face: mamaji });
        await mamaji.face(raghu);
        await close(raghu, 1.25, -.66);
        raghu.pose('warm', .88);
        mamaji.pose('warm', .85);
        await ctx.say('raghu', 'Surprise Mama ji! Pair laagu.', { voice: 'ch1_s8_raghu_03' });
        mamaji.pose('lookDown', .75);
        raghu.play('crouch', { fade: .61 });
        await ctx.wait(.32);
        raghu.pose('pranam', 1);
        await ctx.shot({
          pose: [offsetFrom(s.greeting, 3.6, .9, .43)],
          look: raghu,
          aim: [0, .89, .26],
          lens: 26,
          duration: 2.25,
          blend: 0.3,
        });
        mamaji.pose('lookDown', 0);
        raghu.pose('pranam', 0);
        await ctx.wait(.21);
        raghu.play('idle', { fade: .58 });
        // Follow him back up before Mama speaks. The feet-touch framing crops both faces.
        await ctx.shot({
          pose: [s.camHug],
          look: [offsetFrom(s.greeting, 0, 1.42, 0.3)],
          lens: 38,
          duration: 0.45,
          blend: 0.45,
        });

        await close(mamaji, 1.32, 1.15);
        await ctx.say('mamaji', 'Arre Raghu?! Chhe saal baad seedha gate pe! Jeete raho beta!', { voice: 'ch1_s8_mama_02' });

        // Warm hug — framed tight at shoulder level
        // Open arms before contact, step shoulder-to-shoulder and keep faces parallel.
        await ctx.shot({pose: [s.camHug],look: [offsetFrom(s.greeting,0,1.32,.25)],lens: 34,duration:.32,blend:0});
        raghu.body.girth = .062;   // a loose kurta
        raghu.pose('hug', .65);
        mamaji.pose('hug', .65);
        await ctx.wait(.38);
        await raghu.moveTo(offsetFrom(s.greeting, .035, 0, .30), { speed: .62, keepFacing: true });
        await raghu.face(s.greeting.yaw + Math.PI);
        raghu.pose('hug', 1);
        await ctx.wait(.14);
        mamaji.pose('hug', 1);
        await ctx.shot({
          pose: [offsetFrom(s.greeting, 2.26, 1.51, 1.17)],
          look: [offsetFrom(s.greeting, 0, 1.38, 0.2)],
          lens: 41,
          dof: 2.4,
          duration: 2.3,
          blend: 0.35,
        });
        raghu.pose('hug', 0);
        mamaji.pose('hug', 0);
        await ctx.parallel(
          raghu.moveTo(offsetFrom(s.greeting, .04, 0, .68), { speed: .7, face: mamaji, keepFacing: true, clip: 'stroll' }),
          ctx.shot({
            pose: [s.camHug], look: [offsetFrom(s.greeting, 0, 1.34, .34)],
            lens: 36, duration: .65, blend: .6,
          }),
        );

        await close(mamaji, 1.3, 1.08);
        await ctx.say('mamaji', 'Chalo andar chalo, haath-muh dho lo. Phir subah ki chai Marine Drive pe piyenge!', { voice: 'ch1_s8_mama_03' });
        await ctx.parallel(
          ctx.shot({
            pose: [s.camHug], look: mamaji, aim: [0, 1.04, .3],
            lens: 29, duration: 3.7, blend: .55,
          }),
          mamaji.moveTo(s.mamaDoor, { speed: 1.15, clip: 'stroll' }),
          raghu.moveTo(offsetFrom(s.mamaDoor, -.42, -.08, 1.72), { speed: .88, clip: 'stroll', face: mamaji }),
        );
        await ctx.fade('black', 0.65);
      },
      end(ctx) {
        for (const bag of ctx.scene.bags || []) {
          bag.removeFromParent();
          bag.userData.dispose?.();
        }
        ctx.scene.bags = [];
        ctx.ambience('house', false, { fade: 0.3 });
        const raghu = ctx.actor('raghu');
        const mamaji = ctx.actor('mamaji');
        raghu.body.lowerBagsAt = null;
        raghu.body.freeGrip = false;
        mamaji.pose('lookDown', 0);
        raghu.pose('pranam', 0); raghu.pose('hug', 0);
        mamaji.pose('hug', 0);
        mamaji.pose('warm', 0); raghu.pose('warm', 0);
        ctx.actors.get('hawker')?.hide();
        raghu.detach('chaiCup')?.userData.dispose?.();
        raghu.detach('cigarette')?.userData.dispose?.();
        raghu.detach('suitcase'); raghu.detach('duffel');
        ctx.actors?.get?.('autoDriver')?.hide?.();
        if (ctx.vehicles?.has?.('Auto')) ctx.vehicle('Auto').pv.group.visible = false;
      },
    },

    // -------------------------------------------------------------------------
    // Scene 9 — 8:20 AM Bullet Ride (playable with Mama ji on the pillion)
    // -------------------------------------------------------------------------
    {
      id: 'bulletRide',
      set: 'chaiStall',   // the stall they ride to stands there when they arrive
      hour: 8 + 20 / 60,
      weather: 'clear',
      grade: 'day',
      cast: ['raghu', 'mamaji', 'hawker'],
      skippable: false,
      fadeIn: false,
      setup(ctx) {
        const p = ctx.places;
        const s = ctx.set?.anchors;
        const startYaw = Math.atan2(p.bulletRoute[1][0] - p.bulletRoute[0][0], p.bulletRoute[1][1] - p.bulletRoute[0][1]);
        // The auto drops off beside a flyover pier. Park the Bullet further
        // along the same lane so the chase camera clears the pier at rest.
        const startPose = { ...p.bulletGuide[0], yaw: startYaw };
        ctx.prefetch([startPose, p.chaiStall.park]);
        const bullet = ctx.vehicle('Bullet', startPose);
        const raghu = ctx.actor('raghu', s?.gate ?? startPose);
        raghu.detach('suitcase'); raghu.detach('duffel');
        raghu.seat(bullet, 'driver', { clip: 'ride' });
        const mamaji = ctx.actor('mamaji', s?.gate ?? startPose);
        mamaji.show(true).seat(bullet, 'pillion', { clip: 'ride' });
        ctx.actor('hawker', s?.hawker ?? p.chaiStall.counter).play('interact');
      },
      async run(ctx) {
        const p = ctx.places;
        const bullet = ctx.vehicle('Bullet');
        const raghu = ctx.actor('raghu');
        const mamaji = ctx.actor('mamaji');

        ctx.cue('bulletStart', { gain: 0.9 });
        ctx.ambience('riverMorning', true, { gain: 0.5, fade: 1.5 });

        await ctx.parallel(
          ctx.fade('clear', 0.6),
          ctx.shot({
            pose: [offsetFrom(bullet, 2.1, 1.46, .38)],
            look: bullet,
            aim: [0, 1.39, -.38],
            lens: 42,
            duration: 1.6,
            blend: 0,
          }),
        );
        await ctx.say('mamaji', 'Chalo bhanje, aaj tum bike chalao. Seedha Marine Drive chalte hain chai peene!', { voice: 'ch1_s9_mama_01' });

        await ctx.playable({
          mode: 'drive',
          vehicle: bullet,
          route: p.bulletGuide,
          marker: p.chaiStall.park,
          radius: 5,
          until: ({ near, car }) => near(p.chaiStall.park, 5) && Math.abs(car.y - p.chaiStall.park.y) < 2 && Math.abs(car.speed) < 1,
          objective: 'Mama ji ke saath Marine Drive jaao aur chai stall par bike roko',
        });

        // Disembark cleanly near the stall
        bullet.halt();
        raghu.unseat(offsetFrom(bullet, 1.2, 0, 0));
        mamaji.unseat(offsetFrom(bullet, -1.2, 0, 0));
        // Mama ji goes ahead to the counter; Raghu is the player's
        const stand = ctx.set?.anchors;
        if (stand) mamaji.moveTo(stand.mamaStand, { speed: 1.25 }).catch(handleSceneCancellation);
        ctx.clearPeople(p.chaiStall.counter, 4);
        await ctx.playable({
          mode: 'foot',
          at: { x: raghu.x, y: raghu.y, z: raghu.z, yaw: p.chaiStall.yaw + Math.PI },
          marker: stand?.raghuStand ?? p.chaiStall.counter,
          radius: 1.5,
          objective: 'Mama ji ke saath chai stall tak jaao',
        });
      },
      end(ctx) {
        const p = ctx.places;
        const bullet = ctx.vehicle('Bullet');
        bullet.place(p.chaiStall.park);
        const raghu = ctx.actor('raghu');
        const mamaji = ctx.actor('mamaji');
        raghu.unseat(offsetFrom(p.chaiStall.park, -1.2, 0, 0));
        mamaji.unseat(offsetFrom(p.chaiStall.park, 1.2, 0, 0));
      },
    },

    // -------------------------------------------------------------------------
    // Scene 10 — Chai at Marine Drive
    // -------------------------------------------------------------------------
    {
      id: 'chaiEnding',
      set: 'chaiStall',
      hour: 8.5,
      weather: 'clear',
      grade: 'day',
      cast: ['raghu', 'mamaji', 'hawker'],
      skippable: true,
      setup(ctx) {
        const p = ctx.places;
        const s = ctx.set?.anchors;
        ctx.prefetch([p.chaiStall.counter]);
        ctx.vehicle('Bullet', s?.park ?? p.chaiStall.park);
        const hawker = ctx.actor('hawker', s?.hawker ?? p.chaiStall.counter);
        hawker.play('interact');
        const raghu = ctx.actor('raghu', s?.raghuStand ?? p.chaiStall.counter);
        const mamaji = ctx.actor('mamaji', s?.mamaStand ?? p.chaiStall.counter);
        raghu.face(mamaji).catch(handleSceneCancellation);
        mamaji.face(raghu).catch(handleSceneCancellation);
      },
      async run(ctx) {
        const s = ctx.set.anchors;
        const raghu = ctx.actor('raghu');
        const mamaji = ctx.actor('mamaji');
        ctx.ambience('riverMorning', true, { gain: 0.72, fade: 0.8 });

        ctx.clearPeople(s.counter, 5, 0.4);
        ctx.cue('chaiPour', { gain: 0.85 });
        raghu.attach('chaiCup', 'RightHand');
        mamaji.attach('chaiCup', 'RightHand');
        raghu.play('idle');
        mamaji.lookAt(raghu).pose('warm', .6).play('idle');

        await ctx.shot({
          pose: [s.camCounter, s.camPair],
          look: [s.pairFocus],
          lens: 40,
          duration: 3.4,
          blend: 0.5,
        });

        raghu.lookAt(mamaji).pose('warm', .7);
        await ctx.shot({ pose: [s.camRiver], look: mamaji, aim: [0, 1.36, .2], lens: 53, duration: .38, blend: .38 });
        await ctx.say('mamaji', 'Dekh Raghu... yeh shehar pehle thoda tedha lagta hai, par ek baar apna bana lo toh chhodta nahi.', { voice: 'ch1_s10_mama_01' });
        await ctx.shot({ pose: [s.camCounter], look: raghu, aim: [0, 1.46, 0], lens: 47, duration: .32, blend: 0 });
        mamaji.body.sip?.(.35);
        await ctx.say('raghu', 'Sahi bole Mama ji. Chashma gaya toh kya hua... nazar toh abhi bhi tez hai!', { voice: 'ch1_s10_raghu_01' });
      },
      end(ctx) {
        ctx.ambience('riverMorning', false, { fade: 0.4 });
        ctx.music('off');
        for (const id of ['raghu', 'mamaji']) ctx.actor(id).lookAt(null).pose('warm', 0).detach('chaiCup')?.userData.dispose?.();
        ctx.actors?.get?.('hawker')?.hide?.();
      },
    },
    ...continuation,
  ],
};

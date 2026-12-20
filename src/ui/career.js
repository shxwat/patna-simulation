import { prices, label, fresh, restore, saveKey } from '../gameplay/career-save.js';
import { checkpoints, earnings, resumeAct } from '../story/progress.js';

const money = (n) => '₹' + n.toLocaleString('en-IN');
const button = (action, name, disabled = false) =>
  `<button data-do="${action}" ${disabled ? 'disabled' : ''}>${name}</button>`;
const row = (title, desc, cta) =>
  `<article><div><strong>${title}</strong><small>${desc}</small></div>${cta}</article>`;
const tabs = ['Story', 'Garage', 'Property'];

export function createCareer(game) {
  const { hud } = game;
  let s = fresh(),
    saved = true;
  try {
    s = restore(localStorage.getItem(saveKey));
  } catch {
    saved = false;
  }
  // Keep the original run in its usual save slot so older builds can still resume it.
  let pausedRun = s.run && s.run.id !== 'arrival' ? s.run : null;
  if (pausedRun) {
    s.run = restore(JSON.stringify({ ...s, run: s.arrivalCheckpoint })).run;
    if (s.run?.id !== 'arrival') s.run = null;
    delete s.arrivalCheckpoint;
  }
  const resume = resumeAct(s);
  if (resume && !s.run) s.run = { id: 'arrival', i: 0, left: 0, elapsed: 0, hits: 0, scene: resume };
  if (s.run) s.run.scene = resume;
  const arrivalComplete = () => s.act1Complete === true;
  function playArrival() {
    return startCineChapter(arrivalComplete() && !s.run, s.run?.scene);
  }
  function save() {
    if (arrivalComplete() && !s.run && !storyPlaying) {
      const pose = game.safeFootPose?.();
      if (pose) s.freePose = pose;
    }
    try {
      localStorage.setItem(
        saveKey,
        JSON.stringify(pausedRun ? { ...s, run: pausedRun, arrivalCheckpoint: s.run } : s)
      );
      saved = true;
    } catch {
      saved = false;
    }
  }
  const panel = document.createElement('section');
  panel.id = 'career';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Patna career');
  document.body.append(panel);
  let active = false,
    tab = 0,
    vehicle,
    notice = '',
    flush = 0,
    damageCd = 0;
  function status() {
    return `${Math.ceil(s.fuel)}% fuel · ${Math.ceil(s.health)}% condition`;
  }
  function paint() {
    const chapter = checkpoints.get(s.run?.scene);
    const completed = arrivalComplete() ? 3 : (chapter?.number ?? 1) - 1;
    let body;
    if (!active || tab === 0) {
      const action = s.run ? 'Continue' : arrivalComplete() ? 'Replay Act 1' : 'Start';
      body = `<section class="career-cover"><small>ACT 1 · ${chapter ? 'CHAPTER ' + chapter.number : completed ? 'COMPLETE' : 'CHAPTER 1'}</small>
        <h2>${chapter?.title ?? 'Naya Shehar'}</h2><div>${chapter?.detail ?? 'Apna Shehar, Apna Raaj'}</div>
        ${button('arrival', action)}</section>`;
    } else if (tab === 1) {
      body = row(
        'Roadside service',
        status() + ' · shared across rides',
        button('fuel', 'Fuel ₹300', s.fuel >= 100) +
          button('repair', 'Repair ₹500', s.health >= 100 && !game.car.condition && !game.car.panelHits)
      );
      body += row(
        'Engine upgrade',
        label(s.ride) + ' · +15% acceleration',
        button('tune', s.tuned.includes(s.ride) ? 'Installed' : '₹1,200', s.tuned.includes(s.ride))
      );
      for (const [id, cost] of Object.entries(prices)) {
        const owned = s.owned.includes(id);
        body += row(
          label(id),
          owned ? 'Owned' : 'Dealership',
          button('ride-' + id, owned ? (id === s.ride ? 'Recall' : 'Drive') : money(cost))
        );
      }
    } else {
      body = row(
        'Boring Road flat',
        'Rental income · ₹250 per completed act',
        button('flat', s.home ? 'Owned' : '₹12,000', s.home)
      );
    }
    const count = 3;
    const progress = Math.round((completed * 100) / count);
    panel.innerHTML = `<div class="book"><header><div><small>PATNA　 /　 ${completed} OF ${count}</small><h2>${money(s.cash)}　·　${s.rep} REP</h2></div>${button('close', 'Resume ×')}</header>
      <div class="chapters"><div style="width:${progress}%"></div></div>
      ${active ? '<nav>' + tabs.map((n, i) => button('tab' + i, n, i === tab)).join('') + '</nav>' : ''}
      <div class="pages">${!saved ? '<p>Save unavailable · progress may be lost</p>' : ''}${notice ? '<p>' + notice + '</p>' : ''}
      ${body}</div></div>`;
  }
  function toggle() {
    if (panel.hidden && !game.allowed()) return;
    panel.hidden = !panel.hidden;
    game.pause(!panel.hidden);
    if (!panel.hidden) {
      paint();
      panel.querySelector('button').focus({ preventScroll: true });
    } else {
      notice = '';
    }
  }
  function swap(id) {
    vehicle = game.replace(id);
    if (s.tuned.includes(id)) vehicle.driveForce *= 1.15;
  }
  function buy(cost, apply) {
    if (s.cash < cost) {
      notice = 'Balance kam hai.';
      return;
    }
    s.cash -= cost;
    apply();
    save();
  }
  let storyPlaying = false;
  function startCineChapter(isReplay = false, resumeScene = null) {
    if (!game.story || storyPlaying) return;
    tab = 0;
    storyPlaying = true;
    active = true;
    const startedAt = performance.now();
    if (!isReplay && !resumeScene) {
      s.run = { id: 'arrival', i: 0, left: 0, elapsed: 0, hits: 0, alerted: false, scene: null };
      save();
    }
    if (!panel.hidden) toggle();
    game.story
      .play('arrival', {
        resume: resumeScene ?? undefined,
        onScene: (sceneId) => {
          if (!isReplay && s.run?.id === 'arrival') {
            // Checkpoint and balance are persisted together. Reloading a scene
            // or replaying the act must never pay a completed shift twice.
            const shift = earnings[s.run.scene];
            if (shift?.next === sceneId) s.cash += shift.amount;
            s.run.scene = sceneId;
            save();
          }
        },
        onDone: (res) => {
          storyPlaying = false;
          if (res?.completed) {
            const elapsed = Math.round(((performance.now() - startedAt) / 1000) * 100) / 100;
            const prev = s.records.arrival;
            s.records.arrival = {
              wins: (prev?.wins || 0) + 1,
              time: Math.min(prev?.time ?? Infinity, elapsed),
              grade: 'S',
            };
            if (!prev?.wins) s.rep += 10;
            if (s.home && !isReplay) s.cash += 250;
            s.chapter = Math.max(1, s.chapter);
            s.act1Complete = true;
            s.run = null;
            save();
            hud.toast('Act 1 complete · Apna Shehar, Apna Raaj', 5);
          } else {
            // A stopped chapter is resumable from its latest onScene save.
            save();
            hud.toast('Story paused · Pause → Progress', 4);
          }
        },
      })
      .catch((err) => {
        storyPlaying = false;
        // Loading can reject before the director has entered a single scene.
        // Keep any previous checkpoint and make a retry available from the pause menu.
        save();
        hud.toast('Story could not load · Pause → Progress to retry', 5);
        console.error('[career story]', err);
      });
  }
  panel.onclick = (e) => {
    const a = e.target.closest('button')?.dataset.do;
    if (!a || !panel.contains(e.target) || e.target.closest('button').disabled) return;
    notice = '';
    if (a === 'close') return toggle();
    if (a === 'arrival') return playArrival();
    if (/^tab[0-2]$/.test(a)) tab = Number(a.slice(-1));
    else if (a === 'fuel' || a === 'repair') {
      const field = a === 'fuel' ? 'fuel' : 'health',
        cost = a === 'fuel' ? 300 : 500;
      if (a === 'repair' && ((!game.driving && !game.nearCar) || game.car.speed > 1 || game.burning())) {
        notice = 'Stop beside the vehicle and wait for any fire to go out.';
      } else if (s.cash < cost && s[field] < 10) {
        s[field] = 15;
        if (a === 'repair') game.assist();
        notice = 'Emergency assistance · 15%';
        save();
      } else
        buy(cost, () => {
          s[field] = 100;
          if (a === 'repair') game.repair();
        });
    } else if (a === 'flat')
      buy(12000, () => {
        s.home = true;
      });
    else if ((a === 'tune' || a.startsWith('ride-')) && active) {
      if (!game.driving && !game.nearCar) notice = 'Gaadi ke paas aao.';
      else if (game.driving && game.car.speed > 1.5) notice = 'Pehle gaadi roko.';
      else if (a === 'tune')
        buy(1200, () => {
          s.tuned.push(s.ride);
          swap(s.ride);
        });
      else if (a.startsWith('ride-')) {
        const id = a.slice(5),
          owned = s.owned.includes(id);
        buy(owned ? 0 : prices[id], () => {
          if (!owned) s.owned.push(id);
          s.ride = id;
          swap(id);
        });
      }
    }
    paint();
  };
  function update(dt) {
    const car = game.car;
    const driving = game.driving && car === vehicle;
    if (driving) {
      s.fuel = Math.max(0, s.fuel - (car.speed * dt) / 500);
      damageCd -= dt;
      if (car.impact > 5 && damageCd <= 0) {
        s.health = Math.max(0, s.health - (car.impact - 4) * 1.2);
        damageCd = 0.7;
        if (s.run) s.run.hits++;
      }
    }
    if ((flush += dt) > 5) {
      flush = 0;
      save();
    }
  }
  window.addEventListener('pagehide', () => {
    if (active) save();
  });
  return {
    toggle,
    get entry() {
      const chapter = checkpoints.get(s.run?.scene);
      return {
        canContinue: !!s.run || arrivalComplete(),
        hasProgress: !!pausedRun || !!s.run || arrivalComplete(),
        detail: chapter ? chapter.title + ' · ' + chapter.detail : 'Patna · Act 1 complete',
      };
    },
    resetProgress() {
      pausedRun = null;
      s = fresh();
    },
    continueWorld() {
      active = true;
      if (s.freePose) game.resumeFoot(s.freePose);
    },
    enterStory: playArrival,
    get workshopFee() {
      return active ? 500 : 0;
    },
    get needsRepair() {
      return active && s.health < 100;
    },
    workshop() {
      if (!active) return true;
      if (s.cash < 500) return false;
      buy(500, () => {
        s.health = 100;
      });
      return true;
    },
    fine(amount) {
      if (!active) return 0;
      const paid = Math.min(s.cash, amount);
      s.cash -= paid;
      s.cleanStreak = 0;
      save();
      return paid;
    },
    update(dt) {
      if (active && !storyPlaying) update(dt);
    },
    get open() {
      return !panel.hidden;
    },
    get state() {
      return s;
    },
    get priority() {
      return game.traffic.priorityVehicle;
    },
    get stalled() {
      return active && vehicle === game.car && (!s.fuel || !s.health);
    },
  };
}

import { label, fresh, restore } from '../gameplay/career-save.js';
import { account } from './account.js';
import { trapFocus } from './focus.js';
import { checkpoints, earnings, resumeAct } from '../story/progress.js';
import { storyMode } from '../story/enabled.js';
import { garage, garageIds, garageType } from '../vehicles/catalog.js';
import { specFor } from '../vehicles/vehicle-specs.js';

const money = (n) => '₹' + n.toLocaleString('en-IN');
const button = (action, name, disabled = false) =>
  `<button data-do="${action}" ${disabled ? 'disabled' : ''}>${name}</button>`;
const row = (title, desc, cta) =>
  `<article><div><strong>${title}</strong><small>${desc}</small></div>${cta}</article>`;
const tabs = ['Story', 'Garage', 'Property'];
// Free roam has no jobs to earn from, so services cost nothing while the story is hidden.
const fee = (n) => (storyMode ? n : 0);
const priced = (name, n) => name + (fee(n) ? ' ' + money(n) : '');
const figures = (id) => {
  const s = specFor(garageType(id), id);
  return `${s.top}\u00a0km/h · ${Math.round(s.kw * 1.36)}\u00a0PS · ${s.mass.toLocaleString('en-IN')}\u00a0kg`;
};

export function createCareer(game) {
  const { hud } = game;
  let s, saved, pausedRun, slot;
  function read() {
    s = fresh();
    saved = true;
    slot = account.slot;
    try {
      s = restore(localStorage.getItem(slot));
    } catch {
      saved = false;
    }
    // Keep the original run in its usual save slot so older builds can still resume it.
    pausedRun = s.run && s.run.id !== 'arrival' ? s.run : null;
    if (pausedRun) {
      s.run = restore(JSON.stringify({ ...s, run: s.arrivalCheckpoint })).run;
      if (s.run?.id !== 'arrival') s.run = null;
      delete s.arrivalCheckpoint;
    }
    const resume = resumeAct(s);
    if (resume && !s.run) s.run = { id: 'arrival', i: 0, left: 0, elapsed: 0, hits: 0, scene: resume };
    if (s.run) s.run.scene = resume;
  }
  read();
  const arrivalComplete = () => s.act1Complete === true;
  // With the story hidden an unfinished act stays in the save, and free roam goes on beside it.
  const roaming = () => !storyMode || (arrivalComplete() && !s.run);
  function playArrival() {
    return startCineChapter(arrivalComplete() && !s.run, s.run?.scene);
  }
  function save() {
    if (account.leaving) return;
    if (roaming() && !storyPlaying) {
      const pose = game.safePose?.();
      if (pose) s.freePose = pose;
    }
    s.at = Date.now();
    const full = pausedRun ? { ...s, run: pausedRun, arrivalCheckpoint: s.run } : s;
    try {
      localStorage.setItem(slot, JSON.stringify(full));
      saved = true;
    } catch {
      saved = false;
    }
    account.keep(slot, full);
  }
  const panel = document.createElement('section');
  panel.id = 'career';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Patna career');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  document.body.append(panel);
  trapFocus(panel, () => !panel.hidden);
  let active = false,
    tab = 0,
    shelf = 'all',
    vehicle,
    notice = '',
    flush = 0,
    damageCd = 0;
  function status() {
    return `${Math.ceil(s.fuel)}% fuel · ${Math.ceil(s.health)}% condition`;
  }
  // The upgrade goes on the vehicle at hand, which can be one taken off the street. On foot it is the one left behind.
  const atHand = () => {
    const id = active || game.driving || game.nearCar ? game.car.variant : s.ride;
    return garageIds.includes(id) ? id : null;
  };
  function paint() {
    const here = atHand();
    const chapter = checkpoints.get(s.run?.scene);
    const completed = arrivalComplete() ? 3 : (chapter?.number ?? 1) - 1;
    let body;
    if (storyMode && (!active || tab === 0)) {
      const action = s.run ? 'Continue' : arrivalComplete() ? 'Replay Act 1' : 'Start';
      body = `<section class="career-cover"><small>ACT 1 · ${chapter ? 'CHAPTER ' + chapter.number : completed ? 'COMPLETE' : 'CHAPTER 1'}</small>
        <h2>${chapter?.title ?? 'Naya Shehar'}</h2><div>${chapter?.detail ?? 'Apna Shehar, Apna Raaj'}</div>
        ${button('arrival', action)}</section>`;
    } else if (!storyMode || tab === 1) {
      body = row(
        'Roadside service',
        status() + ' · shared across rides',
        button('fuel', priced('Fuel', 300), s.fuel >= 100) +
          button('repair', priced('Repair', 500), s.health >= 100 && !game.car.condition && !game.car.panelHits)
      );
      if (here) body += row(
        'Engine upgrade',
        label(here) + ' · +15% power',
        button('tune', s.tuned.includes(here) ? 'Installed' : fee(1200) ? money(1200) : 'Install', s.tuned.includes(here))
      );
      const chips = [['all', 'All'], ...garage]
        .map(([key, name]) => `<button data-do="shelf-${key}" aria-pressed="${shelf === key}">${name}</button>`)
        .join('');
      body += `<div class="shelves" role="group" aria-label="Vehicle type">${chips}</div><div class="cars">`;
      for (const [key, , ids] of garage) {
        if (shelf !== 'all' && shelf !== key) continue;
        for (const id of ids)
          body += `<button class="car" data-do="ride-${id}" ${id === here ? 'aria-current="true"' : ''}>
            <img src="./assets/ui/garage/${id}.webp" alt="" width="320" height="180" loading="lazy" decoding="async">
            <strong>${label(id)}</strong><small>${figures(id)}</small></button>`;
      }
      body += '</div>';
    } else {
      body = row(
        'Boring Road flat',
        'Rental income · ₹250 per completed act',
        button('flat', s.home ? 'Owned' : '₹12,000', s.home)
      );
    }
    const count = 3;
    const progress = Math.round((completed * 100) / count);
    const scrolled = panel.querySelector('.pages')?.scrollTop ?? 0,
      slid = panel.querySelector('.shelves')?.scrollLeft ?? 0;
    panel.innerHTML = `<div class="book"><header><div>${storyMode ? `<small>Patna · ${completed} of ${count}</small><h2>${money(s.cash)} · ${s.rep} REP</h2>` : `<small>Patna</small><h2>Garage</h2>`}</div>${button('close', 'Resume')}</header>
      ${storyMode ? `<div class="chapters"><div style="width:${progress}%"></div></div>` : ''}
      ${active && storyMode ? '<nav>' + tabs.map((n, i) => button('tab' + i, n, i === tab)).join('') + '</nav>' : ''}
      <div class="pages">${!saved ? '<p>Save unavailable · progress may be lost</p>' : ''}
      ${body}</div>${notice ? `<p class="answer" role="alert">${notice}</p>` : ''}</div>`;
    panel.querySelector('.pages').scrollTop = scrolled;
    const shelves = panel.querySelector('.shelves');
    if (shelves) shelves.scrollLeft = slid;
    back();
  }
  // The filters stay at the top of the list; once cars pass under them they need a back of their own.
  const shelvesAt = () => {
    const [pages, shelves, cars] = ['.pages', '.shelves', '.cars'].map((c) => panel.querySelector(c));
    return cars.offsetTop - pages.offsetTop - shelves.offsetHeight;
  };
  function back() {
    const shelves = panel.querySelector('.shelves');
    shelves?.classList.toggle('over', panel.querySelector('.pages').scrollTop > shelvesAt() + 2);
  }
  panel.addEventListener('scroll', back, true);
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
    const next = game.replace(id);
    if (!next) {
      notice = 'No room here. Move to an open road.';
      return false;
    }
    vehicle = next;
    return true;
  }
  function buy(cost, apply) {
    if (s.cash < cost) {
      notice = 'Not enough money.';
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
        cost = fee(a === 'fuel' ? 300 : 500);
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
    else if (a.startsWith('shelf-')) {
      shelf = a.slice(6);
      const pages = panel.querySelector('.pages');
      pages.scrollTop = Math.min(pages.scrollTop, shelvesAt());
    } else if ((a === 'tune' || a.startsWith('ride-')) && active) {
      if (game.driving && game.car.speed > 1.5) notice = 'Stop the vehicle first.';
      else if (a === 'tune') {
        if (!game.driving && !game.nearCar) notice = 'Go to the vehicle first.';
        else
          buy(fee(1200), () => {
            s.tuned.push(atHand());
          });
      } else if (swap(a.slice(5))) {
        s.ride = a.slice(5);
        save();
        if (!panel.hidden) return toggle();
      }
    }
    paint();
    // the repaint replaced the pressed button: keep the keyboard on its successor
    (panel.querySelector(`[data-do="${a}"]:not(:disabled)`) ?? panel.querySelector('button')).focus({ preventScroll: true });
  };
  function update(dt) {
    const car = game.car;
    const driving = game.driving && car === vehicle;
    if (game.driving) car.tune = s.tuned.includes(car.variant) ? 1.15 : 1;
    if (driving) {
      s.fuel = Math.max(0, s.fuel - (car.speed * dt) / 500);
      damageCd -= dt;
      if (car.impact > 5 && damageCd <= 0) {
        s.health = Math.max(0, s.health - (car.impact - 4) * 1.2);
        damageCd = 0.7;
        if (s.run && storyMode) s.run.hits++;
      }
    }
    if ((flush += dt) > 5) {
      flush = 0;
      save();
    }
  }
  window.addEventListener('pagehide', () => {
    if (active) save();
    account.flush();
  });
  // Another player on the title: their save. Once the game runs it stays with the one it began with.
  account.onChange(() => {
    if (!active && account.slot !== slot) read();
  });
  return {
    toggle,
    get entry() {
      const chapter = checkpoints.get(s.run?.scene);
      return {
        canContinue: !storyMode || !!s.run || arrivalComplete() || !!s.freePose,
        hasProgress: !!pausedRun || !!s.run || arrivalComplete() || !!s.freePose,
        title: storyMode || s.freePose ? 'Continue' : 'Play',
        detail: !storyMode || (!chapter && !arrivalComplete()) ? 'Patna · Free roam'
          : chapter ? chapter.title + ' · ' + chapter.detail : 'Patna · Act 1 complete',
      };
    },
    // saves now and tells whether this browser keeps it
    keep() {
      if (active) save();
      account.flush();
      return active && saved;
    },
    resetProgress() {
      pausedRun = null;
      s = fresh();
    },
    continueWorld() {
      active = true;
      if (s.freePose) game.resumeAt(s.freePose);
    },
    enterStory: playArrival,
    get workshopFee() {
      return active ? fee(500) : 0;
    },
    get needsRepair() {
      return active && s.health < 100;
    },
    workshop() {
      if (!active) return true;
      if (s.cash < fee(500)) return false;
      buy(fee(500), () => {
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

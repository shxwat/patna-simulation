// Who drives on which road in Patna: the share of each kind by road, lane side and hour. Plain data and three small
// readers. Buses and heavy lorries are left out of moving traffic (the owner's decision).
//
// Where a number comes from:
//   PUB  Sustainability 2026, 18, 10941 (nine Patna corridors): two-wheelers 34-47 %, three-wheelers with e-rickshaws
//        28-56 %, cars 11-37 %. Highest car share Bailey Road (37), highest three-wheeler share Kankarbagh (56). The paper
//        prints no table per road: the other two numbers of those two roads follow because the three must make 100.
//   FRA  Patel and Joshi 2015, Fraser Road: two-wheelers 31 %, three-wheelers 20, cars 14, bicycles 19, cycle-rickshaws 13.
//        Here without the pedal traffic. E-rickshaws were not counted apart then.
//   CNT  moving vehicles counted on still frames of public ride videos, each vehicle once (n = how many). Small counts:
//        read them as plus or minus 10 points and more.
//   EST  an estimate. The split of cars into hatch, sedan and SUV is an estimate on every road.
// auto = CNG auto, erick = e-rickshaw, goods = the small loader ('truck' in traffic.js).
export const ROADS = {
  marine:     { bike: .46, car: .37, auto: .08, erick: .03, goods: .06, from: 'CNT n=39: 18 14 3 1 3' },
  bailey:     { bike: .33, car: .37, auto: .20, erick: .08, goods: .02, from: 'PUB car 37, three-wheelers 28; CNT n=93: 28 36 21 6 2 for auto : e-rickshaw' },
  boring:     { bike: .38, car: .27, auto: .22, erick: .11, goods: .02, from: 'CNT n=24 (evening): 8 7 7 2 0, kept inside the PUB ranges' },
  kankarbagh: { bike: .33, car: .11, auto: .20, erick: .34, goods: .02, from: 'PUB three-wheelers 56 with goods taken out of them; CNT n=44: 16 9 4 15 0 for auto : e-rickshaw' },
  junction:   { bike: .47, car: .21, auto: .18, erick: .12, goods: .02, from: 'CNT n=62: 31 14 9 8 0' },
  fraser:     { bike: .46, car: .21, auto: .19, erick: .11, goods: .03, from: 'FRA 31 : 14 : 20 of motor traffic; auto : e-rickshaw EST' },
  kurji:      { bike: .34, car: .15, auto: .25, erick: .24, goods: .02, from: 'CNT n=41: 13 6 11 11 0' },
  ashok:      { bike: .38, car: .13, auto: .22, erick: .25, goods: .02, from: 'EST from Kurji, the same road; CNT only n=10: 5 1 1 3 0' },
  city:       { bike: .40, car: .23, auto: .18, erick: .17, goods: .02, from: 'EST inside the PUB ranges' },
};
export const CARS = { marine: { hatch: .32, sedan: .36, suv: .32 }, city: { hatch: .46, sedan: .36, suv: .18 } };   // EST

// Three-wheelers keep to the kerb where a carriageway has two lanes: half as many again there, half as many in the
// other lane. The mean of the two lanes is the road's own share. SEEN on every ride, the size is EST.
export const KERB = .5;

// By hour (hours of the day, up to 24 = midnight). m weighs the kinds, speed is the pace against the midday one.
// speed: PUB, mean spot speed 28.3 km/h off-peak, 19.3 in the morning peak, 15.9 in the evening peak. Night: EST.
// Boring Road's evening rider read 16.8 km/h on average (CNT, 25 readings of the speedometer).
export const HOURS = [
  { until: 5.5,  m: { bike: 2.4, car: .65, auto: .25, erick: .1, goods: 2.2 }, speed: 1.15 },   // EST, as nightMix in city-life.js
  { until: 8.5,  m: {}, speed: 1 },
  { until: 11,   m: {}, speed: .68 },
  { until: 17,   m: {}, speed: 1 },
  { until: 21,   m: {}, speed: .56 },
  { until: 22,   m: {}, speed: .85 },
  { until: 24,   m: { bike: 2.4, car: .65, auto: .25, erick: .1, goods: 2.2 }, speed: 1.15 },
];
// Free speeds in km/h, for tuning. FRA: Fraser Road means of 2015. The e-rickshaw's 25 km/h is the legal top speed.
export const SPEEDS = { bike: 37.8, car: 39.9, auto: 31, erick: 21, goods: 31.5, erickTop: 25 };
export const ROAD_SPEEDS = { exhibitionPeak: 7, commercial: 18.3, institutional: 21.6, residential: 23.6 };   // PUB, km/h

// The mapped street name, with a place (game metres) where one name covers two different roads.
export function roadOf(name = '', x = 0, z = 0) {
  if (/^station road/i.test(name) || (x + 1690) ** 2 + (z + 205) ** 2 < 300 ** 2) return 'junction';
  if (/^(jp |j\.? ?p\.? )?ganga path|marine drive|^atal path|setu/i.test(name)) return 'marine';
  if (/^bailey|^nehru path/i.test(name)) return 'bailey';
  if (/^(east |west )?boring/i.test(name)) return 'boring';
  if (/kankar ?bagh/i.test(name)) return 'kankarbagh';
  if (/^(fraser|dak bung|exhibition)/i.test(name)) return 'fraser';
  if (/^ashok raj\s*path/i.test(name)) return z < -1000 ? 'kurji' : 'ashok';
  return 'city';
}

// { bike, hatch, sedan, suv, auto, erick, truck } adding up to 1. side: 'kerb', 'fast' or nothing for a single lane.
export function shares(road, side, hour = 12) {
  const r = ROADS[road] || ROADS.city, m = HOURS.find((h) => hour < h.until)?.m ?? {}, three = r.auto + r.erick;
  const lean = side === 'kerb' ? KERB : side === 'fast' ? -KERB : 0, rest = 1 - lean * three / (1 - three);
  const w = {
    bike: r.bike * rest * (m.bike ?? 1), car: r.car * rest * (m.car ?? 1), auto: r.auto * (1 + lean) * (m.auto ?? 1),
    erick: r.erick * (1 + lean) * (m.erick ?? 1), truck: r.goods * rest * (m.goods ?? 1),
  };
  const all = w.bike + w.car + w.auto + w.erick + w.truck, c = CARS[road] || CARS.city;
  return {
    bike: w.bike / all, hatch: w.car * c.hatch / all, sedan: w.car * c.sedan / all, suv: w.car * c.suv / all,
    auto: w.auto / all, erick: w.erick / all, truck: w.truck / all,
  };
}
export function pick(share, u) {
  for (const k in share) if ((u -= share[k]) < 0) return k;
  return 'bike';
}

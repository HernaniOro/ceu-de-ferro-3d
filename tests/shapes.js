'use strict';
/* the sim's hot objects keep few hidden classes (cf-desempenho): the soldiers (addMan), their minds (manBrain), the vehicles (addVehicle) and
   their minds (brain) are made with every field the battle gives them later, as undefined, and nobody deletes one. Each field that came in its
   own order made a V8 hidden class of its own (214 for 240 soldiers, one a vehicle), and every read of m.x in the step was a slow lookup:
   with them the step costs about 40% less. A field that a new feature sets later and is not in the literal only adds classes; this test
   says which, so it goes into the literal. Past 128 fields V8 keeps the object as a dictionary, slower than all of it: checked too */
const v8 = require('v8'); v8.setFlagsFromString('--allow-natives-syntax');
const H = require('./harness'), ok = H.ok;
const same = new Function('a', 'b', 'return %HaveSameMap(a, b)'), fast = new Function('o', 'return %HasFastProperties(o)');
const classes = l => { const reps = []; let slow = 0; for (const o of l) { if (!o) continue; if (!fast(o)) slow++; if (!reps.some(r => same(r, o))) reps.push(o); } return { n: l.filter(Boolean).length, cls: reps.length, slow, reps }; };
/* the fields some of the classes have and others not: what to add to the literal */
const extra = r => { const all = r.reps.map(o => new Set(Object.keys(o))); return [...new Set(all.flatMap(s => [...s]))].filter(k => !all.every(s => s.has(k))).slice(0, 12).join(' '); };

for (const [nm, mk] of [['AI × AI, hoje', C => C.newState('modern', null, { watch: 1 })], ['de tanque, hoje', C => C.newState('modern', 'abrams', { cls: 'tank', N: 2 })], ['AI × AI, 1944', C => C.newState('ww2', null, { watch: 1 })]]) {
  console.log('-- ' + nm + ': 45 s of battle --');
  const C = H.load({ seed: 11, eco: 1, ff: 1, lg: 1, rec: 1, mapv: 4 }); mk(C); C.run(45);
  const S = C.$('S');
  const men = classes(S.men), mai = classes(S.men.map(m => m.ai)), units = classes(S.units), uai = classes(S.units.map(u => u.ai));
  ok(men.slow === 0 && mai.slow === 0 && units.slow === 0 && uai.slow === 0, 'no soldier, vehicle or mind is a dictionary (' + [men, mai, units, uai].map(r => r.slow).join(', ') + ' slow)');
  ok(men.cls <= 8, 'the ' + men.n + ' soldiers have ' + men.cls + ' hidden classes (8 at most)' + (men.cls > 8 ? '; fields to add to addMan: ' + extra(men) : ''));
  ok(mai.cls <= 2, 'their minds ' + mai.cls + ' (2 at most)' + (mai.cls > 2 ? '; fields to add to manBrain: ' + extra(mai) : ''));
  ok(units.cls <= 3, 'the ' + units.n + ' vehicles ' + units.cls + ' (3 at most)' + (units.cls > 3 ? '; fields to add to addVehicle: ' + extra(units) : ''));
  ok(uai.cls <= 2, 'their minds ' + uai.cls + ' (2 at most)' + (uai.cls > 2 ? '; fields to add to brain: ' + extra(uai) : ''));
}

console.log('-- the literals stay under the dictionary line --');
{
  const C = H.load({ seed: 3 }); C.newState('modern', null, { watch: 1 }); C.run(1);
  const S = C.$('S'), m = S.men[0], n = Object.keys(C.addMan(m.id, m.team, m.x, m.z, 0)).length, u = Object.keys(S.units[0] || {}).length;
  ok(n < 128 && n > 100, 'a new soldier has ' + n + ' fields (under 128)');
  ok(u < 128, 'a vehicle has ' + u + ' fields (under 128)');
}
H.done();

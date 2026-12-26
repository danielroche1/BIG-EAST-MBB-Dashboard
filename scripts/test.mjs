import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {TEAMS,key,quadrant,archiveRows} from './common.mjs';
import {setSeason,applyNet,applyWab,mergeSchedules,localDay,sheetNumbers} from './feeds.mjs';
import {validate,refresh,seasonFor,freshSeason} from './refresh.mjs';
const seed=JSON.parse(readFileSync(new URL('fixtures/2026-12-24.json',import.meta.url),'utf8'));
const table=rows=>'<table>'+rows.map(c=>'<tr><td>'+c.join('</td><td>')+'</td></tr>').join('')+'</table>';
const rec=r=>r?.join('-')??'0-0';
const netTable=(d,header='Through Games Dec. 23 2026')=>header+table(d.ncaa.map(t=>[t.net,t.name,rec(t.overall),t.conf,rec(t.road),'0-0','0-0',rec(t.nonD1),t.prev??t.net,...t.q.map(rec)]));
test('national coverage, official quadrant sums and historical snapshots',()=>{
  validate(JSON.parse(readFileSync(new URL('../data/current.json',import.meta.url),'utf8'))); validate(seed); assert.equal(seed.ncaa.length,365); assert.equal(seed.ranks.length*6,66);
  assert.equal(seed.stats.length,79); assert.deepEqual(seed.history.map(x=>x.date),['2026-12-07','2026-12-14','2026-12-21']);
  assert(seed.ncaa.some(x=>key(x.name)===key("St. John's")));
  assert(!JSON.stringify(seed).includes('Staff Bubble Board'));
});
test('quadrants honor every home, neutral and road boundary',()=>{
  for(const [site,threshold] of Object.entries({Home:[30,75,160],Neutral:[50,100,200],Away:[75,135,240]}))
    for(const [i,n] of threshold.entries()){assert.equal(quadrant(n,site),i+1);assert.equal(quadrant(n+1,site),i+2)}
  assert.equal(quadrant(null,'Home'),null);
});
test('reject incomplete NET and stale release; preserve prior data',()=>{
  const d=structuredClone(seed);setSeason(d);
  assert.throws(()=>applyNet(d,netTable({...seed,ncaa:seed.ncaa.slice(0,-1)}),'2026-12-26'));
  assert.deepEqual(d,seed);
  assert.throws(()=>applyNet(d,netTable(seed,'Through Games Dec. 22 2026'),'2026-12-26'));
  applyNet(d,netTable(seed),'2026-12-26');assert.equal(d.ncaa.length,365);
  assert.equal(d.history.length,3);
});
test('Monday-only history and idempotent updates',()=>{
  const d=structuredClone(seed);
  d.trackerDate='2026-12-28';
  const hist=archiveRows(d,seed);
  assert.equal(hist.at(-1).date,'2026-12-28');
  assert.equal(hist.length,4);
  d.trackerDate='2026-12-29';d.history=hist;
  assert.deepEqual(archiveRows(d,seed),hist);
});
test('WAB rejects incomplete table',()=>{
  const d=structuredClone(seed);setSeason(d);
  assert.throws(()=>applyWab(d,'Through Games Dec. 23 2026'+table([[1,'Illinois','Big Ten',3]]),'2026-12-26'));
  assert.deepEqual(d,seed);
});
test('season boundary and off-season carry-forward',async()=>{
  assert.equal(seasonFor('2027-10-31'),'2026-27');
  assert.equal(seasonFor('2027-11-01'),'2027-28');
  assert.equal(freshSeason('2027-28').history.length,0);
  assert.equal((await refresh(seed,new Date('2027-07-01T14:00:00Z'))).offseason,true);
  assert.equal(localDay(new Date('2026-12-28T02:00:00Z')),'2026-12-27');
});
test('failure of every source retains all verified observations',async()=>{
  const prior=globalThis.fetch;globalThis.fetch=async()=>new Response('Forbidden',{status:403});
  try{
    const {data}=await refresh(seed,new Date('2026-12-26T15:00:00Z'));
    assert.deepEqual(data.ncaa,seed.ncaa);
    assert.deepEqual(data.log,seed.log);
    assert.deepEqual(data.history,seed.history);
    assert.deepEqual(data.ranks,seed.ranks);
    assert.equal(data.meta.checks.NET.ok,false);
  }finally{globalThis.fetch=prior}
});
test('six browser views and sorting markup render without workbook dependencies',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const js=html.split('<script>')[1].split('</script>')[0].replace(/start\(\)\.catch\(e=>\{.*?\}\);/s,'');
  const elements={};const el=id=>elements[id]??={querySelectorAll:()=>[],style:{},setAttribute(){},value:'data/current.json'};
  const ctx=vm.createContext({document:{getElementById:el},window:{scrollTo(){}},console,seed});
  vm.runInContext(js+'\ndata=seed;render();',ctx);
  for(let i=0;i<6;i++){
    vm.runInContext('section='+i+';render()',ctx);
    assert.match(el('view').innerHTML,/<section/);
    assert.match(el('view').innerHTML,/data-column/);
    assert(!el('view').innerHTML.includes('Staff status'));
  }
  vm.runInContext("section=1;team='Villanova';render()",ctx);
  assert.match(el('view').innerHTML,/Villanova résumé/);
  assert.match(html,/Independent analytics project by Daniel Roche/);
  assert(!html.includes('type="file"'));
});

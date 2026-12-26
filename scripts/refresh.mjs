import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {TEAMS,CONFS,EXPECT,key,rank,recsum,archiveRows} from './common.mjs';
import {setSeason,localDay,offset,applyNet,applyWab,applyRankings,allStats,conferenceRecords,gamesUpdate,pollUpdate,download,attempt,note,check,units} from './feeds.mjs';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const NCAA='https://www.ncaa.com/rankings/basketball-men/d1/ncaa-mens-basketball-';
const ESPN='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
export function seasonFor(today){const y=+today.slice(0,4)-(today.slice(5,10)<'11-01'?1:0);return y+'-'+String(y+1).slice(-2)}
export function freshSeason(season){
  return {season,trackerDate:'',resumeDate:'',ncaa:[],log:[],upcoming:[],stats:[],ranks:[],history:[],sourceStatus:'Public basketball data',meta:{scores:'',split:'',ranks:'',wab:'',wabRank:'',sos:'',schedule:'',checked:'',stats:{},scope:'',checks:{},ap:[],pending:''}};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validate(d){
  check(/^\d{4}-\d\d$/.test(d.season)&&d.meta&&Array.isArray(d.ncaa),'Invalid snapshot');
  if(d.ncaa.length){
    check(d.ncaa.length>=350 && d.ncaa.every((t,i)=>t.net===i+1)&&new Set(d.ncaa.map(t=>key(t.name))).size===d.ncaa.length,'Invalid Division I coverage');
    check(d.ncaa.every(t=>same(recsum(t.q),t.overall)),'Quadrant totals invalid');
    check(TEAMS.every(t=>d.ncaa.some(n=>key(n.name)===key(t)&&n.conf==='Big East')),'Missing BIG EAST program');
  }
  const seen=new Set();
  for(const r of [...d.log,...d.upcoming]){
    const k=[r.date,key(r.team),key(r.opp)].join('|');
    check(!seen.has(k)&&['Home','Away','Neutral'].includes(r.site)&&TEAMS.some(t=>key(t)===key(r.team)),'Invalid game row');
    check(!r.result||['W','L'].includes(r.result)&&r.score!==r.oppScore&&((r.score>r.oppScore)===(r.result==='W')),'Invalid game result');
    seen.add(k);
  }
  check(d.history.every((r,i)=>new Date(r.date).getUTCDay()===1 && (!i||d.history[i-1].date<r.date)&&TEAMS.every(t=>rank(r.values[key(t)]))),'Invalid Monday NET history');
  check(d.ranks.every(r=>r.vals.length===6&&r.vals.every(rank)),'Invalid résumé rankings');
  check(d.stats.every(r=>r.vals.length===15&&r.vals.every(v=>v===null||Number.isFinite(v))),'Invalid stats');
  return d;
}
export async function refresh(previous,now=new Date()){
  const today=localDay(now), season=seasonFor(today), through=offset(today,-1);
  const offseason=today.slice(5,10)>'04-30'&&today.slice(5,10)<'11-01';
  if(offseason) return {data:previous,archive:null,offseason:true};
  check(season>=previous.season,'Cannot refresh an older season');
  const rollover=season!==previous.season, d=rollover?freshSeason(season):structuredClone(previous);
  setSeason(d);
  const m=d.meta;m.checked=now.toISOString();m.checks={};
  await attempt(d,'AP Top 25',async()=>pollUpdate(d,await download(ESPN+'rankings'),today));
  // Game feed first so NCAA records can be cross-checked against played games.
  await attempt(d,'BIG EAST schedule',()=>gamesUpdate(d,today));
  if(rollover&&!m.checks['BIG EAST schedule'].ok)throw Error('New-season schedule not ready; retaining previous season');
  await attempt(d,'NET',async()=>applyNet(d,await download(NCAA+'net-rankings'),today));
  if(d.ncaa.length){
    // Membership counts are derived from the complete official table each season.
    EXPECT.splice(0,EXPECT.length,...CONFS.map(c=>d.ncaa.filter(t=>t.conf===c).length));
    const old=new Map(d.stats.map(r=>[key(r.team),r]));
    d.stats=d.ncaa.filter(t=>CONFS.includes(t.conf)).map(t=>old.get(key(t.name))??{team:t.name,conf:t.conf,gp:0,vals:Array(15).fill(null),date:''});
    if(m.checks.NET.ok){
      await attempt(d,'WAB',async()=>applyWab(d,await download(NCAA+'wab-ranking'),today));
      await attempt(d,'Résumé rankings',()=>applyRankings(d));
      await attempt(d,'Conference records',()=>conferenceRecords(d));
    }
    // No invented dates: update stats for a dated NET release, verify game counts.
    if(d.resumeDate)await attempt(d,'Team statistics',()=>allStats(d,d.resumeDate));
    if(d.log.some(g=>g.date>d.resumeDate))note(d,'NET',false,'Last release covers '+d.resumeDate+'; newer results exist');
  }
  if(!m.checks.NET.ok&&!d.ncaa.length)m.pending='NET has not yet been released or verified for this season.';
  // Existing Monday snapshots are immutable unless the actual Monday-dated NCAA release is seen again.
  d.history=archiveRows(d,rollover?null:previous);
  validate(d);
  return {data:d,archive:rollover?previous:null};
}
async function atomic(file,value){
  await mkdir(resolve(file,'..'),{recursive:true});
  await writeFile(file+'.tmp',JSON.stringify(value)+'\n');
  await rename(file+'.tmp',file);
}
async function main(){
  const file=resolve(root,'data/current.json');
  const previous=validate(JSON.parse(await readFile(file,'utf8')));
  const result=await refresh(previous);
  if(result.offseason){console.log('Off-season: final snapshot retained.');return;}
  const {data,archive}=result;
  if(archive){
    const path='data/seasons/'+archive.season+'.json';
    await atomic(resolve(root,path),archive);
    const indexFile=resolve(root,'data/seasons/index.json');
    const index=JSON.parse(await readFile(indexFile,'utf8'));
    await atomic(indexFile,[...index.filter(r=>r.season!==archive.season),{season:archive.season,path}].sort((a,b)=>b.season.localeCompare(a.season)));
  }
  await atomic(file,data);
  console.log(JSON.stringify({season:data.season,checked:data.meta.checked,NET:data.trackerDate,teams:data.ncaa.length,rankings:data.ranks.length*6,stats:data.stats.length,completed:units(data.log),history:data.history.map(r=>r.date),checks:data.meta.checks},null,2));
  if(Object.values(data.meta.checks).some(c=>!c.ok))console.log('::warning::One or more public feeds unavailable; last verified fields retained. Review source dates.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();

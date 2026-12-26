import {TEAMS,CONFS,EXPECT,key,conf,be,text,num,rank,date,record,recsum,wp,quadrant,archiveRows} from './common.mjs';
// No user-provided URLs, cookies, request headers or staff data go to publishers.
const SCHEDULES=[2086,156,305,46,269,2507,2550,2599,41,222,2752]
const SLUGS=['Butler','Creighton','DePaul','Georgetown','Marquette','Providence','Seton-Hall','Saint-Johns','Connecticut','Villanova','Xavier']
let SR, NOLAN, OPEN, CLOSE, YEAR, SEED;
const DAY=86400000;
function setSeason(d){ SEED=structuredClone(d); YEAR=Number(d.season.slice(0,4))+1; SR='https://www.sports-reference.com/cbb/seasons/men/'+YEAR+'-'; NOLAN='https://www.warrennolan.com/basketball/'+YEAR+'/'; OPEN=(YEAR-1)+'-11-01'; CLOSE=YEAR+'-04-30'; }
const NCAA='https://www.ncaa.com/rankings/basketball-men/d1/ncaa-mens-basketball-'
const ESPN='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/'
function check(value,reason){if(!value) throw new Error(reason); return value}
function offset(s,n){return new Date(Date.parse(s)+n*DAY).toISOString().slice(0,10)}
function localDay(date) {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-')
}
function calendar(y,m,d){ const t=y+'-'+('0'+m).slice(-2)+'-'+('0'+d).slice(-2);return date(t)===t?t:'' }
function published(page) {
  const hit=page.match(/Through\s+Games(?:\s+of)?\s+([a-z]{3,9})\.?\s*(\d{1,2}),?\s+(\d{4})/i)
  if (!hit)return ''
  const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(hit[1].slice(0,3).toLowerCase())+1
  return calendar(hit[3],month,hit[2])
}
function strip(s){
  return String(s??'').replace(/<[^>]*>/g,' ').replace(/&#(?:x([a-f0-9]+)|([0-9]+));/gi,(_,h,d)=>String.fromCodePoint(Math.min(1114111,h?parseInt(h,16):+d)))
  .replace(/&(?:rsquo|apos|lsquo);|[’‘]/gi,"'").replace(/&(?:nbsp|thinsp);/g,' ').replace(/&amp;/g,'&').replace(/&[nm]dash;|[–—]/g,'-').replace(/\s+/g,' ').trim()
}
function asRows(page) {
  const out=[]
  for(const match of page.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells=Array.from(match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),c=>strip(c[1]))
    if(cells.length) out.push(cells)
  }
  return out
}
function norm(name) {
  const t=key(name).replace(/\s+state$/,' st').replace(/\s+/g,' ')
  const aliases={'pitt':'pittsburgh','usc':'southern california','miami':'miami (fl)','mississippi':'ole miss','ucf knights':'ucf','unc':'north carolina','cal':'california','ole miss rebels':'ole miss','south carolina upstate':'usc upstate','purdue ft wayne':'purdue fort wayne','uncg':'unc greensboro','mississippi valley st':'mississippi val','southern methodist':'smu','brigham young':'byu','st johns (ny)':'st johns','lsu tigers':'lsu','louisiana st':'lsu','texas christian':'tcu','central florida':'ucf','connecticut huskies':'uconn'}
  return Object.hasOwn(aliases,t)?aliases[t]:t
}
const byName=(arr,name)=>arr.find(r=>norm(r.name??r.team)===norm(name))
const addGames=r=>(r?.[0]||0)+(r?.[1]||0)
const eq=(x,y)=>!!x&&!!y&&x[0]===y[0]&&x[1]===y[1]
const units=(list)=>new Set(list.map(g=>[g.date,...[key(g.team),key(g.opp)].sort()].join('|'))).size
const iso=(s)=>s.toISOString()
async function downloadOnce(url,limit=6500000){
  const control=new AbortController()
  const clock=setTimeout(()=>control.abort(),13000)
  try{
    const res=await fetch(url,{headers:{Accept:'text/html,application/json;q=0.9,*/*;q=0.4'},signal:control.signal})
    if(!res.ok){await res.body?.cancel();throw Error('Publisher HTTP '+res.status)}
    check(Number(res.headers.get('Content-Length')||0)<=limit,'Publisher file too large')
    const page=await res.text()
    check(page.length<=limit && page.length>100,'Incomplete publisher response')
    check(!/verify that you.re not a robot|captcha challenge|access denied|<title>Just a moment/i.test(page.slice(0,12000)),'Publisher requires browser approval')
    return page
  }finally{clearTimeout(clock)}
}
async function download(url,limit){
  try{return await downloadOnce(url,limit)}
  catch(e){if(!/HTTP (429|5\d\d)|abort|fetch failed|timeout/i.test(e.message))throw e; await new Promise(r=>setTimeout(r,1500)); return downloadOnce(url,limit)}
}
async function pool(list,fn,width=3) {
  let i=0
  const a=[]
  async function each(){
    while(i<list.length){let n=i++;try{a[n]={value:await fn(list[n],n)}}catch(e){a[n]={error:e.message}}}
  }
  await Promise.all(Array.from({length:width},each))
  return a
}
function note(d,k,ok,n){
  d.meta.checks[k]={ok:!!ok,note:String(n).replace(/[<>]/g,'').slice(0,150)}
}
async function attempt(d,k,job){
  try{note(d,k,true,await job())}catch(e){note(d,k,false,e.message)}
}

function scheduleRows(page,i,d,through,stage=2) {
  const j=JSON.parse(page)
  const team=TEAMS[i]
  check(Number(j.team?.id)===SCHEDULES[i] && Number(j.season?.year)===YEAR && Array.isArray(j.events),'Wrong team or season')
  const out=[]
  for(const event of j.events) {
    const c=event.competitions?.[0], status=c?.status?.type
    if(!c || /cancel|postpon|exhibition/i.test(status?.name+' '+status?.description+' '+event.name))continue
    const day=localDay(new Date(event.date))
    if(day<OPEN||day>CLOSE||day<=SEED.meta.scores)continue
    const mine=c.competitors.find(t=>Number(t.id)===SCHEDULES[i])
    const rival=c.competitors.find(t=>Number(t.id)!==SCHEDULES[i])
    if(!mine||!rival?.team?.location||/^TBD|^TBA/i.test(rival.team.location))continue
    const member=TEAMS[SCHEDULES.indexOf(Number(rival.id))]
    const known=byName(d.ncaa,member||rival.team.location)||byName(d.ncaa,rival.team.shortDisplayName)
    const school=member||known?.name||rival.team.location
    check(school&&school.length<70,'Opponent missing')
    const row={date:day,team,opp:school,conf:known?.conf||'',site:c.neutralSite?'Neutral':mine.homeAway==='home'?'Home':'Away',
      type:member?'Conference':'Non-Conference',result:'',score:null,oppScore:null,ap:null}
    if(status?.completed&&day<=through){
      const own=rank(mine.score?.value??mine.score),other=rank(rival.score?.value??rival.score)
      check(own && other && own!==other && own<260 && other<260 && (mine.winner==null||mine.winner===(own>other)),'Incomplete or inconsistent final')
      row.score=own;row.oppScore=other;row.result=own>other?'W':'L'
    }
    out.push(row)
  }
  if(stage===2)check(j.events.length>=20,'Season schedule incomplete')
  return out
}
function gameKey(row){return [row.date,key(row.team),key(row.opp)].join('|')}
function pairKey(r){return [r.date,...[key(r.team),key(r.opp)].sort()].join('|')}
function mergeSchedules(d,rows,today){
  const through=offset(today,-1)
  const finished=new Map(d.log.map(g=>[gameKey(g),g]))
  const fixtures=new Map(d.upcoming.map(g=>[gameKey(g),g]))
  const pair=new Map()
  for (const r of rows) {
    const id=pairKey(r)
    const other=pair.get(id)
    if(other){
      check(other.team!==r.team,'Duplicate team on the schedule')
      if(other.result&&r.result)check(other.score===r.oppScore&&r.score===other.oppScore,'Two score reports disagree')
      if(r.result&&!other.result)pair.set(id,r)
    }else pair.set(id,r)
  }
  const slots=new Set()
  const pending=[]
  const next=[]
  for(const row of pair.values()){
    const entries=[row]
    if(row.type==='Conference') entries.push({...row,team:row.opp,opp:row.team,site:({Home:'Away',Away:'Home',Neutral:'Neutral'})[row.site],
      score:row.oppScore,oppScore:row.score,result:({W:'L',L:'W'})[row.result]||''})
    for(const g of entries){
      const k=gameKey(g)
      const slot=g.team+g.date
      check(!slots.has(slot),'Two matchups listed on the same date for '+g.team)
      slots.add(slot)
      const old=finished.get(k)
      const prior=fixtures.get(k)
      if(old){
        check(!g.result||old.score===g.score&&old.oppScore===g.oppScore,'Final changed for '+g.team+' on '+g.date)
        continue
      }
      const poll=d.meta.ap?.filter(a=>a.date<=g.date && offset(a.date,7)>g.date).at(-1)
      g.ap=poll?.ranks[norm(g.opp)]||prior?.ap||null
      if(g.result)finished.set(k,g)
      else {if(g.date<=through) pending.push(g.date);next.push(g)}
    }
  }
  check(next.length+finished.size>=TEAMS.length*20,'Too few season games')
  const compare=(a,b)=>a.date.localeCompare(b.date)||a.team.localeCompare(b.team)
  d.upcoming=next.sort(compare)
  d.log=[...finished.values()].sort(compare)
  d.meta.schedule=today
  const earliest=pending.sort()[0]
  const covered=earliest?offset(earliest,-1):through
  if(covered>d.meta.scores)d.meta.scores=covered
  d.meta.pending=earliest?'Awaiting a final score for '+earliest+'. Other confirmed results are shown.':''
  return units(next)+' fixtures, '+units(d.log)+' final'
}
async function gamesUpdate(d,today){
  const reports=await pool(SCHEDULES,async (id,i)=>{
    const one=async stage=>scheduleRows(await download(ESPN+'teams/'+id+'/schedule?season='+YEAR+'&seasontype='+stage),i,d,offset(today,-1),stage)
    const regular=await one(2)
    if(today>=YEAR+'-03-01')return [...regular,...await one(3)]
    return regular
  },3)
  const failure=reports.find(t=>t.error)
  if(failure){try{return await scoreboardBackup(d,today)}catch(e){throw Error(TEAMS[reports.indexOf(failure)]+' · '+failure.error+' / Backup: '+e.message)}}
  return mergeSchedules(d,reports.flatMap(x=>x.value),today)
}
async function scoreboardBackup(d,today){
  check(d.upcoming.length>=1,'No prior verified schedule available');
  const through=offset(today,-1);
  const days=[...new Set(d.upcoming.filter(g=>g.date<=through).map(g=>g.date))].sort();
  check(days.length>0 && days.length<=7,'No recent fixtures available for scoreboard recovery');
  const updates=new Map(d.upcoming.map(g=>[gameKey(g),{...g}]));
  for(const day of days){
    const body=JSON.parse(await download(ESPN+'scoreboard?groups=4&limit=400&dates='+day.replaceAll('-','')));
    check(Array.isArray(body.events)&&body.events.length,'Empty backup scoreboard for '+day);
    for(const event of body.events){
      const c=event.competitions?.[0]; if(!c?.status?.type?.completed||localDay(new Date(event.date))!==day)continue;
      for(const [i,id] of SCHEDULES.entries()){
        const mine=c.competitors?.find(x=>+x.id===id), rival=c.competitors?.find(x=>+x.id!==id);
        if(!mine||!rival)continue;
        const name=TEAMS[i], opp=TEAMS[SCHEDULES.indexOf(+rival.id)]||rival.team?.location;
        const candidate=[...updates.values()].filter(x=>x.date===day&&key(x.team)===key(name)&&norm(x.opp)===norm(opp));
        if(candidate.length!==1)continue;
        const g=candidate[0], a=rank(mine.score?.value??mine.score), b=rank(rival.score?.value??rival.score);
        check(a&&b&&a!==b,'Invalid backup final');
        Object.assign(g,{score:a,oppScore:b,result:a>b?'W':'L'});
      }
    }
  }
  const rows=[...updates.values()];
  check(rows.some(g=>g.result),'No verified finals found in backup');
  const result=mergeSchedules(d,rows,today);
  return result+' · ESPN scoreboard backup (fixtures retained)';
}
function pollUpdate(d,body,today) {
  const data=JSON.parse(body)
  const poll=check(data.rankings?.find(r=>r.type==='ap'||r.name?.toLowerCase().includes('ap top')),'AP poll missing')
  const day=date(poll.date||poll.lastUpdated||data.date)
  check(day&&day<=today&&day>offset(today,-9),'Missing or late AP poll')
  const ranks={}
  for(const r of poll.ranks||[]) {
    const school=r.team?.location||r.team?.shortDisplayName
    if(school&&r.current>=1&&r.current<=25)ranks[norm(school)]=r.current
  }
  check(Object.keys(ranks).length>=25,'AP top 25 incomplete')
  const a=d.meta.ap??[]
  d.meta.ap=[...a.filter(x=>x.date!==day),{date:day,ranks}].sort((a,b)=>a.date.localeCompare(b.date))
  return 'AP poll '+day
}

function findTableDate(page,d,today){
  const asOf=published(strip(page))
  check(asOf&&asOf>=d.resumeDate&&asOf<today,'Missing or older through-games date')
  return asOf
}
function applyNet(d,page,today) {
  const asOf=findTableDate(page,d,today), release=offset(asOf,1);
  check(asOf>=OPEN && asOf<=CLOSE,'NET not from selected season');
  const map=new Map(d.ncaa.map(t=>[key(t.name),t])), out=[], seen=new Set();
  for(const c of asRows(page)){
    if(!rank(c[0])||c.length<13)continue;
    const n=+c[0], old=map.get(key(c[1]))||byName(d.ncaa,c[1]);
    const overall=record(c[2]), road=record(c[4]), q=c.slice(9,13).map(record);
    check(n<500&&!seen.has(n),'Duplicate or invalid NET rank');
    check(overall&&road&&q.every(Boolean)&&eq(recsum(q),overall),'Record and quadrant totals do not match');
    if(old?.overall)check(overall.every((v,i)=>v>=old.overall[i]),'Older team record');
    const name=old?.name||c[1], conference=conf(c[3]);
    out.push({...old,name,conf:conference,net:n,prev:rank(c[8]),overall,road,q,nonD1:record(c[7])||[0,0],league:old?.league??null,nc:old?.nc??null,sos:old?.sos??null,ncsos:old?.ncsos??null,wab:old?.wab??null,wabRank:old?.wabRank??null});
    seen.add(n);
  }
  const minimum=d.season==='2026-27'?365:Math.max(350,d.ncaa.length);
  check(out.length>=minimum && new Set(out.map(t=>key(t.name))).size===out.length && out.every((_,i)=>seen.has(i+1)),'Incomplete Division I table ('+out.length+'/'+minimum+')');
  if(d.ncaa.length)check(d.ncaa.every(t=>out.some(x=>key(x.name)===key(t.name))),'A ranked team is missing');
  check(TEAMS.every(t=>byName(out,t)?.conf==='Big East')&&out.filter(t=>t.conf==='Big East').length===TEAMS.length,'BIG EAST membership changed');
  if(d.meta.scores>=asOf){
    for(const t of out.filter(r=>r.conf==='Big East')){
      const games=d.log.filter(g=>key(g.team)===key(t.name)&&g.date<=asOf);
      const expected=t.overall.map((v,i)=>v+t.nonD1[i]);
      check(eq(expected,['W','L'].map(r=>games.filter(g=>g.result===r).length)),'Results and NET disagree for '+t.name);
    }
  }
  d.ncaa=out.sort((a,b)=>a.net-b.net);
  d.resumeDate=asOf;d.trackerDate=release;d.history=archiveRows(d,null);
  return out.length+' teams through '+asOf;
}
function applyWab(d,page,today){
  const asOf=findTableDate(page,d,today)
  check(asOf===d.resumeDate,'WAB and NET have different dates')
  const map=new Map()
  for(const c of asRows(page)) {
    const v=c.at(-1)
    if(!rank(c[0])||c.length<4||!/^[-+]?\d+(?:\.\d+)?$/.test(v)||Math.abs(+v)>45)continue
    map.set(key(c[1]),{wabRank:+c[0],wab:+v})
  }
  check(d.ncaa.length && map.size===d.ncaa.length && d.ncaa.every(t=>map.has(key(t.name))) && new Set([...map.values()].map(t=>t.wabRank)).size===map.size,'WAB table incomplete ('+map.size+')')
  for(const t of d.ncaa)Object.assign(t,map.get(key(t.name)))
  d.ranks.forEach(t=>t.vals[4]=byName(d.ncaa,t.team).wabRank)
  d.meta.wab=d.meta.wabRank=asOf
  return 'WAB through '+asOf
}
function sheetNumbers(text,t) {
  const school=t.name.replace(' (NY)','')
  const normalized=key(text).replace(/\bconnecticut\b/g,'uconn').replace(/\bsaint johns\b/g,'st johns')
  const where=normalized.lastIndexOf(key(school)+' big east')
  if(where<0)return
  const fragment=normalized.slice(Math.max(0,where-24),where+1100)
  const netBefore=normalized.slice(0,where).trim().match(/(\d+)\D*$/)
  const results=fragment.match(/record\s+(\d+-\d+)\s+(\d+-\d+)/)
  const based=fragment.match(/kpi\s*:?\s+sor\s*:?\s+wab\s*:?\s+(\d+)\s+(\d+)\s+(\d+)/)
  const pred=fragment.match(/bpi\s*:?\s+pom\s*:?\s+t-?rank\s*:?\s+(\d+)\s+(\d+)\s+(\d+)/)
  if(+netBefore?.[1]!==t.net||!based||!pred||!eq(record(results?.[1]),t.overall))return
  const group=[based[1],pred[2],pred[1],based[2],based[3],pred[3]].map(Number)
  if(group.every(v=>v>0&&v<=500))return group
}
async function applyRankings(d){
  const sheets=await pool(SLUGS,async (slug,i)=>{
    const t=byName(d.ncaa,TEAMS[i])
    const page=await download(NOLAN+'team-net-sheet?team='+slug)
    const block=strip(page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''))
    const vals=sheetNumbers(block,t)
    check(vals,'Stale or incomplete sheet for '+t.name)
    const sos=block.match(/\bNET SOS\s+NON-CONF SOS\s+(\d+)\s+(\d+)/i)
    check(sos && +sos[1]<=500 && +sos[2]<=500,'SOS missing for '+t.name)
    if(d.meta.wab===d.resumeDate)vals[4]=t.wabRank
    return {team:TEAMS[i],vals,sos:+sos[1],ncsos:+sos[2]}
  },3)
  const bad=sheets.find(t=>t.error)
  if(bad)throw Error(bad.error)
  const values=sheets.map(t=>t.value)
  if(d.resumeDate>=SEED.resumeDate){
    for(const v of values){
      const t=byName(d.ncaa,v.team)
      t.sos=v.sos;t.ncsos=v.ncsos
      if(!d.meta.wab||d.meta.wab<d.resumeDate)t.wabRank=v.vals[4]
    }
    d.ranks=values.map(({team,vals})=>({team,vals}))
    d.meta.ranks=d.meta.wabRank=d.meta.sos=d.resumeDate
  }
  return '11 team sheets matched the NET and results for '+d.resumeDate
}

function saveStats(d,confName,updates,through,di=false){
  const expected=d.stats.filter(t=>t.conf===confName)
  check(updates.length===expected.length && new Set(updates.map(t=>t.team)).size===expected.length,'Incomplete '+confName+' statistics')
  for (const row of updates) {
    check((di?row.gp>=addGames(byName(SEED.ncaa,row.team)?.overall):row.gp>=(byName(expected,row.team)?.gp||0)) && row.gp<=48 && row.vals.length===15 && row.vals.every(v=>Number.isFinite(v)&&Math.abs(v)<170),'Missing or invalid team statistic')
    check(row.vals.slice(3,8).every(v=>v>0&&v<1) && Math.abs(row.vals[0]-row.vals[1]-row.vals[2])<.25,'Invalid scoring or shooting totals')
    const nc=byName(d.ncaa,row.team)
    if(d.resumeDate===through&&nc)check(row.gp>=addGames(nc.overall),'Game count behind NET for '+row.team)
    if(confName==='Big East')check(row.gp+(di?addGames(nc?.nonD1):0)===d.log.filter(g=>key(g.team)===key(row.team)&&g.date<=through).length,'Schedule and stats disagree for '+row.team)
  }
  d.stats=d.stats.map(t=>t.conf===confName?byName(updates,t.team):t)
  d.meta.stats[confName]=through
  return updates.length+' teams through '+through
}
function extractTotals(page){
  check(page.includes((YEAR-1)+'-'+String(YEAR).slice(-2)+" Men's College Basketball"),'Expected a 2026–27 school stats page')
  const map=new Map()
  for(const line of page.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const rec={}
    for(const c of line[1].matchAll(/<td\b[^>]*data-stat="(\w+)"[^>]*>([\s\S]*?)<\/td>/gi)){
      if(c[1]==='school_name')rec.name=strip(c[2]).replace(/ NCAA.*$/,'')
      else if(c[1]!=='DUMMY')rec[c[1]]=num(strip(c[2]))
    }
    if(rec.name&&rec.g)map.set(norm(rec.name),rec)
  }
  check(map.size>=345,'Incomplete team table ('+map.size+')')
  return map
}
async function applyStats(d,through){
  const own=extractTotals(await download(SR+'school-stats.html'))
  const opp=extractTotals(await download(SR+'opponent-stats.html'))
  let coverage=0
  const split=[]
  for(const c of CONFS) {
    try{
      const rows=d.stats.filter(t=>t.conf===c).map(t=>{
        const a=own.get(norm(t.team)), b=opp.get(norm(t.team))
        const n=byName(d.ncaa,t.team)
        check(a&&b&&a.g===b.g&&a.pts===b.pts&&a.opp_pts===b.opp_pts&&a.wins+a.losses===a.g,'Missing or mismatched totals for '+t.team)
        const gp=a.g
        if(d.resumeDate===through){
          const non=n?.nonD1??[0,0]
          check(n&&n.overall[0]+non[0]===a.wins&&n.overall[1]+non[1]===a.losses,'NCAA and season totals differ for '+t.team)
          const league=[a.wins_conf,a.losses_conf].map(v=>v??0)
          const nc=n.overall.map((x,i)=>x-league[i])
          check(nc.every(v=>v>=0)&&league.every((v,i)=>v>=(n.league?.[i]||0)),'Conference W–L incomplete for '+t.team)
          split.push({n,league,nc})
        }
        const vals=[a.pts/gp,a.opp_pts/gp,(a.pts-a.opp_pts)/gp,a.fg_pct,b.opp_fg_pct,a.fg3_pct,b.opp_fg3_pct,a.ft_pct,
          (a.trb-b.opp_trb)/gp,a.ast/gp,a.tov/gp,a.ast/a.tov,(b.opp_tov-a.tov)/gp,a.blk/gp,a.stl/gp]
        check([a.pts,a.opp_pts,a.trb,b.opp_trb,a.ast,a.tov,b.opp_tov,a.blk,a.stl].every(Number.isFinite),'Missing team totals for '+t.team)
        return {...t,gp,vals,date:through}
      })
      saveStats(d,c,rows,through)
      coverage+=rows.length
      note(d,c+' stats',true,rows.length+' teams through '+through)
    }catch(e){note(d,c+' stats',false,e.message)}
  }
  if(split.length===d.stats.length && d.resumeDate===through && coverage===d.stats.length){
    for(const {n,league,nc} of split)Object.assign(n,{league,nc})
    d.meta.split=through
  }
  check(coverage===d.stats.length,'Verified '+coverage+'/'+d.stats.length+' team totals; '+Object.entries(d.meta.checks).filter(([k,v])=>k.endsWith(' stats')&&!v.ok).map(([k,v])=>k+': '+v.note).join('; '))
  return 'Matched '+coverage+' teams through '+through
}
// A complete second source keeps all five leagues on the same statistical basis.
const STAT_SERIES=['points-per-game','opponent-points-per-game','average-scoring-margin',
  'shooting-pct','opponent-shooting-pct','three-point-pct','opponent-three-point-pct','free-throw-pct',
  'total-rebounds-per-game','assists-per-game','turnovers-per-game','assist--per--turnover-ratio',
  'opponent-turnovers-per-game','blocks-per-game','steals-per-game','opponent-total-rebounds-per-game']
async function pageStats(field,today){
  const page=await download('https://www.teamrankings.com/ncaa-basketball/stat/'+field+'?date='+today)
  const selected=page.match(new RegExp('<option\\b[^>]*value="(\\d{4}-\\d\\d-\\d\\d)"[^>]*\\sselected\\b[^>]*>\\s*'+(YEAR-1)+'-'+YEAR,'i'))
  const custom=page.match(/<input\b[^>]*data-query-param-name="date"[^>]*value="(\d{1,2}\/\d{1,2}\/\d{4})"/i)
  const displayed=custom?date(custom[1]):selected?.[1]
  check(selected && displayed===today,'Requested '+today+' stats; publisher returned '+(displayed||'no date'))
  const out=new Map()
  for(const cols of asRows(page)){
    if(!rank(cols[0])||cols.length<4)continue
    const pct=cols[2].includes('%')
    const v=num(cols[2].replace('%',''))
    if(v!=null)out.set(norm(cols[1]),pct?v/100:v)
  }
  check(out.size>=350,'Incomplete '+field+' standings')
  return out
}
async function divisionStats(d,through){
  check(through===d.resumeDate,'Waiting on the NCAA Division I game counts')
  const today=offset(through,1)
  const fields=[await pageStats(STAT_SERIES[0],today)]
  // Limit parallel requests and stop immediately on an unavailable series.
  for(let i=1;i<STAT_SERIES.length;i+=2){
    const batch=STAT_SERIES.slice(i,i+2)
    fields.push(...await Promise.all(batch.map(field=>pageStats(field,today))))
  }
  const snapshot={...d,meta:{...d.meta,stats:{...d.meta.stats}}}
  for(const c of CONFS){
    const updated=d.stats.filter(t=>t.conf===c).map(t=>{
      const vals=fields.map(v=>v.get(norm(t.team)))
      check(vals.every(Number.isFinite),'Missing Division I stats for '+t.team)
      const gp=addGames(byName(d.ncaa,t.team).overall)
      vals[8]-=vals.pop()
      vals[12]-=vals[10]
      return {...t,gp,vals,date:through}
    })
    saveStats(snapshot,c,updated,through,true)
  }
  if(through>=SEED.resumeDate){
    d.stats=snapshot.stats
    d.meta.stats=snapshot.meta.stats
    d.meta.scope='Division I games only · TeamRankings'
  }
  for(const c of CONFS)note(d,c+' stats',true,'Division I table checked for '+through)
  return d.stats.length+' Division I teams through '+through+' · TeamRankings'
}
async function conferenceRecords(d){
  const root=JSON.parse(await download('https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?season='+YEAR,11500000))
  check(root.season?.year===YEAR,'Missing conference season')
  const updates=[]
  for(const [i,id] of [4,2,8,7,23].entries()){
    const list=root.children.find(c=>+c.id===id)?.standings?.entries
    check(list?.length===EXPECT[i],'Incomplete '+CONFS[i]+' standings')
    for(const row of list){
      const t=byName(d.ncaa.filter(t=>t.conf===CONFS[i]),row.team.location)
      const league=record(row.stats.find(s=>s.name==='vs. Conf.')?.displayValue)
      const total=record(row.stats.find(s=>s.name==='overall')?.displayValue)
      const non=t?.nonD1??[0,0]
      check(t&&league&&total&&total.every((v,k)=>v===t.overall[k]+non[k]&&league[k]<=t.overall[k]&&league[k]>=(t.league?.[k]||0)),'Records not aligned for '+row.team.location)
      updates.push({t,league,nc:t.overall.map((v,k)=>v-league[k])})
    }
  }
  check(new Set(updates.map(x=>x.t.name)).size===d.stats.length,'Duplicated team name in standings')
  for(const {t,nc,league} of updates)Object.assign(t,{nc,league})
  d.meta.split=d.resumeDate
  return updates.length+' records through '+d.resumeDate
}
async function allStats(d,through){
  check(d.ncaa.length && through===d.resumeDate,'Waiting on dated NCAA records');
  const primary=d.meta.scope?.includes('TeamRankings')?divisionStats:applyStats;
  const alternate=primary===divisionStats?applyStats:divisionStats;
  const errors=[];
  for(const fn of [primary,alternate]){
    const copy=structuredClone(d);
    try{
      const result=await fn(copy,through);
      d.stats=copy.stats; d.meta.stats=copy.meta.stats;
      if(fn===applyStats){d.meta.scope='All games · Sports Reference'; if(copy.meta.split===through){d.ncaa=copy.ncaa; d.meta.split=through;}}
      else d.meta.scope='Division I games only · TeamRankings';
      return result;
    }catch(e){errors.push(e.message);}
  }
  throw Error(errors.join(' / Alternate: '));
}

export {setSeason,localDay,offset,asRows,applyNet,applyWab,applyRankings,allStats,conferenceRecords,mergeSchedules,gamesUpdate,pollUpdate,download,attempt,note,units,scheduleRows,divisionStats,applyStats,byName,norm,sheetNumbers,check};

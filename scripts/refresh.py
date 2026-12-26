#!/usr/bin/env python3
"""Public-data pipeline for BIG EAST MBB Dashboard. No Excel and no ChatGPT runtime."""
import datetime as dt
import json
import re
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CURRENT = DATA / "current.json"
SEASON = int(__import__("os").environ.get("SEASON_END_YEAR", str(dt.datetime.now(dt.timezone.utc).year + (dt.datetime.now(dt.timezone.utc).month >= 7))))
TEAMS = {
 "BIG EAST": "Butler|Creighton|DePaul|Georgetown|Marquette|Providence|Seton Hall|St. John's|UConn|Villanova|Xavier",
 "ACC": "Boston College|California|Clemson|Duke|Florida State|Georgia Tech|Louisville|Miami|NC State|North Carolina|Notre Dame|Pittsburgh|SMU|Stanford|Syracuse|Virginia|Virginia Tech|Wake Forest",
 "Big 12": "Arizona|Arizona State|Baylor|BYU|Cincinnati|Colorado|Houston|Iowa State|Kansas|Kansas State|Oklahoma State|TCU|Texas Tech|UCF|Utah|West Virginia",
 "Big Ten": "Illinois|Indiana|Iowa|Maryland|Michigan|Michigan State|Minnesota|Nebraska|Northwestern|Ohio State|Oregon|Penn State|Purdue|Rutgers|UCLA|USC|Washington|Wisconsin",
 "SEC": "Alabama|Arkansas|Auburn|Florida|Georgia|Kentucky|LSU|Mississippi State|Missouri|Oklahoma|Ole Miss|South Carolina|Tennessee|Texas|Texas A&M|Vanderbilt"
}
ALIASES = {"connecticut":"uconn","st johns":"st johns","st john s":"st johns","saint johns":"st johns","miami fl":"miami","miami hurricanes":"miami","nc state":"nc state","north carolina state":"nc state","southern methodist":"smu","brigham young":"byu","central florida":"ucf","pitt":"pittsburgh","mississippi":"ole miss","southern california":"usc","cal":"california"}
SESSION=requests.Session()
SESSION.headers.update({"User-Agent":"BIG-EAST-MBB-Dashboard/1.0 independent academic analytics (public data sources)", "Accept":"application/json,text/html;q=0.9"})
def norm(s):
 s=unicodedata.normalize("NFKD",str(s or "").replace("’","").replace("‘","").replace("'","")).encode("ascii","ignore").decode().lower()
 s=re.sub(r"[^a-z0-9 ]+"," ",s); s=re.sub(r"\s+"," ",s).strip()
 return ALIASES.get(s,s)
MEMBERS={norm(name):conf for conf,listing in TEAMS.items() for name in listing.split("|")}
CANON={norm(name):name for listing in TEAMS.values() for name in listing.split("|")}
def today_eastern():
 from zoneinfo import ZoneInfo
 return dt.datetime.now(ZoneInfo("America/New_York"))
def get(url,tries=2):
 last=None
 for attempt in range(tries):
  try:
   r=SESSION.get(url,timeout=25)
   r.raise_for_status()
   return r
  except requests.RequestException as exc:
   last=exc
   if attempt + 1 < tries:time.sleep(2*(attempt+1))
 raise RuntimeError(f"{url}: {last}")
def previous():
 try:return json.loads(CURRENT.read_text(encoding="utf-8"))
 except (FileNotFoundError,ValueError):return {}
def espn_teams():
 url="https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams?limit=500"
 x=get(url).json()
 sport=(x.get("sports") or [{}])[0]; league=(sport.get("leagues") or [{}])[0]
 records=league.get("teams") or []
 found={}
 for entry in records:
  t=entry.get("team",entry)
  options=[t.get("shortDisplayName"),t.get("displayName"),t.get("name"),t.get("location")]
  for option in options:
   key=norm(option)
   if key in MEMBERS and t.get("id"):
    found[key]=str(t["id"]);break
 return found
def load_schedules(ids):
 events={}
 failures=[]
 def worker(pair):
  name,team_id=pair
  u=f"https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/{team_id}/schedule?season={SEASON}&seasontype=2"
  return name,get(u).json().get("events",[])
 with ThreadPoolExecutor(max_workers=6) as pool:
  futs={pool.submit(worker,p):p[0] for p in ids.items()}
  for future in as_completed(futs):
   name=futs[future]
   try:
    _,schedule=future.result()
    for event in schedule:
     comp=(event.get("competitions") or [{}])[0]
     sides=comp.get("competitors") or []
     if len(sides)<2:continue
     eid=str(event.get("id") or comp.get("id") or "")
     if not eid:continue
     parsed=[]
     for side in sides:
      team=side.get("team") or {}
      names=[team.get("shortDisplayName"),team.get("displayName"),team.get("location"),team.get("name")]
      canon=next((CANON[norm(n)] for n in names if norm(n) in CANON),names[0] or names[1] or "")
      score=side.get("score")
      if isinstance(score,dict):score=score.get("value") or score.get("displayValue")
      parsed.append({"team":canon,"home_away":side.get("homeAway"),"score":int(float(score)) if score is not None and str(score).replace(".","",1).isdigit() else None,"winner":side.get("winner")})
     h=next((p for p in parsed if p["home_away"]=="home"),parsed[0])
     a=next((p for p in parsed if p is not h),parsed[-1])
     status=(comp.get("status") or event.get("status") or {})
     typ=(status.get("type") or {})
     completed=bool(typ.get("completed") or status.get("type",{}).get("completed"))
     events[eid]={"id":eid,"date":str(event.get("date") or comp.get("date") or "")[:10],"home":h["team"],"away":a["team"],"home_score":h["score"],"away_score":a["score"],"completed":completed,"neutral":bool(comp.get("neutralSite",False)),"conference":MEMBERS.get(norm(h["team"]))==MEMBERS.get(norm(a["team"])) if norm(h["team"]) in MEMBERS and norm(a["team"]) in MEMBERS else False}
   except Exception as exc:failures.append(f"{name}: {exc}")
 return sorted(events.values(),key=lambda r:(r["date"],r["id"])), failures
def parse_net_html(html):
 soup=BeautifulSoup(html,"html.parser")
 table_rows=[]
 for tr in soup.select("tr"):
  vals=[re.sub(r"\s+"," ",c.get_text(" ",strip=True)) for c in tr.find_all(["td","th"],recursive=False)]
  if len(vals)<2:continue
  n=re.match(r"^(\d{1,3})$",vals[0].strip())
  if not n:continue
  links=tr.find_all("a")
  names=[x.get_text(" ",strip=True) for x in links]
  team=next((CANON[norm(x)] for x in names if norm(x) in CANON),None)
  if not team:
   for v in vals[1:3]:
    if norm(v) in CANON:team=CANON[norm(v)];break
  if team:table_rows.append((team,int(n.group(1))))
 return dict(table_rows)
def get_net():
 urls=[f"https://www.warrennolan.com/mens-college-basketball/d1/{SEASON}/net/rankings",f"https://www.warrennolan.com/basketball/{SEASON}/net"]
 err=[]
 for url in urls:
  try:
   r=get(url)
   ranks=parse_net_html(r.text)
   # Avoid replacing correct rankings with incomplete pages or stale cached output.
   if len(ranks)!=len(MEMBERS):raise ValueError(f"only {len(ranks)} of 79 programs parsed")
   d=re.search(r"NET Rank updated for games through\s+([A-Z]{3})\s+(\d{1,2})(?:st|nd|rd|th)?",r.text,re.I)
   through=None
   if d:
    month=dt.datetime.strptime(d.group(1).title(),"%b").month
    year=SEASON-1 if month>=7 else SEASON
    through=dt.date(year,month,int(d.group(2))).isoformat()
   return ranks,through, None
  except Exception as exc:err.append(str(exc))
 return {},None,"; ".join(err)
def quad(rank,site):
 if not rank:return None
 if site=="H":return 1 if rank<=30 else 2 if rank<=75 else 3 if rank<=160 else 4
 if site=="A":return 1 if rank<=75 else 2 if rank<=135 else 3 if rank<=240 else 4
 return 1 if rank<=50 else 2 if rank<=100 else 3 if rank<=200 else 4
def records(games,ranks):
 out={}
 for n,conf in MEMBERS.items():
  name=CANON[n];played=[];qs={f"q{k}":{"w":0,"l":0} for k in range(1,5)}
  for g in games:
   if not g.get("completed") or name not in (g.get("home"),g.get("away")):continue
   home=g["home"]==name;opp=g["away"] if home else g["home"]
   our=g["home_score"] if home else g["away_score"];their=g["away_score"] if home else g["home_score"]
   if our is None or their is None:continue
   site="N" if g["neutral"] else "H" if home else "A"
   q=quad(ranks.get(opp),site)
   win=our>their
   if q:qs[f"q{q}"]["w" if win else "l"]+=1
   played.append({"opponent":opp,"date":g["date"],"site":site,"win":win,"quadrant":q,"score":f"{our}-{their}","conference":bool(g["conference"])})
  out[name]={"name":name,"conference":conf,"net":ranks.get(name),"wins":sum(g["win"] for g in played),"losses":sum(not g["win"] for g in played),"games":len(played),"q":qs,"results":sorted(played,key=lambda x:x["date"],reverse=True)}
 return list(out.values())
def write_json(path,obj):
 path.parent.mkdir(parents=True,exist_ok=True)
 temp=path.with_name(path.name+".tmp")
 temp.write_text(json.dumps(obj,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
 temp.replace(path)
def main():
 now=today_eastern();old=previous()
 if old.get("season_end_year") != SEASON:old={}
 status=[]
 try:
  ids=espn_teams()
  if len(ids)!=len(MEMBERS):raise ValueError(f"ESPN resolved only {len(ids)} conference teams")
  games,errors=load_schedules(ids)
  if len(games)<20:raise ValueError(f"only {len(games)} schedule events returned")
  if errors:raise ValueError(f"Some schedules unavailable: {', '.join(errors[:3])}")
  # Do not overwrite with fewer completed events than last good data.
  if sum(g["completed"] for g in games)<sum(g["completed"] for g in old.get("games",[])):
   raise ValueError("completed-game count decreased; retaining previous verified schedule")
  game_date=max((g["date"] for g in games if g["completed"]),default=None)
 except Exception as exc:
  games=old.get("games",[]);game_date=old.get("sources",{}).get("games")
  status.append(f"ESPN schedule refresh failed: {exc}")
 ranks,net_date,err=get_net()
 if err:status.append("NET feed unavailable: "+err[:220])
 old_ranks={t["name"]:t.get("net") for t in old.get("teams",[]) if t.get("net")}
 if not ranks:ranks=old_ranks;net_date=old.get("sources",{}).get("net")
 old_date=old.get("sources",{}).get("net")
 if ranks and not net_date:
  status.append("NET source date could not be verified")
 if net_date and old_date and net_date<old_date:
  status.append("NET source older than stored snapshot; preserving previous ranks")
  ranks=old_ranks;net_date=old_date
 teams=records(games,ranks)
 hist=list(old.get("history",[]))
 # Monday snapshot only; repeated runs update the same Monday entry, never append daily noise.
 if now.weekday()==0 and len(ranks)==len(MEMBERS) and net_date and not err and net_date>= (now.date()-dt.timedelta(days=1)).isoformat():
  key=now.date().isoformat()
  entry={"date":key,"source_through":net_date,"ranks":{t["name"]:t["net"] for t in teams if t["conference"]=="BIG EAST" and t["net"]}}
  hist=[h for h in hist if h.get("date")!=key]
  if len(entry["ranks"])==11:hist.append(entry)
 hist=sorted(hist,key=lambda h:h["date"])
 if old and not games and not ranks:
  print("No feeds succeeded; retaining previous data",file=sys.stderr);return 1
 data={"season":f"{SEASON-1}-{SEASON}","season_end_year":SEASON,"updated_at":now.isoformat(timespec="seconds"),"sources":{"games":game_date,"net":net_date},"warnings":status,"games":games,"teams":teams,"history":hist}
 # Store a complete season archive for navigation, refreshed every run.
 write_json(DATA/"seasons"/f"{SEASON-1}-{SEASON}.json",data)
 write_json(CURRENT,data)
 print(f"Saved {len(games)} games, {len(teams)} teams, {len(hist)} Monday NET snapshots; warnings: {len(status)}")
 return 0
if __name__=="__main__":sys.exit(main())

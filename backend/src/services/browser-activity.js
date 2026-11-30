import {utc} from '../utils/values.js';

// A connection alone does not tell us what the student was doing.

export function browserActivity(live,{connected,active,now=Date.now(),timeout=65000}){
 const unknown={status:'Activity Unknown',observedAt:null,expiresAt:null,source:null};
 if(!connected||!active)return unknown;
 const fresh=at=>{const n=Date.parse(utc(at));return Number.isFinite(n)&&n<=now&&now-n<=timeout;};
 const rows=live.filter(p=>!p.disconnected_at&&p.activity_observed_at&&fresh(p.activity_observed_at)&&[0,1,false,true].includes(p.tab_active)&&[0,1,false,true].includes(p.window_focused))
  .sort((a,b)=>Date.parse(utc(b.activity_observed_at))-Date.parse(utc(a.activity_observed_at)));
 if(!rows.length)return unknown;
 const latest=rows[0],at=utc(latest.activity_observed_at);
 if(rows.some(p=>utc(p.activity_observed_at)===at&&(!!p.tab_active!==!!latest.tab_active||!!p.window_focused!==!!latest.window_focused||p.window_minimized!==latest.window_minimized)))return unknown;
 let status=latest.window_minimized===1||latest.window_minimized===true?'Window Minimized':!latest.window_focused?'Browser Unfocused':!latest.tab_active?'Other Tab Active':'Exam Tab Active';
 return {status,observedAt:at,expiresAt:new Date(Date.parse(at)+timeout).toISOString(),source:'student-extension'};
}

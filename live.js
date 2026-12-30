/* 실사용 모드: 로그인하면 index.html의 예시 데이터를 RTDB rfm/의 실제 순위로 바꾸고, 화면(플레이스·쇼핑·리포트·설정)을 여기서 그린다. 모양은 live.css, 비교 계산은 report.js.
   순위 조회는 알림 PC의 local_macro/Naver/랭포미 수집/collect.py가 함 — 이 화면은 등록·표시만.
   파일로 직접 열면(file:) 이 스크립트가 안 돌아 예전 기획 화면 그대로 보임
   rfm/ items{type,keyword,url,name,group,memo,fav,goal,created} · info{name,cat,mall,mid,pc,mo,top,err,at} · ranks/{날짜}/{id}{r 순위(0=밖),d 확인한 끝 순위,rv,bl,sv,pr, t{HHMM: 순위} 쇼핑만, x{r,d,at} 쇼핑 로그인 창 조회(deep.py)} · req(조회 요청 — 수집 PC가 바로 받음) · done(마지막 조회 ms) · status · deep{until,err}·deepreq·deepdone = deep.py(쇼핑 500위) */
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.10.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.10.0/firebase-auth.js';
import {getDatabase,ref,query,orderByKey,startAt,onValue,update,push} from 'https://www.gstatic.com/firebasejs/10.10.0/firebase-database.js';
import {move,report,OUT,IN} from './report.js';

const app=initializeApp({apiKey:'AIzaSyAF-Rn7tzIjQeyUDJKnvKTRNccsXUVsIjo',authDomain:'higherad-b9d62.firebaseapp.com',projectId:'higherad-b9d62',
  databaseURL:'https://higherad-b9d62-default-rtdb.asia-southeast1.firebasedatabase.app'}); // 브라우저용 공개 키 — 보안은 RTDB 규칙(rfm = admin 계정만)
const auth=getAuth(app),db=getDatabase(app);
const OWNER='admin@higherad.app',LIMIT=100; // LIMIT = collect.py LIMIT
const URL_OK={place:/place\.naver\.com\/\w+\/\d+|map\.naver\.com\/\S*?place\/\d+|^https?:\/\/naver\.me\/\w+|^\d{5,}$/,
  shop:/(?:smartstore|brand)\.naver\.com\/[\w.-]+\/products\/\d+|shopping\.naver\.com\/(?:\w+\/)*catalog\/\d+|^\d{5,}$/};
const RAW={items:{},info:{},req:{},ranks:{},status:null,deep:{}};
const kstDay=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
const save=(changes,msg)=>update(ref(db,'rfm'),changes).then(()=>msg&&toast(msg)).catch(()=>toast('저장하지 못했어요. 잠시 후 다시 해주세요'));

/* --- 데이터 → 화면 항목 --- */
const withDeep=x=>x&&!x.r&&x.x?{...x,r:x.x.r,d:x.x.d}:x; // 기본 조회에 없으면 로그인 창으로 찾은 순위
function build(){
  const days=Array.from({length:30},(_,i)=>kstDay(Date.now()-864e5*(29-i)));
  S.items=Object.entries(RAW.items).map(([id,v])=>{
    const inf=RAW.info[id]||{},rec=days.map(d=>withDeep(RAW.ranks[d]?.[id])),seen=rec.filter(Boolean),[a,b]=[seen.at(-2),seen.at(-1)];
    return {...v,id,days,rec,last:b,prev:a,inf,delta:move(a,b),name:inf.name||v.name||'이름 확인 전 ('+(v.url.match(/\d+(?=\D*$)/)||[v.url])[0]+')',group:v.group||'기본',memo:v.memo||'',
      mid:inf.mid||'',volume:(inf.pc||0)+(inf.mo||0),history:rec.map(x=>x?x.r||null:undefined)}})}
function refresh(){build();
  if(document.activeElement?.closest('#main :is(input,select)'))return; // 검색·고르는 중이면 다음에 그림
  render()}
const rankTxt=x=>x?x.r?x.r+'위':x.d+'위 밖':'-';
const times=x=>{const t=Object.entries(x.t||{}).sort();return t.length>1?`<div class="tiny muted">${t.map(([h,r])=>`${esc(h.slice(0,2)+':'+h.slice(2))} ${r?+r+'위':'밖'}`).join('<br>')}</div>`:''}; // 쇼핑: 그날 조회한 시각마다
const asks=i=>[['req/'+i.id,Date.now()],...(i.type==='shop'&&i.last&&!RAW.ranks[i.days.at(-1)]?.[i.id]?.r?[['deepreq/'+i.id,Date.now()]]:[])]; // 기본 범위 밖인 쇼핑은 깊은 조회도 함께
const state=i=>RAW.req[i.id]?'조회 대기 중':i.inf.err?esc(i.inf.err):i.last?'':'첫 조회 대기 중';
const naverUrl=i=>i.type==='place'?(/^\d+$/.test(i.mid)?'https://m.place.naver.com/place/'+i.mid:''):/^https:\/\//.test(i.url)?i.url:'';
function pcState(){const s=RAW.status,min=s?.at?Math.floor((Date.now()-s.at)/6e4):null;
  if(min==null)return ['down','수집 PC 연결 전이에요. 알림 PC에서 설치.bat을 한 번 실행해 주세요'];
  if(min>20)return ['up',`수집 PC가 ${min>=1440?Math.floor(min/1440)+'일':min>=60?Math.floor(min/60)+'시간':min+'분'}째 응답이 없어요. 알림 PC가 켜져 있는지 확인해 주세요`];
  if(s.until>Date.now())return ['up',`${esc(s.err)} (${new Date(s.until).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})} 이후)`];
  return ['',s.left?`조회 중 · ${s.left}개 남음`:'정상']}
const deepMsg=()=>RAW.deep.until>Date.now()?`쇼핑 500위: ${esc(RAW.deep.err)}. 오늘은 멈추고 내일 다시 해요. 알림 PC의 크롤 창을 확인해 주세요`:'';
const pcCard=()=>`<div class="card"><h3>수집 PC</h3><div style="margin-top:6px">${pcState()[1]}</div>${deepMsg()?`<div style="margin-top:6px">${deepMsg()}</div>`:''}<div class="small muted" style="margin-top:6px">키워드 ${S.items.length} / ${LIMIT}개 등록</div></div>`;

/* --- 화면 조각 --- */
const wide=matchMedia('(min-width:1100px)'),phone=matchMedia('(max-width:699px)');
const VIEWS=[['place','플레이스'],['shop','쇼핑'],['report','리포트']],WHEN={place:'매일 14시에 자동 조회',shop:'매일 12시에 자동 조회'};
const V={f:'all',group:'',sort:'drop',q:'',span:7,allLog:false,days:7,rtype:'place'}; // 고른 필터(새로고침하면 처음으로)
const FILTERS=[['all','전체',()=>true],['down','하락',i=>i.delta<0],['up','상승',i=>i.delta>0],['top','10위 안',i=>i.last?.r&&i.last.r<=10],['out','순위 밖',i=>i.last&&!i.last.r],['fav','즐겨찾기',i=>i.fav],['bad','확인 필요',i=>i.inf.err]];
const rk=i=>i.last?.r||9999,SORTS={drop:['하락 먼저',(a,b)=>(b.delta<0)-(a.delta<0)||(b.delta>0)-(a.delta>0)||rk(a)-rk(b)],rank:['순위 높은순',(a,b)=>rk(a)-rk(b)],
  delta:['변동 큰순',(a,b)=>Math.abs(b.delta)-Math.abs(a.delta)],volume:['검색량순',(a,b)=>b.volume-a.volume],new:['최근 등록순',(a,b)=>b.created-a.created]};
const md=d=>+d.slice(5,7)+'/'+ +d.slice(8),num=v=>v==null?'-':fmtN(v),won=v=>v?fmtN(v)+'원':'-';
const chg=d=>d===OUT?'<span class="down">▼ 이탈</span>':d===IN?'<span class="up">▲ 진입</span>':d>0?`<span class="up">▲ ${d}</span>`:d<0?`<span class="down">▼ ${-d}</span>`:'<span class="muted">그대로</span>';
const big=x=>`<span class="big ${!x?.r?'o':x.r<=10?'t':''}">${x?x.r||x.d+'위<br>밖':'-'}</span>`;
const btns=(list,on,key,fn)=>list.map(([k,l])=>`<button class="tab ${k===on?'on':''}" data-f="${key+k}" aria-pressed="${k===on}" onclick="${fn}('${k}')">${l}</button>`).join('');
const cell=(x,p)=>{const m=move(p,x);return `<td class="c"><i class="${m>0?'u':m<0?'d':''}${Math.abs(m)>=3?' hi':''}">${x?x.r||`<span title="${x.d}위까지 확인">밖</span>`:'-'}</i></td>`};
const kwBtn=(i,sub)=>`<button class="kwb" data-f="k${i.id}"><b>${i.fav?'★ ':''}${esc(i.keyword)}</b><span>${sub}</span></button>`;
const spark=i=>{const h=i.rec.slice(-14),v=h.filter(x=>x?.r).map(x=>x.r),lo=Math.min(...v),hi=Math.max(...v,lo+1);let p='',pen=false;
  h.forEach((x,n)=>{if(!x?.r){pen=false;return}p+=(pen?'L':'M')+(2+n*4)+' '+(3+(x.r-lo)/(hi-lo)*22).toFixed(1);pen=true});
  return `<svg aria-hidden="true" width="56" height="28" fill="none" stroke="var(--sub)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="${p}"/></svg>`};
const say=i=>{const [a,b]=[i.prev,i.last],d=i.delta;
  if(!b)return ['','첫 조회를 기다리고 있어요'];
  if(d===OUT)return ['down',`직전 ${a.r}위에서 ${b.d}위 밖으로 밀렸어요`];if(d===IN)return ['up',`${a.d}위 밖에서 들어왔어요`];
  if(d)return [d>0?'up':'down',`직전 ${a.r}위에서 ${Math.abs(d)}계단 ${d>0?'올랐어요':'떨어졌어요'}`];
  return ['',!b.r?`${b.d}위까지 확인했지만 보이지 않아요`:!a?'첫 기록이에요':a.r?'직전 조회와 같은 순위예요':'']};
const moves=(u,d,same)=>d&&u?`${d}개 떨어지고 ${u}개 올랐어요`:u?`${u}개 올랐어요`:d?`${d}개 떨어졌어요`:same;
const ofType=t=>S.items.filter(i=>i.type===t);
const shown=t=>{const f=FILTERS.find(x=>x[0]===V.f)[2],q=V.q.replace(/\s/g,'');
  return ofType(t).filter(i=>f(i)&&(!V.group||i.group===V.group)&&(i.keyword+i.name+i.memo).replace(/\s/g,'').includes(q)).sort(SORTS[V.sort][1])};

function listHtml(t,sel){const its=shown(t);
  if(!its.length)return '<p class="muted">조건에 맞는 키워드가 없어요. 검색어를 지우거나 전체를 눌러 보세요.</p>';
  if(phone.matches)return its.map(i=>`<button class="m" data-f="k${i.id}" onclick="openItem('${i.id}')">${big(i.last)}<span class="kwb"><b>${i.fav?'★ ':''}${esc(i.keyword)}</b><span>${state(i)||esc(i.name)}</span></span>${spark(i)}<span class="rt">${i.last?chg(i.delta):'-'}</span></button>`).join('');
  const idx=Array.from({length:V.span-1},(_,n)=>28-n);
  return `<div class="tbl" data-s="list"><table><thead><tr><th scope="col">키워드</th><th scope="col">현재</th><th scope="col">변동</th>${idx.map(j=>`<th scope="col" class="c">${md(its[0].days[j])}</th>`).join('')}</tr></thead>
    <tbody>${its.map(i=>`<tr class="${i.id===sel?'on':''}" onclick="openItem('${i.id}')"><th scope="row">${kwBtn(i,state(i)||esc(i.name))}</th><td>${big(i.last)}</td><td>${i.last?chg(i.delta):'-'}</td>${idx.map(j=>cell(i.rec[j],i.rec[j-1])).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="hint">빨강은 전날보다 오른 날, 파랑은 떨어진 날이고, 3계단 이상 움직이면 칸을 칠해요. 밖은 확인한 순위 안에 없던 날, -는 기록이 없는 날이에요.</p>`}

function detailHtml(i){const x=i.last,st=state(i),url=naverUrl(i),[c,t]=say(i),rs=i.rec.filter(r=>r?.r).map(r=>r.r),place=i.type==='place';
  const log=i.days.map((d,n)=>[d,i.rec[n],i.rec[n-1]]).filter(r=>r[1]).reverse(),rows=V.allLog?log:log.slice(0,7);
  const facts=[['30일 최고',rs.length?Math.min(...rs)+'위':'-'],['목표',i.goal?`${i.goal}위${x?x.r&&x.r<=i.goal?' 달성':' 미달':''}`:'없음'],
    ['월 검색량',i.inf.at?`${fmtN(i.volume)}<br><span class="small muted" style="font-weight:400">PC ${num(i.inf.pc)}, 모바일 ${num(i.inf.mo)}</span>`:'-'],...(place?[['카테고리',esc(i.inf.cat||'-')]]:[['판매처',esc(i.inf.mall||'-')],['가격',won(x?.pr)]]),
    ['그룹',esc(i.group)],['MID',esc(i.mid||'-')],['마지막 조회',i.inf.at?new Date(i.inf.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'-'],...(i.memo?[['메모',esc(i.memo)]]:[])];
  return `<aside class="detail" aria-label="키워드 상세">
    <button class="back" onclick="go('${i.type}')"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>목록</button>
    <div class="dhead"><div><h2>${esc(i.keyword)}</h2><p>${url?`<a href="${esc(url)}" target="_blank" rel="noopener" style="color:inherit">${esc(i.name)}</a>`:esc(i.name)}</p><p class="say ${c}">${t}</p>${st&&x?`<p>${st}</p>`:''}</div>
      <div class="huge ${x?.r?'':'o'}"><b class="n">${x?x.r||x.d+'위 밖':'-'}</b>${x?.r?'위':''}</div></div>
    <div><h3>최근 30일</h3>${chart(i)}</div>
    <dl class="facts">${facts.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="acts"><button class="btn" data-f="re" onclick="recheckOne('${i.id}')" ${RAW.req[i.id]?'disabled':''}>${RAW.req[i.id]?'조회 대기 중':'다시 조회'}</button><button class="btn sub" data-f="fav" onclick="toggleFav('${i.id}')">${i.fav?'즐겨찾기 해제':'즐겨찾기'}</button><button class="btn sub" data-f="ed" onclick="editItem('${i.id}')">수정</button></div>
    <div><h3>날짜별 기록</h3>${rows.length?`<table class="log"><thead><tr>${(place?['날짜','순위','방문자','블로그','저장']:['날짜','순위','리뷰','가격']).map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([d,r,p])=>{const m=move(p,r);return `<tr><th scope="row">${md(d)}</th><td><b class="${m>0?'up':m<0?'down':''}">${rankTxt(r)}</b>${place?'':times(r)}</td>${(place?[num(r.rv),num(r.bl),num(r.sv)]:[num(r.rv),won(r.pr)]).map(v=>`<td>${v}</td>`).join('')}</tr>`}).join('')}</tbody></table>
      ${log.length>7?`<button class="tab" data-f="log" style="padding:0" onclick="setV('allLog',${!V.allLog})">${V.allLog?'최근 7일만 보기':`${log.length}일 모두 보기`}</button>`:''}`:'<p class="muted">아직 기록이 없어요</p>'}</div>
    <div><h3>상위 10</h3><span class="small muted">마지막 조회 기준, 광고 제외</span>${i.inf.top?.length?`<ol class="tops">${i.inf.top.map(o=>`<li class="${o.id===i.mid?'me':''}"><span class="n">${o.r}</span><span>${esc(o.n)}<small>${[esc(o.c||''),'리뷰 '+num(o.rv),o.pr?won(o.pr):''].filter(Boolean).join(', ')}</small></span></li>`).join('')}</ol>`:'<p class="muted">아직 없어요</p>'}</div></aside>`}

const empty=t=>`<h1>추적할 키워드를 등록해 주세요</h1><p class="muted">등록하면 바로 조회하고, 플레이스는 매일 14시, 쇼핑은 매일 12시에 자동으로 기록해요.</p><button class="btn" onclick="addForm('${t}')">${TYPES[t].t} 키워드 등록</button>`;
function rankPage(t){const all=ofType(t);if(!all.length)return empty(t);
  const groups=[...new Set(all.map(i=>i.group))];if(!groups.includes(V.group))V.group=''; // 다른 메뉴에서 고른 그룹이면 풂
  const its=shown(t),open=all.find(i=>i.id===sub),sel=open||(wide.matches?its[0]||all[0]:null),today=all.some(i=>i.rec.at(-1)),n=f=>all.filter(f).length;selId=sel?.id;
  return `<h1>${today?'오늘':'마지막 조회에서'} ${moves(n(i=>i.delta>0),n(i=>i.delta<0),'순위가 바뀐 키워드가 없어요')}</h1>
    <div class="split ${open?'open':''}"><section class="listcol" aria-label="키워드 목록"><div class="bar1">
      <div class="tabs">${btns(FILTERS.filter(([k,,f])=>['all','down','up'].includes(k)||k===V.f||n(f)).map(([k,l,f])=>[k,`${l} ${n(f)}`]),V.f,'f','setF')}</div>
      <label class="push" style="display:contents"><span class="sr">키워드, 업체, 메모 검색</span><input class="input push" type="search" data-f="q" placeholder="키워드, 업체, 메모" value="${esc(V.q)}" oninput="search(this.value)"></label>
      ${groups.length>1?`<select class="input" data-f="group" aria-label="그룹" onchange="setV('group',this.value)"><option value="">모든 그룹</option>${groups.map(g=>`<option ${g===V.group?'selected':''}>${esc(g)}</option>`).join('')}</select>`:''}
      <select class="input" data-f="sort" aria-label="정렬" onchange="setV('sort',this.value)">${Object.entries(SORTS).map(([k,[l]])=>`<option value="${k}" ${k===V.sort?'selected':''}>${l}</option>`).join('')}</select>
      <div class="tabs span">${btns([7,14,30].map(d=>[d,d+'일']),V.span,'s','setSpan')}</div>
      <button class="tab" data-f="all" onclick="recheck('${t}')">모두 다시 조회</button><button class="tab" data-f="xls" onclick="exportSheet('${t}')">엑셀 저장</button></div>
      <div id="list">${listHtml(t,sel?.id)}</div></section>${sel?detailHtml(sel):''}</div>`}

/* --- 리포트: 지금 순위를 1·7·14일 전 기록과 비교 --- */
function reportPage(){const t=V.rtype,all=ofType(t),R=report(all,V.days),{rows}=R,date=n=>{const d=all[0].days[n];return `${+d.slice(5,7)}월 ${+d.slice(8)}일`};
  const kw=x=>`<button onclick="openItem('${x.it.id}')">${esc(x.it.keyword)}</button>`,from=x=>x.a.r?x.a.r+'위':x.a.d+'위 밖',to=x=>rankTxt(x.b),path=x=>`${kw(x)} ${from(x)}에서 ${to(x)}`;
  const some=(l,f=kw)=>l.slice(0,3).map(f).join(', ')+(l.length>3?` 외 ${l.length-3}개`:'');
  const head=`<div class="bar1 rep"><div class="tabs">${btns([1,7,14].map(d=>[d,d+'일']),V.days,'d','setDays')}</div><div class="tabs push">${btns([['place','플레이스'],['shop','쇼핑']],t,'r','setRtype')}</div></div>`;
  if(!rows.length)return head+`<h1>아직 비교할 기록이 없어요</h1><p class="muted">${all.length?'서로 다른 날에 두 번 이상 조회하면 리포트가 만들어져요.':`${TYPES[t].t} 키워드를 등록하면 매일 순위를 기록해요.`}</p>`;
  const best=R.up.filter(x=>x.delta!==IN)[0],worst=R.down.filter(x=>x.delta!==OUT)[0],ins=R.up.filter(x=>x.delta===IN),outs=R.down.filter(x=>x.delta===OUT),d1=n=>n.toFixed(1),rv=R.names.filter(g=>g.rv>0).sort((a,b)=>b.rv-a.rv);
  const late=rows.filter(x=>x.from>R.base).length;
  const f=[['10위 안',(R.topA===R.topB?`${R.topB}개로 같아요.`:`${R.topA}개에서 ${R.topB}개로 ${R.topB>R.topA?'늘었어요':'줄었어요'}.`)+(R.topIn.length?` 새로 들어온 키워드는 ${some(R.topIn)}.`:'')+(R.topOut.length?` 벗어난 키워드는 ${some(R.topOut)}.`:'')],
    R.both&&['평균 순위',`${d1(R.avgA)}위에서 ${d1(R.avgB)}위로 ${d1(R.avgA)===d1(R.avgB)?'같아요':R.avgB<R.avgA?'올랐어요':'떨어졌어요'}. <span class="small muted">두 날 모두 순위가 있는 ${R.both}개 기준</span>`],
    worst&&['가장 많이 떨어진 키워드',`${path(worst)} ${chg(worst.delta)}`],best&&['가장 많이 오른 키워드',`${path(best)} ${chg(best.delta)}`],
    outs.length&&['확인 범위 밖으로 밀린 키워드',some(outs)],ins.length&&['확인 범위에 새로 들어온 키워드',some(ins)],
    R.falling.length&&['계속 떨어지는 키워드',some(R.falling,x=>`${kw(x)} ${x.fall}번 연속`)],
    R.shaky.length&&['오르내림이 큰 키워드',some(R.shaky,x=>`${kw(x)} ${x.best}~${x.worst}위`)],
    R.goals.length&&['목표 순위',R.missed.length?`${R.goals.length}개 중 ${R.goals.length-R.missed.length}개 달성. 못 미친 키워드는 ${some(R.missed,x=>`${kw(x)} ${to(x)}(목표 ${x.it.goal}위)`)}.`:`${R.goals.length}개 모두 달성했어요.`],
    rv.length&&['리뷰가 가장 많이 늘어난 곳',`${esc(rv[0].name)} +${fmtN(rv[0].rv)}개`]].filter(Boolean);
  return `${head}<h1>${V.days}일 동안 ${moves(R.up.length,R.down.length,'순위가 바뀐 키워드가 없어요')}</h1>
    <p class="muted" style="margin:-14px 0 24px">${date(R.base)}과 ${date(R.end)} 순위를 비교했어요. ${late?`${date(R.base)} 기록이 없는 ${late}개는 그 뒤 첫 기록과 비교했어요. `:''}${R.wait.length?`비교할 기록이 부족한 ${R.wait.length}개는 뺐어요.`:''}</p>
    <dl class="find">${f.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <section class="sec plain"><h2>${t==='place'?'업체별':'상품별'}</h2><div class="tbl" data-s="names"><table><thead><tr>${[t==='place'?'업체':'상품','키워드','상승','하락','10위 안','리뷰 증감'].map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${R.names.map(g=>`<tr><th scope="row"><span class="kwb"><b>${esc(g.name)}</b></span></th><td>${g.n}</td><td>${g.up?`<span class="up">▲ ${g.up}</span>`:'-'}</td><td>${g.down?`<span class="down">▼ ${g.down}</span>`:'-'}</td><td>${g.top}</td><td>${plus(g.rv)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="sec"><h2>키워드별</h2><div class="tbl" data-s="kws"><table><thead><tr>${['키워드','비교한 날','이전','현재','변동','기간 최고','기간 최저','리뷰 증감'].map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(x=>`<tr onclick="openItem('${x.it.id}')"><th scope="row">${kwBtn(x.it,esc(x.it.name))}</th><td>${md(x.it.days[x.from])}</td><td>${from(x)}</td><td><b style="font-weight:600">${to(x)}</b></td><td>${chg(x.delta)}</td><td>${x.best?x.best+'위':'-'}</td><td>${x.worst?x.worst+'위':'-'}</td><td>${plus(x.rv)}</td></tr>`).join('')}</tbody></table></div></section>`}
const plus=v=>v==null?'-':v>0?'+'+fmtN(v):fmtN(v);

const morePage=()=>`<h1>설정</h1>`+pcCard()+`<div class="card">
      <button class="listlink" data-f="th" onclick="cycleTheme()"><span class="grow">화면 테마</span><span class="small muted">${{auto:'시스템',light:'라이트',dark:'다크'}[S.theme]}</span></button>
      <button class="listlink" onclick="rfmLogout()"><span class="grow">로그아웃</span><span class="small muted">admin</span></button></div>
    <p class="hint" style="max-width:640px">플레이스는 300위까지, 쇼핑은 보통 40~60위까지, 거기 없으면 하루 한 번 500위까지 확인해요. 범위를 벗어나면 "40위 밖"처럼 확인한 끝 순위를 보여줘요.</p>`;

let selId='',listY=0; // 폰·태블릿: 상세에서 돌아올 때 목록 스크롤 위치
/* --- 화면(같은 이름의 index.html 함수를 바꿔 끼움) --- */
const live={
  render(){
    if(!['place','shop','report','more'].includes(route))route='place';
    applyTheme();const dark=document.documentElement.dataset.theme==='dark';$('meta[name=theme-color]').content=dark?'#18202c':'#ffffff';
    const m=$('#main'),f=document.activeElement?.dataset?.f,pos=[...m.querySelectorAll('[data-s]')].map(e=>[e.dataset.s,e.scrollLeft,e.scrollTop]); // 다시 그려도 스크롤·포커스 유지
    const [bad,txt]=pcState(),t=route==='shop'?'shop':'place',tabs=VIEWS.map(([k,l])=>[k,l+(k==='report'?'':` ${ofType(k).length}`)]);
    $('header.top').innerHTML=`<button class="brand" onclick="go('place')"><img src="icon-192.png" alt="" width="30" height="30"><span class="logo">랭포미</span><small>RankForMe</small></button><nav class="tabs" aria-label="메뉴">${btns(tabs,route,'v','go')}</nav>
      <span class="stat">${bad?'':RAW.status?.left?txt:WHEN[route]||''}</span><button class="tab tt" data-f="tt" onclick="flipTheme()">${dark?'밝게 보기':'어둡게 보기'}</button>
      <button class="tab ${route==='more'?'on':''}" data-f="more" onclick="go('more')">설정</button><button class="btn add" data-f="add" onclick="addForm('${t}')">키워드 등록</button>`;
    $('#nav').innerHTML=VIEWS.map(([k,l])=>`<button class="${k===route?'on':''}" data-f="n${k}" onclick="go('${k}')">${l}</button>`).join('')+`<button class="add" data-f="nadd" onclick="addForm('${t}')">등록</button>`;
    m.innerHTML=(route==='more'?'':[bad?txt:'',route==='shop'?deepMsg():''].filter(Boolean).map(x=>`<p class="note" role="status">${x}</p>`).join(''))+(route==='report'?reportPage():route==='more'?morePage():rankPage(route));
    pos.forEach(([k,x,y])=>{const e=m.querySelector(`[data-s="${k}"]`);if(e){e.scrollLeft=x;e.scrollTop=y}});
    if(f)$(`[data-f="${CSS.escape(f)}"]`)?.focus({preventScroll:true})},
  setV(k,v){V[k]=v;render()},
  setF:k=>setV('f',k),setSpan:d=>setV('span',+d),setDays:d=>setV('days',+d),setRtype:t=>setV('rtype',t),
  search(q){V.q=q;$('#list').innerHTML=listHtml(route,selId)}, // 입력칸은 그대로 두어 한글 조합이 끊기지 않게
  flipTheme(){S.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';render()},
  addForm(type){
    const sh=sheet(`<h2>${TYPES[type].t} 키워드 등록</h2><div class="small muted">지금 ${S.items.length}개 · 최대 ${LIMIT}개</div>
      <label class="lb">${type==='place'?'플레이스 주소 또는 MID':'스마트스토어·가격비교 상품 주소 또는 MID'}</label><input class="input" id="fUrl" placeholder="https://...">
      <label class="lb">검색 키워드 <span class="muted tiny">쉼표·줄바꿈으로 여러 개</span></label><textarea class="input" id="fKw" rows="3" placeholder="${type==='place'?'강남 맛집, 강남역 고기집':'캠핑의자, 경량 캠핑의자'}"></textarea>
      <label class="lb">이름 <span class="muted tiny">비워두면 순위 조회 때 자동으로 채워요</span></label><input class="input" id="fName" maxlength="60">
      <label class="lb">그룹</label><input class="input" id="fGroup" list="glist" value="기본" maxlength="20"><datalist id="glist">${[...new Set(S.items.map(i=>i.group))].map(g=>`<option value="${esc(g)}">`).join('')}</datalist>
      <button class="btn block" style="margin-top:18px" id="fSave">등록</button>`);
    const v=id=>sh.querySelector(id).value.trim();
    sh.querySelector('#fSave').onclick=async e=>{
      const url=v('#fUrl'),kws=[...new Set(v('#fKw').split(/[,\n]/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean))];
      if(!URL_OK[type].test(url))return toast(type==='place'?'네이버 플레이스 주소를 넣어주세요':'네이버 스마트스토어나 가격비교 상품 주소를 넣어주세요');
      const add=kws.filter(k=>k.length<=50&&!S.items.some(i=>i.type===type&&i.keyword===k&&i.url===url));
      if(!add.length)return toast(kws.length?'이미 등록했거나 너무 긴 키워드예요':'키워드를 넣어주세요');
      if(S.items.length+add.length>LIMIT)return toast(`최대 ${LIMIT}개까지 등록해요. 지금 ${S.items.length}개라 ${Math.max(0,LIMIT-S.items.length)}개만 더 넣을 수 있어요`);
      const ch={};add.forEach((keyword,n)=>{const id=push(ref(db,'rfm/items')).key;ch['items/'+id]={type,keyword,url,name:v('#fName'),group:cleanGroup(v('#fGroup')),created:Date.now()+n};ch['req/'+id]=Date.now()});
      e.target.disabled=true;
      try{await update(ref(db,'rfm'),ch);closeSheet();toast(`${add.length}개를 등록했어요. 바로 조회할게요.`)}
      catch{e.target.disabled=false;toast('등록하지 못했어요. 잠시 후 다시 해주세요')}}},
  recheck(type){const its=S.items.filter(i=>i.type===type&&!RAW.req[i.id]);
    if(!its.length)return toast('이미 모두 조회 대기 중이에요');
    if(its.length>10&&!confirm(`${its.length}개를 다시 조회할까요? 네이버에 막히지 않게 천천히 조회해서 ${Math.ceil(its.length*6/60)}분쯤 걸려요.`))return;
    save(Object.fromEntries(its.flatMap(i=>asks(i))),'재조회를 요청했어요. 바로 시작해요.')},
  openItem(id){const i=S.items.find(x=>x.id===id);if(!i)return;
    if(!sub)listY=scrollY;
    if(wide.matches&&route===i.type){sub=id;history.replaceState(null,'',`#/${i.type}/${id}`);return render()} // PC는 옆 칸만 바뀌므로 뒤로가기 기록을 쌓지 않음
    go(i.type,id)},
  toggleFav(id){const i=S.items.find(x=>x.id===id);save({[`items/${id}/fav`]:i.fav?null:true},i.fav?'즐겨찾기에서 뺐어요':'즐겨찾기에 넣었어요')},
  recheckOne(id){save(Object.fromEntries(asks(S.items.find(x=>x.id===id))),'재조회를 요청했어요. 바로 조회해요.')},
  editItem(id){const i=S.items.find(x=>x.id===id),sh=sheet(`<h2>${esc(i.keyword)}</h2>
      <label class="lb" for="dGoal">목표 순위</label><select class="input" id="dGoal">${['없음',1,3,5,10,20].map(g=>`<option ${String(i.goal||'없음')===String(g)?'selected':''}>${g}</option>`).join('')}</select>
      <label class="lb" for="dGroup">그룹</label><input class="input" id="dGroup" maxlength="20" value="${esc(i.group)}">
      <label class="lb" for="dMemo">메모</label><input class="input" id="dMemo" maxlength="200" value="${esc(i.memo)}" placeholder="예) 10/30부터 리뷰 이벤트">
      <button class="btn block" style="margin-top:18px" id="dSave">저장</button>
      <button class="btn ghost block" style="margin-top:8px" id="dDel">키워드 삭제</button>`),v=q=>sh.querySelector(q).value;
    sh.querySelector('#dSave').onclick=()=>{const p=`items/${id}/`,ch={[p+'goal']:+v('#dGoal')||null,[p+'group']:cleanGroup(v('#dGroup')),[p+'memo']:v('#dMemo').trim()||null};closeSheet();save(ch,'저장했어요')};
    sh.querySelector('#dDel').onclick=()=>{if(!confirm(`"${i.keyword}" 키워드를 삭제할까요? 지금까지의 순위 기록도 화면에서 사라져요.`))return;closeSheet();go(i.type);
      save({['items/'+id]:null,['info/'+id]:null,['done/'+id]:null,['req/'+id]:null,['deepreq/'+id]:null,['deepdone/'+id]:null},'삭제했어요')}},
  async exportSheet(type){const its=S.items.filter(i=>i.type===type);if(!its.length)return toast('내보낼 데이터가 없어요');
    const days=its[0].days.filter(d=>its.some(i=>i.rec[i.days.indexOf(d)])).reverse();
    try{const X=await loadXlsx(),wb=X.utils.book_new();
      X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([['키워드','대상','MID','그룹','월검색량','메모',...days],...its.map(i=>[i.keyword,i.name,i.mid,i.group,i.volume,i.memo,...days.map(d=>{const x=i.rec[i.days.indexOf(d)];return x?x.r||x.d+'위 밖':''})])]),'순위');
      X.writeFile(wb,`랭포미_${TYPES[type].t}_${kstDay(Date.now())}.xlsx`)}catch{toast('엑셀을 만들지 못했어요. 새로고침 후 다시 해주세요')}},
  rfmLogout:()=>signOut(auth).then(()=>location.reload())};
const cleanGroup=g=>g.replace(/['"\\<>&]/g,'').trim()||'기본';

/* --- 로그인 뒤 한 번 --- */
function start(){
  Object.assign(window,live);S={...S,items:[]};
  for(const q of [wide,phone])q.addEventListener('change',()=>render());
  [route,sub='']=location.hash.slice(2).split('/');let lastRoute=route;
  addEventListener('hashchange',()=>{if(!wide.matches||route!==lastRoute)scrollTo(0,!sub&&route===lastRoute?listY:0);lastRoute=route}); // index.html의 hashchange가 먼저 그린 뒤
  document.documentElement.classList.add('live');document.documentElement.classList.remove('locked');$('#login')?.remove();
  const fail=()=>toast('데이터를 불러오지 못했어요. 새로고침해 주세요');
  for(const k of ['items','info','req','status','deep'])onValue(ref(db,'rfm/'+k),s=>{RAW[k]=s.val()||(k==='status'?null:{});refresh()},fail);
  onValue(query(ref(db,'rfm/ranks'),orderByKey(),startAt(kstDay(Date.now()-864e5*30))),s=>{RAW.ranks=s.val()||{};refresh()},fail);
  setInterval(refresh,6e4); // 수집 PC 응답 시간·날짜 바뀜 반영
}
function loginForm(msg=''){
  $('#login')?.remove();const el=document.createElement('form');el.id='login';el.className='card';
  el.innerHTML=`<div class="row" style="gap:8px;margin-bottom:16px"><img src="icon-192.png" alt="" width="34" height="34" style="border-radius:9px"><span class="logo">랭포미</span></div>
    <label class="lb" for="lId">아이디</label><input class="input" id="lId" name="username" autocomplete="username" autocapitalize="none" required>
    <label class="lb" for="lPw">비밀번호</label><input class="input" id="lPw" name="password" type="password" autocomplete="current-password" required>
    <div class="small up" role="alert" style="min-height:20px;margin-top:10px">${msg}</div><button class="btn block" style="margin-top:6px">로그인</button>
    <div class="tiny muted" style="margin-top:12px;text-align:center">하이어애드 관리자 계정으로 로그인해요</div>`;
  el.onsubmit=async e=>{e.preventDefault();const b=el.querySelector('button'),err=el.querySelector('[role=alert]');b.disabled=true;err.textContent='';
    const id=$('#lId').value.trim();
    try{await signInWithEmailAndPassword(auth,id.includes('@')?id:id+'@higherad.app',$('#lPw').value)}
    catch(x){b.disabled=false;err.textContent={'auth/too-many-requests':'여러 번 틀려 잠시 막혔어요. 잠시 후 다시 해주세요','auth/network-request-failed':'인터넷 연결을 확인해 주세요'}[x.code]||(/invalid-(credential|email|login)|wrong-password|user-not-found/.test(x.code)?'아이디나 비밀번호가 맞지 않아요':`로그인 서버 오류예요 (${x.code||x.message})`)}};
  document.body.append(el);$('#lId').focus()}
let started=false;
onAuthStateChanged(auth,async u=>{
  if(u?.email===OWNER){if(!started){started=true;start()}return}
  if(started)return location.reload(); // 다른 탭에서 로그아웃
  if(u){loginForm('이 계정은 랭포미를 쓸 수 없어요');denied=true;return signOut(auth)}
  if(denied){denied=false;return} // 위 안내 문구를 지우지 않음
  loginForm()});
let denied=false;

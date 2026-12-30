/* 실사용 모드: 로그인하면 index.html의 예시 데이터를 RTDB rfm/의 실제 순위로 바꾸고, 실제로 되는 메뉴(홈·플레이스·쇼핑·설정)만 남긴다.
   순위 조회는 알림 PC의 local_macro/Naver/랭포미 수집/collect.py가 함 — 이 화면은 등록·표시만.
   파일로 직접 열면(file:) 이 스크립트가 안 돌아 예전 기획 화면 그대로 보임
   rfm/ items{type,keyword,url,name,group,memo,fav,goal,created} · info{name,cat,mall,mid,pc,mo,top,err,at} · ranks/{날짜}/{id}{r 순위(0=밖),d 확인한 끝 순위,rv,bl,sv,pr, t{HHMM: 순위} 쇼핑만, x{r,d,at} 쇼핑 로그인 창 조회(deep.py)} · req(조회 요청 — 수집 PC가 바로 받음) · done(마지막 조회 ms) · status · deep{until,err}·deepreq·deepdone = deep.py(쇼핑 500위) */
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.10.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.10.0/firebase-auth.js';
import {getDatabase,ref,query,orderByKey,startAt,onValue,update,push} from 'https://www.gstatic.com/firebasejs/10.10.0/firebase-database.js';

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
    // 밖으로 나갔어도 오늘 확인한 범위가 어제 순위보다 얕으면 떨어진 것인지 알 수 없어 변동 없음으로 둠
    const d=!a||!b||!a.r?0:b.r?a.r-b.r:b.d>=a.r?-999:0;
    return {...v,id,days,rec,last:b,inf,delta:d,name:inf.name||v.name||'이름 확인 전 ('+(v.url.match(/\d+(?=\D*$)/)||[v.url])[0]+')',group:v.group||'기본',memo:v.memo||'',
      mid:inf.mid||'',volume:(inf.pc||0)+(inf.mo||0),history:rec.map(x=>x?x.r||null:undefined)}})}
function refresh(){build();
  if(document.activeElement?.closest('#main input'))return; // 검색어 입력 중이면 다음에 그림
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
const deepCard=()=>RAW.deep.until>Date.now()?`<div class="row small" style="margin-top:8px"><b style="flex:none">쇼핑 500위</b><span class="grow up">${esc(RAW.deep.err)}. 오늘은 멈추고 내일 다시 해요. 알림 PC의 크롤 창을 확인해 주세요</span></div>`:'';
const pcCard=()=>{const [c,t]=pcState();return `<div class="card"><div class="row small"><b style="flex:none">수집 PC</b><span class="grow ${c}">${t}</span><span class="muted" style="flex:none">${S.items.length} / ${LIMIT}개</span></div>${deepCard()}</div>`};

/* --- 화면(같은 이름의 index.html 함수를 바꿔 끼움) --- */
const live={
  howHtml:()=>'',
  tour(){},
  renderHome(){const fav=S.items.filter(i=>i.fav),bad=S.items.filter(i=>i.inf.err);
    return pcCard()+(S.items.length?'':`<div class="card"><h3>시작하기</h3><div class="small muted" style="margin-bottom:12px">키워드를 등록하면 바로 조회하고, 플레이스는 매일 14시, 쇼핑은 4시간마다 자동으로 기록해요.</div>
        <div class="row"><button class="btn grow" onclick="addForm('place')">플레이스 등록</button><button class="btn sub grow" onclick="addForm('shop')">쇼핑 등록</button></div></div>`)
      +(bad.length?`<div class="card"><h3>확인이 필요한 키워드</h3>${bad.map(itemCard).join('')}</div>`:'')
      +(S.items.length?summaryCard():'')+(fav.length?`<div class="card"><h3><span style="color:#f5b400">★</span> 즐겨찾기</h3>${fav.map(itemCard).join('')}</div>`:'')},
  renderMore:()=>pcCard()+`<div class="card"><h3>설정</h3>
      <button class="listlink" onclick="cycleTheme()"><span class="grow">화면 테마</span><span class="small muted">${{auto:'시스템',light:'라이트',dark:'다크'}[S.theme]}</span></button>
      <button class="listlink" onclick="rfmLogout()"><span class="grow">로그아웃</span><span class="small muted">admin</span></button></div>
    <div class="small muted" style="padding:0 4px;line-height:1.7">플레이스는 300위까지, 쇼핑은 4시간마다 보통 40~60위까지, 거기 없으면 하루 한 번 500위까지 확인해요. 범위를 벗어나면 "40위 밖"처럼 확인한 끝 순위를 보여줘요.</div>`,
  itemCard(i){const st=state(i),x=i.last;
    return `<div class="item" onclick="openItem('${i.id}')"><div class="rk">${x?.r?`<b>${x.r}</b><small>위</small>`:`<span class="out">${x?x.d+'위<br>밖':'-'}</span>`}</div>
      <div class="grow" style="min-width:0"><div class="kw">${i.fav?'<span style="color:#f5b400">★</span> ':''}${esc(i.keyword)}</div>
        <div class="nm">${esc(i.name)}${i.goal&&x?` <span class="tag">목표 ${i.goal}위 ${x.r&&x.r<=i.goal?'달성':'이탈'}</span>`:''}</div>
        <div class="row tiny muted" style="margin-top:5px;gap:6px;flex-wrap:wrap"><span class="tag ${i.type}">${TYPES[i.type].t}</span><span class="tag">${esc(i.group)}</span><span>월 ${fmtN(i.volume)}</span>${x?.rv!=null?`<span>리뷰 ${fmtN(x.rv)}</span>`:''}${st?`<span class="up">${st}</span>`:''}</div></div>
      <div class="rt">${dHtml(i.delta)}</div></div>`},
  rankList(its){const n=LS.days,idx=Array.from({length:n},(_,j)=>29-j);
    if(LS.downOnly)its=its.filter(i=>i.delta<0);
    const cls=(a,b)=>!a||!b||(!a.r&&!b.r)?'':a.r&&(!b.r||a.r<b.r)?'u':b.r&&(!a.r?a.d>=b.r:a.r>b.r)?'d':'';
    return `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px"><div class="seg rlseg" style="margin:0">${[7,14,30].map(d=>`<button class="${n===d?'on':''}" onclick="LS.days=${d};render()">${d}일</button>`).join('')}</div>
        <label class="small" style="display:flex;gap:5px;align-items:center;margin-left:auto"><input type="checkbox" ${LS.downOnly?'checked':''} onchange="LS.downOnly=this.checked;render()">하락만 보기</label></div>
      ${its.length?`<div class="card" style="padding:0;overflow:auto;max-height:70vh"><table class="rlist"><thead><tr><th class="kc" style="z-index:2">키워드 / 대상</th><th>변동</th>${idx.map(j=>`<th>${j===29?'오늘':dayLabel(j).slice(0,5)}</th>`).join('')}</tr></thead>
        <tbody>${its.map(i=>`<tr onclick="openItem('${i.id}')"><td class="kc"><b>${esc(i.keyword)}</b><small style="text-align:left">${state(i)?`<span class="up">${state(i)}</span>`:esc(i.name)}</small></td><td>${dHtml(i.delta)}</td>${idx.map(j=>{const x=i.rec[j];
          return `<td class="${cls(x,i.rec[j-1])}">${x?x.r||`<span class="muted">밖</span><small>${x.d}위까지</small>`:'<span class="muted">-</span>'}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="tiny muted" style="margin-top:6px">빨강 = 전날보다 오름 · 파랑 = 내림 · 밖 = 확인한 순위 안에 없음 · - = 기록 없음 · 행을 누르면 상세</div>`:'<div class="empty small">어제보다 떨어진 키워드가 없어요</div>'}`},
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
    const rs=i.rec.filter(x=>x?.r).map(x=>x.r),x=i.last,st=state(i),url=naverUrl(i),won=v=>v?fmtN(v)+'원':'-',num=v=>v==null?'-':fmtN(v);
    const info=[['월 검색량',i.inf.at?`PC ${num(i.inf.pc)} · 모바일 ${num(i.inf.mo)}`:'-'],i.type==='place'?['카테고리',esc(i.inf.cat||'-')]:['판매처 · 가격',`${esc(i.inf.mall||'-')} · ${won(x?.pr)}`],['MID',esc(i.mid||'-')],['마지막 조회',i.inf.at?new Date(i.inf.at).toLocaleString('ko-KR'):'-']];
    const rows=i.days.map((d,n)=>[d,i.rec[n]]).filter(r=>r[1]).reverse().map(([d,r])=>i.type==='place'?[d.slice(5),rankTxt(r),num(r.rv),num(r.bl),num(r.sv)]:[d.slice(5),rankTxt(r)+times(r),num(r.rv),won(r.pr)]);
    const sh=sheet(`<div class="row"><span class="tag ${i.type}">${TYPES[i.type].t}</span><span class="tag">${esc(i.group)}</span><span class="grow"></span><button class="iconbtn" id="dFav" aria-label="즐겨찾기" style="color:${i.fav?'#f5b400':'var(--sub)'}">${ic('star')}</button></div>
      <h2>${esc(i.keyword)}</h2><div class="muted small">${url?`<a class="lnk" href="${esc(url)}" target="_blank" rel="noopener">${esc(i.name)} ↗</a>`:esc(i.name)}</div>${st?`<div class="small up" style="margin-top:6px">${st}</div>`:''}
      <div class="stats" style="margin:14px 0">${[[rankTxt(x),'현재'],[dHtml(i.delta),'직전 대비'],[rs.length?Math.min(...rs)+'위':'-','30일 최고'],[num(x?.rv),'리뷰']].map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <div class="card" style="box-shadow:none;border:1px solid var(--line);padding:12px 8px 6px">${chart(i)}</div>
      ${info.map(([k,v])=>`<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="muted" style="width:110px;flex:none">${k}</span><span class="grow">${v}</span></div>`).join('')}
      <h3 style="font-size:15px;margin:16px 0 4px">날짜별 기록</h3>${rows.length?T(i.type==='place'?['날짜','순위','방문자리뷰','블로그리뷰','저장']:['날짜','순위','리뷰','가격'],rows):'<div class="small muted">아직 기록이 없어요</div>'}
      <h3 style="font-size:15px;margin:16px 0 4px">상위 10 <span class="tiny muted">마지막 조회 기준 · 광고 제외</span></h3>${(i.inf.top||[]).map(t=>`<div class="list-row ${t.id===i.mid?'me':''}"><span class="num">${t.r}</span><div class="grow"><div style="font-weight:600">${esc(t.n)}</div><div class="tiny muted" style="margin-top:2px">${esc(t.c||'')} · 리뷰 ${num(t.rv)}${t.pr?' · '+won(t.pr):''}</div></div></div>`).join('')||'<div class="small muted">아직 없어요</div>'}
      <div class="row" style="margin-top:14px"><label class="lb grow" style="margin:0">목표 순위</label><select class="input" id="dGoal" style="width:130px">${['없음',1,3,5,10,20].map(g=>`<option ${String(i.goal||'없음')===String(g)?'selected':''}>${g}</option>`).join('')}</select></div>
      <label class="lb">그룹</label><input class="input" id="dGroup" maxlength="20" value="${esc(i.group)}">
      <label class="lb">메모</label><input class="input" id="dMemo" maxlength="200" value="${esc(i.memo)}" placeholder="예) 10/30부터 리뷰 이벤트">
      <button class="btn block" style="margin-top:14px" id="dRe" ${RAW.req[id]?'disabled':''}>${ic('refresh',18)} ${RAW.req[id]?'조회 대기 중':'다시 조회'}</button>
      <button class="btn ghost block" style="margin-top:8px;color:var(--up)" id="dDel">삭제</button>`);
    const on=(s,ev,fn)=>sh.querySelector(s)[ev]=fn,set=(k,v,m)=>save({[`items/${id}/${k}`]:v},m);
    on('#dFav','onclick',()=>{closeSheet();set('fav',i.fav?null:true,i.fav?'즐겨찾기에서 뺐어요':'즐겨찾기에 넣었어요')});
    on('#dGoal','onchange',e=>set('goal',+e.target.value||null,'목표를 저장했어요'));
    on('#dGroup','onchange',e=>set('group',cleanGroup(e.target.value),'그룹을 저장했어요'));
    on('#dMemo','onchange',e=>set('memo',e.target.value.trim()||null,'메모를 저장했어요'));
    on('#dRe','onclick',()=>{closeSheet();save(Object.fromEntries(asks(i)),'재조회를 요청했어요. 바로 조회해요.')});
    on('#dDel','onclick',()=>{if(!confirm(`"${i.keyword}" 키워드를 삭제할까요? 지금까지의 순위 기록도 화면에서 사라져요.`))return;closeSheet();
      save({['items/'+id]:null,['info/'+id]:null,['done/'+id]:null,['req/'+id]:null,['deepreq/'+id]:null,['deepdone/'+id]:null},'삭제했어요')})},
  async exportSheet(type){const its=S.items.filter(i=>i.type===type);if(!its.length)return toast('내보낼 데이터가 없어요');
    const days=its[0].days.filter(d=>its.some(i=>i.rec[i.days.indexOf(d)])).reverse();
    try{const X=await loadXlsx(),wb=X.utils.book_new();
      X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([['키워드','대상','MID','그룹','월검색량','메모',...days],...its.map(i=>[i.keyword,i.name,i.mid,i.group,i.volume,i.memo,...days.map(d=>{const x=i.rec[i.days.indexOf(d)];return x?x.r||x.d+'위 밖':''})])]),'순위');
      X.writeFile(wb,`랭포미_${TYPES[type].t}_${kstDay(Date.now())}.xlsx`)}catch{toast('엑셀을 만들지 못했어요. 새로고침 후 다시 해주세요')}},
  rfmLogout:()=>signOut(auth).then(()=>location.reload())};
const cleanGroup=g=>g.replace(/['"\\<>&]/g,'').trim()||'기본'; // 그룹 이름은 목록의 onclick 안에 들어감

/* --- 로그인 뒤 한 번 --- */
function start(){
  const keep=['place','shop'],baseRender=window.render,baseMulti=window.multiChart;
  Object.assign(window,live,{
    render(){if(!['home','place','shop','more'].includes(route))route=route==='mytrack'?'place':'home';baseRender()},
    multiChart:(s,c)=>s.some(x=>x.h.some(v=>v!=null))?baseMulti(s,c):'<div class="empty">아직 순위 기록이 없어요</div>'});
  TREE.splice(0,TREE.length,...TREE.filter(g=>keep.includes(g.k)).map(g=>({...g,items:g.items.filter(x=>x.k===g.k)})));
  ALL.splice(0,ALL.length,...ALL.filter(x=>keep.includes(x.k)));
  Object.keys(MENUS).forEach(k=>k==='home'||keep.includes(k)||delete MENUS[k]);
  Object.assign(CHECK_INFO,{place:'매일 14시 자동 조회 · 300위까지',shop:'4시간마다 자동 조회(0·4·8·12·16·20시 5분) · 없으면 하루 한 번 500위까지'});
  S={...S,items:[],schedules:[],inbox:[],shortcuts:[],plan:'biz',fab:false,menus:['home',...keep].map(k=>({k,on:true}))};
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

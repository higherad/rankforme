/* 순위 비교 계산(화면 없음) — 기록 한 칸 = {r 순위(0=범위 밖), d 확인한 끝 순위, rv 리뷰} 또는 undefined(그날 기록 없음)
   확인: node memory/report.test.mjs */
export const OUT=-999,IN=999; // 범위 밖으로 이탈 / 범위 밖에서 진입
// a → b로 몇 계단 올랐나. 한쪽이 범위 밖이면, 그날 확인한 범위가 상대 순위보다 얕을 때는 알 수 없어 0
export const move=(a,b)=>!a||!b||(!a.r&&!b.r)?0:a.r&&b.r?a.r-b.r:a.r?(b.d>=a.r?OUT:0):(a.d>=b.r?IN:0);
const top10=x=>!!x.r&&x.r<=10,avg=l=>l.reduce((s,x)=>s+x,0)/l.length;

// items의 rec(30칸, 마지막 칸=오늘)로 days일 리포트. 끝 = 기록이 있는 가장 최근 날, 시작 = 그 days일 전(없으면 그 뒤 첫 기록)
export function report(items,days){
  const end=Math.max(-1,...items.map(i=>i.rec.findLastIndex(Boolean))),base=Math.max(0,end-days),rows=[],wait=[];
  for(const it of items){
    const from=it.rec.findIndex((x,n)=>x&&n>=base&&n<end),b=it.rec[end];
    if(from<0||!b){wait.push(it);continue}
    const a=it.rec[from],span=it.rec.slice(from,end+1).filter(Boolean),rs=span.filter(x=>x.r).map(x=>x.r);
    let fall=0;for(let n=span.length-1;n>0&&move(span[n-1],span[n])<0;n--)fall++;
    rows.push({it,a,b,from,delta:move(a,b),best:rs.length?Math.min(...rs):0,worst:rs.length?Math.max(...rs):0,fall,rv:a.rv!=null&&b.rv!=null?b.rv-a.rv:null})}
  rows.sort((x,y)=>(y.delta<0)-(x.delta<0)||Math.abs(y.delta)-Math.abs(x.delta)||(x.b.r||9999)-(y.b.r||9999));
  const up=rows.filter(x=>x.delta>0),down=rows.filter(x=>x.delta<0),both=rows.filter(x=>x.a.r&&x.b.r),by=new Map();
  for(const x of rows){const g=by.get(x.it.name)||{name:x.it.name,n:0,up:0,down:0,top:0,rv:null};
    g.n++;g.up+=x.delta>0;g.down+=x.delta<0;g.top+=top10(x.b);if(x.rv!=null)g.rv=Math.max(g.rv??-Infinity,x.rv);by.set(x.it.name,g)} // 리뷰는 업체 값이라 키워드끼리 더하지 않음
  return {base,end,rows,wait,up,down,
    avgA:both.length?avg(both.map(x=>x.a.r)):null,avgB:both.length?avg(both.map(x=>x.b.r)):null,both:both.length,
    topA:rows.filter(x=>top10(x.a)).length,topB:rows.filter(x=>top10(x.b)).length,
    topIn:rows.filter(x=>!top10(x.a)&&top10(x.b)),topOut:rows.filter(x=>top10(x.a)&&!top10(x.b)),
    falling:rows.filter(x=>x.fall>=3),shaky:rows.filter(x=>x.worst-x.best>=10&&Math.abs(x.delta)<(x.worst-x.best)/2),
    goals:rows.filter(x=>x.it.goal),missed:rows.filter(x=>x.it.goal&&!(x.b.r&&x.b.r<=x.it.goal)),
    names:[...by.values()].sort((a,b)=>b.down-a.down||b.up-a.up)}}

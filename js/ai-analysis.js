
/* RYXAU v3 Smart Entry Intelligence
   Deterministic SMC-inspired rules, not trained ML.
   Fixed price distances:
   SL  = $3
   TP1 = $5
   TP2 = $10
*/
const AIAnalysis=(()=>{
const SL=3,TP1=5,TP2=10,round=n=>Number(n.toFixed(2));

function ema(v,p){
let out=[],k=2/(p+1),x=null;
v.forEach(n=>{x=x===null?n:n*k+x*(1-k);out.push({value:x});});
return out;
}

function rsi(v,p=14){
if(v.length<=p)return 50;
let g=0,l=0;
for(let i=v.length-p;i<v.length;i++){
let d=v[i]-v[i-1];
if(d>0)g+=d;else l-=d;
}
return l===0?100:100-100/(1+g/l);
}

function atr(d,p=14){
if(d.length<p+1)return 0;
let t=d.slice(1).map((c,i)=>Math.max(
c.high-c.low,
Math.abs(c.high-d[i].close),
Math.abs(c.low-d[i].close)
));
return t.slice(-p).reduce((a,b)=>a+b,0)/p;
}

function macd(v){
let a=ema(v,12),b=ema(v,26);
let l=v.map((_,i)=>a[i].value-b[i].value),s=ema(l,9);
return{
line:l.at(-1),
signal:s.at(-1).value,
hist:l.at(-1)-s.at(-1).value
};
}

function indicators(d){
let c=d.map(x=>x.close),a=ema(c,9),b=ema(c,21),z=ema(c,50);
let ser=x=>x.map((v,i)=>({time:d[i].time,value:v.value}));
return{
ema9:ser(a),ema21:ser(b),ema50:ser(z),
e9:a.at(-1).value,e21:b.at(-1).value,e50:z.at(-1).value,
rsi:rsi(c),atr:atr(d),macd:macd(c)
};
}

function resample(d,m){
if(m===1)return d;
let sec=m*60,map=new Map();
d.forEach(c=>{
let t=Math.floor(c.time/sec)*sec,x=map.get(t);
if(!x){
x={time:t,open:c.open,high:c.high,low:c.low,close:c.close,volume:0};
map.set(t,x);
}else{
x.high=Math.max(x.high,c.high);
x.low=Math.min(x.low,c.low);
x.close=c.close;
}
x.volume+=c.volume||0;
});
return[...map.values()].sort((a,b)=>a.time-b.time);
}

function bias(d){
if(d.length<25)return{name:'INSUFFICIENT',score:0};
let x=indicators(d),p=d.at(-1).close;
let s=(p>x.e21?1:-1)+(x.e9>x.e21?1:-1)+(x.macd.hist>0?1:-1);
return{name:s>=2?'BULLISH':s<=-2?'BEARISH':'MIXED',score:s};
}

function structure(d){
let w=d.slice(-31,-1);
if(w.length<20)return{
bos:'Belum cukup data',choch:'Belum cukup data',
sweep:'Tidak terdeteksi',fvg:'Tidak terdeteksi',
ob:'Tidak terdeteksi',direction:'WAIT',
score:0,invalidation:null,parts:[]
};

let last=d.at(-1),prev=d.at(-2);
let hi=Math.max(...w.slice(-12).map(x=>x.high));
let lo=Math.min(...w.slice(-12).map(x=>x.low));
let old=w.slice(-24,-12);
let oldHi=Math.max(...old.map(x=>x.high));
let oldLo=Math.min(...old.map(x=>x.low));

let bullSweep=last.low<lo&&last.close>lo;
let bearSweep=last.high>hi&&last.close<hi;
let bUp=last.close>hi,bDown=last.close<lo;
let cUp=bUp&&prev.close<oldHi;
let cDown=bDown&&prev.close>oldLo;
let a=d.at(-3),c=last;
let bullFvg=a.high<c.low,bearFvg=a.low>c.high;
let ob='Tidak terdeteksi';

let recent=d.slice(-8,-1);
for(let i=recent.length-2;i>=0;i--){
let x=recent[i],n=recent[i+1]||last;
if(n.close>x.high&&x.close<x.open){
ob=`Bullish ${round(x.low)}–${round(x.high)}`;
break;
}
if(n.close<x.low&&x.close>x.open){
ob=`Bearish ${round(x.low)}–${round(x.high)}`;
break;
}
}

let score=0,parts=[];
if(bullSweep){score+=2;parts.push('Bullish liquidity sweep');}
if(bearSweep){score-=2;parts.push('Bearish liquidity sweep');}
if(bUp){score+=2;parts.push('Bullish BOS');}
if(bDown){score-=2;parts.push('Bearish BOS');}
if(cUp){score++;parts.push('Bullish CHoCH');}
if(cDown){score--;parts.push('Bearish CHoCH');}
if(bullFvg){score++;parts.push('Bullish FVG');}
if(bearFvg){score--;parts.push('Bearish FVG');}

let direction=score>=2?'BUY':score<=-2?'SELL':'WAIT';

return{
bos:bUp?'Bullish':bDown?'Bearish':'Belum ada',
choch:cUp?'Bullish':cDown?'Bearish':'Belum ada',
sweep:bullSweep?'Sell-side swept → reclaim':
bearSweep?'Buy-side swept → reject':'Tidak terdeteksi',
fvg:bullFvg?`Bullish gap ${round(a.high)}–${round(c.low)}`:
bearFvg?`Bearish gap ${round(c.high)}–${round(a.low)}`:
'Tidak terdeteksi',
ob,direction,score,parts,
invalidation:direction==='BUY'?round(lo-.02):
direction==='SELL'?round(hi+.02):null
};
}

function analyze(d){
if(d.length<60)return{
signal:'WAIT',reason:'Butuh minimal 60 candle valid.',score:0
};

let ind=indicators(d);
let last=d.at(-1).close,prev=d.at(-2).close;
let biases=[1,5,15,30,60].map(m=>bias(resample(d,m)));
let smc=structure(d),raw=0,reasons=[];

if(last>ind.e9&&ind.e9>ind.e21){
raw+=2;reasons.push('EMA bullish');
}else if(last<ind.e9&&ind.e9<ind.e21){
raw-=2;reasons.push('EMA bearish');
}

raw+=ind.e21>ind.e50?1:-1;
raw+=ind.macd.hist>0?1:-1;

if(ind.rsi>=52&&ind.rsi<=68)raw++;
else if(ind.rsi>=32&&ind.rsi<=48)raw--;

raw+=last>prev?.5:-.5;
raw+=smc.score*1.25;

let up=biases.slice(2).filter(x=>x.name==='BULLISH').length;
let down=biases.slice(2).filter(x=>x.name==='BEARISH').length;

if(up>=2)raw+=1.5;
else if(down>=2)raw-=1.5;

let signal=raw>=6?'BUY':raw<=-6?'SELL':'WAIT';
let reason=reasons.concat(smc.parts).join(' · ');
let age=Date.now()/1000-d.at(-1).time;

if(age>180){
signal='WAIT';reason='Data candle terlalu lama.';
}else if(ind.atr<.08){
signal='WAIT';reason='Volatilitas terlalu rendah.';
}else if(
(signal==='BUY'&&smc.direction==='SELL')||
(signal==='SELL'&&smc.direction==='BUY')
){
signal='WAIT';reason='SMC dan momentum teknikal bertentangan.';
}else if(signal==='WAIT'){
reason=reason||'Konfirmasi belum cukup kuat; tunggu setup.';
}

// Perhitungan ENTRY, SL dan TP berdasarkan jarak harga tetap.
let entry=round(last);
let sl=null,tp1=null,tp2=null;

if(signal==='BUY'){
sl=round(entry-SL);
tp1=round(entry+TP1);
tp2=round(entry+TP2);
}else if(signal==='SELL'){
sl=round(entry+SL);
tp1=round(entry-TP1);
tp2=round(entry-TP2);
}

let fallback=signal==='BUY'?
Math.min(...d.slice(-12).map(x=>x.low))-.02:
Math.max(...d.slice(-12).map(x=>x.high))+.02;

return{
signal,reason,
score:Math.min(95,Math.round(48+Math.abs(raw)*5)),
entry,sl,tp1,tp2,
invalidation:round(smc.invalidation??fallback),
ind,biases,smc,raw,
createdCandle:d.at(-1).time
};
}

return{analyze,indicators,resample,bias,structure};
})();

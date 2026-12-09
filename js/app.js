(() => {
  const $=id=>document.getElementById(id);
  const STORAGE_KEY="ryxau_signal_history_v3";
  let candles=[],tf=1,chartReady=false,currentSignal=null,lastTerminalCandle=0,lastSeenCandle=0;
  let history=loadHistory(),busy=false;
  const fmt=n=>Number.isFinite(n)?n.toFixed(2):"—";
  const timeLabel=t=>new Date(t*1000).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"});
  function loadHistory(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]")}catch{return []}}
  function saveHistory(){localStorage.setItem(STORAGE_KEY,JSON.stringify(history.slice(0,30)))}
  function badge(state,text){const el=$("connectionBadge");el.className="pill "+state;el.textContent="● "+text;}
  function archive(signal,status,exitPrice){
    if(!signal)return;
    signal.status=status;signal.exitPrice=exitPrice??null;signal.closedAt=Date.now();
    history.unshift({...signal});history=history.slice(0,30);saveHistory();renderHistory();
    currentSignal=null;lastTerminalCandle=lastSeenCandle;
  }
  function renderHistory(){
    $("historyCount").textContent=`${history.length} RECORDS`;
    const rows=history.slice(0,8);
    $("historyRows").innerHTML=rows.length?rows.map(s=>{
      const cls=s.direction==="BUY"?"tag-buy":"tag-sell";
      const status=s.status.toLowerCase().replaceAll(" ","-");
      return `<tr><td>${timeLabel(s.createdCandle||Math.floor(s.createdAt/1000))}</td><td class="${cls}">${s.direction}</td><td>${fmt(s.entry)}</td><td>${fmt(s.exitPrice??s.sl)}</td><td><span class="status-tag ${status}">${s.status}</span></td></tr>`;
    }).join(""):`<tr><td colspan="5" class="empty-history">Belum ada riwayat sinyal.</td></tr>`;
  }
  function paintSignal(signal,active=true){
    const card=$("signalCard");card.className="signal-card "+(signal?.direction||"WAIT").toLowerCase();
    $("signalWord").textContent=signal?.direction||"WAIT";
    $("signalReason").textContent=signal?.reason||"Belum ada setup valid. AI sedang memindai pasar.";
    $("confidence").textContent=signal?.score?`${signal.score}%`:"—";
    $("confidenceBar").style.width=signal?.score?`${signal.score}%`:"0%";
    $("entry").textContent=signal?fmt(signal.entry):"—";
    $("stopLoss").textContent=signal?fmt(signal.sl):"—";
    $("tp1").textContent=signal?fmt(signal.tp1):"—";
    $("tp2").textContent=signal?fmt(signal.tp2):"—";
    $("signalTime").textContent=signal?(active?"ACTIVE · "+timeLabel(signal.createdCandle):"SCANNING"):"SCANNING";
  }
  function renderIndicators(result){
    if(!result.ind)return;
    $("rsi").textContent=result.ind.rsi.toFixed(1);
    $("rsiState").textContent=result.ind.rsi>70?"Overbought":result.ind.rsi<30?"Oversold":"Neutral";
    $("macd").textContent=result.ind.macd.hist.toFixed(3);
    $("macdState").textContent=result.ind.macd.hist>0?"Bullish momentum":"Bearish momentum";
    $("atr").textContent=fmt(result.ind.atr);
    $("ema").textContent=`${fmt(result.ind.e9)} / ${fmt(result.ind.e21)}`;
    $("emaState").textContent=result.ind.e9>result.ind.e21?"Bullish alignment":"Bearish alignment";
    if(result.smc){$("smcBos").textContent=result.smc.bos;$("smcChoch").textContent=result.smc.choch;$("smcSweep").textContent=result.smc.sweep;$("smcFvg").textContent=result.smc.fvg;$("smcOb").textContent=result.smc.ob;}
    const names=["1m","5m","15m","30m","1h"];
    $("biasList").innerHTML=result.biases.map((b,i)=>{
      const pct=b.score===0?50:b.score>0?Math.min(95,50+b.score*15):Math.max(5,50+b.score*15);
      const color=b.name==="BULLISH"?"#35c995":b.name==="BEARISH"?"#f16e72":"#d9ad62";
      return `<div class="bias-row"><span>${names[i]}</span><div class="bias-track"><i style="width:${pct}%;background:${color}"></i></div><b style="color:${color}">${b.name}</b></div>`;
    }).join("");
  }
  function checkExisting(result,last){
    if(!currentSignal)return;
    const s=currentSignal;
    if(last.time<=s.createdCandle)return; // do not judge the candle that generated the signal
    const hitSL=s.direction==="BUY"?last.low<=s.sl:last.high>=s.sl;
    const hitTP2=s.direction==="BUY"?last.high>=s.tp2:last.low<=s.tp2;
    const hitTP1=s.direction==="BUY"?last.high>=s.tp1:last.low<=s.tp1;
    // If both SL and target are inside one candle, conservatively assume SL happened first.
    if(hitSL){archive(s,"SL HIT",s.sl);return;}
    if(hitTP2){archive(s,"TP2 HIT",s.tp2);return;}
    if(hitTP1){archive(s,"TP1 HIT",s.tp1);return;}
    const ageBars=Math.max(0,Math.round((last.time-s.createdCandle)/(tf*60)));
    const invalidByStructure=s.direction==="BUY"?last.close<s.invalidation:last.close>s.invalidation;
    const reversed=result.signal!=="WAIT"&&result.signal!==s.direction;
    const weak=result.signal==="WAIT"&&result.score<55;
    if(invalidByStructure||reversed||weak){archive(s,"INVALID",last.close);return;}
    if(ageBars>=20){archive(s,"EXPIRED",last.close);return;}
  }
  function startSignal(result){
    if(currentSignal||result.signal==="WAIT"||result.score<70)return false;
    if(lastSeenCandle<=lastTerminalCandle)return false;
    currentSignal={
      id:`${result.signal}-${result.createdCandle}`,
      direction:result.signal,entry:result.entry,sl:result.sl,tp1:result.tp1,tp2:result.tp2,
      invalidation:result.invalidation,score:result.score,reason:result.reason,
      createdCandle:result.createdCandle,createdAt:Date.now(),status:"ACTIVE"
    };
    paintSignal(currentSignal,true);return true;
  }
  async function load(){
    if(busy)return;busy=true;$("refreshBtn").disabled=true;badge("neutral","SCANNING MARKET");
    try{
      candles=await MarketData.fetchCandles(tf);
      if(candles.length<60)throw new Error("Data candle kurang dari 60 bar.");
      const ind=AIAnalysis.indicators(candles);
      if(!chartReady){PriceChart.init($("chart"));chartReady=true;}
      PriceChart.setData(candles,ind);
      const last=candles.at(-1),prev=candles.at(-2);
      $("currentPrice").textContent=fmt(last.close);
      const delta=last.close-prev.close;
      $("priceChange").textContent=`${delta>=0?"+":""}${delta.toFixed(2)} (${((delta/prev.close)*100).toFixed(3)}%) dari candle sebelumnya`;
      $("dataSource").textContent=MarketData.getSource();
      $("lastUpdated").textContent="SCAN "+new Date().toLocaleTimeString("id-ID");
      badge("good","SCANNER ACTIVE");
      $("lastUpdated").textContent="CANDLE CLOSED · "+new Date(last.time*1000).toLocaleTimeString("id-ID");
      const result=AIAnalysis.analyze(candles);renderIndicators(result);
      lastSeenCandle=last.time;
      checkExisting(result,last);
      if(!currentSignal){
        if(!startSignal(result))paintSignal(null,false);
      }else{
        paintSignal(currentSignal,true);
      }
    }catch(err){
      console.error(err);badge("bad","FEED UNAVAILABLE");
      $("dataSource").textContent="TIDAK TERSEDIA";
      $("priceChange").textContent=err.message+" — periksa koneksi/CORS.";
      if(!currentSignal)paintSignal(null,false);
      // Never invalidate an existing setup from missing market data.
    }finally{$("refreshBtn").disabled=false;busy=false;}
  }
  $("timeframes").addEventListener("click",e=>{
    const btn=e.target.closest("[data-tf]");if(!btn)return;
    tf=Number(btn.dataset.tf);
    document.querySelectorAll(".tf").forEach(x=>x.classList.toggle("active",x===btn));
    load();
  });
  $("refreshBtn").addEventListener("click",load);
  renderHistory();paintSignal(null,false);load();
  setInterval(load,60000);
})();
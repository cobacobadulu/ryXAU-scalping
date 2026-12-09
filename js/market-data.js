/* Market data adapters for XAUUSD.
   Primary: biquote public OHLC endpoint (CORS-enabled, no API key).
   Fallback: Yahoo Finance chart endpoint (browser/CORS availability is not guaranteed).
   Never synthesize candles or silently relabel spot quotes as OHLC bars. */
const MarketData = (() => {
  const PERIOD = {1:"1m",5:"5m",15:"15m",30:"30m",60:"1h"};
  let activeSource = "BELUM ADA";
  const INTERVALS = {
    1:{interval:"1m",limit:300},
    5:{interval:"5m",limit:288},
    15:{interval:"15m",limit:192},
    30:{interval:"30m",limit:192},
    60:{interval:"1h",limit:168}
  };

  async function getJson(url, timeoutMs=12000) {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method:"GET",
        mode:"cors",
        cache:"no-store",
        headers:{Accept:"application/json"},
        signal:controller.signal
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (err) {
      if (err.name === "AbortError") throw new Error("Permintaan data timeout.");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function normalizeBiquote(json) {
    if (!Array.isArray(json?.bars)) throw new Error("Format OHLC Biquote tidak dikenali.");
    const bars = json.bars
      .filter(b=>!b.isOpen)
      .map(b=>({
        time:Math.floor(new Date(b.openTime).getTime()/1000),
        open:Number(b.open), high:Number(b.high), low:Number(b.low),
        close:Number(b.close), volume:Number(b.volume ?? b.tickVolume ?? 0)
      }))
      .filter(c=>Number.isFinite(c.time) &&
        [c.open,c.high,c.low,c.close].every(Number.isFinite) &&
        c.high>=Math.max(c.open,c.close) && c.low<=Math.min(c.open,c.close))
      .sort((a,b)=>a.time-b.time);

    const unique = bars.filter((c,i)=>i===0||c.time!==bars[i-1].time);
    if (unique.length < 60) throw new Error(`Hanya ${unique.length} candle tertutup valid dari Biquote.`);
    return unique;
  }

  async function fetchBiquote(tf) {
    const cfg=INTERVALS[tf]||INTERVALS[1];
    const url=`https://biquote.io/api/XAUUSD/ohlc?interval=${cfg.interval}&limit=${cfg.limit}`;
    const json=await getJson(url);
    const bars=normalizeBiquote(json);
    activeSource="BIQUOTE · XAUUSD";
    return bars;
  }

  async function fetchYahoo(tf) {
    const cfg=INTERVALS[tf]||INTERVALS[1];
    const interval=cfg.interval==="1h"?"60m":cfg.interval;
    const range=tf<=5?"1d":tf<=15?"5d":"1mo";
    const url=`https://query1.finance.yahoo.com/v8/finance/chart/XAUUSD%3DX?range=${range}&interval=${interval}`;
    const json=await getJson(url);
    const result=json?.chart?.result?.[0];
    if(!result?.timestamp?.length)throw new Error("Yahoo tidak mengembalikan candle.");
    const q=result.indicators?.quote?.[0];
    if(!q)throw new Error("Format candle Yahoo tidak dikenali.");
    const bars=result.timestamp.map((t,i)=>({
      time:t,open:q.open?.[i],high:q.high?.[i],low:q.low?.[i],close:q.close?.[i],volume:q.volume?.[i]??0
    })).filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));
    if(bars.length<60)throw new Error(`Yahoo hanya mengirim ${bars.length} candle valid.`);
    activeSource="YAHOO FINANCE · FALLBACK";
    return bars;
  }

  async function fetchCandles(tf=1) {
    let primaryError;
    try {
      return await fetchBiquote(tf);
    } catch(err) {
      primaryError=err;
      console.warn("Biquote feed gagal; mencoba fallback Yahoo Finance.",err);
    }
    try {
      return await fetchYahoo(tf);
    } catch(fallbackError) {
      activeSource="TIDAK TERSEDIA";
      throw new Error(`Biquote: ${primaryError.message} | Yahoo: ${fallbackError.message}`);
    }
  }

  function getSource(){return activeSource;}
  return {fetchCandles,PERIOD,getSource};
})();
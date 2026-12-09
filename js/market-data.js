/* Market feed: Yahoo Finance chart endpoint, public and unauthenticated.
   Browser/CORS availability is not guaranteed. No synthetic candles are substituted. */
const MarketData = (() => {
  const SYMBOL = "XAUUSD=X";
  const PERIOD = {1:"1m",5:"5m",15:"15m",30:"30m",60:"60m"};
  async function fetchCandles(tf=1) {
    const interval = tf <= 1 ? "1m" : tf <= 5 ? "5m" : tf <= 15 ? "15m" : tf <= 30 ? "30m" : "60m";
    const range = tf <= 5 ? "1d" : tf <= 15 ? "5d" : "1mo";
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(SYMBOL)}?range=${range}&interval=${interval}`;
    const response = await fetch(url, {cache:"no-store"});
    if (!response.ok) throw new Error(`Market feed HTTP ${response.status}`);
    const json = await response.json();
    const result = json?.chart?.result?.[0];
    if (!result?.timestamp?.length) throw new Error("Feed tidak mengembalikan candle.");
    const q = result.indicators.quote[0];
    return result.timestamp.map((t,i)=>({
      time:t, open:q.open[i], high:q.high[i], low:q.low[i], close:q.close[i], volume:q.volume?.[i] ?? 0
    })).filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));
  }
  return {fetchCandles, PERIOD};
})();
const PriceChart = (() => {
  let chart, candles, ema9, ema21, ema50;
  function init(el) {
    if (!window.LightweightCharts) throw new Error("Chart library gagal dimuat.");
    chart = LightweightCharts.createChart(el, {
      width:el.clientWidth, height:el.clientHeight,
      layout:{background:{color:"#101720"},textColor:"#82909d",fontFamily:"DM Mono",fontSize:10},
      grid:{vertLines:{color:"#1b2630"},horzLines:{color:"#1b2630"}},
      rightPriceScale:{borderColor:"#26323d"},timeScale:{borderColor:"#26323d",timeVisible:true,secondsVisible:false},
      crosshair:{mode:LightweightCharts.CrosshairMode.Normal}
    });
    candles = chart.addCandlestickSeries({upColor:"#35c995",downColor:"#f16e72",borderUpColor:"#35c995",borderDownColor:"#f16e72",wickUpColor:"#35c995",wickDownColor:"#f16e72"});
    ema9=chart.addLineSeries({color:"#e2bd78",lineWidth:1,priceLineVisible:false,lastValueVisible:false});
    ema21=chart.addLineSeries({color:"#65a9c9",lineWidth:1,priceLineVisible:false,lastValueVisible:false});
    ema50=chart.addLineSeries({color:"#9b88c9",lineWidth:1,priceLineVisible:false,lastValueVisible:false});
    new ResizeObserver(()=>chart.applyOptions({width:el.clientWidth,height:el.clientHeight})).observe(el);
  }
  function setData(data, indicators) {
    candles.setData(data.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close})));
    ema9.setData(indicators.ema9.map(p=>({time:p.time,value:p.value})));
    ema21.setData(indicators.ema21.map(p=>({time:p.time,value:p.value})));
    ema50.setData(indicators.ema50.map(p=>({time:p.time,value:p.value})));
    chart.timeScale().fitContent();
  }
  return {init,setData};
})();
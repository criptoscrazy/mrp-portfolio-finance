// Standalone. Uses only public market data, never a Portfolio session or a watchlist.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const day=86400000;
export function collect(previous,tickers,now){
  if(!Array.isArray(tickers)||!Number.isSafeInteger(now))throw Error('Invalid snapshot');
  const current=new Date(now).toISOString().slice(0,13);
  const samples={};
  for(const ticker of tickers){
    const symbol=ticker.symbol,bid=Number(ticker.bidPrice),ask=Number(ticker.askPrice);
    if(!/^[A-Z0-9]{2,20}USDT$/.test(symbol)||!(ask>=bid&&bid>0&&Number.isFinite(ask))||
       !(Number(ticker.askQty)>0&&Number(ticker.bidQty)>0))continue;
    samples[symbol]=Number((200*(ask-bid)/(ask+bid)).toFixed(10));
  }
  if(Object.keys(samples).length<10)throw Error('Empty or incomplete market snapshot');
  const hours={};
  for(const [stamp,quotes] of Object.entries(previous.hours||{})){
    const timestamp=Date.parse(stamp+':00:00Z');
    if(timestamp>=now-16*day&&timestamp<=now)hours[stamp]=quotes;
  }
  hours[current]=samples;
  return {version:1,source:'binance-spot',asOf:now,hours};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const file='spreads.json';
  let previous={};
  try{previous=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const response=await fetch('https://data-api.binance.vision/api/v3/ticker/bookTicker',{redirect:'error',signal:AbortSignal.timeout(20000),cache:'no-store'});
  if(!response.ok)throw Error('Market data unavailable: '+response.status);
  const timestamp=Date.parse(response.headers.get('date'));
  if(!(Math.abs(Date.now()-timestamp)<300000))throw Error('Undated or delayed response');
  const next=collect(previous,await response.json(),timestamp);
  await writeFile(file,JSON.stringify(next)+'\n');
}

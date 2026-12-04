// Exercise the CEDEAR form and its automatic quotes on a fresh synthetic portfolio.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium,browserExecutable}=require('./browser-runtime.cjs');

(async()=>{
  const html=fs.readFileSync(path.resolve(__dirname,'../index.html'));
  const server=http.createServer((_,response)=>{
    response.setHeader('content-type','text/html; charset=utf-8');
    response.end(html);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({executablePath:browserExecutable()});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const origin='http://127.0.0.1:'+server.address().port;
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}));
    await page.goto(origin);
    const historical=await page.evaluate(()=>{
      ST=emptyPortfolioState();
      ST.otros=[{id:'historic',positionId:'pos_cedear_mstr_fixture',type:'cedeaar',sym:'MSTR',name:'Old stored name',broker:'Fixture',
        date:'2000-01-02',qty:10,quantityDecimal:'10',ratioDecimal:'20',unitPriceDecimal:'3',grossAmountDecimal:'30',
        totalCostDecimal:'31',purchaseCurrency:'USD_MEP',schemaVersion:'cedear-lots-v1',cur:null}];
      ST.hist=[{id:'historic-movement',type:'COMPRA',sym:'MSTR',date:'2000-01-02',qty:10,totalCost:31,legacy:true}];
      ST.cedearExpenses=[{id:'old-expense',lotId:'historic',concept:'Original',currency:'USD_MEP',amountDecimal:'1'}];
      window.requests=[];
      const quote=(symbol,currency)=>({ok:true,status:200,json:async()=>({chart:{result:[{meta:{symbol,currency,
        regularMarketPrice:6500,regularMarketTime:Math.floor(Date.now()/1000),marketState:'REGULAR'}}]}})});
      fetchWithFallback=async url=>{window.requests.push(['standard',url]);return quote('MSTR','USD');};
      fetchYahooReaderFallback=async url=>{window.requests.push(['reader',url]);return quote('MSTR.BA','ARS');};
      save();
      const snapshot={lot:ST.otros[0],entry:ST.hist[0],fee:ST.cedearExpenses[0],change:localStorage.getItem('mrp_last_local_change')};
      Object.defineProperty(navigator,'onLine',{get:()=>true});
      showTab('otros');showOtrosTab('cedeares');showOtrosTab('cedeares');
      return snapshot;
    });
    await page.waitForFunction(()=>ST.otros[0].quoteSymbol==='MSTR.BA');
    const quoted=await page.evaluate(()=>({calls:window.requests,lot:ST.otros[0],stored:JSON.parse(localStorage.getItem(SKEY)).otros[0].cur,
      change:localStorage.getItem('mrp_last_local_change'),history:ST.hist,expenses:ST.cedearExpenses,snapshots:ST.cedearValuations}));
    assert.deepEqual(quoted.calls.map(([route])=>route),['standard','reader']);
    assert(quoted.calls.every(([,url])=>url.includes('/MSTR.BA?')));
    assert.equal(quoted.lot.quoteCurrency,'ARS');
    assert.equal(quoted.stored,6500);
    assert.equal(quoted.change,historical.change);
    assert.deepEqual(quoted.history,[historical.entry]);
    assert.deepEqual(quoted.expenses,[historical.fee]);
    assert.deepEqual(quoted.snapshots,[]);

    const fill=async(id,value)=>page.locator('#'+id).fill(value);
    const selectMstr=async()=>{
      await fill('cedSym','MicroStrategy');
      await page.locator('#acCED .ac-item').filter({hasText:'MSTR'}).click();
      assert.equal(await page.locator('#cedName').inputValue(),'Strategy Inc. Clase A');
      assert.equal(await page.locator('#cedRatio').inputValue(),'20');
    };
    await selectMstr();
    await fill('cedBroker','Fixture');await fill('cedQty','20');await fill('cedUnitPrice','5');
    await fill('cedDate','2000-01-03');await fill('cedRatio','20:1');
    assert.match(await page.locator('#cedEquivShares').innerText(),/1,0000/);
    await page.locator('#cedExpenses summary').click();
    const expenseFields=page.getByLabel('Importe del gasto',{exact:true});
    await expenseFields.first().waitFor({state:'visible'});
    const submit=page.getByRole('button',{name:'Agregar CEDEAR',exact:true});
    await expenseFields.first().fill('3');
    await submit.click();
    await page.waitForFunction(()=>$('toastMsg').textContent.includes('Cada gasto'));
    assert.equal(await page.evaluate(()=>ST.hist.length),1);
    await page.getByLabel('Concepto del gasto',{exact:true}).first().fill('Comisión');
    await page.getByRole('button',{name:'Añadir gasto',exact:true}).click();
    await page.getByLabel('Concepto del gasto',{exact:true}).nth(1).fill('Derechos');
    await expenseFields.nth(1).fill('12');
    await page.getByLabel('Moneda del gasto',{exact:true}).nth(1).selectOption('ARS');
    assert.match(await page.locator('#cedCapUSD').innerText(),/103,00/);
    await page.getByRole('button',{name:'Añadir gasto',exact:true}).click();
    await fill('cedRatio','20:0');
    await submit.click();
    await page.waitForFunction(()=>$('toastMsg').textContent.includes('ratio positivo'));
    await fill('cedRatio','20:1');
    await fill('cedTotalCost','102');
    await submit.click();
    await page.waitForFunction(()=>$('toastMsg').textContent.includes('menor que bruto'));
    assert.equal(await page.evaluate(()=>ST.hist.length),1);
    await fill('cedTotalCost','103');
    await submit.click();
    await page.waitForFunction(()=>ST.hist.length===2&&ST.otros[0].cur===6500);
    const first=await page.evaluate(()=>({lot:ST.otros[0],entry:ST.hist[0],expenses:ST.cedearExpenses.filter(item=>item.lotId===ST.otros[0].id),requestCount:window.requests.length}));
    assert.equal(first.lot.ratioDecimal,'20');
    assert.equal(first.lot.grossAmountDecimal,'100');
    assert.equal(first.lot.totalCostDecimal,'103');
    assert.equal(first.entry.totalCost,103);
    assert.deepEqual(first.expenses.map(({currency,amountDecimal})=>[currency,amountDecimal]),[['USD_MEP','3'],['ARS','12']]);
    assert.equal(first.requestCount,4,'The new purchase also refreshes its quote immediately');
    assert.equal(await expenseFields.count(),0);

    await selectMstr();
    await fill('cedBroker','Fixture');await fill('cedQty','20');await fill('cedUnitPrice','5');
    await fill('cedDate','2000-01-04');
    await page.locator('#cedExpenses summary').click();
    await page.getByLabel('Concepto del gasto',{exact:true}).first().fill('Comisión');
    await expenseFields.first().fill('3');
    await page.getByLabel('Moneda del gasto',{exact:true}).first().selectOption('ARS');
    assert.match(await page.locator('#cedCapUSD').innerText(),/100,00/);
    await page.getByLabel('Moneda del gasto',{exact:true}).first().selectOption('USD_MEP');
    await submit.click();
    const last=await page.evaluate(()=>({total:ST.otros[0].totalCostDecimal,history:ST.hist.at(-1),fee:ST.cedearExpenses[0],
      lot:ST.otros.find(item=>item.id==='historic'),costs:consolidateCedears()[0].costs}));
    assert.equal(last.total,'103');
    assert.deepEqual(last.history,historical.entry);
    assert.deepEqual(last.fee,historical.fee);
    for(const [key,value] of Object.entries(historical.lot))if(key!=='cur')assert.deepEqual(last.lot[key],value);
    assert.deepEqual(last.costs,{USD_MEP:'237',USD_CABLE:'0',ARS:'12'});
    assert.deepEqual(errors,[]);
    console.log('OK: MSTR, cotización automática, ratio, gastos y conservación de lotes e Historial en Chrome móvil.');
  }finally{
    await browser?.close();
    server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});

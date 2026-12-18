// Isolated browser. Synthetic holdings and cash; no requests to external services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium, browserExecutable} = require('./browser-runtime.cjs');

async function run() {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'));
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch({executablePath: browserExecutable()});
    const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    await context.route('**/*', route => route.request().url() === url ? route.continue() : route.abort());
    await context.addInitScript(() => Object.defineProperty(navigator,'onLine',{get:()=>false}));
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(url);

    const dates=await page.evaluate(() => {
      ST=emptyPortfolioState();
      const trade=new Date(Date.now()-2*86400000).toISOString().slice(0,10);
      const opening=new Date(Date.now()-86400000).toISOString().slice(0,10);
      const createLot=(id,sym)=>({id,positionId:'pos_'+sym,sym,name:sym,broker:'Custodio B',type:'cedeaar',
        schemaVersion:'cedear-lots-v1',quantityDecimal:'10',ratioDecimal:'10',qty:10,
        unitPriceDecimal:'10',grossAmountDecimal:'100',totalCostDecimal:'100',
        purchaseCurrency:'USD_MEP',date:'2026-01-02'});
      ST.otros=[createLot('tsla-lot1','TSLA'),{...createLot('tsla-lot2','TSLA'),date:'2026-01-03'},createLot('aapl-lot','AAPL')];
      createLiquidityAccount({custodian:'Banco ficticio',currency:'USD',balanceDecimal:'100',date:'2026-01-01'});
      applyCedearSale('pos_AAPL',{qty:10,price:20,comm:0,feeStatus:'confirmed_zero',date:trade,currency:'USD_MEP'});
      ST.cedearValuations=[{id:'quote-tsla',date:trade,sym:'TSLA',cedearPriceArsDecimal:'99',cclDecimal:'1',source:'Valor ficticio'}];
      renderAll();
      showTab('otros');
      showOtrosTab('cedeares');
      return {trade,opening,settlement:today()};
    });
    const tsla = page.locator('#cedTb tr').filter({hasText:'TSLA'});
    await tsla.getByRole('button',{name:/Vender TSLA/}).click();
    assert.equal(await page.locator('#positionOperationSub').textContent(),'Disponible: 20');
    await page.locator('#positionOperationQty').fill('12');
    await page.locator('#positionOperationPrice').fill('21');
    await page.locator('#positionOperationCommission').fill('1');
    await page.locator('#positionOperationDate').fill(dates.trade);
    await page.locator('#positionOperationLiquidity').selectOption('');
    await page.locator('#positionOperationSave').click();
    assert.equal(await page.locator('#positionOperationOverlay').isVisible(),false);
    const timeline = page.locator('#cedTimelineTb tr').filter({hasText:'TSLA'});
    assert.match(await timeline.first().textContent(),/Valuación histórica/);
    assert.equal(await timeline.filter({hasText:'Venta registrada'}).count(),1);
    const snapshot = await page.evaluate(() => ({
      id:ST.hist[0].operationId,
      physical:JSON.stringify([ST.otros,ST.cedearValuations,ST.snaps,ST.cedearSales]),
      history:ST.hist.map(entry=>[entry.id,JSON.stringify(entry)])
    }));

    await tsla.getByRole('button',{name:/Ver compras/}).click();
    await page.getByRole('button',{name:'Ver ventas en Historial'}).click();
    assert.equal(await page.locator('#historyScope').inputValue(),'cedear-sales');
    assert.equal(await page.locator('#hTb tr').count(),2);
    const historyRows = page.locator('#hTb tr').filter({hasText:'TSLA'});
    assert.match(await historyRows.textContent(), /Sin afectar Liquidez/);
    assert.equal(await page.locator('#hTb button[onclick*="openCedearSaleCorrection"]').count(),0);
    await page.evaluate(()=>{showTab('otros');showOtrosTab('cedeares');});
    await tsla.getByRole('button',{name:/Ver compras/}).click();
    const lots=page.locator('#cedLotsModalOverlay');
    const receiptButton=lots.getByRole('button',{name:'Rectificar venta'});
    await receiptButton.click();
    const dialog = page.getByRole('dialog',{name:'Rectificar venta · TSLA'});
    const save = dialog.getByRole('button',{name:'Guardar',exact:true});
    await dialog.locator('#cedCorrectionPrice').fill('25');
    await dialog.locator('#cedCorrectionFee').fill('');
    assert.equal(await dialog.locator('#cedCorrectionAccount option').count(),1,'The unrelated bank is excluded');
    assert.match(await dialog.locator('#cedCorrectionPreview').textContent(),/pendiente de comisión/);
    await save.click();
    assert.equal(await dialog.isVisible(),false);
    assert.deepEqual(await page.evaluate(()=>[ST.hist[0].type,ST.hist[0].price,ST.hist[0].netProceeds,liquiditySummary().available.value]),['RECTIFICACION_VENTA',25,null,100]);
    assert.match(await lots.locator('#cedLotSalesTb').textContent(),/25,00.*Pendiente de comisión/);
    await lots.getByRole('button',{name:'Ver ventas en Historial'}).click();
    assert.equal(await historyRows.count(),2);
    assert.match(await historyRows.last().textContent(),/21,00.*Original · rectificada/);
    assert.match(await historyRows.first().textContent(),/Rectificación de venta.*25,00.*Antes:.*21,00/);

    await page.locator('.portfolio-nav [data-view="liquidity"]').click();
    await page.getByRole('button',{name:/Nuevo saldo/}).click();
    const newBalance=page.getByRole('dialog',{name:'Nuevo saldo inicial'});
    await newBalance.locator('#liqEntity').selectOption({label:'Custodio B'});
    await newBalance.locator('#liqCurrency').selectOption('USD_MEP');
    await newBalance.locator('#liqDate').fill(dates.opening);
    await newBalance.getByRole('button',{name:'Guardar',exact:true}).click();
    assert.equal(await newBalance.isVisible(),false);
    await page.evaluate(()=>{showTab('otros');showOtrosTab('cedeares');});
    await tsla.getByRole('button',{name:/Ver compras/}).click();
    await receiptButton.click();
    const usdAccount = await page.evaluate(()=>ST.liquidity.find(a=>a.custodian==='Custodio B').liquidityId);
    await dialog.locator('#cedCorrectionAccount').selectOption(usdAccount);
    await dialog.locator('#cedCorrectionDate').fill(dates.settlement);
    await dialog.locator('#cedCorrectionAmount').fill('301');
    const before = await page.evaluate(()=>localStorage.getItem(SKEY));
    await save.click();
    assert.match(await page.locator('#toastMsg').textContent(),/Confirmá/);
    await dialog.locator('#cedCorrectionConfirmed').check();
    await save.click();
    assert.match(await page.locator('#toastMsg').textContent(),/comisión definitiva/);
    await dialog.locator('#cedCorrectionFee').fill('1');
    await dialog.locator('#cedCorrectionDate').fill(dates.trade);
    await save.click();
    assert.match(await page.locator('#toastMsg').textContent(),/saldo inicial/);
    await dialog.locator('#cedCorrectionDate').fill(dates.settlement);
    await save.click();
    assert.match(await page.locator('#toastMsg').textContent(),/debe coincidir/);
    assert.equal(await page.evaluate(()=>localStorage.getItem(SKEY)),before,'Rejected credits leave persisted state untouched');
    await dialog.locator('#cedCorrectionAmount').fill('299');
    await save.click();
    assert.equal(await dialog.isVisible(),false);

    const after = await page.evaluate(snapshot => {
      const source=ST.hist.find(entry=>entry.operationId===snapshot.id);
      const sale=effectiveCedearSale(source);
      return {id:sale.operationId, price:sale.price, executionPrice:sale.executionPrice, net:sale.netProceeds,
        realized:realizedResult(source).amount, trade:sale.date, settlement:sale.liquidityDate,
        cash:ST.liquidity.find(a=>a.custodian==='Custodio B').balanceDecimal, available:liquiditySummary().available.value,
        qty:consolidateCedears().find(group=>group.sym==='TSLA').quantity,
        physical:JSON.stringify([ST.otros,ST.cedearValuations,ST.snaps,ST.cedearSales]),
        history:snapshot.history.map(([id])=>[id,JSON.stringify(ST.hist.find(entry=>entry.id===id))]),
        events:ST.hist.filter(entry=>entry.sourceOperationId===snapshot.id).map(entry=>entry.type),
        valid:validatePortfolioStateShape(JSON.parse(localStorage.getItem(SKEY)))};
    },snapshot);
    assert.deepEqual(after,{...snapshot,price:25,executionPrice:25,net:299,realized:179,
      trade:dates.trade,settlement:dates.settlement,cash:'299',available:399,
      qty:'8',events:['LIQUIDACION_VENTA','RECTIFICACION_VENTA','RECTIFICACION_VENTA'],valid:true});
    assert.match(await page.locator('#dashAvailable strong').textContent(),/399,00/);
    const liquidityRow=page.locator('#liquidityHistoryTb tr').filter({hasText:'Liquidación de venta'});
    assert.equal(await liquidityRow.locator('td').nth(2).textContent(),'—');
    assert.match(await liquidityRow.locator('td').nth(3).textContent(),/Custodio B/);
    assert.equal(await liquidityRow.locator('td').first().textContent(),dates.settlement);
    assert.equal(await receiptButton.count(),0,'The linked sale cannot be credited again');
    await lots.getByRole('button',{name:'Ver ventas en Historial'}).click();
    assert.equal(await historyRows.count(),4);
    assert.match(await historyRows.first().textContent(),/Liquidación de venta.*299,00/);
    await page.locator('#historyScope').selectOption('liquidity');
    assert.equal(await historyRows.count(),1);
    await page.reload();
    const restored=await page.evaluate(()=>[ST.liquidity.find(a=>a.custodian==='Custodio B').balanceDecimal,
      ST.hist.filter(isCedearSaleEvent).length,ST.hist.find(row=>row.sym==='TSLA'&&row.type==='VENTA').price,
      effectiveCedearSale(ST.hist.find(row=>row.sym==='TSLA'&&row.type==='VENTA')).price]);
    assert.deepEqual(restored,['299',3,21,25]);
    assert.equal(await page.evaluate(()=>{
      const state=JSON.parse(localStorage.getItem(SKEY));
      const dup={...state.hist.find(entry=>entry.type==='LIQUIDACION_VENTA'),id:'duplicate',operationId:'duplicate'};
      state.hist.unshift(dup);
      return validatePortfolioStateShape(state);
    }),false,'Backups reject a second settlement linked to the same sale');
    await page.evaluate(()=>{showTab('otros');showOtrosTab('cedeares');});
    await page.locator('#cedClosedPositions summary').click();
    await page.getByRole('button',{name:/Ver compras \/ lotes de AAPL/}).click();
    assert(await lots.getByRole('button',{name:'Rectificar venta'}).isVisible());
    await lots.getByRole('button',{name:'Cerrar',exact:true}).click();
    const laterCredit=await page.evaluate(date=>{
      try {
        const sale=ST.hist.find(row=>row.sym==='AAPL');
        commitLiquidityMutation(()=>correctCedearSale(sale.operationId,{price:'20',commission:'0',currency:'USD_MEP',
          funding:{liquidityId:ST.liquidity.find(a=>a.custodian==='Custodio B').liquidityId,date,amountDecimal:'200',confirmed:true}}));
      } catch(error) { return error.message; }
    },dates.opening);
    assert.match(laterCredit,/movimientos posteriores/);
    const sameDaySettlement=await page.evaluate(date=>{
      const sale=ST.hist.find(row=>row.sym==='AAPL');
      const account=ST.liquidity.find(a=>a.custodian==='Custodio B');
      commitLiquidityMutation(()=>correctCedearSale(sale.operationId,{price:'20',commission:'0',currency:'USD_MEP',
        funding:{liquidityId:account.liquidityId,date,amountDecimal:'200',confirmed:true}}));
      return [ST.liquidity.find(a=>a.custodian==='Custodio B').balanceDecimal,ST.liquidity[0].balanceDecimal];
    },dates.settlement);
    assert.deepEqual(sameDaySettlement,['499','100']);
    await page.evaluate(()=>{
      ST.hist=ST.hist.filter(entry=>entry.sym!=='AAPL');
      showCedearSalesHistory();
    });
    assert.match(await page.locator('#historyCedearNotice').textContent(),/sin un asiento en Historial/);
    assert.deepEqual(await page.evaluate(()=>[liquiditySummary().available.value,ST.hist.filter(isCedearSaleEvent).length]),[599,3]);
    assert.deepEqual(pageErrors,[]);
    console.log('OK: las rectificaciones y liquidaciones se agregan en Historial sin alterar ventas ni lotes originales. Incluye posiciones cerradas y restauración.');
  } finally {
    if(browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});

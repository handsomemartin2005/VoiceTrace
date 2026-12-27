// Offline Edge regression for duration, anchor, history, playback and re-analysis.
'use strict';
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({channel:process.env.VT_CHANNEL || 'msedge',args:['--mute-audio']});
  try {
    const page = await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1366,height:768}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      window.regions = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(d,...rest) {
        if (d.recheck) regions.push([d.first, d.x.length]);
        return post.call(this,d,...rest);
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.clip = args.slice(1);
        return start.apply(this,args);
      };
    });
    await page.goto(pathToFileURL(__dirname+'/index.html').href+'#studio');
    const plot = page.locator('.chart');
    const act = k => page.locator('[data-act="'+k+'"]:visible').first().click();
    const edge = k => page.locator('[data-boundary="'+k+'"]');
    const range = () => page.locator('[data-boundary]').evaluateAll(nodes =>
      nodes.map(el => Number(el.getAttribute('aria-valuenow'))));
    await page.locator('.digest [data-act=detail]').waitFor();
    const wheel = (dy, count=1, options={}) => plot.evaluate((el,[dy,count,opts])=>{
      const rect=el.getBoundingClientRect();
      let allowed;
      for(let i=0;i<count;i++){
        const event=new WheelEvent('wheel',{cancelable:true,bubbles:true,deltaY:dy,
          clientX:rect.left+(rect.width+62)/2,clientY:rect.top+80,...opts});
        allowed=el.dispatchEvent(event);
      }
      return allowed;
    },[dy,count,options]);
    const original = await range();
    const seconds = ([x,y]) => y-x;
    assert(await wheel(-100,1,{ctrlKey:true}));
    assert(await wheel(-100,1,{deltaX:120}));
    assert.deepEqual(await range(),original);
    await page.evaluate(()=>regions.length=0);
    assert.equal(await wheel(100,3), false);
    const extended = await range();
    assert(seconds(extended)>seconds(original));
    await page.locator('.digest [data-act=detail]').waitFor();
    const regions=await page.evaluate(()=>window.regions);
    assert.equal(regions.length,1);
    assert(Math.abs(regions[0][1]/16000-seconds(extended))<.011);
    await act('studioOnce');
    const clip=await page.evaluate(()=>window.clip);
    assert(Math.abs(clip[0]-extended[0])<.01 && Math.abs(clip[1]-seconds(extended))<.011);
    await act('undoSelection');
    assert.deepEqual(await range(), original);
    await page.locator('[data-view=volume]').click();
    await wheel(-130,3);
    assert(seconds(await range())<seconds(original));
    await edge('start').press('Home');
    await edge('end').press('End');
    assert.deepEqual(await range(),[0,40]);
    await wheel(100);
    assert.deepEqual(await range(),[0,40]);
    await wheel(-230,21);
    assert(Math.abs(seconds(await range())-.01)<.001);
    await wheel(230,25);
    assert.deepEqual(await range(),[0,40]);
    await edge('start').press('End');
    await wheel(100,5);
    assert.equal((await range())[1],40);
    await edge('start').press('Home');
    await edge('end').press('Home');
    await wheel(100,5);
    assert.equal((await range())[0],0);
    assert.deepEqual(errors,[]);
    console.log('PASS wheel selection on both charts, final worker, playback, history and limits');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
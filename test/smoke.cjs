// Run against serve.py or pass a URL ending in /pillars/.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = process.argv[2] || "http://127.0.0.1:8861/";
(async () => {
  const browser = await chromium.launch({ channel:"chrome", args:["--enable-gpu"] });
  try {
    for (const mode of ["interactive","phone","film"]) {
      const mobile=mode==="phone";
      const p=await browser.newPage({
        reducedMotion:"reduce",viewport: mobile?{width:390,height:844}:{width:1365,height:820},
        hasTouch:mobile,isMobile:mobile
      });
      const exceptions=[];
      p.on("pageerror", e=>exceptions.push(e.message));
      p.setDefaultTimeout(10000);
      if (mode==="film") {
        await p.addInitScript(()=>{
          const original=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(type,...rest){
            if(type==="webgl2")return null;
            return original.call(this,type,...rest);
          };
        });
      }
      await p.goto(mobile&&base.endsWith("/pillars/") ? base.slice(0,-1) : base);
      assert.match(await p.title(),/Pillars of Creation/);
      const click=id=>p.locator("#"+id).click();
      if (mode==="film") {
        await p.waitForSelector(".fallback #film");
        await click("play");
        await p.waitForFunction(()=>document.querySelector("video").currentTime>.1);
        await click("play");
        assert(await p.locator("video").evaluate(v=>v.paused&&v.videoWidth===1080));
      } else {
        await p.waitForSelector(".ready #space");
        await p.waitForLoadState("networkidle");
        const snapshot=()=>p.locator("#space").evaluate(c=>c.toDataURL().slice(0,200000));
        const original=await snapshot();
        await click("plus");
        await p.waitForTimeout(180);
        assert.notEqual(await snapshot(),original);
        await click("play");
        await p.mouse.move(233,350); await p.mouse.down();
        await p.mouse.move(164,462,{steps:6}); await p.mouse.up();
        assert.equal(await p.locator("#play").getAttribute("aria-label"),"Play orbit");
        await click("reset");
        await click("cube");
        assert.equal(await p.locator("#cube").getAttribute("aria-pressed"),"false");
        await click("adjust");
        await p.locator("#stars").focus();
        await p.keyboard.press("Home");
        assert.equal(await p.locator("#stars").inputValue(),"0");
        await click("defaults");
        const download=p.waitForEvent("download");
        await click("snap");
        assert.equal((await download).suggestedFilename(),"Pillars of Creation.png");
        await click("adjust");
        await click("reference");
        assert(await p.locator("#photo img").evaluate(i=>i.naturalWidth===1280));
        await p.locator("#photo .close").click();
        await click("about");
        await p.locator("summary").click();
        assert(await p.locator("details p").first().isVisible());
        await p.locator("#info .close").click();
        await click("expand");
        await p.waitForFunction(()=>document.fullscreenElement||document.body.classList.contains("theater"));
      }
      assert.deepEqual(exceptions,[]);
      console.log(mode+" passed");await p.close();
    }
  } finally { await browser.close(); }
})();

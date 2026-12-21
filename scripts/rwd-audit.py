# 全畫面 RWD 巡檢截圖：python3 scripts/rwd-audit.py [輸出資料夾] [語系]
import asyncio, sys, json
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/audit'
LANG = sys.argv[2] if len(sys.argv) > 2 else 'zh-TW'
SIZES = {'phone-p': (390, 844), 'phone-l': (844, 390), 'tab-p': (820, 1180), 'tab-l': (1180, 820), 'desk': (1440, 900)}
URL = 'http://localhost:3140/'
async def overflow(pg):
    return await pg.evaluate('''() => { const out=[]; const W=innerWidth,H=innerHeight;
      document.querySelectorAll('button, .btn, h1, h2, .g-top, .g-tools, .modal, .st, .net-box').forEach(el=>{ const r=el.getBoundingClientRect(); if(!r.width) return;
        if (r.right>W+1||r.left<-1||r.bottom>H+1) out.push((el.className||el.tagName)+':'+Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.right)+','+Math.round(r.bottom)); });
      const tr=document.querySelector('#top-right').getBoundingClientRect();
      document.querySelectorAll('.screen-head h1, .g-top, .lobby-btn, .head-stars').forEach(el=>{const r=el.getBoundingClientRect(); if(r.width && r.right>tr.left && r.top<tr.bottom && r.bottom>tr.top) out.push('OVERLAP-TOPRIGHT '+el.className);});
      return out; }''')
async def main():
    import os; os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        for name,(w,h) in SIZES.items():
            ctx = await b.new_context(viewport={'width':w,'height':h}, locale=LANG, has_touch=name.startswith(('phone','tab')))
            await ctx.add_init_script("localStorage.setItem('dicestamp:v1', JSON.stringify({settings:{lang:'%s'}, levels:{'1-1':{stars:3,best:4},'1-2':{stars:2,best:6},'1-10':{stars:3,best:9}}, stickers:{'1-0':true}}))" % LANG)
            pg = await ctx.new_page()
            errs=[]
            pg.on('pageerror', lambda e: errs.append(str(e)))
            async def snap(tag):
                await pg.wait_for_timeout(450)
                await pg.screenshot(path=f'{OUT}/{name}-{tag}.png')
                o = await overflow(pg)
                if o: print(name, tag, 'OVERFLOW', o[:6])
            await pg.goto(URL); await snap('home')
            await pg.evaluate("window.__dice.go('worlds')"); await snap('worlds')
            await pg.evaluate("window.__dice.go('levels',{world:1,seg:0})"); await snap('levels')
            await pg.evaluate("window.__dice.go('random')"); await snap('random')
            await pg.evaluate("window.__dice.go('daily')"); await snap('daily')
            await pg.evaluate("window.__dice.go('records')"); await snap('records')
            await pg.evaluate("window.__dice.go('howto')"); await snap('howto')
            await pg.evaluate("window.__dice.startCampaign(6,24)"); await pg.wait_for_timeout(700); await snap('game')
            await pg.click('#top-right .icon-btn:last-child'); await snap('settings')
            await pg.keyboard.press('Escape')
            sol = await pg.evaluate('window.__dice.session.levelData.solution')
            for d in sol:
                await pg.evaluate(f"window.__dice.tryMove('{d}')"); await pg.wait_for_timeout(240)
            await pg.wait_for_timeout(900); await snap('result')
            if errs: print(name, 'ERR', errs)
            await ctx.close()
        await b.close()
asyncio.run(main())

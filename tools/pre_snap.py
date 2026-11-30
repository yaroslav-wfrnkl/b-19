# Кадры пролога с маскотом: pre_snap.py ROOT OUT "t1,t2,..." [noeyes]
import asyncio, sys, json, os
from playwright.async_api import async_playwright
ROOT, OUT = sys.argv[1], sys.argv[2]
TS = [round(-1.4 + i / 30, 4) for i in range(int(sys.argv[3][4:]))] if sys.argv[3].startswith('anim') else [float(x) for x in sys.argv[3].split(',')]
NOEYES = len(sys.argv) > 4 and sys.argv[4] == 'noeyes'
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 540, 'height': 1080}, device_scale_factor=int(os.environ.get('DPR','2')))
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
        async def route(r):
            path = r.request.url.split('site.test/')[1].split('?')[0] or 'index.html'
            try:
                body = open(f'{ROOT}/{path}', 'rb').read()
                ct = 'text/html' if path.endswith('.html') else 'application/javascript' if path.endswith('.js') else 'application/octet-stream'
                await r.fulfill(status=200, body=body, headers={'content-type': ct})
            except Exception: await r.fulfill(status=404, body='nf')
        await pg.route('http://site.test/**', route)
        await pg.goto('http://site.test/index.html?render')
        await pg.wait_for_function("window.__render && window.__render.ready", timeout=300000)
        print('build ms', await pg.evaluate("window.__mascotBuildMs"), 'verts', await pg.evaluate("window.__mascotVerts"))
        await pg.evaluate("window.__render.simTimers()")
        if NOEYES: await pg.evaluate("window.__noEyes = true")
        for t in TS:
            r = json.loads(await pg.evaluate(f"JSON.stringify(window.__render.step({{intro: {t}, spin: -2.9, mode: 'hold', reveal: 0}}))"))
            await pg.screenshot(path=f'{OUT}/pre_{t:+.4f}.jpg' if len(TS) > 20 else f'{OUT}/pre_{t:+.2f}.jpg', type='jpeg', quality=90)
            if len(TS) <= 20: print(t, json.dumps(r.get('masc')))
            if r.get('masc'): json.dump(r['masc'], open(f'{OUT}/masc_{t:+.2f}.json', 'w'))
        print('\n'.join(errs[:8]) or 'NO ERRORS')
        await b.close()
asyncio.run(main())

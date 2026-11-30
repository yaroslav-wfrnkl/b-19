# Запекание сюжета в кадры. Запуски:
#   A        — интро + петля подставки
#   B 0      — въезд из фазы 0 + основной сюжет + хвост с дождём (петля)
#   B k      — только въезд из фазы k (k = 1..N-1)
import asyncio, sys, time, json, math, os
from playwright.async_api import async_playwright

ROOT = sys.argv[1]; OUT = sys.argv[2]; RUN = sys.argv[3]; K = int(sys.argv[4]) if len(sys.argv) > 4 else 0
FPS = 30; DT = 1 / FPS
INTRO = 8.9                           # интро сюжета (часы → блик → машина)
LOOP0 = 11.3                          # интро + облёт порше после блика, дальше петля (время стоит)
PRE = 2.4; T0 = 1 - PRE                # пролог с маскотом: время интро от T0 (стартовый кадр) до 1
N_INTRO = int(round((LOOP0 - T0) * 30))
DRIVE_T = 9.3                         # время сцены на старте поездки — как в прошлом запекании (основная часть переиспользуется)
REV0, REVD = 7.7, 3.4                 # облёт порше: начало и длительность
LOOP = 18.0; N_LOOP = int(LOOP * FPS) # 540
NENT = 6                              # точек входа в поездку по кругу подставки
TAIL = 8.0; N_TAIL = int(TAIL * FPS)  # период дождя
OM = 2 * math.pi / LOOP
S_B, DS, V0 = -0.6, 2.3, 1.3              # облёт: машина поворачивается на ~130° и замедляется до скорости петли
S_A = S_B - DS
def spin_at(t):
    if t < REV0: return S_A
    if t < REV0 + REVD:
        u = (t - REV0) / REVD
        return S_A + (u**3 - 2*u*u + u) * V0 * REVD + (-2*u**3 + 3*u*u) * DS + (u**3 - u*u) * OM * REVD
    return S_B + OM * (t - REV0 - REVD)
def reveal_at(t): return min(1.0, max(0.0, (t - REV0) / REVD))
TH0 = spin_at(LOOP0)
P_SETTLED = 0.121                     # дальше машина уже стоит ровно — общий хвост сюжета
os.makedirs(OUT, exist_ok=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 540, 'height': 1080}, device_scale_factor=2)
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
        await pg.wait_for_timeout(300)
        await pg.evaluate("window.__render.simTimers()")
        t0 = time.time(); nshot = 0
        tl = []
        async def step(args, draw, name, seg):
            nonlocal nshot
            await pg.evaluate(f"window.__skipDraw = {'false' if draw else 'true'}")
            r = json.loads(await pg.evaluate(f"JSON.stringify(window.__render.step({json.dumps(args)}))"))
            if draw:
                await pg.screenshot(path=f'{OUT}/{name}.jpg', type='jpeg', quality=96)
                nshot += 1
                if nshot % 30 == 1: print(f'{name} {seg} PP={r["PP"]:.4f} p={r["p"]:.3f} q={r["q"]:.3f} {(time.time() - t0) / nshot:.2f}s/frame', flush=True)
                r['seg'] = seg; r['f'] = name; tl.append(r)
            return r
        # интро (в запусках B — без отрисовки, только чтобы состояние совпало)
        LIMIT = int(os.environ.get("LIMIT", "0"))
        ENTRY_ONLY = os.environ.get('ENTRY_ONLY', '0') == '1'
        ONLY = [int(x) for x in os.environ.get('ONLY', '').split(',') if x]
        DFROM = int(os.environ.get("DRAW_FROM", "-1")); DTO = int(os.environ.get("DRAW_TO", "999999")); DTAIL = os.environ.get("DRAW_TAIL", "0") == "1"
        await pg.evaluate(f"window.__render.setTime({T0})")
        for i in range(N_INTRO):
            t = T0 + i * DT
            await step({'intro': min(t, INTRO), 'spin': spin_at(t), 'mode': 'hold', 'reveal': reveal_at(t)}, RUN == 'A' and (not ONLY or i in ONLY), f'intro_{i:04d}', 'intro')
            if ONLY and i >= max(ONLY): break
        # петля подставки: время сцен стоит, крутится только машина
        nloop = (0 if ONLY else N_LOOP) if RUN == 'A' else 1
        for j in range(nloop):
            await step({'intro': INTRO, 'spin': TH0 + OM * j * DT, 'mode': 'hold', 'freeze': True}, RUN == 'A', f'loop_{j:04d}', 'loop')
        if RUN == 'B':
            jk = K * N_LOOP // NENT
            await pg.evaluate(f"window.__render.setSpin({TH0 + OM * jk * DT})")
            await pg.evaluate(f"window.__render.setTime({DRIVE_T})")
            i = 0; main = False
            while True:
                seg = 'main' if main else f'e{K}'
                dr = (main and DFROM <= i < DTO) if DFROM >= 0 else True
                r = await step({'mode': 'drive', 'spinRate': OM}, dr, f'{seg}_{i:04d}', seg)
                i += 1
                if LIMIT and len(tl) >= LIMIT: break
                if not main and r['p'] >= P_SETTLED:
                    if K != 0 or ENTRY_ONLY:
                        # два запасных кадра за стыком — плеер переключается на общий хвост с запасом
                        for x in range(2): await step({'mode': 'drive', 'spinRate': OM}, True, f'{seg}_{i + x:04d}', seg)
                        break
                    main = True; i = 0
                if main and r['PP'] >= 0.9997 and not r['hold']: break
            if K == 0:
                # дождь после свечей докапывает, топпер встаёт лицом к зрителю — сюжет стоит, время идёт
                n = 0; face = r['t']
                await pg.evaluate(f"window.__faceT0 = {face}")
                while True:
                    if (not r['rainOn'] and r['t'] > face + 3.05) or n > 300: break
                    dr = DFROM < 0 or DFROM <= i < DTO
                    r = await step({'mode': 'hold'}, dr, f'main_{i:04d}', 'main')
                    if dr: tl[-1]['hold'] = True
                    i += 1; n += 1
                # хвост: сцена замерла, купюры падают периодично (вход — купюры появляются сверху, дальше петля)
                for ph, intro in (('tin', True), ('tail', False)):
                    for j in range(N_TAIL):
                        if (DFROM >= 0 and not DTAIL) or os.environ.get('NO_TAIL') == '1': break
                        await step({'mode': 'hold', 'freeze': True, 'rain': True, 'rainLoop': {'tau': j * DT, 'T': TAIL, 'intro': intro}}, True, f'{ph}_{j:04d}', ph)
        json.dump({'fps': FPS, 'run': RUN, 'k': K, 'frames': tl}, open(f'{OUT}/timeline_{RUN}{K if RUN == "B" else ""}.json', 'w'))
        print('done', len(tl), 'frames,', round(time.time() - t0), 's')
        print('\n'.join(errs[:10]) or 'NO ERRORS', flush=True)
        await b.close()
asyncio.run(main())

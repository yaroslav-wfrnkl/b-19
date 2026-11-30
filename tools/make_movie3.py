# Сборка фильма из запечённых кадров: порядок кусков, видео (1080 и 720), movie.json для плеера.
import json, os, sys, subprocess, shutil
import numpy as np
from PIL import Image

BK = '/home/claude'; OUT = sys.argv[1]; CRF = sys.argv[2] if len(sys.argv) > 2 else '20'
ONLY = sys.argv[3] if len(sys.argv) > 3 else 'all'
FPS = 30
os.makedirs(OUT, exist_ok=True)
NENT = 6
# новое запекание (bake5): A — пролог с маскотом + интро + петля; B0 — въезд 0 + сюжет; N1..N5 — въезды; хвост — из прошлого (bake/P0)
A = json.load(open(f'{BK}/bake5/A/timeline_A.json'))['frames']
B0 = json.load(open(f'{BK}/bake5/B0/timeline_B0.json'))['frames']
N = {k: json.load(open(f'{BK}/bake5/N{k}/timeline_B{k}.json'))['frames'] for k in range(1, NENT)}
P0 = json.load(open(f'{BK}/bake/P0/timeline_B0.json'))['frames']
segs = {}
def take(name, frames, d):
    segs.setdefault(name, []).extend((d, f) for f in frames)
take('intro', [f for f in A if f['seg'] == 'intro'], 'bake5/A')
take('loop', [f for f in A if f['seg'] == 'loop'], 'bake5/A')
take('e0', [f for f in B0 if f['seg'] == 'e0'], 'bake5/B0')
take('main', [f for f in B0 if f['seg'] == 'main'], 'bake5/B0')
take('tin', [f for f in P0 if f['seg'] == 'tin'], 'bake/P0'); take('tail', [f for f in P0 if f['seg'] == 'tail'], 'bake/P0')
for k in range(1, NENT): take(f'e{k}', [f for f in N[k] if f['seg'] == f'e{k}'], f'bake5/N{k}')
order = ['intro', 'loop', 'e0', 'main', 'tin', 'tail'] + [f'e{k}' for k in range(1, NENT)]
NE = len(segs['e0'])
for k in range(1, NENT): assert len(segs[f'e{k}']) == NE + 2, (k, len(segs[f'e{k}']), NE)
seg, n = {}, 0
for name in order: seg[name] = [n, n + len(segs[name])]; n += len(segs[name])
print('segments', {k: v[1] - v[0] for k, v in seg.items()}, 'total', n, f'{n / FPS:.1f}s')

def img(d, f): return np.asarray(Image.open(f'{BK}/{d}/{f}.jpg').convert('L').resize((270, 540)), dtype=np.float32)
fr = lambda name, i: (segs[name][i][0], segs[name][i][1]['f'])
for k in range(1, NENT):
    a = img(*fr('e0', NE - 1)); b = img(*fr(f'e{k}', NE - 1)); c = img(*fr('main', 0)); e = img(*fr(f'e{k}', NE))
    print(f'junction e{k}: diff end {np.abs(a - b).mean():.2f}  spare-vs-main0 {np.abs(c - e).mean():.2f}')
print(f'e0→main {np.abs(img(*fr("e0", NE - 1)) - img(*fr("main", 0))).mean():.2f} (обычный шаг кадра ~3)')
print(f'loop wrap diff {np.abs(img(*fr("loop", -1)) - img(*fr("loop", 0))).mean():.2f}')
print(f'intro→loop {np.abs(img(*fr("intro", -1)) - img(*fr("loop", 0))).mean():.2f}')
print(f'tail wrap diff {np.abs(img(*fr("tail", -1)) - img(*fr("tail", 0))).mean():.2f}')
print(f'main→tin diff {np.abs(img(*fr("main", -1)) - img(*fr("tin", 0))).mean():.2f}')
# пропуск интро: к моменту перед бликом (t = 7.6 по часам интро)
skipTo = min(range(len(segs['intro'])), key=lambda i: abs(segs['intro'][i][1]['intro'] - 7.6)) if all('intro' in f for _, f in segs['intro']) else 270

# сюжет (въезд + основная часть), данные для плеера
story = [f for _, f in segs['e0']] + [f for _, f in segs['main']]
S = {
    'PP': [round(f['PP'], 6) for f in story],
    'p': [round(f['p'], 4) for f in story],
    'q': [round(f['q'], 4) for f in story],
    'auto': ''.join('1' if f['hold'] else '0' for f in story),
    'blow': ''.join('1' if f['blow'] else '0' for f in story),
    'hap': {str(i): f['hap'] for i, f in enumerate(story) if f['hap']},
}
# в JSON массив hap удобнее разреженным списком
hap = [None] * len(story)
for i, f in enumerate(story):
    if f['hap']: hap[i] = list(f['hap'])
# у колокола второй отклик шёл по таймеру и в первом проходе не записался — добавляем (через 0.22 с после удара)
for i, f in enumerate(story):
    if f['hap'] and 'heavy' in f['hap'] and 0.84 < f['q'] * 3 % 1 + (0 if f['q'] < 1/3 else 9) < 0.9 and not any(hap[j] and 'success' in hap[j] for j in range(i + 1, min(len(story), i + 12))):
        hap[i + 7] = (hap[i + 7] or []) + ['success']; print('ring success haptic added at', i + 7)
S['hap'] = hap
introHap = [[i, kk] for i, (_, f) in enumerate(segs['intro']) for kk in f['hap']]
entries = [k * len(segs['loop']) // NENT for k in range(NENT)]

# кадры по порядку → ссылки
seq = f'{OUT}/seq'; shutil.rmtree(seq, ignore_errors=True); os.makedirs(seq)
i = 0
for name in order:
    for d, f in segs[name]:
        os.symlink(f'{BK}/{d}/{f["f"]}.jpg', f'{seq}/{i:05d}.jpg'); i += 1
keys = sorted(set([seg[x][0] for x in order] + [seg['main'][1] - 1, skipTo]))
kf = ','.join(f'{k / FPS:.4f}' for k in keys)
VF = 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709{},format=yuv420p'
def enc(out, w, h, level, crf):
    sc = '' if w == 1080 else f':w={w}:h={h}:flags=lanczos'
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-framerate', str(FPS), '-i', f'{seq}/%05d.jpg',
           '-vf', VF.format(sc), '-c:v', 'libx264', '-preset', 'slow', '-crf', str(crf), '-profile:v', 'high', '-level', level,
           '-g', '30', '-keyint_min', '1', '-sc_threshold', '0', '-force_key_frames', kf,
           '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
           '-movflags', '+faststart', '-an', out]
    subprocess.run(cmd, check=True)
    sz = os.path.getsize(out); print(out, f'{sz / 1e6:.1f} MB', f'{sz * 8 / (n / FPS) / 1e6:.2f} Mbit/s', flush=True)
    return sz
if ONLY in ('all', 'hi'): szh = enc(f'{OUT}/movie_1080.mp4', 1080, 2160, '5.0', CRF)
else: szh = os.path.getsize(f'{OUT}/movie_1080.mp4') if os.path.exists(f'{OUT}/movie_1080.mp4') else 4_000_000 * 100 // 8
if ONLY in ('all', 'lo'): enc(f'{OUT}/movie_720.mp4', 720, 1440, '4.0', int(CRF) + 2)
M = {'fps': FPS, 'w': 1080, 'h': 2160, 'n': n, 'nE': NE, 'seg': seg, 'entries': entries, 'introHap': introHap, 'skipTo': skipTo, 'story': S,
     'files': {'hi': 'movie/movie_1080.mp4', 'lo': 'movie/movie_720.mp4', 'hiCodec': 'avc1.640032', 'hiRate': int(szh * 8 / (n / FPS))}}
json.dump(M, open(f'{OUT}/movie.json', 'w'), separators=(',', ':'))
print('movie.json', os.path.getsize(f'{OUT}/movie.json'), 'bytes')

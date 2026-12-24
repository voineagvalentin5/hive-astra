"""Work out the Sun's magnetic field above its surface from one real NASA/SDO magnetic map, and save its field lines for the VR Sun.
Usage: python3 tools/bake_magnetic.py 2026-12-23 [--work DIR]      (needs numpy, scipy, pillow; about a minute)
       python3 tools/bake_magnetic.py --check                      (compares both solvers with known answers)

Whole Sun: potential field with a source surface (PFSS) at 2.5 radii, spherical harmonics to degree LMAX. This is the calmest field that fits the map.
Flaring region: linear force-free field in a flat box, before (twisted, curl B = alpha B) and after (alpha = 0). A real flare releases energy by such a change.
Limits: the map shows one side only, so the far side is taken as zero and lines near the edge are rough. Field towards us is turned into field straight
up by dividing by cos(angle). The browse picture gives relative strength, not gauss. alpha is chosen, not measured.
Axes of all points: x right (west), y up, z towards us; the Sun's radius is 1."""
import json, math, os, re, sys, time, urllib.request
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
BASE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'; OUT = os.path.join(os.path.dirname(__file__), '..', 'v4', 'video'); RS, LMAX = 2.5, 110; PTS = 33
class Pfss:
    def __init__(s, br, nr=44, lmax=LMAX):
        """br[theta, phi]: field straight up at the surface, theta from the north pole (cell centres), phi from the right-hand x axis of the grid."""
        nt, np_ = br.shape; th = (np.arange(nt) + .5) * np.pi / nt; x, st = np.cos(th), np.sin(th); w = st * np.pi / nt; F = np.fft.rfft(br, axis=1) / np_ * 2 * np.pi
        s.nt, s.np, s.nr = nt, np_, nr; s.r = np.exp(np.linspace(0, math.log(RS), nr)); L = np.arange(lmax + 1); taper = np.exp(-(L / (lmax * .72)) ** 4)
        G = [np.zeros((nr, nt, np_ // 2 + 1), complex) for _ in range(3)]; pmm = np.full(nt, math.sqrt(1 / (4 * math.pi)))
        ls = L[:, None]; den = ls + 1 + ls * RS ** (-(2. * ls + 1)); R = s.r[None]
        fr = taper[:, None] * ((ls + 1) * R ** (-(ls + 2.)) + ls * (R / RS) ** (ls - 1.) * RS ** (-(ls + 2.))) / den; ft = taper[:, None] * R ** (-(ls + 2.)) * (1 - (R / RS) ** (2. * ls + 1)) / den
        for m in range(lmax + 1):
            if m: pmm = -math.sqrt((2 * m + 1) / (2 * m)) * st * pmm
            P = np.zeros((lmax + 1, nt)); P[m] = pmm
            if m < lmax: P[m + 1] = math.sqrt(2 * m + 3) * x * pmm
            for l in range(m + 2, lmax + 1):
                a = math.sqrt((4 * l * l - 1) / (l * l - m * m)); b = math.sqrt(((l - 1) ** 2 - m * m) / (4 * (l - 1) ** 2 - 1)); P[l] = a * (x * P[l - 1] - b * P[l - 2])
            dP = np.zeros_like(P); l = np.arange(max(m, 1), lmax + 1)
            c = np.sqrt((2 * l + 1.) * (l * l - m * m) / (2 * l - 1.)); dP[l] = (l[:, None] * x * P[l] - c[:, None] * P[l - 1]) / st
            f = (P * w) @ F[:, m]; f[0] = 0; fP, fd = f[:, None] * P, f[:, None] * dP
            G[0][:, :, m] = fr.T @ fP; G[1][:, :, m] = -ft.T @ fd; G[2][:, :, m] = -(ft.T @ (1j * m * fP)) / st
        s.B = np.stack([np.fft.irfft(g, n=np_, axis=2) * np_ for g in G]).astype(np.float32)
    def at(s, p):
        """Field at points p (N, 3): x right, y north, z towards us."""
        r = np.linalg.norm(p, axis=1); u = p / r[:, None]; ct = np.clip(u[:, 1], -1, 1); th = np.arccos(ct); ph = np.arctan2(u[:, 2], u[:, 0])
        c = [np.clip(np.log(r) / math.log(RS) * (s.nr - 1), 0, s.nr - 1), np.clip(th / np.pi * s.nt - .5, 0, s.nt - 1), ph / (2 * np.pi) * s.np % s.np]
        b = [map_coordinates(q, c, order=1, mode='grid-wrap') for q in s.B]; sp, cp, st = np.sin(ph), np.cos(ph), np.sin(th)
        er, et, ep = u, np.stack([ct * cp, -st, ct * sp], 1), np.stack([-sp, 0 * sp, cp], 1); return b[0][:, None] * er + b[1][:, None] * et + b[2][:, None] * ep
class Box:
    """Linear force-free field over a flat patch. bz[y, x] at the bottom, side length L (solar radii), periodic after padding."""
    def __init__(s, bz, L, alpha=0., top=.30, nz=60):
        n = bz.shape[0]; k = 2 * np.pi * np.fft.fftfreq(n, L / n); kx, ky = k[None], k[:, None]; k2 = kx ** 2 + ky ** 2; f = np.fft.fft2(bz); f[0, 0] = 0
        q = np.sqrt(np.maximum(k2 - alpha ** 2, 0)); f = np.where(k2 > alpha ** 2, f, 0); k2 = np.where(k2 > 0, k2, 1); s.n, s.L, s.top, s.nz, s.alpha = n, L, top, nz, alpha; s.z = np.linspace(0, 1, nz) ** 1.6 * top; o = []
        for z in s.z:
            e = f * np.exp(-q * z); o.append([np.fft.ifft2(g).real for g in (-1j * (q * kx - alpha * ky) / k2 * e, -1j * (q * ky + alpha * kx) / k2 * e, e)])
        s.B = np.array(o).transpose(1, 0, 2, 3).astype(np.float32)
    def at(s, p):
        c = [np.clip((np.maximum(p[:, 2], 0) / s.top) ** (1 / 1.6) * (s.nz - 1), 0, s.nz - 1), (p[:, 1] / s.L + .5) * s.n % s.n, (p[:, 0] / s.L + .5) * s.n % s.n]; return np.stack([map_coordinates(q, c, order=1, mode='grid-wrap') for q in s.B], 1)
def trace(at, seeds, inside, ds, steps):
    """Follow the field both ways from every seed (RK4). Returns PTS points per line and whether each end came back down to the surface."""
    halves, ends = [], []
    for sg in (1, -1):
        p = seeds.copy(); go = np.ones(len(p), bool); path = [p.copy()]; n = np.zeros(len(p), int); unit = lambda q: (lambda b: sg * b / (np.linalg.norm(b, axis=1)[:, None] + 1e-12))(at(q))
        for i in range(steps):
            a = p[go]; h = ds(a)[:, None]; k1 = unit(a); k2 = unit(a + h / 2 * k1); k3 = unit(a + h / 2 * k2); k4 = unit(a + h * k3); p = p.copy(); p[go] = a + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); n[go] += 1; path.append(p); g = go.copy(); go[g] = inside(p[g])
            if not go.any(): break
        halves.append((np.array(path), n)); ends.append(~go)
    L = []
    for i in range(len(seeds)):
        a, b = halves[0][0][:halves[0][1][i] + 1, i], halves[1][0][:halves[1][1][i] + 1, i]; q = np.concatenate([b[::-1], a[1:]]); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        L.append(np.stack([np.interp(np.linspace(0, d[-1], PTS), d, q[:, c]) for c in range(3)], 1))
    return np.array(L), np.array(ends).all(0)
def check():
    nt, n = 180, 360; th = (np.arange(nt) + .5) * np.pi / nt; ph = np.arange(n) * 2 * np.pi / n; g = Pfss(np.repeat(np.cos(th)[:, None], n, 1), nr=60, lmax=20)
    p = np.random.default_rng(1).normal(size=(400, 3)); p *= (np.random.default_rng(2).uniform(1.05, 2.4, 400) / np.linalg.norm(p, axis=1))[:, None]; r = np.linalg.norm(p, axis=1); ct = p[:, 1] / r; d = 2 + RS ** -3
    br = ct * (2 * r ** -3 + RS ** -3) / d; bt = np.sqrt(1 - ct ** 2) * r ** -3 * (1 - (r / RS) ** 3) / d; b = g.at(p); u = p / r[:, None]; gr = (b * u).sum(1); gt = np.linalg.norm(b - gr[:, None] * u, axis=1); t0 = math.exp(-(1 / (20 * .72)) ** 4)
    e = max(abs(gr - br * t0).max(), abs(gt - abs(bt) * t0).max()); print(f'whole Sun: bar-magnet field, worst error {e:.4f} of 1'); assert e < .01
    rng = np.random.default_rng(3); k = [(1, 2), (3, 1), (2, 4)]; x = np.arange(64) / 64; bz = sum(np.cos(2 * np.pi * (a * x[None] + c * x[:, None]) + rng.random() * 6) for a, c in k); al = 4.
    q = rng.uniform(-.4, .4, (300, 3)); q[:, 2] = rng.uniform(.02, .12, 300); B = Box(bz, 1., al, top=.3, nz=240); h = 1 / 64; J = np.stack([(B.at(q + h * v) - B.at(q - h * v)) / (2 * h) for v in np.eye(3)], 1); curl = np.stack([J[:, 1, 2] - J[:, 2, 1], J[:, 2, 0] - J[:, 0, 2], J[:, 0, 1] - J[:, 1, 0]], 1); b = B.at(q); sc = abs(J).max()
    print(f'region: curl B - alpha B {abs(curl - al * b).max() / sc:.4f}, div B {abs(J[:, 0, 0] + J[:, 1, 1] + J[:, 2, 2]).max() / sc:.4f} of the largest gradient'); assert abs(curl - al * b).max() / sc < .06 and abs(J[:, 0, 0] + J[:, 1, 1] + J[:, 2, 2]).max() / sc < .06
    print('field checks passed')
def disc(path):
    """A browse picture as field strength on the disc: value(x, y) with x right, y up, in solar radii."""
    from PIL import Image
    g = np.asarray(Image.open(path).convert('L')).astype(np.float32); on = g > 40; c = g.shape[0] / 2; yy = np.flatnonzero(on[:, int(c) - 200:int(c) + 200].mean(1) > .5); xx = np.flatnonzero(on[int(c) - 200:int(c) + 200].mean(0) > .5)
    R, cx, cy = (yy[-1] - yy[0] + xx[-1] - xx[0]) / 4, (xx[0] + xx[-1]) / 2, (yy[0] + yy[-1]) / 2; Y, X = np.mgrid[:g.shape[0], :g.shape[1]]; b = np.where(np.hypot(X - cx, Y - cy) < R * .995, g - 127, 0)
    return lambda x, y, sm=0: map_coordinates(gaussian_filter(b, sm) if sm else b, [cy - R * y, cx + R * x], order=1), R
def fetch(day, code, hhmm, work):
    url = BASE + day.replace('-', '/') + '/'; os.makedirs(work, exist_ok=True); idx = os.path.join(work, f'{day}.html')
    get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'sun-footage-bake/1.0'}), timeout=60).read()
    if not os.path.exists(idx): b = get(url); open(idx, 'wb').write(b)
    names = sorted(set(re.findall(r'\d{8}_\d{6}_2048_' + code + r'\.jpg', open(idx, encoding='latin-1').read()))); mins = lambda n: int(n[9:11]) * 60 + int(n[11:13]); n = min(names, key=lambda n: abs(mins(n) - hhmm)); f = os.path.join(work, n)
    if not os.path.exists(f): b = get(url + n); open(f, 'wb').write(b)
    return f
def main():
    from PIL import Image
    a = sys.argv[1:]; work = a.pop(a.index('--work') + 1) if '--work' in a else '/tmp/sunmag'; day = [x for x in a if x != '--work'][0]; f = fetch(day, 'HMIB', 720, work); val, _ = disc(f); rng = np.random.default_rng(5)
    nt, n = 360, 720; th = ((np.arange(nt) + .5) * np.pi / nt)[:, None]; ph = (np.arange(n) * 2 * np.pi / n)[None]; X, Y, Z = np.sin(th) * np.cos(ph), np.cos(th) * np.ones_like(ph), np.sin(th) * np.sin(ph)
    br = np.where(Z > .12, val(X, Y, 2.5) / np.maximum(Z, .3), 0); br -= (br * np.sin(th)).sum() / np.sin(th).sum() / np.ones_like(br); g = Pfss(br); print('whole-Sun field ready', flush=True)
    r = lambda p: np.linalg.norm(p, axis=1); dS = lambda p: .003 + .05 * (r(p) - 1); inS = lambda p: (r(p) > 1) & (r(p) < RS)
    def seeds(k, w, r0=1.001): i = rng.choice(w.size, k, p=(w / w.sum()).ravel(), replace=False); return np.stack([q.ravel()[i] for q in (X, Y, Z)], 1) * r0
    lines, kind, order = [], [], []
    def keep(q, k, o): lines.extend(q); kind.extend([k] * len(q)); order.extend(o)
    s1 = np.sin(th); q, shut = trace(g.at, seeds(900, np.maximum(abs(br) - 14, 0) * s1 * (Z > .2)), inS, dS, 700); top = r(q.reshape(-1, 3)).reshape(len(q), PTS).max(1); size = np.linalg.norm(q[:, 0] - q[:, -1], axis=1)
    near = (r(q[:, 0]) < 1.01) & (r(q[:, -1]) < 1.01); ok = np.flatnonzero(near & (top > 1.008) & (size > .02)); ok = ok[np.argsort(rng.random(len(ok)))][:170]; keep(q[ok], 0, np.clip((top[ok] - 1) / .3, 0, 1))
    q, shut = trace(g.at, seeds(500, s1 * (np.hypot(X, Y) > .72) * (Z > -.25), 1.03), inS, dS, 700); top = r(q.reshape(-1, 3)).reshape(len(q), PTS).max(1); big = np.flatnonzero(top > 1.12)[:130]; keep(q[big], 2, np.clip((top[big] - 1) / 1.5, 0, 1))
    # the region with the most field packed along its dividing line is the one we let flare
    N, L = 256, .52; best = regions(val, 1)[0]; c = np.array([best['x'], best['y'], math.sqrt(1 - best['x'] ** 2 - best['y'] ** 2)]); e1 = np.cross([0, 1, 0], c); e1 /= np.linalg.norm(e1); e2 = np.cross(c, e1)
    u = (np.arange(N) / N - .5) * L; U, V = np.meshgrid(u, u); ball = lambda p: (lambda k: k / np.linalg.norm(k, axis=-1, keepdims=True) * (1 + p[..., 2:3]))(c + p[..., 0:1] * e1 + p[..., 1:2] * e2)
    s = ball(np.stack([U, V, 0 * U], -1)); win = np.exp(-(np.hypot(U, V) / (L * .34)) ** 6); bz = np.where(s[..., 2] > .15, val(s[..., 0], s[..., 1], 1.6) / np.maximum(s[..., 2], .3), 0) * win; bz -= win * bz.sum() / win.sum()
    al = (1 if best['y'] < 0 else -1) * .80 * 2 * np.pi / L            # sense of twist: the usual one for that hemisphere; amount: a choice near the most this box allows
    calm, tight = Box(bz, L), Box(bz, L, al); dz = np.gradient(calm.z); E = [float(((b.B ** 2).sum(0).mean((1, 2)) * dz).sum()) for b in (calm, tight)]; print(f"region at x {best['x']:.2f} y {best['y']:.2f}; energy before / after the flare {E[1] / E[0]:.3f}"); assert E[1] > E[0]
    w = np.maximum(abs(bz) - 25, 0) * (np.hypot(U, V) < L * .3); i = rng.choice(w.size, 420, p=(w / w.sum()).ravel(), replace=False); sd = np.stack([U.ravel()[i], V.ravel()[i], np.full(420, .0008)], 1); inB = lambda p: (p[:, 2] > 0) & (p[:, 2] < .28) & (abs(p[:, :2]).max(1) < L * .49); dB = lambda p: .0012 + .04 * p[:, 2]
    a0, _ = trace(calm.at, sd, inB, dB, 500); a1, _ = trace(tight.at, sd, inB, dB, 500); H = a0[..., 2].max(1); good = (a0[:, 0, 2] < .004) & (a0[:, -1, 2] < .004) & (a1[:, 0, 2] < .004) & (a1[:, -1, 2] < .004) & (H > .006)
    fl = sum(((v[:, 0] - k[:, 0]) ** 2).sum(1) > ((v[:, -1] - k[:, 0]) ** 2).sum(1) for v, k in [(a1, a0)]); a1[fl] = a1[fl][:, ::-1]; j = np.flatnonzero(good)[:110]; j = j[np.argsort(H[j])]; print('lines: loops', kind.count(0), 'large', kind.count(2), 'flare', len(j))
    before = lines + list(ball(a1[j])); keep(ball(a0[j]), 1, np.arange(len(j)) / max(len(j) - 1, 1)); after = np.array(lines); before = np.array(before)
    out = np.clip(np.concatenate([before, after], 2) / 2.6 * 32767, -32767, 32767).astype('<i2'); b = g.at(after[:, 0] * 1.001); sign = np.sign((b * after[:, 0]).sum(1))
    out.tofile(os.path.join(OUT, 'sun_field.bin')); t = os.path.basename(f); c0 = after[np.array(kind) == 1].mean((0, 1)); c0 /= np.linalg.norm(c0)
    json.dump({'source': 'NASA/SDO and the AIA, EVE, and HMI science teams', 'map': f'{day}T{t[9:11]}:{t[11:13]}Z', 'lines': len(after), 'points': PTS, 'scale': 2.6, 'kind': kind, 'order': [round(float(o), 3) for o in order], 'sign': [int(x) for x in sign], 'region': [round(float(x), 4) for x in c0], 'energy_before_over_after': round(E[1] / E[0], 3), 'alpha_per_radius': round(al, 2)}, open(os.path.join(OUT, 'sun_field.json'), 'w'), separators=(',', ':'))
    M, rad = 1024, .427; yy, xx = np.mgrid[:M, :M]; px = ((xx + .5) / M - .5) / rad; py = -((yy + .5) / M - .5) / rad; Image.fromarray(np.clip(val(px, py, 1.1) + 128, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'sun_field.webp'), quality=82); print('saved', out.nbytes, 'bytes')
def regions(val, count=6, near=None):
    """Active regions ranked by field packed close along the line between opposite polarities (after Schrijver 2007, in relative units)."""
    g = np.linspace(-.92, .92, 1104); X, Y = np.meshgrid(g, g); mu = np.sqrt(np.maximum(1 - X ** 2 - Y ** 2, 0)); b = np.where(mu > .35, val(X, Y, 1) / np.maximum(mu, .35), 0); from scipy.ndimage import binary_dilation as bd
    pil = bd(b > 45, iterations=2) & bd(b < -45, iterations=2); m = gaussian_filter(pil.astype(np.float32), 5) * abs(b) * mu; s = gaussian_filter(m, 32); o = []
    if near is not None: return [float(m[np.hypot(X - x, Y - y) < .11].sum()) for x, y in near]
    for _ in range(count):
        i = np.unravel_index(s.argmax(), s.shape); d = np.hypot(X - X[i], Y - Y[i]) < .13; o.append({'x': float(X[i]), 'y': float(Y[i]), 'score': float(m[d].sum())}); s = np.where(np.hypot(X - X[i], Y - Y[i]) < .2, 0, s)
    return o
if __name__ == '__main__': check() if '--check' in sys.argv else main()

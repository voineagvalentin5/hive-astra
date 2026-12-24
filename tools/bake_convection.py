"""Simulate layered convection in 3D and save it as a looping texture for the VR "Above the Sun" view.
Usage: python3 tools/bake_convection.py            (needs numpy, scipy, ffmpeg with libx264; about 10 minutes on 2 cores)
       python3 tools/bake_convection.py --check    (compares with the textbook onset of convection)

A layer of fluid is heated from below and cooled at the top. Only temperature is stepped forward; at every instant the flow follows from it:
rising and sinking from buoyancy, then the sideways flow from continuity (what rises must spread, what sinks must be fed).
Boussinesq, infinite Prandtl number, free-slip top and bottom, periodic sides, pseudo-spectral.
Limits: the real Sun is compressible, far more turbulent and cools by light at its surface. This is convection of the same kind, not a model of the Sun.
Output: v4/video/convection.mp4 = two tiles side by side, temperature near the top (left) and half-way down (right). Each tile repeats without a seam
and has PAD px of its own opposite edge around it so that it can be filtered."""
import json, os, subprocess, sys, time
import numpy as np, scipy.fft as F, scipy.ndimage as nd
OUT = os.path.join(os.path.dirname(__file__), '..', 'v4', 'video'); TILE, PAD = 512, 16
class Layer:
    def __init__(self, n, nz, L, Ra, seed=2, workers=2, noise=.2):
        self.n, self.nz, self.L, self.w = n, nz, L, workers; f = np.float32
        self.kx = 2 * np.pi * F.fftfreq(n, L / n).astype(f)[None, :, None]; self.ky = 2 * np.pi * F.rfftfreq(n, L / n).astype(f)[None, None, :]
        self.m = (np.pi * np.arange(1, nz + 1)).astype(f)[:, None, None]; kh2 = self.kx ** 2 + self.ky ** 2; self.k2 = kh2 + self.m ** 2
        self.W = (Ra * kh2 / self.k2 ** 2).astype(f); self.inv = np.where(kh2 > 0, 1 / np.where(kh2 > 0, kh2, 1), 0).astype(f)
        self.cut = (abs(self.kx) < self.kx.max() * 2 / 3) & (self.ky < self.ky.max() * 2 / 3) & (self.m < np.pi * nz * 2 / 3 + 1)
        z = (np.arange(1, nz + 1) / (nz + 1)).astype(f)[:, None, None]; r = np.random.default_rng(seed)
        self.th = self.fsin((noise * (r.random((nz, n, n)) - .5) * np.sin(np.pi * z)).astype(f)) * self.cut; self.old = None; self.t = 0.; self.s = 0
    def isin(self, a): return F.irfft2(F.dst(a, type=1, axis=0, workers=self.w) * .5, s=(self.n, self.n), workers=self.w)
    def icos(self, a):
        b = np.zeros((self.nz + 2,) + a.shape[1:], a.dtype); b[1:-1] = a * .5; return F.irfft2(F.dct(b, type=1, axis=0, workers=self.w)[1:-1], s=(self.n, self.n), workers=self.w)
    def fsin(self, a): return F.dst(F.rfft2(a, workers=self.w), type=1, axis=0, workers=self.w) / (self.nz + 1)
    def dz(self, a):
        b = np.zeros((self.nz + 2, self.n, self.n), a.dtype); b[1:-1] = a; return -self.m * (F.dct(F.rfft2(b, workers=self.w), type=1, axis=0, workers=self.w) / (self.nz + 1))[1:-1]
    def step(self, cfl=.5, dtmax=2e-3):
        w = self.W * self.th; d = self.m * w * self.inv; uz, u, v, T = self.isin(w), self.icos(1j * self.kx * d), self.icos(1j * self.ky * d), self.isin(self.th)
        if self.s % 10 == 0: self.th = self.fsin(T)          # drop the part of the spectrum that no real field has
        dt = min(cfl / (max(abs(u).max(), abs(v).max()) * self.n / self.L + abs(uz).max() * (self.nz + 1) + 1e-9), dtmax)
        rhs = w - 1j * self.kx * self.fsin(u * T) - 1j * self.ky * self.fsin(v * T) - self.dz(uz * T)
        if self.old is None: self.old = (rhs, dt)
        a = dt / self.old[1] * .5; self.th = (self.th + dt * ((1 + a) * rhs - a * self.old[0])) * self.cut / (1 + dt * self.k2)
        self.old = (rhs, dt); self.t += dt; self.s += 1; self.T = T
        if not np.isfinite(dt): raise RuntimeError('simulation blew up')
def check():
    # free-slip onset: Ra = 27 pi^4 / 4 = 657.5 for cells 2*sqrt(2) wide. Just below, a small disturbance must die out; just above, it must grow.
    for Ra, grows in ((625, False), (690, True)):
        s = Layer(16, 8, 2 * np.sqrt(2), Ra, noise=1e-3, workers=1); e = []
        for i in range(1500): s.step(dtmax=1e-3); e.append(float((s.T ** 2).mean()))
        rate = np.log(e[-1] / e[-300]) / 2 / (299 * 1e-3); q = np.pi ** 2 / 2; th = Ra * q / (q + np.pi ** 2) ** 2 - (q + np.pi ** 2); print(f'Ra {Ra}: growth {rate:+.3f}, theory {th:+.3f}'); assert (rate > 0) == grows and abs(rate - th) < .1
    print('onset check passed')
def main():
    n, L, Ra, fps, sec, turns = 256, 12., 2.0e5, 30, 15, .014; os.makedirs(OUT, exist_ok=True); s = Layer(n, 32, L, Ra); t0 = time.time()
    while s.t < .016: s.step()
    print(f'settled: step {s.s}, {time.time() - t0:.0f} s', flush=True); start, frames = s.t, []; every = turns / (fps * sec)
    while len(frames) < fps * sec:
        s.step()
        if s.t >= start + len(frames) * every: frames.append(np.stack([s.T[-2], s.T[15]]).astype(np.float32))
    a = np.array(frames); print(f'{len(a)} frames, {s.s} steps, {time.time() - t0:.0f} s', flush=True)
    lo, hi = [np.percentile(a[:, i], .5) for i in (0, 1)], [np.percentile(a[:, i], 99.7) for i in (0, 1)]
    fade = fps; body = a[fade:].copy(); k = np.linspace(0, 1, fade + 1)[1:, None, None, None]; body[-fade:] = body[-fade:] * (1 - k) + a[:fade] * k   # the end fades into the start
    w = TILE + 2 * PAD; out = os.path.join(OUT, 'convection.mp4')
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{2 * w}x{w}', '-r', str(fps), '-i', '-', '-c:v', 'libx264', '-crf', '23', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out], stdin=subprocess.PIPE)
    for f in body:
        tiles = []
        for i in (0, 1):
            g = np.clip((f[i] - lo[i]) / (hi[i] - lo[i]), 0, 1); g = nd.zoom(np.pad(g, 8, mode='wrap'), TILE / n, order=3, mode='nearest', grid_mode=True); c = (g.shape[0] - w) // 2; tiles.append(g[c:c + w, c:c + w])
        p.stdin.write((np.clip(np.hstack(tiles), 0, 1) * 255).astype(np.uint8).tobytes())
    p.stdin.close(); p.wait(); json.dump({'tile': TILE, 'pad': PAD, 'rayleigh': Ra, 'width_in_depths': L, 'grid': [n, n, 32], 'seconds': len(body) / fps, 'bytes': os.path.getsize(out)}, open(os.path.join(OUT, 'convection.json'), 'w'), indent=1); print('done', os.path.getsize(out), flush=True)
if __name__ == '__main__': check() if '--check' in sys.argv else main()

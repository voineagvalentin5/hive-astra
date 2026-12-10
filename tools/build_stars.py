"""Hive Astra v4: compact BSC5 star catalogue (J2000 equatorial) for the sky and orrery backdrops.
Source: Yale Bright Star Catalogue 5th rev. ed. (Hoffleit & Warren 1991), VizieR V/50, treated as public domain (facts).
Output: 'HAS1' + uint32 n, then per star (sorted by V mag) 6 bytes:
  uint16 RA (0..65535 = 0..360 deg), int16 Dec (+-32767 = +-90 deg), uint8 (V+2)*20, int8 round(B-V*50)."""
import struct, os, json, sys
SRC = sys.argv[1]; OUT = sys.argv[2]
NAMES = {2491:'Sirius',2326:'Canopus',5340:'Arcturus',5459:'Rigil Kentaurus',7001:'Vega',1708:'Capella',1713:'Rigel',2943:'Procyon',
 2061:'Betelgeuse',472:'Achernar',5267:'Hadar',7557:'Altair',4730:'Acrux',1457:'Aldebaran',6134:'Antares',5056:'Spica',2990:'Pollux',
 8728:'Fomalhaut',7924:'Deneb',4853:'Mimosa',3982:'Regulus',2618:'Adhara',2891:'Castor',6527:'Shaula',1790:'Bellatrix',1791:'Elnath',
 1903:'Alnilam',1948:'Alnitak',1852:'Mintaka',424:'Polaris',4301:'Dubhe',5191:'Alkaid',5054:'Mizar',4905:'Alioth',4295:'Merak',
 4554:'Phecda',4660:'Megrez',168:'Schedar',21:'Caph',1017:'Mirfak',15:'Alpheratz',2004:'Saiph',936:'Algol',264:'Gamma Cas',403:'Ruchbah',542:'Segin'}
rows = []; bayer = {}
for line in open(SRC, encoding='latin-1'):
    hr = int(line[0:4]); nm = line[4:14].strip()
    if not line[75:77].strip() or not line[102:107].strip(): continue
    ra = (int(line[75:77]) + int(line[77:79]) / 60 + float(line[79:83]) / 3600) * 15
    dec = (1 if line[83] == '+' else -1) * (int(line[84:86]) + int(line[86:88]) / 60 + int(line[88:90]) / 3600)
    mag = float(line[102:107]); bv = line[109:114].strip(); bv = float(bv) if bv else 0.6
    rows.append((mag, ra, dec, max(-0.4, min(2.0, bv)), hr)); bayer[hr] = nm
rows.sort(key=lambda r: r[0])
buf = bytearray(b'HAS1' + struct.pack('<I', len(rows))); index = {}
for i, (mag, ra, dec, bv, hr) in enumerate(rows):
    buf += struct.pack('<Hhbb', int(round(ra / 360 * 65535)) % 65536, int(round(dec / 90 * 32767)), 0, 0)[:4]
    buf += struct.pack('<Bb', max(0, min(255, int(round((mag + 2) * 20)))), int(round(bv * 50)))
    if hr in NAMES: index[NAMES[hr]] = i
open(OUT, 'wb').write(buf)
json.dump(index, open(OUT.replace('.bin', '_names.json'), 'w'))
print(len(rows), len(buf), 'bytes')
for hr, n in NAMES.items(): print(hr, n, '<-', bayer.get(hr), [r[0] for r in rows if r[4] == hr])

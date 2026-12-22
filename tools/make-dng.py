#!/usr/bin/env python3
"""Genera un DNG sintético mínimo (sin compresión, mosaico Bayer RGGB de 16 bits) para las pruebas E2E del RAW.
Uso: python3 tools/make-dng.py e2e/fixtures/prueba.dng [ancho alto [atardecer]]"""
import struct, sys, math

W, H = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (96, 64)
SUNSET = "atardecer" in sys.argv
def sunset(x, y):
    # atardecer algo subexpuesto (para practicar en la Escuela): cielo, sol y mar
    u, v = x / W, y / H
    if (u - 0.65) ** 2 * 2.25 + (v - 0.5) ** 2 < 0.012: return (0.55, 0.42, 0.18)
    if v < 0.62:
        k = v / 0.62
        return (0.04 + 0.30 * k, 0.05 + 0.11 * k, 0.16 - 0.08 * k)
    ripple = 0.025 * math.sin(v * 140) if abs(u - 0.65) < 0.12 else 0
    return (0.04 + 6 * ripple * 0.5, 0.05 + ripple, 0.08)

def scene(x, y):
    if SUNSET: return sunset(x, y)
    # franja roja a la izquierda, verde al centro, azul a la derecha + degradado vertical de brillo
    third = x * 3 // W
    base = [(0.85, 0.15, 0.15), (0.15, 0.8, 0.2), (0.15, 0.2, 0.85)][third]
    k = 0.35 + 0.65 * (1 - y / H)
    return tuple(c * k for c in base)

raw = bytearray()
for y in range(H):
    for x in range(W):
        r, g, b = scene(x, y)
        c = (r, g, b)[[(0, 1), (1, 2)][y % 2][x % 2]] if False else None
        # RGGB: (0,0)=R (0,1)=G (1,0)=G (1,1)=B
        v = r if (y % 2 == 0 and x % 2 == 0) else b if (y % 2 == 1 and x % 2 == 1) else g
        raw += struct.pack("<H", int(max(0, min(1, v)) * 60000) + 256)

ents = []  # (tag, type, count, value-bytes or int)
def add(tag, typ, vals):
    ents.append((tag, typ, vals))
SHORT, LONG, ASCII, BYTE, RATIONAL, SRATIONAL = 3, 4, 2, 1, 5, 10
extra = bytearray()
def pack(typ, vals):
    if typ == ASCII: b = vals.encode() + b"\0"; return len(b), b
    if typ == BYTE: b = bytes(vals); return len(b), b
    if typ == SHORT: return len(vals), b"".join(struct.pack("<H", v) for v in vals)
    if typ == LONG: return len(vals), b"".join(struct.pack("<I", v) for v in vals)
    if typ == RATIONAL: return len(vals), b"".join(struct.pack("<II", *v) for v in vals)
    if typ == SRATIONAL: return len(vals), b"".join(struct.pack("<ii", *v) for v in vals)

nent = 21
ifd_off = 8
ifd_size = 2 + nent * 12 + 4
data_off = ifd_off + ifd_size
strip_off = data_off  # se calcula tras reservar datos extra
# primero los datos extra para saber dónde queda la tira
specs = [
    (254, LONG, [0]), (256, LONG, [W]), (257, LONG, [H]), (258, SHORT, [16]), (259, SHORT, [1]), (262, SHORT, [32803]),
    (271, ASCII, "Estudio"), (272, ASCII, "Prueba RAW"), (273, LONG, [0]), (277, SHORT, [1]), (278, LONG, [H]), (279, LONG, [W * H * 2]),
    (33421, SHORT, [2, 2]), (33422, BYTE, [0, 1, 1, 2]),
    (50706, BYTE, [1, 4, 0, 0]), (50707, BYTE, [1, 1, 0, 0]), (50708, ASCII, "Estudio Prueba RAW"),
    (50714, SHORT, [0]), (50717, LONG, [65535]),
    (50721, SRATIONAL, [(1000000, 1000000), (0, 1), (0, 1), (0, 1), (1000000, 1000000), (0, 1), (0, 1), (0, 1), (1000000, 1000000)]),
]
# 20 entradas: añadir 50728 AsShotNeutral (3 racionales) y 50778 CalibrationIlluminant1
specs.append((50728, RATIONAL, [(1000000, 1000000)] * 3))
specs.sort(key=lambda s: s[0])
assert len(specs) == 21, len(specs)
packed = []
dat = bytearray()
for tag, typ, vals in specs:
    n, b = pack(typ, vals)
    packed.append((tag, typ, n, b))
# offsets de datos que no caben en 4 bytes
cursor = data_off
rec = []
for tag, typ, n, b in packed:
    if len(b) <= 4: rec.append((tag, typ, n, b.ljust(4, b"\0"), None))
    else:
        rec.append((tag, typ, n, struct.pack("<I", cursor), b)); cursor += len(b) + (len(b) & 1)
strip_off = cursor
out = bytearray(b"II*\0" + struct.pack("<I", ifd_off) + struct.pack("<H", nent))
for tag, typ, n, val, ext in rec:
    if tag == 273: val = struct.pack("<I", strip_off)
    out += struct.pack("<HHI", tag, typ, n) + val
out += struct.pack("<I", 0)
for tag, typ, n, val, ext in rec:
    if ext is not None: out += ext + (b"\0" if len(ext) & 1 else b"")
assert len(out) == strip_off, (len(out), strip_off)
out += raw
open(sys.argv[1], "wb").write(out)
print("DNG", sys.argv[1], len(out), "bytes")

"""Escribe la lista de licencias que muestra la app, a partir de los `.lock` de la voz.

    python3 tools/voz/licencias.py        (consulta PyPI; correr al cambiar un lock)
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCKS = ROOT / "apps/desktop/src-tauri/voice"
OUT = ROOT / "apps/desktop/src/video/voice/voiceLibraries.ts"

# PyPI escribe las licencias de mil formas; estas se revisaron a mano.
FIXED = {"tqdm": "MPL-2.0 AND MIT"}
NAMES = [
    (r"apache", "Apache-2.0"), (r"\bmit\b|mit license", "MIT"), (r"bsd[- ]3|3-clause", "BSD-3-Clause"),
    (r"bsd[- ]2|2-clause", "BSD-2-Clause"), (r"\bbsd", "BSD"), (r"\bisc\b", "ISC"), (r"mpl|mozilla", "MPL-2.0"),
    (r"psf|python software", "PSF-2.0"),
]


def license_of(name, version):
    if name in FIXED:
        return FIXED[name]
    with urllib.request.urlopen(f"https://pypi.org/pypi/{name}/{version}/json") as r:
        info = json.load(r)["info"]
    if info.get("license_expression"):
        return info["license_expression"]
    classifiers = [c.split(" :: ")[-1] for c in info.get("classifiers", []) if c.startswith("License")]
    for text in (info.get("license") or "", " ".join(classifiers)):
        head = text.strip().split("\n")[0]
        if head and len(head) <= 40:
            for pattern, spdx in NAMES:
                if re.search(pattern, head, re.I):
                    return spdx
    joined = " ".join(classifiers) + " " + (info.get("license") or "")[:400]
    for pattern, spdx in NAMES:
        if re.search(pattern, joined, re.I):
            return spdx
    return None


found = {}
for lock in sorted(LOCKS.glob("requisitos-*.lock")):
    for line in lock.read_text().splitlines():
        m = re.match(r"^([a-z0-9._-]+)==([^ ;\\]+)", line)
        # Las bibliotecas de NVIDIA solo salen en Linux, que no se publica.
        if m and not m[1].startswith("nvidia"):
            found[m[1]] = m[2]
rows, unknown = [], []
for name, version in sorted(found.items()):
    lic = license_of(name, version)
    (rows if lic else unknown).append((name, lic))
if unknown:
    sys.exit("Sin licencia reconocida (añadir a FIXED tras revisarla): " + " ".join(n for n, _ in unknown))
body = "".join(f"  [{json.dumps(n)}, {json.dumps(l)}],\n" for n, l in rows)
OUT.write_text("// Generado por tools/voz/licencias.py. No editar a mano.\n"
               f"export const VOICE_LIBRARIES: [name: string, license: string][] = [\n{body}];\n")
print(len(rows), "bibliotecas")
for n, l in rows:
    print(n, l, end="; ")

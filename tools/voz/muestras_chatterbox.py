"""Muestras de Chatterbox es-mx-latam. Uso: gen.py guion.txt salida.wav [referencia.(wav|m4a)]
Sin referencia usa la voz incluida en el modelo: solo para medir, no se entrega."""
import resource, subprocess, sys, tempfile, time
from pathlib import Path
import numpy as np, torch, torchaudio
from safetensors.torch import load_file
from chatterbox.mtl_tts import ChatterboxMultilingualTTS

CKPT = Path(__file__).parent / "ckpt"
script, out, ref = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else None)
device = "cuda" if torch.cuda.is_available() else "cpu"
if not (CKPT / "s3gen.pt").exists():  # el cargador pide ese nombre; se le da la V3 que acompaña al ajuste es-MX
    from chatterbox.models.s3gen import S3Gen
    sd, base = load_file(CKPT / "s3gen_v3.safetensors"), S3Gen().state_dict()
    for k in ("tokenizer._mel_filters", "tokenizer.window"):  # tablas fijas que la V3 no guarda
        sd[k] = base[k]
    torch.save(sd, CKPT / "s3gen.pt")
t = time.time()
model = ChatterboxMultilingualTTS.from_local(CKPT, device, t3_model="t3_es_mx_latam.safetensors")
load = time.time() - t
if ref:
    wav = tempfile.mktemp(suffix=".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", ref, "-af", "silenceremove=start_periods=1:start_threshold=-45dB,loudnorm=I=-20:TP=-2", "-ac", "1", "-ar", "24000", wav], check=True)
    model.prepare_conditionals(wav)
lines = [l for l in Path(script).read_text().splitlines() if l.strip()]
torch.manual_seed(7)
parts, t = [], time.time()
for i, line in enumerate(lines, 1):
    t1 = time.time()
    a = model.generate(line, language_id="es")
    print(f"frase {i}/{len(lines)}: {a.shape[-1] / model.sr:.1f} s de audio en {time.time() - t1:.0f} s", flush=True)
    parts += [a, torch.zeros(1, int(model.sr * 0.35))]
audio = torch.cat(parts, dim=1)
torchaudio.save(out, audio, model.sr)
gen, secs = time.time() - t, audio.shape[1] / model.sr
print(f"carga {load:.0f} s; audio {secs:.1f} s; generado en {gen:.0f} s ({gen / secs:.1f}x tiempo real); "
      f"memoria máxima {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6:.1f} GB; dispositivo {device}; hilos {torch.get_num_threads()}")

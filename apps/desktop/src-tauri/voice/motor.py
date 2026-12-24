"""Motor de voz de Estudio Creativo: Chatterbox Multilingual es-mx-latam (MIT) en el equipo.

    motor.py preparar <carpeta>   descarga el modelo (una vez) y lo deja en 16 bits
    motor.py servir <carpeta>     lee pedidos JSON por la entrada y contesta por la salida

La marca de agua PerTh del modelo se deja tal cual.
"""
import json
import os
import sys
from pathlib import Path

# Las bibliotecas escriben avisos en la salida: la salida real queda solo para la app.
OUT = os.fdopen(os.dup(1), "w", encoding="utf-8")
os.dup2(2, 1)
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

MX = ("ResembleAI/Chatterbox-Multilingual-es-mx-latam", "27e595bf2fe7be0533ca299d9afafcde08b7cca7")
BASE = ("ResembleAI/chatterbox", "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18")
TOKENS = "grapheme_mtl_merged_expanded_v1.json"
# Los pesos del texto se guardan en 16 bits (la mitad de memoria). Cómo se calcula depende del procesador:
# «bf16», directamente; «mixto», cada capa se pasa a 32 bits al usarla (para procesadores sin bf16, como el M1).
# Calcular todo en 32 bits con pesos de 32 no se ofrece: pide unos 5 GB y en un equipo de 8 va 7 veces más lento.
T3 = "t3_bf16.safetensors"
MODES = ("bf16", "mixto")

def say(**msg):
    OUT.write(json.dumps(msg) + "\n")
    OUT.flush()


def speed(mode):
    """Segundos que tarda este equipo en un cálculo como el que repite el modelo (lo mejor de 5)."""
    import time

    import torch

    a, b = torch.randn(1024, 4096, dtype=torch.bfloat16), torch.randn(4096, 1024, dtype=torch.bfloat16)
    x = torch.randn(2, 1024, dtype=torch.bfloat16 if mode == "bf16" else torch.float32)
    best = float("inf")
    with torch.inference_mode():
        for _ in range(5):
            start = time.perf_counter()
            for _ in range(20):
                y = x @ a if mode == "bf16" else x @ a.float()
                x = torch.nn.functional.normalize(y @ b if mode == "bf16" else y @ b.float(), dim=-1)
            best = min(best, time.perf_counter() - start)
    return best


def choose():
    """bf16 salvo que el modo mixto sea claramente más rápido en este procesador."""
    asked = os.environ.get("ESTUDIO_VOZ_MODO")
    if asked in MODES:
        return asked
    half, mixed = speed("bf16"), speed("mixto")
    print(f"calibración: bf16 {half:.3f} s, mixto {mixed:.3f} s", file=sys.stderr)
    return "mixto" if mixed * 1.5 < half else "bf16"


def prepare(folder: Path):
    import torch
    from huggingface_hub import hf_hub_download
    from safetensors.torch import load_file, save_file

    def get(repo, name):
        return Path(hf_hub_download(repo[0], name, revision=repo[1], local_dir=folder))

    get(MX, TOKENS)
    get(BASE, "ve.pt")
    if not (folder / T3).exists():
        say(paso="modelo")
        big = get(MX, "t3_es_mx_latam.safetensors")
        sd = load_file(big)
        if "model" in sd:
            sd = sd["model"][0]
        sd = {k: (v.to(torch.bfloat16) if v.is_floating_point() else v).contiguous().clone() for k, v in sd.items()}
        save_file(sd, folder / "t3.parte")
        (folder / "t3.parte").rename(folder / T3)
        big.unlink()
    if not (folder / "modo").exists():
        (folder / "modo").write_text(choose())
    if not (folder / "s3gen.pt").exists():
        say(paso="modelo")
        from chatterbox.models.s3gen import S3Gen

        small = get(MX, "s3gen_v3.safetensors")
        sd, base = load_file(small), S3Gen().state_dict()
        for k in ("tokenizer._mel_filters", "tokenizer.window"):  # tablas fijas que la V3 no guarda
            sd[k] = base[k]
        torch.save(sd, folder / "s3gen.parte")
        (folder / "s3gen.parte").rename(folder / "s3gen.pt")
        small.unlink()
    say(listo=True)


def mode_of(folder: Path):
    saved = (folder / "modo").read_text() if (folder / "modo").exists() else ""
    return saved if saved in MODES else "bf16"


def widen(model):
    """Modo «mixto»: los pesos siguen en 16 bits (la mitad de memoria) y cada capa calcula en 32."""
    import torch.nn.functional as F
    from torch import nn

    for layer in model.modules():
        if isinstance(layer, nn.Linear):
            layer.forward = lambda x, m=layer: F.linear(x.float(), m.weight.float(), None if m.bias is None else m.bias.float())
        elif isinstance(layer, nn.Embedding):
            layer.forward = lambda x, m=layer: F.embedding(x, m.weight).float()
        elif isinstance(layer, nn.LayerNorm):
            layer.float()  # pesan poco: se ensanchan de una vez


def load(folder: Path):
    """Carga por partes: los pesos se toman del archivo sin copiarlos dos veces."""
    import torch
    from chatterbox import mtl_tts as M
    from safetensors.torch import load_file

    with torch.device("meta"):
        t3 = M.T3(M.T3Config.multilingual())
    t3.load_state_dict(load_file(folder / T3), assign=True)
    rotary = t3.tfmr.rotary_emb
    t3.tfmr.rotary_emb = type(rotary)(config=t3.tfmr.config)  # tabla calculada: no viene en el archivo
    if mode_of(folder) == "mixto":
        widen(t3)
    s3 = M.S3Gen()
    s3.load_state_dict(torch.load(folder / "s3gen.pt", map_location="cpu", weights_only=True, mmap=True), assign=True)
    ve = M.VoiceEncoder()
    ve.load_state_dict(torch.load(folder / "ve.pt", map_location="cpu", weights_only=True))
    tokens = M.MTLTokenizer(str(folder / TOKENS))
    return M.ChatterboxMultilingualTTS(t3.eval(), s3.eval(), ve.eval(), tokens, "cpu")


def serve(folder: Path):
    os.environ["HF_HUB_OFFLINE"] = "1"  # generar no usa internet
    import torch
    import torchaudio

    model, voice = load(folder), None
    dtype = torch.bfloat16 if mode_of(folder) == "bf16" else torch.float32
    say(listo=True)
    for line in sys.stdin:
        try:
            ask = json.loads(line)
            if ask["ref"] != voice:
                model.prepare_conditionals(ask["ref"])
                cond = model.conds.t3
                cond.speaker_emb = cond.speaker_emb.to(dtype)
                cond.emotion_adv = cond.emotion_adv.to(dtype)
                voice = ask["ref"]
            audio = model.generate(ask["text"], language_id="es")
            torchaudio.save(ask["out"], audio, model.sr, encoding="PCM_S", bits_per_sample=16)
            say(listo=True)
        except Exception as error:  # el pedido falla, el motor sigue
            voice = None
            say(error=f"{type(error).__name__}: {error}")


if __name__ == "__main__":
    mode, where = sys.argv[1], Path(sys.argv[2])
    where.mkdir(parents=True, exist_ok=True)
    try:
        {"preparar": prepare, "servir": serve}[mode](where)
    except Exception as error:
        say(error=f"{type(error).__name__}: {error}")
        sys.exit(1)

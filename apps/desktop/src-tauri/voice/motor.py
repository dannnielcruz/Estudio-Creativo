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
T3, TOKENS = "t3_bf16.safetensors", "grapheme_mtl_merged_expanded_v1.json"


def say(**msg):
    OUT.write(json.dumps(msg) + "\n")
    OUT.flush()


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
    say(listo=True)
    for line in sys.stdin:
        try:
            ask = json.loads(line)
            if ask["ref"] != voice:
                model.prepare_conditionals(ask["ref"])
                cond = model.conds.t3
                cond.speaker_emb = cond.speaker_emb.to(torch.bfloat16)
                cond.emotion_adv = cond.emotion_adv.to(torch.bfloat16)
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

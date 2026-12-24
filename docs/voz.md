# Voz local: licencias y procedencia

Revisado el 23 de diciembre de 2026. Nada de esto se empaqueta todavía.

| Componente                                          | Licencia                 | Procedencia                                                                                                                      | Estado                                                                       |
| --------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Piper `es_MX-claude-high`                           | La ficha dice Apache-2.0 | Destilada de un modelo cerrado sin nombre, a partir de grabaciones de una persona cuyo permiso el autor no tiene por escrito [1] | **En pausa. No empaquetar.**                                                 |
| Piper `es_MX-ald-medium` (reentrenada en nov. 2026) | Datos: Unlicense [2]     | Ajuste sobre `nl_BE-rdh` (CC0, entrenada desde cero) [3][4]                                                                      | **No empaquetar.** El permiso del locutor no se puede comprobar (ver abajo). |
| Chatterbox `es-mx-latam`                            | MIT [5]                  | Resemble AI; datos de entrenamiento no publicados                                                                                | Candidato para escritorio. Sin probar.                                       |
| Qwen3-TTS 0.6B                                      | Apache-2.0               | —                                                                                                                                | Solo si se pide como experimento.                                            |
| ONNX Runtime                                        | MIT                      | Microsoft                                                                                                                        | Elegido para Piper.                                                          |
| sherpa-onnx                                         | Apache-2.0               | La 1.x incluye espeak-ng (GPL); la 2.x lo quitó [6]                                                                              | No se usa.                                                                   |

Cadena de `es_MX-ald-medium`:

1. Base `nl_BE-rdh`, entrenada desde cero [4]. Grabaciones de una persona, publicadas en CC0 1.0 [7].
   No pasa por Lessac.
2. La versión vigente es un ajuste directo sobre `rdh` (commit `4a409e3`, 17 nov. 2026) [8].
   La anterior partía de la voz `davefx` antigua, derivada de Lessac, y no debe usarse. La copia de
   `csukuangfj` que usa sherpa-onnx sigue siendo la anterior.
3. Grabaciones: las transcripciones muestran que son audio de videos de YouTube de «Aldo» (pasado por
   un mejorador de audio). Las publicó otra persona (`rmcpantoja`) con licencia Unlicense [2], y no hay
   constancia de que el locutor lo autorizara. **Eslabón sin comprobar.**

Posible salida: entrenar una voz propia sobre `rdh` con grabaciones de una persona que dé su permiso
por escrito (grabadas, o sintetizadas a partir de su referencia con Chatterbox).

Otras fuentes revisadas: `es_MX-laura` (CC BY-NC, excluida); voces de HirCoir en Hugging Face (sin
procedencia); M-AILABS en español (licencia tipo BSD; su autor dice que la locutora «karen» es
mexicana [9], falta escucharla y habría que entrenarla).

Notas:

- `ald`: usar solo el archivo actual de `rhasspy/piper-voices`
  (SHA-256 `6ca4b9bc22b3fa19792c212822186fa0f34cb73c1bdced6be83e4038aa946e10`). Las versiones
  anteriores derivaban de voces entrenadas sobre Lessac, y las copias de terceros pueden ser de esas.
- Chatterbox: el paquete de Python declara `pykakasi` (GPL-3.0, solo para japonés). Debe instalarse
  sin esa dependencia. La marca de agua PerTh (MIT) se mantiene.
- Excluidos por licencia no comercial: XTTS-v2, F5-TTS, Phonon.

1. https://huggingface.co/spaces/HirCoir/Piper-TTS-Spanish/discussions/12
2. https://huggingface.co/datasets/rmcpantoja/Ald_Mexican_Spanish_speech_dataset
3. https://huggingface.co/rhasspy/piper-voices/blob/main/es/es_MX/ald/medium/MODEL_CARD
4. https://huggingface.co/rhasspy/piper-voices/blob/main/nl/nl_BE/rdh/medium/MODEL_CARD
5. https://huggingface.co/ResembleAI/Chatterbox-Multilingual-es-mx-latam
6. https://github.com/k2-fsa/sherpa-onnx/issues/3731
7. https://github.com/r-dh/dutch-vl-tts
8. https://huggingface.co/rhasspy/piper-voices/commit/4a409e3cbfd0a189930b38f127a38e107677e8ac
9. https://github.com/i-celeste-aurora/m-ailabs-dataset

## Chatterbox en escritorio: lo que pide

Medido el 23 dic. 2026 en Linux, 4 vCPU, sin GPU, con `tools/voz/muestras_chatterbox.py` (torch 2.6).
**No está medido en Mac ni en Windows.**

|                              |                                                      |
| ---------------------------- | ---------------------------------------------------- |
| Funciona sin GPU             | Sí. 13 s de audio en 51 s (3,9 veces el tiempo real) |
| Memoria máxima               | 7,1 GB de RAM                                        |
| Modelos a descargar          | 3,2 GB (T3 2,1 GB + S3Gen 1,1 GB)                    |
| Librerías, Mac Apple Silicon | unos 250 MB comprimidos, más Python                  |
| Librerías, Windows solo CPU  | unos 400 MB comprimidos, más Python                  |

El cargador oficial necesita dos arreglos, hechos en el script: el ajuste es-MX trae la S3Gen V3 sin dos
tablas fijas, y la marca de agua PerTh requiere `setuptools<81`. No se instala `pykakasi` (GPL).

## Motor dentro de la app (Chatterbox)

El panel Guion de la app de Mac (procesador Apple) y Windows ofrece instalar la voz. No va en el
instalador: descarga `uv` 0.14.0 (PyPI, con huella), Python 3.11, las bibliotecas fijadas con huellas en
`src-tauri/voice/*.lock`, el código de Chatterbox (MIT) en un commit fijo y el modelo en una revisión fija.
Mac con Intel no se admite: PyTorch ya no publica para ese procesador.

| Medido en Linux, 4 núcleos, sin GPU       | Pico de memoria | Tiempo por segundo de voz | Error del reconocedor |
| ----------------------------------------- | --------------- | ------------------------- | --------------------- |
| Como lo carga Chatterbox                  | 7.1 GB          | 4.7 s                     | 4.3 %                 |
| Pesos en 8 bits                           | 4.6 GB          | 2.6 s                     | 23 % (descartado)     |
| **16 bits, carga mapeada (el de la app)** | **3.1 GB**      | 4.7 s                     | 2.9 %                 |

### Equipos de 8 GB

El motor corre limitado con cgroups en Linux. Tiempo por frase (unos 5 s de audio), sin contar los 11 a 30 s
de carga, en los dos modos que ofrece la app:

| Memoria para el motor               | bf16                                             | mixto     | 32 bits (descartado) |
| ----------------------------------- | ------------------------------------------------ | --------- | -------------------- |
| 6 GB                                | 26 s                                             | 33 a 37 s | 30 s (pico 5.2 GB)   |
| 3 y 2.5 GB                          | 27 a 30 s                                        | 30 a 39 s | unos 200 s           |
| 2 y 1.6 GB, sin intercambio         | unos 215 a 265 s                                 | sin medir | sin medir            |
| 2 y 1.6 GB, con 4 GB de intercambio | carga y una frase en unos 45 s                   | 23 a 27 s | sin medir            |
| 1.2 GB, sin intercambio             | el sistema cierra el motor; la app sigue abierta |           |                      |

Mac y Windows usan intercambio a disco, así que lo esperable con poca memoria es la penúltima fila, pero
depende del disco y no está probado en esos equipos.

La mayor parte de lo que ocupa son los pesos leídos del archivo, que el sistema puede soltar y releer; lo que
no puede soltar ronda 1.3 GB. La app ocupa unos 0.7 GB con un proyecto de video (medido en Chromium sin
pantalla, no en la app instalada). La app exige 1.5 GB disponibles, avisa de que irá lento bajo 2.5 GB y
cierra el motor si quedan menos de 200 MB varios segundos. «Disponible» es lo recuperable: en Windows
`ullAvailPhys`; en Mac, total menos memoria de apps, fija y comprimida. En equipos de 8 GB el motor se
cierra 30 s después de generar.

### Modo según el procesador

Los pesos del texto se guardan siempre en 16 bits. Al instalar, `motor.py` mide un cálculo como el del
modelo de dos formas y guarda el modo: **bf16** (calcula en 16 bits) o **mixto** (cada capa se pasa a 32 bits
al usarla). bf16 salvo que mixto sea al menos 1.5 veces más rápido, que es lo que se espera en el M1, sin
bf16 en el procesador. Los dos caben en 2.5 GB. Calcular con pesos de 32 bits se descartó: pide 5.2 GB y en un
equipo de 8 va unas 7 veces más lento. En una muestra de seis frases, el reconocedor falló un 5.8 % de las
palabras en mixto, 8.7 % en bf16 y 4.3 % con el modelo original; la diferencia entre modos está dentro de lo
que varía de una toma a otra.
La GPU del Mac (MPS) no se usa: en memoria compartida sus pesos (2 a 3 GB) quedarían fijos, sin poder
soltarse, en un equipo de 8 GB, y no se puede probar sin un Mac.
El panel enseña el tiempo medido en cada equipo, no una cifra de fábrica.

**Sin medir hasta probar en la Mac M1 y en la Windows:** qué modo elige, cuánto tarda cada segundo de voz,
si el cálculo de memoria libre acierta, cuánta queda libre de verdad con la app abierta y si MPS convendría.

Licencias de lo que se descarga: todo es permisivo salvo `soxr` (LGPL-2.1, biblioteca aparte que instala
pip en el equipo), `certifi` y `tqdm` (MPL-2.0). No se instala `pykakasi` (GPL; solo sirve para japonés).
La app escribe con letras precios (en pesos), horas, ofertas, porcentajes y cifras antes de mandar la frase al modelo; el guion y los subtítulos no cambian. La velocidad y el tono los aplica la app. Los tiempos por palabra son aproximados (el modelo no los da).
La lista completa se ve en la app (panel Guion → Licencias y atribuciones), generada con `tools/voz/licencias.py`.
El código de `voice.rs` pasa la comprobación de tipos para Windows y los dos Mac (sin compilar ni enlazar).

## En la app

Panel **Guion** en Video (ADR 0064): frases, voz, velocidad, tono, pausa, caché por frase, pista de voz,
música que baja bajo la voz, permiso por cada voz clonada, subtítulos desde el guion y aviso de IA al
exportar. En el navegador y la tablet se puede escribir el guion e importar grabaciones.
El tono (±3 semitonos) se aplica en la app sobre el audio generado, sin cambiar su duración; el timbre
se mueve un poco con él y no se ofrece en grabaciones importadas. En la tablet (también en DeX) no se
genera voz: se escucha, se edita y se importa. Al exportar se puede igualar el volumen a -14 LUFS (BS.1770, con
limitador a -1 dBFS); viene marcado cuando hay voz en la línea de tiempo y sirve igual para voz grabada.

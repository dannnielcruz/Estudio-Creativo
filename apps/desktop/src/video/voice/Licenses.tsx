import { VOICE_LIBRARIES } from "./voiceLibraries";

/** Lo que se descarga al instalar la voz. Nada de esto viene dentro del instalador de la app. */
const PARTS: [name: string, license: string, credit: string][] = [
  ["Chatterbox Multilingual es-mx-latam (modelo y código)", "MIT", "© 2025 Resemble AI"],
  ["PerTh (marca de agua del audio; se deja puesta)", "MIT", "© Resemble AI"],
  ["PyTorch y torchaudio", "BSD-3-Clause", "© Meta y colaboradores"],
  ["Python 3.11", "PSF-2.0", "© Python Software Foundation"],
  ["uv (instalador de las bibliotecas)", "Apache-2.0 o MIT", "© Astral"],
  ["soxr (cambio de frecuencia de muestreo)", "LGPL-2.1-or-later", "biblioteca aparte que se puede sustituir; su código está en github.com/dofuuz/python-soxr"],
];

export function VoiceLicenses() {
  return (
    <details className="subs-auto voice-licenses" data-testid="voice-licenses">
      <summary>Licencias y atribuciones de la voz</summary>
      <p className="vid-help">La voz usa estas piezas de terceros. Se descargan a tu equipo al instalarla y el texto completo de cada licencia queda en su carpeta.</p>
      <ul>
        {PARTS.map(([name, license, credit]) => <li key={name}><b>{name}</b>: {license}. {credit}.</li>)}
      </ul>
      <p className="vid-help">Bibliotecas de Python ({VOICE_LIBRARIES.length}): {VOICE_LIBRARIES.map(([n, l]) => `${n} (${l})`).join(", ")}.</p>
    </details>
  );
}

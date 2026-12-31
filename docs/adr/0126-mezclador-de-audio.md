# ADR 0126 — Mezclador de audio por pista y general

## Decisión

Cada pista guarda `volume` (0 a 2) y `pan` (-1 a 1), además de `muted` y `solo`; el proyecto guarda `master`
(`volume`, `pan`, `muted`). Son opcionales: sin ellos la mezcla suena como antes. `.estudio` v65.

`mixGraph.ts` arma el mismo grafo WebAudio para la vista previa y para la exportación (`OfflineAudioContext`), así
suenan igual. El balance es real (atenúa un lado) y no un paneo que junte los canales: en el centro no cambia nada.

Silenciar y solo de pista también cuentan para «bajar la música cuando hay voz».

## Límites

Sin automatización de volumen por pista en el tiempo (la envolvente sigue siendo por clip) ni efectos por pista.

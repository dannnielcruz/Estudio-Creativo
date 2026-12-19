# ADR 0048 — Canales y selecciones guardadas, acciones y pestañas de documentos

**Estado:** aceptada (2026-12-19). Sube el formato `.estudio` a v34 (solo por los canales).

## Contexto

De los bloques grandes de la lista de huecos quedaban tres que se pueden entregar juntos y con una sola subida de formato: canales y selecciones guardadas (Foto), acciones/macros y pestañas de varios proyectos.

## Decisión

- **Selecciones guardadas** (`packages/document/src/channels.ts`, `channelOps.ts`, panel «Canales y selecciones»): `doc.channels` es una lista opcional (máx. 100) de máscaras en escala de grises, cada una como asset PNG con su caja y el tamaño del documento. Se cargan como selección nueva o se suman, restan o intersectan con la actual; si el documento cambió de tamaño la máscara se estira. Los assets entran en `pruneAssets`, en la validación (`check.ts`), en los ids que la caché mantiene vivos y en `materializeSources` (la prueba de ida y vuelta encontró que sin esto no se codificaban al guardar).
- **Selección por canal**: Rojo, Verde, Azul y Luz del compuesto visible (sobre el fondo del documento) se convierten en selección; lo claro se selecciona.
- **Acciones** (`search/macros.ts`, `commands/acciones.ts`): graban los comandos del buscador y de los atajos propios y los repiten en orden. Cada paso es «ejecutar el comando X»; no guardan los valores de un diálogo. Se guardan en este equipo (`estudio.macros.v1`) y cada una aparece en el buscador como «Acción: nombre». Los menús no se graban (solo lo que pasa por el buscador y los atajos propios). La repetición se detiene si un comando ya no existe o falta un proyecto.
- **Pestañas** (`store.ts`: `switchTab`, `closeTab`, `tabList`; `components/DocTabs.tsx`): abrir o crear un proyecto con otro abierto deja el anterior en su pestaña, con su historial, capa activa y estado de cada espacio. Antes de aparcarlo se guarda en el equipo. La liberación de memoria cuenta también los historiales aparcados. La barra aparece solo con dos o más proyectos.

## Consecuencias

- No hay edición de canales de color individuales (editar el canal R como imagen); los canales se usan como selección.
- Las acciones no son procesamiento por lotes de archivos.
- Cada pestaña mantiene su documento en memoria; con muchos proyectos grandes conviene cerrar los que no se usan.

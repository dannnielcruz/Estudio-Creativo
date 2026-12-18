# ADR 0015 — Objetos inteligentes incrustados

**Estado:** aceptada (2026-12-18)

## Contexto

En Photoshop un objeto inteligente conserva la imagen original y permite transformar, ajustar y reemplazar el contenido sin perder calidad. Ya teníamos giro, escala, ajustes de Revelado, estilos y máscaras no destructivos; faltaba proteger el original y poder cambiar su contenido.

## Decisión

- `RasterLayer.smart?: boolean` marca una capa de pintura con imagen como objeto inteligente: la imagen incrustada es el original.
- Con la marca no se pinta, rellena, filtra, retoca, borra selección ni se aplican las operaciones de Imagen que hornean píxeles; la app avisa y propone **Capa → Rasterizar objeto inteligente**. Sí se puede mover, girar, cambiar tamaño, ajustar (Revelado), aplicar estilos, enmascarar y recortar.
- **Capa → Reemplazar contenido…** cambia la imagen conservando centro, giro, ajustes, estilos, máscara y orden; la nueva imagen se ajusta dentro de la caja actual sin deformarse.
- `.estudio` sube a **v13**; v4–v12 se abren sin migración (campo opcional).

## Consecuencias

- Vincular a un archivo externo (recarga automática al cambiar en disco) y el contenido editable como documento anidado quedan pendientes: el primero solo tiene sentido en escritorio y necesita vigilar archivos; el segundo es un cambio de modelo mayor.

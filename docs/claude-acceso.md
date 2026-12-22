# Acceso de Claude a la app (observación 17)

## Viable hoy, sin nada de tu parte

Dentro de una sesión que pidas, Claude abre la versión web de desarrollo de la app en su propio equipo, la maneja con un navegador automatizado (hace clic, escribe, arrastra, toma capturas) y puede hacer ahí un trabajo concreto que le pidas, usando archivos que le compartas.

Para detectar fallos hay un recorrido automático (`node tools/automatizacion/recorrido.mjs`): entra a los ocho modos a 1280 y 1024 px y anota errores, controles fuera de la ventana, texto cortado y botones sin nombre. La primera corrida encontró botones sin nombre en la barra superior, en Motion y en UI / Web; ya están corregidos.

Límites: es la versión web, no la instalada. No prueba lo que depende del escritorio (abrir y guardar en disco, fuentes del equipo, actualizador, instalador, varias ventanas reales). El recorrido usa proyectos vacíos y no juzga si algo se ve bien; eso sigue siendo revisar capturas.

Para crear y editar proyectos `.estudio` de principio a fin, sin clics a ciegas, hay además un servidor MCP:
ver [mcp.md](mcp.md).

## Viable con condiciones: la app instalada en tu Mac

Claude puede ver y manejar la app instalada mediante el uso de computadora, solo si:

1. Tu Mac está encendida y conectada a Claude (app de escritorio de Claude).
2. La app Estudio está instalada y abierta.
3. Pides la sesión y autorizas el acceso cuando se te pregunte.

Aún no se ha probado con esta app. La primera sesión serviría para comprobarlo (requiere publicar e instalar una versión, que lanzas tú).

## No viable

- Acceso permanente o trabajo dentro de tu app sin una sesión pedida por ti.
- Pruebas automáticas con WebDriver sobre la app instalada en Mac: Tauri solo lo ofrece oficialmente en Windows y Linux, porque macOS no tiene controlador para su motor web ([documentación de Tauri](https://v2.tauri.app/develop/tests/webdriver/)).

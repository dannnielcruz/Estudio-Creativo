//! Presión de tabletas gráficas en macOS. WKWebView entrega siempre `pointerType = "mouse"` y no lee los datos de
//! tableta de `NSEvent` (WebKit: `WebMouseEvent.h` y `WebEventFactory.mm`), así que se leen aquí y se pasan a la interfaz.
//! No depende de Tauri para poder comprobar que compila para Mac desde Linux.

use std::cell::Cell;
use std::ptr::NonNull;

use block2::RcBlock;
use objc2_app_kit::{NSEvent, NSEventMask, NSEventSubtype, NSEventType, NSPointingDeviceType};

#[derive(Clone, Copy, serde::Serialize)]
pub struct Sample {
    /// `false` = el puntero en uso es un ratón o trackpad normal.
    pub active: bool,
    pub p: f32,
    /// Inclinación en grados, como `PointerEvent.tiltX` / `tiltY`.
    pub tx: f64,
    pub ty: f64,
    pub eraser: bool,
}

/// Observa (sin modificarlos) los eventos del ratón de la app. Debe llamarse desde el hilo principal.
pub fn install(send: impl Fn(Sample) + 'static) {
    let eraser = Cell::new(false);
    let active = Cell::new(false);
    let block = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit entrega un evento válido durante la llamada.
        let e = unsafe { event.as_ref() };
        let kind = e.r#type();
        if kind == NSEventType::TabletProximity {
            eraser.set(e.isEnteringProximity() && e.pointingDeviceType() == NSPointingDeviceType::Eraser);
        } else if e.subtype() == NSEventSubtype::TabletPoint {
            let tilt = e.tilt();
            active.set(true);
            send(Sample { active: true, p: e.pressure(), tx: tilt.x * 90.0, ty: -tilt.y * 90.0, eraser: eraser.get() });
        } else if kind == NSEventType::LeftMouseDown && active.replace(false) {
            send(Sample { active: false, p: 0.0, tx: 0.0, ty: 0.0, eraser: false });
        }
        event.as_ptr()
    });
    let mask = NSEventMask::LeftMouseDown | NSEventMask::LeftMouseDragged | NSEventMask::LeftMouseUp | NSEventMask::TabletProximity;
    // SAFETY: el bloque devuelve el mismo evento que recibe.
    let monitor = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(mask, &block) };
    // El observador dura lo que dura la app.
    std::mem::forget(monitor);
}

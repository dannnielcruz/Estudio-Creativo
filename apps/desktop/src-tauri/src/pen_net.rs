//! Lápiz entre dispositivos por red local (ADR 0056, bloque D): una tablet envía los eventos de su S Pen a la Mac o
//! la PC por WebSocket y esta los usa como un lienzo con tableta gráfica.
//!
//! - **Receptor** (`pen_net_listen`): escucha en un puerto libre y exige un código de 6 dígitos en el primer mensaje.
//!   Una sola conexión a la vez; tras 5 códigos erróneos deja de escuchar. Responde `ping` al instante (así la tablet
//!   mide la latencia de red, sin pasar por la interfaz) y entrega los eventos de lápiz a la interfaz con `pen-net-in`.
//! - **Emisor** (`pen_net_connect` / `pen_net_send`): el lado de la tablet.
//!
//! La interfaz web nunca abre sockets: todo pasa por aquí. Los mensajes se limitan a 2 KB y se descartan los que no son
//! `pen`, `ping`, `pong` ni `hello`.

use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, State};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, Mutex};
use tokio_tungstenite::tungstenite::Message;

const MAX_MSG: usize = 2048;
const MAX_BAD_CODES: u32 = 5;
const HANDSHAKE_SECS: u64 = 5;

#[derive(Default)]
pub struct PenNet(Arc<Mutex<Inner>>);

#[derive(Default)]
struct Inner {
    task: Option<tauri::async_runtime::JoinHandle<()>>,
    out: Option<mpsc::UnboundedSender<String>>,
}

#[derive(Serialize)]
pub struct ListenInfo {
    pub port: u16,
    pub code: String,
    pub addrs: Vec<String>,
}

/// Código de 6 dígitos (aleatorio del sistema).
fn new_code() -> String {
    let mut b = [0u8; 4];
    getrandom::getrandom(&mut b).unwrap_or(());
    format!("{:06}", u32::from_le_bytes(b) % 1_000_000)
}

/// Dirección IPv4 de la red local (sin enviar nada: solo pregunta al sistema por la ruta por defecto).
pub fn local_ip() -> Option<IpAddr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("8.8.8.8:80").ok()?;
    let ip = s.local_addr().ok()?.ip();
    if ip.is_unspecified() { None } else { Some(ip) }
}

/// Solo se conecta a direcciones de la red local (privadas, enlace local o este mismo equipo).
pub fn is_local_addr(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => v.is_private() || v.is_loopback() || v.is_link_local(),
        IpAddr::V6(v) => v.is_loopback(),
    }
}

#[derive(Debug, PartialEq)]
pub enum Kind {
    Hello(String),
    Ping,
    Pen,
    Other,
}

/// Clasifica un mensaje de texto ya recibido. Lo que no se reconoce o es demasiado grande es `Other` (se ignora).
pub fn classify(text: &str) -> Kind {
    if text.len() > MAX_MSG { return Kind::Other; }
    let Ok(v) = serde_json::from_str::<Value>(text) else { return Kind::Other };
    match v.get("t").and_then(Value::as_str) {
        Some("hello") => v.get("code").and_then(Value::as_str).map(|c| Kind::Hello(c.to_string())).unwrap_or(Kind::Other),
        Some("ping") => Kind::Ping,
        Some("pen") => Kind::Pen,
        _ => Kind::Other,
    }
}

/// Convierte `{"t":"ping","at":x}` en el `pong` correspondiente.
pub fn pong_for(text: &str) -> Option<String> {
    let v: Value = serde_json::from_str(text).ok()?;
    let at = v.get("at")?.as_f64()?;
    Some(format!("{{\"t\":\"pong\",\"at\":{at}}}"))
}

#[tauri::command]
pub async fn pen_net_listen(app: AppHandle, state: State<'_, PenNet>) -> Result<ListenInfo, String> {
    stop_inner(&state).await;
    let listener = TcpListener::bind("0.0.0.0:0").await.map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let code = new_code();
    let addrs: Vec<String> = local_ip().map(|ip| vec![format!("{ip}:{port}")]).unwrap_or_default();
    let code_task = code.clone();
    let task = tauri::async_runtime::spawn(async move {
        let mut bad = 0u32;
        loop {
            let Ok((sock, _)) = listener.accept().await else { break };
            let Ok(ws) = tokio_tungstenite::accept_async(sock).await else { continue };
            let (mut tx, mut rx) = ws.split();
            // Apretón de manos: el primer mensaje debe traer el código, a tiempo.
            let first = tokio::time::timeout(Duration::from_secs(HANDSHAKE_SECS), rx.next()).await;
            let ok = matches!(first, Ok(Some(Ok(Message::Text(ref t)))) if classify(t.as_str()) == Kind::Hello(code_task.clone()));
            if !ok {
                bad += 1;
                let _ = tx.send(Message::Close(None)).await;
                if bad >= MAX_BAD_CODES { let _ = app.emit("pen-net-state", "locked"); break; }
                continue;
            }
            let _ = app.emit("pen-net-state", "connected");
            let _ = tx.send(Message::Text("{\"t\":\"ready\"}".into())).await;
            while let Some(Ok(msg)) = rx.next().await {
                let Message::Text(t) = msg else { continue };
                match classify(t.as_str()) {
                    Kind::Ping => { if let Some(p) = pong_for(t.as_str()) { if tx.send(Message::Text(p)).await.is_err() { break; } } }
                    Kind::Pen => { let _ = app.emit("pen-net-in", t.as_str().to_string()); }
                    _ => {}
                }
            }
            let _ = app.emit("pen-net-state", "listening");
        }
    });
    state.0.lock().await.task = Some(task);
    Ok(ListenInfo { port, code, addrs })
}

#[tauri::command]
pub async fn pen_net_connect(app: AppHandle, state: State<'_, PenNet>, addr: String, code: String) -> Result<(), String> {
    stop_inner(&state).await;
    let sock: SocketAddr = addr.trim().parse().map_err(|_| "Dirección no válida. Usa el formato 192.168.1.20:5000.".to_string())?;
    if !is_local_addr(sock.ip()) {
        return Err("Solo se permiten direcciones de la red local.".into());
    }
    let url = format!("ws://{sock}");
    let (ws, _) = tokio::time::timeout(Duration::from_secs(6), tokio_tungstenite::connect_async(url))
        .await
        .map_err(|_| "No hubo respuesta. Revisa que ambas estén en la misma red.".to_string())?
        .map_err(|e| e.to_string())?;
    let (mut tx, mut rx) = ws.split();
    tx.send(Message::Text(format!("{{\"t\":\"hello\",\"code\":\"{}\"}}", code.trim()))).await.map_err(|e| e.to_string())?;
    // El receptor contesta «ready» si el código es correcto; si no, cierra. Sin esto el fallo no se vería.
    match tokio::time::timeout(Duration::from_secs(HANDSHAKE_SECS), rx.next()).await {
        Ok(Some(Ok(Message::Text(t)))) if t.as_str().contains("\"ready\"") => {}
        _ => return Err("El código no coincide. Copia el que muestra el otro equipo.".into()),
    }
    let (out_tx, mut out_rx) = mpsc::unbounded_channel::<String>();
    let task = tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                Some(m) = out_rx.recv() => { if tx.send(Message::Text(m)).await.is_err() { break; } }
                incoming = rx.next() => match incoming {
                    Some(Ok(Message::Text(t))) => { if t.len() <= MAX_MSG { let _ = app.emit("pen-net-in", t.as_str().to_string()); } }
                    Some(Ok(_)) => {}
                    _ => break,
                }
            }
        }
        let _ = app.emit("pen-net-state", "closed");
    });
    let mut g = state.0.lock().await;
    g.task = Some(task);
    g.out = Some(out_tx);
    Ok(())
}

#[tauri::command]
pub async fn pen_net_send(state: State<'_, PenNet>, msg: String) -> Result<(), String> {
    if msg.len() > MAX_MSG { return Err("Mensaje demasiado grande".into()); }
    match &state.0.lock().await.out {
        Some(tx) => tx.send(msg).map_err(|e| e.to_string()),
        None => Err("Sin conexión".into()),
    }
}

async fn stop_inner(state: &PenNet) {
    let mut g = state.0.lock().await;
    if let Some(t) = g.task.take() { t.abort(); }
    g.out = None;
}

#[tauri::command]
pub async fn pen_net_stop(state: State<'_, PenNet>) -> Result<(), String> {
    stop_inner(&state).await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clasifica_mensajes() {
        assert_eq!(classify(r#"{"t":"hello","code":"123456"}"#), Kind::Hello("123456".into()));
        assert_eq!(classify(r#"{"t":"ping","at":1.5}"#), Kind::Ping);
        assert_eq!(classify(r#"{"t":"pen","ev":{}}"#), Kind::Pen);
        assert_eq!(classify(r#"{"t":"otra"}"#), Kind::Other);
        assert_eq!(classify("no es json"), Kind::Other);
        assert_eq!(classify(&"x".repeat(5000)), Kind::Other);
        assert_eq!(classify(r#"{"t":"hello"}"#), Kind::Other);
    }

    #[test]
    fn solo_red_local() {
        let ip = |s: &str| s.parse::<IpAddr>().unwrap();
        assert!(is_local_addr(ip("192.168.1.20")));
        assert!(is_local_addr(ip("10.0.0.5")));
        assert!(is_local_addr(ip("172.16.4.1")));
        assert!(is_local_addr(ip("127.0.0.1")));
        assert!(!is_local_addr(ip("8.8.8.8")));
        assert!(!is_local_addr(ip("2001:4860:4860::8888")));
    }

    #[test]
    fn pong_repite_la_marca() {
        assert_eq!(pong_for(r#"{"t":"ping","at":12.5}"#).as_deref(), Some(r#"{"t":"pong","at":12.5}"#));
        assert!(pong_for(r#"{"t":"ping"}"#).is_none());
    }

    #[test]
    fn el_codigo_tiene_seis_digitos() {
        for _ in 0..50 { let c = new_code(); assert_eq!(c.len(), 6); assert!(c.chars().all(|x| x.is_ascii_digit())); }
    }

    #[tokio::test]
    async fn receptor_y_emisor_de_extremo_a_extremo() {
        // Servidor mínimo con la misma lógica de apretón de manos y eco de ping.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (sock, _) = listener.accept().await.unwrap();
            let ws = tokio_tungstenite::accept_async(sock).await.unwrap();
            let (mut tx, mut rx) = ws.split();
            let Some(Ok(Message::Text(t))) = rx.next().await else { panic!() };
            assert_eq!(classify(t.as_str()), Kind::Hello("000111".into()));
            while let Some(Ok(Message::Text(t))) = rx.next().await {
                if let Some(p) = pong_for(t.as_str()) { tx.send(Message::Text(p.into())).await.unwrap(); }
            }
        });
        let (ws, _) = tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}")).await.unwrap();
        let (mut tx, mut rx) = ws.split();
        tx.send(Message::Text(r#"{"t":"hello","code":"000111"}"#.into())).await.unwrap();
        tx.send(Message::Text(r#"{"t":"ping","at":7}"#.into())).await.unwrap();
        let Some(Ok(Message::Text(t))) = rx.next().await else { panic!() };
        assert_eq!(t.as_str(), r#"{"t":"pong","at":7}"#);
    }
}

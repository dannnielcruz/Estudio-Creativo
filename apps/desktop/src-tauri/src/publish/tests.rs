//! Todo contra un servidor simulado: nunca se habla con las redes reales.

use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::json;

use super::*;
use crate::accounts::MemoryStore;
use crate::testmock::{serve, Mock, Req, Resp};

const TOKEN: &str = "EAAtoken-de-usuario-largo-123456";

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("estudio-publicar-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    d.join("publicaciones.json")
}

fn endpoints(m: &Mock) -> Endpoints {
    let b = m.base.clone();
    Endpoints { graph: b.clone(), google_auth: "https://accounts.example/auth".into(), google_token: format!("{b}/token"), youtube_api: format!("{b}/yt"), youtube_upload: format!("{b}/up"), linkedin: format!("{b}/li"), poll: Duration::from_millis(1) }
}

/// Un «navegador» que acepta el permiso y vuelve al puerto local.
fn browser() -> OpenUrl {
    Arc::new(|url: String| {
        let u = url::Url::parse(&url).unwrap();
        let q: HashMap<_, _> = u.query_pairs().into_owned().collect();
        assert_eq!(q["code_challenge_method"], "S256");
        let target = format!("{}?code=CODIGO&state={}", q["redirect_uri"], q["state"]);
        tokio::spawn(async move {
            let _ = reqwest::get(target).await;
        });
        Ok(())
    })
}

fn publisher(m: &Mock, name: &str) -> Publisher {
    Publisher::new(tmp(name), Box::new(MemoryStore::default()), endpoints(m), browser())
}

async fn facebook_connected(m: &Mock, name: &str) -> Publisher {
    let p = publisher(m, name);
    facebook::connect(&p, TOKEN, "P1").await.unwrap();
    p
}

/// Rutas de Facebook que no publican.
fn fb_common(r: &Req) -> Option<Resp> {
    match r.path() {
        "/me/accounts" => Some(Resp::json(200, json!({"data": [{"id": "P1", "name": "Mi página", "access_token": "PAGINA"}]}))),
        "/debug_token" => Some(Resp::json(200, json!({"data": {"expires_at": now_secs() + 60 * 86400, "data_access_expires_at": now_secs() + 3 * 86400 + 60}}))),
        _ => None,
    }
}

fn photo_content(p: &Publisher, n: usize) -> Content {
    Content { message: "Hola mar".into(), images: (0..n).map(|i| p.stage(vec![i as u8; 10]).unwrap()).collect(), ..Content::default() }
}

#[tokio::test]
async fn facebook_conecta_guarda_solo_el_token_de_pagina_y_avisa_vencimiento() {
    let m = serve(|r, _| fb_common(r).unwrap_or_else(|| Resp::json(404, json!({})))).await;
    let p = facebook_connected(&m, "conectar").await;
    assert_eq!(p.store.get("publicar:facebook").unwrap().unwrap(), "PAGINA");
    let s = p.status();
    let fb = s.iter().find(|s| s.network == "facebook").unwrap();
    assert_eq!(fb.account.as_ref().unwrap().name, "Mi página");
    assert_eq!(fb.expires_in_days, Some(3));
    assert!(!std::fs::read_to_string(tmp_path(&p)).unwrap().contains("PAGINA"));
    assert!(facebook::connect(&p, "corto", "P1").await.is_err());
    assert_eq!(s.iter().filter(|s| s.enabled).count(), 4);
}

fn tmp_path(p: &Publisher) -> &PathBuf {
    &p.file
}

#[tokio::test]
async fn facebook_varias_imagenes_publica_una_sola_vez() {
    let photos = Arc::new(AtomicUsize::new(0));
    let c = photos.clone();
    let m = serve(move |r, _| {
        fb_common(r).unwrap_or_else(|| match (r.method.as_str(), r.path()) {
            ("POST", "/P1/photos") => Resp::json(200, json!({"id": format!("F{}", c.fetch_add(1, Ordering::SeqCst))})),
            ("POST", "/P1/feed") => {
                assert_eq!(r.header("authorization"), "Bearer PAGINA");
                assert_eq!(r.json()["attached_media"].as_array().unwrap().len(), 3);
                Resp::json(200, json!({"id": "P1_99"}))
            }
            _ => Resp::json(404, json!({})),
        })
    })
    .await;
    let p = facebook_connected(&m, "varias").await;
    let content = photo_content(&p, 3);
    let first = p.publish("facebook", "post1", content.clone(), false).await.unwrap();
    assert_eq!(first, Outcome::Published { url: Some("https://www.facebook.com/P1_99".into()), already: false });
    let again = p.publish("facebook", "post1", content, false).await.unwrap();
    assert!(matches!(again, Outcome::Published { already: true, .. }));
    assert_eq!(m.count("POST", "/P1/feed"), 1);
}

#[tokio::test]
async fn facebook_corte_al_publicar_comprueba_antes_de_repetir() {
    let listed = Arc::new(AtomicUsize::new(0));
    let c = listed.clone();
    let m = serve(move |r, _| {
        fb_common(r).unwrap_or_else(|| match (r.method.as_str(), r.path()) {
            ("POST", "/P1/photos") => Resp::json(500, json!({"error": {"message": "boom"}})),
            ("GET", "/P1/published_posts") => {
                // La primera consulta no la encuentra; la segunda sí.
                if c.fetch_add(1, Ordering::SeqCst) == 0 { Resp::json(200, json!({"data": []})) } else { Resp::json(200, json!({"data": [{"id": "P1_7", "message": "Hola mar"}]})) }
            }
            _ => Resp::json(404, json!({})),
        })
    })
    .await;
    let p = facebook_connected(&m, "corte").await;
    let content = photo_content(&p, 1);
    assert!(matches!(p.publish("facebook", "a", content.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    // No aparece: se pregunta, no se reenvía.
    assert!(matches!(p.publish("facebook", "a", content.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    assert_eq!(m.count("POST", "/P1/photos"), 1);
    // Ya aparece: se da por publicada sin reenviar.
    let r = p.publish("facebook", "a", content, false).await.unwrap();
    assert_eq!(r, Outcome::Published { url: Some("https://www.facebook.com/P1_7".into()), already: true });
    assert_eq!(m.count("POST", "/P1/photos"), 1);
}

#[tokio::test]
async fn facebook_rechazo_claro_se_puede_reintentar_y_token_vencido_pide_reconectar() {
    let calls = Arc::new(AtomicUsize::new(0));
    let c = calls.clone();
    let m = serve(move |r, _| {
        fb_common(r).unwrap_or_else(|| match c.fetch_add(1, Ordering::SeqCst) {
            0 => Resp::json(400, json!({"error": {"message": "Imagen no válida", "code": 100}})),
            1 => Resp::json(400, json!({"error": {"message": "Session expired", "code": 190}})),
            _ => Resp::json(200, json!({"post_id": "P1_1"})),
        })
    })
    .await;
    let p = facebook_connected(&m, "rechazo").await;
    let content = photo_content(&p, 1);
    let e = p.publish("facebook", "a", content.clone(), false).await.unwrap_err();
    assert!(e.contains("Imagen no válida"), "{e}");
    assert!(p.publish("facebook", "a", content.clone(), false).await.unwrap_err().starts_with(REAUTH));
    assert!(matches!(p.publish("facebook", "a", content, false).await.unwrap(), Outcome::Published { already: false, .. }));
}

#[tokio::test]
async fn facebook_reel_usa_el_estado_del_video_y_la_confirmacion_de_la_persona() {
    let finishes = Arc::new(AtomicUsize::new(0));
    let c = finishes.clone();
    let m = serve(move |r, base| {
        fb_common(r).unwrap_or_else(|| match (r.method.as_str(), r.path()) {
            ("POST", "/P1/video_reels") if r.json()["upload_phase"] == "start" => Resp::json(200, json!({"video_id": "V1", "upload_url": format!("{base}/rupload/V1")})),
            ("POST", "/rupload/V1") => {
                assert_eq!(r.header("authorization"), "OAuth PAGINA");
                assert_eq!(r.header("file_size"), "5");
                Resp::json(200, json!({"success": true}))
            }
            ("POST", "/P1/video_reels") => {
                if c.fetch_add(1, Ordering::SeqCst) == 0 { Resp::json(503, json!({})) } else { Resp::json(200, json!({"success": true})) }
            }
            ("GET", "/V1") => Resp::json(200, json!({"status": {"publishing_phase": {"status": "not_started"}}})),
            _ => Resp::json(404, json!({})),
        })
    })
    .await;
    let p = facebook_connected(&m, "reel").await;
    let content = Content { message: "reel".into(), video: Some(p.stage(vec![1; 5]).unwrap()), ..Content::default() };
    assert!(matches!(p.publish("facebook", "r", content.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    let r = p.publish("facebook", "r", content, false).await.unwrap();
    assert_eq!(r, Outcome::Published { url: Some("https://www.facebook.com/reel/V1".into()), already: false });
}

/// Google simulado. `fail_put` = cuántas subidas fallan; `have` = bytes que dice tener al consultar.
fn google(fail_put: usize, have: &'static str) -> impl Fn(&Req, &str) -> Resp + Send + Sync + 'static {
    let puts = AtomicUsize::new(0);
    move |r, base| match (r.method.as_str(), r.path()) {
        ("POST", "/token") => {
            let body = String::from_utf8_lossy(&r.body).to_string();
            assert!(body.contains("client_secret=secreto-propio"));
            Resp::json(200, json!({"access_token": "A", "refresh_token": "R", "expires_in": 3600, "refresh_token_expires_in": 604800}))
        }
        ("GET", "/yt/channels") => Resp::json(200, json!({"items": [{"id": "C1", "snippet": {"title": "Canal"}}]})),
        ("POST", "/up/videos") => {
            assert_eq!(r.json()["status"]["privacyStatus"], "private");
            Resp::json(200, json!({})).with("Location", &format!("{base}/up/session/1"))
        }
        ("PUT", "/up/session/1") => {
            if r.header("content-range").starts_with("bytes */") {
                return Resp::json(308, json!({})).with("Range", have);
            }
            if puts.fetch_add(1, Ordering::SeqCst) < fail_put { Resp::json(503, json!({})) } else { Resp::json(201, json!({"id": "vid9"})) }
        }
        _ => Resp::json(404, json!({})),
    }
}

async fn youtube_connected(m: &Mock, name: &str) -> (Publisher, Content) {
    let p = publisher(m, name);
    youtube::connect(&p, "cliente-propio.apps", "secreto-propio").await.unwrap();
    let c = Content { title: "Mi video".into(), message: "desc".into(), video: Some(p.stage(vec![7; 10]).unwrap()), privacy: "private".into(), made_for_kids: Some(false), ..Content::default() };
    (p, c)
}

#[tokio::test]
async fn youtube_conecta_sube_en_privado_y_no_repite() {
    let m = serve(google(0, "")).await;
    let (p, c) = youtube_connected(&m, "yt").await;
    let yt = p.status().into_iter().find(|s| s.network == "youtube").unwrap();
    assert!(yt.first_upload);
    assert_eq!(yt.account.unwrap().name, "Canal");
    assert!(yt.expires_in_days.is_some(), "en modo prueba vence a los 7 días");
    let r = p.publish("youtube", "v", c.clone(), false).await.unwrap();
    assert_eq!(r, Outcome::Published { url: Some("https://youtu.be/vid9".into()), already: false });
    assert!(matches!(p.publish("youtube", "v", c, false).await.unwrap(), Outcome::Published { already: true, .. }));
    assert_eq!(m.count("POST", "/up/videos"), 1);
    assert!(!p.status().into_iter().find(|s| s.network == "youtube").unwrap().first_upload);
}

#[tokio::test]
async fn youtube_retoma_la_misma_sesion_tras_un_corte() {
    let m = serve(google(1, "bytes=0-3")).await;
    let (p, c) = youtube_connected(&m, "yt-corte").await;
    assert!(matches!(p.publish("youtube", "v", c.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    assert!(matches!(p.publish("youtube", "v", c, false).await.unwrap(), Outcome::Published { .. }));
    // Una sola sesión, y la segunda subida empieza donde quedó.
    assert_eq!(m.count("POST", "/up/videos"), 1);
    let last = m.requests().into_iter().rfind(|r| r.method == "PUT").unwrap();
    assert_eq!(last.header("content-range"), "bytes 4-9/10");
    assert_eq!(last.body.len(), 6);
}

#[tokio::test]
async fn youtube_exige_titulo_privacidad_y_respuesta_sobre_ninos() {
    let m = serve(google(0, "")).await;
    let (p, c) = youtube_connected(&m, "yt-datos").await;
    for bad in [Content { title: " ".into(), ..c.clone() }, Content { privacy: "todos".into(), ..c.clone() }, Content { made_for_kids: None, ..c.clone() }, Content { video: None, ..c.clone() }] {
        assert!(p.publish("youtube", "v", bad, false).await.is_err());
    }
    assert_eq!(m.count("POST", "/up/videos"), 0);
}

#[tokio::test]
async fn redes_desactivadas_no_envian() {
    let m = serve(|_, _| Resp::json(500, json!({}))).await;
    let p = publisher(&m, "off");
    for n in ["x", "tiktok", "pinterest"] {
        assert!(p.publish(n, "a", Content::default(), false).await.is_err(), "{n}");
    }
    assert!(m.requests().is_empty());
}

#[test]
fn solo_abre_las_direcciones_de_las_guias() {
    assert!(guide_url("https://developers.facebook.com/tools/explorer/").is_ok());
    for bad in ["http://developers.facebook.com/", "https://evil.com/", "https://developers.facebook.com.evil.com/", "https://x@developers.facebook.com/", "file:///etc/passwd"] {
        assert!(guide_url(bad).is_err(), "{bad}");
    }
}

/// Instagram simulado: `status` es lo que responde el contenedor en cada consulta (la última se repite).
fn instagram_server(status: &'static [&'static str], publish_fails: usize) -> impl Fn(&Req, &str) -> Resp + Send + Sync + 'static {
    let (asked, published) = (AtomicUsize::new(0), AtomicUsize::new(0));
    move |r, base| {
        fb_common(r).unwrap_or_else(|| match (r.method.as_str(), r.path()) {
            ("GET", "/P1") => Resp::json(200, json!({"instagram_business_account": {"id": "IG1", "username": "marea"}})),
            ("POST", "/IG1/media") => {
                assert_eq!(r.json()["media_type"], "REELS");
                Resp::json(200, json!({"id": "C1", "uri": format!("{base}/rupload/C1")}))
            }
            ("POST", "/rupload/C1") => Resp::json(200, json!({"success": true})),
            ("GET", "/C1") => Resp::json(200, json!({"status_code": status[asked.fetch_add(1, Ordering::SeqCst).min(status.len() - 1)]})),
            ("POST", "/IG1/media_publish") => {
                if published.fetch_add(1, Ordering::SeqCst) < publish_fails { Resp::json(500, json!({})) } else { Resp::json(200, json!({"id": "M1"})) }
            }
            ("GET", "/M1") => Resp::json(200, json!({"permalink": "https://www.instagram.com/reel/abc/"})),
            _ => Resp::json(404, json!({})),
        })
    }
}

async fn instagram_connected(m: &Mock, name: &str) -> (Publisher, Content) {
    let p = publisher(m, name);
    instagram::connect(&p, TOKEN, "P1").await.unwrap();
    let c = Content { message: "reel".into(), video: Some(p.stage(vec![3; 8]).unwrap()), ..Content::default() };
    (p, c)
}

#[tokio::test]
async fn instagram_espera_el_video_y_publica_una_vez() {
    let m = serve(instagram_server(&["IN_PROGRESS", "FINISHED"], 0)).await;
    let (p, c) = instagram_connected(&m, "ig").await;
    let r = p.publish("instagram", "r", c.clone(), false).await.unwrap();
    assert_eq!(r, Outcome::Published { url: Some("https://www.instagram.com/reel/abc/".into()), already: false });
    assert!(matches!(p.publish("instagram", "r", c, false).await.unwrap(), Outcome::Published { already: true, .. }));
    assert_eq!(m.count("POST", "/IG1/media_publish"), 1);
}

#[tokio::test]
async fn instagram_tras_un_corte_pregunta_al_contenedor() {
    // El corte ocurrió al publicar, pero Instagram dice que sí salió.
    let m = serve(instagram_server(&["FINISHED", "PUBLISHED"], 1)).await;
    let (p, c) = instagram_connected(&m, "ig-salio").await;
    assert!(matches!(p.publish("instagram", "r", c.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    assert!(matches!(p.publish("instagram", "r", c, false).await.unwrap(), Outcome::Published { already: true, .. }));
    assert_eq!(m.count("POST", "/IG1/media_publish"), 1);
}

#[tokio::test]
async fn instagram_si_no_salio_reusa_el_video_subido_y_las_imagenes_van_a_mano() {
    let m = serve(instagram_server(&["FINISHED"], 1)).await;
    let (p, c) = instagram_connected(&m, "ig-reusa").await;
    assert!(matches!(p.publish("instagram", "r", c.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    assert!(matches!(p.publish("instagram", "r", c, false).await.unwrap(), Outcome::Published { already: false, .. }));
    assert_eq!(m.count("POST", "/IG1/media"), 1 + m.count("POST", "/IG1/media_publish"), "una sola subida (el prefijo cuenta también media_publish)");
    let e = p.publish("instagram", "foto", photo_content(&p, 1), false).await.unwrap_err();
    assert!(e.contains("paquete"), "{e}");
}

fn linkedin_server(post_status: u16) -> impl Fn(&Req, &str) -> Resp + Send + Sync + 'static {
    move |r, base| match (r.method.as_str(), r.path()) {
        ("GET", "/li/v2/userinfo") => Resp::json(200, json!({"sub": "abc", "name": "Dani"})),
        ("POST", "/li/rest/images") => {
            assert_eq!(r.header("x-restli-protocol-version"), "2.0.0");
            Resp::json(200, json!({"value": {"image": "urn:li:image:1", "uploadUrl": format!("{base}/li/up/1")}}))
        }
        ("POST", "/li/rest/videos") if r.query("action").as_deref() == Some("initializeUpload") => Resp::json(
            200,
            json!({"value": {"video": "urn:li:video:1", "uploadToken": "", "uploadInstructions": [
                {"uploadUrl": format!("{base}/li/up/a"), "firstByte": 0, "lastByte": 3},
                {"uploadUrl": format!("{base}/li/up/b"), "firstByte": 4, "lastByte": 5}]}}),
        ),
        ("POST", "/li/rest/videos") => {
            assert_eq!(r.json()["finalizeUploadRequest"]["uploadedPartIds"], json!(["e", "e"]));
            Resp::json(200, json!({}))
        }
        ("PUT", _) => Resp::json(201, json!({})).with("ETag", "e"),
        ("POST", "/li/rest/posts") => Resp::json(post_status, json!({})).with("x-restli-id", "urn:li:share:7"),
        _ => Resp::json(404, json!({})),
    }
}

async fn linkedin_connected(m: &Mock, name: &str) -> Publisher {
    let p = publisher(m, name);
    linkedin::connect(&p, TOKEN).await.unwrap();
    p
}

#[tokio::test]
async fn linkedin_publica_varias_imagenes_y_un_video_por_partes() {
    let m = serve(linkedin_server(201)).await;
    let p = linkedin_connected(&m, "li").await;
    let r = p.publish("linkedin", "a", photo_content(&p, 2), false).await.unwrap();
    assert_eq!(r, Outcome::Published { url: Some("https://www.linkedin.com/feed/update/urn:li:share:7/".into()), already: false });
    let video = Content { message: "v".into(), video: Some(p.stage(vec![1; 6]).unwrap()), ..Content::default() };
    assert!(matches!(p.publish("linkedin", "b", video, false).await.unwrap(), Outcome::Published { .. }));
    let sizes: Vec<usize> = m.requests().iter().filter(|r| r.method == "PUT").map(|r| r.body.len()).collect();
    assert_eq!(sizes, [10, 10, 4, 2]);
    assert_eq!(linkedin::escape("Mar (hoy) #playa a_b"), "Mar \\(hoy\\) #playa a\\_b");
}

#[tokio::test]
async fn linkedin_tras_un_corte_solo_pregunta() {
    let m = serve(linkedin_server(503)).await;
    let p = linkedin_connected(&m, "li-corte").await;
    let content = photo_content(&p, 1);
    assert!(matches!(p.publish("linkedin", "a", content.clone(), false).await.unwrap(), Outcome::Unknown { .. }));
    assert!(matches!(p.publish("linkedin", "a", content, false).await.unwrap(), Outcome::Unknown { .. }));
    assert_eq!(m.count("POST", "/li/rest/posts"), 1);
}

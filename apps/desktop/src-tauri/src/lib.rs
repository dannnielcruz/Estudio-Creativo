mod accounts;
mod agents;
mod ai;
mod cloud;
#[cfg(test)]
mod command_schema;
mod content;
mod fonts;
mod google_native;
mod external;
mod figma;
#[cfg(target_os = "macos")]
mod tablet_mac;
mod immersive;
mod ipc_body;
mod a11y;
mod links;
#[cfg(desktop)]
mod menu;
/// En Android no hay barra de menús: el comando existe (la interfaz lo invoca) y no hace nada.
#[cfg(mobile)]
mod menu {
    #[tauri::command]
    pub fn set_mode_menus() {}
}
mod oauth;
mod opener;
mod pen_net;
mod publish;
mod remote;
mod screenrec;
mod speech;
#[cfg(desktop)]
mod voice;
#[cfg(test)]
mod testmock;
mod update_prep;
mod updater;
mod android_update;
mod windows;
mod webcrash;

#[cfg(any(target_os = "macos", target_os = "android"))]
use tauri::RunEvent;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    // Instancia única: un segundo arranque (p. ej. doble clic en otro archivo) entrega sus
    // argumentos a la ventana ya abierta y termina.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let cwd = std::path::PathBuf::from(cwd);
            opener::deliver(app, opener::openable_paths(&argv, Some(&cwd)));
            opener::focus_main(app);
        }));
    }

    #[cfg(feature = "updater")]
    {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    // Barra de menús nativa: solo escritorio.
    #[cfg(desktop)]
    {
        builder = builder.menu(menu::build).on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == menu::ID_UPDATES {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move { updater::check(handle, true).await });
            } else {
                menu::emit(app, id);
            }
        });
    }

    #[cfg(target_os = "macos")]
    {
        builder = builder.on_web_content_process_terminate(webcrash::reload);
    }

    #[cfg(desktop)]
    {
        builder = builder.manage(voice::Voice::default());
        builder = builder.manage(agents::Agents::default());
    }

    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .manage(opener::Pending::default())
        .manage(update_prep::Prep::default())
        .manage(webcrash::Crashed::default())
        .manage(pen_net::PenNet::default())
        .manage(speech::Speech::default())
        .invoke_handler(tauri::generate_handler![
            menu::set_mode_menus,
            a11y::system_reduce_transparency,
            windows::open_window,
            immersive::set_immersive,
            external::external_monitor,
            pen_net::pen_net_listen,
            pen_net::pen_net_connect,
            pen_net::pen_net_send,
            pen_net::pen_net_stop,
            opener::take_pending_opens,
            webcrash::take_web_crash,
            update_prep::update_prepare_reply,
            android_update::app_update_check,
            android_update::app_update_download,
            android_update::app_update_install,
            android_update::app_update_status,
            android_update::app_update_confirm,
            android_update::app_update_browser,
            screenrec::screenrec_sources,
            screenrec::screenrec_start,
            screenrec::screenrec_status,
            screenrec::screenrec_stop,
            screenrec::screenrec_discard,
            screenrec::screenrec_read,
            fonts::system_fonts,
            fonts::font_file,
            cloud::cloud_folders,
            cloud::cloud_list,
            cloud::cloud_scan,
            cloud::project_stat,
            cloud::project_read,
            cloud::project_write,
            content::content_write,
            ipc_body::stage_begin,
            ipc_body::stage_chunk,
            ipc_body::stage_drop,
            links::link_register,
            links::link_stat,
            links::link_read,
            accounts::accounts_providers,
            accounts::accounts_list,
            accounts::account_connect,
            accounts::account_cancel_connect,
            accounts::account_disconnect,
            accounts::remote_list,
            accounts::remote_stat,
            accounts::remote_read,
            accounts::remote_write,
            ai::ai_key_set,
            ai::ai_key_has,
            ai::ai_key_clear,
            ai::ai_http,
            figma::figma_token_set,
            figma::figma_token_has,
            figma::figma_token_clear,
            figma::figma_get,
            figma::figma_image,
            #[cfg(desktop)]
            voice::voice_status,
            #[cfg(desktop)]
            voice::voice_install,
            #[cfg(desktop)]
            voice::voice_reference,
            #[cfg(desktop)]
            voice::voice_generate,
            #[cfg(desktop)]
            voice::voice_cancel,
            #[cfg(desktop)]
            voice::voice_release,
            #[cfg(desktop)]
            voice::voice_remove,
            #[cfg(desktop)]
            agents::agent_status,
            #[cfg(desktop)]
            agents::agent_enable,
            #[cfg(desktop)]
            agents::agent_pair,
            #[cfg(desktop)]
            agents::agent_revoke,
            #[cfg(desktop)]
            agents::agent_pause,
            #[cfg(desktop)]
            agents::agent_project,
            #[cfg(desktop)]
            agents::agent_forget_project,
            #[cfg(desktop)]
            agents::agent_reply,
            speech::speech_models,
            speech::speech_download,
            speech::speech_transcribe,
            speech::speech_cancel,
            speech::speech_release,
            speech::speech_delete,
            publish::publish_open,
            publish::publish_status,
            publish::publish_stage,
            publish::publish_send,
            publish::publish_facebook_pages,
            publish::publish_facebook_connect,
            publish::publish_youtube_connect,
            publish::publish_instagram_connect,
            publish::publish_linkedin_connect,
            publish::publish_cancel_connect,
            publish::publish_test,
            publish::publish_disconnect
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                use tauri::Emitter;
                let handle = app.handle().clone();
                tablet_mac::install(move |sample| {
                    let _ = handle.emit("tablet-sample", sample);
                });
            }
            // Grabar pantalla en Mac: WebKit solo deja si la app contesta a su petición (vale para todas las ventanas).
            app.manage(accounts::init(app.handle())?);
            app.manage(publish::init(app.handle())?);
            // Tras actualizar: vuelve a permitir el archivo del proyecto que estaba abierto.
            update_prep::restore_paths(app.handle());
            // Copias de archivos abiertos la vez anterior.
            #[cfg(target_os = "android")]
            let _ = opener::incoming("clean", None);
            // Windows/Linux: el archivo llega como argumento al arrancar.
            let args: Vec<String> = std::env::args().skip(1).collect();
            let cwd = std::env::current_dir().ok();
            opener::deliver(app.handle(), opener::openable_paths(&args, cwd.as_deref()));

            // Búsqueda silenciosa de actualizaciones poco después de abrir (en Android actualiza la tienda o el APK).
            #[cfg(desktop)]
            {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio_sleep(8).await;
                    updater::check(handle, false).await;
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error al iniciar Estudio Creativo");

    app.run(|_handle, _event| {
        // macOS: doble clic / "Abrir con…" llega como evento, no como argumento.
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = &_event {
            let paths: Vec<std::path::PathBuf> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .filter(|p| opener::is_supported_path(p) && p.is_file())
                .collect();
            opener::deliver(_handle, paths);
        }
        // Android: "Abrir con" y "Compartir", al arrancar o con la app ya abierta.
        #[cfg(target_os = "android")]
        if let RunEvent::Opened { urls } = &_event {
            opener::deliver_uris(_handle, urls.iter().map(|u| u.to_string()).collect());
        }
        let _ = (&_handle, &_event);
    });
}

#[cfg(desktop)]
async fn tokio_sleep(secs: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(std::time::Duration::from_secs(secs))).await;
}

#[cfg(desktop)]
mod desktop_updater;
mod loopback_redirect;
#[cfg(all(feature = "play", target_os = "android"))]
mod play_billing;
mod secure_store;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let builder = builder
        .manage(desktop_updater::UpdateSession::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            desktop_updater::update_desktop,
            desktop_updater::cancel_desktop_update,
            loopback_redirect::start_loopback_redirect,
            secure_store::secure_store_get,
            secure_store::secure_store_set,
            secure_store::secure_store_delete
        ]);
    #[cfg(target_os = "android")]
    let builder = builder.plugin(secure_store::plugin());
    #[cfg(all(feature = "play", target_os = "android"))]
    let builder = builder
        .plugin(play_billing::plugin())
        .invoke_handler(tauri::generate_handler![
            play_billing::play_offers,
            play_billing::play_purchase,
            play_billing::play_restore,
            loopback_redirect::start_loopback_redirect,
            secure_store::secure_store_get,
            secure_store::secure_store_set,
            secure_store::secure_store_delete
        ]);
    #[cfg(all(not(feature = "play"), target_os = "android"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        loopback_redirect::start_loopback_redirect,
        secure_store::secure_store_get,
        secure_store::secure_store_set,
        secure_store::secure_store_delete
    ]);

    builder
        .run(tauri::generate_context!())
        .expect("failed to run Northstar");
}

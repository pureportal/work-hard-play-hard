use pureportal_billing::DEFAULT_HUB_URL;
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_pureportal_play_billing::{
    CommandError, NativePlayResult, NativePurchaseIds, PlayBilling, PlayStoreOffer, init_for_server,
};

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    let northstar = pureportal_billing::catalog::app("northstar")
        .expect("northstar is missing from the PurePortal catalogue");
    init_for_server(
        northstar,
        option_env!("PUREPORTAL_ACCOUNT_URL").unwrap_or(DEFAULT_HUB_URL),
    )
}

#[tauri::command]
pub async fn play_offers<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Vec<PlayStoreOffer>, CommandError> {
    app.state::<PlayBilling<R>>().offers().await
}

#[tauri::command]
pub async fn play_purchase<R: Runtime>(
    app: AppHandle<R>,
    offer_id: String,
    ids: NativePurchaseIds,
) -> Result<NativePlayResult, CommandError> {
    app.state::<PlayBilling<R>>()
        .purchase_bound(&offer_id, ids)
        .await
}

#[tauri::command]
pub async fn play_restore<R: Runtime>(
    app: AppHandle<R>,
    ids: NativePurchaseIds,
) -> Result<Vec<NativePlayResult>, CommandError> {
    app.state::<PlayBilling<R>>().restore_bound(ids).await
}

#[cfg(desktop)]
mod platform {
    use keyring::{Entry, Error};
    use tauri::{AppHandle, Runtime};

    const SERVICE: &str = "io.pureportal.northstar";

    fn entry(key: &str) -> Result<Entry, String> {
        Entry::new(SERVICE, key).map_err(|error| error.to_string())
    }

    pub fn get<R: Runtime>(_app: &AppHandle<R>, key: &str) -> Result<Option<String>, String> {
        match entry(key)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    pub fn set<R: Runtime>(_app: &AppHandle<R>, key: &str, value: &str) -> Result<(), String> {
        entry(key)?
            .set_password(value)
            .map_err(|error| error.to_string())
    }

    pub fn delete<R: Runtime>(_app: &AppHandle<R>, key: &str) -> Result<(), String> {
        match entry(key)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

#[cfg(target_os = "android")]
mod platform {
    use serde::{Deserialize, Serialize};
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager, Runtime};

    pub struct AndroidKeystore<R: Runtime>(PluginHandle<R>);

    #[derive(Serialize)]
    struct Entry<'a> {
        key: &'a str,
        value: Option<&'a str>,
    }

    #[derive(Deserialize)]
    struct Stored {
        value: Option<String>,
    }

    pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("secure-store")
            .setup(|app, api| {
                let handle =
                    api.register_android_plugin("io.pureportal.northstar", "SecureStorePlugin")?;
                app.manage(AndroidKeystore(handle));
                Ok(())
            })
            .build()
    }

    fn call<R: Runtime, T: serde::de::DeserializeOwned>(
        app: &AppHandle<R>,
        command: &str,
        key: &str,
        value: Option<&str>,
    ) -> Result<T, String> {
        app.state::<AndroidKeystore<R>>()
            .0
            .run_mobile_plugin(command, Entry { key, value })
            .map_err(|error| error.to_string())
    }

    pub fn get<R: Runtime>(app: &AppHandle<R>, key: &str) -> Result<Option<String>, String> {
        call::<R, Stored>(app, "get", key, None).map(|stored| stored.value)
    }

    pub fn set<R: Runtime>(app: &AppHandle<R>, key: &str, value: &str) -> Result<(), String> {
        call::<R, serde_json::Value>(app, "set", key, Some(value)).map(|_| ())
    }

    pub fn delete<R: Runtime>(app: &AppHandle<R>, key: &str) -> Result<(), String> {
        call::<R, serde_json::Value>(app, "delete", key, None).map(|_| ())
    }
}

#[cfg(target_os = "android")]
pub use platform::plugin;

use tauri::{AppHandle, Runtime};

#[tauri::command]
pub fn secure_store_get<R: Runtime>(
    app: AppHandle<R>,
    key: String,
) -> Result<Option<String>, String> {
    platform::get(&app, &key)
}

#[tauri::command]
pub fn secure_store_set<R: Runtime>(
    app: AppHandle<R>,
    key: String,
    value: String,
) -> Result<(), String> {
    platform::set(&app, &key, &value)
}

#[tauri::command]
pub fn secure_store_delete<R: Runtime>(app: AppHandle<R>, key: String) -> Result<(), String> {
    platform::delete(&app, &key)
}

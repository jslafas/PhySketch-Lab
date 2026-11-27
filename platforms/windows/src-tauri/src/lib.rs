use std::path::Path;
use tauri::{Emitter, Manager};

#[derive(Clone, serde::Serialize)]
struct SceneFile {
    name: String,
    text: String,
}

/// The scene given on the command line, which is how the system passes a double
/// click on a .physk file. A file that cannot be read arrives empty, and the page
/// says that it is not a scene.
fn scene_in_args<I: IntoIterator<Item = String>>(args: I) -> Option<SceneFile> {
    let path = args
        .into_iter()
        .skip(1)
        .find(|arg| arg.to_lowercase().ends_with(".physk"))?;
    let name = Path::new(&path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    Some(SceneFile { name, text })
}

#[tauri::command]
fn startup_file() -> Option<SceneFile> {
    scene_in_args(std::env::args())
}

/// Asks where to save the scene and writes it. The answer is false when the
/// window closes without a choice.
#[tauri::command]
async fn save_file(window: tauri::WebviewWindow, name: String, text: String) -> Result<bool, String> {
    let file = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .set_file_name(name.as_str())
        .add_filter("PhySketch Lab", &["physk"])
        .save_file()
        .await;
    match file {
        Some(file) => std::fs::write(file.path(), text)
            .map(|_| true)
            .map_err(|err| err.to_string()),
        None => Ok(false),
    }
}

pub fn run() {
    tauri::Builder::default()
        // A second start of the program hands its scene to the window already open.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            if let Some(file) = scene_in_args(argv) {
                let _ = app.emit("open-scene", file);
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![save_file, startup_file])
        .run(tauri::generate_context!())
        .expect("error while running PhySketch Lab");
}

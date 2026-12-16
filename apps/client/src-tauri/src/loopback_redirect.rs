use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Runtime};

const CALLBACK_PATH: &str = "/callback";
const WAIT_LIMIT: Duration = Duration::from_secs(600);
const POLL_INTERVAL: Duration = Duration::from_millis(200);
const PAGE: &str =
    "<!doctype html><meta charset=\"utf-8\"><title>Northstar</title><p>Return to Northstar.</p>";

fn request_target(stream: &TcpStream) -> Option<String> {
    let mut line = String::new();
    BufReader::new(stream).read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    match (parts.next(), parts.next()) {
        (Some("GET"), Some(target)) => Some(target.to_owned()),
        _ => None,
    }
}

fn respond(mut stream: &TcpStream, status: &str, body: &str) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\ncontent-type: text/html; charset=utf-8\r\ncache-control: no-store\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
        body.len()
    );
}

fn serve<R: Runtime>(app: AppHandle<R>, listener: TcpListener) {
    let deadline = Instant::now() + WAIT_LIMIT;
    while Instant::now() < deadline {
        match listener.accept() {
            Ok((stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                match request_target(&stream) {
                    Some(target) if target.starts_with(CALLBACK_PATH) => {
                        respond(&stream, "200 OK", PAGE);
                        let _ = app.emit("oauth-redirect", target);
                        return;
                    }
                    _ => respond(&stream, "404 Not Found", ""),
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(POLL_INTERVAL)
            }
            Err(_) => return,
        }
    }
}

#[tauri::command]
pub fn start_loopback_redirect<R: Runtime>(app: AppHandle<R>) -> Result<u16, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| error.to_string())?;
    listener
        .set_nonblocking(true)
        .map_err(|error| error.to_string())?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    thread::spawn(move || serve(app, listener));
    Ok(port)
}

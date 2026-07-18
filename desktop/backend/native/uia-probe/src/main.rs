//! uia-probe — fast focused-textbox reader (Windows UI Automation, native).
//!
//! Drop-in replacement for uia-focus.ps1 (~30ms vs ~800ms PowerShell cold
//! start). Same JSON line protocol:
//!
//!   {"ok":true,"processId":123,"process":"Notepad","app":"Notepad",
//!    "controlType":"ControlType.Document","name":"...","title":"...",
//!    "rect":{"x":..,"y":..,"width":..,"height":..},"value":"...","readable":true}
//!
//! Modes:
//!   uia-probe                          one probe, one line, exit
//!   uia-probe --loop [--interval-ms N] persistent: emit only on change
//!
//! Privacy: password controls are never read — neither value NOR name (some
//! frameworks mirror textbox content into Name). Only Edit/Document/ComboBox
//! controls are treated as readable.

use serde_json::{json, Value};
use std::io::Write;
use uiautomation::controls::ControlType;
use uiautomation::patterns::{UITextPattern, UIValuePattern};
use uiautomation::UIAutomation;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};

const MAX_TEXT: i32 = 4096;
const MAX_NAME: usize = 64;

fn foreground_title() -> Option<String> {
    unsafe {
        let hwnd: HWND = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }
        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, &mut buf);
        if len > 0 {
            Some(String::from_utf16_lossy(&buf[..len as usize]))
        } else {
            None
        }
    }
}

fn process_name(pid: u32) -> Option<String> {
    unsafe {
        use windows::Win32::System::ProcessStatus::GetModuleBaseNameW;
        use windows::Win32::System::Threading::{
            OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
        };
        let handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, pid).ok()?;
        let mut buf = [0u16; 260];
        let len = GetModuleBaseNameW(handle, None, &mut buf);
        let _ = windows::Win32::Foundation::CloseHandle(handle);
        if len > 0 {
            let name = String::from_utf16_lossy(&buf[..len as usize]);
            Some(name.trim_end_matches(".exe").to_string())
        } else {
            None
        }
    }
}

fn control_type_str(ct: ControlType) -> String {
    format!("ControlType.{:?}", ct)
}

fn probe(automation: &UIAutomation) -> Value {
    let el = match automation.get_focused_element() {
        Ok(e) => e,
        Err(_) => return json!({"ok": false, "error": "no_focus"}),
    };

    let pid = el.get_process_id().unwrap_or(0) as u32;
    let proc = if pid > 0 { process_name(pid) } else { None };
    let ct = el.get_control_type().ok();
    let is_password = el.is_password().unwrap_or(false);

    let is_text_control = matches!(
        ct,
        Some(ControlType::Edit) | Some(ControlType::Document) | Some(ControlType::ComboBox)
    );

    // SECURITY: never emit Name for password controls (WinForms mirrors
    // textbox content into Name); cap length elsewhere.
    let name = if is_password {
        None
    } else {
        el.get_name().ok().map(|n| {
            if n.chars().count() > MAX_NAME {
                n.chars().take(MAX_NAME).collect()
            } else {
                n
            }
        })
    };

    let rect = el.get_bounding_rectangle().ok().map(|r| {
        json!({
            "x": r.get_left(),
            "y": r.get_top(),
            "width": r.get_right() - r.get_left(),
            "height": r.get_bottom() - r.get_top(),
        })
    });

    let mut value: Option<String> = None;
    if !is_password && is_text_control {
        // ValuePattern first (classic textboxes; skip read-only)
        if let Ok(vp) = el.get_pattern::<UIValuePattern>() {
            let readonly = vp.is_readonly().unwrap_or(false);
            if !readonly {
                if let Ok(v) = vp.get_value() {
                    if !v.trim().is_empty() {
                        value = Some(v);
                    }
                }
            }
        }
        // TextPattern fallback (Chromium / Electron / modern apps)
        if value.is_none() {
            if let Ok(tp) = el.get_pattern::<UITextPattern>() {
                if let Ok(range) = tp.get_document_range() {
                    if let Ok(t) = range.get_text(MAX_TEXT) {
                        if !t.trim().is_empty() {
                            value = Some(t);
                        }
                    }
                }
            }
        }
    }

    json!({
        "ok": true,
        "processId": pid,
        "process": proc,
        "app": proc,
        "controlType": ct.map(control_type_str),
        "name": name,
        "title": foreground_title(),
        "rect": rect,
        "value": value,
        "readable": value.is_some() && !is_password && is_text_control,
    })
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let looping = args.iter().any(|a| a == "--loop");
    let interval_ms: u64 = args
        .iter()
        .position(|a| a == "--interval-ms")
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse().ok())
        .unwrap_or(350);

    let automation = match UIAutomation::new() {
        Ok(a) => a,
        Err(_) => {
            println!("{{\"ok\":false,\"error\":\"uia_unavailable\"}}");
            return;
        }
    };

    if !looping {
        println!("{}", probe(&automation));
        return;
    }

    let stdout = std::io::stdout();
    let mut last = String::new();
    loop {
        let line = probe(&automation).to_string();
        if line != last {
            last = line.clone();
            let mut lock = stdout.lock();
            let _ = writeln!(lock, "{}", line);
            let _ = lock.flush();
        }
        std::thread::sleep(std::time::Duration::from_millis(interval_ms));
    }
}

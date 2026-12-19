//! Trusted locally linked fixtures, one player per UI thread. The response is
//! borrowed until the next call. The WebAssembly host writes UTF-8 into inbox.
use crate::Player;
use std::{
    cell::RefCell,
    ffi::{c_char, CStr, CString},
};

thread_local! {
    static PLAYER: RefCell<Option<Player>> = const { RefCell::new(None) };
    static OUT: RefCell<CString> = RefCell::default();
    static IN: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn inbox(len: usize) -> *mut u8 {
    IN.with_borrow_mut(|b| {
        b.resize(len, 0);
        b.as_mut_ptr()
    })
}

#[no_mangle]
pub unsafe extern "C" fn slice_step(t: f64, w: f64, h: f64, input: *const c_char) -> *const c_char {
    let cmd = CStr::from_ptr(input).to_str().unwrap();
    PLAYER.with_borrow_mut(|p| {
        let event = if let Some(source) = cmd.strip_prefix("load:") {
            *p = Some(Player::load(source));
            ""
        } else {
            cmd
        };
        let player = p.as_mut().expect("load first");
        // Host-local inputs. A batch supplies layout targets or live theme roles,
        // never the sampled presentation. The application sees only a clock tick.
        // A malformed edit is a no-op tick. Existing animations still advance.
        let event = if let Some(data) = event.strip_prefix("measure:") {
            if let Ok(targets) = serde_json::from_str::<Vec<(String, Option<[f64; 4]>)>>(data) {
                player.scene.measure_batch(&targets);
            }
            ""
        } else if let Some(data) = event.strip_prefix("colors:") {
            if let Ok((id, edits)) = serde_json::from_str::<(String, Vec<(String, u32)>)>(data) {
                let changes: Vec<_> = edits
                    .iter()
                    .map(|(role, color)| (role.as_str(), *color))
                    .collect();
                player.scene.update_palette(&id, &changes);
            }
            ""
        } else {
            event
        };
        let patch = player.step(t, w, h, event);
        OUT.with_borrow_mut(|out| {
            *out = CString::new(serde_json::to_vec(&patch).unwrap()).unwrap();
            out.as_ptr()
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn send(cmd: &str) {
        let input = CString::new(cmd).unwrap();
        let out = unsafe { CStr::from_ptr(slice_step(0., 880., 584., input.as_ptr())) };
        assert!(serde_json::from_slice::<serde_json::Value>(out.to_bytes()).is_ok());
    }

    #[test]
    fn host_batches_are_atomic_and_accept_escaped_names() {
        send(concat!("load:", include_str!("../../out/program.json")));
        let width = || {
            PLAYER.with_borrow(|p| {
                p.as_ref()
                    .unwrap()
                    .scene
                    .nodes()
                    .find(|n| n.id == "card")
                    .unwrap()
                    .w
            })
        };
        let original = width();
        send(r#"measure:[["card",[1,2,91,4]],["card",[0,0,-1,4]]]"#);
        send(r#"measure:[["card",[1,2,91,4]],["missing",null]]"#);
        send("measure:bad");
        assert_eq!(width(), original);
        send(r#"measure:[["card",[1,2,91,4]]]"#);
        assert_eq!(width(), 91.);
        send(r#"colors:["\u0049ris",[["br\u0061nd",42]]]"#);
        send(r#"colors:["Iris",[["brand",43],["missing",1]]]"#);
        send("colors:bad");
        PLAYER.with_borrow(|p| assert_eq!(p.as_ref().unwrap().scene.palette()["brand"], 42));
    }
}

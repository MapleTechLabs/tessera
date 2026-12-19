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
        let event = if let Some(data) = event.strip_prefix("measure:") {
            let targets: Vec<(String, Option<[f64; 4]>)> =
                serde_json::from_str(data).expect("targets");
            for (id, rect) in targets {
                assert!(player.scene.measure(&id, rect), "unknown or invalid target");
            }
            ""
        } else if let Some(data) = event.strip_prefix("colors:") {
            let (id, edits): (&str, Vec<(&str, u32)>) = serde_json::from_str(data).expect("colors");
            assert!(
                player.scene.update_palette(id, &edits),
                "unknown palette or role"
            );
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

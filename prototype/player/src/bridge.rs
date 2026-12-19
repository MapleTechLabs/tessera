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
pub unsafe extern "C" fn slice_frame(
    t: f64,
    w: f64,
    h: f64,
    input: *const c_char,
) -> *const c_char {
    let cmd = CStr::from_ptr(input).to_str().unwrap();
    PLAYER.with_borrow_mut(|p| {
        let event = if let Some(source) = cmd.strip_prefix("load:") {
            *p = Some(Player::load(source));
            ""
        } else {
            cmd
        };
        let frame = p.as_mut().expect("load first").frame(t, w, h, event);
        OUT.with_borrow_mut(|out| {
            *out = CString::new(serde_json::to_vec(&frame).unwrap()).unwrap();
            out.as_ptr()
        })
    })
}

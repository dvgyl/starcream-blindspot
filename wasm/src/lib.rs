//! Independent integer verifier. This module imports no host functions.
#![cfg_attr(target_arch = "wasm32", no_std)]

#[macro_use]
extern crate alloc;

#[cfg(target_arch = "wasm32")]
mod arena;
#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

mod integer;
mod nuisance;
mod qcd;
mod rational;
mod transport;
mod wire;

use alloc::vec::Vec;
use wire::{Node, Values};

#[cfg(target_arch = "wasm32")]
fn buffer<R>(f: impl FnOnce(&mut Vec<u8>) -> R) -> R {
    static BUFFER: arena::Local<Vec<u8>> = arena::Local::new(Vec::new());
    // SAFETY: Each export uses the buffer once. No export calls another.
    unsafe { BUFFER.with(f) }
}

#[cfg(not(target_arch = "wasm32"))]
fn buffer<R>(f: impl FnOnce(&mut Vec<u8>) -> R) -> R {
    thread_local! { static BUFFER: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) }; }
    BUFFER.with_borrow_mut(f)
}

/// Reserve the input. The host writes exactly len bytes before it calls check.
#[unsafe(no_mangle)]
pub extern "C" fn prepare(len: usize) -> *mut u8 {
    buffer(|b| {
        b.resize(len, 0);
        b.as_mut_ptr()
    })
}

/// Replace the input with canonical JSON and return its length.
#[unsafe(no_mangle)]
pub extern "C" fn check() -> usize {
    buffer(|b| {
        let [kind, payload] = Node(b).pair();
        let mut values = Values::default();
        let verdict = match kind.text() {
            "transport" => transport::run(payload, &mut values),
            "pulsar-common-cut" => transport::common(payload, &mut values),
            "pulsar-cut" => transport::stored(payload, &mut values),
            "qcd-bracket" => qcd::run(payload, &mut values),
            "cosmo-nuisance" => nuisance::run(payload, &mut values),
            _ => unreachable!(),
        };
        *b = values.json(kind.text(), verdict);
        b.len()
    })
}

/// This pointer stays valid until the next prepare call.
#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const u8 {
    buffer(|b| b.as_ptr())
}

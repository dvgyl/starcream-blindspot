//! One pool per single-threaded WebAssembly instance. A power-of-two free
//! list reuses arithmetic scratch space between branch-and-bound boxes.
use core::{
    alloc::{GlobalAlloc, Layout},
    arch::wasm32,
    cell::UnsafeCell,
    ptr,
};

pub struct Local<T>(UnsafeCell<T>);

// SAFETY: The module has no imports, shared memory or threads. An export
// runs to completion before another call can enter the same instance.
#[cfg(target_feature = "atomics")]
compile_error!("The verifier requires unshared memory");
unsafe impl<T> Sync for Local<T> {}

impl<T> Local<T> {
    pub const fn new(value: T) -> Self {
        Self(UnsafeCell::new(value))
    }

    /// The caller must prevent nested access to this specific object.
    pub unsafe fn with<R>(&self, f: impl FnOnce(&mut T) -> R) -> R {
        unsafe { f(&mut *self.0.get()) }
    }
}

struct Pool {
    end: usize,
    free: [usize; 32],
}

#[global_allocator]
static MEMORY: Local<Pool> = Local::new(Pool {
    end: 0,
    free: [0; 32],
});

fn size(layout: Layout) -> usize {
    layout
        .size()
        .max(layout.align())
        .max(size_of::<usize>())
        .next_power_of_two()
}

// SAFETY: Each live block owns its entire size class and has the alignment
// of that class. Free blocks store the next free address in their first word.
// Neither allocator method allocates or calls host code.
unsafe impl GlobalAlloc for Local<Pool> {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let size = size(layout);
        let pool = unsafe { &mut *self.0.get() };
        let head = &mut pool.free[size.trailing_zeros() as usize];
        if *head != 0 {
            let block = *head as *mut usize;
            *head = unsafe { block.read() };
            return block.cast();
        }
        const PAGE: usize = 65536;
        // Start after the stack and static data that the linker reserved.
        if pool.end == 0 {
            pool.end = wasm32::memory_size(0) * PAGE;
        }
        let Some(aligned) = pool.end.checked_next_multiple_of(size) else {
            return ptr::null_mut();
        };
        let Some(end) = aligned.checked_add(size) else {
            return ptr::null_mut();
        };
        let pages = end.div_ceil(PAGE);
        let current = wasm32::memory_size(0);
        if pages > current && wasm32::memory_grow(0, pages - current) == usize::MAX {
            return ptr::null_mut();
        }
        pool.end = end;
        aligned as *mut u8
    }

    unsafe fn dealloc(&self, block: *mut u8, layout: Layout) {
        let pool = unsafe { &mut *self.0.get() };
        let head = &mut pool.free[size(layout).trailing_zeros() as usize];
        unsafe { block.cast::<usize>().write(*head) };
        *head = block as usize;
    }
}

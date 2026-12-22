//! Serialize Windows plugin initialization until its single-instance receiver exists.
use std::io;
use windows_sys::Win32::{
    Foundation::{CloseHandle, WAIT_ABANDONED, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::Threading::{CreateMutexW, ReleaseMutex, WaitForSingleObject},
};

pub struct StartupGate(usize);

impl StartupGate {
    pub fn acquire() -> io::Result<Self> {
        Self::named("Local\\com.moodflow.hub-startup-v1")
    }

    fn named(name: &str) -> io::Result<Self> {
        let name = name.encode_utf16().chain([0]).collect::<Vec<_>>();
        let handle = unsafe { CreateMutexW(std::ptr::null(), 0, name.as_ptr()) };
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        let result = unsafe { WaitForSingleObject(handle, 30_000) };
        if matches!(result, WAIT_OBJECT_0 | WAIT_ABANDONED) {
            return Ok(Self(handle as usize));
        }
        let error = if result == WAIT_TIMEOUT {
            io::Error::new(io::ErrorKind::TimedOut, "Hub startup mutex")
        } else {
            io::Error::last_os_error()
        };
        unsafe { CloseHandle(handle) };
        Err(error)
    }
}

impl Drop for StartupGate {
    fn drop(&mut self) {
        // Acquired and released on the main thread during Tauri build/setup.
        unsafe {
            ReleaseMutex(self.0 as _);
            CloseHandle(self.0 as _);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn concurrent_start_waits_until_receiver_initialization_finishes() {
        let name = format!("Local\\MoodflowStartupTest-{}", uuid::Uuid::new_v4());
        let first = StartupGate::named(&name).unwrap();
        let (sender, receiver) = mpsc::channel();
        let second = std::thread::spawn(move || {
            let _guard = StartupGate::named(&name).unwrap();
            sender.send(()).unwrap();
        });
        assert!(receiver.recv_timeout(Duration::from_millis(100)).is_err());
        drop(first);
        receiver.recv_timeout(Duration::from_secs(2)).unwrap();
        second.join().unwrap();
    }
}

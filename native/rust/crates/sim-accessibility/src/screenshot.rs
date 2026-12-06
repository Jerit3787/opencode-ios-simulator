//! `simctl io screenshot` plus PNG validation and the output-path allowlist.

use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::display::DisplayContext;
use crate::error::AxError;

const MAX_SCREENSHOT_BYTES: u64 = 64 * 1024 * 1024;
const SIMCTL_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PngInfo {
    pub width: u32,
    pub height: u32,
}

pub fn read_png_info(path: &Path) -> Result<PngInfo, AxError> {
    let mut file = File::open(path)
        .map_err(|error| AxError::internal(format!("couldn't open {}: {error}", path.display())))?;
    let metadata = file
        .metadata()
        .map_err(|error| AxError::internal(format!("couldn't stat {}: {error}", path.display())))?;
    if metadata.len() > MAX_SCREENSHOT_BYTES {
        return Err(AxError::response_too_large(format!(
            "screenshot is {} bytes; the maximum is {MAX_SCREENSHOT_BYTES}.",
            metadata.len()
        )));
    }
    let mut header = [0_u8; 33];
    file.read_exact(&mut header)
        .map_err(|error| AxError::internal(format!("screenshot is too short: {error}")))?;
    if &header[..8] != b"\x89PNG\r\n\x1a\n" {
        return Err(AxError::internal("screenshot isn't a PNG (bad signature)"));
    }
    if &header[12..16] != b"IHDR" {
        return Err(AxError::internal(
            "screenshot PNG is missing the IHDR chunk",
        ));
    }
    let width = u32::from_be_bytes(header[16..20].try_into().unwrap_or_default());
    let height = u32::from_be_bytes(header[20..24].try_into().unwrap_or_default());
    if width == 0 || height == 0 || width > 20_000 || height > 20_000 {
        return Err(AxError::internal(format!(
            "screenshot PNG has invalid dimensions {width}x{height}"
        )));
    }
    Ok(PngInfo { width, height })
}

pub fn sha256_file(path: &Path) -> Result<String, AxError> {
    let mut file = File::open(path)
        .map_err(|error| AxError::internal(format!("couldn't open {}: {error}", path.display())))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file
            .read(&mut buffer)
            .map_err(|error| AxError::internal(format!("couldn't read the screenshot: {error}")))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

/// The helper's own directory is a convenience output root, but only when it
/// is under the user's home or the temp directory. Without this check, running
/// the helper from `/` would make every absolute path "inside" the cwd root
/// and defeat the allowlist.
fn current_dir_is_allowed(current: &Path, home: Option<&Path>, temp: Option<&Path>) -> bool {
    home.is_some_and(|home| current.starts_with(home))
        || temp.is_some_and(|temp| current.starts_with(temp))
        || current.starts_with("/tmp")
        || current.starts_with("/private/tmp")
}

fn allowed_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Some(home) = std::env::var_os("HOME") {
        let home = PathBuf::from(home);
        roots.push(home.join("Desktop"));
        roots.push(home.join("Documents"));
        roots.push(home.join("Downloads"));
    }
    roots.push(std::env::temp_dir());
    roots.push(PathBuf::from("/tmp"));
    roots.push(PathBuf::from("/private/tmp"));
    if let Ok(current) = std::env::current_dir() {
        let current = fs::canonicalize(&current).unwrap_or(current);
        let home = std::env::var_os("HOME").and_then(|home| fs::canonicalize(home).ok());
        let temp = fs::canonicalize(std::env::temp_dir()).ok();
        if current_dir_is_allowed(&current, home.as_deref(), temp.as_deref()) {
            roots.push(current);
        }
    }
    roots
        .into_iter()
        .filter_map(|root| fs::canonicalize(root).ok())
        .collect()
}

/// Resolve a requested screenshot path without allowing `..` traversal or a
/// symlink to escape the allowlist. Missing parents are created only when the
/// nearest existing ancestor is allowed.
pub fn resolve_output(path: &str) -> Result<PathBuf, AxError> {
    if path.trim().is_empty() {
        return Err(AxError::protocol(
            "screenshot needs a non-empty --output path",
        ));
    }
    let requested = PathBuf::from(path);
    if requested
        .components()
        .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(AxError::protocol(
            "screenshot paths may not contain a parent-directory component",
        ));
    }
    let absolute = if requested.is_absolute() {
        requested
    } else {
        std::env::current_dir()
            .map_err(|error| AxError::internal(format!("couldn't resolve the cwd: {error}")))?
            .join(requested)
    };

    let roots = allowed_roots();
    let check = |candidate: &Path| -> Result<(), AxError> {
        let canonical = fs::canonicalize(candidate).map_err(|error| {
            AxError::protocol(format!(
                "couldn't resolve screenshot path {}: {error}",
                candidate.display()
            ))
        })?;
        if roots.iter().any(|root| canonical.starts_with(root)) {
            Ok(())
        } else {
            Err(AxError::protocol(format!(
                "screenshot path {} isn't in the allowlist (temp, Desktop, Documents, Downloads, cwd)",
                canonical.display()
            )))
        }
    };

    if fs::symlink_metadata(&absolute)
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err(AxError::protocol(
            "screenshot output may not be a symbolic link",
        ));
    }

    if absolute.exists() {
        if absolute.is_dir() {
            return Err(AxError::protocol("screenshot output is a directory"));
        }
        check(&absolute)?;
        return Ok(absolute);
    }

    let mut ancestor = absolute.as_path();
    while !ancestor.exists() {
        ancestor = ancestor.parent().ok_or_else(|| {
            AxError::protocol("screenshot output has no existing ancestor directory")
        })?;
    }
    check(ancestor)?;
    if let Some(parent) = absolute.parent() {
        fs::create_dir_all(parent).map_err(|error| {
            AxError::internal(format!(
                "couldn't create screenshot directory {}: {error}",
                parent.display()
            ))
        })?;
    }
    Ok(absolute)
}

/// Run `xcrun simctl io <udid> screenshot --type=png --mask=black <path>`.
pub fn capture(udid: &str, output: &Path, display: &DisplayContext) -> Result<Value, AxError> {
    let mut child = Command::new("/usr/bin/xcrun")
        .args([
            "simctl",
            "io",
            udid,
            "screenshot",
            "--type=png",
            "--mask=black",
        ])
        .arg(output)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| AxError::internal(format!("couldn't run simctl: {error}")))?;

    let deadline = Instant::now() + SIMCTL_TIMEOUT;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => sleep(Duration::from_millis(50)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(AxError::timeout("simctl screenshot timed out after 30s"));
            }
            Err(error) => {
                let _ = child.kill();
                return Err(AxError::internal(format!(
                    "simctl screenshot failed: {error}"
                )));
            }
        }
    }

    let output_result = child
        .wait_with_output()
        .map_err(|error| AxError::internal(format!("couldn't collect simctl output: {error}")))?;
    if !output_result.status.success() {
        return Err(AxError::internal(format!(
            "simctl screenshot failed: {}",
            String::from_utf8_lossy(&output_result.stderr).trim()
        )));
    }

    let info = read_png_info(output)?;
    let expected_width = display.logical_width * display.scale;
    let expected_height = display.logical_height * display.scale;
    let (expected_width, expected_height) = match display.rotation_degrees {
        90 | 270 => (expected_height, expected_width),
        _ => (expected_width, expected_height),
    };
    if (f64::from(info.width) - expected_width).abs() > 1.0
        || (f64::from(info.height) - expected_height).abs() > 1.0
    {
        return Err(AxError::internal(format!(
            "screenshot dimensions {}x{} don't match the display {}x{}",
            info.width,
            info.height,
            expected_width.round(),
            expected_height.round()
        )));
    }
    let sha256 = sha256_file(output)?;
    Ok(json!({
        "path": output.to_string_lossy(),
        "pixelWidth": info.width,
        "pixelHeight": info.height,
        "sha256": sha256,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_test_png(path: &Path, width: u32, height: u32) {
        let mut bytes = Vec::new();
        bytes.extend_from_slice(b"\x89PNG\r\n\x1a\n");
        bytes.extend_from_slice(&13_u32.to_be_bytes());
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&width.to_be_bytes());
        bytes.extend_from_slice(&height.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0]);
        bytes.extend_from_slice(&[0, 0, 0, 0]);
        fs::write(path, bytes).unwrap();
    }

    #[test]
    fn png_dimensions_are_read_from_ihdr() {
        let dir = std::env::temp_dir().join(format!("ax-png-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("shot.png");
        write_test_png(&path, 1206, 2622);
        assert_eq!(
            read_png_info(&path).unwrap(),
            PngInfo {
                width: 1206,
                height: 2622
            }
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_non_png_is_rejected() {
        let dir = std::env::temp_dir().join(format!("ax-png-bad-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("shot.png");
        fs::write(&path, b"not a png").unwrap();
        assert!(read_png_info(&path).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn output_paths_cannot_escape_the_allowlist() {
        assert!(resolve_output("/tmp/ax-shot.png").is_ok());
        assert!(resolve_output("/tmp/../etc/passwd").is_err());
        assert!(resolve_output("relative-shot.png").is_ok());
    }

    #[test]
    fn the_cwd_root_is_only_allowed_under_home_or_temp() {
        assert!(current_dir_is_allowed(
            Path::new("/Users/a/project"),
            Some(Path::new("/Users/a")),
            None
        ));
        assert!(current_dir_is_allowed(
            Path::new("/private/var/folders/x"),
            None,
            Some(Path::new("/private/var/folders"))
        ));
        assert!(!current_dir_is_allowed(
            Path::new("/"),
            Some(Path::new("/Users/a")),
            None
        ));
        assert!(!current_dir_is_allowed(
            Path::new("/etc"),
            Some(Path::new("/Users/a")),
            Some(Path::new("/private/tmp"))
        ));
        assert!(current_dir_is_allowed(Path::new("/tmp/x"), None, None));
    }

    #[test]
    fn a_symlink_output_is_rejected() {
        let dir = std::env::temp_dir().join(format!("ax-symlink-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("shot.png");
        let _ = fs::remove_file(&path);
        std::os::unix::fs::symlink("/etc/passwd", &path).unwrap();
        assert_eq!(
            resolve_output(path.to_str().unwrap()).unwrap_err().code,
            "protocolError"
        );
        let _ = fs::remove_dir_all(dir);
    }
}

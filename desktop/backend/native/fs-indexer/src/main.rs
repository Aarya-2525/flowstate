//! fs-indexer — fast folder scanner + multi-format text extractor for FlowState.
//!
//! Modes:
//!   fs-indexer <folder>...                walk + parse everything (parallel)
//!   fs-indexer --meta-only <folder>...    walk, metadata only (fast diff pass)
//!   fs-indexer --parse <file>...          parse exactly these files (parallel)
//!
//! One JSON line per file:
//!   {"path": "...", "mtime": 1720000000.5, "size": 1234, "chunks": ["...", ...]}
//!
//! Formats parsed natively (all cores via rayon):
//!   .txt .md          — plain read
//!   .pdf              — pdf-extract (panic-guarded)
//!   .docx             — ZIP: word/document.xml, tags stripped
//!   .pptx             — ZIP: ppt/slides/slide*.xml, tags stripped
//!   .xlsx             — ZIP: xl/sharedStrings.xml, tags stripped
//!   .html .htm        — script/style removed, tags stripped
//! Parse failure or empty text → "chunks": null (Python side decides).

use rayon::prelude::*;
use serde::Serialize;
use std::fs;
use std::io::{self, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

const MAX_DEPTH: usize = 6;
const MAX_FILE_BYTES: u64 = 20 * 1024 * 1024;
const CHUNK_SIZE: usize = 900;
const CHUNK_OVERLAP: usize = 150;
const MAX_CHUNKS_PER_FILE: usize = 120;
const MAX_TEXT_BYTES: usize = 2 * 1024 * 1024; // stop extracting past ~2MB of text
const SKIP_DIRS: &[&str] = &[
    "node_modules", "venv", ".venv", "__pycache__", ".git", "dist", "build",
    "chroma_data", "target", ".idea", ".vscode",
];
const EXTS: &[&str] = &["txt", "md", "pdf", "docx", "pptx", "xlsx", "html", "htm"];

#[derive(Serialize)]
struct FileEntry {
    path: String,
    mtime: f64,
    size: u64,
    chunks: Option<Vec<String>>,
}

fn is_skipped_dir(entry: &walkdir::DirEntry) -> bool {
    entry.file_type().is_dir()
        && entry
            .file_name()
            .to_str()
            .map(|n| n.starts_with('.') || SKIP_DIRS.contains(&n))
            .unwrap_or(false)
}

fn ext_of(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default()
}

// ── Text extraction ──────────────────────────────────────────────────────────

/// Strip XML/HTML tags; tag boundaries become spaces so words don't glue.
fn strip_tags(src: &str, out: &mut String) {
    let mut in_tag = false;
    for c in src.chars() {
        if out.len() >= MAX_TEXT_BYTES {
            return;
        }
        match c {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
}

/// Remove <script>/<style> blocks (case-insensitive), then strip tags.
fn html_to_text(src: &str) -> String {
    let lower = src.to_ascii_lowercase();
    let mut keep = String::with_capacity(src.len());
    let mut pos = 0usize;
    while pos < src.len() {
        let script = lower[pos..].find("<script").map(|i| (i, "</script>"));
        let style = lower[pos..].find("<style").map(|i| (i, "</style>"));
        let next = match (script, style) {
            (Some(a), Some(b)) => Some(if a.0 <= b.0 { a } else { b }),
            (a, b) => a.or(b),
        };
        match next {
            Some((rel_start, end_tag)) => {
                let start = pos + rel_start;
                keep.push_str(&src[pos..start]);
                match lower[start..].find(end_tag) {
                    Some(rel_end) => pos = start + rel_end + end_tag.len(),
                    None => break, // unterminated block — drop the rest
                }
            }
            None => {
                keep.push_str(&src[pos..]);
                break;
            }
        }
    }
    let mut out = String::with_capacity(keep.len() / 2);
    strip_tags(&keep, &mut out);
    out
}

/// Read one entry from a ZIP (OOXML) archive as a string, if present.
fn zip_entry_text(archive: &mut zip::ZipArchive<fs::File>, name: &str) -> Option<String> {
    let mut entry = archive.by_name(name).ok()?;
    let mut s = String::new();
    entry.read_to_string(&mut s).ok()?;
    Some(s)
}

fn ooxml_to_text(path: &Path, ext: &str) -> Option<String> {
    let file = fs::File::open(path).ok()?;
    let mut archive = zip::ZipArchive::new(file).ok()?;
    let mut xml_parts: Vec<String> = Vec::new();

    match ext {
        "docx" => {
            if let Some(x) = zip_entry_text(&mut archive, "word/document.xml") {
                xml_parts.push(x);
            }
        }
        "xlsx" => {
            if let Some(x) = zip_entry_text(&mut archive, "xl/sharedStrings.xml") {
                xml_parts.push(x);
            }
        }
        "pptx" => {
            // Slide entries: ppt/slides/slide1.xml, slide2.xml, ...
            let names: Vec<String> = (0..archive.len())
                .filter_map(|i| archive.by_index(i).ok().map(|f| f.name().to_string()))
                .filter(|n| n.starts_with("ppt/slides/slide") && n.ends_with(".xml"))
                .collect();
            for n in names {
                if let Some(x) = zip_entry_text(&mut archive, &n) {
                    xml_parts.push(x);
                    if xml_parts.iter().map(|s| s.len()).sum::<usize>() > MAX_TEXT_BYTES {
                        break;
                    }
                }
            }
        }
        _ => return None,
    }

    if xml_parts.is_empty() {
        return None;
    }
    let mut out = String::new();
    for x in &xml_parts {
        strip_tags(x, &mut out);
        out.push('\n');
        if out.len() >= MAX_TEXT_BYTES {
            break;
        }
    }
    Some(out)
}

fn extract_text(path: &Path, ext: &str) -> Option<String> {
    match ext {
        "txt" | "md" => {
            let bytes = fs::read(path).ok()?;
            Some(String::from_utf8_lossy(&bytes).into_owned())
        }
        "pdf" => {
            let p = path.to_path_buf();
            match std::panic::catch_unwind(|| pdf_extract::extract_text(&p)) {
                Ok(Ok(text)) if text.trim().len() > 50 => Some(text),
                _ => None, // scanned/malformed — Python fallback
            }
        }
        "docx" | "xlsx" | "pptx" => {
            let p = path.to_path_buf();
            let e = ext.to_string();
            std::panic::catch_unwind(move || ooxml_to_text(&p, &e)).ok().flatten()
        }
        "html" | "htm" => {
            let bytes = fs::read(path).ok()?;
            let src = String::from_utf8_lossy(&bytes);
            let text = html_to_text(&src);
            if text.trim().len() > 20 { Some(text) } else { None }
        }
        _ => None,
    }
}

// ── Chunking (mirrors Python indexer._chunk) ─────────────────────────────────

fn chunk_text(text: &str) -> Vec<String> {
    let text = text.trim();
    if text.is_empty() {
        return Vec::new();
    }
    let len = text.len();
    let mut chunks = Vec::new();
    let mut start = 0usize;

    while start < len && chunks.len() < MAX_CHUNKS_PER_FILE {
        let mut end = (start + CHUNK_SIZE).min(len);
        while end < len && !text.is_char_boundary(end) {
            end += 1;
        }
        if end < len {
            let mut half = (start + CHUNK_SIZE / 2).min(end);
            while half > start && !text.is_char_boundary(half) {
                half -= 1;
            }
            let window = &text[half..end];
            for sep in ["\n\n", ". ", " "] {
                if let Some(pos) = window.rfind(sep) {
                    end = half + pos + sep.len();
                    break;
                }
            }
        }
        let piece = text[start..end].trim();
        if !piece.is_empty() {
            chunks.push(piece.to_string());
        }
        if end >= len {
            break;
        }
        let mut next = end.saturating_sub(CHUNK_OVERLAP);
        if next <= start {
            next = end;
        }
        while next < len && !text.is_char_boundary(next) {
            next += 1;
        }
        start = next;
    }
    chunks
}

// ── Entry building ───────────────────────────────────────────────────────────

fn build_entry(path: &Path, parse: bool) -> Option<FileEntry> {
    let ext = ext_of(path);
    if !EXTS.contains(&ext.as_str()) {
        return None;
    }
    let meta = fs::metadata(path).ok()?;
    if meta.len() > MAX_FILE_BYTES {
        return None;
    }
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);

    let chunks = if parse {
        extract_text(path, &ext).map(|t| chunk_text(&t)).filter(|c| !c.is_empty())
    } else {
        None
    };

    // In parse mode, unparseable files still get emitted with chunks: null
    // so Python knows to try its own parsers.
    Some(FileEntry {
        path: path.to_string_lossy().into_owned(),
        mtime,
        size: meta.len(),
        chunks,
    })
}

fn collect_paths(folders: &[String]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for folder in folders {
        let walker = WalkDir::new(folder)
            .max_depth(MAX_DEPTH)
            .into_iter()
            .filter_entry(|e| !is_skipped_dir(e));
        for entry in walker.flatten() {
            if entry.file_type().is_file() {
                out.push(entry.into_path());
            }
        }
    }
    out
}

fn emit_parallel(paths: Vec<PathBuf>, parse: bool) {
    // Parse on all cores; serialize per-file JSON in workers, print at the end.
    let lines: Vec<String> = paths
        .par_iter()
        .filter_map(|p| build_entry(p, parse))
        .filter_map(|e| serde_json::to_string(&e).ok())
        .collect();

    let stdout = io::stdout();
    let mut out = BufWriter::new(stdout.lock());
    for l in lines {
        let _ = out.write_all(l.as_bytes());
        let _ = out.write_all(b"\n");
    }
    let _ = out.flush();
}

fn main() {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let mut meta_only = false;
    let mut parse_files = false;
    if let Some(first) = args.first() {
        if first == "--meta-only" {
            meta_only = true;
            args.remove(0);
        } else if first == "--parse" {
            parse_files = true;
            args.remove(0);
        }
    }
    if args.is_empty() {
        eprintln!("usage: fs-indexer [--meta-only|--parse] <path> [<path>...]");
        std::process::exit(2);
    }

    if parse_files {
        let paths: Vec<PathBuf> = args.iter().map(PathBuf::from).collect();
        emit_parallel(paths, true);
        return;
    }

    let paths = collect_paths(&args);
    emit_parallel(paths, !meta_only);
}

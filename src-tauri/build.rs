use std::{fs, path::PathBuf};

const ICON_ICO_HEX: &str = "0000010001002020000001002000870000001600000089504e470d0a1a0a0000000d4948445200000020000000200806000000737a7af40000004e4944415478da63101351fa3f909861d40184144836bda6088f3a806a0ee010d320098f3a60d401a30e1875c0a803461d30ea8051078c3a60f83960d0b58a9f7dfd8f82479e03e81605c3be730a0033cb1cdbdfcc0e6d0000000049454e44ae426082";

fn main() {
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let icons_dir = manifest_dir.join("icons");
    fs::create_dir_all(&icons_dir).expect("create Tauri icons directory");

    let icon_bytes: Vec<u8> = ICON_ICO_HEX
        .as_bytes()
        .chunks_exact(2)
        .map(|pair| {
            let hex = std::str::from_utf8(pair).expect("icon hex must be UTF-8");
            u8::from_str_radix(hex, 16).expect("icon hex must be valid")
        })
        .collect();

    fs::write(icons_dir.join("icon.ico"), icon_bytes).expect("write generated Windows icon");
    println!("cargo:rerun-if-changed=build.rs");
    tauri_build::build()
}

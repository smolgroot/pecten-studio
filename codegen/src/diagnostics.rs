//! The build's problems in a form tools can read: which document each is in and, where
//! it is known, the spot. Written to [`PATH`] in the game folder, where the studio reads
//! them into its Problems panel.
use std::{collections::BTreeMap, fs, path::Path, time::UNIX_EPOCH};

use serde_json::{Value, json};

use crate::{Error, Options, Report};

/// The diagnostics file, from the game folder. It is under `target/`, which is build output.
pub const PATH: &str = "target/pecten-studio/diagnostics.json";

/// Where in a document, or in the image it names, a problem is.
#[derive(Debug, Default, Clone)]
pub(crate) struct Spot {
    /// The image the problem is in, from the game folder.
    asset: Option<String>,
    /// A tile of an image or tileset, numbered row by row.
    tile: Option<u32>,
    /// A pixel of the image: the top-left one of `tile` when that is set.
    pixel: Option<(u32, u32)>,
    /// A room's cell: layer, column, row.
    cell: Option<(usize, u32, u32)>,
    /// A room's entity, by its place in the list.
    entity: Option<usize>,
}

impl Spot {
    /// A whole image.
    pub fn image(asset: &str) -> Self {
        Self { asset: Some(asset.into()), ..Self::default() }
    }

    /// A tile of an image that is `width` pixels wide.
    pub fn tile(asset: &str, tile: u32, width: u32) -> Self {
        let cols = (width / crate::image::TILE).max(1);
        Self { tile: Some(tile), pixel: Some((tile % cols * crate::image::TILE, tile / cols * crate::image::TILE)), ..Self::image(asset) }
    }

    /// A pixel of an image.
    pub fn pixel(asset: &str, x: u32, y: u32) -> Self {
        Self { pixel: Some((x, y)), ..Self::image(asset) }
    }

    /// A cell of a room's tile layer.
    pub fn cell(layer: usize, x: u32, y: u32) -> Self {
        Self { cell: Some((layer, x, y)), ..Self::default() }
    }

    /// A room's entity.
    pub fn entity(index: usize) -> Self {
        Self { entity: Some(index), ..Self::default() }
    }

    fn json(&self) -> Value {
        let mut out = serde_json::Map::new();
        if let Some(asset) = &self.asset {
            out.insert("asset".into(), json!(asset));
        }
        if let Some(tile) = self.tile {
            out.insert("tile".into(), json!(tile));
        }
        if let Some((x, y)) = self.pixel {
            out.insert("pixel".into(), json!({ "x": x, "y": y }));
        }
        if let Some((layer, x, y)) = self.cell {
            out.insert("cell".into(), json!({ "layer": layer, "x": x, "y": y }));
        }
        if let Some(entity) = self.entity {
            out.insert("entity".into(), json!(entity));
        }
        out.into()
    }
}

/// The spots of the problems that have one, by their place in the list of problems.
#[derive(Debug, Default)]
pub(crate) struct Places(BTreeMap<usize, Spot>);

impl Places {
    /// Adds a problem with its spot.
    pub fn push(&mut self, problems: &mut Vec<String>, line: String, spot: Spot) {
        self.0.insert(problems.len(), spot);
        problems.push(line);
    }

    /// Gives `spot` to every problem added since there were `from` of them.
    pub fn spot_added_since(&mut self, from: usize, problems: &[String], spot: Spot) {
        for index in from..problems.len() {
            self.0.insert(index, spot.clone());
        }
    }
}

/// The crate's files and folders a build compiles, besides the studio's documents.
const CRATE_FILES: [&str; 5] = ["Cargo.toml", "Cargo.lock", "build.rs", "rust-toolchain.toml", "rust-toolchain"];
const CRATE_FOLDERS: [&str; 2] = ["src", ".cargo"];
/// The keys under which documents name pictures and sounds.
const ASSET_KEYS: [&str; 4] = ["image", "palette", "file", "soundfont"];

/// Every input of a build with its modification time in milliseconds: the crate's files,
/// the studio's documents and the files they name. The studio lists the same ones
/// (`server/src/diagnostics.ts`); any difference means the problems may no longer hold.
fn inputs(project: &Path) -> BTreeMap<String, u64> {
    let mut found = BTreeMap::new();
    for folder in CRATE_FOLDERS {
        walk(project, folder, &mut |rel| add(project, rel, &mut found));
    }
    for name in CRATE_FILES {
        add(project, name, &mut found);
    }
    let mut documents = Vec::new();
    walk(project, "studio", &mut |rel| {
        // The build writes the behaviours file itself, from `src/`.
        if rel.ends_with(".json") && rel != "studio/behaviours.json" {
            documents.push(rel.to_string());
        }
    });
    for rel in documents {
        add(project, &rel, &mut found);
        if let Some(document) = fs::read_to_string(project.join(&rel)).ok().and_then(|text| serde_json::from_str(&text).ok()) {
            named(&document, &mut |asset| add(project, asset, &mut found));
        }
    }
    found
}

fn add(project: &Path, rel: &str, found: &mut BTreeMap<String, u64>) {
    let Ok(info) = fs::metadata(project.join(rel)) else { return };
    let time = info.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok());
    if let (true, Some(time)) = (info.is_file(), time) {
        found.insert(rel.to_string(), time.as_millis() as u64);
    }
}

fn walk(project: &Path, rel: &str, each: &mut dyn FnMut(&str)) {
    let Ok(entries) = fs::read_dir(project.join(rel)) else { return };
    for entry in entries.flatten() {
        let child = format!("{rel}/{}", entry.file_name().to_string_lossy());
        match entry.file_type() {
            Ok(kind) if kind.is_dir() => walk(project, &child, each),
            Ok(kind) if kind.is_file() => each(&child),
            _ => {}
        }
    }
}

/// Calls `each` with every file a document names.
fn named(value: &Value, each: &mut dyn FnMut(&str)) {
    match value {
        Value::Object(map) => {
            for (key, value) in map {
                match value.as_str() {
                    Some(path) if ASSET_KEYS.contains(&key.as_str()) => each(path),
                    _ => named(value, each),
                }
            }
        }
        Value::Array(items) => items.iter().for_each(|item| named(item, each)),
        _ => {}
    }
}

/// [`crate::generate`], with its problems also written to [`PATH`]: an empty list when
/// there are none. A file that cannot be written is a build warning, not a failure.
pub fn generate_reporting(options: &Options) -> Result<Report, Error> {
    let mut places = Places::default();
    // Taken before anything is read: an edit made while the build runs is then a change after it.
    let inputs = inputs(&options.project);
    let result = crate::convert(options, &mut places);
    let problems = result.as_ref().err().map_or(&[][..], |error| &error.0);
    let path = options.project.join(PATH);
    let written =
        fs::create_dir_all(path.parent().unwrap_or(&options.project)).and_then(|()| fs::write(&path, file(&options.project, problems, &places, &inputs)));
    if let Err(error) = written {
        println!("cargo:warning={}: {error}", path.display());
    }
    result
}

/// The file's text. Each problem is `<document>: <message>`.
fn file(project: &Path, problems: &[String], places: &Places, inputs: &BTreeMap<String, u64>) -> String {
    let root = format!("{}/", project.display());
    let diagnostics: Vec<Value> = problems
        .iter()
        .enumerate()
        .map(|(index, line)| {
            // A document that does not parse is named by its full path.
            let line = line.strip_prefix(&root).unwrap_or(line);
            let (file, message) = line.split_once(": ").unwrap_or(("", line));
            let mut out = json!({ "file": file, "message": message });
            if let Some(spot) = places.0.get(&index) {
                out["at"] = spot.json();
            }
            out
        })
        .collect();
    format!("{:#}\n", json!({ "version": 1, "inputs": inputs, "diagnostics": diagnostics }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap().map(Result::unwrap) {
            if entry.file_type().unwrap().is_dir() {
                copy(&entry.path(), &to.join(entry.file_name()))
            } else {
                fs::copy(entry.path(), to.join(entry.file_name())).map(|_| ()).unwrap()
            }
        }
    }

    /// The studio reads the same `expected.json` in `server/test/diagnostics.test.ts`.
    #[test]
    fn writes_each_problem_with_its_document_and_position() {
        let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixture/diagnostics");
        let dir = std::env::temp_dir().join(format!("pecten-studio-build-diagnostics-{}", std::process::id()));
        copy(&fixture, &dir);
        let options = Options { project: dir.clone(), out: dir.join("out"), behaviours: vec![] };
        generate_reporting(&options).err().expect("the project has problems");
        let read = |path: &Path| -> Value { serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap() };
        let mut written = read(&dir.join(PATH));
        // The inputs and their times: the studio lists the same files.
        let inputs = written.as_object_mut().unwrap().remove("inputs").unwrap();
        assert_eq!(json!(inputs.as_object().unwrap().keys().collect::<Vec<_>>()), read(&fixture.join("inputs.json")));
        assert_eq!(written, read(&fixture.join("expected.json")));

        // A document that does not parse is named from the game folder, and a run that
        // succeeds leaves an empty list.
        fs::write(dir.join("studio/world.json"), "{").unwrap();
        generate_reporting(&options).err().unwrap();
        assert_eq!(read(&dir.join(PATH))["diagnostics"][0]["file"], "studio/world.json");
        fs::remove_dir_all(dir.join("studio")).unwrap();
        fs::create_dir_all(dir.join("studio")).unwrap();
        fs::write(dir.join("studio/project.json"), r#"{"name":"E","collisionClasses":[{"id":"empty","kind":"empty"}],"entityTypes":[]}"#).unwrap();
        generate_reporting(&options).unwrap_or_else(|error| panic!("{error}"));
        assert_eq!(read(&dir.join(PATH))["diagnostics"], json!([]));
        fs::remove_dir_all(dir).ok();
    }
}

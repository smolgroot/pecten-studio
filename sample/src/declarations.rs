//! What the game's own behaviours read, declared once: the game uses these, and
//! `build.rs` includes this file too, so the build checks the project against them and
//! writes them to `studio/behaviours.json` for the studio. Keep it to declarations:
//! the build script compiles it without `agb`.
use pecten_studio_rt::behaviour::declare::{Declaration, PropDecl};

/// Floats up and down around where it was placed: [`crate::bob::Bob`].
pub const BOB: Declaration = Declaration {
    id: "bob",
    // A game's behaviours are numbered from 0x8000 up; never reuse a number.
    number: 0x8000,
    summary: "Floats up and down around where it was placed.",
    props: &[
        PropDecl::int("bob_height", "How far it rises, in pixels", Some(3), 1, 32),
        PropDecl::int("bob_period", "Frames for one rise and fall", Some(90), 2, 1200),
    ],
};

/// Every behaviour of the game's own, for `build.rs`.
#[allow(dead_code)]
pub const DECLARATIONS: &[&Declaration] = &[&BOB];

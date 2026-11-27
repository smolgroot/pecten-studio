//! The fixture game's own behaviour, as a game declares one: codegen's tests build the
//! fixture with it, and the studio's tests read the `studio/behaviours.json` it gives.
use pecten_studio_rt::behaviour::declare::{Declaration, PropDecl};

/// Makes the entity glow on and off.
pub const GLOW: Declaration = Declaration {
    id: "glow",
    number: 0x8000,
    summary: "Glows on and off.",
    props: &[
        PropDecl::int("glow_period", "Frames from one glow to the next", Some(30), 2, 600),
        PropDecl::bool("glow_bright", "Whether it glows brightly", false),
    ],
};

/// Every behaviour of the fixture game.
pub const DECLARATIONS: &[&Declaration] = &[&GLOW];

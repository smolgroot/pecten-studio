//! Runtime for games built with Pecten-Studio.
//!
//! [`data`] and [`physics`] are plain `no_std` code with no dependencies: rooms,
//! collision classes, entities, and a body that moves against them. They compile for
//! the host too, so game rules can be tested off the console. [`gfx`], behind the
//! `agb` feature, draws rooms and plays sprite animations on agb.
//!
//! A game's `build.rs` calls `pecten_studio_build::build()`, and its code brings the
//! result in with [`include_data!`] and [`include_gfx!`].
#![no_std]

// The data section's writer, for the build helper and tests, builds into a Vec.
#[cfg(any(test, feature = "write"))]
extern crate alloc;

pub mod behaviour;
pub mod data;
pub mod debug;
pub mod physics;
pub mod romsize;

#[cfg(feature = "agb")]
pub mod gfx;

/// Prints a line to mGBA's debug output, which the studio's Log panel and `run_rom`
/// show with the frame it was printed on. It takes what [`format!`] takes.
///
/// Without the `agb` feature, as in host tests of game rules, it prints nothing.
///
/// [`format!`]: https://doc.rust-lang.org/alloc/macro.format.html
#[macro_export]
macro_rules! log {
    ($($arg:tt)*) => {
        $crate::print_line(::core::format_args!($($arg)*))
    };
}

/// What [`log!`] calls. The `agb` feature is checked here, in this crate: inside the
/// macro it would be the game's own features that are asked.
#[doc(hidden)]
pub fn print_line(args: core::fmt::Arguments<'_>) {
    #[cfg(feature = "agb")]
    agb::println!("{args}");
    #[cfg(not(feature = "agb"))]
    let _ = args;
}

/// Includes the project's rooms, collision and entities as a `data` module.
#[macro_export]
macro_rules! include_data {
    () => {
        include!(concat!(env!("OUT_DIR"), "/studio_data.rs"));
    };
}

/// Includes the project's tilesets, room tiles and sprites as a `gfx` module. Needs the `agb` feature.
#[macro_export]
macro_rules! include_gfx {
    () => {
        include!(concat!(env!("OUT_DIR"), "/studio_gfx.rs"));
    };
}

/// Includes the project's music and sound effects as an `audio` module. The game needs `agb_tracker`.
#[macro_export]
macro_rules! include_audio {
    () => {
        include!(concat!(env!("OUT_DIR"), "/studio_audio.rs"));
    };
}

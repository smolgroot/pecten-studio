//! What the project's graphics and sound take in the ROM, for the studio's size
//! breakdown. `include_gfx!` and `include_audio!` each leave one [`Record`] in the
//! ROM; the studio finds them by their magic number. The game never reads them.

/// [`Record::kind`] of tilesets, backgrounds and sprites.
pub const GRAPHICS: u32 = 1;
/// [`Record::kind`] of music and sound effects.
pub const MUSIC: u32 = 2;

/// 20 bytes: `PECTSIZE`, a version, what is counted and how many bytes it takes.
#[repr(C)]
pub struct Record {
    magic: [u8; 8],
    version: u32,
    kind: u32,
    bytes: u32,
}

impl Record {
    /// A record of `bytes` bytes of [`GRAPHICS`] or [`MUSIC`].
    pub const fn new(kind: u32, bytes: usize) -> Self {
        Self { magic: *b"PECTSIZE", version: 1, kind, bytes: bytes as u32 }
    }
}

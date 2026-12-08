//! What graphics and sound take in the ROM, as far as the build helper can say: see
//! `pecten_studio_rt::romsize`.

use std::{fs, path::Path};

/// Added to the `audio` module: the size record, with the tracks' data counted where
/// it is known, which is when agb's macros have converted them.
pub(crate) fn audio_record(sfx_bytes: usize) -> String {
    format!(
        r#"
    extern crate alloc as rom_alloc;

    const fn items<'a, T: Clone>(list: &'a rom_alloc::borrow::Cow<'static, [T]>) -> &'a [T] {{
        match list {{
            rom_alloc::borrow::Cow::Borrowed(items) => items,
            rom_alloc::borrow::Cow::Owned(_) => &[],
        }}
    }}

    const fn tracks_bytes(tracks: &[Track]) -> usize {{
        let mut bytes = core::mem::size_of_val(tracks);
        let mut t = 0;
        while t < tracks.len() {{
            let track = &tracks[t];
            let (samples, envelopes) = (items(&track.samples), items(&track.envelopes));
            bytes += core::mem::size_of_val(samples) + core::mem::size_of_val(envelopes);
            bytes += core::mem::size_of_val(items(&track.pattern_data));
            bytes += core::mem::size_of_val(items(&track.patterns));
            bytes += core::mem::size_of_val(items(&track.patterns_to_play));
            let mut n = 0;
            while n < samples.len() {{
                bytes += items(&samples[n].data).len();
                n += 1;
            }}
            n = 0;
            while n < envelopes.len() {{
                bytes += core::mem::size_of_val(items(&envelopes[n].amount));
                n += 1;
            }}
            t += 1;
        }}
        bytes
    }}

    /// What music and sound take in the ROM, for the studio.
    #[used]
    static ROM_SIZE: pecten_studio_rt::romsize::Record =
        pecten_studio_rt::romsize::Record::new(pecten_studio_rt::romsize::MUSIC, {sfx_bytes} + tracks_bytes(&TRACKS));
"#
    )
}

/// Bytes a sound effect takes: `include_wav!` keeps one for every sample of every
/// channel. 0 for a file that cannot be read as a WAV, which the macro reports.
pub(crate) fn wav_bytes(path: &Path) -> usize {
    let Ok(file) = fs::read(path) else { return 0 };
    if file.get(..4) != Some(b"RIFF") || file.get(8..12) != Some(b"WAVE") {
        return 0;
    }
    let mut at = 12;
    let mut sample_bytes = 0;
    while let Some(header) = file.get(at..at + 8) {
        let length = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        match &header[..4] {
            // The width of one channel's sample, as agb's reader takes it: the frame's
            // bytes over the channels, whatever the bits per sample say.
            b"fmt " if length >= 16 => {
                let field = |n: usize| file.get(at + 8 + n..at + 10 + n).map_or(0, |b| usize::from(u16::from_le_bytes([b[0], b[1]])));
                sample_bytes = field(12).checked_div(field(2)).unwrap_or(0);
            }
            b"data" => return length.min(file.len() - at - 8).checked_div(sample_bytes).unwrap_or(0),
            _ => {}
        }
        // Chunks start on even bytes.
        at += 8 + length + length % 2;
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chunk(id: &[u8], body: &[u8]) -> Vec<u8> {
        let mut out = [id, &(body.len() as u32).to_le_bytes(), body].concat();
        out.resize(out.len() + body.len() % 2, 0);
        out
    }

    /// The studio's estimate reads the same cases in `server/test/audiosize.test.ts`.
    #[test]
    fn a_wav_takes_the_bytes_the_studio_estimates() {
        let fixture: serde_json::Value = serde_json::from_str(include_str!("../fixture/wav.json")).unwrap();
        let path = std::env::temp_dir().join(format!("pecten-studio-build-wav-{}", std::process::id()));
        for case in fixture["cases"].as_array().unwrap() {
            let number = |key: &str| case[key].as_u64().unwrap_or(0);
            let (channels, align) = (number("channels") as u16, number("blockAlign") as u16);
            let fmt = [
                &1u16.to_le_bytes()[..],
                &channels.to_le_bytes(),
                &10512u32.to_le_bytes(),
                &(10512 * u32::from(align)).to_le_bytes(),
                &align.to_le_bytes(),
                &(number("bits") as u16).to_le_bytes(),
            ]
            .concat();
            let mut body = [b"WAVE".to_vec(), chunk(b"fmt ", &fmt)].concat();
            if number("junk") > 0 {
                body.extend(chunk(b"JUNK", &vec![0; number("junk") as usize]));
            }
            body.extend(chunk(b"data", &vec![0; number("dataBytes") as usize]));
            let file = chunk(b"RIFF", &body);
            fs::write(&path, &file[..file.len() - number("cut") as usize]).unwrap();
            assert_eq!(wav_bytes(&path) as u64, number("bytes"), "{case}");
        }
        fs::remove_file(path).ok();
    }
}

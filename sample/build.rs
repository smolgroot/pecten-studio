// Turns studio/ and the assets it names into the data the game includes, checked
// against the game's own behaviours.
#[path = "src/declarations.rs"]
mod declarations;

fn main() {
    pecten_studio_build::build_with(declarations::DECLARATIONS);
}

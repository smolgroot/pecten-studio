//! A behaviour of the game's own, written as the runtime's are: a plain struct that
//! reads its settings by position and moves its entity each frame. Its declaration is in
//! `declarations.rs`, so the studio lists it on the Entities page after a build.
use pecten_studio_rt::behaviour::declare::Declaration;
use pecten_studio_rt::behaviour::{Actor, Behaviour, Context, Event, LiveEntity};
use pecten_studio_rt::data::{Settings, World};

use crate::declarations;

/// Floats up and down around where it was placed, following the clock.
pub struct Bob {
    height: i32,
    period: u32,
}

impl Behaviour for Bob {
    const DECLARATION: Declaration = declarations::BOB;

    fn from_settings(settings: &Settings) -> Option<Self> {
        // In the order DECLARATION lists them.
        Some(Self { height: settings.int(0)?, period: settings.int(1)? as u32 })
    }

    fn update(&mut self, actor: &mut Actor, _world: &World, cx: &Context) -> Event {
        // A triangle wave, from home up to `height` above it and back. Each entity starts
        // at its own point of the wave, from where it was placed, so a row does not move as one.
        let period = self.period.max(2);
        let phase = cx.clock.wrapping_add(actor.home.0 as u32) % period;
        let half = period / 2;
        let up = if phase < half { phase } else { period - phase };
        actor.y = actor.home.1 - self.height * up as i32 / half.max(1) as i32;
        Event::None
    }
}

/// Which entity types bob, by their number: worked out once per world, so the frame
/// loop only indexes an array for the many entities that do not.
pub struct Types([bool; crate::data::EntityKind::ALL.len()]);

impl Types {
    pub fn of(world: &World) -> Self {
        Self(core::array::from_fn(|kind| world.has_behaviour(kind as u16, declarations::BOB.number)))
    }
}

/// Runs `bob` on an entity whose type has it. The runtime runs only its own library's
/// behaviours, so the game runs its own from the `before` hook of `update_entities`.
pub fn update(types: &Types, entity: &mut LiveEntity, world: &World, cx: &Context) {
    if !types.0.get(entity.kind as usize).copied().unwrap_or(false) {
        return;
    }
    let Some(mut bob) = world.entity_at(entity.index as usize).and_then(|placed| Bob::from_entity(&placed)) else { return };
    bob.update(&mut entity.actor, world, cx);
}

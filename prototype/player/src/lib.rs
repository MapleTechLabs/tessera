//! Experimental v3 slice. The same code runs locally in all four renderers.
mod app;
mod bridge;
mod motion;
mod scene;
pub use app::ShellState;
pub use scene::{Palette, Patch, Pose, Scene};

use motion::{Clock, Curve};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Deserialize)]
struct Command {
    name: String,
    action: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Layout {
    max_width: Option<f64>,
    min_height: f64,
    short_below: f64,
    flags: Vec<String>,
}
#[derive(Deserialize)]
struct Program {
    layouts: Vec<Layout>,
    version: u32,
    slots: Vec<Slot>,
    palettes: HashMap<String, HashMap<String, String>>,
}
#[derive(Default)]
pub struct Facts {
    pub flags: HashSet<String>,
    pub text: HashMap<String, String>,
    pub completion: String,
    pub palette: String,
    pub reduce: bool,
    pub visible: bool,
    pub ticking: bool,
}
impl Facts {
    fn has(&self, key: &str) -> bool {
        if let Some(k) = key.strip_prefix('!') {
            !self.flags.contains(k)
        } else {
            self.flags.contains(key)
        }
    }
}

#[derive(Clone, Deserialize)]
#[serde(untagged)]
enum Length {
    Fixed(f64),
    Relative((f64, f64, Option<f64>)),
    Ratio((f64, f64)),
}
impl Length {
    fn eval(&self, basis: f64) -> f64 {
        match *self {
            Self::Fixed(n) => n,
            Self::Relative((r, b, max)) => (basis * r + b).min(max.unwrap_or(f64::INFINITY)),
            Self::Ratio((r, b)) => basis * r + b,
        }
    }
}

#[derive(Deserialize)]
struct Slot {
    id: String,
    parent: Option<String>,
    region: Option<String>,
    action: Option<String>,
    input: Option<String>,
    label: Option<String>,
    #[serde(default)]
    decorative: bool,
    selected: Option<String>,
    rules: Vec<Rule>,
    presence: Option<Presence>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Presence {
    enter: Curve,
    exit: Curve,
}
#[derive(Deserialize)]
struct Rule {
    all: Vec<String>,
    set: Style,
}

macro_rules! fields {
    ($($name:ident:$ty:ty),*) => {
        #[derive(Default, Deserialize)]
        #[serde(deny_unknown_fields, rename_all="camelCase")]
        struct Style {
            $(pub $name:Option<$ty>,)*
            #[serde(default)]
            motion:HashMap<String,Curve>,
        }
        impl Style {
            fn apply(&mut self, patch:&Self) {
                $(if patch.$name.is_some() {self.$name.clone_from(&patch.$name);})*
                self.motion.extend(patch.motion.clone());
            }
        }
    }
}
fields! {r#box:[Length;4], follow:String, from_y:f64, center:bool, hidden:bool,
fill:String, stroke:String, ink:String, radius:f64, opacity:f64, scale:f64, turn:f64,
image:String, text:String, size:f64, bold:bool, align:String, inset:f64,
disabled:bool, animation:motion::Keyframes}

/// A literal is packed RGBA. A role stays symbolic until the host draws it.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum Paint {
    Rgba(u32),
    Role(String),
}
impl Default for Paint {
    fn default() -> Self {
        Self::Rgba(0)
    }
}
impl Paint {
    fn parse(name: &str) -> Self {
        if name.starts_with('#') {
            Self::Rgba(rgba(name))
        } else {
            Self::Role(name.into())
        }
    }
    pub fn resolve(&self, palette: &HashMap<String, u32>) -> u32 {
        match self {
            Self::Rgba(value) => *value,
            Self::Role(role) => palette[role],
        }
    }
}

#[derive(Serialize, Default, Clone, Debug, PartialEq)]
pub struct Node {
    pub slot: usize,
    pub id: String,
    pub action: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub region: String,
    pub label: String,
    pub decorative: bool,
    pub selected: Option<bool>,
    pub input: String,
    pub text: String,
    pub image: String,
    pub completion: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub size: f64,
    pub bold: bool,
    pub centered: bool,
    pub inset: f64,
    pub opacity: f64,
    pub radius: f64,
    pub scale: f64,
    pub turn: f64,
    pub fill: Paint,
    pub stroke: Paint,
    pub ink: Paint,
    pub disabled: bool,
}
fn rgba(hex: &str) -> u32 {
    let n = u32::from_str_radix(&hex[1..], 16).expect("linked hex");
    if hex.len() == 7 {
        n << 8 | 255
    } else {
        n
    }
}

#[derive(Default)]
struct Lifetime {
    mounted: bool,
    ticket: Option<u32>,
    serial: u32,
    releases: u32,
    cancels: u32,
}
impl Lifetime {
    fn sample(&mut self, visible: bool, p: &Presence, clock: &mut Clock) -> Option<f64> {
        if visible {
            if self.ticket.take().is_some() {
                self.cancels += 1;
            }
            if !self.mounted {
                self.mounted = true;
                clock.value(usize::MAX, 0, 0., None);
            }
        } else if !self.mounted {
            return None;
        } else if self.ticket.is_none() {
            self.serial += 1;
            self.ticket = Some(self.serial);
        }
        let x = clock.value(
            usize::MAX,
            0,
            if visible { 1. } else { 0. },
            Some(if visible { &p.enter } else { &p.exit }),
        );
        if !visible && x == 0. {
            self.releases += 1;
            self.ticket = None;
            self.mounted = false;
            clock.forget(usize::MAX);
            None
        } else {
            Some(x)
        }
    }
}

/// The demo app supplies semantic facts. Scene itself has no knowledge of the
/// command names, editor, navigation model or platform.
pub struct Player {
    pub scene: Scene,
    app: app::App,
    commands: Vec<Command>,
    embedded: bool,
    shell: Option<ShellState>,
}

impl Player {
    pub fn load(json: &str) -> Self {
        #[derive(Deserialize)]
        struct Demo {
            commands: Vec<Command>,
        }
        let demo: Demo = serde_json::from_str(json).expect("linked demo");
        Self {
            scene: Scene::load(json),
            commands: demo.commands,
            app: app::App::default(),
            embedded: false,
            shell: None,
        }
    }

    pub fn step(&mut self, now: f64, width: f64, height: f64, event: &str) -> Patch {
        match event {
            "presentation:embedded" => self.embedded = true,
            "presentation:custom" => self.embedded = false,
            _ => {}
        }
        let facts = self
            .app
            .update(&self.commands, event, now.max(self.scene.time()));
        let mut patch = self.scene.advance(now, width, height, facts, self.embedded);
        if self.embedded {
            let state = self.app.shell(
                &self.commands,
                self.scene.palette()["brand"],
                &self.scene.facts().completion,
            );
            if self.shell.as_ref() != Some(&state) {
                self.shell = Some(state.clone());
                patch.shell = Some(state);
            }
        } else {
            self.shell = None;
        }
        patch
    }
    pub fn shell(&self) -> Option<&ShellState> {
        self.shell.as_ref()
    }
}

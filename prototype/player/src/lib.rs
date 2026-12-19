//! Experimental v3 slice. The same code runs locally in all four renderers.
mod app;
mod bridge;
mod motion;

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
    commands: Vec<Command>,
    slots: Vec<Slot>,
    palettes: HashMap<String, HashMap<String, String>>,
}
#[derive(Default)]
struct Facts {
    flags: HashSet<String>,
    text: HashMap<String, String>,
    completion: String,
    palette: String,
    reduce: bool,
    visible: bool,
    ticking: bool,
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
disabled:bool, spin:f64}

#[derive(Serialize, Default, Clone, Debug)]
pub struct Node {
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
    pub fill: u32,
    pub stroke: u32,
    pub ink: u32,
    pub disabled: bool,
}
#[derive(Serialize, Default)]
pub struct Frame {
    pub nodes: Vec<Node>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shell: Option<app::ShellState>,
    pub more: bool,
    pub dark: bool,
    #[serde(rename = "minHeight")]
    pub min_height: f64,
    pub modal: bool,
    pub hold: Option<u32>,
    pub releases: u32,
    pub cancels: u32,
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

pub struct Player {
    program: Program,
    app: app::App,
    clock: Clock,
    life: Lifetime,
    embedded: bool,
    bound: HashSet<usize>,
    viewport: (f64, f64),
    spin_start: HashMap<usize, f64>,
}
impl Player {
    pub fn load(json: &str) -> Self {
        let program: Program = serde_json::from_str(json).expect("valid linked program");
        assert_eq!(program.version, 3);
        Self {
            program,
            app: app::App::default(),
            clock: Clock::default(),
            life: Lifetime::default(),
            embedded: false,
            bound: HashSet::new(),
            viewport: (0., 0.),
            spin_start: HashMap::new(),
        }
    }
    pub fn frame(&mut self, now: f64, width: f64, height: f64, event: &str) -> Frame {
        // Hand off layout and transitions before binding any visual parts. The app survives.
        let embedded = match event {
            "presentation:embedded" => true,
            "presentation:custom" => false,
            _ => self.embedded,
        };
        if self.embedded != embedded {
            self.clock = Clock::default();
            self.bound.clear();
            self.spin_start.clear();
            self.life = Lifetime::default();
            self.embedded = embedded;
        }
        let resized = self.viewport != (width, height);
        self.viewport = (width, height);
        let clock = &mut self.clock;
        clock.now = clock.now.max(now);
        let mut facts = self.app.update(&self.program.commands, event, clock.now);
        let mut candidates = self
            .program
            .layouts
            .iter()
            .filter(|layout| layout.max_width.is_none_or(|cap| width <= cap));
        let preferred = candidates.next().expect("unbounded layout");
        let layout = if height >= preferred.min_height {
            preferred
        } else {
            candidates
                .find(|layout| height >= layout.min_height)
                .unwrap_or(preferred)
        };
        facts.flags.extend(layout.flags.iter().cloned());
        if height < layout.short_below {
            facts.flags.insert("short".into());
        }
        if embedded {
            facts.flags.remove("short");
            facts.flags.extend(["narrow".into(), "embedded".into()]);
        }
        clock.active = false;
        clock.reduce = facts.reduce;
        let palette = &self.program.palettes[&facts.palette];
        let paint = |key: &str| rgba(palette.get(key).map(String::as_str).unwrap_or(key));
        let root = Node {
            w: width,
            h: height,
            opacity: 1.,
            ..Default::default()
        };
        let mut frame = Frame {
            modal: facts.visible,
            shell: embedded.then(|| {
                self.app
                    .shell(&self.program.commands, paint("brand"), &facts.completion)
            }),
            dark: facts.has("dark"),
            min_height: preferred.min_height,
            ..Default::default()
        };
        let mut index: HashMap<&str, usize> = HashMap::new();
        let mut modal_parts = HashSet::new();
        for (i, slot) in self.program.slots.iter().enumerate() {
            // Embedded roots are laid out in their native container's local coordinates.
            // Their descendants retain their original styles and motion. No shell slots tick.
            let parent = match slot.parent.as_deref() {
                _ if embedded && slot.region.is_some() => Some(&root),
                Some(id) => index.get(id).map(|&j| &frame.nodes[j]),
                None if embedded => None,
                None => Some(&root),
            };
            if embedded && parent.is_none() && !self.bound.contains(&i) {
                continue;
            }
            let mut s = Style::default();
            for rule in &slot.rules {
                if rule.all.iter().all(|k| facts.has(k)) {
                    s.apply(&rule.set);
                }
            }
            let mut alpha = 1.;
            let overlay = slot.presence.is_some()
                || slot
                    .parent
                    .as_ref()
                    .is_some_and(|id| modal_parts.contains(id));
            if overlay {
                modal_parts.insert(slot.id.clone());
            }
            if let Some(p) = &slot.presence {
                match self.life.sample(facts.visible, p, clock) {
                    None => s.hidden = Some(true),
                    Some(x) => {
                        alpha = x;
                    }
                }
            }
            if parent.is_none() || s.hidden == Some(true) {
                if self.bound.remove(&i) {
                    clock.forget(i);
                    self.spin_start.remove(&i);
                }
                continue;
            }
            self.bound.insert(i);
            let parent = parent.unwrap();
            let offset = (1. - parent.opacity) * s.from_y.unwrap_or_default();
            let [x, y, w, h] = if let Some(key) = &s.follow {
                let b = &frame.nodes[index[key.as_str()]];
                [b.x, b.y, b.w, b.h]
            } else {
                let [x, y, w, h] = s.r#box.as_ref().expect("bound box");
                let w = w.eval(parent.w).max(0.);
                let h = h.eval(parent.h).max(0.);
                let x = if s.center == Some(true) {
                    (parent.w - w) / 2.
                } else {
                    x.eval(parent.w)
                };
                [parent.x + x, parent.y + y.eval(parent.h) + offset, w, h]
            };
            let mut dims = [x, y, w, h];
            if let Some(curve) = s.motion.get("bounds") {
                for (j, d) in dims.iter_mut().enumerate() {
                    *d = clock.value(i, j, *d, (!resized).then_some(curve));
                }
            }
            let mut fill = paint(s.fill.as_deref().unwrap_or("#00000000"));
            if let Some(curve) = s.motion.get("fill") {
                let target = fill;
                fill = 0;
                for j in 0..4 {
                    let channel = (target >> (j * 8)) & 255;
                    let v = clock
                        .value(i, 4 + j, channel as f64, Some(curve))
                        .round()
                        .clamp(0., 255.) as u32;
                    fill |= v << (j * 8);
                }
            }
            let mut turn = clock.value(i, 8, s.turn.unwrap_or(0.), s.motion.get("turn"));
            if let Some(ms) = s.spin {
                let start = self.spin_start.entry(i).or_insert(clock.now);
                if !facts.reduce {
                    turn += 360. * ((clock.now - *start) / ms % 1.);
                    clock.active = true;
                }
            }
            let text = s.text.as_deref().unwrap_or("");
            let text = text
                .strip_prefix('$')
                .and_then(|k| facts.text.get(k))
                .map(String::as_str)
                .unwrap_or(text)
                .to_owned();
            let n = Node {
                id: slot.id.clone(),
                region: if embedded {
                    slot.region.as_ref().unwrap_or(&parent.region).clone()
                } else {
                    String::new()
                },
                decorative: slot.decorative || s.image.is_some() || overlay != facts.visible,
                selected: slot.selected.as_ref().map(|test| facts.has(test)),
                action: slot.action.clone().unwrap_or_default(),
                input: slot.input.clone().unwrap_or_default(),
                label: slot.label.clone().unwrap_or_else(|| text.clone()),
                completion: if overlay && slot.input.is_some() {
                    facts.completion.clone()
                } else {
                    String::new()
                },
                disabled: s.disabled.unwrap_or(false) || overlay != facts.visible,
                x: dims[0],
                y: dims[1],
                w: dims[2],
                h: dims[3],
                text,
                size: s.size.unwrap_or(13.5),
                bold: s.bold.unwrap_or(false),
                centered: s.align.as_deref() == Some("center"),
                inset: s.inset.unwrap_or(0.),
                image: s.image.unwrap_or_default(),
                radius: s.radius.unwrap_or(0.),
                fill,
                stroke: paint(s.stroke.as_deref().unwrap_or("#00000000")),
                ink: paint(s.ink.as_deref().unwrap_or("text")),
                turn,
                scale: clock.value(i, 9, s.scale.unwrap_or(1.), s.motion.get("scale")),
                opacity: alpha
                    * parent.opacity
                    * clock.value(i, 10, s.opacity.unwrap_or(1.), s.motion.get("opacity")),
            };
            index.insert(&slot.id, frame.nodes.len());
            frame.nodes.push(n);
        }
        frame.more = clock.active || facts.ticking;
        frame.hold = self.life.ticket;
        frame.releases = self.life.releases;
        frame.cancels = self.life.cancels;
        frame
    }
}

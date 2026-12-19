//! A linked slot index is both the stable binding and paint order for this scene.
//! Edges only point forward. Sorting pending work visits each affected slot once.
use super::motion::Property;
use super::{rgba, Clock, Facts, Lifetime, Node, Paint, Program, ShellState, Style};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap};

#[derive(Serialize)]
pub struct Palette {
    pub revision: u64,
    pub colors: HashMap<String, u32>,
}

#[derive(Serialize)]
pub struct Pose {
    pub slot: usize,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub opacity: f64,
    pub scale: f64,
    pub turn: f64,
    pub fill: Paint,
}

impl Pose {
    fn affects_children(&self, n: &Node) -> bool {
        (n.x, n.y, n.w, n.h, n.opacity) != (self.x, self.y, self.w, self.h, self.opacity)
    }
    pub fn apply(&self, n: &mut Node) {
        debug_assert_eq!(n.slot, self.slot);
        (n.x, n.y, n.w, n.h) = (self.x, self.y, self.w, self.h);
        (n.opacity, n.scale, n.turn) = (self.opacity, self.scale, self.turn);
        n.fill.clone_from(&self.fill);
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    pub reset: bool,
    pub remove: Vec<usize>,
    pub put: Vec<Node>,
    pub sample: Vec<Pose>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub palette: Option<Palette>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shell: Option<ShellState>,
    pub more: bool,
    pub dark: bool,
    pub min_height: f64,
    pub modal: bool,
    pub hold: Option<u32>,
    pub releases: u32,
    pub cancels: u32,
    #[serde(skip)]
    pub work: Work,
}

/// Instrumentation belongs to the player, never the paint protocol.
#[derive(Default, Debug, PartialEq)]
pub struct Work {
    pub rules: usize,
    pub geometry: usize,
    pub visited: usize,
}

#[derive(Default)]
struct Index {
    ids: HashMap<String, usize>,
    flags: HashMap<String, Vec<usize>>,
    text: HashMap<String, Vec<usize>>,
    completion: Vec<usize>,
    children: Vec<Vec<usize>>,
    overlay: Vec<bool>,
}

impl Index {
    fn link(program: &Program) -> Self {
        let mut map = Self::default();
        for (i, slot) in program.slots.iter().enumerate() {
            let parent = slot.parent.as_ref().map(|name| map.ids[name]);
            map.overlay
                .push(slot.presence.is_some() || parent.is_some_and(|p| map.overlay[p]));
            if map.overlay[i] && slot.input.is_some() {
                map.completion.push(i);
            }
            if let Some(p) = parent {
                map.children[p].push(i);
            }
            let mut watch = |key: &str| {
                map.flags
                    .entry(key.strip_prefix('!').unwrap_or(key).into())
                    .or_default()
                    .push(i);
            };
            if let Some(key) = &slot.selected {
                watch(key);
            }
            for rule in &slot.rules {
                for key in &rule.all {
                    watch(key);
                }
                if let Some(id) = &rule.set.follow {
                    map.children[map.ids[id]].push(i);
                }
                if let Some(key) = rule.set.text.as_deref().and_then(|v| v.strip_prefix('$')) {
                    map.text.entry(key.into()).or_default().push(i);
                }
            }
            map.children.push(vec![]);
            assert!(
                map.ids.insert(slot.id.clone(), i).is_none(),
                "duplicate slot"
            );
        }
        map
    }

    fn changes(&self, before: &Facts, after: &Facts) -> BTreeSet<usize> {
        let mut dirty = BTreeSet::new();
        for key in before.flags.symmetric_difference(&after.flags) {
            if let Some(readers) = self.flags.get(key) {
                dirty.extend(readers);
            }
        }
        for key in before.text.keys().chain(after.text.keys()) {
            if before.text.get(key) != after.text.get(key) {
                if let Some(readers) = self.text.get(key) {
                    dirty.extend(readers);
                }
            }
        }
        if before.completion != after.completion {
            dirty.extend(&self.completion);
        }
        dirty
    }
}

pub struct Scene {
    program: Program,
    index: Index,
    styles: Vec<Style>,
    nodes: BTreeMap<usize, Node>,
    palettes: HashMap<String, HashMap<String, u32>>,
    revision: u64,
    palette_dirty: bool,
    facts: Facts,
    clock: Clock,
    life: Lifetime,
    embedded: bool,
    viewport: (f64, f64),
    measured: HashMap<usize, [f64; 4]>,
    pending: BTreeSet<usize>,
}

impl Scene {
    /// For trusted local linker output. Use advance directly for a host-owned model.
    pub fn load(json: &str) -> Self {
        Self::new(serde_json::from_str(json).expect("linked scene"))
    }

    pub(super) fn new(mut program: Program) -> Self {
        assert_eq!(program.version, 3);
        let index = Index::link(&program);
        let palettes = program
            .palettes
            .drain()
            .map(|(key, table)| {
                (
                    key,
                    table
                        .into_iter()
                        .map(|(role, value)| (role, rgba(&value)))
                        .collect(),
                )
            })
            .collect();
        Self {
            index,
            palettes,
            styles: program.slots.iter().map(|_| Style::default()).collect(),
            program,
            nodes: BTreeMap::new(),
            facts: Facts::default(),
            revision: 0,
            palette_dirty: false,
            clock: Clock::default(),
            life: Lifetime::default(),
            embedded: false,
            viewport: (0., 0.),
            measured: HashMap::new(),
            pending: BTreeSet::new(),
        }
    }

    pub fn nodes(&self) -> impl Iterator<Item = &Node> {
        self.nodes.values()
    }
    pub fn palette(&self) -> &HashMap<String, u32> {
        &self.palettes[&self.facts.palette]
    }
    /// Batch live color edits until the next advance. The role set is fixed by
    /// the linker. Reject unknown roles atomically, before publishing any color.
    pub fn update_palette(&mut self, id: &str, changes: &[(&str, u32)]) -> bool {
        let Some(table) = self.palettes.get_mut(id) else {
            return false;
        };
        if changes.iter().any(|(role, _)| !table.contains_key(*role)) {
            return false;
        }
        for &(role, color) in changes {
            let value = table.get_mut(role).unwrap();
            if *value != color {
                *value = color;
                self.palette_dirty |= self.facts.palette == id;
            }
        }
        true
    }

    pub fn facts(&self) -> &Facts {
        &self.facts
    }
    pub fn time(&self) -> f64 {
        self.clock.now
    }

    /// The host can replace a linked local rectangle with its measured target.
    /// Never feed the animated presentation back as a target.
    pub fn measure(&mut self, id: &str, rect: Option<[f64; 4]>) -> bool {
        self.measure_batch(&[(id, rect)])
    }

    /// Reject a bad host batch before changing any target.
    pub(crate) fn measure_batch(&mut self, edits: &[(impl AsRef<str>, Option<[f64; 4]>)]) -> bool {
        if edits.iter().any(|(id, rect)| {
            !self.index.ids.contains_key(id.as_ref())
                || rect.is_some_and(|r| r.iter().any(|n| !n.is_finite()) || r[2] < 0. || r[3] < 0.)
        }) {
            return false;
        }
        for (id, rect) in edits {
            let slot = self.index.ids[id.as_ref()];
            if self.measured.get(&slot) == rect.as_ref() {
                continue;
            }
            if let Some(r) = rect {
                self.measured.insert(slot, *r);
            } else {
                self.measured.remove(&slot);
            }
            self.pending.insert(slot);
        }
        true
    }

    pub fn advance(
        &mut self,
        now: f64,
        width: f64,
        height: f64,
        mut facts: Facts,
        embedded: bool,
    ) -> Patch {
        let reset = self.revision == 0 || self.embedded != embedded;
        if self.embedded != embedded {
            self.clock = Clock::default();
            self.life = Lifetime::default();
            self.nodes.clear();
            self.pending.clear();
            self.measured.clear();
            self.embedded = embedded;
        }
        let resized = self.viewport != (width, height);
        self.viewport = (width, height);
        let mut layouts = self
            .program
            .layouts
            .iter()
            .filter(|l| l.max_width.is_none_or(|cap| width <= cap));
        let preferred = layouts.next().expect("unbounded layout");
        let layout = if height >= preferred.min_height {
            preferred
        } else {
            layouts
                .find(|l| height >= l.min_height)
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

        let mut patch = Patch {
            reset,
            modal: facts.visible,
            dark: facts.has("dark"),
            min_height: preferred.min_height,
            ..Patch::default()
        };
        let palette = &self.palettes[&facts.palette];
        if reset || self.palette_dirty || facts.palette != self.facts.palette {
            self.palette_dirty = false;
            self.revision += 1;
            patch.palette = Some(Palette {
                revision: self.revision,
                colors: palette.clone(),
            });
        }

        let all = 0..self.program.slots.len();
        let dirty = if reset {
            all.clone().collect()
        } else {
            self.index.changes(&self.facts, &facts)
        };
        let modal_changed = facts.visible != self.facts.visible;
        let mut pending = std::mem::take(&mut self.pending);
        if resized || modal_changed || facts.reduce != self.facts.reduce {
            pending.extend(all);
        }
        pending.extend(&dirty);
        let clock = &mut self.clock;
        clock.now = clock.now.max(now);
        clock.reduce = facts.reduce;
        let root = Node {
            w: width,
            h: height,
            opacity: 1.,
            ..Default::default()
        };
        while let Some(i) = pending.pop_first() {
            patch.work.visited += 1;
            let slot = &self.program.slots[i];
            let changed = dirty.contains(&i);
            if changed {
                patch.work.rules += 1;
                let mut target = Style::default();
                for rule in &slot.rules {
                    if rule.all.iter().all(|k| facts.has(k)) {
                        target.apply(&rule.set);
                    }
                }
                self.styles[i] = target;
            }
            let s = &self.styles[i];
            let parent = match slot.parent.as_deref() {
                _ if embedded && slot.region.is_some() => Some(&root),
                Some(id) => self.nodes.get(&self.index.ids[id]),
                None if embedded => None,
                None => Some(&root),
            };
            clock.active = false;
            let mut alpha = Some(1.);
            if let Some(p) = &slot.presence {
                if parent.is_some() {
                    alpha = self.life.sample(facts.visible, p, clock);
                }
            }
            let followed = s
                .follow
                .as_ref()
                .map(|id| self.nodes.get(&self.index.ids[id]));
            if parent.is_none()
                || alpha.is_none()
                || s.hidden == Some(true)
                || followed == Some(None)
            {
                if self.nodes.remove(&i).is_some() {
                    pending.extend(&self.index.children[i]);
                    patch.remove.push(i);
                    clock.forget(i);
                    // A host measurement lasts until the host clears it, even while hidden.
                }
                continue;
            }
            let parent = parent.unwrap();
            let overlay = self.index.overlay[i];
            patch.work.geometry += 1;
            let dims = s.bounds(parent, self.measured.get(&i).copied(), followed.flatten());
            let pose = s.sample(
                clock,
                i,
                dims,
                resized,
                alpha.unwrap() * parent.opacity,
                palette,
            );
            if clock.active {
                self.pending.insert(i);
            }
            let old = self.nodes.get(&i);
            let propagates = old.is_none_or(|n| pose.affects_children(n));
            let replace = changed || modal_changed || old.is_none();
            if replace {
                let region = if embedded {
                    slot.region.as_ref().unwrap_or(&parent.region).clone()
                } else {
                    String::new()
                };
                let node = slot.bind(s, pose, region, overlay, &facts);
                if old == Some(&node) {
                    continue;
                }
                patch.put.push(node.clone());
                self.nodes.insert(i, node);
            } else {
                // Animation samples keep strings, semantics and the input binding in place.
                let node = self.nodes.get_mut(&i).unwrap();
                if !propagates
                    && node.turn == pose.turn
                    && node.scale == pose.scale
                    && node.fill == pose.fill
                {
                    continue;
                }
                pose.apply(node);
                patch.sample.push(pose);
            }
            if propagates {
                pending.extend(&self.index.children[i]);
            }
        }
        patch.more = !self.pending.is_empty() || facts.ticking;
        patch.hold = self.life.ticket;
        patch.releases = self.life.releases;
        patch.cancels = self.life.cancels;
        self.facts = facts;
        patch
    }
}

impl Style {
    fn bounds(
        &self,
        parent: &Node,
        measured: Option<[f64; 4]>,
        followed: Option<&Node>,
    ) -> [f64; 4] {
        if let Some([x, y, w, h]) = measured {
            [parent.x + x, parent.y + y, w, h]
        } else if let Some(b) = followed {
            [b.x, b.y, b.w, b.h]
        } else {
            let [x, y, w, h] = self.r#box.as_ref().expect("bound box");
            let w = w.eval(parent.w).max(0.);
            let h = h.eval(parent.h).max(0.);
            let x = if self.center == Some(true) {
                (parent.w - w) / 2.
            } else {
                x.eval(parent.w)
            };
            let offset = (1. - parent.opacity) * self.from_y.unwrap_or_default();
            [parent.x + x, parent.y + y.eval(parent.h) + offset, w, h]
        }
    }

    fn sample(
        &self,
        clock: &mut Clock,
        i: usize,
        mut dims: [f64; 4],
        resized: bool,
        alpha: f64,
        palette: &HashMap<String, u32>,
    ) -> Pose {
        if let Some(curve) = self.motion.get("bounds") {
            for (j, d) in dims.iter_mut().enumerate() {
                *d = clock.value(i, j, *d, (!resized).then_some(curve));
            }
        }
        let fill = clock.fill(
            i,
            Paint::parse(self.fill.as_deref().unwrap_or("#00000000")),
            self.motion.get("fill"),
            palette,
        );
        let mut turn = clock.value(i, 8, self.turn.unwrap_or(0.), self.motion.get("turn"));
        let mut scale = clock.value(i, 9, self.scale.unwrap_or(1.), self.motion.get("scale"));
        let mut opacity = alpha
            * clock.value(
                i,
                10,
                self.opacity.unwrap_or(1.),
                self.motion.get("opacity"),
            );
        if let Some(value) = clock.animation(i, self.animation.as_ref()) {
            match self.animation.as_ref().unwrap().property {
                Property::Turn => turn += value,
                Property::Scale => scale *= value,
                Property::Opacity => opacity *= value,
            }
        }

        let [x, y, w, h] = dims;
        Pose {
            slot: i,
            x,
            y,
            w: w.max(0.),
            h: h.max(0.),
            fill,
            turn,
            scale,
            opacity: opacity.clamp(0., 1.),
        }
    }
}

impl super::Slot {
    fn bind(&self, s: &Style, pose: Pose, region: String, overlay: bool, facts: &Facts) -> Node {
        let text = s.text.as_deref().unwrap_or("");
        let text = text
            .strip_prefix('$')
            .and_then(|k| facts.text.get(k))
            .map(String::as_str)
            .unwrap_or(text)
            .to_owned();
        Node {
            id: self.id.clone(),
            region,
            decorative: self.decorative || s.image.is_some() || overlay != facts.visible,
            selected: self.selected.as_ref().map(|test| facts.has(test)),
            action: self.action.clone().unwrap_or_default(),
            input: self.input.clone().unwrap_or_default(),
            label: self.label.clone().unwrap_or_else(|| text.clone()),
            completion: if overlay && self.input.is_some() {
                facts.completion.clone()
            } else {
                String::new()
            },
            disabled: s.disabled.unwrap_or(false) || overlay != facts.visible,
            text,
            size: s.size.unwrap_or(13.5),
            bold: s.bold.unwrap_or(false),
            centered: s.align.as_deref() == Some("center"),
            inset: s.inset.unwrap_or(0.),
            image: s.image.clone().unwrap_or_default(),
            radius: s.radius.unwrap_or(0.),
            stroke: Paint::parse(s.stroke.as_deref().unwrap_or("#00000000")),
            ink: Paint::parse(s.ink.as_deref().unwrap_or("text")),
            slot: pose.slot,
            x: pose.x,
            y: pose.y,
            w: pose.w,
            h: pose.h,
            opacity: pose.opacity,
            scale: pose.scale,
            turn: pose.turn,
            fill: pose.fill,
        }
    }
}
